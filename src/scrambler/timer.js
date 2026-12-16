import { menuScramble, isEditable } from "./render.js";
import {
    BLOCKING_OVERLAY_SELECTOR,
    hasOpenBottomSheet,
    isTimerKeyboardBlocked,
} from "./ui_state.js";
import {
    contenedor,
    appendNewSolve,
    repaintSolveRow,
    removeSolveRow,
} from "../database/DB_render.js";
import { mostrarModalConfirmacion } from "../database/confirm_modal.js";
import { getSessionStatsCache } from "../averages/session_stats_cache.js";
import { promedios_front } from "../averages/average_render.js";
import { notacion, scramblePendiente } from "./scrambler_engine.js";
import { getActiveCombo, getActiveSessionId } from "../sessions/active.js";
import { getContainer } from "../core/container.js";
import { getStackmatController } from "./stackmat_controller.js";
import {
    deleteManualDigitAtCaret,
    formatManualMask,
    formatMsToTime,
    isValidManualMask,
    manualMaskSeconds,
    manualRawIndexToMaskedPos,
    maskPosToManualRawIndex,
    parseManualEntry,
    parsePastedManualText,
    parseToMs,
    replaceManualSelection,
} from "../utils/time_format.js";
import {
    PENALTY,
    MIN_HOLD_MS,
    MAX_MANUAL_TIME_MS,
    PLUS_TWO_MS,
} from "../domain/constants.js";

// Captura de nodos clave de la UI interactiva del timer
export const cronometro = document.querySelector(".time");
const manually_times = document.querySelector(".manually_times");
const manually_group = document.querySelector(".manually-group");
const manualHint = document.querySelector(".manual-hint");
const toast = document.querySelector(".toast");
const ocultar_elementos = document.querySelector(".ocultar");

// Estados de temporización globales (tiempo en milisegundos nativos)
let inicio = null;
let elapsedMs = 0;
let manualState = false;
let hideTimeState = false;
let useInspection = false;
let stackmatState = false;

// Penalización única de la solve en curso (null | "+2" | "DNF")
let penalizacion = PENALTY.NONE;

// Bandera global que avisa si hay una solve/inspección en curso para bloquear recargas accidentales
let timerActivo = false;

// Hooks para abortar solve/inspección y resetear historial cuando el modo manual muta.
let alActivarManual = null;
let alDesactivarManual = null;

window.addEventListener("beforeunload", (event) => {
    if (!timerActivo) return;
    event.preventDefault();
    event.returnValue = "";
});

/* =========================================================
   ACTUALIZAR TIMER
   Callback recurrente que calcula la diferencia exacta en milisegundos
   y refresca el cronómetro con formato adaptativo (SS.SS, M:SS.SS, H:MM:SS.SS).
========================================================= */
function actualizar() {
    if (!inicio) return;

    // Lógica de privacidad: Si ocultarTiempo está activo, congela la pantalla
    if (hideTimeState) {
        cronometro.textContent = "solving";
        return;
    }

    cronometro.textContent = formatMsToTime(Date.now() - inicio);
}

/* =========================================================
   REFRESH CONFIG
   Sincroniza en memoria las preferencias del cronómetro desde
   la configuración persistida en el container (settingsService).
========================================================= */
export async function refreshManualState() {
    const config = await getContainer().settingsService.getConfig();

    // Preserva estados previos para evaluar mutaciones visuales reactivas
    const prevManual = manualState;
    const prevHide = hideTimeState;
    const prevStackmat = stackmatState;

    manualState = config.manualInput === true;
    hideTimeState = config.hideTime === true;
    useInspection = config.inspection === true;
    stackmatState = config.stackmat === true;
    getStackmatController().setInspection(useInspection);

    /* =========================================================
    RESET VISUAL STATES
    Alinea el texto del cronómetro si las flags mutaron en plena ejecución
    ========================================================= */
    if (prevManual === true && manualState === false) {
        if (cronometro) {
            cronometro.textContent = "0.00";
            cronometro.style.color = "var(--text-1)";
        }
        inicio = null;
    }

    if (prevHide === true && hideTimeState === false) {
        if (cronometro) {
            if (cronometro.textContent === "--") {
                cronometro.textContent = "0.00";
                inicio = null;
            }
            cronometro.style.color = "var(--text-1)";
        }
    }

    // El modo manual o el Stackmat se activó en plena solve/inspección: la aborta limpiamente
    // (Espacio/touch quedan bloqueados y no habría forma de detenerla).
    const modeChanged =
        (prevManual === false && manualState === true) ||
        (prevStackmat === false && stackmatState === true);
    if (modeChanged && alActivarManual) {
        alActivarManual();
    }
}

/* =========================================================
   RESET PENALTIES
   Limpia la penalización de la solve en curso antes de una nueva.
========================================================= */
function resetPenalties() {
    penalizacion = PENALTY.NONE;
}

/* =========================================================
   GUARDAR SOLVE
   Persiste el solve en el container (solveService), actualiza
   el caché de estadísticas y añade la fila de forma incremental.
   Fire-and-forget.
========================================================= */
async function guardarSolve(timeMs, penalty, scramble) {
    try {
        const sessionId = getActiveSessionId();
        const combo = getActiveCombo();
        if (!sessionId || !combo) return;

        // Regla WCA 9f1: los tiempos individuales se truncan a centésimas de segundo.
        const truncatedMs = Math.floor(timeMs / 10) * 10;

        const solve = await getContainer().solveService.addSolve({
            sessionId,
            event: combo.event,
            modality: combo.modality,
            timeMs: truncatedMs,
            scramble,
            penalty,
        });

        // Actualización incremental: caché + 1 fila + promedios (sin re-renderizar todo).
        const cache = getSessionStatsCache();
        cache.append(solve);
        appendNewSolve(solve);
        await promedios_front();
        actualizarBotonesPenalizacionMobile(solve);
        actualizarBotonDelete(solve);
    } catch (error) {
        console.error("Error al guardar el solve:", error);
    }
}

