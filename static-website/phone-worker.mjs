import { inspect, FileReadError } from "./phone/hash.mjs";

self.onmessage = async ({ data: { file, range } }) => {
    try {
        const progress = (bytes) => self.postMessage({ bytes });
        const result = await inspect(file, progress, range);
        self.postMessage({ result });
    } catch (error) {
        // Provider errors can include a private filename or path.
        const name = (error.cause ?? error).name;
        const failure = ["SecurityError", "NotAllowedError"].includes(name)
            ? "permission"
            : error instanceof FileReadError ||
                ["NotReadableError", "NotFoundError"].includes(name)
              ? "read"
              : "processing";
        self.postMessage({ failure });
    }
};
