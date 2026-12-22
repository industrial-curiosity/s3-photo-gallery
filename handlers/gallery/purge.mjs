import { randomUUID } from "node:crypto";
import { setTimeout as wait } from "node:timers/promises";
import {
    QueryCommand,
    TransactWriteItemsCommand,
} from "@aws-sdk/client-dynamodb";
import {
    compatible,
    counter,
    decode,
    digest,
    encode,
    facets,
    fields,
    GalleryError,
    requireInput,
    validId,
} from "./catalog.mjs";
import { changeKey, control, get, key, many } from "./read.mjs";
import { cleanVersions } from "./purge-storage.mjs";

const root = "/v2/purges";
const manifestLimit = 640;
export const purgeByteLimit = 1024 * 1024;
const chunkSize = 256 * 1024;
const pageSize = 100;
const leaseMs = 25000;
const deadlineMs = 20000;
const scope = (c) => encode(c.catalogId) + "#" + c.generation + "#";
const pendingPrefix = (c) => "PENDING#" + scope(c);
const header = (c, id) => "PURGE#" + scope(c) + id;
const uuid = (value) =>
    typeof value === "string" &&
    /^[a-f0-9]{8}-(?:[a-f0-9]{4}-){3}[a-f0-9]{12}$/.test(value);
const terminal = (state) => state === "completed" || state === "skipped";
const absent = { ConditionExpression: "attribute_not_exists(SK)" };
const put = (c, sk, attributes, condition = absent) => ({
    Put: {
        TableName: c.table,
        Item: { ...key(c, sk), ...attributes },
        ...condition,
    },
});
const remove = (c, sk, condition) => ({
    Delete: { TableName: c.table, Key: key(c, sk), ...condition },
});
const transact = (c, actions) =>
    c.send(
        new TransactWriteItemsCommand({
            TransactItems: actions,
            ClientRequestToken: randomUUID(),
        }),
    );

async function admit(c, body) {
    fields(body, ["catalogId", "generation", "id", "items"]);
    const { id, items } = body;
    requireInput(
        uuid(id) &&
            Array.isArray(items) &&
            items.length &&
            items.length <= manifestLimit &&
            Buffer.byteLength(JSON.stringify(body)) <= purgeByteLimit,
    );
    const targets = items.map((item) => {
        fields(item, ["id", "revision"]);
        requireInput(
            validId(item.id) &&
                typeof item.revision === "string" &&
                item.revision &&
                item.revision.isWellFormed(),
        );
        return { id: item.id, revision: item.revision };
    });
    requireInput(
        new Set(targets.map((item) => item.id)).size === targets.length,
    );
    const bytes = Buffer.from(JSON.stringify(targets));
    const sk = header(c, id);
    const hash = digest(targets);
    const actions = [];
    for (let i = 0; i < bytes.length; i += chunkSize) {
        actions.push(
            put(c, sk + "#CHUNK#" + actions.length, {
                data: { B: bytes.subarray(i, i + chunkSize) },
            }),
        );
    }
    // All chunks fit in one transaction even at the wire limit. No partially
    // admitted manifest can appear in recovery or accept a different digest.
    actions.push(
        put(c, sk, {
            digest: { S: hash },
            chunks: { N: String(actions.length) },
            remaining: { N: String(targets.length) },
        }),
        put(c, pendingPrefix(c) + id, {}),
    );
    try {
        await transact(c, actions);
    } catch (error) {
        const saved = await get(c, sk);
        if (!saved) throw error;
        compatible(
            saved.digest.S === hash,
            "This purge ID already belongs to another selection.",
        );
    }
    return targets;
}

async function load(c, id) {
    const sk = header(c, id);
    const saved = await get(c, sk);
    if (!saved)
        throw new GalleryError(
            404,
            "Purge not found. Refresh unfinished purges.",
        );
    const keys = Array.from(
        { length: Number(saved.chunks.N) },
        (_, i) => sk + "#CHUNK#" + i,
    );
    const chunks = await many(c, keys);
    const targets = JSON.parse(
        Buffer.concat(keys.map((k) => chunks.get(k).data.B)).toString(),
    );
    compatible(saved.digest.S === digest(targets));
    return targets;
}

async function query(c, prefix, start, limit) {
    return c.send(
        new QueryCommand({
            TableName: c.table,
            ConsistentRead: true,
            KeyConditionExpression: "PK = :pk AND begins_with(SK, :prefix)",
            ExpressionAttributeValues: {
                ":pk": { S: c.pk },
                ":prefix": { S: prefix },
            },
            ExclusiveStartKey: start,
            Limit: limit,
        }),
    );
}

