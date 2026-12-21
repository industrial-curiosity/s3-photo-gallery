import { usage } from "./usage.mjs";
import { mount } from "./manager.mjs";
import { updates } from "./update.mjs";
import { secret, clearLibrary, photoCaching, setPhotoCaching } from "./storage.mjs";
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
const sessionName = (id) => "gallery.key." + id;
const tabChoice = "gallery.current";
function rememberChoice(id, open = false) {
    sessionStorage.setItem(tabChoice, JSON.stringify({ id, open }));
}
function readSession(name) {
    try {
        return JSON.parse(sessionStorage.getItem(name));
    } catch {
        return null;
    }
}
function sessionKey(config) {
    const session = readSession(sessionName(config.id));
    return session?.endpoint === config.endpoint ? session.key : undefined;
}
function storedKey(config) {
    if (!config) return;
    return sessionKey(config) || config.plaintext;
}
function libraryOptions(list) {
    return list.map((c) => new Option(c.label, c.id));
}
function switcher() {
    const list = connectors();
    el("libraries").replaceChildren(...libraryOptions(list));
    el("libraries").value = active;
    el("libraries").hidden = !active || list.length < 2;
    const current = list.find((c) => c.id === active);
    el("lock-label").textContent = current ? current.label + " · Lock" : "Lock";
}
function choices(id) {
    // Successful opens move their connector to the end, including older saves.
    const list = connectors();
    el("saved").replaceChildren(
        new Option("Add a library", ""),
        ...libraryOptions(list),
    );
    el("saved").value =
        id === "" || list.some((c) => c.id === id)
            ? id
            : (list.at(-1)?.id ?? "");
    select();
}
let protection;
function select() {
    const config = selected();
    protection = undefined;
    el("protection").close();
    el("protect").reset();
    el("instructions").hidden = Boolean(config);
    for (const field of ["label", "endpoint"]) {
        el(field).value = config?.[field] ?? "";
        el(field).readOnly = Boolean(config);
    }
    el("cache").checked = config?.persist ?? true;
    el("cache").disabled = Boolean(config);
    const remembered = Boolean(config?.encrypted || config?.plaintext);
    el("remember").checked = el("remember").disabled = remembered;
    el("key").value = el("pass").value = "";
    el("forget").hidden = !config;
    const available = storedKey(config);
    el("credential").hidden = Boolean(available || config?.encrypted);
    el("key").required = !el("credential").hidden;
    el("password").hidden = !config?.encrypted || Boolean(available);
    el("pass").required = !el("password").hidden;
    keyStatus();
}
function keyStatus() {
    const config = selected();
    el("key-status").textContent = choiceStatus(config);
}
function choiceStatus(config) {
    if (protection?.plaintext)
        return "This key will be saved unencrypted on this device.";
    if (protection?.pass)
        return "This key will be saved with passphrase encryption.";
    return config?.plaintext
        ? "Key stored unencrypted on this device."
        : storedKey(config)
          ? "Key available in this tab."
          : "";
}
el("remember").onchange = () => {
    protection = undefined;
    if (!el("remember").checked) return keyStatus();
    el("new-pass").disabled = false;
    el("protection").showModal();
};
el("plaintext").onchange = () => {
    el("new-pass").value = "";
    el("new-pass").disabled = el("plaintext").checked;
};
el("cancel-key").onclick = () => el("protection").close();
el("protection").onclose = () => {
    el("protect").reset();
    if (!protection && !el("remember").disabled) el("remember").checked = false;
};
el("protect").onsubmit = (event) => {
    event.preventDefault();
    protection = el("plaintext").checked
        ? { plaintext: true }
        : { pass: el("new-pass").value };
    keyStatus();
    el("protection").close();
};
// Pinch zoom can put the layout’s right edge outside the visible window.
const viewport = window.visualViewport;
if (viewport) {
    function fitGallery() {
        const { width, offsetLeft } = viewport;
        document.body.style.setProperty("--visible-width", width + "px");
        document.body.style.setProperty("--visible-left", offsetLeft + "px");
    }
    viewport.addEventListener("resize", fitGallery);
    viewport.addEventListener("scroll", fitGallery);
    fitGallery();
}
const trigger = el("menu-trigger");
const settings = el("settings");
const photos = el("cache-photos");
const retryPhotos = el("retry-photos");
let photoNamespace, preferenceRequest = 0;

