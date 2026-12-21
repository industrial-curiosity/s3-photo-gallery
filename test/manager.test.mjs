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
import {
    initialView,
    parseView,
    serializeView,
} from "../static-website/manager-view.mjs";
import { gridLayout, page } from "../static-website/manager.mjs";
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

const readView = (query) => parseView(new URLSearchParams(query));

test("view URLs preserve ordered sorts, literal labels and unrelated parameters", () => {
    const view = readView({
        status: "trash",
        kind: "image",
        q: "東京 & +",
        album: "a/b?z#",
        category: "Uncategorized",
        tag: "Untagged",
        from: "2024-02-29",
        to: "2025-01-01",
        sort: "title-asc,date-desc,size-asc",
        limit: "50",
        start: "81",
        size: "large",
    });
    assert.deepEqual(view, {
        status: "trash",
        kind: "image",
        q: "東京 & +",
        album: "a/b?z#",
        category: "Uncategorized",
        tag: "Untagged",
        from: "2024-02-29",
        to: "2025-01-01",
        sort: [
            ["title", 1],
            ["date", -1],
            ["size", 1],
        ],
        fixed: 50,
        start: 80,
        size: "Large",
        scroll: 0,
    });
    const params = serializeView(
        { ...view, selected: ["private"], scroll: 52 },
        "extra=a&extra=b&untagged=1&uncategorized=1&limit=20",
    );
    assert.deepEqual(params.getAll("extra"), ["a", "b"]);
    assert(!params.has("selected") && !params.has("scroll"));
    assert.deepEqual(readView(String(params)), view);
    for (const [flag, field, other] of [
        ["untagged", "tag", "category"],
        ["uncategorized", "category", "tag"],
    ]) {
        const missing = readView(params + "&" + flag + "=1");
        assert.equal(missing[field], null);
        assert.equal(missing[other], view[other]);
        const canonical = serializeView(missing, params);
        assert(!canonical.has(field));
        assert.deepEqual(parseView(canonical), missing);
    }
});

test("invalid values reset independently without inheriting the tab view", () => {
    const saved = {
        version: 2,
        album: "old",
        fixed: 50,
        start: 99,
        scroll: 123,
    };
    const invalid = new URLSearchParams(
        "kind=trash&status=image&size=big&sort=constructor-asc,unknown-desc,title-down&limit=2e1&start=-4&tag=Untagged&untagged=true&from=2025-02-29",
    );
    const { view, restoreSelection } = initialView(invalid, null, "A", saved);
    assert.equal(restoreSelection, false);
    assert.equal(String(serializeView(view)), "tag=Untagged&start=1");
    assert.equal(view.scroll, 0);
    for (const start of ["1.5", "9007199254740992", "20x", "0", "1e4"])
        assert.equal(readView({ start }).start, 0);
    const partial = readView(
        "from=2024-04-03&to=2024-04-02&sort=size-desc,unknown-asc,size-asc,title-asc",
    );
    assert.deepEqual(partial.sort, [
        ["size", -1],
        ["title", 1],
    ]);
    assert.equal(partial.from, "");
    assert.equal(partial.to, "");
});

test("bare launches migrate legacy ordering and keep selections only with matching filters", () => {
    const saved = {
        album: "sea",
        sort: [["album", 1]],
        fixed: 20,
        start: 40,
        scroll: 63,
    };
    const migrated = initialView(new URLSearchParams(), null, "A", saved);
    assert.deepEqual(migrated.view.sort, [["date", -1]]);
    assert.equal(migrated.view.album, "sea");
    assert.equal(migrated.restoreSelection, false);
    const tab = { ...saved, version: 2 };
    const switched = initialView(
        new URLSearchParams("album=elsewhere"),
        { gallery: "B" },
        "A",
        tab,
    );
    assert.equal(switched.restoreSelection, true);
    assert.equal(switched.view.scroll, 63);
    assert.deepEqual(switched.view.sort, saved.sort);
    assert.equal(switched.view.album, "sea");
    const reloaded = initialView(
        new URLSearchParams("album=sea&sort=album-asc&start=2"),
        { gallery: "A", scroll: 5 },
        "A",
        tab,
    );
    assert.equal(reloaded.view.scroll, 5);
    assert.equal(reloaded.view.start, 1);
    assert.equal(reloaded.restoreSelection, true);
});

test("albums preserve UTC date order inside duplicate groups and explicit album sorting after clear", () => {
    const items = index(
        [
            ["c", "z", "2025-06-01T12:00:00Z", 1],
            ["b", "a", "2025-02-01T01:00:00+04:00", 2],
            ["a", "a", "2025-01-31T21:00:00Z", 3],
            ["d", "a", "2025-01-31T22:00:00Z", 4],
            ["e", "z", undefined, 5],
        ].map(([id, payloadHash, date, copy]) => ({
            id,
            payloadHash,
            date,
            albums: [{ key: "sea", label: "Sea", copy }],
        })),
    );
    const view = readView("album=sea");
    assert.deepEqual(search(items, view).ids, ["c", "d", "a", "b", "e"]);
    const grouped = readView("status=duplicates&album=sea");
    assert.deepEqual(search(items, grouped).ids, ["d", "a", "b", "c", "e"]);
    const ordered = readView("album=sea&sort=album-asc");
    ordered.album = "";
    assert.deepEqual(search(items, parseView(serializeView(ordered))).ids, [
        "c",
        "b",
        "a",
        "d",
        "e",
    ]);
});

test("partial results temporarily clamp a deep page and retain the requested album", () => {
    const view = readView("start=81&limit=20&album=sea");
    const items = index(
        Array.from({ length: 120 }, (_, id) => ({
            id: String(id),
            albums: [{ key: "sea", label: "Sea" }],
        })),
    );
    const bounds = (count, complete) => {
        const result = search(items.slice(0, count), view, complete);
        assert.equal(result.album, "sea");
        return page(result.ids.length, 160, 3, view.start, view.fixed).start;
    };
    assert.equal(bounds(0, false), 0);
    assert.equal(bounds(40, false), 20);
    assert.equal(serializeView(view).get("start"), "81");
    assert.equal(bounds(120, true), 80);
    assert.equal(bounds(83, true), 63);
    assert.equal(search([], view, true).album, "");
});

test("grid tracks follow usable width, viewport interpolation and Auto caps", () => {
    const medium = (width, viewport = 390) =>
        gridLayout("Medium", width, viewport, 12);
    assert.deepEqual(medium(324), { columns: 2, width: 156 });
    assert.deepEqual(medium(291), { columns: 1, width: 210 });
    assert.equal(medium(292, 320).columns, 2);
    assert.equal(medium(337, 579).columns, 1);
    assert.equal(medium(338, 579).columns, 2);
    assert.equal(medium(384, 1280).columns, 2);
    assert.equal(gridLayout("Large", 779, 768, 12).columns, 1);
    assert.equal(gridLayout("Large", 572, 390, 12).columns, 2);
    assert.equal(gridLayout("Large", 241, 320, 12).width, 241);
    assert.equal(gridLayout("Small", 236, 390, 12).columns, 2);
    const { columns } = medium(200000);
    assert.equal(columns, 160);
    assert.equal(page(321, 160, columns, 1).limit, 160);
    assert.equal(page(321, 160, columns, 1, 100).limit, 100);
});
