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

/** Devuelve las líneas con un color literal, sin contar comentarios. */
export function findLiteralColors(css) {
  const clean = css.replace(/\/\*[\s\S]*?\*\//g, (comment) => comment.replace(/[^\n]/g, " "));
  return clean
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

test("ningún CSS de componente lleva colores literales", () => {
  const offenders = [];
  for (const name of fs.readdirSync(STYLES).filter((f) => f.endsWith(".css") && !ALLOWED.has(f))) {
    for (const { line, text } of findLiteralColors(fs.readFileSync(path.join(STYLES, name), "utf8"))) {
      offenders.push(`${name}:${line}  ${text}`);
    }
  }
  assert.deepEqual(offenders, [], `Mueve estos colores a tokens.css:\n${offenders.join("\n")}`);
});
