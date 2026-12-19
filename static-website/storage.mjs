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
        request.onerror = () => reject(request.error);
    }));
}
export async function transaction(name, fn) {
    const tx = (await open()).transaction(name, "readwrite");
    return new Promise((resolve, reject) => {
        const result = fn(tx.objectStore(name));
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
    for (const table of ["media", "local", "previews"])
        await transaction(table, (s) => s.delete(range(id + ":")));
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
