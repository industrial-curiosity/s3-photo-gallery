import { icon, mediaMenu } from "./manager-icons.mjs";
import { instant } from "./manager-search.mjs";

export function dialog(root, title, body) {
    const panel = document.createElement("dialog");
    panel.className = "mg-dialog";
    panel.setAttribute("aria-label", title);
    panel.innerHTML =
        '<div class="mg-bar"><strong></strong><button title="Close" aria-label="Close">×</button></div>' +
        body;
    panel.querySelector("strong").textContent = title;
    root.append(panel);
    panel.onclose = () => panel.remove();
    panel.querySelector("button").onclick = () => panel.requestClose();
    panel.onclick = (e) => {
        if (e.target !== panel) return;
        const box = panel.getBoundingClientRect();
        if (
            e.clientX < box.left ||
            e.clientX > box.right ||
            e.clientY < box.top ||
            e.clientY > box.bottom
        )
            panel.requestClose();
    };
    panel.showModal();
    return panel;
}

export function ask(root, title, message, choices) {
    return new Promise((resolve) => {
        const panel = dialog(root, title, '<p></p><div class="mg-bar"></div>');
        panel.querySelector("p").textContent = message;
        for (const choice of choices) {
            const button = document.createElement("button");
            button.textContent = choice;
            button.onclick = () => panel.close(choice);
            panel.lastChild.append(button);
        }
        panel.addEventListener("close", () => resolve(panel.returnValue));
    });
}

function suggestions(input, values, multiple, onChoose) {
    const list = document.createElement("div");
    list.className = "mg-options";
    input.after(list);
    let selected = -1;
    function current() {
        if (!multiple) return { text: input.value };
        return tagTokens(input.value).find(
            (token) => token.end >= input.selectionStart,
        );
    }
    function choose(value) {
        if (multiple) {
            const { start, end } = current();
            const prefix =
                input.value.slice(0, start) +
                (start ? " " : "") +
                formatTags([value]) +
                ", ";
            input.value = prefix + input.value.slice(end + 1).trimStart();
            input.setSelectionRange(prefix.length, prefix.length);
        } else input.value = value;
        onChoose?.();
        input.focus();
        list.replaceChildren();
    }
    function show(all) {
        selected = -1;
        list.replaceChildren();
        const query = current().text.trim().toLowerCase();
        for (const value of values) {
            if (!all && !value.toLowerCase().includes(query)) continue;
            const option = document.createElement("button");
            option.type = "button";
            option.tabIndex = -1;
            option.textContent = value;
            option.onmousedown = (e) => e.preventDefault();
            option.onclick = () => choose(value);
            list.append(option);
        }
    }
    input.oninput = () => show(false);
    input.onblur = () => list.replaceChildren();
    input.onkeydown = (e) => {
        const options = list.children;
        if (e.key === "Escape" && options.length) {
            e.preventDefault();
            list.replaceChildren();
            return;
        }
        if (
            ["Tab", "Enter"].includes(e.key) &&
            selected >= 0 &&
            options[selected]
        ) {
            e.preventDefault();
            choose(options[selected].textContent);
            return;
        }
        if (!["ArrowDown", "ArrowUp"].includes(e.key)) return;
        e.preventDefault();
        if (!options.length) show(true);
        if (!options.length) return;
        options[selected]?.classList.remove("active");
        selected =
            (selected + (e.key === "ArrowDown" ? 1 : -1) + options.length) %
            options.length;
        options[selected].classList.add("active");
        options[selected].scrollIntoView({ block: "nearest" });
    };
}

function check(value, bytes, label) {
    if (new TextEncoder().encode(value).length > bytes)
        throw Error(label + " exceeds " + bytes + " UTF-8 bytes.");
    return value;
}

// The catalog permits literal commas and backslashes in a single tag.
export function formatTags(tags) {
    return tags.map((tag) => tag.replace(/[\\,]/g, "\\$&")).join(", ");
}

function tagTokens(input) {
    const tokens = [];
    let start = 0,
        text = "";
    for (let i = 0; i <= input.length; i++) {
        if (i === input.length || input[i] === ",") {
            tokens.push({ start, end: i, text: text.trim() });
            start = i + 1;
            text = "";
        } else if (input[i] === "\\" && [",", "\\"].includes(input[i + 1])) {
            text += input[++i];
        } else text += input[i];
    }
    return tokens;
}

function tagEntries(tags) {
    return tagTokens(tags)
        .map((token) => token.text)
        .filter(Boolean);
}

