import { test, beforeEach } from "node:test";
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { resolveObjectURL } from "node:buffer";
import { library, trim } from "../static-website/library.mjs";
import {
    clearLibrary,
    photoCaching,
    setPhotoCaching,
    writePreviews,
} from "../static-website/storage.mjs";

// Queue requests issued by success callbacks before committing, as IndexedDB does.
// The browser suite covers transaction isolation and rollback in real tabs.
const stores = { local: new Map(), media: new Map(), previews: new Map() };
const { previews } = stores;
function transaction() {
    const queue = [];
    function request(run) {
        const pending = {};
        queue.push(() => {
            pending.result = run();
            pending.onsuccess?.();
        });
        return pending;
    }
    const tx = {
        objectStore(name) {
            const data = stores[name];
            return {
                get: (key) => request(() => data.get(key)),
                put: (value, key) => request(() => data.set(key, value)),
                getAllKeys: () => request(() => [...data.keys()]),
                getAll: () => request(() => [...data.values()]),
                delete: (key) =>
                    request(() => {
                        if (typeof key === "string") return data.delete(key);
                        for (const k of data.keys())
                            if (k >= key.lower && k <= key.upper)
                                data.delete(k);
                    }),
            };
        },
    };
    queueMicrotask(() => {
        while (queue.length) queue.shift()();
        tx.oncomplete();
    });
    return tx;
}
globalThis.indexedDB = {
    open() {
        const request = { result: { transaction } };
        queueMicrotask(() => request.onsuccess());
        return request;
    },
};
globalThis.IDBKeyRange = { bound: (lower, upper) => ({ lower, upper }) };
const MiB = 1024 * 1024;
const hour = 3600000;
let quota;
beforeEach((t) => {
    for (const store of Object.values(stores)) store.clear();
    quota = 4096 * MiB;
    t.mock.getter(globalThis, "navigator", () => ({
        onLine: true,
        storage: { estimate: async () => ({ quota }) },
    }));
});
function image(bytes) {
    return {
        id: createHash("sha256").update(bytes).digest("hex"),
        kind: "image",
        size: bytes.length,
    };
}
const bytes = Buffer.from("abc");
const item = image(bytes);
const signed = "https://example.org/original";
function openLibrary(id = "one", generation = "1") {
    const variants = [];
    const view = library(
        {
            id,
            catalogId: "catalog",
            generation,
            persist: false,
            capabilities: ["download-original"],
        },
        async (path, { variant, ids }) => {
            assert.equal(path, "media-urls");
            variants.push(variant);
            return { urls: { [ids[0]]: "https://example.org/" + variant } };
        },
        new AbortController().signal,
    );
    return { ...view, variants };
}
async function verify(url, expected = bytes) {
    try {
        const blob = resolveObjectURL(url);
        assert(blob);
        assert.deepEqual(Buffer.from(await blob.arrayBuffer()), expected);
    } finally {
        URL.revokeObjectURL(url);
    }
}

test("10 MiB is inclusive, viewers share one transfer, and hits never extend the 24 hour lifetime", async (t) => {
    let now = Date.now();
    t.mock.method(Date, "now", () => now);
    const data = Buffer.alloc(10 * MiB, 42);
    const photo = image(data);
    const fetch = t.mock.method(
        globalThis,
        "fetch",
        async () => new Response(data),
    );
    const view = openLibrary();
    await setPhotoCaching(view.namespace, true);
    const urls = await Promise.all([view.photo(photo), view.photo(photo)]);
    assert.notEqual(urls[0], urls[1]);
    for (const url of urls) await verify(url, data);
    now += 23 * hour;
    await verify(await openLibrary().photo(photo), data);
    assert.equal(fetch.mock.callCount(), 1);
    const options = fetch.mock.calls[0].arguments[1];
    assert.equal(options.credentials, "omit");
    assert.equal(options.cache, "no-store");
    assert.equal(options.redirect, "error");
    assert.equal(options.referrerPolicy, "no-referrer");
    now += hour;
    await verify(await view.photo(photo), data);
    assert.deepEqual(view.variants, ["original", "original"]);
    assert.equal(fetch.mock.callCount(), 2);
});

test("opt-out, invalid sizes, movies, metadata probes and explicit actions use signed delivery", async (t) => {
    const fetch = t.mock.method(
        globalThis,
        "fetch",
        async () => new Response(bytes),
    );
    const view = openLibrary();
    assert.equal(await photoCaching(view.namespace), false);
    assert.equal(await view.photo(item), signed);
    await setPhotoCaching(view.namespace, true);
    for (const size of [0, -1, 0.5, 10 * MiB + 1])
        assert.equal(await view.photo({ ...item, size }), signed);
    const video = { ...item, kind: "video" };
    assert.equal(await view.photo(video), signed);
    assert.equal(fetch.mock.callCount(), 0);
    await verify(await view.photo(item));
    assert.equal(await view.original(item), signed);
    assert.equal(await view.original(video), signed);
    assert.equal(await view.download(item.id), "https://example.org/download");
    assert.equal(fetch.mock.callCount(), 1);
    assert.deepEqual(view.variants.slice(-3), [
        "original",
        "original",
        "download",
    ]);
});

