import { getContainer } from "../core/container.js";

/**
 * Estado de la sesión activa (fuente de verdad síncrona del runtime).
 * Se sincroniza con settingsService en el arranque y en cada cambio de combo/sesión.
 * sessionId es UUID string.
 */
let active = null;

/** @returns {string | null} UUID de la sesión activa, o null si aún no se inicializa. */
export function getActiveSessionId() {
    return active ? active.sessionId : null;
}

/** @returns {{ event: string, modality: string } | null} Combo activo, o null si aún no se inicializa. */
export function getActiveCombo() {
    return active ? { event: active.event, modality: active.modality } : null;
}

/**
 * Cambia el combo en memoria (sin persistir) cuando el usuario toca los
 * selectores de evento/modalidad. La sesión se re-resuelve al aplicar el cambio.
 * @param {string} event @param {string} modality
 */
export async function setActiveCombo(event, modality) {
    if (active) {
        active = { ...active, event, modality };
    } else {
        active = { event, modality, sessionId: null };
    }
}

/**
 * Hidrata el estado activo desde settingsService.
 * @returns {Promise<{ event: string, modality: string, sessionId: string } | null>}
 */
export async function loadActive() {
    active = await getContainer().settingsService.getActive();
    return active;
}

/**
 * Persiste el estado activo y actualiza la caché en memoria.
 * @param {{ event: string, modality: string, sessionId: string }} next
 * @returns {Promise<object>}
 */
export async function saveActive({ event, modality, sessionId }) {
    await getContainer().settingsService.setActive({ event, modality, sessionId });
    active = { event, modality, sessionId };
    return active;
}
