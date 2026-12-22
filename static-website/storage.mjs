import aes from "simple-free-encryption-tool/src/sealed-message.js";
let db;
function open() {
    return (db ??= new Promise((resolve, reject) => {
        const request = indexedDB.open("photo-gallery", 1);
        request.onupgradeneeded = () => {
            for (const name of ["local", "media", "previews"])
                request.result.createObjectStore(name);
        };
        request.onsuccess = () => resolve(request.result);
        request.onerror = () => {
            db = undefined;
            reject(request.error);
        };
    }));
}
export async function transaction(name, fn) {
    const tx = (await open()).transaction(name, "readwrite");
    return new Promise((resolve, reject) => {
        let result;
        try {
            result = fn(Array.isArray(name) ? tx : tx.objectStore(name));
        } catch (error) {
            tx.abort();
            reject(error);
            return;
        }
        tx.oncomplete = () => resolve(result?.result);
        tx.onabort = () =>
            reject(
                tx.error ?? Error("Device storage transaction interrupted."),
            );
    });
}
export const get = (key) => transaction("local", (s) => s.get(key));
export const put = (key, value) =>
    transaction("local", (s) => s.put(value, key));
export const range = (key) => IDBKeyRange.bound(key, key + "\uffff");
export async function clearLibrary(id) {
    const tables = ["media", "local", "previews"];
    await transaction(tables, (tx) => {
        for (const table of tables)
            tx.objectStore(table).delete(range(id + ":"));
    });
}

const consentKey = (namespace) => namespace + "photoCaching";
const removalKey = (namespace, id) => namespace + "removed:" + id;
export function reconcilePreviews(tx, namespace, records, items, sequence) {
    const local = tx.objectStore("local");
    const store = tx.objectStore("previews");
    const keys = store.getAllKeys(range(namespace));
    const updates = new Map(items.map((item) => [item.id, item]));
    keys.onsuccess = () => {
        for (const key of keys.result) {
            const id = key.startsWith(originals(namespace))
                ? key.slice(originals(namespace).length)
                : key.slice(namespace.length).split(":")[0];
            const known = updates.get(id) ?? records.get(id);
            if (!known || known.deleted) {
                store.delete(key);
                local.put(sequence, removalKey(namespace, id));
            }
        }
    };
    // Downloads signed before this snapshot cannot write back after reconciliation.
    const key = consentKey(namespace);
    const consent = local.get(key);
    consent.onsuccess = () => {
        if (consent.result) local.put(crypto.randomUUID(), key);
    };
}
export function evictRemoved(tx, namespace, item) {
    const store = tx.objectStore("previews");
    store.delete(range(namespace + item.id + ":"));
    store.delete(originals(namespace) + item.id);
    ifCurrent(tx, namespace, item, () =>
        tx
            .objectStore("local")
            .put(item.sequence, removalKey(namespace, item.id)),
    );
}

export function ifCurrent(tx, namespace, item, write) {
    const removed = tx.objectStore("local").get(removalKey(namespace, item.id));
    removed.onsuccess = () => {
        if (
            !removed.result ||
            BigInt(removed.result) < BigInt(item.sequence ?? 0)
        )
            write();
    };
}
const originals = (namespace) => namespace + "original:";
const photoLifetime = 24 * 60 * 60 * 1000;
const mediaStores = ["local", "previews"];

export async function photoCaching(namespace) {
    return Boolean(await get(consentKey(namespace)));
}

export async function setPhotoCaching(namespace, enabled) {
    await transaction(mediaStores, (tx) => {
        const local = tx.objectStore("local");
        if (enabled) local.put(crypto.randomUUID(), consentKey(namespace));
        else {
            local.delete(consentKey(namespace));
            tx.objectStore("previews").delete(range(originals(namespace)));
        }
    });
}

function expired(entry, now) {
    return (
        entry.original &&
        (!Number.isFinite(entry.inserted) ||
            entry.inserted > now ||
            now - entry.inserted >= photoLifetime)
    );
}

export async function readPhoto(namespace, id) {
    const key = originals(namespace) + id;
    let revision, blob;
    await transaction(mediaStores, (tx) => {
        const consent = tx.objectStore("local").get(consentKey(namespace));
        consent.onsuccess = () => {
            revision = consent.result;
            if (!revision) return;
            const store = tx.objectStore("previews");
            const hit = store.get(key);
            hit.onsuccess = () => {
                const entry = hit.result;
                if (!entry) return;
                const time = Date.now();
                if (!entry.original || expired(entry, time)) store.delete(key);
                else {
                    blob = entry.blob;
                    store.put({ ...entry, time }, key);
                }
            };
        };
    });
    return { revision, blob, key, namespace };
}

async function mediaBudget() {
    try {
        const { quota } = await navigator.storage.estimate();
        if (Number.isFinite(quota) && quota > 0)
            return Math.min(256 * 1024 * 1024, quota / 10);
    } catch {
        // The browser can deny estimates even when IndexedDB is readable.
    }
}

