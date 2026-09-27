import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const ROOT_DIR = path.dirname(path.dirname(fileURLToPath(import.meta.url)));
const TWISTY_BUNDLE = path.join(ROOT_DIR, "src", "vendor", "twisty.js");

/**
 * Tema oscuro del panel de controles de `TwistyPlayer` (scrubber + botones).
 *
 * El panel se renderiza dentro de Shadow DOMs cerrados, por lo que no puede
 * estilizarse desde el CSS de la aplicación: hay que parchear los estilos
 * embebidos en el bundle de cubing.js. Se aplican los colores del tema de la
 * app (fondo negro #0f0f0f, iconos/texto claros #f5f5f5) independientemente
 * del `color-scheme` del visor, que no se modifica.
 */

// Iconos blancos del panel (reemplazan los iconos oscuros originales).
const ICONOS_BLANCOS = {
    "skip-to-start":
        "PHN2ZyB4bWxucz0iaHR0cDovL3d3dy53My5vcmcvMjAwMC9zdmciIHdpZHRoPSIyNCIgaGVpZ2h0PSIyNCIgdmlld0JveD0iMCAwIDI0IDI0Ij48cGF0aCBmaWxsPSIjZjVmNWY1IiBkPSJNNiA2aDJ2MTJINnptMy41IDZsOC41IDZWNnoiLz48L3N2Zz4=",
    "skip-to-end":
        "PHN2ZyB4bWxucz0iaHR0cDovL3d3dy53My5vcmcvMjAwMC9zdmciIHdpZHRoPSIyNCIgaGVpZ2h0PSIyNCIgdmlld0JveD0iMCAwIDI0IDI0Ij48cGF0aCBmaWxsPSIjZjVmNWY1IiBkPSJNMTYgNmgydjEyaC0yek02IDE4bDguNS02TDYgNnoiLz48L3N2Zz4=",
    "step-forward":
        "PHN2ZyB4bWxucz0iaHR0cDovL3d3dy53My5vcmcvMjAwMC9zdmciIHdpZHRoPSIyNCIgaGVpZ2h0PSIyNCIgdmlld0JveD0iMCAwIDI0IDI0Ij48cGF0aCBmaWxsPSIjZjVmNWY1IiBkPSJNNiA2djEybDguNS02em05IDBoMnYxMmgtMnoiLz48L3N2Zz4=",
    "step-backward":
        "PHN2ZyB4bWxucz0iaHR0cDovL3d3dy53My5vcmcvMjAwMC9zdmciIHdpZHRoPSIyNCIgaGVpZ2h0PSIyNCIgdmlld0JveD0iMCAwIDI0IDI0Ij48cGF0aCBmaWxsPSIjZjVmNWY1IiBkPSJNNiA2aDJ2MTJINnptMy41IDZMMTggNnYxMnoiLz48L3N2Zz4=",
    pause: "PHN2ZyB4bWxucz0iaHR0cDovL3d3dy53My5vcmcvMjAwMC9zdmciIHdpZHRoPSIyNCIgaGVpZ2h0PSIyNCIgdmlld0JveD0iMCAwIDI0IDI0Ij48cGF0aCBmaWxsPSIjZjVmNWY1IiBkPSJNNiA1aDR2MTRINnptOCAwaDR2MTRoLTR6Ii8+PC9zdmc+",
    play: "PHN2ZyB4bWxucz0iaHR0cDovL3d3dy53My5vcmcvMjAwMC9zdmciIHdpZHRoPSIyNCIgaGVpZ2h0PSIyNCIgdmlld0JveD0iMCAwIDI0IDI0Ij48cGF0aCBmaWxsPSIjZjVmNWY1IiBkPSJNOCA1djE0bDExLTd6Ii8+PC9zdmc+",
    "enter-fullscreen":
        "PHN2ZyB4bWxucz0iaHR0cDovL3d3dy53My5vcmcvMjAwMC9zdmciIHdpZHRoPSIyNCIgaGVpZ2h0PSIyNCIgdmlld0JveD0iMCAwIDI0IDI0Ij48cGF0aCBmaWxsPSIjZjVmNWY1IiBkPSJNNyAxNEg1djVoNXYtMkg3di0zem0tMi00aDJWN2gzVjVINXY1em0xMiA3aC0zdjJoNXYtNWgtMnYzek0xNCA1djJoM3YzaDJWNWgtNXoiLz48L3N2Zz4=",
    "exit-fullscreen":
        "PHN2ZyB4bWxucz0iaHR0cDovL3d3dy53My5vcmcvMjAwMC9zdmciIHdpZHRoPSIyNCIgaGVpZ2h0PSIyNCIgdmlld0JveD0iMCAwIDI0IDI0Ij48cGF0aCBmaWxsPSIjZjVmNWY1IiBkPSJNNSAxNmgzdjNoMnYtNUg1djJ6bTMtOEg1djJoNVY1SDh2M3ptNiAxMWgydi0zaDN2LTJoLTV2NXptMi0xMVY1aC0ydjVoNVY4aC0zeiIvPjwvc3ZnPg==",
    "twizzle-tw":
        "PHN2ZyB4bWxucz0iaHR0cDovL3d3dy53My5vcmcvMjAwMC9zdmciIHZpZXdCb3g9IjAgMCA4NjQgNjAwIj48cGF0aCBkPSJNMzk3LjU4MSAxNTEuMTh2NTcuMDg0aC04OS43MDN2MjQwLjM1MmgtNjYuOTU1VjIwOC4yNjRIMTUxLjIydi01Ny4wODNoMjQ2LjM2MXptNTQuMzEgNzEuNjc3bDcuNTEyIDMzLjY5MmMyLjcxOCAxMi4xNiA1LjU4IDI0LjY4IDguNTg0IDM3LjU1NWEyMTgwLjc3NSAyMTgwLjc3NSAwIDAwOS40NDIgMzguODQzIDEyNjYuMyAxMjY2LjMgMCAwMDEwLjA4NiAzNy41NTVjMy43Mi0xMi41OSA3LjM2OC0yNS40NjYgMTAuOTQ1LTM4LjYyOCAzLjU3Ni0xMy4xNjIgNy4wMS0yNi4xMSAxMC4zLTM4Ljg0M2w1Ljc2OS0yMi40NTZjMS4yNDgtNC44ODcgMi40NzItOS43MDUgMy42NzQtMTQuNDU1IDMuMDA0LTExLjg3NSA1LjY1MS0yMi45NjIgNy45NC0zMy4yNjNoNDYuMzU0bDIuMzg0IDEwLjU2M2EyMDAwLjc3IDIwMDAuNzcgMCAwMDMuOTM1IDE2LjgyOGw2LjcxMSAyNy43MWMxLjIxMyA0Ljk1NiAyLjQ1IDkuOTggMy43MDkgMTUuMDczYTMxMTkuNzc3IDMxMTkuNzc3IDAgMDA5Ljg3MSAzOC44NDMgMTI0OS4yMjcgMTI0OS4yMjcgMCAwMDEwLjczIDM4LjYyOCAxOTA3LjYwNSAxOTA3LjYwNSAwIDAwMTAuMzAxLTM3LjU1NSAxMzk3Ljk0IDEzOTcuOTQgMCAwMDkuNjU3LTM4Ljg0M2w0LjQtMTkuMDQ2Yy43MTUtMy4xMyAxLjQyMS02LjIzNiAyLjExOC05LjMyMWw5LjU3Ny00Mi44OGg2Ni41MjZhMjk4OC43MTggMjk4OC43MTggMCAwMS0xOS41MjkgNjYuMzExbC01LjcyOCAxOC40ODJhMzIzNy40NiAzMjM3LjQ2IDAgMDEtMTQuMDE1IDQzLjc1MmMtNi40MzggMTkuNi0xMi43MzMgMzcuNjk4LTE4Ljg4NSA1NC4yOTRsLTMuMzA2IDguODI1Yy00Ljg4NCAxMi44OTgtOS40MzMgMjQuMjYzLTEzLjY0NyAzNC4wOTVoLTQ5Ljc4N2E4NDE3LjI4OSA4NDE3LjI4OSAwIDAxLTIxLjAzMS02NC44MDkgMTI4OC42ODYgMTI4OC42ODYgMCAwMS0xOC44ODUtNjQuODEgMTk3Mi40NDQgMTk3Mi40NDQgMCAwMS0xOC4yNCA2NC44MSAyNTc5LjQxMiAyNTc5LjQxMiAwIDAxLTIwLjM4OCA2NC44MWgtNDkuNzg3Yy00LjY4Mi0xMC45MjYtOS43Mi0yMy43NDMtMTUuMTEtMzguNDUxbC0xLjYyOS00LjQ3Yy01LjI1OC0xNC41MjEtMTAuNjgtMzAuMTkyLTE2LjI2Ni00Ny4wMTRsLTIuNDA0LTcuMjhjLTYuNDM4LTE5LjYtMTMuMDItNDAuMzQ0LTE5Ljc0My02Mi4yMzRhMjk4OC43MDcgMjk4OC43MDcgMCAwMS0xOS41MjktNjYuMzExaDY3LjM4NXoiIGZpbGw9IiNmNWY1ZjUiIGZpbGwtcnVsZT0ibm9uemVybyIvPjwvc3ZnPg==",
};

