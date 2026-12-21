import test from "node:test";
import assert from "node:assert/strict";
import { buildThemeFile, parseThemeFile } from "../src/domain/theme_file.js";
import { ValidationError } from "../src/domain/errors.js";

const THEME = { preset: "light", overrides: { "--accent": "#ff8800", "--sticker-cube-u": "#123456", "--timer-scale": "1.2", "--shadow-scale": "0", "--border-scale": "2.5" } };
const IMAGE = "data:image/webp;base64,UklGRhoAAABXRUJQVlA4TA0AAAAvAAAAEAcQERGIiP4HAA==";

test("ida y vuelta: exportar e importar devuelve el mismo tema e imagen", () => {
  const parsed = parseThemeFile(buildThemeFile(THEME, IMAGE));
  assert.deepEqual(parsed.theme, THEME);
  assert.equal(parsed.background, IMAGE);
});

test("sin imagen el archivo dice null; un archivo sin la clave no toca la imagen", () => {
  assert.equal(parseThemeFile(buildThemeFile(THEME)).background, null);
  const raw = JSON.parse(buildThemeFile(THEME));
  delete raw.background;
  assert.equal(parseThemeFile(JSON.stringify(raw)).background, undefined);
});

test("rechaza archivos que no son un tema, versiones y variables desconocidas", () => {
  const ok = JSON.parse(buildThemeFile(THEME));
  assert.throws(() => parseThemeFile("no json"), ValidationError);
  assert.throws(() => parseThemeFile("{}"), /not a Qubik theme/);
  assert.throws(() => parseThemeFile(JSON.stringify({ ...ok, version: 9 })), /version/);
  assert.throws(() => parseThemeFile(JSON.stringify({ ...ok, theme: { preset: "dark", overrides: { "--evil": "#000000" } } })), /unknown variable/);
  assert.throws(() => parseThemeFile(JSON.stringify({ ...ok, theme: { preset: "dark", overrides: { "--accent": "url(x)" } } })), /#rrggbb/);
  assert.throws(() => parseThemeFile(JSON.stringify({ ...ok, theme: { preset: "dark", overrides: { "--shadow-scale": "5" } } })), /between 0 and 2/);
  assert.throws(() => parseThemeFile(JSON.stringify({ ...ok, theme: { preset: "dark", overrides: { "--border-scale": "-1" } } })), /between 0 and 3/);
});

test("rechaza imágenes que no son data URL de PNG, JPEG o WebP", () => {
  const ok = JSON.parse(buildThemeFile(THEME));
  for (const bad of ["https://example.com/a.png", "data:image/svg+xml;base64,PHN2Zz4=", "data:text/html;base64,PGI+", 42]) {
    assert.throws(() => parseThemeFile(JSON.stringify({ ...ok, background: bad })), /background image/);
  }
});
