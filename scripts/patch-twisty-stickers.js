import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const VENDOR_DIR = path.join(path.dirname(path.dirname(fileURLToPath(import.meta.url))), "src", "vendor");

/**
 * Colores de pegatinas personalizables en el bundle de cubing.js (T10).
 * La app publica la paleta en `globalThis.__qubikStickers` (puzzles de PuzzleGeometry, por nº de caras)
 * y `globalThis.__qubikCube3D` (cubo en 3D), y en variables CSS `--sticker-cube-*` (cubo en 2D).
 * Sin paleta los valores originales se conservan, así que sin personalizar no cambia nada.
 */
const CUBE_FACE_FOR_2D = { white: "u", yellow: "d", red: "r", orange: "l", limegreen: "f", "#26f": "b" };
// Cara -> [color, color atenuado] originales del cubo en 3D.
const CUBE_3D = { U: [16777215, 14540253], L: [16750848, 8934656], F: [65280, 34816], R: [16711680, 6684672], B: [2254591, 1127304], D: [16776960, 8947712] };
const PG_ORIGINAL = "this.colors=Xt()[c.length]";
const PG_PATCHED = "this.colors=globalThis.__qubikStickers?.[c.length]||Xt()[c.length]";
// Las caras del cubo 3D (y sus materiales) se crean una sola vez al cargar el módulo: esta función
// las recolorea después. Orden de caras del bundle: U, L, F, R, B, D.
const RECOLOR_ANCHOR = ",We={U:0,L:1,F:2,R:3,B:4,D:5}";
const RECOLOR_3D = `,__qkRecolor=(globalThis.__qubikRecolor3D=p=>{const O=${JSON.stringify(["U", "L", "F", "R", "B", "D"].map((f) => CUBE_3D[f]))};["U","L","F","R","B","D"].forEach((f,i)=>{const c=p?.[f]??O[i],m=Ni[i].stickerMaterial,h=Ni[i].hintStickerMaterial;m.regular.color.copy(new ye(c[0]).convertLinearToSRGB());m.dim.color.copy(new ye(c[1]).convertLinearToSRGB());h.regular.color.copy(new ye(c[0]).convertLinearToSRGB())})})`;
const SVG_FILES = /^puzzles-dynamic-(3x3x3|4x4x4|side-events)-/;

/**
 * @param {string} fileName Nombre del archivo del bundle.
 * @param {string} text Contenido.
 * @returns {string} Contenido parcheado (igual si no hay nada que parchear).
 */
export function patchStickers(fileName, text) {
  let out = text.replace(PG_ORIGINAL, PG_PATCHED);
  for (const [face, [color, dim]] of Object.entries(CUBE_3D)) {
    out = out.replace(`,${color},${dim},`, `,...(globalThis.__qubikCube3D?.${face}??[${color},${dim}]),`);
  }
  if (out.includes(RECOLOR_ANCHOR) && !out.includes("__qubikRecolor3D")) out = out.replace(RECOLOR_ANCHOR, RECOLOR_3D + RECOLOR_ANCHOR);
  if (SVG_FILES.test(fileName)) {
    out = out.replace(/fill: (white|yellow|red|orange|limegreen|#26f)(?=["; ])/g, (_, name) => {
      return `fill: var(--sticker-cube-${CUBE_FACE_FOR_2D[name]}, ${name})`;
    });
  }
  return out;
}

/** Parchea todos los .js de src/vendor. Devuelve los nombres modificados. */
export function patchStickersInDir(dir = VENDOR_DIR) {
  const changed = [];
  for (const name of fs.readdirSync(dir).filter((f) => f.endsWith(".js"))) {
    const file = path.join(dir, name);
    const text = fs.readFileSync(file, "utf8");
    const patched = patchStickers(name, text);
    if (patched !== text) {
      fs.writeFileSync(file, patched);
      changed.push(name);
    }
  }
  return changed;
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const changed = patchStickersInDir();
  const markers = ["__qubikStickers", "__qubikCube3D", "__qubikRecolor3D", "--sticker-cube-"];
  const all = fs.readdirSync(VENDOR_DIR).filter((f) => f.endsWith(".js")).map((f) => fs.readFileSync(path.join(VENDOR_DIR, f), "utf8")).join("\n");
  const missing = markers.filter((m) => !all.includes(m));
  if (missing.length) {
    console.warn(`⚠ Faltan parches de pegatinas (${missing.join(", ")}): ¿versión distinta de cubing.js?`);
    process.exit(1);
  }
  console.log(`✓ Pegatinas personalizables en: ${changed.join(", ") || "(ya aplicado)"}`);
}
