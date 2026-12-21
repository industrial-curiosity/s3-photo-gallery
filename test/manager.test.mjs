import {
    linked,
    linkChanges,
    duplicateGroups,
} from "../static-website/manager-duplicates.mjs";
import test from "node:test";
import assert from "node:assert/strict";
import { index, search } from "../static-website/manager-search.mjs";
import {
    labels,
    formatTags,
    sharedLabels,
    bulkChanges,
} from "../static-website/manager-editor.mjs";
import { page } from "../static-website/manager.mjs";
import {
    overNativeControls,
    togglePlayback,
    videoGesture,
} from "../static-website/manager-playback.mjs";

test("video click limits include 300 ms and a five-pixel radius", () => {
    const press = { clientX: 20, clientY: 35, timeStamp: 1000 };
    const gesture = (dx, dy, ms) =>
        videoGesture(press, {
            clientX: press.clientX + dx,
            clientY: press.clientY + dy,
            timeStamp: press.timeStamp + ms,
        });
    assert.equal(gesture(3, -4, 300), "click");
    assert.equal(gesture(0, 0, 301), "hold");
    assert.equal(gesture(4, -4, 100), "drag");
    assert.equal(gesture(-6, 0, 400), "drag");
});

test("playback toggles once and treats an ended video as replayable", () => {
    const actions = [];
    const video = {
        paused: false,
        ended: false,
        play: async () => {
            actions.push("play");
        },
        pause: () => actions.push("pause"),
    };
    togglePlayback(video);
    video.ended = true;
    togglePlayback(video);
    video.ended = false;
    video.paused = true;
    togglePlayback(video);
    assert.deepEqual(actions, ["pause", "play", "play"]);
});

test("native video controls keep the rotated edge and leave the center available", () => {
    for (const size of [90, 400]) {
        const box = {
            left: 10,
            top: 20,
            right: 10 + size,
            bottom: 20 + size,
            width: size,
            height: size,
        };
        const mid = size / 2;
        const edges = [
            [mid, size - 10],
            [10, mid],
            [mid, 10],
            [size - 10, mid],
        ];
        for (const angle of [0, 90, 180, 270]) {
            const protectedPoint = (x, y) =>
                overNativeControls(
                    { clientX: box.left + x, clientY: box.top + y },
                    box,
                    angle,
                );
            assert.equal(protectedPoint(mid, mid), false);
            edges.forEach(([x, y], i) =>
                assert.equal(protectedPoint(x, y), i * 90 === angle),
            );
        }
    }
});

const rows = index([
    {
        id: "a",
        name: "sun",
        date: "2026-01-01T00:30:00.123456789+02:00",
        albums: [{ key: "sea", label: "Sea", copy: "9007199254740993" }],
        payloadHash: "hash",
        tags: ["summer"],
    },
    {
        id: "b",
        description: "sunshine",
        date: "2025-12-31T22:30:00.123456790Z",
        albums: [{ key: "sea", label: "Sea", copy: "9007199254740992" }],
        payloadHash: "hash",
    },
    { id: "c", cloudTrashed: true, payloadHash: "hash" },
    { id: "d", date: "0001-01-01T00:00:00Z" },
]);
const sort = [["date", -1]];
test("civil dates constrain results independently of UTC nanosecond order", () => {
    const all = search(rows, { sort });
    assert.deepEqual(all.ids, ["b", "a", "d"]);
    const day = search(rows, { sort, from: "2026-01-01" });
    assert.deepEqual(day.ids, ["a"]);
    assert.equal(day.min, "2025-12-31");
    assert.deepEqual(search(rows, { sort, to: "2025-12-31" }).ids, ["b"]);
});
test("album numbers retain decimal precision and incomplete views retain selection", () => {
    assert.deepEqual(search(rows, { sort: [["album", 1]], album: "sea" }).ids, [
        "b",
        "a",
    ]);
    const filters = { sort, status: "trash", album: "sea" };
    assert.equal(search(rows, filters, false).album, "sea");
    assert.deepEqual(search(rows, filters).ids, ["c"]);
});
test("duplicate groups are calculated after membership and label filters", () => {
    const filters = { sort, status: "duplicates", q: "SUN" };
    assert.deepEqual(search(rows, filters).ids, ["b", "a"]);
    assert.deepEqual(search(rows, { ...filters, tag: "summer" }).ids, []);
});
test("round down before clamping to the final overlapping page", () => {
    assert.deepEqual(page(81, 40, 6, 73), { limit: 36, last: 45, start: 45 });
});
test("label limits count UTF-8 bytes and raw tag inputs", () => {
    assert.deepEqual(labels(" Sea ", "B,a,b"), {
        category: "Sea",
        tags: ["a", "b"],
    });
    assert.throws(() => labels("é".repeat(51), ""));
    assert.throws(() => labels("", "é".repeat(41)));
    assert.throws(() => labels("", "tag,".repeat(51)));
});

