const paths = {
    "View fullscreen": "M9 4H4v5m11-5h5v5M4 15v5h5m11-5v5h-5",
    "Exit fullscreen": "M4 9h5V4m6 0v5h5M4 15h5v5m6 0v-5h5",
    "Rotate left": "M3 4v6h6M3 10a9 9 0 1 1 1 7",
    "Rotate right": "M21 4v6h-6m6 0a9 9 0 1 0-1 7",
    Trash: "M3 6h18M9 6V3h6v3M6 6l1 15h10l1-15m-8 4v7m4-7v7",
    Restore: "M4 4v6h6M4 10a8.5 8.5 0 1 1 1 7m7-9v5l3 2",
    "Item actions": "M12 5v.1M12 12v.1M12 19v.1",
};
export function icon(control, label) {
    control.title = label;
    control.setAttribute("aria-label", label);
    control.classList.add("mg-icon");
    control.innerHTML = `<svg aria-hidden="true" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="${label === "Item actions" ? 4 : 2}" stroke-linecap="round" stroke-linejoin="round"><path d="${paths[label]}"/></svg>`;
    return control;
}

export function mediaMenu(trashed, rotate, move) {
    const menu = document.createElement("details");
    menu.className = "mg-menu";
    const summary = icon(document.createElement("summary"), "Item actions");
    const actions = document.createElement("div");
    menu.append(summary, actions);
    function close() {
        menu.open = false;
        summary.focus({ preventScroll: true });
    }
    menu.onkeydown = (event) => {
        if (menu.open && event.key === "Escape") {
            event.preventDefault();
            close();
        }
    };
    menu.onfocusout = (event) => {
        if (!menu.contains(event.relatedTarget)) menu.open = false;
    };
    function action(label, run) {
        const control = icon(document.createElement("button"), label);
        control.type = "button";
        control.onclick = () => {
            close();
            run();
        };
        actions.append(control);
    }
    action("Rotate left", () => rotate(270));
    action("Rotate right", () => rotate(90));
    action(trashed ? "Restore" : "Trash", () => move(!trashed));
    return menu;
}
