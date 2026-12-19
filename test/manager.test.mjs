import test from "node:test";
import assert from "node:assert/strict";
import { index, search } from "../static-website/manager-search.mjs";
import { labels } from "../static-website/manager-editor.mjs";
import { page } from "../static-website/manager.mjs";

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
