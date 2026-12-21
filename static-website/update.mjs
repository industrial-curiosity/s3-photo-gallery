import { put, reserve } from "./storage.mjs";

const current = import.meta.url.split("/").at(-2);
const checkInterval = 30000;
const retryInterval = 500;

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

export async function updates(status, busy, notice) {
    if (!navigator.serviceWorker) return;
    const workers = navigator.serviceWorker;
    const header = status.parentElement;
    let registration, pending, retry;
    let checking = false,
        reloading = false;
    const available = () => navigator.onLine && !document.hidden;

    function apply() {
        clearTimeout(retry);
        if (reloading || !pending || pending !== workers.controller) return;
        if (!available()) return;
        if (busy()) {
            const container = document.querySelector(".mg-dialog[open]") ?? header;
            if (status.parentElement !== container) container.append(status);
            status.hidden = false;
            retry = setTimeout(apply, retryInterval);
            return;
        }
        reloading = true;
        // An old versioned index must return to the stable entry.
        if (location.pathname.startsWith("/v/")) location.replace("/" + location.search + location.hash);
        else location.reload();
    }

    async function reconcile() {
        const worker = workers.controller;
        if (!worker || !available() || reloading) return;
        const version = await workerVersion(worker);
        if (!version || worker !== workers.controller) return;
        if (version === current) {
            pending = null;
            status.hidden = true;
            return;
        }
        // A network-first navigation can already have loaded a newer page.
        // Never reload it back to the old controller during installation.
        try {
            const response = await fetch("/release.json", {
                cache: "no-store",
                credentials: "omit",
            });
            if (!response.ok || (await response.json()).tag !== version) return;
        } catch {
            return;
        }
        if (worker !== workers.controller) return;
        pending = worker;
        apply();
    }

    async function check(resume = false) {
        if (!available() || reloading) return;
        void reconcile();
        if (checking) return;
        checking = true;
        try {
            if (!registration) {
                registration = await workers.register("/sw.js", {
                    scope: "/",
                    updateViaCache: "none",
                });
                await put("lastAttempt", Date.now());
            } else if (await reserve(Date.now(), resume)) {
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
    workers.addEventListener("controllerchange", reconcile);
    const resume = () => check(true);
    addEventListener("online", resume);
    addEventListener("focus", resume);
    addEventListener("pageshow", (event) => {
        if (event.persisted) resume();
    });
    document.addEventListener("visibilitychange", resume);
    setInterval(check, checkInterval);
    await check();
}
