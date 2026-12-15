import { THEME_PRESETS, DEFAULT_THEME } from "../domain/theme.js";
import { setSmallDecimals } from "./timer_decimals.js";
import { buildStickerPalettes } from "../domain/stickers.js";

const MIRROR_KEY = "qubik-theme"; // lo lee src/theme-boot.js antes del primer pintado

/**
 * Publica las paletas de pegatinas para el bundle de cubing.js (ver scripts/patch-twisty-stickers.js).
 * Los visores 3D leen la paleta al crearse, así que si cambió se avisa para recrearlos.
 */
function publishStickers(overrides) {
  const { pg, cube3D } = buildStickerPalettes(overrides);
  const next = JSON.stringify({ pg, cube3D });
  const changed = next !== globalThis.__qubikStickersKey;
  globalThis.__qubikStickersKey = next;
  globalThis.__qubikStickers = pg;
  globalThis.__qubikCube3D = cube3D;
  if (changed) document.dispatchEvent(new Event("qubik:stickers"));
}

/**
 * Aplica un tema ya validado: preset en `data-theme`, ajustes del usuario como
 * variables inline sobre <html>, `theme-color` del navegador y espejo en localStorage.
 * @param {{preset: string, overrides?: Record<string, string>}} [theme]
 */
export function applyTheme(theme = DEFAULT_THEME) {
  const root = document.documentElement;
  const preset = THEME_PRESETS[theme.preset] ? theme.preset : DEFAULT_THEME.preset;
  const overrides = theme.overrides ?? {};

  for (const name of [...root.style]) {
    if (name.startsWith("--")) root.style.removeProperty(name);
  }
  root.dataset.theme = preset;
  for (const [name, value] of Object.entries(overrides)) root.style.setProperty(name, value);

  publishStickers(overrides);
  setSmallDecimals("--timer-decimals-scale" in overrides);
  document.querySelector('meta[name="theme-color"]')?.setAttribute("content", THEME_PRESETS[preset].themeColor);
  try {
    localStorage.setItem(MIRROR_KEY, JSON.stringify({ preset, overrides }));
  } catch {
    // Almacenamiento no disponible (modo privado): el tema se aplica igualmente.
  }
}
