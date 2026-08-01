import { movesRL, movesUD, movesFB } from "./rotations.js";
import { colors } from "./cube_render.js";
import { select_categoria } from "../sessions/sessions.js";
import { cubo } from "./cube_render.js";
import { isEditable } from "./render.js"; // Importamos el estado de edición si lo necesitas, o lo validamos con readOnly
import { scrambleLocal } from "./scramble_local.js";

export const notacion = document.querySelector(".notacion");

// Mantenemos el readOnly en true por defecto para que respete tu lógica de edición
notacion.readOnly = true;

/** Ajusta el alto del textarea al número de líneas visibles de la notación. */
function ajustarAlturaNotacion() {
    notacion.style.height = "auto";
    notacion.style.height = `${notacion.scrollHeight}px`;
}

ajustarAlturaNotacion();
window.addEventListener("resize", ajustarAlturaNotacion);

export const moves = [
    "R",
    "R'",
    "R2",
    "L",
    "L'",
    "L2",
    "U",
    "U'",
    "U2",
    "D",
    "D'",
    "D2",
    "F",
    "F'",
    "F2",
    "B",
    "B'",
    "B2",
];
const twistyPlayer = document.querySelector(".cubo twisty-player");

const EVENTOS_CUBING = {
    "2x2": { id: "222", puzzleId: "2x2x2" },
    "3x3": { id: "333", puzzleId: "3x3x3" },
    "3x3 OH": { id: "333", puzzleId: "3x3x3" },
    "3x3 Blind": { id: "333bf", puzzleId: "3x3x3" },
    "4x4": { id: "444", puzzleId: "4x4x4" },
    "4x4 Blind": { id: "444", puzzleId: "4x4x4" },
    "5x5": { id: "555", puzzleId: "5x5x5" },
    "5x5 Blind": { id: "555", puzzleId: "5x5x5" },
    "6x6": { id: "666", puzzleId: "6x6x6" },
    "7x7": { id: "777", puzzleId: "7x7x7" },
    "Skewb": { id: "skewb", puzzleId: "skewb" },
    "Square-1": { id: "sq1", puzzleId: "square1" },
    "Clock": { id: "clock", puzzleId: "clock" },
    "Megaminx": { id: "minx", puzzleId: "megaminx" },
    "Pyraminx": { id: "pyram", puzzleId: "pyraminx" },
    "FTO": { id: "fto", puzzleId: "fto" },
};

const URL_MODULO_CUBING = "https://cdn.cubing.net/v0/js/cubing/scramble";

// Promesa cacheada del import dinámico: si falla se reinicia a null para reintentar de verdad.
let modCubingPromise = null;

/**
 * Intenta generar el scramble con cdn.cubing.net y, si falla la descarga del
 * módulo o de los chunks dinámicos, reintenta y acaba devolviendo ""
 * para usar el respaldo local.
 */
async function randomScrambleConRespaldo(idEvento) {
    for (let intento = 1; intento <= 3; intento++) {
        try {
            if (!modCubingPromise) {
                modCubingPromise = import(URL_MODULO_CUBING);
            }
            const { randomScrambleForEvent } = await modCubingPromise;
            const algoritmoObjeto = await randomScrambleForEvent(idEvento);
            return algoritmoObjeto.toString();
        } catch (err) {
            modCubingPromise = null;
            console.warn(
                `[scramble] Intento ${intento}/3 fallido para "${idEvento}":`,
                err,
            );
            if (intento < 3) {
                await new Promise((res) => setTimeout(res, 300 * intento));
            }
        }
    }
    return "";
}

export async function generador() {
    const event = select_categoria.value;
    const config = EVENTOS_CUBING[event];
    let algoritmo = "";

    if (config) {
        if (twistyPlayer) {
            twistyPlayer.puzzle = config.puzzleId;
        }

        algoritmo = await randomScrambleConRespaldo(config.id);

        if (!algoritmo) {
            console.warn(
                `[scramble] cdn.cubing.net no disponible, usando scramble local para "${event}".`,
            );
            algoritmo = scrambleLocal(event);
        }
    }

    if (event == "7x7") {
        notacion.style.fontSize = "16px";
    } else if (event == "6x6" || event == "Megaminx") {
        notacion.style.fontSize = "17px";
    } else {
        notacion.style.fontSize = "20px";
    }

    return algoritmo;
}

export async function scrambler() {
    let algoritmo;
    try {
        algoritmo = await generador();
    } catch (err) {
        console.error("[scramble] Error inesperado generando scramble:", err);
        algoritmo = scrambleLocal(select_categoria.value);
    }

    if (!algoritmo) {
        algoritmo = scrambleLocal(select_categoria.value);
    }

    notacion.value = algoritmo
        .replace(/[\r\n]+/g, " ")
        .replace(/\s+/g, " ")
        .trim();

    ajustarAlturaNotacion();

    if (twistyPlayer) {
        twistyPlayer.alg = notacion.value;
    }
}

// ESCUCHADOR EN TIEMPO REAL: Solo actúa si el input NO está en readonly (es decir, cuando le diste a editar)
if (notacion && twistyPlayer) {
    notacion.addEventListener("input", () => {
        ajustarAlturaNotacion();

        if (!notacion.readOnly) {
            twistyPlayer.alg = notacion.value;
        }
    });
}

// ESCUCHADOR EN TIEMPO REAL: Solo actúa si el input NO está en readonly (es decir, cuando le diste a editar)
if (notacion && twistyPlayer) {
    notacion.addEventListener("input", () => {
        if (!notacion.readOnly) {
            twistyPlayer.alg = notacion.value;
        }
    });

    // Bloquea el salto de línea al presionar Enter en el campo de notación
    notacion.addEventListener("keydown", (event) => {
        if (event.key === "Enter") {
            event.preventDefault();
        }
    });
}
