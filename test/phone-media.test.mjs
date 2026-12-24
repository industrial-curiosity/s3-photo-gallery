import { test } from "node:test";
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { inspect } from "../static-website/phone/hash.mjs";
import { partSize } from "../static-website/phone-parts.mjs";
import { metadata } from "../static-website/phone/metadata.mjs";

const MiB = 1024 ** 2;
const unknown = "0001-01-01T00:00:00.000000000Z";
const hash = (bytes) => createHash("sha256").update(bytes);
const jpeg = Buffer.from("ffd8ffe0", "hex");
const modified = Date.UTC(2026, 11, 20, 3, 4, 5, 60);

test("hashes the same bounded slices into ordered part, composite and whole-file checksums", async () => {
    const size = 100 * MiB + 19;
    const whole = createHash("sha256");
    const composite = createHash("sha256");
    const parts = [];
    let part = createHash("sha256");
    let read = 0;
    const result = await inspect(
        {
            size,
            slice(start, end) {
                assert.equal(start, read);
                assert.ok(end - start <= MiB);
                const bytes = Buffer.alloc(end - start, start / MiB);
                if (!start) jpeg.copy(bytes);
                whole.update(bytes);
                part.update(bytes);
                read = end;
                if (end % (16 * MiB) === 0 || end === size) {
                    const digest = part.digest();
                    parts.push({
                        checksum: digest.toString("base64"),
                        size: end - parts.length * 16 * MiB,
                    });
                    composite.update(digest);
                    part = createHash("sha256");
                }
                return new Blob([bytes]);
            },
        },
        (bytes) => assert.equal(bytes, read),
    );
    assert.equal(read, size);
    assert.deepEqual(result, {
        size,
        parts,
        id: whole.digest("hex"),
        composite: composite.digest("base64") + "-7",
        kind: "photo",
        date: unknown,
        offsetUnknown: false,
    });
    assert.equal(partSize(100 * MiB - 1), 100 * MiB - 1);
    assert.equal(partSize(100 * MiB), 16 * MiB);
    assert.equal(partSize(10000 * 16 * MiB + 1), 16 * MiB + 1);
});

test("reselection hashes bytes independently of the filename and rejects unavailable or unrelated input", async () => {
    const original = new File([jpeg], "first.png", { lastModified: modified });
    const match = await inspect(original);
    const renamed = new File([jpeg], "second.mp4", { lastModified: modified });
    assert.deepEqual(await inspect(renamed), match);
    assert.equal(match.id, hash(jpeg).digest("hex"));
    assert.equal(
        match.composite,
        hash(hash(jpeg).digest()).digest("base64") + "-1",
    );
    assert.notEqual(
        (await inspect(new File([jpeg.subarray(0, 3), "Z"], original.name))).id,
        match.id,
    );
    assert.equal(
        await inspect(original.slice(1, 3), null, true),
        hash(jpeg.subarray(1, 3)).digest("base64"),
    );
    assert.equal(
        await inspect(new File(["text"], "photo.jpg", { type: "image/jpeg" })),
        null,
    );
    assert.equal(await inspect(new Blob()), null);
    await assert.rejects(
        inspect({
            size: 1,
            slice() {
                throw new Error("offline");
            },
        }),
        /offline/,
    );
    await assert.rejects(
        inspect({ size: 1, slice: () => new Blob() }),
        /Incomplete/,
    );
});

function exif(date, offset) {
    const tiff = Buffer.alloc(95);
    Buffer.from(
        "49492a0008000000010069870400010000001a00000000000000" +
            "0300039002001400000044000000119002000700000058000000919202000400000031303000",
        "hex",
    ).copy(tiff);
    tiff.write(date, 68);
    tiff.write(offset, 88);
    return tiff;
}

function atom(type, ...parts) {
    const bytes = Buffer.concat([Buffer.alloc(4), Buffer.from(type), ...parts]);
    bytes.writeUInt32BE(bytes.length);
    return bytes;
}

test("reads embedded original day, offset and fractional zeros across EXIF containers, never the device clock", async () => {
    for (const [day, offset, date] of [
        ["2024:01:01", "+02:00", "2024-01-01T00:01:02.100+02:00"],
        ["2024:02:30", "+02:00", unknown],
        ["2024:01:01", "", "2024-01-01T00:01:02.100Z"],
        ["2024:01:01", "+25:00", "2024-01-01T00:01:02.100Z"],
    ]) {
        const tiff = exif(day + " 00:01:02", offset);
        const webp = Buffer.concat([
            Buffer.from("RIFF....WEBPEXIF"),
            Buffer.from([95, 0, 0, 0]),
            tiff,
        ]);
        const png = Buffer.concat([
            Buffer.from("89504e470d0a1a0a0000005f", "hex"),
            Buffer.from("eXIf"),
            tiff,
        ]);
        const photo = Buffer.concat([
            Buffer.from("ffd8ffe10067457869660000", "hex"),
            tiff,
        ]);
        for (const bytes of [photo, png, webp]) {
            const expected = { kind: "photo", date, offsetUnknown: false };
            if (date !== unknown) {
                expected.dateSource = "capture";
                expected.offsetUnknown = date.endsWith("Z");
            }
            assert.deepEqual(await metadata(bytes), expected);
        }
        if (day === "2024:01:01" && offset === "+02:00") {
            tiff.write("bad", 60);
            assert.equal(
                (await metadata(Buffer.concat([photo.subarray(0, 12), tiff])))
                    .date,
                "2024-01-01T00:01:02+02:00",
            );
        }
        tiff.writeUInt32LE(0xffffffff, 36);
        assert.equal(
            (await metadata(Buffer.concat([photo.subarray(0, 12), tiff]))).date,
            unknown,
        );
    }
});

