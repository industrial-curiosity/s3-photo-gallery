import test from "node:test";
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { attachment } from "../handlers/gallery/attachment.mjs";
import { createHandler } from "../handlers/gallery/index.mjs";
import { handler as authorize } from "../handlers/auth/index.mjs";
import {
    albumUnion,
    applyPatch,
    decode,
    instant,
    normalize,
} from "../handlers/gallery/catalog.mjs";

const bytes = readFileSync(new URL("../docs/gallery-v2.json", import.meta.url));
const f = JSON.parse(bytes);
const config = { pk: f.control.PK, root: "photo-copy/personal/" };
const env = {
    LIBRARY: "personal",
    PREFIX: "photo-copy",
    GENERATION: "1",
    CATALOG_ID: f.control.catalogId,
    TABLE: "t",
    BUCKET: "photos",
};
const id = "1".repeat(64);
const attr = (value) => {
    if (typeof value === "string") return { S: value };
    if (typeof value === "boolean") return { BOOL: value };
    if (typeof value === "number") return { N: String(value) };
    if (Array.isArray(value)) return { L: value.map(attr) };
    return {
        M: Object.fromEntries(
            Object.entries(value).map(([k, v]) => [k, attr(v)]),
        ),
    };
};
function wire(item) {
    const row = attr(item).M;
    for (const k of ["sequence", "generation"])
        if (item[k]) row[k] = { N: item[k] };
    return row;
}
const schema = (hash, range) => [
    { AttributeName: hash, KeyType: "HASH" },
    { AttributeName: range, KeyType: "RANGE" },
];

function library() {
    const rows = new Map(
        [f.control, ...f.media, ...f.examples].map((item) => [
            item.SK,
            wire(item),
        ]),
    );
    const index = {
        IndexName: "Browse",
        IndexStatus: "ACTIVE",
        Projection: { ProjectionType: "KEYS_ONLY" },
        KeySchema: schema("browsePK", "browseSK"),
    };
    const state = {
        rows,
        index,
        queries: [],
        pages: [],
        commits: [],
        signed: [],
    };
    async function send(command) {
        const input = command.input;
        switch (command.constructor.name) {
            case "DescribeTableCommand":
                return {
                    Table: {
                        TableStatus: "ACTIVE",
                        GlobalSecondaryIndexes: [index],
                        KeySchema: schema("PK", "SK"),
                        AttributeDefinitions: [
                            "PK",
                            "SK",
                            "browsePK",
                            "browseSK",
                        ].map((AttributeName) => ({
                            AttributeName,
                            AttributeType: "S",
                        })),
                    },
                };
            case "PutItemCommand": {
                const item = input.Item;
                const previous = rows.get(item.SK.S);
                const expected = input.ExpressionAttributeValues;
                if (
                    previous?.version.N !== expected?.[":v"].N ||
                    previous?.lease?.S !== expected?.[":lease"]?.S
                )
                    throw Object.assign(Error(), {
                        name: "ConditionalCheckFailedException",
                    });
                rows.set(item.SK.S, item);
                return {};
            }
            case "GetItemCommand":
                return { Item: rows.get(input.Key.SK.S) };
            case "QueryCommand":
                state.queries.push(input);
                return state.pages.shift();
            case "BatchGetItemCommand":
                return {
                    Responses: {
                        t: input.RequestItems.t.Keys.map((k) =>
                            rows.get(k.SK.S),
                        ).filter(Boolean),
                    },
                };
            case "TransactWriteItemsCommand": {
                const actions = input.TransactItems;
                if (state.contention && actions.length > 1) {
                    state.contention = false;
                    rows.get("CONTROL").sequence.N = "5";
                    throw Object.assign(new Error(), {
                        name: "TransactionCanceledException",
                    });
                }
                for (const { Update, Put, Delete } of actions) {
                    if (Update)
                        rows.get("CONTROL").sequence =
                            Update.ExpressionAttributeValues[":next"];
                    if (Put) rows.set(Put.Item.SK.S, Put.Item);
                    if (Delete) rows.delete(Delete.Key.SK.S);
                }
                state.commits.push(actions);
                if (state.lose && actions.length > 1) {
                    state.lose = false;
                    throw new Error("private provider diagnostic");
                }
                return {};
            }
            default:
                throw new Error("Unexpected command");
        }
    }
    const handle = createHandler(
        env,
        send,
        async (input) => {
            state.signed.push(input);
            return "signed";
        },
        (input, signal) => state.list(input, signal),
        () => state.time ?? Date.now(),
    );
    state.call = async (
        path,
        query = {},
        body,
        method = body ? "POST" : "GET",
    ) => {
        const r = await handle({
            requestContext: { http: { method } },
            rawPath: "/v2/" + path,
            queryStringParameters: query,
            body: JSON.stringify(body),
        });
        assert.equal(r.headers["cache-control"], "no-store");
        return { status: r.statusCode, ...JSON.parse(r.body) };
    };
    return state;
}

