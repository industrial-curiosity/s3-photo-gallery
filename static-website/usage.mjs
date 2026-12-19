import { get, updateLocal } from "./storage.mjs";
export const capability = "storage-usage";
const lifetime = 900000;
export const shade = (age) =>
    Math.round(179 * Math.min(1, Math.max(0, (age - 120000) / 780000)));
const measured = (result) => Date.parse(result?.completedAt) || 0;
export function formatBytes(bytes) {
    const units = ["B", "KB", "MB", "GB", "TB", "PB", "EB"];
    let unit = 0,
        size = Number(bytes);
    while (size >= 1000 && unit < units.length - 1) {
        size /= 1000;
        unit++;
    }
    return Number(size.toPrecision(4)) + " " + units[unit];
}

export function estimates() {
    let baseline, watermark, result;
    let deltas = [];
    function sync(records, sequence) {
        if (!records) {
            baseline = watermark = undefined;
            deltas = [];
            return;
        }
        const end = BigInt(sequence);
        if (watermark !== undefined && end <= watermark) return;
        const next = new Map();
        for (const item of records.values()) {
            const variants = Object.values(item.thumbnails ?? {}).filter(
                (v) => v?.status === "ready",
            ).length;
            next.set(item.id, {
                size: BigInt(item.size ?? 0),
                variants,
                sequence: BigInt(item.sequence),
            });
        }
        if (baseline && result && end > BigInt(result.sequence)) {
            const floor = BigInt(result.sequence);
            for (const [id, item] of next) {
                const old = baseline.get(id);
                if (
                    item.sequence <= floor ||
                    item.sequence <= watermark ||
                    item.sequence > end ||
                    (old && old.sequence >= item.sequence)
                )
                    continue;
                const bytes = item.size - (old?.size ?? 0n);
                const variants = item.variants - (old?.variants ?? 0);
                if (bytes || variants)
                    deltas.push({ sequence: item.sequence, bytes, variants });
            }
            if (watermark >= floor)
                for (const [id, item] of baseline) {
                    if (!next.has(id))
                        deltas.push({
                            sequence: end,
                            bytes: -item.size,
                            variants: -item.variants,
                        });
                }
        }
        baseline = next;
        watermark = end;
    }
    function measure(value) {
        if (!value || (result && measured(value) <= measured(result))) return;
        result = value;
        deltas = deltas.filter((d) => d.sequence > BigInt(value.sequence));
    }
    function totals() {
        if (!result) return;
        const count = BigInt(result.thumbnails.count);
        const samples = BigInt(result.thumbnails.bytes);
        let originals = BigInt(result.originals.bytes),
            variants = 0n;
        for (const delta of deltas) {
            originals += delta.bytes;
            variants += BigInt(delta.variants);
        }
        const amount = count
            ? ((variants < 0n ? -variants : variants) * samples + count / 2n) /
              count
            : 0n;
        const thumbnails = samples + (variants < 0n ? -amount : amount);
        return {
            originals: originals < 0n ? 0n : originals,
            thumbnails: thumbnails < 0n ? 0n : thumbnails,
            estimated:
                originals !== BigInt(result.originals.bytes) ||
                thumbnails !== samples,
            completedAt: result.completedAt,
        };
    }
    return { measure, sync, totals };
}

