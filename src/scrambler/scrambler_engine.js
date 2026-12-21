import { getCombo } from "../sessions/sessions.js";
import { getScrambleConfig } from "../domain/constants.js";
import { eventLabel } from "../sessions/combo.js";
import { isEditable } from "./render.js";
import { scrambleLocal } from "./scramble_local.js";
import { createScrambleFlow } from "./scramble_flow.js";
import { createNotacionErrorState } from "./scramble_validation.js";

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

// Estado de error visual (borde rojo) para la notación manual inválida.
// La validación real la hace el parser del vendor; esto solo refleja el resultado.
const estadoErrorNotacion = createNotacionErrorState({
    elemento: notacion,
    esEditable: () => !notacion.readOnly && isEditable,
});

export const cubo = document.querySelector(".cubo");
export const twistyPlayer = document.querySelector(".cubo twisty-player");
const select_evento = document.querySelector(".select_evento");
const select_modalidad = document.querySelector(".select_modalidad");

// Módulo bundleado localmente (scripts/build-vendor.js) para no depender de cdn.cubing.net.
const URL_MODULO_CUBING = new URL("../vendor/scramble.js", import.meta.url)
    .href;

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
                setTimeout(
                    () => reject(new Error("timeout")),
                    TIMEOUT_VISOR_MS,
                ),
            ),
        ]);
        return true;
    } catch {
        return false;
    }
}

/**
 * Suscribe el estado de error de la notación a la validación del vendor.
 * El parser de cubing.js emite `{ alg, issues }` por cada algoritmo asignado
 * al visor (addFreshListener entrega además el valor actual al registrarse),
 * lo que da feedback en tiempo real mientras el usuario escribe.
 */
async function suscribirValidacionNotacion() {
    if (!(await esperarTwistyDefinido())) return;
    try {
        twistyPlayer.experimentalModel?.puzzleAlg?.addFreshListener(
            (resultado) => {
                estadoErrorNotacion.sincronizar(resultado?.issues);
            },
        );
    } catch (err) {
        console.warn(
            "[scramble] Validación de notación no disponible en el vendor:",
            err,
        );
    }
}

suscribirValidacionNotacion();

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
            "The official generator is unavailable, so a local backup scramble was used. Please reload or ";
        const enlace = document.createElement("a");
        enlace.className = "aviso-local-link";
        enlace.href = URL_REPORTE;
        enlace.target = "_blank";
        enlace.rel = "noopener";
        enlace.textContent = "report the issue.";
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
 *
 * @param {string} idEvento
 * @param {() => boolean} [debeContinuar] Si devuelve false, se abandona el
 *   bucle de reintentos de forma cooperativa (generación obsoleta).
 */
