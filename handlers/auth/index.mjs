import { createHash, timingSafeEqual } from "node:crypto";

export async function handler(event) {
    const token = /^Bearer ([a-f0-9]{16})\.([A-Za-z0-9_-]{43})$/.exec(
        event.headers?.authorization ?? "",
    );
    if (!token) return { isAuthorized: false };
    const verifier = JSON.parse(process.env.VERIFIERS)[token[1]];
    const actual = createHash("sha256").update(token[2]).digest();
    const valid = timingSafeEqual(
        actual,
        Buffer.from(verifier ?? "0".repeat(64), "hex"),
    );
    if (!verifier || !valid) return { isAuthorized: false };
    return { isAuthorized: true, context: { keyId: token[1] } };
}