async function discover(c, cursor) {
    requireInput(cursor === undefined || uuid(cursor));
    const prefix = pendingPrefix(c);
    const page = await query(
        c,
        prefix,
        cursor ? key(c, prefix + cursor) : undefined,
        pageSize,
    );
    return {
        ids: page.Items.map((row) => row.SK.S.slice(prefix.length)),
        cursor: page.LastEvaluatedKey?.SK.S.slice(prefix.length) ?? null,
    };
}

async function progress(c, id, targets) {
    const prefix = header(c, id) + "#ITEM#";
    const items = targets.map(({ id }, index) => ({
        id,
        state: "queued",
        sk: prefix + index,
    }));
    let start;
    do {
        const page = await query(c, prefix, start);
        for (const row of page.Items) {
            const item = items[Number(row.SK.S.slice(prefix.length))];
            item.state = row.state.S;
            item.reason = row.reason?.S;
        }
        start = page.LastEvaluatedKey;
    } while (start);
    return items;
}

function claim(c, media, previous, owner) {
    const sequence = String(BigInt(previous) + 1n);
    compatible(counter(sequence), "The catalog sequence is exhausted.");
    const { id, revision } = media;
    const removal = { sequence: { N: sequence }, revision: { S: revision } };
    const actions = [
        {
            Update: {
                TableName: c.table,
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
                    ":next": removal.sequence,
                    ":previous": { N: previous },
                    ":catalog": { S: c.catalogId },
                    ":generation": { N: c.generation },
                    ":ready": { S: "ready" },
                    ":version": { N: "2" },
                },
            },
        },
        put(c, "WRITE#" + id, { owner: { S: owner } }),
        remove(c, "MEDIA#" + id, {
            ConditionExpression: "revision = :old AND cloudTrashed = :trash",
            ExpressionAttributeValues: {
                ":old": { S: revision },
                ":trash": { BOOL: true },
            },
        }),
        put(c, changeKey(sequence), {
            id: { S: id },
            revision: removal.revision,
            deleted: { BOOL: true },
        }),
        put(c, "REMOVED#" + id, removal, {}),
    ];
    for (const slot of facets(media, c.pk).keys())
        actions.push(remove(c, "FACET#" + id + "#" + slot));
    return actions;
}

function receipt(c, sk, { state, reason }, condition) {
    return put(
        c,
        sk,
        { state: { S: state }, ...(reason ? { reason: { S: reason } } : {}) },
        condition,
    );
}

async function finish(c, id, actions) {
    const sk = header(c, id);
    const saved = await get(c, sk);
    const last = saved.remaining.N === "1";
    actions.push({
        Update: {
            TableName: c.table,
            Key: key(c, sk),
            UpdateExpression: "SET #remaining = #remaining - :one",
            ConditionExpression: last
                ? "#remaining = :one"
                : "#remaining > :one",
            ExpressionAttributeNames: { "#remaining": "remaining" },
            ExpressionAttributeValues: { ":one": { N: "1" } },
        },
    });
    if (last) actions.push(remove(c, pendingPrefix(c) + id));
    await transact(c, actions);
}

async function begin(c, id, item, target) {
    const row = await get(c, "MEDIA#" + item.id);
    let reason;
    if (!row) reason = "Missing";
    else if (!row.cloudTrashed?.BOOL) reason = "Restored";
    else if (row.revision?.S !== target.revision) reason = "Changed";
    else if (await get(c, "WRITE#" + item.id)) reason = "Busy";
    if (reason) {
        await finish(c, id, [
            receipt(c, item.sk, { state: "skipped", reason }),
        ]);
        return false;
    }
    const media = decode(row, c);
    compatible(media.id === item.id);
    const actions = claim(c, media, await control(c), item.sk);
    actions.push(receipt(c, item.sk, { state: "pending" }));
    await transact(c, actions);
    return true;
}

