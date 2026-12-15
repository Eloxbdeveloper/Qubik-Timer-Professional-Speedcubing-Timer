# Tokens de diseño

Fuente única: [`tokens.css`](tokens.css). Un tema nuevo solo redefine estas variables
(por ejemplo bajo `[data-theme="..."]`); ningún otro archivo debe llevar colores,
radios, sombras ni fuentes escritos a mano.

| Grupo | Tokens | Uso |
|---|---|---|
| Base neutra | `--ink-rgb`, `--shade-rgb` | Los neutrales se escriben `rgb(var(--ink-rgb) / .08)`. Un tema claro invierte estos dos. |
| Fondo | `--bg-top/-mid/-bottom`, `--bg-app`, `--nav-bg`, `--surface-control` | Fondo de la app, barra lateral, selects. |
| Texto | `--text-1/2/3` | Principal, secundario, atenuado (4.5:1 mínimo). |
| Intención | `--accent`, `--accent-ink`, `--accent-soft/-line`, `--danger`, `--danger-strong`, `--danger-ink`, `--danger-soft/-line`, `--success`, `--success-soft/-line`, `--medal-gold/-silver/-bronze` | Acento, peligro, éxito y podio del listado de tiempos. |
| Señales del timer | `--state-hold`, `--state-ready`, `--state-error`, `--state-penalty` | Convención del speedcubing; las usa también el JS del cronómetro. |
| Vidrio | `--glass-1-bg`, `--glass-2-bg`, `--glass-solid`, `--glass-border`, `--glass-blur`, `--glass-shadow`, `--scrim`, `--scrim-blur` | Superficie de paneles y diálogos. |
| Controles | `--fill-1/2/3`, `--line-1/2` | Relleno y borde de botones en reposo, hover y pulsado. |
| Forma | `--radius-btn`, `--radius-dialog`, `--radius-pill`, `--hit-min` | Un radio por rol. |
| Tipografía | `--font-display`, `--font-body`, `--font-mono` | Oxanium (títulos y tiempos), sistema (cuerpo), monoespaciada (scramble). |
| Movimiento | `--dur-fast`, `--dur-med`, `--ease` | Duraciones y curva. |
| Foco | `--focus-ring` | Anillo de foco global. |

## Fuera de los temas
- Las pegatinas del cubo (`cube.css`) son colores de dominio.
- Los iconos de flecha de los selects son data-URI SVG con el color fijo (`#eaeaea`); un tema claro debe sustituirlos.

## Componentes
- Botones: `buttons.css` (`.btn` y variantes `--primary`, `--danger`, `--danger-ghost`, `--ghost`, `--icon`, `--sm`, estado `.is-active`).
- Vidrio de diálogos: un solo bloque al inicio de `modals.css`.
- Clases que usa el JS como enganche y no deben renombrarse: `.btn2`, `.btn-penalty-plus2`, `.btn-penalty-dnf`, `.btn-delete-current`, `.masdos`, `.dnf`, `.delete`, `.confirm-title/-detail/-msg`, `.btn_confirm_cancel/-delete`.
