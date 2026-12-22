import { client } from "./library.mjs";

const collection = "libraries";
export const connectors = () =>
    JSON.parse(localStorage.getItem(collection) || "[]");

export function connectionEndpoint(value, pin) {
    const url = URL.canParse(value) && new URL(value);
    if (
        !url ||
        url.protocol !== "https:" ||
        url.username ||
        url.password ||
        url.search ||
        url.hash
    )
        throw Error(
            "Enter an HTTPS endpoint without credentials, query or fragment.",
        );
    const endpoint = url.href.replace(/\/+$/, "");
    if (pin && pin.endpoint !== endpoint)
        throw Error("Add a separate connection for another endpoint.");
    return endpoint;
}

export function verifyConnector(value, key, signal, pin) {
    const endpoint = connectionEndpoint(value, pin);
    if (!key) throw Error("Enter a connector key.");
    return client(
        endpoint,
        key,
        signal,
        pin,
    )("library").catch((error) => {
        // An API error body may echo the supplied credentials.
        if (error.status && ![401, 403].includes(error.status))
            throw Error("Could not verify the connector key. Try again.");
        throw error;
    });
}

export function sameCredential(pin, saved) {
    return Boolean(
        saved &&
        saved.id === pin.id &&
        saved.endpoint === pin.endpoint &&
        saved.catalogId === pin.catalogId &&
        saved.generation === pin.generation &&
        saved.plaintext === pin.plaintext &&
        JSON.stringify(saved.encrypted) === JSON.stringify(pin.encrypted),
    );
}

// All connectors share one localStorage record. Serialize only the final
// read-modify-write so verification and user prompts never hold the lock.
export function updateConnectors(change) {
    const write = async () => {
        const list = connectors();
        const result = change(list);
        localStorage.setItem(collection, JSON.stringify(list));
        return result;
    };
    const locks = globalThis.navigator?.locks;
    return locks ? locks.request("gallery.libraries", write) : write();
}

export function saveConnector(pin, config, signal) {
    return updateConnectors((list) => {
        signal.throwIfAborted();
        if (!pin) {
            list.push(config);
            return config;
        }
        const index = list.findIndex((c) => c.id === pin.id);
        const saved = list[index];
        if (!sameCredential(pin, saved))
            throw Error("Connection changed. Select the library again.");
        // A reset changes only local protection. The live session uses
        // the capabilities returned when verifying the supplied key.
        const next = { ...saved };
        const resetting = pin.encrypted && config.encrypted;
        if (!resetting) next.capabilities = config.capabilities;
        if (config.encrypted) next.encrypted = config.encrypted;
        if (config.plaintext) next.plaintext = config.plaintext;
        list.splice(index, 1);
        list.push(next);
        return next;
    });
}
