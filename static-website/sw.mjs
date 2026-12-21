const { tag, folder, files, viewParameters } = __BUILD__;
const name = "gallery-shell-" + tag;
const paths = files.map((f) => folder + f);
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
    const entry = ["/", "/index.html"].includes(url.pathname);
    const view = entry && req.mode === "navigate" &&
        [...url.searchParams.keys()].every((key) => viewParameters.includes(key));
    if (
        req.method !== "GET" ||
        url.origin !== location.origin ||
        (url.search && !view) ||
        req.headers.has("authorization")
    )
        return;
    const path = entry ? folder + "index.html" : url.pathname;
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
