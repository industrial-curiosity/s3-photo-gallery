import test from "node:test";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { purge } from "../handlers/gallery/purge.mjs";
import { cleanVersions } from "../handlers/gallery/purge-storage.mjs";

const id = "a".repeat(64);
const identity = { catalogId: "home", generation: "2" };
const root = "photos/home/";
const key = root + "media/" + id;
const target = { id, revision: "old" };
const path = "/v2/purges";

function fixture() {
    const manifest = randomUUID();
    const rows = new Map();
    const c = {
        ...identity,
        pk: "LIBRARY#home",
        table: "catalog",
        root,
        bucket: "test",
        now: Date.now,
    };
    const row = (sk, fields) =>
        rows.set(sk, { PK: { S: c.pk }, SK: { S: sk }, ...fields });
    const date = "2020-01-01T00:00:00.000000000Z";
    row("CONTROL", {
        catalogId: { S: "home" },
        generation: { N: "2" },
        schemaVersion: { N: "2" },
        sequence: { N: "9" },
        state: { S: "ready" },
    });
    row("MEDIA#" + id, {
        data: {
            S: JSON.stringify({
                ...target,
                key,
                name: "test.jpg",
                date,
                size: 12,
                title: "",
                description: "",
                tags: ["one"],
                category: "Photos",
            }),
        },
        kind: { S: "image" },
        cloudTrashed: { BOOL: true },
        sequence: { N: "9" },
        revision: { S: "old" },
        browsePK: { S: c.pk + "#TRASH" },
        browseSK: { S: date + "#" + id },
        dateOrigin: { S: "manual" },
    });
    row("FACET#" + id + "#C", {});
    row("FACET#" + id + "#T00", {});
    row("CATEGORY#UGhvdG9z", {});
    const transactions = [];
    const requests = [];
    c.storage = async (command) => {
        requests.push(command.input);
        return { IsTruncated: false };
    };
    c.send = async (command, { abortSignal }) => {
        abortSignal.throwIfAborted();
        const input = command.input;
        if (input.Key) return { Item: rows.get(input.Key.SK.S) };
        if (input.RequestItems)
            return {
                Responses: {
                    catalog: input.RequestItems.catalog.Keys.map((k) =>
                        rows.get(k.SK.S),
                    ).filter(Boolean),
                },
            };
        if (input.KeyConditionExpression) {
            assert.equal(input.ConsistentRead, true);
            const entries = [...rows.keys()]
                .sort()
                .filter(
                    (sk) =>
                        sk.startsWith(
                            input.ExpressionAttributeValues[":prefix"].S,
                        ) && sk > (input.ExclusiveStartKey?.SK.S ?? ""),
                );
            const Items = entries.slice(0, 1).map((sk) => rows.get(sk));
            return {
                Items,
                LastEvaluatedKey: entries.length > 1 ? Items[0] : undefined,
            };
        }
        const actions = input.TransactItems;
        transactions.push(actions);
        c.before?.(actions);
        for (const action of actions) {
            const operation = Object.values(action)[0];
            const saved = rows.get((operation.Item ?? operation.Key).SK.S);
            const condition = operation.ConditionExpression;
            const values = operation.ExpressionAttributeValues;
            if (
                (condition === "attribute_not_exists(SK)" && saved) ||
                (condition?.includes("cloudTrashed") &&
                    (!saved?.cloudTrashed.BOOL ||
                        saved.revision.S !== values[":old"].S)) ||
                (values?.[":previous"] &&
                    saved.sequence.N !== values[":previous"].N) ||
                (values?.[":owner"] && saved?.owner.S !== values[":owner"].S) ||
                (values?.[":attempt"] &&
                    saved?.attempt.S !== values[":attempt"].S) ||
                (values?.[":now"] &&
                    Number(saved?.leaseUntil?.N) > Number(values[":now"].N))
            ) {
                throw Object.assign(new Error(), {
                    name: "TransactionCanceledException",
                });
            }
        }
        for (const { Put, Delete, Update } of actions) {
            if (Put) rows.set(Put.Item.SK.S, Put.Item);
            if (Delete) rows.delete(Delete.Key.SK.S);
            if (Update) {
                const saved = rows.get(Update.Key.SK.S);
                if (saved.remaining)
                    saved.remaining = {
                        N: String(Number(saved.remaining.N) - 1),
                    };
                else saved.sequence = Update.ExpressionAttributeValues[":next"];
            }
        }
        c.after?.(actions);
    };
    return {
        c,
        rows,
        transactions,
        requests,
        manifest,
        admit: (items = [target], extra = {}) =>
            purge(
                c,
                "POST",
                path,
                {},
                { ...identity, id: manifest, items, ...extra },
            ),
        advance: () =>
            purge(c, "POST", path + "/" + manifest + "/continue", {}, identity),
        list: (q) => purge(c, "GET", path, q ?? {}),
        detail: (q) => purge(c, "GET", path + "/" + manifest, q ?? {}),
    };
}

