export const sizes = { Large: 40, Medium: 160, Small: 640 };
export const fields = {
    date: "Capture date",
    album: "Album + number",
    category: "Category",
    kind: "Media type",
    size: "File size",
    title: "Title",
};
export const pageSizes = [20, 50, 100];
const missing = { category: "uncategorized", tag: "untagged" };
export const viewParameters = [
    "status",
    "q",
    "kind",
    "album",
    "category",
    "tag",
    ...Object.values(missing),
    "from",
    "to",
    "sort",
    "size",
    "limit",
    "start",
];

export function validDay(day) {
    return (
        /^\d{4}-\d\d-\d\d$/.test(day) &&
        day >= "0001-01-01" &&
        Number.isFinite(Date.parse(day)) &&
        new Date(day).toISOString().slice(0, 10) === day
    );
}

export function parseView(params) {
    const text = (name) => params.get(name) || "";
    const sort = new Map();
    for (const pair of text("sort").split(",")) {
        const match = /^(\w+)-(asc|desc)$/.exec(pair);
        if (!match || !Object.hasOwn(fields, match[1]) || sort.has(match[1]))
            continue;
        sort.set(match[1], match[2] === "asc" ? 1 : -1);
    }
    if (!sort.size) sort.set("date", -1);
    let from = validDay(text("from")) ? text("from") : "";
    let to = validDay(text("to")) ? text("to") : "";
    if (from && to && from > to) from = to = "";
    const start = text("start");
    const view = {
        status: ["trash", "duplicates"].includes(text("status"))
            ? text("status")
            : "active",
        q: text("q").replace(/[\r\n]/g, ""),
        kind: ["image", "video"].includes(text("kind")) ? text("kind") : "",
        album: text("album"),
        from,
        to,
        sort: [...sort],
        size:
            Object.keys(sizes).find(
                (key) => key.toLowerCase() === text("size"),
            ) ?? "Medium",
        fixed: pageSizes.find((n) => String(n) === text("limit")) ?? 0,
        start:
            /^\d+$/.test(start) && Number.isSafeInteger(+start) && +start > 0
                ? +start - 1
                : 0,
        scroll: 0,
    };
    for (const [name, flag] of Object.entries(missing))
        view[name] = text(flag) === "1" ? null : text(name);
    return view;
}

export function filters(view) {
    const params = new URLSearchParams();
    if (view.status && view.status !== "active")
        params.set("status", view.status);
    for (const name of ["q", "kind", "album", "category", "tag", "from", "to"])
        if (view[name]) params.set(name, view[name]);
    for (const [name, flag] of Object.entries(missing))
        if (view[name] === null) params.set(flag, "1");
    const sort = (view.sort ?? [])
        .map(([key, direction]) => key + (direction === 1 ? "-asc" : "-desc"))
        .join(",");
    if (sort && sort !== "date-desc") params.set("sort", sort);
    return params;
}

export function serializeView(view, existing) {
    const params = new URLSearchParams(existing);
    for (const name of viewParameters) params.delete(name);
    for (const [name, value] of filters(view)) params.set(name, value);
    if (view.size && view.size !== "Medium")
        params.set("size", view.size.toLowerCase());
    if (view.fixed) params.set("limit", view.fixed);
    params.set("start", (view.start ?? 0) + 1);
    return params;
}

export function initialView(params, state, namespace, saved) {
    const migrated =
        saved.version === 2 ? saved : { ...saved, sort: undefined };
    const tab = parseView(serializeView(migrated));
    const explicit =
        (!state?.gallery || state.gallery === namespace) &&
        viewParameters.some((name) => params.has(name));
    const view = explicit ? parseView(params) : tab;
    const scroll = explicit ? state?.scroll : saved.scroll;
    if (Number.isFinite(scroll) && scroll > 0) view.scroll = scroll;
    const restoreSelection = String(filters(view)) === String(filters(saved));
    return { view, restoreSelection };
}
