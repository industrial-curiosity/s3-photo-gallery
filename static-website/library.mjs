import { delivery } from "./actions.mjs";
import {
    get,
    put,
    range,
    transaction,
    writePreviews,
    evictRemoved,
    ifCurrent,
    reconcilePreviews,
    readPhoto,
    writePhoto,
    trim,
} from "./storage.mjs";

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
            throw Object.assign(
                Error("Library identity changed. Reconnect before using it."),
                { identity: true },
            );
        return result;
    };
}
export function library(config, request, signal, notice) {
    const { id, catalogId, generation, persist } = config;
    const namespace = [id, catalogId, generation, ""].join(":");
    trim().catch(() => {});
    const records = new Map();
    let suggestions = [];
    let complete = false,
        syncing = false,
        cache = persist,
        position,
        previousCheckpoint,
        loaded = false;
    const active = () => signal.throwIfAborted();
    const removed = new Map();
    const currentItem = (item) =>
        !removed.has(item.id) ||
        removed.get(item.id) < BigInt(item.sequence ?? 0);
    const available = (item) =>
        currentItem(item) && (!loaded || records.has(item.id));
    function merge(items) {
        for (const item of items) {
            const old = records.get(item.id);
            if (
                !currentItem(item) ||
                (old && BigInt(old.sequence) > BigInt(item.sequence))
            )
                continue;
            if (item.deleted) {
                removed.set(item.id, BigInt(item.sequence));
                records.delete(item.id);
            } else records.set(item.id, item);
        }
    }
    async function commit(items, next, reset = false) {
        active();
        if (cache) next.checkpoint = crypto.randomUUID();
        const deletions = items.filter((item) => item.deleted);
        const reconcile = !complete && next.complete;
        if (
            cache ||
            deletions.length ||
            (reconcile && typeof indexedDB !== "undefined")
        )
            try {
                await transaction(["media", "local", "previews"], (tx) => {
                    const store = tx.objectStore("media");
                    const state = store.get(namespace + "state");
                    state.onsuccess = () => {
                        if (signal.aborted) return;
                        // A rebuild can replace a complete index at the same
                        // sequence. Only advance the checkpoint we read.
                        const stored = state.result;
                        const matches =
                            stored?.checkpoint ===
                                previousCheckpoint?.checkpoint &&
                            stored?.after === previousCheckpoint?.after &&
                            stored?.cursor === previousCheckpoint?.cursor &&
                            stored?.snapshot === previousCheckpoint?.snapshot &&
                            stored?.complete === previousCheckpoint?.complete;
                        const advance =
                            cache &&
                            matches &&
                            BigInt(stored?.after ?? 0) <= BigInt(next.after);
                        if (reset && advance) store.delete(range(namespace));
                        if (reconcile && (advance || (!cache && !stored)))
                            reconcilePreviews(
                                tx,
                                namespace,
                                records,
                                items,
                                next.after,
                            );
                        for (const item of advance ? items : deletions) {
                            const key = namespace + item.id;
                            const prior = store.get(key);
                            prior.onsuccess = () => {
                                if (
                                    prior.result &&
                                    BigInt(prior.result.sequence) >
                                        BigInt(item.sequence)
                                )
                                    return;
                                if (item.deleted) {
                                    store.delete(key);
                                    evictRemoved(tx, namespace, item);
                                } else
                                    ifCurrent(tx, namespace, item, () =>
                                        store.put(item, key),
                                    );
                            };
                        }
                        if (advance) store.put(next, namespace + "state");
                    };
                });
            } catch {
                active();
                cache = false;
                notice?.("Device storage full. Working in memory.");
            }
        active();
        merge(items);
        previousCheckpoint = next;
        position = next;
    }
    async function sync(display, observe = () => {}) {
        if (syncing) return false;
        syncing = true;
        try {
            if (!loaded && cache) {
                try {
                    const data = await transaction("media", (s) =>
                        s.getAll(range(namespace)),
                    );
                    position = data.find(
                        (value) => !value.id && value.after !== undefined,
                    );
                    previousCheckpoint = position;
                    if (position) {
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
                suggestions = [];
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
                if (page.items.length) {
                    dirty = true;
                    if (
                        page.cursor &&
                        page.items.some((row) => row.media.deleted)
                    ) {
                        complete = false;
                        observe(null);
                        display([...records.values()], false);
                    }
                }
                if (!page.cursor) break;
            } while (true);
            complete = true;
            observe(records, position.after);
            if (dirty) display([...records.values()], true, suggestions);
            return true;
        } catch (err) {
            if (err.status === 409) {
                observe(null);
                position = null;
                display([], false);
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
            await transaction(["media", "local"], (tx) => {
                const store = tx.objectStore("media");
                for (const item of items) {
                    const key = namespace + item.id;
                    const previous = store.get(key);
                    previous.onsuccess = () => {
                        if (
                            !previous.result ||
                            BigInt(previous.result.sequence) <=
                                BigInt(item.sequence)
                        )
                            ifCurrent(tx, namespace, item, () =>
                                store.put(item, key),
                            );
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
                active();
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
    const actions = delivery(config, namespace, signal, mutate, cacheSaved);
    async function save(changes, progress = () => {}, options = {}) {
        if (!navigator.onLine) throw Error("Reconnect before saving.");
        if (!changes.length) return [];
        if (changes.length === 1 && !options.token) {
            if (await actions.read())
                throw Error("Resume the previous action first.");
            const [{ item, patch }] = changes;
            const { id, revision } = item;
            const edit = { revision, patch, operationId: crypto.randomUUID() };
            const base = Object.fromEntries(
                Object.keys(edit.patch).map((k) => [k, item[k]]),
            );
            if ("date" in edit.patch) base.dateOrigin = item.dateOrigin;
            const { media } = await mutate(
                "media/" + id,
                { ...edit, base, catalogId, generation },
                "PATCH",
            );
            await cacheSaved([media]);
            return [media];
        }
        let action;
        try {
            if (persist ? await get(pending) : pendingMemory)
                throw Error("Resume the previous batch first.");
            action = await actions.admit(changes, {
                token: crypto.randomUUID(),
                ...options,
            });
        } catch (error) {
            active();
            throw Object.assign(error ?? Error("Admission failed."), {
                admission: true,
            });
        }
        let result;
        try {
            result = await actions.run(action, progress, options.unchanged);
        } catch (error) {
            active();
            throw Object.assign(error ?? Error("Checkpoint interrupted."), {
                recoverable: true,
            });
        }
        if (!result) throw Error("Refresh to reconcile the completed action.");
        if (options.complete) options.complete(result);
        else await actions.acknowledge(result.summary);
        return result.saved;
    }
    async function resume(token, progress = () => {}) {
        const batch = persist ? await get(pending) : pendingMemory;
        if (batch) {
            await send(batch);
            notice("Resumed the previous batch.");
        }
        const action = await actions.read();
        if (action) {
            const result = await actions.run(action, progress, []);
            if (action.token === token) return result;
        }
        const result = await actions.finish(token);
        if (result) {
            result.saved = result.results
                .filter((row) => !row.error)
                .map((row) => row.media);
            await cacheSaved(result.saved);
        }
        return result;
    }
    async function download(id) {
        active();
        if (!navigator.onLine) throw Error("Offline");
        const item = records.get(id);
        const { urls } = await request("media-urls", {
            ids: [id],
            variant: "download",
            catalogId,
            generation,
        });
        active();
        if (item && !available(item)) throw Error("Item removed.");
        const url = new URL(urls?.[id]);
        if (url.protocol !== "https:" || url.username || url.password)
            throw Error("Invalid download link");
        return url.href;
    }
    const exclusive = (fn) =>
        navigator.locks ? navigator.locks.request(pending, fn) : fn();
    return {
        sync,
        current,
        // A backup can be opened before the change feed reaches it. Keep the
        // normal removal guard and leave the sync checkpoint untouched.
        backupRecord(item) {
            active();
            merge([item]);
            const record = records.get(item.id);
            if (!record || record.cloudTrashed) throw Error("Item unavailable");
            return record;
        },
        save: (...args) => exclusive(() => save(...args)),
        // A suspended window may own the edit lock. Only its owner can
        // replay edits. Other windows can browse and retry on next refresh.
        resume: (...args) => navigator.locks
            ? navigator.locks.request(pending, { ifAvailable: true }, (lock) =>
                  lock ? resume(...args) : undefined,
              )
            : resume(...args),
        acknowledge: actions.acknowledge,
        namespace,
        persist,
        libraryId: id,
        duplicateKey: persist ? namespace + "duplicates" : undefined,
        download: config.capabilities?.includes("download-original")
            ? download
            : undefined,
        async trash(display, observe) {
            if (
                !navigator.onLine ||
                !complete ||
                !(await sync(display, observe)) ||
                !complete
            )
                throw Error("Wait for the library to finish syncing.");
            if (
                (persist ? await get(pending) : pendingMemory) ||
                (await actions.read())
            )
                throw Error("Finish pending edits first.");
            active();
            return records;
        },
        ...previews(request, namespace, signal, () => persist && loaded, available),
    };
}

function previews(request, namespace, signal, cacheReady, currentItem) {
    const jobs = new Map(),
        queue = new Map();
    // Share one budget scan among previews finishing together.
    const pending = new Map();
    let scheduled = false;
    function storePreview(key, blob, item) {
        pending.set(key, [key, blob, item]);
        if (scheduled) return;
        scheduled = true;
        setTimeout(async () => {
            const batch = [...pending.values()];
            pending.clear();
            scheduled = false;
            try {
                await writePreviews(batch, signal, namespace);
            } catch {
                await trim(true).catch(() => {});
            }
        }, 250);
    }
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
        if (cacheReady()) {
            const hit = await transaction("previews", (s) => s.get(key)).catch(
                () => null,
            );
            if (hit) {
                signal.throwIfAborted();
                return hit.blob;
            }
        }
        const url = await sign(item, String(size));
        if (!url) return null;
        const response = await fetchMedia(url, signal);
        if (!response.ok) return null;
        const blob = await response.blob();
        if (!(await matches(blob, entry.sha256))) return null;
        signal.throwIfAborted();
        if (cacheReady() && currentItem(item)) storePreview(key, blob, item);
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
        return blob && currentItem(item) ? URL.createObjectURL(blob) : null;
    }
    const original = async (item) => {
        const url = await sign(item, "original");
        return currentItem(item) ? url : null;
    };
    const photo = photoViewer(namespace, signal, original);
    return {
        preview,
        original,
        async photo(item, viewer) {
            const url = await photo(item, viewer);
            if (currentItem(item)) return url;
            if (url?.startsWith("blob:")) URL.revokeObjectURL(url);
            return null;
        },
    };
}

export { trim };

function fetchMedia(url, signal) {
    return fetch(url, {
        credentials: "omit",
        cache: "no-store",
        redirect: "error",
        signal,
        referrerPolicy: "no-referrer",
    });
}

async function matches(blob, id) {
    const digest = await crypto.subtle.digest(
        "SHA-256",
        await blob.arrayBuffer(),
    );
    return (
        [...new Uint8Array(digest)]
            .map((b) => b.toString(16).padStart(2, "0"))
            .join("") === id
    );
}

const maxPhotoSize = 10 * 1024 * 1024;
async function verifiedPhoto(response, item, signal) {
    if (!response.ok || !response.body)
        throw Error("Photo unavailable. Try reopening it.");
    const reader = response.body.getReader();
    const bytes = new Uint8Array(item.size);
    let offset = 0;
    const declared = response.headers.get("Content-Length");
    if (declared !== null && Number(declared) !== item.size) {
        await reader.cancel();
        throw Error("Unexpected photo size. Try reopening it.");
    }
    while (true) {
        const { done, value } = await reader.read();
        if (done) break;
        if (offset + value.length > item.size) {
            await reader.cancel();
            throw Error("Photo exceeds catalog size. Try reopening it.");
        }
        bytes.set(value, offset);
        offset += value.length;
    }
    signal.throwIfAborted();
    const blob = new Blob([bytes], {
        type: response.headers.get("Content-Type") || "",
    });
    if (offset !== item.size || !(await matches(blob, item.id)))
        throw Error("Photo verification failed. Try reopening it.");
    return blob;
}

async function loadPhoto(namespace, item, signal, original) {
    const cached = await readPhoto(namespace, item.id).catch(() => null);
    signal.throwIfAborted();
    if (!cached?.revision) return original(item);
    if (cached.blob) {
        if (
            cached.blob instanceof Blob &&
            cached.blob.size === item.size &&
            (await matches(cached.blob, item.id).catch(() => false))
        )
            return cached.blob;
        await writePhoto(cached, null, signal).catch(() => {});
    }
    signal.throwIfAborted();
    const url = await original(item);
    signal.throwIfAborted();
    if (!url) throw Error("Original photo link unavailable. Try reopening it.");
    let response;
    try {
        response = await fetchMedia(url, signal);
    } catch {
        signal.throwIfAborted();
        // A signed image can still render directly when CORS blocks fetch.
        return url;
    }
    const blob = await verifiedPhoto(response, item, signal);
    signal.throwIfAborted();
    await writePhoto(cached, blob, signal, item).catch(() => {});
    return blob;
}

function photoViewer(namespace, session, original) {
    const jobs = new Map();
    return async (item, viewer = session) => {
        const signal = AbortSignal.any([session, viewer]);
        signal.throwIfAborted();
        if (!navigator.onLine) throw Error("Offline");
        if (
            item.kind !== "image" ||
            !Number.isSafeInteger(item.size) ||
            item.size <= 0 ||
            item.size > maxPhotoSize ||
            !/^[a-f0-9]{64}$/.test(item.id)
        )
            return original(item);

        const key = item.id + ":" + item.size;
        let job = jobs.get(key);
        if (!job) {
            const controller = new AbortController();
            job = {
                controller,
                users: 0,
                result: loadPhoto(namespace, item, controller.signal, original),
            };
            jobs.set(key, job);
        }
        job.users++;
        // Each viewer owns its URL. Only the last departure cancels the transfer.
        const release = () => {
            if (--job.users === 0) {
                jobs.delete(key);
                job.controller.abort();
            }
        };
        signal.addEventListener("abort", release, { once: true });
        try {
            const result = await job.result;
            signal.throwIfAborted();
            return result instanceof Blob
                ? URL.createObjectURL(result)
                : result;
        } finally {
            signal.removeEventListener("abort", release);
            if (!signal.aborted) release();
        }
    };
}