test("immutable chunked manifest, bounded admission, consistent recovery and ordered paging", async () => {
    const f = fixture();
    for (const items of [
        [],
        [target, target],
        [{ ...target, Key: key }],
        [{ ...target, revision: "x".repeat(1024 * 1024) }],
        Array.from({ length: 641 }, (_, i) => ({
            ...target,
            id: i.toString(16).padStart(64, "0"),
        })),
    ]) {
        await assert.rejects(f.admit(items), { status: 400 });
    }
    await assert.rejects(f.admit([target], { bucket: "test" }), {
        status: 400,
    });
    await assert.rejects(f.admit([target], { generation: "3" }), {
        status: 409,
    });
    assert.equal(f.transactions.length, 0);
    const items = Array.from({ length: 640 }, (_, i) => ({
        id: i.toString(16).padStart(64, "0"),
        revision: "é".repeat(500),
    }));
    const first = await f.admit(items);
    assert.equal(first.counts.queued, 640);
    assert.equal(first.items.length, 100);
    assert.equal(
        (await f.detail({ cursor: first.cursor })).items[0].id,
        items[100].id,
    );
    assert.deepEqual(await f.admit(items), first);
    await assert.rejects(f.admit(items.reverse()), { status: 409 });
    assert.deepEqual((await f.list()).ids, [f.manifest]);
    const second = randomUUID();
    await f.admit([target], { id: second });
    const page = await f.list();
    assert.deepEqual(
        [...page.ids, ...(await f.list({ cursor: page.cursor })).ids],
        [second, f.manifest].sort(),
    );
    f.c.generation = "3";
    assert.deepEqual((await f.list()).ids, []);
    await assert.rejects(f.detail(), { status: 404 });
    assert.deepEqual(f.requests, []);
});

test("lost claim and completion replies preserve one removal, release and re-import", async () => {
    const f = fixture();
    const original = f.rows.get("MEDIA#" + id);
    await f.admit();
    f.c.after = (actions) => {
        if (actions.some((a) => a.Delete?.Key.SK.S === "MEDIA#" + id))
            throw new Error("lost claim");
        if (actions.some((a) => a.Delete?.Key.SK.S === "WRITE#" + id)) {
            f.rows.set("MEDIA#" + id, {
                ...original,
                revision: { S: "fresh" },
            });
            throw new Error("lost completion");
        }
    };
    const result = await f.advance();
    assert.equal(result.done, true);
    assert.deepEqual(result.items, [{ id, state: "completed" }]);
    assert.deepEqual((await f.list()).ids, []);
    assert.deepEqual(await f.admit(), result);
    assert.deepEqual(await f.advance(), result);
    assert.equal(f.rows.get("CONTROL").sequence.N, "10");
    assert.equal(f.rows.get("REMOVED#" + id).sequence.N, "10");
    assert.equal(f.rows.get("CHANGE#00000000000000000010").deleted.BOOL, true);
    assert.equal(f.rows.get("MEDIA#" + id).revision.S, "fresh");
    assert.ok(f.rows.has("CATEGORY#UGhvdG9z"));
    for (const sk of [
        "WRITE#" + id,
        "FACET#" + id + "#T00",
        "FACET#" + id + "#C",
    ])
        assert.ok(!f.rows.has(sk));
    assert.deepEqual(
        f.requests.map((input) => input.Prefix),
        [
            key,
            root + "thumbnails/v1/" + id + "/320.webp",
            root + "thumbnails/v1/" + id + "/1280.webp",
        ],
    );
});