test("4f88c52 producer fixtures preserve dates, extension precision, album provenance and independent Trash", () => {
    assert.equal(
        createHash("sha256").update(bytes).digest("hex"),
        "55ca0b95fc46ac071f8af40832759683dec9791b5c92436058254b0e0a7ba962",
    );
    const items = f.media.map((item) => decode(wire(item), config));
    assert.deepEqual(
        items.map((item, i) => [f.workspaceTrashed[i], item.cloudTrashed]),
        [
            [false, false],
            [false, true],
            [true, false],
            [true, true],
        ],
    );
    assert.deepEqual(
        items
            .filter((item) => item.payloadHash === items[2].payloadHash)
            .map((item) => item.revision),
        ["r3", "r4"],
    );
    assert.deepEqual(
        albumUnion([
            ...items[0].albums,
            { key: "sea", label: "Sea", copy: "10" },
            { key: "lake", label: "Lake", copy: "0" },
        ]),
        f.cases.albumUnion.expected,
    );
    const row = wire(f.media[0]);
    row.data.S = row.data.S.replace('"keep"', "9007199254740993.234");
    const updated = applyPatch(
        row,
        { title: "New" },
        "updated",
        "5",
        config.pk,
    );
    assert.match(updated.data.S, /"opaque":9007199254740993\.234/);
    assert.equal(updated.futureFlag.BOOL, true);
    assert.equal(updated.browseSK.S, row.browseSK.S);
    assert.equal(decode(updated, config).date, items[0].date);
    assert.equal(items[1].rotation, 0);
    updated.revision.S = "stale";
    assert.throws(() => decode(updated, config));
});

test("Go whitespace, byte ordering and limits apply before deduplication", () => {
    assert.deepEqual(
        normalize({ tags: ["İ", "ΟΣ", "\u0085É ", "É", "猫", "Z"] }).tags,
        ["i", "z", "é", "οσ", "猫"],
    );
    assert.throws(() => normalize({ tags: Array(51).fill("a") }));
    assert.throws(() => normalize({ tags: ["猫".repeat(27)] }));
    assert.throws(() => instant("2026-02-29T00:00:00Z"));
    assert.equal(
        instant("2026-01-01T23:30:00.00001-02:00"),
        "2026-01-02T01:30:00.000010000Z",
    );
});

test("library guards reject legacy, inactive, changed and cross-library requests", async () => {
    const s = library();
    assert.equal((await s.call("library")).sequence, "4");
    assert.equal(
        (await s.call("library", { library: "personal2" })).status,
        400,
    );
    s.index.IndexStatus = "CREATING";
    assert.equal((await s.call("library")).status, 409);
    s.index.IndexStatus = "ACTIVE";
    for (const [k, v] of [
        ["schemaVersion", { N: "1" }],
        ["generation", { N: "2" }],
        ["catalogId", { S: "other" }],
        ["state", { S: "building" }],
    ]) {
        s.rows.set("CONTROL", { ...wire(f.control), [k]: v });
        assert.equal((await s.call("library")).status, 409);
    }
});

