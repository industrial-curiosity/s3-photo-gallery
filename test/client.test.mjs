import { test } from "node:test";
import assert from "node:assert/strict";
import { handler } from "../handlers/auth/index.mjs";
import { createHash } from "node:crypto";
import { due, secret } from "../static-website/storage.mjs";
import { saveConnector, verifyConnector } from "../static-website/connectors.mjs";
import { client } from "../static-website/library.mjs";
test("key digest verifies only a paired connector until revocation", async () => {
    const id = "1234567890123456",
        key = "j".repeat(43);
    process.env.VERIFIERS = JSON.stringify({
        [id]: createHash("sha256").update(key).digest("hex"),
    });
    const check = async (k) =>
        (
            await handler({
                headers: { authorization: "Bearer " + id + "." + k },
            })
        ).isAuthorized;
    assert(await check(key));
    assert(!(await check("p".repeat(43))));
    process.env.VERIFIERS = "{}";
    assert(!(await check(key)));
});
test("check eligibility includes exactly six hours and clock rollback", () => {
    assert(due(10, 9));
    assert(!due(10, 21600009));
    assert(due(10, 21600010));
    assert(!due(10, 30009, true));
    assert(due(10, 30010, true));
});
test("remembered keys require the correct passphrase", async () => {
    const encrypted = await secret("test key", "test password");
    assert.equal(await secret(encrypted, "test password", true), "test key");
    await assert.rejects(() => secret(encrypted, "other password", true));
});
const legacy = {
    salt: [187,223,41,34,37,58,116,233,97,65,240,47,170,174,213,99],
    iv: [123,163,163,225,54,223,95,81,28,19,74,173],
    data: [99,208,36,32,162,18,168,10,70,22,28,148,62,89,82,172,145,249,106,241,181,180,201,97,35,121],
};
test("previous gallery releases' saved keys still unlock at their pinned endpoint", async () => {
    assert.equal(await secret(legacy, "legacy password", true, "https://a.invalid"), "legacy key");
    await assert.rejects(() => secret(legacy, "legacy password", true, "https://b.invalid"));
});
test("verification pins the endpoint before sending a replacement key and checks identity", async (t) => {
    const pin = {
        endpoint: "https://a.invalid",
        catalogId: "a",
        generation: "1",
    };
    const signal = new AbortController().signal;
    const fetch = t.mock.method(globalThis, "fetch", async (url, options) => {
        assert.equal(url, pin.endpoint + "/v2/library");
        assert.equal(options.headers.Authorization, "Bearer rotated");
        return Response.json({ ...pin, generation: "2" });
    });
    for (const url of [
        "https://b.invalid",
        "http://a.invalid",
        "https://user@a.invalid",
    ])
        assert.throws(
            () => verifyConnector(url, "rotated", signal, pin),
            /endpoint/,
        );
    assert.equal(fetch.mock.callCount(), 0);
    await assert.rejects(
        verifyConnector(pin.endpoint + "/", "rotated", signal, pin),
        /identity/,
    );
});
test("replacement preserves current settings and rejects stale saves for both encrypted formats", async (t) => {
    const descriptor = Object.getOwnPropertyDescriptor(
        globalThis,
        "localStorage",
    );
    t.after(() => {
        if (descriptor)
            Object.defineProperty(globalThis, "localStorage", descriptor);
        else delete globalThis.localStorage;
    });
    let record, fail;
    Object.defineProperty(globalThis, "localStorage", {
        configurable: true,
        value: {
            getItem: () => record,
            setItem: (_, value) => {
                if (fail) throw Error("quota");
                record = value;
            },
        },
    });
    const endpoint = "https://a.invalid";
    const signal = new AbortController().signal;
    const replacement = await secret(
        "rotated",
        "new passphrase",
        false,
        endpoint,
    );
    for (const encrypted of [
        legacy,
        await secret("old", "old passphrase", false, endpoint),
    ]) {
        const pin = { id: "one", endpoint, encrypted };
        const latest = { ...pin, persist: true, label: "edited" };
        const other = { id: "two" };
        const original = (record = JSON.stringify([other, latest]));
        const save = async () =>
            saveConnector(pin, { encrypted: replacement }, signal);
        fail = true;
        await assert.rejects(save(), /quota/);
        assert.equal(record, original);
        fail = false;
        await assert.rejects(
            saveConnector(pin, { encrypted: replacement }, AbortSignal.abort()),
            { name: "AbortError" },
        );
        assert.equal(record, original);
        const saved = await save();
        assert.deepEqual(JSON.parse(record), [
            other,
            { ...latest, encrypted: replacement },
        ]);
        assert.equal(
            await secret(saved.encrypted, "new passphrase", true, endpoint),
            "rotated",
        );
        await assert.rejects(
            async () => saveConnector(pin, pin, signal),
            /changed/,
        );
        record = "[]";
        await assert.rejects(save(), /changed/);
        assert.equal(record, "[]");
    }
});

