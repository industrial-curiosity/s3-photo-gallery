const webp = "image/webp";
const unavailable =
    "Reading stopped. Download the full file to this device, then choose it again.";
const processing =
    "The browser could not start file processing. Reload the gallery and retry.";
const failures = {
    read: unavailable,
    permission: "Access denied. Allow file access or choose a saved copy.",
    processing:
        "Could not analyze this file. Choose it again or try another browser.",
};
const unsupported =
    "Unrecognized format. Choose a supported photo or video file.";
const encodingFailed =
    "This browser could not verify the requested WebP preview. Retry on another device.";

export const previewReasons = Object.freeze({
    image: "This phone couldn’t open the photo to make a preview. Try another browser.",
    video: "This phone couldn’t open the video to make a preview. Try another browser.",
    timeout:
        "Waiting for a video frame timed out. Retry previews or try another browser.",
    dimensions:
        "The media did not provide a usable image size. Try another browser.",
    canvas: "This phone couldn’t draw a smaller image. Retry previews on another device.",
    webp: "This browser could not verify the requested WebP preview. Retry on another device.",
    settings:
        "Open Settings → Shared thumbnails, check sizes and qualities, then retry previews.",
    publication: "The preview transfer failed. Reconnect and retry previews.",
});
export function previewFailure(reason) {
    return Object.assign(new Error(previewReasons[reason]), {
        previewReason: reason,
    });
}

async function hash(file, range, signal, onProgress) {
    signal?.throwIfAborted();
    let worker;
    let stop;
    try {
        try {
            worker = new Worker(
                new URL("./phone-worker.mjs", import.meta.url),
                {
                    type: "module",
                },
            );
        } catch {
            throw new Error(processing);
        }
        return await new Promise((resolve, reject) => {
            stop = () => reject(signal.reason);
            signal?.addEventListener("abort", stop);
            worker.onerror = worker.onmessageerror = () =>
                reject(new Error(processing));
            worker.onmessage = ({ data }) => {
                if (data.bytes) onProgress?.(data.bytes);
                else if (data.failure)
                    reject(new Error(failures[data.failure] ?? processing));
                else if (!data.result) reject(new Error(unsupported));
                else resolve(data.result);
            };
            try {
                worker.postMessage({ file, range });
            } catch {
                reject(new Error(processing));
            }
        });
    } finally {
        worker?.terminate();
        if (stop) signal?.removeEventListener("abort", stop);
    }
}

export function inspectFile(file, signal, onProgress) {
    if (!file.size)
        return Promise.reject(
            new Error(
                "Empty file. Choose a copy that contains the photo or video.",
            ),
        );
    return hash(file, false, signal, onProgress);
}

export function hashRange(blob, signal) {
    return hash(blob, true, signal);
}

function fit(source, width, height, edge) {
    if (!width || !height) throw previewFailure("dimensions");
    const scale = Math.min(1, edge / Math.max(width, height));
    const canvas = document.createElement("canvas");
    canvas.width = Math.max(1, Math.round(width * scale));
    canvas.height = Math.max(1, Math.round(height * scale));
    try {
        canvas
            .getContext("2d")
            .drawImage(source, 0, 0, canvas.width, canvas.height);
    } catch {
        throw previewFailure("canvas");
    }
    return canvas;
}

function videoEvent(video, event, signal) {
    return new Promise((resolve, reject) => {
        signal?.throwIfAborted();
        const timer = setTimeout(() => fail({ type: "timeout" }), 15000);
        function cleanup() {
            clearTimeout(timer);
            video.removeEventListener(event, ready);
            video.removeEventListener("error", fail);
            signal?.removeEventListener("abort", fail);
        }
        function ready() {
            cleanup();
            resolve();
        }
        function fail(event) {
            cleanup();
            reject(
                signal?.aborted
                    ? signal.reason
                    : previewFailure(
                          event?.type === "timeout" ? "timeout" : "video",
                      ),
            );
        }
        video.addEventListener(event, ready);
        video.addEventListener("error", fail);
        signal?.addEventListener("abort", fail);
    });
}

