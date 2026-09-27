/*
   UI STATE — Estado de bloqueo de la interfaz para el timer.
   Fuente única de verdad para determinar si el teclado del cronómetro debe
   quedar capturado por overlays, bottom sheets o el menú de navegación.

   Convención para overlays: todo overlay bloqueante debe montarse dentro
   del contenedor raíz (`.contenedor`) con la clase `.config-overlay` o
   `.overlay_card`. Los overlays se eliminan del DOM al cerrarse, por lo
   que su presencia equivale a "abierto". Si un futuro overlay no sigue
   este patrón, ampliar BLOCKING_OVERLAY_SELECTOR.
*/

// Cubre Settings, Data e Import/Export, Donate (todos llevan .config-overlay)
// y las cards modales de solve/estadísticas (.overlay_card).
export const BLOCKING_OVERLAY_SELECTOR = ".config-overlay, .overlay_card";

export function hasOpenOverlay(contenedor) {
    return !!(
        contenedor && contenedor.querySelector(BLOCKING_OVERLAY_SELECTOR)
    );
}

export function hasOpenBottomSheet(doc) {
    return !!(
        doc.querySelector(".fila_front.open") ||
        doc.querySelector(".promedios.expanded")
    );
}

export function isTimerKeyboardBlocked({ contenedor, doc, isEditable }) {
    return !!(
        isEditable ||
        (contenedor && contenedor.classList.contains("nav-open")) ||
        hasOpenOverlay(contenedor) ||
        hasOpenBottomSheet(doc)
    );
}