async function photoPreference(enabled) {
    const namespace = photoNamespace;
    const request = ++preferenceRequest;
    const status = el("photo-status");
    photos.disabled = true;
    retryPhotos.hidden = true;
    status.textContent = "";
    let failed = false;
    if (enabled !== undefined) {
        try {
            await setPhotoCaching(namespace, enabled);
            channel.postMessage({ photoPreference: namespace });
        } catch {
            failed = true;
        }
    }
    // Another tab can change the setting while the dialog is open.
    const saved = await photoCaching(namespace).catch(() => undefined);
    if (request !== preferenceRequest) return;
    photos.indeterminate = saved === undefined;
    photos.disabled = photos.indeterminate;
    photos.checked = Boolean(saved);
    if (photos.disabled || failed) {
        status.textContent = photos.disabled
            ? "Could not read photo settings. Allow site storage and retry."
            : "Could not change photo caching. Check device storage and retry.";
        retryPhotos.hidden = false;
        retryPhotos.onclick = () => photoPreference(enabled);
    }
}
photos.onchange = () => photoPreference(photos.checked);
const sound = el("autoplay-sound");
const soundKey = "gallery.autoplaySound";
let tabSound;
function autoplaySound() {
    if (tabSound !== undefined) return tabSound;
    try {
        return localStorage.getItem(soundKey) !== "false";
    } catch {
        return true;
    }
}
sound.onchange = () => {
    try {
        localStorage.setItem(soundKey, String(sound.checked));
        tabSound = undefined;
        el("sound-status").textContent = "";
    } catch {
        tabSound = sound.checked;
        el("sound-status").textContent =
            "Sound preference applies only in this tab. Allow site storage and change the setting again to save it.";
    }
};
function showMenu(open) {
    el("menu-actions").hidden = !open;
    trigger.setAttribute("aria-expanded", String(open));
}
trigger.onclick = () => showMenu(el("menu-actions").hidden);
document.addEventListener("click", (event) => {
    if (!el("library-menu").contains(event.target)) showMenu(false);
});
document.addEventListener("keydown", (event) => {
    if (event.key === "Escape" && !el("menu-actions").hidden) {
        showMenu(false);
        trigger.focus();
    }
});
el("open-settings").onclick = () => {
    showMenu(false);
    trigger.focus();
    el("library-title").textContent = "Library settings · " +
        el("libraries").selectedOptions[0].textContent;
    photos.checked = false;
    photoPreference();
    sound.checked = autoplaySound();
    settings.showModal();
};
function leave(id) {
    showMenu(false);
    settings.close();
    preferenceRequest++;
    photoNamespace = undefined;
    verifyConnection = undefined;
    el("offline-lock").hidden = true;
    controller?.abort();
    manager?.destroy();
    manager = null;
    active = null;
    refresh = null;
    el("library-menu").hidden = el("gallery").hidden = true;
    el("connect").inert = false;
    el("open").disabled = false;
    el("setup").hidden = false;
    switcher();
    choices(id);
    rememberChoice(el("saved").value);
    notice("");
}
function lock() {
    for (const c of connectors()) sessionStorage.removeItem(sessionName(c.id));
    leave(active);
}
function canLeave() {
    return (
        !manager?.busy() ||
        confirm("Leave this library and discard unsaved edits?")
    );
}
el("libraries").onchange = () => {
    const id = el("libraries").value;
    if (!canLeave()) {
        el("libraries").value = active;
        return;
    }
    leave(id);
    if (storedKey(selected())) el("connect").requestSubmit();
    else el(el("pass").required ? "pass" : "key").focus();
};
addEventListener("storage", (event) => {
    if (event.key === "libraries" && active) switcher();
    if (
        event.key === "gallery.trusted" &&
        event.newValue === "yes" &&
        !el("trust").hidden
    )
        ready();
});
function clearSession(id) {
    if (readSession(tabChoice)?.id === id) sessionStorage.removeItem(tabChoice);
    sessionStorage.removeItem(sessionName(id));
    sessionStorage.removeItem("gallery.view." + id);
    sessionStorage.removeItem("gallery.selection." + id);
}
channel.onmessage = ({ data }) => {
    if (data.forgot) {
        clearSession(data.forgot);
        if (
            data.forgot === active ||
            (data.forgot === el("saved").value && !manager)
        )
            leave("");
        else if (!manager)
            el("saved")
                .querySelectorAll("option")
                .forEach((option) => {
                    if (option.value === data.forgot) option.remove();
                });
    } else if (data.photoPreference && data.photoPreference === photoNamespace) {
        if (settings.open) photoPreference();
    } else if (data.changed === active) refresh?.();
};
el("switch").onclick = () => {
    showMenu(false);
    trigger.focus();
    if (canLeave()) lock();
};
el("saved").onchange = () => {
    rememberChoice(el("saved").value);
    select();
};
el("forget").onclick = async () => {
    const { id } = selected();
    if (
        !confirm(
            "Remove this connection, its manual duplicate links and all cached data from this device? This does not revoke the key.",
        )
    )
        return;
    notice("Removing library…");
    localStorage.setItem(
        "libraries",
        JSON.stringify(connectors().filter((c) => c.id !== id)),
    );
    clearSession(id);
    channel.postMessage({ forgot: id });
    try {
        await clearLibrary(id);
    } catch {
        notice("Could not remove all cached data. Clear this site's data in browser settings.");
        choices();
        return;
    }
    choices();
    notice("Library removed.");
};
el("connect").onsubmit = async (event) => {
    event.preventDefault();
    if (!navigator.onLine) return pauseBrowsing();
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
    const choice = protection;
    const persist = el("cache").checked;
    el("connect").inert = true;
    el("open").disabled = true;
    notice("Opening library…");
    const attempt = new AbortController();
    controller = attempt;
    let key;
    try {
        const pass = el("pass").value;
        key =
            storedKey(pin) ||
            (pin?.encrypted
                ? await secret(pin.encrypted, pass, true, endpoint)
                : el("key").value.trim());
        if (!key) return notice("Enter a connector key.");
        const request = client(endpoint, key, attempt.signal, pin);
        const info = await request("library");
        const config = {
            id: pin?.id ?? crypto.randomUUID(),
            catalogId: info.catalogId,
            generation: info.generation,
            capabilities: info.capabilities,
            endpoint,
            label: name,
            persist,
        };
        if (pin?.encrypted) config.encrypted = pin.encrypted;
        else if (pin?.plaintext || choice?.plaintext) config.plaintext = key;
        else if (choice?.pass)
            config.encrypted = await secret(key, choice.pass, false, endpoint);
        if (
            attempt.signal.aborted ||
            (pin && !connectors().some((c) => c.id === pin.id))
        )
            return;
        localStorage.setItem(
            "libraries",
            JSON.stringify([
                ...connectors().filter((c) => c.id !== config.id),
                config,
            ]),
        );
        sessionStorage.setItem(
            sessionName(config.id),
            JSON.stringify({ endpoint, key }),
        );
        protection = undefined;
        active = config.id;
        rememberChoice(active, true);
        el("key").value = el("pass").value = "";
        el("setup").hidden = true;
        el("gallery").hidden = el("library-menu").hidden = false;
        switcher();

        const pinned = client(endpoint, key, attempt.signal, config);
        const data = library(config, pinned, attempt.signal, notice);
        photoNamespace = data.namespace;
        verifyConnection = () => pinned("library");
        const meter = usage(
            config,
            pinned,
            attempt.signal,
            data.namespace,
            (error) => {
                lock();
                notice(error.message);
            },
        );
        const save = async (...args) => {
            try {
                const result = await data.save(...args);
                if (!attempt.signal.aborted)
                    channel.postMessage({ changed: config.id });
                return result;
            } catch (error) {
                if (
                    !attempt.signal.aborted &&
                    ([401, 403].includes(error.status) || error.identity)
                ) {
                    lock();
                    notice(error.message);
                }
                throw error;
            } finally {
                setTimeout(() => {
                    if (!attempt.signal.aborted) refresh?.();
                }, 0);
            }
        };
        manager = mount(el("gallery"), { ...data, save, autoplaySound });
        let pending;
        refresh = async () => {
            if (offline.open || !navigator.onLine) return;
            meter.check();
            if (pending || manager?.busy() || attempt.signal.aborted) return;
            pending = true;
            try {
                if (navigator.onLine && (await manager.recover(data.resume)))
                    channel.postMessage({ changed: config.id });
                if (attempt.signal.aborted) return;
                await data.sync((items, complete, suggestions) => {
                    if (attempt.signal.aborted) return;
                    manager.update(items, complete, suggestions);
                    notice(
                        complete
                            ? ""
                            : "Indexing library · Results are partial",
                    );
                }, meter.sync);
                if (!attempt.signal.aborted) notice("");
            } catch (err) {
                if (attempt.signal.aborted) return;
                if ([401, 403].includes(err.status) || err.identity) lock();
                if (navigator.onLine) notice(err.message);
            } finally {
                pending = false;
            }
        };
        await refresh();
    } catch (error) {
        if (attempt.signal.aborted) return;
        if (pin) rememberChoice(pin.id);
        if (pin && [401, 403].includes(error.status)) {
            sessionStorage.removeItem(sessionName(pin.id));
            const list = connectors();
            const saved = list.find((c) => c.id === pin.id);
            if (saved?.plaintext && saved.plaintext === key) {
                delete saved.plaintext;
                localStorage.setItem("libraries", JSON.stringify(list));
            }
            select();
        }
        notice(
            error.name === "OperationError"
                ? "Check the passphrase."
                : error.message,
        );
    } finally {
        if (controller === attempt) {
            el("connect").inert = false;
            el("open").disabled = false;
        }
    }
};
const offline = el("offline");
const retryConnection = el("reconnect");
const offlineStatus = el("offline-status");
let verifyConnection, connectionAttempt = 0;
offline.oncancel = (event) => event.preventDefault();
el("offline-lock").onclick = () => {
    if (canLeave()) lock();
};
function pauseBrowsing() {
    connectionAttempt++;
    offlineStatus.textContent = "Browsing will resume when you reconnect.";
    retryConnection.hidden = true;
    el("offline-lock").hidden = !active;
    if (!offline.open) offline.showModal();
}
async function reconnect() {
    if (!offline.open) return refresh?.();
    if (!navigator.onLine) return;
    const attempt = ++connectionAttempt;
    retryConnection.hidden = true;
    offlineStatus.textContent = "Checking connection…";
    try {
        await verifyConnection?.();
    } catch (error) {
        if (attempt !== connectionAttempt || !navigator.onLine) return;
        if (active && ([401, 403].includes(error.status) || error.identity)) {
            lock();
            notice(error.message);
            offline.close();
            return;
        }
        if (active) {
            offlineStatus.textContent = "Could not reconnect to this library.";
            retryConnection.hidden = false;
            return;
        }
    }
    if (attempt !== connectionAttempt || !navigator.onLine) return;
    offline.close();
    if (active) refresh();
    else if (!el("trust").hidden || el("open").disabled) return;
    else if (readSession(tabChoice)?.open) ready();
}
retryConnection.onclick = reconnect;
function ready() {
    el("trust").hidden = true;
    el("connect").hidden = false;
    const choice = readSession(tabChoice);
    choices(choice?.id);
    const config = selected();
    if (!choice?.open) return;
    // A shared default or remembered plaintext key cannot reopen a locked tab.
    if (!config || config.id !== choice.id || !sessionKey(config)) {
        rememberChoice(el("saved").value);
        return;
    }
    if (!navigator.onLine) return;
    el("connect").requestSubmit();
}
if (
    location.hostname === "photos.industrialcuriosity.com" &&
    !localStorage.getItem("gallery.trusted")
) {
    el("trust").hidden = false;
    el("accept").onclick = () => {
        localStorage.setItem("gallery.trusted", "yes");
        ready();
    };
} else ready();
addEventListener("offline", pauseBrowsing);
addEventListener("online", reconnect);
if (!navigator.onLine) pauseBrowsing();
addEventListener("focus", () => refresh?.());
setInterval(() => {
    if (!document.hidden) refresh?.();
}, 60000);
function updateBlocked() {
    if (manager?.busy() || manager?.working()) return true;
    if (el("setup").hidden || el("connect").hidden) return false;
    return Boolean(
        el("open").disabled ||
        el("protection").open ||
        el("key").value ||
        el("pass").value ||
        protection ||
        (!selected() && (el("label").value || el("endpoint").value)),
    );
}
updates(el("upgrade"), updateBlocked, notice);
