import { sha256 } from "js-sha256";
import { partSize } from "../phone-parts.mjs";
import { metadata } from "./metadata.mjs";

const sliceSize = 1024 * 1024;
const checksum = (bytes) => btoa(String.fromCharCode(...bytes));

export async function inspect(file, progress, range = false) {
    const { size } = file;
    const step = range ? size : partSize(size);
    const whole = sha256.create();
    const manifest = sha256.create();
    const parts = [];
    let media;
    for (let start = 0; start < size; start += step) {
        const end = Math.min(size, start + step);
        const part = step === size ? whole : sha256.create();
        for (let offset = start; offset < end; offset += sliceSize) {
            const next = Math.min(offset + sliceSize, end);
            let bytes;
            try {
                bytes = new Uint8Array(
                    await file.slice(offset, next).arrayBuffer(),
                );
                if (bytes.length !== next - offset)
                    throw new Error("Incomplete file");
            } catch (cause) {
                throw new FileReadError(cause.message, { cause });
            }
            if (!range && !offset) {
                media = await metadata(bytes, file);
                if (!media) return null;
            }
            whole.update(bytes);
            if (part !== whole) part.update(bytes);
            progress?.(next);
        }
        const digest = part.array();
        manifest.update(digest);
        parts.push({ size: end - start, checksum: checksum(digest) });
    }
    if (range) return checksum(whole.array());
    const composite = checksum(manifest.array()) + "-" + parts.length;
    return media ? { ...media, size, id: whole.hex(), parts, composite } : null;
}

export class FileReadError extends Error {}
