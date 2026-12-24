import { readFileSync } from "node:fs";
import { pathToFileURL } from "node:url";
import { DynamoDBClient } from "@aws-sdk/client-dynamodb";
import { S3Client } from "@aws-sdk/client-s3";
import { createHandler } from "../handlers/gallery/index.mjs";
import { prepareLibrary } from "./library-setup.mjs";

// This operator-only path uses the deployment profile. It never signs a part,
// initiates an upload, or restores a revoked connector's access.
export async function recover(request, operationId) {
    if (!operationId) {
        let cursor;
        const pending = [];
        do {
            const page = await request("uploads", undefined, cursor);
            pending.push(
                ...page.jobs.map(({ operationId, state, slot }) => ({
                    operationId,
                    state,
                    slot,
                })),
            );
            cursor = page.cursor;
        } while (cursor);
        return pending;
    }
    if (!/^[a-f0-9-]{36}$/.test(operationId))
        throw Error("Check the operation ID.");
    const path = "uploads/" + operationId;
    let job = await request(path);
    for (let step = 0; step < 5; step++) {
        if (
            ["cancelled", "done", "conflict"].includes(job.state) &&
            !job.cleaning
        )
            break;
        const claimed = ["assembling", "verifying"].includes(job.state);
        job = await request(
            path + (claimed || job.cleaning ? "/advance" : "/cancel"),
            {},
        );
    }
    return { operationId, state: job.state, cleaning: job.cleaning };
}
async function main() {
    const [file, keyId, operationId, ...extra] = process.argv.slice(2);
    if (!file || !/^[0-9a-f]{16}$/.test(keyId) || extra.length)
        throw Error(
            "Provide the configuration file, public key ID and optional operation ID.",
        );
    const text = readFileSync(file, "utf8");
    const entries = Object.entries(JSON.parse(text));
    if (entries.length !== 1) throw Error("Choose one owner configuration.");
    const [[name, config]] = entries;
    const { api, region } = config;
    if (!api?.bucket || !api.table)
        throw Error("Choose an initialized library.");
    prepareLibrary(name, config, file, text, () => {
        throw Error("Recovery cannot provision storage.");
    });
    const db = new DynamoDBClient({ region });
    const s3 = new S3Client({ region });
    const handler = createHandler(
        {
            UPLOADS: "true",
            LIBRARY: api.library,
            PREFIX: api.prefix,
            CATALOG_ID: api.catalogId,
            GENERATION: api.generation,
            TABLE: api.table,
            BUCKET: api.bucket,
        },
        (command) => db.send(command),
        undefined,
        undefined,
        undefined,
        (command, options) => s3.send(command, options),
    );
    const result = await recover(async (path, body, cursor) => {
        const response = await handler({
            rawPath: "/v2/" + path,
            queryStringParameters: cursor ? { cursor } : {},
            requestContext: {
                http: { method: body ? "POST" : "GET" },
                authorizer: { lambda: { keyId } },
            },
            body:
                body &&
                JSON.stringify({
                    catalogId: api.catalogId,
                    generation: api.generation,
                }),
        });
        const output = JSON.parse(response.body);
        if (response.statusCode !== 200) throw Error(output.error);
        return output;
    }, operationId);
    console.log(JSON.stringify(result, null, 2));
}
if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href)
    main().catch(() => {
        console.error(
            "Recovery incomplete. Check the account, library, operation ID and permissions, then list jobs again.",
        );
        process.exitCode = 1;
    });
