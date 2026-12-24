import { createHash } from "node:crypto";
import {
    AbortMultipartUploadCommand,
    CompleteMultipartUploadCommand,
    CreateMultipartUploadCommand,
    GetObjectCommand,
    GetObjectAttributesCommand,
    HeadObjectCommand,
    ListObjectsV2Command,
    ListPartsCommand,
} from "@aws-sdk/client-s3";
import { compatible, GalleryError, requireInput, fields } from "./catalog.mjs";
import {
    manifestKey,
    query,
    put,
    remove,
    save,
    unpack,
    unlock,
    locked,
} from "./upload-journal.mjs";
import { get } from "./read.mjs";

const target = (c, j) => ({
    Bucket: c.bucket,
    Key:
        c.root +
        (j.slot
            ? "thumbnails/v1/" + j.id + "/" + j.slot + ".webp"
            : "media/" + j.id),
});
const handle = (c, j) => ({ ...target(c, j), UploadId: j.uploadId });
const sha = (bytes) => createHash("sha256").update(bytes).digest("base64");
export const base64 = (id) => Buffer.from(id, "hex").toString("base64");
export const single = (id) => sha(Buffer.from(id, "hex")) + "-1";
export const validChecksum = (s) =>
    typeof s === "string" &&
    /^[a-zA-Z0-9+/]{43}=$/.test(s) &&
    Buffer.from(s, "base64").toString("base64") === s;
export const partCount = (j) => Math.ceil(j.size / j.partSize);
const partKey = (c, j, n) => manifestKey(c, j) + String(n).padStart(5, "0");
const partLength = (j, n) =>
    Math.min(j.partSize, j.size - (n - 1) * j.partSize);
