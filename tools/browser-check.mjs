import { checkSharedMedia } from "./browser-shared-media.mjs";
import { checkBackup } from "./browser-backup.mjs";
import { checkPhoneMedia } from "./browser-phone-media.mjs";
import { chromium } from "playwright";
import { readFileSync, existsSync } from "node:fs";
import { createServer } from "node:http";
import { createHash } from "node:crypto";
import assert from "node:assert/strict";
import { extname } from "node:path";
import "./build-gallery.mjs";
const supportedFilters = new Set(["--zoom-only", "--phone-only", "--gallery-mobile-only"]);
for (const argument of process.argv.slice(2)) {
    if (!supportedFilters.has(argument)) throw Error("Unsupported browser filter: " + argument);
}
const galleryMobileOnly = process.argv.includes("--gallery-mobile-only");
const types = {
    ".html": "text/html",
    ".js": "text/javascript",
    ".mjs": "text/javascript",
    ".css": "text/css",
    ".png": "image/png",
    ".svg": "image/svg+xml",
    ".json": "application/json",
    ".webmanifest": "application/manifest+json",
};
const { tag } = JSON.parse(readFileSync(".gallery-build/release/release.json"));
const previous = "250101.0000-000000000000";
let hostedMode = true;
let servedTag = previous;
let failWorker = false;
let failures = 0;
let missingAsset;
let sharedPosts = 0;
let rejectSharedMedia = false;
const server = createServer((req, res) => {
    const pathname = new URL(req.url, "http://localhost").pathname;
    if (req.method === "POST" && pathname === "/share-media") sharedPosts++;
    const path =
        pathname === "/" ? "/index.html" : pathname.replace(previous, tag);
    if ((failWorker && path === "/sw.js") || pathname === missingAsset) {
        failures++;
        res.writeHead(503);
        res.end();
        return;
    }
    const file = ["release", "assets"]
        .map((d) => ".gallery-build/" + d + path)
        .find((f) => !f.includes("..") && existsSync(f));
    if (!file || !types[extname(file)]) {
        res.writeHead(404);
        res.end();
        return;
    }
    res.setHeader("content-type", types[extname(file)]);
    if (rejectSharedMedia && path === "/sw.js") {
        const worker = readFileSync(file, "utf8");
        const marker = "    if (\n        event.request.mode";
        assert.ok(worker.includes(marker), "rollback fixture must use the local recovery path");
        return res.end(worker.replace(marker, "    return recovery();\n" + marker));
    }
    if (!hostedMode || path.endsWith(".png")) return res.end(readFileSync(file));
    // Serve two distinct releases on localhost with the hosted trust gate enabled.
    const version = pathname.startsWith("/v/")
        ? pathname.split("/")[2]
        : servedTag;
    let body = readFileSync(file, "utf8")
        .replaceAll(tag, version)
        .replaceAll("photos.industrialcuriosity.com", "127.0.0.1");
    if (version === previous)
        body = body.replaceAll("S3 Photo Gallery", "Old Gallery");
    res.end(body);
});
await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
const base = "http://127.0.0.1:" + server.address().port;
async function markTest(context) {
    await context.addInitScript(() =>
        document.addEventListener("DOMContentLoaded", () => {
            const banner = document.createElement("div");
            banner.textContent = "Automated gallery test";
            banner.style.cssText =
                "position:fixed;top:0;left:0;width:100%;background:#222;color:white;z-index:99999;font:11px sans-serif;text-align:center;pointer-events:none";
            document.body.append(banner);
        }),
    );
}
async function checkViewerControls(page) {
    // Check before any Playwright action can scroll a clipped control into view.
    const controls = await page.locator("dialog.mg-full").evaluate((dialog) => {
        const viewport = window.visualViewport;
        return ["Item actions", "Exit fullscreen", "Close"].map((label) => {
            const control = dialog.querySelector('[aria-label="' + label + '"]');
            const box = control.getBoundingClientRect();
            return {
                label,
                left: box.left - viewport.offsetLeft,
                top: box.top - viewport.offsetTop,
                right: viewport.offsetLeft + viewport.width - box.right,
                bottom: viewport.offsetTop + viewport.height - box.bottom,
                width: box.width,
                height: box.height,
                reachable: control.contains(document.elementFromPoint(
                    box.left + box.width / 2, box.top + box.height / 2,
                )),
            };
        });
    });
    const geometry = JSON.stringify(controls);
    for (const control of controls) {
        assert(control.reachable && control.width >= 24 && control.height >= 24, geometry);
        assert(Math.min(control.left, control.top, control.right, control.bottom) >= 0, geometry);
    }
    const panel = page.locator("dialog.mg-full .mg-menu[open] > div");
    if (await panel.isVisible()) {
        const title = await page.locator("dialog.mg-full .mg-bar strong").boundingBox();
        assert((await panel.boundingBox()).x >= title.x + title.width, geometry);
    }
    const [menu, exit, close] = controls;
    assert(close.right <= 16 && close.top <= 16, geometry);
    assert(menu.left + menu.width < exit.left && exit.left + exit.width < close.left, geometry);
    assert(menu.top === exit.top && exit.top === close.top, geometry);
}

async function checkFullscreen(page) {
    const media = page.locator(".mg-full .mg-media :is(img,video)");
    await page.locator(".mg-full .mg-resolution").waitFor();
    const { width, height } = page.viewportSize();
    const menu = page.locator('.mg-full summary[aria-label="Item actions"]');
    await checkViewerControls(page);
    await menu.click();
    await page.locator('.mg-full .mg-menu [aria-label="Rotate left"]').waitFor();
    await menu.press("Escape");
    await page.focus(".mg-full-select input");
    const box = await media.boundingBox();
    for (const [key, expected] of Object.entries({ x: 0, y: 0, width, height }))
        assert(
            Math.abs(box[key] - expected) < 1,
            "Fullscreen " +
                key +
                " was " +
                box[key] +
                " instead of " +
                expected,
        );
    const dimensions = await media.evaluate((element) => {
        const width = element.videoWidth || element.naturalWidth;
        const height = element.videoHeight || element.naturalHeight;
        return { width, height, fit: getComputedStyle(element).objectFit };
    });
    assert(dimensions.width > 0 && dimensions.height > 0);
    assert.equal(dimensions.fit, "contain");
    assert.equal(
        await page.textContent(".mg-full .mg-resolution"),
        `Original · ${dimensions.width} × ${dimensions.height}`,
    );
}

async function checkNativeControls(page, width) {
    const video = page.locator("dialog video");
    const { height } = page.viewportSize();
    await ignoresWheel(video, { clientY: height - 22 });
    const strip = () =>
        page.screenshot({ clip: { x: 0, y: height - 48, width, height: 48 } });
    await page.mouse.move(1, 1);
    await page.waitForTimeout(3500);
    const idle = await strip();
    if (width === 390) await page.touchscreen.tap(width / 2, height / 2);
    else await page.mouse.move(width / 2, height / 2);
    await page.waitForTimeout(350);
    assert(
        !(await strip()).equals(idle),
        "native controls revealed at " + width,
    );
    assert(await video.evaluate((v) => !v.paused && !v.muted && v.controls));
    await page.waitForTimeout(3500);
    assert((await strip()).equals(idle), "native controls hidden at " + width);
}

async function lockLibrary(page) {
    await page.click("#menu-trigger");
    assert.equal(
        await page.textContent("#lock-label"),
        (await page.inputValue("#label")) + " · Lock",
    );
    await page.click("#switch");
}

async function checkSettings(page) {
    const trigger = page.locator("#menu-trigger");
    await trigger.press("Enter");
    assert.equal(await trigger.getAttribute("aria-expanded"), "true");
    await page.keyboard.press("Tab");
    assert(await page.locator("#open-settings:focus").count());
    await page.keyboard.press("Escape");
    assert(await page.locator("#menu-trigger:focus").count());
    await trigger.click();
    await page.click("#mast strong");
    assert(await page.isHidden("#menu-actions"));
    const open = async () => {
        await trigger.click();
        await page.click("#open-settings");
        await page.waitForSelector("#autoplay-sound:focus");
    };
    await open();
    assert(await page.isChecked("#autoplay-sound"));
    assert.equal(
        await page.textContent("#settings small"),
        "Version " + (await page.textContent("#mast small")),
    );
    assert.equal(
        await page.getAttribute("#settings img", "src"),
        await page.getAttribute("#mast > img", "src"),
    );
    const donate = page.locator("#settings a");
    assert.equal(
        await donate.getAttribute("href"),
        "https://industrialcuriosity.com/p/donate",
    );
    assert.equal(await donate.getAttribute("rel"), "noopener noreferrer");
    assert.equal(await donate.getAttribute("target"), "_blank");
    await page.evaluate(() => {
        const save = Storage.prototype.setItem;
        Storage.prototype.setItem = function (key, value) {
            if (key === "gallery.autoplaySound")
                throw Error("storage disabled");
            save.call(this, key, value);
        };
        window.restoreStorage = () => (Storage.prototype.setItem = save);
    });
    await page.uncheck("#autoplay-sound");
    assert.match(await page.innerText("#sound-status"), /only in this tab/);
    await page.keyboard.press("Escape");
    await page.waitForSelector("#menu-trigger:focus");
    await open();
    assert(!(await page.isChecked("#autoplay-sound")));
    await page.evaluate(() => window.restoreStorage());
    await page.check("#autoplay-sound");
    assert.equal(await page.innerText("#sound-status"), "");
    await page.uncheck("#autoplay-sound");
    await page.click("#settings form button");
    await page.waitForSelector("#menu-trigger:focus");
}

async function checkPhotoCaching(page, other, originals) {
    const showSettings = async (tab) => {
        await tab.click("#menu-trigger");
        await tab.click("#open-settings");
        await tab.waitForSelector("#cache-photos:enabled");
        assert.match(await tab.innerText("#library-title"), /Family/);
        assert(!(await tab.isChecked("#cache-photos")));
    };
    await showSettings(page);
    await showSettings(other);
    await page.evaluate(() => {
        const put = IDBObjectStore.prototype.put;
        IDBObjectStore.prototype.put = function (value, key) {
            if (String(key).endsWith(":photoCaching")) {
                IDBObjectStore.prototype.put = put;
                throw new DOMException("Storage unavailable", "QuotaExceededError");
            }
            return put.apply(this, arguments);
        };
    });
    await page.click("#cache-photos");
    await page.waitForSelector("#retry-photos");
    assert(!(await page.isChecked("#cache-photos")));
    await page.click("#retry-photos");
    await other.waitForSelector("#cache-photos:checked");
    await page.keyboard.press("Escape");
    const before = originals();
    for (const control of ['article .mg-expand', '[aria-label="Edit Sunset"]']) {
        await page.click(control);
        await page.waitForFunction(() => {
            const image = document.querySelector(".mg-stage img");
            return image?.naturalWidth && image.src.startsWith("blob:");
        });
        await page.click('dialog.mg-dialog [aria-label="Close"]');
    }
    assert.equal(originals(), before + 1);
    const cached = () => page.evaluate(async () => {
        const script = document.querySelector("script[type=module]").src;
        const { transaction } = await import(new URL("storage.mjs", script));
        const entries = await transaction("previews", (store) => store.getAll());
        return entries.filter((entry) => entry.original).map((entry) => ({
            type: entry.blob.type,
            hasUrl: JSON.stringify(entry).includes("https:"),
        }));
    });
    assert.deepEqual(await cached(), [{ type: "image/svg+xml", hasUrl: false }]);
    await other.uncheck("#cache-photos");
    await other.waitForSelector("#cache-photos:enabled:not(:checked)");
    assert.deepEqual(await cached(), []);
    await other.keyboard.press("Escape");
}

async function observeSearch(page) {
    await page.addInitScript(() => {
        window.Worker = class extends Worker {
            constructor(...args) {
                super(...args);
                this.addEventListener("message", ({ data }) => {
                    window.matchCount = data.ids.length;
                });
            }
        };
    });
}

async function checkZoomedGallery(page) {
    const session = await page.context().newCDPSession(page);
    await page.evaluate(() => {
        window.scrollTo(0, 0);
        document.querySelector("#usage").hidden = false;
        document.querySelector("#usage button").textContent = "91.01 GB";
    });
    const trigger = page.locator("#menu-trigger");
    async function checkBounds(scale, open, panned = false) {
        // Inspect before Playwright can scroll an offscreen target into view.
        const bounds = await page.evaluate(async () => {
            await new Promise((resolve) =>
                requestAnimationFrame(() => requestAnimationFrame(resolve)),
            );
            const view = window.visualViewport;
            const right = view.offsetLeft + view.width;
            const button = document.querySelector("#menu-trigger");
            const box = button.getBoundingClientRect();
            const panel = document.querySelector("#menu-actions");
            const controls = document.querySelectorAll(
                "#mast button, #menu-actions, .mg-tools > *, nav > *, .mg-grid",
            );
            return {
                scale: view.scale,
                left: view.offsetLeft,
                gap: right - box.right,
                open: !panel.hidden,
                visible:
                    box.top >= view.offsetTop &&
                    box.bottom <= view.offsetTop + view.height &&
                    box.width > 0 &&
                    box.height > 0,
                reachable: [button, ...panel.querySelectorAll("button:not([data-install][hidden])")].every(
                    (el) => {
                        const rect = el.getBoundingClientRect();
                        if (!rect.width) return panel.hidden && el !== button;
                        const hit = document.elementFromPoint(
                            rect.left + rect.width / 2,
                            rect.top + rect.height / 2,
                        );
                        return el.contains(hit);
                    },
                ),
                clipped: [...controls]
                    .filter((el) => {
                        const rect = el.getBoundingClientRect();
                        return (
                            rect.width &&
                            (rect.left < view.offsetLeft + 6 ||
                                rect.right > right - 6)
                        );
                    })
                    .map((el) => el.id || el.tagName),
            };
        });
        const detail = JSON.stringify({ ...page.viewportSize(), ...bounds });
        assert(Math.abs(bounds.scale - scale) < 0.001, detail);
        if (panned) assert(bounds.left > 0, detail);
        assert(bounds.visible && bounds.gap >= 22 && bounds.gap <= 49, detail);
        assert(bounds.reachable, detail);
        assert.equal(bounds.open, open, detail);
        assert.deepEqual(bounds.clipped, [], detail);
    }
    for (const scale of [1, 1.08, 1.5]) {
        await session.send("Emulation.setPageScaleFactor", {
            pageScaleFactor: scale,
        });
        for (const width of [768, 1280, 1440, 1600, 1920, 2560, 3440, 3840]) {
            await page.setViewportSize({ width, height: 850 });
            await checkBounds(scale, false);
        }
        await trigger.click();
        await checkBounds(scale, true);
        await page.setViewportSize({ width: 1600, height: 850 });
        await checkBounds(scale, true);
        if (scale > 1) {
            await session.send("Input.synthesizeScrollGesture", {
                x: 350,
                y: 50,
                xDistance: -90,
                gestureSourceType: "touch",
            });
            await checkBounds(scale, true, true);
        }
        await page.keyboard.press("Escape");
    }
    await page.setViewportSize({ width: 390, height: 850 });
    await session.send("Emulation.setPageScaleFactor", { pageScaleFactor: 2 });
    await checkBounds(2, false);
    await trigger.press("Enter");
    await checkBounds(2, true);
    await page.keyboard.press("Escape");
    await session.send("Emulation.setPageScaleFactor", { pageScaleFactor: 1 });
    await checkBounds(1, false);
    await session.detach();
}

async function ignoresWheel(locator, modifiers = {}) {
    assert(
        await locator.evaluate((element, options) => {
            const box = element.getBoundingClientRect();
            return element.dispatchEvent(
                new WheelEvent("wheel", {
                    bubbles: true,
                    cancelable: true,
                    deltaY: -400,
                    clientX: box.left + box.width / 2,
                    clientY: box.top + box.height / 2,
                    ...options,
                }),
            );
        }, modifiers),
    );
}

async function checkFilmLoader(page) {
    const loader = page.getByRole("status", { name: "Loading original" });
    await loader.waitFor({ state: "visible" });
    const background = await loader.evaluate(
        (node) => getComputedStyle(node).backgroundImage,
    );
    assert.match(background, /^url\(".*\/loader\.svg"\)$/);
    await page.evaluate(async (url) => {
        const film = new Image();
        film.src = url;
        await film.decode();
    }, background.slice(5, -2));
}

