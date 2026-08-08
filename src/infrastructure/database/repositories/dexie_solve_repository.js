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
    const id = await this.#db.solves.add(dto);
    return dtoToSolve(createSolveDto({ ...dto, id }));
  }

  /** @inheritDoc */
  async listBySession(sessionId) {
    const dtos = await this.#db.solves.where("sessionId").equals(sessionId).sortBy("id");
    return dtos.map(dtoToSolve);
  }

  /** @inheritDoc */
  async listRecentBySession(sessionId, limit) {
    const dtos = await this.#db.solves
      .where("sessionId")
      .equals(sessionId)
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
  async delete(id) {
    await this.#db.solves.delete(id);
  }
}
