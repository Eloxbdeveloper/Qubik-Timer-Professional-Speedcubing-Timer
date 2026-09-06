import { SessionRepository } from "../../../application/repositories/session_repository.js";
import { sessionToDto, dtoToSession } from "../mappers/session_mapper.js";
import { createSessionDto } from "../dto/session_dto.js";

/**
 * Implementación de SessionRepository sobre Dexie.
 * `deleteCascade` hace soft-delete de la sesión y sus solves.
 * Identidad de sesión: UUID (string) como primary key.
 */
export class DexieSessionRepository extends SessionRepository {
  /** @type {Dexie} */
  #db;

  /** @param {Dexie} db */
  constructor(db) {
    super();
    this.#db = db;
  }

  /** @inheritDoc */
  async add(session) {
    const dto = sessionToDto(session);
    await this.#db.sessions.add(dto);
    return dtoToSession(dto);
  }

  /** @inheritDoc */
  async getById(id, { includeDeleted = true } = {}) {
    const dto = await this.#db.sessions.get(id);
    if (!dto) return null;
    if (!includeDeleted && dto.isDeleted) return null;
    return dtoToSession(dto);
  }

  /** @inheritDoc */
  async listByCombo(event, modality, { includeDeleted = false } = {}) {
    const dtos = await this.#db.sessions
      .where("[event+modality]")
      .equals([event, modality])
      .sortBy("createdAt");
    const filtered = includeDeleted ? dtos : dtos.filter((d) => !d.isDeleted);
    return filtered.map(dtoToSession);
  }

  /** @inheritDoc */
  async listAll({ includeDeleted = false } = {}) {
    const dtos = await this.#db.sessions.toArray();
    const filtered = includeDeleted ? dtos : dtos.filter((d) => !d.isDeleted);
    return filtered.map(dtoToSession);
  }

  /** @inheritDoc */
  async countByCombo(event, modality, { includeDeleted = false } = {}) {
    const dtos = await this.#db.sessions.where("[event+modality]").equals([event, modality]).toArray();
    if (includeDeleted) return dtos.length;
    return dtos.filter((d) => !d.isDeleted).length;
  }

  /** @inheritDoc */
  async countAll({ includeDeleted = false } = {}) {
    if (includeDeleted) return this.#db.sessions.count();
    const all = await this.#db.sessions.toArray();
    return all.filter((d) => !d.isDeleted).length;
  }

  /** @inheritDoc */
  async rename(id, name) {
    const dto = await this.#db.sessions.get(id);
    if (!dto) throw new Error(`Session ${id} not found`);
    if (dto.name === name) {
      return dtoToSession(dto);
    }
    const now = Date.now();
    await this.#db.sessions.update(id, { name, updatedAt: now });
    const updated = await this.#db.sessions.get(id);
    return dtoToSession(updated);
  }

  /** @inheritDoc */
  async deleteCascade(id) {
    await this.#db.transaction("rw", this.#db.sessions, this.#db.solves, async () => {
      const deletedAt = Date.now();
      // Soft-delete solves sin tocar updatedAt (requerimiento: isDeleted/deletedAt si, updatedAt no)
      await this.#db.solves.where("sessionId").equals(id).modify({ isDeleted: true, deletedAt });
      // Soft-delete session sin tocar updatedAt
      await this.#db.sessions.update(id, { isDeleted: true, deletedAt });
    });
  }

  /** @inheritDoc */
  async mergeDuplicates() {
    return this.#db.transaction("rw", this.#db.sessions, this.#db.solves, async () => {
      const dtos = await this.#db.sessions.toArray();
      const active = dtos.filter((d) => !d.isDeleted);
      /** @type {Map<string, import("../dto/session_dto.js").SessionDto[]>} */
      const groups = new Map();

      for (const dto of active) {
        const key = `${dto.event}|${dto.modality}|${dto.name}`;
        if (!groups.has(key)) {
          groups.set(key, []);
        }
        groups.get(key).push(dto);
      }

      let merged = 0;
      for (const group of groups.values()) {
        if (group.length < 2) continue;
        group.sort((a, b) => {
          if (a.createdAt !== b.createdAt) return a.createdAt - b.createdAt;
          const aUpd = a.updatedAt ?? -1;
          const bUpd = b.updatedAt ?? -1;
          if (aUpd !== bUpd) return aUpd - bUpd;
          return a.id.localeCompare(b.id);
        });
        const keeper = group[0].id;
        const orphans = group.slice(1).map((d) => d.id);

        // Con PK compuesta [id+sessionId] no se puede mutar sessionId con modify;
        // se migra copiando los solves a la nueva clave.
        const orphanSolves = await this.#db.solves.where("sessionId").anyOf(orphans).toArray();
        if (orphanSolves.length > 0) {
          await this.#db.solves.bulkDelete(orphanSolves.map((d) => [d.id, d.sessionId]));
          const migrated = orphanSolves.map((d) => ({ ...d, sessionId: keeper }));
          await this.#db.solves.bulkAdd(migrated);
        }

        await this.#db.sessions.bulkDelete(orphans);
        merged++;
      }

      return { merged };
    });
  }
}
