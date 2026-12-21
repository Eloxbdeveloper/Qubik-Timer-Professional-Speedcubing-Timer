import test from "node:test";
import assert from "node:assert/strict";
import { buildStickerPalettes, stickerVar, STICKER_VARIABLES } from "../src/domain/stickers.js";
import { validateTheme } from "../src/domain/theme.js";
import { patchStickers } from "../scripts/patch-twisty-stickers.js";

test("sin personalizar no se publica ninguna paleta", () => {
  assert.deepEqual(buildStickerPalettes({}), { pg: {}, cube3D: {} });
});

test("cambiar una cara del cubo completa la paleta de 6 caras y el 3D", () => {
  const { pg, cube3D } = buildStickerPalettes({ [stickerVar("Cube", "U")]: "#123456" });
  assert.equal(pg[6].U, "#123456");
  assert.equal(pg[6].F, "#44ee00"); // el resto conserva el color de cubing.js
  assert.equal(cube3D.U[0], 0x123456);
  assert.equal(Object.keys(pg).length, 1);
});

test("cada grupo usa su nº de caras y los colores se validan", () => {
  const { pg } = buildStickerPalettes({ [stickerVar("Pyraminx", "F")]: "#abcdef", [stickerVar("Megaminx", "U")]: "#000000" });
  assert.deepEqual(Object.keys(pg).sort(), ["12", "4"]);
  assert.equal(STICKER_VARIABLES.length, 6 + 4 + 8 + 12);
  assert.doesNotThrow(() => validateTheme({ preset: "dark", overrides: { "--sticker-cube-u": "#123456" } }));
  assert.throws(() => validateTheme({ preset: "dark", overrides: { "--sticker-cube-u": "red" } }), /#rrggbb/);
});

test("el parche cambia las cadenas de cubing.js y es idempotente", () => {
  const svg = patchStickers("puzzles-dynamic-3x3x3-X.js", '<rect style="fill: white" /><path style="fill: #26f;"/>');
  assert.match(svg, /fill: var\(--sticker-cube-u, white\)/);
  assert.match(svg, /fill: var\(--sticker-cube-b, #26f\);/);
  assert.equal(patchStickers("puzzles-dynamic-3x3x3-X.js", svg), svg);
  const pg = patchStickers("puzzle-geometry-X.js", "this.colors=Xt()[c.length],x");
  assert.match(pg, /__qubikStickers\?\.\[c\.length\]\|\|Xt\(\)\[c\.length\]/);
  assert.equal(patchStickers("puzzles-dynamic-megaminx-X.js", "fill: white;"), "fill: white;");
});
