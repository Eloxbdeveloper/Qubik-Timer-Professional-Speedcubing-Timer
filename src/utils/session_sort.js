/**
 * Comparador alfabético para sesiones.
 * Módulo puro: sin DOM ni dependencias externas.
 */

/**
 * Compara dos sesiones por nombre alfabéticamente.
 * - Insensible a mayúsculas/minúsculas y acentos (sensitivity: "base").
 * - Numérico natural: "Session 2" < "Session 10" (numeric: true).
 * @param {{ name: string }} a
 * @param {{ name: string }} b
 * @returns {number} negativo si a < b, 0 si iguales, positivo si a > b
 */
export function compareSessionNames(a, b) {
    return a.name.localeCompare(b.name, undefined, {
        sensitivity: "base",
        numeric: true,
    });
}

/**
 * Devuelve una copia ordenada alfabéticamente por nombre.
 * No muta el array original.
 * @param {Array<{ name: string }>} sessions
 * @returns {Array<{ name: string }>}
 */
export function sortSessionsByName(sessions) {
    return [...sessions].sort(compareSessionNames);
}
