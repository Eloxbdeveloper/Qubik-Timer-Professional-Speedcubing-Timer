/** Utilidades de color puras (sin DOM) para avisos de contraste del editor de temas. */

const HEX = /^#[0-9a-f]{6}$/i;

/** @param {string} hex `#rrggbb` @returns {[number, number, number]} */
export function hexToRgb(hex) {
  if (!HEX.test(hex)) throw new RangeError(`Invalid color: "${hex}"`);
  return [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16));
}

/** @param {number[]} rgb @returns {string} `#rrggbb` */
export function rgbToHex(rgb) {
  return "#" + rgb.map((v) => Math.max(0, Math.min(255, Math.round(v))).toString(16).padStart(2, "0")).join("");
}

/** Luminancia relativa WCAG de un color `#rrggbb`. */
export function relativeLuminance(hex) {
  const [r, g, b] = hexToRgb(hex).map((v) => {
    const s = v / 255;
    return s <= 0.03928 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

/** Relación de contraste WCAG entre dos colores (1 a 21). */
export function contrastRatio(a, b) {
  const x = relativeLuminance(a);
  const y = relativeLuminance(b);
  return (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05);
}

/** Color de texto (casi negro o blanco) con mejor contraste sobre `background`. */
export function readableInk(background) {
  return contrastRatio("#07111f", background) >= contrastRatio("#ffffff", background) ? "#07111f" : "#ffffff";
}