test("missing labels combine independently and preserve literal label names", () => {
    const items = index([
        { id: "a", tags: ["Untagged"] },
        { id: "b", category: "Uncategorized", tags: [] },
        { id: "c" },
        { id: "d", tags: [], category: "", cloudTrashed: true },
    ]);
    const ids = (filters) => search(items, { sort, ...filters }).ids;
    assert.deepEqual(ids({ tag: null }), ["b", "c"]);
    assert.deepEqual(ids({ category: null }), ["a", "c"]);
    assert.deepEqual(ids({ tag: null, category: null }), ["c"]);
    assert.deepEqual(ids({ tag: null, category: null, status: "trash" }), [
        "d",
    ]);
    assert.deepEqual(ids({ tag: "Untagged" }), ["a"]);
    assert.deepEqual(ids({ category: "Uncategorized" }), ["b"]);
});

function editLinks(links, ids, remove = false) {
    for (const { id, peers } of linkChanges(links, ids, remove))
        links.set(id, peers);
}
test("manual links join all selected pairs and unlink only those pairs", () => {
    const links = new Map();
    editLinks(links, ["a", "b", "c"]);
    assert(linked(links, ["a", "b", "c"]));
    assert(!linked(links, ["a"]));
    assert(!linked(links, ["a", "b", "d"]));
    assert.deepEqual([...links.get("b")], ["a", "c"]);
    editLinks(links, ["a", "c"], true);
    assert(!linked(links, ["a", "b", "c"]));
    assert.deepEqual([...links.get("a")], ["b"]);
    assert.deepEqual([...links.get("c")], ["b"]);
    assert(linked(links, ["b", "c"]));
});
test("visible manual links merge automatic groups and hashless items without mutating hashes", () => {
    const links = new Map();
    editLinks(links, ["a", "b"]);
    editLinks(links, ["b", "c"]);
    editLinks(links, ["d", "e", "f"]);
    const items = index([
        { id: "a", payloadHash: "z", tags: ["keep"] },
        { id: "b" },
        { id: "c", payloadHash: "h", tags: ["keep"] },
        { id: "d" },
        { id: "e" },
        { id: "f", cloudTrashed: true },
        { id: "g", payloadHash: "z", tags: ["keep"] },
        { id: "i", payloadHash: "h" },
        { id: "j" },
    ]);
    const groups = duplicateGroups(items.slice(0, 3), links);
    assert.deepEqual([...groups.labels.values()], Array(3).fill("Linked h"));
    const filters = { status: "duplicates", sort };
    const merged = search(items, filters, true, links);
    assert.deepEqual(merged.ids, ["a", "b", "c", "g", "i", "d", "e"]);
    assert.equal(merged.groups, 2);
    assert.equal(merged.labels.get("e"), "Linked d");
    const filtered = search(items, { ...filters, tag: "keep" }, true, links);
    assert.deepEqual(filtered.ids, ["a", "g"]);
    assert.equal(filtered.labels.get("a"), "Group z");
    assert.deepEqual(search(items, filters).ids, ["c", "i", "a", "g"]);
});
test("fixed page sizes ignore columns and Auto rounds to full rows", () => {
    for (const fixed of [20, 50, 100])
        assert.deepEqual(page(201, 40, 6, 200, fixed), {
            limit: fixed,
            last: 201 - fixed,
            start: 201 - fixed,
        });
    for (const fixed of [0, 17])
        assert.equal(page(201, 40, 6, 0, fixed).limit, 36);
});

