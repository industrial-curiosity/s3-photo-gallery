import test from "node:test";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { settings, fixture, file, pin } from "./fixtures/phone-library.mjs";
import { base64 } from "../handlers/gallery/upload-storage.mjs";
import { recover } from "../tools/recover-upload.mjs";
import { S3Client } from "@aws-sdk/client-s3";
import { signUploadPart } from "../handlers/gallery/index.mjs";
const bytes = Buffer.from([255, 216, 255, 1]);
const original = file(bytes);
const path = "uploads/" + original.operationId;
const source = ({ id, size, composite }) => ({ id, size, composite });
const check = async (f) =>
    (await f.request("uploads/check", { files: [source(original)] })).files[0];
async function send(f, item = original, data = bytes) {
    const url = "uploads/" + item.operationId;
    await f.request("uploads", item);
    const job = await f.request(url + "/advance", {});
    assert.equal(job.state, "uploading");
    const part = {
        number: 1,
        size: data.length,
        checksum: base64(item.sha256 ?? item.id),
    };
    const grant = await f.request(url + "/parts", part);
    const etag = f.put(grant.url, data);
    for (let i = 0; i < 2; i++)
        assert.equal(
            (await f.request(url + "/parts", { ...part, etag })).next,
            2,
        );
    return url + "/advance";
}
async function finish(f, item, data) {
    const step = await send(f, item, data);
    for (const state of ["assembling", "verifying", "done", "done"])
        assert.equal((await f.request(step, {})).state, state);
}
test("explicit pins and owner binding gate admission, part access and recovery", async () => {
    const f = fixture();
    assert.equal((await fixture(false).api("uploads")).status, 404);
    assert.equal((await f.api("uploads", original)).status, 400);
    assert.equal(
        (await f.api("uploads", { ...original, ...pin, generation: "2" }))
            .status,
        409,
    );
    assert.equal(
        (await f.api("uploads", { ...original, ...pin, Key: "elsewhere" }))
            .status,
        400,
    );
    await f.request("uploads", original);
    assert.equal(
        (await f.api("uploads", { ...original, ...pin, name: "other" })).status,
        409,
    );
    const foreign = "1".repeat(16);
    assert.equal((await f.api(path, undefined, foreign)).status, 404);
    assert.equal((await f.api("uploads", undefined, null)).status, 403);
    assert.equal(
        (await f.request("uploads", undefined, foreign)).jobs.length,
        0,
    );
    assert.equal((await f.request("uploads")).jobs.length, 1);
    await f.request(path + "/advance", {});
    assert.equal((await f.request(path + "/cancel", {})).state, "cancelled");
    assert.equal(f.handles.size, 0);
    assert.equal(
        (
            await f.api(path + "/parts", {
                ...pin,
                number: 1,
                checksum: base64(original.id),
                size: 4,
            })
        ).status,
        409,
    );
});
test("conditional shared settings survive stale saves, wrong fields and denied reads", async () => {
    const f = fixture(),
        key = "test/configuration/thumbnails.json",
        route = "thumbnail-settings";
    assert.deepEqual((await f.request(route)).values, settings.defaults);
    const created = await f.request(route, {
        values: settings.custom,
        etag: null,
    });
    assert.equal(created.conflict, false);
    assert.equal(
        (await f.request(route, { values: settings.stale, etag: null }))
            .conflict,
        true,
    );
    assert.deepEqual(
        (await f.request("uploads", original)).settings,
        settings.custom,
    );
    f.objects.set(key, {
        ETag: '"producer"',
        bytes: Buffer.from(JSON.stringify(settings.stale)),
    });
    const conflict = await f.request(route, {
        values: settings.defaults,
        etag: created.etag,
    });
    assert.deepEqual(conflict.values, settings.stale);
    assert.equal(conflict.conflict, true);
    assert.deepEqual(
        (await f.request("uploads", file(bytes))).settings,
        settings.stale,
    );
    assert.equal(
        (
            await f.request(route, {
                values: settings.defaults,
                etag: conflict.etag,
            })
        ).conflict,
        false,
    );
    for (const values of [
        settings.malformed,
        { ...settings.defaults, extra: 1 },
        { ...settings.defaults, previewQuality: 1.5 },
    ]) {
        assert.equal(
            (await f.api(route, { ...pin, values, etag: null })).status,
            400,
        );
    }
    f.deny = true;
    assert.equal((await f.api(route)).status, 503);
    f.deny = false;
    f.objects.get(key).bytes = Buffer.from("{}");
    assert.equal((await f.api(route)).status, 503);
});
test("lost completion, contention and repeated selection publish once and preserve edits", async () => {
    const f = fixture();
    assert.equal((await check(f)).state, "missing");
    const step = await send(f);
    const lock = "WRITE#" + original.id;
    f.rows.set(lock, { owner: { S: "photo-copy" } });
    assert.equal((await f.api(step, pin)).status, 409);
    f.rows.delete(lock);
    assert.equal((await f.request(step, {})).state, "assembling");
    assert.equal((await f.request(path + "/cancel", {})).state, "assembling");
    f.timeout = true;
    assert.equal((await f.api(step, pin)).status, 503);
    assert.equal((await f.request(step, {})).state, "verifying");
    f.race = true;
    assert.equal((await f.api(step, pin)).status, 409);
    assert.ok(f.rows.has(lock));
    assert.equal((await f.request(step, {})).state, "done");
    await f.request(step, {});
    assert.equal(f.rows.has(lock), false);
    assert.equal((await check(f)).state, "verified");
    assert.equal(
        f.calls.filter(
            (c) =>
                c.constructor.name === "GetObjectCommand" &&
                !c.input.Key.endsWith(".json"),
        ).length,
        0,
    );
    const media = f.rows.get("MEDIA#" + original.id);
    assert.equal(
        media.browseSK.S,
        "2025-12-31T22:00:00.120000000Z#" + original.id,
    );
    media.data.S = media.data.S.replace(
        '"description":""',
        '"description":"edited","future":123456789012345678901',
    );
    const duplicate = file(bytes, "new.jpg");
    await f.request("uploads", duplicate);
    for (const state of ["verifying", "done"])
        assert.equal(
            (
                await f.request(
                    "uploads/" + duplicate.operationId + "/advance",
                    {},
                )
            ).state,
            state,
        );
    assert.equal(f.rows.get("CONTROL").sequence.N, "1");
    assert.equal((await check(f)).media.description, "edited");
    assert.equal(
        (
            await f.request("uploads/check", {
                files: [source(file(Buffer.from("diff")))],
            })
        ).files[0].state,
        "missing",
    );
    media.cloudTrashed.BOOL = true;
    media.browsePK.S = "LIBRARY#test#TRASH";
    assert.equal((await check(f)).state, "trash");
});
test("preview publication merges both recipe slots with the latest metadata", async () => {
    const f = fixture();
    await f.request("thumbnail-settings", {
        values: settings.custom,
        etag: null,
    });
    await finish(f);
    const sk = "MEDIA#" + original.id;
    const row = f.rows.get(sk);
    row.data.S = row.data.S.replace(
        '"description":""',
        '"description":"edited","future":123456789012345678901',
    );
    for (const [name, { width, height, compression }] of Object.entries(
        settings.slots,
    )) {
        const data = Buffer.from(name),
            preview = file(data);
        await finish(
            f,
            {
                ...original,
                operationId: preview.operationId,
                slot: Number(name),
                width,
                height,
                sha256: preview.id,
                composite: preview.composite,
                size: data.length,
                settings: original.operationId,
            },
            data,
        );
        assert.equal(
            f.rows.get(sk).thumbnails.M[name].M.compression.S,
            compression,
        );
    }
    assert.match(f.rows.get(sk).data.S, /123456789012345678901/);
    assert.equal(f.rows.get("CONTROL").sequence.N, "3");
    assert.equal(f.handles.size, 0);
    assert.equal(
        [...f.rows.keys()].filter((k) => k.startsWith("PART#")).length,
        0,
    );
});
test("legacy comparison pins ranges, refuses same-size corruption and rechecks current version", async () => {
    const f = fixture();
    await finish(f);
    const remote = f.objects.get("test/media/" + original.id);
    delete remote.ChecksumSHA256;
    remote.VersionId = "legacy";
    assert.equal((await check(f)).state, "compare");
    for (const mismatch of [true, false]) {
        const item = { ...original, operationId: randomUUID(), compare: true };
        const step = "uploads/" + item.operationId + "/advance";
        await f.request("uploads", item);
        const result = await f.request(step, {
            offset: 0,
            checksum: base64(mismatch ? "0".repeat(64) : original.id),
        });
        if (mismatch) assert.equal(result.state, "conflict");
        else {
            assert.equal(result.offset, bytes.length);
            await f.request(step, {});
            await f.request(step, {});
            assert.equal((await check(f)).state, "verified");
        }
    }
    remote.VersionId = "different";
    assert.equal((await check(f)).state, "compare");
});
test("removal fences prevent stale finalization and allow a new import", async () => {
    const f = fixture();
    const step = await send(f);
    f.rows.set("REMOVED#" + original.id, { sequence: { N: "3" } });
    assert.equal((await f.request(step, {})).state, "conflict");
    assert.equal(f.objects.size, 0);
    await finish(f, { ...file(bytes), removed: "3" });
    assert.equal((await check(f)).state, "verified");
});

