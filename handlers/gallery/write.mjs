import { randomUUID } from "node:crypto";
import { setTimeout as wait } from "node:timers/promises";
import { TransactWriteItemsCommand } from "@aws-sdk/client-dynamodb";
import {
    applyPatch,
    compatible,
    counter,
    decode,
    digest,
    encode,
    facets,
    fields,
    GalleryError,
    normalize,
    requireInput,
    validId,
} from "./catalog.mjs";
import { changeKey, control, get, key, many } from "./read.mjs";

const token = (id) =>
    typeof id === "string" && /^[a-zA-Z0-9_-]{1,128}$/.test(id);
const scope = (c) => encode(c.catalogId) + "#" + c.generation + "#";
const receipt = (c, id) => "RECEIPT#" + scope(c) + encode(id);
const reuse = "This operation ID was already used. Start a new edit.";
const conflict = "Media changed. Review the latest version before saving.";

function operation(c, item, batchId) {
    fields(item, ["id", "operationId", "revision", "patch", "base"]);
    const { id, operationId, revision, base } = item;
    requireInput(
        validId(id) &&
            token(operationId) &&
            typeof revision === "string" &&
            revision,
    );
    const patch = normalize(item.patch);
    if (base !== undefined)
        fields(base, [
            "title",
            "description",
            "tags",
            "date",
            "category",
            "rotation",
            "cloudTrashed",
            "dateOrigin",
        ]);
    return {
        id,
        revision,
        base,
        patch,
        sk: receipt(c, operationId),
        hash: digest([batchId, item]),
    };
}

function checkRevision(op, media) {
    if (op.revision === media.revision) return;
    compatible(
        op.base &&
            Object.keys(op.patch).every(
                (field) =>
                    Object.hasOwn(op.base, field) &&
                    JSON.stringify(op.base[field]) ===
                        JSON.stringify(media[field]) &&
                    (field !== "date" ||
                        op.base.dateOrigin === media.dateOrigin),
            ),
        conflict,
    );
}

function insert(c, sk, attributes) {
    return {
        Put: {
            TableName: c.table,
            Item: { ...key(c, sk), ...attributes },
            ConditionExpression: "attribute_not_exists(SK)",
        },
    };
}

function transaction(c, op, row, media, previous) {
    const sequence = String(BigInt(previous) + 1n);
    compatible(counter(sequence), "The catalog sequence is exhausted.");
    const revision = randomUUID();
    const updated = applyPatch(row, op.patch, revision, sequence, c.pk);
    const next = decode(updated, c);
    const TableName = c.table;
    const result = { id: { S: op.id }, revision: { S: revision } };
    const actions = [
        {
            Update: {
                TableName,
                Key: key(c, "CONTROL"),
                UpdateExpression: "SET #seq = :next",
                ConditionExpression:
                    "#seq = :previous AND catalogId = :catalog AND #generation = :generation AND #state = :ready AND schemaVersion = :version",
                ExpressionAttributeNames: {
                    "#seq": "sequence",
                    "#generation": "generation",
                    "#state": "state",
                },
                ExpressionAttributeValues: {
                    ":next": { N: sequence },
                    ":previous": { N: previous },
                    ":catalog": { S: c.catalogId },
                    ":generation": { N: c.generation },
                    ":ready": { S: "ready" },
                    ":version": { N: "2" },
                },
            },
        },
        {
            Put: {
                TableName,
                Item: updated,
                ConditionExpression: "revision = :old",
                ExpressionAttributeValues: { ":old": row.revision },
            },
        },
        insert(c, changeKey(sequence), result),
        insert(c, op.sk, { ...result, digest: { S: op.hash } }),
    ];
    const old = facets(media, c.pk);
    const slotKey = (slot) => key(c, "FACET#" + op.id + "#" + slot);
    for (const [slot, pk] of facets(next, c.pk)) {
        old.delete(slot);
        actions.push({
            Put: {
                TableName,
                Item: {
                    ...slotKey(slot),
                    browsePK: { S: pk },
                    browseSK: updated.browseSK,
                },
            },
        });
    }
    for (const slot of old.keys())
        actions.push({ Delete: { TableName, Key: slotKey(slot) } });
    if (next.category)
        actions.push({
            Put: {
                TableName,
                Item: {
                    ...key(c, "CATEGORY#" + encode(next.category)),
                    label: { S: next.category },
                },
            },
        });
    requireInput(
        Buffer.byteLength(JSON.stringify(updated)) <= 400 * 1024 &&
            Buffer.byteLength(JSON.stringify(actions)) <= 4 * 1024 * 1024,
        "The edited item is too large. Shorten its metadata.",
    );
    return { actions, next, revision };
}

