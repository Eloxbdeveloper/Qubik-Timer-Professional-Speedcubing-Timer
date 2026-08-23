/*
 * Control de pantalla completa del visor principal (.cubo).
 *
 * Doble clic sobre .cubo: activa temporalmente el panel de controles de
 * cubing.js (control-panel="bottom-row") y pone el <twisty-player> en
 * pantalla completa. Al salir de fullscreen —por cualquier vía (botón de
 * cubing.js, Esc, API del navegador...)— el panel vuelve a "none" y el
 * visor salta al final del scramble (igual que el botón Skip to End), para
 * dejar el cubo ordenado aunque el usuario haya estado jugando con los
 * controles.
 *
 * El elemento a pantalla completa es el propio <twisty-player> para que el
 * botón de fullscreen del panel de cubing.js actúe de forma nativa sobre el
 * mismo elemento y comparta estado con el doble clic.
 */
import { cubo } from "./cube_render.js";
import { twistyPlayer } from "./scrambler_engine.js";

// Panel visible solo durante la sesión de fullscreen y estado normal.
const PANEL_FULLSCREEN = "bottom-row";
const PANEL_NORMAL = "none";

/** Devuelve el elemento en pantalla completa, con fallback webkit (Safari). */
function elementoFullscreen() {
    return document.fullscreenElement || document.webkitFullscreenElement || null;
}

/**
 * Sincroniza el panel de controles con el estado real de fullscreen del
 * navegador. Es la única vía de escritura del atributo, por lo que nunca
 * queda un panel visible sin fullscreen ni viceversa.
 */
function sincronizarPanel() {
    if (!twistyPlayer) return;
    const enFullscreen = elementoFullscreen() === twistyPlayer;
    twistyPlayer.setAttribute(
        "control-panel",
        enFullscreen ? PANEL_FULLSCREEN : PANEL_NORMAL,
    );
}

/**
 * Estado de fullscreen del visor en el último evento del navegador. Permite
 * distinguir la entrada de la salida (en la salida el fullscreenElement ya
 * es null).
 */
let enFullscreen = false;

/**
 * Reacciona a los cambios de fullscreen: al salir, restaura el panel y
 * salta al final del scramble para dejar el cubo ordenado, igual que si se
 * pulsara el botón Skip to End del panel.
 */
function sincronizarFullscreen() {
    const ahoraEnFullscreen = elementoFullscreen() === twistyPlayer;

    if (enFullscreen && !ahoraEnFullscreen) {
        twistyPlayer?.jumpToEnd?.({ flash: true });
    }

    enFullscreen = ahoraEnFullscreen;
    sincronizarPanel();
}

/**
 * Solicita pantalla completa sobre el visor, con fallback webkit para
 * Safari/iPadOS (el mismo mecanismo que usa cubing.js internamente).
 */
function solicitarFullscreen() {
    if (twistyPlayer.requestFullscreen) {
        return twistyPlayer.requestFullscreen();
    }
    if (twistyPlayer.webkitRequestFullscreen) {
        return twistyPlayer.webkitRequestFullscreen();
    }
    return Promise.reject(new Error("Fullscreen API no disponible"));
}

/** Indica si el navegador soporta la API de pantalla completa. */
function soportaFullscreen() {
    return document.fullscreenEnabled || document.webkitFullscreenEnabled;
}

export function initCubeFullscreen() {
    if (!cubo || !twistyPlayer) return;

    // Doble clic sobre el visor: entra en fullscreen y activa el panel dentro
    // del mismo gesto de usuario (requisito de la API de fullscreen).
    cubo.addEventListener("dblclick", (event) => {
        // El selector 2D/3D queda fuera del gesto de pantalla completa.
        if (event.target.closest(".select_visualization")) return;

        // Ya hay un elemento en fullscreen: no-op idempotente. La salida se
        // reserva a los controles de cubing.js, Esc o la API del navegador.
        if (elementoFullscreen()) return;

        // Sin soporte no se activa el panel: sin evento de salida no habría
        // forma fiable de restaurar el estado normal del layout.
        if (!soportaFullscreen()) {
            console.warn("[cubo] Fullscreen no disponible en este navegador.");
            return;
        }

        sincronizarPanel();
        solicitarFullscreen().catch((err) => {
            // Solicitud rechazada (política, gesto no válido, iOS...): se
            // restaura el panel para no alterar el layout normal.
            console.warn("[cubo] Solicitud de fullscreen rechazada:", err);
            sincronizarPanel();
        });
    });

    // Única fuente de verdad de la salida de fullscreen: el evento del
    // navegador cubre el botón de cubing.js, Esc, la API y cambios de
    // pestaña que fuercen la salida (burbujea hasta document).
    document.addEventListener("fullscreenchange", sincronizarFullscreen);
    document.addEventListener("webkitfullscreenchange", sincronizarFullscreen);
}
