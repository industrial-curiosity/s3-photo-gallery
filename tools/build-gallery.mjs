import { build } from "esbuild";
import {
    mkdirSync,
    readFileSync,
    writeFileSync,
    readdirSync,
    cpSync,
} from "node:fs";
import { createHash } from "node:crypto";
const base = ".gallery-build";
const src = "static-website";
const stamp = new Date().toISOString().replace(/\D/g, "");
const version = stamp.slice(2, 8) + "." + stamp.slice(8, 12);
const files = readdirSync(src).filter(
    (f) => /\.(css|svg|mjs|webmanifest)$/.test(f) && f !== "sw.mjs",
);
const hash = createHash("sha256");
for (const f of [...files, "index.html", "sw.mjs"])
    hash.update(f).update(readFileSync(src + "/" + f));
const tag = version + "-" + hash.digest("hex").slice(0, 12);
const folder = "/v/" + tag + "/";
const assets = base + "/assets";
const release = base + "/release";
mkdirSync(assets + folder, { recursive: true });
mkdirSync(release, { recursive: true });
for (const file of files) cpSync(src + "/" + file, assets + folder + file);
const page = readFileSync(src + "/index.html", "utf8")
    .replaceAll("__ROOT__", folder)
    .replaceAll("__VERSION__", version);
writeFileSync(assets + folder + "index.html", page);
writeFileSync(release + "/index.html", page);
writeFileSync(
    assets + "/sw-" + tag + ".js",
    readFileSync(src + "/sw.mjs", "utf8").replace(
        "__BUILD__",
        JSON.stringify({ tag, folder, files: [...files, "index.html"] }),
    ),
);
writeFileSync(release + "/release.json", JSON.stringify({ tag }));
await build({
    entryPoints: ["handlers/gallery/index.mjs"],
    outfile: base + "/api/index.js",
    platform: "node",
    target: "node24",
    format: "cjs",
    bundle: true,
});
