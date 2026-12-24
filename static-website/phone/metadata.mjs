import { validDay } from "../manager-view.mjs";

const unknown = {
    date: "0001-01-01T00:00:00.000000000Z",
    offsetUnknown: false,
};
const capture = "capture";
const embedded = "embedded";
const ascii = (bytes, at, length) =>
    String.fromCharCode(...bytes.subarray(at, at + length));
const view = (bytes) =>
    new DataView(bytes.buffer, bytes.byteOffset, bytes.length);

// Index unzoned wall clocks deterministically while preserving their uncertainty.
// Validate at second precision so parsing cannot round away the original fraction.
function timestamp(clock, offset, dateSource) {
    const match =
        /^(\d{4}-\d\d-\d\d)T(?:[01]\d|2[0-3]):[0-5]\d:[0-5]\d(?:\.(\d{1,9}))?$/.exec(
            clock,
        );
    if (!match || !validDay(match[1])) return;
    const offsetUnknown = !/^(?:Z|[+-](?:[01]\d|2[0-3]):[0-5]\d)$/.test(offset);
    const zone = offsetUnknown ? "Z" : offset;
    const utc = new Date(clock.slice(0, 19) + zone).toISOString();
    if (utc.length !== 24 || utc < "0001") return;
    if (utc === "0001-01-01T00:00:00.000Z" && !/[1-9]/.test(match[2] ?? ""))
        return;
    return { date: clock + zone, dateSource, offsetUnknown };
}

function instant(milliseconds, dateSource) {
    if (!Number.isSafeInteger(milliseconds) || !milliseconds) return;
    const date = new Date(milliseconds);
    if (!Number.isFinite(date.getTime())) return;
    const clock = date
        .toISOString()
        .slice(0, dateSource === embedded ? 19 : -1);
    return timestamp(clock, "Z", dateSource);
}

function filenameDate(name) {
    // IMG_20240506_070809, PXL_20240506_070809123, 20240506_070809,
    // and separated camera dates. Reject partial dates and extra numbers.
    const match =
        /^(?:(?:IMG|VID|PXL|Screenshot)[_-])?(\d{4})(-?)(\d\d)\2(\d\d)[_ T-](\d\d)([.-]?)(\d\d)\6(\d\d)(?:[._]?(\d{3}))?(?:\.[a-z0-9]+)?$/i.exec(
            name,
        );
    if (!match) return;
    const [, year, , month, day, hour, , minute, second, millis] = match;
    const clock =
        [year, month, day].join("-") + "T" + [hour, minute, second].join(":");
    return timestamp(
        clock + (millis ? "." + millis : ""),
        undefined,
        "filename",
    );
}

function exif(bytes) {
    if (ascii(bytes, 0, 6) === "Exif\0\0") bytes = bytes.subarray(6);
    const order = ascii(bytes, 0, 2);
    if (bytes.length < 8 || !["II", "MM"].includes(order)) return;
    const data = view(bytes);
    const short = (at) => data.getUint16(at, order === "II");
    const long = (at) => data.getUint32(at, order === "II");
    if (short(2) !== 42) return;
    function field(directory, tag) {
        if (directory < 8 || directory + 2 > bytes.length) return;
        const count = short(directory);
        let at = directory + 2;
        if (at + count * 12 > bytes.length) return;
        for (let i = 0; i < count; i++, at += 12) {
            if (short(at) !== tag) continue;
            const type = short(at + 2);
            const size = long(at + 4);
            if (tag === 0x8769)
                return type === 4 && size === 1 ? long(at + 8) : undefined;
            const start = size <= 4 ? at + 8 : long(at + 8);
            if (
                type === 2 &&
                size &&
                size <= 20 &&
                bytes[start + size - 1] === 0
            )
                return ascii(bytes, start, size - 1);
        }
    }
    const primary = long(4);
    const directory = field(primary, 0x8769) ?? 0;
    function read(date, offsetTag, fractionTag, source) {
        if (!/^\d{4}:\d\d:\d\d \d\d:\d\d:\d\d$/.test(date)) return;
        const time =
            date.slice(0, 10).replaceAll(":", "-") + "T" + date.slice(11);
        const fraction = field(directory, fractionTag)?.trimEnd();
        return timestamp(
            time + (/^\d{1,9}$/.test(fraction) ? "." + fraction : ""),
            field(directory, offsetTag),
            source,
        );
    }
    // OffsetTime and SubSecTime are specific to their corresponding EXIF date.
    return (
        read(field(directory, 0x9003), 0x9011, 0x9291, capture) ??
        read(field(directory, 0x9004), 0x9012, 0x9292, embedded) ??
        read(field(primary, 0x0132), 0x9010, 0x9290, embedded)
    );
}

