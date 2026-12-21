/**
 * Pegatinas personalizables. Cada grupo es una paleta por cara que comparten varios puzzles:
 * - Cube: cubos NxN (2D y 3D), 2x2x2, Skewb y Square-1 (2D). Cara -> U, F, R, D, B, L.
 * - Pyraminx, FTO, Megaminx: paleta propia (los nombres de cara son los de cubing.js).
 * Megaminx solo cambia en 3D: su SVG 2D usa colores propios.
 * `defaults` son los colores de cubing.js; sin personalizar no se toca nada.
 */
export const STICKER_GROUPS = Object.freeze({
  Cube: {
    prefix: "cube",
    faceCount: 6,
    defaults: { U: "#ffffff", F: "#44ee00", R: "#ff0000", D: "#f4f400", B: "#2266ff", L: "#ff8000" },
  },
  Pyraminx: {
    prefix: "pyra",
    faceCount: 4,
    defaults: { F: "#44ee00", D: "#f4f400", L: "#ff0000", R: "#2266ff" },
  },
  FTO: {
    prefix: "fto",
    faceCount: 8,
    defaults: { U: "#ffffff", F: "#44ee00", R: "#ff0000", D: "#f4f400", BB: "#2266ff", L: "#8800dd", BL: "#ff8000", BR: "#888888" },
  },
  Megaminx: {
    prefix: "mega",
    faceCount: 12,
    defaults: {
      U: "#ffffff", F: "#008800", R: "#ff0000", C: "#e8d0a0", A: "#3399ff", L: "#8800dd",
      E: "#ff66cc", BF: "#99ff00", BR: "#0000ff", BL: "#f4f400", I: "#ff8000", D: "#888888",
    },
  },
});

/** Nombre de la variable de un color: p. ej. ("Cube", "U") -> "--sticker-cube-u". */
export function stickerVar(group, face) {
  return `--sticker-${STICKER_GROUPS[group].prefix}-${face.toLowerCase()}`;
}

/** Todas las variables de pegatinas (para la lista blanca del tema). */
export const STICKER_VARIABLES = Object.freeze(
  Object.entries(STICKER_GROUPS).flatMap(([group, { defaults }]) => Object.keys(defaults).map((face) => stickerVar(group, face))),
);

/**
 * Paletas completas por nº de caras, solo para los grupos que el usuario cambió.
 * @returns {{ pg: Record<number, Record<string,string>>, cube3D: Record<string, [number, number]> }}
 */
export function buildStickerPalettes(overrides = {}) {
  const pg = {};
  const cube3D = {};
  for (const [group, { faceCount, defaults }] of Object.entries(STICKER_GROUPS)) {
    const palette = { ...defaults };
    let changed = false;
    for (const face of Object.keys(defaults)) {
      const value = overrides[stickerVar(group, face)];
      if (!value) continue;
      palette[face] = value;
      changed = true;
      if (group === "Cube") cube3D[face] = [parseInt(value.slice(1), 16), darken(value)];
    }
    if (changed) pg[faceCount] = palette;
  }
  return { pg, cube3D };
}

/** Versión atenuada (60 %) de un #rrggbb como entero, para las pegatinas "apagadas" del 3D. */
function darken(hex) {
  const [r, g, b] = [1, 3, 5].map((i) => Math.round(parseInt(hex.slice(i, i + 2), 16) * 0.6));
  return (r << 16) | (g << 8) | b;
}
