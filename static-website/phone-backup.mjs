import {
    dateFields,
    describeDate,
    hasDate,
    manualDate,
} from "./media-date.mjs";
import { transaction, get } from "./storage.mjs";
import { connectors } from "./connectors.mjs";
import { inspectFile } from "./phone-media.mjs";
import {
    mediaUrl,
    source,
    admission,
    transfer,
    renderSlot,
    review,
} from "./phone-transfer.mjs";
import { formatBytes } from "./usage.mjs";

const el = (id) => document.getElementById("backup" + (id ? "-" + id : ""));
const descriptions = {
    missing: "Ready to back up",
    queued: "Queued",
    new: "Starting",
    uploading: "Uploading",
    comparing: "Comparing stored bytes",
    assembling: "Assembling",
    verifying: "Verifying",
    previews: "Preparing previews",
    verified: "Backed up",
    compare: "A copy exists. Verify it before removing anything.",
    trash: "In Trash",
    cancelled: "Cancelled",
    busy: "Another upload is in progress. Try again shortly.",
    conflict: "Content conflict. Keep the original.",
    unavailable: "Original unavailable. Keep the source.",
    failed: "Backup incomplete",
    cancelling: "Cancelling…",
    done: "Finished",
    paused: "Paused",
};
function add(parent, tag, text) {
    const node = document.createElement(tag);
    node.textContent = text;
    parent.append(node);
    return node;
}
function button(parent, label, action) {
    const node = add(parent, "button", label);
    node.onclick = action;
    return node;
}
const total = (items) =>
    items.length +
    (items.length === 1 ? " file · " : " files · ") +
    formatBytes(items.reduce((sum, item) => sum + item.size, 0));
const terminal = (state) => ["done", "cancelled", "conflict"].includes(state);
const queued = (item) =>
    item.operationId &&
    [
        "queued",
        "uploading",
        "new",
        "assembling",
        "comparing",
        "verifying",
        "previews",
        "paused",
        "failed",
        "cancelling",
    ].includes(item.state);
function needsDate(item) {
    return (
        !item.slot &&
        !item.compare &&
        !hasDate(item) &&
        (item.state === "missing" || queued(item))
    );
}

function catalogDate(media) {
    if (media) return { ...dateFields(media), dateOrigin: media.dateOrigin };
}

const guidance =
    "Your phone may have converted a file or left out part of a Live or Motion Photo. Compare each backup with the original, edits and paired files. Keep anything uncertain.";
