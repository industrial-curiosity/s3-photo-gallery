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
const server = createServer((req, res) => {
    const path = req.url === "/" ? "/index.html" : req.url;
    const file = ["release", "assets"]
        .map((d) => ".gallery-build/" + d + path)
        .find((f) => !f.includes("..") && existsSync(f));
    if (!file || !types[extname(file)]) {
        res.writeHead(404);
        res.end();
        return;
    }
    res.setHeader("content-type", types[extname(file)]);
    res.end(readFileSync(file));
});
await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
const base = "http://127.0.0.1:" + server.address().port;
let browser;
try {
    browser = await chromium.launch();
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
            assert.equal(req.headers().authorization, "Bearer dummy");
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
        await page.waitForFunction(() => navigator.serviceWorker.controller);
        const second = await context.newPage();
        await second.goto(base);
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
        assert.equal(await getStorage(second), first);
        const race = async (p) =>
            p.evaluate(async (now) => {
                const mod = await import(
                    new URL(
                        "storage.mjs",
                        document.querySelector("script[type=module]").src,
                    )
                );
                return mod.reserve(now);
            }, first + 43200000);
        const winners = await Promise.all([race(page), race(second)]);
        assert.equal(winners.filter(Boolean).length, 1);
        await second.close();
        let attempts = 0;
        await page.route("**/release.json", (route) => {
            attempts++;
            return route.fulfill({ status: 503 });
        });
        await page.evaluate(async () => {
            const mod = await import(
                new URL(
                    "storage.mjs",
                    document.querySelector("script[type=module]").src,
                )
            );
            await mod.put("lastAttempt", Date.now() - 43200000);
            window.dispatchEvent(new Event("online"));
        });
        await page.waitForFunction(() =>
            document
                .querySelector("#status")
                .textContent.includes("Unable to check"),
        );
        await page.evaluate(() => window.dispatchEvent(new Event("online")));
        await page.waitForTimeout(100);
        assert.equal(attempts, 1);
        await page.fill("#label", "Family");
        await page.fill("#endpoint", "https://fixtures.invalid");
        await page.fill("#key", "dummy");
        await page.check("#remember");
        await page.fill("#pass", "synthetic password");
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
        await page.selectOption("#saved", { label: "Family" });
        await context.setOffline(true);
        await page.fill("#pass", "synthetic password");
        await page.click("#open");
        await page.waitForSelector("article img");
        assert.equal(downloads, 1);
        await page.click("#switch");
        await context.setOffline(false);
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
        assert.equal(attempts, 1);
        const remaining = await page.evaluate(async () => {
            const app = document.querySelector("script[type=module]").src;
            const { transaction } = await import(new URL("storage.mjs", app));
            const { trim } = await import(new URL("library.mjs", app));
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
        await page.waitForSelector("dialog", { state: "hidden" });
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
        await page.waitForSelector("dialog", { state: "hidden" });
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
