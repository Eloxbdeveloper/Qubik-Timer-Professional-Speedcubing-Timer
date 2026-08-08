import { db } from "../database/init_DB.js";
import { leer } from "../database/crud.js";
import {
    dataDiv,
    archivador,
    verificarEstadoVacio,
} from "../database/DB_render.js";
import { promedios_front } from "../averages/average_render.js";
import { scrambler } from "../scrambler/scrambler_engine.js";
import {
    storeNameFor,
    eventLabel,
    defaultSessionName,
} from "./combo.js";
import {
    EVENTS,
    EVENT_MODALITIES,
    MODALITY,
    MODALITY_LABELS,
    MAX_SESSIONS_PER_EVENT,
} from "../domain/constants.js";

// Captura de selectores HTML de evento, modalidad y sesiones
export const select_evento = document.querySelector(".select_evento");
export const select_modalidad = document.querySelector(".select_modalidad");
export const select_sesiones = document.querySelector(".select_sesiones");
const btn_renombrar = document.querySelector(".btn-session-rename");
const btn_eliminar = document.querySelector(".btn-session-delete");

const select_visualization = document.querySelector(".select_visualization");
const cube_image = document.querySelector(".cube_image");

// Eventos que cubing.js fuerza a visualización 2D (el selector 3D/2D no tiene efecto)
const EVENTOS_VISUALIZACION_2D = new Set(["Square-1", "Clock"]);

// Valor especial del <select> de sesiones para crear una nueva
const OPCION_NUEVA = "__new__";

// Combo activo en memoria (fuente de verdad síncrona para scrambler, cards, etc.)
let comboActual = { event: EVENTS[0], modality: MODALITY.STANDARD };

/** @returns {{ event: string, modality: string }} Combo seleccionado actualmente. */
export function getCombo() {
    return { ...comboActual };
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
        comboActual.event,
    );
    select_visualization.style.display = esVisualizacion2DPura ? "none" : "";
}

/**
 * Guarda la preferencia booleana de visualización (true = 3D, false = 2D)
 * en todos los registros de selects_db (preferencia global por combo).
 */
function actualizarVisualizacionActiva(es3D) {
    if (!db) return;

    const tx = db.transaction("selects_db", "readwrite");
    const store = tx.objectStore("selects_db");
    const req = store.getAll();

    req.onsuccess = () => {
        req.result.forEach((item) => {
            item.visualization = es3D;
            store.put(item);
        });
    };

    tx.onerror = (e) => {
        console.error(
            "Error al actualizar la visualización en selects_db",
            e.target.error,
        );
    };
}

