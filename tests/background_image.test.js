import test from "node:test";
import assert from "node:assert/strict";
import { checkBackgroundFile, BackgroundError, MAX_BYTES } from "../src/utils/background_image.js";
import { validateTheme } from "../src/domain/theme.js";

test("acepta PNG, JPEG y WebP dentro del límite", () => {
  for (const type of ["image/png", "image/jpeg", "image/webp"]) {
    assert.doesNotThrow(() => checkBackgroundFile({ type, size: 1000 }));
  }
});

test("rechaza otros tipos y archivos demasiado grandes", () => {
  assert.throws(() => checkBackgroundFile({ type: "image/svg+xml", size: 10 }), BackgroundError);
  assert.throws(() => checkBackgroundFile({ type: "text/html", size: 10 }), /PNG, JPEG or WebP/);
  assert.throws(() => checkBackgroundFile({ type: "image/png", size: MAX_BYTES + 1 }), /too large/);
});

test("la opacidad del fondo es un número entre 0 y 1", () => {
  assert.doesNotThrow(() => validateTheme({ preset: "dark", overrides: { "--bg-image-opacity": "0.25" } }));
  assert.throws(() => validateTheme({ preset: "dark", overrides: { "--bg-image-opacity": "2" } }), /between 0 and 1/);
});
