import { uploads } from "./uploads.mjs";
import { attachment } from "./attachment.mjs";
import { DynamoDBClient } from "@aws-sdk/client-dynamodb";
import {
    GetObjectCommand,
    S3Client,
    UploadPartCommand,
} from "@aws-sdk/client-s3";
import { getSignedUrl } from "@aws-sdk/s3-request-presigner";
import {
    compatible,
    counter,
    decode,
    fields,
    GalleryError,
    requireInput,
    validId,
} from "./catalog.mjs";
import { control, get, many, page, validate, categories } from "./read.mjs";
import { purge, purgeByteLimit } from "./purge.mjs";
import { usage, listPage, capability } from "./usage.mjs";
import { batch, patchMedia } from "./write.mjs";

const db = new DynamoDBClient({});
const storage = new S3Client({});
const expiresIn = 900;
const sign = (input) =>
    getSignedUrl(storage, new GetObjectCommand(input), { expiresIn });

async function signedReads(c, body) {
    fields(body, ["ids", "variant"]);
    const { ids, variant } = body;
    const download = variant === "download";
    const original = download || variant === "original";
    requireInput(
        Array.isArray(ids) &&
            ids.length > 0 &&
            ids.length <= 100 &&
            ids.every(validId) &&
            (download
                ? ids.length === 1
                : ["320", "1280", "original"].includes(variant)),
    );
    const rows = await many(
        c,
        ids.map((id) => "MEDIA#" + id),
    );
    const urls = {};
    for (const id of new Set(ids)) {
        const media = decode(rows.get("MEDIA#" + id), c);
        if (!original && media.thumbnails[variant]?.status !== "ready")
            continue;
        const path = original
            ? "media/" + id
            : "thumbnails/v1/" + id + "/" + variant + ".webp";
        const input = { Bucket: c.bucket, Key: c.root + path };
        if (download) input.ResponseContentDisposition = attachment(media);
        urls[id] = await c.sign(input);
    }
    return { urls, expiresIn };
}

function response(statusCode, data) {
    return {
        statusCode,
        headers: {
            "content-type": "application/json",
            "cache-control": "no-store",
        },
        body: JSON.stringify(data),
    };
}

async function route(c, event, sequence) {
    const method = event.requestContext.http.method;
    const path = event.rawPath;
    const query = event.queryStringParameters ?? {};
    const purging = path === "/v2/purges" || path.startsWith("/v2/purges/");
    const match = /^\/v2\/media\/([a-f0-9]{64})$/.exec(path);
    const uploading =
        path === "/v2/thumbnail-settings" ||
        /^\/v2\/uploads(?:\/|$)/.test(path);
    if (method === "GET") {
        requireInput(!event.body);
        if (uploading) return uploads(c, method, path, query);
        if (purging) return purge(c, method, path, query);
        if (path === "/v2/categories") return categories(c, query);
        const listing = /^\/v2\/(media|snapshot|changes)$/.exec(path);
        if (listing) return page(c, listing[1], query, sequence);
        fields(query, []);
        if (path === "/v2/" + capability) return usage(c, false);
        if (path === "/v2/library")
            return {
                schemaVersion: 2,
                capabilities: [
                    "browse",
                    "snapshot",
                    "changes",
                    "edit",
                    "batches",
                    "media-urls",
                    "download-original",
                    capability,
                    ...(c.uploads
                        ? ["phone-backup", "thumbnail-settings"]
                        : []),
                    "permanent-trash-deletion",
                ],
            };
        if (match)
            return { media: decode(await get(c, "MEDIA#" + match[1]), c) };
    }
    fields(query, []);
    requireInput(!event.isBase64Encoded && event.body);
    if (purging && Buffer.byteLength(event.body) > purgeByteLimit)
        throw new GalleryError(
            413,
            "Split the deletion into smaller requests.",
        );
    const input = JSON.parse(event.body);
    requireInput(input && typeof input === "object" && !Array.isArray(input));
    const {
        catalogId = c.catalogId,
        generation = c.generation,
        ...body
    } = input;
    compatible(catalogId === c.catalogId && generation === c.generation);
    if (uploading) {
        requireInput(method === "POST" && input.catalogId && input.generation);
        return uploads(c, method, path, body);
    }
    if (purging) {
        requireInput(method === "POST" && input.catalogId && input.generation);
        return purge(c, method, path, query, input);
    }
    if (method === "POST" && path === "/v2/" + capability) {
        fields(body, []);
        requireInput(input.catalogId && input.generation);
        return usage(c, true);
    }
    if (method === "PATCH" && match) return patchMedia(c, match[1], body);
    if (method === "POST" && path === "/v2/batches") return batch(c, body);
    if (method === "POST" && path === "/v2/media-urls") {
        if (body.variant === "download")
            requireInput(input.catalogId && input.generation);
        return signedReads(c, body);
    }
    throw new GalleryError(400, "Check the gallery route and method.");
}

export function signUploadPart(client, input) {
    return getSignedUrl(client, new UploadPartCommand(input), {
        expiresIn: 300,
        unhoistableHeaders: new Set(["x-amz-checksum-sha256"]),
    });
}

export function createHandler(
    env,
    send,
    signRead,
    list = listPage,
    now = Date.now,
    sendStorage = (command, options) => storage.send(command, options),
    signPart = (input) => signUploadPart(storage, input),
) {
    const {
        LIBRARY: library,
        CATALOG_ID: catalogId,
        GENERATION: generation,
    } = env;
    const c = {
        library,
        catalogId,
        generation,
        table: env.TABLE,
        bucket: env.BUCKET,
        pk: "LIBRARY#" + library,
        root: [env.PREFIX, library].filter(Boolean).join("/") + "/",
        send,
        storage: sendStorage,
        sign: signRead,
        signPart,
        uploads: env.UPLOADS === "true",
        list,
        now,
    };
    return async (event) => {
        try {
            compatible(
                library &&
                    catalogId &&
                    counter(generation) &&
                    c.table &&
                    c.bucket,
            );
            await validate(c);
            const sequence = await control(c);
            const result = await route(
                { ...c, keyId: event.requestContext.authorizer?.lambda?.keyId },
                event,
                sequence,
            );
            return response(200, {
                library,
                catalogId,
                generation,
                sequence,
                ...result,
            });
        } catch (error) {
            if (error instanceof GalleryError)
                return response(error.status, { error: error.message });
            if (error instanceof SyntaxError)
                return response(400, {
                    error: "Check the request JSON and cursor.",
                });
            return response(503, {
                error: "Gallery unavailable. Retry with the same operation IDs.",
            });
        }
    };
}

export const handler = createHandler(
    process.env,
    (command, options) => db.send(command, options),
    sign,
);
