/**
 * Controlador del splash de carga.
 *
 * Reutiliza el overlay de arranque para mostrar mensajes de progreso
 * durante operaciones largas (importacion/exportacion). Expone funciones
 * simples que actualizan el texto y muestran/ocultan el splash.
 */

const SPLASH_SELECTOR = ".app-splash";
const SPLASH_TEXT_SELECTOR = ".app-splash__text";

/**
 * Muestra el splash con el mensaje indicado.
 *
 * @param {string} message Texto que vera el usuario.
 */
export function showSplash(message) {
    const splash = document.querySelector(SPLASH_SELECTOR);
    const text = splash?.querySelector(SPLASH_TEXT_SELECTOR);

    if (text) {
        text.textContent = message;
    }

    splash?.classList.remove("hidden");
}

/**
 * Oculta el splash y restaura el mensaje por defecto.
 */
export function hideSplash() {
    const splash = document.querySelector(SPLASH_SELECTOR);
    const text = splash?.querySelector(SPLASH_TEXT_SELECTOR);

    splash?.classList.add("hidden");

    if (text) {
        text.textContent = "Loading Qubik Timer…";
    }
}
