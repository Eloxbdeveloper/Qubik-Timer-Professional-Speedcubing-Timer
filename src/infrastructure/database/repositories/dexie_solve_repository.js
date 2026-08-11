import { SolveRepository } from "../../../application/repositories/solve_repository.js";
import { solveToDto, dtoToSolve } from "../mappers/solve_mapper.js";
import { createSolveDto } from "../dto/solve_dto.js";

/**
 * Implementación de SolveRepository sobre Dexie.
 * La tabla `solves` guarda DTOs; al leer devuelve entidades.
 */
export class DexieSolveRepository extends SolveRepository {
  /** @type {Dexie} */
  #db;

  /** @param {Dexie} db */
  constructor(db) {
    super();
    this.#db = db;
  }

  /** @inheritDoc */
  async add(solve) {
    const dto = solveToDto(solve);
    await this.#db.solves.add(dto);
    return dtoToSolve(dto);
  }

  /** @inheritDoc */
  async listBySession(sessionId) {
    const dtos = await this.#db.solves.where("sessionId").equals(sessionId).sortBy("createdAt");
    return dtos.map(dtoToSolve);
  }

  /** @inheritDoc */
  async listRecentBySession(sessionId, limit) {
    const dtos = await this.#db.solves
      .where("sessionId")
      .equals(sessionId)
      .sortBy("createdAt")
      .reverse()
      .limit(limit)
      .toArray();
    return dtos.map(dtoToSolve);
  }

  /** @inheritDoc */
  async updatePenalty(id, penaltyValue) {
    await this.#db.solves.update(id, { penalty: penaltyValue, updatedAt: Date.now() });
  }

  /** @inheritDoc */
  async findByIds(ids) {
    const dtos = await this.#db.solves.bulkGet(ids);
    return dtos.filter((dto) => dto !== undefined).map(dtoToSolve);
  }

  /** @inheritDoc */
  async update(solve) {
    const dto = solveToDto(solve);
    await this.#db.solves.update(dto.id, {
      sessionId: dto.sessionId,
      event: dto.event,
      modality: dto.modality,
      timeMs: dto.timeMs,
      scramble: dto.scramble,
      penalty: dto.penalty,
      createdAt: dto.createdAt,
      updatedAt: dto.updatedAt,
    });
  }

  /** @inheritDoc */
  async delete(id) {
    await this.#db.solves.delete(id);
  }
}
