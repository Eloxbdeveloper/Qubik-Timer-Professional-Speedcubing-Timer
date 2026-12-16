/**
 * Estilos de panel: cada uno es un paquete de variables del tema (no CSS suelto).
 * El estilo se reconoce por --panel-solid, --panel-blur, --shadow-scale, --panel-elevation y --panel-surface; el borde se aplica al elegir
 * pero no cuenta para reconocerlo, así que el deslizador Borders no desmarca el estilo.
 * Glass es el predeterminado: no lleva variables, elegirlo las borra.
 */
export const PANEL_DEFAULTS = Object.freeze({ "--panel-solid": "0", "--panel-blur": "14", "--shadow-scale": "1", "--panel-elevation": "0", "--panel-surface": "1" });
export const PANEL_VARIABLES = Object.freeze([...Object.keys(PANEL_DEFAULTS), "--border-scale"]);

export const PANEL_STYLES = Object.freeze([
  { id: "glass", label: "Glass", summary: "Translucent, soft blur", vars: {} },
  { id: "tone", label: "Tone", summary: "One step off the ground, no border", vars: { "--panel-solid": "1", "--panel-blur": "0", "--shadow-scale": "0", "--border-scale": "0" } },
  { id: "soft", label: "Soft", summary: "Opaque, diffuse shadow, no border", vars: { "--panel-solid": "1", "--panel-blur": "0", "--shadow-scale": "1", "--panel-elevation": "1", "--border-scale": "0" } },
  { id: "rows", label: "Rows", summary: "Faint panel, each solve a card", vars: { "--panel-solid": "1", "--panel-blur": "0", "--shadow-scale": "0", "--panel-surface": "0.35" } },
  { id: "outline", label: "Outline", summary: "Same as the ground, 1px edge", vars: { "--panel-solid": "0", "--panel-blur": "0", "--shadow-scale": "0", "--border-scale": "2.5" } },
]);

/** Id del estilo cuyos valores coinciden con los overrides del tema, o null (p. ej. un tema importado). */
export function matchPanelStyle(overrides) {
  const same = (style, name) => Number(overrides[name] ?? PANEL_DEFAULTS[name]) === Number(style.vars[name] ?? PANEL_DEFAULTS[name]);
  return PANEL_STYLES.find((style) => Object.keys(PANEL_DEFAULTS).every((name) => same(style, name)))?.id ?? null;
}
