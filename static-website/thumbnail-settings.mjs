const fields = [
    ["thumbnailSize", "Grid edge (px)", 96, 320, 256],
    ["thumbnailQuality", "Grid quality", 1, 100, 65],
    ["previewSize", "Viewer edge (px)", 400, 1280, 1024],
    ["previewQuality", "Viewer quality", 1, 100, 75],
];
export function thumbnailSettings(request, signal) {
    const panel = document.getElementById("thumbnail-settings");
    panel.hidden = !request;
    panel.replaceChildren();
    if (!request) return;
    function add(tag, text, parent = panel) {
        const node = document.createElement(tag);
        node.textContent = text;
        parent.append(node);
        return node;
    }
    add("h3", "Shared thumbnails");
    add(
        "p",
        "New photos and video posters use these settings across this library and photo-copy. Quality 100 is lossless. Existing previews stay unchanged.",
    );
    const grid = add("fieldset", "");
    const controls = fields.map(([name, label, min, max]) => {
        const wrapper = add("label", label + " · " + min + "–" + max, grid);
        const input = add("input", "", wrapper);
        Object.assign(input, {
            name,
            type: "number",
            min,
            max,
            required: true,
        });
        return { input, current: add("span", "", wrapper) };
    });
    const status = add("p", "");
    status.role = "status";
    const restore = add("button", "Restore defaults");
    const save = add("button", "Save thumbnails");
    const retry = add("button", "Retry");
    let etag,
        revision = 0;
    function fill(values) {
        controls.forEach(
            ({ input }, i) =>
                (input.value = values ? values[input.name] : fields[i][4]),
        );
    }
    restore.onclick = () => fill();
    async function update(body) {
        const attempt = ++revision;
        grid.disabled = save.disabled = restore.disabled = true;
        retry.hidden = true;
        status.textContent = body ? "Saving…" : "Loading…";
        try {
            const result = await request("thumbnail-settings", body);
            if (signal.aborted || attempt !== revision) return;
            etag = result.etag;
            for (const { input, current } of controls)
                current.textContent = result.conflict
                    ? "Saved value " + result.values[input.name]
                    : "";
            if (!result.conflict) fill(result.values);
            status.textContent = result.conflict
                ? "Settings changed. Compare the saved values with your edits and save again to replace them."
                : body
                  ? "Saved."
                  : etag
                    ? ""
                    : "Using photo-copy defaults.";
            save.textContent = result.conflict
                ? "Save over newer values"
                : "Save thumbnails";
            grid.disabled = save.disabled = restore.disabled = false;
        } catch {
            if (signal.aborted || attempt !== revision) return;
            status.textContent =
                "Cannot read or save settings. Check your connection, configuration and permissions.";
            retry.hidden = false;
            retry.onclick = () => update(body);
        }
    }
    save.onclick = () => {
        if (controls.every(({ input }) => input.reportValidity()))
            update({
                etag,
                values: Object.fromEntries(
                    controls.map(({ input }) => [
                        input.name,
                        input.valueAsNumber,
                    ]),
                ),
            });
    };
    return () => update();
}
