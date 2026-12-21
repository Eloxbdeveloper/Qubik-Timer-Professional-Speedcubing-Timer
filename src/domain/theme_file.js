import { ValidationError } from "./errors.js";
import { validateTheme } from "./theme.js";

/** Archivo de tema compartible. Es el único camino por el que viaja la imagen de fondo. */
export const THEME_FILE_VERSION = 1;
export const THEME_FILE_NAME = "qubik-theme.json";
const MAX_IMAGE_CHARS = 4 * 1024 * 1024;
const IMAGE_DATA_URL = /^data:image\/(png|jpeg|webp);base64,[A-Za-z0-9+/]+=*$/;

/**
 * @param {{preset: string, overrides: Record<string,string>}} theme
 * @param {string | null} imageDataUrl Imagen de fondo como data URL, o null si no hay.
 * @returns {string} JSON del archivo.
 */
export function buildThemeFile(theme, imageDataUrl = null) {
  return JSON.stringify(
    { type: "qubik-theme", version: THEME_FILE_VERSION, theme: { preset: theme.preset, overrides: theme.overrides ?? {} }, background: imageDataUrl },
    null,
    2,
  );
}

/**
 * Valida un archivo de tema sin aplicar nada. Lanza ValidationError si algo no es válido.
 * `background`: null = el archivo no lleva imagen; undefined = no se menciona (no tocar la actual).
 * @param {string} text
 * @returns {{ theme: {preset: string, overrides: Record<string,string>}, background: string | null | undefined }}
 */
export function parseThemeFile(text) {
  let data;
  try {
    data = JSON.parse(text);
  } catch {
    throw new ValidationError("The file is not valid JSON");
  }
  if (data === null || typeof data !== "object" || data.type !== "qubik-theme") {
    throw new ValidationError("This is not a Qubik theme file");
  }
  if (data.version !== THEME_FILE_VERSION) {
    throw new ValidationError(`Unsupported theme file version: ${String(data.version)}`);
  }
  validateTheme(data.theme, "theme");
  const theme = { preset: data.theme.preset, overrides: { ...(data.theme.overrides ?? {}) } };
  const { background } = data;
  if (background != null && !(typeof background === "string" && background.length <= MAX_IMAGE_CHARS && IMAGE_DATA_URL.test(background))) {
    throw new ValidationError("The background image is not a valid PNG, JPEG or WebP");
  }
  return { theme, background };
}
