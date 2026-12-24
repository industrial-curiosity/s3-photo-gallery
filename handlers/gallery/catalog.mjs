import { createHash } from "node:crypto";

export class GalleryError extends Error {
    constructor(status, message) {
        super(message);
        this.status = status;
    }
}

export function requireInput(
    condition,
    message = "Check the request fields and try again.",
) {
    if (!condition) throw new GalleryError(400, message);
}

export function compatible(
    condition,
    message = "Check the gallery's v2 catalog and generation.",
) {
    if (!condition) throw new GalleryError(409, message);
}

export function fields(value, allowed) {
    requireInput(
        value &&
            typeof value === "object" &&
            !Array.isArray(value) &&
            Object.keys(value).every((key) => allowed.includes(key)),
    );
}

export const encode = (value) => Buffer.from(value).toString("base64url");
export const digest = (value) =>
    createHash("sha256").update(JSON.stringify(value)).digest("hex");
export const validId = (id) =>
    typeof id === "string" && /^[a-f0-9]{64}$/.test(id);
export const counter = (n) =>
    typeof n === "string" && /^(0|[1-9]\d{0,19})$/.test(n);
export const partition = (pk, trash) => pk + (trash ? "#TRASH" : "#ACTIVE");
export const zero = "0001-01-01T00:00:00.000000000Z";

export function validDay(day) {
    return (
        typeof day === "string" &&
        /^\d{4}-\d\d-\d\d$/.test(day) &&
        day >= "0001-01-01" &&
        Number.isFinite(Date.parse(day)) &&
        new Date(day).toISOString().startsWith(day)
    );
}

function parseInstant(date) {
    const match =
        typeof date === "string" &&
        /^(.{10})T(?:[01]\d|2[0-3]):[0-5]\d:[0-5]\d(?:\.(\d{1,9}))?(?:Z|[+-](?:[01]\d|2[0-3]):[0-5]\d)$/.exec(
            date,
        );
    if (!match || !validDay(match[1])) return;
    const utc = new Date(date).toISOString();
    if (utc.length !== 24 || utc < "0001") return;
    return utc.slice(0, 20) + (match[2] ?? "").padEnd(9, "0") + "Z";
}

export function instant(date) {
    const normalized = parseInstant(date);
    requireInput(normalized, "Use a valid capture date with an offset.");
    return normalized;
}

function validDateSource(date, source, offsetUnknown) {
    return (
        ["capture", "embedded", "filename", "modified", "manual"].includes(
            source,
        ) &&
        typeof offsetUnknown === "boolean" &&
        (!offsetUnknown || (date.endsWith("Z") && source !== "modified"))
    );
}

export function backupDate({ date, dateSource, offsetUnknown }) {
    // Earlier phone clients only supplied offset-bearing capture metadata.
    if (dateSource === undefined && offsetUnknown === undefined) {
        dateSource = "capture";
        offsetUnknown = false;
    }
    const normalized = parseInstant(date);
    if (
        normalized &&
        normalized !== zero &&
        validDateSource(date, dateSource, offsetUnknown)
    )
        return { date, dateSource, offsetUnknown };
}

export function requireBackupDate(input) {
    const resolved = backupDate(input);
    requireInput(
        resolved,
        "Refresh the gallery and reselect the file or enter a valid date and time to resume backup.",
    );
    return resolved;
}

function dateDetails(row, date, origin) {
    const details = row.backupDate?.M;
    const dateSource = details?.dateSource?.S;
    const offsetUnknown = details?.offsetUnknown?.BOOL;
    // A different writer may change date or origin while preserving extensions.
    if (
        details?.date?.S === date &&
        validDateSource(date, dateSource, offsetUnknown) &&
        origin === (dateSource === "manual" ? "manual" : "recovered")
    )
        return { dateSource, offsetUnknown };
    if (origin === "manual")
        return { dateSource: "manual", offsetUnknown: false };
}

function text(value, bytes) {
    requireInput(typeof value === "string" && value.isWellFormed());
    requireInput(
        Buffer.byteLength(value) <= bytes,
        "Shorten the edited field.",
    );
    return value;
}

const trim = (value) =>
    text(value, Infinity).replace(/^\p{White_Space}+|\p{White_Space}+$/gu, "");
const compare = (a, b) => Buffer.compare(Buffer.from(a), Buffer.from(b));
// Go applies simple case mapping per rune, including dotted capital I.
const lower = (value) =>
    Array.from(value, (c) => (c === "İ" ? "i" : c.toLowerCase())).join("");
export const category = (value) => text(trim(value), 100);
export const tag = (value) => text(lower(trim(value)), 80);

export function normalize(patch) {
    fields(patch, [
        "title",
        "description",
        "category",
        "tags",
        "date",
        "dateOrigin",
        "rotation",
        "cloudTrashed",
    ]);
    requireInput(Object.keys(patch).length);
    const next = { ...patch };
    if ("title" in next) text(next.title, 1024);
    if ("description" in next) text(next.description, 16384);
    if ("category" in next) next.category = category(next.category);
    if ("tags" in next) {
        requireInput(Array.isArray(next.tags) && next.tags.length <= 50);
        next.tags = [...new Set(next.tags.map(tag).filter(Boolean))].sort(
            compare,
        );
    }
    if ("dateOrigin" in next)
        requireInput(
            "date" in next &&
                ["manual", "unknown", "recovered"].includes(next.dateOrigin),
        );
    if ("date" in next)
        requireInput(
            instant(next.date) !== zero || next.dateOrigin === "unknown",
        );
    if ("rotation" in next)
        requireInput([0, 90, 180, 270].includes(next.rotation));
    if ("cloudTrashed" in next)
        requireInput(typeof next.cloudTrashed === "boolean");
    return next;
}

