import { partSize } from "../../static-website/phone-parts.mjs";
import {
    backupDate,
    compatible,
    decode,
    digest,
    fields,
    GalleryError,
    instant,
    requireBackupDate,
    requireInput,
    validId,
    zero,
} from "./catalog.mjs";
import { get, many } from "./read.mjs";
import { readSettings, saveSettings } from "./thumbnail-settings.mjs";
import {
    claim,
    describe,
    evidenceKey,
    jobKey,
    load,
    locked,
    publish,
    query,
    removal,
    save,
    terminal,
    unpack,
} from "./upload-journal.mjs";
import {
    assemble,
    clean,
    compareRange,
    head,
    matches,
    part,
    partCount,
    rangeBytes,
    reconcile,
    restart,
    single,
    start,
    stop,
    validChecksum,
    verifyPage,
} from "./upload-storage.mjs";

const token = (id) => typeof id === "string" && /^[a-f0-9-]{36}$/.test(id);
function validateSource(source) {
    const { id, size, composite } = source;
    requireInput(
        validId(id) &&
            Number.isSafeInteger(size) &&
            size > 0 &&
            typeof composite === "string",
    );
    const count = Math.ceil(size / partSize(size));
    requireInput(
        validChecksum(composite.slice(0, 44)) &&
            composite.slice(44) === "-" + count &&
            (count !== 1 || composite === single(id)),
    );
}
async function inspect(c, source) {
    fields(source, ["id", "size", "composite"]);
    validateSource(source);
    const { id } = source;
    const removed = await removal(c, id);
    const row = await get(c, "MEDIA#" + id);
    if (!row)
        return {
            id,
            removed,
            state: (await get(c, "WRITE#" + id)) ? "busy" : "missing",
        };
    const media = decode(row, c);
    const result = { id, removed, media };
    if (media.cloudTrashed) return { ...result, state: "trash" };
    if (media.size !== source.size) return { ...result, state: "conflict" };
    const remote = await head(c, source);
    if (!remote) return { ...result, state: "unavailable" };
    const receipt = unpack(await get(c, evidenceKey(c, id, removed)));
    if (matches(source, remote, receipt))
        return { ...result, state: "verified", evidence: remote };
    const conflict =
        remote.size !== source.size ||
        (remote.checksum &&
            (!remote.checksum.includes("-") ||
                remote.checksum.endsWith(
                    "-" +
                        partCount({
                            ...source,
                            partSize: partSize(source.size),
                        }),
                )));
    return {
        ...result,
        state: conflict ? "conflict" : "compare",
        evidence: remote,
    };
}
async function admit(c, body) {
    fields(body, [
        "operationId",
        "name",
        "size",
        "kind",
        "id",
        "date",
        "dateSource",
        "offsetUnknown",
        "composite",
        "removed",
        "slot",
        "width",
        "height",
        "sha256",
        "settings",
        "compare",
    ]);
    const { operationId, id, size, name, kind, date, slot, removed } = body;
    requireInput(
        token(operationId) &&
            validId(id) &&
            typeof name === "string" &&
            name.length &&
            name.isWellFormed() &&
            Buffer.byteLength(name) <= 1024 &&
            !/[\p{Cc}\\/]/u.test(name) &&
            ["image", "video"].includes(kind) &&
            Number.isSafeInteger(size) &&
            size > 0,
    );
    const existing = await load(c, operationId);
    const hash = digest(
        Object.keys(body)
            .sort()
            .map((name) => [name, body[name]]),
    );
    if (existing) {
        compatible(
            existing.hash === hash,
            "Upload identity changed. Start a new upload.",
        );
        return {
            ...describe(existing),
            rangeBytes,
            cleaning: terminal(existing) && Boolean(existing.uploadId),
        };
    }
    const resolved = backupDate(body);
    if (!resolved) {
        // Rebuilding previews for a legacy item can require a settings parent.
        // This exception cannot create MEDIA. Publication checks the date again.
        const current = await get(c, "MEDIA#" + id);
        const media = current && decode(current, c);
        if (
            !media ||
            media.cloudTrashed ||
            (!slot && media.size !== size) ||
            body.dateSource !== undefined ||
            body.offsetUnknown !== undefined ||
            (date !== undefined && instant(date) !== zero)
        )
            requireBackupDate(body);
    }
    compatible(
        removed === (await removal(c, id)),
        "Removal changed. Select the file again.",
    );
    let settings;
    let settingsError = false;
    if (slot !== undefined) {
        requireInput(
            [320, 1280].includes(slot) &&
                validId(body.sha256) &&
                !body.compare &&
                body.composite === single(body.sha256) &&
                size === partSize(size),
        );
        const parent = body.settings;
        requireInput(token(parent));
        const job = await load(c, parent);
        compatible(
            job?.id === id &&
                job.state === "done" &&
                job.removed === removed &&
                !job.slot &&
                job.settings,
        );
        settings = job.settings;
        const bound =
            slot === 320 ? settings.thumbnailSize : settings.previewSize;
        requireInput(
            [body.width, body.height].every(
                (n) => Number.isInteger(n) && n >= 1 && n <= bound,
            ),
        );
    } else {
        validateSource(body);
        requireInput(
            body.settings === undefined &&
                body.width === undefined &&
                body.height === undefined &&
                body.sha256 === undefined &&
                [true, false, undefined].includes(body.compare),
        );
        try {
            settings = (await readSettings(c)).values;
        } catch {
            settingsError = true;
        }
    }
    const j = {
        ...body,
        ...resolved,
        hash,
        settings,
        settingsError,
        partSize: partSize(size),
        state: "new",
        next: 1,
    };
    if (body.compare) {
        const match = await inspect(c, { id, size, composite: j.composite });
        compatible(
            match.state === "compare",
            "The item changed. Check it again before comparison.",
        );
        const evidence = match.evidence;
        Object.assign(j, { state: "comparing", offset: 0, evidence });
    }
    return { ...describe(await save(c, j, {})), rangeBytes };
}

