import { test } from "node:test";
import assert from "node:assert/strict";
import { freezeTrash, purges } from "../static-website/purges.mjs";
import { library } from "../static-website/library.mjs";
import { estimates } from "../static-website/usage.mjs";

const config = {
    catalogId: "catalog",
    generation: "1",
    id: "one",
    label: "Family",
    persist: false,
};
const signal = new AbortController().signal;
function trash(count) {
    const records = new Map();
    for (let i = 0; i < count; i++) {
        const id = i.toString(16).padStart(64, "0");
        records.set(id, {
            id,
            sequence: "1",
            revision: "r" + i,
            size: 10000000,
            cloudTrashed: true,
        });
    }
    return records;
}
function journal() {
    let pending = [];
    return {
        start(parts) {
            pending = structuredClone(parts);
        },
        read() {
            return structuredClone(pending);
        },
        finish(id, results) {
            const index = pending.findIndex((part) => part.id === id);
            pending[index] = { id, results };
            if (pending.every((part) => part.results)) pending = [];
        },
    };
}
test("Trash confirmation freezes unique selected revisions and labels unknown sizes and versions", () => {
    const records = trash(25);
    const [one, two] = records.values();
    const { parts, message } = freezeTrash(config, records, [
        one.id,
        two.id,
        one.id,
    ]);
    const all = freezeTrash(config, records);
    const [arrival] = trash(1).values();
    records.set("later", { ...arrival, id: "later" });
    two.revision = "changed";
    assert.deepEqual(parts[0].items, [
        { id: one.id, revision: "r0" },
        { id: two.id, revision: "r1" },
    ]);
    assert.equal(all.parts[0].items.length, 25);
    assert.match(all.message, /hidden/);
    assert.match(
        message,
        /Family.*all albums.*2 items.*20 MB.*Unknown thumbnail.*Older versions.*cannot be undone/,
    );
    one.thumbnails = { 320: { status: "ready" } };
    assert.match(
        freezeTrash(config, records, [one.id], { count: "2", bytes: "2000000" })
            .message,
        /11 MB/,
    );
    two.cloudTrashed = false;
    assert.throws(
        () => freezeTrash(config, records, [two.id]),
        /Trash changed/,
    );
});
test("50,000 targets survive a lost reply at the second manifest without replaying completed parts", async (t) => {
    t.mock.getter(globalThis, "navigator", () => ({ onLine: true }));
    const records = trash(50000);
    const plan = freezeTrash(config, records);
    const log = journal();
    const calls = [];
    const submit = async (path, body) => {
        assert.equal(path, "purges");
        if (!body) return { ids: [] };
        calls.push(body);
        if (calls.length === 2) throw Error("lost reply");
        assert(body.items.length <= 640);
        assert(Buffer.byteLength(JSON.stringify(body)) <= 1024 * 1024);
        return {
            done: true,
            items: body.items.map(({ id }) => ({ id, state: "completed" })),
        };
    };
    const open = () => purges(config, "one:", signal, submit, log);
    await assert.rejects(
        open().run(() => {}, plan),
        /lost reply/,
    );
    assert.equal(log.read().filter((part) => !part.results).length, 78);
    let recovered;
    await open().run((receipts) => {
        recovered ??= structuredClone(receipts);
    });
    assert.equal(recovered.get(calls[0].id)[0].state, "completed");
    assert.equal(recovered.get(calls[1].id)[0].state, "queued");
    assert.deepEqual(calls[1], calls[2]);
    calls.splice(1, 1);
    assert.equal(new Set(calls.map((part) => part.id)).size, 79);
    assert.deepEqual(
        calls.flatMap((part) => part.items.map((item) => item.id)),
        [...records.keys()],
    );
    assert.deepEqual(log.read(), []);
});
test("a second device discovers paged results, retries blocked work and reconciles only new successes", async (t) => {
    t.mock.getter(globalThis, "navigator", () => ({ onLine: true }));
    let attempts = 0;
    const request = async (path, body) => {
        if (path === "purges") return { ids: [], cursor: "next" };
        if (path === "purges?cursor=next") return { ids: ["remote"] };
        if (path === "purges/remote?cursor=more")
            return { items: [{ id: "b", state: "skipped" }] };
        if (path === "purges/remote/continue") {
            assert.deepEqual(body, { catalogId: "catalog", generation: "1" });
            attempts++;
        } else assert.equal(path, "purges/remote");
        return {
            items: [
                {
                    id: "a",
                    state:
                        attempts === 0
                            ? "pending"
                            : attempts === 1
                              ? "blocked"
                              : "completed",
                },
            ],
            cursor: "more",
            done: attempts >= 2,
        };
    };
    const view = purges(config, "two:", signal, request, journal());
    let refreshed = 0;
    const report = (receipts, changed, verified) => {
        if (verified) refreshed++;
        assert.equal(receipts.get("remote")[1].state, "skipped");
    };
    assert.equal(await view.run(report), true);
    assert.equal(refreshed, 0);
    assert.equal(await view.run(report), false);
    await view.run(report);
    assert.equal(attempts, 2);
    assert.equal(refreshed, 1);
});
test("offline, incomplete sync, failed journaling and closing the library stop dispatch", async (t) => {
    const network = { onLine: false };
    t.mock.getter(globalThis, "navigator", () => network);
    let calls = 0;
    const log = journal();
    const plan = freezeTrash(config, trash(641));
    const controller = new AbortController();
    const request = async () => {
        calls++;
        controller.abort();
        return { items: [], done: false };
    };
    const view = purges(config, "one:", controller.signal, request, log);
    await assert.rejects(
        view.run(() => {}, plan),
        /Reconnect/,
    );
    assert.deepEqual(log.read(), []);
    network.onLine = true;
    await assert.rejects(library(config, request, signal).trash(), /syncing/);
    const broken = purges(config, "one:", signal, request, {
        start() {
            throw Error("quota");
        },
    });
    await assert.rejects(
        broken.run(() => {}, plan),
        /quota/,
    );
    assert.equal(calls, 0);
    await assert.rejects(
        view.run(() => {}, plan),
        { name: "AbortError" },
    );
    assert.equal(calls, 1);
    assert.equal(log.read().length, 2);
});
test("newer removal defeats a late signed URL, delayed removal preserves re-import and other libraries", async (t) => {
    t.mock.getter(globalThis, "navigator", () => ({ onLine: true }));
    const [item] = trash(1).values();
    let sequence = 1;
    let resolve;
    const link = new Promise((done) => (resolve = done));
    const request = async (path) => {
        if (path === "media-urls") return link;
        if (path === "categories") return { categories: [] };
        if (!path.startsWith("changes"))
            return { items: [item], sequence: "1" };
        const removed = { id: item.id, sequence: "2", deleted: true };
        const media =
            sequence === 3
                ? { ...item, revision: "new", sequence: "4" }
                : removed;
        return {
            sequence: String(sequence),
            items:
                sequence === 1 ? [] : [{ sequence: String(sequence), media }],
        };
    };
    const view = library(config, request, signal, () => {});
    const other = library({ ...config, id: "two" }, request, signal);
    let rows;
    const sync = () => view.sync((items) => (rows = items));
    await sync();
    const loading = view.original(item);
    sequence = 2;
    await sync();
    assert.deepEqual(rows, []);
    const url = "https://example.invalid/original";
    resolve({ urls: { [item.id]: url } });
    assert.equal(await loading, null);
    assert.equal(await other.original(item), url);
    sequence = 3;
    await sync();
    sequence = 4;
    await sync();
    assert.equal(rows[0].revision, "new");
    assert.equal(await view.original(rows[0]), url);
});
test("logical removal cannot claim savings before the shared measurement changes", () => {
    const model = estimates();
    const result = {
        sequence: "1",
        originals: { bytes: "10000000" },
        thumbnails: { count: "0", bytes: "0" },
        completedAt: "2026-01-01T00:00:00Z",
    };
    model.measure(result);
    model.sync(trash(1), "1");
    model.sync([], "2");
    assert.equal(model.totals().originals, 10000000n);
    model.measure({
        ...result,
        sequence: "2",
        completedAt: "2026-01-01T00:15:00Z",
        originals: { bytes: "0" },
    });
    model.measure(result);
    assert.equal(model.totals().originals, 0n);
});

