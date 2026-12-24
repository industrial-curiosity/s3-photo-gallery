import { spawnSync } from "node:child_process";
import { randomUUID } from "node:crypto";
import { readFileSync, renameSync, writeFileSync } from "node:fs";
import { deploymentAccount } from "./connection.mjs";

function request(region, service, operation, ...args) {
    const result = spawnSync(
        "aws",
        [
            service,
            operation,
            ...args,
            "--region",
            region,
            "--output",
            "json",
            "--no-cli-pager",
        ],
        { encoding: "utf8" },
    );
    if (result.error) throw result.error;
    if (result.status === 0) return JSON.parse(result.stdout.trim() || "{}");
    if (
        operation === "describe-stacks" &&
        /\(ValidationError\).*does not exist/.test(result.stderr)
    )
        return null;
    // A competing setup can win the conditional create. Always re-read its identity.
    if (
        operation === "put-item" &&
        result.stderr.includes("(ConditionalCheckFailedException)")
    )
        return null;
    throw Error(
        operation +
            " failed. Check AWS permissions and the selected destination. " +
            result.stderr.trim(),
    );
}

function stackOutputs(config, name) {
    const result = request(
        config.region,
        "cloudformation",
        "describe-stacks",
        "--stack-name",
        name,
    );
    if (!result) return null;
    const stack = result.Stacks?.[0];
    if (
        stack?.StackName !== name ||
        stack.StackId.split(":")[4] !== deploymentAccount(config) ||
        ![
            "CREATE_COMPLETE",
            "UPDATE_COMPLETE",
            "UPDATE_ROLLBACK_COMPLETE",
        ].includes(stack.StackStatus)
    )
        throw Error(
            "Inspect the owner and status of " +
                name +
                " before retrying setup.",
        );
    return Object.fromEntries(
        (stack.Outputs ?? []).map((o) => [o.OutputKey, o.OutputValue]),
    );
}

function storageBinding(config, name, deploy) {
    const { api } = config;
    const storage = "S3PhotoGalleryStorage-" + name;
    const pending = api.bucket === undefined && api.table === undefined;
    const existing = stackOutputs(config, "S3PhotoGalleryStack-" + name);
    if (existing && (pending || existing.CatalogId !== api.catalogId))
        throw Error(
            "API stack name already in use. Check the original configuration.",
        );
    let outputs = stackOutputs(config, storage);
    if (!outputs && pending) {
        deploy(storage);
        outputs = stackOutputs(config, storage);
    }
    if (
        !outputs?.Bucket ||
        !outputs.Table ||
        outputs.CatalogId !== api.catalogId ||
        outputs.LibraryRoot !== api.prefix + "/" + api.library + "/" ||
        api.generation !== "1" ||
        (!pending &&
            (outputs.Bucket !== api.bucket || outputs.Table !== api.table))
    )
        throw Error(
            "Storage stack binding mismatch. Inspect the original storage and configuration.",
        );
    return { ...api, bucket: outputs.Bucket, table: outputs.Table };
}

function checkTable(table, account, region, name) {
    const index = table?.GlobalSecondaryIndexes?.find(
        (i) => i.IndexName === "Browse",
    );
    const matches = (schema, hash, range) =>
        schema?.length === 2 &&
        schema.some((k) => k.KeyType === "HASH" && k.AttributeName === hash) &&
        schema.some((k) => k.KeyType === "RANGE" && k.AttributeName === range);
    if (
        table?.TableStatus !== "ACTIVE" ||
        index?.IndexStatus !== "ACTIVE" ||
        !table.TableArn?.endsWith(
            ":dynamodb:" + region + ":" + account + ":table/" + name,
        ) ||
        index.Projection?.ProjectionType !== "KEYS_ONLY" ||
        !matches(table.KeySchema, "PK", "SK") ||
        !matches(index.KeySchema, "browsePK", "browseSK") ||
        !["PK", "SK", "browsePK", "browseSK"].every((name) =>
            table.AttributeDefinitions?.some(
                (a) => a.AttributeName === name && a.AttributeType === "S",
            ),
        )
    )
        throw Error(
            "Expected an active v2 table and Browse index in the configured account. Check readiness and retry.",
        );
}

function checkCatalog(region, account, api, initialize) {
    const db = (operation, ...args) =>
        request(
            region,
            "dynamodb",
            operation,
            "--table-name",
            api.table,
            ...args,
        );
    checkTable(db("describe-table").Table, account, region, api.table);
    const key = { PK: { S: "LIBRARY#" + api.library }, SK: { S: "CONTROL" } };
    const read = () =>
        db("get-item", "--consistent-read", "--key", JSON.stringify(key)).Item;
    let control = read();
    if (!control && initialize) {
        const seed = {
            ...key,
            catalogId: { S: api.catalogId },
            generation: { N: "1" },
            sequence: { N: "0" },
            schemaVersion: { N: "2" },
            state: { S: "ready" },
        };
        db(
            "put-item",
            "--item",
            JSON.stringify(seed),
            "--condition-expression",
            "attribute_not_exists(PK)",
        );
        control = read();
    }
    if (
        control?.catalogId?.S !== api.catalogId ||
        control?.generation?.N !== api.generation ||
        control?.schemaVersion?.N !== "2" ||
        control?.state?.S !== "ready" ||
        !/^\d+$/.test(control?.sequence?.N)
    )
        throw Error(
            "CONTROL missing, not ready or bound to another catalog. Review the existing library before retrying.",
        );
}

export function prepareLibrary(name, config, file, original, deploy) {
    const { region } = config;
    const account = deploymentAccount(config);
    if (request(region, "sts", "get-caller-identity").Account !== account)
        throw Error(
            "Wrong AWS account. Use the profile for the configured deployment.",
        );
    const initialize =
        config.storage === true && config.api.bucket === undefined;
    const api =
        config.storage === true
            ? storageBinding(config, name, deploy)
            : config.api;
    request(
        region,
        "s3api",
        "head-bucket",
        "--bucket",
        api.bucket,
        "--expected-bucket-owner",
        account,
    );
    checkCatalog(region, account, api, initialize);
    if (initialize) {
        if (readFileSync(file, "utf8") !== original)
            throw Error(
                "Configuration changed during setup. Review and rerun deploy:api.",
            );
        config.api = api;
        const tmp = file + "." + randomUUID();
        writeFileSync(tmp, JSON.stringify({ [name]: config }, null, 4) + "\n", {
            flag: "wx",
            mode: 0o600,
        });
        renameSync(tmp, file);
    }
}
