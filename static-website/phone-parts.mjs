const MiB = 1024 * 1024;
const maxParts = 10_000;

// Both the local hash pass and the API must use exactly these boundaries.
export function partSize(size) {
    return size < 100 * MiB
        ? size
        : Math.max(16 * MiB, Math.ceil(size / maxParts));
}
