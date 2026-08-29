import { PENALTY, PLUS_TWO_MS } from "../constants.js";
import { ValidationError } from "../errors.js";

/**
 * Value object de penalización WCA.
 * El tiempo base de un solve es inmutable; la penalización solo lo modifica al
 * computar el tiempo efectivo: "+2" suma 2000 ms y "DNF" invalida el resultado.
 */
export class Penalty {
  /** @type {null | "+2" | "DNF"} */
  #value;

  constructor(value) {
    this.#value = value;
    Object.freeze(this);
  }

  /** @returns {Penalty} Sin penalización. */
  static none() {
    return new Penalty(PENALTY.NONE);
  }

  /** @returns {Penalty} Penalización "+2". */
  static plusTwo() {
    return new Penalty(PENALTY.PLUS_TWO);
  }

  /** @returns {Penalty} Penalización "DNF". */
  static dnf() {
    return new Penalty(PENALTY.DNF);
  }

  /**
   * @param {null | undefined | "+2" | "DNF"} value
   * @returns {Penalty}
   */
  static from(value) {
    if (value === null || value === undefined) return Penalty.none();
    if (value === PENALTY.PLUS_TWO || value === PENALTY.DNF) {
      return new Penalty(value);
    }
    throw new ValidationError(`Invalid penalty value: "${value}"`);
  }

  /** @returns {null | "+2" | "DNF"} Valor crudo persistible. */
  get value() {
    return this.#value;
  }

  /** @returns {boolean} True si el solve fue descalificado. */
  get isDnf() {
    return this.#value === PENALTY.DNF;
  }

  /** @returns {boolean} True si el solve tiene alguna penalización. */
  get hasPenalty() {
    return this.#value !== null;
  }

  /**
   * Tiempo efectivo en ms (time + 2000 si "+2"; null si DNF).
   * @param {number} timeMs Tiempo base en milisegundos.
   * @returns {number | null}
   */
  effectiveTimeMs(timeMs) {
    if (this.isDnf) return null;
    return timeMs + (this.#value === PENALTY.PLUS_TWO ? PLUS_TWO_MS : 0);
  }
}
