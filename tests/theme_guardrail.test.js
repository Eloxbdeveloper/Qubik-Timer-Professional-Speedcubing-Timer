import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";

/**
 * Guardarraíl del sistema de temas: un tema solo redefine variables, así que ningún CSS de
 * componente puede llevar un color literal. Los colores viven en tokens.css y themes.css;
 * los demás archivos usan var(--…), rgb(var(--ink-rgb) / a) o color-mix sobre variables.
 */
const STYLES = path.join(import.meta.dirname, "..", "src", "styles");
const ALLOWED = new Set(["tokens.css", "themes.css"]);
const LITERAL_COLOR = [
  /#[0-9a-f]{3,8}\b/i, // #fff, #1a2b3c
  /\brgba?\(\s*\d/i, // rgb(255 …) con números (rgb(var(--x) / a) sí se permite)
  /\bhsla?\(/i,
  /\b(?:color|background(?:-color)?|border[\w-]*|fill|stroke|outline[\w-]*)\s*:[^;]*\b(?:white|black)\b/i, // colores con nombre
];

const stripComments = (css) => css.replace(/\/\*[\s\S]*?\*\//g, (comment) => comment.replace(/[^\n]/g, " "));

/**
 * Sombras decorativas escritas a mano: un box-shadow que usa --shade-rgb debe venir de un
 * token --shadow-* (tokens.css), porque solo esos obedecen el ajuste de sombras del usuario.
 */
export function findLiteralShadows(css) {
  return [...stripComments(css).matchAll(/box-shadow\s*:[^;]*--shade-rgb[^;]*;/g)].map((m) => m[0].replace(/\s+/g, " "));
}

/** Devuelve las líneas con un color literal, sin contar comentarios. */
export function findLiteralColors(css) {
  return stripComments(css)
    .split("\n")
    .map((text, i) => ({ line: i + 1, text: text.trim() }))
    .filter(({ text }) => LITERAL_COLOR.some((re) => re.test(text)));
}

test("el detector encuentra colores literales y deja pasar los tokens", () => {
  assert.equal(findLiteralColors("a { color: #fff; }").length, 1);
  assert.equal(findLiteralColors("a { background: rgba(0, 0, 0, .4); }").length, 1);
  assert.equal(findLiteralColors("a { border: 1px solid white; }").length, 1);
  assert.equal(findLiteralColors("a { color: var(--text-1); background: rgb(var(--ink-rgb) / .05); }").length, 0);
  assert.equal(findLiteralColors("/* #fff en un comentario */ a { color: var(--x); }").length, 0);
});

test("el detector de sombras deja pasar los tokens y marca las escritas a mano", () => {
  assert.equal(findLiteralShadows("a { box-shadow: var(--shadow-panel); }").length, 0);
  assert.equal(findLiteralShadows("a { box-shadow: 0 0 3px color-mix(in srgb, red 20%, transparent); }").length, 0);
  assert.equal(findLiteralShadows("a { box-shadow:\n 0 0 25px rgb(var(--shade-rgb) / .4),\n inset 0 0 5px red; }").length, 1);
});

test("ninguna sombra decorativa se escribe fuera de tokens.css y themes.css", () => {
  const offenders = [];
  for (const name of fs.readdirSync(STYLES).filter((f) => f.endsWith(".css") && !ALLOWED.has(f))) {
    for (const shadow of findLiteralShadows(fs.readFileSync(path.join(STYLES, name), "utf8"))) offenders.push(`${name}  ${shadow}`);
  }
  assert.deepEqual(offenders, [], `Usa un token --shadow-*:\n${offenders.join("\n")}`);
});

test("ningún CSS de componente lleva colores literales", () => {
  const offenders = [];
  for (const name of fs.readdirSync(STYLES).filter((f) => f.endsWith(".css") && !ALLOWED.has(f))) {
    for (const { line, text } of findLiteralColors(fs.readFileSync(path.join(STYLES, name), "utf8"))) {
      offenders.push(`${name}:${line}  ${text}`);
    }
  }
  assert.deepEqual(offenders, [], `Mueve estos colores a tokens.css:\n${offenders.join("\n")}`);
});