test("Browse rechecks stale facets, capture days, widened bounds and full cursors", async () => {
    const s = library();
    const hit = wire(f.examples[1]);
    const stale = { ...hit, SK: { S: hit.SK.S.replace("T00", "T01") } };
    s.pages.push(
        { Items: [stale], LastEvaluatedKey: stale },
        { Items: [hit], LastEvaluatedKey: hit },
    );
    const query = {
        tag: "Été",
        from: "2026-01-01",
        to: "2026-01-01",
        limit: "1",
    };
    const result = await s.call("media", query);
    assert.deepEqual(
        result.items.map((item) => item.id),
        [id],
    );
    assert.equal(s.queries[0].ExpressionAttributeValues[":lo"].S, "2025-12-31");
    assert.deepEqual(s.queries[1].ExclusiveStartKey, stale);
    assert.equal(
        (
            await s.call("media", {
                ...query,
                trash: "true",
                cursor: result.cursor,
            })
        ).status,
        400,
    );
    s.pages.push({ Items: [] });
    await s.call("media", { ...query, cursor: result.cursor });
    assert.deepEqual(s.queries.at(-1).ExclusiveStartKey, hit);
    s.pages.push({ Items: [hit] });
    assert.deepEqual(
        (await s.call("media", { tag: "été", to: "2025-12-31" })).items,
        [],
    );
});

test("snapshot resumes from committed key and fails closed on history gaps or regressions", async () => {
    const s = library();
    const last = wire({ PK: config.pk, SK: "MEDIA#" + id });
    s.pages.push(
        { Items: [wire(f.media[0])], LastEvaluatedKey: last },
        { Items: [wire(f.media[1])] },
    );
    const first = await s.call("snapshot");
    assert.equal(first.sequence, "4");
    const second = await s.call("snapshot", { cursor: first.cursor });
    assert.equal(second.items[0].revision, "r2");
    assert.equal(s.queries[1].ConsistentRead, true);
    assert.deepEqual(s.queries[1].ExclusiveStartKey, last);
    const log = { Items: [wire(f.examples[3])] };
    s.pages.push(log, log);
    assert.equal(
        (await s.call("changes", { after: "3" })).items[0].media.revision,
        "r4",
    );
    for (const after of ["2", "5"])
        assert.equal((await s.call("changes", { after })).status, 409);
});

test("ordinary connectors can start and recover purges across key rotation", async (t) => {
    const api = library();
    const previous = process.env.VERIFIERS;
    t.after(() => {
        if (previous === undefined) delete process.env.VERIFIERS;
        else process.env.VERIFIERS = previous;
    });
    const original = { id: "a".repeat(16), secret: "Z".repeat(43) };
    const replacement = { id: "b".repeat(16), secret: "Y".repeat(43) };
    function activate({ id, secret }) {
        process.env.VERIFIERS = JSON.stringify({
            [id]: createHash("sha256").update(secret).digest("hex"),
        });
    }
    const call = async ({ id, secret }, path, body) => {
        const auth = await authorize({
            headers: { authorization: "Bearer " + id + "." + secret },
        });
        if (!auth.isAuthorized) {
            assert.deepEqual(auth, { isAuthorized: false });
            return { status: 403 };
        }
        assert.deepEqual(auth, { isAuthorized: true, context: { keyId: id } });
        return api.call(path, {}, body);
    };
    activate(original);
    const libraryInfo = await call(original, "library");
    assert(libraryInfo.capabilities.includes("permanent-trash-deletion"));
    const body = {
        catalogId: env.CATALOG_ID,
        generation: env.GENERATION,
        id: "52f716d8-e418-4a0b-9430-66aab47f54ee",
        items: [
            {
                id: f.media[1].SK.slice("MEDIA#".length),
                revision: f.media[1].revision,
            },
        ],
    };
    api.pages.push({ Items: [] });
    const admitted = await call(original, "purges", body);
    assert.equal(admitted.status, 200);
    assert.equal(admitted.items[0].state, "queued");
    activate(replacement);
    const detail = "purges/" + body.id;
    assert.equal((await call(original, "purges")).status, 403);
    assert.equal((await call(original, detail)).status, 403);
    assert.equal(
        (await call(original, detail + "/continue", body)).status,
        403,
    );
    api.pages.push({ Items: [] });
    const resumed = await call(replacement, detail);
    assert.equal(resumed.status, 200);
    assert.deepEqual(resumed.items, admitted.items);
    assert.equal(api.commits.length, 1);
});

