import { PutItemCommand } from "@aws-sdk/client-dynamodb";
import { S3Client, ListObjectsV2Command } from "@aws-sdk/client-s3";
import { digest, GalleryError } from "./catalog.mjs";
import { control, get, key } from "./read.mjs";

export const capability = "storage-usage";
const storage = new S3Client({ maxAttempts: 2 });
export const listPage = (input, abortSignal) =>
    storage.send(new ListObjectsV2Command(input), { abortSignal });
const lifetime = 900000;
const leaseDuration = 35000;
const workBudget = 20000;
const pageLimit = 10;
const paths = { originals: "media/", thumbnails: "thumbnails/v1/" };

function status(row, now) {
    const result = row.result ?? null;
    const retryMs = Math.max(0, (row.until ?? 0) - now);
    let state = result ? "due" : "missing";
    if (result && now - Date.parse(result.completedAt) < lifetime)
        state = "fresh";
    else if (row.work || (row.lease && retryMs)) state = "running";
    return {
        result,
        state,
        serverTime: now,
        retryMs,
        failed: Boolean(row.backoff),
    };
}

function start(now) {
    return {
        started: now,
        phase: "originals",
        originals: { bytes: "0", count: "0" },
        thumbnails: { bytes: "0", count: "0" },
    };
}

class InvalidCursor extends Error {}

async function scan(c, work) {
    const signal = AbortSignal.timeout(workBudget);
    const seen = new Set();
    for (let page = 0; page < pageLimit; page++) {
        signal.throwIfAborted();
        const prefix = c.root + paths[work.phase];
        if (work.token) seen.add(work.token);
        const response = await c.list(
            {
                Bucket: c.bucket,
                Prefix: prefix,
                MaxKeys: 1000,
                ContinuationToken: work.token,
            },
            signal,
        );
        signal.throwIfAborted();
        const {
            Contents = [],
            IsTruncated,
            NextContinuationToken: next,
        } = response;
        if (
            typeof IsTruncated !== "boolean" ||
            !Array.isArray(Contents) ||
            Contents.length > 1000 ||
            (response.Prefix !== undefined && response.Prefix !== prefix) ||
            (response.KeyCount !== undefined &&
                response.KeyCount !== Contents.length)
        )
            throw Error("Invalid listing");
        const total = work[work.phase];
        let bytes = BigInt(total.bytes);
        for (const { Key, Size } of Contents) {
            if (
                !Key?.startsWith(prefix) ||
                !Number.isSafeInteger(Size) ||
                Size < 0
            )
                throw Error("Invalid object");
            bytes += BigInt(Size);
        }
        total.bytes = String(bytes);
        total.count = String(BigInt(total.count) + BigInt(Contents.length));
        if (IsTruncated) {
            if (typeof next !== "string" || !next || seen.has(next))
                throw new InvalidCursor();
            work.token = next;
        } else {
            if (next) throw new InvalidCursor();
            if (work.phase === "thumbnails") return true;
            work.phase = "thumbnails";
            delete work.token;
            seen.clear();
        }
    }
    return false;
}

export async function usage(c, advance) {
    const sk =
        "STORAGE#v1#" + digest([c.bucket, c.root, c.catalogId, c.generation]);
    async function read() {
        const item = await get(c, sk);
        return item ? JSON.parse(item.summary.S) : { version: 0 };
    }
    async function replace(previous, value) {
        const row = { ...value, version: previous.version + 1 };
        const condition = previous.version
            ? {
                  ConditionExpression: previous.lease
                      ? "#v = :v AND lease = :lease"
                      : "#v = :v",
                  ExpressionAttributeNames: { "#v": "version" },
                  ExpressionAttributeValues: {
                      ":v": { N: String(previous.version) },
                      ...(previous.lease && {
                          ":lease": { S: previous.lease },
                      }),
                  },
              }
            : { ConditionExpression: "attribute_not_exists(PK)" };
        try {
            await c.send(
                new PutItemCommand({
                    TableName: c.table,
                    Item: {
                        ...key(c, sk),
                        version: { N: String(row.version) },
                        ...(row.lease && { lease: { S: row.lease } }),
                        summary: { S: JSON.stringify(row) },
                    },
                    ...condition,
                }),
            );
            return row;
        } catch (error) {
            if (error.name !== "ConditionalCheckFailedException") throw error;
            return null;
        }
    }
    const row = await read();
    const now = c.now();
    const current = status(row, now);
    if (!advance || current.state === "fresh" || current.retryMs)
        return current;
    const claimed = await replace(row, {
        ...row,
        lease: crypto.randomUUID(),
        until: now + leaseDuration,
    });
    if (!claimed) return status(await read(), c.now());
    // Only mutate a copy. Transient errors must preserve the committed cursor and totals together.
    const checkpoint =
        row.work && now - row.work.started < lifetime ? row.work : undefined;
    const work = checkpoint ? structuredClone(checkpoint) : start(now);
    let next = { result: row.result };
    try {
        if (await scan(c, work)) {
            const sequence = await control(c);
            next.result = {
                originals: work.originals,
                thumbnails: work.thumbnails,
                sequence,
                completedAt: new Date(c.now()).toISOString(),
            };
        } else next.work = work;
    } catch (error) {
        const backoff = Math.min(lifetime, (row.backoff ?? 30000) * 2);
        const invalid =
            error instanceof InvalidCursor ||
            ["InvalidToken", "InvalidArgument"].includes(error.name);
        next = {
            result: row.result,
            work: invalid ? undefined : checkpoint,
            backoff,
            until: c.now() + backoff,
        };
        if (error instanceof GalleryError) {
            await replace(claimed, next);
            throw error;
        }
    }
    return status((await replace(claimed, next)) ?? (await read()), c.now());
}
