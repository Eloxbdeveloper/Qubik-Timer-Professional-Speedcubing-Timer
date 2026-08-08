import { MODALITY } from "../../domain/constants.js";

/**
 * Conocimiento de la estructura de la base de datos legacy ("registros").
 * Mapea los 48 object stores de solves (16 combos × 3 sesiones) a su combo
 * [evento, modalidad] y sesión, y los labels de `selects_db` a ese mismo combo.
 * Fuente única de verdad para la migración; el resto del código no lo duplica.
 */

/** Nombre de la base de datos antigua. */
export const LEGACY_DATABASE_NAME = "registros";

/** Stores de metadatos/settings de la base antigua (no de solves). */
export const LEGACY_SETTINGS_STORES = Object.freeze([
  "promDB",
  "configDB",
  "selects_db",
]);

/** Sesiones de la base antigua por combo (siempre 3). */
export const LEGACY_SESSIONS_PER_EVENT = 3;

/**
 * Normaliza un label o store name legacy a una clave canónica.
 * Tolerante a las variantes históricas: "3x3"/"3x3x3", "3x3 OH"/"3x3_oh",
 * "Square-1"/"Sq1", "Pyraminx"/"Piraminx", guiones, espacios y guion bajo.
 * @param {string} value
 * @returns {string}
 */
export function normalizeKey(value) {
  let key = String(value).toLowerCase().replace(/[\s_-]+/g, "");
  key = key.replace(/^(\d+)x(\d+)(?!x)/, "$1x$2x$2");
  return key;
}

/**
 * Definiciones de combo por raíz de store legacy. `labels` son las variantes
 * de nombre de categoría conocidas en `selects_db` / UI.
 * @type {{ root: string, event: string, modality: string, labels: string[] }[]}
 */
const ROOTS = Object.freeze([
  { root: "cube2x2", event: "2x2x2", modality: MODALITY.STANDARD, labels: ["2x2", "2x2x2"] },
  { root: "cube3x3", event: "3x3x3", modality: MODALITY.STANDARD, labels: ["3x3", "3x3x3"] },
  { root: "cube4x4", event: "4x4x4", modality: MODALITY.STANDARD, labels: ["4x4", "4x4x4"] },
  { root: "cube5x5", event: "5x5x5", modality: MODALITY.STANDARD, labels: ["5x5", "5x5x5"] },
  { root: "cube6x6", event: "6x6x6", modality: MODALITY.STANDARD, labels: ["6x6", "6x6x6"] },
  { root: "cube7x7", event: "7x7x7", modality: MODALITY.STANDARD, labels: ["7x7", "7x7x7"] },
  { root: "cubeMegaminx", event: "Megaminx", modality: MODALITY.STANDARD, labels: ["Megaminx"] },
  { root: "cubeClock", event: "Clock", modality: MODALITY.STANDARD, labels: ["Clock"] },
  { root: "cubeSq1", event: "Square-1", modality: MODALITY.STANDARD, labels: ["Square-1", "Sq1"] },
  { root: "cubePiraminx", event: "Pyraminx", modality: MODALITY.STANDARD, labels: ["Pyraminx", "Piraminx"] },
  { root: "cubeSkewb", event: "Skewb", modality: MODALITY.STANDARD, labels: ["Skewb"] },
  {
    root: "cube3x3_oh",
    event: "3x3x3",
    modality: MODALITY.ONE_HANDED,
    labels: ["3x3 OH", "3x3x3 OH", "3x3_oh"],
  },
  {
    root: "cube3x3_blind",
    event: "3x3x3",
    modality: MODALITY.BLINDFOLDED,
    labels: ["3x3 Blind", "3x3x3 Blind", "3x3_blind"],
  },
  {
    root: "cube4x4_blind",
    event: "4x4x4",
    modality: MODALITY.BLINDFOLDED,
    labels: ["4x4 Blind", "4x4x4 Blind", "4x4_blind"],
  },
  {
    root: "cube5x5_blind",
    event: "5x5x5",
    modality: MODALITY.BLINDFOLDED,
    labels: ["5x5 Blind", "5x5x5 Blind", "5x5_blind"],
  },
  { root: "cubeFTO", event: "FTO", modality: MODALITY.STANDARD, labels: ["FTO"] },
]);

/**
 * @param {string} event
 * @param {string} modality
 * @param {number} sessionIndex
 * @returns {string} Clave estable que referencia la sesión en el snapshot.
 */
export function sessionKeyFor(event, modality, sessionIndex) {
  return `${event}|${modality}|${sessionIndex}`;
}

/** @type {Map<string, object>} Store name exacto → info de combo/sesión. */
const STORE_MAP = new Map();

/** @type {Map<string, object>} Label normalizado → info de combo/sesión. */
const LABEL_MAP = new Map();

for (const def of ROOTS) {
  for (let sessionIndex = 1; sessionIndex <= LEGACY_SESSIONS_PER_EVENT; sessionIndex++) {
    const storeName =
      sessionIndex === 1 ? def.root : `${def.root}_session${sessionIndex}`;
    const info = Object.freeze({
      event: def.event,
      modality: def.modality,
      sessionIndex,
      sessionName: `Session ${sessionIndex}`,
      storeName,
      sessionKey: sessionKeyFor(def.event, def.modality, sessionIndex),
    });
    STORE_MAP.set(storeName, info);
    for (const label of def.labels) {
      LABEL_MAP.set(normalizeKey(`${label} Session ${sessionIndex}`), info);
    }
  }
}

/** @returns {string[]} Los 48 store names de solves legacy. */
export function listLegacySolveStores() {
  return [...STORE_MAP.keys()];
}

/** @param {string} name @returns {boolean} */
export function isLegacySolveStore(name) {
  return STORE_MAP.has(name);
}

/** @param {string} name @returns {boolean} True si el store pertenece a la DB legacy. */
export function isLegacyStoreName(name) {
  return STORE_MAP.has(name) || LEGACY_SETTINGS_STORES.includes(name);
}

/**
 * Resuelve un store name exacto de solves a su combo/sesión.
 * @param {string} storeName
 * @returns {object | null} info con event, modality, sessionIndex, sessionName, storeName, sessionKey.
 */
export function resolveComboByStoreName(storeName) {
  return STORE_MAP.get(storeName) ?? null;
}

/**
 * Resuelve el label de `selects_db` (p. ej. "3x3x3 Session 1") a su combo/sesión.
 * @param {string} label
 * @returns {object | null}
 */
export function resolveComboByLabel(label) {
  return LABEL_MAP.get(normalizeKey(label)) ?? null;
}
