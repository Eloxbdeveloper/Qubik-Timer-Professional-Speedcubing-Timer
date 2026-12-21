import { refreshSolveList, setSolvesLayout } from "../database/DB_render.js";
import { applyTheme } from "../utils/theme.js";
import { BACKGROUND_KEY, showBackground } from "../utils/background_image.js";
import { scrambler } from "../scrambler/scrambler_engine.js";
import { eventLabel } from "./combo.js";
import {
    EVENTS,
    EVENT_MODALITIES,
    MODALITY,
    MODALITY_LABELS,
    MAX_SESSIONS_PER_EVENT,
} from "../domain/constants.js";
import { getContainer } from "../core/container.js";
import { ValidationError } from "../domain/errors.js";
import {
    getActiveCombo,
    getActiveSessionId,
    setActiveCombo,
    saveActive,
} from "./active.js";
import { sortSessionsByName } from "../utils/session_sort.js";
import { initSegmented } from "../utils/segmented.js";

// Captura de selectores HTML de evento, modalidad y sesiones
export const select_evento = document.querySelector(".select_evento");
export const select_modalidad = document.querySelector(".select_modalidad");
export const select_sesiones = document.querySelector(".select_sesiones");
const btn_renombrar = document.querySelector(".btn-session-rename");
const btn_eliminar = document.querySelector(".btn-session-delete");

const select_visualization = document.querySelector(".select_visualization");
if (select_visualization) initSegmented(select_visualization);
const cube_image = document.querySelector(".cube_image");

// Eventos que cubing.js fuerza a visualización 2D (el selector 3D/2D no tiene efecto)
const EVENTOS_VISUALIZACION_2D = new Set(["Square-1", "Clock"]);

// Valor especial del <select> de sesiones para crear una nueva
const OPCION_NUEVA = "__new__";

/** @returns {{ event: string, modality: string }} Combo seleccionado actualmente. */
export function getCombo() {
    return getActiveCombo() ?? { event: EVENTS[0], modality: MODALITY.STANDARD };
}

/* =========================================================
   TOAST DE SESIÓN
   Feedback transitorio para avisos de sesiones (límite, borrado).
========================================================= */
let toastTimer = null;
function mostrarAvisoSesion(mensaje) {
    const toast = document.querySelector(".toast");
    if (!toast) {
        window.alert(mensaje);
        return;
    }
    toast.textContent = mensaje;
    toast.className = "toast show toast-error";

    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => {
        toast.classList.remove("show");
    }, 2400);
}

/**
 * Muestra u oculta el selector de visualización (2D/3D) según el evento activo.
 * Los eventos forzados a 2D por cubing.js no deben ofrecer un control inútil.
 */
function actualizarVisibilidadSelectorVisualizacion() {
    if (!select_visualization) return;
    const esVisualizacion2DPura = EVENTOS_VISUALIZACION_2D.has(
        getCombo().event,
    );
    select_visualization.style.display = esVisualizacion2DPura ? "none" : "";
}

/**
 * Persiste la preferencia de visualización en la configuración global.
 * @param {string} valor "2D" | "3D"
 */
async function guardarVisualizacion(valor) {
    const config = await getContainer().settingsService.getConfig();
    await getContainer().settingsService.setConfig({ ...config, visualization: valor });
}

// Evento de cambio para el selector de visualización (false = 2D, true = 3D)
if (select_visualization && cube_image) {
    select_visualization.addEventListener("change", () => {
        const es3D =
            select_visualization.value === "3D" ||
            select_visualization.value === "true";
        cube_image.setAttribute("visualization", es3D ? "3D" : "2D");
        guardarVisualizacion(es3D ? "3D" : "2D");
    });
}

/* =========================================================
   POBLADO DE SELECTS (Evento / Modalidad / Sesiones)
========================================================= */

/** Rellena el <select> de eventos a partir de EVENTS (constante de dominio). */
function poblarEventos() {
    if (!select_evento) return;
    select_evento.innerHTML = "";
    for (const event of EVENTS) {
        const option = document.createElement("option");
        option.value = event;
        option.textContent = eventLabel(event);
        select_evento.appendChild(option);
    }
    const combo = getCombo();
    select_evento.value = EVENTS.includes(combo.event)
        ? combo.event
        : EVENTS[0];
}