test("shared labels distinguish an empty category from mixed categories and count each tag once per item", () => {
    const first = { tags: ["coast", "sea", "sea"] };
    const next = { category: "", tags: ["coast", "wave"] };
    assert.deepEqual(sharedLabels([first, next]), {
        category: "",
        tags: ["coast"],
        partial: new Set(["sea", "wave"]),
    });
    assert.deepEqual(sharedLabels([first, { category: "Trip" }]), {
        category: null,
        tags: [],
        partial: new Set(["coast", "sea"]),
    });
});

test("bulk labels preserve mixed memberships and change only intended fields and items", () => {
    const a = { category: "Trip", tags: ["coast", "sea"] };
    const b = { category: "Family", tags: ["coast", "wave"] };
    const items = [a, b];
    const start = sharedLabels(items);
    const edit = (category, tags, removed = []) =>
        bulkChanges(items, start, labels(category, tags), new Set(removed));
    assert.deepEqual(edit("", "coast"), []);
    assert.deepEqual(edit("Trip", "coast"), [
        { item: b, patch: { category: "Trip" } },
    ]);
    assert.deepEqual(edit("", "coast", ["sea"]), [
        { item: a, patch: { tags: ["coast"] } },
    ]);
    assert.deepEqual(edit("", "coast, SEA"), [
        { item: b, patch: { tags: ["coast", "sea", "wave"] } },
    ]);
    assert.deepEqual(edit("", "fresh"), [
        { item: a, patch: { tags: ["fresh", "sea"] } },
        { item: b, patch: { tags: ["fresh", "wave"] } },
    ]);
    assert.deepEqual(edit("", "coast, sea", ["sea"]), edit("", "coast, sea"));
});

test("bulk changes clear a shared category and validate the final per-item count", () => {
    const full = {
        name: "Full",
        category: "Trip",
        tags: Array.from({ length: 50 }, (_, n) => String(n)),
    };
    const empty = { category: "Trip" };
    const items = [empty, full];
    const start = sharedLabels(items);
    assert.equal(start.category, "Trip");
    assert.deepEqual(
        bulkChanges(items, start, labels("", ""), new Set()),
        items.map((item) => ({ item, patch: { category: "" } })),
    );
    assert.throws(
        () => bulkChanges(items, start, labels("Trip", "new"), new Set()),
        /Full.*50 tags/,
    );
    const changes = bulkChanges(
        items,
        start,
        labels("Trip", "new"),
        new Set(["0"]),
    );
    assert.deepEqual(changes[0].patch.tags, ["new"]);
    assert.deepEqual(
        changes[1].patch.tags,
        [...full.tags.slice(1), "new"].sort(),
    );
});

test("adding a tag preserves embedded commas and backslashes in shared labels", () => {
    const existing = ["a,b", "path\\name", "trailing\\"];
    assert.deepEqual(labels("", formatTags(existing) + ", wave").tags, [
        ...existing,
        "wave",
    ]);
});

import { Selection } from "../static-website/selection.mjs";
import { manifests } from "../static-website/actions.mjs";
import { push } from "../static-website/manager.mjs";

test("manual pages are atomic, frozen exclusions preserve order and scope at scale", () => {
    const selection = new Selection();
    const ids = Array.from({ length: 50000 }, (_, i) => String(i));
    selection.toggle(ids.slice(0, 600), true, 40);
    assert.match(selection.toggle(ids.slice(600, 641), true, 640), /640/);
    assert.equal(selection.size, 600);
    selection.toggle(ids.slice(600, 640), true, 600);
    assert.equal(selection.size, 640);
    selection.capture(ids, 640);
    selection.toggle(ids.slice(100, 200), false);
    selection.toggle(["40"], false);
    assert.match(selection.toggle(["new"], true), /again/);
    const stored = JSON.parse(JSON.stringify(selection.snapshot("family:1")));
    selection.clear();
    selection.restore(stored, "family:2");
    assert.equal(selection.size, 0);
    selection.restore(stored, "family:1");
    assert.equal(selection.anchor, 40);
    selection.reconcile(new Set([...ids.slice(1), "new"]));
    selection.toggle(["42", "40"], true);
    assert.equal(selection.size, 49899);
    assert.deepEqual(selection.ordered().slice(38, 42), [
        "39",
        "40",
        "41",
        "42",
    ]);
    selection.clear();
    assert.equal(selection.anchor, undefined);
});

