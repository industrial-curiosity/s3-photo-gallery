// Every selected pair gets a direct link so hiding one member cannot split the rest.
export function linked(links, ids) {
    return (
        ids.length >= 2 &&
        ids.every((id) => {
            const peers = links.get(id);
            return (
                peers && ids.every((other) => id === other || peers.has(other))
            );
        })
    );
}

export function linkChanges(links, ids, remove) {
    return ids.map((id) => {
        const peers = new Set(links.get(id));
        for (const other of ids) {
            if (other === id) continue;
            if (remove) peers.delete(other);
            else peers.add(other);
        }
        return { id, peers };
    });
}

// Merge only visible links, using the smallest key for a stable group label.
export function duplicateGroups(rows, links) {
    const keys = new Map(
        rows.map((row) => [row.id, row.payloadHash || "item:" + row.id]),
    );
    const parent = new Map();
    function root(key) {
        while (parent.has(key)) {
            const next = parent.get(key);
            if (parent.has(next)) parent.set(key, parent.get(next));
            key = next;
        }
        return key;
    }
    for (const [id, peers] of links) {
        if (!keys.has(id)) continue;
        for (const other of peers) {
            if (!keys.has(other)) continue;
            const a = root(keys.get(id)),
                b = root(keys.get(other));
            if (a !== b) parent.set(a > b ? a : b, a > b ? b : a);
        }
    }
    const merged = new Set([...parent.keys()].map(root));
    const counts = new Map();
    for (const [id, key] of keys) {
        const group = root(key);
        keys.set(id, group);
        counts.set(group, (counts.get(group) || 0) + 1);
    }
    const labels = new Map();
    for (const [id, key] of keys) {
        if (counts.get(key) < 2) continue;
        const prefix = merged.has(key) ? "Linked " : "Group ";
        labels.set(id, prefix + key.replace(/^item:/, "").slice(0, 10));
    }
    return {
        keys,
        labels,
        count: [...counts.values()].filter((n) => n > 1).length,
    };
}
