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
try {
    const account = "000000000000";
    const stacks = {
        site: { site: {} },
        api: { api: { ...api, origins: ["https://photos.example.org"] } },
        combined: { site: {}, api },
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
    for (const [name, options] of Object.entries(stacks)) {
        const file = readdirSync(dir + "/out").find((f) =>
            f.endsWith("-" + name + ".template.json"),
        );
        const template = JSON.parse(readFileSync(dir + "/out/" + file));
        const types = Object.values(template.Resources).map((r) => r.Type);
        assert.equal(types.includes("AWS::ApiGatewayV2::Api"), !!options.api);
        assert.equal(
            types.includes("AWS::CloudFront::Distribution"),
            !!options.site,
        );
        assert(!types.includes("AWS::DynamoDB::Table"));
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
            const listings = resources
                .filter((r) => r.Type === "AWS::IAM::Policy")
                .flatMap((r) => r.Properties.PolicyDocument.Statement)
                .filter(
                    (r) =>
                        r.Action === "s3:ListBucket" &&
                        JSON.stringify(r.Resource).includes(api.bucket),
                );
            assert.equal(listings.length, 1);
            assert.deepEqual(listings[0].Condition, {
                StringEquals: {
                    "s3:prefix": [
                        "photo-copy/personal/media/",
                        "photo-copy/personal/thumbnails/v1/",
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
            assert(!json.includes('s3:DeleteObjectVersion"') || options.site);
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
