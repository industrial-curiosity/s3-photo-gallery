import {
    DeleteObjectsCommand,
    ListObjectVersionsCommand,
} from "@aws-sdk/client-s3";
import { setTimeout as wait } from "node:timers/promises";

const batchLimit = 1000;
const malformed = "Check the bucket version listing before retrying.";
const denied =
    "Check version permissions, retention, legal holds and MFA Delete.";
const transient = "Storage busy. Retry cleanup.";
const throttled = new Set([
    "SlowDown",
    "Throttling",
    "ServiceUnavailable",
    "InternalError",
    "RequestTimeout",
]);
const restricted = new Set([
    "AccessDenied",
    "InvalidRequest",
    "InvalidAccessKeyId",
    "MethodNotAllowed",
    "NoSuchBucket",
]);

function check(condition) {
    if (!condition) throw new Error(malformed);
}

function present(value) {
    return typeof value === "string" && value.length > 0;
}

// Only follow an unchanged listing. Once we have a batch, discard the markers
// and start over after deletion so a removed version is never used as a cursor.
async function batch(c, Key) {
    const listing = { Bucket: c.bucket, Prefix: Key, MaxKeys: batchLimit };
    const seen = new Set();
    const markers = new Set();
    let current;
    const older = [];
    for (;;) {
        const page = await c.storage(
            new ListObjectVersionsCommand({ ...listing }),
        );
        check(typeof page?.IsTruncated === "boolean");
        let neighbor = false;
        for (const entries of [page.Versions, page.DeleteMarkers]) {
            if (entries === undefined) continue;
            check(Array.isArray(entries));
            for (const item of entries) {
                check(present(item?.Key) && item.Key.startsWith(Key));
                if (item.Key !== Key) {
                    neighbor = true;
                    continue;
                }
                const { VersionId, IsLatest } = item;
                check(
                    present(VersionId) &&
                        typeof IsLatest === "boolean" &&
                        !seen.has(VersionId),
                );
                seen.add(VersionId);
                if (IsLatest) {
                    check(!current);
                    current = { Key, VersionId };
                } else older.push({ Key, VersionId });
            }
        }
        check(!seen.size || current);
        if (page.IsTruncated) {
            const { NextKeyMarker, NextVersionIdMarker } = page;
            check(
                present(NextKeyMarker) &&
                    NextKeyMarker.startsWith(Key) &&
                    present(NextVersionIdMarker),
            );
            if (!neighbor) {
                check(
                    NextKeyMarker === Key &&
                        seen.has(NextVersionIdMarker) &&
                        !markers.has(NextVersionIdMarker),
                );
                markers.add(NextVersionIdMarker);
                listing.KeyMarker = NextKeyMarker;
                listing.VersionIdMarker = NextVersionIdMarker;
            }
        }
        // Exact keys sort before every longer neighbor. Keep the newest version
        // (including a delete marker) until a fresh listing finds no older one.
        if (older.length >= batchLimit) return older.slice(0, batchLimit);
        if (!page.IsTruncated || neighbor)
            return older.length ? older : current ? [current] : [];
    }
}

async function clear(c, Key, ownsLock) {
    for (let attempt = 0; attempt < 3; attempt++) {
        try {
            const Objects = await batch(c, Key);
            if (!Objects.length) return;
            if (!(await ownsLock())) return { state: "pending" };
            const result = await c.storage(
                new DeleteObjectsCommand({
                    Bucket: c.bucket,
                    Delete: { Objects },
                }),
            );
            const errors = result.Errors ?? [];
            check(Array.isArray(errors));
            if (errors.length) {
                const failure = errors.find((e) => !throttled.has(e.Code));
                if (failure) return { state: "blocked", reason: denied };
                throw Object.assign(new Error(), { name: errors[0].Code });
            }
        } catch (error) {
            if (error.message === malformed)
                return { state: "blocked", reason: malformed };
            if (
                restricted.has(error.name) ||
                error.$metadata?.httpStatusCode === 403
            )
                return { state: "blocked", reason: denied };
            if (c.signal.aborted) throw error;
            if (attempt === 2) return { state: "pending", reason: transient };
            await wait(50 * 2 ** attempt);
        }
    }
    return { state: "pending" };
}

export async function cleanVersions(c, id, ownsLock) {
    for (const path of [
        "media/" + id,
        "thumbnails/v1/" + id + "/320.webp",
        "thumbnails/v1/" + id + "/1280.webp",
    ]) {
        const outcome = await clear(c, c.root + path, ownsLock);
        if (outcome) return outcome;
        // The producer lock keeps each verified-empty key empty until release.
    }
    return { state: "completed" };
}
