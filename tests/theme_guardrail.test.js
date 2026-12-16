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
  assert.equal(findLiteralShadows("a { box-shadow: var(--shadow-nav); }").length, 0);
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

/**
 * El ajuste "Panels" y "Glass blur" de Style solo llega a diálogos, barra lateral y hojas de móvil si el vidrio
 * deriva de --panel-solid y --panel-blur, y ningún CSS escribe un desenfoque en píxeles.
 */
test("el vidrio de diálogos y barra obedece el estilo de panel", () => {
  const tokens = stripComments(fs.readFileSync(path.join(STYLES, "tokens.css"), "utf8"));
  assert.match(tokens, /--dialog-solid:[^;]*--panel-solid/, "--dialog-solid debe derivar de --panel-solid");
  assert.match(tokens, /--glass-2-bg:[^;]*--dialog-solid/, "--glass-2-bg debe derivar de --dialog-solid");
  assert.match(tokens, /--glass-blur:[^;]*--panel-blur/, "--glass-blur debe derivar de --panel-blur");
  assert.match(tokens, /--glass-2-bg:[^;]*--dialog-floor/, "--glass-2-bg parte del suelo --dialog-floor");
  assert.match(tokens, /--scrim:[^;]*--dialog-solid/, "el velo detrás del modal cambia con el estilo de panel");
  const literal = [];
  for (const file of fs.readdirSync(STYLES).filter((f) => f.endsWith(".css") && f !== "base.css" && f !== "tokens.css")) {
    const css = stripComments(fs.readFileSync(path.join(STYLES, file), "utf8"));
    for (const m of css.matchAll(/backdrop-filter\s*:\s*blur\(\s*[\d.]+px\s*\)\s*;/g)) literal.push(`${file}: ${m[0]}`);
  }
  assert.deepEqual(literal, [], "usa blur(var(--glass-blur)) o var(--screen-panel-blur), no píxeles");
  const navbar = stripComments(fs.readFileSync(path.join(STYLES, "navbar.css"), "utf8"));
  assert.match(navbar, /background:\s*var\(--glass-2-bg\)/, "la barra lateral usa la superficie de diálogo");
});