const ftyp = (brand) => atom("ftyp", Buffer.from(brand), Buffer.alloc(4));

test("uses general EXIF only after capture time and never borrows an offset from another field", async () => {
    const tiff = Buffer.concat([
        exif("2024:02:29 03:04:05", "+11:00"),
        Buffer.from(
            "020069870400010000001a00000032010200140000007d00000000000000",
            "hex",
        ),
        Buffer.from("2024:03:01 07:08:09\0"),
    ]);
    tiff.writeUInt32LE(95, 4);
    // OffsetTime belongs to the general date, not DateTimeOriginal.
    tiff.writeUInt16LE(0x9010, 40);
    const photo = () =>
        Buffer.concat([Buffer.from("ffd8ffe10099457869660000", "hex"), tiff]);
    const file = { name: "IMG_20240501_120000.jpg", lastModified: modified };
    assert.deepEqual(await metadata(photo(), file), {
        kind: "photo",
        date: "2024-02-29T03:04:05.100Z",
        dateSource: "capture",
        offsetUnknown: true,
    });
    tiff.write("2024:02:30", 68);
    assert.deepEqual(await metadata(photo(), file), {
        kind: "photo",
        date: "2024-03-01T07:08:09+11:00",
        dateSource: "embedded",
        offsetUnknown: false,
    });
    tiff.write("2024:03:01 24:00:00", 125);
    assert.equal((await metadata(photo(), file)).dateSource, "filename");
});

function creationDate(text) {
    const keys = atom(
        "keys",
        Buffer.alloc(8),
        atom("mdta", Buffer.from("com.apple.quicktime.creationdate")),
    );
    const data = atom("data", Buffer.alloc(8), Buffer.from(text));
    const list = atom("ilst", atom("\0\0\0\x01", data));
    return atom("meta", Buffer.alloc(4), keys, list);
}

test("distinguishes HEIF, WebM, MP4 and MOV and reads original QuickTime metadata after movie data", async () => {
    for (const brand of ["heic", "mif1"])
        assert.deepEqual(await metadata(ftyp(brand)), {
            kind: "photo",
            date: unknown,
            offsetUnknown: false,
        });
    assert.equal(await metadata(ftyp("M4A ")), undefined);
    const webm = Buffer.from("1a45dfa3874282847765626d", "hex");
    assert.deepEqual(await metadata(webm), {
        kind: "video",
        date: unknown,
        offsetUnknown: false,
    });
    for (const brand of ["qt  ", "isom", "mp42"]) {
        const file = new Blob([
            ftyp(brand),
            atom("mdat", Buffer.alloc(MiB)),
            atom("moov", creationDate("2025-06-07T23:45:00-0530")),
        ]);
        const result = await inspect(file);
        assert.equal(result.kind, "video");
        assert.equal(result.date, "2025-06-07T23:45:00-05:30");
        assert.equal(result.dateSource, "capture");
        assert.equal(result.offsetUnknown, false);
    }
});

function movieHeader(version, seconds) {
    const header = Buffer.alloc(version ? 112 : 100);
    header[0] = version;
    if (version) header.writeBigUInt64BE(BigInt(seconds), 4);
    else header.writeUInt32BE(seconds, 4);
    return atom("mvhd", header);
}

test("prefers zoned QuickTime capture over local capture, then version 0 or 1 movie creation, then filename", async () => {
    const file = { name: "VID_20200229_123456.mp4", lastModified: modified };
    for (const [version, brand, year] of [
        [0, "mp42", 2023],
        [1, "qt  ", 2045],
    ]) {
        const seconds =
            (Date.UTC(year, 0, 2, 3, 4, 5) - Date.UTC(1904, 0, 1)) / 1000;
        const resolve = (...parts) =>
            metadata(
                Buffer.concat([ftyp(brand), atom("moov", ...parts)]),
                file,
            );
        const header = movieHeader(version, seconds);
        const local = creationDate("2024-12-31T23:59:59.120");
        const zoned = creationDate("2025-01-01T00:00:00.123456780+0230");
        assert.deepEqual(await resolve(header, local, atom("udta", zoned)), {
            kind: "video",
            date: "2025-01-01T00:00:00.123456780+02:30",
            dateSource: "capture",
            offsetUnknown: false,
        });
        assert.deepEqual(await resolve(header, local), {
            kind: "video",
            date: "2024-12-31T23:59:59.120Z",
            dateSource: "capture",
            offsetUnknown: true,
        });
        for (const value of [
            "2024-02-31T10:00:00Z",
            "2024-01-01T00:00:00.1234567890Z",
            "0001-01-01T01:00:00.000+01:00",
            "2024-01-01T25:00:00Z",
        ]) {
            assert.deepEqual(await resolve(header, creationDate(value)), {
                kind: "video",
                date: year + "-01-02T03:04:05Z",
                dateSource: "embedded",
                offsetUnknown: false,
            });
        }
        for (const invalid of [
            movieHeader(version, 0),
            movieHeader(version, version ? 0xffffffffffffffffn : 0xffffffff),
            atom("mvhd", Buffer.from([version, 0, 0, 0, 1])),
            movieHeader(2, seconds),
        ]) {
            assert.deepEqual(await resolve(invalid), {
                kind: "video",
                date: "2020-02-29T12:34:56Z",
                dateSource: "filename",
                offsetUnknown: true,
            });
        }
    }
});

