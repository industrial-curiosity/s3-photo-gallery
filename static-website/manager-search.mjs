import { duplicateGroups } from "./manager-duplicates.mjs";
export function instant(date) {
    if (!date || /^0001-01-01T00:00:00(?:\.0+)?Z$/.test(date)) return "";
    return (
        new Date(date).toISOString().slice(0, 19) +
        (date.match(/\.(\d+)/)?.[1] ?? "").padEnd(9, "0")
    );
}

export function index(items) {
    return items.map(
        ({
            id,
            kind,
            name,
            title,
            description,
            date,
            size,
            category,
            tags,
            albums,
            cloudTrashed,
            payloadHash,
        }) => ({
            id,
            kind,
            title: title || name,
            size,
            category: category || "",
            tags: tags || [],
            albums: albums || [],
            cloudTrashed,
            payloadHash,
            date: instant(date),
            day: instant(date) ? date.slice(0, 10) : "",
            text: [
                name,
                title,
                description,
                category,
                ...(tags || []),
                ...(albums || []).map((a) => a.label),
            ]
                .join("\n")
                .toLowerCase(),
        }),
    );
}

function compare(a, b) {
    return a < b ? -1 : a > b ? 1 : 0;
}

export function search(rows, filters, complete = true, links = new Map()) {
    const { status, q, category, tag, kind, from, to, sort } = filters;
    const visible = rows.filter(
        (r) => Boolean(r.cloudTrashed) === (status === "trash"),
    );
    const albums = new Map();
    for (const row of visible)
        for (const { key, label } of row.albums) {
            if (!albums.has(key) || label < albums.get(key))
                albums.set(key, label);
        }
    const album = complete && !albums.has(filters.album) ? "" : filters.album;
    const query = q?.trim().toLowerCase();
    let min = "",
        max = "";
    let matched = [];
    for (const row of visible) {
        if (
            (category === null
                ? row.category
                : category && row.category !== category) ||
            (tag === null ? row.tags.length : tag && !row.tags.includes(tag)) ||
            (kind && row.kind !== kind) ||
            (query && !row.text.includes(query))
        )
            continue;
        const memberships = album
            ? row.albums.filter((a) => a.key === album)
            : row.albums;
        if (album && !memberships.length) continue;
        if (row.day && (!min || row.day < min)) min = row.day;
        if (row.day > max) max = row.day;
        if ((from && row.day < from) || (to && (!row.day || row.day > to)))
            continue;
        const position =
            memberships
                .map(
                    (a) => a.key + "\0" + String(a.copy ?? 0).padStart(20, "0"),
                )
                .sort()[0] ?? "";
        matched.push({ ...row, album: position });
    }
    const groups =
        status === "duplicates" ? duplicateGroups(matched, links) : null;
    if (groups) matched = matched.filter((row) => groups.labels.has(row.id));
    matched.sort((a, b) => {
        if (groups) {
            const order = compare(groups.keys.get(a.id), groups.keys.get(b.id));
            if (order) return order;
        }
        for (const [field, direction] of sort) {
            const order = compare(a[field], b[field]);
            if (order) return order * direction;
        }
        return compare(a.id, b.id);
    });
    return {
        ids: matched.map((r) => r.id),
        min,
        max,
        album,
        albums: [...albums].sort(),
        groups: groups?.count ?? 0,
        labels: groups?.labels,
    };
}

if (
    typeof WorkerGlobalScope !== "undefined" &&
    self instanceof WorkerGlobalScope
) {
    let rows = [],
        links = new Map();
    self.onmessage = ({
        data: { items, filters, complete, request, manual },
    }) => {
        if (items) rows = index(items);
        if (manual) links = manual;
        self.postMessage({
            ...search(rows, filters, complete, links),
            request,
        });
    };
}
