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

  constructor({ id = null, event, modality, name, createdAt, updatedAt }) {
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
    if (!Number.isInteger(updatedAt) || updatedAt <= 0) {
      throw new ValidationError(`Invalid updatedAt: ${updatedAt}`);
    }

    this.#id = uuid;
    this.#event = event;
    this.#modality = modality;
    this.#name = normalizedName;
    this.#createdAt = createdAt;
    this.#updatedAt = updatedAt;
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

  /** @returns {number} Época en ms de última actualización. */
  get updatedAt() {
    return this.#updatedAt;
  }

  /** Clave compuesta única del combo al que pertenece la sesión. */
  get comboKey() {
    return `${this.#event}|${this.#modality}`;
  }
}
