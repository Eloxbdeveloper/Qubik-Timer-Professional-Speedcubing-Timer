# Tokens de diseño y temas

Fuente única: [`tokens.css`](tokens.css) (tema oscuro, `:root`) y [`themes.css`](themes.css) (el resto de presets).
Un tema solo redefine variables; ningún otro CSS lleva colores, radios, sombras ni fuentes escritos a mano.
Lo comprueba `tests/theme_guardrail.test.js`: falla si aparece un `#fff`, un `rgb(0 0 0 / …)` o un color con nombre
fuera de esos dos archivos.

## Cómo crear un tema

1. En `themes.css`, copia el bloque `[data-theme="light"]`, cambia el nombre y redefine solo lo que difiera.
   Los fondos, el texto secundario, el vidrio de los diálogos y los estados `soft/line` se **derivan** de las entradas
   (`color-mix` en OKLCH), así que normalmente bastan unas 20 líneas:

   ```css
   [data-theme="sepia"] {
       color-scheme: light;
       --ink-rgb: 52 38 24;        /* tinta de los neutros: rgb(var(--ink-rgb) / .08) */
       --shade-rgb: 52 38 24;      /* sombra */
       --bg-mid: #f1e8d8;          /* de aquí salen --bg-top, --bg-bottom y los selects */
       --bg-lift: 35%;             /* cuánto se aclara/oscurece el degradado */
       --bg-sink: 6%;
       --text-1: #2b2015;          /* --text-2 y --text-3 se derivan */
       --panel: #fbf6ec;           /* fondo de diálogos y menús */
       --accent: #8a4b12;
       --accent-ink: #ffffff;
       --danger: #a8321f;
       --danger-strong: #a8321f;
       --success: #2f6b2a;
       --state-hold: #964f00;      /* en un tema claro, los estados, el aviso y las medallas */
       --state-penalty: #b83a0f;   /* también se oscurecen para mantener 4.5:1 */
       --warn: #8a5300;
       --medal-gold: #856300;
       --select-arrow: url("…%232b2015…");   /* flecha de los selects: copia la de tokens.css con tu color */
   }
   ```
2. Registra el preset en `THEME_PRESETS` (`src/domain/theme.js`) con su etiqueta y el `themeColor` de la barra del
   navegador. Para que además salga en la galería de Settings, añade una entrada en `THEME_GALLERY` (ver abajo).
3. Comprueba el contraste: texto principal ≥ 4.5:1 sobre fondo y diálogos, estados del timer ≥ 3:1.
   `src/domain/color.js` tiene `contrastRatio` para hacerlo en un test.

## Galería de temas (Settings > Themes)

Los 92 temas de la galería (Dark, Light y 90 más) **no llevan CSS propio**. Cada uno es una entrada de datos en
`THEME_GALLERY` (`src/domain/theme_presets.js`): una base (`dark` o `light`) más un mapa de `overrides` con las mismas
variables que el usuario puede cambiar a mano. Elegir una tarjeta guarda `{ preset: base, overrides }`; por eso
cualquier tema se puede retocar después en Colors, Style, Timer y Stickers, y la galería marca "Custom" cuando los
valores ya no coinciden con ninguna entrada (`matchPreset`).

Cuándo usar cada vía:

| Quiero… | Hazlo en |
|---|---|
| Otra combinación de colores y estilo sobre la tinta clara u oscura existente | Una entrada nueva en `THEME_GALLERY` (datos, sin CSS) |
| Cambiar la tinta de los neutros, las sombras o los derivados (`--ink-rgb`, `--shade-rgb`, medallas, `--warn`) | Un bloque nuevo en `themes.css` (ver arriba); esas variables no están en la lista blanca |

Añadir una entrada:

```js
entry("sepia", "Sepia", "light", "Warm paper · brown accent", {
    "--bg-mid": "#f1e8d8",
    "--panel": "#fbf6ec",
    "--text-1": "#2b2015",
    "--accent": "#8a4b12",
    "--accent-ink": "#ffffff",
}),
```

- `id` en minúsculas con guiones; `label` y `summary` en inglés y breves (el resumen cabe en dos líneas de tarjeta).
- Un preset **claro** con fondo de color necesita señales más oscuras: ajusta `--state-hold`, `--success` y `--pb`.
  Los fondos de color medio (tonos saturados) lo exigen sobre todo en `--text-3`, que se deriva de la tinta y no se
  puede cambiar: si las etiquetas tenues no llegan a 4.5:1, oscurece (o aclara) el fondo y el panel.
- Estilo de panel: cada entrada declara su `style` (sexto argumento de `entry`, `glass` por defecto) y sus valores tienen que
  coincidir con ese estilo (ver "Estilos de panel"). La galería agrupa por estilo y luego por base.
