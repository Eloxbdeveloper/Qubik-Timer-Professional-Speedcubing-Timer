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

// Módulo bundleado localmente (scripts/build-vendor.mjs) para no depender de cdn.cubing.net.
const URL_MODULO_CUBING = new URL(
    "../vendor/scramble.js",
    import.meta.url,
).href;

// Promesa cacheada del import dinámico: si falla se reinicia a null para reintentar de verdad.
let modCubingPromise = null;

/** Tiempo máximo de espera a que el visor (twisty-player) esté definido. */
const TIMEOUT_VISOR_MS = 5000;

/**
 * Espera a que el custom element <twisty-player> esté registrado, con timeout,
 * para no bloquear el scramble si el módulo del visor no cargó.
 */
async function esperarTwistyDefinido() {
    if (customElements.get("twisty-player")) return true;
    try {
        await Promise.race([
            customElements.whenDefined("twisty-player"),
            new Promise((_, reject) =>
                setTimeout(() => reject(new Error("timeout")), TIMEOUT_VISOR_MS),
            ),
        ]);
        return true;
    } catch {
        return false;
    }
}

/** Muestra un aviso en el área del cubo si el visor no está disponible. */
function mostrarAvisoVisor() {
    if (!twistyPlayer) return;
    let aviso = twistyPlayer.parentElement?.querySelector(".aviso-visor");
    if (!aviso) {
        aviso = document.createElement("div");
        aviso.className = "aviso-visor";
        aviso.textContent =
            "El visor no está disponible. Consulta el scramble en texto.";
        twistyPlayer.insertAdjacentElement("beforebegin", aviso);
    }
}

/** Elimina el aviso del área del cubo cuando el visor vuelve a estar operativo. */
function ocultarAvisoVisor() {
    twistyPlayer?.parentElement?.querySelector(".aviso-visor")?.remove();
}

/** Canal de soporte oficial al que se reportan los errores (igual que el botón REPORT). */
const URL_REPORTE = "https://www.instagram.com/direct/t/17845540569665882/";

/** Muestra un aviso junto al scramble cuando el generador del vendor falla. */
function mostrarAvisoLocal() {
    if (!notacion) return;
    let aviso = notacion.parentElement?.querySelector(".aviso-local");
    if (!aviso) {
        aviso = document.createElement("div");
        aviso.className = "aviso-local";
        const texto = document.createElement("span");
        texto.textContent =
            "El generador oficial no está disponible y se usó un scramble de respaldo local. ";
        const enlace = document.createElement("a");
        enlace.className = "aviso-local-link";
        enlace.href = URL_REPORTE;
        enlace.target = "_blank";
        enlace.rel = "noopener";
        enlace.textContent = "Reportar error";
        aviso.appendChild(texto);
        aviso.appendChild(enlace);
        notacion.insertAdjacentElement("afterend", aviso);
    }
}

/** Elimina el aviso del scramble cuando el vendor vuelve a generar correctamente. */
function ocultarAvisoLocal() {
    notacion?.parentElement?.querySelector(".aviso-local")?.remove();
}

/**
 * Intenta generar el scramble con el módulo bundleado y, si falla la descarga
 * del módulo o de los chunks dinámicos, reintenta y acaba devolviendo ""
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
            // Atributo: sobrevive a la actualización del custom element y se
            // aplica aunque el módulo del visor aún no haya terminado de cargar.
            twistyPlayer.setAttribute("puzzle", config.puzzleId);
        }

        algoritmo = await randomScrambleConRespaldo(config.id);

        if (!algoritmo) {
            console.warn(
                `[scramble] Módulo cubing no disponible, usando scramble local para "${event}".`,
            );
            algoritmo = scrambleLocal(event);
            mostrarAvisoLocal();
        } else {
            ocultarAvisoLocal();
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
        mostrarAvisoLocal();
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
        twistyPlayer.setAttribute("alg", notacion.value);
        if (await esperarTwistyDefinido()) {
            ocultarAvisoVisor();
            twistyPlayer.puzzle = twistyPlayer.getAttribute("puzzle");
            twistyPlayer.alg = notacion.value;
        } else {
            mostrarAvisoVisor();
        }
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

    // Bloquea el salto de línea al presionar Enter en el campo de notación
    notacion.addEventListener("keydown", (event) => {
        if (event.key === "Enter") {
            event.preventDefault();
        }
    });
}
