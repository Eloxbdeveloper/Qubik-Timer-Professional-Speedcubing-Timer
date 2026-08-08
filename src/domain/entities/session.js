import { isValidCombo } from "../constants.js";
import { ValidationError } from "../errors.js";

/** @param {number} value @param {string} field */
function assertPositiveInt(value, field) {
  if (!Number.isInteger(value) || value <= 0) {
    throw new ValidationError(`${field} must be a positive integer, got ${value}`);
  }
}

/**
 * Entidad de dominio Session.
 * Scopeada a un combo [event, modality]: una sesión solo contiene solves de ese combo.
 */
export class Session {
  #id;
  #event;
  #modality;
  #name;
  #createdAt;
  #updatedAt;

  constructor({ id = null, event, modality, name, createdAt, updatedAt }) {
    if (id !== null) assertPositiveInt(id, "id");
    if (!isValidCombo(event, modality)) {
      throw new ValidationError(`Invalid combo: "${event}/${modality}"`);
    }
    if (typeof name !== "string" || name.trim() === "") {
      throw new ValidationError("name must be a non-empty string");
    }
    assertPositiveInt(createdAt, "createdAt");
    assertPositiveInt(updatedAt, "updatedAt");

    this.#id = id;
    this.#event = event;
    this.#modality = modality;
    this.#name = name;
    this.#createdAt = createdAt;
    this.#updatedAt = updatedAt;
    Object.freeze(this);
  }

  /** @returns {number | null} */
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

  /** Clona la sesión asignando un id persistido. @returns {Session} */
  withId(id) {
    return new Session({
      id,
      event: this.#event,
      modality: this.#modality,
      name: this.#name,
      createdAt: this.#createdAt,
      updatedAt: this.#updatedAt,
    });
  }
}
