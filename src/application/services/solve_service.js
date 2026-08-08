import { Solve } from "../../domain/entities/solve.js";
import { Penalty } from "../../domain/values/penalty.js";
import { PENALTY } from "../../domain/constants.js";
import { ValidationError } from "../../domain/errors.js";

/**
 * Casos de uso de solves. Orquesta el repositorio inyectado; no conoce Dexie.
 */
export class SolveService {
  /** @type {import("../repositories/solve_repository.js").SolveRepository} */
  #repository;

  /** @param {import("../repositories/solve_repository.js").SolveRepository} repository */
  constructor(repository) {
    this.#repository = repository;
  }

  /**
   * @param {object} input
   * @param {number} input.sessionId
   * @param {string} input.event
   * @param {string} input.modality
   * @param {number} input.timeMs
   * @param {string} input.scramble
   * @param {null | "+2" | "DNF"} [input.penalty]
   * @returns {Promise<Solve>}
   */
  async addSolve({ sessionId, event, modality, timeMs, scramble, penalty = PENALTY.NONE }) {
    const now = Date.now();
    const solve = new Solve({
      sessionId,
      event,
      modality,
      timeMs,
      scramble,
      penalty: Penalty.from(penalty),
      createdAt: now,
      updatedAt: now,
    });
    return this.#repository.add(solve);
  }

  /**
   * @param {number} id
   * @param {null | "+2" | "DNF"} penalty
   * @returns {Promise<void>}
   */
  async updatePenalty(id, penalty) {
    if (!Number.isInteger(id) || id <= 0) {
      throw new ValidationError("id must be a positive integer");
    }
    await this.#repository.updatePenalty(id, Penalty.from(penalty).value);
  }

  /**
   * @param {number} id
   * @returns {Promise<void>}
   */
  async deleteSolve(id) {
    await this.#repository.delete(id);
  }

  /**
   * Solves de una sesión en orden de inserción.
   * @param {number} sessionId
   * @returns {Promise<Solve[]>}
   */
  async listForSession(sessionId) {
    return this.#repository.listBySession(sessionId);
  }

  /**
   * Últimos solves de una sesión (nuevos primero).
   * @param {number} sessionId
   * @param {number} limit
   * @returns {Promise<Solve[]>}
   */
  async listRecentForSession(sessionId, limit) {
    if (!Number.isInteger(limit) || limit <= 0) {
      throw new ValidationError("limit must be a positive integer");
    }
    return this.#repository.listRecentBySession(sessionId, limit);
  }
}
