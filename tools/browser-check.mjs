import { chromium } from "playwright";
import { readFileSync, existsSync } from "node:fs";
import { createServer } from "node:http";
import { createHash } from "node:crypto";
import assert from "node:assert/strict";
import { extname } from "node:path";
import "./build-gallery.mjs";
const types = {
    ".html": "text/html",
    ".js": "text/javascript",
    ".mjs": "text/javascript",
    ".css": "text/css",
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
const server = createServer((req, res) => {
    const pathname = new URL(req.url, "http://localhost").pathname;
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
    if (!hostedMode) return res.end(readFileSync(file));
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
let browser;
try {
    browser = await chromium.launch();
    const hosted = await browser.newPage();
    hosted.setDefaultTimeout(8000);
    await hosted.goto(base);
    await hosted.waitForFunction(() => navigator.serviceWorker.controller);
    await hosted.click("#accept");
    assert.equal(await hosted.title(), "Old Gallery");
    assert.equal(
        await hosted.evaluate(() => localStorage.getItem("gallery.trusted")),
        "yes",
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
    await hosted.context().setOffline(false);
    await update();
    await hosted.waitForSelector("#upgrade");
    await Promise.all([hosted.waitForEvent("load"), hosted.click("#upgrade")]);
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
    await hosted.close();

    // A normal reload picks up a newer entry even during the background cooldown.
    servedTag = previous;
    const fresh = await browser.newPage();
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
    for (const width of [1280, 390]) {
        const context = await browser.newContext({
            viewport: { width, height: 850 },
        });
        await context.addInitScript(() =>
            document.addEventListener("DOMContentLoaded", () => {
                const banner = document.createElement("div");
                banner.textContent = "Automated gallery test";
                banner.style.cssText =
                    "position:fixed;top:0;left:0;width:100%;background:#222;color:white;z-index:99999;font:11px sans-serif;text-align:center;pointer-events:none";
                document.body.append(banner);
            }),
        );
        const page = await context.newPage();
        page.setDefaultTimeout(6000);
        const errors = [];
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
            id: "1".repeat(64),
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
            size: 120,
            thumbnails: { 320: { status: "ready", recipe: 1, sha256 } },
        };
        let downloads = 0;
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
            if (path === "/preview") {
                downloads++;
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
                urls: { [item.id]: "https://fixtures.invalid/preview" },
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
        await page.click('[aria-label="Edit Hilltop"]');
        await page.fill("input[name=title]", "Sunset");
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
        await page.fill("input[type=search]", "no such title");
        await page.waitForSelector("article", { state: "hidden" });
        await page.fill("input[type=search]", "Sunset");
        await page.waitForSelector("article img");
        assert.equal(downloads, 1);
        await page.click("#switch");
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
        await page.fill("#pass", "synthetic password");
        await page.click("#open");
        await page.waitForSelector("article img");
        assert.equal(downloads, 1);
        await context.setOffline(false);
        await page.reload();
        assert.equal(await page.inputValue("#label"), "Family");
        assert(await page.isHidden("#pass"));
        await page.selectOption("#saved", "");
        await page.fill("#label", "Work");
        await page.fill("#endpoint", "https://fixtures.invalid/work");
        await page.fill("#key", "work-key");
        await page.uncheck("#cache");
        await page.click("#open");
        await page.waitForSelector("#libraries");
        await page.reload();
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
        await page.click("#open");
        await page.waitForSelector("#libraries");
        await page.selectOption("#libraries", { label: "Family" });
        await page.waitForSelector("article img");
        assert.equal(
            await page.textContent("#libraries option:checked"),
            "Family",
        );
        await page.reload();
        assert.equal(await page.inputValue("#label"), "Family");
        await page.selectOption("#saved", { label: "Work" });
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
        await page.click("#switch");
        assert(await page.isHidden("#key"));
        await page.click("#open");
        await page.waitForSelector("#libraries");
        await page.selectOption("#libraries", { label: "Family" });
        await page.waitForSelector("#pass");
        assert.equal(await page.inputValue("#label"), "Family");
        await page.selectOption("#saved", { label: "Work" });
        page.once("dialog", (d) => d.accept());
        await page.click("#forget");
        await page.waitForSelector("#status:text('removed')");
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
            await page.evaluate(() => document.documentElement.scrollWidth),
            width,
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
                await page.click("#switch");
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
        await session.send("Network.emulateNetworkConditions", {
            offline: false,
            latency: 0,
            downloadThroughput: -1,
            uploadThroughput: -1,
        });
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
        // Exercise a full page boundary without downloading originals.
        await page.evaluate(async (seed) => {
            const { mount } = await import(
                new URL(
                    "manager.mjs",
                    document.querySelector("script[type=module]").src,
                )
            );
            const root = document.querySelector("#gallery");
            document.querySelector("#setup").hidden = true;
            root.hidden = false;
            const manager = mount(root, {
                libraryId: "matrix",
                preview: async () => null,
                save: async (changes) =>
                    changes.map(({ item, patch }) => ({ ...item, ...patch })),
            });
            manager.update(
                Array.from({ length: 201 }, (_, n) => ({
                    ...seed,
                    id: String(n).padStart(4, "0"),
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
                    tags: ["summer"],
                    category: "Trip",
                })),
                true,
            );
        }, item);
        await page.waitForSelector('[aria-label="Edit Trial 0"]');
        await page.selectOption("select[name=status]", "duplicates");
        await page.waitForFunction(
            () => document.querySelectorAll("article").length === 2,
        );
        await page.selectOption("select[name=album]", "sea");
        await page.click('[aria-label="Edit Trial 0"]');
        await page.click("dialog button:text-is('Fullscreen')");
        await page.keyboard.press("ArrowRight");
        await page.waitForSelector('dialog.mg-full[aria-label="Trial 1"]');
        await page.click("button:text-is('Exit fullscreen')");
        await page.click("dialog button:text-is('Rotate right')");
        await page.waitForSelector('.mg-stage [data-rotation="90"]');
        await page.click("button:text-is('Edit date')");
        await page.fill("input[name=date]", "2026-02-02T01:02:03+02:00");
        await page.fill(
            "textarea[name=description]",
            "First line\nSecond line",
        );
        await page.click("dialog .mg-primary");
        await page.waitForSelector("#gallery dialog", { state: "hidden" });
        await page.selectOption("select[name=album]", "");
        await page.selectOption("select[name=status]", "active");
        await page.waitForFunction(
            () => document.querySelectorAll("article").length > 2,
        );
        await page
            .locator('select[aria-label="Thumbnail size"]')
            .first()
            .selectOption("Large");
        await page.locator("article input").first().check();
        await page.locator('button:text-is("Last")').last().click();
        await page.locator("article input").last().check();
        await page.click("button:text-is('Replace labels')");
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
        assert.deepEqual(errors, []);
        console.log("Browser pass at", width, "px");
        await context.close();
    }
} finally {
    await browser?.close();
    server.closeAllConnections();
    server.close();
}
