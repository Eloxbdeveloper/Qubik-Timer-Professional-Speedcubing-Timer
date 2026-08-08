import {
    MODALITY,
    MODALITY_LABELS,
    MAX_SESSIONS_PER_EVENT,
    listCombos,
} from "../domain/constants.js";

/**
 * Helpers puros para el modelo [evento, modalidad] (combo).
 * Centralizan el nombre de las object stores legacy y nuevas, los labels de
 * visualización y la migración de categorías legacy a combos. No dependen de
 * IndexedDB ni del DOM, por lo que son seguros de importar desde cualquier capa.
 */

/** Etiquetas cortas de evento para la UI (mantienen la nomenclatura WCA conocida). */
export const EVENT_LABELS = Object.freeze({
    "2x2x2": "2x2x2",
    "3x3x3": "3x3x3",
    "4x4x4": "4x4x4",
    "5x5x5": "5x5x5",
    "6x6x6": "6x6x6",
    "7x7x7": "7x7x7",
    Megaminx: "Megaminx",
    Clock: "Clock",
    "Square-1": "Square-1",
    Pyraminx: "Pyraminx",
    Skewb: "Skewb",
    FTO: "FTO",
});

/** Sufijo de modalidad para el nombre legacy de un store. */
const LEGACY_MODALITY_SUFFIX = Object.freeze({
    [MODALITY.STANDARD]: "",
    [MODALITY.ONE_HANDED]: "_oh",
    [MODALITY.BLINDFOLDED]: "_blind",
});

/** Raíz legacy de la object store para cada evento (nomenclatura histórica). */
const LEGACY_STEMS = Object.freeze({
    "2x2x2": "cube2x2",
    "3x3x3": "cube3x3",
    "4x4x4": "cube4x4",
    "5x5x5": "cube5x5",
    "6x6x6": "cube6x6",
    "7x7x7": "cube7x7",
    Megaminx: "cubeMegaminx",
    Clock: "cubeClock",
    "Square-1": "cubeSq1",
    Pyraminx: "cubePiraminx",
    Skewb: "cubeSkewb",
    FTO: "cubeFTO",
});

/** Categorías legacy (labels de la UI antigua) → combo [event, modality]. */
const LEGACY_CATEGORY_TO_COMBO = Object.freeze({
    "2x2x2": ["2x2x2", MODALITY.STANDARD],
    "3x3x3": ["3x3x3", MODALITY.STANDARD],
    "4x4x4": ["4x4x4", MODALITY.STANDARD],
    "5x5x5": ["5x5x5", MODALITY.STANDARD],
    "6x6x6": ["6x6x6", MODALITY.STANDARD],
    "7x7x7": ["7x7x7", MODALITY.STANDARD],
    Megaminx: ["Megaminx", MODALITY.STANDARD],
    Clock: ["Clock", MODALITY.STANDARD],
    "Square-1": ["Square-1", MODALITY.STANDARD],
    Pyraminx: ["Pyraminx", MODALITY.STANDARD],
    Skewb: ["Skewb", MODALITY.STANDARD],
    "3x3 OH": ["3x3x3", MODALITY.ONE_HANDED],
    "3x3 Blind": ["3x3x3", MODALITY.BLINDFOLDED],
    "4x4 Blind": ["4x4x4", MODALITY.BLINDFOLDED],
    "5x5 Blind": ["5x5x5", MODALITY.BLINDFOLDED],
    FTO: ["FTO", MODALITY.STANDARD],
});

/** @param {string} event @param {string} modality @returns {string} */
export function comboKey(event, modality) {
    return `${event}|${modality}`;
}

/** @param {string} event @returns {string} Etiqueta corta para la UI. */
export function eventLabel(event) {
    return EVENT_LABELS[event] ?? event;
}

/**
 * Etiqueta legible de un combo (ej: "3x3", "3x3 OH", "4x4 Blind").
 * @param {string} event @param {string} modality @returns {string}
 */
export function comboLabel(event, modality) {
    const base = eventLabel(event);
    if (modality === MODALITY.ONE_HANDED) return `${base} OH`;
    if (modality === MODALITY.BLINDFOLDED) return `${base} Blind`;
    return base;
}

/**
 * Nombre legacy de la object store para un combo (slots 1-3).
 * Reutiliza las stores históricas para preservar los datos existentes.
 * @param {string} event @param {string} modality @param {number} slot
 * @returns {string | null}
 */
export function legacyStoreFor(event, modality, slot) {
    const stem = LEGACY_STEMS[event];
    if (!stem) return null;
    const sufijo = LEGACY_MODALITY_SUFFIX[modality] ?? "";
    return slot <= 1 ? `${stem}${sufijo}` : `${stem}${sufijo}_session${slot}`;
}

/**
 * Nombre definitivo de la object store para un combo y slot de sesión.
 * Los slots 1-3 conservan el nombre legacy (compatibilidad de datos);
 * los slots 4+ usan la nomenclatura nueva por combo.
 * @param {string} event @param {string} modality @param {number} slot
 * @returns {string}
 */
export function storeNameFor(event, modality, slot) {
    if (slot <= 3) {
        const legacy = legacyStoreFor(event, modality, slot);
        if (legacy) return legacy;
    }
    return `cube_${event}_${modality}_s${slot}`;
}

/**
 * Convierte una categoría legacy (label de la UI antigua) en su combo.
 * @param {string} categoriaLegacy @returns {{ event: string, modality: string } | null}
 */
export function legacyCategoryToCombo(categoriaLegacy) {
    const sinSesion = categoriaLegacy.replace(/ Session \d+$/, "").trim();
    const combo = LEGACY_CATEGORY_TO_COMBO[sinSesion];
    if (!combo) return null;
    return { event: combo[0], modality: combo[1] };
}

/**
 * Extrae el número de sesión de un identificador legacy ("3x3 Session 2" → 2).
 * @param {string} categoriaLegacy @returns {number}
 */
export function legacySessionNumber(categoriaLegacy) {
    const match = /Session (\d+)$/.exec(categoriaLegacy);
    return match ? Number(match[1]) : 1;
}

/**
 * Nombre de sesión por defecto para un slot.
 * @param {number} slot @returns {string}
 */
export function defaultSessionName(slot) {
    return `Session ${slot}`;
}

/**
 * Id de sesión determinístico basado en combo + slot.
 * Forward-compatible con F6: si el seed de la tabla `sessions` inserta en el
 * orden de listCombos() × slot, los ids generados aquí coinciden con los reales.
 * @param {string} event @param {string} modality @param {number} slot
 * @returns {number} Id positivo, o -1 si el combo no es válido.
 */
export function sessionIdFor(event, modality, slot) {
    const combos = listCombos();
    const index = combos.findIndex(
        (combo) => combo.event === event && combo.modality === modality,
    );
    if (index === -1) return -1;
    return index * MAX_SESSIONS_PER_EVENT + slot;
}

/** Sufijos de modalidad expuestos (reutiliza MODALITY_LABELS para la UI). */
export { MODALITY_LABELS };