function jpegDate(bytes) {
    const data = view(bytes);
    let at = 2;
    while (at + 4 <= bytes.length && bytes[at] === 255) {
        const tag = bytes[at + 1];
        if (tag === 0xda || tag === 0xd9) break;
        const length = data.getUint16(at + 2);
        const end = at + 2 + length;
        if (length < 2 || end > bytes.length) break;
        if (tag === 0xe1 && ascii(bytes, at + 4, 6) === "Exif\0\0")
            return exif(bytes.subarray(at + 4, end));
        at = end;
    }
}

function chunkDate(bytes, webp) {
    const data = view(bytes);
    let at = webp ? 12 : 8;
    while (at + 8 <= bytes.length) {
        const type = ascii(bytes, at + (webp ? 0 : 4), 4);
        const length = data.getUint32(at + (webp ? 4 : 0), webp);
        const end = at + 8 + length;
        if (end > bytes.length) break;
        if (type === (webp ? "EXIF" : "eXIf"))
            return exif(bytes.subarray(at + 8, end));
        at = end + (webp ? length % 2 : 4);
    }
}

function* atoms(bytes, offset = 0) {
    const data = view(bytes);
    while (offset + 8 <= bytes.length) {
        const length = data.getUint32(offset);
        if (length < 8 || offset + length > bytes.length) break;
        yield {
            type: ascii(bytes, offset + 4, 4),
            index: data.getUint32(offset + 4),
            payload: bytes.subarray(offset + 8, offset + length),
        };
        offset += length;
    }
}

function atom(bytes, type, offset = 0) {
    if (bytes)
        for (const item of atoms(bytes, offset))
            if (item.type === type) return item.payload;
}

// Read one self-contained Exif item. External references and fragmented or
// ambiguous metadata cannot establish a reliable capture time.
async function heifDate(bytes, file) {
    const meta = atom(bytes, "meta");
    const info = atom(meta, "iinf", 4);
    const locations = atom(meta, "iloc", 4);
    if (!info || !locations || locations.length < 8 || locations[0] > 2) return;
    let id;
    for (const { type, payload } of atoms(info, info[0] ? 8 : 6)) {
        if (type !== "infe" || ![2, 3].includes(payload[0])) continue;
        const wide = payload[0] === 3;
        if (ascii(payload, wide ? 10 : 8, 4) !== "Exif") continue;
        if (id !== undefined) return;
        id = wide ? view(payload).getUint32(4) : view(payload).getUint16(4);
    }
    if (id === undefined) return;
    const version = locations[0];
    const offsetSize = locations[4] >> 4;
    const lengthSize = locations[4] & 15;
    const baseSize = locations[5] >> 4;
    const indexSize = version ? locations[5] & 15 : 0;
    const idSize = version === 2 ? 4 : 2;
    let at = 6;
    function read(size) {
        let value = 0;
        for (let i = 0; i < size; i++) value = value * 256 + locations[at++];
        return value;
    }
    const count = read(idSize);
    for (let i = 0; i < count && at < locations.length; i++) {
        const item = read(idSize);
        const method = version ? read(2) : 0;
        const external = read(2);
        const base = read(baseSize);
        const extents = read(2);
        if (item !== id) {
            at += extents * (indexSize + offsetSize + lengthSize);
            continue;
        }
        if (method || external || extents !== 1) return;
        at += indexSize;
        const start = base + read(offsetSize);
        const length = read(lengthSize);
        const end = start + length;
        if (
            !Number.isSafeInteger(end) ||
            length < 4 ||
            length > bytes.length ||
            end > (file?.size ?? bytes.length)
        )
            return;
        const data =
            end <= bytes.length
                ? bytes.subarray(start, end)
                : new Uint8Array(await file.slice(start, end).arrayBuffer());
        if (data.length !== length) return;
        return exif(data.subarray(4 + view(data).getUint32(0)));
    }
}