async function checkInspection(browser) {
    const desktop = { width: 1280, height: 850 };
    const context = await browser.newContext({
        viewport: desktop,
        hasTouch: true,
    });
    await markTest(context);
    const page = await context.newPage();
    page.setDefaultTimeout(5000);
    const errors = [];
    page.on("pageerror", (error) => errors.push(error.message));
    await page.goto(base);
    await checkPhoneMedia(page, "/v/" + tag + "/phone-media.mjs");
    await page.waitForSelector("#label");
    await page.evaluate(
        async ({ tone, clip }) => {
            const { mount } = await import(
                new URL(
                    "manager.mjs",
                    document.querySelector("script[type=module]").src,
                )
            );
            const root = document.querySelector("#gallery");
            document.querySelector("#setup").hidden = true;
            root.hidden = false;
            const photo = new Blob(
                [
                    '<svg xmlns="http://www.w3.org/2000/svg" width="1200" height="800"><rect width="100%" height="100%" fill="white"/><circle cx="660" cy="400" r="20" fill="red"/></svg>',
                ],
                { type: "image/svg+xml" },
            );
            const movie = (bytes) =>
                URL.createObjectURL(
                    new Blob([new Uint8Array(bytes)], { type: "video/webm" }),
                );
            const audible = movie(tone),
                silent = movie(clip);
            let manager;
            window.originalReads = 0;
            window.openInspectionLibrary = (libraryId, videos = false) => {
                manager?.destroy();
                manager = mount(root, {
                    libraryId,
                    preview: async () => URL.createObjectURL(photo),
                    original: async (item) => {
                        window.originalReads++;
                        if (window.holdOriginal)
                            await new Promise(resolve => window.finishOriginal = resolve);
                        if (window.failOriginal) return null;
                        if (videos)
                            return item.title === "Missing" ? silent : audible;
                        return URL.createObjectURL(
                            item.title === "Missing"
                                ? new Blob(["invalid image"])
                                : photo,
                        );
                    },
                    save: async (changes) => {
                        if (window.rejectRotation)
                            throw Error("Rotation failed");
                        return changes.map(({ item, patch }) => ({
                            ...item,
                            ...patch,
                        }));
                    },
                });
                manager.update(
                    ["Beach", "Missing", "River", "Trash photo"].map(
                        (title, index) => ({
                            id: String(index),
                            title,
                            name: title,
                            kind: videos ? "video" : "image",
                            rotation: 0,
                            cloudTrashed: title === "Trash photo",
                            tags: [],
                            albums: [],
                            category: "",
                            date: "2026-01-01",
                            revision: "a",
                            sequence: "1",
                        }),
                    ),
                    true,
                );
            };
            window.openInspectionLibrary("first");
        },
        {
            tone: [...readFileSync("test/fixtures/tone.webm")],
            clip: [...readFileSync("test/fixtures/65-seconds.webm")],
        },
    );
    const frame = page.locator(".mg-stage .mg-media");
    const photo = frame.locator("img");
    const resolution = page.locator(".mg-resolution");
    const toggle = page.locator("dialog .mg-expand");
    const near = (value, target) =>
        assert(
            Math.abs(value - target) < 1.5,
            `${value} expected near ${target}`,
        );
    async function view(zoom) {
        await resolution
            .getByText("Original · 1200 × 800")
            .waitFor({ state: "attached" });
        assert.equal(
            await resolution.isVisible(),
            await page.locator("dialog.mg-full").isVisible(),
        );
        assert.equal(await frame.locator(".mg-loader").count(), 0);
        // Measure after layout and ResizeObserver have both run.
        await page.evaluate(
            () =>
                new Promise((resolve) =>
                    requestAnimationFrame(() => requestAnimationFrame(resolve)),
                ),
        );
        const box = await frame.boundingBox();
        const image = await photo.boundingBox();
        near(image.width, box.width * zoom);
        near(image.height, box.height * zoom);
        return {
            cx: box.x + box.width / 2,
            cy: box.y + box.height / 2,
            x: image.x + image.width / 2 - box.x - box.width / 2,
            y: image.y + image.height / 2 - box.y - box.height / 2,
            width: box.width,
            height: box.height,
        };
    }
    async function wheel(delta, dx = 0, dy = 0) {
        const box = await frame.boundingBox();
        await page.mouse.move(
            box.x + box.width / 2 + dx,
            box.y + box.height / 2 + dy,
        );
        await photo.evaluate((image) => {
            window.wheelDone = new Promise((resolve) =>
                image.addEventListener("wheel", () => resolve(true), {
                    once: true,
                }),
            );
        });
        await page.mouse.wheel(0, delta);
        await page.waitForFunction(() => window.wheelDone);
    }
    async function drag(dx, dy) {
        const { cx, cy } = await view(2);
        await page.mouse.move(cx, cy);
        await page.mouse.down();
        assert.equal(
            await photo.evaluate((img) => getComputedStyle(img).cursor),
            "grabbing",
        );
        await page.mouse.move(cx + dx, cy + dy);
        await page.mouse.up();
        assert.equal(
            await photo.evaluate((img) => getComputedStyle(img).cursor),
            "grab",
        );
        return view(2);
    }
    async function limits() {
        const start = await view(1);
        near(start.x, 0);
        near(start.y, 0);
        const scroll = () =>
            page
                .locator(".mg-dialog[open]")
                .evaluate((dialog) => dialog.scrollTop);
        const initial = await scroll();
        const marker = Math.min(start.width, start.height * 1.5) * 0.05;
        await page.mouse.move(start.cx, start.cy);
        await page.mouse.down();
        await page.mouse.move(start.cx + 40, start.cy + 40);
        await page.mouse.up();
        near((await view(1)).x, 0);
        await wheel(-400, marker, 20);
        const enlarged = await view(2);
        near(enlarged.x + 2 * marker, marker);
        near(enlarged.y, -20);
        await wheel(-400);
        await view(4);
        await wheel(-400);
        await view(8);
        await wheel(-1600);
        const maximum = await view(10);
        await wheel(-100, marker, 20);
        const capped = await view(10);
        near(capped.x, maximum.x);
        near(capped.y, maximum.y);
        await wheel(400, marker, 20);
        const reduced = await view(5);
        // Halving zoom moves the measured image center halfway to the pointer.
        near(reduced.x, (capped.x + marker) / 2);
        near(reduced.y, (capped.y + 20) / 2);
        await wheel(1600);
        await wheel(100);
        const fit = await view(1);
        near(fit.x, 0);
        near(fit.y, 0);
        assert.equal(await scroll(), initial);
    }
    await ignoresWheel(page.locator('[aria-label="Edit Beach"] img'));
    await page.evaluate(() => (window.holdOriginal = true));
    await page.click('[aria-label="Edit Beach"]');
    await checkFilmLoader(page);
    await page.evaluate(() => {
        window.holdOriginal = false;
        window.finishOriginal();
        window.finishOriginal = undefined;
    });
    await view(1);
    for (const modifier of ["ctrlKey", "metaKey", "shiftKey", "altKey"])
        await ignoresWheel(photo, { [modifier]: true });
    await ignoresWheel(photo, { deltaY: 0 });
    await ignoresWheel(photo, { clientX: (await frame.boundingBox()).x + 1 });
    await photo.evaluate((img) => {
        const box = img.getBoundingClientRect();
        for (const [deltaMode, deltaY] of [
            [WheelEvent.DOM_DELTA_LINE, -25],
            [WheelEvent.DOM_DELTA_PAGE, 1],
        ]) {
            img.dispatchEvent(
                new WheelEvent("wheel", {
                    deltaMode,
                    deltaY,
                    clientX: box.x + box.width / 2,
                    clientY: box.y + box.height / 2,
                }),
            );
            const ratio = img.getBoundingClientRect().width / box.width;
            const expected = deltaY < 0 ? 2 : 2 ** (1 - box.height / 400);
            if (Math.abs(ratio - expected) > 0.01) throw Error("Wheel units");
        }
    });
    await wheel(1600);
    await ignoresWheel(toggle);
    await ignoresWheel(page.locator("input[name=title]"));
    await limits();
    await wheel(-400);
    await photo.evaluate((img) => {
        const box = img.getBoundingClientRect();
        for (const [pointerType, button] of [
            ["touch", 0],
            ["mouse", 2],
        ]) {
            const event = new PointerEvent("pointerdown", {
                pointerType,
                button,
                cancelable: true,
                clientX: box.left + box.width / 2,
                clientY: box.top + box.height / 2,
            });
            if (!img.dispatchEvent(event)) throw Error("Unexpected pan");
        }
    });
    const moved = await drag(30, -25);
    near(moved.x, 30);
    near(moved.y, -25);
    await toggle.click();
    const full = await view(2);
    near(
        (full.x / Math.min(full.width, full.height * 1.5)) * moved.height * 1.5,
        30,
    );
    near(
        (full.y / Math.min(full.width, full.height * 1.5)) * moved.height * 1.5,
        -25,
    );
    await page.setViewportSize({ width: 1280, height: 320 });
    near((await view(2)).x, 0);
    await page.setViewportSize(desktop);
    near((await view(2)).x, full.x);
    await toggle.click();
    const restored = await view(2);
    near(restored.x, 30);
    near(restored.y, -25);
    assert.equal(await page.evaluate(() => window.originalReads), 1);
    const edge = await drag(500, 400);
    near(edge.x, (edge.height * 3 - edge.width) / 2);
    near(edge.y, edge.height / 2);
    await page.mouse.move(edge.cx, edge.cy);
    near((await view(2)).x, edge.x);
    await photo.evaluate((img) => {
        img.addEventListener(
            "pointerdown",
            (event) => (window.dragId = event.pointerId),
            { once: true },
        );
    });
    await page.mouse.down();
    await photo.evaluate((img) => {
        img.dispatchEvent(
            new PointerEvent("pointercancel", { pointerId: window.dragId + 1 }),
        );
        if (getComputedStyle(img).cursor !== "grabbing")
            throw Error("Unrelated pointer ended drag");
        img.dispatchEvent(
            new PointerEvent("pointercancel", { pointerId: window.dragId }),
        );
    });
    assert.equal(
        await photo.evaluate((img) => getComputedStyle(img).cursor),
        "grab",
    );
    await page.mouse.move(edge.cx - 60, edge.cy - 60);
    await page.mouse.up();
    near((await view(2)).x, edge.x);
    await page.mouse.move(edge.cx, edge.cy);
    await page.mouse.down();
    await page.mouse.move(edge.cx - 5, edge.cy);
    await photo.evaluate((img) => img.releasePointerCapture(window.dragId));
    await page.mouse.move(edge.cx - 60, edge.cy);
    await page.mouse.up();
    near((await view(2)).x, edge.x - 5);
    await drag(10, 0);
    await page.fill("input[name=title]", "Draft");
    await page.click('[aria-label="Next item"]');
    await page.getByText("Continue editing", { exact: true }).click();
    near((await view(2)).x, edge.x);
    await page.fill("input[name=title]", "Beach");
    const rotate = async () => {
        await page.click("dialog .mg-menu summary");
        await page.click('dialog [aria-label="Rotate right"]');
    };
    await page.evaluate(() => (window.rejectRotation = true));
    await rotate();
    await page.waitForSelector('dialog output:text("Could not save")');
    near((await view(2)).x, edge.x);
    await page.evaluate(() => (window.rejectRotation = false));
    await rotate();
    await page.waitForSelector('.mg-media[data-rotation="90"]');
    await view(1);
    await wheel(-400);
    const portrait = await drag(150, -200);
    near(portrait.x, 0);
    near(portrait.y, -portrait.height / 2);
    // Rotation returns focus to the menu, which owns its arrow keys.
    await page.focus('dialog [aria-label="Next item"]');
    await page.keyboard.press("ArrowRight");
    await page.waitForSelector('.mg-stage :text-is("Original unavailable")');
    await ignoresWheel(frame);
    await page.keyboard.press("ArrowRight");
    await view(1);
    await page.keyboard.press("Escape");
    await page
        .locator('article:has([aria-label="Edit River"]) .mg-expand')
        .click();
    await limits();
    await wheel(-400);
    near((await drag(-50, 25)).x, -50);
    await page.focus(".mg-full-select input");
    await page.keyboard.press("Space");
    assert(await page.isChecked(".mg-full-select input"));
    await view(2);
    await page.keyboard.press("Escape");
    await page.selectOption("select[name=status]", "trash");
    await page.click('[aria-label="Edit Trash photo"]');
    await limits();
    await wheel(-400);
    await page.keyboard.press("Escape");
    await page.click('[aria-label="Edit Trash photo"]');
    await view(1);
    await wheel(-400);
    await page.evaluate(() => window.openInspectionLibrary("second"));
    await page.click('[aria-label="Edit Beach"]');
    await view(1);
    await page.evaluate(() => (window.holdOriginal = true));
    await page.focus("dialog .mg-expand");
    await page.keyboard.press("ArrowRight");
    await page.waitForFunction(() => !!window.finishOriginal);
    await checkFilmLoader(page);
    await page.evaluate(() => (window.holdOriginal = false));
    await page.keyboard.press("ArrowRight");
    await page.waitForSelector('dialog[aria-label="River"]');
    await view(1);
    await page.evaluate(() => {
        window.finishOriginal();
        window.finishOriginal = undefined;
    });
    await view(1);
    await checkVideoInspection(page);
    assert.deepEqual(errors, []);
    await context.close();
}

async function checkVideoInspection(page) {
    const frame = page.locator(".mg-stage .mg-media");
    const video = frame.locator("video");
    const bar = frame.locator(".mg-playback");
    const control = (label) => bar.getByLabel(label, { exact: true });
    const toggle = page.locator("dialog .mg-expand");
    const near = (a, b) =>
        assert(Math.abs(a - b) < 1.5, `${a} should be near ${b}`);
    const ready = () =>
        page.waitForFunction(() => {
            const v = document.querySelector("dialog video");
            return v?.readyState >= 2 && v.videoWidth && v.controls;
        });
    async function view(zoom) {
        await page.evaluate(
            () =>
                new Promise((resolve) =>
                    requestAnimationFrame(() => requestAnimationFrame(resolve)),
                ),
        );
        const box = await frame.boundingBox();
        const image = await video.boundingBox();
        near(image.width, box.width * zoom);
        near(image.height, box.height * zoom);
        assert.equal(await video.evaluate((v) => v.controls), zoom === 1);
        assert.equal(await bar.count(), zoom === 1 ? 0 : 1);
        return {
            x: image.x + image.width / 2 - box.x - box.width / 2,
            y: image.y + image.height / 2 - box.y - box.height / 2,
            width: box.width,
            height: box.height,
        };
    }
    async function wheel(delta, dx = 0, dy = 0) {
        const box = await frame.boundingBox();
        await page.mouse.move(
            box.x + box.width / 2 + dx,
            box.y + box.height / 2 + dy,
        );
        await video.evaluate(
            (v, [x, y]) => {
                const target = document.elementFromPoint(x, y);
                if (target !== v)
                    throw Error(
                        "Wheel target: " + target?.outerHTML.slice(0, 160),
                    );
                v.addEventListener("wheel", () => (window.videoWheel = true), {
                    once: true,
                });
            },
            [box.x + box.width / 2 + dx, box.y + box.height / 2 + dy],
        );
        await page.mouse.wheel(0, delta);
        await page.waitForFunction(() => window.videoWheel);
        await page.evaluate(() => (window.videoWheel = false));
    }
    async function drag(dx, dy, startY = 0) {
        const box = await frame.boundingBox();
        const x = box.x + box.width / 2,
            y = box.y + box.height / 2 + startY;
        await page.mouse.move(x, y);
        await page.mouse.down();
        await page.mouse.move(x + dx, y + dy);
        await page.mouse.up();
    }
    async function reachable() {
        assert(
            await bar.evaluate((el) =>
                [...el.querySelectorAll("button,input")].every((item) => {
                    const box = item.getBoundingClientRect();
                    return (
                        box.width >= 24 &&
                        item.contains(
                            document.elementFromPoint(
                                box.x + box.width / 2,
                                box.y + box.height / 2,
                            ),
                        )
                    );
                }),
            ),
            "All zoomed playback controls have unobstructed targets",
        );
    }
    const renew = () =>
        video.evaluate(async (v) => {
            const loaded = new Promise((resolve) =>
                v.addEventListener("loadedmetadata", () => resolve(), {
                    once: true,
                }),
            );
            v.dispatchEvent(new Event("error"));
            await loaded;
        });
    await page.evaluate(() => {
        window.openInspectionLibrary("movies", true);
        document.addEventListener("loadedmetadata", ({ target }) => {
            if (target.matches("dialog video"))
                window.loadingAtMetadata = !!target.parentElement.querySelector(".mg-loader");
        }, true);
    });
    await page.waitForSelector("article .mg-duration");
    await page.click('[aria-label="Edit Beach"]');
    await ready();
    assert(await page.evaluate(() => window.loadingAtMetadata));
    await frame.locator(".mg-loader").waitFor({ state: "detached" });
    await page.waitForFunction(
        () => document.querySelector("dialog video").currentTime > 0,
    );
    const opened = await video.evaluate((v) => {
        window.originalPlayer = v;
        return { time: v.currentTime, reads: window.originalReads };
    });
    await ignoresWheel(video, { ctrlKey: true });
    const box = await frame.boundingBox();
    await ignoresWheel(video, { clientY: box.y + box.height - 10 });
    await wheel(-400, 20, -12);
    const zoomed = await view(2);
    near(zoomed.x, -20);
    near(zoomed.y, 12);
    await page.waitForFunction(
        (t) => window.originalPlayer.currentTime > t,
        opened.time,
    );
    const fixed = await bar.boundingBox();
    await video.evaluate((v) => {
        window.pictureClicks = 0;
        v.parentElement.addEventListener("click", (event) => {
            if (event.target === v) window.pictureClicks++;
        });
        v.addEventListener(
            "pointerdown",
            (event) => (window.videoPointer = event.pointerId),
        );
    });
    await drag(50, -30);
    assert.equal(await page.evaluate(() => window.pictureClicks), 0);
    const moved = await view(2);
    near(moved.x, zoomed.x + 50);
    near(moved.y, zoomed.y - 30);
    assert.deepEqual(await bar.boundingBox(), fixed);
    await page.mouse.down();
    await video.evaluate((v) =>
        v.dispatchEvent(
            new PointerEvent("pointercancel", {
                pointerId: window.videoPointer,
            }),
        ),
    );
    await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
    await page.mouse.up();
    near((await view(2)).x, moved.x);
    assert(await video.evaluate((v) => !v.paused && !v.muted));
    await toggle.click();
    const full = await view(2);
    near(
        (full.x * moved.height) / Math.min(full.height, (full.width * 9) / 16),
        moved.x,
    );
    near(
        (full.y * moved.height) / Math.min(full.height, (full.width * 9) / 16),
        moved.y,
    );
    assert(
        await video.evaluate(
            (v, reads) =>
                v === window.originalPlayer &&
                !v.paused &&
                window.originalReads === reads,
            opened.reads,
        ),
    );
    await page.setViewportSize({ width: 320, height: 640 });
    near((await view(2)).y, 0);
    await page.setViewportSize({ width: 1280, height: 850 });
    near((await view(2)).y, full.y);
    await page.mouse.move(150, 150);
    await page.waitForFunction(
        () =>
            getComputedStyle(document.querySelector(".mg-playback")).opacity ===
            "0",
    );
    await page.mouse.click(150, 150);
    await control("Play").waitFor();
    assert(await video.evaluate((v) => v.paused));
    await control("Play").click();
    await page.focus(".mg-full-select input");
    await page.mouse.move(150, 150);
    await page.waitForFunction(
        () =>
            getComputedStyle(document.querySelector(".mg-playback")).opacity ===
            "0",
    );
    await page.touchscreen.tap(150, 150);
    await page.waitForFunction(
        () =>
            getComputedStyle(document.querySelector(".mg-playback")).opacity ===
            "1",
    );
    await control("Pause").click();
    await control("Play").press("ArrowRight");
    await video.evaluate((v) => {
        Object.defineProperty(v, "seekable", {
            configurable: true,
            value: { length: 0 },
        });
        v.dispatchEvent(new Event("progress"));
    });
    assert(await control("Seek").isDisabled());
    await video.evaluate((v) => {
        delete v.seekable;
        v.dispatchEvent(new Event("progress"));
    });
    await control("Mute").click();
    await control("Unmute").click();
    await control("Volume").press("ArrowLeft");
    await control("Seek").press("Home");
    await control("Seek").press("ArrowRight");
    await page.waitForFunction(() => !window.originalPlayer.seeking);
    const paused = await video.evaluate((v) => v.currentTime);
    assert(Math.abs(paused - 0.1) < 0.05);
    await control("Mute").click();
    await ignoresWheel(control("Seek"));
    await wheel(-800);
    await view(8);
    await wheel(-400);
    const maximum = await view(10);
    await wheel(-400, 30, 20);
    const beforeResize = await view(10);
    near(beforeResize.x, maximum.x);
    near(beforeResize.y, maximum.y);
    await reachable();
    await page.setViewportSize({ width: 320, height: 640 });
    near((await view(10)).y, (beforeResize.y * 320) / full.width);
    await reachable();
    await page.setViewportSize({ width: 1280, height: 850 });
    near((await view(10)).y, beforeResize.y);
    await toggle.click();
    await view(10);
    await renew();
    await page.waitForFunction(() => !window.originalPlayer.seeking);
    assert(
        await video.evaluate(
            (v, time) =>
                v.paused &&
                v.muted &&
                Math.abs(v.volume - 0.99) < 0.001 &&
                Math.abs(v.currentTime - time) < 0.05,
            paused,
        ),
    );
    await view(10);
    await control("Unmute").focus();
    await wheel(1600);
    await view(1);
    assert(
        await video.evaluate(
            (v) => v === document.activeElement && v.paused && v.muted,
        ),
    );
    await wheel(-400);
    await page.fill("input[name=title]", "Draft");
    await page.keyboard.press("Escape");
    await page.getByText("Continue editing", { exact: true }).click();
    await view(2);
    await page.fill("input[name=title]", "Beach");
    async function rotate() {
        await page.click("dialog .mg-menu summary");
        await page.click('dialog [aria-label="Rotate right"]');
    }
    await page.evaluate(() => (window.rejectRotation = true));
    await rotate();
    await page.waitForSelector('dialog output:text("Could not save")');
    await view(2);
    await page.evaluate(() => (window.rejectRotation = false));
    await toggle.click();
    await page.setViewportSize({ width: 640, height: 320 });
    for (const angle of [90, 180, 270, 0]) {
        await rotate();
        await page.waitForSelector(`.mg-media[data-rotation="${angle}"]`);
        await view(1);
        // The save status overlaps the frame center in short landscape.
        await wheel(-400, 0, -40);
        await drag(300, 180, -40);
        const edge = await view(2);
        near(edge.y, edge.height / 2);
        near(edge.x, angle % 180 ? 0 : (edge.height * 16) / 9 - edge.width / 2);
        await drag(12, 12, -40);
        const clamped = await view(2);
        near(clamped.x, edge.x);
        near(clamped.y, edge.y);
        await reachable();
        await checkViewerControls(page);
        assert(await video.evaluate((v) => v.paused));
    }
    await page.focus(".mg-full-select input");
    await page.keyboard.press("Space");
    assert(await page.isChecked(".mg-full-select input"));
    await page.keyboard.press("ArrowRight");
    await page.waitForSelector('dialog[aria-label="Missing"]');
    await ready();
    await view(1);
    assert(await page.evaluate(() => window.originalPlayer.paused));
    await wheel(-400);
    await page.evaluate(() => (window.failOriginal = true));
    await video.evaluate((v) => v.dispatchEvent(new Event("error")));
    await page.waitForSelector('.mg-stage :text-is("Original unavailable")');
    assert.equal(await bar.count(), 0);
    await page.evaluate(() => (window.failOriginal = false));
    await page.keyboard.press("Escape");
    await page.setViewportSize({ width: 390, height: 850 });
    await page.selectOption("select[name=status]", "trash");
    await page.waitForSelector("article .mg-duration");
    await page.evaluate(() => {
        const play = HTMLMediaElement.prototype.play;
        HTMLMediaElement.prototype.play = function () {
            if (window.denyPlay) {
                window.denials++;
                return Promise.reject(Error("Denied"));
            }
            return play.call(this);
        };
        window.denials = 0;
        window.denyPlay = true;
    });
    await page.click("article .mg-expand");
    await ready();
    await wheel(-400);
    await view(2);
    await control("Play").click();
    assert(await video.evaluate((v) => v.paused));
    const denials = await page.evaluate(() => window.denials);
    await video.click();
    assert(await video.evaluate((v) => v.paused));
    assert.equal(await page.evaluate(() => window.denials), denials + 1);
    assert(await control("Play").isVisible());
    await page.evaluate(() => (window.denyPlay = false));
    await video.click();
    await control("Pause").waitFor();
    await renew();
    await page.waitForFunction(() => {
        const player = document.querySelector("dialog video");
        return !player.paused && player.currentTime > 0;
    });
    await view(2);
    await video.evaluate((v) => (v.currentTime = v.duration));
    await control("Replay").click();
    await control("Pause").waitFor();
    await video.evaluate((v) => (v.currentTime = v.duration));
    await control("Replay").waitFor();
    await video.click();
    await control("Pause").waitFor();
    assert(await video.evaluate((v) => v.currentTime < 1));
    await video.evaluate((v) => {
        Object.defineProperty(v, "volume", { get: () => 1, set: () => {} });
    });
    await control("Volume").press("ArrowLeft");
    assert(await control("Volume").isDisabled());
    await control("Mute").click();
    assert(await video.evaluate((v) => v.muted));
    await toggle.click();
    await reachable();
    await video.evaluate((v) => {
        window.previousPlayer = v;
    });
    await page.evaluate(() => window.openInspectionLibrary("other", true));
    await page.click('[aria-label="Edit Beach"]');
    await ready();
    await view(1);
    assert(await page.evaluate(() => window.previousPlayer.paused));
    await wheel(-400);
    await video.evaluate((v) => {
        window.holdOriginal = true;
        window.previousPlayer = v;
        v.dispatchEvent(new Event("error"));
    });
    await page.waitForFunction(() => !!window.finishOriginal);
    assert.equal(await bar.count(), 0);
    assert(await video.isHidden());
    await page.evaluate(() => {
        window.holdOriginal = false;
        window.openInspectionLibrary("final", true);
        window.finishOriginal();
    });
    await page.click('[aria-label="Edit Beach"]');
    await ready();
    await view(1);
    assert(
        await page.evaluate(
            () =>
                window.previousPlayer.paused &&
                !window.previousPlayer.hasAttribute("src"),
        ),
    );

    await page.setViewportSize({ width: 1280, height: 850 });
    await page.fill("input[name=title]", "Click test");
    await video.evaluate((v) => {
        v.pause();
        v.muted = true;
        v.volume = 0.4;
        v.currentTime = 1;
    });
    await page.waitForFunction(
        () => !document.querySelector("dialog video").seeking,
    );
    await video.evaluate((v) => {
        window.clickPlayer = v;
        window.clickReads = window.originalReads;
        window.transitions = [];
        v.addEventListener(
            "pointerdown",
            (event) => (window.videoPointerId = event.pointerId),
        );
        for (const name of ["play", "pause"])
            v.addEventListener(name, () => window.transitions.push(name));
    });
    async function transitions(...expected) {
        // Allow queued native playback events to follow the mouse release.
        const actual = await video.evaluate(async (v) => {
            await new Promise((resolve) =>
                requestAnimationFrame(() => requestAnimationFrame(resolve)),
            );
            return {
                retained:
                    v === window.clickPlayer &&
                    window.originalReads === window.clickReads &&
                    v.currentTime >= 1,
                events: window.transitions.splice(0),
                paused: v.paused,
                muted: v.muted,
                volume: v.volume,
            };
        });
        assert.deepEqual(actual, {
            retained: true,
            events: expected,
            paused: expected.at(-1) !== "play",
            muted: true,
            volume: 0.4,
        });
    }
    for (const fullscreen of [false, true]) {
        if (fullscreen) await toggle.click();
        const bounds = await frame.boundingBox();
        const x = Math.round(bounds.x + bounds.width / 2),
            y = Math.round(bounds.y + bounds.height / 2);
        for (const zoom of [1, 2, 10]) {
            if (zoom === 2) await wheel(-400, 15, 10);
            if (zoom === 10) await wheel(-1600);
            const start = await view(zoom);
            await page.mouse.click(x, y);
            await transitions("play");
            await page.mouse.move(x, y);
            await page.mouse.down();
            await page.mouse.move(x + 3, y + 4);
            await page.mouse.up();
            await transitions("pause");
            assert.deepEqual(await view(zoom), start);
            await page.mouse.move(x, y);
            await page.mouse.down();
            await page.mouse.move(x + 3, y);
            await page.mouse.move(x + 6, y);
            await page.mouse.move(x, y);
            await page.mouse.up();
            await transitions();
            near((await view(zoom)).x, start.x);
        }
        await page.mouse.down();
        await page.waitForTimeout(350);
        await page.mouse.up();
        await transitions();
        await page.keyboard.down("Shift");
        await page.mouse.down();
        await page.keyboard.up("Shift");
        await page.mouse.up();
        await transitions();
        await page.mouse.down();
        await page.keyboard.down("Shift");
        await page.mouse.up();
        await page.keyboard.up("Shift");
        await transitions();
        await page.mouse.down();
        await wheel(1600);
        await page.mouse.up();
        await transitions();
        await view(1);
        const fit = Math.min(bounds.width, (bounds.height * 16) / 9);
        if (bounds.width - fit > 12) {
            const left = Math.ceil(x - fit / 2);
            await page.mouse.click(left - 4, y);
            await transitions();
            await page.mouse.move(left + 1, y);
            await page.mouse.down();
            await page.mouse.move(left - 2, y);
            await page.mouse.up();
            await transitions();
        }
        await wheel(-400);
        await page.mouse.down();
        await wheel(-400);
        await page.mouse.up();
        await transitions();
        await view(4);
        await wheel(1600);
        await view(1);
        await page.mouse.down();
        await page.mouse.move(x + 1, y);
        await video.evaluate((v) =>
            v.releasePointerCapture(window.videoPointerId),
        );
        await page.mouse.up();
        await transitions();
        await page.mouse.click(x, y);
        await transitions("play");
        await page.mouse.click(x, y);
        await transitions("pause");
        assert.equal(await page.inputValue("input[name=title]"), "Click test");
        assert(!(await page.isChecked(".mg-original input")));
    }
}

