import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import vm from "node:vm";
import { File } from "node:buffer";
import { randomUUID } from "node:crypto";

function worker() {
    const listeners = new Map(),
        timers = new Map();
    const origin = "https://gallery.test";
    vm.runInNewContext(readFileSync("static-website/sw.mjs", "utf8"), {
        __BUILD__: {
            tag: "test",
            folder: "/v/test/",
            files: [],
            viewParameters: [],
        },
        self: {
            addEventListener: (name, fn) => {
                const list = listeners.get(name) ?? [];
                list.push(fn);
                listeners.set(name, list);
            },
        },
        location: { origin },
        URL,
        Response,
        File,
        crypto: { randomUUID },
        setTimeout: (fn) => {
            const id = randomUUID();
            timers.set(id, fn);
            return id;
        },
        clearTimeout: (id) => timers.delete(id),
    });
    async function post(files, extra = {}) {
        let response;
        const event = {
            resultingClientId: "recipient",
            request: {
                url: origin + "/share-media",
                method: "POST",
                mode: "navigate",
                headers: new Headers({
                    "content-type": "multipart/form-data; boundary=test",
                }),
                formData: async () => ({
                    getAll: (key) => (key === "files" ? files : []),
                }),
                ...extra,
            },
            respondWith: (value) => {
                response = value;
            },
            waitUntil() {},
        };
        for (const fn of listeners.get("fetch")) fn(event);
        return response;
    }
    function claim(
        token,
        source = { id: "recipient", type: "window", url: origin + "/" },
    ) {
        let reply;
        for (const fn of listeners.get("message"))
            fn({
                data: { type: "CLAIM_SHARED_MEDIA", token },
                source,
                ports: [
                    {
                        postMessage: (data) => {
                            reply = data;
                        },
                    },
                ],
            });
        return reply;
    }
    return {
        post,
        claim,
        expire: () => {
            for (const fn of timers.values()) fn();
        },
        origin,
    };
}
const token = (response) =>
    new URL(response.headers.get("location")).hash.slice(7);
test("share batches are independent, bound to the receiving root window and single use", async () => {
    const w = worker();
    const file = new File(["disposable"], "photo.jpg", { type: "image/jpeg" });
    const a = await w.post([file]),
        b = await w.post([file, file]);
    assert.equal(a.status, 303);
    assert.notEqual(token(a), token(b));
    for (const source of [
        { id: "other", type: "window", url: w.origin + "/" },
        { id: "recipient", type: "window", url: "https://other.test/" },
        { id: "recipient", type: "window", url: w.origin + "/other" },
        { id: "recipient", type: "worker", url: w.origin + "/" },
    ])
        assert.equal(w.claim(token(a), source).files, null);
    assert.equal(w.claim(token(a)).files.length, 1);
    assert.equal(w.claim(token(a)).files, null);
    assert.equal(w.claim(token(b)).files.length, 2);
});
test("invalid shares remain local and expired or restarted handoffs cannot replay", async () => {
    const w = worker();
    for (const entries of [[], ["https://private.test/photo"], ["text"]])
        assert.equal((await w.post(entries)).status, 400);
    assert.equal(
        (
            await w.post([], {
                formData: async () => {
                    throw Error("private");
                },
            })
        ).status,
        400,
    );
    assert.equal((await w.post([], { mode: "cors" })).status, 400);
    const response = await w.post([new File(["test"], "test.jpg")]);
    assert.equal(worker().claim(token(response)).files, null);
    w.expire();
    assert.equal(w.claim(token(response)).files, null);
    assert.equal(await w.post([], { url: w.origin + "/unrelated" }), undefined);
});
test("the versioned manifest resolves the share action at the site root", () => {
    const manifest = JSON.parse(readFileSync("static-website/app.webmanifest"));
    assert.equal(
        new URL(
            manifest.share_target.action,
            "https://gallery.test/v/release/app.webmanifest",
        ).href,
        "https://gallery.test/share-media",
    );
    assert.equal(manifest.share_target.method, "POST");
    assert.equal(manifest.share_target.enctype, "multipart/form-data");
    assert.deepEqual(manifest.share_target.params.files, [
        { name: "files", accept: ["image/*", "video/*"] },
    ]);
});

test("websites cannot submit a batch for automatic backup across origins", async () => {
    const w = worker();
    for (const extra of [
        { origin: "https://outside.test" },
        { "sec-fetch-site": "cross-site" },
        { "sec-fetch-site": "same-site" },
        { origin: "null" },
    ]) {
        const headers = new Headers({
            "content-type": "multipart/form-data; boundary=test",
            ...extra,
        });
        const response = await w.post([new File(["test"], "image.jpg")], {
            headers,
        });
        assert.equal(response.status, 400);
    }
});
