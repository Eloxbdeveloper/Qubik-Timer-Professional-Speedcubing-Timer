import { PENALTY, PENALTY_VALUES } from "../domain/constants.js";

/**
 * Factory pura de solves: construye el shape nuevo que consume la aplicación
 * y, a partir de F6, la tabla `solves` de qubik_timer. Sin precalculados
 * (timeMasDos/timeDNF/date) ni reads del DOM: todos los datos llegan por
 * parámetros (DI), por lo que es trivialmente testeable.
 */

/**
 * @param {object} input
 * @param {number} input.sessionId
 * @param {string} input.event
 * @param {string} input.modality
 * @param {number} input.timeMs Tiempo base en milisegundos.
 * @param {string} input.scramble
 * @param {null | "+2" | "DNF"} [input.penalty]
 * @returns {{ sessionId: number, event: string, modality: string, timeMs: number, scramble: string, penalty: null | "+2" | "DNF" }}
 */
export function buildSolve({
    sessionId,
    event,
    modality,
    timeMs,
    scramble,
    penalty = PENALTY.NONE,
}) {
    const normalizado = PENALTY_VALUES.includes(penalty)
        ? penalty
        : PENALTY.NONE;

    return {
        sessionId,
        event,
        modality,
        timeMs: Math.max(0, Math.round(timeMs)),
        scramble: String(scramble ?? ""),
        penalty: normalizado,
    };
}