async function checkRefresh(browser) {
    const context = await browser.newContext({
        viewport: { width: 768, height: 850 },
    });
    await markTest(context);
    const page = await context.newPage();
    page.setDefaultTimeout(6000);
    const blob = readFileSync("static-website/icon.svg");
    const sha256 = createHash("sha256").update(blob).digest("hex");
    const tone = readFileSync("test/fixtures/tone.webm");
    const rows = Array.from({ length: 100 }, (_, i) => ({
        id: String(i).padStart(3, "0"),
        title: "Photo " + i,
        name: "Long".repeat(50) + ".jpg",
        date: "2026-01-01",
        kind: "image",
        sequence: "1",
        revision: "a",
        thumbnails: { 320: { status: "ready", recipe: 1, sha256 } },
        tags: [],
        albums: [],
        category: "",
        rotation: 0,
    }));
    rows[21].kind = "video";
    let releaseSnapshot,
        fail = false;
    const snapshot = new Promise((resolve) => (releaseSnapshot = resolve));
    const reads = new Map();
    let changes = [];
    await context.route("https://refresh.invalid/**", async (route) => {
        const request = route.request();
        const path = new URL(request.url()).pathname;
        const headers = { "Access-Control-Allow-Origin": base };
        if (path === "/tone")
            return route.fulfill({
                headers,
                body: tone,
                contentType: "video/webm",
            });
        if (path.startsWith("/thumb/")) {
            const id = path.split("/").at(-1);
            reads.set(id, (reads.get(id) ?? 0) + 1);
            await new Promise((resolve) => setTimeout(resolve, 80));
            return route.fulfill({
                headers,
                status: fail && id === "001" ? 503 : 200,
                body: blob,
                contentType: "image/svg+xml",
            });
        }
        const json = {
            catalogId: "test",
            generation: "1",
            sequence: "1",
            categories: [],
            cursor: null,
        };
        if (path.endsWith("/media")) json.items = rows.slice(0, 40);
        if (path.endsWith("/snapshot")) {
            await snapshot;
            json.items = rows;
        }
        if (path.endsWith("/changes")) {
            json.items = changes;
            json.sequence =
                changes.at(-1)?.sequence ??
                new URL(request.url()).searchParams.get("after");
            changes = [];
        }
        if (path.endsWith("/media-urls")) {
            const { ids, variant } = request.postDataJSON();
            json.urls = Object.fromEntries(
                ids.map((id) => [
                    id,
                    variant === "original" && id === "021"
                        ? "https://refresh.invalid/tone"
                        : "https://refresh.invalid/thumb/" + id,
                ]),
            );
        }
        await route.fulfill({ json, headers });
    });
    await observeSearch(page);
    await page.goto(base);
    await page.waitForFunction(() => navigator.serviceWorker.controller);
    await page.fill("#label", "Family".repeat(10));
    await page.fill("#endpoint", "https://refresh.invalid");
    await page.fill("#key", "dummy");
    await page.click("#open");
    await page.waitForSelector("article img");
    await page.waitForSelector('article:has(input[value="002"]) img');
    await page.getByLabel("Items per page").first().selectOption("20");
    const next = page.locator(".mg-next");
    const first = page.locator("article").first();
    await first.locator("img").evaluate((image) => {
        window.retained = image;
        window.source = image.src;
        image.parentElement.focus();
    });
    await page.evaluate(
        () => (document.querySelector(".mg-grid").scrollTop = 50),
    );
    rows[0].title = "Updated";
    releaseSnapshot();
    await page.waitForSelector('[aria-label="Edit Updated"]');
    assert.deepEqual(
        await page.evaluate(() => ({
            connected: window.retained.isConnected,
            sameSource: window.source === window.retained.src,
            focused: document.activeElement === window.retained.parentElement,
            scroll: document.querySelector(".mg-grid").scrollTop,
        })),
        { connected: true, sameSource: true, focused: true, scroll: 50 },
    );
    assert.equal(reads.get("000"), 1);
    const refresh = () =>
        page.evaluate(() => window.dispatchEvent(new Event("focus")));
    const change = (i, sequence, patch) => {
        const media = { ...rows[i], ...patch, sequence, revision: sequence };
        rows[i] = media;
        changes = [{ sequence, media }];
    };
    fail = true;
    change(1, "2", {
        thumbnails: { 320: { status: "ready", recipe: 2, sha256 } },
    });
    await refresh();
    await page
        .locator("article")
        .nth(1)
        .getByText("Preview unavailable")
        .waitFor();
    fail = false;
    change(1, "3", { title: "Moved", date: "2026-02-02", rotation: 90 });
    await refresh();
    await first.locator('[aria-label="Edit Moved"] img').waitFor();
    assert.equal(reads.get("001"), 3);
    assert(
        await page.evaluate(() =>
            document.querySelectorAll("article")[1].contains(window.retained),
        ),
    );
    const changed = page.locator("article").nth(2);
    const entry = rows[2].thumbnails[320];
    for (const [sequence, preview] of [
        ["4", { ...entry, status: "pending" }],
        ["5", entry],
        ["6", { ...entry, sha256: "0".repeat(64) }],
        ["7", entry],
    ]) {
        change(2, sequence, { thumbnails: { 320: preview } });
        await refresh();
        if (preview === entry) await changed.locator("img").waitFor();
        else await changed.getByText("Preview unavailable").waitFor();
    }
    assert.equal(reads.get("002"), 2);
    await first.locator("button").first().click();
    assert.equal(await page.inputValue("dialog input[name=title]"), "Moved");
    await page.keyboard.press("Escape");
    for (const [index, start] of [
        [0, 21],
        [1, 41],
    ]) {
        await next.nth(index).hover();
        await page.mouse.down();
        const enabled = await page.evaluate(() => {
            window.dispatchEvent(new Event("focus"));
            return [...document.querySelectorAll("nav")].every(
                (nav) => !nav.inert,
            );
        });
        assert(enabled);
        await page.mouse.up();
        await page.waitForFunction(
            (expected) =>
                [...document.querySelectorAll("nav input")].every(
                    (input) => +input.value === expected,
                ),
            start,
        );
        await page.waitForLoadState("networkidle");
    }
    await page.focus(".mg-grid");
    await page.evaluate(() => {
        window.dispatchEvent(new Event("focus"));
        document.querySelector(".mg-grid").dispatchEvent(
            new KeyboardEvent("keydown", {
                key: "ArrowLeft",
                bubbles: true,
            }),
        );
    });
    assert.equal(
        await page.getByLabel("Jump to position").last().inputValue(),
        "21",
    );
    await first.locator("input").check();
    await page.evaluate(() => {
        const get = Storage.prototype.getItem;
        Storage.prototype.getItem = function (key) {
            if (key === "gallery.autoplaySound") throw Error("read failed");
            return get.call(this, key);
        };
        window.restoreRead = () => (Storage.prototype.getItem = get);
    });
    await page.click("#menu-trigger");
    await page.click("#open-settings");
    assert(await page.isChecked("#autoplay-sound"));
    await page.keyboard.press("Escape");
    await page.evaluate(() => {
        window.restoreRead();
        localStorage.setItem("gallery.autoplaySound", "0");
    });
    await checkSettings(page);
    const donation = "https://industrialcuriosity.com/p/donate";
    await context.route(donation, (route) =>
        route.fulfill({ contentType: "text/html", body: "Support" }),
    );
    await page.click("#menu-trigger");
    await page.click("#open-settings");
    const popup = context.waitForEvent("page");
    await page.click("#settings a");
    const support = await popup;
    await support.waitForLoadState();
    assert.equal(support.url(), donation);
    assert(await support.evaluate(() => !window.opener && !document.referrer));
    await support.close();
    assert(!(await page.isChecked("#autoplay-sound")));
    await page.keyboard.press("Escape");
    assert(await first.locator("input").isChecked());
    for (const selector of [
        '[aria-label="Edit Photo 21"]',
        'article:has(input[value="021"]) .mg-expand',
    ]) {
        await page.click(selector);
        await page.waitForFunction(() => {
            const v = document.querySelector("dialog video");
            return v?.muted && v.currentTime > 0 && !v.paused;
        });
        await page.keyboard.press("Escape");
    }
    await checkZoomedGallery(page);
    await page.evaluate(() => {
        document.querySelector("#upgrade").hidden = false;
        const libraries = document.querySelector("#libraries");
        libraries.hidden = false;
        document.querySelector("#usage").hidden = false;
        document.querySelector("#usage button").textContent = "123.45 TB";
    });
    // Exercise a reserved scrollbar and an overlay that covers the page edge.
    await page.addStyleTag({
        content: `
        html { overflow-y: scroll; }
        html::-webkit-scrollbar, .mg-grid::-webkit-scrollbar { width: 16px; }
        html::-webkit-scrollbar-thumb, .mg-grid::-webkit-scrollbar-thumb { background: #666; }
        html.overlay::-webkit-scrollbar, html.overlay .mg-grid::-webkit-scrollbar { width: 0; }
        html.overlay body::after {
            content: "";
            position: fixed;
            inset: 0 0 0 auto;
            width: 16px;
            background: #666;
            z-index: 100;
        }
    `,
    });
    for (const overlay of [false, true]) {
        await page.evaluate((enabled) => {
            document.documentElement.classList.toggle("overlay", enabled);
        }, overlay);
        for (const width of [320, 390, 476, 640, 641, 768, 1024, 1280]) {
            const anchor = await page.evaluate(() => {
                const top = document.querySelector(".mg-grid").getBoundingClientRect().top;
                return [...document.querySelectorAll("article")].find(
                    (card) => card.getBoundingClientRect().bottom > top,
                ).querySelector("input").value;
            });
            await page.setViewportSize({ width, height: 850 });
            await page.click("#menu-trigger");
            const layout = await page.evaluate((id) => {
                const grid = document.querySelector(".mg-grid");
                const box = grid.getBoundingClientRect();
                const card = grid.querySelector('input[value="' + id + '"]').closest("article");
                const rect = card.getBoundingClientRect();
                return {
                    visible: rect.bottom > box.top && rect.top < box.bottom,
                    columns: getComputedStyle(grid).gridTemplateColumns.split(" ").length,
                    width: rect.width,
                    targets: [...grid.querySelectorAll(".mg-expand, summary")].every((button) => {
                        const target = button.getBoundingClientRect();
                        return target.width >= 24 && target.height >= 24;
                    }),
                };
            }, anchor);
            assert(layout.visible && layout.targets, JSON.stringify(layout));
            assert(layout.width >= 140 && layout.width <= 210, JSON.stringify(layout));
            if (width === 320 || width === 390)
                assert.equal(layout.columns, width === 320 ? 1 : 2);
            const bounds = await page.evaluate(() => {
                const root = document.documentElement;
                const grid = document.querySelector(".mg-grid");
                const controls = document.querySelectorAll(
                    "#mast button,#libraries,.mg-tools > *,.mg-selection button,nav > *,article .mg-expand,article summary",
                );
                const pageRight = Math.min(root.clientWidth, innerWidth - 16);
                const gridRight = grid.getBoundingClientRect().right - 16;
                return {
                    scrollbar: innerWidth - root.clientWidth,
                    pageOverflow: root.scrollWidth - root.clientWidth,
                    gridOverflow: grid.scrollWidth - grid.clientWidth,
                    gridScrolls: grid.scrollHeight > grid.clientHeight,
                    gridScrollbar: grid.offsetWidth - grid.clientWidth,
                    clipped: [...controls]
                        .filter((el) => {
                            const box = el.getBoundingClientRect();
                            const right = grid.contains(el)
                                ? gridRight
                                : pageRight;
                            return (
                                box.width &&
                                (box.left < 6 || box.right > right - 6)
                            );
                        })
                        .map(
                            (el) =>
                                el.id ||
                                el.getAttribute("aria-label") ||
                                el.tagName,
                        ),
                };
            });
            assert.deepEqual(
                bounds,
                {
                    scrollbar: overlay ? 0 : 16,
                    pageOverflow: 0,
                    gridOverflow: 0,
                    gridScrolls: true,
                    gridScrollbar: overlay ? 0 : 16,
                    clipped: [],
                },
                "gallery gutters at " + width + " overlay=" + overlay,
            );
            await page.keyboard.press("Escape");
        }
    }
    await page.click('article:has(input[value="021"]) .mg-expand');
    await page.waitForFunction(
        () => document.querySelector("dialog video")?.videoWidth,
    );
    await page.locator("dialog video").evaluate((v) => {
        window.lockedPlayer = v;
        v.dispatchEvent(
            new WheelEvent("wheel", {
                deltaY: -400,
                clientX: innerWidth / 2,
                clientY: innerHeight / 2,
            }),
        );
    });
    await page.waitForSelector(".mg-playback");
    await page.evaluate(() => document.querySelector("#switch").click());
    await page.waitForFunction(
        () =>
            window.lockedPlayer.paused &&
            !document.querySelector("dialog video,.mg-playback"),
    );
    await page.close();
    const reopened = await context.newPage();
    reopened.setDefaultTimeout(7000);
    await reopened.goto(base);
    await reopened.fill("#key", "dummy");
    // Suspend the initial recovery check until a real online thumbnail
    // renders. The cached index must take over when recovery resumes.
    await reopened.evaluate(() => {
        const request = navigator.locks.request.bind(navigator.locks);
        const waiting = new Promise((resolve) => (window.resumeRecovery = resolve));
        navigator.locks.request = (name, ...args) =>
            name.endsWith(":batch")
                ? waiting.then(() => request(name, ...args))
                : request(name, ...args);
    });
    await reopened.click("#open");
    await reopened.waitForSelector("article img");
    assert.match(await reopened.textContent("#status"), /Checking unfinished edits/);
    assert.equal(await reopened.evaluate(() =>
        window.dispatchEvent(new Event("beforeunload", { cancelable: true })),
    ), true);
    await reopened.evaluate(() => window.resumeRecovery());
    await reopened.waitForSelector(".mg-count:has-text('100 in library')");
    assert.equal(await reopened.textContent("#status"), "");
    await reopened.locator("article > button:first-child").first().click();
    await reopened.fill("dialog input[name=title]", "Unsaved draft");
    assert.equal(await reopened.evaluate(() =>
        window.dispatchEvent(new Event("beforeunload", { cancelable: true })),
    ), false);
    await context.close();
}

