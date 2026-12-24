import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import {
    settings,
    fixture,
    hex,
    pin,
    file,
} from "../test/fixtures/phone-library.mjs";

export async function checkBackup(context, base) {
    const f = fixture();
    const errors = [];
    let releasePart;
    const delay = new Promise((resolve) => (releasePart = resolve));
    let interrupted = true,
        reads = 0;
    const headers = {
        "Access-Control-Allow-Origin": base,
        "Access-Control-Expose-Headers":
            "ETag, Content-Range, x-amz-version-id, x-amz-checksum-sha256",
    };
    await context.route("https://api.test/**", async (route) => {
        const req = route.request();
        const url = new URL(req.url());
        const path = url.pathname.slice(4);
        if (
            !/^(library|uploads|thumbnail-settings|media-urls|media\/)/.test(
                path,
            )
        )
            return route.fulfill({
                headers,
                json: { ...pin, items: [], categories: [], sequence: "0" },
            });
        const result = await f.api(path + url.search, req.postDataJSON());
        return route.fulfill({ status: result.status, headers, json: result });
    });
    await context.route("https://media.test/**", async (route) => {
        const req = route.request();
        assert.ok(!req.headers().authorization);
        if (req.method() === "PUT") {
            if (interrupted) {
                interrupted = false;
                await delay;
                return route.fulfill({ status: 503, headers });
            }
            const etag = f.put(req.url(), req.postDataBuffer());
            return route.fulfill({
                headers: {
                    ...headers,
                    etag,
                    "x-amz-checksum-sha256":
                        req.headers()["x-amz-checksum-sha256"],
                },
            });
        }
        const key = new URL(req.url()).pathname.slice(1);
        const object = f.objects.get(key);
        if (key.includes("thumbnails"))
            return route.fulfill({
                headers,
                body: object.bytes,
                contentType: "image/webp",
            });
        if (!req.headers().range)
            return route.fulfill({
                headers,
                body: object.bytes,
                contentType: "image/png",
            });
        assert.equal(req.headers().range, "bytes=0-0");
        reads++;
        return route.fulfill({
            status: 206,
            headers: {
                ...headers,
                etag: object.ETag,
                "x-amz-version-id": object.VersionId,
                "Content-Range": "bytes 0-0/" + object.bytes.length,
            },
            body: object.bytes.subarray(0, 1),
        });
    });
    async function connect() {
        const page = await context.newPage();
        page.on("pageerror", (error) => errors.push(error.message));
        page.setDefaultTimeout(8000);
        await page.goto(base);
        if (!(await page.inputValue("#label"))) {
            await page.fill("#label", "Phone");
            await page.fill("#endpoint", "https://api.test");
        }
        await page.fill("#key", "test");
        await page.click("#open");
        await page.waitForSelector("#menu-trigger");
        return page;
    }
    async function open(page) {
        await page.click("#menu-trigger");
        await page.click("#open-backup");
    }
    const first = await connect();
    await first.click("#menu-trigger");
    await first.click("#open-settings");
    const grid = first.locator("[name=thumbnailSize]");
    await grid.fill("192");
    await f.request("thumbnail-settings", {
        values: settings.stale,
        etag: null,
    });
    await first.click("text=Save thumbnails");
    await first.waitForSelector("text=Saved value 96");
    assert.equal(await grid.inputValue(), "192");
    await first.click("text=Save over newer values");
    await first.waitForSelector("#thumbnail-settings p:text-is('Saved.')");
    await first.click("#settings form button");
    await open(first);
    const pic = {
        name: "phone.png",
        mimeType: "image/png",
        buffer: readFileSync("static-website/industrial-curiosity.png"),
    };
    await first.setViewportSize({ width: 390, height: 844 });
    assert.ok(await first.isDisabled("#backup-submit"));
    const chooser = first.waitForEvent("filechooser");
    await first.click("#backup-choose");
    await (
        await chooser
    ).setFiles([
        { ...pic, buffer: Buffer.alloc(0) },
        { ...pic, buffer: Buffer.from("text") },
        pic,
    ]);
    await first.waitForSelector("#backup-submit:enabled");
    assert.match(await first.textContent("#backup-list"), /Empty file/);
    assert.match(
        await first.textContent("#backup-list"),
        /Unrecognized format/,
    );
    const different = Buffer.from(pic.buffer);
    different[different.length - 1] ^= 1;
    // Supply deterministic picker metadata independently of the test machine's clock.
    async function selectFiles(page, entries) {
        await page.locator("#backup-picker").evaluate(
            (picker, files) => {
                const transfer = new globalThis.DataTransfer();
                for (const { name, bytes, lastModified } of files) {
                    transfer.items.add(
                        new globalThis.File([new Uint8Array(bytes)], name, {
                            type: "image/png",
                            lastModified,
                        }),
                    );
                }
                picker.files = transfer.files;
                picker.dispatchEvent(new Event("change"));
            },
            entries.map(({ name, buffer, lastModified }) => ({
                name,
                bytes: [...buffer],
                lastModified,
            })),
        );
    }
    const modified = "2021-03-14T07:15:44.023Z";
    const original = { ...pic, lastModified: Date.parse(modified) };
    await selectFiles(first, [
        { ...original, name: "IMG_20200101_010203.png", buffer: different },
        original,
        { ...original, name: "second.png" },
    ]);
    await first.waitForSelector("#backup-cost:has-text('3 files')");
    const firstRows = await first.textContent("#backup-list");
    assert.match(
        firstRows,
        /2020-01-01 01:02:03 · Estimated from filename · Time zone unknown/,
    );
    assert.match(
        firstRows,
        /2021-03-14 07:15:44.023 UTC · Estimated from file modification time/,
    );
    const includeFirst = first.locator("#backup-list input").first();
    await includeFirst.uncheck();
    await first.waitForSelector("#backup-cost:has-text('2 files')");
    assert.ok(
        await first
            .locator("#backup")
            .evaluate((dialog) => dialog.scrollWidth <= dialog.clientWidth),
    );
    const partStarted = first.waitForRequest((req) => req.method() === "PUT");
    await first.click("#backup-submit");
    await partStarted;
    assert.equal(
        await first
            .getByRole("checkbox", { name: "Include IMG_20200101_010203.png" })
            .isChecked(),
        false,
    );
    assert.ok(await first.isDisabled("#backup-submit"));
    await first.waitForFunction(
        () => globalThis.navigator.serviceWorker.controller !== null,
    );
    await first.route(base + "/release.json", (route) =>
        route.fulfill({ json: { tag: "fixture-update" } }),
    );
    await first.evaluate(() => {
        const workers = globalThis.navigator.serviceWorker;
        workers.controller.postMessage = (_message, ports) =>
            ports[0].postMessage({ version: "fixture-update" });
        workers.dispatchEvent(new Event("controllerchange"));
    });
    await first.waitForSelector("#upgrade");
    assert.ok(await first.isVisible("#backup"));
    releasePart();
    await first.waitForSelector("#backup-list:has-text('Upload interrupted')");
    const second = await connect();
    await open(second);
    await second.waitForSelector("#backup-status:text('another tab')");
    const reloaded = first.waitForEvent("load");
    await first.click("#backup form button");
    await reloaded;
    await first.close();
    await second.click("#backup form button");
    await open(second);
    await second.waitForSelector("#backup-list:has-text('same file')");
    await second.setInputFiles("#backup-picker", { ...pic, buffer: different });
    await second.waitForSelector("#backup-cost:has-text('1 file')");
    await second.setInputFiles("#backup-picker", {
        ...pic,
        name: "IMG_20010101_120000.png",
    });
    await second.waitForSelector(
        "#backup-list article:has-text('Paused'):not(:has-text('same file'))",
    );
    await second.click("#backup-list button:text-is('Resume')");
    await second.waitForSelector("#backup-list b:text-is('Backed up')");
    assert.equal(reads, 0);
    const published = (await f.request("media/" + hex(pic.buffer))).media;
    assert.equal(published.date, modified);
    assert.equal(published.dateSource, "modified");
    assert.equal(published.offsetUnknown, false);
    assert.match(
        await second.textContent("#backup-list"),
        /2021-03-14 07:15:44.023 UTC/,
    );
    await second.click("#backup-list button:text-is('View in gallery')");
    await second.waitForFunction(
        () =>
            globalThis.document.querySelector("dialog.mg-full .mg-media img")
                ?.naturalWidth === 512,
    );
    await second.click('dialog.mg-full [aria-label="Exit fullscreen"]');
    await second.waitForSelector(".mg-date-summary:visible");
    assert.match(
        await second.textContent(".mg-date-summary"),
        /Estimated from file modification time/,
    );
    await second.click('dialog.mg-dialog [aria-label="Close"]');
    assert.ok(await second.isVisible("#backup"));
    await second.click("#backup-actions button:text-is('Free up space')");
    await second.waitForSelector("#backup-list a");
    assert.equal(reads, 1);
    assert.equal(f.rows.get("CONTROL").sequence.N, "3");
    assert.equal(f.handles.size, 0);
    assert.equal(
        await second.locator("#backup-list button:text-is('Delete')").count(),
        0,
    );
    assert.match(await second.textContent("#backup-actions"), /0 photos/);
    await second.click("text=I compared all original parts");
    assert.match(await second.textContent("#backup-actions"), /1 photos/);
    await second.evaluate(() => globalThis.dispatchEvent(new Event("blur")));
    assert.equal(await second.locator("#backup-list a").count(), 0);
    assert.match(await second.textContent("#backup-actions"), /0 photos/);
    await second.click("#backup form button");
    await open(second);
    await second.waitForSelector(
        "#backup-list:has-text('Previously backed up')",
    );
    assert.equal(await second.locator("#backup-actions button").count(), 0);
    await second.click("#backup form button");
    const orphan = file(Buffer.from("storage lost"), "unsent.jpg");
    await f.request("uploads", orphan);
    // A pending upload from the previous website survived a storage reset.
    const legacyBytes = Buffer.concat([pic.buffer, Buffer.from([1])]);
    const legacy = file(legacyBytes, "legacy.png");
    await f.request("uploads", legacy);
    const row = [...f.rows.values()].find(
        (entry) =>
            entry.SK?.S.startsWith("UPLOAD#") &&
            entry.SK.S.endsWith(legacy.operationId),
    );
    const undated = JSON.parse(row.data.S);
    undated.date = "0001-01-01T00:00:00.000000000Z";
    delete undated.dateSource;
    delete undated.offsetUnknown;
    row.data.S = JSON.stringify(undated);
    await second.evaluate(async () => {
        const script = globalThis.document.querySelector(
            "script[type=module]",
        ).src;
        const { transaction } = await import(new URL("storage.mjs", script));
        await transaction("local", (store) => store.clear());
    });
    await open(second);
    await second.waitForSelector(
        "#backup-warning:has-text('Recovered unfinished')",
    );
    await second.waitForSelector("#backup-list:has-text('unsent.jpg')");
    const unsent = second.locator(
        "#backup-list article:has-text('unsent.jpg')",
    );
    await unsent.getByText("Cancel upload").click();
    await unsent.waitFor({ state: "detached" });
    await second.waitForSelector(
        "#backup-list article:has-text('legacy.png') input[type=datetime-local]",
    );
    await selectFiles(second, [
        { ...original, name: "legacy.png", buffer: legacyBytes },
    ]);
    await second.click("#backup-list button:text-is('Resume')");
    await second.waitForSelector("#backup-list b:text-is('Backed up')");
    const repaired = await f.request("uploads/" + legacy.operationId);
    assert.equal(repaired.date, modified);
    assert.equal(repaired.dateSource, "modified");
    assert.equal(repaired.state, "done");
    assert.equal(
        (await f.request("uploads/" + orphan.operationId)).state,
        "cancelled",
    );
    const noDate = { ...pic, buffer: different, lastModified: 0 };
    await selectFiles(second, [
        noDate,
        {
            ...original,
            name: "ready.png",
            buffer: Buffer.concat([different, Buffer.from([0])]),
        },
    ]);
    await second.waitForSelector("#backup-cost:has-text('1 file')");
    await second.waitForSelector(
        "#backup-list input[type=datetime-local]:enabled",
    );
    await second.click("#backup-submit");
    await second.waitForSelector(
        "#backup-list article:has-text('ready.png') b:text-is('Backed up')",
    );
    assert.equal(f.rows.has("MEDIA#" + hex(different)), false);
    await selectFiles(second, [noDate]);
    await second.waitForSelector("#backup-status:has-text('missing dates')");
    assert.ok(await second.isDisabled("#backup-submit"));
    await second.fill(
        "#backup-list input[type=datetime-local]",
        "2022-04-12T11:13",
    );
    await second.click("#backup-list button:text-is('Use this date')");
    await second.click("#backup-submit");
    await second.waitForSelector("#backup-list b:text-is('Backed up')");
    const entered = (await f.request("media/" + hex(different))).media;
    assert.equal(entered.date, "2022-04-12T11:13:00Z");
    assert.equal(entered.dateOrigin, "manual");
    assert.equal(entered.offsetUnknown, true);
    assert.match(
        await second.textContent("#backup-list"),
        /Entered manually · Time zone unknown/,
    );
    await second.evaluate(() => {
        const prototype = globalThis.IDBObjectStore.prototype;
        const put = prototype.put;
        prototype.put = function (value, key) {
            if (String(key).includes(":backup:")) throw Error("storage quota");
            return put.call(this, value, key);
        };
    });
    await second.setInputFiles("#backup-picker", pic);
    await second.waitForSelector("#backup-list b:text-is('Already backed up')");
    assert.match(
        await second.textContent("#backup-list"),
        /2021-03-14 07:15:44.023 UTC/,
    );
    await second.waitForSelector(
        "#backup-warning:has-text('Device storage failed')",
    );
    await second.click("#backup-actions button:text-is('Free up space')");
    await second.waitForSelector("#backup-list a");
    await second.evaluate(() => {
        const channel = new globalThis.BroadcastChannel("gallery-devices");
        channel.postMessage({
            forgot: JSON.parse(globalThis.localStorage.getItem("libraries"))[0]
                .id,
        });
        channel.close();
    });
    await second.waitForSelector("#backup", { state: "hidden" });
    assert.equal(await second.locator("#backup-list article").count(), 0);
    assert.deepEqual(errors, []);
    await context.close();
}