test("immutable manifests bound UTF-8 bytes including envelope and retain single tails", () => {
    const changes = Array.from({ length: 1281 }, (_, i) => ({
        item: { id: String(i), revision: "old" },
        patch: { tags: ["東京"] },
    }));
    for (const n of [640, 641, 1280, 1281]) {
        const batches = manifests(changes.slice(0, n), {
            catalogId: "a",
            generation: "1",
        });
        assert.equal(batches.length, Math.ceil(n / 640));
        assert.equal(batches.at(-1).items.length, n % 640 || 640);
        assert.equal(
            new Set(batches.flatMap((b) => b.items.map((op) => op.operationId)))
                .size,
            n,
        );
    }
    for (const change of changes)
        change.patch.tags = Array.from(
            { length: 50 },
            (_, i) => "東".repeat(24) + i,
        );
    const parts = manifests(changes, { catalogId: "test", generation: "1" });
    changes[0].patch.tags = [];
    assert.equal(parts[0].items[0].patch.tags.length, 50);
    assert(parts.length > 3);
    for (const part of parts)
        assert(
            Buffer.byteLength(JSON.stringify({ ...part, offset: 639 })) <=
                1048576,
        );
    const history = [];
    push(history, changes.slice(0, 1280));
    assert.equal(history[0].length, 1280);
    push(history, [changes[0]]);
    assert.equal(history.length, 1);
    assert.equal(history[0].length, 1);
});

test("ranges follow the selected ID in current order without changing bulk return", () => {
    const selected = new Selection();
    const order = ["a", "b", "c", "d", "e"];
    selected.pick(order, "a", false, 0);
    selected.pick(order, "d", false, 3);
    selected.pick(order, "c", true, 2);
    selected.pick(["a", "c", "b", "d", "e"], "e", true, 4);
    assert.deepEqual([...selected], ["a", "d", "c", "e"]);
    assert.equal(selected.anchor, 0);
    selected.toggle(["d"], false, 0);
    selected.pick(order, "a", true, 0);
    assert(!selected.has("b"));
    selected.pick(["b", "d", "e"], "e", true, 0);
    assert(!selected.has("d"));
    const restored = new Selection();
    restored.restore(selected.snapshot("one"), "one");
    restored.pick(order, "a", true, 0);
    assert.deepEqual([...restored], ["a", "c", "e"]);
    selected.clear();
    selected.pick(order, "a", true, 0);
    assert.deepEqual([...selected], ["a"]);
});

test("failed ranges preserve both selection and the start for a shorter retry", () => {
    const order = Array.from({ length: 641 }, (_, i) => String(i));
    const selected = new Selection();
    selected.pick(order, "0", false, 0);
    assert.match(selected.pick(order, "640", true, 620), /640/);
    assert.deepEqual([...selected], ["0"]);
    selected.pick(order, "639", true, 620);
    assert.deepEqual([...selected], order.slice(0, 640));
    selected.capture(["0", "1", "3"], 0);
    selected.toggle(["0", "1"], false, 0);
    selected.pick(order, "0", false, 0);
    assert.match(selected.pick(order, "3", true, 0), /Clear selection/);
    assert.deepEqual(selected.ordered(), ["0", "3"]);
    selected.pick(order, "1", true, 0);
    assert.deepEqual(selected.ordered(), ["0", "1", "3"]);
});

test("reordering moves the range start and a removed start cannot return", () => {
    const selected = new Selection();
    const order = ["a", "b", "c", "d", "e"];
    selected.pick(order, "d", false, 0);
    selected.pick(["a", "d", "b", "c", "e"], "e", true, 0);
    assert.deepEqual([...selected], ["d", "b", "c", "e"]);
    selected.reconcile(new Set(["e"]));
    selected.pick(order, "a", true, 0);
    assert.deepEqual([...selected], ["e", "a"]);
    selected.pick(order, "c", true, 0);
    assert.deepEqual([...selected], ["e", "a", "b", "c"]);
});