test("client rejects changed library identity", async (t) => {
    t.mock.method(globalThis, "fetch", async () =>
        Response.json({ catalogId: "new", generation: "1" }),
    );
    await assert.rejects(
        client("https://example.org", "key", new AbortController().signal, {
            catalogId: "old",
            generation: "1",
        })("library"),
        /identity/,
    );
});

import { library } from "../static-website/library.mjs";
test("cross-origin key substitution fails authentication", async () => {
    const encrypted = await secret(
        "not a real key",
        "passphrase",
        false,
        "https://a.invalid",
    );
    await assert.rejects(() =>
        secret(encrypted, "passphrase", true, "https://b.invalid"),
    );
});
test("interrupted index resumes from the last page, then rebuilds after a missing sequence", async () => {
    let calls = 0,
        snapshots = 0,
        stall = true;
    const request = async (path) => {
        if (path.startsWith("media?")) {
            calls++;
            return { items: [], sequence: "1" };
        }
        if (path === "categories") return { categories: ["Travel"] };
        if (path.startsWith("snapshot")) {
            snapshots++;
            if (!path.includes("cursor"))
                return { items: [{ id: "a", sequence: "1" }], cursor: "next" };
            if (stall) {
                stall = false;
                throw Error("interrupted");
            }
            return { items: [], cursor: null };
        }
        if (calls === 1)
            return { items: [{ sequence: "3" }], sequence: "3", cursor: null };
        return {
            items: [{ sequence: "2", media: { id: "a", sequence: "2" } }],
            sequence: "2",
            cursor: null,
        };
    };
    const view = library(
        { id: "mock", persist: false },
        request,
        new AbortController().signal,
        () => {},
    );
    let complete = false;
    const show = (items, ready) => {
        if (ready) {
            complete = true;
            assert.equal(items[0].sequence, "2");
        }
    };
    await assert.rejects(view.sync(show), /interrupted/);
    await assert.rejects(view.sync(show), /gap/);
    assert.equal(snapshots, 3);
    assert(!complete);
    await view.sync(show);
    assert(complete);
    assert.equal(calls, 2);
});

test('a transient batch delivery failure retries identical IDs and preserves successful chunks',async t=>{
 t.mock.getter(globalThis,'navigator',()=>({onLine:true}));
 const requests=[];
 const changes=Array.from({length:11},(_,i)=>({item:{id:String(i),revision:'r1'},patch:{rotation:90}}));
 const lib=library({id:'batch-test',catalogId:'catalog',generation:'1',persist:false},async (path,body)=>{
 assert.equal(path,'batches');
 requests.push(structuredClone(body));
 if(requests.length===2)throw Object.assign(Error('retry'),{status:503});
 return {results:body.items.slice(body.offset,body.offset+10).map(({id})=>({media:{id,revision:'r2',sequence:'2'}})),offset:body.offset===0?10:null};
 },new AbortController().signal,()=>{});
 const saved=await lib.save(changes);
 assert.equal(saved.length,11);
 assert.deepEqual(requests[1],requests[2]);
 assert.equal(requests[0].batchId,requests[2].batchId);
});

test("manual duplicate storage is scoped to the cached connector and catalog generation", () => {
    const key = (persist) => library(
        { id: "family", catalogId: "photos", generation: "3", persist },
        null, new AbortController().signal, () => {},
    ).duplicateKey;
    assert.equal(key(true), "family:photos:3:duplicates");
    assert.equal(key(false), undefined);
});

