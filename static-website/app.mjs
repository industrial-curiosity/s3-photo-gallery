import { mount } from "./manager.mjs";
import { updates } from "./update.mjs";
import { secret, clearLibrary } from "./storage.mjs";
import { client, library } from "./library.mjs";
const el = (id) => document.getElementById(id);
const notice = (message) => (el("status").textContent = message);
const connectors = () => JSON.parse(localStorage.getItem("libraries") || "[]");
const selected = () => connectors().find((c) => c.id === el("saved").value);
const channel = new BroadcastChannel("gallery-devices");
let manager, controller, refresh, active;
addEventListener("beforeunload", (event) => {
    if (manager?.busy()) {
        event.preventDefault();
        event.returnValue = true;
    }
});
function choices() {
    el("saved").replaceChildren(
        new Option("Add a library", ""),
        ...connectors().map((c) => new Option(c.label, c.id)),
    );
    select();
}
function select() {
    const config = selected();
    for (const field of ["label", "endpoint"]) {
        el(field).value = config?.[field] ?? "";
        el(field).readOnly = Boolean(config);
    }
    el("cache").checked = config?.persist ?? true;
    el("cache").disabled = Boolean(config);
    el("remember").checked = Boolean(config?.encrypted);
    el("remember").disabled = Boolean(config?.encrypted);
    el("key").value = el("pass").value = "";
    el("forget").hidden = !config;
    passwords();
}
function passwords() {
    const saved = selected()?.encrypted;
    el("credential").hidden = Boolean(saved);
    el("key").required = !saved;
    el("password").hidden = !el("remember").checked;
    el("pass").required = el("remember").checked;
}
function lock() {
    controller?.abort();
    manager?.destroy();
    manager = null;
    active = null;
    refresh = null;
    el("switch").hidden = el("gallery").hidden = true;
    el("setup").hidden = false;
    choices();
    notice("");
}
channel.onmessage = ({ data }) => {
    if (data.forgot) {
        sessionStorage.removeItem("gallery.view." + data.forgot);
        if (data.forgot === active) lock();
        else if (!manager) choices();
    } else if (data.changed === active) refresh?.();
};
el("switch").onclick = () => {
    if (
        !manager?.busy() ||
        confirm("Leave this library and discard unsaved edits?")
    )
        lock();
};
el("saved").onchange = select;
el("remember").onchange = passwords;
el("forget").onclick = async () => {
    const { id } = selected();
    if (
        !confirm(
            "Remove this connection and all its cached data from this device? This does not revoke the key.",
        )
    )
        return;
    localStorage.setItem(
        "libraries",
        JSON.stringify(connectors().filter((c) => c.id !== id)),
    );
    sessionStorage.removeItem("gallery.view." + id);
    channel.postMessage({ forgot: id });
    await clearLibrary(id);
    choices();
    notice("Library removed.");
};
el("connect").onsubmit = async (event) => {
    event.preventDefault();
    const pin = selected(),
        name = el("label").value.trim();
    const url = new URL(el("endpoint").value);
    if (
        url.protocol !== "https:" ||
        url.username ||
        url.password ||
        url.search ||
        url.hash ||
        !name
    )
        return notice(
            "Enter a name and an HTTPS endpoint without credentials, query or fragment.",
        );
    const endpoint = url.href.replace(/\/+$/, "");
    if (pin && pin.endpoint !== endpoint)
        return notice("Add a separate connection for another endpoint.");
    el("open").disabled = true;
    notice("Opening library…");
    const attempt = new AbortController();
    controller = attempt;
    try {
        const pass = el("pass").value;
        const key = pin?.encrypted
            ? await secret(pin.encrypted, pass, true, endpoint)
            : el("key").value.trim();
        const request = client(endpoint, key, attempt.signal, pin);
        const info =
            !navigator.onLine && pin?.persist && pin.encrypted
                ? pin
                : await request("library");
        const config = {
            id: pin?.id ?? crypto.randomUUID(),
            catalogId: info.catalogId,
            generation: info.generation,
            endpoint,
            label: name,
            persist: el("cache").checked,
        };
        if (el("remember").checked)
            config.encrypted =
                pin?.encrypted ?? (await secret(key, pass, false, endpoint));
        if (config.persist || config.encrypted)
            localStorage.setItem(
                "libraries",
                JSON.stringify([
                    ...connectors().filter((c) => c.id !== config.id),
                    config,
                ]),
            );
        active = config.id;
        el("key").value = el("pass").value = "";
        el("setup").hidden = true;
        el("gallery").hidden = el("switch").hidden = false;
        el("switch").textContent = name + " · Lock";
        const data = library(
            config,
            client(endpoint, key, attempt.signal, config),
            attempt.signal,
            notice,
        );
        const save = async (...args) => {
            const result = await data.save(...args);
            channel.postMessage({ changed: config.id });
            return result;
        };
        manager = mount(el("gallery"), { ...data, save });
        let pending;
        refresh = async () => {
            if (pending || manager?.busy() || attempt.signal.aborted) return;
            pending = true;
            try {
                if (navigator.onLine) await data.resume();
                await data.sync((items, complete, suggestions) => {
                    if (attempt.signal.aborted) return;
                    manager.update(items, complete, suggestions);
                    notice(
                        complete
                            ? ""
                            : "Indexing library · Results are partial",
                    );
                });
                if (!attempt.signal.aborted)
                    notice(
                        navigator.onLine
                            ? ""
                            : "Offline · Showing cached items",
                    );
            } catch (err) {
                if (attempt.signal.aborted) return;
                if ([401, 403].includes(err.status)) lock();
                notice(
                    navigator.onLine
                        ? err.message
                        : "Offline · Showing cached items",
                );
            } finally {
                pending = false;
            }
        };
        await refresh();
    } catch (error) {
        notice(
            error.name === "OperationError"
                ? "Check the passphrase."
                : error.message,
        );
    } finally {
        el("open").disabled = false;
    }
};
function ready() {
    el("trust").hidden = true;
    el("connect").hidden = false;
    choices();
}
if (location.hostname === "photos.industrialcuriosity.com") {
    el("trust").hidden = false;
    el("accept").onclick = ready;
} else ready();
addEventListener("online", () => refresh?.());
addEventListener("focus", () => refresh?.());
setInterval(() => {
    if (!document.hidden) refresh?.();
}, 60000);
updates(el("upgrade"), () => manager?.busy(), notice);