/** Rellena el <select> de modalidades según el evento seleccionado. */
function poblarModalidades() {
    if (!select_modalidad) return;
    select_modalidad.innerHTML = "";

    const event = select_evento.value;
    const modalidades =
        EVENT_MODALITIES[event] ?? [MODALITY.STANDARD];

    for (const modality of modalidades) {
        const option = document.createElement("option");
        option.value = modality;
        option.textContent = MODALITY_LABELS[modality] ?? modality;
        select_modalidad.appendChild(option);
    }

    const currentModality = getCombo().modality;
    select_modalidad.value = modalidades.includes(currentModality)
        ? currentModality
        : modalidades[0];
    // Con una sola modalidad el control no aporta nada: se deshabilita
    select_modalidad.disabled = modalidades.length < 2;
}

/** Rellena el <select> de sesiones con las sesiones del combo activo. */
function poblarSelectSesiones(sessions) {
    if (!select_sesiones) return;
    select_sesiones.innerHTML = "";

    const sorted = sortSessionsByName(sessions);

    for (const session of sorted) {
        const option = document.createElement("option");
        option.value = session.id;
        option.textContent = session.name;
        select_sesiones.appendChild(option);
    }

    if (sessions.length < MAX_SESSIONS_PER_EVENT) {
        const nueva = document.createElement("option");
        nueva.value = OPCION_NUEVA;
        nueva.textContent = "+ New Session";
        select_sesiones.appendChild(nueva);
    }

    const activoId = getActiveSessionId();
    if (activoId != null && sessions.some((s) => s.id === activoId)) {
        select_sesiones.value = activoId;
    } else if (sorted.length > 0) {
        select_sesiones.value = sorted[0].id;
    }
}

/** Recarga los solves de la sesión activa y refresca los promedios. */
async function recargarSolves() {
    await refreshSolveList();
}

/**
 * Aplica el combo/sesión seleccionados: persiste el estado activo,
 * recarga el historial y genera un scramble nuevo.
 */
async function aplicarCambio() {
    if (!select_evento?.value || !select_sesiones?.value) return;

    const event = select_evento.value;
    const modality = select_modalidad.value || MODALITY.STANDARD;
    const sessionId = select_sesiones.value;

    if (!sessionId || sessionId === OPCION_NUEVA) return;

    // Capturamos el combo visible para evitar lecturas tardías si el usuario
    // cambia de evento mientras saveActive/recargarSolves están en vuelo.
    const combo = { event, modality };

    await saveActive({ event, modality, sessionId });
    actualizarVisibilidadSelectorVisualizacion();

    await recargarSolves();
    scrambler(combo);
}

/** Refresca las opciones de sesión del combo indicado. */
async function refrescarSelectSesiones(event, modality) {
    const sessions = await getContainer().sessionService.listByCombo(event, modality);
    poblarSelectSesiones(sessions);
}

/* =========================================================
   CRUD DE SESIONES (Crear / Renombrar / Eliminar)
========================================================= */

/** Crea una sesión nueva en el combo activo. */
async function crearSesion() {
    const event = select_evento.value;
    const modality = select_modalidad.value || MODALITY.STANDARD;
    const combo = { event, modality };

    try {
        const session = await getContainer().sessionService.createSession({ event, modality });
        await saveActive({ event, modality, sessionId: session.id });
        await refrescarSelectSesiones(event, modality);
        await recargarSolves();
        scrambler(combo);
    } catch (error) {
        if (error && error.name === "MaxSessionsReachedError") {
            mostrarAvisoSesion(
                `Maximum ${MAX_SESSIONS_PER_EVENT} sessions per event.`,
            );
            await refrescarSelectSesiones(event, modality);
        } else {
            console.error("Error al crear la sesión:", error);
        }
    }
}

/** Renombra la sesión activa mediante un prompt. */
async function renombrarSesion() {
    const sessionId = select_sesiones.value;
    if (!sessionId || sessionId === OPCION_NUEVA) return;

    const combo = getCombo();
    const sessions = await getContainer().sessionService.listByCombo(combo.event, combo.modality);
    const session = sessions.find((s) => s.id === sessionId);
    if (!session) return;

    const nuevoNombre = window.prompt("Rename session:", session.name);
    if (nuevoNombre === null) return;

    const limpio = nuevoNombre.trim();

    try {
        await getContainer().sessionService.renameSession(sessionId, limpio);
    } catch (error) {
        if (error instanceof ValidationError) {
            mostrarAvisoSesion(error.message);
        } else {
            console.error("Error al renombrar la sesión:", error);
        }
        return;
    }

    await refrescarSelectSesiones(combo.event, combo.modality);
}