test("owner recovery finishes a claimed operation without new upload authority", async () => {
    const f = fixture();
    const step = await send(f);
    await f.request(step, {});
    assert.equal((await fixture(false).api(path)).status, 404);
    const request = async (url, body) => {
        assert.ok(!url.endsWith("/parts"));
        return f.request(url, body);
    };
    assert.equal((await recover(request))[0].state, "assembling");
    assert.equal((await recover(request, original.operationId)).state, "done");
    assert.equal((await check(f)).state, "verified");
    assert.deepEqual(await recover(request), []);
    const another = file(Buffer.from("more"));
    await f.request("uploads", another);
    assert.equal(
        (await recover(request, another.operationId)).state,
        "cancelled",
    );
    assert.equal(f.handles.size, 0);
});

test("multipart binds every offset, reconciles a lost part and verifies paged storage attributes", async () => {
    const f = fixture();
    const data = Buffer.alloc(100 * 1024 * 1024, 7);
    const item = file(data);
    const chunks = [];
    for (let start = 0; start < data.length; start += 16 * 1024 * 1024)
        chunks.push(data.subarray(start, start + 16 * 1024 * 1024));
    const hashes = chunks.map((chunk) => file(chunk).id);
    item.composite =
        base64(file(Buffer.from(hashes.join(""), "hex")).id) +
        "-" +
        chunks.length;
    const path = "uploads/" + item.operationId;
    const advance = () => f.request(path + "/advance", {});
    await f.request("uploads", item);
    await advance();
    async function upload(i) {
        const part = {
            number: i + 1,
            size: chunks[i].length,
            checksum: base64(hashes[i]),
        };
        const grant = await f.request(path + "/parts", part);
        const etag = f.put(grant.url, chunks[i]);
        await f.request(path + "/parts", { ...part, etag });
    }
    assert.equal(
        (
            await f.api(path + "/parts", {
                ...pin,
                number: 2,
                size: chunks[1].length,
                checksum: base64(hashes[1]),
            })
        ).status,
        409,
    );
    for (let i = 0; i < chunks.length; i++) await upload(i);
    const handle = [...f.handles.values()][0];
    handle.parts.delete(chunks.length);
    assert.equal((await advance()).next, chunks.length);
    await upload(chunks.length - 1);
    assert.equal((await advance()).state, "assembling");
    assert.equal((await advance()).state, "verifying");
    for (let i = 0; i < 4; i++)
        assert.equal((await advance()).state, "verifying");
    assert.equal((await advance()).state, "done");
    await advance();
    assert.deepEqual(
        f.calls
            .filter((c) => c.constructor.name === "GetObjectAttributesCommand")
            .map((c) => c.input.PartNumberMarker),
        [undefined, "2", "4", "6"],
    );
    assert.ok(
        !f.calls.some(
            (c) =>
                c.constructor.name === "GetObjectCommand" &&
                c.input.Key.includes("/media/"),
        ),
    );
});

