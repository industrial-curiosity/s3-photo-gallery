import { get, range, transaction, updateLocal } from "./storage.mjs";

export const manifestLimit = 640;
export const undoLimit = 2 * manifestLimit;
const byteLimit = 1024 * 1024;
const encoder = new TextEncoder();
const bytes = (value) => encoder.encode(JSON.stringify(value)).length;

export function manifests(changes, { catalogId, generation }) {
    const parts = [];
    let part, size;
    for (const { item, patch } of changes) {
        const op = {
            id: item.id,
            revision: item.revision,
            operationId: crypto.randomUUID(),
            patch: structuredClone(patch),
        };
        const length = bytes(op);
        if (
            !part ||
            part.items.length === manifestLimit ||
            size + length + 1 > byteLimit
        ) {
            part = {
                catalogId,
                generation,
                batchId: crypto.randomUUID(),
                items: [],
                offset: 0,
            };
            // Reserve the widest valid offset before fixing a boundary.
            size = bytes({ ...part, offset: manifestLimit - 1 });
            parts.push(part);
        }
        size += length + Number(part.items.length > 0);
        if (size > byteLimit)
            throw Error("One edit exceeds the request size limit.");
        part.items.push(op);
    }
    return parts;
}

export function delivery(config, namespace, signal, mutate, cacheSaved) {
    const key = namespace + "action:v1";
    const scope = (id) => key + ":" + id + ":";
    const completion = (token) => key + ":complete:" + token;
    const { persist } = config;
    let memory, parts, outcomes;
    const read = () => (persist ? get(key) : memory);
    const matches = (a, b) => a?.id === b.id && a.processed === b.processed;
    async function admit(changes, { token, unchanged = [] }) {
        const batches = manifests(changes, config);
        const action = {
            id: crypto.randomUUID(),
            token,
            part: 0,
            offset: 0,
            count: batches.length,
            total: changes.length + unchanged.length,
            processed: unchanged.length,
            unchanged: unchanged.length,
            saved: 0,
            failed: 0,
            rejected: 0,
            unattempted: 0,
        };
        if (persist) {
            const admitted = await updateLocal(
                key,
                signal,
                (current, store) => {
                    if (current) return false;
                    const prefix = scope(action.id);
                    batches.forEach((batch, index) =>
                        store.put(batch, prefix + "part:" + index),
                    );
                    store.put(unchanged, prefix + "unchanged");
                    store.put(action, key);
                    return true;
                },
            );
            if (!admitted) throw Error("Resume the previous action first.");
        } else {
            if (memory) throw Error("Resume the previous action first.");
            memory = action;
            parts = batches;
            outcomes = [];
        }
        return action;
    }
    async function checkpoint(action, next, results) {
        const done = next.part === action.count;
        if (!persist) {
            outcomes.push(...results);
            memory = done ? undefined : next;
            return true;
        }
        return updateLocal(key, signal, (current, store) => {
            if (!matches(current, action)) return false;
            const prefix = scope(action.id);
            store.put(
                results,
                prefix + "result:" + String(action.processed).padStart(12, "0"),
            );
            if (done) {
                store.delete(key);
                store.delete(range(prefix + "part:"));
                store.put(next, completion(action.token));
            } else store.put(next, key);
            return true;
        });
    }
    async function finish(token) {
        if (!persist || !token) return;
        const summary = await get(completion(token));
        if (!summary) return;
        const prefix = scope(summary.id);
        const results = await transaction("local", (store) =>
            store.getAll(range(prefix + "result:")),
        );
        const unchanged = await get(prefix + "unchanged");
        signal.throwIfAborted();
        if (!unchanged) return;
        return { summary, results: results.flat(), unchanged };
    }
    async function acknowledge({ id, token }) {
        if (persist)
            await updateLocal(completion(token), signal, (current, store) => {
                if (current?.id !== id) return;
                store.delete(scope(id) + "unchanged");
                store.delete(range(scope(id)));
                store.delete(completion(token));
            });
    }
    async function run(action, progress, unchanged) {
        const prefix = scope(action.id);
        let batch, index;
        progress(action.processed, action);
        while (action.part < action.count) {
            signal.throwIfAborted();
            if (index !== action.part) {
                index = action.part;
                batch = persist
                    ? await get(prefix + "part:" + index)
                    : parts[index];
                if (!batch) break;
            }
            const next = { ...action };
            let results = [];
            try {
                const response = await mutate("batches", {
                    ...batch,
                    offset: action.offset,
                });
                signal.throwIfAborted();
                const end = response.offset ?? batch.items.length;
                if (
                    end <= action.offset ||
                    end > batch.items.length ||
                    response.results.length !== end - action.offset
                )
                    throw Error(
                        "Unexpected save response. Reconnect to resume.",
                    );
                results = response.results.map((result, i) => {
                    const { id, operationId } = batch.items[action.offset + i];
                    if (
                        (result.id ?? result.media?.id) !== id ||
                        (!result.error && result.media?.id !== id)
                    )
                        throw Error(
                            "Unexpected save result. Reconnect to resume.",
                        );
                    return {
                        id,
                        operationId,
                        media: result.media,
                        revision: result.revision,
                        error: result.error,
                    };
                });
                next.processed += results.length;
                for (const result of results) {
                    if (result.error) next.failed++;
                    else next.saved++;
                }
                next.offset = response.offset ?? 0;
                if (response.offset === null) next.part++;
            } catch (error) {
                if (![400, 409].includes(error.status)) throw error;
                next.rejected = batch.items.length - action.offset;
                next.unattempted =
                    action.total - action.processed - next.rejected;
                next.part = action.count;
                next.reason = error.message;
            }
            signal.throwIfAborted();
            progress(next.processed, next);
            if (!(await checkpoint(action, next, results))) {
                const latest = await read();
                if (latest?.id !== action.id) break;
                action = latest;
            } else action = next;
        }
        const result = persist
            ? await finish(action.token)
            : { summary: action, results: outcomes, unchanged };
        if (result) {
            result.saved = result.results
                .filter((row) => !row.error)
                .map((row) => row.media);
            await cacheSaved(result.saved);
        }
        return result;
    }
    return { admit, run, read, finish, acknowledge };
}