test("purge admission rejects wrong identity, storage coordinates and oversized input", async () => {
    const libraryApi = library();
    const body = {
        catalogId: env.CATALOG_ID,
        generation: "1",
        id: "52f716d8-e418-4a0b-9430-66aab47f54ee",
        items: [{ id, revision: "r1" }],
    };
    assert.equal(
        (
            await libraryApi.call(
                "purges",
                {},
                {
                    ...body,
                    items: [{ id, revision: "x".repeat(1024 * 1024) }],
                },
            )
        ).status,
        413,
    );
    assert.equal(
        (await libraryApi.call("purges", {}, { ...body, generation: "2" }))
            .status,
        409,
    );
    assert.equal(
        (await libraryApi.call("purges", {}, { ...body, catalogId: "other" }))
            .status,
        409,
    );
    assert.equal(
        (await libraryApi.call("purges", {}, { ...body, bucket: "other" }))
            .status,
        400,
    );
    assert.equal(
        (
            await libraryApi.call(
                "purges",
                {},
                { id: body.id, items: body.items },
            )
        ).status,
        400,
    );
    assert.equal(libraryApi.commits.length, 0);
});

test("sync distinguishes missing history, deletion and a fresh import with identical metadata", async () => {
    const s = library();
    const old = f.examples[3];
    const row = s.rows.get("MEDIA#" + old.id);
    s.rows.delete(row.SK.S);
    const change = { ...old, SK: "CHANGE#00000000000000000005", deleted: true };
    const catchUp = async () => {
        s.pages.push({ Items: [wire(old), wire(change)] });
        return s.call("changes", { after: "3" });
    };
    s.rows.get("CONTROL").sequence.N = "5";
    assert.equal((await catchUp()).status, 409);
    s.rows.set(
        "REMOVED#" + old.id,
        wire({
            SK: "REMOVED#" + old.id,
            sequence: "5",
            revision: old.revision,
        }),
    );
    for (const entry of (await catchUp()).items)
        assert.deepEqual(entry.media, {
            id: old.id,
            deleted: true,
            sequence: "5",
        });
    assert.equal(
        (await s.call("media-urls", {}, { ids: [old.id], variant: "original" }))
            .status,
        404,
    );
    assert.equal(s.signed.length, 0);
    const data = JSON.parse(row.data.S);
    data.revision = "fresh";
    row.data.S = JSON.stringify(data);
    row.revision.S = data.revision;
    row.sequence.N = "6";
    s.rows.set(row.SK.S, row);
    assert.equal((await catchUp()).items[1].media.revision, "fresh");
    const edit = {
        operationId: "stale",
        revision: old.revision,
        base: { cloudTrashed: true },
        patch: { cloudTrashed: false },
    };
    const save = (body) => s.call("media/" + old.id, {}, body, "PATCH");
    assert.equal((await save(edit)).status, 409);
    assert.equal((await save({ ...edit, revision: "fresh" })).status, 200);
});

test("date edits, disjoint merge, fifty fixed slots, obsolete tails and conflicts", async () => {
    const s = library();
    const row = s.rows.get("MEDIA#" + id);
    const vector = f.cases.replaceTags;
    row.data.S = JSON.stringify({
        ...JSON.parse(row.data.S),
        tags: vector.before,
    });
    const send = (body) => s.call("media/" + id, {}, body, "PATCH");
    const edit = {
        revision: "old",
        operationId: "one",
        patch: { tags: vector.after },
        base: { tags: vector.before },
    };
    const result = await send(edit);
    assert.equal(result.status, 200);
    const actions = s.commits[0];
    assert.equal(actions.filter((a) => a.Delete).length, 0);
    assert.deepEqual(
        actions
            .filter((a) => a.Put?.Item.SK.S.includes("#T"))
            .map((a) => a.Put.Item),
        vector.expectedSlots.map(wire),
    );
    assert.match(actions[0].Update.ConditionExpression, /catalogId/);
    assert.equal(actions[1].Put.ExpressionAttributeValues[":old"].S, "r1");
    assert.equal((await send({ ...edit, operationId: "stale" })).status, 409);
    const date = "2026-03-02T12:00:00.123+01:00";
    const next = await send({
        revision: result.revision,
        operationId: "two",
        patch: { tags: ["last"], date, cloudTrashed: true },
    });
    assert.equal(next.media.dateOrigin, "manual");
    assert.equal(s.commits[1].filter((a) => a.Delete).length, 49);
    assert.equal(
        s.rows.get("FACET#" + id + "#T00").browsePK.S,
        config.pk + "#TRASH#TAG#bGFzdA",
    );
});