async function repairDate(c, j, input) {
    fields(input, ["date", "dateSource", "offsetUnknown"]);
    requireInput(
        input.dateSource !== undefined && input.offsetUnknown !== undefined,
    );
    const resolved = requireBackupDate(input);
    compatible(
        !j.slot && !j.compare,
        "Only original uploads can receive a missing date.",
    );
    const current = backupDate(j);
    if (current) {
        compatible(
            current.date === resolved.date &&
                current.dateSource === resolved.dateSource &&
                current.offsetUnknown === resolved.offsetUnknown,
            "This upload already has a date. Refresh to use the saved date.",
        );
        return j;
    }
    compatible(
        !terminal(j),
        "This upload has ended. Check the library before retrying.",
    );
    // Keep the original request digest so retries cannot change the admitted file.
    return save(c, j, resolved);
}
async function advance(c, j, body) {
    if (!terminal(j) && (await removal(c, j.id)) !== j.removed)
        return stop(
            c,
            j,
            "conflict",
            "Item removed. Select again to start a new import.",
        );
    if (j.state === "comparing" && j.offset < j.size)
        return compareRange(c, j, body);
    fields(body, ["resume"]);
    requireInput(body.resume === undefined || body.resume === true);
    if (terminal(j)) return clean(c, j);
    if (locked(j)) {
        const lock = await get(c, "WRITE#" + j.id);
        compatible(
            lock?.owner?.S === jobKey(c, j.operationId),
            "The writer lock changed. Reconcile the job before continuing.",
        );
    }
    if (j.state === "assembling") return assemble(c, j);
    const row = await get(c, "MEDIA#" + j.id);
    const media = row && decode(row, c);
    if (
        media?.cloudTrashed ||
        (j.slot && !media) ||
        (j.compare && !media) ||
        (media && !j.slot && media.size !== j.size)
    )
        return stop(
            c,
            j,
            "conflict",
            "Library item changed. Review the current selection.",
        );
    if (
        j.slot &&
        media.thumbnails[j.slot]?.status === "ready" &&
        media.thumbnails[j.slot].sha256 !== j.sha256
    )
        return stop(
            c,
            j,
            "conflict",
            "A different preview is already ready. Reload the library.",
        );
    if (j.state === "verifying") {
        const remote = await head(c, j);
        if (!remote || digest(remote) !== digest(j.evidence))
            return stop(
                c,
                j,
                "conflict",
                "Stored object changed. Select again.",
            );
        if (
            j.uploadId &&
            partCount(j) > 1 &&
            remote.checksum === j.composite &&
            (j.checkedParts ?? 0) < partCount(j)
        )
            return verifyPage(c, j);
        return publish(c, j, remote);
    }
    if (!media && !j.slot) requireBackupDate(j);
    if (j.state === "uploading") {
        if (!body.resume && j.next <= partCount(j)) return j;
        try {
            const count = await reconcile(c, j);
            if (count !== partCount(j)) {
                if (count === j.next - 1) return j;
                return save(c, j, { next: count + 1, pending: undefined });
            }
        } catch (error) {
            if (error.name === "NoSuchUpload") return restart(c, j);
            throw error;
        }
        return claim(c, j, row, {});
    }
    const remote = await head(c, j);
    if (remote) {
        const prior =
            !j.slot && unpack(await get(c, evidenceKey(c, j.id, j.removed)));
        if (
            j.compare
                ? digest(remote) !== digest(j.evidence)
                : !matches(j, remote, prior)
        )
            return stop(
                c,
                j,
                "conflict",
                "Stored object changed or lacks evidence. Compare before cleanup.",
            );
        return claim(c, j, row, { evidence: remote, state: "verifying" });
    }
    if (j.compare || (media && !j.slot))
        return stop(
            c,
            j,
            "conflict",
            "Original is missing. Inspect the library.",
        );
    return start(c, j);
}
export async function uploads(c, method, path, input) {
    if (!c.uploads) throw new GalleryError(404, "Uploads are disabled.");
    if (typeof c.keyId !== "string" || !/^[0-9a-f]{16}$/.test(c.keyId))
        throw new GalleryError(403, "Reconnect with an owner key.");
    if (path === "/v2/thumbnail-settings") {
        if (method === "POST") return saveSettings(c, input);
        fields(input, []);
        return readSettings(c);
    }
    if (path === "/v2/uploads/check") {
        requireInput(method === "POST");
        fields(input, ["files"]);
        requireInput(
            Array.isArray(input.files) &&
                input.files.length > 0 &&
                input.files.length <= 10,
        );
        return {
            files: await Promise.all(
                input.files.map((source) => inspect(c, source)),
            ),
        };
    }
    if (path === "/v2/uploads") {
        if (method === "POST") return admit(c, input);
        fields(input, ["cursor"]);
        requireInput(!input.cursor || token(input.cursor));
        const prefix = "PENDING#" + jobKey(c, "");
        const page = await query(
            c,
            prefix,
            input.cursor ? prefix + input.cursor : undefined,
            50,
        );
        const keys = page.items.map((row) => row.SK.S.slice("PENDING#".length));
        const jobs = keys.length ? await many(c, keys) : new Map();
        return {
            jobs: [...jobs.values()]
                .map(unpack)
                .filter((j) => !terminal(j) || j.uploadId)
                .map(describe),
            cursor: page.cursor?.slice(prefix.length),
        };
    }
    const match =
        /^\/v2\/uploads\/([a-f0-9-]{36})(?:\/(parts|advance|cancel|date))?$/.exec(
            path,
        );
    requireInput(match && Boolean(match[2]) === (method === "POST"));
    const j = await load(c, match[1]);
    if (!j)
        throw new GalleryError(404, "Upload unavailable. Reselect the file.");
    if (match[2] === "parts") return part(c, j, input);
    if (match[2] !== "advance" && match[2] !== "date") fields(input, []);
    let result = j;
    if (match[2] === "date") result = await repairDate(c, j, input);
    if (match[2] === "cancel" && !locked(j) && !terminal(j))
        result = await stop(c, j, "cancelled");
    if (match[2] === "advance") result = await advance(c, j, input);
    return {
        ...describe(result),
        rangeBytes,
        cleaning: terminal(result) && Boolean(result.uploadId),
        evidence: result.state === "done" ? result.evidence : undefined,
    };
}
