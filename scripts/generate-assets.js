import fs from "node:fs";
import path from "node:path";

const ROOT_DIR = path.resolve(import.meta.dirname, "..");
const EXCLUDE_DIRS = ["src/multimedia"];
const ROOT_FILES = ["index.html", "manifest.json", "sw.js"];

function walkDir(dir, relativePath = "") {
    const entries = fs.readdirSync(dir, { withFileTypes: true });
    const files = [];

    for (const entry of entries) {
        if (entry.name.startsWith(".")) continue;

        const fullPath = path.join(dir, entry.name);
        const relPath = relativePath
            ? `${relativePath}/${entry.name}`
            : entry.name;

        if (
            EXCLUDE_DIRS.some(
                (ex) => relPath === ex || relPath.startsWith(ex + "/"),
            )
        ) {
            continue;
        }
        if (relPath === ".git" || relPath.startsWith(".git/")) {
            continue;
        }

        if (entry.isDirectory()) {
            files.push(...walkDir(fullPath, relPath));
        } else {
            files.push("/" + relPath.replace(/\\/g, "/"));
        }
    }

    return files;
}

const assets = [];

for (const file of ROOT_FILES) {
    if (fs.existsSync(path.join(ROOT_DIR, file))) {
        assets.push(`"/${file}"`);
    }
}

const srcFiles = walkDir(path.join(ROOT_DIR, "src"), "src");
for (const file of srcFiles) {
    assets.push(`"${file}"`);
}

assets.sort();

assets.unshift('"/"');

const swPath = path.join(ROOT_DIR, "sw.js");
let swContent = fs.readFileSync(swPath, "utf-8");

const arrayStart = swContent.indexOf("const ASSETS = [");
const arrayEnd = swContent.indexOf("];", arrayStart);

if (arrayStart === -1 || arrayEnd === -1) {
    console.error("ERROR: Could not find ASSETS array in sw.js");
    process.exit(1);
}

const indent = "    ";
const newArray = assets.map((a) => `${indent}${a}`).join(",\n");

const newContent =
    swContent.substring(0, arrayStart) +
    "const ASSETS = [\n" +
    newArray +
    ",\n];" +
    swContent.substring(arrayEnd + 2);

fs.writeFileSync(swPath, newContent, "utf-8");
console.log(`✓ Generated ${assets.length} assets in sw.js`);