async function checkNavigation(browser) {
    const context = await browser.newContext({ hasTouch: true });
    await markTest(context);
    const page = await context.newPage();
    page.setDefaultTimeout(6000);
    const errors = [];
    page.on("pageerror", (error) => errors.push(error.message));
    await observeSearch(page);
    await page.goto(base);
    await page.waitForFunction(() => navigator.serviceWorker.controller);
    async function setup() {
        await page.evaluate(async () => {
            const script = document.querySelector("script[type=module]").src;
            const { mount } = await import(new URL("manager.mjs", script));
            const { library } = await import(new URL("library.mjs", script));
            const root = document.querySelector("#gallery");
            document.querySelector("#setup").hidden = true;
            root.hidden = false;
            let manager, controller;
            window.openFixture = (id, start = 0, capable = true) => {
                controller?.abort();
                manager?.destroy();
                controller = new AbortController();
                window.manyAlbums = id === "albums";
                const key = "gallery.view." + id;
                sessionStorage[key] ??= JSON.stringify({
                    version: 2,
                    fixed: 20,
                    start,
                    sort: [["title", 1]],
                    size: "Small",
                });
                const config = {
                    id,
                    catalogId: "fixture",
                    generation: "1",
                    capabilities: capable ? ["download-original"] : [],
                };
                window.requests ??= [];
                const data = library(
                    config,
                    async (path, body) => {
                        window.requests.push({ path, body });
                        if (window.signFailure) throw Error("Unavailable");
                        if (window.delaySign)
                            await new Promise(
                                (resolve) => (window.releaseSign = resolve),
                            );
                        const url = window.invalidLink
                            ? "http://unsafe.invalid"
                            : "https://media.invalid/" +
                              body.ids[0] +
                              "?signature=" +
                              window.requests.length;
                        return { urls: { [body.ids[0]]: url } };
                    },
                    controller.signal,
                    () => {},
                );
                window.holdRecovery = () => {
                    window.recovery = manager
                        .recover(
                            () =>
                                new Promise((resolve, reject) => {
                                    window.rejectRecovery = () =>
                                        reject(Error("offline"));
                                }),
                        )
                        .catch((error) => error.message);
                };
                manager = mount(root, {
                    ...data,
                    photo: async () => null,
                    preview: async (item) => {
                        if (id !== "delayed" || item.id !== "000") return null;
                        return new Promise((resolve) => {
                            window.finishPreview = () => resolve(window.lateUrl);
                        });
                    },
                    original: async () => null,
                });
            };
            window.publish = (
                count,
                complete = false,
                dates,
                trash = false,
                photoName = "hill.jpg",
            ) => {
                manager.update(
                    Array.from({ length: count }, (_, i) => ({
                        id: String(i).padStart(3, "0"),
                        name: i ? "clip.webm" : photoName,
                        title: String(i).padStart(3, "0"),
                        kind: i === 1 ? "video" : "image",
                        date: dates?.[i] ?? "2024-03-15T00:15:00+02:00",
                        cloudTrashed: trash,
                        size: 10,
                        tags: [],
                        albums: window.manyAlbums && i === 0
                            ? Array.from({ length: 3000 }, (_, n) => ({
                                key: "album " + n, label: "Album " + n, copy: 0,
                            }))
                            : [],
                        description: "",
                        category: "",
                        rotation: 0,
                    })),
                    complete,
                );
            };
        });
    }
    await setup();
    const open = (id, start) =>
        page.evaluate((args) => window.openFixture(...args), [id, start]);
    async function publish(count, complete = false) {
        await page.evaluate(
            (args) => window.publish(...args),
            [count, complete],
        );
        await page.waitForFunction(
            (expected) =>
                document
                    .querySelector(".mg-count")
                    .textContent.startsWith(expected),
            (complete ? "" : "Partial results · ") + count + " matches",
        );
    }
    const ids = (start, count = 20) =>
        Array.from({ length: count }, (_, i) =>
            String(start + i).padStart(3, "0"),
        );
    const cards = page.locator("article input");
    const visible = () =>
        cards.evaluateAll((nodes) => nodes.map((n) => n.value));
    async function position(start, count = 20) {
        assert.deepEqual(await visible(), ids(start, count));
        assert.deepEqual(
            await page
                .locator("nav input")
                .evaluateAll((nodes) => nodes.map((n) => Number(n.value))),
            Array(4).fill(start + 1),
        );
    }
    await page.evaluate(() => {
        window.lateUrl = URL.createObjectURL(new Blob(["late"]));
        const revoke = URL.revokeObjectURL;
        window.retired = [];
        URL.revokeObjectURL = (url) => {
            window.retired.push(url);
            revoke(url);
        };
    });
    await open("delayed");
    await publish(1, true);
    await page.waitForFunction(() => Boolean(window.finishPreview));
    await open("sync");
    await page.evaluate(() => window.finishPreview());
    assert(await page.evaluate(() =>
        window.retired.length === 1 && window.retired[0] === window.lateUrl,
    ));
    await publish(80);
    const next = page.locator(".mg-next").first();
    await next.hover();
    await page.mouse.down();
    await page.evaluate(() => window.publish(81));
    await page.waitForFunction(() => window.matchCount === 81);
    assert.match(await page.innerText(".mg-count"), /80 matches/);
    await page.mouse.up();
    await position(20);
    await next.hover();
    await page.mouse.down();
    await page.evaluate(() => window.publish(82));
    await page.mouse.move(1, 1);
    await page.mouse.up();
    await page.waitForSelector('.mg-count:text("82 matches")');
    await position(20);
    await page.setViewportSize({ width: 900, height: 720 });
    const bottom = page.locator(".mg-next").last();
    await bottom.hover();
    await page.mouse.down();
    await page.evaluate(() => window.publish(83, true));
    await page.waitForFunction(() => window.matchCount === 83);
    assert.match(await page.innerText(".mg-count"), /82 matches/);
    await page.mouse.up();
    await position(40);
    await page.getByText("Select page", { exact: true }).click();
    assert.deepEqual(
        await page
            .locator("article input:checked")
            .evaluateAll((nodes) => nodes.map((n) => n.value)),
        ids(40),
    );
    await page.getByText("Clear selection").click();
    for (const [event, count] of [
        ["pointercancel", 84],
        ["blur", 85],
    ]) {
        await bottom.hover();
        await page.mouse.down();
        await page.evaluate((n) => window.publish(n), count);
        await page.waitForFunction((n) => window.matchCount === n, count);
        await page.evaluate(
            (type) => window.dispatchEvent(new Event(type)),
            event,
        );
        await page.waitForFunction(
            (n) =>
                document
                    .querySelector(".mg-count")
                    .textContent.includes(n + " matches"),
            count,
        );
        await page.mouse.move(1, 1);
        await page.mouse.up();
        await position(40);
    }
    await page.locator(".mg-previous").first().click();
    await position(20);
    await publish(120, true);
    await position(20);
    await page.evaluate(() => window.holdRecovery());
    assert(await page.locator(".mg-selection").evaluate((el) => el.inert));
    await next.click();
    await position(40);
    await page.focus(".mg-grid");
    await page.keyboard.press("ArrowLeft");
    await position(20);
    assert.equal(
        await page.evaluate(() => {
            window.rejectRecovery();
            return window.recovery;
        }),
        "offline",
    );
    assert(!(await page.locator(".mg-selection").evaluate((el) => el.inert)));
    await publish(0, true);
    assert.equal(await page.innerText(".mg-grid"), "No matches");
    assert.deepEqual(await page.locator("nav .mg-range").allTextContents(), [
        "0 results", "0 results",
    ]);
    assert.equal(await page.locator("nav input:enabled").count(), 0);
    await open("albums");
    await page.evaluate(() => window.publish(83, true));
    await page.waitForSelector("article");
    const album = page.locator("input[name=album]");
    await album.fill("lBuM 2999");
    await page.getByRole("option", { name: "Album 2999" }).waitFor();
    assert(!new URL(page.url()).searchParams.has("album"));
    await album.press("ArrowDown");
    assert(await album.getAttribute("aria-activedescendant"));
    await album.press("Enter");
    await page.waitForFunction(() => document.querySelectorAll("article").length === 1);
    assert.equal(new URL(page.url()).searchParams.get("album"), "album 2999");
    await album.fill("unmatched");
    await page.waitForSelector('.mg-album-popup :text-is("No matches")');
    await album.press("Escape");
    assert.equal(await album.inputValue(), "Album 2999");
    await page.getByRole("button", { name: "Clear album" }).tap();
    await page.waitForFunction(() => document.querySelectorAll("article").length === 20);
    await page.getByRole("button", { name: "Last", exact: true }).first().click();
    assert.deepEqual(await page.locator("nav .mg-range").allTextContents(), [
        "64–83 of 83", "64–83 of 83",
    ]);
    await page.locator(".mg-previous").last().click();
    await position(60);
    await open("gestures");
    await publish(80);
    const toggle = { modifiers: ["ControlOrMeta"] };
    for (const index of [0, 1]) {
        const target = page
            .locator("article")
            .nth(1)
            .locator("button")
            .nth(index);
        await target.click(toggle);
        assert(await cards.nth(1).isChecked());
        await target.click(toggle);
        assert(!(await cards.nth(1).isChecked()));
        assert.equal(await page.locator("#gallery dialog").count(), 0);
    }
    await cards.nth(1).press("Space");
    await next.click();
    await cards.nth(4).click();
    await page.locator(".mg-previous").last().click();
    await cards.nth(17).click({ modifiers: ["Shift"] });
    await next.click();
    await page
        .locator("article")
        .nth(6)
        .locator("button")
        .nth(1)
        .click({ modifiers: ["ControlOrMeta", "Shift"] });
    await publish(100, true);
    const saved = await page.evaluate(() =>
        JSON.parse(sessionStorage["gallery.selection.gestures"]),
    );
    assert.deepEqual(saved.ids.sort(), ["001", ...ids(17, 10)]);
    assert.equal(saved.anchor, 0);
    await cards.nth(6).click(toggle);
    assert(!(await cards.nth(6).isChecked()));
    await page.getByText("Clear selection").click();
    await cards.nth(8).click({ modifiers: ["Shift"] });
    assert.equal(await page.locator("article input:checked").count(), 1);
    await open("restore", 80);
    await publish(40);
    await position(20);
    await page.getByText("Select page", { exact: true }).click();
    const selection = (id) =>
        page.evaluate(
            (key) => JSON.parse(sessionStorage["gallery.selection." + key]),
            id,
        );
    assert.deepEqual((await selection("restore")).ids, ids(20));
    assert.equal((await selection("restore")).anchor, 20);
    await publish(120, true);
    await position(80);
    await open("override", 80);
    await publish(40);
    await page.focus(".mg-grid");
    await page.keyboard.press("ArrowLeft");
    await publish(120, true);
    await position(0);
    await open("restore");
    await publish(120, true);
    await position(80);
    await publish(67, true);
    await position(47);
    await page.locator(".mg-previous").last().click();
    await position(40);
    await publish(105);
    const jump = page.getByLabel("Jump to position").first();
    await jump.fill("31");
    await publish(106);
    await jump.press("Enter");
    await position(30);
    await page.locator("nav input[type=range]").last().press("ArrowRight");
    await publish(107);
    await position(31);
    await page.getByLabel("Items per page").first().selectOption("50");
    await publish(108);
    await position(0, 50);

    const dates = [
        "2017-01-01T00:00:00Z",
        "2018-04-12T00:15:00+02:00",
        "2019-06-02T00:00:00Z",
        "0001-01-01T00:00:00.000000000Z",
    ];
    async function calendar() {
        await open("dates");
        await page.evaluate(
            (dates) => window.publish(dates.length, true, dates),
            dates,
        );
        await page.click(".mg-tools summary");
    }
    const matches = async (expected) => {
        await page.waitForFunction(
            (n) => document.querySelectorAll("article").length === n,
            expected.length,
        );
        assert.deepEqual(await visible(), expected);
    };
    const from = page.locator("[name=from]"),
        to = page.locator("[name=to]");
    const day = "2018-04-12";
    const focusDay = async (value) => {
        assert.equal(
            await page.evaluate(() =>
                document.activeElement.getAttribute("aria-label"),
            ),
            value,
        );
    };
    const choose = (label) =>
        page
            .getByLabel("Choose " + label + " date", { exact: true })
            .first()
            .click();
    await calendar();
    await matches(ids(0, 4));
    await choose("From");
    await focusDay("2019-06-02");
    await page.keyboard.press("Escape");
    await from.fill("2018-02-30");
    await from.press("Enter");
    assert.equal(await from.getAttribute("aria-invalid"), "true");
    await matches(ids(0, 4));
    await from.fill(day);
    await from.press("Enter");
    assert.equal(await from.inputValue(), day);
    assert.equal(await from.getAttribute("aria-invalid"), "false");
    await matches(["001", "002"]);
    await cards.first().check();
    await choose("To");
    await focusDay(day);
    await page.keyboard.press("ArrowDown");
    await focusDay("2018-04-19");
    await page.keyboard.press("PageUp");
    await focusDay("2018-03-19");
    await page.getByLabel("Next year").click();
    await focusDay("2019-03-19");
    await page
        .locator(".mg-calendar")
        .getByText("Cancel", { exact: true })
        .click();
    assert.equal(await to.inputValue(), "");
    assert(await cards.first().isChecked());
    await context.setOffline(true);
    await page.reload();
    await page.waitForSelector("#offline[open]");
    assert.equal(new URL(page.url()).searchParams.get("from"), day);
    await context.setOffline(false);
    await page.waitForSelector("#offline", { state: "hidden" });
    await setup();
    await calendar();
    await matches(["001", "002"]);
    assert.equal(await to.inputValue(), "");
    await choose("To");
    await focusDay(day);
    await page.keyboard.press("Space");
    await matches(["001"]);
    await page.getByLabel("Clear From date").click();
    await matches(["000", "001"]);
    await choose("From");
    await focusDay(day);
    await page.keyboard.press("Enter");
    await matches(["001"]);
    await to.fill("2019-06-02");
    await to.press("Tab");
    await matches(["001", "002"]);
    await choose("From");
    await focusDay(day);
    await page.mouse.click(2, 2);
    await page.getByLabel("Clear From date").click();
    await choose("From");
    await focusDay("2019-06-02");
    await page.keyboard.press("Escape");
    await checkMenus(page, context);
    assert.deepEqual(errors, []);
    await context.close();
}

async function checkMenus(page, context) {
    const photos = readFileSync("static-website/icon.svg");
    const video = readFileSync("test/fixtures/65-seconds.webm");
    const received = [];
    await context.route("https://media.invalid/**", async (route) => {
        const request = route.request();
        const headers = await request.allHeaders();
        assert(!headers.authorization && !headers.referer && !headers.cookie);
        received.push(request.url());
        const clip = new URL(request.url()).pathname === "/001";
        await route.fulfill({
            body: clip ? video : photos,
            contentType: "application/octet-stream",
            headers: {
                "Content-Disposition":
                    'attachment; filename="' +
                    (clip ? "001.webm" : "20240315 000.jpg") +
                    '"',
            },
        });
    });
    const trigger = page.locator("article .mg-menu summary").first();
    const editor = page.locator("dialog .mg-menu summary");
    const download = page.locator(
        '.mg-menu[open] [aria-label="Download original"]',
    );
    const requests = () => page.evaluate(() => window.requests);
    async function transfer(control, filename, bytes) {
        const event = page.waitForEvent("download");
        await control.tap();
        const file = await event;
        assert.equal(file.suggestedFilename(), filename);
        assert.deepEqual(readFileSync(await file.path()), bytes);
    }
    async function checkBounds(trash) {
        const menu = page.locator(".mg-menu[open]");
        await menu.locator("button").first().waitFor();
        await page.evaluate(
            () =>
                new Promise((resolve) =>
                    requestAnimationFrame(() =>
                        requestAnimationFrame(() => resolve()),
                    ),
                ),
        );
        const controls = await menu.evaluate((el) => {
            const bounds = el
                .closest(".mg-full,.mg-stage,.mg-grid")
                .getBoundingClientRect();
            return [...el.querySelectorAll("button")].map((button) => {
                const box = button.getBoundingClientRect();
                return {
                    label: button.title,
                    visible:
                        box.width > 0 &&
                        box.height > 0 &&
                        box.top >= Math.max(0, bounds.top) - 1 &&
                        box.left >= Math.max(0, bounds.left) - 1 &&
                        box.bottom <=
                            Math.min(innerHeight, bounds.bottom) + 1 &&
                        box.right <= Math.min(innerWidth, bounds.right) + 1 &&
                        button.contains(
                            document.elementFromPoint(
                                box.x + box.width / 2,
                                box.y + box.height / 2,
                            ),
                        ),
                };
            });
        });
        if (controls.some((control) => !control.visible))
            console.error(
                "Menu clipping",
                await menu.evaluate((el) => ({
                    viewport: [innerWidth, innerHeight],
                    container: el
                        .closest(".mg-full,.mg-stage,.mg-grid")
                        .getBoundingClientRect()
                        .toJSON(),
                    trigger: el.firstChild.getBoundingClientRect().toJSON(),
                    actions: el.lastChild.getBoundingClientRect().toJSON(),
                })),
            );
        assert.deepEqual(
            controls,
            [
                "Rotate left",
                "Rotate right",
                "Download original",
                trash ? "Restore" : "Trash",
            ].map((label) => ({ label, visible: true })),
        );
    }
    async function dismiss(control) {
        await page.keyboard.press("Escape");
        assert(await control.evaluate((el) => el === document.activeElement));
    }
    const portrait = { width: 320, height: 640 },
        landscape = { width: 640, height: 320 };
    for (const trash of [false, true]) {
        await page.evaluate((trash) => {
            window.openFixture(trash ? "trash" : "actions");
            window.publish(2, true, undefined, trash, "long-file-name-".repeat(20) + ".jpg");
        }, trash);
        if (trash) await page.selectOption("[name=status]", "trash");
        await trigger.waitFor();
        for (const viewport of [
            { width: 1280, height: 850 },
            portrait,
            landscape,
        ]) {
            await page.setViewportSize(viewport);
            await trigger.tap();
            await checkBounds(trash);
            if (viewport === portrait) {
                await page.setViewportSize(landscape);
                await checkBounds(trash);
                await page.setViewportSize(portrait);
                await checkBounds(trash);
            }
            await dismiss(trigger);
            await page.click("article > button:first-child");
            await editor.press("Enter");
            await checkBounds(trash);
            await dismiss(editor);
            await page.click("dialog .mg-expand");
            await checkViewerControls(page);
            await editor.tap();
            await checkBounds(trash);
            if (viewport === portrait) {
                for (const width of [1280, 641, 640, 639, 480, 320, 280, 640]) {
                    await page.setViewportSize({ width, height: landscape.height });
                    await checkBounds(trash);
                    await checkViewerControls(page);
                }
            }
            await dismiss(editor);
            await page.locator('dialog [aria-label="Close"]').tap();
            await page
                .locator("#gallery dialog")
                .waitFor({ state: "detached" });
        }
    }
    assert.deepEqual(await requests(), []);
    await page.setViewportSize(portrait);
    await page.locator("article .mg-menu summary").last().tap();
    await transfer(download, "001.webm", video);
    await page.locator("article input").first().check();
    await page.click("article > button:first-child");
    await page.fill("dialog [name=title]", "Unsaved title");
    await page.click("dialog .mg-expand");
    await context.setOffline(true);
    await page.waitForSelector("#offline[open]");
    await page.keyboard.press("Escape");
    assert(await page.isVisible("#offline"));
    assert.equal((await requests()).length, 1);
    await context.setOffline(false);
    await page.waitForSelector("#offline", { state: "hidden" });
    await page.evaluate(() => (window.signFailure = true));
    await editor.tap();
    await download.tap();
    const retry = page.getByText("Retry download", { exact: true });
    await retry.waitFor();
    await page.evaluate(() => {
        window.signFailure = false;
        window.invalidLink = true;
    });
    await retry.click();
    assert.equal(received.length, 1);
    await page.evaluate(() => (window.invalidLink = false));
    await transfer(retry, "20240315 000.jpg", photos);
    await page.click("dialog .mg-expand");
    assert.equal(await page.inputValue("dialog [name=title]"), "Unsaved title");
    assert(await page.locator(".mg-original input").isChecked());
    assert(await page.getByText("Undo", { exact: true }).isDisabled());
    assert.equal(await page.inputValue("[name=status]"), "trash");
    const signed = await requests();
    assert.deepEqual(
        signed,
        ["001", "000", "000", "000"].map((id) => ({
            path: "media-urls",
            body: {
                ids: [id],
                variant: "download",
                catalogId: "fixture",
                generation: "1",
            },
        })),
    );
    assert.equal(received.length, 2);
    assert(
        await page.evaluate(async () => {
            const cache = await caches.match(
                "https://media.invalid/000?signature=4",
            );
            return (
                !cache &&
                !JSON.stringify([localStorage, sessionStorage]).includes(
                    "media.invalid",
                )
            );
        }),
    );
    await page.fill("dialog [name=title]", "000");
    await page.keyboard.press("Escape");
    await page.evaluate(() => (window.delaySign = true));
    await trigger.tap();
    await download.tap();
    await page.waitForFunction(() => Boolean(window.releaseSign));
    await page.evaluate(() => {
        window.openFixture("old", 0, false);
        window.publish(1, true);
        window.releaseSign();
    });
    await trigger.tap();
    assert.equal(await download.count(), 0);
    assert.equal(await page.locator(".mg-menu[open] button").count(), 3);
    assert.equal(received.length, 2);
    assert.equal((await requests()).length, 5);
}

