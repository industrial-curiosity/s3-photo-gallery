import { sharedMedia } from "./shared-media.mjs";
import { phoneBackup } from "./phone-backup.mjs";
import { thumbnailSettings } from "./thumbnail-settings.mjs";
import { purgeCapability, purges, freezeTrash } from "./purges.mjs";
import { usage } from "./usage.mjs";
import { mount } from "./manager.mjs";
import { updates } from "./update.mjs";
import { secret, clearLibrary, photoCaching, setPhotoCaching } from "./storage.mjs";
import { client, library } from "./library.mjs";
import {
    connectors,
    connectionEndpoint,
    sameCredential,
    saveConnector,
    updateConnectors,
    verifyConnector,
} from "./connectors.mjs";
const shared = sharedMedia();
const trustVersion = "connector-uploads";
const el = (id) => document.getElementById(id);
const notice = (message) => (el("status").textContent = message);
const selected = () => connectors().find((c) => c.id === el("saved").value);
const channel = new BroadcastChannel("gallery-devices");
let manager, controller, refresh, active;
addEventListener("beforeunload", (event) => {
    if (manager?.unsaved()) {
        event.preventDefault();
        event.returnValue = true;
    }
});
const sessionName = (id) => "gallery.key." + id;
const tabChoice = "gallery.current";
function rememberChoice(id, open = false) {
    try {
        sessionStorage.setItem(tabChoice, JSON.stringify({ id, open }));
    } catch {
        // A tab without storage can still show setup and unlock manually.
        sessionStorage.removeItem(tabChoice);
    }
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
let protection, resetPin, resolvePassphrase;
function select() {
    if (resetPin) {
        controller?.abort();
        resetPin = undefined;
        el("open").disabled = false;
    }
    const config = selected();
    protection = undefined;
    el("protection").close();
    el("protect").reset();
    el("instructions").hidden = Boolean(config);
    el("label").value = config?.label ?? "";
    el("label").readOnly = Boolean(config);
    el("endpoint").value = config?.endpoint ?? "";
    el("cache").checked = config?.persist ?? true;
    el("cache").disabled = Boolean(config);
    const remembered = Boolean(config?.encrypted || config?.plaintext);
    el("remember").checked = el("remember").disabled = remembered;
    el("key").readOnly = false;
    el("key").value = el("pass").value = "";
    el("forget").hidden = !config;
    const available = storedKey(config);
    el("key").disabled = el("credential").hidden = Boolean(available || config?.encrypted);
    // Managers need a writable username whenever they can fill a key.
    // connectionEndpoint still checks the saved endpoint before any request.
    el("endpoint").readOnly = el("key").disabled;
    el("key").required = !el("credential").hidden;
    el("pass").disabled = el("password").hidden = !config?.encrypted || Boolean(available);
    el("pass").required = !el("password").hidden;
    el("reset-pass").hidden = el("password").hidden;
    el("cancel-reset").hidden = true;
    el("open").textContent = "Open library";
    keyStatus();
}
el("reset-pass").onclick = () => {
    const pin = selected();
    if (!pin?.encrypted) return choices(pin?.id);
    resetPin = pin;
    el("key").value = el("pass").value = "";
    el("pass").disabled = el("password").hidden = true;
    el("pass").required = false;
    el("credential").hidden = el("key").disabled = false;
    el("key").required = true;
    el("endpoint").readOnly = false;
    el("forget").hidden = el("reset-pass").hidden = true;
    el("cancel-reset").hidden = false;
    el("open").textContent = "Verify key";
    notice("");
    el("key").focus();
};
el("cancel-reset").onclick = () => {
    select();
    notice("");
    el("pass").focus();
};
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
function showProtection(reset) {
    el("protect").reset();
    el("plaintext-choice").hidden = el("plaintext").disabled = reset;
    el("protection-title").textContent = reset ? "Reset passphrase" : "Remember key";
    el("confirm-key").textContent = reset ? "Save and open library" : "Continue";
    el("new-pass").disabled = false;
    el("protection").showModal();
}
el("remember").onchange = () => {
    protection = undefined;
    if (!el("remember").checked) return keyStatus();
    showProtection(false);
};
el("plaintext").onchange = () => {
    el("new-pass").value = "";
    el("new-pass").disabled = el("plaintext").checked;
};
el("cancel-key").onclick = () => el("protection").close();
el("protection").onclose = () => {
    el("protect").reset();
    el("new-pass").disabled = true;
    if (resolvePassphrase) {
        resolvePassphrase(null);
        resolvePassphrase = undefined;
    }
    if (!protection && !el("remember").disabled) el("remember").checked = false;
};
el("protect").onsubmit = (event) => {
    event.preventDefault();
    const field = el("new-pass");
    // Autofill can bypass minlength when it sets the value without typing.
    if (!field.disabled && field.value.length < field.minLength) {
        field.setCustomValidity("Use at least " + field.minLength + " characters.");
        field.reportValidity();
        field.setCustomValidity("");
        return;
    }
    if (resolvePassphrase) {
        resolvePassphrase(field.value);
        resolvePassphrase = undefined;
        el("protection").close();
        return;
    }
    protection = el("plaintext").checked
        ? { plaintext: true }
        : { pass: field.value };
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
let backup, loadThumbnails;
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

const installButtons = document.querySelectorAll("[data-install]");
let installPrompt;
function setInstallPrompt(event) {
    installPrompt = event;
    for (const button of installButtons) button.hidden = !event;
}
addEventListener("beforeinstallprompt", (event) => {
    if (typeof event.prompt !== "function") return;
    event.preventDefault();
    setInstallPrompt(event);
});
addEventListener("appinstalled", () => setInstallPrompt());
for (const button of installButtons) {
    button.onclick = async () => {
        const prompt = installPrompt;
        if (!prompt) return;
        setInstallPrompt();
        showMenu(false);
        try {
            await prompt.prompt();
        } catch {
            notice("Couldn’t open installation. Check your browser menu for Install app.");
        }
    };
}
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
    loadThumbnails?.();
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
    el("open-backup")?.remove();
    backup = loadThumbnails = undefined;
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
    shared.clear();
    for (const c of connectors()) sessionStorage.removeItem(sessionName(c.id));
    leave(active);
}
function canLeave() {
    return (
        !manager?.unsaved() ||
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
    if (event.key === "libraries" && resetPin && !sameCredential(resetPin, selected())) {
        choices(el("saved").value);
        notice("Connection changed. Select the library again.");
    }
    if (
        event.key === "gallery.trusted" &&
        event.newValue === trustVersion &&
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
        if (shared.targets(data.forgot)) shared.clear();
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
    } else if (data.changed === active) { backup?.invalidate(); refresh?.(); }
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
    shared.clear();
    notice("Removing library…");
    await updateConnectors((list) => {
        const index = list.findIndex((c) => c.id === id);
        if (index >= 0) list.splice(index, 1);
    });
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
    if (el("open").disabled) return;
    const reset = resetPin;
    const pin = reset ?? selected();
    const name = el("label").value.trim();
    if (!name) return notice("Enter a library name.");
    if ((el("saved").value && !pin) || (reset && !sameCredential(reset, selected())))
        return notice("Connection changed. Select the library again.");
    const choice = protection;
    const persist = el("cache").checked;
    el("connect").inert = !reset;
    el("open").disabled = true;
    if (reset) el("key").readOnly = el("endpoint").readOnly = true;
    notice(reset ? "Verifying connector key…" : "Opening library…");
    const attempt = new AbortController();
    controller = attempt;
    let key;
    let replacementSaved = false;
    try {
        const endpoint = connectionEndpoint(el("endpoint").value, pin);
        const pass = el("pass").value;
        if (reset) key = el("key").value.trim();
        else key = storedKey(pin) ||
            (pin?.encrypted
                ? await secret(pin.encrypted, pass, true, endpoint)
                : el("key").value.trim());
        const info = await verifyConnector(endpoint, key, attempt.signal, pin);
        attempt.signal.throwIfAborted();
        let config = {
            id: pin?.id ?? crypto.randomUUID(),
            catalogId: info.catalogId,
            generation: info.generation,
            capabilities: info.capabilities,
            endpoint,
            label: name,
            persist,
        };
        if (reset) {
            el("key").value = "";
            notice("");
            const next = await new Promise((resolve) => {
                resolvePassphrase = resolve;
                showProtection(true);
            });
            attempt.signal.throwIfAborted();
            if (!next) return select();
            if (!navigator.onLine) throw Error("Reconnect and verify the key again.");
            notice("Saving passphrase…");
            config.encrypted = await secret(key, next, false, endpoint);
        } else if (pin?.plaintext || choice?.plaintext) config.plaintext = key;
        else if (choice?.pass)
            config.encrypted = await secret(key, choice.pass, false, endpoint);
        config = await saveConnector(pin, config, attempt.signal);
        attempt.signal.throwIfAborted();
        if (reset) {
            replacementSaved = true;
            config.capabilities = info.capabilities;
            resetPin = undefined;
        }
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
        const ownerRequest = async (path, body, method) => {
            attempt.signal.throwIfAborted();
            try {
                const result = await pinned(path, body && {
                    ...body, catalogId: config.catalogId, generation: config.generation,
                }, method);
                attempt.signal.throwIfAborted();
                return result;
            } catch (error) {
                if (!attempt.signal.aborted && (error.identity || [401,403].includes(error.status))) {
                    lock();
                    notice(error.message);
                }
                throw error;
            }
        };
        loadThumbnails = thumbnailSettings(info.capabilities?.includes("thumbnail-settings") && ownerRequest, attempt.signal);
        if (info.capabilities?.includes("phone-backup")) {
            const openBackup = document.createElement("button");
            openBackup.id = "open-backup";
            openBackup.textContent = "Phone backup";
            el("switch").before(openBackup);
            backup = phoneBackup(config, data.namespace, ownerRequest, attempt.signal, () => {
                channel.postMessage({ changed: config.id });
                refresh?.();
            }, (item) => manager.openBackup(data.backupRecord(item)));
            openBackup.onclick = () => {
                showMenu(false);
                trigger.focus();
                backup.open();
            };
        }
        shared.adopt(config.id, backup);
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
        const display = (items, complete, suggestions) => {
            if (attempt.signal.aborted) return;
            manager.update(items, complete, suggestions);
            notice(complete ? "" : "Indexing library · Results are partial");
        };
        const cleanup = config.capabilities?.includes(purgeCapability)
            ? purges(config, data.namespace, attempt.signal, pinned)
            : null;
        let pending,
            running,
            refreshAgain,
            resumeCleanup = Boolean(cleanup);
        let receipts = new Map();
        const reject = (error) => {
            if ([401, 403].includes(error.status) || error.identity) {
                lock();
                notice(error.message);
                return true;
            }
        };
        async function prepare(selected) {
            if (pending || running)
                throw Error("Wait for syncing and cleanup to finish.");
            try {
                const records = await data.trash(display, meter.sync);
                return freezeTrash(
                    config,
                    records,
                    selected,
                    meter.thumbnails(),
                );
            } catch (error) {
                if (!attempt.signal.aborted) reject(error);
                throw error;
            }
        }
        async function run(plan) {
            if (running || attempt.signal.aborted) return;
            running = true;
            let verified = false;
            const report = (updates, removed, completed) => {
                if (attempt.signal.aborted) return;
                receipts = updates;
                verified ||= completed;
                manager.progress(receipts);
                if (removed) {
                    channel.postMessage({ changed: config.id });
                    refresh?.();
                }
            };
            try {
                const blocked = await cleanup.run(report, plan);
                if (!attempt.signal.aborted)
                    manager.progress(
                        receipts,
                        blocked,
                        blocked ? "Some items could not be cleaned up." : "",
                    );
            } catch (error) {
                if (attempt.signal.aborted || reject(error)) return;
                manager.progress(receipts, true, error.message);
            } finally {
                running = false;
                if (!attempt.signal.aborted && verified) meter.reconcile();
            }
        }
        if (cleanup)
            window.addEventListener(
                "online",
                () => {
                    resumeCleanup = true;
                },
                { signal: attempt.signal },
            );
        manager = mount(el("gallery"), {
            ...data,
            save,
            autoplaySound,
            purge: cleanup && { prepare, run },
        });
        let opening = true;
        async function recover() {
            if (!opening) return manager.recover(data.resume);
            // A slow local journal must not hide the online gallery. This
            // partial page never advances the index or authorizes edits.
            const timer = setTimeout(async () => {
                if (attempt.signal.aborted || !navigator.onLine) return;
                notice("Checking unfinished edits · Loading photos…");
                try {
                    const page = await pinned("media?limit=40");
                    if (!opening || attempt.signal.aborted) return;
                    manager.update(page.items, false);
                    notice("Partial results · Checking unfinished edits…");
                } catch (error) {
                    if (opening && !attempt.signal.aborted && !reject(error))
                        notice("Still checking unfinished edits. " + error.message);
                }
            }, 1500);
            try {
                return await manager.recover(data.resume);
            } finally {
                clearTimeout(timer);
                opening = false;
            }
        }
        refresh = async () => {
            if (offline.open || !navigator.onLine) return;
            meter.check();
            if (pending) {
                refreshAgain = true;
                return;
            }
            if (manager?.busy() || attempt.signal.aborted) return;
            pending = true;
            try {
                if (navigator.onLine && (await recover()))
                    channel.postMessage({ changed: config.id });
                if (attempt.signal.aborted) return;
                await data.sync(display, (records, sequence) => {
                    meter.sync(records, sequence);
                    if (!attempt.signal.aborted) backup?.reconcile(records, sequence);
                });
                if (resumeCleanup && !attempt.signal.aborted) {
                    resumeCleanup = false;
                    run();
                }
                if (!attempt.signal.aborted) notice("");
            } catch (err) {
                if (attempt.signal.aborted) return;
                if ([401, 403].includes(err.status) || err.identity) lock();
                if (navigator.onLine)
                    notice(replacementSaved ? "Passphrase saved. " + err.message : err.message);
            } finally {
                pending = false;
                if (refreshAgain && !attempt.signal.aborted) {
                    refreshAgain = false;
                    refresh();
                }
            }
        };
        await refresh();
        replacementSaved = false;
    } catch (error) {
        if (attempt.signal.aborted) return;
        if (reset) {
            if (replacementSaved) {
                leave(pin.id);
                notice("Passphrase saved. Reopen this library to continue.");
            } else {
                el("key").value = "";
                if (error.name === "QuotaExceededError")
                    notice("Could not save the passphrase. Free device storage and retry.");
                else if (error.name === "OperationError")
                    notice("Could not encrypt the connector key. Try again.");
                else notice(error.message);
            }
            return;
        }
        if (!active) el("setup").hidden = false;
        if (pin) rememberChoice(pin.id);
        if (pin && [401, 403].includes(error.status)) {
            sessionStorage.removeItem(sessionName(pin.id));
            if (pin.plaintext) await updateConnectors((list) => {
                const saved = list.find((c) => c.id === pin.id);
                if (saved?.plaintext === key) delete saved.plaintext;
            });
            select();
        }
        notice(
            error.name === "OperationError"
                ? "Check the passphrase."
                : error.message,
        );
    } finally {
        if (controller === attempt) {
            if (reset && resetPin === reset) {
                el("key").readOnly = el("endpoint").readOnly = false;
            }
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
    else if (shared.busy() && storedKey(selected()) && shared.targets(selected()?.id)) el("connect").requestSubmit();
    else if (!shared.busy() && readSession(tabChoice)?.open) ready();
}
retryConnection.onclick = reconnect;
function ready() {
    el("trust").hidden = true;
    el("connect").hidden = false;
    const choice = readSession(tabChoice);
    choices(choice?.id);
    const config = selected();
    if (shared.pending) {
        shared.start((id) => {
            if (active) leave(id);
            else {
                controller?.abort();
                el("connect").inert = false;
                el("open").disabled = false;
                choices(id);
            }
            if (!id || selected()?.id !== id) return;
            if (storedKey(selected())) {
                el("setup").hidden = true;
                if (navigator.onLine) el("connect").requestSubmit();
                return;
            }
            el("setup").hidden = false;
            el("open").textContent = "Unlock and back up";
            el(selected().encrypted ? "pass" : "key").focus();
        }, () => { if (!resetPin) el("open").textContent = "Open library"; });
        return;
    }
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
    localStorage.getItem("gallery.trusted") !== trustVersion
) {
    el("trust").hidden = false;
    el("accept").onclick = () => {
        localStorage.setItem("gallery.trusted", trustVersion);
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
    if (shared.busy() || backup?.busy() || settings.open || manager?.busy() || manager?.working()) return true;
    if (el("setup").hidden || el("connect").hidden) return false;
    return Boolean(
        el("open").disabled ||
        resetPin ||
        el("protection").open ||
        el("key").value ||
        el("pass").value ||
        protection ||
        (!selected() && (el("label").value || el("endpoint").value)),
    );
}
updates(el("upgrade"), updateBlocked, notice);