test("SDK grant restricts the exact part, checksum header and content length", async () => {
    const client = new S3Client({
        region: "us-east-1",
        credentials: {
            accessKeyId: "synthetic",
            secretAccessKey: randomUUID(),
        },
    });
    const result = new URL(
        await signUploadPart(client, {
            Bucket: "synthetic-library",
            Key: "test/media/" + original.id,
            PartNumber: 1,
            UploadId: "synthetic-upload",
            ContentLength: bytes.length,
            ChecksumSHA256: base64(original.id),
        }),
    );
    assert.equal(result.searchParams.get("partNumber"), "1");
    assert.equal(result.searchParams.get("uploadId"), "synthetic-upload");
    assert.equal(result.searchParams.get("X-Amz-Expires"), "300");
    assert.equal(
        result.searchParams.get("X-Amz-SignedHeaders"),
        "content-length;host;x-amz-checksum-sha256",
    );
    client.destroy();
});
test("an expired transfer restarts only after reconciliation and refuses foreign locks", async () => {
    const f = fixture();
    await send(f);
    f.handles.clear();
    const step = path + "/advance";
    assert.equal((await f.request(step, { resume: true })).state, "new");
    await send(f);
    assert.equal((await f.request(step, {})).state, "assembling");
    f.rows.get("WRITE#" + original.id).owner.S = "different writer";
    assert.equal((await f.api(step, pin)).status, 409);
    assert.equal(f.objects.size, 0);
});