// Sustituciones de texto directas (colores del tema de la app).
const SUSTITUCIONES = [
    // Fondo base de botones y scrubber: gris claro -> negro de la app.
    ["rgba(196, 196, 196, 0.75)", "#0f0f0f"],
    // Hover de botones: blanco intenso -> realce sutil.
    ["rgba(255, 255, 255, 0.75)", "rgba(255, 255, 255, 0.12)"],
    // Variantes dark-mode del bundle (nunca activas, pero consistentes).
    ["#88888888", "#0f0f0f"],
    ["#ffffff44", "#0f0f0f"],
];

// Parches basados en regex (bloques completos de CSS del bundle).
const PARCHE_BOTON_DESACTIVADO = {
    buscar: /button:disabled \{\s*background-color: rgba\(0, 0, 0, 0\.4\);\s*opacity: 0\.25;\s*pointer-events: none;\s*\}/,
    reemplazo: `button:disabled {
  background-color: #0f0f0f;
  opacity: 0.3;
  pointer-events: none;
}`,
};

// Añade borde sutil y box-sizing a los botones (el bundle declara `border: none`).
const PARCHE_BORDE_BOTONES = {
    buscar: "/* TODO: fullscreen icons have too much padding?? */",
    reemplazo: `/* TODO: fullscreen icons have too much padding?? */
button {
  box-sizing: border-box;
  border: 1px solid rgba(255, 255, 255, 0.08);
}`,
};