async function checkConnectorReset(browser, width) {
    const context = await browser.newContext({
        viewport: { width, height: 850 },
    });
    await markTest(context);
    const endpoint = "https://credentials.invalid";
    const requests = [];
    let release, started;
    const delayed = new Promise((resolve) => (release = resolve));
    const waiting = new Promise((resolve) => (started = resolve));
    await context.route(endpoint + "/**", async (route) => {
        const req = route.request();
        const auth = req.headers().authorization;
        requests.push([req.url(), req.postData(), auth]);
        if (auth === "Bearer delayed-key") {
            started();
            await delayed;
        }
        if (auth === "Bearer echo-key")
            return route.fulfill({
                status: 500,
                headers: { "Access-Control-Allow-Origin": base },
                json: { error: auth },
            });
        await route.fulfill({
            status: auth === "Bearer revoked-key" ? 403 : 200,
            headers: { "Access-Control-Allow-Origin": base },
            json: {
                catalogId: auth === "Bearer changed-key" ? "other" : "test",
                generation: "1",
                sequence: "1",
                items: [],
                categories: [],
            },
        });
    });
    const page = await context.newPage();
    page.setDefaultTimeout(6000);
    await page.goto(base);
    const records = () =>
        page.evaluate(() => JSON.parse(localStorage.libraries));
    const submit = async (key) => {
        await page.fill("#key", key);
        await page.click("#open");
    };
    const protect = async (pass) => {
        await page.fill("#new-pass", pass);
        await page.click("#confirm-key");
    };
    const unlock = async (pass) => {
        await page.fill("#pass", pass);
        await page.click("#open");
    };
    await page.fill("#label", "Family");
    // Check both name-based fill and managers that pair a password with
    // the nearest preceding text, email or telephone field.
    const loginPair = () => page.evaluate(() => {
        const fields = [...document.querySelectorAll("#connect input")].filter(
            (field) => !field.disabled && !field.readOnly && field.checkVisibility(),
        );
        const password = fields.findIndex((field) => field.type === "password");
        const candidates = fields.slice(0, password).filter((field) =>
            ["text", "email", "tel"].includes(field.type),
        );
        return [...candidates, fields[password]].map((field) => [
            field.id, field.name, field.type, field.autocomplete,
        ]);
    });
    const expectedPair = [
        ["endpoint", "username", "text", "username"],
        ["key", "password", "password", "current-password"],
    ];
    assert.deepEqual(await loginPair(), expectedPair);
    assert.equal(await page.getAttribute("#endpoint", "inputmode"), "url");
    await page.evaluate((url) => {
        const fields = document.querySelector("#connect").elements;
        fields.namedItem("username").value = url;
        fields.namedItem("password").value = "first-key";
    }, endpoint);
    assert.equal(await page.inputValue("#label"), "Family");
    assert(!(await page.isChecked("#remember")));
    assert(await page.isDisabled("#pass"));
    await page.check("#remember");
    await protect("first-passphrase");
    assert.equal(requests.length, 0);
    await page.click("#open");
    await page.waitForSelector("#menu-trigger");
    await lockLibrary(page);
    const original = await records();
    assert(await page.isDisabled("#key"));
    await unlock("wrong-passphrase");
    await page.waitForSelector('#status:text("Check the passphrase")');
    await page.click("#reset-pass");
    assert.equal(await page.inputValue("#pass"), "");
    assert.deepEqual(await loginPair(), expectedPair);
    await page.fill("#endpoint", endpoint + "/different");
    const before = requests.length;
    await submit("rotated-key");
    await page.waitForSelector('#status:text("separate connection")');
    assert.equal(requests.length, before);
    await page.click("#cancel-reset");
    await page.click("#reset-pass");
    await submit("revoked-key");
    await page.waitForSelector('#status:text("rejected")');
    await submit("echo-key");
    await page.waitForSelector('#status:text("Could not verify")');
    assert.doesNotMatch(await page.textContent("#status"), /echo-key/);
    await submit("changed-key");
    await page.waitForSelector('#status:text("identity changed")');
    await submit("delayed-key");
    await waiting;
    await page.evaluate(() =>
        document.querySelector("#connect").requestSubmit(),
    );
    await page.selectOption("#saved", "");
    assert.equal(await page.inputValue("#key"), "");
    release();
    await page.selectOption("#saved", original[0].id);
    await page.click("#reset-pass");
    await context.setOffline(true);
    await page.waitForSelector("#offline");
    await context.setOffline(false);
    await page.waitForSelector("#offline", { state: "hidden" });
    await submit("rotated-key");
    await page.waitForSelector("#protection");
    await page.evaluate(() => {
        document.querySelector("#new-pass").value = "short";
        document.querySelector("#protect").requestSubmit();
    });
    assert(await page.isVisible("#protection"));
    await protect("short");
    assert(await page.isVisible("#protection"));
    assert(await page.isHidden("#plaintext"));
    await page.click("#cancel-key");
    await page.click("#reset-pass");
    await submit("rotated-key");
    await page.waitForSelector("#protection");
    await page.evaluate(() => {
        const set = Storage.prototype.setItem;
        Storage.prototype.setItem = function (name, value) {
            if (name === "libraries") {
                Storage.prototype.setItem = set;
                throw new DOMException("full", "QuotaExceededError");
            }
            return set.call(this, name, value);
        };
    });
    await protect("next-passphrase");
    await page.waitForSelector('#status:text("Could not save")');
    assert.deepEqual(await records(), original);
    await submit("rotated-key");
    await page.waitForSelector("#protection");
    const other = await context.newPage();
    await other.goto(base);
    await other.click("#reset-pass");
    await other.fill("#key", "rotated-key");
    await other.click("#open");
    await other.fill("#new-pass", "next-passphrase");
    await other.click("#confirm-key");
    await other.waitForSelector("#menu-trigger");
    await page.waitForSelector("#pass");
    assert(await page.isHidden("#protection"));
    const [updated] = await records();
    assert.notDeepEqual(updated.encrypted, original[0].encrypted);
    assert.deepEqual(await records(), [
        { ...original[0], encrypted: updated.encrypted },
    ]);
    await lockLibrary(other);
    await unlock("first-passphrase");
    await page.waitForSelector('#status:text("Check the passphrase")');
    await unlock("next-passphrase");
    await page.waitForSelector("#menu-trigger");
    assert.equal(requests.at(-1)[2], "Bearer rotated-key");
    await lockLibrary(page);
    await page.click("#reset-pass");
    await submit("rotated-key");
    await page.waitForSelector("#protection");
    // Fail tab setup after the replacement was committed.
    await page.evaluate(() => {
        const set = Storage.prototype.setItem;
        Storage.prototype.setItem = function (name, value) {
            if (name.startsWith("gallery.key.")) {
                Storage.prototype.setItem = set;
                throw new DOMException("full", "QuotaExceededError");
            }
            return set.call(this, name, value);
        };
    });
    await protect("last-passphrase");
    await page.waitForSelector('#status:text("Passphrase saved")');
    await unlock("last-passphrase");
    await page.waitForSelector("#menu-trigger");
    await lockLibrary(page);
    await page.click("#reset-pass");
    await submit("rotated-key");
    await page.waitForSelector("#protection");
    other.once("dialog", (dialog) => dialog.accept());
    await other.click("#forget");
    await page.waitForSelector("#label:not([readonly])");
    assert(await page.isHidden("#protection"));
    assert.deepEqual(await records(), []);
    assert.equal(
        requests.filter(([, , auth]) => auth === "Bearer delayed-key").length,
        1,
    );
    assert.doesNotMatch(JSON.stringify(requests), /passphrase/);
    for (const [url, body] of requests) assert.doesNotMatch(url + body, /-key/);
    await context.close();
    console.log("Connector reset passed at", width, "px");
}

async function checkPermanentDeletion(browser) {
    const context = await browser.newContext();
    await markTest(context);
    const blob = readFileSync("static-website/icon.svg");
    const sha256 = createHash("sha256").update(blob).digest("hex");
    const items = Array.from({ length: 25 }, (_, n) => ({
        id: n.toString(16).padStart(64, "0"),
        name: (n < 3 ? "Visible" : "Hidden") + n + ".jpg",
        kind: "image",
        size: 10000000,
        sequence: "1",
        revision: "first",
        cloudTrashed: true,
        thumbnails: { 320: { status: "ready", sha256, recipe: 1 } },
    }));
    const submissions = [];
    const changes = [];
    await context.route("https://purge.invalid/**", async (route) => {
        const req = route.request();
        const url = new URL(req.url());
        const path = url.pathname;
        const headers = { "Access-Control-Allow-Origin": base };
        if (path === "/preview")
            return route.fulfill({
                headers,
                body: blob,
                contentType: "image/svg+xml",
            });
        const respond = (result) =>
            route.fulfill({
                headers,
                json: {
                    catalogId: "test",
                    generation: "1",
                    sequence: String(changes.length + 1),
                    ...result,
                },
            });
        if (path.endsWith("/library"))
            return respond({ capabilities: ["permanent-trash-deletion"] });
        if (path.endsWith("/purges")) {
            if (req.method() === "GET") return respond({ ids: [] });
            const body = req.postDataJSON();
            submissions.push(body);
            return respond({
                id: body.id,
                items: body.items.map(({ id }) => ({ id, state: "queued" })),
                done: false,
            });
        }
        if (path.endsWith("/continue")) {
            const part = submissions.at(-1);
            for (const { id } of part.items) {
                const sequence = String(changes.length + 2);
                changes.push({
                    sequence,
                    media: { id, sequence, deleted: true },
                });
            }
            return respond({
                id: part.id,
                items: part.items.map(({ id }) => ({ id, state: "completed" })),
                done: true,
            });
        }
        if (path.endsWith("/changes"))
            return respond({
                items: changes.slice(Number(url.searchParams.get("after")) - 1),
            });
        if (path.endsWith("/media-urls"))
            return respond({
                urls: Object.fromEntries(
                    items.map((item) => [
                        item.id,
                        "https://purge.invalid/preview",
                    ]),
                ),
            });
        return respond({ items, categories: [] });
    });
    async function connect() {
        const page = await context.newPage();
        page.setDefaultTimeout(8000);
        await page.goto(base);
        if (!(await page.inputValue("#label"))) {
            await page.fill("#label", "Family");
            await page.fill("#endpoint", "https://purge.invalid");
        }
        await page.fill("#key", "test");
        assert(await page.isChecked("#cache"));
        await page.click("#open");
        await page.waitForSelector(
            '.mg-count:text("25 in library"):not(:text("Partial"))',
        );
        await page.selectOption("[name=status]", "trash");
        await page.fill("[name=q]", "Visible");
        await page.waitForSelector('.mg-count:text("3 matches")');
        await page.waitForSelector("article img");
        return page;
    }
    const page = await connect();
    const other = await connect();
    await other.click('[aria-label="Edit Visible0.jpg"]');
    await other.click("dialog .mg-menu summary");
    await other.click('dialog .mg-menu [aria-label="Delete permanently"]');
    await other.click('.mg-dialog button:text-is("Cancel")');
    await page.locator("article .mg-menu summary").first().click();
    await page.click(
        'article .mg-menu[open] [aria-label="Delete permanently"]',
    );
    await page.click('.mg-dialog button:text-is("Cancel")');
    await page.click('button:text-is("Select page")');
    await page.click('button:text-is("Delete selected permanently")');
    assert.match(await page.textContent(".mg-dialog p"), /3 items/);
    await page.click('.mg-dialog button:text-is("Cancel")');
    assert.equal(submissions.length, 0);
    await page.click('button:text-is("Empty Trash")');
    const warning = await page.textContent(".mg-dialog p");
    for (const text of [
        "Family",
        "25 items",
        "250 MB",
        "hidden",
        "cannot be undone",
    ])
        assert(warning.includes(text), warning);
    await page.click('.mg-dialog button:text-is("Delete permanently")');
    await page.waitForSelector('button:text("25 completed")');
    await other.waitForSelector(".mg-dialog", { state: "hidden" });
    for (const tab of [page, other]) {
        await tab.waitForSelector('.mg-count:text("0 in library")');
        assert(await tab.isDisabled('button:text-is("Undo")'));
    }
    assert.deepEqual(
        submissions.map((part) => part.items),
        [items.map(({ id, revision }) => ({ id, revision }))],
    );
    const cached = await page.evaluate(async () => {
        const storage = await import(
            new URL(
                "storage.mjs",
                document.querySelector("script[type=module]").src,
            )
        );
        return storage.transaction("previews", (store) => store.count());
    });
    assert.equal(cached, 0);
    await context.close();
}

