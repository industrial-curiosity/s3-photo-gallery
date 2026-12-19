import { put, reserve } from "./storage.mjs";

const current = import.meta.url.split("/").at(-2);

function workerVersion(worker) {
    return new Promise((resolve) => {
        const channel = new MessageChannel();
        function finish(tag) {
            clearTimeout(timer);
            channel.port1.close();
            resolve(tag);
        }
        const timer = setTimeout(() => finish(), 1000);
        channel.port1.onmessage = ({ data }) => finish(data?.version);
        try {
            worker.postMessage({ type: "GET_BUILD_VERSION" }, [channel.port2]);
        } catch {
            finish();
        }
    });
}

export async function updates(button, busy, notice) {
    if (!navigator.serviceWorker) return;
    let registration,
        checking = false;
    const watched = new WeakSet();

    async function offer(worker) {
        if (!worker || !registration.active) return;
        const version = await workerVersion(worker);
        if (registration.waiting !== worker) return;
        // A network reload can already be running the newly installed build.
        if (version === current) {
            worker.postMessage({ type: "SKIP_WAITING" });
            return;
        }
        button.hidden = false;
    }
    function watchInstalling() {
        const worker = registration.installing;
        if (!worker || watched.has(worker)) return;
        watched.add(worker);
        worker.addEventListener("statechange", () => {
            if (worker.state === "installed") offer(worker);
            if (worker.state === "redundant" && !registration.waiting)
                button.hidden = true;
        });
    }
    function watch(reg) {
        if (registration !== reg) {
            registration = reg;
            reg.addEventListener("updatefound", watchInstalling);
        }
        watchInstalling();
        offer(reg.waiting);
    }
    let requested = false;
    navigator.serviceWorker.addEventListener("controllerchange", async () => {
        if (requested) return location.reload();
        const controller = navigator.serviceWorker.controller;
        if (controller)
            button.hidden = (await workerVersion(controller)) === current;
    });
    button.onclick = () => {
        if (busy()) return notice("Finish editing or saving before updating.");
        if (!registration?.waiting) return location.reload();
        requested = true;
        registration.waiting.postMessage({ type: "SKIP_WAITING" });
    };

    async function check() {
        if (checking || !navigator.onLine || document.hidden) return;
        checking = true;
        try {
            if (!registration) {
                watch(
                    await navigator.serviceWorker.register("/sw.js", {
                        scope: "/",
                        updateViaCache: "none",
                    }),
                );
                await put("lastAttempt", Date.now());
            } else if (await reserve(Date.now())) {
                await registration.update();
            }
        } catch {
            notice(
                "Unable to check for updates. Your current version is still available.",
            );
        } finally {
            checking = false;
        }
    }
    await check();
    setInterval(check, 30000);
    addEventListener("online", check);
    document.addEventListener("visibilitychange", check);
}
