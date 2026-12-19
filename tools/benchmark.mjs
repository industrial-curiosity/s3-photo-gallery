import { index, search } from "../static-website/manager-search.mjs";
import assert from "node:assert/strict";
const items = Array.from({ length: 50000 }, (_, n) => ({
    id: n.toString(16).padStart(64, "0"),
    title: "Photo " + n,
    description: "Photo from a holiday",
    date:
        "2026-01-" + String((n % 28) + 1).padStart(2, "0") + "T01:30:00+02:00",
    category: "Travel",
    tags: ["holiday", "family"],
    albums: [{ key: "trip", label: "Trip", copy: String(n) }],
    cloudTrashed: n % 20 === 0,
    kind: "image",
    payloadHash: String(n >> 1),
}));
const sorted = {
    sort: [
        ["date", -1],
        ["title", 1],
    ],
};
const start = performance.now(),
    rows = index(items);
console.log("Indexing 50,000 rows (ms)", Math.round(performance.now() - start));
const times = [];
for (let n = 0; n < 20; n++) {
    const t = performance.now();
    const result = search(
        rows,
        n % 2
            ? { ...sorted, tag: "family", album: "trip", q: "photo" }
            : sorted,
    );
    times.push(performance.now() - t);
    assert.equal(result.ids.length, 47500);
}
console.log(
    "Local filter and sort p95 (ms)",
    Math.round(times.sort((a, b) => a - b)[18]),
);

const bytes=Buffer.byteLength(JSON.stringify(items));
console.log('Synthetic metadata bytes before compression',bytes);
console.log('Minimum transfer seconds at 5 Mbps without compression or latency',Math.ceil(bytes*8/5000000));