export function phoneBackup(
    config,
    namespace,
    request,
    session,
    changed,
    openViewer,
) {
    const key = namespace + "backup:" + config.endpoint;
    const dialog = el(),
        picker = el("picker"),
        status = el("status"),
        warning = el("warning");
    const inputs = new Map(),
        active = new Map(),
        reviews = new Map();
    let items = [],
        cleanup = false,
        checking = false,
        progress = "",
        loading = false,
        held = false,
        release,
        run,
        epoch = 0,
        pending = 0;
    const current = () => items.filter((i) => i.selected);
    const alive = () => held && !session.aborted && dialog.open;
    function reconcile(records, sequence) {
        if (!records) return invalidate();
        for (const [item, proof] of reviews) {
            if (BigInt(sequence) < BigInt(proof.media.sequence)) continue;
            const latest = records.get(item.id);
            if (
                !latest ||
                latest.cloudTrashed ||
                latest.revision !== proof.media.revision
            ) {
                invalidate();
                return;
            }
        }
    }
    el("choose").onclick = () => picker.click();
    function invalidate() {
        epoch++;
        checking = false;
        reviews.clear();
        if (alive()) draw();
    }
    for (const event of ["offline", "online", "pageshow", "blur"])
        window.addEventListener(event, invalidate, { signal: session });
    document.addEventListener("visibilitychange", invalidate, {
        signal: session,
    });
    session.addEventListener("abort", () => {
        dialog.close();
        stop();
        picker.onchange = null;
        el("list").replaceChildren();
        el("actions").replaceChildren();
        el("past").replaceChildren();
        el("history").ontoggle = null;
        el("choose").onclick = el("submit").onclick = null;
    });
    function stop() {
        epoch++;
        loading = false;
        run?.abort();
        held = false;
        inputs.clear();
        reviews.clear();
        picker.value = "";
        el("submit").onclick = null;
        release?.();
    }
    dialog.onclose = stop;
    async function persist() {
        if (!alive()) return;
        pending++;
        try {
            await transaction("local", (store) => {
                if (
                    alive() &&
                    connectors().some(
                        (c) =>
                            c.id === config.id &&
                            c.endpoint === config.endpoint,
                    )
                )
                    store.put(items, key);
            });
        } catch {
            if (alive())
                warning.textContent =
                    "Device storage failed. Unsent selections may be lost on restart. Choose the same files again to resume uploads.";
        } finally {
            pending--;
        }
    }
    function update() {
        if (!alive()) return;
        draw();
        return persist();
    }
    async function recover(signal) {
        const saved = await get(key).catch(() => null);
        signal.throwIfAborted();
        items = saved ?? [];
        for (const item of items) {
            item.selected = false;
            if (queued(item)) item.state = "paused";
        }
        let cursor;
        do {
            const page = await request(
                "uploads" + (cursor ? "?cursor=" + cursor : ""),
            );
            signal.throwIfAborted();
            for (const job of page.jobs) {
                const savedJob = items.find(
                    (item) => item.operationId === job.operationId,
                );
                if (savedJob) {
                    if (queued(savedJob) && hasDate(job))
                        Object.assign(savedJob, dateFields(job));
                    continue;
                }
                if (
                    items.some((item) =>
                        Object.values(item.slots ?? {}).some(
                            (s) => s.operationId === job.operationId,
                        ),
                    )
                )
                    continue;
                items.push({
                    ...job,
                    selected: false,
                    state: "paused",
                    recovered: true,
                });
            }
            cursor = page.cursor;
        } while (cursor);
        if (!saved && items.length)
            warning.textContent =
                "Recovered unfinished uploads from the library. Choose any other files again.";

        await update();
    }
    async function open() {
        if (dialog.open) return;
        dialog.showModal();
        warning.textContent = "";
        status.textContent = "Recovering uploads…";
        picker.disabled = true;
        el("choose").disabled = el("submit").disabled = true;
        el("history").hidden = true;
        el("history").open = false;
        el("cost").textContent = "";
        for (const id of ["actions", "past", "list"]) el(id).replaceChildren();
        cleanup = checking = false;
        progress = "";
        const own = async (lock) => {
            if (!lock || !dialog.open || session.aborted) {
                if (!session.aborted)
                    status.textContent =
                        "Phone backup is open in another tab. Close it there and reopen here.";
                return;
            }
            run = new AbortController();
            held = true;
            const closed = new Promise((resolve) => (release = resolve));
            try {
                await recover(run.signal);
            } catch {
                if (alive())
                    warning.textContent =
                        "Could not recover every upload. Reopen to retry.";
            }
            if (alive()) {
                picker.disabled = false;
                draw();
            }
            await closed;
        };
        if (navigator.locks) {
            await navigator.locks.request(key, { ifAvailable: true }, own);
            return;
        }
        // Reserve the runner in one IndexedDB transaction on older browsers.
        // Renew only our lease. Never revive a connector cleared by Forget.
        const claimKey = key + ":runner";
        const owner = crypto.randomUUID();
        const leaseMs = 30000;
        async function reserve(first) {
            let acquired = false;
            await transaction("local", (store) => {
                const read = store.get(claimKey);
                read.onsuccess = () => {
                    if (session.aborted || !dialog.open) return;
                    const current = read.result;
                    if (
                        first
                            ? current?.until > Date.now()
                            : current?.owner !== owner
                    )
                        return;
                    store.put({ owner, until: Date.now() + leaseMs }, claimKey);
                    acquired = true;
                };
            });
            return acquired;
        }
        if (!(await reserve(true).catch(() => false))) return own(false);
        const renewal = setInterval(async () => {
            if (!(await reserve(false).catch(() => false)) && alive())
                dialog.close();
        }, leaseMs / 3);
        try {
            await own(true);
        } finally {
            clearInterval(renewal);
            await transaction("local", (store) => {
                const read = store.get(claimKey);
                read.onsuccess = () => {
                    if (read.result?.owner === owner) store.delete(claimKey);
                };
            }).catch(() => {
                /* A failed release expires automatically. */
            });
        }
    }
    async function check(item) {
        const result = (
            await request("uploads/check", { files: [source(item)] })
        ).files[0];
        Object.assign(item, {
            state: result.state,
            removed: result.removed,
            revision: result.media?.revision,
            catalogDate: catalogDate(result.media),
            error: "",
            missingSlots: [320, 1280].filter(
                (slot) => result.media?.thumbnails[slot]?.status !== "ready",
            ),
        });
    }
    async function select(files) {
        if (!files.length || !alive()) return;
        const signal = run.signal;
        loading = picker.disabled = true;
        cleanup = checking = false;
        progress = "";
        for (const item of items) item.selected = false;
        dialog.scrollTop = 0;
        invalidate();
        for (const id of inputs.keys())
            if (!items.some((i) => i.id === id && queued(i))) inputs.delete(id);
        for (const file of files) {
            if (signal.aborted) return;
            progress = "Checking " + file.name + "…";
            draw();
            const item = { name: file.name, size: file.size, selected: true };
            try {
                const info = await inspectFile(
                    file,
                    signal,
                    (n) =>
                        (status.textContent = progress =
                            "Checking " + file.name + " · " + formatBytes(n)),
                );
                signal.throwIfAborted();
                Object.assign(item, source(info), {
                    kind: info.kind === "photo" ? "image" : "video",
                    ...dateFields(info),
                });
                inputs.set(item.id, { file, parts: info.parts });
                const prior = items.find(
                    (i) =>
                        queued(i) && !i.slot && i.id === item.id && !i.selected,
                );
                if (prior) {
                    prior.selected = true;
                    prior.localName = file.name;
                    prior.composite = info.composite;
                    if (!hasDate(prior)) Object.assign(prior, dateFields(info));
                    prior.error = "";
                    continue;
                }
                await check(item);
                item.already = item.state === "verified";
            } catch (error) {
                item.state = "failed";
                item.error = item.id
                    ? "Could not check the library. Reconnect and retry."
                    : error.message;
            }
            signal.throwIfAborted();
            items.push(item);
        }
        loading = picker.disabled = false;
        await update();
    }
    picker.onchange = () => {
        const files = [...picker.files];
        picker.value = "";
        select(files).catch(() => {
            if (alive()) {
                loading = picker.disabled = false;
                draw();
            }
        });
    };
    function schedule() {
        if (!alive()) return;
        while (active.size < 2) {
            const item = items.find(
                (i) => i.state === "queued" && !active.has(i.id),
            );
            if (!item) break;
            const controller = new AbortController();
            const signal = AbortSignal.any([controller.signal, run.signal]);
            active.set(item.id, controller);
            controller.finished = execute(item, signal)
                .catch((error) => {
                    if (
                        !alive() ||
                        item.state === "cancelling" ||
                        terminal(item.state)
                    )
                        return;
                    item.state = signal.aborted ? "paused" : "failed";
                    item.error = signal.aborted ? "" : error.message;
                })
                .finally(() => {
                    active.delete(item.id);
                    update();
                    schedule();
                });
        }
    }
    async function execute(item, signal) {
        const input = inputs.get(item.id);
        const path = "uploads/" + item.operationId;
        let job;
        try {
            job = await request(path);
        } catch (error) {
            if (error.status !== 404 || !input || item.recovered) throw error;
            signal.throwIfAborted();
            job = await request("uploads", admission(item));
        }
        const guarded = (...args) => {
            signal.throwIfAborted();
            return request(...args);
        };
        if (
            !job.slot &&
            !job.compare &&
            job.state !== "done" &&
            !hasDate(job) &&
            hasDate(item)
        ) {
            job = await guarded(path + "/date", dateFields(item));
        }
        if (hasDate(job)) Object.assign(item, dateFields(job));
        const verificationEpoch = epoch;
        const startedComparison =
            job.state === "comparing" && job.offset < job.size;
        const parent = await transfer(
            guarded,
            job,
            input,
            signal,
            async (progress) => {
                signal.throwIfAborted();
                item.state =
                    progress.cleaning || progress.state === "done"
                        ? "verifying"
                        : progress.state;
                item.error = progress.reason ?? "";
                item.progress =
                    progress.offset ??
                    Math.min(
                        progress.size,
                        (progress.next - 1) * progress.partSize,
                    );
                await update();
            },
        );
        signal.throwIfAborted();
        if (item.slot) {
            item.state = "done";
            changed();
            return;
        }
        item.state = "previews";
        draw();
        if (input && !item.compare) {
            for (const slot of item.missingSlots ?? [320, 1280]) {
                signal.throwIfAborted();
                try {
                    await renderSlot(
                        guarded,
                        item,
                        input,
                        parent,
                        slot,
                        signal,
                        async (slot, id) => {
                            item.slots ??= {};
                            if (item.slots[slot]?.id !== id)
                                item.slots[slot] = {
                                    id,
                                    operationId: crypto.randomUUID(),
                                };
                            await persist();
                            return item.slots[slot].operationId;
                        },
                    );
                } catch (error) {
                    item.previewError = error.message;
                }
            }
        }
        signal.throwIfAborted();
        await check(item);
        if (
            startedComparison &&
            item.state === "compare" &&
            verificationEpoch === epoch
        ) {
            const proof = await review(guarded, item, signal, parent);
            if (proof.checked && verificationEpoch === epoch) {
                reviews.set(item, proof);
                item.state = "verified";
            }
        }
        for (const other of current().filter(
            (other) => other !== item && other.id === item.id && !queued(other),
        ))
            await check(other);
        signal.throwIfAborted();
        changed();
    }
    async function queue(list, compare = false) {
        cleanup = checking = false;
        invalidate();
        const inQueue = new Set(items.filter(queued).map((item) => item.id));
        for (const item of list) {
            if (!queued(item) && inQueue.has(item.id)) continue;
            inQueue.add(item.id);
            if (!queued(item)) {
                item.operationId = crypto.randomUUID();
                item.slots = {};
                item.compare = compare;
            }
            item.error = item.previewError = "";
            item.state = "queued";
        }
        await update();
        schedule();
    }
    async function cancel(item) {
        const task = active.get(item.id);
        item.state = "cancelling";
        task?.abort();
        await task?.finished;
        if (!alive()) return;
        try {
            const path = "uploads/" + item.operationId;
            let job = await request(path + "/cancel", {});
            while (
                alive() &&
                (job.cleaning ||
                    ["assembling", "verifying"].includes(job.state))
            )
                job = await request(path + "/advance", {});
            if (!alive()) return;
            item.state = job.state;
            if (job.state === "done" && !item.slot && item.composite)
                await check(item);
            else if (!terminal(job.state)) item.state = "paused";
        } catch (error) {
            if (error.status === 404 && !active.has(item.id))
                item.state = "cancelled";
            else {
                item.state = "paused";
                item.error = "Cancellation unconfirmed. Check again.";
            }
        }
        await update();
    }
    async function verify() {
        cleanup = true;
        const fresh = new Map(reviews);
        invalidate();
        checking = true;
        draw();
        const attempt = epoch;
        for (const item of current().filter(
            (item) => item.state === "verified",
        )) {
            try {
                const result =
                    fresh.get(item) ??
                    (await review(request, item, run.signal));
                if (!alive() || epoch !== attempt) return;
                item.state = result.state;
                item.error = "";
                item.revision = result.media?.revision;
                item.catalogDate = catalogDate(result.media);
                item.removed = result.removed;
                if (result.media)
                    item.missingSlots = [320, 1280].filter(
                        (slot) =>
                            result.media.thumbnails[slot]?.status !== "ready",
                    );
                if (result.checked) reviews.set(item, result);
            } catch {
                if (!alive() || epoch !== attempt) return;
                item.error =
                    "Could not verify original access. Keep the local file and retry.";
            }
            draw();
        }
        if (alive() && attempt === epoch) {
            checking = false;
            await update();
        }
    }
    async function restore(item) {
        try {
            await request(
                "media/" + item.id,
                {
                    operationId: crypto.randomUUID(),
                    revision: item.revision,
                    patch: { cloudTrashed: false },
                },
                "PATCH",
            );
            await check(item);
            changed();
        } catch {
            item.error = "Could not restore. Recheck the current item.";
        }
        await update();
    }
    async function viewFile(item) {
        const signal = run.signal;
        try {
            const { media } = await request("media/" + item.id);
            if (signal.aborted) return;
            if (media?.id !== item.id || media.cloudTrashed) throw Error();
            item.error = "";
            item.catalogDate = catalogDate(media);
            draw();
            openViewer(media);
        } catch {
            if (signal.aborted) return;
            item.error =
                "Can’t open this gallery item. Keep the local file and check the connection and Trash.";
            invalidate();
        }
    }
    function enterDate(node, item) {
        add(
            node,
            "p",
            "No usable date was found. Enter the local date and time to back up this file.",
        );
        const label = add(node, "label", "Date and time ");
        const input = add(label, "input", "");
        input.type = "datetime-local";
        input.step = "1";
        input.required = true;
        input.value = item.draftDate ?? "";
        input.oninput = () => {
            item.draftDate = input.value;
            input.setCustomValidity("");
        };
        button(node, "Use this date", () => {
            const fields = manualDate(input.value);
            if (!fields) {
                input.setCustomValidity("Enter a valid date and time.");
                input.reportValidity();
                return;
            }
            Object.assign(item, fields);
            delete item.draftDate;
            update();
        });
    }
    function row(item, selectable, duplicate) {
        const node = add(el("list"), "article", "");
        const proof = cleanup && reviews.get(item);
        if (proof && !proof.thumbnail)
            add(node, "p", "No preview · Compare the original manually.");
        if (proof?.thumbnail) {
            const img = add(node, "img", "");
            img.alt = "Preview";
            img.onerror = () => {
                if (reviews.get(item) !== proof) return;
                proof.thumbnail = undefined;
                proof.confirmed = false;
                draw();
            };
            img.src = proof.thumbnail;
        }
        const name = item.localName ?? item.name;
        add(node, "strong", name);
        add(
            node,
            "small",
            [
                formatBytes(item.size),
                item.catalogDate || hasDate(item)
                    ? describeDate(item.catalogDate ?? item)
                    : "",
            ]
                .filter(Boolean)
                .join(" · "),
        );
        if (duplicate) {
            add(node, "b", "Same file as another upload in this list");
            return;
        }
        const undated = needsDate(item);
        if (undated) {
            enterDate(node, item);
            if (!queued(item)) return;
        }
        if (selectable) {
            const label = add(node, "label", "");
            const box = add(label, "input", "");
            box.type = "checkbox";
            box.checked = item.include !== false;
            box.setAttribute("aria-label", "Include " + name);
            box.onchange = () => {
                item.include = box.checked;
                draw();
            };
            label.append(" Include in backup");
        } else
            add(
                node,
                "b",
                item.state === "verified" && item.already
                    ? "Already backed up"
                    : item.state === "failed" && !item.operationId
                      ? "Couldn’t check this file. Upload hasn’t started."
                      : (descriptions[item.state] ?? item.state),
            );
        if (item.progress && queued(item))
            add(
                node,
                "small",
                formatBytes(item.progress) + " of " + formatBytes(item.size),
            );
        if (item.error || item.previewError)
            add(node, "p", item.error || item.previewError);
        if (item.state === "verified")
            button(node, "View in gallery", () => viewFile(item));
        if (
            ["busy", "failed", "unavailable"].includes(item.state) &&
            !queued(item) &&
            item.id
        )
            button(node, "Retry check", async () => {
                try {
                    await check(item);
                    item.already = item.state === "verified";
                } catch {
                    item.error = "Reconnect and retry the library check.";
                }
                await update();
            });
        if (item.state === "compare")
            button(
                node,
                "Verify with additional S3 reads (charges apply)",
                () => queue([item], true),
            );
        if (item.state === "trash") {
            button(node, "Inspect original", async () => {
                try {
                    const result = await request("media-urls", {
                        ids: [item.id],
                        variant: "original",
                    });
                    window.location.assign(mediaUrl(result.urls[item.id]));
                } catch {
                    item.error = "Cannot open the original.";
                    draw();
                }
            });
            button(node, "Restore from Trash", () => restore(item));
        }
        if (
            item.state === "verified" &&
            item.missingSlots?.length &&
            inputs.has(item.id)
        ) {
            if (!item.previewError)
                add(
                    node,
                    "p",
                    "Preview unavailable. Keep the original for comparison.",
                );
            button(node, "Retry previews", () => queue([item]));
        }
        if (item.state === "cancelling") return;
        if (queued(item)) {
            if (!inputs.has(item.id) && !active.has(item.id))
                add(
                    node,
                    "p",
                    "Choose the same file again if Resume asks for it.",
                );
            if (active.has(item.id) || item.state === "queued")
                button(node, "Pause", () => {
                    active.get(item.id)?.abort();
                    item.state = "paused";
                    update();
                });
            else if (!undated)
                button(
                    node,
                    item.state === "failed" ? "Retry upload" : "Resume",
                    () => queue([item], item.compare),
                );
            button(node, "Cancel upload", () => cancel(item));
        }
        if (proof) {
            add(
                node,
                "p",
                "Access checked " +
                    new Date(proof.checked).toLocaleTimeString() +
                    " · " +
                    proof.media.name,
            );
            const link = add(node, "a", "Inspect original");
            link.href = proof.url;
            link.target = "_blank";
            link.rel = "noopener noreferrer";
            if (
                proof.thumbnail &&
                !item.missingSlots?.length &&
                !item.previewError
            )
                button(
                    node,
                    proof.confirmed
                        ? "Undo confirmation"
                        : "I compared all original parts",
                    () => {
                        proof.confirmed = !proof.confirmed;
                        draw();
                    },
                );
        }
    }
    el("history").ontoggle = () => {
        if (alive()) draw();
    };
    function previous(past, showRecent) {
        const history = el("history"),
            container = el("past");
        history.hidden = !past.length;
        container.replaceChildren();
        if (!past.length || (!history.open && !showRecent)) return;
        const seen = new Set();
        const recent = past
            .slice()
            .reverse()
            .filter((item) => {
                if (item.state !== "verified" || seen.has(item.id))
                    return false;
                seen.add(item.id);
                return true;
            })
            .slice(0, 5);
        if (showRecent && recent.length)
            add(el("list"), "h3", "Recent backups");
        add(
            container,
            "p",
            "Past activity can’t tell you what’s still on your device. Choose files again before cleanup.",
        );
        for (const item of history.open ? past.slice().reverse() : recent) {
            const node = add(
                showRecent && recent.includes(item) ? el("list") : container,
                "article",
                "",
            );
            add(node, "strong", item.localName ?? item.name);
            if (item.state === "verified") {
                add(node, "p", "Previously backed up");
                if (item.error) add(node, "p", item.error);
                button(node, "View in gallery", () => viewFile(item));
            } else
                add(
                    node,
                    "p",
                    item.state === "cancelled"
                        ? "Cancelled"
                        : "Backup unconfirmed",
                );
        }
        button(container, "Clear previous activity", () => {
            items = items.filter((item) => item.selected || queued(item));
            update();
        });
    }
    function draw() {
        if (!alive()) return;
        const list = el("list"),
            actions = el("actions"),
            selected = current(),
            jobs = items.filter(queued);
        const inQueue = new Set(jobs.map((item) => item.id));
        const ready = new Set(
            selected.filter(
                (item) =>
                    item.state === "missing" &&
                    !needsDate(item) &&
                    !inQueue.has(item.id),
            ),
        );
        const included = [...ready].filter((item) => item.include !== false);
        const done = selected.filter((item) => item.state === "verified");
        const focus = document.activeElement;
        const focusIndex = [...dialog.querySelectorAll("button,input")].indexOf(
            focus,
        );
        const running = jobs.some(
            (item) => !["paused", "failed"].includes(item.state),
        );
        el("choose").disabled = picker.disabled || running || checking;
        el("choose").classList.toggle("primary", !ready.size);
        const submit = el("submit");
        submit.disabled = loading || checking || !included.length;
        submit.onclick = () => queue(included);
        el("cost").textContent = included.length
            ? total(included) +
              " selected. AWS storage, requests and transfers may cost extra. Choose file sizes at your discretion."
            : "";
        status.textContent = loading
            ? progress || "Checking files…"
            : running
              ? "Backing up files. Keep this window open."
              : ready.size
                ? included.length
                    ? "Ready to back up. Choosing new files replaces this selection."
                    : "Unchecked files will be skipped. Select one to back it up."
                : [...selected, ...jobs].some(needsDate)
                  ? "Enter the missing dates below to continue."
                  : jobs.length
                    ? "Backup paused or interrupted. Resume or retry below."
                    : !selected.length
                      ? "Choose photos and videos to check for existing backups."
                      : done.length === selected.length
                        ? "All selected files are backed up."
                        : done.length +
                          " of " +
                          selected.length +
                          " backed up. Check the details below.";
        list.replaceChildren();
        actions.replaceChildren();
        if (done.length && !loading && !running) {
            if (!cleanup) {
                button(actions, "Free up space", verify);
                add(actions, "small", "Optional guide for manual removal");
            } else {
                add(actions, "p", guidance);
                add(
                    actions,
                    "p",
                    "Remove only confirmed matches yourself. Deleting in iCloud Photos or Google Photos can remove synced copies everywhere. Google Photos offers Delete from device for local removal. Avoid bulk deletion.",
                );
                add(
                    actions,
                    "small",
                    "Choose files again afterward. File sizes may differ from space reclaimed.",
                );
                if (checking)
                    add(
                        actions,
                        "p",
                        "Checking that backups can still be opened…",
                    );
                else if (done.some((item) => !reviews.has(item))) {
                    add(
                        actions,
                        "p",
                        "Keep files without a current check. Check again before removing anything.",
                    );
                    button(actions, "Check backups again", verify);
                }
                const confirmed = done.filter(
                    (item) => reviews.get(item)?.confirmed,
                );
                const photos = confirmed.filter(
                    (item) => item.kind === "image",
                ).length;
                add(
                    actions,
                    "p",
                    "Manually confirmed · " +
                        photos +
                        " photos · " +
                        (confirmed.length - photos) +
                        " videos · " +
                        total(confirmed),
                );
                button(actions, "Close cleanup guide", () => {
                    cleanup = false;
                    invalidate();
                });
            }
        }
        for (const item of [
            ...selected,
            ...jobs.filter((item) => !item.selected),
        ])
            row(
                item,
                selected.length > 1 && ready.has(item),
                item.state === "missing" && inQueue.has(item.id),
            );
        if (loading || checking)
            for (const control of list.querySelectorAll("button,input"))
                control.disabled = true;
        previous(
            items.filter((item) => !item.selected && !queued(item)),
            !selected.length && !jobs.length && !loading,
        );
        if (focusIndex >= 0 && !focus.isConnected) {
            const replacement =
                dialog.querySelectorAll("button,input")[focusIndex];
            if (
                replacement?.textContent === focus.textContent &&
                replacement.getAttribute("aria-label") ===
                    focus.getAttribute("aria-label")
            )
                replacement.focus({ preventScroll: true });
        }
    }
    return {
        open,
        busy: () => dialog.open || pending > 0 || active.size > 0 || loading,
        invalidate,
        reconcile,
    };
}
