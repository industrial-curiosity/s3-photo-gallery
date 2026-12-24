import { randomUUID } from "node:crypto";
import {
    TransactWriteItemsCommand,
    QueryCommand,
} from "@aws-sdk/client-dynamodb";
import {
    applyPatch,
    backupDate,
    compatible,
    counter,
    decode,
    encode,
    instant,
    partition,
    requireBackupDate,
    GalleryError,
} from "./catalog.mjs";
import { get, key, changeKey, control } from "./read.mjs";

export const scope = (c) =>
    [encode(c.catalogId), c.generation, c.keyId, ""].join("#");
export const jobKey = (c, id) => "UPLOAD#" + scope(c) + id;
export const manifestKey = (c, j) => "PART#" + scope(c) + j.operationId + "#";
export const evidenceKey = (c, id, removed) =>
    "VERIFIED#" +
    encode(c.catalogId) +
    "#" +
    c.generation +
    "#" +
    id +
    "#" +
    removed;
export const removal = async (c, id) =>
    (await get(c, "REMOVED#" + id))?.sequence?.N ?? "0";
export const absent = { ConditionExpression: "attribute_not_exists(SK)" };
export const put = (c, sk, attrs, condition = absent) => ({
    Put: {
        TableName: c.table,
        Item: { ...key(c, sk), ...attrs },
        ...condition,
    },
});
export const remove = (c, sk, condition) => ({
    Delete: { TableName: c.table, Key: key(c, sk), ...condition },
});
const guard = (c, sk, condition) => ({
    ConditionCheck: { TableName: c.table, Key: key(c, sk), ...condition },
});
const equals = (name, value) => ({
    ConditionExpression: "#field = :old",
    ExpressionAttributeNames: { "#field": name },
    ExpressionAttributeValues: { ":old": value },
});
const identity = (c) => ({
    ConditionExpression:
        "catalogId = :catalog AND #gen = :gen AND #state = :ready AND schemaVersion = :schema",
    ExpressionAttributeNames: { "#gen": "generation", "#state": "state" },
    ExpressionAttributeValues: {
        ":catalog": { S: c.catalogId },
        ":gen": { N: c.generation },
        ":ready": { S: "ready" },
        ":schema": { N: "2" },
    },
});
function nextCounter(c, previous, sequence) {
    const condition = identity(c);
    return {
        Update: {
            TableName: c.table,
            Key: key(c, "CONTROL"),
            UpdateExpression: "SET #seq = :next",
            ConditionExpression:
                condition.ConditionExpression + " AND #seq = :old",
            ExpressionAttributeNames: {
                ...condition.ExpressionAttributeNames,
                "#seq": "sequence",
            },
            ExpressionAttributeValues: {
                ...condition.ExpressionAttributeValues,
                ":old": { N: previous },
                ":next": { N: sequence },
            },
        },
    };
}
export async function query(c, prefix, cursor, limit) {
    const result = await c.send(
        new QueryCommand({
            TableName: c.table,
            ConsistentRead: true,
            KeyConditionExpression: "PK = :pk AND begins_with(SK, :prefix)",
            ExpressionAttributeValues: {
                ":pk": { S: c.pk },
                ":prefix": { S: prefix },
            },
            ExclusiveStartKey: cursor ? key(c, cursor) : undefined,
            Limit: limit,
        }),
    );
    return { items: result.Items ?? [], cursor: result.LastEvaluatedKey?.SK.S };
}
export const unpack = (row) => row && JSON.parse(row.data.S);
export const load = async (c, id) => unpack(await get(c, jobKey(c, id)));
export const locked = (j) => ["assembling", "verifying"].includes(j.state);
export const terminal = (j) =>
    ["done", "cancelled", "conflict"].includes(j.state);
