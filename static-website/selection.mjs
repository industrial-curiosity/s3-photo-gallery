import { manifestLimit } from "./actions.mjs";

export class Selection extends Set {
    token = crypto.randomUUID();
    capture(ids, start) {
        const anchor = this.anchor ?? start;
        this.clear();
        this.anchor = anchor;
        this.frozen = new Set(ids);
        for (const id of this.frozen) this.add(id);
    }
    ordered() {
        return this.frozen
            ? [...this.frozen].filter((id) => this.has(id))
            : [...this];
    }
    pick(order, id, extend, start) {
        const from = extend ? order.indexOf(this.rangeStart) : -1;
        if (from >= 0) {
            const to = order.indexOf(id);
            const range = order.slice(
                Math.min(from, to),
                Math.max(from, to) + 1,
            );
            return this.toggle(range, true, start);
        }
        const on = extend || !this.has(id);
        const error = this.toggle([id], on, start);
        if (!error && on) this.rangeStart = id;
        return error;
    }
    toggle(ids, on, start) {
        if (on) {
            if (this.frozen && ids.some((id) => !this.frozen.has(id)))
                return "Clear selection and select all again to include new matches.";
            if (
                !this.frozen &&
                this.size + ids.filter((id) => !this.has(id)).length >
                    manifestLimit
            )
                return "Select up to 640 items manually or use Select all matching items.";
            this.anchor ??= start;
            for (const id of ids) this.add(id);
        } else {
            for (const id of ids) this.delete(id);
            if (!this.has(this.rangeStart)) this.rangeStart = undefined;
            if (!this.size) this.clear();
        }
    }
    reconcile(matches) {
        for (const id of this.frozen ?? this) {
            if (matches.has(id)) continue;
            this.delete(id);
            this.frozen?.delete(id);
        }
        if (!this.has(this.rangeStart)) this.rangeStart = undefined;
        if (!this.size) this.clear();
    }
    clear() {
        super.clear();
        this.frozen = this.anchor = this.rangeStart = undefined;
        this.token = crypto.randomUUID();
    }
    snapshot(namespace) {
        return {
            namespace,
            token: this.token,
            anchor: this.anchor,
            ids: [...(this.frozen ?? this)],
            excluded:
                this.frozen && [...this.frozen].filter((id) => !this.has(id)),
        };
    }
    restore(saved, namespace) {
        if (
            !saved ||
            saved.namespace !== namespace ||
            !Array.isArray(saved.ids) ||
            !saved.ids.every((id) => typeof id === "string")
        )
            return;
        if (Array.isArray(saved.excluded)) {
            this.capture(saved.ids, saved.anchor);
            for (const id of saved.excluded) this.delete(id);
        } else this.toggle(saved.ids, true, saved.anchor);
        if (this.size) this.token = saved.token;
    }
}