// Evento de cambio para el selector de visualización (false = 2D, true = 3D)
if (select_visualization && cube_image) {
    select_visualization.addEventListener("change", () => {
        const es3D =
            select_visualization.value === "3D" ||
            select_visualization.value === "true";
        cube_image.visualization = es3D ? "3D" : "2D";
        actualizarVisualizacionActiva(es3D);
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
    select_evento.value = EVENTS.includes(comboActual.event)
        ? comboActual.event
        : EVENTS[0];
}

/** Rellena el <select> de modalidades según el evento seleccionado. */
function poblarModalidades() {
    if (!select_modalidad) return;
    select_modalidad.innerHTML = "";

    const modalidades =
        EVENT_MODALITIES[comboActual.event] ?? [MODALITY.STANDARD];

    for (const modality of modalidades) {
        const option = document.createElement("option");
        option.value = modality;
        option.textContent = MODALITY_LABELS[modality] ?? modality;
        select_modalidad.appendChild(option);
    }

    select_modalidad.value = modalidades.includes(comboActual.modality)
        ? comboActual.modality
        : modalidades[0];
    // Con una sola modalidad el control no aporta nada: se deshabilita
    select_modalidad.disabled = modalidades.length < 2;
}

/** Rellena el <select> de sesiones con los registros del combo activo. */
function poblarSelectSesiones(registros) {
    if (!select_sesiones) return;
    select_sesiones.innerHTML = "";

    for (const registro of registros) {
        const option = document.createElement("option");
        option.value = String(registro.session);
        option.textContent = registro.name;
        select_sesiones.appendChild(option);
    }

    if (registros.length < MAX_SESSIONS_PER_EVENT) {
        const nueva = document.createElement("option");
        nueva.value = OPCION_NUEVA;
        nueva.textContent = "+ New Session";
        select_sesiones.appendChild(nueva);
    }

    if (registros.length > 0) {
        const activo = registros.find((r) => r.state) ?? registros[0];
        select_sesiones.value = String(activo.session);
    }
}

/* =========================================================
   LECTURA / PERSISTENCIA DE SESIONES EN selects_db
========================================================= */

/**
 * Lee los registros de sesión de un combo, ordenados por slot.
 * @param {string} event @param {string} modality @returns {Promise<object[]>}
 */
function leerSesiones(event, modality) {
    return new Promise((resolve, reject) => {
        if (!db) {
            reject("La base de datos no está lista");
            return;
        }
        const tx = db.transaction("selects_db", "readonly");
        const store = tx.objectStore("selects_db");
        const req = store.getAll();

        req.onsuccess = () => {
            const registros = req.result
                .filter((r) => r.event === event && r.modality === modality)
                .sort((a, b) => a.session - b.session);
            resolve(registros);
        };
        req.onerror = (e) => reject(e.target.error);
    });
}

/**
 * Marca como activa la sesión [evento, modalidad, slot] y desactiva el resto.
 * @param {string} event @param {string} modality @param {number} session
 * @returns {Promise<void>}
 */
function persistirActivo(event, modality, session) {
    return new Promise((resolve, reject) => {
        if (!db) {
            resolve();
            return;
        }

        const tx = db.transaction("selects_db", "readwrite");
        const store = tx.objectStore("selects_db");
        const req = store.getAll();

        req.onsuccess = () => {
            const registros = req.result;
            let completados = 0;

            if (registros.length === 0) {
                resolve();
                return;
            }

            registros.forEach((item) => {
                item.state =
                    item.event === event &&
                    item.modality === modality &&
                    item.session === session;
                const putReq = store.put(item);
                putReq.onsuccess = () => {
                    completados++;
                    if (completados === registros.length) {
                        resolve();
                    }
                };
                putReq.onerror = (e) => {
                    console.error("Error al guardar item individual", e);
                };
            });
        };

        tx.onerror = (e) => {
            console.error(
                "Error al actualizar estados en selects_db",
                e.target.error,
            );
            reject(e.target.error);
        };
    });
}

/** Recarga los solves del store activo y refresca los promedios. */
async function recargarSolves() {
    archivador.innerHTML = "";
    const storeNombre = await obtenerStoreActivo();
    leer(storeNombre, (array) => {
        array.forEach((item, idx) => {
            dataDiv(idx + 1, item.time, item.dnf, item.masDos);
        });
        promedios_front();
        verificarEstadoVacio();
    });
}

/**
 * Aplica el combo/sesión seleccionados: persiste el estado activo,
 * recarga el historial y genera un scramble nuevo.
 */
async function aplicarCambio() {
    if (!select_evento?.value || !select_sesiones?.value) return;

    const event = select_evento.value;
    const modality = select_modalidad.value || MODALITY.STANDARD;
    const session = Number(select_sesiones.value);

    if (!session || Number.isNaN(session)) return;

    comboActual = { event, modality };
    actualizarVisibilidadSelectorVisualizacion();

    await persistirActivo(event, modality, session);
    await recargarSolves();
    scrambler();
}

/** Refresca las opciones de sesión del combo indicado. */
async function refrescarSelectSesiones(event, modality) {
    const registros = await leerSesiones(event, modality);
    poblarSelectSesiones(registros);
}

/* =========================================================
   CRUD DE SESIONES (Crear / Renombrar / Eliminar)
========================================================= */

/** Crea una sesión nueva en el combo activo (slot libre más bajo). */
async function crearSesion() {
    const event = select_evento.value;
    const modality = select_modalidad.value || MODALITY.STANDARD;

    const registros = await leerSesiones(event, modality);
    if (registros.length >= MAX_SESSIONS_PER_EVENT) {
        mostrarAvisoSesion(
            `Maximum ${MAX_SESSIONS_PER_EVENT} sessions per event.`,
        );
        await refrescarSelectSesiones(event, modality);
        return;
    }

    const slotsUsados = new Set(registros.map((r) => r.session));
    let slot = 1;
    while (slotsUsados.has(slot)) slot++;

    const nuevo = {
        event,
        modality,
        session: slot,
        name: defaultSessionName(slot),
        state: true,
        visualization: true,
    };

    await new Promise((resolve, reject) => {
        const tx = db.transaction("selects_db", "readwrite");
        const store = tx.objectStore("selects_db");
        const req = store.add(nuevo);
        req.onsuccess = () => resolve();
        req.onerror = (e) => reject(e.target.error);
        tx.onerror = (e) => reject(e.target.error);
    });

    await persistirActivo(event, modality, slot);
    comboActual = { event, modality };
    await refrescarSelectSesiones(event, modality);
    await recargarSolves();
    scrambler();
}

/** Renombra la sesión activa mediante un prompt. */
async function renombrarSesion() {
    const session = Number(select_sesiones.value);
    if (!session) return;

    const event = select_evento.value;
    const modality = select_modalidad.value || MODALITY.STANDARD;

    const registros = await leerSesiones(event, modality);
    const registro = registros.find((r) => r.session === session);
    if (!registro) return;

    const nuevoNombre = window.prompt("Rename session:", registro.name);
    if (nuevoNombre === null) return;

    const limpio = nuevoNombre.trim();
    if (!limpio) return;

    registro.name = limpio;

    await new Promise((resolve, reject) => {
        const tx = db.transaction("selects_db", "readwrite");
        const store = tx.objectStore("selects_db");
        const req = store.put(registro);
        req.onsuccess = () => resolve();
        req.onerror = (e) => reject(e.target.error);
    });

    await refrescarSelectSesiones(event, modality);
}

/** Elimina la sesión activa, limpiando sus solves y liberando el slot. */
async function eliminarSesion() {
    const session = Number(select_sesiones.value);
    if (!session) return;

    const event = select_evento.value;
    const modality = select_modalidad.value || MODALITY.STANDARD;

    const registros = await leerSesiones(event, modality);
    if (registros.length <= 1) {
        mostrarAvisoSesion("You cannot delete the last session.");
        return;
    }

    const registro = registros.find((r) => r.session === session);
    if (!registro) return;

    const confirmado = window.confirm(
        `Delete session "${registro.name}"? Its solves will be erased.`,
    );
    if (!confirmado) return;

    // Limpia los solves del store (los object stores no se borran en runtime)
    const storeNombre = storeNameFor(event, modality, registro.session);
    await new Promise((resolve) => {
        try {
            const tx = db.transaction(storeNombre, "readwrite");
            tx.objectStore(storeNombre).clear();
            tx.oncomplete = () => resolve();
            tx.onerror = () => resolve();
        } catch {
            resolve();
        }
    });

    // Elimina el registro de la sesión
    await new Promise((resolve, reject) => {
        const tx = db.transaction("selects_db", "readwrite");
        const store = tx.objectStore("selects_db");
        const req = store.delete(registro.id);
        req.onsuccess = () => resolve();
        req.onerror = (e) => reject(e.target.error);
    });

    const restantes = registros.filter((r) => r.id !== registro.id);
    if (registro.state && restantes.length > 0) {
        await persistirActivo(event, modality, restantes[0].session);
    }

    await refrescarSelectSesiones(event, modality);
    await recargarSolves();
    scrambler();
}

/* =========================================================
   MANEJO DE CAMBIOS EN LOS SELECTS
========================================================= */

select_evento?.addEventListener("change", async () => {
    comboActual = {
        event: select_evento.value,
        modality: select_modalidad.value || MODALITY.STANDARD,
    };
    poblarModalidades();
    await refrescarSelectSesiones(comboActual.event, comboActual.modality);
    await aplicarCambio();
});

select_modalidad?.addEventListener("change", async () => {
    comboActual = {
        event: select_evento.value,
        modality: select_modalidad.value || MODALITY.STANDARD,
    };
    await refrescarSelectSesiones(comboActual.event, comboActual.modality);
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
 * Resuelve el nombre de la object store correspondiente a la sesión activa.
 * @returns {Promise<string>}
 */
export function obtenerStoreActivo() {
    return new Promise((resolve, reject) => {
        if (!db) {
            reject("La base de datos no está lista");
            return;
        }

        const tx = db.transaction("selects_db", "readonly");
        const store = tx.objectStore("selects_db");
        const req = store.getAll();

        req.onsuccess = () => {
            const registros = req.result;
            // Guard defensiva: descarta registros legacy pre-migración (sin
            // event/modality/session) que podrían derivar en un store inválido.
            const valido = (r) =>
                r.event &&
                r.modality &&
                Number.isInteger(r.session) &&
                r.session >= 1;
            const activo =
                registros.find((r) => valido(r) && r.state === true) ??
                registros.find(valido) ??
                null;

            if (activo) {
                resolve(
                    storeNameFor(activo.event, activo.modality, activo.session),
                );
            } else {
                resolve("cube3x3");
            }
        };

        req.onerror = (e) => {
            console.error("Error al leer selects_db", e.target.error);
            reject(e.target.error);
        };
    });
}

/**
 * Devuelve el registro de sesión activo (event, modality, session, name...).
 * @returns {Promise<object | null>}
 */
export function getActiveSession() {
    return new Promise((resolve, reject) => {
        if (!db) {
            reject("La base de datos no está lista");
            return;
        }

        const tx = db.transaction("selects_db", "readonly");
        const store = tx.objectStore("selects_db");
        const req = store.getAll();

        req.onsuccess = () => {
            const registros = req.result;
            const valido = (r) =>
                r.event &&
                r.modality &&
                Number.isInteger(r.session) &&
                r.session >= 1;
            resolve(
                registros.find((r) => valido(r) && r.state === true) ?? null,
            );
        };
        req.onerror = (e) => reject(e.target.error);
    });
}

/**
 * Hidrata los selectores a partir del estado persistido en selects_db.
 * Invocado en el arranque por init_DB una vez que la base está lista.
 * @returns {Promise<void>}
 */
export function sincronizarSelectConDB() {
    return new Promise((resolve, reject) => {
        if (!db) {
            reject("La base de datos no está lista para sincronizar");
            return;
        }

        poblarEventos();

        const tx = db.transaction("selects_db", "readonly");
        const store = tx.objectStore("selects_db");
        const req = store.getAll();

        req.onsuccess = async () => {
            const registros = req.result;
            let activo = registros.find((r) => r.state === true) ?? registros[0];

            if (!activo) {
                // Caso extremo: sin registros, crea el combo por defecto
                comboActual = { event: EVENTS[0], modality: MODALITY.STANDARD };
                poblarModalidades();
                await persistirActivo(
                    comboActual.event,
                    comboActual.modality,
                    1,
                );
                await refrescarSelectSesiones(
                    comboActual.event,
                    comboActual.modality,
                );
                await aplicarCambio();
                resolve();
                return;
            }

            // Restaura el combo activo desde la base de datos
            comboActual = { event: activo.event, modality: activo.modality };
            select_evento.value = activo.event;
            poblarModalidades();
            select_modalidad.value = activo.modality;

            // Restaura la preferencia de visualización persistida
            if (
                activo.visualization !== undefined &&
                select_visualization &&
                cube_image
            ) {
                const es3D = Boolean(activo.visualization);
                select_visualization.value = es3D ? "3D" : "2D";
                cube_image.visualization = es3D ? "3D" : "2D";
            }

            // Sesiones del combo + selección activa
            await refrescarSelectSesiones(activo.event, activo.modality);

            actualizarVisibilidadSelectorVisualizacion();
            await recargarSolves();
            scrambler();
            resolve();
        };

        req.onerror = (e) => {
            console.error(
                "Error al sincronizar los selects desde selects_db",
                e.target.error,
            );
            reject(e.target.error);
        };
    });
}