async function randomScrambleConRespaldo(idEvento, debeContinuar) {
    for (let intento = 1; intento <= 3; intento++) {
        if (debeContinuar && !debeContinuar()) {
            console.debug(
                `[scramble] Reintento ${intento} abortado para "${idEvento}" (generación obsoleta).`,
            );
            return "";
        }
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

/** @returns {{ event: string, modality: string } | null} */
function getComboSeleccionado() {
    if (!select_evento?.value || !select_modalidad?.value) return null;
    return {
        event: select_evento.value,
        modality: select_modalidad.value,
    };
}

/**
 * Genera el algoritmo para un combo capturado (no lee el combo actual).
 * @param {{ event: string, modality: string }} combo
 * @param {{ isCurrent(): boolean }} token
 */
async function generarScramble(combo, token) {
    const config = getScrambleConfig(combo.event, combo.modality);
    if (!config) {
        return { algoritmo: "", usadoLocal: false };
    }

    const algoritmo = await randomScrambleConRespaldo(
        config.cubingId,
        token.isCurrent.bind(token),
    );

    if (!algoritmo) {
        console.warn(
            `[scramble] Módulo cubing no disponible, usando scramble local para "${combo.event}".`,
        );
        return {
            algoritmo: scrambleLocal(combo.event, combo.modality),
            usadoLocal: true,
        };
    }

    return { algoritmo, usadoLocal: false };
}

/**
 * Muestra el estado de "generando" sincrónicamente al inicio de cada solicitud.
 * Importante: solo la última solicitud puede escribir, por lo que este estado
 * siempre refleja el combo más reciente solicitado.
 */
function mostrarPendiente(combo) {
    const config = getScrambleConfig(combo.event, combo.modality);
    if (twistyPlayer && config) {
        // Cambiamos el puzzle inmediatamente para no mostrar el scramble del
        // evento anterior sobre el puzzle nuevo (BUG-01 Caso A).
        twistyPlayer.setAttribute("puzzle", config.puzzleId);
        // Workaround para cubing.js: removeAttribute("alg") deja el alg interno
        // como null, y luego canReuseValue dispara null.isIdentical(...) al
        // llegar el siguiente scramble. Una cadena vacía pasa por el parser y
        // evita el crash, con el mismo efecto visual (cubo sin movimientos).
        twistyPlayer.setAttribute("alg", "");
    }

    notacion.classList.add("notacion--pendiente");
    notacion.value = `Generating ${eventLabel(combo.event)} scramble…`;
    ajustarAlturaNotacion();
}

/**
 * Aplica un resultado validado a la UI. Solo se ejecuta tras pasar el gate de
 * secuencia y la validación contra el combo seleccionado.
 * @param {{ event: string, modality: string }} combo
 * @param {{ algoritmo: string, usadoLocal: boolean }} resultado
 */
async function aplicarScramble(combo, resultado) {
    const { algoritmo, usadoLocal } = resultado;

    if (usadoLocal) {
        mostrarAvisoLocal();
    } else {
        ocultarAvisoLocal();
    }

    // No sobrescribimos ediciones manuales activas.
    if (!isEditable && notacion) {
        notacion.value = algoritmo
            .replace(/[\r\n]+/g, " ")
            .replace(/\s+/g, " ")
            .trim();
    }

    notacion.classList.remove("notacion--pendiente");

    if (combo.event == "7x7x7") {
        notacion.style.fontSize = "16px";
    } else if (combo.event == "6x6x6" || combo.event == "Megaminx") {
        notacion.style.fontSize = "17px";
    } else {
        notacion.style.fontSize = "20px";
    }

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

const flow = createScrambleFlow({
    generar: generarScramble,
    aplicar: aplicarScramble,
    mostrarPendiente,
    getComboSeleccionado,
    getComboPorDefecto: () => getCombo(),
    comboLabel: (combo) => `${combo.event} (${combo.modality})`,
});

/**
 * Indica si hay una generación pendiente que aún no ha aplicado en la UI.
 */
export function scramblePendiente() {
    return flow.estaPendiente();
}

/**
 * Retira el estado visual de error de la notación.
 * Debe llamarse al salir del modo de edición manual para que el textarea
 * recupere exactamente su apariencia normal.
 */
export function limpiarErrorNotacion() {
    estadoErrorNotacion.limpiar();
}

/**
 * Solicita un scramble. Si se pasa un combo explícito, se usa ese snapshot;
 * en caso contrario se captura el combo por defecto en el momento de la llamada.
 * @param {{ event: string, modality: string }} [combo]
 */
export async function scrambler(combo) {
    await flow.solicitar(combo);
}

// Los visores leen la paleta de pegatinas al crear el puzzle: al cambiarla se recrea el principal.
document.addEventListener("qubik:stickers", () => {
    globalThis.__qubikRecolor3D?.(globalThis.__qubikCube3D); // el cubo 3D ya cargado conserva sus materiales
    const puzzle = twistyPlayer?.getAttribute("puzzle");
    if (!puzzle) return;
    twistyPlayer.puzzle = "auto"; // fuerza un puzzle distinto para que el modelo se reconstruya
    setTimeout(() => (twistyPlayer.puzzle = puzzle), 0);
});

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