test("a corrupt hit is removed, truncated, excessive and changed bodies fail, and a retry can succeed", async (t) => {
    const responses = [bytes, "ab", "abcd", "xyz", bytes];
    t.mock.method(
        globalThis,
        "fetch",
        async () => new Response(responses.shift()),
    );
    const view = openLibrary();
    await setPhotoCaching(view.namespace, true);
    await verify(await view.photo(item));
    const entry = [...previews.values()][0];
    assert.equal(entry.original, true);
    assert(!JSON.stringify(entry).includes(signed));
    entry.blob = new Blob(["bad"]);
    for (let i = 0; i < 3; i++) {
        await assert.rejects(
            view.photo(item),
            /verification failed|exceeds catalog size/,
        );
        assert.equal(previews.size, 0);
    }
    await verify(await view.photo(item));
    assert.equal(view.variants.length, 5);
});

test("unknown or insufficient quota allows display and CORS denial uses direct delivery", async (t) => {
    const view = openLibrary();
    await setPhotoCaching(view.namespace, true);
    let deny = false;
    t.mock.method(globalThis, "fetch", async () => {
        if (deny) throw TypeError("Blocked");
        return new Response(bytes);
    });
    for (quota of [undefined, 20]) {
        await verify(await view.photo(item));
        assert.equal(previews.size, 0);
    }
    deny = true;
    assert.equal(await view.photo(item), signed);
    assert.equal(previews.size, 0);
});

for (const forget of [true, false])
    test(
        (forget ? "Forget" : "Disable and re-enable") +
            " blocks late writes and preserves other connectors",
        async (t) => {
            const a = openLibrary(),
                b = openLibrary("two");
            await setPhotoCaching(a.namespace, true);
            assert.equal(
                await photoCaching(openLibrary("one", "2").namespace),
                false,
            );
            assert.equal(await photoCaching(b.namespace), false);
            await setPhotoCaching(b.namespace, true);
            let pause = false;
            const started = Promise.withResolvers();
            const finish = Promise.withResolvers();
            t.mock.method(globalThis, "fetch", async () => {
                if (pause) {
                    started.resolve();
                    await finish.promise;
                }
                return new Response(bytes);
            });
            await verify(await b.photo(item));
            pause = true;
            const pending = a.photo(item);
            await started.promise;
            if (forget) await clearLibrary("one");
            else await setPhotoCaching(a.namespace, false);
            assert.equal(await photoCaching(a.namespace), false);
            await setPhotoCaching(a.namespace, true);
            finish.resolve();
            await verify(await pending);
            assert.equal(previews.size, 1);
            await verify(await b.photo(item));
            assert.equal(b.variants.length, 1);
            await verify(await a.photo(item));
            assert.equal(a.variants.length, 2);
            await setPhotoCaching(a.namespace, false);
            assert.equal(previews.size, 1);
        },
    );

test("expiry runs before LRU originals, then previews under the shared quota", async () => {
    const now = Date.now(),
        blob = new Blob([bytes]);
    previews.set("old preview", { blob, time: 1 });
    previews.set("new preview", { blob, time: 2 });
    previews.set("old original", {
        blob,
        time: 3,
        original: true,
        inserted: now,
    });
    previews.set("new original", {
        blob,
        time: 4,
        original: true,
        inserted: now,
    });
    previews.set("expired", {
        blob,
        time: 5,
        original: true,
        inserted: now - 24 * hour,
    });
    for (const key of [
        "expired",
        "old original",
        "new original",
        "old preview",
    ]) {
        quota = (previews.size - 1) * blob.size * 10;
        await trim();
        assert(!previews.has(key));
        assert.equal(previews.size, quota / 30);
    }
    assert(previews.has("new preview"));
});

test("closing the last viewer aborts its private fetch", async (t) => {
    const view = openLibrary();
    await setPhotoCaching(view.namespace, true);
    const started = Promise.withResolvers();
    t.mock.method(
        globalThis,
        "fetch",
        (_url, { signal }) =>
            new Promise((resolve, reject) => {
                started.resolve(signal);
                signal.addEventListener("abort", () => reject(signal.reason));
            }),
    );
    const viewer = new AbortController();
    const pending = view.photo(item, viewer.signal);
    const transfer = await started.promise;
    viewer.abort();
    await assert.rejects(pending, { name: "AbortError" });
    assert(transfer.aborted);
    assert.equal(previews.size, 0);
});