export async function head(c, j) {
    const input = target(c, j);
    try {
        const result = await c.storage(
            new HeadObjectCommand({ ...input, ChecksumMode: "ENABLED" }),
        );
        compatible(result.ETag && Number.isSafeInteger(result.ContentLength));
        return {
            size: result.ContentLength,
            etag: result.ETag,
            version: result.VersionId,
            checksum: result.ChecksumSHA256,
        };
    } catch (error) {
        if (error.name === "NotFound" || error.name === "NoSuchKey")
            return null;
        if (
            error.name === "AccessDenied" ||
            error.$metadata?.httpStatusCode === 403
        ) {
            const result = await c.storage(
                new ListObjectsV2Command({
                    Bucket: c.bucket,
                    Prefix: input.Key,
                    MaxKeys: 1,
                }),
            );
            if (!result.IsTruncated && !result.Contents?.length) return null;
        }
        throw error;
    }
}
export function matches(j, remote, receipt) {
    if (!remote || remote.size !== j.size) return false;
    const id = j.sha256 ?? j.id;
    if (
        remote.checksum === base64(id) ||
        remote.checksum === single(id) ||
        (remote.checksum === j.composite && j.composite)
    )
        return true;
    return Boolean(
        remote.version &&
        remote.version !== "null" &&
        receipt?.version === remote.version &&
        receipt.etag === remote.etag &&
        receipt.size === remote.size,
    );
}
async function abort(c, j) {
    if (!j.uploadId) return;
    try {
        await c.storage(new AbortMultipartUploadCommand(handle(c, j)));
    } catch (error) {
        if (error.name !== "NoSuchUpload") throw error;
    }
}
export async function stop(c, j, state, reason) {
    const stopped = await save(
        c,
        j,
        { state, reason, cleanup: true },
        locked(j) ? [unlock(c, j)] : [],
    );
    return clean(c, stopped);
}
export async function clean(c, j) {
    if (j.cleanup) await abort(c, j);
    if (!j.uploadId) return j;
    const { items, cursor } = await query(c, manifestKey(c, j), undefined, 90);
    return save(
        c,
        j,
        { uploadId: cursor ? j.uploadId : undefined, cleanup: false },
        items.map((row) => remove(c, row.SK.S)),
    );
}
export async function start(c, j) {
    const created = await c.storage(
        new CreateMultipartUploadCommand({
            ...target(c, j),
            ContentType: j.slot ? "image/webp" : "application/octet-stream",
            ChecksumAlgorithm: "SHA256",
            ChecksumType: "COMPOSITE",
            Metadata: { operation: j.operationId },
        }),
    );
    compatible(created.UploadId);
    try {
        return await save(c, j, {
            state: "uploading",
            uploadId: created.UploadId,
            next: 1,
        });
    } catch (error) {
        // Only a definite failed condition proves the upload was never journaled.
        if (error.status === 409)
            await abort(c, { ...j, uploadId: created.UploadId });
        throw error;
    }
}
export async function part(c, j, body) {
    fields(body, ["number", "checksum", "etag", "size"]);
    const { number, checksum, etag, size } = body;
    requireInput(
        Number.isInteger(number) &&
            number >= 1 &&
            number <= partCount(j) &&
            size === partLength(j, number) &&
            validChecksum(checksum),
    );
    if (partCount(j) === 1) requireInput(checksum === base64(j.sha256 ?? j.id));
    compatible(j.state === "uploading" && number <= j.next);
    const sk = partKey(c, j, number);
    if (number < j.next) {
        compatible(unpack(await get(c, sk))?.ChecksumSHA256 === checksum);
        return { next: j.next };
    }
    compatible(!j.pending || j.pending === checksum);
    if (etag !== undefined) {
        requireInput(
            typeof etag === "string" &&
                /^"[^"\r\n]{1,128}"$/.test(etag) &&
                j.pending === checksum,
        );
        const record = {
            PartNumber: number,
            ETag: etag,
            ChecksumSHA256: checksum,
        };
        const updated = await save(
            c,
            j,
            { next: number + 1, pending: undefined },
            [put(c, sk, { data: { S: JSON.stringify(record) } }, {})],
        );
        return { next: updated.next };
    }
    if (!j.pending) await save(c, j, { pending: checksum });
    return {
        url: await c.signPart({
            ...handle(c, j),
            PartNumber: number,
            ChecksumSHA256: checksum,
            ContentLength: size,
        }),
    };
}
async function manifest(c, j) {
    const parts = [];
    let cursor;
    do {
        const page = await query(c, manifestKey(c, j), cursor, 1000);
        parts.push(...page.items.map(unpack));
        cursor = page.cursor;
    } while (cursor);
    if (j.next <= partCount(j)) return parts.slice(0, j.next - 1);
    compatible(
        parts.length === partCount(j) &&
            parts.every(
                (p, i) =>
                    p.PartNumber === i + 1 && validChecksum(p.ChecksumSHA256),
            ),
    );
    const composite =
        sha(
            Buffer.concat(
                parts.map((p) => Buffer.from(p.ChecksumSHA256, "base64")),
            ),
        ) +
        "-" +
        parts.length;
    compatible(
        composite === j.composite,
        "Part checksums disagree with the selected file. Cancel and select it again.",
    );
    return parts;
}
export async function reconcile(c, j) {
    const parts = await manifest(c, j);
    let marker,
        seen = 0;
    do {
        const page = await c.storage(
            new ListPartsCommand({ ...handle(c, j), PartNumberMarker: marker }),
        );
        for (const part of page.Parts ?? []) {
            const expected = parts[seen];
            if (
                !expected ||
                part.PartNumber !== expected.PartNumber ||
                part.Size !== partLength(j, part.PartNumber) ||
                part.ChecksumSHA256 !== expected.ChecksumSHA256 ||
                part.ETag !== expected.ETag
            )
                return seen;
            seen++;
        }
        marker = page.IsTruncated ? page.NextPartNumberMarker : undefined;
    } while (marker);
    return seen;
}
export async function assemble(c, j) {
    let remote = await head(c, j);
    if (!remote) {
        const parts = await manifest(c, j);
        try {
            await c.storage(
                new CompleteMultipartUploadCommand({
                    ...handle(c, j),
                    IfNoneMatch: "*",
                    MpuObjectSize: j.size,
                    ChecksumType: "COMPOSITE",
                    MultipartUpload: { Parts: parts },
                }),
            );
        } catch (error) {
            if (
                ![
                    "NoSuchUpload",
                    "PreconditionFailed",
                    "ConditionalRequestConflict",
                    "InvalidPart",
                ].includes(error.name)
            )
                throw error;
            remote = await head(c, j);
            if (!remote) {
                if (error.name === "InvalidPart")
                    return save(c, j, { state: "uploading", next: 1 }, [
                        unlock(c, j),
                    ]);
                return restart(c, j);
            }
        }
        remote ??= await head(c, j);
    }
    if (!remote)
        throw new GalleryError(
            503,
            "Completion is uncertain. Retry verification.",
        );
    if (!matches(j, remote))
        return stop(
            c,
            j,
            "conflict",
            "Stored bytes differ or lack matching checksums. Inspect the original.",
        );
    return save(c, j, { state: "verifying", evidence: remote, cleanup: true });
}
// The composite binds the digest order. Check the completed part boundaries
// separately so a resumed publication can never skip a missing part.
export async function verifyPage(c, j) {
    const offset = j.checkedParts ?? 0;
    const page = await c.storage(
        new GetObjectAttributesCommand({
            ...target(c, j),
            ObjectAttributes: ["Checksum", "ObjectSize", "ObjectParts"],
            MaxParts: 500,
            PartNumberMarker: offset ? String(offset) : undefined,
        }),
    );
    const remote = page.ObjectParts;
    const parts = remote?.Parts ?? [];
    if (
        page.VersionId !== j.evidence.version ||
        page.ObjectSize !== j.size ||
        page.Checksum?.ChecksumSHA256 !== j.composite ||
        !parts.length ||
        offset + parts.length > partCount(j) ||
        Boolean(remote.IsTruncated) !== offset + parts.length < partCount(j)
    )
        return stop(
            c,
            j,
            "conflict",
            "Unable to verify completed parts. Keep the original.",
        );
    const cursor = offset ? partKey(c, j, offset) : undefined;
    const records = await query(c, manifestKey(c, j), cursor, parts.length);
    for (const [i, p] of parts.entries()) {
        const expected = unpack(records.items[i]);
        if (
            !expected ||
            p.PartNumber !== offset + i + 1 ||
            p.PartNumber !== expected.PartNumber ||
            p.Size !== partLength(j, p.PartNumber) ||
            p.ChecksumSHA256 !== expected.ChecksumSHA256
        )
            return stop(
                c,
                j,
                "conflict",
                "Completed part mismatch. Keep the original.",
            );
    }
    return save(c, j, { checkedParts: offset + parts.length });
}
export async function restart(c, j) {
    await abort(c, j);
    return save(
        c,
        j,
        { state: "new", next: 1, pending: undefined, uploadId: undefined },
        locked(j) ? [unlock(c, j)] : [],
    );
}
export const rangeBytes = 8 * 1024 * 1024;
export async function compareRange(c, j, body) {
    fields(body, ["offset", "checksum"]);
    requireInput(
        validChecksum(body.checksum) &&
            body.offset === j.offset &&
            j.offset < j.size,
    );
    const end = Math.min(j.size, j.offset + rangeBytes) - 1;
    const remote = j.evidence;
    const result = await c.storage(
        new GetObjectCommand({
            ...target(c, j),
            Range: "bytes=" + j.offset + "-" + end,
            IfMatch: remote.etag,
            VersionId: remote.version,
        }),
        { abortSignal: AbortSignal.timeout(18000) },
    );
    compatible(
        result.ContentRange ===
            "bytes " + j.offset + "-" + end + "/" + j.size &&
            result.ETag === remote.etag &&
            result.VersionId === remote.version,
    );
    const bytes = await result.Body.transformToByteArray();
    if (bytes.length !== end - j.offset + 1 || sha(bytes) !== body.checksum)
        return stop(
            c,
            j,
            "conflict",
            "Range mismatch. Keep the local original.",
        );
    return save(c, j, { offset: end + 1 });
}