/* =========================================================
   ACTUALIZAR BOTONES DE PENALIZACIÓN MÓVILES (+2 / DNF)
   Sincroniza el estado visual activo de los botones rápidos móviles.
========================================================= */
export function actualizarBotonesPenalizacionMobile(solve) {
    const btnPlus2 = document.querySelector(".btn-penalty-plus2");
    const btnDnf = document.querySelector(".btn-penalty-dnf");
    if (!btnPlus2 || !btnDnf) return;

    // Si no hay solve asociado o el cronómetro está en 0.00, los botones se inhabilitan
    const estaEnCero =
        !solve || !cronometro || cronometro.textContent === "0.00";
    btnPlus2.disabled = estaEnCero;
    btnDnf.disabled = estaEnCero;

    if (estaEnCero) {
        btnPlus2.classList.remove("active-plus2");
        btnDnf.classList.remove("active-dnf");
        return;
    }

    const penalty = solve?.penalty?.value ?? PENALTY.NONE;
    if (penalty === PENALTY.PLUS_TWO) {
        btnPlus2.classList.add("active-plus2");
        btnDnf.classList.remove("active-dnf");
    } else if (penalty === PENALTY.DNF) {
        btnDnf.classList.add("active-dnf");
        btnPlus2.classList.remove("active-plus2");
    } else {
        btnPlus2.classList.remove("active-plus2");
        btnDnf.classList.remove("active-dnf");
    }
}

/* =========================================================
   ACTUALIZAR BOTÓN DE ELIMINACIÓN DEL SOLVE ACTUAL
   Habilita el botón solo cuando el tiempo mostrado no sea 0.00.
========================================================= */
export function actualizarBotonDelete(solve) {
    const btnDelete = document.querySelector(".btn-delete-current");
    if (!btnDelete) return;

    const estaEnCero =
        !solve || !cronometro || cronometro.textContent === "0.00";
    btnDelete.disabled = estaEnCero;
}

/* =========================================================
   TOGGLE MANUAL UI
   Alterna la interfaz del modo de entrada manual (Stackmat): cronómetro oculto,
   input visible + pista de formato. Enfoca el input solo en
   la transición oculto -> visible para no robar foco en el polling de main.js.
========================================================= */
export function toggleManualUI(show) {
    if (!cronometro || !manually_times) return;
    const wasVisible = manually_times.style.display === "flex";

    cronometro.style.display = show ? "none" : "flex";
    manually_times.style.display = show ? "flex" : "none";
    if (manually_group) manually_group.style.display = show ? "flex" : "none";

    const mobilePenalties = document.querySelector(".mobile-penalties");
    if (mobilePenalties) {
        mobilePenalties.style.display = show ? "none" : "";
    }

    const btnDeleteCurrent = document.querySelector(".btn-delete-current");
    if (btnDeleteCurrent) {
        btnDeleteCurrent.style.display = show ? "none" : "";
    }

    if (!show && wasVisible && alDesactivarManual) {
        alDesactivarManual();
    }

    if (show && !wasVisible) {
        requestAnimationFrame(() => manually_times.focus());
    }
}

/* =========================================================
   SHOW TOAST
   Notificación transitoria para feedback de guardado (Stackmat).
   duration en ms; por defecto 1800.
   El toast es una región aria-live (role="status" en el HTML): para que los
   lectores de pantalla anuncien también mensajes repetidos ("Invalid time"
   dos veces seguidas) se vacía el texto al ocultarse y se fuerza un reflow
   (reinicio del contenido) antes de cada nuevo mensaje.
========================================================= */
let toastTimer = null;
function showToast(message, type = "", duration = 1800) {
    if (!toast) return;

    toast.textContent = "";
    void toast.offsetHeight; // Reflow: registra el contenido vacío en el árbol a11y
    toast.textContent = message;
    toast.className = `toast show${type ? ` toast-${type}` : ""}`;

    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => {
        toast.classList.remove("show");
        toast.textContent = "";
    }, duration);
}

/* =========================================================
   NOTIFY MANUAL ACTIVE
   Recuerda los formatos aceptados del modo manual mediante el toast
   cada vez que el usuario activa la opción en configuración (3 s).
========================================================= */
const MANUAL_HINT_MSG =
    "Type digits only — 123456 shows 00:12:34.56 · no ':' or '.' needed";

export function notifyManualActive() {
    showToast(MANUAL_HINT_MSG, "", 4000);
}

/* =========================================================
   SECONDS HINT
   Pista de segundos/minutos (MM/SS > 59): la grid muestra 00:01:66.66
   cuando el usuario teclea dígitos que dejan MM o SS fuera de rango.
   Esta pista visual y el mensaje específico al guardar orientan a
   corregir el tiempo en lugar del toast genérico "Invalid time".
   Máscara 8 dígitos: "HH:MM:SS.CS" (max 99:59:59.99).
   ========================================================= */
const MANUAL_SECONDS_HINT_MSG =
    "Minutes and seconds must be 00-59 — check the time";

/* =========================================================
   FLASH MANUAL
   Feedback visual breve sobre la caja de entrada manual (éxito verde / error rojo).
========================================================= */
let manualFlashTimer = null;
function flashManual(state) {
    if (!manually_times) return;

    manually_times.classList.remove("success", "error");
    // Fuerza el reinicio de la animación si se repite el mismo estado
    void manually_times.offsetWidth;
    manually_times.classList.add(state);

    clearTimeout(manualFlashTimer);
    manualFlashTimer = setTimeout(() => {
        manually_times.classList.remove("success", "error");
    }, 500);
}