- Fuente del timer: usa `TIMER_FONTS.Mono` o `TIMER_FONTS.System`, no el nombre (la lista blanca guarda la pila CSS).
- `tests/theme_presets.test.js` valida cada entrada (ids y etiquetas únicos, lista blanca, texto ≥ 7:1, acento y
  señales ≥ 4.5:1, "mantener" y éxito ≥ 4.6:1 sobre el panel). Esos cálculos parten del panel y del fondo; los
  contrastes sobre tarjetas y vidrio se midieron en la app, así que tras añadir uno compruébalo con solves reales.

## Ajustes del usuario (Settings > Appearance)

El usuario no escribe CSS: elige valores y la app los guarda en `config.theme = { preset, overrides }`.
`overrides` es un mapa `--variable → valor` validado contra la lista blanca `THEME_VARIABLES`
(`src/domain/theme.js`); cualquier otra variable, o un valor mal formado, se rechaza (los valores acaban en CSS).

| Ajuste | Variables | Tipo |
|---|---|---|
| Colores | `--text-1`, `--bg-mid`, `--panel`, `--accent`, `--accent-ink`, `--pb`, `--success`, `--danger`, `--danger-strong`, `--danger-ink`, `--state-hold/-ready/-error/-penalty` | `#rrggbb` |
| Estilo | `--panel-solid` (0–1), `--panel-blur` (0–30), `--panel-elevation` (0–1), `--panel-surface` (0–1), `--frame-inset` (0–16), `--radius-scale` (0–1.6), `--shadow-scale` (0–2), `--border-scale` (0–3) | número |
| Timer | `--timer-font` (3 pilas locales), `--timer-scale` (0.6–1.4), `--timer-decimals-scale` (0.4–0.9) | enum / número |
| Fondo | `--bg-image-opacity` (0–1). La imagen vive en IndexedDB, no en la configuración | número |
| Pegatinas | `--sticker-<grupo>-<cara>` (30 variables, ver `src/domain/stickers.js`) | `#rrggbb` |

`applyTheme` (`src/utils/theme.js`) pone el preset en `data-theme`, las variables en línea sobre `<html>`, y deja un
espejo en `localStorage` que `src/theme-boot.js` aplica antes del primer pintado (sin parpadeo).

El tema completo, imagen incluida, se comparte con Export/Import (`src/domain/theme_file.js`). El respaldo general de
datos no incluye la imagen de fondo.

## Tokens

| Grupo | Tokens | Uso |
|---|---|---|
| Base neutra | `--ink-rgb`, `--shade-rgb` | Los neutros se escriben `rgb(var(--ink-rgb) / .08)`. Un tema claro los oscurece. |
| Fondo | `--bg-mid` (entrada), `--bg-lift/-sink`, `--bg-top/-bottom`, `--bg-app`, `--surface-control` | Fondo de la app, barra lateral, selects. Todo sale de `--bg-mid`. |
| Texto | `--text-1` (entrada), `--text-2/3` | Principal, secundario y atenuado; mezclas de `--text-1` sobre el fondo. |
| Intención | `--accent`, `--accent-ink`, `--accent-soft/-line`, `--danger*`, `--success*`, `--pb`, `--warn*`, `--medal-gold/-silver/-bronze` | Acento, peligro, éxito, mejor tiempo y podio. Los `soft/line` se derivan. |
| Señales del timer | `--state-hold`, `--state-ready`, `--state-error`, `--state-penalty` | Convención del speedcubing; las usa también el JS del cronómetro. |
| Vidrio | `--screen-panel-bg`, `--screen-panel-blur`, `--panel`, `--glass-2-bg`, `--glass-solid`, `--glass-border`, `--glass-blur`, `--glass-shadow`, `--scrim`, `--scrim-blur`, `--panel-blur`, `--panel-solid` | Paneles de pantalla y diálogos. Cubo, tiempos y estadísticas comparten `--screen-panel-bg/-blur`, borde `--edge-faint` y no llevan sombra: para cambiar los tres a la vez, cambia esos tokens. Diálogos, barra lateral, hojas de móvil, toast y entrada manual comparten `--glass-2-bg` (88 % del panel con Glass, 100 % con un estilo opaco) y `--glass-blur` (= `--panel-blur`), así que el ajuste Panels y Glass blur de Style los gobierna a todos. |
| Sombras | `--shadow-scale` (entrada), `--shadow-nav/-glow/-glow-soft/-sticker/-pill`, `--glass-shadow` | Cada sombra decorativa es un token que multiplica tamaño y opacidad por `--shadow-scale` (0 = sin sombra). Un tema cambia el nivel base reescribiendo la opacidad dentro del token (el claro usa 0.18 en `--glass-shadow`). Nunca se escribe un `box-shadow` con `--shade-rgb` fuera de `tokens.css`/`themes.css`: un test lo impide. Anillos de foco y de estado no escalan. |
| Bordes | `--border-scale` (entrada), `--edge-alpha`, `--edge-faint-alpha`, `--edge-hover-alpha`, `--edge`, `--edge-faint`, `--edge-hover` | Bordes neutros de contenedores (paneles, diálogos, tarjetas, navbar) y sus separadores. Un tema fija las tres alfas base (`--edge-alpha` .08 oscuro, .12 claro); el usuario las multiplica con `--border-scale`. Los bordes de controles usan `--line-1/2` y no escalan. |
| Controles | `--fill-1/2/3`, `--line-1/2`, `--select-arrow` | Relleno y borde de botones, inputs y selects en reposo, hover y pulsado; flecha de los selects. Su borde no se puede quitar (accesibilidad). |
| Forma | `--radius-scale`, `--radius-btn`, `--radius-dialog`, `--radius-panel`, `--radius-pill`, `--hit-min` | Un radio por rol; los tres primeros escalan con `--radius-scale`. |
| Timer | `--timer-font`, `--timer-scale`, `--timer-decimals-scale` | Fuente, zoom y tamaño de los decimales. |
| Tipografía | `--font-display`, `--font-body`, `--font-mono` | Oxanium (títulos y tiempos), sistema (cuerpo), monoespaciada (scramble). |
| Movimiento | `--dur-fast`, `--dur-med`, `--ease` | Duraciones y curva. |
| Foco | `--focus-ring` | Anillo de foco global. |