/** Elimina la sesión activa, borrando sus solves en cascada. */
async function eliminarSesion() {
    const sessionId = select_sesiones.value;
    if (!sessionId || sessionId === OPCION_NUEVA) return;

    const combo = getCombo();
    const event = combo.event;
    const modality = combo.modality;

    const sessions = await getContainer().sessionService.listByCombo(event, modality);
    const session = sessions.find((s) => s.id === sessionId);
    if (!session) return;

    if (sessions.length <= 1) {
        mostrarAvisoSesion("You cannot delete the last session.");
        return;
    }

    const confirmado = window.confirm(
        `Delete session "${session.name}"? Its solves will be erased.`,
    );
    if (!confirmado) return;

    try {
        await getContainer().sessionService.deleteSession(sessionId);

        const restantes = await getContainer().sessionService.listByCombo(event, modality);
        if (getActiveSessionId() === sessionId && restantes.length > 0) {
            await saveActive({ event, modality, sessionId: restantes[0].id });
        }
    } catch (error) {
        if (error && error.name === "LastSessionError") {
            mostrarAvisoSesion("You cannot delete the last session.");
            return;
        }
        console.error("Error al eliminar la sesión:", error);
        return;
    }

    await refrescarSelectSesiones(event, modality);
    await recargarSolves();
    scrambler(combo);
}

/* =========================================================
   MANEJO DE CAMBIOS EN LOS SELECTS
========================================================= */

select_evento?.addEventListener("change", async () => {
    const event = select_evento.value;
    poblarModalidades();
    select_modalidad.value = MODALITY.STANDARD;
    await setActiveCombo(event, MODALITY.STANDARD);
    await refrescarSelectSesiones(event, MODALITY.STANDARD);
    await aplicarCambio();
});

select_modalidad?.addEventListener("change", async () => {
    const event = select_evento.value;
    const modality = select_modalidad.value || MODALITY.STANDARD;
    await setActiveCombo(event, modality);
    await refrescarSelectSesiones(event, modality);
    await aplicarCambio();
});

select_sesiones?.addEventListener("change", async () => {
    if (select_sesiones.value === OPCION_NUEVA) {
        await crearSesion();
        return;
    }
    await aplicarCambio();
});

btn_renombrar?.addEventListener("click", renombrarSesion);
btn_eliminar?.addEventListener("click", eliminarSesion);

/* =========================================================
   EXPORTACIONES PARA EL RESTO DE LA APLICACIÓN
========================================================= */

/**
 * Hidrata los selectores a partir del estado activo persistido.
 * Invocado en el arranque por main.js una vez que la base está lista.
 * @param {{ skipReload?: boolean }} [opts]
 * @returns {Promise<void>}
 */
export async function syncSelects(opts = {}) {
    poblarEventos();

    const combo = getCombo();

    select_evento.value = combo.event;
    poblarModalidades();

    // Restaura la preferencia de visualización persistida
    const config = await getContainer().settingsService.getConfig();
    if (
        config.visualization !== undefined &&
        select_visualization &&
        cube_image
    ) {
        select_visualization.value = config.visualization;
        // Atributo y no propiedad: si twisty-player aún no se registró (móviles lentos),
        // una propiedad asignada antes del upgrade se perdía y el cubo quedaba en 2D.
        cube_image.setAttribute("visualization", config.visualization);
    }

    setSolvesLayout(config.solvesLayout);
    applyTheme(config.theme);
    getContainer().settingsRepository.get(BACKGROUND_KEY).then(showBackground);

    const event = select_evento.value;
    const modality = select_modalidad.value || MODALITY.STANDARD;
    await setActiveCombo(event, modality);
    await refrescarSelectSesiones(event, modality);

    actualizarVisibilidadSelectorVisualizacion();
    if (!opts.skipReload) {
        await recargarSolves();
    }
    scrambler({ event, modality });
}