test("an interrupted legacy comparison resumes at the exact range and detects a replaced version", async () => {
    const f = fixture();
    const chunk = 8 * 1024 * 1024;
    const bytes = Buffer.alloc(chunk + 17, 7);
    const entry = file(bytes);
    await finish(f, entry, bytes);
    const object = f.objects.get("test/media/" + entry.id);
    delete object.ChecksumSHA256;
    object.VersionId = "legacy";
    const job = await f.request("uploads", {
        ...entry,
        operationId: randomUUID(),
        compare: true,
    });
    const url = "uploads/" + job.operationId;
    const range = {
        offset: 0,
        checksum: base64(file(bytes.subarray(0, chunk)).id),
    };
    await f.request(url + "/advance", range);
    assert.equal((await f.request(url)).offset, chunk);
    assert.equal(
        (await f.api(url + "/advance", { ...pin, ...range })).status,
        400,
    );
    object.VersionId = "changed";
    assert.equal(
        (
            await f.api(url + "/advance", {
                ...pin,
                offset: chunk,
                checksum: base64(file(bytes.subarray(chunk)).id),
            })
        ).status,
        409,
    );
    assert.equal((await f.request(url)).offset, chunk);
});
test("pending jobs are scoped and paginated without scanning completed receipts", async () => {
    const f = fixture();
    for (let i = 0; i < 51; i++) await f.request("uploads", file(bytes));
    const first = await f.request("uploads");
    assert.equal(first.jobs.length, 50);
    const last = await f.request("uploads?cursor=" + first.cursor);
    assert.equal(last.jobs.length, 1);
    assert.equal(
        new Set([...first.jobs, ...last.jobs].map((j) => j.operationId)).size,
        51,
    );
    assert.equal(last.cursor, undefined);
});

function assertTimestamp(actual, expected) {
    const { date, dateSource, offsetUnknown } = actual;
    assert.deepEqual({ date, dateSource, offsetUnknown }, expected);
}