test("640-item preflight, interrupted delivery, contention and durable replay after producer edit", async () => {
    const s = library();
    const items = Array.from({ length: 640 }, (_, i) => {
        const asset = i.toString(16).padStart(64, "0");
        const row = wire(
            JSON.parse(JSON.stringify(f.media[0]).replaceAll(id, asset)),
        );
        s.rows.set(row.SK.S, row);
        return {
            id: asset,
            revision: "r1",
            operationId: "op" + i,
            patch: { title: "Edited" },
        };
    });
    const send = (offset = 0) =>
        s.call("batches", {}, { batchId: "batch", items, offset });
    items[639].revision = "wrong";
    assert.equal((await send()).status, 409);
    assert.equal(s.commits.length, 0);
    items[639].revision = "r1";
    s.lose = true;
    s.contention = true;
    const first = await send();
    assert.equal(first.offset, 10);
    assert.equal(first.results[0].replayed, true);
    const sk = "MEDIA#" + items[0].id;
    s.rows.set(
        sk,
        applyPatch(
            s.rows.get(sk),
            { title: "Producer" },
            "producer",
            "16",
            config.pk,
        ),
    );
    s.rows.get("CONTROL").sequence = { N: "16" };
    const replay = await send();
    assert.equal(replay.results[0].revision, first.results[0].revision);
    assert.equal(replay.results[0].media.title, "Producer");
    assert.equal(s.commits.length, 11);
    for (let offset = 10; offset !== null;) {
        const result = await send(offset);
        assert.equal(result.status, 200);
        offset = result.offset;
    }
    assert.equal(s.commits.length, 641);
    assert.equal(s.rows.get("CONTROL").sequence.N, "646");
    const tail = {
        batchId: "tail",
        items: [{ ...items[0], operationId: "tail-op" }],
        offset: 0,
    };
    assert.equal((await s.call("batches", {}, tail)).status, 409);
    assert.equal(s.rows.get("CONTROL").sequence.N, "646");
    tail.items[0].revision = "producer";
    const committed = await s.call("batches", {}, tail);
    assert.equal(committed.offset, null);
    assert.equal((await s.call("batches", {}, tail)).results[0].replayed, true);
    assert.equal(s.rows.get("CONTROL").sequence.N, "647");
    items[0].patch.title = "Changed";
    assert.equal((await send()).status, 409);
});

test("attachment names preserve saved days and extensions within a UTF-8 budget", () => {
    for (const [name, title, date, expected] of [
        [
            "IMG.jpg",
            " Sunset ",
            "2024-03-15T00:15:00+02:00",
            "20240315 Sunset.jpg",
        ],
        ["clip.mov", "", "0001-01-01T00:00:00Z", "clip.mov"],
        [
            "movie.mp4",
            "Holiday.MP4",
            "2020-05-06T00:00:00Z",
            "20200506 Holiday.mp4",
        ],
        ["", "", undefined, id],
        ["photo", "Dr. Sea... ", "", "Dr. Sea"],
        ["clip.mov", "Trip.MOV.mov", "", "Trip.mov"],
        ["clip.mov", "...", "", id + ".mov"],
        ["a.jpg", "NUL", "", "_NUL.jpg"],
        ["a.jpg", '雪/ש\\a\r\n"\u202e:*?', "", "雪_ש_a_______.jpg"],
        ["a.jpg", "🌊".repeat(80), "", "🌊".repeat(49) + ".jpg"],
    ]) {
        const header = attachment({ id, name, title, date });
        const match =
            /^attachment; filename="([ -~]+)"; filename\*=UTF-8''([^ ]+)$/.exec(
                header,
            );
        assert.equal(match[1], expected.replace(/[^ -~]/gu, "_"));
        assert.equal(decodeURIComponent(match[2]), expected);
        assert(Buffer.byteLength(expected) <= 200);
    }
});

