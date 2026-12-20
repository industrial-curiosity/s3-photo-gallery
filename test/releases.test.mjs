import test from "node:test";
import assert from "node:assert/strict";
import {
    GetObjectCommand,
    ListObjectsV2Command,
    DeleteObjectsCommand,
} from "@aws-sdk/client-s3";
import { createHandler } from "../handlers/releases/index.mjs";

const previous = "250101.0000-000000000000";
const current = "250103.0000-111111111111";
const abandoned = "250104.0000-222222222222";
const oldest = "241201.0000-333333333333";
const files = (tag) => [
    "v/" + tag + "/industrial-curiosity.png",
    "v/" + tag + "/index.html",
    "v/" + tag + "/app.mjs",
    "sw-" + tag + ".js",
];

function website(tag, objects = []) {
    const state = {
        tag,
        objects: new Set(objects),
        deletions: [],
        requests: 0,
    };
    const handle = createHandler("website", async (command) => {
        state.requests++;
        const input = command.input;
        assert.equal(input.Bucket, "website");
        if (command instanceof GetObjectCommand) {
            assert.equal(input.Key, "release.json");
            return {
                Body: {
                    transformToString: async () =>
                        JSON.stringify({ tag: state.tag }),
                },
            };
        }
        if (command instanceof ListObjectsV2Command) {
            if (input.Prefix === "release.json")
                return { Contents: state.tag ? [{ Key: "release.json" }] : [] };
            assert(["v/", "sw-"].includes(input.Prefix));
            const keys = [...state.objects].filter((key) =>
                key.startsWith(input.Prefix),
            );
            const offset = Number(input.ContinuationToken ?? 0);
            const more = keys.length > offset + 1000;
            if (state.switchDuringList) state.tag = abandoned;
            return {
                Contents: keys
                    .slice(offset, offset + 1000)
                    .map((Key) => ({ Key })),
                IsTruncated: more,
                NextContinuationToken: more ? String(offset + 1000) : undefined,
            };
        }
        assert(command instanceof DeleteObjectsCommand);
        assert(input.Delete.Quiet);
        const keys = input.Delete.Objects.map((o) => o.Key);
        state.deletions.push(keys);
        for (const key of keys)
            if (key !== state.failed) state.objects.delete(key);
        return state.failed
            ? { Errors: [{ Key: state.failed, Code: "AccessDenied" }] }
            : {};
    });
    state.capture = () =>
        handle({
            RequestType: "Create",
            ResourceProperties: { Phase: "Capture", Tag: current },
        });
    state.clean = (Previous, RequestType = "Update") =>
        handle({
            RequestType,
            ResourceProperties: { Phase: "Cleanup", Tag: current, Previous },
        });
    return state;
}

test("publisher keeps the actual previous release across pages and abandoned uploads", async () => {
    const keep = [
        ...files(current),
        ...files(previous),
        "index.html",
        "sw.js",
        "release.json",
        "v/manual/app.mjs",
        "sw-custom.js",
        "media/one",
        "v/" + oldest + "/private.png",
        "v/" + oldest + "/nested/private.jpg",
    ];
    const old = Array.from(
        { length: 1010 },
        (_, i) => "v/" + oldest + "/asset" + i + ".mjs",
    );
    const site = website(previous, [
        ...keep,
        ...files(abandoned),
        ...files(oldest),
        ...old,
    ]);
    const { Data } = await site.capture();
    assert.equal(Data.Previous, previous);
    site.tag = current;
    await site.clean(Data.Previous);
    assert.deepEqual([...site.objects], keep);
    assert.deepEqual(
        site.deletions.map((keys) => keys.length),
        [1000, 18],
    );
    await site.clean(previous);
    assert.equal(site.deletions.length, 2);
});

test("first publication, repeat, rollback and stack removal cannot delete the fallback", async () => {
    const site = website(undefined, files(previous));
    const { Data } = await site.capture();
    assert.equal(Data.Previous, "none");
    site.tag = current;
    await site.clean(Data.Previous, "Create");
    await site.clean(current);
    site.tag = previous;
    await site.clean(oldest);
    site.tag = current;
    site.switchDuringList = true;
    await site.clean(oldest);
    const before = site.requests;
    await site.clean(oldest, "Delete");
    assert.equal(site.requests, before);
    assert.deepEqual(site.deletions, []);
});

test("invalid manifests and partial deletion errors fail safely and can be retried", async () => {
    const keep = [...files(current), ...files(previous)];
    const site = website("broken", [...keep, ...files(oldest)]);
    await assert.rejects(site.capture(), /Invalid website release tag/);
    await assert.rejects(site.clean(previous), /Invalid website release tag/);
    site.tag = current;
    await assert.rejects(site.clean("../"), /Invalid website release tag/);
    assert.deepEqual(site.deletions, []);
    site.failed = files(oldest)[0];
    await assert.rejects(site.clean(previous), /could not be removed/);
    assert.deepEqual([...site.objects], [...keep, site.failed]);
    site.failed = null;
    await site.clean(previous);
    assert.deepEqual([...site.objects], keep);
});