test("empty Trash cannot be submitted and encoded manifest limits include request metadata", () => {
    assert.throws(() => freezeTrash(config, new Map()), /Trash changed/);
    const records = trash(1);
    const [item] = records.values();
    const length = () =>
        Buffer.byteLength(
            JSON.stringify(freezeTrash(config, records).parts[0]),
        );
    const limit = 1024 * 1024;
    item.revision += "x".repeat(limit - length());
    assert.equal(length(), limit);
    item.revision += "x";
    assert.throws(
        () => freezeTrash(config, records),
        /Deletion request too large/,
    );
});

test("snapshot reconciliation drops only orphaned preview and original keys and fences late original writes", async () => {
    const { reconcilePreviews, ifCurrent } =
        await import("../static-website/storage.mjs");
    const namespace = "one:";
    const local = new Map([["one:photoCaching", "old"]]);
    const previews = new Map(
        [
            "one:keep:320:r1",
            "one:original:keep",
            "one:gone:320:r1",
            "one:original:gone",
            "two:original:gone",
        ].map((key) => [key, 1]),
    );
    const request = (result) => ({
        set onsuccess(done) {
            done();
        },
        result,
    });
    const tx = {
        objectStore(name) {
            const store = name === "local" ? local : previews;
            return {
                getAllKeys: ({ lower, upper }) =>
                    request(
                        [...store.keys()].filter(
                            (key) => key >= lower && key <= upper,
                        ),
                    ),
                get: (key) => request(store.get(key)),
                put: (value, key) => store.set(key, value),
                delete: (key) => store.delete(key),
            };
        },
    };
    const previous = globalThis.IDBKeyRange;
    globalThis.IDBKeyRange = { bound: (lower, upper) => ({ lower, upper }) };
    try {
        reconcilePreviews(
            tx,
            namespace,
            new Map([["keep", { id: "keep" }]]),
            [],
            "5",
        );
        assert.deepEqual(
            [...previews.keys()],
            ["one:keep:320:r1", "one:original:keep", "two:original:gone"],
        );
        assert.notEqual(local.get("one:photoCaching"), "old");
        const accepted = [];
        for (const sequence of ["4", "5", "6"])
            ifCurrent(tx, namespace, { id: "gone", sequence }, () =>
                accepted.push(sequence),
            );
        assert.deepEqual(accepted, ["6"]);
    } finally {
        globalThis.IDBKeyRange = previous;
    }
});