async function checkGallery(browser) {
    const hostedContext = await browser.newContext();
    await markTest(hostedContext);
    const hosted = await hostedContext.newPage();
    hosted.setDefaultTimeout(8000);
    await hosted.addInitScript(() => {
        if (!localStorage.getItem("gallery.trusted"))
            localStorage.setItem("gallery.trusted", "permanent-deletion");
    });
    await hosted.goto(base);
    await hosted.waitForFunction(() => navigator.serviceWorker.controller);
    assert(await hosted.isHidden("#connect"));
    assert.match(await hosted.textContent("#trust"), /connector\s+key.*permanently delete/s);
    await hosted.click("#accept");
    assert.equal(await hosted.title(), "Old Gallery");
    assert.equal(
        await hosted.evaluate(() => localStorage.getItem("gallery.trusted")),
        "connector-uploads",
    );

    const update = () =>
        hosted.evaluate(async () => {
            const reg = await navigator.serviceWorker.ready;
            await reg.update();
        });
    const waitForVersion = async (page, expected) => {
        await page.waitForFunction(async (version) => {
            const worker = navigator.serviceWorker.controller;
            if (!worker) return false;
            return new Promise((resolve) => {
                const channel = new MessageChannel();
                channel.port1.onmessage = ({ data }) =>
                    resolve(data.version === version);
                worker.postMessage({ type: "GET_BUILD_VERSION" }, [
                    channel.port2,
                ]);
            });
        }, expected);
    };
    await waitForVersion(hosted, previous);
    servedTag = tag;
    missingAsset = "/v/" + tag + "/app.mjs";
    await update();
    await hosted.waitForFunction(async () => {
        const reg = await navigator.serviceWorker.ready;
        return !reg.installing && !reg.waiting;
    });
    assert(failures > 0);
    missingAsset = undefined;
    await hosted.context().setOffline(true);
    await hosted.reload();
    assert.equal(await hosted.title(), "Old Gallery");
    assert(await hosted.isHidden("#trust"));
    const bypass = await hostedContext.newPage();
    await assert.rejects(bypass.goto(base + "/?refresh=1"), /ERR_INTERNET_DISCONNECTED/);
    await bypass.close();
    servedTag = previous;
    await hostedContext.setOffline(false);
    const editing = await hostedContext.newPage();
    editing.setDefaultTimeout(8000);
    const record = {
        id: "1".repeat(64),
        title: "Before",
        name: "source.jpg",
        kind: "image",
        revision: "first",
        sequence: "1",
        size: 42,
        tags: [],
        albums: [],
        category: "",
        description: "",
        date: "2024-01-01T00:00:00Z",
        thumbnails: {},
    };
    let finishSave;
    const holdSave = new Promise((resolve) => (finishSave = resolve));
    await editing.route("https://updates.invalid/**", async (route) => {
        const request = route.request();
        if (request.method() === "PATCH") {
            await holdSave;
            Object.assign(record, request.postDataJSON().patch, {
                revision: "second",
            });
        }
        await route.fulfill({
            headers: { "Access-Control-Allow-Origin": base },
            json: {
                library: "test",
                catalogId: "local",
                generation: "1",
                sequence: "1",
                items: request.url().includes("/changes") ? [] : [record],
                cursor: null,
                categories: [],
                media: record,
                urls: {},
            },
        });
    });
    await editing.goto(base);
    await waitForVersion(editing, previous);
    await editing.fill("#label", "Update fixture");
    await editing.fill("#endpoint", "https://updates.invalid");
    await editing.fill("#key", "test");
    await editing.uncheck("#cache");
    await editing.click("#open");
    await editing.waitForSelector(
        '.mg-count:text("1 matches"):not(:text("Partial"))',
    );
    await editing.click('[aria-label="Edit Before"]');
    await editing.fill("dialog [name=title]", "After");
    const offlineTab = await hostedContext.newPage();
    offlineTab.setDefaultTimeout(8000);
    await offlineTab.goto(base);
    await waitForVersion(offlineTab, previous);
    // Other tabs in the same worker scope must stay online to install the build.
    await offlineTab.evaluate(() =>
        Object.defineProperty(navigator, "onLine", {
            configurable: true,
            value: false,
        }),
    );
    await hosted.evaluate(async () => {
        const storage = await import(
            new URL(
                "storage.mjs",
                document.querySelector("script[type=module]").src,
            )
        );
        await storage.put("lastAttempt", Date.now() - 60000);
    });
    servedTag = tag;
    const refreshed = hosted.waitForEvent("load");
    await hosted.evaluate(() => window.dispatchEvent(new Event("focus")));
    await refreshed;
    await editing.waitForSelector("dialog #upgrade");
    await waitForVersion(offlineTab, tag);
    assert.equal(await offlineTab.title(), "Old Gallery");
    const onlineReload = offlineTab.waitForEvent("load");
    await offlineTab.evaluate(() => {
        delete navigator.onLine;
        dispatchEvent(new Event("online"));
    });
    await onlineReload;
    await waitForVersion(offlineTab, tag);
    assert.equal(await offlineTab.title(), "S3 Photo Gallery");
    await offlineTab.close();
    assert.equal(await editing.title(), "Old Gallery");
    assert.equal(await editing.inputValue("dialog [name=title]"), "After");
    const patchStarted = editing.waitForRequest((r) => r.method() === "PATCH");
    await editing.click("dialog .mg-primary");
    await patchStarted;
    await editing.waitForTimeout(650);
    assert.equal(await editing.title(), "Old Gallery");
    assert.equal(await editing.inputValue("dialog [name=title]"), "After");
    const savedReload = editing.waitForEvent("load");
    finishSave();
    await savedReload;
    await waitForVersion(editing, tag);
    await editing.waitForSelector('[aria-label="Edit After"]');
    assert.equal(await editing.title(), "S3 Photo Gallery");
    assert(await editing.isHidden("#upgrade"));
    await editing.close();
    await waitForVersion(hosted, tag);
    assert.equal(await hosted.title(), "S3 Photo Gallery");
    assert(await hosted.isHidden("#trust"));
    await hosted.check("#remember");
    assert(await hosted.isVisible("#new-pass"));
    assert(await hosted.isVisible("#plaintext"));
    await hosted.click("#cancel-key");
    await hosted.context().setOffline(true);
    await hosted.reload();
    await hosted.waitForSelector("#saved");
    assert.equal(await hosted.title(), "S3 Photo Gallery");
    assert(await hosted.isHidden("#trust"));
    await hostedContext.close();

    // A normal reload picks up a newer entry even during the background cooldown.
    servedTag = previous;
    const fresh = await browser.newPage();
    await markTest(fresh);
    fresh.setDefaultTimeout(8000);
    await fresh.goto(base);
    await fresh.waitForFunction(() => navigator.serviceWorker.controller);
    await fresh.click("#accept");
    servedTag = tag;
    await fresh.reload();
    assert.equal(await fresh.title(), "S3 Photo Gallery");
    await waitForVersion(fresh, tag);
    await fresh.waitForSelector("#saved");
    assert(await fresh.isHidden("#trust"));
    await fresh.close();
    hostedMode = false;
    await checkPermanentDeletion(browser);
    await checkRefresh(browser);
    await checkNavigation(browser);
    for (const width of galleryMobileOnly ? [390] : [1280, 390]) {
        const context = await browser.newContext({
            viewport: { width, height: 850 },
            hasTouch: width === 390,
        });
        await markTest(context);
        const page = await context.newPage();
        page.setDefaultTimeout(6000);
        const errors = [];
        const publisherRequests = [];
        context.on("request", (request) => {
            if (
                new URL(request.url()).hostname ===
                "photos.industrialcuriosity.com"
            )
                publisherRequests.push(request.resourceType());
        });
        page.on("pageerror", (e) => errors.push(e.message));
        const blob = readFileSync("static-website/icon.svg");
        const sha256 = createHash("sha256").update(blob).digest("hex");
        const info = {
            catalogId: "test",
            generation: "1",
            sequence: "1",
            library: "personal",
        };
        const item = {
            id: sha256,
            title: "Hilltop",
            name: "hill.jpg",
            kind: "image",
            revision: "a",
            sequence: "1",
            date: "2026-01-01T00:30:00+02:00",
            tags: [],
            albums: [],
            category: "",
            rotation: 0,
            cloudTrashed: false,
            size: blob.length,
            thumbnails: { 320: { status: "ready", recipe: 1, sha256 } },
        };
        let libraryFailure;
        let usageRequests = 0,
            advances = 0,
            measurement;
        let oldApi = false;
        let downloads = 0,
            originals = 0;
        const session = await context.newCDPSession(page);
        await session.send("Network.enable");
        await session.send("Network.emulateNetworkConditions", {
            offline: false,
            latency: 150,
            downloadThroughput: 625000,
            uploadThroughput: 625000,
        });
        await context.route("https://fixtures.invalid/**", async (route) => {
            // Playwright intercepts these responses before Chromium throttling.
            await new Promise((resolve) => setTimeout(resolve, 150));
            const req = route.request(),
                path = new URL(req.url()).pathname;
            if (path === "/preview" || path === "/original") {
                if (path === "/preview") downloads++;
                else originals++;
                assert(!req.headers().authorization);
                return route.fulfill({
                    body: blob,
                    contentType: "image/svg+xml",
                    headers: { "Access-Control-Allow-Origin": base },
                });
            }
            assert.equal(
                req.headers().authorization,
                path.startsWith("/work/") ? "Bearer work-key" : "Bearer dummy",
            );
            if (path.endsWith("/library") && libraryFailure) {
                return route.fulfill({
                    status: libraryFailure === "auth" ? 401 : 200,
                    json: { ...info, generation: "changed" },
                    headers: { "Access-Control-Allow-Origin": base },
                });
            }
            const respond = (json) =>
                route.fulfill({
                    json: { ...info, ...json },
                    headers: { "Access-Control-Allow-Origin": base },
                });
            if (path.endsWith("/library"))
                return respond({
                    capabilities: oldApi
                        ? []
                        : ["storage-usage", "download-original"],
                });
            if (path.endsWith("/storage-usage")) {
                usageRequests++;
                if (req.method() === "POST") {
                    advances++;
                    measurement = {
                        completedAt: new Date().toISOString(),
                        sequence: "1",
                        originals: { bytes: "900000000", count: "1" },
                        thumbnails: { bytes: "100000000", count: "2" },
                    };
                }
                return respond({
                    state: measurement ? "fresh" : "missing",
                    serverTime: Date.now(),
                    result: measurement,
                    retryMs: 0,
                });
            }
            if (path.endsWith("/batches")) {
                const { items } = req.postDataJSON();
                Object.assign(item, items[0].patch);
                return respond({
                    results: [{ id: item.id, media: item }],
                    offset: null,
                });
            }
            if (req.method() === "PATCH") {
                Object.assign(item, req.postDataJSON().patch);
                item.revision = "b";
            }
            const json = {
                ...info,
                categories: [],
                items: path.endsWith("changes") ? [] : [item],
                cursor: null,
                media: item,
                urls: {
                    [item.id]:
                        path.endsWith("media-urls") &&
                        req.postDataJSON().variant === "original"
                            ? "https://fixtures.invalid/original"
                            : "https://fixtures.invalid/preview",
                },
            };
            return route.fulfill({
                json,
                headers: { "Access-Control-Allow-Origin": base },
            });
        });
        await page.goto(base);
        assert.equal(await page.title(), "S3 Photo Gallery");
        const brand = page.locator("#mast .brand");
        assert.equal(
            await brand.locator("strong").textContent(),
            "S3 Photo Gallery",
        );
        assert.equal(
            await brand.locator("span").textContent(),
            "industrial curiosity",
        );
        const welcome = page.locator("#welcome");
        const mark = welcome.locator(":scope > img");
        await mark.waitFor();
        assert.equal(await mark.getAttribute("src"), await page.getAttribute("#mast > img", "src"));
        assert(await mark.evaluate((img) => img.naturalWidth > 0));
        const attribution = welcome.locator("small");
        assert.equal((await attribution.innerText()).replace(/\s+/g, " ").trim(),
            "powered by industrial curiosity");
        assert(!(await brand.innerText()).includes("powered by"));
        for (const credit of [brand.locator("a"), attribution.locator("a")]) {
            assert.equal(await credit.getAttribute("href"), "https://industrialcuriosity.com/");
            assert.equal(await credit.getAttribute("target"), "_blank");
            assert.equal(await credit.getAttribute("rel"), "noopener noreferrer");
            const icon = credit.locator("img");
            assert.equal(await icon.getAttribute("src"), await brand.locator("img").getAttribute("src"));
            assert(await icon.evaluate((img) => {
                const size = parseFloat(getComputedStyle(img.parentElement).fontSize);
                return img.naturalWidth > 0 && img.width === size && img.height === size &&
                    new URL(img.src).origin === location.origin;
            }));
        }
        const titleBox = await brand.locator("strong").boundingBox();
        const creditBox = await brand.locator("span").boundingBox();
        assert(creditBox.y >= titleBox.y + titleBox.height);
        assert(creditBox.height < titleBox.height);
        await page.waitForFunction(() => navigator.serviceWorker.controller);

        const getStorage = async (p) =>
            p.evaluate(async () => {
                const mod = await import(
                    new URL(
                        "storage.mjs",
                        document.querySelector("script[type=module]").src,
                    )
                );
                return mod.get("lastAttempt");
            });
        const first = await getStorage(page);
        const second = await context.newPage();
        await second.goto(base);
        await second.waitForFunction(async (before) => {
            const mod = await import(
                new URL(
                    "storage.mjs",
                    document.querySelector("script[type=module]").src,
                )
            );
            return (await mod.get("lastAttempt")) > before;
        }, first);
        const last = await getStorage(second);
        const race = async (p) =>
            p.evaluate(async (now) => {
                const mod = await import(
                    new URL(
                        "storage.mjs",
                        document.querySelector("script[type=module]").src,
                    )
                );
                return mod.reserve(now);
            }, last + 21600000);
        const winners = await Promise.all([race(page), race(second)]);
        assert.equal(winners.filter(Boolean).length, 1);
        await second.close();
        failures = 0;
        failWorker = true;
        await page.evaluate(async () => {
            const mod = await import(
                new URL(
                    "storage.mjs",
                    document.querySelector("script[type=module]").src,
                )
            );
            await mod.put("lastAttempt", Date.now() - 21600000);
            window.dispatchEvent(new Event("online"));
        });
        await page.waitForFunction(() =>
            document
                .querySelector("#status")
                .textContent.includes("Unable to check"),
        );
        await page.evaluate(() => window.dispatchEvent(new Event("online")));
        await page.waitForTimeout(100);
        assert.equal(failures, 1);
        failWorker = false;
        await page.fill("#label", "Family");
        await page.fill("#endpoint", "https://fixtures.invalid");
        await page.fill("#key", "dummy");
        await page.check("#remember");
        await page.click("#cancel-key");
        await page.waitForFunction(
            () => !document.querySelector("#remember").checked,
        );
        await page.check("#remember");
        await page.fill("#new-pass", "synthetic password");
        await page.click("#confirm-key");
        const started = performance.now();
        await page.click("#open");
        await page.waitForSelector("article img");
        console.log(
            "First preview (synthetic, ms)",
            Math.round(performance.now() - started),
        );
        await page.waitForFunction(() =>
            document
                .querySelector(".mg-count")
                .textContent.startsWith("1 matches"),
        );
        assert.equal(originals, 0);
        assert.equal(
            await page
                .locator('article [aria-label="Download original"]')
                .count(),
            1,
        );
        await page.waitForSelector('#usage button:text-is("1 GB")');
        if (width === 390) await page.tap("#usage button");
        else await page.focus("#usage button");
        await page.waitForSelector('#usage-detail:text("900 MB")');
        assert.match(await page.textContent("#usage-detail"), /100 MB/);
        await page.keyboard.press("Escape");
        assert(await page.isHidden("#usage-detail"));
        const calls = usageRequests;
        await page.evaluate(() => {
            Object.defineProperty(document, "hidden", {
                configurable: true,
                value: true,
            });
            document.dispatchEvent(new Event("visibilitychange"));
            window.dispatchEvent(new Event("online"));
        });
        await page.waitForTimeout(1200);
        assert.equal(usageRequests, calls);
        await page.evaluate(() => {
            delete document.hidden;
            document.dispatchEvent(new Event("visibilitychange"));
        });
        const checkOriginal = () =>
            page.waitForFunction(() => {
                const image = document.querySelector(".mg-stage img");
                return (
                    image?.src === "https://fixtures.invalid/original" &&
                    image.naturalWidth > 0
                );
            });
        await page.click('article [aria-label="View fullscreen"] svg');
        await page.waitForSelector("dialog.mg-full");
        await checkOriginal();
        await checkFullscreen(page);
        assert.equal(originals, 1);
        await page.keyboard.press("Escape");
        await page.click('[aria-label="Edit Hilltop"]');
        await checkOriginal();
        const editorTrigger = page.locator("dialog .mg-menu summary");
        async function editorAction(label) {
            await editorTrigger.click();
            await page
                .locator('dialog .mg-menu [aria-label="' + label + '"]')
                .click();
        }
        for (const [frame, controls] of [
            ["article > button:first-child", "article"],
            ["dialog .mg-frame", "dialog"],
        ]) {
            const bounds = await page.locator(frame).boundingBox();
            const trigger = await page
                .locator(controls + " .mg-menu summary")
                .boundingBox();
            const expand = await page
                .locator(controls + " .mg-expand")
                .boundingBox();
            assert(
                Math.abs(
                    bounds.x + bounds.width - expand.x - expand.width - 4,
                ) < 1,
            );
            assert(Math.abs(expand.y - bounds.y - 4) < 1);
            if (controls === "article") {
                assert(Math.abs(expand.x - trigger.x) < 1);
                assert(
                    Math.abs(
                        bounds.y +
                            bounds.height -
                            trigger.y -
                            trigger.height -
                            4,
                    ) < 1,
                );
            } else {
                assert(Math.abs(trigger.y - expand.y) < 1);
                assert(trigger.x + trigger.width <= expand.x);
            }
        }
        await page.fill("input[name=title]", "Sunset");
        await editorTrigger.focus();
        await page.keyboard.press("Enter");
        await page.waitForSelector('dialog .mg-menu [aria-label="Trash"]');
        await page.keyboard.press("Escape");
        assert(
            await editorTrigger.evaluate((el) => el === document.activeElement),
        );
        assert(await page.isHidden('dialog .mg-menu [aria-label="Trash"]'));
        assert.equal(await page.inputValue("input[name=title]"), "Sunset");
        await page.click('dialog [aria-label="View fullscreen"]');
        assert(await page.isHidden("dialog form"));
        await page.click('dialog [aria-label="Exit fullscreen"]');
        assert.equal(await page.inputValue("input[name=title]"), "Sunset");
        await page.keyboard.press("Escape");
        await page
            .getByRole("button", { name: "Continue editing", exact: true })
            .click();
        await page.click(".mg-primary");
        await page.waitForSelector('[aria-label="Edit Sunset"]');
        await page.click("button:text-is('Undo')");
        await page.waitForSelector('[aria-label="Edit Hilltop"]');
        await page.click("button:text-is('Redo')");
        await page.waitForSelector('[aria-label="Edit Sunset"]');
        await page.click("button:text-is('Select page')");
        await page.click("button:text-is('Trash selected')");
        await page.waitForSelector("article", { state: "hidden" });
        await page.selectOption("select[name=status]", "trash");
        await page.waitForSelector("article img");
        await page.click("button:text-is('Select page')");
        await page.click("button:text-is('Restore selected')");
        await page.waitForSelector("article", { state: "hidden" });
        await page.selectOption("select[name=status]", "active");
        await page.waitForSelector("article img");
        await page.locator("[name=q]").pressSequentially("no such title");
        await page.waitForSelector("article", { state: "hidden" });
        await page.goBack();
        await page.waitForSelector("article img");
        assert.equal(await page.inputValue("[name=q]"), "");
        await page.goForward();
        await page.waitForSelector("article", { state: "hidden" });
        assert.equal(await page.inputValue("[name=q]"), "no such title");
        await page.fill("[name=q]", "Sunset");
        await page.waitForSelector("article img");
        assert.equal(downloads, 1);
        await lockLibrary(page);
        assert.equal(await page.inputValue("#label"), "Family");
        assert.equal(
            await page.evaluate(() =>
                sessionStorage.getItem(
                    "gallery.key." + JSON.parse(localStorage.libraries)[0].id,
                ),
            ),
            null,
        );
        assert(
            !(await page.evaluate(
                () =>
                    localStorage.libraries.includes("dummy") ||
                    localStorage.libraries.includes("synthetic password"),
            )),
        );
        await page.fill("#pass", "wrong password");
        await page.click("#open");
        await page.waitForSelector("#status:text('Check the passphrase')");
        await context.setOffline(true);
        await page.waitForSelector("#offline[open]");
        assert(await page.isHidden("#gallery"));
        await context.setOffline(false);
        await page.waitForSelector("#offline", { state: "hidden" });
        await page.fill("#pass", "synthetic password");
        await page.click("#open");
        await page.waitForSelector("article img");
        assert.equal(downloads, 1);
        await page.locator("article input").check();
        await checkSettings(page);
        // End the first-load throttle before Playwright takes over network state.
        await session.detach();
        await context.setOffline(true);
        await page.waitForSelector("#offline[open]");
        await page.reload();
        const offlineState = await page.evaluate(() => ({
            offline: !navigator.onLine,
            shell: Boolean(navigator.serviceWorker.controller),
            paused: Boolean(document.querySelector("#offline[open]")),
            view: location.search,
        }));
        assert(offlineState.offline && offlineState.shell && offlineState.paused,
            JSON.stringify({ offlineState, errors }));
        assert(await page.isHidden("#gallery"));
        await context.setOffline(false);
        await page.waitForSelector("article input:checked");
        assert.equal(await page.inputValue("[name=q]"), "Sunset");
        assert.equal(downloads, 1);
        await page.reload();
        await page.waitForSelector("article input:checked");
        await lockLibrary(page);
        await page.selectOption("#saved", "");
        await page.reload();
        assert.equal(await page.inputValue("#saved"), "");
        await page.fill("#label", "Work");
        await page.fill("#endpoint", "https://fixtures.invalid/work");
        await page.fill("#key", "work-key");
        assert(await page.isHidden("#usage"));
        await page.uncheck("#cache");
        await page.click("#open");
        await page.waitForSelector("#libraries");
        await page.click("#menu-trigger");
        await page.click("#open-settings");
        assert(!await page.isChecked("#autoplay-sound"));
        await page.keyboard.press("Escape");
        await page.waitForSelector('#usage button:text-is("1 GB")');
        const other = await context.newPage();
        other.setDefaultTimeout(6000);
        other.on("pageerror", (e) => errors.push(e.message));
        await other.goto(base);
        await other.selectOption("#saved", { label: "Family" });
        await other.fill("#pass", "synthetic password");
        await other.click("#open");
        await other.waitForSelector("article img");
        await other.waitForSelector('#usage button:text-is("1 GB")');
        assert.equal(advances, 1);
        oldApi = true;
        await page.reload();
        await page.waitForSelector("#libraries");
        assert.equal(
            await page.textContent("#libraries option:checked"),
            "Work",
        );
        assert(await page.isHidden("#usage"));
        await page.waitForSelector("article summary");
        assert.equal(
            await page
                .locator('article [aria-label="Download original"]')
                .count(),
            0,
        );
        oldApi = false;
        await other.reload();
        await other.waitForSelector("#libraries");
        assert.equal(
            await other.textContent("#libraries option:checked"),
            "Family",
        );
        assert.equal(await page.inputValue("#label"), "Work");
        assert.equal(
            await page.inputValue("#endpoint"),
            "https://fixtures.invalid/work",
        );
        assert(
            !(await page.evaluate(() =>
                localStorage.libraries.includes("work-key"),
            )),
        );
        assert(await page.isHidden("#key"));
        await page.selectOption("#libraries", { label: "Family" });
        await page.waitForSelector("#pass");
        await page.reload();
        await page.waitForSelector("#pass");
        assert.equal(await page.inputValue("#label"), "Family");
        await page.fill("#pass", "synthetic password");
        await page.click("#open");
        await page.waitForSelector("article img");
        assert.equal(
            await page.textContent("#libraries option:checked"),
            "Family",
        );
        await checkPhotoCaching(page, other, () => originals);
        await page.click('[aria-label="Edit Sunset"]');
        await page.fill("dialog input[name=title]", "Draft");
        await context.setOffline(true);
        await page.waitForSelector("#offline[open]");
        await context.setOffline(false);
        await page.waitForSelector("#offline", { state: "hidden" });
        assert.equal(await page.inputValue("dialog input[name=title]"), "Draft");
        page.once("dialog", (dialog) => dialog.dismiss());
        await page.evaluate(() => {
            document.querySelector("#switch").click();
        });
        assert.equal(await page.inputValue("dialog input[name=title]"), "Draft");
        page.once("dialog", (dialog) => dialog.dismiss());
        await page.evaluate(() => {
            const libraries = document.querySelector("#libraries");
            libraries.selectedIndex = [...libraries.options].findIndex(
                (option) => option.text === "Work",
            );
            libraries.dispatchEvent(new Event("change"));
        });
        assert.equal(
            await page.textContent("#libraries option:checked"),
            "Family",
        );
        assert.equal(
            await page.inputValue("dialog input[name=title]"),
            "Draft",
        );
        await page.keyboard.press("Escape");
        await page.getByText("Discard", { exact: true }).click();
        await page.reload();
        await page.waitForSelector("article img");
        assert.equal(
            await page.textContent("#libraries option:checked"),
            "Family",
        );
        await lockLibrary(page);
        await page.selectOption("#saved", { label: "Work" });
        assert(await page.isEditable("#endpoint"));
        await page.fill("#key", "work-key");
        await page.check("#remember");
        await page.click("#confirm-key");
        assert(await page.isVisible("#protection"));
        await page.check("#plaintext");
        await page.click("#confirm-key");
        await page.click("#open");
        await page.waitForSelector("#libraries");
        assert.equal(
            await page.evaluate(
                () => JSON.parse(localStorage.libraries).at(-1).plaintext,
            ),
            "work-key",
        );
        await lockLibrary(page);
        await page.reload();
        await page.waitForSelector("#connect");
        assert.equal(await page.inputValue("#label"), "Work");
        assert(await page.isHidden("#key"));
        await page.click("#open");
        await page.waitForSelector("#libraries");
        await page.selectOption("#libraries", { label: "Family" });
        await page.waitForSelector("#pass");
        assert.equal(await page.inputValue("#label"), "Family");
        libraryFailure = "identity";
        await other.reload();
        await other.waitForSelector('#status:text("identity changed")');
        assert(await other.isHidden("#gallery"));
        libraryFailure = undefined;
        await other.click("#open");
        await other.waitForSelector("article img");
        libraryFailure = "auth";
        await other.reload();
        await other.waitForSelector('#status:text("Connector key rejected")');
        libraryFailure = undefined;
        await other.reload();
        await other.waitForSelector("#pass");
        assert.equal(await other.inputValue("#label"), "Family");
        await other.selectOption("#saved", { label: "Work" });
        await other.click("#open");
        await other.waitForSelector("article img");
        libraryFailure = "auth";
        await other.reload();
        await other.waitForSelector('#status:text("Connector key rejected")');
        libraryFailure = undefined;
        await other.fill("#key", "work-key");
        await other.click("#open");
        await other.waitForSelector("article img");
        await page.selectOption("#saved", { label: "Work" });
        page.once("dialog", (d) => d.accept());
        await page.click("#forget");
        await page.waitForSelector("#status:text('removed')");
        await other.waitForSelector("#connect");
        await other.reload();
        await other.waitForSelector("#connect");
        assert(await other.isHidden("#gallery"));
        assert.equal(await other.inputValue("#saved"), "");
        await other.close();
        assert(
            !(await page.evaluate(() =>
                JSON.stringify([localStorage, sessionStorage]).includes(
                    "work-key",
                ),
            )),
        );
        await page.selectOption("#saved", { label: "Family" });
        page.once("dialog", (d) => d.accept());
        await page.click("#forget");
        await page.waitForFunction(() =>
            document.querySelector("#status").textContent.includes("removed"),
        );
        assert.equal(
            await page.evaluate(() => {
                const root = document.documentElement;
                return root.scrollWidth - root.clientWidth;
            }),
            0,
            "setup fits the space beside the scrollbar",
        );
        if (process.argv.includes("--measure") && width === 1280) {
            const cold = [],
                warm = [];
            const p95 = (values) =>
                Math.round(values.sort((a, b) => a - b)[18]);
            for (let iteration = 0; iteration < 20; iteration++) {
                await page.fill("#label", "Benchmark");
                await page.fill("#endpoint", "https://fixtures.invalid");
                await page.fill("#key", "dummy");
                const start = performance.now();
                await page.click("#open");
                await page.waitForFunction(
                    () =>
                        document.querySelector("article img")?.naturalWidth > 0,
                );
                cold.push(performance.now() - start);
                await page.waitForFunction(() =>
                    document
                        .querySelector(".mg-count")
                        .textContent.startsWith("1 matches"),
                );
                await page.fill("[name=q]", "unmatched");
                await page.waitForSelector("article", { state: "hidden" });
                const t = performance.now();
                await page.fill("[name=q]", "");
                await page.waitForFunction(
                    () =>
                        document.querySelector("article img")?.naturalWidth > 0,
                );
                warm.push(performance.now() - t);
                await lockLibrary(page);
                await page.selectOption("#saved", { label: "Benchmark" });
                page.once("dialog", (d) => d.accept());
                await page.click("#forget");
                await page.waitForFunction(() =>
                    document
                        .querySelector("#status")
                        .textContent.includes("removed"),
                );
            }
            console.log("20 synthetic browser trials p95 ms", {
                firstPreview: p95(cold),
                warmPreview: p95(warm),
                downloads,
            });
        }
        await context.setOffline(true);
        await page.reload();
        await page.waitForSelector("#connect");
        await context.setOffline(false);
        await page.evaluate(() => window.dispatchEvent(new Event("online")));
        assert.equal(failures, 1);
        failWorker = false;
        const remaining = await page.evaluate(async () => {
            const app = document.querySelector("script[type=module]").src;
            const { transaction } = await import(new URL("storage.mjs", app));
            const { trim } = await import(new URL("library.mjs", app));
            const count = await transaction("previews", (s) => s.count());
            if (count) throw Error("Forget left cached previews: " + count);
            const blob = new Blob(["1234567890"]);
            await transaction("previews", (s) => {
                s.put({ blob, time: 1 }, "older");
                s.put({ blob, time: 2 }, "newer");
            });
            Object.defineProperty(navigator.storage, "estimate", {
                value: async () => ({ quota: 100 }),
                configurable: true,
            });
            await trim();
            delete navigator.storage.estimate;
            return transaction("previews", (s) => s.getAllKeys());
        });
        assert.deepEqual(remaining, ["newer"]);
        // Interrupt a committed request before its local checkpoint, then reopen the same namespace.
        if (width === 1280) {
            const recovery = await page.evaluate(async () => {
                const app = document.querySelector("script[type=module]").src;
                const { library } = await import(new URL("library.mjs", app));
                const { get, put, clearLibrary, transaction, range } =
                    await import(new URL("storage.mjs", app));
                const config = {
                    id: "recovery",
                    catalogId: "catalog",
                    generation: "1",
                    persist: true,
                };
                const changes = Array.from({ length: 641 }, (_, i) => ({
                    item: { id: String(i), revision: "1" },
                    patch: { cloudTrashed: true },
                }));
                const seen = new Map();
                let requests = 0,
                    duplicates = 0,
                    legacy = false;
                const failWrite = (match) => {
                    const write = IDBObjectStore.prototype.put;
                    IDBObjectStore.prototype.put = function (value, key) {
                        if (match(key)) {
                            IDBObjectStore.prototype.put = write;
                            this.transaction.abort();
                            return;
                        }
                        return write.call(this, value, key);
                    };
                };
                async function request(path, batch) {
                    if (path !== "batches") throw Error("Unexpected path");
                    requests++;
                    if (batch.batchId === "legacy") legacy = true;
                    if (batch.items[0].id === "640" && !seen.has("640"))
                        failWrite((key) => key.includes(":result:"));
                    const results = batch.items
                        .slice(batch.offset, batch.offset + 10)
                        .map(({ id, operationId }) => {
                            if (seen.has(id)) {
                                if (seen.get(id) !== operationId)
                                    throw Error("Operation id changed");
                                duplicates++;
                            }
                            seen.set(id, operationId);
                            return {
                                id,
                                media: { id, sequence: "2", revision: "2" },
                            };
                        });
                    return {
                        results,
                        offset:
                            batch.offset + 10 < batch.items.length
                                ? batch.offset + 10
                                : null,
                    };
                }
                const connect = (generation = "1") =>
                    library(
                        { ...config, generation },
                        request,
                        new AbortController().signal,
                        () => {},
                    );
                const first = connect();
                const key = first.namespace + "action:v1";
                failWrite((k) => k === key);
                const admission = await first
                    .save(changes)
                    .catch((error) => error.admission);
                if (!admission || requests)
                    throw Error("Admission did not fail closed");
                const interrupted = await first
                    .save(changes, undefined, { token: "origin" })
                    .catch((error) => error.recoverable);
                if (!interrupted || (await get(key))?.part !== 1)
                    throw Error("Checkpoint did not survive");
                await connect("2").resume("origin");
                if (requests !== 65)
                    throw Error("Wrong generation resumed work");
                const blocked = await connect()
                    .save(changes)
                    .catch((error) => error.admission);
                if (!blocked) throw Error("Competing writer admitted");
                const other = await connect().resume("other");
                if (other) throw Error("Other tab inherited selection");
                const reopened = connect();
                const result = await reopened.resume("origin");
                await reopened.acknowledge(result.summary);
                await put(first.namespace + "batch", {
                    batchId: "legacy",
                    items: [{ id: "legacy", operationId: "old" }],
                    offset: 0,
                });
                await reopened.resume("origin");
                await clearLibrary(config.id);
                const left = await transaction("local", (store) =>
                    store.count(range(first.namespace)),
                );
                return {
                    left,
                    legacy,
                    duplicates,
                    saved: result.summary.saved,
                    count: result.saved.length,
                };
            });
            assert.deepEqual(recovery, {
                left: 0,
                legacy: true,
                duplicates: 1,
                saved: 641,
                count: 641,
            });
        }
        // Exercise a full page boundary without downloading originals.
        const matrix = {
            tone: [...readFileSync("test/fixtures/tone.webm")],
            seed: item,
            video: [...readFileSync("test/fixtures/65-seconds.webm")],
        };
        await page.evaluate(async ({ seed, video, tone }) => {
            const audible = URL.createObjectURL(new Blob([new Uint8Array(tone)], {type:"video/webm"}));
            const clip = URL.createObjectURL(
                new Blob([new Uint8Array(video)], { type: "video/webm" }),
            );
            const { mount } = await import(
                new URL(
                    "manager.mjs",
                    document.querySelector("script[type=module]").src,
                )
            );
            const root = document.querySelector("#gallery");
            document.querySelector("#setup").hidden = true;
            root.hidden = false;
            const play = HTMLMediaElement.prototype.play;
            window.plays = 0;
            HTMLMediaElement.prototype.play = function () {
                window.plays++;
                return play.call(this);
            };
            let videoReads = 0;
            let manager;
            window.reopenMatrix = (
                persist = true,
                count = 201,
                preview = async () => null,
                partial = false,
            ) => {
                manager?.destroy();
                manager = mount(root, {
                    libraryId: "matrix",
                    duplicateKey: persist
                        ? "matrix:catalog:1:duplicates"
                        : undefined,
                    preview,
                    original: async (item) => {
                        if (item.id === "0001") return null;
                        if (item.kind === "video") {
                            if (window.delayVideo)
                                await new Promise(
                                    (resolve) => (window.signVideo = resolve),
                                );
                            if (!window.brokenVideo) return window.review ? audible : clip;
                            // An undecodable original followed by a failed URL renewal.
                            root.dataset.videoReads = ++videoReads;
                            if (videoReads > 1) {
                                await new Promise((resolve) => (window.failRenewal = resolve));
                                return null;
                            }
                        }
                        return document.querySelector("link[rel=icon]").href;
                    },
                    save: async (changes, progress, options) => {
                        if (options?.unchanged) {
                            const total =
                                changes.length + options.unchanged.length;
                            progress(total, {
                                total,
                                processed: total,
                                saved: changes.length,
                                unchanged: options.unchanged.length,
                                failed: 0,
                            });
                        }
                        window.saveCalls = (window.saveCalls ?? 0) + 1;
                        if (
                            window.rejectNextEdit ||
                            (window.rejectMove && changes[0].patch.cloudTrashed)
                        ) {
                            window.rejectMove = false;
                            window.rejectNextEdit = false;
                            throw Error("Synthetic interrupted edit");
                        }
                        window.lastChanges = changes.map(({ item, patch }) => ({
                            id: item.id,
                            patch,
                        }));
                        if (window.partialEdit) {
                            window.partialEdit = false;
                            changes = changes.slice(0, 1);
                        }
                        if (window.concurrentMoves) {
                            window.concurrentMoves.push(window.lastChanges);
                            const [{ item, patch }] = changes;
                            return [{ ...item, ...patch, cloudTrashed: true }];
                        }
                        return changes.map(({ item, patch }) => ({
                            ...item,
                            ...patch,
                        }));
                    },
                });
                const rows = Array.from({ length: count }, (_, n) => ({
                    ...seed,
                    id: String(n).padStart(4, "0"),
                    kind: n === 2 ? "video" : "image",
                    title: "Trial " + n,
                    name: "Trial " + n,
                    cloudTrashed: false,
                    albums:
                        n < 2
                            ? [
                                  {
                                      key: "sea",
                                      label: "Sea",
                                      copy: n ? "17" : "4",
                                  },
                              ]
                            : [],
                    payloadHash: n < 2 ? "duplicate" : undefined,
                    tags:
                        n === 2 || n === 3
                            ? []
                            : n === 5
                              ? ["coast", "summer"]
                              : n === 6
                                ? ["summer", "wave"]
                                : ["summer"],
                    category:
                        n === 2 || n === 4 ? "" : n === 6 ? "Family" : "Trip",
                }));
                window.finishIndex = () => manager.update(rows, true);
                if (partial) manager.update(rows.slice(0, 5), false);
                else window.finishIndex();
            };
            window.reopenMatrix();
        }, matrix);
        await page.waitForSelector('[aria-label="Edit Trial 0"]');
        await page.click('[aria-label="Edit Trial 5"]');
        await page.fill("dialog input[name=title]", "Updated");
        await editorAction("Trash");
        await page.getByText("Continue editing", { exact: true }).click();
        assert.equal(
            await page.inputValue("dialog input[name=title]"),
            "Updated",
        );
        await page.evaluate(() => (window.rejectNextEdit = true));
        await editorAction("Trash");
        const saveDraft = () =>
            page
                .locator(
                    'dialog[aria-label="Unsaved changes"] button:text-is("Save")',
                )
                .click();
        await saveDraft();
        await page.waitForSelector('dialog output:text("Could not save")');
        assert.equal(
            await page.inputValue("dialog input[name=title]"),
            "Updated",
        );
        assert.equal(await page.evaluate(() => window.saveCalls), 1);
        await page.evaluate(() => (window.rejectMove = true));
        await editorAction("Trash");
        await saveDraft();
        await page.waitForFunction(() => window.saveCalls === 3);
        await page.waitForSelector('dialog output:text("Could not save")');
        await editorAction("Trash");
        await page.waitForSelector(".mg-dialog[open]", { state: "hidden" });
        await page.waitForSelector('[aria-label="Edit Trial 5"]', {
            state: "hidden",
        });
        assert.deepEqual(await page.evaluate(() => window.lastChanges), [
            { id: "0005", patch: { cloudTrashed: true } },
        ]);
        await page.selectOption("select[name=status]", "trash");
        await page.click('[aria-label="Edit Updated"]');
        await page.evaluate(() => (window.rejectNextEdit = true));
        await editorAction("Restore");
        await page.waitForSelector('dialog output:text("Could not save")');
        await page.fill("dialog input[name=title]", "Discarded");
        await editorAction("Restore");
        await page.getByText("Discard", { exact: true }).click();
        await page.waitForSelector("article", { state: "hidden" });
        await page.getByText("Undo", { exact: true }).click();
        await page.waitForSelector('[aria-label="Edit Updated"]');
        await page.selectOption("select[name=status]", "active");
        await page.waitForSelector('[aria-label="Edit Trial 6"]');
        await page.evaluate(() => window.reopenMatrix());
        await page.waitForSelector('[aria-label="Edit Trial 5"]');
        await page.click('[aria-label="Edit Trial 5"]');
        await page.fill("dialog input[name=title]", "Concurrent move");
        await page.evaluate(() => (window.concurrentMoves = []));
        await editorAction("Trash");
        await saveDraft();
        await page.waitForSelector(".mg-dialog[open]", { state: "hidden" });
        assert.deepEqual(await page.evaluate(() => window.concurrentMoves), [
            [{ id: "0005", patch: { title: "Concurrent move" } }],
        ]);
        await page.evaluate(() => {
            delete window.concurrentMoves;
            window.reopenMatrix();
        });
        await page.waitForSelector('[aria-label="Edit Trial 5"]');
        const editPair = async () => {
            for (const n of [5, 6])
                await page
                    .getByLabel("Select Trial " + n, { exact: true })
                    .check();
            await page.click("button:text-is('Edit labels')");
        };
        await editPair();
        const tagField = page.locator("dialog input[name=tags]");
        const coast = page.locator('.mg-current-tags button:text-is("coast")');
        const summer = page.locator(
            '.mg-current-tags button:text-is("summer")',
        );
        const pressed = (button) => button.getAttribute("aria-pressed");
        assert.equal(await tagField.inputValue(), "summer");
        assert.equal(await page.inputValue("dialog input[name=category]"), "");
        assert.equal(await pressed(summer), "true");
        assert.equal(await pressed(coast), "mixed");
        assert.notEqual(
            await coast.evaluate((el) => getComputedStyle(el).backgroundColor),
            await summer.evaluate((el) => getComputedStyle(el).backgroundColor),
        );
        await tagField.fill(", summer");
        await tagField.evaluate((input) => input.setSelectionRange(0, 0));
        await page.keyboard.type("wa");
        assert.equal(await tagField.inputValue(), "wa, summer");
        assert.equal(
            await tagField.evaluate((input) => input.selectionStart),
            2,
        );
        assert.deepEqual(
            await page.locator("dialog .mg-options button").allTextContents(),
            ["wave"],
        );
        await tagField.press("ArrowDown");
        await tagField.press("Enter");
        assert.equal(await tagField.inputValue(), "wave, summer");
        await tagField.fill("summer, COAST");
        assert.equal(await pressed(coast), "true");
        await tagField.fill("summer");
        assert.equal(await pressed(coast), "mixed");
        await coast.click();
        assert.equal(await pressed(coast), "true");
        assert.equal(await tagField.inputValue(), "summer, coast, ");
        await coast.click();
        assert.equal(await pressed(coast), "false");
        assert.equal(await tagField.inputValue(), "summer, ");
        await tagField.fill("summer");
        await tagField.blur();
        await page.keyboard.press("Escape");
        await page.getByText("Continue editing", { exact: true }).click();
        await page.click("dialog .mg-primary");
        await page.waitForSelector('footer output:text("Saved 1 of 2")');
        assert.deepEqual(await page.evaluate(() => window.lastChanges), [
            { id: "0005", patch: { tags: ["summer"] } },
        ]);
        await page.getByText("Undo", { exact: true }).click();
        await page.waitForFunction(() =>
            window.lastChanges[0].patch.tags.includes("coast"),
        );
        const selectedIds = () =>
            page
                .locator("article input:checked")
                .evaluateAll((boxes) => boxes.map((box) => box.value));
        assert.deepEqual(await selectedIds(), []);
        assert.equal(
            await page
                .locator(".mg-selection button:text-is('Edit labels')")
                .count(),
            0,
        );
        await editPair();
        await coast.click();
        await coast.click();
        await coast.click();
        await tagField.fill("summer");
        assert.equal(await pressed(coast), "mixed");
        await coast.click();
        await tagField.focus();
        await tagField.press("End");
        await page.keyboard.type("extra");
        assert.equal(await tagField.inputValue(), "summer, coast, extra");
        await tagField.fill("summer, coast");
        await page.click("dialog .mg-primary");
        await page.waitForSelector(".mg-dialog[open]", { state: "hidden" });
        assert.deepEqual(await page.evaluate(() => window.lastChanges), [
            { id: "0006", patch: { tags: ["coast", "summer", "wave"] } },
        ]);
        assert.deepEqual(await selectedIds(), []);
        await page.getByText("Undo", { exact: true }).click();
        await page.waitForFunction(
            () => window.lastChanges[0].patch.tags.length === 2,
        );
        await editPair();
        assert.equal(await pressed(coast), "mixed");
        await summer.click();
        assert.equal(await tagField.inputValue(), "");
        const beforeValidation = await page.evaluate(() => window.saveCalls);
        await tagField.fill(
            "new, " + Array.from({ length: 49 }, (_, i) => i).join(","),
        );
        await page.click("dialog .mg-primary");
        await page.waitForSelector('dialog output:text("more than 50 tags")');
        assert.equal(
            await tagField
                .inputValue()
                .then((value) => value.split(",").length),
            50,
        );
        assert.equal(
            await page.evaluate(() => window.saveCalls),
            beforeValidation,
        );
        await tagField.fill("new");
        await page.evaluate(() => (window.rejectNextEdit = true));
        await page.click("dialog .mg-primary");
        await page.waitForSelector('dialog output:text("Could not save")');
        assert.deepEqual(await selectedIds(), ["0005", "0006"]);
        assert.equal(await tagField.inputValue(), "new");
        assert.equal(await pressed(coast), "mixed");
        await page.click("dialog .mg-primary");
        await page.waitForSelector('footer output:text("Saved 2 of 2")');
        assert.deepEqual(await page.evaluate(() => window.lastChanges), [
            { id: "0005", patch: { tags: ["coast", "new"] } },
            { id: "0006", patch: { tags: ["new", "wave"] } },
        ]);
        await page.getByText("Undo", { exact: true }).click();
        await page.waitForFunction(() =>
            window.lastChanges[0].patch.tags.includes("summer"),
        );
        assert.deepEqual(await page.evaluate(() => window.lastChanges), [
            { id: "0005", patch: { tags: ["coast", "summer"] } },
            { id: "0006", patch: { tags: ["summer", "wave"] } },
        ]);
        await page.click('[aria-label="Edit Trial 5"]');
        const editorCheck = page.getByLabel("Select item", { exact: true });
        await editorCheck.check();
        assert(
            await editorCheck.evaluate((box) => document.activeElement !== box),
        );
        await page.fill("dialog input[name=title]", "Discard me");
        await page.keyboard.press("Escape");
        await page.getByText("Discard", { exact: true }).click();
        assert.deepEqual(await selectedIds(), ["0005"]);
        await page.click('[aria-label="Edit Trial 5"]');
        assert(await editorCheck.isChecked());
        await page.fill("dialog textarea", "Keep selection");
        await page.click("dialog .mg-primary");
        await page.waitForSelector(".mg-dialog[open]", { state: "hidden" });
        assert.deepEqual(await selectedIds(), ["0005"]);
        await page.evaluate(() =>
            window.reopenMatrix(true, 201, undefined, true),
        );
        await page.waitForSelector(
            '.mg-selection:text("Waiting for selected items")',
        );
        await page.getByLabel("Select Trial 3", { exact: true }).check();
        assert.equal(
            await page.locator('button:text-is("Edit labels")').count(),
            0,
        );
        await page.evaluate(() => window.finishIndex());
        await page.waitForSelector('[aria-label="Edit Trial 5"]');
        assert.deepEqual(await selectedIds(), ["0003", "0005"]);
        await page.getByLabel("Select Trial 3", { exact: true }).uncheck();
        await page.getByLabel("Select Trial 6", { exact: true }).check();
        await page.click("button:text-is('Edit labels')");
        await tagField.fill("shared");
        await page.evaluate(() => (window.partialEdit = true));
        await page.click("dialog .mg-primary");
        await page.waitForSelector('footer output:text("Saved 1 of 2")');
        await page.waitForSelector(".mg-dialog[open]", { state: "hidden" });
        assert.deepEqual(await selectedIds(), ["0006"]);
        const beforeNoop = await page.evaluate(() => window.saveCalls);
        await page.click("button:text-is('Edit labels')");
        await page.click("dialog .mg-primary");
        assert.deepEqual(await selectedIds(), []);
        assert.equal(await page.evaluate(() => window.saveCalls), beforeNoop);
        const type = page.locator(".mg-tools > select[name=kind]");
        await type.selectOption("video");
        await page.waitForSelector(
            'article:only-child .mg-duration:text-is("1:05")',
        );
        await page.evaluate(() => window.reopenMatrix());
        await page.waitForSelector(
            'article:only-child .mg-duration:text-is("1:05")',
        );
        assert.equal(await type.inputValue(), "video");
        assert.equal(await page.evaluate(() => window.plays), 0);
        await page.evaluate(() => (window.review = true));
        const playing = () =>
            page.waitForFunction(() => {
                const v = document.querySelector("dialog video");
                return (
                    v &&
                    !v.muted &&
                    v.playsInline &&
                    v.controls &&
                    !v.paused &&
                    v.currentTime > 0
                );
            });
        await page.click('[aria-label="Edit Trial 2"]');
        await playing();
        await page.waitForFunction(
            () =>
                document.querySelector("dialog video")
                    .webkitAudioDecodedByteCount > 0,
        );
        await page.locator("dialog video").evaluate((v) => {
            v.pause();
            v.muted = false;
            v.volume = 0.4;
        });
        await page.click("dialog .mg-expand");
        await checkFullscreen(page);
        await page.locator("dialog video").evaluate(async (v) => {
            v.muted = true;
            v.currentTime = 2;
            const renewed = new Promise((resolve) =>
                v.addEventListener("loadedmetadata", resolve, { once: true }),
            );
            v.dispatchEvent(new Event("error"));
            await renewed;
        });
        await page.waitForFunction(() => {
            const v = document.querySelector("dialog video");
            return (
                v.paused &&
                v.muted &&
                v.volume === 0.4 &&
                Math.abs(v.currentTime - 2) < 0.1
            );
        });
        await page.focus("dialog video");
        await page.keyboard.down("Space");
        await page.keyboard.down("Space");
        await page.keyboard.up("Space");
        assert(await page.isChecked(".mg-full-select input"));
        await page.click("dialog .mg-expand");
        assert(await page.isChecked(".mg-original input"));
        const playback = await page.locator("dialog video").evaluate((v) => ({
            paused: v.paused,
            muted: v.muted,
            volume: v.volume,
            time: v.currentTime,
        }));
        assert.equal(playback.paused, true);
        assert.equal(playback.muted, true);
        assert(Math.abs(playback.volume - 0.4) < 0.00001);
        assert(playback.time > 0);
        await page.keyboard.press("Escape");
        await page.click("article .mg-expand");
        await playing();
        await checkFullscreen(page);
        await checkNativeControls(page, width);
        await page.setViewportSize({ width: 640, height: 320 });
        for (const rotation of [90, 180, 270, 0]) {
            const clear = await page
                .locator("dialog video")
                .evaluate((v, angle) => {
                    v.parentElement.dataset.rotation = angle;
                    const box = v.getBoundingClientRect();
                    return [0.1, 0.5, 0.9].every((fraction) => {
                        const x =
                            angle === 90
                                ? box.left + 22
                                : angle === 270
                                  ? box.right - 22
                                  : box.left + box.width * fraction;
                        const y =
                            angle === 180
                                ? box.top + 22
                                : !angle
                                  ? box.bottom - 22
                                  : box.top + box.height * fraction;
                        return document.elementFromPoint(x, y) === v;
                    });
                }, rotation);
            assert(clear, "native control strip at " + rotation);
            await checkViewerControls(page);
        }
        await page.setViewportSize({ width, height: 850 });
        await page
            .locator("dialog video")
            .evaluate((v) => v.dispatchEvent(new Event("error")));
        await playing();
        await page.click(".mg-full-select input");
        await page.keyboard.press("Escape");
        for (const opener of [
            '[aria-label="Edit Trial 2"]',
            "article .mg-expand",
        ]) {
            await page.evaluate(() => {
                const play = HTMLMediaElement.prototype.play;
                window.denied = 0;
                HTMLMediaElement.prototype.play = function () {
                    window.denied++;
                    return Promise.reject(
                        new DOMException("Denied", "NotAllowedError"),
                    );
                };
                window.allowPlay = () =>
                    (HTMLMediaElement.prototype.play = play);
            });
            await page.click(opener);
            await page.waitForFunction(() => window.denied === 1);
            assert(
                await page
                    .locator("dialog video")
                    .evaluate((v) => v.paused && v.controls && !v.muted),
            );
            await page.waitForFunction(() => document.querySelector("dialog video").readyState >= 2);
            assert.equal(await page.evaluate(() => window.denied), 1);
            await page.evaluate(() => window.allowPlay());
            const player = page.locator("dialog video");
            await player.scrollIntoViewIfNeeded();
            const box = await player.boundingBox();
            // Chromium places native Play at the start of the bottom strip.
            const x = box.x + 25;
            const y = box.y + box.height - 30;
            if (width === 390) await page.touchscreen.tap(x, y);
            else await page.mouse.click(x, y);
            await playing();
            await page.keyboard.press("Escape");
        }
        const beforeDelay = await page.evaluate(() => {
            window.delayVideo = true;
            return window.plays;
        });
        await page.click("article .mg-expand");
        await page.waitForFunction(() => Boolean(window.signVideo));
        await checkFilmLoader(page);
        await page.emulateMedia({ reducedMotion: "reduce" });
        await checkFilmLoader(page);
        await page.emulateMedia({ reducedMotion: "no-preference" });
        await page.keyboard.press("Escape");
        await page.waitForSelector("#gallery dialog", { state: "detached" });
        await page.evaluate(() => {
            window.delayVideo = false;
            window.signVideo();
        });
        assert.equal(await page.locator(".mg-loader").count(), 0);
        assert.equal(await page.evaluate(() => window.plays), beforeDelay);
        for (const size of ["Large", "Small", "Medium"]) {
            await page.getByLabel("Thumbnail size").first().selectOption(size);
            const badge = await page.locator(".mg-duration").boundingBox();
            const thumb = await page
                .locator('[aria-label="Edit Trial 2"]')
                .boundingBox();
            const menu = await page.locator("article summary").boundingBox();
            assert(
                Math.abs(
                    badge.x + badge.width / 2 - thumb.x - thumb.width / 2,
                ) < 1,
            );
            assert(
                Math.abs(thumb.y + thumb.height - badge.y - badge.height - 4) <
                    1,
            );
            assert(badge.x + badge.width < menu.x);
            await page.click("article summary");
            await page
                .locator('article [aria-label="Rotate left"]')
                .click({ trial: true });
            await page.keyboard.press("Escape");
        }
        await type.selectOption("");
        await page.waitForSelector('[aria-label="Edit Trial 3"]');
        await page.click('[aria-label="Edit Trial 3"]');
        await page.focus("dialog .mg-expand");
        await page.keyboard.press("ArrowLeft");
        await playing();
        await page.keyboard.press("Escape");
        await type.selectOption("image");
        // Trial 0 is present before and after the asynchronous filter.
        await page.waitForSelector(".mg-selection:not([inert])");
        await page.waitForSelector('[aria-label="Edit Trial 0"]');
        assert.equal(await page.locator(".mg-duration").count(), 0);
        assert.equal(
            await page.locator('[aria-label="Edit Trial 2"]').count(),
            0,
        );
        await page.click(".mg-tools summary");
        await page.selectOption("select[name=tag]", { label: "Untagged" });
        await page.waitForSelector(
            'article:only-child [aria-label="Edit Trial 3"]',
        );
        await type.selectOption("");
        await page.waitForFunction(
            () => document.querySelectorAll("article").length === 2,
        );
        await page.selectOption("select[name=category]", {
            label: "Uncategorized",
        });
        await page.waitForFunction(
            () => document.querySelectorAll("article").length === 1,
        );
        await page.waitForSelector('[aria-label="Edit Trial 2"]');
        await page.waitForSelector(".mg-duration");
        await page.evaluate(() => (window.brokenVideo = true));
        await page.click('[aria-label="Edit Trial 2"]');
        await page.waitForFunction(() => !!window.failRenewal);
        await checkFilmLoader(page);
        await page.evaluate(() => window.failRenewal());
        await page.waitForSelector('.mg-media:text-is("Original unavailable")');
        assert.equal(await page.locator(".mg-loader").count(), 0);
        assert.equal(
            await page.getAttribute("#gallery", "data-video-reads"),
            "2",
        );
        await page.keyboard.press("Escape");
        await page.evaluate(() => {
            window.brokenVideo = false;
            window.signVideo = undefined;
            window.delayVideo = true;
        });
        await page.click('[aria-label="Edit Trial 2"]');
        await page.waitForFunction(() => !!window.signVideo);
        await checkFilmLoader(page);
        await page.evaluate(() => {
            window.delayVideo = false;
            window.signVideo();
        });
        await page.waitForSelector(".mg-media video");
        await page.waitForSelector(".mg-loader", { state: "detached" });
        await page.keyboard.press("Escape");
        const action = async (name) => {
            await page.click("article summary");
            await page.click('article [aria-label="' + name + '"] svg');
        };
        await page.click("article summary");
        await page.keyboard.press("Escape");
        assert(await page.isHidden('article [aria-label="Trash"]'));
        await action("Rotate left");
        await page.waitForSelector('article [data-rotation="270"]');
        await action("Rotate right");
        await page.waitForSelector('article [data-rotation="0"]');
        await action("Trash");
        await page.waitForSelector("article", { state: "hidden" });
        await page.selectOption("select[name=status]", "trash");
        await page.locator("article input").check();
        assert.equal(
            await page.getByText("Mark as duplicates", { exact: true }).count(),
            0,
        );
        await action("Restore");
        await page.waitForSelector("article", { state: "hidden" });
        await page.selectOption("select[name=tag]", { label: "All tags" });
        await page.selectOption("select[name=category]", {
            label: "All categories",
        });
        await page.click(".mg-tools summary");
        await page.selectOption("select[name=status]", "duplicates");
        await page.waitForFunction(
            () => document.querySelectorAll("article").length === 2,
        );
        const album = page.locator("input[name=album]");
        await album.fill("eA");
        await page.getByRole("option", { name: "Sea", exact: true }).click();
        assert.equal(new URL(page.url()).searchParams.get("album"), "sea");
        await page.getByRole("button", { name: "Clear album" }).click();
        assert.equal(await album.inputValue(), "");
        await page.goBack();
        await page.waitForFunction(() => document.querySelector("[name=album]").value === "Sea");
        await page.click('[aria-label="Edit Trial 0"]');
        await editorAction("Rotate left");
        await page.waitForSelector('.mg-media[data-rotation="270"] img');
        const frame = await page.locator(".mg-media").boundingBox();
        const rotated = await page.locator(".mg-media img").boundingBox();
        for (const key of ["x", "y", "width", "height"])
            assert(Math.abs(frame[key] - rotated[key]) < 1, key);
        await page.click('dialog [aria-label="View fullscreen"]');
        await checkFullscreen(page);
        await page.setViewportSize({ width: 640, height: 320 });
        await checkFullscreen(page);
        await page.setViewportSize({ width, height: 850 });
        await page.keyboard.press("ArrowRight");
        await page.waitForSelector('dialog.mg-full[aria-label="Trial 1"]');
        await page.waitForSelector(
            '.mg-stage :text-is("Original unavailable")',
        );
        await page.click('dialog [aria-label="Exit fullscreen"]');
        await page.click("dialog .mg-original button");
        await page.waitForSelector(
            "dialog output:text('Original unavailable')",
        );
        await editorAction("Rotate right");
        await page.waitForSelector('.mg-stage [data-rotation="90"]');
        await page.click("button:text-is('Edit date')");
        await page.fill("input[name=date]", "2026-02-02T01:02:03+02:00");
        await page.fill(
            "textarea[name=description]",
            "First line\nSecond line",
        );
        await page.click("dialog .mg-primary");
        await page.waitForSelector("#gallery dialog", { state: "hidden" });
        // Numbered album order puts the automatic pair at the end of the
        // library for the overlapping duplicate-group pagination checks.
        await page.click(".mg-tools summary");
        const sort = page.getByLabel("Sort by", { exact: true });
        assert.equal(await sort.inputValue(), "date");
        await sort.selectOption("album");
        await page.locator(".mg-sort").getByText("Descending").click();
        await page.click(".mg-tools summary");
        await page.getByRole("button", { name: "Clear album" }).click();
        const cleared = new URL(page.url()).searchParams;
        assert.equal(cleared.get("album"), null);
        assert.equal(cleared.get("sort"), "album-asc");
        await page.selectOption("select[name=status]", "active");
        await page.waitForFunction(
            () => document.querySelectorAll("article").length > 2,
        );
        await page
            .locator('select[aria-label="Thumbnail size"]')
            .first()
            .selectOption("Large");
        await page.getByLabel("Select Trial 7", { exact: true }).check();
        await page.locator('button:text-is("Last")').last().click();
        await page.locator("article input").last().check();
        await page.click("button:text-is('Edit labels')");
        assert.equal(
            await page.inputValue("dialog input[name=category]"),
            "Trip",
        );
        assert.equal(await tagField.inputValue(), "summer");
        await page.fill("dialog input[name=category]", "Tr");
        await page.keyboard.press("ArrowDown");
        await page.keyboard.press("Enter");
        assert.equal(
            await page.inputValue("dialog input[name=category]"),
            "Trip",
        );
        await page.fill("dialog input[name=tags]", "Travel, Beach");
        await page.click("dialog .mg-primary");
        await page.waitForSelector("#gallery dialog", { state: "hidden" });
        await page.waitForFunction(() =>
            document
                .querySelector("footer output")
                .textContent.includes("Saved 2 of 2"),
        );
        await page.locator("nav input[type=number]").first().fill("1");
        await page.keyboard.press("Enter");
        await page.waitForFunction(
            () =>
                document.querySelector("nav input[type=number]").value === "1",
        );
        const sizes = page.getByLabel("Items per page");
        const cards = page.locator("article");
        const countCards = (n) =>
            page.waitForFunction(
                (count) =>
                    document.querySelectorAll("article").length === count,
                n,
            );
        await sizes.last().selectOption("50");
        await countCards(50);
        assert.equal(await sizes.first().inputValue(), "50");
        await sizes.first().selectOption("100");
        await countCards(100);
        await sizes.last().selectOption("20");
        await countCards(20);
        await page.getByLabel("Select Trial 2", { exact: true }).check();
        assert(
            await page
                .getByText("Mark as duplicates", { exact: true })
                .isDisabled(),
        );
        await page.locator('button:text-is("Next")').first().click();
        assert.equal(
            await page.locator("nav input[type=number]").first().inputValue(),
            "21",
        );
        await page.getByLabel("Select Trial 25", { exact: true }).check();
        await page.getByLabel("Select Trial 26", { exact: true }).check();
        await page.getByText("Mark as duplicates", { exact: true }).click();
        await page.waitForSelector(
            'footer output:text("Duplicate links updated in this browser")',
        );
        await page.selectOption("select[name=status]", "duplicates");
        await countCards(5);
        assert.deepEqual(await cards.locator("small").allTextContents(), [
            "Group duplicate",
            "Group duplicate",
            "Linked 0002",
            "Linked 0002",
            "Linked 0002",
        ]);
        await page.getByText("Undo", { exact: true }).click();
        await countCards(2);
        await page.getByText("Redo", { exact: true }).click();
        await countCards(5);
        await page.evaluate(() => window.reopenMatrix());
        await countCards(5);
        assert.equal(await sizes.last().inputValue(), "20");
        for (const n of [2, 25, 26])
            await page.getByLabel("Select Trial " + n, { exact: true }).check();
        await page.getByText("Remove duplicate links", { exact: true }).click();
        await countCards(2);
        await sizes.first().selectOption("0");
        assert.equal(await sizes.last().inputValue(), "0");
        await page.selectOption("select[name=status]", "active");
        await page.waitForSelector('[aria-label="Edit Trial 2"]');
        await page.locator('button:text-is("Last")').first().click();
        const visibleIds = () =>
            page.locator(".mg-grid").evaluate((grid) => {
                const box = grid.getBoundingClientRect();
                return [...grid.children]
                    .filter((card) => {
                        const rect = card.getBoundingClientRect();
                        return rect.bottom > box.top && rect.top < box.bottom;
                    })
                    .map((card) => card.querySelector("input").value);
            });
        await page
            .locator(".mg-grid")
            .evaluate((grid) => (grid.scrollTop = grid.scrollHeight * 0.65));
        const [anchor] = await visibleIds();
        await sizes.first().selectOption("20");
        await countCards(20);
        assert((await visibleIds()).includes(anchor));
        await page.locator('button:text-is("Last")').first().click();
        await page.locator('button:text-is("Previous")').first().click();
        assert.equal(
            await page.locator("nav input[type=number]").first().inputValue(),
            "181",
        );
        await page.getByText("Select page", { exact: true }).click();
        await page.keyboard.press("ArrowLeft");
        assert.equal(
            await page.locator("nav input[type=number]").first().inputValue(),
            "161",
        );
        await page.keyboard.press("ArrowRight");
        await page.getByText("Mark as duplicates", { exact: true }).click();
        await page.waitForSelector('button:text-is("Clear selection")', {
            state: "hidden",
        });
        await page.selectOption("select[name=status]", "duplicates");
        await page.waitForSelector('article small:text("Linked")');
        // The last aligned page contains one of the two automatic matches.
        await page.waitForSelector('.mg-count:text("21 matches")');
        await page.locator('button:text-is("Last")').first().click();
        await page.evaluate(() => window.reopenMatrix());
        await page.waitForSelector('article small:text("Linked")');
        assert.equal(
            await page.locator("nav input[type=number]").first().inputValue(),
            "2",
        );
        await page.evaluate(async () => {
            const app = document.querySelector("script[type=module]").src;
            const { saveLinks, clearLibrary, get } = await import(
                new URL("storage.mjs", app)
            );
            const key = "matrix:catalog:1:duplicates";
            if (await saveLinks(key, 0, new Map()))
                throw Error("Stale duplicate edit accepted");
            if ((await get(key)).version !== 5)
                throw Error("Unexpected link version");
            await clearLibrary("matrix");
            if (await get(key)) throw Error("Forget retained manual links");
        });
        await page.evaluate(() => window.reopenMatrix(false));
        await countCards(2);
        await page.getByText("Select page", { exact: true }).click();
        await page.getByText("Mark as duplicates", { exact: true }).click();
        await page.waitForSelector('footer output:text("session only")');
        await page.getByText("Select page", { exact: true }).click();
        await page.getByText("Remove duplicate link", { exact: true }).click();
        await page.waitForSelector('button:text-is("Clear selection")', {
            state: "hidden",
        });
        assert.equal(await cards.count(), 2);
        if (width === 1280) {
            await page.evaluate(() => {
                const read = IDBObjectStore.prototype.get;
                IDBObjectStore.prototype.get = function (key) {
                    if (key === "matrix:catalog:1:duplicates") {
                        IDBObjectStore.prototype.get = read;
                        throw Error("Simulated unavailable storage");
                    }
                    return read.call(this, key);
                };
                window.reopenMatrix();
            });
            await page.waitForSelector(
                'footer output:text("Could not load manual duplicate links")',
            );
            await countCards(2);
            await page.getByText("Select page", { exact: true }).click();
            assert(
                await page
                    .getByText("Mark as duplicates", { exact: true })
                    .isDisabled(),
            );
            await page.evaluate(() => window.reopenMatrix());
            await countCards(2);
            assert.equal((await selectedIds()).length, 2);
            await page.evaluate(() => {
                const write = IDBObjectStore.prototype.put;
                IDBObjectStore.prototype.put = function (value, key) {
                    if (key === "matrix:catalog:1:duplicates") {
                        IDBObjectStore.prototype.put = write;
                        this.transaction.abort();
                        return;
                    }
                    return write.call(this, value, key);
                };
            });
            await page.getByText("Mark as duplicates", { exact: true }).click();
            await page.waitForSelector(
                'footer output:text("Could not save duplicate links")',
            );
            assert.equal(
                await page.locator("article input:checked").count(),
                2,
            );
            assert(await page.getByText("Undo", { exact: true }).isDisabled());
            await page.evaluate(() => window.reopenMatrix(false, 641));
            await countCards(2);
            await page.selectOption("select[name=status]", "active");
            await sizes.first().selectOption("100");
            await countCards(100);
            for (let i = 0; i < 7; i++) {
                if (i)
                    await page
                        .locator('button:text-is("Next")')
                        .first()
                        .click();
                await page.getByText("Select page", { exact: true }).click();
            }
            await page.waitForSelector('.mg-selection:text("600 selected")');
            await page.waitForSelector(
                'footer output:text("Select up to 640 items")',
            );
            assert.equal(
                await page.locator("article input:checked").count(),
                59,
            );
            await page.getByText("Select all matching items (641)").click();
            assert.equal(
                await page
                    .getByText("Mark as duplicates", { exact: true })
                    .count(),
                0,
            );
            await page.getByText("Deselect page", { exact: true }).click();
            await page.evaluate(() => window.reopenMatrix(false, 642));
            await page.waitForSelector('.mg-selection:text("541 selected")');
            await page.click('button:text-is("Clear selection")');
            await sizes.first().selectOption("20");
            const position = page.locator("nav input[type=number]").first();
            await position.fill("41");
            await position.press("Enter");
            await page.getByText("Select page", { exact: true }).click();
            await page.keyboard.press("ArrowRight");
            assert.equal(await position.inputValue(), "61");
            await page.getByText("Trash selected", { exact: true }).click();
            await page.waitForFunction(
                () =>
                    document.querySelector("nav input[type=number]").value ===
                    "41",
            );
            assert.equal(
                await page
                    .locator(".mg-grid")
                    .evaluate((grid) => grid.scrollTop),
                0,
            );
            await sizes.first().selectOption("100");
            await page.evaluate(() => window.reopenMatrix(false, 1280));
            await page.getByText("Select all matching items (1280)").click();
            await page.click('button:text-is("Trash selected")');
            await page.waitForSelector(
                'footer output:text("Saved 1280 of 1280")',
            );
            await countCards(0);
            await page.evaluate(() => (window.partialEdit = true));
            await page.click('button:text-is("Undo")');
            await countCards(1);
            assert(await page.isEnabled('button:text-is("Undo")'));
            await page.click('button:text-is("Redo")');
            await countCards(0);
            await page.click('button:text-is("Undo")');
            await countCards(1);
            await page.click('button:text-is("Undo")');
            await countCards(100);
            await page.evaluate(() => window.reopenMatrix(false, 1281));
            await page.getByText("Select all matching items (1281)").click();
            await page.click('button:text-is("Trash selected")');
            await page.click(
                'dialog[aria-label*="1281"] button:text-is("Cancel")',
            );
            await page.waitForSelector('.mg-selection:text("1281 selected")');
            await page.click('button:text-is("Trash selected")');
            await page.click(
                'dialog[aria-label*="1281"] button:text-is("Trash")',
            );
            await countCards(0);
            assert(await page.isDisabled('button:text-is("Undo")'));
            assert(await page.isDisabled('button:text-is("Redo")'));
            await page.evaluate(() => window.reopenMatrix(false, 50000));
            await page.getByText("Select all matching items (50000)").click();
            await page.getByText("Deselect page", { exact: true }).click();
            await page.evaluate(() => window.reopenMatrix(false, 50001));
            await page.waitForSelector('.mg-selection:text("49900 selected")');
            assert.equal(await cards.count(), 100);
            await page.click('button:text-is("Trash selected")');
            await page.waitForSelector('dialog[aria-label*="49900"]');
            await page.click(
                'dialog[aria-label*="49900"] button:text-is("Cancel")',
            );
            await page.waitForSelector('.mg-selection:text("49900 selected")');
            await page.click('button:text-is("Clear selection")');
        }
        if (process.argv.includes("--measure")) {
            await page.evaluate(async (seed) => {
                const app = document.querySelector("script[type=module]").src;
                const { transaction } = await import(
                    new URL("storage.mjs", app)
                );
                const { library } = await import(new URL("library.mjs", app));
                const config = {
                    id: "warm",
                    catalogId: "test",
                    generation: "1",
                    persist: true,
                };
                const data = library(
                    config,
                    () => {
                        throw Error("Unexpected warm cache miss");
                    },
                    new AbortController().signal,
                );
                const icon = await fetch(
                    document.querySelector("link[rel=icon]").href,
                );
                const blob = await icon.blob();
                const { recipe, sha256 } = seed.thumbnails[320];
                await transaction("previews", (store) => {
                    for (let i = 0; i < 420; i++) {
                        const id = String(i).padStart(4, "0");
                        store.put(
                            { blob, time: Date.now() },
                            ["warm", "test", "1", id, 320, recipe, sha256].join(
                                ":",
                            ),
                        );
                    }
                });
                sessionStorage.setItem(
                    "gallery.view.matrix",
                    JSON.stringify({ version: 2, fixed: 20, sort: [["date", 1]] }),
                );
                history.replaceState(null, "", "/");
                window.reopenMatrix(false, 50000, data.preview);
            }, item);
            await page.waitForSelector('.mg-count:text("50000 matches")');
            const decoded = () =>
                page.waitForFunction(() => {
                    const images = document.querySelectorAll(
                        "article > button:first-child",
                    );
                    return (
                        images.length === 20 &&
                        [...images].every(
                            (button) =>
                                button.getBoundingClientRect().top >=
                                    document
                                        .querySelector(".mg-grid")
                                        .getBoundingClientRect().bottom ||
                                button.querySelector("img")?.naturalWidth > 0,
                        )
                    );
                });
            await decoded();
            const timings = [];
            for (let i = 1; i <= 20; i++) {
                const start = await page
                    .locator('button:text-is("Next")')
                    .first()
                    .evaluate((button) => {
                        const before = performance.now();
                        button.click();
                        return before;
                    });
                await decoded();
                timings.push(
                    await page.evaluate((t) => performance.now() - t, start),
                );
                assert.equal(
                    await page
                        .locator("nav input[type=number]")
                        .first()
                        .inputValue(),
                    String(1 + 20 * i),
                );
            }
            console.log(
                "50,000 rows, 20 cached page changes, p95 ms",
                width,
                Math.round(timings.sort((a, b) => a - b)[18]),
            );
        }
        assert.deepEqual(publisherRequests, []);
        assert.deepEqual(errors, []);
        console.log("Browser pass at", width, "px");
        await context.close();
    }
}

