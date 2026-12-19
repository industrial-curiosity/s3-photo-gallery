import { get, put, range, transaction } from "./storage.mjs";

export function client(endpoint, key, signal, pin) {
    return async (path, body, method = body ? "POST" : "GET") => {
        const response = await fetch(endpoint + "/v2/" + path, {
            method,
            headers: {
                Authorization: "Bearer " + key,
                ...(body ? { "Content-Type": "application/json" } : {}),
            },
            body: body ? JSON.stringify(body) : undefined,
            credentials: "omit",
            redirect: "error",
            cache: "no-store",
            referrerPolicy: "no-referrer",
            signal: AbortSignal.any([signal, AbortSignal.timeout(35000)]),
        });
        const result = await response.json().catch(() => ({}));
        if (!response.ok)
            throw Object.assign(
                Error(
                    [401, 403].includes(response.status)
                        ? "Connector key rejected."
                        : result.error ||
                              "Gallery request failed (" +
                                  response.status +
                                  ").",
                ),
                { status: response.status },
            );
        if (
            !result.catalogId ||
            !result.generation ||
            (pin &&
                (result.catalogId !== pin.catalogId ||
                    result.generation !== pin.generation))
        )
            throw Error("Library identity changed. Reconnect before using it.");
        return result;
    };
}
export function library(config, request, signal, notice) {
    const { id, catalogId, generation, persist } = config;
    const namespace = [id, catalogId, generation, ""].join(":");
    const records = new Map();
    let suggestions = [];
    let complete = false,
        syncing = false,
        cache = persist,
        position,
        loaded = false;
    const active = () => signal.throwIfAborted();
    function merge(items) {
        for (const item of items) {
            const old = records.get(item.id);
            if (!old || BigInt(old.sequence) <= BigInt(item.sequence))
                records.set(item.id, item);
        }
    }
    async function commit(items, next, reset = false) {
        active();
        if (cache)
            try {
                await transaction("media", (store) => {
                    if (reset) store.delete(range(namespace));
                    for (const item of items)
                        store.put(item, namespace + item.id);
                    store.put(next, namespace + "state");
                });
            } catch {
                cache = false;
                notice("Device storage full. Working in memory.");
            }
        active();
        merge(items);
        position = next;
    }
    async function sync(display) {
        if (syncing) return;
        syncing = true;
        try {
            if (!loaded && cache) {
                try {
                    position = await transaction("media", (s) =>
                        s.get(namespace + "state"),
                    );
                    if (position) {
                        const data = await transaction("media", (s) =>
                            s.getAll(range(namespace)),
                        );
                        merge(data.filter((v) => v.id));
                        complete = position.complete;
                        display(
                            [...records.values()],
                            complete,
                            position.categories,
                        );
                    }
                } catch {
                    cache = false;
                }
            }
            loaded = true;
            if (!position) {
                const page = await request("media?limit=40");
                await commit(
                    page.items,
                    { after: page.sequence, cursor: null, snapshot: true },
                    true,
                );
                display(page.items, false);
            }
            let lastPaint = Date.now();
            while (position.snapshot) {
                const page = await request(
                    "snapshot?limit=100" +
                        (position.cursor
                            ? "&cursor=" + encodeURIComponent(position.cursor)
                            : ""),
                );
                await commit(page.items, {
                    after: position.after,
                    cursor: page.cursor,
                    snapshot: Boolean(page.cursor),
                });
                if (Date.now() - lastPaint > 2000) {
                    display([...records.values()], false);
                    lastPaint = Date.now();
                }
            }
            if (!complete) {
                let cursor = "";
                do {
                    const page = await request(
                        "categories" +
                            (cursor
                                ? "?cursor=" + encodeURIComponent(cursor)
                                : ""),
                    );
                    suggestions.push(...page.categories);
                    cursor = page.cursor;
                } while (cursor);
            } else suggestions = position.categories ?? suggestions;
            let dirty = !complete;
            do {
                const page = await request(
                    "changes?limit=100&after=" + position.after,
                );
                let expected = BigInt(position.after);
                for (const row of page.items)
                    if (BigInt(row.sequence) !== ++expected)
                        throw Object.assign(
                            Error("Change gap. Refreshing index."),
                            { status: 409 },
                        );
                if (!page.cursor && expected !== BigInt(page.sequence))
                    throw Object.assign(Error("Missing changes."), {
                        status: 409,
                    });
                if (page.items.length || !complete)
                    await commit(
                        page.items.map((i) => i.media),
                        {
                            after: String(expected),
                            complete: !page.cursor,
                            categories: suggestions,
                        },
                    );
                if (page.items.length) dirty = true;
                if (!page.cursor) break;
            } while (true);
            complete = true;
            if (dirty) display([...records.values()], true, suggestions);
        } catch (err) {
            if (err.status === 409) {
                position = null;
                records.clear();
                complete = false;
            }
            throw err;
        } finally {
            syncing = false;
        }
    }
    const current = async (id) => (await request("media/" + id)).media;
    const pending = namespace + "batch";
    let pendingMemory;
    async function remember(batch) {
        pendingMemory = batch;
        if (persist) {
            active();
            await put(pending, batch);
        }
    }
    async function cacheSaved(items) {
        active();
        merge(items);
        if (!cache) return;
        // Write through without advancing the sync watermark past unseen changes.
        try {
            await transaction("media", (store) => {
                for (const item of items) {
                    const key = namespace + item.id;
                    const previous = store.get(key);
                    previous.onsuccess = () => {
                        if (
                            !previous.result ||
                            BigInt(previous.result.sequence) <=
                                BigInt(item.sequence)
                        )
                            store.put(item, key);
                    };
                }
            });
        } catch {
            notice("Saved remotely. The local cache needs a refresh.");
        }
    }
    async function send(batch, progress = () => {}) {
        const saved = [];
        do {
            const result = await mutate("batches", batch);
            saved.push(
                ...result.results
                    .filter((r) => r.media && !r.error)
                    .map((r) => r.media),
            );
            batch.offset = result.offset;
            progress(batch.offset ?? batch.items.length);
            await remember(batch.offset === null ? null : batch);
        } while (batch.offset !== null);
        await cacheSaved(saved);
        return saved;
    }
    async function mutate(path, body, method = "POST") {
        for (let attempt = 0; ; attempt++) {
            try {
                return await request(path, body, method);
            } catch (error) {
                active();
                if (
                    attempt >= 2 ||
                    (error.status &&
                        ![429, 502, 503, 504].includes(error.status))
                )
                    throw error;
                await new Promise((resolve) =>
                    setTimeout(resolve, 250 * 2 ** attempt),
                );
            }
        }
    }
    async function save(changes, progress) {
        if (!navigator.onLine) throw Error("Reconnect before saving.");
        const items = changes.map(({ item, patch }) => ({
            id: item.id,
            revision: item.revision,
            operationId: crypto.randomUUID(),
            patch,
        }));
        if (items.length === 1) {
            const { id, ...edit } = items[0];
            const base = Object.fromEntries(
                Object.keys(edit.patch).map((k) => [k, changes[0].item[k]]),
            );
            if ("date" in edit.patch)
                base.dateOrigin = changes[0].item.dateOrigin;
            const { media } = await mutate(
                "media/" + id,
                { ...edit, base, catalogId, generation },
                "PATCH",
            );
            await cacheSaved([media]);
            return [media];
        }
        const batch = {
            batchId: crypto.randomUUID(),
            items,
            offset: 0,
            catalogId,
            generation,
        };
        if (persist ? await get(pending) : pendingMemory)
            throw Error("Resume the previous batch first.");
        await remember(batch);
        try {
            return await send(batch, progress);
        } catch (e) {
            if ([400, 409].includes(e.status)) await remember(null);
            throw e;
        }
    }
    async function resume() {
        const batch = persist ? await get(pending) : pendingMemory;
        if (batch) {
            await send(batch);
            notice("Resumed the previous batch.");
        }
    }
    const exclusive = (fn) =>
        navigator.locks ? navigator.locks.request(pending, fn) : fn();
    return {
        sync,
        current,
        save: (...args) => exclusive(() => save(...args)),
        resume: () => exclusive(resume),
        libraryId: id,
        duplicateKey: persist ? namespace + "duplicates" : undefined,
        ...previews(request, namespace, signal, persist),
    };
}

