import { test } from "node:test";
import assert from "node:assert/strict";
import { handler } from "../handlers/auth/index.mjs";
import { createHash } from "node:crypto";
import { due, secret } from "../static-website/storage.mjs";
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
});
test("remembered keys require the correct passphrase", async () => {
    const encrypted = await secret("test key", "test password");
    assert.equal(await secret(encrypted, "test password", true), "test key");
    await assert.rejects(() => secret(encrypted, "other password", true));
});
test("previous gallery releases' saved keys still unlock at their pinned endpoint", async () => {
    const legacy = {
        salt: [187,223,41,34,37,58,116,233,97,65,240,47,170,174,213,99],
        iv: [123,163,163,225,54,223,95,81,28,19,74,173],
        data: [99,208,36,32,162,18,168,10,70,22,28,148,62,89,82,172,145,249,106,241,181,180,201,97,35,121],
    };
    assert.equal(await secret(legacy, "legacy password", true, "https://a.invalid"), "legacy key");
    await assert.rejects(() => secret(legacy, "legacy password", true, "https://b.invalid"));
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
