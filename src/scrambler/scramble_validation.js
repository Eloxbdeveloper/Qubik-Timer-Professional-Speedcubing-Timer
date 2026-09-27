/**
 * Estado visual de error de la notación manual (BUG-20 / MIS-04).
 *
 * La fuente de verdad es el parser del vendor (cubing.js): cada algoritmo
 * asignado al visor se parsea y expone sus problemas vía la señal
 * `puzzleAlg` como `{ alg, issues }`, donde `issues.errors` no vacío
 * implica una notación malformada. Este módulo solo encapsula la decisión
 * de UI (mostrar/ocultar error), sin depender del DOM real, para poder
 * testearla con node:test.
 */

/**
 * Indica si los issues emitidos por el vendor contienen errores de parseo.
 * @param {{ errors?: unknown[], warnings?: unknown[] } | null | undefined} issues
 * @returns {boolean}
 */
export function tieneErroresVendor(issues) {
    return Array.isArray(issues?.errors) && issues.errors.length > 0;
}

/**
 * Crea el controlador del estado de error del textarea de notación.
 *
 * @param {{
 *   elemento: { classList: { toggle(name: string, force?: boolean): void } },
 *   esEditable: () => boolean,
 * }} deps
 * @returns {{
 *   sincronizar(issues: object | null | undefined): void,
 *   limpiar(): void,
 * }}
 */
export function createNotacionErrorState({ elemento, esEditable }) {
    return {
        /**
         * Aplica o retira la clase `notacion--error` según los issues del
         * vendor. Solo puede marcarse error durante la edición manual; fuera
         * de ella siempre se retira, garantizando que el estado válido quede
         * exactamente igual que antes de este cambio.
         */
        sincronizar(issues) {
            const invalido = Boolean(esEditable()) && tieneErroresVendor(issues);
            elemento.classList.toggle("notacion--error", invalido);
        },
        /** Retira el estado de error (p. ej., al salir del modo edición). */
        limpiar() {
            elemento.classList.toggle("notacion--error", false);
        },
    };
}
