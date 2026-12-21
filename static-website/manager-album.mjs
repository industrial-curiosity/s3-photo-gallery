const rowHeight = 44;

export function albumFilter(container, view, change) {
    container.innerHTML = `<input name="album" aria-label="Album" placeholder="All albums"
        autocomplete="off" role="combobox" aria-autocomplete="list" aria-expanded="false"
        aria-controls="mg-albums">
        <button type="button" aria-label="Clear album">Clear</button>
        <div class="mg-album-popup" hidden><div role="status"></div>
        <div id="mg-albums" role="listbox" aria-label="Albums"><div role="presentation"></div></div></div>`;
    const input = container.querySelector("input");
    const clear = container.querySelector("button");
    const popup = container.querySelector(".mg-album-popup");
    const list = container.querySelector("[role=listbox]");
    const rows = list.firstElementChild;
    let albums = [],
        matches = [],
        active = -1,
        draft = "";

    function place() {
        const { top, bottom } = container.getBoundingClientRect();
        const below = innerHeight - bottom;
        const above = below < 7 * rowHeight && top > below;
        popup.style.bottom = above ? "100%" : "auto";
        popup.style.top = above ? "auto" : "100%";
        list.style.maxHeight =
            Math.max(
                rowHeight,
                Math.min(6 * rowHeight, (above ? top : below) - rowHeight),
            ) + "px";
    }
    function close() {
        popup.hidden = true;
        window.removeEventListener("resize", place);
        window.removeEventListener("scroll", place, true);
        input.setAttribute("aria-expanded", "false");
        input.removeAttribute("aria-activedescendant");
        input.value =
            albums.find(([key]) => key === view.album)?.[1] ?? view.album;
        draft = "";
        active = -1;
    }
    function choose(key) {
        if (key !== view.album) change("album", key);
        input.focus({ preventScroll: true });
        close();
        input.select();
    }
    function render() {
        const first = Math.max(0, Math.floor(list.scrollTop / rowHeight) - 2);
        const last = Math.min(matches.length, first + 12);
        rows.replaceChildren();
        input.removeAttribute("aria-activedescendant");
        for (let i = first; i < last; i++) {
            const [key, label] = matches[i];
            const option = document.createElement("div");
            option.id = "mg-album-" + i;
            option.setAttribute("role", "option");
            option.setAttribute("aria-selected", String(key === view.album));
            option.setAttribute("aria-posinset", i + 1);
            option.setAttribute("aria-setsize", matches.length);
            option.style.top = i * rowHeight + "px";
            option.style.height = rowHeight + "px";
            option.textContent = option.title = label;
            if (i === active) {
                input.setAttribute("aria-activedescendant", option.id);
                option.className = "active";
            }
            option.onclick = () => choose(key);
            rows.append(option);
        }
    }
    function reveal() {
        const top = active * rowHeight;
        if (active < 0) list.scrollTop = 0;
        else if (top < list.scrollTop) list.scrollTop = top;
        else if (top + rowHeight > list.scrollTop + list.clientHeight)
            list.scrollTop = top + rowHeight - list.clientHeight;
        render();
    }
    function show() {
        const previous = matches[active]?.[0];
        matches = albums.filter(([, label]) =>
            label.toLowerCase().includes(draft),
        );
        active = matches.findIndex(([key]) => key === previous);
        popup.hidden = false;
        input.setAttribute("aria-expanded", "true");
        popup.firstElementChild.textContent = matches.length
            ? matches.length + (matches.length === 1 ? " match" : " matches")
            : "No matches";
        rows.style.height = matches.length * rowHeight + "px";
        window.addEventListener("resize", place);
        window.addEventListener("scroll", place, true);
        place();
        reveal();
    }
    list.onscroll = render;
    list.onmousedown = (event) => event.preventDefault();
    input.onfocus = () => {
        input.select();
        show();
    };
    input.onclick = () => {
        if (popup.hidden) show();
    };
    input.oninput = () => {
        draft = input.value.toLowerCase();
        active = -1;
        show();
    };
    input.onblur = close;
    input.onkeydown = (event) => {
        if (event.isComposing) return;
        if (event.key === "Escape") close();
        else if (event.key === "Enter" && !popup.hidden) {
            const match = matches[Math.max(active, 0)];
            if (match) choose(match[0]);
        } else if (["ArrowDown", "ArrowUp"].includes(event.key)) {
            if (popup.hidden) show();
            if (matches.length) {
                const step = event.key === "ArrowDown" ? 1 : -1;
                active =
                    active < 0 && step < 0
                        ? matches.length - 1
                        : (active + step + matches.length) % matches.length;
                reveal();
            }
        } else return;
        event.preventDefault();
    };
    clear.onclick = () => choose("");
    close();
    return {
        update(entries) {
            albums = entries;
            if (popup.hidden) close();
            else show();
        },
        close,
    };
}