test("only one pinned, validated original can be signed as an attachment", async () => {
    const s = library();
    assert(
        (await s.call("library")).capabilities.includes("download-original"),
    );
    const body = {
        ids: [id],
        variant: "download",
        catalogId: env.CATALOG_ID,
        generation: env.GENERATION,
    };
    const request = (extra) => s.call("media-urls", {}, { ...body, ...extra });
    for (const extra of [
        { catalogId: undefined },
        { generation: undefined },
        { ids: [] },
        { ids: [id, id] },
        { ids: ["../"] },
        { key: "other" },
        { path: "other" },
        { filename: "other" },
    ])
        assert.equal((await request(extra)).status, 400);
    for (const extra of [{ catalogId: "foreign" }, { generation: "2" }])
        assert.equal((await request(extra)).status, 409);
    assert.equal((await request({ ids: ["f".repeat(64)] })).status, 404);
    assert.equal(s.signed.length, 0);
    const response = await request();
    assert.equal(response.status, 200);
    assert.equal(response.expiresIn, 900);
    assert.deepEqual(response.urls, { [id]: "signed" });
    assert.deepEqual(s.signed, [
        {
            Bucket: "photos",
            Key: config.root + "media/" + id,
            ResponseContentDisposition: `attachment; filename="20260101 Edited & shared.heic"; filename*=UTF-8''20260101%20Edited%20%26%20shared.heic`,
        },
    ]);
    s.rows.get("MEDIA#" + id).PK.S = "LIBRARY#foreign";
    assert.equal((await request()).status, 409);
    assert.equal(s.signed.length, 1);
});

test("signed URLs derive only from validated server paths and ready thumbnails", async () => {
    const s = library();
    const video = "2".repeat(64);
    const urls = (body) => s.call("media-urls", {}, body);
    const request = { ids: [id, video], variant: "320" };
    assert.deepEqual((await urls(request)).urls, { [id]: "signed" });
    assert.equal(
        s.signed[0].Key,
        config.root + "thumbnails/v1/" + id + "/320.webp",
    );
    await urls({ ids: [video], variant: "original" });
    assert.deepEqual(s.signed[1], {
        Bucket: "photos",
        Key: config.root + "media/" + video,
    });
    for (const extra of [
        { bucket: "sibling" },
        { ids: ["../other"] },
        { variant: "../../" },
    ])
        assert.equal((await urls({ ...request, ...extra })).status, 400);
    const row = s.rows.get("MEDIA#" + id);
    row.data.S = row.data.S.replace("personal", "personal2");
    assert.equal((await urls(request)).status, 409);
    assert.equal(s.signed.length, 2);
});

test("invalid requests, bad metadata and forged cursors fail before media access", async () => {
    const s = library();
    const cursor = Buffer.from("null").toString("base64url");
    assert.equal((await s.call("media", { cursor })).status, 400);
    assert.equal(s.queries.length, 0);
    assert.equal((await s.call("media-urls", {}, null, "POST")).status, 400);
    const body = { catalogId: "other", ids: [id], variant: "original" };
    assert.equal((await s.call("media-urls", {}, body)).status, 409);
    const row = s.rows.get("MEDIA#" + id);
    row.data.S = row.data.S.replace("sample.heic", "/private/sample.heic");
    assert.equal((await s.call("media/" + id)).status, 409);
    row.data.S = "{";
    assert.equal((await s.call("media/" + id)).status, 409);
    assert.equal(s.signed.length, 0);
});

