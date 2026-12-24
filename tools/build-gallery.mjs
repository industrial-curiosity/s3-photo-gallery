import { viewParameters } from "../static-website/manager-view.mjs";
import { build } from "esbuild";
import {
    mkdirSync,
    readFileSync,
    writeFileSync,
    readdirSync,
    rmSync,
} from "node:fs";
import { createHash } from "node:crypto";
const base = ".gallery-build";
const src = "static-website";
const stamp = new Date().toISOString().replace(/\D/g, "");
const version = stamp.slice(2, 8) + "." + stamp.slice(8, 12);
const manifestFile = "app.webmanifest";
const manifest = JSON.parse(readFileSync(src + "/" + manifestFile, "utf8"));
const installFiles = [manifestFile, ...manifest.icons.map((icon) => icon.src)];
const files = readdirSync(src).filter(
    (f) => installFiles.includes(f) || f === "industrial-curiosity.png" || /\.(css|svg|mjs|webmanifest)$/.test(f) && f !== "sw.mjs",
);
const bundles = new Map();
for (const file of ["storage.mjs", "phone-worker.mjs"]) {
    const bundle = await build({
        entryPoints: [src + "/" + file],
        bundle: true,
        format: "esm",
        platform: "browser",
        write: false,
    });
    bundles.set(file, bundle.outputFiles[0].contents);
}
const asset = (file) => bundles.get(file) ?? readFileSync(src + "/" + file);
const hash = createHash("sha256");
for (const f of [...files, "index.html", "sw.mjs"])
    hash.update(f).update(asset(f));
const tag = version + "-" + hash.digest("hex").slice(0, 12);
const folder = "/v/" + tag + "/";
const assets = base + "/assets";
const release = base + "/release";
// CDK packages both directories in full. Deployment handles retention after publication.
for (const directory of [assets, release])
    rmSync(directory, { recursive: true, force: true });
mkdirSync(assets + folder, { recursive: true });
mkdirSync(release, { recursive: true });
for (const file of files) writeFileSync(assets + folder + file, asset(file));
// Installed apps need a stable manifest URL across releases. Keep its relative
// icon alongside it, and retain both versioned assets for offline fallback.
for (const file of installFiles) writeFileSync(release + "/" + file, asset(file));
const page = readFileSync(src + "/index.html", "utf8")
    .replaceAll("__ROOT__", folder)
    .replaceAll("__VERSION__", version);
writeFileSync(assets + folder + "index.html", page);
writeFileSync(release + "/index.html", page);
const worker = readFileSync(src + "/sw.mjs", "utf8").replace(
    "__BUILD__",
    JSON.stringify({ tag, folder, viewParameters, installFiles, files: [...files, "index.html"] }),
);
writeFileSync(release + "/sw.js", worker);
// Previously installed clients still discover workers via release.json.
writeFileSync(assets + "/sw-" + tag + ".js", worker);
writeFileSync(release + "/release.json", JSON.stringify({ tag }));
for (const [source, output] of [
    ["gallery", "api"],
    ["releases", "releases"],
])
    await build({
        entryPoints: ["handlers/" + source + "/index.mjs"],
        outfile: base + "/" + output + "/index.js",
        platform: "node",
        target: "node24",
        format: "cjs",
        bundle: true,
    });