for (const reason of ["Busy", "Changed", "Restored", "Missing"]) {
    test(reason + " skips without storage access", async () => {
        const f = fixture();
        await f.admit();
        if (reason === "Busy")
            f.c.before = () =>
                f.rows.set("WRITE#" + id, { owner: { S: "producer" } });
        if (reason === "Changed")
            f.c.before = () => {
                f.rows.get("MEDIA#" + id).revision.S = "new";
            };
        if (reason === "Missing") f.rows.delete("MEDIA#" + id);
        if (reason === "Restored")
            f.c.before = () => {
                f.rows.get("MEDIA#" + id).cloudTrashed.BOOL = false;
            };
        assert.deepEqual((await f.advance()).items, [
            { id, state: "skipped", reason },
        ]);
        assert.equal(f.rows.get("CONTROL").sequence.N, "9");
        if (reason === "Busy")
            assert.equal(f.rows.get("WRITE#" + id).owner.S, "producer");
        assert.deepEqual(f.requests, []);
    });
}

test("partial success preserves current marker, follows both markers and retries only outstanding versions", async () => {
    const f = fixture();
    await f.admit();
    const versions = ["latest", "old", "null"];
    const deleted = [];
    const markers = [];
    f.c.storage = async ({ input }) => {
        if (input.Delete) {
            const ids = input.Delete.Objects.map(({ Key, VersionId }) =>
                Key === key ? VersionId : Key,
            );
            deleted.push(ids);
            versions.splice(versions.indexOf(ids[0]), 1);
            return ids.length > 1
                ? {
                      Errors: [
                          { Code: "AccessDenied", VersionId: "null", Key: key },
                      ],
                  }
                : {};
        }
        if (input.Prefix !== key || !versions.length)
            return { IsTruncated: false };
        const [marker, ...older] = versions;
        if (input.KeyMarker) {
            markers.push([input.KeyMarker, input.VersionIdMarker]);
            return {
                IsTruncated: false,
                Versions: [
                    ...older.map((VersionId) => ({
                        Key: key,
                        IsLatest: false,
                        VersionId,
                    })),
                    { Key: key + "-other", VersionId: "keep", IsLatest: true },
                ],
            };
        }
        return {
            IsTruncated: !!older.length,
            NextKeyMarker: key,
            NextVersionIdMarker: marker,
            DeleteMarkers: [{ Key: key, IsLatest: true, VersionId: marker }],
        };
    };
    const result = await f.advance();
    assert.equal(result.items[0].state, "blocked");
    assert.match(result.items[0].reason, /retention/);
    assert.ok(f.rows.has("WRITE#" + id));
    assert.ok(!f.rows.has("MEDIA#" + id));
    assert.equal((await f.detail()).done, false);
    assert.deepEqual((await f.list()).ids, [f.manifest]);
    assert.equal((await f.advance()).done, true);
    assert.deepEqual(deleted, [["old", "null"], ["null"], ["latest"]]);
    assert.deepEqual(markers, [
        [key, "latest"],
        [key, "latest"],
    ]);
});

test("a new attempt during listing fences deletion and stale completion", async () => {
    const f = fixture();
    await f.admit();
    f.c.storage = async ({ input }) => {
        f.requests.push(input);
        const lock = f.rows.get("WRITE#" + id);
        lock.attempt = { S: "other" };
        return {
            IsTruncated: false,
            Versions: [{ Key: key, VersionId: "foreign", IsLatest: true }],
        };
    };
    assert.equal((await f.advance()).items[0].state, "pending");
    assert.equal(f.requests.length, 1);
    assert.equal(f.rows.get("WRITE#" + id).attempt.S, "other");
});

test("reject malformed and stalled pages before deletion", async () => {
    const valid = { Key: key, VersionId: "v1", IsLatest: true };
    for (const page of [
        {},
        { IsTruncated: false, Versions: [{ Key: key, IsLatest: true }] },
        {
            IsTruncated: true,
            Versions: [valid],
            NextKeyMarker: key,
            NextVersionIdMarker: "v1",
        },
    ]) {
        const requests = [];
        const result = await cleanVersions(
            {
                root,
                storage: async ({ input }) => {
                    requests.push(input);
                    return page;
                },
            },
            id,
            () => true,
        );
        assert.equal(result.state, "blocked");
        assert.ok(requests.every((input) => !input.Delete));
    }
});