test("dated admissions preserve provenance across retries, Browse day filters and second-device reads", async () => {
    for (const [dateSource, date, offsetUnknown] of [
        ["capture", "2026-01-01T00:00:00.123456789+02:00", false],
        ["capture", "2026-01-01T00:00:00.123400Z", true],
        ["embedded", "2026-01-01T22:00:00-05:00", false],
        ["filename", "2026-01-01T00:00:00Z", true],
        ["modified", "2026-01-01T01:23:45.010Z", false],
        ["manual", "2026-01-01T12:00:00Z", true],
    ]) {
        const f = fixture();
        const timestamp = { date, dateSource, offsetUnknown };
        const item = { ...original, ...timestamp };
        assertTimestamp(await f.request("uploads", item), timestamp);
        assertTimestamp((await f.request("uploads")).jobs[0], timestamp);
        assertTimestamp(await f.request(path), timestamp);
        assert.equal(
            (
                await f.api("uploads", {
                    ...pin,
                    ...item,
                    date: "2026-02-02T01:23:00Z",
                })
            ).status,
            409,
        );
        assert.equal(
            (
                await f.api("uploads", {
                    ...pin,
                    ...item,
                    dateSource: "embedded",
                    offsetUnknown: !offsetUnknown,
                })
            ).status,
            409,
        );
        await finish(f, item);
        assertTimestamp(await f.request(path), timestamp);
        const anotherKey = "1".repeat(16);
        const { media } = await f.request(
            "media/" + item.id,
            undefined,
            anotherKey,
        );
        assertTimestamp(media, timestamp);
        assert.equal(
            media.dateOrigin,
            dateSource === "manual" ? "manual" : "recovered",
        );
        assert.equal(media.name, item.name);
        assert.equal(media.title, item.name);
        assertTimestamp(
            (await f.request("changes?after=0", undefined, anotherKey)).items[0]
                .media,
            timestamp,
        );
        assertTimestamp(
            (await f.request("media?from=2026-01-01&to=2026-01-01")).items[0],
            timestamp,
        );
        assert.deepEqual((await f.request("media?to=2025-12-31")).items, []);
        assert.deepEqual((await f.request("media?from=2026-01-02")).items, []);
        if (date.endsWith("+02:00"))
            assert.equal(
                f.rows.get("MEDIA#" + item.id).browseSK.S,
                "2025-12-31T22:00:00.123456789Z#" + item.id,
            );
    }
});

test("older capture metadata stays usable but invalid dates and conflicting source fields never start an upload", async () => {
    const f = fixture();
    for (const fields of [
        { date: undefined },
        { date: null },
        { date: "0001-01-01T00:00:00.000000000Z" },
        { date: "0001-01-01T02:00:00+02:00" },
        { date: "0001-01-01T00:00:00Z" },
        { date: "2025-02-29T12:34:56Z" },
        { date: "2024-02-29T24:00:00Z" },
        { date: "2026-01-01T00:00:00.1234567891Z" },
        { date: "2026-01-01T00:00:00+00:60" },
        { dateSource: "upload", offsetUnknown: false },
        { dateSource: "capture" },
        { offsetUnknown: false },
        { dateSource: "capture", offsetUnknown: true },
        { dateSource: "manual", offsetUnknown: 0 },
    ]) {
        const result = await f.api("uploads", {
            ...pin,
            ...original,
            ...fields,
        });
        assert.equal(result.status, 400, JSON.stringify(fields));
        assert.match(result.error, /Refresh.*date and time/);
    }
    assert.equal(f.calls.length, 0);
    assert.equal(f.transactions.length, 0);
    await finish(f);
    assertTimestamp((await check(f)).media, {
        date: original.date,
        dateSource: "capture",
        offsetUnknown: false,
    });
});

test("a claimed legacy upload keeps verified bytes and its lock until the owning key repairs the date once", async () => {
    const f = fixture();
    const step = await send(f);
    await f.request(step, {});
    await f.request(step, {});
    const row = [...f.rows.values()].find((row) =>
        row.SK?.S.startsWith("UPLOAD#"),
    );
    const legacy = JSON.parse(row.data.S);
    legacy.date = "0001-01-01T00:00:00.000000000Z";
    delete legacy.dateSource;
    delete legacy.offsetUnknown;
    row.data.S = JSON.stringify(legacy);
    const rejected = await f.api(step, pin);
    assert.equal(rejected.status, 400);
    assert.match(rejected.error, /reselect.*date and time/);
    assert.equal(f.rows.get("CONTROL").sequence.N, "0");
    assert(f.rows.has("WRITE#" + original.id));
    assert(!f.rows.has("MEDIA#" + original.id));
    const stored = f.objects.get("test/media/" + original.id);
    assert.deepEqual(stored.bytes, bytes);
    const timestamp = {
        date: "2024-03-04T01:02:00Z",
        dateSource: "manual",
        offsetUnknown: true,
    };
    const route = path + "/date";
    assert.equal((await f.api(route, timestamp)).status, 400);
    assert.equal(
        (await f.api(route, { ...pin, ...timestamp }, "1".repeat(16))).status,
        404,
    );
    assert.equal(
        (await f.api(route, { ...pin, ...timestamp, date: legacy.date }))
            .status,
        400,
    );
    const repaired = await f.request(route, timestamp);
    assertTimestamp(repaired, timestamp);
    assert.equal(repaired.state, "verifying");
    assert.equal(repaired.next, legacy.next);
    const commits = f.transactions.length;
    assertTimestamp(await f.request(route, timestamp), timestamp);
    assert.equal(f.transactions.length, commits);
    assert.equal(
        (
            await f.api(route, {
                ...pin,
                ...timestamp,
                date: original.date,
                offsetUnknown: false,
            })
        ).status,
        409,
    );
    assert.equal((await f.request(step, {})).state, "done");
    assert.equal(f.objects.get("test/media/" + original.id), stored);
    assertTimestamp((await check(f)).media, timestamp);
    assert.equal(f.rows.get("CONTROL").sequence.N, "1");
    assert(!f.rows.has("WRITE#" + original.id));
});

