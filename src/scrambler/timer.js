import { menuScramble, isEditable } from "./render.js";
import {
    BLOCKING_OVERLAY_SELECTOR,
    hasOpenBottomSheet,
    isTimerKeyboardBlocked,
} from "./ui_state.js";
import { contenedor, appendNewSolve } from "../database/DB_render.js";
import { getSessionStatsCache } from "../averages/session_stats_cache.js";
import { promedios_front } from "../averages/average_render.js";
import { notacion, scramblePendiente } from "./scrambler_engine.js";
import { getActiveCombo, getActiveSessionId } from "../sessions/active.js";
import { getContainer } from "../core/container.js";
import { formatMsToTime, parseManualEntry } from "../utils/time_format.js";
import { PENALTY, MIN_HOLD_MS } from "../domain/constants.js";

// Captura de nodos clave de la UI interactiva del timer
export const cronometro = document.querySelector(".time");
const manually_times = document.querySelector(".manually_times");
const manually_group = document.querySelector(".manually-group");
const toast = document.querySelector(".toast");
const ocultar_elementos = document.querySelector(".ocultar");

// Estados de temporización globales (tiempo en milisegundos nativos)
let inicio = null;
let elapsedMs = 0;
let manualState = false;
let hideTimeState = false;
let useInspection = false;

// Penalización única de la solve en curso (null | "+2" | "DNF")
let penalizacion = PENALTY.NONE;

// Bandera global que avisa si hay una solve/inspección en curso para bloquear recargas accidentales
let timerActivo = false;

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

    manualState = config.manualInput === true;
    hideTimeState = config.hideTime === true;
    useInspection = config.inspection === true;

    /* =========================================================
    RESET VISUAL STATES
    Alinea el texto del cronómetro si las flags mutaron en plena ejecución
    ========================================================= */
    if (prevManual === true && manualState === false) {
        if (cronometro) {
            cronometro.textContent = "0.00";
            cronometro.style.color = "#f5f5f5";
        }
        inicio = null;
    }

    if (prevHide === true && hideTimeState === false) {
        if (cronometro) {
            if (cronometro.textContent === "--") {
                cronometro.textContent = "0.00";
                inicio = null;
            }
            cronometro.style.color = "#f5f5f5";
        }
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
    } catch (error) {
        console.error("Error al guardar el solve:", error);
    }
}

/* =========================================================
   TOGGLE MANUAL UI
   Alterna la interfaz del modo de entrada manual (Stackmat): cronómetro oculto,
   input visible + botones rápidos + pista de formato. Enfoca el input solo en
   la transición oculto -> visible para no robar foco en el polling de main.js.
========================================================= */
export function toggleManualUI(show) {
    if (!cronometro || !manually_times) return;
    const wasVisible = manually_times.style.display === "flex";

    cronometro.style.display = show ? "none" : "flex";
    manually_times.style.display = show ? "flex" : "none";
    if (manually_group) manually_group.style.display = show ? "flex" : "none";

    if (show && !wasVisible) {
        requestAnimationFrame(() => manually_times.focus());
    }
}

/* =========================================================
   SHOW TOAST
   Notificación transitoria para feedback de guardado (Stackmat).
   duration en ms; por defecto 1800.
========================================================= */
let toastTimer = null;
function showToast(message, type = "", duration = 1800) {
    if (!toast) return;

    toast.textContent = message;
    toast.className = `toast show${type ? ` toast-${type}` : ""}`;

    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => {
        toast.classList.remove("show");
    }, duration);
}

/* =========================================================
   NOTIFY MANUAL ACTIVE
   Recuerda los formatos aceptados del modo manual mediante el toast
   cada vez que el usuario activa la opción en configuración (3 s).
========================================================= */
const MANUAL_HINT_MSG =
    "Type the time and press Enter — formats: 12.34 · 1:02.45 · 1:05:32.10";

