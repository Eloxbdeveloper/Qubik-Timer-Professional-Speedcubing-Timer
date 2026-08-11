import { isEvent, listModalities } from "../../../domain/constants.js";
import { ValidationError } from "../../../domain/errors.js";
import { validateSessionName } from "../../../domain/validators.js";

/**
 * DTO de persistencia de una sesión. Es el shape almacenado en la tabla `sessions`
 * y la frontera entre infraestructura y el resto de la aplicación.
 * @typedef {object} SessionDto
 * @property {number} id
 * @property {string} event
 * @property {string} modality
 * @property {string} name
 * @property {number} createdAt
 * @property {number} updatedAt
 */

/**
 * Construye y valida un DTO de sesión.
 * @param {object} input
 * @returns {SessionDto}
 */
export function createSessionDto({
  id,
  event,
  modality,
  name,
  createdAt,
  updatedAt,
}) {
  if (id !== undefined && (!Number.isInteger(id) || id <= 0)) {
    throw new ValidationError(`Invalid session id: ${id}`);
  }
  if (!isEvent(event)) {
    throw new ValidationError(`Unknown event: "${event}"`);
  }
  if (!listModalities(event).includes(modality)) {
    throw new ValidationError(`Invalid modality "${modality}" for event "${event}"`);
  }
  const normalizedName = validateSessionName(name);
  if (!Number.isInteger(createdAt) || createdAt <= 0) {
    throw new ValidationError(`Invalid createdAt: ${createdAt}`);
  }
  if (!Number.isInteger(updatedAt) || updatedAt <= 0) {
    throw new ValidationError(`Invalid updatedAt: ${updatedAt}`);
  }

  return { id, event, modality, name: normalizedName, createdAt, updatedAt };
}