let browser;
try {
    browser = await chromium.launch({ ignoreDefaultArgs: ["--hide-scrollbars"] });
    hostedMode = false;
    if (!galleryMobileOnly && !process.argv.includes("--zoom-only")) {
        const shares = await browser.newContext({viewport:{width:390,height:844}});
        await markTest(shares);
        await checkSharedMedia(shares, base, () => sharedPosts, (reject) => { rejectSharedMedia = reject; });
        assert.equal(sharedPosts, 1, "only the intentional missed-worker sample reaches the host");
        await shares.close();
        for (const width of [390, 1280]) {
            const phone = await browser.newContext({viewport:{width,height:844}});
            await markTest(phone);
            await checkBackup(phone,base);
            console.log("Phone backup, settings and recovery passed at", width, "px");
        }
    }
    if (!galleryMobileOnly && !process.argv.includes("--zoom-only") && !process.argv.includes("--phone-only"))
        for (const width of [1280, 390]) await checkConnectorReset(browser, width);
    if (!galleryMobileOnly && !process.argv.includes("--phone-only")) {
        await checkInspection(browser);
        console.log("Photo and video inspection passed");
    }
    hostedMode = true;
    if (!process.argv.includes("--zoom-only") && !process.argv.includes("--phone-only")) await checkGallery(browser);
} finally {
    await browser?.close();
    server.closeAllConnections();
    server.close();
}