test("unrelated patches, duplicate matches and stale writer extensions cannot replace a corrected date", async () => {
    const f = fixture();
    const timestamp = {
        date: "2022-11-11T13:15:16.024Z",
        dateSource: "modified",
        offsetUnknown: false,
    };
    await finish(f, { ...original, ...timestamp });
    const row = f.rows.get("MEDIA#" + original.id);
    const estimate = row.backupDate;
    async function edit(patch) {
        const result = await f.api(
            "media/" + original.id,
            {
                ...pin,
                operationId: randomUUID(),
                revision: f.rows.get("MEDIA#" + original.id).revision.S,
                patch,
            },
            undefined,
            "PATCH",
        );
        assert.equal(result.status, 200, result.error);
        return result.media;
    }
    assertTimestamp(await edit({ title: "Edited" }), timestamp);
    const corrected = {
        date: "2021-03-14T11:00:00-05:00",
        dateSource: "manual",
        offsetUnknown: false,
    };
    assertTimestamp(await edit({ date: corrected.date }), corrected);
    const latest = f.rows.get("MEDIA#" + original.id);
    assert.equal(latest.backupDate, undefined);
    latest.backupDate = estimate;
    assertTimestamp((await check(f)).media, corrected);
    const other = file(bytes, "changed-name.jpg");
    await f.request("uploads", other);
    const step = "uploads/" + other.operationId + "/advance";
    await f.request(step, {});
    assert.equal((await f.request(step, {})).state, "done");
    assertTimestamp((await check(f)).media, corrected);
    assertTimestamp(await edit({ cloudTrashed: true }), corrected);
    assertTimestamp(await edit({ cloudTrashed: false }), corrected);
    f.rows.get("MEDIA#" + original.id).dateOrigin.S = "recovered";
    const media = (await check(f)).media;
    assert.equal(media.dateSource, undefined);
    assert.equal(media.offsetUnknown, undefined);
});

test("repairing a preview for an undated match keeps the legacy original and its date origin intact", async () => {
    const f = fixture();
    await finish(f);
    const row = f.rows.get("MEDIA#" + original.id);
    const date = "0001-01-01T00:00:00.000000000Z";
    row.dateOrigin.S = "unknown";
    row.data.S = JSON.stringify({ ...JSON.parse(row.data.S), date });
    row.browseSK.S = date + "#" + original.id;
    delete row.backupDate;
    const parent = { ...original, date, operationId: randomUUID() };
    await f.request("uploads", parent);
    const step = "uploads/" + parent.operationId + "/advance";
    await f.request(step, {});
    assert.equal((await f.request(step, {})).state, "done");
    const data = Buffer.from("preview");
    const preview = file(data);
    await finish(
        f,
        {
            ...parent,
            operationId: preview.operationId,
            slot: 320,
            width: 120,
            height: 120,
            sha256: preview.id,
            composite: preview.composite,
            size: data.length,
            settings: parent.operationId,
        },
        data,
    );
    const { media } = await check(f);
    assert.equal(media.date, date);
    assert.equal(media.dateOrigin, "unknown");
    assert.equal(media.dateSource, undefined);
    assert.equal(media.thumbnails[320].status, "ready");
});
