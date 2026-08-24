import { Solve } from "../../domain/entities/solve.js";
import { Penalty } from "../../domain/values/penalty.js";
import { PENALTY } from "../../domain/constants.js";
import { randomUuid, isValidUuid } from "../../utils/uuid.js";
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
   * @param {string} input.sessionId UUID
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
      id: randomUuid(),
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
   * @param {string} id
   * @param {null | "+2" | "DNF"} penalty
   * @returns {Promise<void>}
   */
  async updatePenalty(id, penalty) {
    if (!isValidUuid(id)) {
      throw new ValidationError("id must be a valid UUID");
    }
    await this.#repository.updatePenalty(id, Penalty.from(penalty).value);
  }

  /**
   * @param {string} id
   * @returns {Promise<void>}
   */
  async deleteSolve(id) {
    if (!isValidUuid(id)) {
      throw new ValidationError("id must be a valid UUID");
    }
    await this.#repository.delete(id);
  }

  /**
   * Solves de una sesión en orden de inserción.
   * @param {string} sessionId UUID
   * @returns {Promise<Solve[]>}
   */
  async listForSession(sessionId) {
    if (!isValidUuid(sessionId)) throw new ValidationError("sessionId must be a valid UUID");
    return this.#repository.listBySession(sessionId);
  }

  /**
   * Últimos solves de una sesión (nuevos primero).
   * @param {string} sessionId UUID
   * @param {number} limit
   * @returns {Promise<Solve[]>}
   */
  async listRecentForSession(sessionId, limit) {
    if (!isValidUuid(sessionId)) throw new ValidationError("sessionId must be a valid UUID");
    if (!Number.isInteger(limit) || limit <= 0) {
      throw new ValidationError("limit must be a positive integer");
    }
    return this.#repository.listRecentBySession(sessionId, limit);
  }

  /**
   * Busca varios solves por sus UUIDs.
   * @param {string[]} ids
   * @returns {Promise<Solve[]>}
   */
  async findByIds(ids) {
    return this.#repository.findByIds(ids);
  }
}
