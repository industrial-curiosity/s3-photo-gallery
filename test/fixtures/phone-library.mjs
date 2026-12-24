import { readFileSync } from "node:fs";
import assert from "node:assert/strict";
import { createHash, randomUUID } from "node:crypto";
import { createHandler } from "../../handlers/gallery/index.mjs";
import { single } from "../../handlers/gallery/upload-storage.mjs";

export const hex = (bytes) => createHash("sha256").update(bytes).digest("hex");
export const settings = JSON.parse(
    readFileSync(new URL("./phone-settings.json", import.meta.url)),
);
export const pin = { catalogId: "synthetic", generation: "1" };
export const keyId = "abcd".repeat(4);
export function file(bytes, name = "IMG.jpg") {
    const id = hex(bytes);
    return {
        name,
        id,
        operationId: randomUUID(),
        size: bytes.length,
        composite: single(id),
        date: "2026-01-01T00:00:00.1200+02:00",
        kind: "image",
        removed: "0",
    };
}
const schema = (...names) =>
    names.map((AttributeName, i) => ({
        AttributeName,
        KeyType: i ? "RANGE" : "HASH",
    }));
export function fixture(enabled = true) {
    const rows = new Map([
        [
            "CONTROL",
            {
                catalogId: { S: pin.catalogId },
                generation: { N: "1" },
                schemaVersion: { N: "2" },
                state: { S: "ready" },
                sequence: { N: "0" },
            },
        ],
    ]);
    const objects = new Map(),
        handles = new Map(),
        calls = [],
        transactions = [];
    const state = { objects, rows, calls, handles, transactions };
    const send = async (command) => {
        const input = command.input;
        if (input.Key) return { Item: rows.get(input.Key.SK.S) };
        if (input.KeyConditionExpression) {
            const values = input.ExpressionAttributeValues;
            if (input.IndexName === "Browse") {
                const Items = [...rows.values()]
                    .filter(
                        (row) =>
                            row.browsePK?.S === values[":pk"].S &&
                            (!values[":lo"] ||
                                (row.browseSK.S >= values[":lo"].S &&
                                    row.browseSK.S <= values[":hi"].S)),
                    )
                    .sort((left, right) =>
                        left.browseSK.S.localeCompare(right.browseSK.S),
                    );
                if (!input.ScanIndexForward) Items.reverse();
                return {
                    Items: Items.slice(0, input.Limit).map(
                        ({ PK, SK, browsePK, browseSK }) => ({
                            PK,
                            SK,
                            browsePK,
                            browseSK,
                        }),
                    ),
                };
            }
            if (values[":lo"]) {
                const keys = [...rows.keys()]
                    .filter((k) => k >= values[":lo"].S && k <= values[":hi"].S)
                    .sort();
                return {
                    Items: keys.slice(0, input.Limit).map((k) => rows.get(k)),
                };
            }
            const prefix = input.ExpressionAttributeValues[":prefix"].S;
            const all = [...rows.keys()]
                .filter(
                    (k) =>
                        k.startsWith(prefix) &&
                        k > (input.ExclusiveStartKey?.SK.S ?? ""),
                )
                .sort();
            const Items = all.slice(0, input.Limit).map((k) => rows.get(k));
            return {
                Items,
                LastEvaluatedKey:
                    Items.length < all.length ? Items.at(-1) : undefined,
            };
        }
        if (input.RequestItems)
            return {
                Responses: {
                    catalog: input.RequestItems.catalog.Keys.map((k) =>
                        rows.get(k.SK.S),
                    ).filter(Boolean),
                },
            };
        if (!input.TransactItems)
            return {
                Table: {
                    TableStatus: "ACTIVE",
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
                    GlobalSecondaryIndexes: [
                        {
                            IndexName: "Browse",
                            IndexStatus: "ACTIVE",
                            Projection: { ProjectionType: "KEYS_ONLY" },
                            KeySchema: schema("browsePK", "browseSK"),
                        },
                    ],
                },
            };
        transactions.push(input.TransactItems);
        for (const action of input.TransactItems) {
            const op = Object.values(action)[0];
            const row = rows.get((op.Key ?? op.Item).SK.S);
            const field = op.ExpressionAttributeNames?.["#field"];
            if (
                (op.ConditionExpression === "attribute_not_exists(SK)" &&
                    row) ||
                (field &&
                    JSON.stringify(row?.[field]) !==
                        JSON.stringify(op.ExpressionAttributeValues[":old"])) ||
                (action.Update && state.race)
            ) {
                state.race = false;
                throw Object.assign(Error(), {
                    name: "TransactionCanceledException",
                });
            }
        }
        for (const { Put, Update, Delete } of input.TransactItems) {
            if (Put) rows.set(Put.Item.SK.S, Put.Item);
            if (Update)
                rows.get("CONTROL").sequence =
                    Update.ExpressionAttributeValues[":next"];
            if (Delete) rows.delete(Delete.Key.SK.S);
        }
        return {};
    };
    function fail(name, httpStatusCode) {
        throw Object.assign(Error(), { name, $metadata: { httpStatusCode } });
    }
    const storage = async (command) => {
        const input = command.input;
        calls.push(command);
        const { Key, UploadId } = input;
        const object = objects.get(Key);
        const handle = handles.get(UploadId);
        switch (command.constructor.name) {
            case "PutObjectCommand": {
                if (
                    input.IfMatch
                        ? object?.ETag !== input.IfMatch
                        : object || input.IfNoneMatch !== "*"
                )
                    fail("PreconditionFailed", 412);
                const ETag = '"' + randomUUID() + '"';
                objects.set(Key, { ETag, bytes: Buffer.from(input.Body) });
                return { ETag };
            }
            case "GetObjectCommand": {
                if (state.deny) fail("AccessDenied", 403);
                if (!object) fail("NoSuchKey", 404);
                const [a, b] = input.Range.slice(6).split("-").map(Number);
                return {
                    ...object,
                    ContentRange:
                        "bytes " + a + "-" + b + "/" + object.bytes.length,
                    Body: {
                        transformToByteArray: async () =>
                            object.bytes.subarray(a, b + 1),
                    },
                };
            }
            case "ListObjectsV2Command":
                return {
                    Contents: objects.has(input.Prefix)
                        ? [{ Key: input.Prefix }]
                        : [],
                };
            case "HeadObjectCommand":
                if (!object) fail("NotFound", 404);
                return object;
            case "CreateMultipartUploadCommand": {
                const id = randomUUID();
                handles.set(id, { Key, parts: new Map() });
                return { UploadId: id };
            }
            case "GetObjectAttributesCommand": {
                const start = Number(input.PartNumberMarker ?? 0);
                const parts = object.parts.slice(start, start + 2);
                return {
                    VersionId: object.VersionId,
                    ObjectSize: object.ContentLength,
                    Checksum: { ChecksumSHA256: object.ChecksumSHA256 },
                    ObjectParts: {
                        Parts: parts,
                        IsTruncated: start + parts.length < object.parts.length,
                    },
                };
            }
            case "ListPartsCommand":
                if (!handle) fail("NoSuchUpload", 404);
                return { Parts: [...handle.parts.values()] };
            case "AbortMultipartUploadCommand":
                handles.delete(UploadId);
                return {};
            case "CompleteMultipartUploadCommand": {
                if (object || input.IfNoneMatch !== "*")
                    fail("PreconditionFailed", 412);
                if (!handle) fail("NoSuchUpload", 404);
                const parts = [...handle.parts.values()];
                const bytes = Buffer.concat(parts.map((p) => p.bytes));
                assert.equal(input.MpuObjectSize, bytes.length);
                const composite =
                    createHash("sha256")
                        .update(
                            Buffer.concat(
                                parts.map((p) =>
                                    Buffer.from(p.ChecksumSHA256, "base64"),
                                ),
                            ),
                        )
                        .digest("base64") +
                    "-" +
                    parts.length;
                objects.set(Key, {
                    bytes,
                    parts,
                    ContentLength: bytes.length,
                    ChecksumSHA256: composite,
                    VersionId: randomUUID(),
                    ETag: '"stored"',
                });
                handles.delete(UploadId);
                if (state.timeout) fail("TimeoutError", 500);
                return {};
            }
            default:
                throw Error(command.constructor.name);
        }
    };
    const grants = new Map();
    state.put = (url, bytes) => {
        const input = grants.get(url);
        assert.equal(input.ContentLength, bytes.length);
        const { PartNumber, ChecksumSHA256, UploadId } = input;
        assert.equal(
            Buffer.from(hex(bytes), "hex").toString("base64"),
            ChecksumSHA256,
        );
        const ETag = '"part-' + PartNumber + '"';
        handles.get(UploadId).parts.set(PartNumber, {
            PartNumber,
            ChecksumSHA256,
            ETag,
            Size: bytes.length,
            bytes,
        });
        return ETag;
    };
    const handler = createHandler(
        {
            LIBRARY: "test",
            TABLE: "catalog",
            BUCKET: "test",
            GENERATION: "1",
            CATALOG_ID: pin.catalogId,
            UPLOADS: String(enabled),
        },
        send,
        async (input) => "https://media.test/" + input.Key,
        undefined,
        undefined,
        storage,
        async (input) => {
            const url = "https://media.test/part/" + randomUUID();
            grants.set(url, input);
            return url;
        },
    );
    state.api = async (
        path,
        body,
        owner = keyId,
        method = body ? "POST" : "GET",
    ) => {
        const url = new URL("https://api.test/v2/" + path);
        const result = await handler({
            requestContext: {
                http: { method },
                authorizer: { lambda: { keyId: owner } },
            },
            queryStringParameters: Object.fromEntries(url.searchParams),
            rawPath: url.pathname,
            body: body && JSON.stringify(body),
        });
        return { status: result.statusCode, ...JSON.parse(result.body) };
    };
    state.request = async (path, body, owner) => {
        const result = await state.api(
            path,
            body && { ...pin, ...body },
            owner,
        );
        assert.equal(result.status, 200, path + " " + result.error);
        return result;
    };
    return state;
}
