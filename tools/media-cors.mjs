import { spawnSync } from "node:child_process";
import { isDeepStrictEqual } from "node:util";
import { deploymentAccount } from "./connection.mjs";

export async function configureMediaCors(stack, config, ask) {
    const owner = deploymentAccount(config);
    const { bucket, origins } = config.api;
    if (
        !Array.isArray(origins) ||
        !origins.length ||
        origins.some(
            (o) =>
                typeof o !== "string" ||
                !o.startsWith("https://") ||
                o.includes("*") ||
                new URL(o).origin !== o,
        )
    )
        throw Error("Require exact HTTPS origins");

    const readHeaders = ["Range"];
    const readResponses = [
        "Accept-Ranges",
        "Content-Length",
        "Content-Range",
        "ETag",
    ];
    const putHeaders = ["Content-Type", "x-amz-checksum-sha256"];
    const putResponses = ["ETag", "x-amz-checksum-sha256", "x-amz-version-id"];
    const rule = {
        ID: stack,
        AllowedOrigins: [...new Set(origins)],
        AllowedMethods: ["GET", "HEAD"],
        AllowedHeaders: [...readHeaders],
        ExposeHeaders: [...readResponses],
    };

    if (config.api.uploads === true) {
        readResponses.push("x-amz-version-id");
        rule.AllowedMethods.push("PUT");
        rule.AllowedHeaders.push(...putHeaders);
        rule.ExposeHeaders = [...new Set([...readResponses, ...putResponses])];
    }

    function request(operation, ...args) {
        const result = spawnSync(
            "aws",
            [
                "s3api",
                operation,
                "--bucket",
                bucket,
                "--region",
                config.region,
                "--expected-bucket-owner",
                owner,
                "--output",
                "json",
                "--no-cli-pager",
                ...args,
            ],
            { encoding: "utf8" },
        );
        if (result.error) throw result.error;
        if (result.status === 0) return result.stdout;
        if (
            operation === "get-bucket-cors" &&
            result.stderr.includes("(NoSuchCORSConfiguration)")
        )
            return null;
        throw Error(
            operation + " failed for " + bucket + ". " + result.stderr.trim(),
        );
    }

    function readRules() {
        const response = request("get-bucket-cors");
        if (response === null) return [];
        const { CORSRules } = JSON.parse(response);
        if (!Array.isArray(CORSRules)) throw Error("Invalid S3 CORS response");
        return CORSRules;
    }

    // S3 uses the first matching rule and replaces the entire list on PUT.
    const current = readRules();
    const existing = current.find((r) => r.ID === stack);
    const covered = rule.AllowedOrigins.every((origin) =>
        rule.AllowedMethods.every((method) => {
            const first = current.find(
                (r) =>
                    r.AllowedMethods.includes(method) &&
                    r.AllowedOrigins.some((pattern) =>
                        matchesOrigin(pattern, origin),
                    ),
            );
            const headers = method === "PUT" ? putHeaders : readHeaders;
            const responses = method === "PUT" ? putResponses : readResponses;
            return (
                first?.AllowedOrigins.includes(origin) &&
                headers.every((header) =>
                    first.AllowedHeaders?.some(
                        (h) =>
                            h.toLowerCase() === header.toLowerCase() ||
                            h === "*",
                    ),
                ) &&
                responses.every((h) =>
                    first.ExposeHeaders?.some(
                        (v) => v.toLowerCase() === h.toLowerCase(),
                    ),
                )
            );
        }),
    );
    if (covered && (!existing || isDeepStrictEqual(existing, rule))) {
        console.log("Verified media bucket CORS for", bucket);
        return;
    }
    const rules = [rule, ...current.filter((r) => r.ID !== stack)];

    console.log("Media bucket", bucket, "in", config.region, "account", owner);
    if (existing) console.log("Rule to replace", JSON.stringify(existing));
    console.log("Proposed first rule", JSON.stringify(rule, null, 2));
    console.log(
        "This applies to the whole bucket. Other rules will be retained, but this rule takes priority for matching requests.",
    );
    const answer = await ask("Apply this S3 CORS change? [y/N] ", "n");
    if (!/^y(es)?$/i.test(answer)) {
        console.warn(
            config.api.uploads
                ? "Media bucket unchanged. Phone backup transfers may be unavailable. Check PUT, checksum and response headers manually or rerun deploy:api."
                : "Media bucket unchanged. Previews and originals may be unavailable. Rerun deploy:api or configure CORS manually.",
        );
        return;
    }
    if (!isDeepStrictEqual(current, readRules()))
        throw Error("CORS changed during approval. No update sent.");
    request(
        "put-bucket-cors",
        "--cors-configuration",
        JSON.stringify({ CORSRules: rules }),
    );
    if (!isDeepStrictEqual(readRules(), rules))
        throw Error("S3 CORS readback did not match the requested rules.");
    console.log("Verified media bucket CORS for", bucket);
}

function matchesOrigin(pattern, origin) {
    const [prefix, suffix] = pattern.split("*");
    if (suffix === undefined) return pattern === origin;
    return (
        origin.length >= prefix.length + suffix.length &&
        origin.startsWith(prefix) &&
        origin.endsWith(suffix)
    );
}
