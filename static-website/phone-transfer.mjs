import { dateFields } from "./media-date.mjs";
import { hashRange, makePreview, previewFailure } from "./phone-media.mjs";

export function mediaUrl(value) {
    const url = new URL(value);
    if (url.protocol !== "https:" || url.username || url.password)
        throw Error("Invalid media link. Check the library endpoint.");
    return url.href;
}
export const source = ({ id, size, composite }) => ({ id, size, composite });
export function admission(item) {
    const { name, kind, removed, operationId, compare } = item;
    return {
        ...source(item),
        name,
        kind,
        ...dateFields(item),
        removed,
        operationId,
        compare,
    };
}
async function uploadPart(request, path, job, input, signal) {
    const number = job.next;
    const { checksum, size } = input.parts[number - 1];
    const part = { number, checksum, size };
    const grant = await request(path + "/parts", part);
    if (!grant.url) return;
    signal.throwIfAborted();
    const offset = (number - 1) * job.partSize;
    const response = await fetch(mediaUrl(grant.url), {
        method: "PUT",
        credentials: "omit",
        redirect: "error",
        referrerPolicy: "no-referrer",
        signal,
        headers: { "x-amz-checksum-sha256": checksum },
        body: input.file.slice(offset, offset + size),
    });
    const etag = response.headers.get("etag");
    if (
        !response.ok ||
        !etag ||
        response.headers.get("x-amz-checksum-sha256") !== checksum
    )
        throw Object.assign(
            Error(
                response.ok
                    ? "Upload interrupted. Storage did not confirm the part and its checksum. Retry the upload."
                    : "Upload interrupted. Storage returned HTTP " +
                          response.status +
                          ". Retry the upload.",
            ),
            { storage: true, status: response.status },
        );
    signal.throwIfAborted();
    await request(path + "/parts", { ...part, etag });
}
export async function transfer(request, job, input, signal, progress) {
    const path = "uploads/" + job.operationId;
    let restarts = 0;
    if (job.state === "uploading")
        job = await request(path + "/advance", { resume: true });
    while (true) {
        signal.throwIfAborted();
        await progress(job);
        if (job.cleaning) {
            job = await request(path + "/advance", {});
            continue;
        }
        if (job.state === "conflict" || job.state === "cancelled")
            throw Error(job.reason || "Upload cancelled.");
        if (job.state === "done") return job;
        if (job.state === "new" && ++restarts > 2)
            throw Error("Upload expired. Retry with a fresh connection.");
        if (
            job.state === "uploading" &&
            (job.next - 1) * job.partSize < job.size
        ) {
            if (!input) throw Error("Select the same file to resume.");
            await uploadPart(request, path, job, input, signal);
            job = await request(path);
            continue;
        }
        const step = {};
        if (job.state === "comparing" && job.offset < job.size) {
            if (!input) throw Error("Select the same file to compare.");
            step.offset = job.offset;
            step.checksum = await hashRange(
                input.file.slice(job.offset, job.offset + job.rangeBytes),
                signal,
            );
        }
        signal.throwIfAborted();
        job = await request(path + "/advance", step);
    }
}
export async function renderSlot(
    request,
    item,
    input,
    parent,
    slot,
    signal,
    remember,
) {
    if (!parent.settings) throw previewFailure("settings");
    const { blob, width, height, id, checksum, composite } = await makePreview(
        input.file,
        item.kind,
        parent.settings,
        slot,
        signal,
    );
    const operationId = await remember(slot, id);
    const body = {
        ...admission(item),
        operationId,
        settings: parent.operationId,
        compare: false,
        slot,
        width,
        height,
        sha256: id,
        size: blob.size,
        composite,
    };
    try {
        const job = await request("uploads", body);
        return await transfer(
            request,
            job,
            { file: blob, parts: [{ size: blob.size, checksum }] },
            signal,
            () => {},
        );
    } catch {
        signal.throwIfAborted();
        throw previewFailure("publication");
    }
}
export async function review(request, item, signal, comparison) {
    const [result] = (await request("uploads/check", { files: [source(item)] }))
        .files;
    // Without an immutable version, only the comparison just completed in
    // this foreground operation can qualify for the following access check.
    if (
        result.state === "compare" &&
        comparison?.state === "done" &&
        comparison.compare &&
        comparison.id === item.id &&
        comparison.removed === result.removed &&
        JSON.stringify(comparison.evidence) === JSON.stringify(result.evidence)
    )
        result.state = "verified";
    if (result.state !== "verified") return result;
    const { urls } = await request("media-urls", {
        variant: "original",
        ids: [item.id],
    });
    const url = mediaUrl(urls[item.id]);
    const response = await fetch(url, {
        cache: "no-store",
        credentials: "omit",
        redirect: "error",
        referrerPolicy: "no-referrer",
        signal,
        headers: { Range: "bytes=0-0" },
    });
    const evidence = result.evidence;
    if (
        response.status !== 206 ||
        response.headers.get("etag") !== evidence.etag ||
        (evidence.version &&
            response.headers.get("x-amz-version-id") !== evidence.version) ||
        response.headers.get("content-range") !== "bytes 0-0/" + item.size ||
        (await response.arrayBuffer()).byteLength !== 1
    )
        throw Error("Original access failed. Keep this file and recheck.");
    let thumbnail;
    if (result.media.thumbnails["320"]?.status === "ready") {
        try {
            thumbnail = (
                await request("media-urls", { variant: "320", ids: [item.id] })
            ).urls[item.id];
        } catch {
            /* Original access is independent of the preview. */
        }
    }
    signal.throwIfAborted();
    const latest = (await request("media/" + item.id)).media;
    if (latest.cloudTrashed || latest.revision !== result.media.revision)
        throw Error("The library changed. Recheck this file.");
    return { ...result, thumbnail, url, checked: Date.now() };
}
