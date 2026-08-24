import { isValidCombo } from "../constants.js";
import { Penalty } from "../values/penalty.js";
import { isValidUuid } from "../../utils/uuid.js";
import { ValidationError } from "../errors.js";

/** @param {number} value @param {string} field */
function assertPositiveInt(value, field) {
  if (!Number.isInteger(value) || value <= 0) {
    throw new ValidationError(`${field} must be a positive integer, got ${value}`);
  }
}

/** @param {number} value @param {string} field */
function assertNonNegativeInt(value, field) {
  if (!Number.isInteger(value) || value < 0) {
    throw new ValidationError(`${field} must be a non-negative integer, got ${value}`);
  }
}

/**
 * Entidad de dominio Solve.
 * Inmutable: `timeMs` nunca se modifica; la penalización se modela como value object.
 */
export class Solve {
  #id;
  #sessionId;
  #event;
  #modality;
  #timeMs;
  #scramble;
  #penalty;
  #createdAt;
  #updatedAt;

  constructor({
    id = null,
    sessionId,
    event,
    modality,
    timeMs,
    scramble,
    penalty,
    createdAt,
    updatedAt,
  }) {
    if (id !== null && !isValidUuid(id)) {
      throw new ValidationError(`Invalid solve id: ${id}`);
    }
    if (!isValidUuid(sessionId)) {
      throw new ValidationError(`Invalid sessionId (must be UUID v4): ${sessionId}`);
    }
    if (!isValidCombo(event, modality)) {
      throw new ValidationError(`Invalid combo: "${event}/${modality}"`);
    }
    assertNonNegativeInt(timeMs, "timeMs");
    if (typeof scramble !== "string") {
      throw new ValidationError("scramble must be a string");
    }
    if (!(penalty instanceof Penalty)) {
      throw new ValidationError("penalty must be a Penalty instance");
    }
    assertPositiveInt(createdAt, "createdAt");
    assertPositiveInt(updatedAt, "updatedAt");

    this.#id = id;
    this.#sessionId = sessionId;
    this.#event = event;
    this.#modality = modality;
    this.#timeMs = timeMs;
    this.#scramble = scramble;
    this.#penalty = penalty;
    this.#createdAt = createdAt;
    this.#updatedAt = updatedAt;
    Object.freeze(this);
  }

  /** @returns {string | null} */
  get id() {
    return this.#id;
  }

  /** @returns {string} UUID de la sesión */
  get sessionId() {
    return this.#sessionId;
  }

  /** @returns {string} */
  get event() {
    return this.#event;
  }

  /** @returns {string} */
  get modality() {
    return this.#modality;
  }

  /** @returns {number} Tiempo base en milisegundos. */
  get timeMs() {
    return this.#timeMs;
  }

  /** @returns {string} */
  get scramble() {
    return this.#scramble;
  }

  /** @returns {Penalty} */
  get penalty() {
    return this.#penalty;
  }

  /** @returns {boolean} */
  get isDnf() {
    return this.#penalty.isDnf;
  }

  /** @returns {number | null} Tiempo efectivo (null si DNF). */
  get effectiveTimeMs() {
    return this.#penalty.effectiveTimeMs(this.#timeMs);
  }

  /** @returns {number} Época en ms de creación. */
  get createdAt() {
    return this.#createdAt;
  }

  /** @returns {number} Época en ms de última actualización. */
  get updatedAt() {
    return this.#updatedAt;
  }

  /** Clona el solve asignando un id persistido. @returns {Solve} */
  withId(id) {
    return new Solve({
      id,
      sessionId: this.#sessionId,
      event: this.#event,
      modality: this.#modality,
      timeMs: this.#timeMs,
      scramble: this.#scramble,
      penalty: this.#penalty,
      createdAt: this.#createdAt,
      updatedAt: this.#updatedAt,
    });
  }
}
