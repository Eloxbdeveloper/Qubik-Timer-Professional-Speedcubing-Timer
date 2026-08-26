import { ValidationError } from "../errors.js";

/**
 * Formato canonico de exportacion. Es la frontera entre la aplicacion
 * y el archivo JSON que el usuario descarga.
 * @typedef {object} ExportPayload
 * @property {number} version Version del schema de exportacion.
 * @property {number} exportedAt Epoch ms de cuando se genero el archivo.
 * @property {ExportSession[]} sessions Sesiones exportadas (con UUID).
 * @property {ExportSolve[]} solves Solves exportados (con sessionId y sessionName).
 * @property {ExportSettings} [settings] Ajustes exportados.
 */

/**
 * @typedef {object} ExportSession
 * @property {string} id UUID de la sesión
 * @property {string} event
 * @property {string} modality
 * @property {string} name
 * @property {number} createdAt
 * @property {number | null} updatedAt
 * @property {boolean} isDeleted
 * @property {number | null} deletedAt
 * @property {boolean} isDefault
 */

/**
 * @typedef {object} ExportSolve
 * @property {string} id UUID unico e inmutable del solve.
 * @property {string} sessionId UUID de la sesión (referencia principal).
 * @property {string} event
 * @property {string} modality
 * @property {string} sessionName Nombre de la sesion a la que pertenece dentro del mismo combo (compatibilidad/contexto).
 * @property {number} timeMs
 * @property {string} scramble
 * @property {null | "+2" | "DNF"} penalty
 * @property {number} createdAt
 * @property {number | null} updatedAt
 * @property {boolean} isDeleted
 * @property {number | null} deletedAt
 */

/**
 * @typedef {object} ExportSettings
 * @property {object} config
 * @property {object} averagePrefs
 */

export const EXPORT_VERSION = 1;
export const EXPORT_FILENAME = "qubik-timer-backup.json";

/**
 * Construye el payload de exportacion a partir de datos ya normalizados.
 * Funcion pura: no toca IndexedDB ni el DOM.
 *
 * @param {object} input
 * @param {ExportSession[]} input.sessions
 * @param {ExportSolve[]} input.solves
 * @param {ExportSettings} [input.settings]
 * @param {number} [input.exportedAt]
 * @returns {ExportPayload}
 */
export function buildExportPayload({ sessions, solves, settings, exportedAt = Date.now() }) {
  if (!Array.isArray(sessions)) {
    throw new ValidationError("sessions must be an array");
  }
  if (!Array.isArray(solves)) {
    throw new ValidationError("solves must be an array");
  }
  if (settings !== undefined && (settings === null || typeof settings !== "object")) {
    throw new ValidationError("settings must be an object");
  }

  return {
    version: EXPORT_VERSION,
    exportedAt,
    sessions,
    solves,
    settings,
  };
}
