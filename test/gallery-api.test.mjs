import test from "node:test";
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { spawnSync } from "node:child_process";
import {
    realpathSync,
    renameSync,
    mkdtempSync,
    mkdirSync,
    copyFileSync,
    readFileSync,
    writeFileSync,
    readdirSync,
    rmSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

const api = {
    bucket: "test-media",
    table: "test-table",
    library: "home",
    prefix: "photos",
    catalogId: "abc",
    generation: "9007199254740993",
    origins: ["https://example.org"],
    verifiers: {},
};
function fixture(t) {
    const cwd = realpathSync(mkdtempSync(join(tmpdir(), "gallery cli ")));
    t.after(() => rmSync(cwd, { recursive: true, force: true }));
    mkdirSync(join(cwd, "tools"));
    for (const file of [
        "connection.mjs",
        "connector.mjs",
        "gallery-api.mjs",
        "media-cors.mjs",
        "library-setup.mjs",
        "key.mjs",
    ])
        copyFileSync("tools/" + file, join(cwd, "tools", file));
    const { scripts } = JSON.parse(readFileSync("package.json"));
    scripts.build = "node mock.cjs build";
    writeFileSync(join(cwd, "package.json"), JSON.stringify({ scripts }));
    mkdirSync(join(cwd, "node_modules/aws-cdk/bin"), { recursive: true });
    const mock = `require('fs').appendFileSync('calls',JSON.stringify([process.env.GALLERY_CONFIG,...process.argv.slice(2)])+'\\n');if(process.argv[2]===process.env.FAIL_STEP)process.exit(1)`;
    for (const f of ["mock.cjs", "node_modules/aws-cdk/bin/cdk"])
        writeFileSync(join(cwd, f), mock);
    writeFileSync(
        join(cwd, "aws"),
        `#!/usr/bin/env node
const args=process.argv.slice(2);
if (["sts","dynamodb"].includes(args[0]) || args[1]==="head-bucket" || args[0]==="cloudformation"&&!args.includes("--query")){
    const setup = ${mockSetup.toString()};
    console.log(JSON.stringify(setup(require("node:fs"),args,process.env.FAIL_STEP)));
    process.exit(0);
}
if(args[0]==="s3api"){
    const fs=require("node:fs");
    const option=name=>args[args.indexOf(name)+1];
    if(option("--expected-bucket-owner")!=="000000000000" || option("--bucket")!=="test-media" || option("--region")!=="eu-west-1") process.exit(3);
    fs.appendFileSync("s3",args[1]+" ");
    const fail=process.env.FAIL_STEP;
    if(args[1]==="put-bucket-cors"){
        if(fail==="put")process.exit(4);
        if(fail!=="verify")fs.writeFileSync("cors",option("--cors-configuration"));
    }else if(args[1]==="get-bucket-cors"){
        if(fail==="get"){console.error("(AccessDenied)");process.exit(1)}
        if(fail==="race" && fs.readFileSync("s3","utf8").includes("get-bucket-cors get-bucket-cors"))console.log(JSON.stringify({CORSRules:[{ID:"changed"}]}));
        else if(fs.existsSync("cors"))console.log(fs.readFileSync("cors","utf8"));
        else {console.error("(NoSuchCORSConfiguration)");process.exit(1)}
    }else process.exit(2);
    process.exit(0);
}
if(args.slice(0,6).join(" ")!=="cloudformation describe-stacks --stack-name S3PhotoGalleryStack-home --region eu-west-1")process.exit(2);
console.log(JSON.stringify({id:"arn:aws:cloudformation:eu-west-1:"+(process.env.FAIL_STEP==="account"?"111111111111":"000000000000")+":stack/S3PhotoGalleryStack-home/id",outputs:process.env.FAIL_STEP==="output"?[]:[{OutputKey:"Endpoint",OutputValue:"https://api.example.org"}]}));
`,
        { mode: 0o700 },
    );
    const run = (script, args = [], input = "", fail = "") =>
        spawnSync("npm", ["run", script, "--", ...args], {
            cwd,
            input,
            encoding: "utf8",
            env: {
                ...process.env,
                PATH: cwd + ":" + process.env.PATH,
                AWS_ACCOUNT_NO: "000000000000",
                FAIL_STEP: fail,
                GALLERY_CONFIG: "wrong.json",
            },
        });
    return { cwd, run, read: (f) => readFileSync(join(cwd, f), "utf8") };
}
test("photo-copy export to private connector and isolated API deployment", (t) => {
    const { cwd, run, read } = fixture(t);
    const input = "home\neu-west-1\n" + JSON.stringify({ api }, null, 2) + "\n";
    const file = "gallery.local.json";
    const setup = run("discover:api-config", [], input);
    assert.equal(setup.status, 0, setup.stderr);
    const [id, secret] = read(
        readdirSync(cwd).find((f) => f.endsWith(".key")),
    ).split(".");
    assert.ok(
        ![setup.stdout, setup.stderr, read(file)].join("").includes(secret),
    );
    assert.deepEqual(JSON.parse(read(file)), {
        home: {
            account: "{{AWS_ACCOUNT_NO}}",
            region: "eu-west-1",
            api: {
                ...api,
                verifiers: {
                    [id]: createHash("sha256").update(secret).digest("hex"),
                },
            },
        },
    });
    assert.notEqual(run("discover:api-config", [], input).status, 0);
    assert.equal(readdirSync(cwd).filter((f) => f.endsWith(".key")).length, 1);
    const result = run("deploy:api", [file]);
    assert.equal(result.status, 0, result.stderr);
    assert.match(result.stderr, /Media bucket unchanged/);
    const keyFile = "connector-" + id + ".key";
    for (const response of [result, run("connect:api")]) {
        assert.equal(response.status, 0, response.stderr);
        assert.match(
            response.stdout,
            /API endpoint: https:\/\/api.example.org/,
        );
        assert.ok(response.stdout.includes(keyFile));
        assert.ok(
            ![response.stdout, response.stderr].join("").includes(secret),
        );
    }
    for (const reason of ["account", "output"]) {
        const error = run("connect:api", [], "", reason);
        assert.notEqual(error.status, 0);
        assert.ok(!error.stdout.includes(keyFile));
    }
    renameSync(join(cwd, keyFile), join(cwd, "moved.key"));
    writeFileSync(join(cwd, keyFile), id + "." + "x".repeat(43));
    const missing = run("connect:api");
    assert.notEqual(missing.status, 0);
    assert.match(missing.stderr, /No matching private key/);
    assert.equal(run("connect:api", [file, "moved.key"]).status, 0);
    assert.equal(read("s3"), "get-bucket-cors ");
    const path = join(cwd, file),
        stack = "S3PhotoGalleryStack-home";
    assert.deepEqual(
        read("calls")
            .trim()
            .split("\n")
            .map((s) => JSON.parse(s)),
        [
            [path, "build"],
            [path, "diff", stack, "--method", "template"],
            [path, "deploy", stack, "--require-approval", "any-change"],
        ],
    );
});
test("missing input, unsafe targets and a failed diff stop before deployment", (t) => {
    const { cwd, run, read } = fixture(t);
    assert.notEqual(
        run("discover:api-config", [], "\nus-east-1\n{}\n").status,
        0,
    );
    assert.ok(!readdirSync(cwd).some((f) => f.endsWith(".key")));
    assert.notEqual(run("deploy:api").status, 0);
    for (const config of [
        { home: { api, site: {} } },
        { "prod-us": { api } },
        { one: { api }, two: { api } },
    ]) {
        writeFileSync(join(cwd, "bad.json"), JSON.stringify(config));
        assert.notEqual(run("deploy:api", ["bad.json"]).status, 0);
    }
    writeFileSync(join(cwd, "safe.json"), JSON.stringify({ home: { api } }));
    assert.notEqual(run("deploy:api", ["safe.json"], "", "diff").status, 0);
    assert.deepEqual(
        read("calls")
            .trim()
            .split("\n")
            .map((s) => JSON.parse(s)[1]),
        ["build", "diff"],
    );
});

function deployment(t) {
    const { cwd, run, read } = fixture(t);
    const file = "gallery.local.json";
    const setup = run(
        "discover:api-config",
        [],
        "home\neu-west-1\n" + JSON.stringify({ api }) + "\n",
    );
    assert.equal(setup.status, 0, setup.stderr);
    return {
        cwd,
        read,
        deploy: (answer = "y", fail = "") =>
            run("deploy:api", [file], answer + "\n", fail),
    };
}

test("deploy creates scoped CORS on approval and rechecks without rewriting", (t) => {
    const { deploy, read } = deployment(t);
    const result = deploy();
    assert.equal(result.status, 0, result.stderr);
    assert.deepEqual(JSON.parse(read("cors")), {
        CORSRules: [
            {
                ID: "S3PhotoGalleryStack-home",
                AllowedOrigins: api.origins,
                AllowedMethods: ["GET", "HEAD"],
                AllowedHeaders: ["Range"],
                ExposeHeaders: [
                    "Accept-Ranges",
                    "Content-Length",
                    "Content-Range",
                    "ETag",
                ],
            },
        ],
    });
    const again = deploy();
    assert.equal(again.status, 0, again.stderr);
    assert.doesNotMatch(again.stdout, /Apply this/);
    assert.equal(
        read("s3"),
        "get-bucket-cors get-bucket-cors put-bucket-cors get-bucket-cors get-bucket-cors ",
    );
});

test("deploy preserves shared rules and asks before replacing its own origins", (t) => {
    const { cwd, deploy, read } = deployment(t);
    const shared = {
        AllowedOrigins: ["*"],
        AllowedMethods: ["GET"],
        MaxAgeSeconds: 60,
    };
    const old = {
        ID: "S3PhotoGalleryStack-home",
        AllowedOrigins: ["https://old.example.org"],
        AllowedMethods: ["HEAD"],
    };
    const other = {
        ID: "other",
        AllowedOrigins: ["https://other.example.org"],
        AllowedMethods: ["PUT"],
    };
    const rules = [shared, old, other];
    writeFileSync(join(cwd, "cors"), JSON.stringify({ CORSRules: rules }));
    for (const answer of ["n", "", "yesplease"]) {
        const skipped = deploy(answer);
        assert.equal(skipped.status, 0, skipped.stderr);
        assert.match(skipped.stdout, /Apply this S3 CORS change/);
        assert.match(skipped.stdout, /https:\/\/example.org/);
        assert.doesNotMatch(read("s3"), /put/);
    }
    assert.deepEqual(JSON.parse(read("cors")).CORSRules, rules);
    const result = deploy("YES");
    assert.equal(result.status, 0, result.stderr);
    const updated = JSON.parse(read("cors")).CORSRules;
    assert.deepEqual(updated.slice(1), [shared, other]);
    assert.deepEqual(updated[0].AllowedOrigins, api.origins);
    delete updated[0].ID;
    writeFileSync(join(cwd, "cors"), JSON.stringify({ CORSRules: updated }));
    const manual = deploy();
    assert.equal(manual.status, 0, manual.stderr);
    assert.doesNotMatch(manual.stdout, /Apply this/);
});

for (const failure of ["deploy", "get", "race", "put", "verify"])
    test("deploy stops on " + failure + " failure", (t) => {
        const { cwd, deploy, read } = deployment(t);
        const result = deploy("y", failure);
        assert.notEqual(result.status, 0);
        assert.doesNotMatch(
            result.stdout,
            /API deployment completed|API endpoint/,
        );
        if (failure === "deploy") assert.ok(!readdirSync(cwd).includes("s3"));
        else {
            assert.match(result.stderr, /media bucket CORS failed/);
            if (["get", "race"].includes(failure))
                assert.doesNotMatch(read("s3"), /put/);
            if (failure === "race")
                assert.match(result.stderr, /changed during approval/);
            if (failure === "verify") assert.match(result.stderr, /readback/);
        }
    });

test("manual GET and HEAD rules work alongside unrelated wildcard origins", (t) => {
    const { cwd, read, deploy } = deployment(t);
    const first = {
        AllowedOrigins: ["https://*.other.org"],
        AllowedMethods: ["GET"],
    };
    const rules = [
        first,
        ...["GET", "HEAD"].map((method) => ({
            AllowedOrigins: api.origins,
            AllowedMethods: [method],
            AllowedHeaders: [method === "GET" ? "range" : "*"],
            ExposeHeaders: [
                "accept-ranges",
                "content-range",
                "content-length",
                "etag",
            ],
        })),
    ];
    const save = () =>
        writeFileSync(join(cwd, "cors"), JSON.stringify({ CORSRules: rules }));
    save();
    const manual = deploy();
    assert.equal(manual.status, 0, manual.stderr);
    assert.doesNotMatch(manual.stdout, /Apply this/);
    first.AllowedOrigins = ["https://*.org"];
    save();
    assert.match(deploy("n").stdout, /Apply this/);
    assert.equal(read("s3"), "get-bucket-cors get-bucket-cors ");
});

// Embedded in the isolated AWS CLI fixture.
function mockSetup(fs, args, fail) {
    const [service, operation] = args;
    const option = (name) => args[args.indexOf(name) + 1];
    const read = (file) => fs.readFileSync(file, "utf8");
    const { api } = JSON.parse(read("gallery.local.json")).home;
    const account = "000000000000";
    const table = "test-table";
    const bucket = "test-media";
    fs.appendFileSync("setup", operation + " ");
    if (service === "sts")
        return { Account: fail === "account" ? "111111111111" : account };
    if (service === "cloudformation") {
        const stack = option("--stack-name");
        const deployed = read("calls").includes('"deploy","' + stack + '"');
        if (!deployed && fail !== "collision") {
            console.error("(ValidationError) Stack does not exist");
            process.exit(1);
        }
        return {
            Stacks: [
                {
                    StackName: stack,
                    StackId:
                        "arn:aws:cloudformation:eu-west-1:" +
                        account +
                        ":stack/" +
                        stack +
                        "/id",
                    StackStatus: "CREATE_COMPLETE",
                    Outputs: Object.entries({
                        Bucket: bucket,
                        Table: table,
                        CatalogId:
                            fail === "storage" ? "another" : api.catalogId,
                        LibraryRoot: "photos/home/",
                    }).map(([OutputKey, OutputValue]) => ({
                        OutputKey,
                        OutputValue,
                    })),
                },
            ],
        };
    }
    if (service === "s3api") {
        if (
            option("--bucket") !== bucket ||
            option("--expected-bucket-owner") !== account
        )
            process.exit(2);
        return {};
    }
    if (option("--table-name") !== table) process.exit(2);
    const schema = (hash, range) => [
        { KeyType: "HASH", AttributeName: hash },
        { KeyType: "RANGE", AttributeName: range },
    ];
    if (operation === "describe-table")
        return {
            Table: {
                TableStatus: "ACTIVE",
                TableArn:
                    "arn:aws:dynamodb:eu-west-1:" + account + ":table/" + table,
                KeySchema: schema("PK", "SK"),
                AttributeDefinitions: ["PK", "SK", "browsePK", "browseSK"].map(
                    (AttributeName) => ({ AttributeName, AttributeType: "S" }),
                ),
                GlobalSecondaryIndexes: [
                    {
                        IndexName: "Browse",
                        IndexStatus: fail === "index" ? "CREATING" : "ACTIVE",
                        Projection: { ProjectionType: "KEYS_ONLY" },
                        KeySchema: schema("browsePK", "browseSK"),
                    },
                ],
            },
        };
    if (operation === "put-item") {
        if (option("--condition-expression") !== "attribute_not_exists(PK)")
            process.exit(3);
        fs.writeFileSync("control", option("--item"), { flag: "wx" });
        if (fail === "interrupted") process.exit(4);
        if (fail === "concurrent") {
            console.error("(ConditionalCheckFailedException)");
            process.exit(1);
        }
        return {};
    }
    if (operation === "get-item" && args.includes("--consistent-read")) {
        const key = JSON.parse(option("--key"));
        if (key.PK.S !== "LIBRARY#home" || key.SK.S !== "CONTROL")
            process.exit(3);
        return fs.existsSync("control")
            ? { Item: JSON.parse(read("control")) }
            : {};
    }
    process.exit(2);
}

const configFile = "gallery.local.json";
const freshInput =
    "home\n000000000000\neu-west-1\nhome\nphotos\nhttps://example.org\n";
test("standalone setup refuses foreign targets, recovers interrupted initialization and never replaces CONTROL", (t) => {
    const { cwd, read, run } = fixture(t);
    const create = run("discover:api-config", ["--new"], freshInput);
    assert.equal(create.status, 0, create.stderr);
    const pending = JSON.parse(read(configFile)).home;
    assert.equal(pending.storage, true);
    assert.equal(pending.api.uploads, true);
    assert.equal(pending.api.bucket, undefined);
    assert.notEqual(
        run("discover:api-config", ["--new"], freshInput).status,
        0,
    );
    const deploy = (fail) => run("deploy:api", [configFile], "y\n", fail);
    for (const [failure, reason] of [
        ["account", /Wrong AWS account/],
        ["collision", /name already in use/],
        ["index", /Browse index/],
        ["storage", /binding mismatch/],
    ]) {
        const result = deploy(failure);
        assert.notEqual(result.status, 0);
        assert.match(result.stderr, reason);
        assert.doesNotMatch(read("setup"), /put-item/);
        assert.doesNotMatch(read("calls"), /deploy","S3PhotoGalleryStack-/);
    }
    assert.notEqual(deploy("interrupted").status, 0);
    const seed = JSON.parse(read("control"));
    assert.deepEqual(seed, {
        PK: { S: "LIBRARY#home" },
        SK: { S: "CONTROL" },
        catalogId: { S: pending.api.catalogId },
        generation: { N: "1" },
        sequence: { N: "0" },
        schemaVersion: { N: "2" },
        state: { S: "ready" },
    });
    const resumed = deploy();
    assert.equal(resumed.status, 0, resumed.stderr);
    assert.deepEqual(JSON.parse(read(configFile)).home.api, {
        ...pending.api,
        bucket: api.bucket,
        table: api.table,
    });
    assert.match(resumed.stdout, /API endpoint/);
    seed.sequence.N = "9007199254740993";
    writeFileSync(join(cwd, "control"), JSON.stringify(seed));
    const retry = deploy();
    assert.equal(retry.status, 0, retry.stderr);
    assert.deepEqual(JSON.parse(read("control")), seed);
    seed.catalogId.S = "another";
    writeFileSync(join(cwd, "control"), JSON.stringify(seed));
    assert.match(deploy().stderr, /CONTROL/);
    assert.equal(read("setup").match(/put-item/g).length, 1);
    assert.equal(readdirSync(cwd).filter((f) => f.endsWith(".key")).length, 1);
});

test("standalone setup rechecks the winning catalog after concurrent initialization", (t) => {
    const { run, read } = fixture(t);
    assert.equal(run("discover:api-config", ["--new"], freshInput).status, 0);
    const result = run("deploy:api", [configFile], "y\n", "concurrent");
    assert.equal(result.status, 0, result.stderr);
    assert.match(read("setup"), /get-item put-item get-item/);
});

test("enabling uploads on a shared catalog preserves keys and unrelated CORS rules through refusal, race and readback", (t) => {
    const { cwd, deploy, read } = deployment(t);
    const config = JSON.parse(read(configFile));
    config.home.api.uploads = true;
    writeFileSync(join(cwd, configFile), JSON.stringify(config));
    assert.match(deploy().stderr, /CONTROL/);
    assert.doesNotMatch(read("setup"), /put-item/);
    writeFileSync(
        join(cwd, "control"),
        JSON.stringify({
            catalogId: { S: api.catalogId },
            generation: { N: api.generation },
            sequence: { N: "27" },
            state: { S: "ready" },
            schemaVersion: { N: "2" },
        }),
    );
    const other = {
        ID: "other",
        AllowedMethods: ["PUT"],
        AllowedOrigins: ["https://other.org"],
    };
    writeFileSync(join(cwd, "cors"), JSON.stringify({ CORSRules: [other] }));
    assert.match(deploy("n").stderr, /Phone backup transfers/);
    writeFileSync(join(cwd, "s3"), "");
    assert.match(deploy("y", "race").stderr, /changed during approval/);
    assert.deepEqual(JSON.parse(read("cors")).CORSRules, [other]);
    const result = deploy();
    assert.equal(result.status, 0, result.stderr);
    const [rule, unrelated] = JSON.parse(read("cors")).CORSRules;
    assert.deepEqual(unrelated, other);
    assert.deepEqual(rule.AllowedOrigins, api.origins);
    assert.deepEqual(rule.AllowedMethods, ["GET", "HEAD", "PUT"]);
    assert.deepEqual(rule.AllowedHeaders, [
        "Range",
        "Content-Type",
        "x-amz-checksum-sha256",
    ]);
    for (const header of [
        "ETag",
        "x-amz-checksum-sha256",
        "x-amz-version-id",
        "Content-Range",
    ])
        assert(rule.ExposeHeaders.includes(header));
    assert.deepEqual(JSON.parse(read(configFile)), config);
    assert.doesNotMatch(read("calls"), /GalleryStorage/);
    const manualRules = [
        {
            AllowedOrigins: api.origins,
            AllowedMethods: ["GET", "HEAD"],
            AllowedHeaders: ["Range"],
            ExposeHeaders: [
                "Accept-Ranges",
                "Content-Length",
                "Content-Range",
                "ETag",
                "x-amz-version-id",
            ],
        },
        {
            AllowedOrigins: api.origins,
            AllowedMethods: ["PUT"],
            AllowedHeaders: ["Content-Type", "x-amz-checksum-sha256"],
            ExposeHeaders: [
                "ETag",
                "x-amz-checksum-sha256",
                "x-amz-version-id",
            ],
        },
    ];
    writeFileSync(
        join(cwd, "cors"),
        JSON.stringify({ CORSRules: manualRules }),
    );
    const manual = deploy("n");
    assert.equal(manual.status, 0, manual.stderr);
    assert.match(manual.stdout, /Verified media bucket CORS/);
    manualRules[1].AllowedHeaders.pop();
    writeFileSync(
        join(cwd, "cors"),
        JSON.stringify({ CORSRules: manualRules }),
    );
    assert.match(deploy("n").stderr, /Phone backup transfers/);
});
