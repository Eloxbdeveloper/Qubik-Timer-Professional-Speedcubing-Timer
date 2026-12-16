import { test } from "node:test";
import assert from "node:assert/strict";

import { validateTheme, DEFAULT_THEME } from "../src/domain/theme.js";
import { validateImportPayload } from "../src/domain/export/import_validator.js";

test("el tema por defecto es válido", () => {
  assert.doesNotThrow(() => validateTheme(DEFAULT_THEME));
});

test("acepta preset conocido con ajustes de color válidos", () => {
  assert.doesNotThrow(() => validateTheme({ preset: "light", overrides: { "--accent": "#FF8800" } }));
});

test("rechaza preset desconocido, variable fuera de la lista y color mal formado", () => {
  assert.throws(() => validateTheme({ preset: "neon", overrides: {} }), /preset must be one of/);
  assert.throws(() => validateTheme({ preset: "dark", overrides: { "--evil": "#ffffff" } }), /unknown variable "--evil"/);
  assert.throws(() => validateTheme({ preset: "dark", overrides: { "--accent": "red; background:url(x)" } }), /#rrggbb/);
  assert.throws(() => validateTheme({ preset: "dark", overrides: { "--accent": "#fff" } }), /#rrggbb/);
  assert.throws(() => validateTheme(null), /must be an object/);
  assert.throws(() => validateTheme({ preset: "dark", overrides: [] }), /overrides must be an object/);
});

test("la importación valida config.theme", () => {
  const base = { version: 1, sessions: [], solves: [] };
  const withTheme = (theme) => ({ ...base, settings: { config: { theme } } });
  assert.throws(
    () => validateImportPayload(withTheme({ preset: "dark", overrides: { "--accent": "nope" } })),
    /config\.theme\.overrides\["--accent"\] must be a #rrggbb color/,
  );
});

import { contrastRatio, readableInk, hexToRgb } from "../src/domain/color.js";

test("contrastRatio da los valores de referencia WCAG", () => {
  assert.equal(contrastRatio("#000000", "#ffffff").toFixed(1), "21.0");
  assert.equal(contrastRatio("#777777", "#777777").toFixed(1), "1.0");
});

test("readableInk elige texto claro u oscuro según el fondo", () => {
  assert.equal(readableInk("#4d9bff"), "#07111f");
  assert.equal(readableInk("#0b5fd6"), "#ffffff");
});

test("hexToRgb rechaza colores mal formados", () => {
  assert.deepEqual(hexToRgb("#ff8800"), [255, 136, 0]);
  assert.throws(() => hexToRgb("red"), RangeError);
});

test("los ajustes del editor (acento con su texto) pasan la validación", () => {
  assert.doesNotThrow(() =>
    validateTheme({ preset: "dark", overrides: { "--accent": "#ff8800", "--accent-ink": "#07111f", "--pb": "#00ff00", "--panel": "#101010" } }),
  );
});

import { TIMER_FONTS } from "../src/domain/theme.js";

test("valida fuente y tamaño del timer", () => {
  assert.doesNotThrow(() =>
    validateTheme({ preset: "dark", overrides: { "--timer-font": TIMER_FONTS.Mono, "--timer-scale": "1.25", "--timer-decimals-scale": "0.6" } }),
  );
  assert.throws(() => validateTheme({ preset: "dark", overrides: { "--timer-scale": "3" } }), /between 0.6 and 1.4/);
  assert.throws(() => validateTheme({ preset: "dark", overrides: { "--timer-scale": "1; color:red" } }), /between/);
  assert.throws(() => validateTheme({ preset: "dark", overrides: { "--timer-font": "Comic Sans" } }), /available fonts/);
});

test("valida el estilo de paneles y el radio", () => {
  assert.doesNotThrow(() =>
    validateTheme({ preset: "dark", overrides: { "--panel-solid": "0.6", "--panel-blur": "0", "--radius-scale": "1.5" } }),
  );
  assert.throws(() => validateTheme({ preset: "dark", overrides: { "--panel-blur": "99" } }), /between 0 and 30/);
  assert.throws(() => validateTheme({ preset: "dark", overrides: { "--radius-scale": "-1" } }), /between/);
  assert.doesNotThrow(() => validateTheme({ preset: "dark", overrides: { "--shadow-scale": "0" } }));
  assert.doesNotThrow(() => validateTheme({ preset: "dark", overrides: { "--shadow-scale": "2" } }));
  assert.throws(() => validateTheme({ preset: "dark", overrides: { "--shadow-scale": "2.5" } }), /between/);
  assert.doesNotThrow(() => validateTheme({ preset: "dark", overrides: { "--border-scale": "3" } }));
  assert.throws(() => validateTheme({ preset: "dark", overrides: { "--border-scale": "3.5" } }), /between/);
});
