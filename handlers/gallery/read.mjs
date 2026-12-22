import {
    BatchGetItemCommand,
    DescribeTableCommand,
    GetItemCommand,
    QueryCommand,
} from "@aws-sdk/client-dynamodb";
import { setTimeout as wait } from "node:timers/promises";
import {
    GalleryError,
    category,
    compatible,
    counter,
    decode,
    digest,
    encode,
    facets,
    fields,
    partition,
    requireInput,
    tag,
    validDay,
    validId,
    zero,
} from "./catalog.mjs";

export const key = (config, sk) => ({ PK: { S: config.pk }, SK: { S: sk } });
export const changeKey = (n) => "CHANGE#" + String(n).padStart(20, "0");

export async function get(c, sk) {
    return (
        await c.send(
            new GetItemCommand({
                TableName: c.table,
                Key: key(c, sk),
                ConsistentRead: true,
            }),
        )
    ).Item;
}

export async function control(c) {
    const row = await get(c, "CONTROL");
    compatible(
        row?.schemaVersion?.N === "2" &&
            row.catalogId?.S === c.catalogId &&
            row.generation?.N === c.generation &&
            row.state?.S === "ready" &&
            counter(row.sequence?.N),
    );
    return row.sequence.N;
}

export async function validate(c) {
    const { Table } = await c.send(
        new DescribeTableCommand({ TableName: c.table }),
    );
    const index = Table?.GlobalSecondaryIndexes?.find(
        (i) => i.IndexName === "Browse",
    );
    function schema(target, hash, range) {
        return (
            target?.KeySchema?.length === 2 &&
            [hash, range].every(
                (name, i) =>
                    target.KeySchema.some(
                        (k) =>
                            k.AttributeName === name &&
                            k.KeyType === (i ? "RANGE" : "HASH"),
                    ) &&
                    Table.AttributeDefinitions.some(
                        (d) =>
                            d.AttributeName === name && d.AttributeType === "S",
                    ),
            )
        );
    }
    compatible(
        Table?.TableStatus === "ACTIVE" &&
            index?.IndexStatus === "ACTIVE" &&
            index.Projection?.ProjectionType === "KEYS_ONLY" &&
            schema(Table, "PK", "SK") &&
            schema(index, "browsePK", "browseSK"),
    );
}

export async function many(c, keys) {
    const found = new Map();
    const unique = [...new Set(keys)];
    for (let i = 0; i < unique.length; i += 100) {
        let pending = unique.slice(i, i + 100).map((sk) => key(c, sk));
        for (let attempt = 0; pending.length; attempt++) {
            if (attempt >= 8)
                throw new GalleryError(503, "Catalog busy. Retry the request.");
            if (attempt) await wait(5 * 2 ** attempt);
            const result = await c.send(
                new BatchGetItemCommand({
                    RequestItems: {
                        [c.table]: { Keys: pending, ConsistentRead: true },
                    },
                }),
            );
            for (const row of result.Responses[c.table])
                found.set(row.SK.S, row);
            pending = result.UnprocessedKeys?.[c.table]?.Keys ?? [];
        }
    }
    return found;
}

function bounds(day, delta) {
    const date = new Date(day);
    date.setUTCDate(date.getUTCDate() + delta);
    return date.getUTCFullYear() > 9999 ? ":" : date.toISOString().slice(0, 10);
}

function browseQuery(c, q) {
    fields(q, [
        "limit",
        "cursor",
        "trash",
        "order",
        "category",
        "tag",
        "from",
        "to",
    ]);
    const { trash = "false", order = "desc", from, to } = q;
    requireInput(
        ["false", "true"].includes(trash) &&
            ["asc", "desc"].includes(order) &&
            (from === undefined || validDay(from)) &&
            (to === undefined || validDay(to)) &&
            (!from || !to || from <= to) &&
            !(q.category !== undefined && q.tag !== undefined),
    );
    let pk = partition(c.pk, trash === "true");
    if (q.category !== undefined || q.tag !== undefined) {
        const value = q.tag !== undefined ? tag(q.tag) : category(q.category);
        requireInput(value);
        pk += (q.tag !== undefined ? "#TAG#" : "#CATEGORY#") + encode(value);
    }
    const values = { ":pk": { S: pk } };
    let condition = "browsePK = :pk";
    if (from || to) {
        condition += " AND browseSK BETWEEN :lo AND :hi";
        values[":lo"] = { S: from ? bounds(from, -1) : "0001" };
        values[":hi"] = { S: to ? bounds(to, 2) : ":" };
    }
    return {
        IndexName: "Browse",
        ScanIndexForward: order === "asc",
        KeyConditionExpression: condition,
        ExpressionAttributeValues: values,
    };
}