import { index, search } from "../static-website/manager-search.mjs";
test("original calendar days, additive albums and missing decoders follow producer vectors", () => {
    const media = f.media.map((item) => decode(wire(item), config));
    for (const vector of f.cases.captureDays) {
        const row = { ...media[vector.asset - 1], cloudTrashed: false };
        if (vector.date) row.date = vector.date;
        const { ids } = search(index([row]), {
            from: vector.start,
            to: vector.end,
            sort: [["date", 1]],
        });
        assert.equal(ids.length === 1, vector.match);
    }
    const albums = [
        ...media[0].albums,
        { label: "Sea", key: "sea", copy: "10" },
        { label: "Lake", key: "lake", copy: "0" },
    ];
    assert.deepEqual(albumUnion(albums), f.cases.albumUnion.expected);
    for (const { asset, expected } of f.cases.absentDecoders) {
        const row = decode(
            wire({ ...f.media[asset - 1], thumbnails: expected }),
            config,
        );
        for (const size of [320, 1280])
            assert.equal(row.thumbnails[size].status, "error");
    }
});

test("saved category vocabulary is scoped to its own prefix even after last use", async () => {
    const s = library();
    s.pages.push({ Items: [{ label: { S: "Travel" } }] });
    const result = await s.call("categories");
    assert.deepEqual(result.categories, ["Travel"]);
    assert.equal(
        s.queries[0].ExpressionAttributeValues[":prefix"].S,
        "CATEGORY#",
    );
    assert.equal(
        (await s.call("categories", { cursor: "MEDIA#" + id })).status,
        400,
    );
});

test("undo restores a missing capture date and its original provenance", async () => {
    const s = library(),
        target = "media/" + f.media[1].SK.slice(6);
    const edit = await s.call(
        target,
        {},
        {
            operationId: "first",
            revision: "r2",
            patch: { date: "2026-12-18T01:00:00Z" },
        },
        "PATCH",
    );
    assert.equal(edit.media.dateOrigin, "manual");
    const undo = await s.call(
        target,
        {},
        {
            operationId: "undo",
            revision: edit.revision,
            patch: { date: "0001-01-01T00:00:00Z", dateOrigin: "unknown" },
        },
        "PATCH",
    );
    assert.equal(undo.media.dateOrigin, "unknown");
    assert.equal(undo.media.date, "0001-01-01T00:00:00Z");
});

test("interrupted conversion and rollback deny edits and signing until the pinned v2 catalog returns", async () => {
    const s = library();
    const read = () =>
        s.call("media-urls", {}, { ids: [id], variant: "original" });
    const edit = () =>
        s.call(
            "media/" + id,
            {},
            {
                revision: "r1",
                operationId: "after-interruption",
                patch: { title: "Recovered" },
            },
            "PATCH",
        );
    const before = structuredClone(s.rows.get("MEDIA#" + id));
    for (const control of [
        { state: "building" },
        { schemaVersion: 1 },
        { generation: "2" },
    ]) {
        s.rows.set("CONTROL", wire({ ...f.control, ...control }));
        assert.equal((await read()).status, 409);
        assert.equal((await edit()).status, 409);
    }
    assert.deepEqual(s.signed, []);
    assert.deepEqual(s.commits, []);
    assert.deepEqual(s.rows.get("MEDIA#" + id), before);
    s.rows.set("CONTROL", wire(f.control));
    assert.equal((await read()).status, 200);
    assert.equal((await edit()).media.title, "Recovered");
    assert.equal(s.commits.length, 1);
    assert.equal(s.signed[0].Key, config.root + "media/" + id);
});

