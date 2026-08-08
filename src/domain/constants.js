/**
 * Constantes de dominio: eventos, modalidades, combos válidos y límites.
 * Fuente única de verdad para la validación de eventos/modalidades en todo el sistema.
 */

/** Modalidades soportadas por un evento. */
export const MODALITY = Object.freeze({
  STANDARD: "standard",
  ONE_HANDED: "oneHanded",
  BLINDFOLDED: "blindfolded",
});

/** Labels para mostrar en la UI, derivados de la modalidad. */
export const MODALITY_LABELS = Object.freeze({
  [MODALITY.STANDARD]: "Standard",
  [MODALITY.ONE_HANDED]: "One Handed",
  [MODALITY.BLINDFOLDED]: "Blindfolded",
});

/**
 * Eventos soportados, en el orden de la UI.
 * Los cubos usan nomenclatura WCA 3D (2x2x2, 3x3x3, ...).
 */
export const EVENTS = Object.freeze([
  "2x2x2",
  "3x3x3",
  "4x4x4",
  "5x5x5",
  "6x6x6",
  "7x7x7",
  "Megaminx",
  "Clock",
  "Square-1",
  "Pyraminx",
  "Skewb",
  "FTO",
]);

/**
 * Modalidades válidas por evento (combos permitidos).
 * La modalidad describe al solucionador (Standard / One Handed / Blindfolded),
 * no las características físicas del cubo, por lo que aplica a todos los eventos.
 */
export const EVENT_MODALITIES = Object.freeze({
  "2x2x2": [MODALITY.STANDARD, MODALITY.ONE_HANDED, MODALITY.BLINDFOLDED],
  "3x3x3": [MODALITY.STANDARD, MODALITY.ONE_HANDED, MODALITY.BLINDFOLDED],
  "4x4x4": [MODALITY.STANDARD, MODALITY.ONE_HANDED, MODALITY.BLINDFOLDED],
  "5x5x5": [MODALITY.STANDARD, MODALITY.ONE_HANDED, MODALITY.BLINDFOLDED],
  "6x6x6": [MODALITY.STANDARD, MODALITY.ONE_HANDED, MODALITY.BLINDFOLDED],
  "7x7x7": [MODALITY.STANDARD, MODALITY.ONE_HANDED, MODALITY.BLINDFOLDED],
  Megaminx: [MODALITY.STANDARD, MODALITY.ONE_HANDED, MODALITY.BLINDFOLDED],
  Clock: [MODALITY.STANDARD, MODALITY.ONE_HANDED, MODALITY.BLINDFOLDED],
  "Square-1": [MODALITY.STANDARD, MODALITY.ONE_HANDED, MODALITY.BLINDFOLDED],
  Pyraminx: [MODALITY.STANDARD, MODALITY.ONE_HANDED, MODALITY.BLINDFOLDED],
  Skewb: [MODALITY.STANDARD, MODALITY.ONE_HANDED, MODALITY.BLINDFOLDED],
  FTO: [MODALITY.STANDARD, MODALITY.ONE_HANDED, MODALITY.BLINDFOLDED],
});

/**
 * Configuración de scrambles (cubing.js) por combo [evento, modalidad].
 * `cubingId` es el evento oficial de cubing.js y `puzzleId` el puzzle del visor.
 */
