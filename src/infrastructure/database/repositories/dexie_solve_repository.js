import { SolveRepository } from "../../../application/repositories/solve_repository.js";
import { solveToDto, dtoToSolve } from "../mappers/solve_mapper.js";

/**
 * Implementación de SolveRepository sobre Dexie.
 * La tabla `solves` guarda DTOs; al leer devuelve entidades.
 * Operaciones de borrado son soft-delete (isDeleted).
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
  async listBySession(sessionId, { includeDeleted = false } = {}) {
    const dtos = await this.#db.solves.where("sessionId").equals(sessionId).sortBy("createdAt");
    const filtered = includeDeleted ? dtos : dtos.filter((d) => !d.isDeleted);
    return filtered.map(dtoToSolve);
  }

  /** @inheritDoc */
  async listRecentBySession(sessionId, limit, { includeDeleted = false } = {}) {
    const dtos = await this.#db.solves
      .where("sessionId")
      .equals(sessionId)
      .sortBy("createdAt");
    const filtered = includeDeleted ? dtos : dtos.filter((d) => !d.isDeleted);
    const recent = filtered.slice(-limit).reverse();
    return recent.map(dtoToSolve);
  }

  /** @inheritDoc */
  async updatePenalty(id, penaltyValue) {
    const dto = await this.#db.solves.get(id);
    if (!dto) return;
    if (dto.isDeleted) return;
    if (dto.penalty === penaltyValue) return;
    await this.#db.solves.update(id, { penalty: penaltyValue, updatedAt: Date.now() });
  }

  /** @inheritDoc */
  async findByIds(ids, { includeDeleted = true } = {}) {
    const dtos = await this.#db.solves.bulkGet(ids);
    const filtered = dtos.filter((dto) => dto !== undefined);
    const result = includeDeleted ? filtered : filtered.filter((d) => !d.isDeleted);
    return result.map(dtoToSolve);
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
      isDeleted: dto.isDeleted,
      deletedAt: dto.deletedAt,
    });
  }

  /** @inheritDoc */
  async delete(id) {
    const now = Date.now();
    const deletedAt = now;
    await this.#db.solves.update(id, { isDeleted: true, deletedAt, updatedAt: now });
  }

  /** @inheritDoc */
  async getById(id, { includeDeleted = true } = {}) {
    const dto = await this.#db.solves.get(id);
    if (!dto) return null;
    if (!includeDeleted && dto.isDeleted) return null;
    return dtoToSolve(dto);
  }
}
