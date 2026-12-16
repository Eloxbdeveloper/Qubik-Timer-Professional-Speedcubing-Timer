import test from "node:test";
import assert from "node:assert/strict";
import { PANEL_STYLES, PANEL_VARIABLES, fullStyleVars, matchPanelStyle } from "../src/domain/panel_styles.js";
import { THEME_VARIABLES, validateTheme } from "../src/domain/theme.js";

test("cada estilo usa solo variables permitidas del tema y es un tema válido", () => {
  for (const style of PANEL_STYLES) {
    for (const name of Object.keys(style.vars)) assert.ok(name in THEME_VARIABLES, `${style.id}: ${name} no está en la lista blanca`);
    assert.doesNotThrow(() => validateTheme({ preset: "dark", overrides: style.vars }), style.id);
  }
  for (const name of PANEL_VARIABLES) assert.ok(name in THEME_VARIABLES, name);
});

test("ids y nombres únicos, resumen corto", () => {
  assert.equal(new Set(PANEL_STYLES.map((s) => s.id)).size, PANEL_STYLES.length);
  assert.equal(new Set(PANEL_STYLES.map((s) => s.label)).size, PANEL_STYLES.length);
  for (const s of PANEL_STYLES) assert.ok(s.summary.length <= 40, s.id);
});

test("cada estilo se reconoce a sí mismo y ningún otro lo confunde", () => {
  for (const style of PANEL_STYLES) assert.equal(matchPanelStyle(style.vars), style.id);
});

test("sin overrides es Glass; el borde suelto no cambia el estilo", () => {
  assert.equal(matchPanelStyle({}), "glass");
  assert.equal(matchPanelStyle({ "--border-scale": "2" }), "glass");
  assert.equal(matchPanelStyle({ "--panel-solid": "1", "--panel-blur": "0", "--shadow-scale": "0", "--border-scale": "1" }), "tone");
});

test("valores que no son de ningún estilo dan null (Custom)", () => {
  assert.equal(matchPanelStyle({ "--panel-blur": "22" }), null);
  assert.equal(matchPanelStyle({ "--panel-solid": "0.6", "--panel-blur": "0", "--shadow-scale": "0" }), null);
});

test("elegir un estilo escribe todas las variables, así no queda nada del estilo anterior", () => {
  for (const style of PANEL_STYLES) {
    const full = fullStyleVars(style);
    assert.deepEqual(Object.keys(full).sort(), [...PANEL_VARIABLES].sort());
    assert.equal(matchPanelStyle(full), style.id);
  }
  const fromSoft = { ...fullStyleVars(PANEL_STYLES.find((s) => s.id === "soft")), ...fullStyleVars(PANEL_STYLES.find((s) => s.id === "tone")) };
  assert.equal(matchPanelStyle(fromSoft), "tone");
});