export function describe(j) {
    const {
        operationId,
        composite,
        compare,
        id,
        size,
        name,
        kind,
        date,
        slot,
        state,
        partSize,
        next,
        settings,
        offset,
        reason,
        removed,
    } = j;
    return {
        operationId,
        composite,
        compare,
        id,
        size,
        name,
        kind,
        date,
        ...backupDate(j),
        slot,
        state,
        partSize,
        next,
        settings,
        offset,
        reason,
        removed,
    };
}
export async function save(
    c,
    j,
    changes,
    actions = [],
    advanceControl = false,
) {
    const next = { ...j, ...changes, version: (j.version ?? 0) + 1 };
    const sk = jobKey(c, j.operationId);
    // Recovery should page only active jobs, even in a large library.
    const pending = "PENDING#" + sk;
    if (!j.version) actions.push(put(c, pending, {}));
    if (terminal(next) && !next.uploadId) actions.push(remove(c, pending));
    const writes = [
        put(
            c,
            sk,
            {
                data: { S: JSON.stringify(next) },
                version: { N: String(next.version) },
            },
            j.version ? equals("version", { N: String(j.version) }) : absent,
        ),
        ...actions,
    ];
    if (!advanceControl) writes.push(guard(c, "CONTROL", identity(c)));
    if (!terminal(j) && (!terminal(next) || next.state === "done"))
        writes.push(
            guard(
                c,
                "REMOVED#" + j.id,
                j.removed === "0"
                    ? absent
                    : equals("sequence", { N: j.removed }),
            ),
        );
    try {
        await c.send(
            new TransactWriteItemsCommand({
                TransactItems: writes,
                ClientRequestToken: randomUUID(),
            }),
        );
        return next;
    } catch (error) {
        if (error.name !== "TransactionCanceledException") throw error;
        throw new GalleryError(
            409,
            "Another writer changed the library. Refresh and retry this upload.",
        );
    }
}
const lockOwner = (c, j) => ({ S: jobKey(c, j.operationId) });
export function unlock(c, j) {
    return remove(c, "WRITE#" + j.id, equals("owner", lockOwner(c, j)));
}
export async function claim(c, j, row, changes) {
    return save(c, j, { state: "assembling", ...changes }, [
        put(c, "WRITE#" + j.id, { owner: lockOwner(c, j) }),
        guard(
            c,
            "MEDIA#" + j.id,
            row ? equals("revision", row.revision) : absent,
        ),
    ]);
}
function original(c, j, sequence, revision) {
    const { id, name, size, kind } = j;
    const { date, dateSource, offsetUnknown } = requireBackupDate(j);
    const data = {
        id,
        name,
        date,
        size,
        key: c.root + "media/" + id,
        title: name,
        description: "",
        tags: [],
        revision,
    };
    return {
        ...key(c, "MEDIA#" + id),
        data: { S: JSON.stringify(data) },
        revision: { S: revision },
        sequence: { N: sequence },
        cloudTrashed: { BOOL: false },
        kind: { S: kind },
        browsePK: { S: partition(c.pk, false) },
        browseSK: { S: instant(date) + "#" + id },
        dateOrigin: { S: dateSource === "manual" ? "manual" : "recovered" },
        backupDate: {
            M: {
                date: { S: date },
                dateSource: { S: dateSource },
                offsetUnknown: { BOOL: offsetUnknown },
            },
        },
    };
}
function preview(c, j, row, sequence, revision) {
    const updated = applyPatch(row, {}, revision, sequence, c.pk);
    const { width, height, sha256, slot, settings } = j;
    const prefix = slot === 320 ? "thumbnail" : "preview";
    const compression =
        "webp-v2-" +
        settings[prefix + "Size"] +
        "-" +
        settings[prefix + "Quality"];
    const attributes = {
        recipe: { N: "1" },
        status: { S: "ready" },
        width: { N: String(width) },
        height: { N: String(height) },
        sha256: { S: sha256 },
        compression: { S: compression },
    };
    updated.thumbnails = {
        M: {
            ...row.thumbnails?.M,
            [slot]: { M: { ...row.thumbnails?.M?.[slot]?.M, ...attributes } },
        },
    };
    return updated;
}
export async function publish(c, j, evidence) {
    const row = await get(c, "MEDIA#" + j.id);
    const media = row && decode(row, c);
    compatible(
        !media?.cloudTrashed && (!(j.slot || j.compare) || media),
        "Refresh the item before publishing.",
    );
    const actions = [unlock(c, j)];
    const create = j.slot
        ? media.thumbnails[j.slot]?.status !== "ready"
        : !media;
    if (!j.slot)
        actions.push(
            put(
                c,
                evidenceKey(c, j.id, j.removed),
                { data: { S: JSON.stringify(evidence) } },
                {},
            ),
        );
    let sequence = media?.sequence,
        revision = media?.revision;
    if (create) {
        const previous = await control(c);
        sequence = String(BigInt(previous) + 1n);
        compatible(counter(sequence));
        revision = randomUUID();
        const item = j.slot
            ? preview(c, j, row, sequence, revision)
            : original(c, j, sequence, revision);
        decode(item, c);
        actions.push(
            nextCounter(c, previous, sequence),
            {
                Put: {
                    TableName: c.table,
                    Item: item,
                    ...(row ? equals("revision", row.revision) : absent),
                },
            },
            put(c, changeKey(sequence), {
                id: { S: j.id },
                revision: item.revision,
            }),
        );
    } else {
        compatible(
            j.slot
                ? media.thumbnails[j.slot].sha256 === j.sha256
                : media.size === j.size,
        );
        actions.push(
            guard(c, "MEDIA#" + j.id, equals("revision", row.revision)),
        );
    }
    return save(
        c,
        j,
        { state: "done", evidence, revision, sequence },
        actions,
        create,
    );
}
