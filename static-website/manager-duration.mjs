const maxReads = 3;
const metadataTimeoutMs = 15_000;

export function formatDuration(seconds) {
    if (!Number.isFinite(seconds) || seconds <= 0) return "";
    const minutes = Math.floor(seconds / 60);
    const pad = (value) => String(value).padStart(2, "0");
    const prefix =
        minutes >= 60
            ? Math.floor(minutes / 60) + ":" + pad(minutes % 60)
            : minutes;
    return prefix + ":" + pad(Math.floor(seconds % 60));
}

export function videoLengths(grid, original) {
    const known = new Map();
    const waiting = new Map();
    const active = new Map();
    const items = new WeakMap();
    const observer = new IntersectionObserver(
        (entries) => {
            for (const { target, isIntersecting } of entries) {
                const item = items.get(target);
                if (!item) continue;
                if (isIntersecting) waiting.set(target, item);
                else cancel(target);
            }
            drain();
        },
        { root: grid },
    );

    function display(card, length) {
        const badge = document.createElement("span");
        badge.className = "mg-duration";
        badge.textContent = length;
        card.append(badge);
    }
    function cancel(card) {
        waiting.delete(card);
        active.get(card)?.abort();
    }
    function drain() {
        for (const [card, item] of waiting) {
            if (active.size >= maxReads) break;
            // A canceled signer can still be settling when this card reappears.
            if (active.has(card)) continue;
            waiting.delete(card);
            if (navigator.onLine) read(card, item);
        }
    }
    async function read(card, item) {
        const controller = new AbortController();
        active.set(card, controller);
        try {
            const url = await original(item);
            if (!url || !navigator.onLine || controller.signal.aborted) return;
            const seconds = await metadata(url, controller.signal);
            const length = formatDuration(seconds);
            if (length && !controller.signal.aborted) {
                known.set(item.id, length);
                observer.unobserve(card);
                items.delete(card);
                display(card, length);
            }
        } catch {
            // Signing can fail independently of the thumbnail.
        } finally {
            active.delete(card);
            drain();
        }
    }
    return (card, item) => {
        const length = known.get(item.id);
        if (length) {
            display(card, length);
            return () => {};
        }
        items.set(card, item);
        observer.observe(card);
        return () => {
            items.delete(card);
            observer.unobserve(card);
            cancel(card);
        };
    };
}

function metadata(url, signal) {
    return new Promise((resolve) => {
        const video = document.createElement("video");
        video.preload = "metadata";
        const timer = setTimeout(finish, metadataTimeoutMs);
        function finish() {
            clearTimeout(timer);
            signal.removeEventListener("abort", finish);
            video.onloadedmetadata = video.onerror = null;
            resolve(video.duration);
            video.removeAttribute("src");
            video.load();
        }
        signal.addEventListener("abort", finish);
        video.onloadedmetadata = video.onerror = finish;
        video.src = url;
    });
}
