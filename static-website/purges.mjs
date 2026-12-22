import { manifestLimit } from "./actions.mjs";
import { range, transaction, updateLocal } from "./storage.mjs";
import { formatBytes } from "./usage.mjs";

export const purgeCapability = "permanent-trash-deletion";
export const deleteLabel = "Delete permanently";
const route = "purges";
const unfinished = ({ state }) =>
    ["queued", "pending", "blocked"].includes(state);
const byteLimit = 1024 * 1024;
const encoder = new TextEncoder();
const bytes = (value) => encoder.encode(JSON.stringify(value)).length;

export function freezeTrash(config, records, selected, measurement) {
    const { catalogId, generation, label } = config;
    const targets = selected
        ? [...new Set(selected)].map((id) => records.get(id))
        : [...records.values()].filter((item) => item.cloudTrashed);
    if (
        !targets.length ||
        targets.some((item) => !item?.cloudTrashed || !item.revision)
    )
        throw Error("Trash changed. Check your selection and try again.");
    let originals = 0n,
        variants = 0n,
        unknown = 0;
    const parts = [];
    let part, size;
    for (const item of targets) {
        if (item.size == null) unknown++;
        else originals += BigInt(item.size);
        variants += BigInt(
            Object.values(item.thumbnails ?? {}).filter(
                (v) => v?.status === "ready",
            ).length,
        );
        const target = { id: item.id, revision: item.revision };
        const length = bytes(target);
        if (
            !part ||
            part.items.length === manifestLimit ||
            size + length + 1 > byteLimit
        ) {
            part = {
                catalogId,
                generation,
                id: crypto.randomUUID(),
                items: [],
            };
            parts.push(part);
            size = bytes(part);
        }
        size += length + Number(part.items.length > 0);
        if (size > byteLimit) throw Error("Deletion request too large.");
        part.items.push(target);
    }
    const count = BigInt(measurement?.count ?? 0);
    const thumbnails = count
        ? (variants * BigInt(measurement.bytes)) / count
        : 0n;
    const scope = selected
        ? targets.length === 1
            ? "“" + (targets[0].title || targets[0].name || targets[0].id) + "”"
            : "the selected items"
        : "all of Trash, including items hidden by filters and other pages";
    const message = [
        "Delete " + scope + " from “" + label + "” across all albums?",
        targets.length +
            (targets.length === 1 ? " item" : " items") +
            " · Estimated current size " +
            formatBytes(originals + thumbnails) +
            ".",
        formatBytes(originals) + " in known originals.",
        unknown ? unknown + " unknown original sizes excluded." : "",
        count
            ? "Ready thumbnails estimated from the library average."
            : "Unknown thumbnail sizes excluded.",
        "Older versions are excluded from the estimate. All versions will be deleted. This cannot be undone.",
    ]
        .filter(Boolean)
        .join(" ");
    return { parts, message };
}

export function purges(
    config,
    namespace,
    signal,
    request,
    journal = deviceJournal(namespace, signal),
) {
    const identity = {
        catalogId: config.catalogId,
        generation: config.generation,
    };
    const receipts = new Map();
    let running = false;
    const online = () => {
        signal.throwIfAborted();
        if (!navigator.onLine) throw Error("Reconnect to continue deletion.");
    };
    async function send(path, body) {
        online();
        const data = await request(path, body);
        signal.throwIfAborted();
        return data;
    }
    async function pages(path, first, field) {
        const rows = [...first[field]];
        let page = first;
        while (page.cursor) {
            page = await send(
                path + "?cursor=" + encodeURIComponent(page.cursor),
            );
            rows.push(...page[field]);
        }
        return rows;
    }
    async function advance(id, part, report) {
        const path = route + "/" + encodeURIComponent(id);
        let attempted = false;
        let stalled = 0;
        let response = part ? await send(route, part) : await send(path);
        for (;;) {
            const items = await pages(path, response, "items");
            const previous = receipts.get(id);
            receipts.set(id, items);
            const changed = items.some(
                (row, i) => row.state !== previous?.[i]?.state,
            );
            const verified = items.some(
                (row, i) =>
                    row.state === "completed" &&
                    previous?.[i]?.state !== "completed",
            );
            const removed = items.some(
                (row, i) =>
                    ["pending", "completed", "blocked"].includes(row.state) &&
                    row.state !== previous?.[i]?.state,
            );
            report(receipts, removed, verified);
            if (response.done) return true;
            if (
                !items.some((row) =>
                    ["queued", "pending"].includes(row.state),
                ) &&
                attempted
            )
                return false;
            if (changed) stalled = 0;
            if (!changed && attempted) {
                // A busy lock or a persistent storage failure must not starve
                // later manifests. Keep this one available for manual retry.
                if (
                    ++stalled >= 2 ||
                    items.some((row) => row.state === "pending" && row.reason)
                )
                    return false;
                await new Promise((resolve) => setTimeout(resolve, 1000));
            }
            attempted = true;
            response = await send(path + "/continue", identity);
        }
    }
    async function run(report, plan) {
        online();
        if (running) throw Error("Deletion already in progress.");
        running = true;
        try {
            if (plan) {
                await journal.start(plan.parts);
                receipts.clear();
            }
            const local = await journal.read();
            const known = new Set(local.map((part) => part.id));
            for (const part of local) {
                if (!receipts.has(part.id))
                    receipts.set(
                        part.id,
                        part.results ??
                            part.items.map(({ id }) => ({
                                id,
                                state: "queued",
                            })),
                    );
            }
            if (local.length) report(receipts, false, false);
            for (const part of local) {
                if (part.results) continue;
                if (await advance(part.id, part, report))
                    await journal.finish(part.id, receipts.get(part.id));
            }
            if (!plan) {
                const ids = new Set(
                    await pages(route, await send(route), "ids"),
                );
                // Another device may have finished a previously blocked purge
                // and removed it from discovery since the last attempt.
                for (const [id, items] of receipts)
                    if (items.some(unfinished)) ids.add(id);
                for (const id of ids)
                    if (!known.has(id)) await advance(id, null, report);
            }
            return [...receipts.values()].some((items) =>
                items.some(unfinished),
            );
        } finally {
            running = false;
        }
    }
    return { run };
}

function deviceJournal(namespace, signal) {
    const key = namespace + "purge:";
    return {
        start(parts) {
            return updateLocal(key, signal, (old, store) => {
                if (old?.pending.length)
                    throw Error("Resume the previous deletion first.");
                const ids = parts.map((part) => part.id);
                store.put({ ids, pending: ids }, key);
                for (const part of parts) store.put(part, key + part.id);
            });
        },
        async read() {
            const entries = await transaction("local", (store) =>
                store.getAll(range(key)),
            );
            const [header, ...parts] = entries;
            if (!header) return [];
            const { ids } = header;
            const byId = new Map(parts.map((part) => [part.id, part]));
            return ids.map((id) => {
                const part = byId.get(id);
                if (!part)
                    throw Error(
                        "Incomplete deletion journal. Reconnect to recover submitted work.",
                    );
                return part;
            });
        },
        finish(id, results) {
            return updateLocal(key, signal, (header, store) => {
                if (!header?.pending.includes(id)) return;
                const pending = header.pending.filter((value) => value !== id);
                if (!pending.length) {
                    store.delete(range(key));
                    return;
                }
                // Preserve earlier outcomes across reloads without resending their targets.
                store.put({ id, results }, key + id);
                store.put({ ...header, pending }, key);
            });
        },
    };
}