test("writing even a small preview evicts an original first when the budget is full", async (t) => {
    quota = 10 * item.size;
    const view = openLibrary();
    await setPhotoCaching(view.namespace, true);
    t.mock.method(globalThis, "fetch", async () => new Response(bytes));
    await verify(await view.photo(item));
    assert.equal(previews.size, 1);
    const cached = openLibrary("two");
    await writePreviews(
        [[cached.namespace + "preview", new Blob([bytes])]],
        new AbortController().signal,
    );
    assert.equal(previews.size, 1);
    assert([...previews.keys()][0].startsWith(cached.namespace));
    await verify(await view.photo(item));
    assert.equal(view.variants.length, 2);
    assert.equal(previews.size, 1);
    assert([...previews.keys()][0].startsWith(cached.namespace));
});

test("a stale tab cannot publish its changes as completion of another tab's partial snapshot", async () => {
    const config = {
        id: "one",
        catalogId: "catalog",
        generation: "1",
        persist: true,
    };
    const view = (request) =>
        library(config, request, new AbortController().signal);
    let sequence = 9;
    const stale = view(async (path) => {
        if (sequence === 9) return { items: [], sequence: "9" };
        const id = sequence === 10 ? "removed" : "later";
        assert.equal(path, "changes?limit=100&after=" + (sequence - 1));
        const value = String(sequence);
        return {
            items: [
                {
                    sequence: value,
                    media: { id, sequence: value, deleted: true },
                },
            ],
            sequence: value,
        };
    });
    const key = stale.namespace + "state";
    const original = { after: "9", complete: true };
    stores.media.set(key, original);
    for (const id of ["removed", "later", "other"])
        stores.media.set(stale.namespace + id, { id, sequence: "9" });
    const display = () => {};
    await stale.sync(display);
    const first = Array.from({ length: 40 }, (_, i) => ({
        id: "id-" + i,
        sequence: "9",
    }));
    const rebuilding = view(async (path) => {
        if (path.startsWith("changes"))
            throw Object.assign(Error("Gap"), { status: 409 });
        if (path.startsWith("media?")) return { items: first, sequence: "10" };
        throw Error("Interrupted");
    });
    await assert.rejects(rebuilding.sync(display), /Gap/);
    await assert.rejects(rebuilding.sync(display), /Interrupted/);
    const partial = stores.media.get(key);
    assert.equal(partial.snapshot, true);
    assert.equal(partial.after, "10");
    for (sequence of [10, 11]) {
        await stale.sync(display);
        assert.deepEqual(stores.media.get(key), partial);
    }
    const resumed = view(async (path) => {
        if (path.startsWith("snapshot"))
            return { items: [{ id: "other", sequence: "9" }], cursor: null };
        if (path === "categories") return { categories: [] };
        return {
            items: [
                {
                    sequence: "11",
                    media: { id: "later", sequence: "11", deleted: true },
                },
            ],
            sequence: "11",
        };
    });
    const paints = [];
    await resumed.sync((rows, complete) =>
        paints.push([rows.length, Boolean(complete)]),
    );
    assert.deepEqual(paints, [
        [40, false],
        [41, true],
    ]);
    assert.equal(stores.media.get(key).complete, true);
    assert.equal(stores.media.get(key).after, "11");
});

test("a cached first paint reads the completeness flag and its rows in one transaction", async (t) => {
    const view = library(
        { id: "one", catalogId: "catalog", generation: "1", persist: true },
        async () => {
            throw Error("Offline");
        },
        new AbortController().signal,
    );
    const state = view.namespace + "state";
    const key = view.namespace + "old";
    stores.media.set(state, { after: "9", complete: true });
    stores.media.set(key, { id: "old", sequence: "9" });
    const replace = () => {
        stores.media.delete(key);
        stores.media.set(state, { after: "10", snapshot: true });
        stores.media.set(view.namespace + "partial", {
            id: "partial",
            sequence: "10",
        });
    };
    // Replace the snapshot immediately after the first media transaction.
    for (const method of ["get", "values"]) {
        const read = stores.media[method].bind(stores.media);
        t.mock.method(stores.media, method, (...args) => {
            queueMicrotask(replace);
            return read(...args);
        });
    }
    const paints = [];
    await assert.rejects(
        view.sync((rows, complete) =>
            paints.push([rows.map((row) => row.id), complete]),
        ),
        /Offline/,
    );
    assert.deepEqual(paints, [[["old"], true]]);
    assert.equal(stores.media.has(key), false);
});

test("a stale snapshot page cannot advance a different snapshot at the same cursor", async () => {
    const view = library(
        { id: "one", catalogId: "catalog", generation: "1", persist: true },
        async (path) => {
            if (!path.startsWith("snapshot")) throw Error("Interrupted");
            stores.media.set(key, replacement);
            return { items: [{ id: "obsolete", sequence: "8" }], cursor: null };
        },
        new AbortController().signal,
    );
    const key = view.namespace + "state";
    const original = {
        after: "9",
        snapshot: true,
        cursor: "page",
        checkpoint: "old",
    };
    const replacement = { ...original, checkpoint: "new" };
    stores.media.set(key, original);
    await assert.rejects(
        view.sync(() => {}),
        /Interrupted/,
    );
    assert.deepEqual(stores.media.get(key), replacement);
    assert(!stores.media.has(view.namespace + "obsolete"));
});
