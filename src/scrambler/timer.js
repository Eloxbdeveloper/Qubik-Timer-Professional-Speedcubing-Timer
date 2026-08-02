import { menuScramble, isEditable } from "./render.js";
import { añadir } from "../database/crud.js";
import { arrayInfo } from "../solves/solve_factory.js";
import { dbReady } from "../database/init_DB.js";
import { contenedor } from "../database/DB_render.js";

// Captura de nodos clave de la UI interactiva del timer
export const cronometro = document.querySelector(".time");
const notacion = document.querySelector(".notacion");
const manually_times = document.querySelector(".manually_times");
const manually_group = document.querySelector(".manually-group");
const manually_quick = document.querySelector(".manually-quick");
const toast = document.querySelector(".toast");
const ocultar_elementos = document.querySelector(".ocultar");

// Estados de temporización globales
let inicio = null;
let manualState = false;
let hideTimeState = false;
let useInspection = false;

// Variables de exportación globales que informan de forma síncrona a la factoría de solves (+2 / DNF)
export let penalizacionMasDos = false;
export let penalizacionDNF = false;

// Bandera global que avisa si hay una solve/inspección en curso para bloquear recargas accidentales
let timerActivo = false;

window.addEventListener("beforeunload", (event) => {
    if (!timerActivo) return;
    event.preventDefault();
    event.returnValue = "";
});

/* =========================================================
   ACTUALIZAR TIMER
   Callback recurrente encargado de calcular la diferencia exacta en milisegundos
   y refrescar continuamente el texto del cronómetro con formato adaptativo (ss.ss, mm:ss.ss, hh:mm:ss.ss).
========================================================= */
function actualizar() {
    if (!inicio) return;

    const ahora = new Date();
    const tiempoTranscurrido = ahora - inicio;
    const totalSegundos = tiempoTranscurrido / 1000;

    // Lógica de privacidad: Si ocultarTiempo está activo, congela la pantalla con un texto plano
    if (hideTimeState) {
        cronometro.textContent = "solving";
        return;
    }

    // Formateo dinámico según la magnitud del tiempo transcurrido
    if (totalSegundos < 60) {
        cronometro.textContent = totalSegundos.toFixed(2);
    } else if (totalSegundos < 3600) {
        const minutos = Math.floor(totalSegundos / 60);
        const segundosRestantes = totalSegundos % 60;
        const segundosStr =
            segundosRestantes < 10
                ? "0" + segundosRestantes.toFixed(2)
                : segundosRestantes.toFixed(2);
        cronometro.textContent = `${minutos}:${segundosStr}`;
    } else {
        const horas = Math.floor(totalSegundos / 3600);
        const minutosRestantes = Math.floor((totalSegundos % 3600) / 60);
        const segundosRestantes = totalSegundos % 60;
        const minutosStr =
            minutosRestantes < 10 ? "0" + minutosRestantes : minutosRestantes;
        const segundosStr =
            segundosRestantes < 10
                ? "0" + segundosRestantes.toFixed(2)
                : segundosRestantes.toFixed(2);
        cronometro.textContent = `${horas}:${minutosStr}:${segundosStr}`;
    }
}

