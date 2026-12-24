import { dateFilters } from "./manager-calendar.mjs";
import { videoLengths } from "./manager-duration.mjs";
import { linked, linkChanges } from "./manager-duplicates.mjs";
import { get as readLocal, saveLinks } from "./storage.mjs";
import { icon, mediaLoader, mediaMenu } from "./manager-icons.mjs";
import { deleteLabel } from "./purges.mjs";
import { ask, edit, dialog } from "./manager-editor.mjs";
import { manifestLimit, undoLimit } from "./actions.mjs";
import { Selection } from "./selection.mjs";
import { albumFilter } from "./manager-album.mjs";
import {
    sizes,
    fields,
    pageSizes,
    parseView,
    initialView,
    filters,
    serializeView,
} from "./manager-view.mjs";

const previewSize = 320;
export function gridLayout(size, width, viewport, gap) {
    const scale = Math.max(0, Math.min(1, (viewport - 390) / (768 - 390)));
    const minimum = {
        Small: 112,
        Medium: 140 + 46 * scale,
        Large: 280 + 104 * scale,
    }[size];
    const columns = Math.max(
        1,
        Math.min(sizes[size], Math.floor((width + gap) / (minimum + gap))),
    );
    const track = (width - (columns - 1) * gap) / columns;
    return { columns, width: size === "Medium" ? Math.min(210, track) : track };
}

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
export function push(history, changes) {
    if (!changes.length) return;
    history.push(changes);
    while (
        history.length > 50 ||
        history.reduce((n, list) => n + 2 * list.length, 0) > 2 * undoLimit
    )
        history.shift();
}
export function mount(
    root,
    {
        libraryId,
        duplicateKey,
        preview,
        autoplaySound = () => true,
        original,
        photo = original,
        download,
        save,
        current,
        namespace = libraryId,
        persist,
        acknowledge,
        purge,
    },
) {
    root.classList.add("mg");
    const key = "gallery.view." + libraryId;
    const params = new URLSearchParams(location.search);
    let initial;
    try {
        const saved = JSON.parse(sessionStorage.getItem(key)) ?? {};
        initial = initialView(params, history.state, namespace, saved);
    } catch {
        initial = initialView(params, history.state, namespace, {});
    }
    const { view, restoreSelection } = initial;
    const selection = new Selection();
    const selectionKey = "gallery.selection." + libraryId;
    let indexing = false,
        comparison,
        indexed = false,
        recovering = false,
        interrupted,
        replayToken;
    try {
        if (restoreSelection)
            selection.restore(
                JSON.parse(sessionStorage.getItem(selectionKey)),
                namespace,
            );
        else sessionStorage.removeItem(selectionKey);
    } catch {}
    root.innerHTML = `<div class="mg-tools"><input type="search" placeholder="Search photos and videos" aria-label="Search" name="q">
 <select aria-label="View" name="status"><option value="active">Library</option><option value="trash">Trash</option><option value="duplicates">Duplicates</option></select>
 <div class="mg-album"></div>
 <select name="kind" aria-label="Media type"><option value="">All media</option><option value="image">Images</option><option value="video">Videos</option></select>
 <details><summary>Filters &amp; sort</summary>
 <div class="mg-filters"><select name="category" aria-label="Category"></select><select name="tag" aria-label="Tag"></select>
 </div>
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
        displayedRecords = records,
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
    let typing = false,
        deferredNavigation = false,
        restoring = true,
        scrollTimer,
        pendingScroll;
    function remember(pushEntry = false) {
        clearTimeout(scrollTimer);
        if (disposed || deferredNavigation) return;
        if (
            pushEntry &&
            pendingScroll !== undefined &&
            history.state?.gallery === namespace
        )
            history.replaceState(
                { gallery: namespace, scroll: pendingScroll },
                "",
            );
        pendingScroll = undefined;
        try {
            sessionStorage.setItem(
                key,
                JSON.stringify({ ...view, version: 2 }),
            );
        } catch {}
        const url = new URL(location.href);
        url.search = serializeView(view, url.search);
        const state = { gallery: namespace, scroll: view.scroll };
        if (pushEntry && url.href !== location.href)
            history.pushState(state, "", url);
        else if (
            url.href !== location.href ||
            history.state?.gallery !== namespace ||
            history.state?.scroll !== view.scroll
        )
            history.replaceState(state, "", url);
    }
    remember();
    function restoreNavigation() {
        if (
            !deferredNavigation ||
            disposed ||
            pending ||
            recovering ||
            interrupted ||
            root.querySelector("dialog[open]")
        )
            return;
        deferredNavigation = false;
        if (history.state?.gallery && history.state.gallery !== namespace) {
            remember();
            return;
        }
        const next = parseView(new URLSearchParams(location.search));
        if (String(filters(next)) !== String(filters(view))) {
            selection.clear();
            rememberSelection();
        }
        comparison = undefined;
        Object.assign(view, next, { scroll: history.state?.scroll ?? 0 });
        album.close();
        for (const input of root.querySelectorAll(
            ".mg-tools [name]:not([name=album])",
        )) {
            input.value = view[input.name] || "";
            input.setCustomValidity("");
            input.removeAttribute("aria-invalid");
        }
        sortControls();
        labelControls();
        restoring = true;
        remember();
        query();
    }
    function popstate() {
        typing = false;
        pendingScroll = undefined;
        deferredNavigation = true;
        restoreNavigation();
    }
    window.addEventListener("popstate", popstate);
    root.addEventListener("close", restoreNavigation, true);
    function rememberSelection() {
        try {
            if (selection.size)
                sessionStorage.setItem(
                    selectionKey,
                    JSON.stringify(selection.snapshot(namespace)),
                );
            else sessionStorage.removeItem(selectionKey);
        } catch {
            sessionStorage.removeItem(selectionKey);
            notice.textContent =
                "Selection only available until reload. Free device storage to save it.";
        }
    }
    grid.onscroll = () => {
        if (restoring || grid.scrollTop === view.scroll) return;
        pendingScroll = view.scroll = grid.scrollTop;
        clearTimeout(scrollTimer);
        scrollTimer = setTimeout(remember, 120);
    };
    function query(reindex = false) {
        indexing = true;
        indexed = false;
        get(".mg-selection").inert = true;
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
        if (view.from && view.to && view.from > view.to) {
            view.from = view.to = "";
            get("[name=from]").value = get("[name=to]").value = "";
        }
        view.start = view.scroll = grid.scrollTop = 0;
        selection.clear();
        comparison = undefined;
        rememberSelection();
        remember(name !== "q" || !typing);
        typing = name === "q";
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
    const search = get("[name=q]");
    search.onblur = () => (typing = false);
    search.onkeydown = (event) => {
        if (event.key === "Enter") typing = false;
    };
    const album = albumFilter(get(".mg-album"), view, change);
    const setBounds = dateFilters(get(".mg-filters"), view, change);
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
        labelControls();
        query(true);
    }
    function labelControls() {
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
    }
    let pressed = false,
        deferredResult,
        releaseTimer;
    function finishPress() {
        clearTimeout(releaseTimer);
        pressed = false;
        if (deferredResult) {
            const result = deferredResult;
            deferredResult = undefined;
            accept(result);
        }
    }
    function releasePress() {
        // Click follows pointerup. Keep the original target in place through both.
        if (pressed) releaseTimer = setTimeout(finishPress, 0);
    }
    window.addEventListener("pointerup", releasePress, true);
    window.addEventListener("pointercancel", finishPress, true);
    window.addEventListener("blur", finishPress);
    worker.onmessage = ({ data }) => accept(data);
    function accept(data) {
        if (data.request !== request) return;
        if (pressed) {
            deferredResult = data;
            return;
        }
        if (loadingLinks && view.status === "duplicates") return;
        // A worker reply can precede the scroll event for the latest movement.
        if (cards.size && !restoring) view.scroll = grid.scrollTop;
        displayedRecords = records;
        indexing = false;
        indexed = complete;
        historyButtons();
        resultsComplete = complete;
        ids = data.ids;
        labels = data.labels;
        view.album = data.album;
        album.update(data.albums);
        setBounds(data.min, data.max);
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
            if (comparison && comparison.ids.some((id) => !result.has(id))) {
                view.start = comparison.start;
                view.scroll = 0;
            }
            comparison = undefined;
            selection.reconcile(result);
            rememberSelection();
        }
        if (complete || (ids.length && !view.scroll)) restoring = false;
        draw(view.start, view.scroll, undefined, true);
    }
    worker.onerror = () => {
        notice.textContent = "Search unavailable. Reload to retry.";
    };
    function media(container, item, large = false, failed) {
        container.dataset.rotation = item.rotation || 0;
        let stopped = false,
            url,
            observer;
        const image = document.createElement(
            large && item.kind === "video" ? "video" : "img",
        );
        image.alt = item.title || item.name;
        image.controls = true;
        const video = image.tagName === "VIDEO";
        const controller = large && !video ? new AbortController() : null;
        if (video) {
            image.muted = !autoplaySound();
            image.playsInline = true;
        }
        function play() {
            if (!stopped)
                image.play().catch(() => {
                    /* Native Play remains available. */
                });
        }
        const failure = () => {
            if (stopped) return;
            failed?.();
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
            const { muted, volume } = image;
            try {
                const signed = await original(item);
                if (!signed || stopped) return failure();
                image.onloadedmetadata = () => {
                    if (stopped) return;
                    image.onloadedmetadata = null;
                    image.currentTime = position;
                    image.muted = muted;
                    image.volume = volume;
                    if (playing) play();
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
                const source = controller
                    ? await photo(item, controller.signal)
                    : video
                      ? await original(item)
                      : await preview(item, previewSize);
                if (!source) return failure();
                if (
                    (!large || (controller && photo !== original)) &&
                    source.startsWith("blob:")
                )
                    url = source;
                if (stopped) {
                    if (url) URL.revokeObjectURL(url);
                    return;
                }
                if (!large) {
                    const latest = displayedRecords.get(item.id);
                    image.alt = latest.title || latest.name;
                }
                if (large) container.append(image);
                else container.replaceChildren(image);
                image.src = source;
                if (video) play();
            } catch {
                failure();
            }
        }
        if (large) {
            const loader = mediaLoader();
            container.replaceChildren(loader);
            image.addEventListener(
                video ? "loadeddata" : "load",
                () => loader.remove(),
                {
                    once: true,
                },
            );
            load();
        } else {
            container.textContent = "Loading…";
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
            controller?.abort();
            observer?.disconnect();
            image.onerror = image.onloadedmetadata = null;
            if (video) image.pause();
            image.removeAttribute("src");
            if (video) image.load();
            if (url) URL.revokeObjectURL(url);
        };
    }
    media.original = original;
    const cards = new Map();
    let displayed = page(0, sizes[view.size], 1, 0, view.fixed);
    let resultsComplete = false;
    if (download)
        media.download = (id, output) => {
            async function run() {
                output.replaceChildren();
                try {
                    const url = await download(id);
                    if (disposed || !output.isConnected) return;
                    const link = document.createElement("a");
                    link.href = url;
                    link.target = "_blank";
                    link.rel = "noopener noreferrer";
                    link.referrerPolicy = "no-referrer";
                    link.click();
                } catch {
                    if (disposed || !output.isConnected) return;
                    output.replaceChildren(
                        navigator.onLine
                            ? "Could not prepare the original. "
                            : "Offline. Reconnect to download. ",
                        button("Retry download", run),
                    );
                }
            }
            return run;
        };
    function open(index, full = false, directItem) {
        const item = directItem ?? displayedRecords.get(ids[index]);
        if (!item) return;
        const order = directItem ? [] : ids;
        const navigate = (direction) => {
            const id = order[index + direction];
            if (!id) return null;
            return (full) => {
                const next = ids.indexOf(id);
                if (next < 0) return;
                if (
                    next < displayed.start ||
                    next >= displayed.start + cards.size
                )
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
            purge: item.cloudTrashed && purge ? confirmPurge : undefined,
            selectItem(on, output) {
                toggle(item.id, on, output);
                syncSelection();
                return selection.has(item.id);
            },
        });
    }
    async function confirmPurge(selected, output = notice) {
        if (
            !indexed ||
            pending ||
            recovering ||
            interrupted ||
            indexing ||
            !navigator.onLine
        ) {
            output.textContent =
                "Reconnect and finish syncing before deleting.";
            return;
        }
        pending = true;
        historyButtons();
        try {
            const plan = await purge.prepare(selected);
            if (disposed) return;
            const choice = await ask(
                root,
                selected ? deleteLabel : "Empty Trash",
                plan.message,
                ["Cancel", deleteLabel],
            );
            if (!disposed && choice === deleteLabel && navigator.onLine) {
                editor?.panel.close();
                purge.run(plan);
            }
        } catch (error) {
            output.textContent = error.message;
        } finally {
            pending = false;
            if (!disposed) historyButtons();
        }
    }
    const status = document.createElement("div");
    get(".mg-selection").after(status);
    function progress(receipts, retry, error) {
        if (disposed) return;
        status.replaceChildren();
        const rows = [...receipts.values()].flat();
        if (rows.length) {
            const counts = new Map();
            for (const row of rows)
                counts.set(row.state, (counts.get(row.state) ?? 0) + 1);
            const summary = [...counts]
                .map(([state, n]) => n + " " + state)
                .join(" · ");
            status.append(
                button("Deletion · " + summary, () => {
                    const panel = dialog(
                        root,
                        "Deletion details",
                        "<pre></pre>",
                    );
                    panel.querySelector("pre").textContent = rows
                        .map((row) =>
                            [row.state, row.id, row.reason]
                                .filter(Boolean)
                                .join(" · "),
                        )
                        .join("\n");
                }),
            );
        }
        if (error) status.append(" " + error + " ");
        if (retry) status.append(button("Retry cleanup", () => purge.run()));
    }
    function selectedControls() {
        const bar = get(".mg-selection");
        const here = ids.slice(displayed.start, displayed.start + cards.size);
        const all = here.length && here.every((id) => selection.has(id));
        const selectedItems = () =>
            selection
                .ordered()
                .map((id) => displayedRecords.get(id))
                .filter(Boolean);
        bar.replaceChildren(
            button(
                all ? "Deselect page" : "Select page",
                (event) => {
                    event.currentTarget.blur();
                    notice.textContent =
                        selection.toggle(here, !all, displayed.start) ?? "";
                    syncSelection();
                },
                !here.length,
            ),
            selection.size + " selected",
        );
        if (purge && view.status === "trash") {
            if (selection.size)
                bar.append(
                    button(
                        "Delete selected permanently",
                        () => confirmPurge(selection.ordered()),
                        !indexed,
                    ),
                );
            bar.append(button("Empty Trash", () => confirmPurge(), !indexed));
        }
        if (indexed && ids.length > cards.size && !selection.frozen)
            bar.append(
                button("Select all matching items (" + ids.length + ")", () => {
                    selection.capture(ids, displayed.start);
                    syncSelection();
                }),
            );
        if (selection.frozen)
            bar.append("New matches excluded. Clear to select again.");
        if (selection.size > undoLimit)
            bar.append("Edits cannot be undone and will clear Undo and Redo.");
        const clear = button("Clear selection", () => {
            selection.clear();
            syncSelection();
        });
        // Never send a subset while the worker is still restoring saved IDs.
        if (!indexed && selection.size) {
            bar.append("Waiting for selected items…", clear);
            return;
        }
        if (
            selection.size &&
            selection.size <= manifestLimit &&
            view.status !== "trash"
        ) {
            const items = selectedItems();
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
        if (selection.size)
            bar.append(
                button("Edit labels", () => {
                    const items = selectedItems();
                    editor = edit(root, {
                        items,
                        bulk: true,
                        facets,
                        commit: (changes, output) =>
                            commit(changes, output, undo, undefined, items),
                        onUnchanged() {
                            deselect(items);
                            notice.textContent =
                                "Unchanged " +
                                items.length +
                                " of " +
                                items.length +
                                ". No edits sent.";
                        },
                    });
                }),
                button(
                    view.status === "trash"
                        ? "Restore selected"
                        : "Trash selected",
                    () => {
                        const items = selectedItems();
                        return commit(
                            items.map((item) => ({
                                item,
                                patch: {
                                    cloudTrashed: view.status !== "trash",
                                },
                            })),
                            notice,
                            undo,
                            undefined,
                            items,
                        );
                    },
                ),
                clear,
            );
    }
    function toggle(id, on, output = notice) {
        output.textContent = selection.toggle([id], on, displayed.start) ?? "";
    }
    function deselect(items) {
        selection.toggle(
            items.map((item) => item.id),
            false,
            displayed.start,
        );
        syncSelection();
    }
    function syncSelection() {
        rememberSelection();
        remember();
        for (const box of grid.querySelectorAll("input"))
            box.checked = selection.has(box.value);
        selectedControls();
    }
    const showLength = videoLengths(grid, original);
    function card(id) {
        const el = document.createElement("article");
        const box = document.createElement("input");
        box.type = "checkbox";
        box.value = id;
        function activate(event) {
            if (
                event.currentTarget !== box &&
                !event.ctrlKey &&
                !event.metaKey &&
                !event.shiftKey
            ) {
                open(ids.indexOf(id));
                return;
            }
            notice.textContent =
                selection.pick(ids, id, event.shiftKey, displayed.start) ?? "";
            syncSelection();
        }
        box.onclick = activate;
        const thumb = button("", activate);
        const caption = button("", activate);
        const expand = icon(
            button("", () => open(ids.indexOf(id), true)),
            "View fullscreen",
        );
        expand.classList.add("mg-expand");
        el.append(thumb, box, caption, expand);
        let item, menu, releasePreview, releaseLength, failed;
        function update(next) {
            const title = next.title || next.name;
            box.checked = selection.has(id);
            box.setAttribute("aria-label", "Select " + title);
            thumb.setAttribute("aria-label", "Edit " + title);
            caption.textContent = (next.kind === "video" ? "▶ " : "") + title;
            caption.title = title;
            if (!menu || item.cloudTrashed !== next.cloudTrashed) {
                if (menu) {
                    menu.open = false;
                    menu.remove();
                }
                menu = mediaMenu(
                    next.cloudTrashed,
                    (degrees) =>
                        commit([
                            {
                                item,
                                patch: {
                                    rotation:
                                        ((item.rotation || 0) + degrees) % 360,
                                },
                            },
                        ]),
                    (cloudTrashed) =>
                        commit([{ item, patch: { cloudTrashed } }]),
                    media.download?.(id, notice),
                    purge && view.status === "trash"
                        ? () => confirmPurge([id])
                        : undefined,
                );
                expand.before(menu);
            }
            const previous = item?.thumbnails?.[previewSize];
            const preview = next.thumbnails?.[previewSize];
            if (
                !item ||
                failed ||
                previous?.status !== preview?.status ||
                previous?.recipe !== preview?.recipe ||
                previous?.sha256 !== preview?.sha256
            ) {
                releasePreview?.();
                failed = false;
                releasePreview = media(thumb, next, false, () => {
                    failed = true;
                });
            }
            thumb.dataset.rotation = next.rotation || 0;
            const image = thumb.querySelector("img");
            if (image) image.alt = title;
            if (item?.kind !== next.kind) {
                releaseLength?.();
                el.querySelector(".mg-duration")?.remove();
                releaseLength =
                    next.kind === "video" ? showLength(el, next) : undefined;
            }
            let group = el.querySelector("small");
            if (labels?.has(id)) {
                group ??= document.createElement("small");
                group.textContent = labels.get(id);
                el.append(group);
            } else group?.remove();
            item = next;
        }
        function release() {
            menu.open = false;
            releasePreview();
            releaseLength?.();
            el.remove();
        }
        return { el, update, release };
    }
    function reconcileCards(visible) {
        const retained = new Set(visible);
        for (const [id, entry] of cards) {
            if (!retained.has(id)) {
                entry.release();
                cards.delete(id);
            }
        }
        if (!visible.length) {
            grid.textContent = resultsComplete
                ? "No matches"
                : "Loading library…";
            return;
        }
        if (!cards.size) grid.replaceChildren();
        const focused = grid.contains(document.activeElement)
            ? document.activeElement
            : null;
        let cursor = grid.firstChild;
        for (const id of visible) {
            let entry = cards.get(id);
            if (!entry) {
                entry = card(id);
                cards.set(id, entry);
            }
            entry.update(displayedRecords.get(id));
            if (entry.el !== cursor) grid.insertBefore(entry.el, cursor);
            cursor = entry.el.nextSibling;
        }
        if (focused?.isConnected && focused !== document.activeElement)
            focused.focus({ preventScroll: true });
    }
    function layout() {
        const style = getComputedStyle(grid);
        return gridLayout(
            view.size,
            grid.clientWidth -
                parseFloat(style.paddingRight) -
                parseFloat(style.paddingLeft),
            innerWidth,
            parseFloat(style.columnGap),
        );
    }
    function firstVisible() {
        const top = grid.getBoundingClientRect().top;
        const first = [...grid.children].findIndex(
            (card) => card.getBoundingClientRect().bottom > top,
        );
        return displayed.start + Math.max(0, first);
    }
    let renderedLayout;
    function draw(position, scroll = 0, anchor, automatic = false) {
        const { columns, width } = layout();
        renderedLayout = { columns, width };
        displayed = page(
            ids.length,
            sizes[view.size],
            columns,
            position,
            view.fixed,
        );
        const { start, limit } = displayed;
        // A newer, complete snapshot can still be waiting for its worker reply.
        if (!automatic || resultsComplete) view.start = start;
        // Keep the previous row geometry measurable until resize captures its anchor.
        grid.style.gridTemplateColumns =
            "repeat(" + columns + ", " + width + "px)";
        reconcileCards(ids.slice(start, start + limit));
        if (anchor !== undefined) {
            const card = grid.children[anchor - start];
            if (card)
                scroll =
                    card.getBoundingClientRect().top -
                    grid.getBoundingClientRect().top +
                    grid.scrollTop;
        }
        grid.scrollTop = scroll || 0;
        if (!automatic) restoring = typing = false;
        if (!restoring) view.scroll = grid.scrollTop;
        selectedControls();
        for (const update of pagers) update();
        remember(!automatic);
    }
    function resizePage(field, value) {
        const { start } = displayed;
        const anchor = firstVisible();
        view[field] = value;
        const next = page(
            ids.length,
            sizes[view.size],
            layout().columns,
            start,
            view.fixed,
        );
        draw(Math.floor(anchor / next.limit) * next.limit, 0, anchor);
    }
    function pager(nav) {
        nav.onpointerdown = (event) => {
            if (
                event.isPrimary &&
                event.button === 0 &&
                event.target.closest("button:enabled")
            ) {
                clearTimeout(releaseTimer);
                pressed = true;
            }
        };
        nav.onclick = finishPress;
        const number = document.createElement("input");
        number.type = "number";
        number.min = 1;
        number.setAttribute("aria-label", "Jump to position");
        number.onkeydown = (e) => {
            if (e.key === "Enter" && number.checkValidity() && number.value) {
                editing = false;
                draw(Number(number.value) - 1);
            }
        };
        const range = number.cloneNode();
        range.type = "range";
        let sliding = false;
        range.oninput = () => (sliding = true);
        range.onpointercancel = () => (sliding = false);
        range.setAttribute("aria-label", "Position");
        range.onchange = () => {
            sliding = false;
            draw(Number(range.value) - 1);
        };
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
        const first = button("First", () => draw(0));
        const previous = button("Previous", () => {
            const { start, last, limit } = displayed;
            draw(
                start === last
                    ? Math.floor((start - 1) / limit) * limit
                    : start - limit,
            );
        });
        previous.className = "mg-previous";
        const next = button("Next", () =>
            draw(displayed.start + displayed.limit),
        );
        next.className = "mg-next";
        const summary = document.createElement("span");
        summary.className = "mg-range";
        const final = button("Last", () => draw(displayed.last));
        nav.append(
            first,
            previous,
            summary,
            number,
            range,
            next,
            final,
            size,
            label,
        );
        let editing = false;
        number.oninput = () => (editing = true);
        number.onblur = () => {
            editing = false;
            number.value = ids.length ? displayed.start + 1 : "";
        };
        return () => {
            const { start, last, limit } = displayed;
            first.disabled = previous.disabled = !start;
            final.disabled = next.disabled = start === last;
            range.disabled = !last;
            number.disabled = !ids.length;
            number.max = range.max = last + 1;
            if (!editing || !ids.length)
                number.value = ids.length ? start + 1 : "";
            if (!sliding) range.value = start + 1;
            summary.textContent =
                (ids.length
                    ? start +
                      1 +
                      "–" +
                      Math.min(ids.length, start + limit) +
                      " of " +
                      ids.length
                    : "0 results") +
                (resultsComplete ? "" : " · Partial results");
            size.value = view.size;
            perPage.value = view.fixed;
        };
    }
    const pagers = [...root.querySelectorAll("nav")].map(pager);
    for (const update of pagers) update();
    const resize = new ResizeObserver(() => {
        if (!ids.length || indexing) return;
        const { columns, width } = layout();
        if (
            columns === renderedLayout.columns &&
            width === renderedLayout.width
        )
            return;
        const anchor = firstVisible();
        const next = page(
            ids.length,
            sizes[view.size],
            columns,
            view.start,
            view.fixed,
        );
        const position =
            anchor < next.start + next.limit
                ? view.start
                : Math.floor(anchor / next.limit) * next.limit;
        const open = grid.querySelector(".mg-menu[open]");
        const id = open?.closest("article").querySelector("input").value;
        const focus = open?.querySelector(":focus")?.title;
        draw(position, grid.scrollTop, anchor, true);
        if (!id) return;
        const card = grid.children[ids.indexOf(id) - displayed.start];
        const menu = card?.querySelector(".mg-menu");
        if (menu) {
            menu.open = true;
            const control = [...menu.querySelectorAll(".mg-icon")].find(
                (button) => button.title === focus,
            );
            (control ?? menu.firstChild).focus();
        }
    });
    resize.observe(grid);
    const back = button("Undo", () => replay(undo, redo)),
        forward = button("Redo", () => replay(redo, undo));
    footer.append(back, forward);
    function historyButtons() {
        if (deferredNavigation) queueMicrotask(restoreNavigation);
        for (const el of root.querySelectorAll(
            ":scope > :is(.mg-selection,.mg-tools,.mg-grid,nav)",
        ))
            el.inert =
                pending ||
                Boolean(interrupted) ||
                (recovering && !el.matches("nav,.mg-grid")) ||
                (el.matches(".mg-selection") && indexing);
        back.disabled = pending || recovering || interrupted || !undo.length;
        forward.disabled = pending || recovering || interrupted || !redo.length;
    }
    historyButtons();
    async function replay(source, target) {
        if (pending || recovering || interrupted || !source.length) return;
        const changes = source.at(-1);
        if (changes[0].peers) await changeLinks(changes, target, source);
        else await commit(changes, notice, target, source);
    }
    async function changeLinks(changes, target = undo, source) {
        if (pending || recovering || interrupted) return;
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
    function progressText(state) {
        return (
            "Processed " +
            state.processed +
            " of " +
            state.total +
            " · Saved " +
            state.saved +
            " · Unchanged " +
            state.unchanged +
            " · Failed " +
            state.failed +
            (state.rejected
                ? " · Rejected " +
                  state.rejected +
                  " · Unattempted " +
                  state.unattempted +
                  ". Review refreshed items before retrying."
                : "")
        );
    }
    function track(state, output = notice) {
        if (disposed) return;
        output.textContent = progressText(state);
        if (state.saved && state.total > undoLimit)
            undo.length = redo.length = 0;
    }
    async function commit(
        changes,
        output = notice,
        target = undo,
        source,
        submitted,
    ) {
        if (pending || recovering || interrupted || !changes.length) return [];
        const total = submitted?.length ?? changes.length;
        const oversized = total > undoLimit;
        const batch = Boolean(submitted) || changes.length > 1;
        const changed = new Set(changes.map((change) => change.item.id));
        const unchanged =
            submitted
                ?.filter((item) => !changed.has(item.id))
                .map((item) => item.id) ?? [];
        const token = submitted ? selection.token : crypto.randomUUID();
        const start = selection.anchor;
        let result;
        const options = batch
            ? { token, unchanged, complete: (value) => (result = value) }
            : {};
        pending = true;
        historyButtons();
        const progress = (n, state) => {
            if (state) track(state, output);
            else output.textContent = "Saving " + n + " of " + total + "…";
        };
        try {
            if (oversized || (batch && persist === false)) {
                const action =
                    "cloudTrashed" in changes[0].patch
                        ? changes[0].patch.cloudTrashed
                            ? "Trash"
                            : "Restore"
                        : "Edit labels";
                const message =
                    (oversized
                        ? "This cannot be undone. The first saved change clears both Undo and Redo. "
                        : "") +
                    (persist === false
                        ? "Caching is off. Closing this library loses recovery. Refresh before trying a new edit."
                        : "");
                const choice = await ask(
                    root,
                    action + " · " + total + " items",
                    message,
                    ["Cancel", action],
                );
                if (choice !== action || disposed) {
                    output.textContent = "Changes canceled.";
                    return [];
                }
            }
            progress(0);
            let saved;
            try {
                saved = await save(changes, progress, options);
            } catch (error) {
                if (batch && error.recoverable) {
                    interrupted = {
                        changes,
                        source,
                        target,
                        submitted,
                        start,
                        token,
                    };
                    replayToken = token;
                    editor?.panel.close();
                    notice.textContent =
                        "Save interrupted. Reconnect to resume with the same operations.";
                }
                if (
                    batch ||
                    error.status !== 409 ||
                    source ||
                    changes.length !== 1
                )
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
            applyResults(
                { changes, source, target, submitted, start },
                saved,
                result,
                output,
            );
            return saved;
        } catch (error) {
            if (error.recoverable) return [];
            output.textContent = error.admission
                ? "Could not record this edit. Check device storage and resume any pending work before retrying."
                : error.status === 409
                  ? "Item changed. Review the latest version before retrying."
                  : "Could not save. Check your connection and retry.";
            return [];
        } finally {
            pending = false;
            historyButtons();
        }
    }
    function applyResults(
        { changes, source, target, submitted, start },
        saved,
        result,
        output,
    ) {
        const updates = new Map(saved.map((row) => [row.id, row]));
        const inverse = [],
            failed = [];
        const superseded = new Set(
            result?.results
                .filter(
                    (r) =>
                        r.revision &&
                        r.media &&
                        r.revision !== r.media.revision,
                )
                .map((r) => r.id),
        );
        const oversized = (submitted?.length ?? changes.length) > undoLimit;
        for (const { item, patch } of changes) {
            const row = updates.get(item.id);
            if (!row) {
                failed.push(item);
                continue;
            }
            const old = records.get(row.id);
            if (!old || BigInt(old.sequence) <= BigInt(row.sequence))
                records.set(row.id, row);
            if (oversized || superseded.has(row.id)) continue;
            const before = {};
            for (const field of Object.keys(patch))
                before[field] =
                    item[field] ??
                    { rotation: 0, tags: [], cloudTrashed: false }[field] ??
                    "";
            if ("date" in before) before.dateOrigin = item.dateOrigin;
            inverse.push({ item: row, patch: before });
        }
        if (submitted) {
            if (saved.length)
                comparison = { start, ids: saved.map((row) => row.id) };
            const retry = new Set(failed.map((item) => item.id));
            deselect(submitted.filter((item) => !retry.has(item.id)));
        }
        if (saved.length) {
            if (oversized) undo.length = redo.length = 0;
            else {
                if (source) {
                    if (source.at(-1) === changes) {
                        source.pop();
                        const remaining = changes.filter(
                            (change) => !updates.has(change.item.id),
                        );
                        if (remaining.length) source.push(remaining);
                        const latest = new Map();
                        for (const list of source)
                            for (const change of list)
                                if (change.item)
                                    latest.set(change.item.id, change);
                        for (const { item } of inverse) {
                            const prior = latest.get(item.id);
                            if (prior) prior.item = item;
                        }
                    }
                } else redo.length = 0;
                push(target, inverse);
            }
            channel.postMessage("changed");
            view.scroll = grid.scrollTop;
            reindex();
        }
        output.textContent =
            "Saved " +
            saved.length +
            " of " +
            (submitted?.length ?? changes.length) +
            (result ? ". " + progressText(result.summary) : "") +
            (failed.length
                ? ". Retry remaining items: " +
                  failed
                      .slice(0, 3)
                      .map((item) => item.name)
                      .join(", ") +
                  (failed.length > 3 ? "…" : "")
                : "");
        notice.textContent = output.textContent;
        if (failed.length && (saved.length || result)) editor?.panel.close();
        if (result)
            acknowledge(result.summary).catch(() => {
                if (!disposed)
                    notice.textContent +=
                        " Reopen to finish clearing local recovery data.";
            });
    }
    function keyboard(e) {
        if (
            e.defaultPrevented ||
            e.isComposing ||
            pending ||
            interrupted ||
            e.target.closest(
                "input,textarea,select,[contenteditable],summary,.mg-menu",
            ) ||
            document.querySelector(
                'dialog[open],.mg-menu[open],#menu-trigger[aria-expanded="true"]',
            )
        )
            return;
        if (
            !e.altKey &&
            !e.shiftKey &&
            !e.ctrlKey &&
            !e.metaKey &&
            ["ArrowLeft", "ArrowRight"].includes(e.key)
        ) {
            const control = get(
                e.key === "ArrowLeft" ? ".mg-previous" : ".mg-next",
            );
            if (control) {
                e.preventDefault();
                control.click();
            }
        }
        if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "z") {
            e.preventDefault();
            (e.shiftKey ? forward : back).click();
        }
    }
    document.addEventListener("keydown", keyboard);
    return {
        progress,
        openBackup(item) {
            open(-1, true, item);
        },
        async recover(resume) {
            recovering = true;
            historyButtons();
            try {
                let delivered = false;
                const result = await resume(
                    replayToken ?? selection.token,
                    (_, state) => {
                        delivered = state.saved > 0;
                        track(state);
                    },
                );
                if (disposed) return;
                if (!result) {
                    if (delivered) {
                        undo.length = redo.length = 0;
                        channel.postMessage("changed");
                    }
                    return delivered;
                }
                if (interrupted && interrupted.token === result.summary.token) {
                    applyResults(interrupted, result.saved, result, notice);
                } else if (result.summary.token === selection.token) {
                    comparison = {
                        start: selection.anchor,
                        ids: result.saved.map((row) => row.id),
                    };
                    selection.toggle(
                        [...result.unchanged, ...comparison.ids],
                        false,
                        displayed.start,
                    );
                    rememberSelection();
                    track(result.summary);
                    await acknowledge(result.summary);
                }
                interrupted = replayToken = undefined;
                return true;
            } finally {
                recovering = false;
                if (!disposed) historyButtons();
            }
        },
        update(items, ready, suggestions = []) {
            if (disposed) return;
            for (const value of suggestions) categories.add(value);
            const next = new Map(items.map((item) => [item.id, item]));
            const gone = new Set(
                [...records.keys()].filter((id) => !next.has(id)),
            );
            if (gone.size) {
                if (
                    editor?.panel.open &&
                    editor.items.some((item) => gone.has(item.id))
                )
                    editor.panel.close();
                for (const stack of [undo, redo])
                    for (let i = stack.length - 1; i >= 0; i--)
                        if (
                            stack[i].some((change) =>
                                gone.has(change.item?.id ?? change.id),
                            )
                        )
                            stack.splice(i, 1);
                selection.toggle([...gone], false, displayed.start);
                rememberSelection();
                historyButtons();
            }
            records = next;
            complete = ready;
            reindex();
        },
        working: () => pending || recovering || Boolean(interrupted),
        unsaved: () => pending || Boolean(editor?.panel.open && editor.dirty()),
        busy() {
            return recovering || this.unsaved();
        },
        destroy() {
            clearTimeout(scrollTimer);
            disposed = true;
            album.close();
            window.removeEventListener("popstate", popstate);
            root.removeEventListener("close", restoreNavigation, true);
            worker.terminate();
            channel.close();
            resize.disconnect();
            clearTimeout(releaseTimer);
            window.removeEventListener("pointerup", releasePress, true);
            window.removeEventListener("pointercancel", finishPress, true);
            window.removeEventListener("blur", finishPress);
            for (const entry of cards.values()) entry.release();
            for (const panel of root.querySelectorAll("dialog")) panel.close();
            document.removeEventListener("keydown", keyboard);
            root.replaceChildren();
            root.classList.remove("mg");
        },
    };
}
