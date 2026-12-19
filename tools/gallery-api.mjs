import { createInterface } from "node:readline";
import { readFileSync, writeFileSync, existsSync } from "node:fs";
import { resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { execFileSync } from "node:child_process";
import { configureMediaCors } from "./media-cors.mjs";
import { connection } from "./connection.mjs";
import { createConnector } from "./connector.mjs";

process.chdir(fileURLToPath(new URL("../", import.meta.url)));
const [mode, filename, ...extra] = process.argv.slice(2);
const defaultFile = "gallery.local.json";
let reader, lines;
async function ask(message, fallback) {
    if (!reader) {
        reader = createInterface({
            input: process.stdin,
            output: process.stdout,
        });
        lines = reader[Symbol.asyncIterator]();
    }
    process.stdout.write(message);
    const answer = await lines.next();
    if (answer.done && fallback !== undefined) return fallback;
    if (answer.done) throw Error("Input ended before setup was complete.");
    return answer.value.trim();
}
function checkName(name) {
    if (
        !/^[a-zA-Z0-9-]{1,100}$/.test(name) ||
        /^(prod-us|cert-.*)$/i.test(name)
    )
        throw Error(
            "Use a distinct API stack name with letters, digits and hyphens. Publisher and certificate names are reserved.",
        );
}
function parse(text) {
    try {
        return JSON.parse(text);
    } catch {
        throw Error(
            "Invalid JSON. Copy the complete configuration, including its outer braces.",
        );
    }
}
async function discover() {
    const file = filename || defaultFile;
    if (existsSync(file))
        throw Error(
            file +
                " already exists. Reuse it with deploy:api or choose a new output path.",
        );
    const name =
        (await ask("New API stack name, unique per library [family]: ")) ||
        "family";
    checkName(name);
    const region = await ask("AWS region shown in photo-copy Storage setup: ");
    if (!/^[a-z]{2}(-[a-z]+)+-\d+$/.test(region))
        throw Error("Enter a region such as us-east-1.");
    let text = "";
    do {
        text += await ask(
            text
                ? ""
                : "Paste Full API configuration (JSON) from photo-copy and press Enter:\n",
        );
        if (!text.startsWith("{"))
            throw Error("Expected photo-copy JSON beginning with {");
    } while (
        !text.endsWith("}") ||
        text.split("{").length !== text.split("}").length
    );
    const { api } = parse(text);
    const fields = [
        "bucket",
        "table",
        "prefix",
        "library",
        "catalogId",
        "generation",
    ];
    if (
        !api ||
        fields.some(
            (k) =>
                typeof api[k] !== "string" || !api[k] || api[k].includes("{{"),
        ) ||
        !/^\d+$/.test(api.generation) ||
        !Array.isArray(api.origins) ||
        !api.origins.length ||
        api.origins.some(
            (o) =>
                typeof o !== "string" ||
                !o.startsWith("https://") ||
                o.includes("*") ||
                new URL(o).origin !== o,
        )
    )
        throw Error(
            "Copy settings from a connected v2 catalog with a valid HTTPS origin.",
        );
    if (Object.keys(api.verifiers ?? {}).length)
        throw Error(
            "Use a fresh photo-copy export. Use npm run key for rotation.",
        );
    const binding = Object.fromEntries(fields.map((k) => [k, api[k]]));
    const config = {
        [name]: {
            account: "{{AWS_ACCOUNT_NO}}",
            region,
            api: {
                ...binding,
                origins: api.origins,
                verifiers: createConnector(),
            },
        },
    };
    writeFileSync(file, JSON.stringify(config, null, 4) + "\n", {
        flag: "wx",
        mode: 0o600,
    });
    console.log(
        "Created",
        file,
        "for",
        api.library,
        "at",
        api.origins.join(", "),
    );
    console.log(
        "Keep the private key safe. Next run npm run deploy:api --",
        JSON.stringify(file),
    );
}
async function existing() {
    const deploying = mode === "deploy";
    if (deploying && !filename && !process.stdin.isTTY)
        throw Error(
            "Supply a file with npm run deploy:api -- gallery.local.json",
        );
    const file = resolve(
        filename ||
            (!deploying && defaultFile) ||
            (await ask(
                "Existing API deployment configuration [gallery.local.json]: ",
            )) ||
            defaultFile,
    );
    reader?.close();
    reader = undefined;
    const entries = Object.entries(parse(readFileSync(file, "utf8")));
    const [name, config] = entries[0] ?? [];
    if (
        entries.length !== 1 ||
        !config?.api ||
        config.site ||
        config.domainName
    )
        throw Error("Choose a file with exactly one API-only stack.");
    checkName(name);
    const stack = "S3PhotoGalleryStack-" + name;
    if (deploying) {
        const options = {
            stdio: "inherit",
            env: { ...process.env, GALLERY_CONFIG: file },
        };
        console.log("Preparing", stack, "from", file);
        execFileSync(
            process.execPath,
            [process.env.npm_execpath, "run", "build"],
            options,
        );
        const cdk = resolve("node_modules/aws-cdk/bin/cdk");
        execFileSync(
            process.execPath,
            [cdk, "diff", stack, "--method", "template"],
            options,
        );
        execFileSync(
            process.execPath,
            [cdk, "deploy", stack, "--require-approval", "any-change"],
            options,
        );
        try {
            await configureMediaCors(stack, config, ask);
        } catch (error) {
            throw Error(
                "API stack deployed, but media bucket CORS failed. Fix the error and rerun deploy:api. " +
                    error.message,
                { cause: error },
            );
        }
        console.log("API deployment completed.");
    }
    try {
        await connection(stack, config, file, extra[0], ask);
    } catch (error) {
        console.error(
            "Connection details unavailable. Retry without deploying with npm run connect:api --",
            JSON.stringify(filename || defaultFile),
        );
        throw error;
    }
}
try {
    if (["-h", "--help"].includes(filename)) {
        console.log(
            "Usage: npm run discover:api-config -- [FILE]\n       npm run deploy:api -- [FILE]\n       npm run connect:api -- [FILE] [KEY_FILE]\n\nCreate a new configuration, deploy it, or retrieve connection details without deploying. Deployment asks before changing media bucket CORS. FILE defaults to gallery.local.json. KEY_FILE is the path of a moved private key.\n\nOptions:\n  -h, --help    Show this help.",
        );
    } else if (extra.length > (mode === "connect" ? 1 : 0))
        throw Error("Supply only one configuration file path.");
    else if (mode === "discover") await discover();
    else if (mode === "deploy" || mode === "connect") await existing();
    else throw Error("Use npm run discover:api-config or npm run deploy:api.");
} catch (error) {
    console.error("Gallery API:", error.message, "Use --help for usage.");
    process.exitCode = 1;
} finally {
    reader?.close();
}