/* =========================================================
   REFRESH CONFIG
   Consulta de manera asíncrona el almacén de configuración de IndexedDB para
   sincronizar en memoria las preferencias de uso del cronómetro.
========================================================= */
export async function refreshManualState() {
    const db = await dbReady;

    const tx = db.transaction("configDB", "readonly");
    const store = tx.objectStore("configDB");
    const req = store.getAll();

    req.onsuccess = () => {
        const datos = req.result;

        // Preserva estados previos para evaluar mutaciones visuales reactivas
        const prevManual = manualState;
        const prevHide = hideTimeState;

        // Busca de forma selectiva cada bandera de configuración guardada por el usuario
        const manualConfig = datos.find(
            (item) => item.configuration === "ingresoManual",
        );

        const hideConfig = datos.find(
            (item) => item.configuration === "ocultarTiempo",
        );

        const inspectionConfig = datos.find(
            (item) => item.configuration === "inspeccion",
        );

        // Mapea valores recuperados o fallback por defecto en falso
        manualState = manualConfig ? manualConfig.state : false;
        hideTimeState = hideConfig ? hideConfig.state : false;
        useInspection = inspectionConfig ? inspectionConfig.state : false;

        /* =========================================================
        RESET VISUAL STATES
        Alinea el texto del cronómetro de forma limpia si las flags mutaron en plena ejecución
    ========================================================= */
        if (prevManual === true && manualState === false) {
            cronometro.textContent = "0.00";
            cronometro.style.color = "#f5f5f5";
            inicio = null;
        }

        if (prevHide === true && hideTimeState === false) {
            if (cronometro.textContent === "--") {
                cronometro.textContent = "0.00";
                inicio = null;
            }
            cronometro.style.color = "#f5f5f5";
        }
    };
}

/* =========================================================
   RESET PENALTIES
   Limpia las banderas de infracción reglamentaria antes de procesar una nueva solve
========================================================= */
function resetPenalties() {
    penalizacionMasDos = false;
    penalizacionDNF = false;
}

