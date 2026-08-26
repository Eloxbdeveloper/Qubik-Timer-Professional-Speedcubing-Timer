import { isValidCombo } from "../constants.js";
import { ValidationError } from "../errors.js";
import { validateSessionName } from "../validators.js";
import { isValidUuid, randomUuid } from "../../utils/uuid.js";

/**
 * Entidad de dominio Session.
 * Scopeada a un combo [event, modality]: una sesión solo contiene solves de ese combo.
 * Identidad estable: UUID (generado al crear, inmutable).
 */
export class Session {
  #id;
  #event;
  #modality;
  #name;
  #createdAt;
  #updatedAt;
  #isDeleted;
  #deletedAt;
  #isDefault;

  constructor({ id = null, event, modality, name, createdAt, updatedAt = null, isDeleted = false, deletedAt = null, isDefault = false }) {
    const uuid = id ?? randomUuid();
    if (!isValidUuid(uuid)) {
      throw new ValidationError(`Invalid session id (must be UUID v4): ${uuid}`);
    }
    if (!isValidCombo(event, modality)) {
      throw new ValidationError(`Invalid combo: "${event}/${modality}"`);
    }
    const normalizedName = validateSessionName(name);
    if (!Number.isInteger(createdAt) || createdAt <= 0) {
      throw new ValidationError(`Invalid createdAt: ${createdAt}`);
    }
    if (updatedAt !== null && (!Number.isInteger(updatedAt) || updatedAt <= 0)) {
      throw new ValidationError(`Invalid updatedAt: ${updatedAt}`);
    }
    if (updatedAt !== null && createdAt > updatedAt) {
      throw new ValidationError(`createdAt (${createdAt}) must be <= updatedAt (${updatedAt})`);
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

    this.#id = uuid;
    this.#event = event;
    this.#modality = modality;
    this.#name = normalizedName;
    this.#createdAt = createdAt;
    this.#updatedAt = updatedAt;
    this.#isDeleted = isDeleted;
    this.#deletedAt = deletedAt;
    this.#isDefault = isDefault;
    Object.freeze(this);
  }

  /** @returns {string} UUID */
  get id() {
    return this.#id;
  }

  /** @returns {string} */
  get event() {
    return this.#event;
  }

  /** @returns {string} */
  get modality() {
    return this.#modality;
  }

  /** @returns {string} */
  get name() {
    return this.#name;
  }

  /** @returns {number} Época en ms de creación. */
  get createdAt() {
    return this.#createdAt;
  }

  /** @returns {number | null} Época en ms de última actualización. */
  get updatedAt() {
    return this.#updatedAt;
  }

  /** @returns {boolean} */
  get isDeleted() {
    return this.#isDeleted;
  }

  /** @returns {number | null} Timestamp de eliminación. */
  get deletedAt() {
    return this.#deletedAt;
  }

  /** @returns {boolean} Si es sesión creada por defecto (semilla). */
  get isDefault() {
    return this.#isDefault;
  }

  /** Clave compuesta única del combo al que pertenece la sesión. */
  get comboKey() {
    return `${this.#event}|${this.#modality}`;
  }
}