async function cleanup(c, id, item) {
    const lock = "WRITE#" + item.id;
    const attempt = randomUUID();
    const now = c.now();
    const owner = { S: item.sk };
    await transact(c, [
        put(
            c,
            lock,
            {
                owner,
                attempt: { S: attempt },
                leaseUntil: { N: String(now + leaseMs) },
            },
            {
                ConditionExpression:
                    "#owner = :owner AND (attribute_not_exists(leaseUntil) OR leaseUntil <= :now)",
                ExpressionAttributeNames: { "#owner": "owner" },
                ExpressionAttributeValues: {
                    ":owner": owner,
                    ":now": { N: String(now) },
                },
            },
        ),
        receipt(
            c,
            item.sk,
            { state: "pending" },
            {
                ConditionExpression: "#state IN (:pending,:blocked)",
                ExpressionAttributeNames: { "#state": "state" },
                ExpressionAttributeValues: {
                    ":pending": { S: "pending" },
                    ":blocked": { S: "blocked" },
                },
            },
        ),
    ]);
    const ownsLock = async () => {
        const row = await get(c, lock);
        return (
            row?.owner?.S === item.sk &&
            row.attempt?.S === attempt &&
            Number(row.leaseUntil.N) > c.now()
        );
    };
    const outcome = await cleanVersions(c, item.id, ownsLock);
    const fence = {
        ConditionExpression: "#owner = :owner AND #attempt = :attempt",
        ExpressionAttributeNames: { "#owner": "owner", "#attempt": "attempt" },
        ExpressionAttributeValues: {
            ":owner": owner,
            ":attempt": { S: attempt },
        },
    };
    const result = receipt(c, item.sk, outcome, {});
    if (outcome.state === "completed")
        await finish(c, id, [result, remove(c, lock, fence)]);
    else await transact(c, [result, put(c, lock, { owner }, fence)]);
}

async function advance(c, id, item, target) {
    for (let retry = 0; retry < 5; retry++) {
        try {
            if (item.state === "queued" && !(await begin(c, id, item, target)))
                return;
            await cleanup(c, id, item);
            return;
        } catch (error) {
            // A lost reply can hide any transition. Trust only the durable
            // receipt, even if another writer has already re-imported this ID.
            const saved = await get(c, item.sk);
            if (saved && terminal(saved.state.S)) return;
            if (error.name !== "TransactionCanceledException" && !saved)
                throw error;
            if (saved) {
                item.state = saved.state.S;
                const lock = await get(c, "WRITE#" + item.id);
                if (Number(lock?.leaseUntil?.N) > c.now()) return;
            }
            await wait(Math.random() * 10 * 2 ** retry);
        }
    }
}

export async function purge(config, method, path, q, body) {
    const signal = AbortSignal.timeout(deadlineMs);
    const c = {
        ...config,
        signal,
        send: (command) => config.send(command, { abortSignal: signal }),
        storage: (command) => config.storage(command, { abortSignal: signal }),
    };
    const stop = c.now() + deadlineMs - 2000;
    fields(q, method === "GET" ? ["cursor"] : []);
    if (method === "POST")
        compatible(
            body?.catalogId === c.catalogId &&
                body?.generation === c.generation,
        );
    if (method === "GET" && path === root) return discover(c, q.cursor);
    const submit = method === "POST" && path === root;
    const match = /^\/v2\/purges\/([^/]+)(\/continue)?$/.exec(path);
    const id = submit ? body.id : match?.[1];
    requireInput(
        uuid(id) &&
            (submit || (match[2] ? method === "POST" : method === "GET")),
    );
    if (match?.[2]) fields(body, ["catalogId", "generation"]);
    const targets = submit ? await admit(c, body) : await load(c, id);
    const offset = Number(q.cursor ?? 0);
    requireInput(
        Number.isInteger(offset) &&
            offset >= 0 &&
            offset < targets.length &&
            (q.cursor === undefined || String(offset) === q.cursor),
    );
    let items = await progress(c, id, targets);
    if (match?.[2]) {
        // Give untouched work priority over persistent storage barriers.
        for (const state of ["queued", "pending", "blocked"]) {
            for (const [index, item] of items.entries()) {
                if (c.now() >= stop) break;
                if (item.state === state)
                    await advance(c, id, item, targets[index]);
            }
        }
        items = await progress(c, id, targets);
    }
    const counts = {
        queued: 0,
        pending: 0,
        blocked: 0,
        skipped: 0,
        completed: 0,
    };
    for (const item of items) counts[item.state]++;
    const next = offset + pageSize;
    return {
        id,
        counts,
        done: items.every((item) => terminal(item.state)),
        cursor: next < items.length ? String(next) : null,
        items: items
            .slice(offset, next)
            .map(({ id, state, reason }) =>
                reason ? { id, state, reason } : { id, state },
            ),
    };
}
