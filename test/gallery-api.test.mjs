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