const maxTags = 50;
export function labels(category, tags) {
    const entries = tagEntries(tags);
    if (entries.length > maxTags) throw Error("Enter up to 50 tags.");
    return {
        category: check(category.trim(), 100, "Category"),
        tags: [
            ...new Set(entries.map((t) => check(t.toLowerCase(), 80, "Tag"))),
        ].sort(),
    };
}

export function sharedLabels(items) {
    const first = items[0].category ?? "";
    const counts = new Map();
    for (const item of items) {
        for (const tag of new Set(item.tags))
            counts.set(tag, (counts.get(tag) ?? 0) + 1);
    }
    const tags = [],
        partial = new Set();
    for (const [tag, count] of counts) {
        if (count === items.length) tags.push(tag);
        else partial.add(tag);
    }
    const category = items.every((item) => (item.category ?? "") === first)
        ? first
        : null;
    return { category, tags, partial };
}

export function bulkChanges(items, start, entered, removed) {
    const changes = [];
    for (const item of items) {
        const patch = {};
        if (
            (start.category !== null || entered.category) &&
            entered.category !== (item.category ?? "")
        )
            patch.category = entered.category;
        const original = item.tags ?? [];
        const tags = new Set(entered.tags);
        for (const tag of original) {
            if (start.partial.has(tag) && !removed.has(tag)) tags.add(tag);
        }
        for (const tag of tags) check(tag, 80, "Tag");
        if (tags.size > maxTags)
            throw Error(
                (item.title || item.name) +
                    " would have more than 50 tags. Remove some tags before saving.",
            );
        if (
            tags.size !== original.length ||
            original.some((tag) => !tags.has(tag))
        )
            patch.tags = [...tags].sort();
        if (Object.keys(patch).length) changes.push({ item, patch });
    }
    return changes;
}

function tagControls(form, vocabulary, start, removed) {
    const input = form.elements.namedItem("tags");
    const selected = form.querySelector(".mg-current-tags");
    const more = form.querySelector("details");
    const buttons = new Map();
    const partial = start.partial ?? new Set();
    function refresh() {
        const entered = new Set(
            tagEntries(input.value).map((tag) => tag.toLowerCase()),
        );
        for (const [tag, button] of buttons) {
            const mixed =
                partial.has(tag) && !removed.has(tag) && !entered.has(tag);
            button.setAttribute(
                "aria-pressed",
                mixed ? "mixed" : String(entered.has(tag)),
            );
            button.title = mixed
                ? "On some items. Click to add to all selected items."
                : "";
        }
    }
    for (const tag of vocabulary) {
        const button = document.createElement("button");
        button.type = "button";
        button.textContent = tag;
        buttons.set(tag, button);
        button.onclick = () => {
            input.blur();
            const entries = tagEntries(input.value);
            const remaining = entries.filter(
                (value) => value.toLowerCase() !== tag,
            );
            if (entries.length === remaining.length) {
                remaining.push(tag);
                removed.delete(tag);
            } else if (partial.has(tag)) {
                removed.add(tag);
            }
            input.value = remaining.length ? formatTags(remaining) + ", " : "";
            refresh();
        };
        const current =
            selected && (partial.has(tag) || start.tags.includes(tag));
        (current ? selected : more).append(button);
    }
    more.hidden = more.childElementCount === 1;
    if (selected) {
        selected.hidden = !selected.childElementCount;
        form.querySelector(".mg-partial-help").hidden = !partial.size;
    }
    suggestions(input, vocabulary, true, refresh);
    input.addEventListener("input", refresh);
    refresh();
}

