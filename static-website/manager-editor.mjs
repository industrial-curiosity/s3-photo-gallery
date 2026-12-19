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

function suggestions(input, values, multiple) {
    const list = document.createElement("div");
    list.className = "mg-options";
    input.after(list);
    let selected = -1;
    const last = () => (multiple ? input.value.split(",").pop() : input.value);
    function choose(value) {
        input.value = multiple
            ? input.value.slice(0, -last().length || undefined) + value + ", "
            : value;
        if (multiple && input.value.startsWith(","))
            input.value = input.value.slice(1);
        input.focus();
        list.replaceChildren();
    }
    function show(all) {
        selected = -1;
        list.replaceChildren();
        for (const value of values) {
            if (
                !all &&
                !value.toLowerCase().includes(last().trim().toLowerCase())
            )
                continue;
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

export function labels(category, tags) {
    const entries = tags
        .split(",")
        .map((t) => t.trim())
        .filter(Boolean);
    if (entries.length > 50) throw Error("Enter up to 50 tags.");
    return {
        category: check(category.trim(), 100, "Category"),
        tags: [
            ...new Set(entries.map((t) => check(t.toLowerCase(), 80, "Tag"))),
        ].sort(),
    };
}

export function edit(
    root,
    { items, facets, commit, navigate, media, full = false, bulk = false },
) {
    let item = items[0];
    const panel = dialog(
        root,
        bulk
            ? "Replace labels on " + items.length + " selected items"
            : item.name,
        `
 ${bulk ? "<p>Both fields replace existing labels on every selected item. Blank fields clear those labels.</p>" : '<section class="mg-stage"><button aria-label="Previous item">‹</button><div></div><button aria-label="Next item">›</button></section><div class="mg-actions"><button>Fullscreen</button><button>Rotate left</button><button>Rotate right</button><button></button><button>Open original</button></div>'}
 <form>
 ${bulk ? "" : '<label>Title<input name="title"></label><label>Description<textarea name="description" rows="3"></textarea></label><button type="button">Edit date</button><label hidden>Capture date and offset<input name="date" placeholder="2025-12-31T12:00:00+02:00"></label>'}
 <label>Category<input name="category" autocomplete="off"></label>
 <label>Tags<input name="tags" autocomplete="off" placeholder="Separate with commas"></label>
 <details><summary>All tags</summary></details>
 <button class="mg-primary">Save</button></form><output role="status"></output>`,
    );
    const form = panel.querySelector("form");
    const field = (name) => form.elements.namedItem(name);
    const output = panel.querySelector("output");
    const start = bulk ? {} : { ...item, date: instant(item.date) ? item.date : "" };
    for (const key of ["title", "description", "category", "tags", "date"]) {
        const input = field(key);
        if (input)
            input.value = input.defaultValue =
                key === "tags"
                    ? (start.tags || []).join(", ")
                    : (start[key] ?? "");
    }
    suggestions(field("category"), facets.categories, false);
    suggestions(field("tags"), facets.tags, true);
    for (const tag of facets.tags) {
        const button = document.createElement("button");
        button.type = "button";
        button.textContent = tag;
        button.onclick = () => {
            field("tags").value = [
                ...field("tags")
                    .value.split(",")
                    .map((s) => s.trim())
                    .filter(Boolean),
                tag,
            ].join(", ");
        };
        form.querySelector("details").append(button);
    }
    function dirty() {
        return [...form.querySelectorAll("input,textarea")].some(
            (input) => input.value !== input.defaultValue,
        );
    }
    let pending = false;
    async function apply(changes) {
        pending = true;
        panel.inert = true;
        output.textContent = "Saving…";
        try {
            const saved = await commit(changes, output);
            if (saved.length !== changes.length) return false;
            item = saved[0];
            return true;
        } finally {
            pending = false;
            panel.inert = false;
        }
    }
    async function save() {
        try {
            const patch = labels(field("category").value, field("tags").value);
            if (!bulk) {
                patch.title =
                    check(field("title").value.trim(), 1024, "Title") ||
                    item.name;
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
            }
            if (!Object.keys(patch).length) return true;
            return await apply(
                (bulk ? items : [item]).map((item) => ({ item, patch })),
            );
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
        const container = stage.querySelector("div");
        const release = media(container, item, true);
        panel.addEventListener("close", release);
        const [expand, left, right, trash, original] =
            panel.querySelectorAll(".mg-actions button");
        function expandView() {
            panel.classList.toggle("mg-full", full);
            expand.textContent = full ? "Exit fullscreen" : "Fullscreen";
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
        panel.onkeydown = (e) => {
            if (
                e.target.matches(
                    "input,textarea,select,video,[contenteditable]",
                )
            )
                return;
            if (e.key === "ArrowLeft") stage.firstChild.click();
            if (e.key === "ArrowRight") stage.lastChild.click();
        };
        for (const [button, degrees] of [
            [left, 270],
            [right, 90],
        ])
            button.onclick = async () => {
                const rotation = ((item.rotation || 0) + degrees) % 360;
                if (await apply([{ item, patch: { rotation } }]))
                    container.dataset.rotation = rotation;
            };
        trash.textContent = item.cloudTrashed ? "Restore" : "Trash";
        trash.onclick = () =>
            leave(async () => {
                if (
                    await apply([
                        { item, patch: { cloudTrashed: !item.cloudTrashed } },
                    ])
                )
                    panel.close();
            });
        original.onclick = async () => {
            try {
                const url = await media.original(item);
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
