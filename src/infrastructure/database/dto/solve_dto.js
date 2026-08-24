import { isEvent, listModalities, PENALTY_VALUES } from "../../../domain/constants.js";
import { ValidationError } from "../../../domain/errors.js";
import { isValidUuid } from "../../../utils/uuid.js";

/**
 * DTO de persistencia de un solve. Es el shape almacenado en la tabla `solves`
 * y la frontera entre infraestructura y el resto de la aplicación.
 * @typedef {object} SolveDto
 * @property {string} id
 * @property {string} sessionId UUID de la sesión
 * @property {string} event
 * @property {string} modality
 * @property {number} timeMs
 * @property {string} scramble
 * @property {null | "+2" | "DNF"} penalty
 * @property {number} createdAt
 * @property {number} updatedAt
 */

/**
 * Construye y valida un DTO de solve.
 * @param {object} input
 * @returns {SolveDto}
 */
export function createSolveDto({
  id,
  sessionId,
  event,
  modality,
  timeMs,
  scramble,
  penalty,
  createdAt,
  updatedAt,
}) {
  if (id !== undefined && !isValidUuid(id)) {
    throw new ValidationError(`Invalid solve id: ${id}`);
  }
  if (!isValidUuid(sessionId)) {
    throw new ValidationError(`Invalid sessionId (must be UUID v4): ${sessionId}`);
  }
  if (!isEvent(event)) {
    throw new ValidationError(`Unknown event: "${event}"`);
  }
  if (!listModalities(event).includes(modality)) {
    throw new ValidationError(`Invalid modality "${modality}" for event "${event}"`);
  }
  if (!Number.isInteger(timeMs) || timeMs < 0) {
    throw new ValidationError(`Invalid timeMs: ${timeMs}`);
  }
  if (typeof scramble !== "string") {
    throw new ValidationError("scramble must be a string");
  }
  if (penalty !== null && !PENALTY_VALUES.includes(penalty)) {
    throw new ValidationError(`Invalid penalty: "${penalty}"`);
  }
  if (!Number.isInteger(createdAt) || createdAt <= 0) {
    throw new ValidationError(`Invalid createdAt: ${createdAt}`);
  }
  if (!Number.isInteger(updatedAt) || updatedAt <= 0) {
    throw new ValidationError(`Invalid updatedAt: ${updatedAt}`);
  }

  return {
    id,
    sessionId,
    event,
    modality,
    timeMs,
    scramble,
    penalty,
    createdAt,
    updatedAt,
  };
}