function previews(request, namespace, signal, persist) {
    const jobs = new Map(),
        queue = new Map();
    let bytes = 0;
    function sign(item, variant) {
        return new Promise((resolve, reject) => {
            if (!queue.has(variant)) {
                queue.set(variant, []);
                setTimeout(async () => {
                    const group = queue.get(variant);
                    queue.delete(variant);
                    while (group.length) {
                        const part = group.splice(0, 20);
                        try {
                            const { urls } = await request("media-urls", {
                                ids: [...new Set(part.map((j) => j.id))],
                                variant,
                            });
                            for (const job of part) {
                                const url = urls[job.id];
                                job.resolve(
                                    url?.startsWith("https://") ? url : null,
                                );
                            }
                        } catch (e) {
                            part.forEach((job) => job.reject(e));
                        }
                    }
                }, 10);
            }
            queue.get(variant).push({ id: item.id, resolve, reject });
        });
    }
    async function load(item, size, entry, key) {
        if (persist) {
            const hit = await transaction("previews", (s) => s.get(key)).catch(
                () => null,
            );
            if (hit) {
                signal.throwIfAborted();
                transaction("previews", (s) =>
                    s.put({ ...hit, time: Date.now() }, key),
                ).catch(() => {});
                return hit.blob;
            }
        }
        const url = await sign(item, String(size));
        if (!url) return null;
        const response = await fetch(url, {
            credentials: "omit",
            cache: "no-store",
            redirect: "error",
            signal,
            referrerPolicy: "no-referrer",
        });
        if (!response.ok) return null;
        const blob = await response.blob();
        const digest = await crypto.subtle.digest(
            "SHA-256",
            await blob.arrayBuffer(),
        );
        if (
            [...new Uint8Array(digest)]
                .map((b) => b.toString(16).padStart(2, "0"))
                .join("") !== entry.sha256
        )
            return null;
        signal.throwIfAborted();
        if (persist)
            try {
                await transaction("previews", (s) =>
                    s.put({ blob, time: Date.now() }, key),
                );
                bytes += blob.size;
                if (bytes >= 4 * 1024 * 1024) {
                    bytes = 0;
                    await trim();
                }
            } catch {
                await trim(true).catch(() => {});
            }
        return blob;
    }
    async function preview(item, size) {
        const entry = item.thumbnails?.[size];
        if (entry?.status !== "ready") return null;
        const key =
            namespace + [item.id, size, entry.recipe, entry.sha256].join(":");
        if (!jobs.has(key))
            jobs.set(
                key,
                load(item, size, entry, key).finally(() => jobs.delete(key)),
            );
        const blob = await jobs.get(key);
        return blob ? URL.createObjectURL(blob) : null;
    }
    return { preview, original: (item) => sign(item, "original") };
}

export async function trim(force = false) {
    const budget = Math.min(
        256 * 1024 * 1024,
        (await navigator.storage.estimate()).quota / 10,
    );
    await transaction("previews", (s) => {
        const cursor = s.openCursor(),
            entries = [];
        let total = 0;
        cursor.onsuccess = () => {
            const row = cursor.result;
            if (row) {
                const { blob, time } = row.value;
                entries.push({ key: row.key, time, size: blob.size });
                total += blob.size;
                row.continue();
            } else {
                const target = force ? Math.min(total / 2, budget) : budget;
                for (const entry of entries.sort((a, b) => a.time - b.time)) {
                    if (total <= target) break;
                    s.delete(entry.key);
                    total -= entry.size;
                }
            }
        };
    });
}