/* =========================================================
   TOGGLE MANUAL UI
   Alterna la interfaz del modo de entrada manual (Stackmat): cronómetro oculto,
   input visible + botones rápidos + pista de formato. Enfoca el input únicamente
   en la transición oculto -> visible para no robar foco en el polling de main.js.
========================================================= */
export function toggleManualUI(show) {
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
   Notificación transitoria de bajo perfil para feedback de guardado (Stackmat).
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
    "Type the time and press Enter — formats: 12.34 · 1:02.45 · 1245 (stackmat) · DNF · +2";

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
   MANUAL QUICK BUTTONS (DNF / +2)
   Rellenan la caja de entrada sin guardar: el usuario confirma con Enter.
========================================================= */
manually_quick?.addEventListener("click", (e) => {
    const btn = e.target.closest(".manually-quick-btn");
    if (!btn) return;

    const value = btn.dataset.quick;
    const current = manually_times.value.trim();

    if (value === "DNF") {
        manually_times.value = "DNF";
    } else if (value === "+2") {
        // Evita duplicados y colisiones con DNF
        if (current.endsWith("+2")) return;
        manually_times.value = current === "DNF" ? "+2" : `${current}+2`;
    }

    manually_times.focus();
    manually_times.setSelectionRange(
        manually_times.value.length,
        manually_times.value.length,
    );
});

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
    let bloqueoInicio = false;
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

            // Captura matemática de precisión temporal absoluta
            const totalSegundos = (new Date() - inicio) / 1000;

            // Asigna el formato correcto al detener el cronómetro de forma definitiva
            if (totalSegundos < 60) {
                cronometro.textContent = totalSegundos.toFixed(2);
            } else if (totalSegundos < 3600) {
                const minutos = Math.floor(totalSegundos / 60);
                const segundosRestantes = totalSegundos % 60;
                const segundosStr =
                    segundosRestantes < 10
                        ? "0" + segundosRestantes.toFixed(2)
                        : segundosRestantes.toFixed(2);
                cronometro.textContent = `${minutos}:${segundosStr}`;
            } else {
                const horas = Math.floor(totalSegundos / 3600);
                const minutosRestantes = Math.floor(
                    (totalSegundos % 3600) / 60,
                );
                const segundosRestantes = totalSegundos % 60;
                const minutosStr =
                    minutosRestantes < 10
                        ? "0" + minutosRestantes
                        : minutosRestantes;
                const segundosStr =
                    segundosRestantes < 10
                        ? "0" + segundosRestantes.toFixed(2)
                        : segundosRestantes.toFixed(2);
                cronometro.textContent = `${horas}:${minutosStr}:${segundosStr}`;
            }

            inicio = null;

            // Re-despliega de vuelta los elementos difuminados de la UI
            if (ocultar_elementos) ocultar_elementos.classList.remove("activo");

            // Empaqueta y despacha el solve construido hacia el módulo CRUD de IndexedDB
            const data = arrayInfo();
            if (data) añadir(data);

            resetPenalties();
            menuScramble[0].click(); // Genera automáticamente el nuevo scramble consecutivo

            // Bloqueo técnico de retardo (950ms) para neutralizar arranques accidentales al soltar bruscamente
            bloqueoInicio = true;
            setTimeout(() => {
                bloqueoInicio = false;
            }, 950);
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
        if (!enInspeccion && !corriendo && !presionado && !bloqueoInicio) {
            presionado = true;
            presionInicio = Date.now();
            isArmed = true;

            cronometro.style.color = "red";
            if (ocultar_elementos) ocultar_elementos.classList.add("activo"); // Aplica difuminado cinematográfico en el fondo

            // Bucle asíncrono de microtemporización encargado de verificar el delay técnico de seguridad (250ms)
            const verificar = setInterval(() => {
                const duracion = Date.now() - presionInicio;

                // Si el estado interno colapsó o se interrumpió la pulsación en plena verificación, liquida el intervalo
                if (!presionado || corriendo || enInspeccion) {
                    clearInterval(verificar);
                    isArmed = false;
                    return;
                }

                // Si supera el umbral oficial (250ms), el timer se considera "armado de forma válida" y cambia a Verde
                if (duracion >= 250) {
                    cronometro.style.color = "green";
                    clearInterval(verificar);
                    isArmed = false;
                }
            }, 10);
        }
    }

    document.addEventListener("keydown", (e) => {
        // Si la edición manual externa está activa en el menú superior, cancela la lógica de arranque
        if (
            isEditable ||
            (contenedor && contenedor.classList.contains("nav-open"))
        )
            return;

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
            // Si está enfocado en un input de guardado manual, la única tecla admitida para guardar es Enter
            if (!(manualState && esEnter)) {
                return;
            }
        }

        // Si la inserción manual está encendida, se bloquea el uso de la barra espaciadora para cronometrar
        if (manualState && e.code === "Space") return;

        if (e.code === "Space") {
            handlePress(e);
            return;
        }

        // Modo de inserción por teclado de tiempos (Manual Mode) activo
        if (manualState && esEnter) {
            // Preserva el valor por si la entrada es inválida (arrayInfo lo limpia internamente)
            const prevValue = manually_times.value;
            const data = arrayInfo();

            if (data) {
                añadir(data);
                menuScramble[0].click(); // Fuerza la renovación del scramble actual
                showToast("Solve saved", "success");
                flashManual("success");
            } else {
                manually_times.value = prevValue; // Conserva el texto para corregirlo
                showToast("Invalid time", "error");
                flashManual("error");
            }
            return;
        }

        // Botón de escape de emergencia (Escape): Interrumpe y aborta de cuajo penalizaciones de inspección o solves accidentales
        if (e.code === "Escape" && (corriendo || enInspeccion)) {
            clearInterval(intervalo);
            clearInterval(intervaloInspeccion);

            corriendo = false;
            enInspeccion = false;
            timerActivo = false;
            preparandoDesdeInspeccion = false;
            presionado = false;
            presionInicio = null;

            resetPenalties();
            cronometro.textContent = "0.00";
            cronometro.style.color = "#f5f5f5";

            if (ocultar_elementos) ocultar_elementos.classList.remove("activo");
        }
    });

    /* -------------------------------------------------------
     MANEJO DEL KEYUP (Liberación de teclas / Disparo de Inspección o Solve Oficial)
  ------------------------------------------------------- */

    // Funcion compartida: logica de liberacion (teclado Space + touch)
    function handleRelease() {
        // Si el cerrojo post-solve sigue retenido por tiempo, resetea la estética y detiene el flujo
        if (bloqueoInicio) {
            presionado = false;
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
            inicio = new Date();
            cronometro.textContent = hideTimeState ? "--" : "0.00";
            intervalo = setInterval(actualizar, 10);
            cronometro.style.color = "#f5f5f5";
            return;
        }

        const duracion = presionInicio ? Date.now() - presionInicio : 0;

        // === SUB-MÁQUINA: DISPARAR ETAPA DE INSPECCIÓN O ARRANQUE DIRECTO (Desde Reposo Válido) ===
        if (!corriendo && !enInspeccion && duracion >= 250) {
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
                        penalizacionMasDos = true;
                        cronometro.textContent = "+2";
                        cronometro.style.color = "#ff6347";
                    } else if (restante === -1) {
                        cronometro.textContent = "+2";
                    } else {
                        // Superó el umbral límite de la ventana límite de inspección de 17s total -> El solve se declara DNF
                        penalizacionMasDos = false;
                        penalizacionDNF = true;
                        cronometro.textContent = "DNF";
                        cronometro.style.color = "red";
                    }
                }, 1000);

                // Opción B: Disparo limpio directo tradicional (Arranque instantáneo sin inspección previa)
            } else {
                corriendo = true;
                timerActivo = true;
                inicio = new Date();
                cronometro.textContent = hideTimeState ? "--" : "0.00";
                intervalo = setInterval(actualizar, 10);
                cronometro.style.color = "#f5f5f5";
            }
            isArmed = false;
        }

        // Caso Borde: El usuario soltó la barra de espacio antes de cumplir el requisito mínimo de 250ms (Falso arranque)
        if (isArmed && !corriendo) {
            cronometro.style.color = "#f5f5f5";
            isArmed = false;
            if (ocultar_elementos) ocultar_elementos.classList.remove("activo");
        }

        // Vacía el buffer de variables temporales de pulsación tras procesar con éxito el levantamiento de tecla
        presionado = false;
        presionInicio = null;
    }

    document.addEventListener("keyup", (e) => {
        // Si editar está encendido, cancela de raíz cualquier alteración en la UI
        if (isEditable) return;

        if (
            document.activeElement.tagName === "INPUT" ||
            document.activeElement.tagName === "TEXTAREA" ||
            document.activeElement.isContentEditable ||
            document.activeElement === notacion
        ) {
            return;
        }

        if (e.code === "Space") {
            handleRelease();
        }
    });

    /* =========================================================
     TOUCH SUPPORT — EQUIVALENTE TACTIL DE LA BARRA ESPACIADORA
     El .contenedor actua como zona tactil para iniciar/detener el timer.
  ========================================================= */

    const touchZone = document.querySelector(".contenedor");

    function isInteractive(el) {
        return el.closest(
            "button, select, textarea, input, .fila_front, .navbar, .promedios, .hamburger-btn, .stats-inline, .sheet-handle--stats, .overlay_card, .config-overlay, .cubo",
        );
    }

    function sheetIsOpen() {
        return !!(
            document.querySelector(".fila_front.open") ||
            document.querySelector(".promedios.expanded")
        );
    }

    touchZone.addEventListener("touchstart", (e) => {
        if (
            contenedor.classList.contains("nav-open") ||
            isEditable ||
            manualState ||
            isInteractive(e.target) ||
            bloqueoInicio ||
            sheetIsOpen()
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
            sheetIsOpen()
        )
            return;
        e.preventDefault();
        handleRelease();
    });

    touchZone.addEventListener("touchcancel", () => {
        presionado = false;
        presionInicio = null;
        isArmed = false;
        if (!corriendo && !enInspeccion) {
            clearInterval(intervalo);
            cronometro.textContent = "0.00";
            cronometro.style.color = "#f5f5f5";
            if (ocultar_elementos) ocultar_elementos.classList.remove("activo");
        }
    });
}