import { estimates, formatBytes, shade } from "../static-website/usage.mjs";
test("measurement age and estimates reconcile only comparable, newer complete snapshots", () => {
    assert.deepEqual(
        [0, 120000, 510000, 900000, 1200000].map(shade),
        [0, 0, 90, 179, 179],
    );
    assert.equal(formatBytes(1000000000n), "1 GB");
    const model = estimates();
    const measurement = (sequence, count = "2") => ({
        sequence,
        completedAt: new Date(1000 * Number(sequence)).toISOString(),
        originals: { bytes: "900000000" },
        thumbnails: { bytes: count === "0" ? "0" : "100000", count },
    });
    model.measure(measurement("1"));
    model.sync([], "1");
    const item = {
        id: "a",
        sequence: "2",
        size: 10000000,
        thumbnails: { 320: { status: "ready" } },
    };
    model.sync([item, item], "2");
    assert.equal(model.totals().originals, 910000000n);
    assert.equal(model.totals().thumbnails, 150000n);
    item.thumbnails[1280] = { status: "ready" };
    item.sequence = "3";
    model.sync([item], "3");
    model.sync([{ ...item, cloudTrashed: true, sequence: "4" }], "4");
    model.sync([item], "4");
    assert.equal(model.totals().thumbnails, 200000n);
    assert(model.totals().estimated);
    model.sync([], "5");
    assert(!model.totals().estimated);
    model.measure(measurement("5", "0"));
    model.sync([{ ...item, sequence: "6" }], "6");
    assert.equal(model.totals().thumbnails, 0n);
    model.sync(null);
    model.sync([item], "7");
    assert(!model.totals().estimated);
    model.measure(measurement("7"));
    model.measure(measurement("1"));
    assert.equal(model.totals().completedAt, measurement("7").completedAt);
});

test("memory delivery distinguishes item failures, rejected parts and untouched work", async (t) => {
    t.mock.getter(globalThis, "navigator", () => ({ onLine: true }));
    const changes = Array.from({ length: 1281 }, (_, i) => ({
        item: { id: String(i), revision: "1" },
        patch: { cloudTrashed: true },
    }));
    const seen = [];
    let summary;
    const data = library(
        { id: "memory", catalogId: "c", generation: "1", persist: false },
        async (_, batch) => {
            const first = batch.items[0].id;
            if (first === "640")
                throw Object.assign(Error("Stale"), { status: 409 });
            seen.push(batch.batchId);
            const results = batch.items
                .slice(batch.offset, batch.offset + 10)
                .map(({ id }) =>
                    id === "9"
                        ? { id, error: "Conflict" }
                        : { media: { id, sequence: "2" } },
                );
            return {
                results,
                offset:
                    batch.offset + 10 < batch.items.length
                        ? batch.offset + 10
                        : null,
            };
        },
        new AbortController().signal,
        () => {},
    );
    const saved = await data.save(changes, (_, state) => (summary = state));
    assert.equal(new Set(seen).size, 1);
    assert.equal(saved.length, 639);
    assert.equal(summary.failed, 1);
    assert.equal(summary.rejected, 640);
    assert.equal(summary.unattempted, 1);
});

test("50,000 matches with exclusions deliver exactly the frozen ordered targets", async (t) => {
    t.mock.getter(globalThis, "navigator", () => ({ onLine: true }));
    const { Selection } = await import("../static-website/selection.mjs");
    const ids = Array.from({ length: 50000 }, (_, i) => String(i));
    const selected = new Selection();
    selected.capture(ids, 40);
    selected.toggle(ids.slice(20, 40), false);
    selected.toggle(["1000"], false);
    selected.reconcile(new Set([...ids, "new"]));
    const changes = selected
        .ordered()
        .map((id) => ({
            item: { id, revision: "1" },
            patch: { category: "Trip" },
        }));
    let processed = 0,
        parts = 0;
    const data = library(
        { id: "bulk", catalogId: "c", generation: "1", persist: false },
        async (_, batch) => {
            if (!batch.offset) parts++;
            const results = batch.items
                .slice(batch.offset, batch.offset + 10)
                .map(({ id }) => {
                    assert.equal(id, changes[processed++].item.id);
                    return { media: { id, sequence: "2" } };
                });
            return {
                results,
                offset:
                    batch.offset + 10 < batch.items.length
                        ? batch.offset + 10
                        : null,
            };
        },
        new AbortController().signal,
        () => {},
    );
    const saved = await data.save(changes, (n, state) => {
        assert.equal(state.total, 49979);
        assert.equal(state.saved, n);
    });
    assert.equal(parts, 79);
    assert.equal(saved.length, 49979);
    assert.equal(processed, 49979);
    assert(!saved.some((row) => row.id === "new"));
});

