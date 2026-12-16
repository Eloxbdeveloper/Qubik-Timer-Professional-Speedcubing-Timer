import test from "node:test";
import assert from "node:assert/strict";
import { THEME_GALLERY, presetToTheme, matchPreset } from "../src/domain/theme_presets.js";
import { validateTheme, THEME_PRESETS } from "../src/domain/theme.js";
import { contrastRatio } from "../src/domain/color.js";
import { PANEL_STYLES, matchPanelStyle } from "../src/domain/panel_styles.js";

// Valores de las bases (tokens.css / themes.css) para lo que un preset no redefine
const BASE = {
  dark: { "--bg-mid": "#1a1a1a", "--panel": "#18181c", "--success": "#2ecc71", "--danger": "#e5534b", "--state-hold": "#ffa500", "--state-penalty": "#ff6347" },
  light: { "--bg-mid": "#f3f3f0", "--panel": "#ffffff", "--success": "#137a38", "--danger": "#c2332b", "--state-hold": "#964f00", "--state-penalty": "#b83a0f" },
};

test("la galería tiene ids y etiquetas únicos y las bases primero, sin ajustes", () => {
  assert.ok(THEME_GALLERY.length >= 92);
  assert.equal(new Set(THEME_GALLERY.map((p) => p.id)).size, THEME_GALLERY.length);
  assert.equal(new Set(THEME_GALLERY.map((p) => p.label)).size, THEME_GALLERY.length);
  for (const p of THEME_GALLERY) assert.ok(p.summary.length <= 70, `${p.id}: resumen demasiado largo para la tarjeta`);
  assert.deepEqual(THEME_GALLERY.slice(0, 2).map((p) => [p.id, p.base, Object.keys(p.overrides).length]), [["dark", "dark", 0], ["light", "light", 0]]);
  for (const p of THEME_GALLERY) assert.match(p.id, /^[a-z]+(-[a-z]+)*$/);
});

test("cada preset es un tema válido (base conocida, variables de la lista blanca)", () => {
  for (const p of THEME_GALLERY) {
    assert.ok(Object.hasOwn(THEME_PRESETS, p.base), p.id);
    assert.doesNotThrow(() => validateTheme(presetToTheme(p.id)), p.id);
    assert.ok(p.label && p.summary, p.id);
  }
});

test("cada preset es legible: texto, acento y señales del timer", () => {
  for (const p of THEME_GALLERY) {
    const v = (name) => p.overrides[name] ?? BASE[p.base][name];
    const bg = v("--bg-mid");
    const panel = v("--panel");
    const text = p.overrides["--text-1"] ?? (p.base === "dark" ? "#f1f1f1" : "#15181d");
    const accent = p.overrides["--accent"] ?? (p.base === "dark" ? "#4d9bff" : "#0b5fd6");
    const accentInk = p.overrides["--accent-ink"] ?? (p.base === "dark" ? "#07111f" : "#ffffff");
    const need = (label, a, b, min) => assert.ok(contrastRatio(a, b) >= min, `${p.id}: ${label} ${contrastRatio(a, b).toFixed(2)} < ${min}`);
    need("texto/fondo", text, bg, 7);
    need("texto/panel", text, panel, 7);
    need("acento/fondo", accent, bg, 4.5);
    need("acento/panel", accent, panel, 4.5);
    need("tinta/acento", accentInk, accent, 4.5);
    const pb = p.overrides["--pb"] ?? v("--success");
    for (const [label, color] of [["mejor tiempo", pb], ["listo", p.overrides["--state-ready"] ?? v("--success")], ["peligro", v("--danger")], ["error", p.overrides["--state-error"] ?? v("--danger")], ["mantener", v("--state-hold")], ["penalización", v("--state-penalty")]]) {
      need(label + "/fondo", color, bg, 4.5);
    }
    // medidos en la app (tarjetas y pie sobre el panel): la media y "mantener" necesitan margen sobre el panel
    need("mantener/panel", v("--state-hold"), panel, 4.6);
    need("exito/panel", v("--success"), panel, 4.6);
  }
});

test("presetToTheme devuelve una copia y matchPreset reconoce cada preset o 'personalizado'", () => {
  for (const p of THEME_GALLERY) assert.equal(matchPreset(presetToTheme(p.id)), p.id);
  const mint = presetToTheme("mint");
  mint.overrides["--accent"] = "#112233";
  assert.equal(matchPreset(mint), null);
  assert.equal(matchPreset({ preset: "dark", overrides: { "--timer-scale": "1.2" } }), null);
  assert.equal(presetToTheme("nope"), undefined);
  assert.notEqual(presetToTheme("mint").overrides, presetToTheme("mint").overrides);
});

test("cada preset declara su estilo de panel y las pilas de valores lo respetan", () => {
  const ids = PANEL_STYLES.map((s) => s.id);
  for (const p of THEME_GALLERY) {
    assert.ok(ids.includes(p.style), `${p.id}: estilo desconocido`);
    const found = matchPanelStyle(p.overrides);
    // Glass admite variantes (más desenfoque o sombra): solo se exige que no parezca otro estilo
    if (p.style === "glass") assert.ok(found === "glass" || found === null, `${p.id}: dice Glass pero es ${found}`);
    else assert.equal(found, p.style, `${p.id}: sus valores no son del estilo ${p.style}`);
  }
});

test("hay diez presets de cada estilo nuevo, de ambas bases, y Flat y Solid ya no existen", () => {
  for (const id of ["tone", "soft", "rows", "framed", "outline"]) {
    const list = THEME_GALLERY.filter((p) => p.style === id);
    assert.ok(list.length >= 10, `${id}: ${list.length}`);
    assert.ok(list.some((p) => p.base === "dark") && list.some((p) => p.base === "light"), `${id}: falta una base`);
  }
  for (const p of THEME_GALLERY) assert.ok(!(p.overrides["--panel-solid"] === "0.6"), `${p.id}: usa el antiguo Flat`);
});

test("Tone y Soft dejan ver el escalón entre panel y fondo", () => {
  for (const p of THEME_GALLERY.filter((x) => x.style === "tone" || x.style === "soft")) {
    const bg = p.overrides["--bg-mid"], panel = p.overrides["--panel"];
    assert.ok(contrastRatio(panel, bg) >= 1.05, `${p.id}: escalón ${contrastRatio(panel, bg).toFixed(2)}`);
  }
});