test("a stalled cleanup leaves retry available and allows later manifests through", async (t) => {
    t.mock.getter(globalThis, "navigator", () => ({ onLine: true }));
    const log = journal();
    const plan = freezeTrash(config, trash(641));
    let steps = 0;
    const request = async (path, body) => {
        if (path === "purges" && body.id === plan.parts[1].id)
            return { done: true, items: [{ id: "b", state: "completed" }] };
        assert(++steps <= 2, "persistent failure must yield");
        return {
            done: false,
            items: [{ id: "a", state: "pending", reason: "Storage busy" }],
        };
    };
    const view = purges(config, "one:", signal, request, log);
    assert.equal(await view.run(() => {}, plan), true);
    assert.equal(steps, 2);
    assert.equal(log.read()[1].results[0].state, "completed");
});

test("retry refreshes the final receipt after another device finished a blocked manifest", async (t) => {
    t.mock.getter(globalThis, "navigator", () => ({ onLine: true }));
    let done = false;
    const request = async (path) => {
        if (path === "purges") return { ids: done ? [] : ["remote"] };
        return {
            done,
            items: [{ id: "a", state: done ? "completed" : "blocked" }],
        };
    };
    const view = purges(config, "one:", signal, request, journal());
    assert.equal(await view.run(() => {}), true);
    done = true;
    let verified = false;
    assert.equal(
        await view.run((_, __, completed) => {
            verified ||= completed;
        }),
        false,
    );
    assert.equal(verified, true);
});
