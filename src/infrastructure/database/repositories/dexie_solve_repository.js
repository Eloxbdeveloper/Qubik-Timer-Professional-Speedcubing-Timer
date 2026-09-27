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
    // Con PK compuesta [id+sessionId], get por id solo recupera el primero; usar where para soportar múltiples.
    const dtos = await this.#db.solves.where("id").equals(id).toArray();
    const dto = dtos[0];
    if (!dto) return;
    if (dto.isDeleted) return;
    if (dto.penalty === penaltyValue) return;
    await this.#db.solves.update([dto.id, dto.sessionId], { penalty: penaltyValue, updatedAt: Date.now() });
  }

  /** @inheritDoc */
  async findByIds(ids, { includeDeleted = true } = {}) {
    // Con PK compuesta, bulkGet por id solo no es válido; buscar por índice secundario.
    const dtos = await this.#db.solves.where("id").anyOf(ids).toArray();
    const result = includeDeleted ? dtos : dtos.filter((d) => !d.isDeleted);
    return result.map(dtoToSolve);
  }

  /** @inheritDoc */
  async getByCompositeKey(id, sessionId, { includeDeleted = true } = {}) {
    const dto = await this.#db.solves.get([id, sessionId]);
    if (!dto) return null;
    if (!includeDeleted && dto.isDeleted) return null;
    return dtoToSolve(dto);
  }

  /** @inheritDoc */
  async findByCompositeKeys(keys, { includeDeleted = true } = {}) {
    const compoundKeys = keys.map((k) => [k.id, k.sessionId]);
    const dtos = await this.#db.solves.bulkGet(compoundKeys);
    const filtered = dtos.filter((dto) => dto !== undefined);
    const result = includeDeleted ? filtered : filtered.filter((d) => !d.isDeleted);
    return result.map(dtoToSolve);
  }

  /** @inheritDoc */
  async update(solve) {
    const dto = solveToDto(solve);
    await this.#db.solves.update([dto.id, dto.sessionId], {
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
    const deletedAt = Date.now();
    // Con PK compuesta, eliminar todos los solves con ese id (normalmente uno) manteniendo compatibilidad.
    // Requerimiento: al eliminar solo isDeleted/deletedAt, no updatedAt
    const dtos = await this.#db.solves.where("id").equals(id).toArray();
    for (const dto of dtos) {
      if (dto.isDeleted) continue;
      await this.#db.solves.update([dto.id, dto.sessionId], { isDeleted: true, deletedAt });
    }
  }

  /** @inheritDoc */
  async getById(id, { includeDeleted = true } = {}) {
    const dtos = await this.#db.solves.where("id").equals(id).toArray();
    const dto = dtos[0];
    if (!dto) return null;
    if (!includeDeleted && dto.isDeleted) return null;
    return dtoToSolve(dto);
  }
}