export function notifyManualActive() {
    showToast(MANUAL_HINT_MSG, "", 3000);
}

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

    // CONTROL DE DUPLICADOS: Evita la fuga de memoria y la sobreposición destructiva de listeners globales
    if (window.__timerInitialized) {
        console.log(
            "Control preventivo: El Timer ya cuenta con listeners activos.",
        );
        return;
    }
    window.__timerInitialized = true;

    // Carga inicial del estado de IndexedDB al inicializar la sesión del script
    refreshManualState();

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

    // Funcion compartida: logica de presion (teclado Space + touch)
    function handlePress(e) {
        if (e && e.preventDefault) e.preventDefault();

        // CASO 1: El cronometro esta corriendo -> SE DETIENE EL SOLVE DE FORMA INMEDIATA Y SE ARCHIVA
        if (corriendo) {
            clearInterval(intervalo);
            corriendo = false;
            timerActivo = false;
            presionado = false;

            // Captura matemática de precisión temporal absoluta (ms nativos)
            elapsedMs = Date.now() - inicio;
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
            cronometro.style.color = "green";
            return;
        }

        // CASO 3: Estado estacionario en reposo -> Preparando el arranque directo (Cambio cromático de advertencia a Rojo)
        if (!enInspeccion && !corriendo && !presionado) {
            presionado = true;
            presionInicio = Date.now();
            isArmed = true;

            cronometro.style.color = "red";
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
                    cronometro.style.color = "green";
                    clearInterval(verificar);
                    isArmed = false;
                }
            }, 10);
        }
    }

    document.addEventListener("keydown", (e) => {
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
            // Si está enfocado en un input de guardado manual, la única tecla admitida para guardar es Enter.
            // Excepción deliberada: el guardado manual sigue funcionando aunque haya un overlay abierto.
            if (!(manualState && esEnter)) {
                return;
            }
        } else if (isTimerKeyboardBlocked({ contenedor, doc: document, isEditable })) {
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
        if (manualState && esEnter) {
            const prevValue = manually_times.value;
            const entrada = parseManualEntry(manually_times.value);

            if (entrada) {
                if (scramblePendiente()) {
                    showToast("Scramble not ready, try again.", "error");
                    flashManual("error");
                } else {
                    guardarSolve(entrada.timeMs, entrada.penalty, notacion.value);
                    manually_times.value = ""; // Limpia la caja tras guardar
                    menuScramble[0].click(); // Fuerza la renovación del scramble actual
                    showToast("Solve saved", "success");
                    flashManual("success");
                }
            } else {
                manually_times.value = prevValue; // Conserva el texto para corregirlo
                showToast("Invalid time", "error");
                flashManual("error");
            }
            return;
        }

        // Botón de escape de emergencia (Escape): Interrumpe y aborta de cuajo penalizaciones de inspección o solves accidentales
        if (e.code === "Escape") {
            // BUG-16 / TIM-10: un hold de Space en curso (armándose en rojo o ya
            // válido en verde) se cancela reutilizando resetPressState, que limpia
            // la pulsación y restaura color/difuminado para que soltar Space después
            // no dispare el arranque. La señal correcta es `presionado`, no `isArmed`:
            // isArmed vuelve a false al cruzar MIN_HOLD_MS con la tecla aún apoyada.
            if (presionado && !corriendo && !enInspeccion) {
                resetPressState();
            } else if (corriendo || enInspeccion) {
                clearInterval(intervalo);
                clearInterval(intervaloInspeccion);

                corriendo = false;
                enInspeccion = false;
                timerActivo = false;
                preparandoDesdeInspeccion = false;
                presionado = false;
                presionInicio = null;
                ignoreNextRelease = false;

                resetPenalties();
                cronometro.textContent = "0.00";
                cronometro.style.color = "#f5f5f5";

                if (ocultar_elementos)
                    ocultar_elementos.classList.remove("activo");
            }
        }
    });

    /* -------------------------------------------------------
     MANEJO DEL KEYUP (Liberación de teclas / Disparo de Inspección o Solve Oficial)
  ------------------------------------------------------- */

    // Funcion compartida: logica de liberacion (teclado Space + touch)
    function handleRelease() {
        // Consume la guarda de la interacción que detuvo el solve: su liberación
        // se descarta por completo y no puede iniciar un solve nuevo.
        if (ignoreNextRelease) {
            ignoreNextRelease = false;
            presionado = false;
            presionInicio = null;
            isArmed = false;
            cronometro.style.color = "#f5f5f5";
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
            cronometro.style.color = "#f5f5f5";
            return;
        }

        const duracion = presionInicio ? Date.now() - presionInicio : 0;

        // === SUB-MÁQUINA: DISPARAR ETAPA DE INSPECCIÓN O ARRANQUE DIRECTO (Desde Reposo Válido) ===
        if (!corriendo && !enInspeccion && duracion >= MIN_HOLD_MS) {
            if (manualState) return;

            // Opción A: Inicializa la cuenta regresiva estricta de 15 segundos de la WCA
            if (useInspection) {
                enInspeccion = true;
                timerActivo = true;
                resetPenalties();
                let transcurrido = 0;
                cronometro.textContent = "15";
                cronometro.style.color = "#ffa500"; // Naranja corporativo de inspección activa

                intervaloInspeccion = setInterval(() => {
                    transcurrido++;
                    let restante = 15 - transcurrido;

                    if (restante > 0) {
                        cronometro.textContent = restante;
                    } else if (restante === 0) {
                        // Ventana crítica: Excedió los 15 segundos -> Aplica penalización reglamentaria +2 segundos
                        penalizacion = PENALTY.PLUS_TWO;
                        cronometro.textContent = "+2";
                        cronometro.style.color = "#ff6347";
                    } else if (restante === -1) {
                        cronometro.textContent = "+2";
                    } else {
                        // Superó el umbral límite de la ventana de inspección de 17s total -> El solve se declara DNF
                        penalizacion = PENALTY.DNF;
                        cronometro.textContent = "DNF";
                        cronometro.style.color = "red";
                    }
                }, 1000);

                // Opción B: Disparo limpio directo tradicional (Arranque instantáneo sin inspección previa)
            } else {
                corriendo = true;
                timerActivo = true;
                inicio = Date.now();
                cronometro.textContent = hideTimeState ? "--" : "0.00";
                intervalo = setInterval(actualizar, 10);
                cronometro.style.color = "#f5f5f5";
            }
            isArmed = false;
        }

        // Caso Borde: El usuario soltó la barra de espacio antes de cumplir el requisito mínimo (MIN_HOLD_MS) -> Falso arranque
        if (isArmed && !corriendo) {
            cronometro.style.color = "#f5f5f5";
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
            cronometro.style.color = "#f5f5f5";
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
        if (!corriendo && !enInspeccion) {
            clearInterval(intervalo);
            cronometro.textContent = "0.00";
        }
    });
}