export function facets(media, pk) {
    const slots = new Map();
    const prefix = partition(pk, media.cloudTrashed);
    if (media.category)
        slots.set("C", prefix + "#CATEGORY#" + encode(media.category));
    media.tags.forEach((value, i) =>
        slots.set(
            "T" + String(i).padStart(2, "0"),
            prefix + "#TAG#" + encode(value),
        ),
    );
    return slots;
}

export function albumUnion(albums) {
    if (albums === undefined) return undefined;
    compatible(Array.isArray(albums));
    const result = new Map();
    for (const { key, label, copy } of albums) {
        compatible(
            typeof label === "string" &&
                label &&
                key === lower(label) &&
                counter(copy) &&
                BigInt(copy) <= 18446744073709551615n,
        );
        const previous = result.get(key);
        result.set(key, {
            key,
            label:
                previous && compare(previous.label, label) < 0
                    ? previous.label
                    : label,
            copy:
                previous && BigInt(previous.copy) < BigInt(copy)
                    ? previous.copy
                    : copy,
        });
    }
    return [...result.values()].sort((a, b) => compare(a.key, b.key));
}

function unpack(value) {
    if (value.L) return value.L.map(unpack);
    if (value.M)
        return Object.fromEntries(
            Object.entries(value.M).map(([key, v]) => [key, unpack(v)]),
        );
    return value.S ?? value.BOOL ?? Number(value.N);
}

function previews(value) {
    const result = {};
    for (const variant of ["320", "1280"]) {
        const preview = value?.[variant];
        if (!preview) continue;
        const { recipe, status, width, height, sha256 } = preview;
        if (status !== "ready" || recipe !== 1) {
            result[variant] = { status: "error" };
            continue;
        }
        compatible(
            validId(sha256) &&
                [width, height].every(
                    (n) => Number.isInteger(n) && n > 0 && n <= Number(variant),
                ),
        );
        result[variant] = { recipe, status, width, height, sha256 };
    }
    return result;
}

export function decode(row, config) {
    if (!row)
        throw new GalleryError(404, "Media is missing. Refresh the library.");
    let data;
    try {
        data = JSON.parse(row.data?.S);
    } catch {
        throw new GalleryError(409, "Repair the invalid catalog metadata.");
    }
    compatible(data && typeof data === "object");
    const {
        id,
        name,
        title,
        description,
        date,
        size,
        revision,
        rotation = 0,
        category = "",
        tags,
    } = data;
    const kind = row.kind?.S;
    const cloudTrashed = row.cloudTrashed?.BOOL;
    const sequence = row.sequence?.N;
    const dateOrigin = row.dateOrigin?.S;
    const payloadHash = row.payloadHash?.S;
    compatible(
        validId(id) &&
            typeof name === "string" &&
            !/[\\/]/.test(name) &&
            Number.isSafeInteger(size) &&
            size >= 0 &&
            row.PK.S === config.pk &&
            row.SK.S === "MEDIA#" + id &&
            data.key === config.root + "media/" + id &&
            revision &&
            revision === row.revision.S &&
            counter(sequence) &&
            typeof cloudTrashed === "boolean" &&
            ["image", "video"].includes(kind) &&
            ["manual", "unknown", "recovered"].includes(dateOrigin) &&
            (payloadHash === undefined || validId(payloadHash)) &&
            row.browsePK.S === partition(config.pk, cloudTrashed) &&
            row.browseSK.S === instant(date) + "#" + id,
    );
    const editable = {
        title,
        description,
        rotation,
        category,
        tags: tags ?? [],
    };
    compatible(
        JSON.stringify(normalize(editable)) === JSON.stringify(editable),
    );
    return {
        id,
        name,
        date,
        size,
        revision,
        kind,
        sequence,
        cloudTrashed,
        dateOrigin,
        ...dateDetails(row, date, dateOrigin),
        payloadHash,
        ...editable,
        albums: albumUnion(row.albums && unpack(row.albums)),
        thumbnails: previews(row.thumbnails && unpack(row.thumbnails)),
    };
}

export function applyPatch(row, patch, revision, sequence, pk) {
    // Preserve the original number tokens even inside nested future extensions.
    const data = JSON.parse(row.data.S, (_, value, context) =>
        typeof value === "number" ? JSON.rawJSON(context.source) : value,
    );
    const {
        cloudTrashed = row.cloudTrashed.BOOL,
        dateOrigin = "manual",
        ...changes
    } = patch;
    Object.assign(data, changes, { revision });
    const updated = {
        ...row,
        data: { S: JSON.stringify(data) },
        revision: { S: revision },
        sequence: { N: sequence },
        cloudTrashed: { BOOL: cloudTrashed },
        browsePK: { S: partition(pk, cloudTrashed) },
        browseSK: { S: instant(data.date) + "#" + data.id },
        ...(changes.date ? { dateOrigin: { S: dateOrigin } } : {}),
    };
    if (changes.date) delete updated.backupDate;
    return updated;
}