test("camera names supply a complete wall clock even without a usable preview", async () => {
    for (const [name, fraction] of [
        ["IMG_20240229_040506.JPG", ""],
        ["PXL_20240229_040506120.jpg", ".120"],
        ["20240229_040506.heic", ""],
        ["Screenshot_2024-02-29-04-05-06.png", ""],
    ]) {
        const file = new File([ftyp("heic")], name, { lastModified: modified });
        const result = await inspect(file);
        assert.equal(result.date, "2024-02-29T04:05:06" + fraction + "Z");
        assert.equal(result.dateSource, "filename");
        assert.equal(result.offsetUnknown, true);
    }
});

test("uses picker milliseconds only as a last resort and leaves invalid timestamps unresolved", async () => {
    for (const name of [
        "IMG_20240230_000000.jpg",
        "VID_20240101_120060.mov",
        "20240101.jpg",
        "IMG_1234.jpg",
        "IMG_20240101_120000_20240202_130000.jpg",
        "invoice_20240101_120000.jpg",
    ]) {
        assert.deepEqual(
            await metadata(jpeg, { name, lastModified: modified }),
            {
                kind: "photo",
                date: "2026-12-20T03:04:05.060Z",
                dateSource: "modified",
                offsetUnknown: false,
            },
        );
    }
    for (const lastModified of [
        undefined,
        null,
        0,
        NaN,
        Infinity,
        1e16,
        Date.parse(unknown),
    ]) {
        assert.deepEqual(await metadata(jpeg, { lastModified }), {
            kind: "photo",
            date: unknown,
            offsetUnknown: false,
        });
    }
});

test("reads a self-contained HEIC Exif item beyond the header and refuses external references", async () => {
    const header = atom("ftyp", Buffer.from("heic0000"));
    const info = atom(
        "iinf",
        Buffer.from([0, 0, 0, 0, 0, 1]),
        atom(
            "infe",
            Buffer.from([2, 0, 0, 0, 0, 7, 0, 0]),
            Buffer.from("Exif\0"),
        ),
    );
    for (const [external, offset] of [
        [0, "+01:00"],
        [0, ""],
        [1, "+01:00"],
    ]) {
        const tiff = exif("2025:01:01 00:00:00", offset);
        const payload = atom("mdat", Buffer.alloc(MiB), Buffer.alloc(4), tiff);
        const location = Buffer.from([
            0,
            0,
            0,
            0,
            68,
            0,
            0,
            1,
            0,
            7,
            0,
            external,
            0,
            1,
            0,
            0,
            0,
            0,
            0,
            0,
            0,
            99,
        ]);
        const meta = () =>
            atom("meta", Buffer.alloc(4), info, atom("iloc", location));
        location.writeUInt32BE(header.length + meta().length + 8 + MiB, 14);
        const file = new File([header, meta(), payload], "IMG_1234.heic", {
            lastModified: modified,
        });
        const result = await inspect(file);
        assert.equal(
            result.date,
            external
                ? "2026-12-20T03:04:05.060Z"
                : "2025-01-01T00:00:00.100" + (offset || "Z"),
        );
        assert.equal(result.dateSource, external ? "modified" : "capture");
        assert.equal(result.offsetUnknown, !offset);
    }
});

test("worker reports the failure stage without exposing a private path", async (t) => {
    const messages = [];
    const prior = globalThis.self;
    globalThis.self = { postMessage: (message) => messages.push(message) };
    t.after(() => {
        if (prior === undefined) delete globalThis.self;
        else globalThis.self = prior;
    });
    await import("../static-website/phone-worker.mjs");
    for (const [name, failure] of [
        ["NotReadableError", "read"],
        ["NotAllowedError", "permission"],
        ["TypeError", "processing"],
    ]) {
        const fail = () => {
            throw new DOMException("/private/gallery/photo.jpg", name);
        };
        const file =
            name === "TypeError"
                ? {
                      get size() {
                          return fail();
                      },
                  }
                : { size: 1, slice: fail };
        await globalThis.self.onmessage({ data: { file } });
        assert.deepEqual(messages.pop(), { failure });
    }
});
