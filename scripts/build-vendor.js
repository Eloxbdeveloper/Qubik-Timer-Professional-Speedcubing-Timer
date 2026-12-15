import { build } from "esbuild";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { patchTwistyCSS } from "./patch-twisty-css.js";
import { patchStickersInDir } from "./patch-twisty-stickers.js";

const ROOT_DIR = path.dirname(path.dirname(fileURLToPath(import.meta.url)));
const OUTDIR = path.join(ROOT_DIR, "src", "vendor");

/**
 * Corrección del bug de carrera en cubing.js `Twisty2DSceneWrapper`.
 * Al cambiar de puzzle (p. ej. a Square-1) puede dejar un `twisty-2d-puzzle`
 * obsoleto (el puzzle anterior, típicamente un 3x3x3) junto al nuevo, porque
 * el DOM se limpia antes de la carga asíncrona del SVG y se añade después.
 * Aquí se reemplaza `setCurrentTwisty2DPuzzleWrapper` para descartar la
 * instancia obsoleta si llega un loader más nuevo mientras carga.
 */
const PATCH_TWISTY_2D = `
(() => {
  const Cls = customElements.get("twisty-2d-scene-wrapper");
  if (!Cls || Cls.prototype.__qubik2dPatched) return;
  Cls.prototype.__qubik2dPatched = true;
  Cls.prototype.setCurrentTwisty2DPuzzleWrapper = async function (wrapper) {
    const prev = this.__qubikLatestWrapper;
    this.__qubikLatestWrapper = wrapper;
    prev?.disconnect?.();
    const puzzle = await wrapper.twisty2DPuzzle();
    if (this.__qubikLatestWrapper !== wrapper) {
      puzzle?.disconnect?.();
      return;
    }
    this.contentWrapper.textContent = "";
    this.addElement(puzzle);
  };
  Cls.prototype.currentTwisty2DPuzzleWrapper = function () {
    return this.__qubikLatestWrapper;
  };
})();
`;

await build({
    entryPoints: {
        twisty: "cubing/twisty",
        scramble: "cubing/scramble",
        dexie: "dexie",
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

fs.appendFileSync(path.join(OUTDIR, "twisty.js"), PATCH_TWISTY_2D);

// Tema oscuro del panel de controles (scrubber + botones) del visor.
// El CSS vive en Shadow DOMs cerrados del bundle, por lo que se parchea
// aquí mismo tras cada build para que no se pierda al regenerar.
{
    const rutaTwisty = path.join(OUTDIR, "twisty.js");
    const contenido = fs.readFileSync(rutaTwisty, "utf8");
    const parcheado = patchTwistyCSS(contenido);
    if (parcheado === contenido) {
        console.warn("⚠ El parche del panel no modificó el bundle (¿versión distinta de cubing.js?).");
    }
    fs.writeFileSync(rutaTwisty, parcheado);
}

// Colores de pegatinas personalizables (ver scripts/patch-twisty-stickers.js).
patchStickersInDir(OUTDIR);

console.log(`✓ Vendor bundles generados en src/vendor/`);
