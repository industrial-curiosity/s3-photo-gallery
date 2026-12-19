import { dialog } from "./manager-editor.mjs";

const iso = (date) => date.toISOString().slice(0, 10);
const valid = (day) =>
    /^\d{4}-\d\d-\d\d$/.test(day) &&
    day >= "0001-01-01" &&
    Number.isFinite(Date.parse(day)) &&
    iso(new Date(day)) === day;

function today() {
    const now = new Date();
    return [
        now.getFullYear(),
        String(now.getMonth() + 1).padStart(2, "0"),
        String(now.getDate()).padStart(2, "0"),
    ].join("-");
}

export function dateFilters(container, view, change) {
    let min, max;
    for (const [name, other, label] of [
        ["from", "to", "From"],
        ["to", "from", "To"],
    ]) {
        const group = document.createElement("div");
        group.className = "mg-date";
        group.innerHTML = `<label>${label} <input name="${name}" size="10" placeholder="YYYY-MM-DD"></label>
        <button aria-haspopup="dialog" aria-label="Choose ${label} date">Calendar</button>
        <button aria-label="Clear ${label} date">Clear</button>`;
        const input = group.querySelector("input");
        const [trigger, clear] = group.querySelectorAll("button");
        input.value = view[name] || "";
        function commit(day) {
            input.value = day;
            const invalid = day && !valid(day);
            input.setCustomValidity(
                invalid ? "Use a real date in YYYY-MM-DD format." : "",
            );
            input.setAttribute("aria-invalid", String(Boolean(invalid)));
            if (!invalid && day !== (view[name] || "")) change(name, day);
        }
        input.onblur = () => commit(input.value);
        input.onkeydown = (event) => {
            if (event.key === "Enter") {
                commit(input.value);
                input.reportValidity();
            }
        };
        clear.onclick = () => commit("");
        trigger.onclick = () => {
            const panel = dialog(
                container,
                "Choose " + label + " date",
                `<div aria-live="polite"></div>
                <div class="mg-month"><button aria-label="Previous year">«</button>
                <button aria-label="Previous month">‹</button>
                <button aria-label="Next month">›</button>
                <button aria-label="Next year">»</button></div>
                <div class="mg-days"></div><button>Cancel</button>`,
            );
            panel.classList.add("mg-calendar");
            const days = panel.querySelector(".mg-days");
            let focus = view[name] || view[other] || today();
            function render(date) {
                const year = date.getUTCFullYear();
                focus =
                    year < 1
                        ? "0001-01-01"
                        : year > 9999
                          ? "9999-12-31"
                          : iso(date);
                if (min && focus < min) focus = min;
                if (max && focus > max) focus = max;
                const first = new Date(focus.slice(0, 8) + "01");
                panel.querySelector("[aria-live]").textContent =
                    first.toLocaleDateString("en", {
                        month: "long",
                        year: "numeric",
                        timeZone: "UTC",
                    });
                days.replaceChildren();
                for (const text of ["Su", "Mo", "Tu", "We", "Th", "Fr", "Sa"]) {
                    const heading = document.createElement("span");
                    heading.textContent = text;
                    days.append(heading);
                }
                const month = first.getUTCMonth();
                while (first.getUTCMonth() === month) {
                    const day = iso(first);
                    const button = document.createElement("button");
                    button.textContent = first.getUTCDate();
                    button.style.gridColumn = first.getUTCDay() + 1;
                    button.setAttribute("aria-label", day);
                    if (day === view[name]) button.className = "active";
                    button.disabled = (min && day < min) || (max && day > max);
                    button.tabIndex = day === focus ? 0 : -1;
                    button.onclick = () => {
                        panel.close();
                        commit(day);
                    };
                    days.append(button);
                    first.setUTCDate(first.getUTCDate() + 1);
                }
                days.querySelector('[tabindex="0"]').focus();
            }
            function move(months, offset = 0) {
                const date = new Date(focus);
                if (months) {
                    const day = date.getUTCDate();
                    date.setUTCMonth(date.getUTCMonth() + months + 1, 0);
                    date.setUTCDate(Math.min(day, date.getUTCDate()));
                } else date.setUTCDate(date.getUTCDate() + offset);
                render(date);
            }
            panel.querySelectorAll(".mg-month button").forEach((button, i) => {
                button.onclick = () => move([-12, -1, 1, 12][i]);
            });
            days.onkeydown = (event) => {
                const offsets = {
                    ArrowLeft: -1,
                    ArrowRight: 1,
                    ArrowUp: -7,
                    ArrowDown: 7,
                };
                if (offsets[event.key]) move(0, offsets[event.key]);
                else if (event.key === "PageUp") move(-1);
                else if (event.key === "PageDown") move(1);
                else return;
                event.preventDefault();
            };
            panel.lastElementChild.onclick = () => panel.close();
            panel.addEventListener("close", () => trigger.focus());
            render(new Date(focus));
        };
        container.append(group);
    }
    return (first, last) => {
        min = first;
        max = last;
    };
}