## Pegatinas
Los colores de los puzzles no son tokens de la app: viven dentro del bundle de cubing.js, que se parchea con
`scripts/patch-twisty-stickers.js` (lo ejecuta `npm run build:vendor`). El 2D del cubo lee `--sticker-cube-*`; el 3D y
los puzzles de PuzzleGeometry leen la paleta que publica `applyTheme`. Sin personalizar se conservan los colores de
cubing.js. Límites: el 2D de Megaminx y el Clock no son editables, y el panel de controles del visor (iconos en base64)
sigue oscuro en todos los temas.

## Componentes
- Botones: `buttons.css` (`.btn` y variantes `--primary`, `--danger`, `--danger-ghost`, `--ghost`, `--icon`, `--sm`, estado `.is-active`).
- Vidrio de diálogos: un solo bloque al inicio de `modals.css`.
- Estilos de panel (`src/domain/panel_styles.js`): un estilo es un **paquete de variables**, no una clase. Elegirlo escribe todas
  las de `PANEL_VARIABLES` (`fullStyleVars`), así no queda nada del estilo anterior; Glass las borra. `matchPanelStyle`
  reconoce el estilo por los valores (no mira `--border-scale`, para que el control Borders no lo desmarque) y devuelve
  `null` (Custom) si ningún paquete encaja.

  | Estilo | `--panel-solid` | `--panel-blur` | `--shadow-scale` | otros |
  |---|---|---|---|---|
  | Glass | 0 | 14 | 1 | (valores de fábrica) |
  | Tone | 1 | 0 | 0 | `--border-scale` 0: solo el escalón de tono separa panel y fondo |
  | Soft | 1 | 0 | 1 | `--panel-elevation` 1 (sombra difusa), `--border-scale` 0 |
  | Rows | 1 | 0 | 0 | `--panel-surface` 0.35: el contenedor es un velo y cada solve una tarjeta (`--row-bg*`) |
  | Framed | 1 | 0 | 0 | `--panel-surface` 0, `--frame-inset` 8: una hoja dentro de un marco tintado (`--frame-bg`) |
  | Outline | 0 | 0 | 0 | `--border-scale` 2.5: paneles vacíos con borde grueso |

  Tokens nuevos: `--dialog-solid` (= max de `--panel-solid` y `1 − blur/14`: sin desenfoque los diálogos y el velo son opacos),
  `--panel-elevation` y `--panel-elevation-alpha` (sombra de los paneles de pantalla), `--panel-surface` y `--row-lift`
  (cuánto del panel llega al contenedor y a las filas), `--frame-inset`, `--frame-on`, `--frame-bg`, `--frame-layer` y
  `--sheet-fill` (Framed: el marco pinta el `body` y `.contenedor::before` es la hoja; la barra lateral toma el tono del
  marco). Con `--frame-inset` 0 todo es transparente y el layout no cambia.
- Framed: el marco es `--bg-mid` aclarado un 8 % hacia la tinta, y la hoja es `--panel`. En un tema **oscuro** la hoja debe ser
  más oscura que el marco; en uno claro, más clara.
- Estilo de panel en los modales: `--glass-2-bg` va de `--dialog-floor` (Glass: 60 %, 80 % en los temas claros) a 100 % (Solid) según `--panel-solid`. El velo `--scrim` va de `--scrim-glass` a `--scrim-solid` con el mismo control, así que con Glass se ve la pantalla detrás y con Solid no. La hoja de estadísticas de móvil usa un suelo del 80 %.
- Clases que usa el JS como enganche y no deben renombrarse: `.btn2`, `.btn-penalty-plus2`, `.btn-penalty-dnf`, `.btn-delete-current`, `.masdos`, `.dnf`, `.delete`, `.confirm-title/-detail/-msg`, `.btn_confirm_cancel/-delete`.
