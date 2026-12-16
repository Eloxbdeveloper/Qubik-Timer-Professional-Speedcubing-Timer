import { ValidationError } from "./errors.js";
import { STICKER_VARIABLES } from "./stickers.js";

/** Presets de tema disponibles. `themeColor` tiñe la barra del navegador. */
export const THEME_PRESETS = Object.freeze({
  dark: Object.freeze({ label: "Dark", themeColor: "#0f0f0f" }),
  light: Object.freeze({ label: "Light", themeColor: "#f3f3f0" }),
});

/**
 * Lista blanca de variables CSS que un usuario puede sobrescribir y su tipo.
 * Cualquier otra variable se rechaza: los valores acaban en CSS.
 */
/** Fuentes elegibles para el cronómetro (pilas locales: la app funciona sin conexión). */
export const TIMER_FONTS = Object.freeze({
  Oxanium: '"Oxanium", sans-serif',
  System: 'system-ui, -apple-system, "Segoe UI", Roboto, sans-serif',
  Mono: 'ui-monospace, "Cascadia Mono", Consolas, monospace',
});

export const THEME_VARIABLES = Object.freeze({
  ...Object.fromEntries(STICKER_VARIABLES.map((name) => [name, "color"])),
  "--accent": "color",
  "--accent-ink": "color",
  "--success": "color",
  "--pb": "color",
  "--danger": "color",
  "--danger-strong": "color",
  "--danger-ink": "color",
  "--text-1": "color",
  "--bg-mid": "color",
  "--panel": "color",
  "--state-hold": "color",
  "--state-ready": "color",
  "--state-error": "color",
  "--state-penalty": "color",
  "--timer-font": { type: "enum", values: Object.values(TIMER_FONTS) },
  "--timer-scale": { type: "number", min: 0.6, max: 1.4 },
  "--timer-decimals-scale": { type: "number", min: 0.4, max: 0.9 },
  "--bg-image-opacity": { type: "number", min: 0, max: 1 },
  "--panel-solid": { type: "number", min: 0, max: 1 },
  "--panel-blur": { type: "number", min: 0, max: 30 },
  "--panel-elevation": { type: "number", min: 0, max: 1 },
  "--panel-surface": { type: "number", min: 0, max: 1 },
  "--frame-inset": { type: "number", min: 0, max: 16 },
  "--radius-scale": { type: "number", min: 0, max: 1.6 },
  "--shadow-scale": { type: "number", min: 0, max: 2 },
  "--border-scale": { type: "number", min: 0, max: 3 },
});

export const DEFAULT_THEME = Object.freeze({ preset: "dark", overrides: Object.freeze({}) });

const HEX_COLOR = /^#[0-9a-f]{6}$/i;

/**
 * Valida un tema `{ preset, overrides }`. Lanza ValidationError si no es válido.
 * @param {unknown} theme
 * @param {string} [label] Prefijo del mensaje (p. ej. "config.theme").
 */
export function validateTheme(theme, label = "theme") {
  if (theme === null || typeof theme !== "object" || Array.isArray(theme)) {
    throw new ValidationError(`${label} must be an object`);
  }
  if (!Object.hasOwn(THEME_PRESETS, theme.preset)) {
    throw new ValidationError(`${label}.preset must be one of: ${Object.keys(THEME_PRESETS).join(", ")}`);
  }
  const overrides = theme.overrides ?? {};
  if (overrides === null || typeof overrides !== "object" || Array.isArray(overrides)) {
    throw new ValidationError(`${label}.overrides must be an object`);
  }
  for (const [name, value] of Object.entries(overrides)) {
    if (!Object.hasOwn(THEME_VARIABLES, name)) {
      throw new ValidationError(`${label}.overrides has unknown variable "${name}"`);
    }
    const spec = THEME_VARIABLES[name];
    if (spec === "color") {
      if (!(typeof value === "string" && HEX_COLOR.test(value))) {
        throw new ValidationError(`${label}.overrides["${name}"] must be a #rrggbb color`);
      }
    } else if (spec.type === "number") {
      const n = Number(value);
      if (typeof value !== "string" || !/^\d+(\.\d+)?$/.test(value) || n < spec.min || n > spec.max) {
        throw new ValidationError(`${label}.overrides["${name}"] must be a number between ${spec.min} and ${spec.max}`);
      }
    } else if (!spec.values.includes(value)) {
      throw new ValidationError(`${label}.overrides["${name}"] must be one of the available fonts`);
    }
  }
}