const pin = { catalogId: env.CATALOG_ID, generation: "1" };
const usagePath = "storage-usage";
test("storage listing is bound, shared, resumable and independent of catalog rows", async () => {
    const api = library();
    api.time = Date.UTC(2026, 11, 19);
    const before = structuredClone(api.rows);
    let pages = 0;
    api.list = async (
        { Bucket, Prefix, MaxKeys, ContinuationToken },
        signal,
    ) => {
        assert.equal(Bucket, "photos");
        assert.equal(MaxKeys, 1000);
        assert(!signal.aborted);
        const media = pages < 50;
        assert.equal(
            Prefix,
            config.root + (media ? "media/" : "thumbnails/v1/"),
        );
        const index = media ? pages : pages - 50;
        assert.equal(ContinuationToken, index ? String(index) : undefined);
        pages++;
        const more = pages !== 50 && pages !== 150;
        return {
            Contents: Array.from({ length: 1000 }, (_, i) => ({
                Key: Prefix + i,
                Size: media ? 200 : 10,
            })),
            IsTruncated: more,
            NextContinuationToken: more ? String(index + 1) : undefined,
        };
    };
    assert((await api.call("library")).capabilities.includes(usagePath));
    for (const extra of [
        { prefix: "x" },
        { bucket: "other" },
        { force: true },
        { token: "next" },
        { totals: 0 },
    ])
        assert.equal(
            (await api.call(usagePath, {}, { ...pin, ...extra })).status,
            400,
        );
    assert.equal((await api.call(usagePath, {}, {})).status, 400);
    assert.equal(
        (await api.call(usagePath, {}, { ...pin, generation: "2" })).status,
        409,
    );
    assert.equal((await api.call(usagePath)).result, null);
    assert.equal(pages, 0);
    const post = () => api.call(usagePath, {}, pin);
    const contenders = await Promise.all([post(), post()]);
    assert(contenders.every((r) => r.result === null));
    assert.equal(pages, 10);
    for (let i = 1; i < 14; i++) assert.equal((await post()).result, null);
    const done = await post();
    assert.equal(pages, 150);
    assert.deepEqual(done.result.originals, {
        bytes: "10000000",
        count: "50000",
    });
    assert.deepEqual(done.result.thumbnails, {
        bytes: "1000000",
        count: "100000",
    });
    assert(!JSON.stringify(done).includes(config.root));
    assert.deepEqual((await post()).result, done.result);
    assert.equal(pages, 150);
    const summary = [...api.rows.keys()].filter((k) =>
        k.startsWith("STORAGE#v1#"),
    );
    assert.equal(summary.length, 1);
    api.rows.delete(summary[0]);
    assert.deepEqual(api.rows, before);
    assert.equal(api.commits.length, 0);
});

test("expired leases cannot publish over a new winner and errors preserve completed totals", async () => {
    const api = library();
    api.time = Date.UTC(2026, 0, 1);
    const post = () => api.call(usagePath, {}, pin);
    const empty = () => ({ IsTruncated: false });
    let release, started;
    const ready = new Promise((resolve) => (started = resolve));
    api.list = async () =>
        new Promise((resolve) => {
            release = resolve;
            started();
        });
    const stale = post();
    await ready;
    api.time += 35001;
    api.list = empty;
    const done = await post();
    assert.equal(done.result.originals.bytes, "0");
    release({
        IsTruncated: false,
        Contents: [{ Key: config.root + "media/a", Size: 300 }],
    });
    assert.deepEqual((await stale).result, done.result);
    api.time += 900000;
    for (const [i, list] of [
        () => {
            throw Error("AccessDenied");
        },
        () => ({
            IsTruncated: false,
            Contents: [{ Key: "other/media/a", Size: 10 }],
        }),
        () => ({
            IsTruncated: false,
            Contents: [{ Key: config.root + "media/a", Size: -1 }],
        }),
        () => ({ IsTruncated: true }),
        () => ({ IsTruncated: true, NextContinuationToken: "same" }),
    ].entries()) {
        api.list = list;
        const error = await post();
        assert.equal(error.retryMs, Math.min(900000, 60000 * 2 ** i));
        assert.deepEqual(error.result, done.result);
        assert.equal((await post()).retryMs, error.retryMs);
        api.time += error.retryMs;
    }
    api.list = () => {
        api.rows.get("CONTROL").generation.N = "2";
        return empty();
    };
    assert.equal((await post()).status, 409);
    api.rows.get("CONTROL").generation.N = "1";
    assert.deepEqual((await api.call(usagePath)).result, done.result);
});
