import { isEvent, listModalities } from "../../../domain/constants.js";
import { ValidationError } from "../../../domain/errors.js";
import { validateSessionName } from "../../../domain/validators.js";
import { isValidUuid } from "../../../utils/uuid.js";

/**
 * DTO de persistencia de una sesión. Es el shape almacenado en la tabla `sessions`
 * y la frontera entre infraestructura y el resto de la aplicación.
 * @typedef {object} SessionDto
 * @property {string} id UUID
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
  updatedAt = null,
  isDeleted = false,
  deletedAt = null,
  isDefault = false,
}) {
  if (!isValidUuid(id)) {
    throw new ValidationError(`Invalid session id (must be UUID v4): ${id}`);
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
  if (updatedAt !== null && (!Number.isInteger(updatedAt) || updatedAt <= 0)) {
    throw new ValidationError(`Invalid updatedAt: ${updatedAt}`);
  }
  if (typeof isDeleted !== "boolean") {
    throw new ValidationError(`isDeleted must be boolean, got ${isDeleted}`);
  }
  if (deletedAt !== null && (!Number.isInteger(deletedAt) || deletedAt <= 0)) {
    throw new ValidationError(`deletedAt must be integer timestamp > 0 or null, got ${deletedAt}`);
  }
  if (isDeleted && deletedAt === null) {
    throw new ValidationError("deletedAt must be set when isDeleted is true");
  }
  if (!isDeleted && deletedAt !== null) {
    throw new ValidationError("deletedAt must be null when isDeleted is false");
  }
  if (typeof isDefault !== "boolean") {
    throw new ValidationError(`isDefault must be boolean, got ${isDefault}`);
  }

  return { id, event, modality, name: normalizedName, createdAt, updatedAt, isDeleted, deletedAt, isDefault };
}
