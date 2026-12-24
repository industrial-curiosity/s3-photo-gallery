import { execFileSync } from "node:child_process";
import {
    mkdtempSync,
    writeFileSync,
    readFileSync,
    readdirSync,
    rmSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import assert from "node:assert/strict";
const packaged = await import("../.gallery-build/api/index.js");
assert.equal(typeof packaged.default.handler, "function");
assert(
    readFileSync(".gallery-build/api/index.js", "utf8").includes(
        "download-original",
    ),
);
const dir = mkdtempSync(join(tmpdir(), "gallery-stacks-"));
const config = join(dir, "test.json");
const api = {
    bucket: "gallery-test",
    prefix: "photo-copy",
    table: "catalog",
    library: "personal",
    catalogId: "test",
    generation: "1",
    verifiers: { ["0".repeat(16)]: "1".repeat(64) },
};
const keySchema = (hash, range) => [
    { AttributeName: hash, KeyType: "HASH" },
    { AttributeName: range, KeyType: "RANGE" },
];
const proxy = packaged.default.createHandler(
    {
        TABLE: api.table,
        BUCKET: api.bucket,
        LIBRARY: api.library,
        PREFIX: api.prefix,
        CATALOG_ID: api.catalogId,
        GENERATION: api.generation,
    },
    async ({ input }) => {
        if (input.Key) {
            assert.equal(input.Key.SK.S, "CONTROL");
            return {
                Item: {
                    catalogId: { S: api.catalogId },
                    generation: { N: "1" },
                    sequence: { N: "4" },
                    schemaVersion: { N: "2" },
                    state: { S: "ready" },
                },
            };
        }
        if (input.KeyConditionExpression) return { Items: [] };
        return {
            Table: {
                TableStatus: "ACTIVE",
                KeySchema: keySchema("PK", "SK"),
                AttributeDefinitions: ["PK", "SK", "browsePK", "browseSK"].map(
                    (AttributeName) => ({ AttributeName, AttributeType: "S" }),
                ),
                GlobalSecondaryIndexes: [
                    {
                        IndexName: "Browse",
                        IndexStatus: "ACTIVE",
                        Projection: { ProjectionType: "KEYS_ONLY" },
                        KeySchema: keySchema("browsePK", "browseSK"),
                    },
                ],
            },
        };
    },
);
const recovery = await proxy({
    rawPath: "/v2/purges",
    requestContext: {
        http: { method: "GET" },
    },
});
assert.equal(recovery.statusCode, 200);
assert.deepEqual(JSON.parse(recovery.body).ids, []);
try {
    const account = "000000000000";
    const stacks = {
        site: { site: {} },
        api: { api: { ...api, origins: ["https://photos.example.org"] } },
        combined: { site: {}, api },
        enabled: {
            api: {
                ...api,
                uploads: true,
                origins: ["https://photos.example.org"],
            },
        },
        fresh: {
            account,
            region: "us-east-1",
            storage: true,
            api: {
                ...api,
                uploads: true,
                origins: ["https://photos.example.org"],
            },
        },
    };
    const publisher = JSON.parse(
        readFileSync("lib/stacks.json", "utf8").replaceAll(
            "{{AWS_ACCOUNT_NO}}",
            account,
        ),
    );
    writeFileSync(config, JSON.stringify(stacks));
    execFileSync(
        "npx",
        ["cdk", "synth", "--no-lookups", "--quiet", "--output", dir + "/out"],
        { env: { ...process.env, GALLERY_CONFIG: config }, stdio: "inherit" },
    );
    writeFileSync(config, JSON.stringify(publisher));
    const lookup =
        "hosted-zone:account=" +
        account +
        ":domainName=industrialcuriosity.com:privateZone=false:region=us-east-1";
    execFileSync(
        process.execPath,
        ["--import", "tsx", "bin/s3-photo-gallery.ts"],
        {
            env: {
                ...process.env,
                GALLERY_CONFIG: config,
                CDK_OUTDIR: join(dir, "publisher"),
                CDK_CONTEXT_JSON: JSON.stringify({
                    [lookup]: {
                        Id: "/hostedzone/ZMOCK",
                        Name: "industrialcuriosity.com.",
                    },
                }),
            },
            stdio: "inherit",
        },
    );
    const manifest = JSON.parse(
        readFileSync(join(dir, "publisher", "manifest.json")),
    );
    assert.deepEqual(manifest.missing ?? [], []);
    function templateFor(name) {
        return JSON.parse(
            readFileSync(
                join(
                    dir,
                    "publisher",
                    "S3PhotoGalleryStack-" + name + ".template.json",
                ),
            ),
        );
    }
    const cert = templateFor("Cert-prod-us");
    const site = templateFor("prod-us");
    function stagedWebsiteFiles(resource) {
        assert.equal(resource.Properties.Prune, false);
        const keys = resource.Properties.SourceObjectKeys;
        assert.equal(keys.length, 1);
        return join(dir, "publisher", "asset." + keys[0].replace(/\.zip$/, ""));
    }
    const deployments = Object.entries(site.Resources).filter(
        ([, resource]) => resource.Type === "Custom::CDKBucketDeployment",
    );
    assert.equal(deployments.length, 2);
    const [assetsId, assets] = deployments.find(([id]) =>
        id.startsWith("Assets"),
    );
    const [, release] = deployments.find(([id]) => id.startsWith("Release"));
    assert(release.DependsOn.includes(assetsId));
    function verifyRetention(template) {
        const resources = Object.entries(template.Resources);
        const byType = (type) => resources.find(([, r]) => r.Type === type);
        const [captureId, capture] = byType("Custom::GalleryPreviousRelease");
        const [, cleanup] = byType("Custom::GalleryRetainReleases");
        const [entryId, deployment] = resources.find(
            ([id, r]) =>
                id.startsWith("Release") &&
                r.Type === "Custom::CDKBucketDeployment",
        );
        assert(deployment.DependsOn.includes(captureId));
        assert(cleanup.DependsOn.includes(entryId));
        assert.equal(capture.Properties.Tag, tag);
        assert.equal(cleanup.Properties.Tag, tag);
        assert.deepEqual(cleanup.Properties.Previous, {
            "Fn::GetAtt": [captureId, "Previous"],
        });
        const [bucketId, bucket] = byType("AWS::S3::Bucket");
        assert(!bucket.Properties.LifecycleConfiguration);
        const [, fn] = resources.find(
            ([, r]) => r.Properties?.Environment?.Variables?.WEBSITE_BUCKET,
        );
        assert.deepEqual(fn.Properties.Environment.Variables.WEBSITE_BUCKET, {
            Ref: bucketId,
        });
        const policy = resources.find(
            ([id, r]) =>
                id.startsWith("WebsiteReleases") &&
                r.Type === "AWS::IAM::Policy",
        )[1];
        const statements = policy.Properties.PolicyDocument.Statement;
        assert.deepEqual(statements.map((s) => s.Action).sort(), [
            "s3:DeleteObject",
            "s3:GetObject",
            "s3:ListBucket",
        ]);
        const statement = (action) =>
            statements.find((s) => s.Action === action);
        const arn = { "Fn::GetAtt": [bucketId, "Arn"] };
        assert.deepEqual(statement("s3:ListBucket").Resource, arn);
        assert.deepEqual(
            statement("s3:ListBucket").Condition.StringEquals["s3:prefix"],
            ["release.json", "v/", "sw-"],
        );
        const key = (path) => ({ "Fn::Join": ["", [arn, "/" + path]] });
        assert.deepEqual(
            statement("s3:GetObject").Resource,
            key("release.json"),
        );
        assert.deepEqual(
            new Set(statement("s3:DeleteObject").Resource),
            new Set([key("v/*/*"), key("sw-*.js")]),
        );
    }
    const staged = stagedWebsiteFiles(assets);
    const entry = stagedWebsiteFiles(release);
    assert.deepEqual(readdirSync(entry).sort(), [
        "app.webmanifest",
        "icon-192.png",
        "icon-512.png",
        "icon.svg",
        "index.html",
        "release.json",
        "sw.js",
    ]);
    const { tag } = JSON.parse(readFileSync(join(entry, "release.json")));
    for (const file of ["app.webmanifest", "icon-192.png", "icon-512.png", "icon.svg"])
        assert.deepEqual(readFileSync(join(entry, file)), readFileSync(join(staged, "v", tag, file)));
    verifyRetention(site);
    const worker = "sw-" + tag + ".js";
    assert.deepEqual(readdirSync(staged).sort(), [worker, "v"]);
    assert.deepEqual(readdirSync(join(staged, "v")), [tag]);
    assert.deepEqual(
        readFileSync(join(staged, worker)),
        readFileSync(join(entry, "sw.js")),
    );
    assert.deepEqual(
        readFileSync(join(staged, "v", tag, "index.html")),
        readFileSync(join(entry, "index.html")),
    );
    console.log(
        "Single release staged",
        tag,
        readdirSync(join(staged, "v", tag)).length,
        "versioned files plus worker",
    );
    const properties = (template, type) =>
        Object.values(template.Resources)
            .filter((resource) => resource.Type === type)
            .map((r) => r.Properties);
    const domain = "photos.industrialcuriosity.com";
    assert.deepEqual(
        properties(cert, "AWS::CertificateManager::Certificate").map(
            (p) => p.DomainName,
        ),
        [domain],
    );
    assert.deepEqual(
        properties(site, "AWS::Route53::RecordSet").map((p) => p.Name),
        [domain + "."],
    );
    assert.deepEqual(
        properties(site, "AWS::CloudFront::Distribution")[0].DistributionConfig
            .Aliases,
        [domain],
    );
    assert.equal(properties(site, "AWS::ApiGatewayV2::Api").length, 0);
    assert.equal(site.Outputs.SiteOrigin.Value, "https://" + domain);
    console.log("Publisher certificate, DNS and website passed");
    const freshStorage = "S3PhotoGalleryStorage-fresh.template.json";
    assert.deepEqual(
        readdirSync(dir + "/out").filter(
            (file) =>
                file.startsWith("S3PhotoGalleryStorage-") &&
                file.endsWith(".template.json"),
        ),
        [freshStorage],
    );
    const storage = JSON.parse(readFileSync(join(dir, "out", freshStorage)));
    const retained = Object.values(storage.Resources).filter(
        (r) => r.Type !== "AWS::CDK::Metadata",
    );
    assert.equal(retained.length, 2);
    for (const resource of retained) {
        assert.equal(resource.DeletionPolicy, "Retain");
        assert.equal(resource.UpdateReplacePolicy, "Retain");
    }
    const [bucket] = properties(storage, "AWS::S3::Bucket");
    assert.equal(bucket.BucketName, undefined);
    assert.equal(bucket.VersioningConfiguration.Status, "Enabled");
    assert.equal(
        bucket.BucketEncryption.ServerSideEncryptionConfiguration[0]
            .ServerSideEncryptionByDefault.SSEAlgorithm,
        "AES256",
    );
    assert.deepEqual(bucket.PublicAccessBlockConfiguration, {
        BlockPublicAcls: true,
        BlockPublicPolicy: true,
        IgnorePublicAcls: true,
        RestrictPublicBuckets: true,
    });
    assert.deepEqual(
        bucket.LifecycleConfiguration.Rules,
        ["media/", "thumbnails/v1/"].map((path) => ({
            Prefix: "photo-copy/personal/" + path,
            Status: "Enabled",
            AbortIncompleteMultipartUpload: { DaysAfterInitiation: 7 },
        })),
    );
    const [table] = properties(storage, "AWS::DynamoDB::GlobalTable");
    assert.equal(table.TableName, undefined);
    assert.equal(table.BillingMode, "PAY_PER_REQUEST");
    assert.deepEqual(
        table.Replicas.map((r) => [r.Region, r.DeletionProtectionEnabled]),
        [["us-east-1", true]],
    );
    assert.deepEqual(table.KeySchema, keySchema("PK", "SK"));
    assert.deepEqual(
        table.GlobalSecondaryIndexes.map((i) => [
            i.IndexName,
            i.KeySchema,
            i.Projection,
        ]),
        [
            [
                "Browse",
                keySchema("browsePK", "browseSK"),
                { ProjectionType: "KEYS_ONLY" },
            ],
        ],
    );
    assert.equal(storage.Outputs.CatalogId.Value, api.catalogId);
    assert.equal(storage.Outputs.LibraryRoot.Value, "photo-copy/personal/");
    for (const [name, options] of Object.entries(stacks)) {
        const file = "S3PhotoGalleryStack-" + name + ".template.json";
        const template = JSON.parse(readFileSync(dir + "/out/" + file));
        const types = Object.values(template.Resources).map((r) => r.Type);
        assert.equal(types.includes("AWS::ApiGatewayV2::Api"), !!options.api);
        assert.equal(
            types.includes("AWS::CloudFront::Distribution"),
            !!options.site,
        );
        assert(!types.includes("AWS::DynamoDB::Table"));
        assert(!types.includes("AWS::DynamoDB::GlobalTable"));
        if (!options.site) assert(!types.includes("AWS::S3::Bucket"));
        if (options.site) verifyRetention(template);
        else assert(!JSON.stringify(template).includes("WebsiteRelease"));
        if (options.api) {
            const routes = Object.values(template.Resources).filter(
                (r) => r.Type === "AWS::ApiGatewayV2::Route",
            );
            assert(
                routes.length &&
                    routes.every(
                        (r) => r.Properties.AuthorizationType === "CUSTOM",
                    ),
            );
            const json = JSON.stringify(template);
            const resources = Object.values(template.Resources);
            const cors = resources.find(
                (r) => r.Type === "AWS::ApiGatewayV2::Api",
            ).Properties.CorsConfiguration;
            assert.deepEqual([...cors.AllowMethods].sort(), [
                "GET",
                "PATCH",
                "POST",
            ]);
            assert(!cors.AllowOrigins.includes("*"));
            assert(
                cors.AllowHeaders.map((h) => h.toLowerCase()).includes(
                    "authorization",
                ),
            );
            const reads = resources
                .filter((r) => r.Type === "AWS::IAM::Policy")
                .flatMap((r) => r.Properties.PolicyDocument.Statement)
                .filter(
                    (r) =>
                        r.Action === "s3:GetObject" &&
                        JSON.stringify(r.Resource).includes(api.bucket),
                );
            assert.equal(reads.length, 1);
            assert.equal(reads[0].Resource.length, 2);
            for (const path of ["media/", "thumbnails/v1/"])
                assert(
                    JSON.stringify(reads[0].Resource).includes(
                        "gallery-test/photo-copy/personal/" + path + "*",
                    ),
                );
            const listings = resources
                .filter((r) => r.Type === "AWS::IAM::Policy")
                .flatMap((r) => r.Properties.PolicyDocument.Statement)
                .filter(
                    (r) =>
                        r.Action === "s3:ListBucket" &&
                        JSON.stringify(r.Resource).includes(api.bucket),
                );
            const enabled = options.api.uploads === true;
            const service = resources.find(
                (r) =>
                    r.Type === "AWS::Lambda::Function" &&
                    r.Properties.Environment?.Variables?.TABLE,
            );
            assert.equal(
                service.Properties.Environment.Variables.UPLOADS,
                enabled ? "true" : undefined,
            );
            assert.equal(listings.length, enabled ? 2 : 1);
            listings.sort(
                (a, b) =>
                    Number(Boolean(a.Condition.StringLike)) -
                    Number(Boolean(b.Condition.StringLike)),
            );
            const configKey =
                "photo-copy/personal/configuration/thumbnails.json";
            assert.deepEqual(listings[0].Condition, {
                StringEquals: {
                    "s3:prefix": [
                        "photo-copy/personal/media/",
                        "photo-copy/personal/thumbnails/v1/",
                        ...(enabled ? [configKey] : []),
                    ],
                },
            });
            assert(!types.includes("AWS::Events::Rule"));
            const rules = resources
                .filter((r) => r.Type === "AWS::IAM::Policy")
                .flatMap((r) => r.Properties.PolicyDocument.Statement)
                .filter((r) => r.Condition?.["ForAllValues:StringLike"]);
            const patterns = rules.flatMap(
                (r) =>
                    r.Condition["ForAllValues:StringLike"][
                        "dynamodb:LeadingKeys"
                    ],
            );
            assert(patterns.includes("LIBRARY#personal"));
            for (const rule of patterns)
                assert(
                    !"LIBRARY#personal2#ACTIVE".startsWith(
                        rule.replace(/\*$/, ""),
                    ) || rule === "LIBRARY#personal",
                );
            const verify = resources.find(
                (r) =>
                    r.Type === "AWS::Lambda::Function" &&
                    r.Properties.Environment?.Variables?.VERIFIERS,
            );
            assert.deepEqual(verify.Properties.Environment.Variables, {
                VERIFIERS: JSON.stringify(api.verifiers),
            });
            const grants = resources
                .filter((r) => r.Type === "AWS::IAM::Policy")
                .flatMap((r) => r.Properties.PolicyDocument.Statement)
                .filter((r) => JSON.stringify(r.Resource).includes(api.bucket));
            assert(
                !grants.some((r) =>
                    [r.Action].flat().includes("s3:DeleteObject"),
                ),
            );
            const versions = grants.filter(
                (r) => r.Action === "s3:ListBucketVersions",
            );
            const deletes = grants.filter(
                (r) => [r.Action].flat().includes("s3:DeleteObjectVersion"),
            );
            assert.equal(versions.length, 1);
            assert.equal(deletes.length, versions.length);
            assert.deepEqual(versions[0].Resource, listings[0].Resource);
            assert.deepEqual(versions[0].Condition, {
                StringLike: {
                    "s3:prefix": [
                        "photo-copy/personal/media/*",
                        "photo-copy/personal/thumbnails/v1/*",
                    ],
                },
            });
            const paths = [
                "media/*",
                "thumbnails/v1/*/320.webp",
                "thumbnails/v1/*/1280.webp",
            ];
            const writes = grants.filter((r) =>
                [r.Action].flat().includes("s3:PutObject"),
            );
            assert.equal(writes.length, enabled ? 2 : 0);
            if (enabled) {
                const multipart = writes.find((r) =>
                    r.Action.includes("s3:AbortMultipartUpload"),
                );
                assert(
                    multipart.Action.includes("s3:ListMultipartUploadParts"),
                );
                assert(multipart.Action.includes("s3:GetObjectAttributes"));
                assert.deepEqual(multipart.Resource, deletes[0].Resource);
                const settings = writes.find((r) => r !== multipart);
                assert.deepEqual(settings.Action, [
                    "s3:GetObject",
                    "s3:PutObject",
                ]);
                assert(
                    JSON.stringify(settings.Resource).includes(
                        "gallery-test/" + configKey + '"',
                    ),
                );
                assert.deepEqual(
                    listings[1].Condition.StringLike["s3:prefix"],
                    paths.map((path) => "photo-copy/personal/" + path),
                );
            }
            assert.equal(deletes[0].Resource.length, paths.length);
            for (const path of paths)
                assert(
                    JSON.stringify(deletes[0].Resource).includes(
                        "gallery-test/photo-copy/personal/" + path + '"',
                    ),
                );
            assert(
                json.includes("LIBRARY#personal#ACTIVE#*") &&
                    !json.includes("personal*"),
            );
        }
        console.log(name, "synthesis passed");
    }
} finally {
    rmSync(dir, { recursive: true, force: true });
}