export function usage(config, request, signal, namespace, rejected) {
    const wrapper = document.getElementById("usage");
    const button = wrapper.querySelector("button");
    const detail = wrapper.querySelector("span");
    const cacheKey = namespace + capability;
    const model = estimates();
    let enabled = config.capabilities?.includes(capability);
    let discover = !navigator.onLine;
    let running = false,
        next = 0,
        timer,
        correction = 0,
        retry = false,
        busy = false;
    const visible = () => !signal.aborted && !document.hidden;
    const eligible = () => visible() && navigator.onLine;
    const now = () => Date.now() + correction;
    function render() {
        if (!visible()) return;
        wrapper.hidden = !enabled;
        if (!enabled) return;
        const value = model.totals();
        const state = !navigator.onLine
            ? "Offline"
            : retry
              ? "Unavailable · Will retry"
              : busy || !value
                ? "Measuring…"
                : value.estimated
                  ? "Estimated"
                  : "Measured";
        if (!value) {
            button.textContent = "Storage · " + state;
            button.removeAttribute("aria-label");
            button.style.removeProperty("--age");
            detail.textContent = "Library storage · " + state;
            return;
        }
        const age = Math.max(0, now() - measured(value));
        const color = shade(age);
        button.style.setProperty(
            "--age",
            "rgb(" + [color, color, color].join(",") + ")",
        );
        const total = formatBytes(value.originals + value.thumbnails);
        button.textContent = (value.estimated ? "≈ " : "") + total;
        button.setAttribute(
            "aria-label",
            (value.estimated
                ? "Estimated library storage "
                : "Library storage ") + total,
        );
        detail.textContent = [
            "Originals " + formatBytes(value.originals),
            "Thumbnails " + formatBytes(value.thumbnails),
            new Date(value.completedAt).toLocaleString(),
            Math.floor(age / 60000) + " min ago",
            state,
        ].join(" · ");
    }
    function schedule() {
        clearTimeout(timer);
        render();
        if (!visible() || (!enabled && !discover)) return;
        timer = setTimeout(() => {
            if (eligible() && now() >= next) refresh();
            else schedule();
        }, 1000);
    }
    async function accept(data) {
        correction = data.serverTime - Date.now();
        retry = data.failed;
        busy = data.state === "running" || data.state === "due";
        next = data.retryMs
            ? now() + data.retryMs
            : data.state === "fresh"
              ? measured(data.result) + lifetime
              : now();
        model.measure(data.result);
        if (config.persist && data.result) {
            try {
                const newest = await updateLocal(
                    cacheKey,
                    signal,
                    (old, store) => {
                        if (old && measured(old) >= measured(data.result))
                            return old;
                        store.put(data.result, cacheKey);
                        return data.result;
                    },
                );
                model.measure(newest);
            } catch {
                /* The measurement remains available in memory. */
            }
        }
        render();
    }
    async function refresh() {
        if (running || !eligible() || (!enabled && !discover)) return;
        running = true;
        try {
            if (discover) {
                const info = await request("library");
                enabled = info.capabilities?.includes(capability);
                discover = false;
                if (!enabled || !eligible()) return;
            }
            let data = await request(capability);
            while (!signal.aborted) {
                if (
                    !["missing", "due", "fresh", "running"].includes(
                        data.state,
                    ) ||
                    !Number.isFinite(data.serverTime) ||
                    (data.state === "fresh" && !data.result)
                )
                    throw Error("Storage summary unavailable.");
                await accept(data);
                if (!eligible() || data.retryMs || data.state === "fresh")
                    break;
                busy = true;
                render();
                data = await request(capability, {
                    catalogId: config.catalogId,
                    generation: config.generation,
                });
            }
        } catch (error) {
            if (signal.aborted) return;
            if ([401, 403].includes(error.status) || error.identity)
                return rejected(error);
            retry = true;
            next = now() + 60000;
        } finally {
            running = false;
            schedule();
        }
    }
    const options = { signal };
    function reveal(open) {
        detail.hidden = !open;
        button.setAttribute("aria-expanded", String(open));
    }
    button.addEventListener("focus", () => reveal(true), options);
    button.addEventListener("click", () => reveal(true), options);
    wrapper.addEventListener(
        "pointerenter",
        (event) => {
            if (event.pointerType === "mouse") reveal(true);
        },
        options,
    );
    wrapper.addEventListener(
        "pointerleave",
        (event) => {
            if (
                event.pointerType === "mouse" &&
                document.activeElement !== button
            )
                reveal(false);
        },
        options,
    );
    button.addEventListener("blur", () => reveal(false), options);
    button.addEventListener(
        "keydown",
        (e) => {
            if (e.key === "Escape") reveal(false);
        },
        options,
    );
    signal.addEventListener("abort", () => {
        clearTimeout(timer);
        wrapper.hidden = true;
        reveal(false);
        button.textContent = detail.textContent = "";
    });
    document.addEventListener(
        "visibilitychange",
        () => {
            schedule();
            if (eligible()) refresh();
        },
        options,
    );
    window.addEventListener("online", refresh, options);
    window.addEventListener("offline", schedule, options);
    if (enabled && config.persist)
        get(cacheKey)
            .then((value) => {
                if (!signal.aborted) {
                    model.measure(value);
                    render();
                }
            })
            .catch(() => {});
    schedule();
    refresh();
    return {
        sync(records, sequence) {
            if (!enabled || signal.aborted) return;
            model.sync(records, sequence);
            render();
        },
        check() {
            if (now() >= next) refresh();
        },
    };
}
