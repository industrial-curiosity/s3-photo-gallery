import assert from "node:assert/strict";

export async function checkSharedMedia(context, base, hostPosts, rollback) {
    const page = await context.newPage();
    page.setDefaultTimeout(10000);
    await page.goto(base);
    await page.evaluate(async () => {
        await navigator.serviceWorker.register("/sw.js");
        await navigator.serviceWorker.ready;
    });
    await page.reload();
    await page.waitForFunction(() =>
        Boolean(navigator.serviceWorker.controller),
    );
    const manifestUrl = await page
        .locator('link[rel="manifest"]')
        .getAttribute("href");
    assert.equal(manifestUrl, "/app.webmanifest");
    const readManifest = () =>
        page.evaluate(async (path) => {
            const response = await fetch(path);
            const data = await response.json();
            const sizes = [];
            for (const icon of data.icons.filter(
                (entry) => entry.type === "image/png",
            )) {
                const file = await fetch(new URL(icon.src, response.url));
                const bitmap = await globalThis.createImageBitmap(
                    await file.blob(),
                );
                sizes.push([icon.sizes, bitmap.width, bitmap.height]);
                bitmap.close();
            }
            return {
                action: new URL(data.share_target.action, response.url).href,
                sizes,
            };
        }, manifestUrl);
    assert.deepEqual(await readManifest(), {
        action: base + "/share-media",
        sizes: [
            ["192x192", 192, 192],
            ["512x512", 512, 512],
        ],
    });
    await context.setOffline(true);
    assert.deepEqual(await readManifest(), {
        action: base + "/share-media",
        sizes: [
            ["192x192", 192, 192],
            ["512x512", 512, 512],
        ],
    });
    await context.setOffline(false);
    await page.evaluate(() => {
        globalThis.installCalls = 0;
        const event = new Event("beforeinstallprompt", { cancelable: true });
        event.prompt = async () => {
            globalThis.installCalls++;
        };
        globalThis.dispatchEvent(event);
    });
    await page
        .getByRole("button", { name: "Install app", exact: true })
        .click();
    assert.equal(await page.evaluate(() => globalThis.installCalls), 1);
    assert.equal(await page.locator("[data-install]:visible").count(), 0);
    await page.evaluate(() => {
        const event = new Event("beforeinstallprompt");
        event.prompt = async () => {};
        globalThis.dispatchEvent(event);
        globalThis.dispatchEvent(new Event("appinstalled"));
    });
    assert.equal(await page.locator("[data-install]:not([hidden])").count(), 0);
    let apiCalls = 0;
    await context.route("https://api.test/**", (route) => {
        apiCalls++;
        return route.abort();
    });
    await context.route(base + "/share-fixture", (route) =>
        route.fulfill({
            contentType: "text/html",
            body: "<!doctype html><title>Automated share fixture</title><p>Disposable multipart navigation fixture</p>",
        }),
    );
    async function share(entries, offline = false, recovery = false) {
        await page.goto(base + "/share-fixture");
        if (offline) await context.setOffline(true);
        await page.evaluate((values) => {
            const form = globalThis.document.createElement("form");
            form.method = "POST";
            form.action = "/share-media";
            form.enctype = "multipart/form-data";
            const input = globalThis.document.createElement("input");
            input.type = "file";
            input.name = "files";
            input.multiple = true;
            const data = new globalThis.DataTransfer();
            for (const value of values)
                data.items.add(
                    new File([value], "disposable.jpg", { type: "image/jpeg" }),
                );
            input.files = data.files;
            form.append(input);
            globalThis.document.body.append(form);
            form.submit();
        }, entries);
        if (recovery) {
            await page.waitForURL(base + "/share-media");
            await page.waitForSelector("text=Could not receive these files");
            return;
        }
        await page.waitForURL((url) => url.pathname === "/" && url.hash === "");
        await page
            .waitForSelector(
                'section[aria-label="Shared media"] button:enabled',
            )
            .catch(async (error) => {
                console.error(
                    "Share fixture URL",
                    page.url(),
                    "content",
                    (await page.locator("body").innerText()).slice(0, 800),
                );
                throw error;
            });
    }
    await share(["first", "second"]);
    const panel = page.locator('section[aria-label="Shared media"]');
    await page.waitForFunction(() =>
        globalThis.document
            .querySelector('section[aria-label="Shared media"]')
            .textContent.includes("2 shared files"),
    );
    assert.equal(apiCalls, 0);
    assert.equal(await page.evaluate(() => globalThis.location.hash), "");
    await panel.getByText("Dismiss shared files", { exact: true }).click();
    assert.equal(await panel.isVisible(), false);
    await share(["offline"], true);
    await page.waitForFunction(() =>
        globalThis.document
            .querySelector('section[aria-label="Shared media"]')
            .textContent.includes("1 shared file"),
    );
    assert.equal(apiCalls, 0);
    await context.setOffline(false);
    await page.waitForSelector("#offline", { state: "hidden" });
    await panel.getByText("Dismiss shared files", { exact: true }).click();
    await page.goto(base + "/#share=expired");
    await page.reload();
    await page.waitForFunction(() =>
        globalThis.document
            .querySelector('section[aria-label="Shared media"]')
            .textContent.includes("no longer available"),
    );
    assert.equal(apiCalls, 0);
    assert.equal(
        hostPosts(),
        0,
        "intercepted multipart bodies must stay local",
    );
    async function replaceWorker(reject) {
        rollback(reject);
        await page.evaluate(async () => {
            const changed = new Promise((resolve) =>
                navigator.serviceWorker.addEventListener(
                    "controllerchange",
                    () => resolve(),
                    { once: true },
                ),
            );
            const registration =
                await navigator.serviceWorker.getRegistration();
            await registration.update();
            await changed;
        });
    }
    // A stale installed share declaration must remain local during rollback.
    await replaceWorker(true);
    await share(["stale registration"], false, true);
    assert.equal(hostPosts(), 0);
    assert.equal(apiCalls, 0);
    await page.goto(base);
    await replaceWorker(false);
    await share(["upgraded shell"]);
    await page.waitForFunction(() =>
        globalThis.document
            .querySelector('section[aria-label="Shared media"]')
            .textContent.includes("1 shared file"),
    );
    await panel.getByText("Dismiss shared files", { exact: true }).click();
    await page.evaluate(async () => {
        for (const registration of await navigator.serviceWorker.getRegistrations())
            await registration.unregister();
    });
    await page.close();
    const unsupported = await context.newPage();
    await unsupported.goto(base + "/share-fixture");
    assert.equal(
        await unsupported.evaluate(() => navigator.serviceWorker.controller),
        null,
    );
    await unsupported.evaluate(() => {
        const form = globalThis.document.createElement("form");
        Object.assign(form, {
            method: "POST",
            action: "/share-media",
            enctype: "multipart/form-data",
        });
        const input = globalThis.document.createElement("input");
        Object.assign(input, { type: "file", name: "files" });
        const data = new globalThis.DataTransfer();
        data.items.add(
            new File(["disposable missed-worker sample"], "disposable.jpg", {
                type: "image/jpeg",
            }),
        );
        input.files = data.files;
        form.append(input);
        globalThis.document.body.append(form);
        form.submit();
    });
    await unsupported.waitForURL(base + "/share-media");
    assert.equal(
        hostPosts(),
        1,
        "without interception the host receives the POST",
    );
    assert.equal(apiCalls, 0);
    await unsupported.goto(base);
    assert.equal(await unsupported.locator("#backup-choose").count(), 1);
    assert.equal(await unsupported.locator("#backup-browse").count(), 1);
    await unsupported.close();
}