export function edit(
    root,
    {
        items,
        facets,
        commit,
        navigate,
        media,
        full = false,
        bulk = false,
        selected,
        selectItem,
        onUnchanged,
    },
) {
    let item = items[0];
    const panel = dialog(
        root,
        bulk ? "Edit labels on " + items.length + " selected items" : item.name,
        `
 ${bulk ? "<p>Tags in the field apply to every selected item. Delete a shared tag to remove it from all items.</p>" : '<section class="mg-stage"><button aria-label="Previous item">‹</button><div class="mg-frame"><div class="mg-media"></div><label class="mg-full-select"><input type="checkbox"> Select in fullscreen</label><div class="mg-view-controls"><button class="mg-expand"></button></div></div><button aria-label="Next item">›</button></section><div class="mg-original"><button>Open original</button><label><input type="checkbox"> Select item</label></div>'}
 <form>
 ${bulk ? "" : '<label>Title<input name="title"></label><label>Description<textarea name="description" rows="3"></textarea></label><button type="button">Edit date</button><label hidden>Capture date and offset<input name="date" placeholder="2025-12-31T12:00:00+02:00"></label>'}
 <label>Category<input name="category" autocomplete="off"></label>
 <label>Tags<input name="tags" autocomplete="off" placeholder="Separate with commas"></label>
 ${bulk ? '<small class="mg-partial-help">Faded tags are on some items. Click once to add a faded tag to all selected items. Click again to remove it from all.</small><div class="mg-current-tags" role="group" aria-label="Tags on selected items"></div>' : ""}
 <details class="mg-other-tags"><summary>${bulk ? "Other tags" : "All tags"}</summary></details>
 <button class="mg-primary">Save</button></form><output role="status"></output>`,
    );
    const form = panel.querySelector("form");
    const field = (name) => form.elements.namedItem(name);
    const output = panel.querySelector("output");
    const removed = new Set();
    const start = bulk
        ? sharedLabels(items)
        : { ...item, date: instant(item.date) ? item.date : "" };
    for (const key of ["title", "description", "category", "tags", "date"]) {
        const input = field(key);
        if (input)
            input.value = input.defaultValue =
                key === "tags"
                    ? formatTags(start.tags || [])
                    : (start[key] ?? "");
    }
    if (bulk && start.category === null)
        field("category").placeholder =
            "Multiple categories (leave blank to keep)";
    suggestions(field("category"), facets.categories, false);
    tagControls(form, facets.tags, start, removed);
    // Collapsing suggestions on pointer down would move the target before click.
    form.onmousedown = (event) => {
        if (
            event.target.closest("button,summary") &&
            form.querySelector(".mg-options:not(:empty)")
        )
            event.preventDefault();
    };
    function dirty() {
        if (removed.size) return true;
        return [...form.querySelectorAll("input,textarea")].some(
            (input) => input.value !== input.defaultValue,
        );
    }
    let pending = false;
    async function apply(changes) {
        pending = true;
        form.inert = true;
        output.textContent = "Saving…";
        try {
            const saved = await commit(changes, output);
            if (saved.length !== changes.length) return false;
            item = saved[0];
            return true;
        } finally {
            pending = false;
            form.inert = false;
        }
    }
    async function save() {
        try {
            const tags = field("tags");
            const unchangedTags = tags.value === tags.defaultValue;
            const patch = labels(
                field("category").value,
                unchangedTags ? "" : tags.value,
            );
            if (unchangedTags) patch.tags = start.tags ?? [];
            if (bulk) {
                const changes = bulkChanges(items, start, patch, removed);
                if (changes.length) return await apply(changes);
                onUnchanged();
                return true;
            }
            patch.title =
                check(field("title").value.trim(), 1024, "Title") || item.name;
            patch.description = check(
                field("description").value,
                16384,
                "Description",
            );
            if (field("date").value !== field("date").defaultValue) {
                const date = field("date").value.trim();
                if (
                    !/(Z|[+-]\d\d:\d\d)$/.test(date) ||
                    !Number.isFinite(Date.parse(date))
                )
                    throw Error(
                        "Enter an ISO date and time with a UTC offset.",
                    );
                if (!instant(date)) throw Error("Choose a known capture date.");
                if (date !== item.date) patch.date = date;
            }
            for (const key of Object.keys(patch)) {
                if (
                    field(key).value === field(key).defaultValue ||
                    JSON.stringify(patch[key]) ===
                        JSON.stringify(item[key] ?? (key === "tags" ? [] : ""))
                )
                    delete patch[key];
            }
            if (!Object.keys(patch).length) return true;
            if (!(await apply([{ item, patch }]))) return false;
            // A subsequent Trash or Restore can fail after the draft was saved.
            for (const input of form.querySelectorAll("input,textarea"))
                input.defaultValue = input.value;
            return true;
        } catch (error) {
            output.textContent = error.message;
            return false;
        }
    }
    form.onsubmit = async (e) => {
        e.preventDefault();
        if (!pending && (await save())) panel.close();
    };
    async function leave(action) {
        if (pending) return;
        if (dirty()) {
            const choice = await ask(
                root,
                "Unsaved changes",
                "Save your changes before leaving?",
                ["Save", "Discard", "Continue editing"],
            );
            if (choice !== "Discard" && (choice !== "Save" || !(await save())))
                return;
        }
        if (action) await action();
        else panel.close();
    }
    panel.oncancel = (e) => {
        e.preventDefault();
        leave();
    };
    if (!bulk) {
        const check = panel.querySelector(".mg-original input");
        const fullscreenCheck = panel.querySelector(".mg-full-select input");
        function select(on) {
            check.checked = fullscreenCheck.checked = selectItem(on, output);
        }
        check.checked = fullscreenCheck.checked = selected;
        for (const box of [check, fullscreenCheck])
            box.onchange = () => {
                select(box.checked);
                box.blur();
            };
        const dateButton = form.querySelector("button");
        dateButton.onclick = () => {
            const input = field("date");
            const hide = !input.parentElement.hidden;
            input.parentElement.hidden = hide;
            dateButton.textContent = hide ? "Edit date" : "Hide date";
            if (hide) input.value = input.defaultValue;
            else input.focus();
        };
        const stage = panel.querySelector(".mg-stage");
        const container = stage.querySelector(".mg-media");
        const resolution = document.createElement("small");
        resolution.className = "mg-resolution";
        panel.querySelector("strong").append(resolution);
        function showResolution({ target }) {
            const width = target.videoWidth || target.naturalWidth;
            const height = target.videoHeight || target.naturalHeight;
            if (width && height)
                resolution.textContent = `Original · ${width} × ${height}`;
        }
        container.addEventListener("load", showResolution, true);
        container.addEventListener("loadedmetadata", showResolution, true);
        container.addEventListener(
            "error",
            () => {
                resolution.textContent = "";
            },
            true,
        );
        const release = media(container, item, true);
        panel.addEventListener("close", release);
        const expand = stage.querySelector(".mg-expand");
        const menu = mediaMenu(
            item.cloudTrashed,
            async (degrees) => {
                const rotation = ((item.rotation || 0) + degrees) % 360;
                if (await apply([{ item, patch: { rotation } }]))
                    container.dataset.rotation = rotation;
            },
            (cloudTrashed) =>
                leave(async () => {
                    // Saving the draft can merge a concurrent move.
                    if (
                        Boolean(item.cloudTrashed) === cloudTrashed ||
                        (await apply([{ item, patch: { cloudTrashed } }]))
                    )
                        panel.close();
                }),
            media.download?.(item.id, output),
        );
        panel.addEventListener("close", () => (menu.open = false));
        expand.before(menu);
        const controls = stage.querySelector(".mg-view-controls");
        const frame = stage.querySelector(".mg-frame");
        const close = panel.querySelector('.mg-bar [aria-label="Close"]');
        function expandView() {
            panel.classList.toggle("mg-full", full);
            if (full) {
                close.before(controls);
                fullscreenCheck.focus({ preventScroll: true });
            } else if (controls.parentElement !== frame) {
                frame.append(controls);
                expand.focus({ preventScroll: true });
            }
            icon(expand, full ? "Exit fullscreen" : "View fullscreen");
        }
        expand.onclick = () => {
            full = !full;
            expandView();
        };
        expandView();
        for (const [button, direction] of [
            [stage.firstChild, -1],
            [stage.lastChild, 1],
        ]) {
            const open = navigate(direction);
            button.disabled = !open;
            button.onclick = () =>
                leave(() => {
                    panel.close();
                    open(full);
                });
        }
        let suppressSpace = false;
        // Capture before native video controls handle Space on either edge.
        panel.addEventListener(
            "keydown",
            (e) => {
                if (
                    e.defaultPrevented ||
                    e.isComposing ||
                    pending ||
                    e.altKey ||
                    e.ctrlKey ||
                    e.metaKey ||
                    e.shiftKey ||
                    panel.querySelector("details[open]") ||
                    e.target.closest(
                        "textarea,select,[contenteditable],summary,.mg-menu,input:not([type=checkbox])",
                    )
                )
                    return;
                if (full && e.code === "Space" && !e.target.closest("button")) {
                    e.preventDefault();
                    e.stopPropagation();
                    suppressSpace = true;
                    if (!e.repeat) select(!check.checked);
                } else if (e.key === "ArrowLeft" || e.key === "ArrowRight") {
                    e.preventDefault();
                    (e.key === "ArrowLeft"
                        ? stage.firstChild
                        : stage.lastChild
                    ).click();
                }
            },
            true,
        );
        panel.addEventListener(
            "keyup",
            (e) => {
                if (e.code === "Space" && suppressSpace) {
                    suppressSpace = false;
                    e.preventDefault();
                    e.stopPropagation();
                }
            },
            true,
        );
        panel.querySelector(".mg-original button").onclick = async () => {
            try {
                const url = await media.original(item);
                if (!url) throw Error("Missing original URL");
                const link = document.createElement("a");
                link.href = url;
                link.target = "_blank";
                link.rel = "noreferrer";
                link.click();
            } catch {
                output.textContent =
                    "Original unavailable. Check your connection and try again.";
            }
        };
    }
    return { dirty, panel };
}
