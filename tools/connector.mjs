import { randomBytes, createHash } from "node:crypto";
import { writeFileSync } from "node:fs";
export function createConnector() {
    const id = randomBytes(8).toString("hex");
    const secret = randomBytes(32).toString("base64url");
    const file = "connector-" + id + ".key";
    writeFileSync(file, id + "." + secret, { flag: "wx", mode: 0o600 });
    console.error("Private connector saved to", file);
    return { [id]: createHash("sha256").update(secret).digest("hex") };
}