export const SCRAMBLE_EVENTS = Object.freeze({
  "2x2x2": {
    [MODALITY.STANDARD]: { cubingId: "222", puzzleId: "2x2x2" },
    [MODALITY.ONE_HANDED]: { cubingId: "222", puzzleId: "2x2x2" },
    [MODALITY.BLINDFOLDED]: { cubingId: "222", puzzleId: "2x2x2" },
  },
  "3x3x3": {
    [MODALITY.STANDARD]: { cubingId: "333", puzzleId: "3x3x3" },
    [MODALITY.ONE_HANDED]: { cubingId: "333", puzzleId: "3x3x3" },
    [MODALITY.BLINDFOLDED]: { cubingId: "333bf", puzzleId: "3x3x3" },
  },
  "4x4x4": {
    [MODALITY.STANDARD]: { cubingId: "444", puzzleId: "4x4x4" },
    [MODALITY.ONE_HANDED]: { cubingId: "444", puzzleId: "4x4x4" },
    [MODALITY.BLINDFOLDED]: { cubingId: "444", puzzleId: "4x4x4" },
  },
  "5x5x5": {
    [MODALITY.STANDARD]: { cubingId: "555", puzzleId: "5x5x5" },
    [MODALITY.ONE_HANDED]: { cubingId: "555", puzzleId: "5x5x5" },
    [MODALITY.BLINDFOLDED]: { cubingId: "555", puzzleId: "5x5x5" },
  },
  "6x6x6": {
    [MODALITY.STANDARD]: { cubingId: "666", puzzleId: "6x6x6" },
    [MODALITY.ONE_HANDED]: { cubingId: "666", puzzleId: "6x6x6" },
    [MODALITY.BLINDFOLDED]: { cubingId: "666", puzzleId: "6x6x6" },
  },
  "7x7x7": {
    [MODALITY.STANDARD]: { cubingId: "777", puzzleId: "7x7x7" },
    [MODALITY.ONE_HANDED]: { cubingId: "777", puzzleId: "7x7x7" },
    [MODALITY.BLINDFOLDED]: { cubingId: "777", puzzleId: "7x7x7" },
  },
  Megaminx: {
    [MODALITY.STANDARD]: { cubingId: "minx", puzzleId: "megaminx" },
    [MODALITY.ONE_HANDED]: { cubingId: "minx", puzzleId: "megaminx" },
    [MODALITY.BLINDFOLDED]: { cubingId: "minx", puzzleId: "megaminx" },
  },
  Clock: {
    [MODALITY.STANDARD]: { cubingId: "clock", puzzleId: "clock" },
    [MODALITY.ONE_HANDED]: { cubingId: "clock", puzzleId: "clock" },
    [MODALITY.BLINDFOLDED]: { cubingId: "clock", puzzleId: "clock" },
  },
  "Square-1": {
    [MODALITY.STANDARD]: { cubingId: "sq1", puzzleId: "square1" },
    [MODALITY.ONE_HANDED]: { cubingId: "sq1", puzzleId: "square1" },
    [MODALITY.BLINDFOLDED]: { cubingId: "sq1", puzzleId: "square1" },
  },
  Pyraminx: {
    [MODALITY.STANDARD]: { cubingId: "pyram", puzzleId: "pyraminx" },
    [MODALITY.ONE_HANDED]: { cubingId: "pyram", puzzleId: "pyraminx" },
    [MODALITY.BLINDFOLDED]: { cubingId: "pyram", puzzleId: "pyraminx" },
  },
  Skewb: {
    [MODALITY.STANDARD]: { cubingId: "skewb", puzzleId: "skewb" },
    [MODALITY.ONE_HANDED]: { cubingId: "skewb", puzzleId: "skewb" },
    [MODALITY.BLINDFOLDED]: { cubingId: "skewb", puzzleId: "skewb" },
  },
  FTO: {
    [MODALITY.STANDARD]: { cubingId: "fto", puzzleId: "fto" },
    [MODALITY.ONE_HANDED]: { cubingId: "fto", puzzleId: "fto" },
    [MODALITY.BLINDFOLDED]: { cubingId: "fto", puzzleId: "fto" },
  },
});

/** Máximo de sesiones por combo [evento, modalidad]. */
export const MAX_SESSIONS_PER_EVENT = 10;

/** Sesiones creadas por combo en el arranque inicial (el resto se crean bajo demanda). */
export const DEFAULT_SESSIONS_PER_EVENT = 1;

/** Penalizaciones WCA: valor almacenado en cada solve. */
export const PENALTY = Object.freeze({
  NONE: null,
  PLUS_TWO: "+2",
  DNF: "DNF",
});

/** Valores permitidos para el campo `penalty` de un solve. */
export const PENALTY_VALUES = Object.freeze([
  PENALTY.PLUS_TWO,
  PENALTY.DNF,
]);

/** Penalización en milisegundos que se suma a un solve "+2". */
export const PLUS_TWO_MS = 2000;

/** Unidades soportadas para interpretar un entero sin punto en la entrada manual. */
export const MANUAL_INPUT_UNITS = Object.freeze([
  "seconds",
  "centiseconds",
  "milliseconds",
]);

/** Milisegundos que representa un entero sin punto según la unidad de entrada manual. */
export const MANUAL_INPUT_UNIT_MS = Object.freeze({
  seconds: 1000,
  centiseconds: 10,
  milliseconds: 1,
});

/** Unidad por defecto al interpretar enteros en la entrada manual (default csTimer). */
export const DEFAULT_MANUAL_INPUT_UNIT = "centiseconds";

/** @param {string} event @returns {boolean} */
export function isEvent(event) {
  return EVENTS.includes(event);
}

/** @param {string} event @param {string} modality @returns {boolean} */
export function isValidCombo(event, modality) {
  return isEvent(event) && (EVENT_MODALITIES[event] ?? []).includes(modality);
}

/** @param {string} event @returns {string[]} Modalidades válidas para el evento. */
export function listModalities(event) {
  return isEvent(event) ? [...EVENT_MODALITIES[event]] : [];
}

/** @returns {{ event: string, modality: string }[]} Todos los combos válidos. */
export function listCombos() {
  return EVENTS.flatMap((event) =>
    EVENT_MODALITIES[event].map((modality) => ({ event, modality })),
  );
}

/** @param {string} event @param {string} modality @returns {{ cubingId: string, puzzleId: string }} */
export function getScrambleConfig(event, modality) {
  return SCRAMBLE_EVENTS[event]?.[modality] ?? null;
}