async function save(c, op) {
    for (let attempt = 0; attempt < 6; attempt++) {
        const saved = await get(c, op.sk);
        if (saved) compatible(saved.digest.S === op.hash, reuse);
        const row = await get(c, "MEDIA#" + op.id);
        const media = decode(row, c);
        if (saved)
            return {
                id: op.id,
                revision: saved.revision.S,
                replayed: true,
                media,
            };
        // Matching field values cannot prove that an old edit belongs to
        // the same import after a permanent deletion.
        if (media.revision !== op.revision)
            compatible(!(await get(c, "REMOVED#" + op.id)), conflict);
        checkRevision(op, media);
        const previous = await control(c);
        const { actions, next, revision } = transaction(
            c,
            op,
            row,
            media,
            previous,
        );
        try {
            await c.send(
                new TransactWriteItemsCommand({
                    TransactItems: actions,
                    ClientRequestToken: revision,
                }),
            );
            return { id: op.id, revision, replayed: false, media: next };
        } catch (error) {
            // A timeout may hide a commit. The durable receipt survives later producer edits.
            if (
                error.name !== "TransactionCanceledException" &&
                !(await get(c, op.sk))
            )
                throw error;
            await wait(Math.random() * 10 * 2 ** attempt);
        }
    }
    throw new GalleryError(
        503,
        "The library is busy. Retry with the same operation ID.",
    );
}

export function patchMedia(c, id, body) {
    fields(body, ["revision", "operationId", "patch", "base"]);
    return save(c, operation(c, { id, ...body }));
}

async function preflight(c, ops, batch) {
    const current = await get(c, batch.SK.S);
    if (current) {
        compatible(current.digest.S === batch.digest.S, reuse);
        return;
    }
    const receipts = await many(
        c,
        ops.map((op) => op.sk),
    );
    for (const op of ops) {
        const saved = receipts.get(op.sk);
        if (saved) compatible(saved.digest.S === op.hash, reuse);
    }
    const pending = ops.filter((op) => !receipts.has(op.sk));
    const media = await many(
        c,
        pending.map((op) => "MEDIA#" + op.id),
    );
    for (const op of pending) {
        const row = media.get("MEDIA#" + op.id);
        if (row?.revision?.S !== op.revision) {
            const raced = await get(c, batch.SK.S);
            compatible(raced?.digest.S === batch.digest.S, conflict);
            return;
        }
        decode(row, c);
    }
    try {
        await c.send(
            new TransactWriteItemsCommand({
                TransactItems: [
                    insert(c, batch.SK.S, { digest: batch.digest }),
                ],
            }),
        );
    } catch (error) {
        const raced = await get(c, batch.SK.S);
        if (!raced) throw error;
        compatible(raced.digest.S === batch.digest.S, reuse);
    }
}

export async function batch(c, body) {
    fields(body, ["batchId", "items", "offset"]);
    const { batchId, items, offset = 0 } = body;
    requireInput(
        token(batchId) &&
            Array.isArray(items) &&
            items.length > 0 &&
            items.length <= 640 &&
            Number.isInteger(offset) &&
            offset >= 0 &&
            offset < items.length,
    );
    const ops = items.map((item) => operation(c, item, batchId));
    requireInput(
        new Set(ops.map((op) => op.id)).size === ops.length &&
            new Set(ops.map((op) => op.sk)).size === ops.length,
    );
    await preflight(c, ops, {
        ...key(c, "BATCH#" + scope(c) + encode(batchId)),
        digest: { S: digest(items) },
    });
    const results = [];
    for (const op of ops.slice(offset, offset + 10)) {
        try {
            results.push(await save(c, op));
        } catch (error) {
            if (!(error instanceof GalleryError)) throw error;
            results.push({ id: op.id, error: error.message });
        }
    }
    const next = offset + results.length;
    return { results, offset: next < ops.length ? next : null };
}
