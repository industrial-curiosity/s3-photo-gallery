import { execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import { existsSync, readFileSync } from "node:fs";
import { dirname, resolve } from "node:path";

export function deploymentAccount(config) {
    if (existsSync(".env")) process.loadEnvFile(".env");
    const account = config.account.replace(
        /{{([^}]+)}}/g,
        (_, key) => process.env[key] ?? "",
    );
    if (!/^\d{12}$/.test(account))
        throw Error(
            "Set AWS_ACCOUNT_NO in .env to the 12-digit deployment account.",
        );
    return account;
}

function endpointFor(stack, config) {
    const account = deploymentAccount(config);
    let result;
    try {
        result = execFileSync(
            "aws",
            [
                "cloudformation",
                "describe-stacks",
                "--stack-name",
                stack,
                "--region",
                config.region,
                "--query",
                "Stacks[0].{id:StackId,outputs:Outputs}",
                "--output",
                "json",
                "--no-cli-pager",
            ],
            { encoding: "utf8", stdio: ["ignore", "pipe", "inherit"] },
        );
    } catch (error) {
        throw Error(
            error.code === "ENOENT"
                ? "Install the AWS CLI to retrieve the endpoint."
                : "Could not read " +
                      stack +
                      " in " +
                      config.region +
                      ". Check your AWS profile and cloudformation:DescribeStacks permission.",
            { cause: error },
        );
    }
    const { id, outputs } = JSON.parse(result);
    if (id.split(":")[4] !== account)
        throw Error(
            "Wrong AWS account. Use the profile for the configured deployment.",
        );
    const endpoint = outputs?.find(
        (o) => o.OutputKey === "Endpoint",
    )?.OutputValue;
    if (
        !endpoint ||
        !endpoint.startsWith("https://") ||
        new URL(endpoint).origin !== endpoint
    )
        throw Error(
            "Missing or invalid Endpoint output on " +
                stack +
                ". Check that the API deployment completed.",
        );
    return endpoint;
}

function findKey(file, verifiers, explicit) {
    const expected = [];
    for (const [id, digest] of Object.entries(verifiers)) {
        if (!/^[a-f0-9]{16}$/.test(id)) continue;
        const name = "connector-" + id + ".key";
        expected.push(name);
        const paths = explicit
            ? [resolve(explicit)]
            : [resolve(name), resolve(dirname(file), name)];
        for (const path of new Set(paths)) {
            if (!existsSync(path)) continue;
            const key = readFileSync(path, "utf8").trim();
            const [prefix, secret] = key.split(".");
            if (
                prefix === id &&
                /^[a-f0-9]{16}\.[A-Za-z0-9_-]{43}$/.test(key) &&
                createHash("sha256").update(secret).digest("hex") === digest
            )
                return { path, key };
        }
    }
    throw Error(
        "No matching private key. Expected " +
            expected.join(" or ") +
            ". If moved, pass its path after the configuration filename. A lost secret cannot be reconstructed. Follow Key rotation in docs/operations.md.",
    );
}

export async function connection(stack, config, file, keyPath, ask) {
    const endpoint = endpointFor(stack, config);
    console.log("\nConnect a library at", config.api.origins.join(" or "));
    console.log("Display name:", config.api.library);
    console.log("API endpoint:", endpoint);
    const { path, key } = findKey(file, config.api.verifiers, keyPath);
    console.log("Connector key: paste the complete contents of", path);
    if (
        process.platform === "darwin" &&
        process.stdin.isTTY &&
        process.stdout.isTTY
    ) {
        const answer = await ask(
            "Paste the endpoint first. Copy the private key to the clipboard now? [y/N] ",
        );
        if (/^y(es)?$/i.test(answer)) {
            try {
                execFileSync("/usr/bin/pbcopy", [], {
                    input: key,
                    stdio: ["pipe", "ignore", "ignore"],
                });
            } catch {
                throw Error(
                    "Clipboard unavailable. Copy the key file contents manually.",
                );
            }
            console.log("Paste into Connector key, then clear your clipboard.");
        }
    }
    console.log("Choose Open library. Your photos should appear.");
}