// Fondo oscuro del scrubber + color blanco del control nativo (accent-color).
const PARCHE_SCRUBBER = {
    buscar: /\.wrapper\.dark-mode \{\s*background: #666666;\s*\}/,
    reemplazo: `.wrapper.dark-mode {
  background: #0f0f0f;
}

input {
  width: 100%;
  height: 100%;
  accent-color: #f5f5f5;
}`,
};

// Iconos del panel: de oscuros a blancos (#f5f5f5).
const REGEX_ICONOS =
    /\.svg-(skip-to-start|skip-to-end|step-forward|step-backward|pause|play|enter-fullscreen|exit-fullscreen|twizzle-tw) button,\s*button\.svg-\1\s*\{\s*background-image:\s*url\("data:image\/svg\+xml;base64,[^"]*"\);\s*\}/g;

/**
 * Aplica el tema oscuro de la app al CSS del panel embebido en el bundle.
 * @param {string} contenido Contenido del bundle twisty.js.
 * @returns {string} Bundle con el panel parcheado.
 */
export function patchTwistyCSS(contenido) {
    let resultado = contenido;

    for (const [buscar, reemplazo] of SUSTITUCIONES) {
        resultado = resultado.replaceAll(buscar, reemplazo);
    }

    resultado = resultado.replace(
        PARCHE_BOTON_DESACTIVADO.buscar,
        PARCHE_BOTON_DESACTIVADO.reemplazo,
    );
    resultado = resultado.replace(
        PARCHE_BORDE_BOTONES.buscar,
        PARCHE_BORDE_BOTONES.reemplazo,
    );
    resultado = resultado.replace(
        PARCHE_SCRUBBER.buscar,
        PARCHE_SCRUBBER.reemplazo,
    );

    resultado = resultado.replace(REGEX_ICONOS, (bloque, icono) => {
        const base64 = ICONOS_BLANCOS[icono];
        if (!base64) return bloque;
        return `.svg-${icono} button,
button.svg-${icono} {
  background-image: url("data:image/svg+xml;base64,${base64}");
}`;
    });

    return resultado;
}

// Ejecución directa: parchea el bundle ya generado en src/vendor.
if (process.argv[1] === fileURLToPath(import.meta.url)) {
    const contenido = fs.readFileSync(TWISTY_BUNDLE, "utf8");
    const parcheado = patchTwistyCSS(contenido);
    if (parcheado === contenido) {
        console.warn("⚠ El parche del panel no modificó el bundle (¿versión distinta de cubing.js?).");
        process.exit(1);
    }
    fs.writeFileSync(TWISTY_BUNDLE, parcheado);
    console.log(`✓ Panel de controles con tema oscuro aplicado en src/vendor/twisty.js`);
}