function resume(token, binding, c, query) {
    if (token === undefined) return;
    requireInput(typeof token === "string" && /^[\w-]{1,4096}$/.test(token));
    const cursor = JSON.parse(Buffer.from(token, "base64url").toString());
    fields(cursor, ["hash", "last"]);
    const { hash, last } = cursor;
    requireInput(hash === binding && last?.PK?.S === c.pk);
    const sk = last.SK?.S;
    requireInput(
        typeof sk === "string" &&
            /^(MEDIA#[a-f0-9]{64}|FACET#[a-f0-9]{64}#(C|T[0-4]\d))$/.test(sk),
    );
    const start = key(c, sk);
    if (!query.IndexName) {
        requireInput(sk.startsWith("MEDIA#"));
        return start;
    }
    const pk = query.ExpressionAttributeValues[":pk"].S;
    requireInput(
        last.browsePK?.S === pk &&
            typeof last.browseSK?.S === "string" &&
            last.browseSK.S.endsWith("#" + sk.split("#")[1]),
    );
    return { ...start, browsePK: { S: pk }, browseSK: { S: last.browseSK.S } };
}

async function resolveHits(c, hits, q) {
    const rows = await many(
        c,
        hits.map((hit) => "MEDIA#" + hit.SK.S.split("#")[1]),
    );
    const items = [];
    for (const hit of hits) {
        const [type, id, slot] = hit.SK.S.split("#");
        const row = rows.get("MEDIA#" + id);
        if (!row || row.browseSK.S !== hit.browseSK.S) continue;
        const media = decode(row, c);
        const current =
            type === "MEDIA" ? row.browsePK.S : facets(media, c.pk).get(slot);
        if (current !== hit.browsePK.S) continue;
        const day = media.date.slice(0, 10);
        if (
            (q.from || q.to) &&
            (hit.browseSK.S.startsWith(zero) || day < q.from || day > q.to)
        )
            continue;
        items.push(media);
    }
    return items;
}

export async function page(c, route, q, sequence) {
    const limit = Number(q.limit ?? 40);
    requireInput(Number.isInteger(limit) && limit > 0 && limit <= 100);
    if (route === "changes") return changes(c, q, limit, sequence);
    const snapshot = route === "snapshot";
    if (snapshot) fields(q, ["cursor", "limit"]);
    const query = snapshot
        ? {
              ConsistentRead: true,
              KeyConditionExpression: "PK = :pk AND begins_with(SK, :prefix)",
              ExpressionAttributeValues: {
                  ":pk": { S: c.pk },
                  ":prefix": { S: "MEDIA#" },
              },
          }
        : browseQuery(c, q);
    const binding = digest([
        c.pk,
        c.catalogId,
        c.generation,
        query,
        q.from,
        q.to,
        limit,
    ]);
    let last = resume(q.cursor, binding, c, query);
    const items = [];
    for (let calls = 0; calls < 10; calls++) {
        const result = await c.send(
            new QueryCommand({
                TableName: c.table,
                ...query,
                ExclusiveStartKey: last,
                Limit: limit - items.length,
            }),
        );
        items.push(
            ...(snapshot
                ? result.Items.map((row) => decode(row, c))
                : await resolveHits(c, result.Items, q)),
        );
        last = result.LastEvaluatedKey;
        if (!last || items.length === limit || snapshot) break;
    }
    return {
        items,
        cursor: last ? encode(JSON.stringify({ hash: binding, last })) : null,
    };
}

async function changes(c, q, limit, sequence) {
    fields(q, ["after", "limit"]);
    requireInput(counter(q.after));
    let n = BigInt(q.after);
    const end = BigInt(sequence);
    const message = "Catalog history is incomplete. Rebuild the snapshot.";
    compatible(n <= end, message);
    if (n === end) return { items: [], cursor: null };
    const { Items } = await c.send(
        new QueryCommand({
            TableName: c.table,
            ConsistentRead: true,
            Limit: limit,
            KeyConditionExpression: "PK = :pk AND SK BETWEEN :lo AND :hi",
            ExpressionAttributeValues: {
                ":pk": { S: c.pk },
                ":lo": { S: changeKey(n + 1n) },
                ":hi": { S: changeKey(end) },
            },
        }),
    );
    compatible(Items.length, message);
    for (const item of Items)
        compatible(
            item.SK.S === changeKey(++n) &&
                validId(item.id.S) &&
                item.revision.S,
            message,
        );
    const rows = await many(
        c,
        Items.map((item) => "MEDIA#" + item.id.S),
    );
    // A historical edit may now resolve to a deletion. Read the marker only
    // for missing rows, then check for an import racing that second read.
    const missing = Items.map((item) => item.id.S).filter(
        (id) => !rows.has("MEDIA#" + id),
    );
    const removed = await many(
        c,
        missing.map((id) => "REMOVED#" + id),
    );
    const imported = await many(
        c,
        missing.map((id) => "MEDIA#" + id),
    );
    const items = Items.map((item) => {
        const id = item.id.S;
        const revision = item.revision.S;
        const position = BigInt(item.SK.S.slice(7));
        const row = rows.get("MEDIA#" + id) ?? imported.get("MEDIA#" + id);
        const marker = removed.get("REMOVED#" + id);
        if (!row) {
            compatible(
                counter(marker?.sequence?.N) && marker.revision?.S,
                message,
            );
            const latest = BigInt(marker.sequence.N);
            compatible(
                latest > position ||
                    (latest === position &&
                        item.deleted?.BOOL === true &&
                        marker.revision.S === revision),
                message,
            );
            return {
                id,
                revision,
                sequence: String(position),
                media: { id, deleted: true, sequence: marker.sequence.N },
            };
        }
        const media = decode(row, c);
        compatible(
            BigInt(media.sequence) > position ||
                (BigInt(media.sequence) === position &&
                    !item.deleted?.BOOL &&
                    media.revision === revision),
            message,
        );
        return { id, revision, sequence: String(position), media };
    });
    return { items, cursor: n < end ? String(n) : null };
}

export async function categories(c, query) {
    fields(query, ["cursor"]);
    const cursor = query.cursor;
    if (cursor !== undefined)
        requireInput(/^CATEGORY#[\w-]{1,134}$/.test(cursor));
    const result = await c.send(
        new QueryCommand({
            TableName: c.table,
            ConsistentRead: true,
            Limit: 100,
            KeyConditionExpression: "PK = :pk AND begins_with(SK, :prefix)",
            ExpressionAttributeValues: {
                ":pk": { S: c.pk },
                ":prefix": { S: "CATEGORY#" },
            },
            ExclusiveStartKey: cursor ? key(c, cursor) : undefined,
        }),
    );
    return {
        categories: result.Items.map((row) => category(row.label.S)),
        cursor: result.LastEvaluatedKey?.SK.S ?? null,
    };
}
