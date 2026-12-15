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