test("restart after a thousand older versions, throttling and lost delete reply", async (t) => {
    const versions = Array.from({ length: 1002 }, (_, i) => ({
        Key: key,
        IsLatest: i === 0,
        VersionId: String(i),
    }));
    const batches = [];
    const listings = [];
    const started = performance.now();
    const c = {
        root,
        signal: new AbortController().signal,
        storage: async ({ input }) => {
            if (input.Delete) {
                const ids = input.Delete.Objects.map(
                    (object) => object.VersionId,
                );
                batches.push(ids);
                if (batches.length === 1)
                    return { Errors: [{ Code: "SlowDown" }] };
                for (const version of ids) {
                    const index = versions.findIndex(
                        (v) => v.VersionId === version,
                    );
                    versions.splice(index, 1);
                }
                if (batches.length === 2) throw new Error("lost delete reply");
                return {};
            }
            listings.push(input);
            if (input.Prefix !== key) return { IsTruncated: false };
            const start = input.KeyMarker
                ? versions.findIndex(
                      (v) => v.VersionId === input.VersionIdMarker,
                  ) + 1
                : 0;
            const Versions = versions.slice(start, start + 1000);
            const IsTruncated = start + Versions.length < versions.length;
            return {
                Versions,
                IsTruncated,
                ...(IsTruncated
                    ? {
                          NextKeyMarker: key,
                          NextVersionIdMarker: Versions.at(-1).VersionId,
                      }
                    : {}),
            };
        },
    };
    const clean = () => cleanVersions(c, id, () => true);
    assert.equal((await clean()).state, "pending");
    assert.equal((await clean()).state, "completed");
    assert.deepEqual(
        batches.map((batch) => batch.length),
        [1000, 1000, 1, 1],
    );
    assert.deepEqual(batches[0], batches[1]);
    assert.deepEqual(batches.slice(2), [["1001"], ["0"]]);
    assert.deepEqual(
        listings.map((input) => input.VersionIdMarker),
        [
            undefined,
            "999",
            undefined,
            "999",
            undefined,
            undefined,
            undefined,
            undefined,
            undefined,
        ],
    );
    t.diagnostic(
        `1002 synthetic versions, ${listings.length} lists, ${batches.length} deletes, one throttle and one lost reply in ${Math.round(performance.now() - started)} ms`,
    );
});

test("sequence contention retries from fresh CONTROL and clears three populated keys", async () => {
    const f = fixture();
    await f.admit();
    f.c.before = (actions) => {
        if (actions.some((a) => a.Update?.Key.SK.S === "CONTROL")) {
            f.rows.get("CONTROL").sequence = { N: "25" };
            f.c.before = undefined;
        }
    };
    const keys = [
        key,
        root + "thumbnails/v1/" + id + "/320.webp",
        root + "thumbnails/v1/" + id + "/1280.webp",
    ];
    const live = new Set(keys);
    const listed = [];
    f.c.storage = async ({ input }) => {
        if (input.Delete) {
            const [{ Key, VersionId }] = input.Delete.Objects;
            if (VersionId === "v1") live.delete(Key);
            return {};
        }
        listed.push(input.Prefix);
        return {
            IsTruncated: false,
            Versions: live.has(input.Prefix)
                ? [{ Key: input.Prefix, VersionId: "v1", IsLatest: true }]
                : [],
        };
    };
    assert.equal((await f.advance()).done, true);
    assert.deepEqual(
        listed,
        keys.flatMap((k) => [k, k]),
    );
    assert.equal(live.size, 0);
    assert.equal(f.rows.get("CONTROL").sequence.N, "26");
    assert.equal(f.rows.get("REMOVED#" + id).sequence.N, "26");
});

test("mixed skip and success keep recovery visible until both finish", async () => {
    const f = fixture();
    const missing = { ...target, id: "b".repeat(64) };
    await f.admit([missing, target]);
    f.c.before = (actions) => {
        const claim = actions.find((a) => a.Delete?.Key.SK.S === "MEDIA#" + id);
        if (!claim) return;
        assert([...f.rows.keys()].some((k) => k.startsWith("PENDING#")));
        assert.equal(
            claim.Delete.ConditionExpression,
            "revision = :old AND cloudTrashed = :trash",
        );
        const control = actions.find(
            (a) => a.Update?.Key.SK.S === "CONTROL",
        ).Update;
        assert.equal(
            control.ConditionExpression,
            "#seq = :previous AND catalogId = :catalog AND #generation = :generation AND #state = :ready AND schemaVersion = :version",
        );
        const lock = actions.find(
            (a) => a.Put?.Item.SK.S === "WRITE#" + id,
        ).Put;
        assert.equal(lock.ConditionExpression, "attribute_not_exists(SK)");
    };
    const result = await f.advance();
    assert.deepEqual(
        result.items.map((i) => i.state),
        ["skipped", "completed"],
    );
    assert.equal(result.done, true);
    assert.deepEqual((await f.list()).ids, []);
});
