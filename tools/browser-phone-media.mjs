import assert from "node:assert/strict";
import { createHash } from "node:crypto";

export async function checkPhoneMedia(page, moduleUrl) {
    const result = await page.evaluate(async (url) => {
        const { inspectFile, hashRange, makePreview } = await import(url);
        const settings = {
            thumbnailSize: 192,
            thumbnailQuality: 60,
            previewSize: 800,
            previewQuality: 100,
        };
        const canvas = globalThis.document.createElement("canvas");
        canvas.width = 1200;
        canvas.height = 600;
        const context = canvas.getContext("2d");
        context.fillStyle = "red";
        context.fillRect(0, 0, 600, 600);
        context.fillStyle = "blue";
        context.fillRect(600, 0, 600, 600);
        const jpeg = await new Promise((resolve) =>
            canvas.toBlob(resolve, "image/jpeg"),
        );
        // Camera EXIF orientation 6 rotates the landscape JPEG clockwise.
        const orientation = new Uint8Array([
            255, 225, 0, 34, 69, 120, 105, 102, 0, 0, 73, 73, 42, 0, 8, 0, 0, 0,
            1, 0, 18, 1, 3, 0, 1, 0, 0, 0, 6, 0, 0, 0, 0, 0, 0, 0,
        ]);
        const photo = new Blob([jpeg.slice(0, 2), orientation, jpeg.slice(2)], {
            type: "image/jpeg",
        });
        const progress = [];
        const scan = await inspectFile(photo, undefined, (bytes) =>
            progress.push(bytes),
        );
        const range = await hashRange(photo);
        const grid = await makePreview(photo, scan.kind, settings, 320);
        const viewer = await makePreview(photo, scan.kind, settings, 1280);
        const pixels = await globalThis.createImageBitmap(viewer.blob);
        context.drawImage(pixels, 0, 0);
        const top = context.getImageData(100, 100, 1, 1).data[0];
        const bottom = context.getImageData(100, 500, 1, 1).data[2];
        pixels.close();
        const reason = async (promise) =>
            promise.then(
                () => "unexpected success",
                (error) => error.message,
            );
        const heic = new Blob([new Uint8Array([0, 0, 0, 16]), "ftypheic0000"]);
        const unsupported = await inspectFile(heic);
        const decode = await reason(
            makePreview(heic, unsupported.kind, settings, 320),
        );
        const stage = async (promise) =>
            promise.then(
                () => "unexpected success",
                (error) => error.previewReason ?? error.name,
            );
        const stages = [];
        stages.push(
            await stage(
                makePreview(
                    photo,
                    "photo",
                    { ...settings, thumbnailSize: 1 },
                    320,
                ),
            ),
        );
        const getContext = globalThis.HTMLCanvasElement.prototype.getContext;
        try {
            globalThis.HTMLCanvasElement.prototype.getContext = () => null;
            stages.push(
                await stage(makePreview(photo, "photo", settings, 320)),
            );
        } finally {
            globalThis.HTMLCanvasElement.prototype.getContext = getContext;
        }
        const createElement = globalThis.document.createElement.bind(
            globalThis.document,
        );
        const timeout = globalThis.setTimeout;
        for (const mode of ["error", "timeout", "dimensions", "abort"]) {
            const abort = new AbortController();
            try {
                globalThis.document.createElement = (tag) => {
                    if (tag !== "video") return createElement(tag);
                    const video = new EventTarget();
                    Object.assign(video, {
                        videoWidth: 0,
                        videoHeight: 0,
                        removeAttribute() {},
                        load() {},
                    });
                    Object.defineProperty(video, "src", {
                        set() {
                            queueMicrotask(() => {
                                if (mode === "abort") abort.abort();
                                else if (mode !== "timeout")
                                    video.dispatchEvent(
                                        new Event(
                                            mode === "dimensions"
                                                ? "loadeddata"
                                                : "error",
                                        ),
                                    );
                            });
                        },
                    });
                    return video;
                };
                globalThis.setTimeout = (callback, ms) =>
                    timeout(callback, ms === 15000 ? 0 : ms);
                stages.push(
                    await stage(
                        makePreview(
                            photo,
                            "video",
                            settings,
                            320,
                            abort.signal,
                        ),
                    ),
                );
            } finally {
                globalThis.document.createElement = createElement;
                globalThis.setTimeout = timeout;
            }
        }
        const original = canvas.toBlob;
        canvas.width = viewer.width;
        canvas.height = viewer.height;
        const wrongPixels = await new Promise((resolve) =>
            canvas.toBlob(resolve, "image/webp", 1),
        );
        const errors = [];
        try {
            for (const [substitute, slot] of [
                [null, 1280],
                [jpeg, 1280],
                [new Blob([jpeg], { type: "image/webp" }), 1280],
                [grid.blob, 1280],
                [viewer.blob, 320],
                [wrongPixels, 1280],
            ]) {
                globalThis.HTMLCanvasElement.prototype.toBlob = (done) =>
                    done(substitute);
                errors.push(
                    await reason(makePreview(photo, "photo", settings, slot)),
                );
            }
        } finally {
            globalThis.HTMLCanvasElement.prototype.toBlob = original;
        }
        canvas.width = 80;
        canvas.height = 40;
        const stream = canvas.captureStream(15);
        const recorder = new globalThis.MediaRecorder(stream, {
            mimeType: "video/webm;codecs=vp8",
        });
        const video = await new Promise((resolve, reject) => {
            recorder.ondataavailable = (e) => resolve(e.data);
            recorder.onerror = reject;
            recorder.start();
            context.fillStyle = "orange";
            context.fillRect(0, 0, 80, 40);
            setTimeout(() => recorder.stop(), 250);
        });
        stream.getTracks().forEach((track) => track.stop());
        const movie = await inspectFile(video);
        const poster = await makePreview(video, movie.kind, settings, 320);
        const sizes = [grid, viewer, poster].map((slot) => [
            slot.width,
            slot.height,
            slot.blob.type,
        ]);
        const bytes = async (blob) =>
            Array.from(new Uint8Array(await blob.arrayBuffer()));
        const controller = new AbortController();
        const cancelled = inspectFile(photo, controller.signal).catch(
            (error) => error.name,
        );
        controller.abort();
        return {
            stages,
            scan,
            range,
            progress,
            sizes,
            top,
            bottom,
            decode,
            errors,
            photo: await bytes(photo),
            preview: await bytes(viewer.blob),
            id: viewer.id,
            checksum: viewer.checksum,
            composite: viewer.composite,
            kind: movie.kind,
            cancelled: await cancelled,
        };
    }, moduleUrl);
    const digest = (bytes) =>
        createHash("sha256").update(Buffer.from(bytes)).digest();
    assert.deepEqual(result.stages, [
        "settings",
        "canvas",
        "video",
        "timeout",
        "dimensions",
        "AbortError",
    ]);
    const photo = digest(result.photo);
    assert.equal(result.scan.id, photo.toString("hex"));
    assert.equal(
        result.scan.composite,
        digest(photo).toString("base64") + "-1",
    );
    assert.equal(result.range, photo.toString("base64"));
    assert.deepEqual(result.progress, [result.photo.length]);
    assert.equal(result.kind, "video");
    assert.deepEqual(result.sizes, [
        [96, 192, "image/webp"],
        [400, 800, "image/webp"],
        [80, 40, "image/webp"],
    ]);
    assert.ok(result.top > 240 && result.bottom > 240);
    assert.equal(result.id, digest(result.preview).toString("hex"));
    assert.equal(result.checksum, digest(result.preview).toString("base64"));
    assert.equal(
        result.composite,
        digest(digest(result.preview)).toString("base64") + "-1",
    );
    assert.match(result.decode, /open the photo/);
    for (const error of result.errors) assert.match(error, /WebP/);
    assert.equal(result.cancelled, "AbortError");
}
