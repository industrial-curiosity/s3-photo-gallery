import { videoLengths } from "./manager-duration.mjs";
import { linked, linkChanges } from "./manager-duplicates.mjs";
import { get as readLocal, saveLinks } from "./storage.mjs";
import { icon, mediaMenu } from "./manager-icons.mjs";
import { ask, edit } from "./manager-editor.mjs";
const selectionLimit = 640;
const sizes = { Large: 40, Medium: 160, Small: 640 };
const fields = {
    date: "Capture date",
    album: "Album + number",
    category: "Category",
    kind: "Media type",
    size: "File size",
    title: "Title",
};
const pageSizes = [20, 50, 100];
export function page(count, cap, columns, start, fixed) {
    const limit = pageSizes.includes(fixed)
        ? fixed
        : Math.max(1, Math.floor(cap / columns)) * columns;
    const last = Math.max(0, count - limit);
    return { limit, last, start: Math.min(last, Math.max(0, start)) };
}
function button(text, onclick, disabled = false) {
    const el = document.createElement("button");
    el.textContent = text;
    el.onclick = onclick;
    el.disabled = disabled;
    return el;
}
function options(select, entries, value, action) {
    select.replaceChildren(
        ...entries.map(([key, label]) => new Option(label, key)),
    );
    select.value = value;
    select.onchange = () => action(select.value);
    return select;
}
function push(history, changes) {
    if (!changes.length) return;
    history.push(changes);
    while (
        history.length > 50 ||
        history.reduce((n, list) => n + 2 * list.length, 0) > 1280
    )
        history.shift();
}
export function mount(
    root,
    { libraryId, duplicateKey, preview, original, save, current },
) {
    root.classList.add("mg");
    const key = "gallery.view." + libraryId;
    let view = {
        status: "active",
        sort: [["date", -1]],
        size: "Medium",
        start: 0,
    };
    const selection = new Set();
    try {
        const { selected, ...saved } =
            JSON.parse(sessionStorage.getItem(key)) ?? {};
        Object.assign(view, saved);
        if (
            Array.isArray(selected) &&
            selected.length <= selectionLimit &&
            selected.every((id) => typeof id === "string")
        )
            for (const id of selected) selection.add(id);
    } catch {}
    if (!pageSizes.includes(view.fixed)) view.fixed = 0;
    root.innerHTML = `<div class="mg-tools"><input type="search" placeholder="Search photos and videos" aria-label="Search" name="q">
 <select aria-label="View" name="status"><option value="active">Library</option><option value="trash">Trash</option><option value="duplicates">Duplicates</option></select>
 <select aria-label="Album" name="album"></select>
 <select name="kind" aria-label="Media type"><option value="">All media</option><option value="image">Images</option><option value="video">Videos</option></select>
 <details><summary>Filters &amp; sort</summary>
 <div class="mg-filters"><select name="category" aria-label="Category"></select><select name="tag" aria-label="Tag"></select>
 <label>From <input type="date" name="from"></label><label>To <input type="date" name="to"></label></div>
 <div class="mg-sort"></div></details></div>
 <div class="mg-count"></div><div class="mg-selection"></div><nav></nav><div class="mg-grid" tabindex="0"></div><nav></nav><footer><output role="status"></output></footer>`;
    const get = (selector) => root.querySelector(selector);
    const grid = get(".mg-grid"),
        notice = get("output"),
        footer = get("footer");
    const worker = new Worker(
        new URL("./manager-search.mjs", import.meta.url),
        { type: "module" },
    );
    const undo = [],
        redo = [],
        categories = new Set();
    let records = new Map(),
        ids = [],
        complete = false,
        request = 0,
        pending = false,
        editor,
        disposed = false,
        facets = { tags: [], categories: [] };
    const channel = new BroadcastChannel(key);
    let links = new Map(),
        version = 0,
        labels,
        loaded = !duplicateKey,
        loadingLinks = Boolean(duplicateKey),
        linksChanged = false;
    async function loadLinks() {
        try {
            const saved = await readLocal(duplicateKey);
            if (disposed || (saved?.version ?? 0) < version) return;
            links = saved?.links ?? new Map();
            version = saved?.version ?? 0;
            loaded = true;
            linksChanged = true;
        } catch {
            notice.textContent =
                "Could not load manual duplicate links. Reopen the library to retry.";
        } finally {
            loadingLinks = false;
            if (!disposed && (records.size || complete)) query();
        }
    }
    if (duplicateKey) loadLinks();
    channel.onmessage = ({ data }) => {
        if (duplicateKey && data === duplicateKey) loadLinks();
        undo.length = redo.length = 0;
        historyButtons();
    };
    function remember() {
        try {
            sessionStorage.setItem(
                key,
                JSON.stringify({
                    ...view,
                    scroll: grid.scrollTop,
                    selected: [...selection],
                }),
            );
        } catch {}
    }
    grid.onscroll = () => {
        view.scroll = grid.scrollTop;
        remember();
    };
    function query(reindex = false) {
        worker.postMessage({
            manual: linksChanged ? links : undefined,
            items: reindex ? [...records.values()] : undefined,
            filters: view,
            complete,
            request: ++request,
        });
        linksChanged = false;
    }
    function change(name, value) {
        view[name] = value;
        if (name === "album" && value) {
            view.sort = [["album", 1]];
            sortControls();
        }
        view.start = view.scroll = 0;
        selection.clear();
        remember();
        query();
    }
    for (const el of root.querySelectorAll("[name]")) {
        el.value = view[el.name] || "";
        el.oninput = () =>
            change(
                el.name,
                el.selectedOptions?.[0]?.hasAttribute("data-missing")
                    ? null
                    : el.value,
            );
    }
    function sortControls() {
        const row = get(".mg-sort");
        row.replaceChildren();
        view.sort.forEach(([field, direction], i) => {
            const select = document.createElement("select");
            select.setAttribute("aria-label", i ? "Then by" : "Sort by");
            row.append(
                i ? "Then by" : "Sort by",
                options(
                    select,
                    Object.entries(fields).filter(
                        ([name]) =>
                            name === field ||
                            !view.sort.some(([used]) => used === name),
                    ),
                    field,
                    (value) => {
                        view.sort[i][0] = value;
                        sortControls();
                        change("sort", view.sort);
                    },
                ),
                button(direction === 1 ? "Ascending" : "Descending", () => {
                    view.sort[i][1] *= -1;
                    sortControls();
                    change("sort", view.sort);
                }),
            );
            if (i)
                row.append(
                    button("Remove", () => {
                        view.sort.splice(i, 1);
                        sortControls();
                        change("sort", view.sort);
                    }),
                );
        });
        const unused = Object.keys(fields).find(
            (name) => !view.sort.some(([used]) => used === name),
        );
        if (unused)
            row.append(
                button("+ Then by", () => {
                    view.sort.push([unused, 1]);
                    sortControls();
                    change("sort", view.sort);
                }),
            );
    }
    sortControls();
    function choices(name, title, entries, missing) {
        const el = get("[name=" + name + "]");
        el.replaceChildren(
            new Option(title, ""),
            ...entries.map(([value, label]) => new Option(label, value)),
        );
        if (view[name] && !entries.some(([v]) => v === view[name]))
            el.add(new Option(view[name], view[name]));
        el.value = view[name] || "";
        if (missing) {
            // null represents a missing label, distinct from All and every user label.
            const option = new Option(missing, "");
            option.setAttribute("data-missing", "");
            el.add(option, 1);
            if (view[name] === null) option.selected = true;
        }
    }
    function reindex() {
        const tags = new Set();
        for (const row of records.values()) {
            if (row.category) categories.add(row.category);
            for (const tag of row.tags || []) tags.add(tag);
        }
        facets = { tags: [...tags].sort(), categories: [...categories].sort() };
        choices(
            "category",
            "All categories",
            facets.categories.map((v) => [
                v,
                v === "Uncategorized" ? "“" + v + "”" : v,
            ]),
            "Uncategorized",
        );
        choices(
            "tag",
            "All tags",
            facets.tags.map((v) => [v, v === "Untagged" ? "“" + v + "”" : v]),
            "Untagged",
        );
        query(true);
    }
    worker.onmessage = ({ data }) => {
        if (data.request !== request) return;
        if (loadingLinks && view.status === "duplicates") return;
        ids = data.ids;
        labels = data.labels;
        view.album = data.album;
        choices("album", "All albums", data.albums);
        for (const el of root.querySelectorAll("input[type=date]")) {
            el.min = data.min;
            el.max = data.max;
        }
        get(".mg-count").textContent =
            (complete ? "" : "Partial results · ") +
            ids.length +
            " matches · " +
            records.size +
            " in library" +
            (view.status === "duplicates"
                ? " · " +
                  data.groups +
                  " groups. Playback metadata may differ. Re-encoded copies may be missed."
                : "");
        if (complete) {
            const result = new Set(ids);
            for (const id of selection)
                if (!result.has(id)) selection.delete(id);
        }
        draw(view.start, view.scroll);
    };
    worker.onerror = () => {
        notice.textContent = "Search unavailable. Reload to retry.";
    };
    function media(container, item, large = false) {
        container.dataset.rotation = item.rotation || 0;
        let stopped = false,
            url,
            observer;
        const image = document.createElement(
            large && item.kind === "video" ? "video" : "img",
        );
        image.alt = item.title || item.name;
        image.controls = true;
        const failure = () => {
            if (!stopped)
                container.textContent = large
                    ? "Original unavailable"
                    : "Preview unavailable";
        };
        let renewed = false;
        image.onerror = async () => {
            if (stopped || image.tagName !== "VIDEO" || renewed)
                return failure();
            renewed = true;
            const position = image.currentTime;
            const playing = !image.paused;
            try {
                const signed = await original(item);
                if (!signed || stopped) return failure();
                image.onloadedmetadata = () => {
                    image.currentTime = position;
                    if (playing)
                        image.play().catch(() => (image.controls = true));
                };
                image.src = signed;
            } catch {
                failure();
            }
        };
        async function load() {
            observer?.disconnect();
            if (stopped) return;
            try {
                const source = large
                    ? await original(item)
                    : await preview(item, 320);
                if (!source) return failure();
                if (!large) url = source;
                if (stopped) {
                    if (url) URL.revokeObjectURL(url);
                    return;
                }
                image.src = source;
                container.replaceChildren(image);
            } catch {
                failure();
            }
        }
        container.textContent = "Loading…";
        if (large) load();
        else {
            observer = new IntersectionObserver(
                (entries) => {
                    if (entries.some((e) => e.isIntersecting)) load();
                },
                { root: grid, rootMargin: "100% 0px" },
            );
            observer.observe(container);
        }
        return () => {
            stopped = true;
            observer?.disconnect();
            image.removeAttribute("src");
            if (url) URL.revokeObjectURL(url);
        };
    }
    media.original = original;
    let releases = [];
    function open(index, full = false) {
        const item = records.get(ids[index]);
        if (!item) return;
        const order = ids;
        const navigate = (direction) => {
            const id = order[index + direction];
            if (!id) return null;
            return (full) => {
                const next = ids.indexOf(id);
                if (next < 0) return;
                if (next < view.start || next >= view.start + releases.length)
                    draw(next);
                open(next, full);
            };
        };
        editor = edit(root, {
            items: [item],
            facets,
            commit,
            navigate,
            media,
            full,
            selected: selection.has(item.id),
            selectItem(on, output) {
                toggle(item.id, on, output);
                syncSelection();
                return selection.has(item.id);
            },
        });
    }
    function selectedControls() {
        const bar = get(".mg-selection");
        const here = ids.slice(view.start, view.start + releases.length);
        const all = here.length && here.every((id) => selection.has(id));
        const items = [...selection]
            .map((id) => records.get(id))
            .filter(Boolean);
        bar.replaceChildren(
            button(
                all ? "Deselect page" : "Select page",
                () => {
                    for (const id of here) toggle(id, !all);
                    syncSelection();
                },
                !here.length,
            ),
            selection.size + " selected",
        );
        const clear = button("Clear selection", () => {
            selection.clear();
            syncSelection();
        });
        // Never send a subset while the worker is still restoring saved IDs.
        if (
            !complete &&
            selection.size &&
            (items.length !== selection.size ||
                items.some((item) => !ids.includes(item.id)))
        ) {
            bar.append("Waiting for selected items…", clear);
            return;
        }
        if (items.length && view.status !== "trash") {
            const selected = items.map((item) => item.id);
            const remove = linked(links, selected);
            const action = button(
                remove
                    ? items.length === 2
                        ? "Remove duplicate link"
                        : "Remove duplicate links"
                    : "Mark as duplicates",
                () => changeLinks(linkChanges(links, selected, remove)),
                !loaded ||
                    items.length < 2 ||
                    items.some((item) => item.cloudTrashed),
            );
            action.title = duplicateKey
                ? "Saved in this browser only"
                : "Kept until you close this library";
            bar.append(action);
        }
        if (items.length)
            bar.append(
                button("Edit labels", () => {
                    editor = edit(root, {
                        items,
                        bulk: true,
                        facets,
                        commit,
                        onSaved: (retry) =>
                            deselect(
                                items.filter((item) => !retry.has(item.id)),
                            ),
                    });
                }),
                button(
                    view.status === "trash"
                        ? "Restore selected"
                        : "Trash selected",
                    () =>
                        commit(
                            items.map((item) => ({
                                item,
                                patch: { cloudTrashed: !item.cloudTrashed },
                            })),
                        ),
                ),
                clear,
            );
    }
    function toggle(id, on, output = notice) {
        if (!on) selection.delete(id);
        else if (selection.size < selectionLimit) selection.add(id);
        else output.textContent = "Select up to " + selectionLimit + " items.";
    }
    function deselect(items) {
        for (const { id } of items) selection.delete(id);
        syncSelection();
    }
    function syncSelection() {
        remember();
        for (const box of grid.querySelectorAll("input"))
            box.checked = selection.has(box.value);
        selectedControls();
    }
    const showLength = videoLengths(grid, original);
    function card(item, index) {
        const el = document.createElement("article");
        const title = item.title || item.name;
        const box = document.createElement("input");
        box.type = "checkbox";
        box.value = item.id;
        box.checked = selection.has(item.id);
        box.setAttribute("aria-label", "Select " + title);
        box.onchange = () => {
            toggle(item.id, box.checked);
            syncSelection();
        };
        const thumb = button("", () => open(index));
        thumb.setAttribute("aria-label", "Edit " + title);
        const releasePreview = media(thumb, item);
        const caption = button("", () => open(index));
        caption.textContent = (item.kind === "video" ? "▶ " : "") + title;
        caption.title = title;
        const menu = mediaMenu(
            item.cloudTrashed,
            (degrees) =>
                commit([
                    {
                        item,
                        patch: {
                            rotation: ((item.rotation || 0) + degrees) % 360,
                        },
                    },
                ]),
            (cloudTrashed) => commit([{ item, patch: { cloudTrashed } }]),
        );
        const expand = icon(
            button("", () => open(index, true)),
            "View fullscreen",
        );
        expand.classList.add("mg-expand");
        el.append(thumb, box, caption, menu, expand);
        const releaseLength = item.kind === "video" && showLength(el, item);
        releases.push(() => {
            releasePreview();
            if (releaseLength) releaseLength();
        });
        if (labels?.has(item.id)) {
            const group = document.createElement("small");
            group.textContent = labels.get(item.id);
            el.append(group);
        }
        return el;
    }
    function columnCount() {
        return Math.max(
            1,
            Math.min(
                sizes[view.size],
                Math.floor(
                    (grid.clientWidth + 12) /
                        { Large: 396, Medium: 198, Small: 124 }[view.size],
                ),
            ),
        );
    }
    function draw(position, scroll = 0, anchor) {
        const columns = columnCount();
        const { start, last, limit } = page(
            ids.length,
            sizes[view.size],
            columns,
            position,
            view.fixed,
        );
        if (complete) view.start = start;
        grid.style.gridTemplateColumns =
            "repeat(" + columns + ", minmax(0,1fr))";
        releases.forEach((fn) => fn());
        releases = [];
        grid.replaceChildren(
            ...ids
                .slice(start, start + limit)
                .map((id, i) => card(records.get(id), start + i)),
        );
        if (!ids.length)
            grid.textContent = complete ? "No matches" : "Loading library…";
        if (anchor !== undefined) {
            const card = grid.children[anchor - start];
            if (card)
                scroll =
                    card.getBoundingClientRect().top -
                    grid.getBoundingClientRect().top +
                    grid.scrollTop;
        }
        grid.scrollTop = scroll || 0;
        view.scroll = grid.scrollTop;
        selectedControls();
        function resizePage(field, value) {
            const top = grid.getBoundingClientRect().top;
            const first = [...grid.children].findIndex(
                (card) => card.getBoundingClientRect().bottom > top,
            );
            const anchor = start + Math.max(0, first);
            view[field] = value;
            const next = page(
                ids.length,
                sizes[view.size],
                columnCount(),
                start,
                view.fixed,
            );
            draw(Math.floor(anchor / next.limit) * next.limit, 0, anchor);
        }
        for (const nav of root.querySelectorAll("nav")) {
            const number = document.createElement("input");
            number.type = "number";
            number.min = 1;
            number.max = last + 1;
            number.value = start + 1;
            number.setAttribute("aria-label", "Jump to position");
            number.onkeydown = (e) => {
                if (e.key === "Enter" && number.checkValidity() && number.value)
                    draw(Number(number.value) - 1);
            };
            const range = number.cloneNode();
            range.type = "range";
            range.disabled = !last;
            range.setAttribute("aria-label", "Position");
            range.onchange = () => draw(Number(range.value) - 1);
            const size = document.createElement("select");
            size.setAttribute("aria-label", "Thumbnail size");
            options(
                size,
                Object.keys(sizes).map((k) => [k, k]),
                view.size,
                (v) => resizePage("size", v),
            );
            const perPage = document.createElement("select");
            perPage.setAttribute("aria-label", "Items per page");
            options(
                perPage,
                [[0, "Auto"], ...pageSizes.map((n) => [n, n])],
                view.fixed,
                (value) => resizePage("fixed", Number(value)),
            );
            const label = document.createElement("label");
            label.append("Per page ", perPage);
            nav.replaceChildren(
                button("First", () => draw(0), !start),
                button(
                    "Previous",
                    () =>
                        draw(
                            start === last
                                ? Math.floor((start - 1) / limit) * limit
                                : start - limit,
                        ),
                    !start,
                ),
                number,
                "– " + Math.min(ids.length, start + limit),
                range,
                button("Next", () => draw(start + limit), start === last),
                button("Last", () => draw(last), start === last),
                size,
                label,
            );
        }
        remember();
    }
    const resize = new ResizeObserver(() => {
        if (ids.length && ids.every((id) => records.has(id)))
            draw(view.start, grid.scrollTop);
    });
    resize.observe(grid);
    const back = button("Undo", () => replay(undo, redo)),
        forward = button("Redo", () => replay(redo, undo));
    footer.append(back, forward);
    function historyButtons() {
        back.disabled = pending || !undo.length;
        forward.disabled = pending || !redo.length;
    }
    historyButtons();
    async function replay(source, target) {
        if (pending || !source.length) return;
        const changes = source.at(-1);
        if (changes[0].peers) await changeLinks(changes, target, source);
        else await commit(changes, notice, target, source);
    }
    async function changeLinks(changes, target = undo, source) {
        if (pending) return;
        pending = true;
        historyButtons();
        const next = new Map(links);
        const inverse = changes.map(({ id, peers }) => {
            if (peers.size) next.set(id, peers);
            else next.delete(id);
            return { id, peers: links.get(id) ?? new Set() };
        });
        try {
            if (
                duplicateKey &&
                !(await saveLinks(duplicateKey, version, next))
            ) {
                undo.length = redo.length = 0;
                await loadLinks();
                notice.textContent =
                    "Duplicate links changed in another tab. Review and retry.";
                return;
            }
            if (disposed) return;
            links = next;
            version++;
            if (source) source.pop();
            else redo.length = 0;
            push(target, inverse);
            if (duplicateKey) channel.postMessage(duplicateKey);
            if (!source) deselect(changes);
            linksChanged = true;
            if (records.size) query();
            notice.textContent = duplicateKey
                ? "Duplicate links updated in this browser."
                : "Duplicate links updated for this session only.";
        } catch {
            notice.textContent =
                "Could not save duplicate links. Check browser storage and retry.";
        } finally {
            pending = false;
            historyButtons();
        }
    }
    async function commit(changes, output = notice, target = undo, source) {
        if (pending) return [];
        pending = true;
        historyButtons();
        const progress = (n) =>
            (output.textContent =
                "Saving " + n + " of " + changes.length + "…");
        progress(0);
        try {
            let saved;
            try {
                saved = await save(changes, progress);
            } catch (error) {
                if (error.status !== 409 || source || changes.length !== 1)
                    throw error;
                const [{ item, patch }] = changes;
                const latest = await current(item.id);
                const details = Object.keys(patch)
                    .map(
                        (k) =>
                            k +
                            " • Current " +
                            JSON.stringify(latest[k]) +
                            " • Yours " +
                            JSON.stringify(patch[k]),
                    )
                    .join("\n");
                const choice = await ask(root, "This item changed", details, [
                    "Apply mine",
                    "Reload item",
                    "Keep editing",
                ]);
                if (choice === "Reload item") {
                    records.set(item.id, latest);
                    editor?.panel.close();
                    reindex();
                    output.textContent = "Latest version loaded.";
                    return [];
                }
                if (choice !== "Apply mine") {
                    output.textContent = "Changes were not saved.";
                    return [];
                }
                changes = [{ item: latest, patch }];
                saved = await save(changes, progress);
            }
            if (disposed) return [];
            const updates = new Map(saved.map((row) => [row.id, row]));
            const inverse = [];
            const failed = [];
            for (const { item, patch } of changes) {
                const row = updates.get(item.id);
                if (!row) {
                    failed.push(item);
                    continue;
                }
                records.set(row.id, row);
                if ("cloudTrashed" in patch) selection.delete(row.id);
                const before = {};
                for (const field of Object.keys(patch))
                    before[field] =
                        item[field] ??
                        { rotation: 0, tags: [], cloudTrashed: false }[field] ??
                        "";
                if ("date" in before) before.dateOrigin = item.dateOrigin;
                inverse.push({ item: row, patch: before });
            }
            if (saved.length) {
                if (source) {
                    source.pop();
                    for (const row of saved) {
                        const prior = source
                            .flat()
                            .findLast((change) => change.item?.id === row.id);
                        if (prior) prior.item = row;
                    }
                } else redo.length = 0;
                push(target, inverse);
                channel.postMessage("changed");
                view.scroll = grid.scrollTop;
                reindex();
            }
            output.textContent =
                "Saved " +
                saved.length +
                " of " +
                changes.length +
                (failed.length
                    ? ". Retry remaining items: " +
                      failed.map((item) => item.name).join(", ")
                    : "");
            notice.textContent = output.textContent;
            if (failed.length && saved.length) editor?.panel.close();
            return saved;
        } catch (error) {
            output.textContent =
                error.status === 409
                    ? "Item changed. Review the latest version before retrying."
                    : "Could not save. Check your connection and retry.";
            return [];
        } finally {
            pending = false;
            historyButtons();
        }
    }
    function keyboard(e) {
        if (
            e.target.matches("input,textarea,[contenteditable]") ||
            root.querySelector("dialog[open]")
        )
            return;
        if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "z") {
            e.preventDefault();
            (e.shiftKey ? forward : back).click();
        }
    }
    document.addEventListener("keydown", keyboard);
    return {
        update(items, ready, suggestions = []) {
            if (disposed) return;
            for (const value of suggestions) categories.add(value);
            records = new Map(items.map((item) => [item.id, item]));
            complete = ready;
            reindex();
        },
        busy: () => pending || Boolean(editor?.panel.open && editor.dirty()),
        destroy() {
            disposed = true;
            worker.terminate();
            channel.close();
            resize.disconnect();
            releases.forEach((fn) => fn());
            for (const panel of root.querySelectorAll("dialog")) panel.close();
            document.removeEventListener("keydown", keyboard);
            root.replaceChildren();
            root.classList.remove("mg");
        },
    };
}