function evict(store, budget, force) {
    const keys = store.getAllKeys();
    const values = store.getAll();
    values.onsuccess = () => {
        const now = Date.now();
        const entries = [];
        let total = 0;
        values.result.forEach((entry, index) => {
            const key = keys.result[index];
            if (
                !Number.isSafeInteger(entry?.blob?.size) ||
                expired(entry, now)
            ) {
                store.delete(key);
                return;
            }
            const size = entry.blob.size;
            total += size;
            entries.push({
                key,
                time: entry.time,
                original: Boolean(entry.original),
                size,
            });
        });
        if (budget === undefined) return;
        const target = force ? Math.min(total / 2, budget) : budget;
        if (total <= target) return;
        entries.sort(
            (a, b) =>
                Number(b.original) - Number(a.original) || a.time - b.time,
        );
        for (const entry of entries) {
            if (total <= target) break;
            store.delete(entry.key);
            total -= entry.size;
        }
    };
}

export async function trim(force = false) {
    const budget = await mediaBudget();
    await transaction("previews", (store) => evict(store, budget, force));
}

export async function writePreviews(batch, signal, namespace) {
    const budget = await mediaBudget();
    if (budget === undefined || signal.aborted) return;
    await transaction([...mediaStores, "media"], (tx) => {
        if (signal.aborted) return;
        const store = tx.objectStore("previews");
        const time = Date.now();
        for (const [key, blob, item] of batch) {
            if (blob.size > budget) continue;
            const save = () => store.put({ blob, time }, key);
            if (item) {
                const current = tx
                    .objectStore("media")
                    .get(namespace + item.id);
                current.onsuccess = () => {
                    if (current.result?.sequence === item.sequence) save();
                };
            } else save();
        }
        // Queue the budget scan after conditional writes from removal checks.
        tx.objectStore("local").get(consentKey(namespace)).onsuccess = () =>
            evict(store, budget, false);
    });
}

// Serialize with disable and Forget. A new opt-in cannot authorize an old download.
export async function writePhoto(
    { namespace, key, revision },
    blob,
    signal,
    item,
) {
    const budget = await mediaBudget();
    if (blob && (budget === undefined || blob.size > budget)) return;
    await transaction(mediaStores, (tx) => {
        const consent = tx.objectStore("local").get(consentKey(namespace));
        consent.onsuccess = () => {
            if (signal.aborted || !revision || consent.result !== revision)
                return;
            const store = tx.objectStore("previews");
            if (!blob) {
                store.delete(key);
                return;
            }
            const time = Date.now();
            const save = () => {
                store.put({ blob, time, inserted: time, original: true }, key);
                evict(store, budget, false);
            };
            if (item) ifCurrent(tx, namespace, item, save);
            else save();
        };
    });
}

// Compare and replace inside one transaction so a stale tab cannot erase another edit.
export async function saveLinks(key, version, links) {
    let saved = false;
    await transaction("local", (store) => {
        const request = store.get(key);
        request.onsuccess = () => {
            if ((request.result?.version ?? 0) !== version) return;
            store.put({ version: version + 1, links }, key);
            saved = true;
        };
    });
    return saved;
}
const interval = 6 * 60 * 60 * 1000;
const resumeInterval = 30000;
export const due = (last, now, resume = false) =>
    last === undefined ||
    last > now ||
    now - last >= (resume ? resumeInterval : interval);
export async function reserve(now, resume = false) {
    let ok = false;
    await transaction("local", (s) => {
        const req = s.get("lastAttempt");
        req.onsuccess = () => {
            if (due(req.result, now, resume)) {
                ok = true;
                s.put(now, "lastAttempt");
            }
        };
    });
    return ok;
}
const enc = new TextEncoder();
export async function secret(value, password, unlock = false, endpoint = "") {
    const salt = unlock
        ? new Uint8Array(value.salt)
        : crypto.getRandomValues(new Uint8Array(16));
    const base = await crypto.subtle.importKey(
        "raw",
        enc.encode(password),
        "PBKDF2",
        false,
        ["deriveKey"],
    );
    const key = await crypto.subtle.deriveKey(
        { name: "PBKDF2", hash: "SHA-256", salt, iterations: 600000 },
        base,
        { name: "AES-GCM", length: 256 },
        false,
        ["encrypt", "decrypt"],
    );
    if (!unlock) {
        const sealed = await aes.seal(key, JSON.stringify({ endpoint, value }));
        return { salt: [...salt], sealed };
    }
    if (value.sealed) {
        const payload = JSON.parse(await aes.open(key, value.sealed));
        if (payload.endpoint !== endpoint)
            throw Error("Saved endpoint changed.");
        return payload.value;
    }
    // Existing gallery releases authenticated the endpoint as additional data.
    const opts = {
        name: "AES-GCM",
        iv: new Uint8Array(value.iv),
        additionalData: enc.encode(endpoint),
    };
    return new TextDecoder().decode(
        await crypto.subtle.decrypt(opts, key, new Uint8Array(value.data)),
    );
}

// Read and conditionally write in the same transaction, even without Web Locks.
export async function updateLocal(key, signal, update) {
    let value, failure;
    try {
        await transaction("local", (store) => {
            const read = store.get(key);
            read.onsuccess = () => {
                if (signal.aborted) return;
                try {
                    value = update(read.result, store);
                } catch (error) {
                    // A synchronous failure after queued writes must roll back the entire checkpoint.
                    failure = error;
                    try {
                        store.transaction.abort();
                    } catch (abortError) {
                        if (abortError.name !== "InvalidStateError")
                            failure = abortError;
                    }
                }
            };
        });
    } catch (error) {
        throw failure ?? error;
    }
    signal.throwIfAborted();
    if (failure) throw failure;
    return value;
}
