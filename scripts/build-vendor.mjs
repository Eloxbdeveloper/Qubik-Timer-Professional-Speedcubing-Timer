import { build } from "esbuild";
import path from "node:path";
import { fileURLToPath } from "node:url";

const ROOT_DIR = path.dirname(path.dirname(fileURLToPath(import.meta.url)));
const OUTDIR = path.join(ROOT_DIR, "src", "vendor");

await build({
  entryPoints: {
    twisty: "cubing/twisty",
    scramble: "cubing/scramble",
  },
  bundle: true,
  format: "esm",
  splitting: true,
  platform: "browser",
  target: ["es2022"],
  minify: true,
  sourcemap: false,
  outdir: OUTDIR,
  logLevel: "info",
});

console.log(`✓ Vendor bundles generados en src/vendor/`);