// Apple stores the original local time in a numbered metadata field.
function movieCapture(meta) {
    if (!meta) return;
    const offset = ascii(meta, 4, 4) === "hdlr" ? 0 : 4;
    const keys = atom(meta, "keys", offset);
    const list = atom(meta, "ilst", offset);
    if (!keys || !list) return;
    let index = 0;
    for (const key of atoms(keys, 8)) {
        index++;
        if (
            key.type !== "mdta" ||
            key.payload.length !== 32 ||
            ascii(key.payload, 0, 32) !== "com.apple.quicktime.creationdate"
        )
            continue;
        for (const item of atoms(list)) {
            if (item.index !== index) continue;
            const data = atom(item.payload, "data");
            if (!data || data.length > 48) continue;
            const text = ascii(data, 8, data.length - 8);
            const match = /^(.{19}(?:\.\d+)?)(Z|[+-][\d:]*)?$/.exec(text);
            if (!match) continue;
            const zone = match[2]?.replace(/^([+-]\d\d)(\d\d)$/, "$1:$2");
            const date = timestamp(match[1], zone, capture);
            if (date) return date;
        }
        break;
    }
}

function movieDate(movie) {
    const direct = movieCapture(atom(movie, "meta"));
    if (direct && !direct.offsetUnknown) return direct;
    const nested = movieCapture(atom(atom(movie, "udta"), "meta"));
    if (nested || direct) return nested ?? direct;

    // mvhd creation counts UTC seconds since 1904. The following modification
    // field describes edits and must never be substituted for creation.
    const header = atom(movie, "mvhd");
    if (!header || header[0] > 1 || header.length < (header[0] ? 12 : 8))
        return;
    const data = view(header);
    const seconds = header[0]
        ? Number(data.getBigUint64(4))
        : data.getUint32(4);
    if (!seconds || (!header[0] && seconds === 0xffffffff)) return;
    return instant(Date.UTC(1904, 0, 1) + seconds * 1000, embedded);
}

// Skip media payloads by box size, including extended sizes on large videos.
// Bound random reads and metadata memory even when the movie box is last.
async function movieHeader(bytes, file) {
    const size = file?.size ?? bytes.length;
    let at = 0;
    for (let boxes = 0; boxes < 32 && at + 8 <= size; boxes++) {
        const header =
            at + 16 <= bytes.length || size === bytes.length
                ? bytes.subarray(at, at + 16)
                : new Uint8Array(await file.slice(at, at + 16).arrayBuffer());
        if (header.length < 8) break;
        const data = view(header);
        const wide = data.getUint32(0) === 1;
        if (wide && header.length < 16) break;
        const length = wide ? Number(data.getBigUint64(8)) : data.getUint32(0);
        const start = at + (wide ? 16 : 8);
        const end = at + length;
        if (end < start || end > size) break;
        if (ascii(header, 4, 4) === "moov") {
            const movie =
                end <= bytes.length
                    ? bytes.subarray(start, end)
                    : new Uint8Array(
                          await file
                              .slice(start, Math.min(start + bytes.length, end))
                              .arrayBuffer(),
                      );
            return movieDate(movie);
        }
        at = end;
    }
}

export async function metadata(bytes, file) {
    function resolve(kind, date) {
        const evidence =
            date ??
            filenameDate(file?.name) ??
            instant(file?.lastModified, "modified") ??
            unknown;
        return { kind, ...evidence };
    }
    const signature = ascii(bytes, 0, 4);
    if (signature.startsWith("\xff\xd8\xff"))
        return resolve("photo", jpegDate(bytes));
    if (ascii(bytes, 0, 8) === "\x89PNG\r\n\x1a\n")
        return resolve("photo", chunkDate(bytes, false));
    if (signature === "RIFF" && ascii(bytes, 8, 4) === "WEBP")
        return resolve("photo", chunkDate(bytes, true));
    if (
        signature === "\x1aE\xdf\xa3" &&
        ascii(bytes, 4, 256).includes("\x42\x82\x84webm")
    )
        return resolve("video");
    if (ascii(bytes, 4, 4) !== "ftyp" || bytes.length < 16) return;
    const brand = ascii(bytes, 8, 4);
    if (/^(?:hei[csfx]|hev[cxs]|mif1|msf1|avif|avis)$/.test(brand))
        return resolve("photo", await heifDate(bytes, file));
    if (/^(?:qt  |iso[m2-9]|mp4[12]|M4V |avc1|3gp[456]|dash|MSNV)$/.test(brand))
        return resolve("video", await movieHeader(bytes, file));
}
