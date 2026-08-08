import { comboLabel } from "../sessions/combo.js";
import { PENALTY } from "../domain/constants.js";

/**
 * @deprecated Deuda técnica temporal (F4). Convierte el shape nuevo al
 * registro legacy que siguen consumiendo los renderers de F3 a través de
 * crud.añadir(). Se elimina cuando F5 reescriba DB_render/cards_render/
 * solve_state con el shape nuevo.
 * @param {{ sessionId: number, event: string, modality: string, timeMs: number, scramble: string, penalty: null | "+2" | "DNF" }} solve
 * @returns {{ time: number, scramble: string, date: string, dnf: boolean, masDos: boolean, timeMasDos: number, timeDNF: string, typeCube: string }}
 */
export function toLegacyRecord(solve) {
    const timeSeconds = solve.timeMs / 1000;

    return {
        time: timeSeconds,
        scramble: solve.scramble,
        date: new Date().toLocaleString("en-US", {
            month: "long",
            day: "2-digit",
            year: "numeric",
            hour: "numeric",
            minute: "2-digit",
            hour12: true,
        }),
        dnf: solve.penalty === PENALTY.DNF,
        masDos: solve.penalty === PENALTY.PLUS_TWO,
        timeMasDos: timeSeconds + 2,
        timeDNF: "DNF",
        typeCube: comboLabel(solve.event, solve.modality),
    };
}
