import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";

/** Cada JS/CSS/fuente de src/ debe estar en la lista de precaché del service worker, o la app falla sin conexión. */
const ROOT = path.join(import.meta.dirname, "..");

function walk(dir) {
  return fs.readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    const full = path.join(dir, entry.name);
    return entry.isDirectory() ? walk(full) : [full];
  });
}

test("el service worker precachea todos los módulos, estilos y fuentes de src/", () => {
  const sw = fs.readFileSync(path.join(ROOT, "sw.js"), "utf8");
  const missing = walk(path.join(ROOT, "src"))
    .filter((file) => /\.(js|css|woff2)$/.test(file))
    .map((file) => "/" + path.relative(ROOT, file).split(path.sep).join("/"))
    .filter((url) => !sw.includes(`"${url}"`));
  assert.deepEqual(missing, []);
});
