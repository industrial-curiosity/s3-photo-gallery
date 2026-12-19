import test from "node:test";
import assert from "node:assert/strict";
import {
    formatDuration,
    videoLengths,
} from "../static-website/manager-duration.mjs";

test("video lengths use whole seconds and show hours only when needed", () => {
    for (const invalid of [null, undefined, NaN, Infinity, -1, 0])
        assert.equal(formatDuration(invalid), "");
    assert.equal(formatDuration(0.5), "0:00");
    assert.equal(formatDuration(59.99), "0:59");
    assert.equal(formatDuration(60), "1:00");
    assert.equal(formatDuration(3599), "59:59");
    assert.equal(formatDuration(3600), "1:00:00");
    assert.equal(formatDuration(3661), "1:01:01");
});

test("visible videos share three slots and stale reads cannot update cards", async (t) => {
    let notify;
    const videos = [];
    const requests = [];
    const fake = {
        IntersectionObserver: class {
            constructor(callback) {
                notify = callback;
            }
            observe() {}
            unobserve() {}
        },
        document: {
            createElement(tag) {
                if (tag === "span") return {};
                const video = {
                    removeAttribute() {
                        delete this.src;
                    },
                    load() {
                        this.released = true;
                    },
                };
                videos.push(video);
                return video;
            },
        },
        navigator: { onLine: true },
    };
    for (const [name, value] of Object.entries(fake)) {
        const previous = Object.getOwnPropertyDescriptor(globalThis, name);
        Object.defineProperty(globalThis, name, { value, configurable: true });
        t.after(() => {
            if (previous) Object.defineProperty(globalThis, name, previous);
            else delete globalThis[name];
        });
    }
    const show = videoLengths({}, ({ id }) => {
        const pending = Promise.withResolvers();
        requests.push({ id, ...pending });
        return pending.promise;
    });
    const cards = Array.from({ length: 5 }, (_, id) => ({
        id,
        append(badge) {
            this.length = badge.textContent;
        },
    }));
    const release = cards.map((card) => show(card, card));
    const visible = (isIntersecting, ...targets) =>
        notify(targets.map((target) => ({ target, isIntersecting })));
    const flush = () => new Promise((resolve) => setImmediate(resolve));
    const [first, second, third, fourth, last] = cards;
    visible(true, first);
    visible(false, first);
    visible(true, first, second, third, fourth);
    assert.deepEqual(
        requests.map((r) => r.id),
        [0, 1, 2],
    );
    requests[0].resolve("canceled");
    await flush();
    assert.equal(videos.length, 0);
    assert.deepEqual(
        requests.map((r) => r.id),
        [0, 1, 2, 0],
    );
    requests[3].resolve("fresh");
    await flush();
    assert.equal(videos[0].preload, "metadata");
    assert.equal(videos[0].src, "fresh");
    release[0]();
    await flush();
    assert(videos[0].released);
    assert.equal(requests[4].id, 3);
    requests[1].reject(Error("unavailable"));
    requests[2].resolve("video");
    await flush();
    videos[1].duration = 3661;
    videos[1].onloadedmetadata();
    await flush();
    assert.equal(third.length, "1:01:01");
    assert.equal(second.length, undefined);
    assert(videos[1].released);
    const replacement = { ...third, length: undefined };
    show(replacement, third);
    assert.equal(replacement.length, "1:01:01");
    fake.navigator.onLine = false;
    requests[4].resolve("offline");
    visible(true, last);
    await flush();
    assert.equal(videos.length, 2);
    assert.equal(requests.length, 5);
    assert.equal(first.length, undefined);
    assert.equal(fourth.length, undefined);
    fake.navigator.onLine = true;
    visible(false, last);
    visible(true, last);
    requests[5].resolve("bad file");
    await flush();
    videos[2].onerror();
    await flush();
    assert(videos[2].released);
    assert.equal(last.length, undefined);
});