test("an interrupted tail resumes with its original ids and earlier successes", async (t) => {
    t.mock.getter(globalThis, "navigator", () => ({ onLine: true }));
    const changes = Array.from({ length: 641 }, (_, i) => ({
        item: { id: String(i), revision: "1" },
        patch: { category: "Trip" },
    }));
    let lost;
    const data = library(
        { id: "uncached", catalogId: "c", generation: "1", persist: false },
        async (_, batch) => {
            if (batch.items.length === 1) {
                if (!lost) {
                    lost = structuredClone(batch);
                    throw Object.assign(Error("Reconnect"), { status: 401 });
                }
                assert.deepEqual(batch, lost);
            }
            const results = batch.items
                .slice(batch.offset, batch.offset + 10)
                .map(({ id }) => ({ media: { id, sequence: "2" } }));
            return {
                results,
                offset:
                    batch.offset + 10 < batch.items.length
                        ? batch.offset + 10
                        : null,
            };
        },
        new AbortController().signal,
        () => {},
    );
    await assert.rejects(data.save(changes, undefined, { token: "mine" }), {
        recoverable: true,
    });
    const recovered = await data.resume("mine");
    assert.equal(recovered.summary.saved, 641);
    assert.equal(new Set(recovered.saved.map((row) => row.id)).size, 641);
    assert.equal(await data.resume("mine"), undefined);
});

test("visible storage uses server age, waits through offline expiry and refreshes once on return", async (t) => {
    const { usage } = await import("../static-website/usage.mjs");
    const start = Date.UTC(2026, 1, 1);
    let now = start,
        online = true,
        posts = 0,
        reads = 0;
    t.mock.method(Date, "now", () => now + 35000);
    t.mock.getter(globalThis, "navigator", () => ({ onLine: online }));
    const button = Object.assign(new EventTarget(), {
        setAttribute() {},
        removeAttribute() {},
        style: {
            setProperty(_, value) {
                this.color = value;
            },
            removeProperty() {},
        },
    });
    const detail = {};
    const wrapper = Object.assign(new EventTarget(), {
        querySelector: (name) => (name === "button" ? button : detail),
    });
    globalThis.document = Object.assign(new EventTarget(), {
        getElementById: () => wrapper,
        hidden: false,
    });
    globalThis.window = new EventTarget();
    const controller = new AbortController();
    t.after(() => {
        controller.abort();
        delete globalThis.document;
        delete globalThis.window;
    });
    const request = async (path, body) => {
        assert.equal(path, "storage-usage");
        if (body) posts++;
        else reads++;
        const completedAt = new Date(posts ? now : start).toISOString();
        return {
            state: now - start >= 900000 && !posts ? "due" : "fresh",
            serverTime: now,
            retryMs: 0,
            result: {
                originals: { bytes: "1000", count: "1" },
                thumbnails: { bytes: "0", count: "0" },
                completedAt,
                sequence: "1",
            },
        };
    };
    const meter = usage(
        { capabilities: ["storage-usage"] },
        request,
        controller.signal,
        "test:",
        assert.fail,
    );
    const settle = () => new Promise((resolve) => setImmediate(resolve));
    await settle();
    for (const [age, color] of [
        [120000, 0],
        [510000, 90],
        [899999, 179],
    ]) {
        now = start + age;
        meter.check();
        meter.sync([], "1");
        assert.equal(
            button.style.color,
            "rgb(" + [color, color, color].join(",") + ")",
        );
    }
    assert.equal(reads, 1);
    online = false;
    now = start + 900000;
    globalThis.window.dispatchEvent(new Event("offline"));
    meter.check();
    assert.match(detail.textContent, /15 min ago · Offline/);
    assert.equal(posts, 0);
    online = true;
    globalThis.window.dispatchEvent(new Event("online"));
    meter.check();
    await settle();
    assert.equal(posts, 1);
    assert.equal(button.style.color, "rgb(0,0,0)");
    controller.abort();
    assert(wrapper.hidden);
});
