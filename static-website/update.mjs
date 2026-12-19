import { reserve } from "./storage.mjs";
const current = import.meta.url.split("/").at(-2);
export async function updates(button, busy, notice) {
    if (!navigator.serviceWorker) return;
    let requested = false;
    navigator.serviceWorker.addEventListener("controllerchange", () => {
        if (requested) location.reload();
    });
    function offer(worker) {
        if (!worker) return;
        const activate = () => worker.postMessage({ type: "SKIP_WAITING" });
        if (worker.scriptURL.endsWith("/sw-" + current + ".js")) {
            activate();
            return;
        }
        button.hidden = false;
        button.onclick = async () => {
            if (busy())
                return notice("Finish editing or saving before updating.");
            const tabs = await navigator.serviceWorker.getRegistration();
            if (!tabs?.waiting) return location.reload();
            requested = true;
            activate();
        };
    }
    async function check() {
        if (!navigator.onLine || document.hidden) return;
        try {
            let reg = await navigator.serviceWorker.getRegistration("/");
            if (reg) offer(reg.waiting);
            if (!(await reserve(Date.now()))) return;
            let tag = current;
            if (reg) {
                const response = await fetch("/release.json", {
                    cache: "no-store",
                    redirect: "error",
                });
                if (!response.ok) throw Error();
                tag = (await response.json()).tag;
                if (!/^\d{6}\.\d{4}-[a-f0-9]{12}$/.test(tag)) throw Error();
                if (
                    reg.active?.scriptURL.endsWith("/sw-" + tag + ".js") ||
                    reg.waiting
                )
                    return;
            }
            reg = await navigator.serviceWorker.register("/sw-" + tag + ".js", {
                scope: "/",
                updateViaCache: "none",
            });
            const incoming = reg.installing;
            incoming?.addEventListener("statechange", () => {
                if (incoming.state === "installed") offer(reg.waiting);
            });
            offer(reg.waiting);
        } catch {
            notice(
                "Unable to check for updates. Your current version is still available.",
            );
        }
    }
    await check();
    setInterval(check, 30000);
    addEventListener("online", check);
    document.addEventListener("visibilitychange", check);
}