/* =========================================================
   UPDATE MANUAL HINT
   Alterna la pista de segundos/minutos (MM/SS > 59) mientras se teclea:
   muestra el texto auxiliar bajo el input y un tinte ámbar sutil (sin el
   shake rojo de .error, que se reserva para el guardado inválido).
   Se invoca tras cada mutación del campo y en los caminos del Enter.
   ========================================================= */
function updateManualHint() {
    if (!manually_times || !manualHint) return;
    const invalid =
        !isValidManualMask(manually_times.value) && manually_times.value !== "";
    // Compatibilidad: si no es una máscara completa aún, no mostrar pista.
    // isValidManualMask ya devuelve true para "" y para máscaras bien formadas con MM/SS <=59.
    manualHint.hidden = !invalid;
    manually_times.classList.toggle("seconds-invalid", invalid);
}

/* =========================================================
   MAIN TIMER EVENTS
   Gestor neurálgico que controla la máquina de estados del cronómetro por teclado.
========================================================= */
export function eventosTimer() {
    let intervalo = null;
    let intervaloInspeccion = null;
    let presionInicio = null;
    let presionado = false;
    let corriendo = false;
    let enInspeccion = false;
    let preparandoDesdeInspeccion = false;
    // Guarda semántica post-stop: marca que el próximo release pertenece a la
    // pulsación que detuvo el solve y debe descartarse. No bloquea nuevas
    // pulsaciones válidas (reemplaza al antiguo cerrojo temporal de 950 ms).
    let ignoreNextRelease = false;
    let isArmed = false;
    // Stackmat: la solve ya terminó / se abortó hasta el próximo reset; último paquete de tiempo en vivo.
    let stackmatDone = false;
    let stackmatAborted = false;
    let stackmatLive = null;

    // CONTROL DE DUPLICADOS: Evita la fuga de memoria y la sobreposición destructiva de listeners globales
    if (window.__timerInitialized) {
        console.log(
            "Control preventivo: El Timer ya cuenta con listeners activos.",
        );
        return;
    }
    window.__timerInitialized = true;

    /* -------------------------------------------------------
     MÁSCARA ATM DEL INPUT MANUAL (Formateo Derecha-Izquierda) — 8 dígitos HH:MM:SS.CS
     Se mantiene un estado interno `manualRaw` con los dígitos crudos
     tecleados, fuente de verdad de la entrada. Cada pulsación actualiza
     el valor mostrado a "HH:MM:SS.CS" sin depender del texto enmascarado
     (que siempre trae ceros de relleno y rompería el conteo de dígitos).
     `beforeinput` permite interceptar las mutaciones y descartar todo
     carácter no numérico para que el usuario solo teclee dígitos en
     ráfaga y la grid se adapte derecha-a-izquierda.
     ------------------------------------------------------- */
    let manualRaw = "";

    // Historial de undo/redo del campo manual. El undo nativo del navegador es
    // inerte porque beforeinput anula toda mutación (nunca se acumula historial
    // del DOM), así que se mantiene una pila propia acotada de estados { raw, caret }.
    const MANUAL_HISTORY_MAX = 50;
    let manualHistory = [{ raw: "", caret: 0 }];
    let manualHistoryIdx = 0;

    function resetManualHistory() {
        manualHistory = [{ raw: manualRaw, caret: manualRaw.length }];
        manualHistoryIdx = 0;
    }

    function pushManualState(caret) {
        manualHistory.length = manualHistoryIdx + 1;
        manualHistory.push({ raw: manualRaw, caret });
        if (manualHistory.length > MANUAL_HISTORY_MAX) {
            manualHistory.shift();
        }
        manualHistoryIdx = manualHistory.length - 1;
    }

    function applyHistoryState() {
        const estado = manualHistory[manualHistoryIdx];
        if (!estado) return;
        manualRaw = estado.raw;
        applyManualMask(estado.caret);
    }

    function undoManual() {
        if (manualHistoryIdx > 0) {
            manualHistoryIdx--;
            applyHistoryState();
        }
    }

    function redoManual() {
        if (manualHistoryIdx < manualHistory.length - 1) {
            manualHistoryIdx++;
            applyHistoryState();
        }
    }

    // Estado de composición IME (teclados móviles con sugerencias)
    let componiendo = false;
    let composicionInicio = 0;
    let composicionFin = 0;

    function applyManualMask(caretRawIndex) {
        if (!manually_times) return;
        manually_times.value = formatManualMask(manualRaw);
        const caret = manualRawIndexToMaskedPos(
            caretRawIndex ?? manualRaw.length,
            manualRaw.length,
        );
        const fin = Math.min(caret, manually_times.value.length);
        try {
            manually_times.setSelectionRange(fin, fin);
        } catch {}
        updateManualHint();
    }

    if (manually_times) {
        manually_times.addEventListener("beforeinput", (e) => {
            if (e.isComposing) return;

            const tipo = e.inputType;
            const datos =
                e.data ??
                (e.dataTransfer ? e.dataTransfer.getData("text") : "");

            if (tipo === "insertFromPaste") {
                const reconstruido = parsePastedManualText(datos);
                if (reconstruido === null) {
                    e.preventDefault();
                    showToast("Invalid time", "error");
                    flashManual("error");
                    return;
                }
                manualRaw = reconstruido;
                pushManualState(manualRaw.length);
                applyManualMask();
                e.preventDefault();
                return;
            }

            if (tipo === "insertText") {
                const selInicio = manually_times.selectionStart ?? 0;
                const selFin = manually_times.selectionEnd ?? 0;
                const idxIni = maskPosToManualRawIndex(
                    selInicio,
                    manualRaw.length,
                );
                const digitos = String(datos ?? "").replace(/\D+/g, "");
                manualRaw = replaceManualSelection(
                    manualRaw,
                    selInicio,
                    selFin,
                    datos,
                );
                const nuevoCaret = Math.min(
                    idxIni + digitos.length,
                    manualRaw.length,
                );
                pushManualState(nuevoCaret);
                applyManualMask(nuevoCaret);
                e.preventDefault();
                return;
            }

            if (
                tipo === "deleteContentBackward" ||
                tipo === "deleteContentForward"
            ) {
                const selInicio = manually_times.selectionStart ?? 0;
                const selFin = manually_times.selectionEnd ?? 0;
                if (selFin > selInicio) {
                    const idxIni = maskPosToManualRawIndex(
                        selInicio,
                        manualRaw.length,
                    );
                    manualRaw = replaceManualSelection(
                        manualRaw,
                        selInicio,
                        selFin,
                        "",
                    );
                    pushManualState(Math.min(idxIni, manualRaw.length));
                    applyManualMask(Math.min(idxIni, manualRaw.length));
                } else {
                    const direccion =
                        tipo === "deleteContentForward"
                            ? "forward"
                            : "backward";
                    const { raw: nuevo, caret } = deleteManualDigitAtCaret(
                        manualRaw,
                        selInicio,
                        direccion,
                    );
                    manualRaw = nuevo;
                    pushManualState(caret);
                    applyManualMask(caret);
                }
                e.preventDefault();
                return;
            }
            if (
                tipo === "deleteWordBackward" ||
                tipo === "deleteHardLineBackward"
            ) {
                manualRaw = "";
                pushManualState(0);
                applyManualMask();
                e.preventDefault();
                return;
            }

            // Resto de mutaciones (Enter, IME, cortar/pegar nativo, deshacer...): se anulan.
            e.preventDefault();
        });

        manually_times.addEventListener("compositionstart", () => {
            componiendo = true;
            composicionInicio = manually_times.selectionStart ?? 0;
            composicionFin = manually_times.selectionEnd ?? 0;
        });

        manually_times.addEventListener("compositionend", (e) => {
            componiendo = false;
            const texto = e.data ?? manually_times.value;
            const digitos = String(texto ?? "").replace(/\D+/g, "");
            if (digitos === "") return;
            const idxIni = maskPosToManualRawIndex(
                composicionInicio,
                manualRaw.length,
            );
            manualRaw = replaceManualSelection(
                manualRaw,
                composicionInicio,
                composicionFin,
                texto,
            );
            const caretCompuesto = Math.min(
                idxIni + digitos.length,
                manualRaw.length,
            );
            pushManualState(caretCompuesto);
            applyManualMask(caretCompuesto);
        });

        manually_times.addEventListener("input", (e) => {
            if (componiendo || e.isComposing) return;
            const esperado = formatManualMask(manualRaw);
            if (manually_times.value !== esperado) {
                manually_times.value = esperado;
                try {
                    manually_times.setSelectionRange(
                        esperado.length,
                        esperado.length,
                    );
                } catch {}
            }
            updateManualHint();
        });
    }

    // Aborta una solve/inspección en curso y restaura la UI.
    function abortarSolve() {
        if (!corriendo && !enInspeccion) return;
        clearInterval(intervalo);
        clearInterval(intervaloInspeccion);
        getStackmatController().cancelInspection();
        if (stackmatState) stackmatAborted = true;
        stackmatLive = null;
        corriendo = false;
        enInspeccion = false;
        timerActivo = false;
        preparandoDesdeInspeccion = false;
        presionado = false;
        presionInicio = null;
        inicio = null;
        ignoreNextRelease = false;
        resetPenalties();
        cronometro.textContent = "0.00";
        cronometro.style.color = "var(--text-1)";
        actualizarBotonesPenalizacionMobile(null);
        actualizarBotonDelete(null);
        if (ocultar_elementos) ocultar_elementos.classList.remove("activo");
    }

    alActivarManual = () => {
        if (corriendo || enInspeccion) {
            abortarSolve();
            showToast("Solve cancelled (input mode changed)");
        }
    };

    alDesactivarManual = () => resetManualHistory();

    // Sincroniza el display principal del cronómetro con la penalización del solve
    function actualizarDisplayUltimoSolve(solve) {
        if (!cronometro) return;
        actualizarBotonesPenalizacionMobile(solve);
        actualizarBotonDelete(solve);
        if (!solve) {
            cronometro.textContent = "0.00";
            cronometro.style.color = "var(--text-1)";
            return;
        }
        const penalty = solve.penalty.value;
        if (penalty === PENALTY.DNF) {
            cronometro.textContent = "DNF";
            cronometro.style.color = "var(--danger)";
        } else if (penalty === PENALTY.PLUS_TWO) {
            cronometro.textContent =
                formatMsToTime(solve.timeMs + PLUS_TWO_MS) + "+";
            cronometro.style.color = "var(--state-hold)";
        } else {
            cronometro.textContent = formatMsToTime(solve.timeMs);
            cronometro.style.color = "var(--text-1)";
        }
    }

    // Conmuta penalización (+2 / DNF) en el solve más reciente de la sesión activa
    async function togglePenaltyUltimoSolve(targetPenalty) {
        // Si el cronómetro está en 0.00, no hay solve activo en el display para penalizar
        if (!cronometro || cronometro.textContent === "0.00") return;

        const cache = getSessionStatsCache();
        const lastSolve = cache.solvesNewestFirst[0];
        if (!lastSolve) return;

        const currentPenalty = lastSolve.penalty.value;
        const newPenalty =
            currentPenalty === targetPenalty ? PENALTY.NONE : targetPenalty;

        try {
            await getContainer().solveService.updatePenalty(
                lastSolve.id,
                newPenalty,
            );
            const updated = cache.updatePenalty(lastSolve.id, newPenalty);
            repaintSolveRow(lastSolve.id);
            await promedios_front();

            if (updated) {
                actualizarDisplayUltimoSolve(updated);
            }
        } catch (error) {
            console.error("Error al actualizar penalización:", error);
        }
    }

    // Solicita confirmación y elimina el solve que actualmente se muestra en el cronómetro
    function solicitarEliminarUltimoSolve() {
        if (corriendo || enInspeccion || presionado) return;
        if (!cronometro || cronometro.textContent === "0.00") return;

        const cache = getSessionStatsCache();
        const lastSolve = cache.solvesNewestFirst[0];
        if (!lastSolve) return;

        mostrarModalConfirmacion({
            detalle: cronometro.textContent,
            onConfirm: async () => {
                try {
                    await getContainer().solveService.deleteSolve(lastSolve.id);
                    cache.remove(lastSolve.id);
                    removeSolveRow(lastSolve.id);
                    await promedios_front();

                    cronometro.textContent = "0.00";
                    cronometro.style.color = "var(--text-1)";
                    elapsedMs = 0;
                    resetPenalties();
                    actualizarBotonesPenalizacionMobile(null);
                    actualizarBotonDelete(null);
                    showToast("Tiempo eliminado", "success");
                } catch (error) {
                    console.error("Error al eliminar tiempo:", error);
                    showToast("Error al eliminar tiempo", "error");
                }
            },
        });
    }

    // Enlazar botones de penalización rápidos móviles (+2 y DNF)
    const btnMobilePlus2 = document.querySelector(".btn-penalty-plus2");
    const btnMobileDnf = document.querySelector(".btn-penalty-dnf");

    if (btnMobilePlus2) {
        btnMobilePlus2.addEventListener("click", (e) => {
            e.stopPropagation();
            e.preventDefault();
            if (corriendo || enInspeccion || presionado) return;
            togglePenaltyUltimoSolve(PENALTY.PLUS_TWO);
        });
    }

    if (btnMobileDnf) {
        btnMobileDnf.addEventListener("click", (e) => {
            e.stopPropagation();
            e.preventDefault();
            if (corriendo || enInspeccion || presionado) return;
            togglePenaltyUltimoSolve(PENALTY.DNF);
        });
    }

    // Enlazar botón de eliminar tiempo actual
    const btnDeleteCurrent = document.querySelector(".btn-delete-current");
    if (btnDeleteCurrent) {
        btnDeleteCurrent.addEventListener("click", (e) => {
            e.stopPropagation();
            e.preventDefault();
            if (corriendo || enInspeccion || presionado) return;
            solicitarEliminarUltimoSolve();
        });
    }

    // Carga inicial del estado de IndexedDB al inicializar la sesión del script
    refreshManualState();
    actualizarBotonesPenalizacionMobile(null);
    actualizarBotonDelete(null);

    /* -------------------------------------------------------
     STACKMAT: eventos del timer físico → misma UI y mismo guardado que el teclado.
     El tiempo oficial es el del paquete S; el contador en vivo solo interpola entre paquetes.
  ------------------------------------------------------- */
    function pintarStackmatEnVivo() {
        if (!stackmatLive) return;
        if (hideTimeState) {
            cronometro.textContent = "solving";
            return;
        }
        const extra = Math.min(performance.now() - stackmatLive.at, 250);
        cronometro.textContent = formatMsToTime(stackmatLive.ms + extra);
    }

    getStackmatController().on((event) => {
        if (!stackmatState) return;
        switch (event.type) {
            case "hands":
            case "ready":
                if (stackmatDone || stackmatAborted || corriendo) return;
                cronometro.style.color =
                    event.type === "ready" ? "var(--state-ready)" : "var(--danger)";
                if (event.type === "hands" && !enInspeccion && ocultar_elementos) {
                    ocultar_elementos.classList.add("activo");
                }
                return;
            case "reset":
                stackmatDone = false;
                // Reset con la solve corriendo: se descarta (no se guarda) y la pantalla vuelve a cero.
                if (corriendo) abortarSolve();
                stackmatAborted = false;
                if (enInspeccion) {
                    cronometro.style.color = "var(--state-hold)"; // la cuenta de inspección sigue visible
                } else {
                    // El reset del timer físico deja el cronómetro en 0.00, como con el teclado al armar.
                    cronometro.style.color = "var(--text-1)";
                    cronometro.textContent = "0.00";
                    actualizarBotonesPenalizacionMobile(null);
                    actualizarBotonDelete(null);
                }
                if (ocultar_elementos) ocultar_elementos.classList.remove("activo");
                return;
            case "inspection-start":
                if (corriendo || enInspeccion || stackmatAborted) return;
                iniciarInspeccion();
                if (ocultar_elementos) ocultar_elementos.classList.remove("activo");
                return;
            case "inspection-end":
                clearInterval(intervaloInspeccion);
                enInspeccion = false;
                return;
            case "running":
                if (stackmatAborted || stackmatDone) return;
                if (!corriendo) {
                    clearInterval(intervaloInspeccion);
                    enInspeccion = false;
                    corriendo = true;
                    timerActivo = true;
                    cronometro.style.color = "var(--text-1)";
                    if (ocultar_elementos) ocultar_elementos.classList.add("activo");
                    intervalo = setInterval(pintarStackmatEnVivo, 30);
                }
                stackmatLive = { ms: event.ms, at: performance.now() };
                pintarStackmatEnVivo();
                return;
            case "stopped":
                if (!corriendo) return;
                stackmatLive = null;
                stackmatDone = true;
                finishSolve(event.ms);
                return;
            case "connection":
                if (!event.connected && (corriendo || enInspeccion)) {
                    abortarSolve();
                    showToast("Stackmat disconnected", "error");
                }
                return;
        }
    });

    // Intercepta de raíz el comportamiento nativo de desplazamiento en la pantalla al pulsar la barra espaciadora
    document.addEventListener(
        "keydown",
        (e) => {
            if (e.code === "Space") {
                // Si el panel de edición de texto manual está activo, ignora este filtro preventivo por completo
                if (isEditable) return;

                if (
                    document.activeElement.tagName === "INPUT" ||
                    document.activeElement.tagName === "TEXTAREA" ||
                    document.activeElement.isContentEditable
                ) {
                    return;
                }
                e.preventDefault();
            }
        },
        { passive: false },
    );

    /* -------------------------------------------------------
     MANEJO DEL KEYDOWN (Captura de presiones / Detención e Inspección)
  ------------------------------------------------------- */

    // Cierra la solve en curso con el tiempo dado y la archiva. Lo comparten el teclado/touch
    // (reloj del navegador) y el Stackmat (tiempo oficial del paquete S).
    function finishSolve(ms) {
        clearInterval(intervalo);
        corriendo = false;
        timerActivo = false;
        elapsedMs = ms;
        inicio = null;
        cronometro.textContent = formatMsToTime(elapsedMs);

        // Re-despliega de vuelta los elementos difuminados de la UI
        if (ocultar_elementos) ocultar_elementos.classList.remove("activo");

        // Empaqueta el solve con el shape nuevo y lo persiste (adapter legacy temporal).
        // Si el scramble aún se está generando, no guardamos para evitar datos corruptos.
        if (scramblePendiente()) {
            showToast("Scramble not ready, try again.", "error");
        } else {
            guardarSolve(elapsedMs, penalizacion, notacion.value);
        }

        resetPenalties();
        menuScramble[0].click(); // Genera automáticamente el nuevo scramble consecutivo
    }

    // Cuenta regresiva de inspección WCA de 15 s (+2 hasta 17 s, DNF después).
    function iniciarInspeccion() {
        enInspeccion = true;
        timerActivo = true;
        resetPenalties();
        let transcurrido = 0;
        cronometro.textContent = "15";
        cronometro.style.color = "var(--state-hold)"; // Naranja corporativo de inspección activa

        intervaloInspeccion = setInterval(() => {
            transcurrido++;
            let restante = 15 - transcurrido;

            if (restante > 0) {
                cronometro.textContent = restante;
            } else if (restante === 0) {
                // Ventana crítica: Excedió los 15 segundos -> Aplica penalización reglamentaria +2 segundos
                penalizacion = PENALTY.PLUS_TWO;
                cronometro.textContent = "+2";
                cronometro.style.color = "var(--state-penalty)";
            } else if (restante === -1) {
                cronometro.textContent = "+2";
            } else {
                // Superó el umbral límite de la ventana de inspección de 17s total -> El solve se declara DNF
                clearInterval(intervaloInspeccion);
                penalizacion = PENALTY.DNF;
                cronometro.textContent = "DNF";
                cronometro.style.color = "var(--danger)";
            }
        }, 1000);
    }

    // Funcion compartida: logica de presion (teclado Space + touch)
    function handlePress(e) {
        if (e && e.preventDefault) e.preventDefault();
        if (stackmatState) return; // con Stackmat el tiempo lo da el timer físico

        // CASO 1: El cronometro esta corriendo -> SE DETIENE EL SOLVE DE FORMA INMEDIATA Y SE ARCHIVA
        if (corriendo) {
            presionado = false;

            // Captura matemática de precisión temporal absoluta (ms nativos)
            finishSolve(Date.now() - inicio);

            // Marca la liberación de ESTA pulsación como la única a descartar:
            // evita que su keyup/touchend lance el siguiente solve, sin castigar
            // pulsaciones nuevas (BUG-07 / TIM-06).
            ignoreNextRelease = true;
            return;
        }

        // CASO 2: Cuenta regresiva de Inspección en progreso -> El usuario presiona espacio preparándose para salir
        if (enInspeccion && !preparandoDesdeInspeccion) {
            preparandoDesdeInspeccion = true;
            // Transiciona instantáneamente a color verde: Informa que el timer está listo para dispararse sin demoras
            cronometro.style.color = "var(--state-ready)";
            return;
        }

        // CASO 3: Estado estacionario en reposo -> Preparando el arranque directo (Cambio cromático de advertencia a Rojo)
        if (!enInspeccion && !corriendo && !presionado) {
            presionado = true;
            presionInicio = Date.now();
            isArmed = true;

            cronometro.style.color = "var(--danger)";
            if (ocultar_elementos) ocultar_elementos.classList.add("activo"); // Aplica difuminado cinematográfico en el fondo

            // Bucle asíncrono de microtemporización encargado de verificar el delay técnico de seguridad (MIN_HOLD_MS)
            const verificar = setInterval(() => {
                const duracion = Date.now() - presionInicio;

                // Si el estado interno colapsó o se interrumpió la pulsación en plena verificación, liquida el intervalo
                if (!presionado || corriendo || enInspeccion) {
                    clearInterval(verificar);
                    isArmed = false;
                    return;
                }

                // Si supera el umbral oficial (MIN_HOLD_MS), el timer se considera "armado de forma válida" y cambia a Verde
                if (duracion >= MIN_HOLD_MS) {
                    cronometro.style.color = "var(--state-ready)";
                    clearInterval(verificar);
                    isArmed = false;
                }
            }, 10);
        }
    }

    document.addEventListener("keydown", (e) => {
        // No responder mientras el IME compone texto
        if (e.isComposing) return;

        // Escape (aborto de emergencia) siempre alcanzable, incluso con el foco en un input
        if (e.code === "Escape" && (corriendo || enInspeccion)) {
            if (document.fullscreenElement || document.webkitFullscreenElement)
                return;
            abortarSolve();
            return;
        }

        // Undo/redo del campo manual
        if (
            manualState &&
            document.activeElement === manually_times &&
            (e.ctrlKey || e.metaKey)
        ) {
            const tecla = e.key.toLowerCase();
            if (tecla === "z") {
                e.preventDefault();
                if (e.shiftKey) redoManual();
                else undoManual();
                return;
            }
            if (tecla === "y") {
                e.preventDefault();
                redoManual();
                return;
            }
        }

        // Si la edición manual externa está activa en el menú superior, cancela la lógica de arranque
        if (isEditable) return;

        // Cortafuegos secundario para campos editables ajenos a la lógica del cronómetro
        const esInput =
            document.activeElement.tagName === "INPUT" ||
            document.activeElement.tagName === "TEXTAREA" ||
            document.activeElement.isContentEditable ||
            document.activeElement === notacion;

        // Enter admite teclado físico (Enter), numérico 3x3 (NumpadEnter) y móvil (key === "Enter", code vacío)
        const esEnter =
            e.key === "Enter" || e.code === "Enter" || e.code === "NumpadEnter";

        if (esInput) {
            // Solo se procesa Enter cuando el foco está en el propio campo de guardado manual
            if (
                !(
                    manualState &&
                    esEnter &&
                    document.activeElement === manually_times
                )
            ) {
                return;
            }
        } else if (
            isTimerKeyboardBlocked({ contenedor, doc: document, isEditable })
        ) {
            // Con un overlay, bottom sheet o nav abiertos, el teclado del timer
            // queda capturado: Space no arma/detiene y Escape no aborta solves.
            return;
        }

        // Si la inserción manual está encendida, se bloquea el uso de la barra espaciadora para cronometrar
        if (manualState && e.code === "Space") return;

        if (e.code === "Space") {
            // Filtra auto-repeats del SO: solo una pulsación física nueva
            // puede armar/detener el timer (cada press tiene su único release).
            if (!e.repeat) handlePress(e);
            return;
        }

        // Modo de inserción por teclado de tiempos (Manual Mode) activo
        if (
            manualState &&
            esEnter &&
            document.activeElement === manually_times
        ) {
            if (e.repeat) return;
            const prevValue = manually_times.value;
            const esMascaraValida = isValidManualMask(manually_times.value);
            const entrada = esMascaraValida
                ? parseManualEntry(manually_times.value)
                : null;

            if (entrada) {
                if (scramblePendiente()) {
                    showToast("Scramble not ready, try again.", "error");
                    flashManual("error");
                } else {
                    guardarSolve(
                        entrada.timeMs,
                        entrada.penalty,
                        notacion.value,
                    );
                    manualRaw = "";
                    resetManualHistory();
                    manually_times.value = "";
                    updateManualHint();
                    menuScramble[0].click(); // Fuerza la renovación del scramble actual
                    showToast("Solve saved", "success");
                    flashManual("success");
                }
            } else {
                const selIni =
                    manually_times.selectionStart ?? prevValue.length;
                const selFin = manually_times.selectionEnd ?? selIni;
                manually_times.value = prevValue;
                try {
                    manually_times.setSelectionRange(selIni, selFin);
                } catch {}
                updateManualHint();
                const ms = parseToMs(manually_times.value);
                const mensaje = !esMascaraValida
                    ? MANUAL_SECONDS_HINT_MSG
                    : ms !== null && ms > MAX_MANUAL_TIME_MS
                      ? "Time exceeds the limit (max 99:59:59.99)"
                      : "Invalid time";
                showToast(mensaje, "error");
                flashManual("error");
            }
            return;
        }

        // Botón de escape (Escape): Aborta solves en curso o limpia el display en reposo
        if (e.code === "Escape" || e.key === "Escape") {
            // Si el Escape se usa para salir de la pantalla completa del visor,
            // el navegador consume la tecla y no debe abortar también el solve.
            if (document.fullscreenElement || document.webkitFullscreenElement)
                return;
            // BUG-16 / TIM-10: un hold de Space en curso (armándose en rojo o ya
            // válido en verde) se cancela reutilizando resetPressState
            if (presionado && !corriendo && !enInspeccion) {
                resetPressState();
            } else if (corriendo || enInspeccion) {
                abortarSolve();
            } else {
                // Limpiar timer (cuando el timer no está avanzando)
                cronometro.textContent = "0.00";
                cronometro.style.color = "var(--text-1)";
                elapsedMs = 0;
                resetPenalties();
                actualizarBotonesPenalizacionMobile(null);
                actualizarBotonDelete(null);
            }
            return;
        }

        // Atajos de teclado para evitar clicks: solo activos cuando el timer no está avanzando
        if (
            !corriendo &&
            !enInspeccion &&
            !presionado &&
            !e.repeat &&
            !e.ctrlKey &&
            !e.altKey &&
            !e.metaKey
        ) {
            // 2: Alternar penalización +2 en el último solve
            if (e.key === "2" || e.code === "Digit2" || e.code === "Numpad2") {
                e.preventDefault();
                togglePenaltyUltimoSolve(PENALTY.PLUS_TWO);
                return;
            }

            // d / D: Alternar penalización DNF en el último solve
            if (e.key === "d" || e.key === "D" || e.code === "KeyD") {
                e.preventDefault();
                togglePenaltyUltimoSolve(PENALTY.DNF);
                return;
            }

            // Delete: Eliminar tiempo actual si no está en 0.00
            if (e.key === "Delete" || e.code === "Delete") {
                if (cronometro && cronometro.textContent !== "0.00") {
                    e.preventDefault();
                    solicitarEliminarUltimoSolve();
                    return;
                }
            }
        }
    });

    /* -------------------------------------------------------
     MANEJO DEL KEYUP (Liberación de teclas / Disparo de Inspección o Solve Oficial)
  ------------------------------------------------------- */

    // Funcion compartida: logica de liberacion (teclado Space + touch)
    function handleRelease() {
        if (stackmatState) return;
        // Consume la guarda de la interacción que detuvo el solve: su liberación
        // se descarta por completo y no puede iniciar un solve nuevo.
        if (ignoreNextRelease) {
            ignoreNextRelease = false;
            presionado = false;
            presionInicio = null;
            isArmed = false;
            cronometro.style.color = "var(--text-1)";
            return;
        }

        // Filtro de redundancia: si el solve ya arrancó, ignora impulsos remanentes
        if (corriendo) {
            presionado = false;
            presionInicio = null;
            return;
        }

        // === SUB-MÁQUINA: LANZAMIENTO INSTANTÁNEO DESDE ESTADO DE INSPECCIÓN WCA ===
        if (enInspeccion && preparandoDesdeInspeccion) {
            preparandoDesdeInspeccion = false;

            // Rompe de raíz el reloj de cuenta regresiva de los 15 segundos reglamentarios
            clearInterval(intervaloInspeccion);
            enInspeccion = false;

            // Conmuta e inicia el cronómetro oficial de la resolución al soltar la barra espaciadora
            corriendo = true;
            timerActivo = true;
            inicio = Date.now();
            cronometro.textContent = hideTimeState ? "--" : "0.00";
            intervalo = setInterval(actualizar, 10);
            cronometro.style.color = "var(--text-1)";
            return;
        }

        const duracion = presionInicio ? Date.now() - presionInicio : 0;

        // === SUB-MÁQUINA: DISPARAR ETAPA DE INSPECCIÓN O ARRANQUE DIRECTO (Desde Reposo Válido) ===
        if (!corriendo && !enInspeccion && duracion >= MIN_HOLD_MS) {
            if (manualState) return;

            // Opción A: Inicializa la cuenta regresiva estricta de 15 segundos de la WCA
            if (useInspection) {
                iniciarInspeccion();

                // Opción B: Disparo limpio directo tradicional (Arranque instantáneo sin inspección previa)
            } else {
                corriendo = true;
                timerActivo = true;
                inicio = Date.now();
                cronometro.textContent = hideTimeState ? "--" : "0.00";
                intervalo = setInterval(actualizar, 10);
                cronometro.style.color = "var(--text-1)";
            }
            isArmed = false;
        }

        // Caso Borde: El usuario soltó la barra de espacio antes de cumplir el requisito mínimo (MIN_HOLD_MS) -> Falso arranque
        if (isArmed && !corriendo) {
            cronometro.style.color = "var(--text-1)";
            isArmed = false;
            if (ocultar_elementos) ocultar_elementos.classList.remove("activo");
        }

        // Vacía el buffer de variables temporales de pulsación tras procesar con éxito el levantamiento de tecla
        presionado = false;
        presionInicio = null;
    }

    // Reinicia el estado de pulsación cuando una liberación de Space es
    // interceptada por la UI bloqueante. Evita arranques diferidos del timer
    // cuando se abre un overlay con Space presionado y se suelta después.
    function resetPressState() {
        presionado = false;
        presionInicio = null;
        isArmed = false;
        ignoreNextRelease = false;

        if (enInspeccion) preparandoDesdeInspeccion = false;

        if (!corriendo && !enInspeccion) {
            cronometro.style.color = "var(--text-1)";
            if (ocultar_elementos) ocultar_elementos.classList.remove("activo");
        }
    }

    document.addEventListener("keyup", (e) => {
        if (e.code !== "Space") return;

        const esInput =
            document.activeElement.tagName === "INPUT" ||
            document.activeElement.tagName === "TEXTAREA" ||
            document.activeElement.isContentEditable ||
            document.activeElement === notacion;

        // Cualquier estado de UI bloqueante (edición, foco en campos, overlays,
        // sheets o nav) descarta la liberación y limpia pulsaciones armadas.
        if (
            esInput ||
            isTimerKeyboardBlocked({ contenedor, doc: document, isEditable })
        ) {
            resetPressState();
            return;
        }

        handleRelease();
    });

    /* =========================================================
     TOUCH SUPPORT — EQUIVALENTE TACTIL DE LA BARRA ESPACIADORA
     El .contenedor actua como zona tactil para iniciar/detener el timer.
  ========================================================= */

    const touchZone = document.querySelector(".contenedor");

    function isInteractive(el) {
        return el.closest(
            `button, select, textarea, input, .fila_front, .navbar, .promedios, .hamburger-btn, .stats-inline, .sheet-handle--stats, ${BLOCKING_OVERLAY_SELECTOR}, .cubo`,
        );
    }

    touchZone.addEventListener("touchstart", (e) => {
        if (
            contenedor.classList.contains("nav-open") ||
            isEditable ||
            manualState ||
            isInteractive(e.target) ||
            hasOpenBottomSheet(document)
        )
            return;
        e.preventDefault();
        handlePress(e);
    });

    touchZone.addEventListener("touchend", (e) => {
        if (
            contenedor.classList.contains("nav-open") ||
            isEditable ||
            manualState ||
            isInteractive(e.target) ||
            hasOpenBottomSheet(document)
        )
            return;
        e.preventDefault();
        handleRelease();
    });

    touchZone.addEventListener("touchcancel", () => {
        resetPressState();
        clearInterval(intervaloInspeccion);
        if (!corriendo && !enInspeccion) {
            clearInterval(intervalo);
            cronometro.textContent = "0.00";
        }
    });
}