async function poster(file, edge, signal) {
    const video = document.createElement("video");
    video.muted = true;
    video.playsInline = true;
    video.preload = "auto";
    const url = URL.createObjectURL(file);
    const frame = () => fit(video, video.videoWidth, video.videoHeight, edge);
    try {
        video.src = url;
        await videoEvent(video, "loadeddata", signal);
        const first = frame();
        if (video.duration <= 1) return first;
        try {
            video.currentTime = 1;
            await videoEvent(video, "seeked", signal);
            return frame();
        } catch {
            signal?.throwIfAborted();
            return first;
        }
    } finally {
        video.removeAttribute("src");
        video.load();
        URL.revokeObjectURL(url);
    }
}

async function resize(file, kind, edge, signal) {
    try {
        if (kind === "video") return await poster(file, edge, signal);
        const image = await createImageBitmap(file, {
            imageOrientation: "from-image",
        });
        try {
            signal?.throwIfAborted();
            return fit(image, image.width, image.height, edge);
        } finally {
            image.close();
        }
    } catch (error) {
        signal?.throwIfAborted();
        throw error.previewReason ? error : previewFailure("image");
    }
}

function verifyFormat(bytes, lossless) {
    const data = new DataView(bytes.buffer);
    const tag = (at) => String.fromCharCode(...bytes.subarray(at, at + 4));
    if (
        tag(0) !== "RIFF" ||
        tag(8) !== "WEBP" ||
        data.getUint32(4, true) + 8 !== bytes.length
    )
        throw new Error(encodingFailed);
    let at = 12;
    while (at + 8 <= bytes.length) {
        const size = data.getUint32(at + 4, true);
        if (at + 8 + size > bytes.length) break;
        if (tag(at) === "VP8L" && bytes[at + 8] === 0x2f) return;
        if (tag(at) === "VP8 " && !lossless) return;
        at += 8 + size + (size % 2);
    }
    throw new Error(encodingFailed);
}

function pixels(canvas) {
    try {
        return canvas
            .getContext("2d")
            .getImageData(0, 0, canvas.width, canvas.height).data;
    } catch {
        throw previewFailure("canvas");
    }
}

async function verifyPreview(canvas, blob, lossless) {
    if (blob?.type !== webp) throw new Error(encodingFailed);
    const bytes = new Uint8Array(await blob.arrayBuffer());
    verifyFormat(bytes, lossless);
    const image = await createImageBitmap(blob);
    const { width, height } = canvas;
    try {
        if (image.width !== width || image.height !== height)
            throw new Error(encodingFailed);
        if (lossless) {
            const decoded = pixels(
                fit(image, width, height, Math.max(width, height)),
            );
            if (!pixels(canvas).every((value, i) => value === decoded[i]))
                throw new Error(encodingFailed);
        }
    } finally {
        image.close();
    }
    const digest = new Uint8Array(await crypto.subtle.digest("SHA-256", bytes));
    const composite = new Uint8Array(
        await crypto.subtle.digest("SHA-256", digest),
    );
    const id = Array.from(digest, (b) => b.toString(16).padStart(2, "0")).join(
        "",
    );
    return {
        blob,
        width,
        height,
        id,
        checksum: btoa(String.fromCharCode(...digest)),
        composite: btoa(String.fromCharCode(...composite)) + "-1",
    };
}

export async function makePreview(file, kind, settings, slot, signal) {
    signal?.throwIfAborted();
    const edge = slot === 320 ? settings.thumbnailSize : settings.previewSize;
    const quality =
        slot === 320 ? settings.thumbnailQuality : settings.previewQuality;
    const minimum = slot === 320 ? 96 : 400;
    if (
        ![320, 1280].includes(slot) ||
        !Number.isInteger(edge) ||
        edge < minimum ||
        edge > slot ||
        !Number.isInteger(quality) ||
        quality < 1 ||
        quality > 100
    )
        throw previewFailure("settings");
    const canvas = await resize(file, kind, edge, signal);
    signal?.throwIfAborted();
    try {
        const blob = await new Promise((resolve) =>
            canvas.toBlob(resolve, webp, quality / 100),
        );
        signal?.throwIfAborted();
        const preview = await verifyPreview(canvas, blob, quality === 100);
        signal?.throwIfAborted();
        return preview;
    } catch (error) {
        signal?.throwIfAborted();
        throw error.previewReason ? error : previewFailure("webp");
    }
}
