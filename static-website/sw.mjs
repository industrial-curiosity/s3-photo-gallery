const { tag, folder, files, viewParameters, installFiles = [] } = __BUILD__;
const name = "gallery-shell-" + tag;
const paths = files.map((f) => folder + f);
const shareBatches = new Map();
const shareLifetime = 60000;
const claimShare = "CLAIM_SHARED_MEDIA";
async function receiveShare(event) {
    const recovery = () =>
        new Response(
            '<!doctype html><meta name="viewport" content="width=device-width"><h1>Could not receive these files</h1><p>Share photos or videos again, or open Phone backup and choose files.</p><a href="/">Open gallery</a>',
            {
                status: 400,
                headers: {
                    "Content-Type": "text/html",
                    "Cache-Control": "no-store",
                },
            },
        );
    // A web form from another origin must never authorize automatic backup.
    const site = event.request.headers.get("sec-fetch-site");
    const origin = event.request.headers.get("origin");
    if (
        event.request.mode !== "navigate" ||
        (site && site !== "none" && site !== "same-origin") ||
        (origin &&
            origin !== location.origin &&
            !(site === "none" && origin === "null")) ||
        !event.request.headers
            .get("content-type")
            ?.startsWith("multipart/form-data")
    )
        return recovery();
    try {
        const form = await event.request.formData();
        const files = form
            .getAll("files")
            .filter((file) => file instanceof File);
        if (!files.length) return recovery();
        const token = crypto.randomUUID();
        let release;
        const finished = new Promise((resolve) => {
            release = resolve;
        });
        const timer = setTimeout(() => {
            shareBatches.delete(token);
            release();
        }, shareLifetime);
        shareBatches.set(token, {
            files,
            client: event.resultingClientId,
            timer,
            release,
        });
        event.waitUntil(finished);
        return Response.redirect(
            new URL("/#share=" + token, location.origin),
            303,
        );
    } catch {
        return recovery();
    }
}
self.addEventListener("message", (event) => {
    if (event.data?.type !== claimShare) return;
    const port = event.ports[0];
    const source = event.source;
    const batch = shareBatches.get(event.data.token);
    const url = source?.url && new URL(source.url);
    if (
        !port ||
        !batch ||
        source.type !== "window" ||
        url.origin !== location.origin ||
        url.pathname !== "/" ||
        !batch.client ||
        source.id !== batch.client
    ) {
        port?.postMessage({ files: null });
        return;
    }
    shareBatches.delete(event.data.token);
    clearTimeout(batch.timer);
    try {
        port.postMessage({ files: batch.files });
    } finally {
        batch.release();
    }
});
self.addEventListener("install", (event) =>
    event.waitUntil(
        caches
            .open(name)
            .then((cache) => cache.addAll(paths))
            .then(() => self.skipWaiting()),
    ),
);
self.addEventListener("message", (event) => {
    if (event.data?.type === "GET_BUILD_VERSION")
        event.ports[0]?.postMessage({ type: "BUILD_VERSION", version: tag });
    if (event.data?.type === "SKIP_WAITING")
        event.waitUntil(self.skipWaiting());
});
self.addEventListener("activate", (event) =>
    event.waitUntil(
        (async () => {
            await self.clients.claim();
            if ((await self.clients.matchAll()).length <= 1) {
                for (const key of await caches.keys())
                    if (key.startsWith("gallery-shell-") && key !== name)
                        await caches.delete(key);
            }
        })(),
    ),
);
self.addEventListener("fetch", (event) => {
    const req = event.request,
        url = new URL(req.url);
    if (
        req.method === "POST" &&
        url.origin === location.origin &&
        url.pathname === "/share-media"
    ) {
        const response = receiveShare(event);
        event.respondWith(response);
        event.waitUntil(response);
        return;
    }
    const entry = ["/", "/index.html"].includes(url.pathname);
    const view =
        entry &&
        req.mode === "navigate" &&
        [...url.searchParams.keys()].every((key) =>
            viewParameters.includes(key),
        );
    if (
        req.method !== "GET" ||
        url.origin !== location.origin ||
        (url.search && !view) ||
        req.headers.has("authorization")
    )
        return;
    const file = entry ? "index.html" : url.pathname.slice(1);
    const path =
        entry || installFiles.includes(file) ? folder + file : url.pathname;
    if (!paths.includes(path)) return;
    event.respondWith(
        (async () => {
            // Keep the installed index paired with its complete asset set.
            // Only installation of the next worker replaces the offline copy.
            try {
                const response = await fetch(req, { cache: "no-store" });
                if (response.ok) return response;
                return (
                    (await caches.match(path, { cacheName: name })) || response
                );
            } catch {
                return (
                    (await caches.match(path, { cacheName: name })) ||
                    Response.error()
                );
            }
        })(),
    );
});
