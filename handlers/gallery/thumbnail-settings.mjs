import {
    GetObjectCommand,
    ListObjectsV2Command,
    PutObjectCommand,
} from "@aws-sdk/client-s3";
import { fields, requireInput, GalleryError } from "./catalog.mjs";

const defaults = {
    thumbnailSize: 256,
    thumbnailQuality: 65,
    previewSize: 1024,
    previewQuality: 75,
};
const limits = {
    thumbnailSize: [96, 320],
    thumbnailQuality: [1, 100],
    previewSize: [400, 1280],
    previewQuality: [1, 100],
};
function validate(values) {
    fields(values, Object.keys(limits));
    for (const [name, [min, max]] of Object.entries(limits)) {
        const number = values[name];
        requireInput(
            Number.isInteger(number) && number >= min && number <= max,
            "Check thumbnail sizes and qualities.",
        );
    }
    return Object.fromEntries(
        Object.keys(limits).map((name) => [name, values[name]]),
    );
}
const target = (c) => ({
    Bucket: c.bucket,
    Key: c.root + "configuration/thumbnails.json",
});
export async function readSettings(c) {
    const input = target(c);
    try {
        const result = await c.storage(
            new GetObjectCommand({ ...input, Range: "bytes=0-4096" }),
        );
        const bytes = await result.Body.transformToByteArray();
        if (bytes.length > 4096 || !result.ETag) throw Error();
        const source = new TextDecoder("utf-8", { fatal: true }).decode(bytes);
        if (
            (source.match(/:/g) ?? []).length !== 4 ||
            /[.eE+]/.test(source.replace(/"[^"]*"/g, ""))
        )
            throw Error();
        return { values: validate(JSON.parse(source)), etag: result.ETag };
    } catch (error) {
        if (error.name === "NoSuchKey") return { values: defaults, etag: null };
        if (error.name === "AccessDenied") {
            const list = await c.storage(
                new ListObjectsV2Command({
                    Bucket: c.bucket,
                    Prefix: input.Key,
                    MaxKeys: 1,
                }),
            );
            if (!list.Contents?.length && !list.IsTruncated)
                return { values: defaults, etag: null };
        }
        throw new GalleryError(
            503,
            "Check the library thumbnail configuration and read permissions, then retry.",
        );
    }
}
export async function saveSettings(c, body) {
    fields(body, ["values", "etag"]);
    const values = validate(body.values);
    const etag = body.etag;
    requireInput(
        etag === null ||
            (typeof etag === "string" && /^"[^"\r\n]{1,128}"$/.test(etag)),
    );
    let saved;
    try {
        saved = await c.storage(
            new PutObjectCommand({
                ...target(c),
                Body: JSON.stringify(values),
                ContentType: "application/json",
                ...(etag ? { IfMatch: etag } : { IfNoneMatch: "*" }),
            }),
        );
    } catch (error) {
        if (![409, 412].includes(error.$metadata?.httpStatusCode))
            throw new GalleryError(
                503,
                "Could not save thumbnail settings. Check write permissions and retry.",
            );
    }
    const latest = await readSettings(c);
    return {
        ...latest,
        conflict:
            !saved?.ETag ||
            saved.ETag !== latest.etag ||
            JSON.stringify(values) !== JSON.stringify(latest.values),
    };
}
