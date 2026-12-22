import { deleteLabel } from "./purges.mjs";
const paths = {
    Play: "M6 4v16l13-8z",
    Pause: "M6 4h4v16H6zM14 4h4v16h-4z",
    Replay: "M4 4v6h6M4 10a8 8 0 1 1 1 7",
    Mute: "M3 9h4l5-5v16l-5-5H3zM16 8q4 4 0 8M19 5q7 7 0 14",
    Unmute: "M3 9h4l5-5v16l-5-5H3zM16 9l6 6m0-6-6 6",
    "View fullscreen": "M9 4H4v5m11-5h5v5M4 15v5h5m11-5v5h-5",
    "Exit fullscreen": "M4 9h5V4m6 0v5h5M4 15h5v5m6 0v-5h5",
    "Rotate left": "M3 4v6h6M3 10a9 9 0 1 1 1 7",
    "Rotate right": "M21 4v6h-6m6 0a9 9 0 1 0-1 7",
    "Download original": "M12 3v12m-5-5 5 5 5-5M4 15v5h16v-5",
    Trash: "M3 6h18M9 6V3h6v3M6 6l1 15h10l1-15m-8 4v7m4-7v7",
    [deleteLabel]: "M3 6h18M9 6V3h6v3M6 9l1 12h10l1-12M10 11l4 6m0-6-4 6",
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

export function mediaLoader() {
    const loader = document.createElement("span");
    loader.className = "mg-loader";
    loader.setAttribute("role", "status");
    loader.setAttribute("aria-label", "Loading original");
    return loader;
}

export function mediaMenu(trashed, rotate, move, download, purge) {
    const menu = document.createElement("details");
    const boundary = () => menu.closest(".mg-full,.mg-stage,.mg-grid");
    menu.className = "mg-menu";
    const summary = icon(document.createElement("summary"), "Item actions");
    const actions = document.createElement("div");
    menu.append(summary, actions);
    function place() {
        if (!menu.open || !menu.isConnected) return;
        const bounds = boundary().getBoundingClientRect();
        const trigger = summary.getBoundingClientRect();
        const left = Math.max(0, bounds.left);
        const right = Math.min(innerWidth, bounds.right);
        const top = Math.max(0, bounds.top);
        const bottom = Math.min(innerHeight, bounds.bottom);
        const below = bottom - trigger.bottom;
        const above = trigger.top - top;
        actions.style.maxWidth = Math.max(0, right - left) + "px";
        actions.style.maxHeight = Math.max(0, above, below) + "px";
        const box = actions.getBoundingClientRect();
        const preferredLeft = menu.closest(".mg-full")
            ? trigger.left
            : trigger.right - box.width;
        const x = Math.max(left, Math.min(right - box.width, preferredLeft));
        const y =
            below >= box.height || below >= above
                ? trigger.bottom
                : trigger.top - box.height;
        actions.style.left = x - trigger.left + "px";
        actions.style.top = y - trigger.top + "px";
    }
    function fit() {
        if (!menu.open || !menu.isConnected) return;
        const trigger = summary.getBoundingClientRect();
        const bounds = boundary().getBoundingClientRect();
        const top = Math.max(0, bounds.top);
        const bottom = Math.min(innerHeight, bounds.bottom);
        if (
            trigger.top < top ||
            trigger.bottom > bottom ||
            Math.max(trigger.top - top, bottom - trigger.bottom) <
                actions.scrollHeight
        )
            summary.scrollIntoView({ block: "center", inline: "nearest" });
        place();
    }
    let observer;
    menu.ontoggle = () => {
        observer?.disconnect();
        window.removeEventListener("resize", fit);
        document.removeEventListener("scroll", place, true);
        if (!menu.open || !menu.isConnected) return;
        observer = new ResizeObserver(fit);
        observer.observe(boundary());
        window.addEventListener("resize", fit);
        document.addEventListener("scroll", place, true);
        fit();
    };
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
    if (download) action("Download original", download);
    action(trashed ? "Restore" : "Trash", () => move(!trashed));
    if (trashed && purge) action(deleteLabel, purge);
    return menu;
}
