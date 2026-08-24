import { SessionRepository } from "../../../application/repositories/session_repository.js";
import { sessionToDto, dtoToSession } from "../mappers/session_mapper.js";
import { createSessionDto } from "../dto/session_dto.js";

/**
 * Implementación de SessionRepository sobre Dexie.
 * `deleteCascade` borra la sesión y sus solves en una única transacción atómica.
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
  async getById(id) {
    const dto = await this.#db.sessions.get(id);
    return dto ? dtoToSession(dto) : null;
  }

  /** @inheritDoc */
  async listByCombo(event, modality) {
    const dtos = await this.#db.sessions
      .where("[event+modality]")
      .equals([event, modality])
      .sortBy("createdAt");
    return dtos.map(dtoToSession);
  }

  /** @inheritDoc */
  async listAll() {
    const dtos = await this.#db.sessions.toArray();
    return dtos.map(dtoToSession);
  }

  /** @inheritDoc */
  async countByCombo(event, modality) {
    return this.#db.sessions.where("[event+modality]").equals([event, modality]).count();
  }

  /** @inheritDoc */
  async countAll() {
    return this.#db.sessions.count();
  }

  /** @inheritDoc */
  async rename(id, name) {
    await this.#db.sessions.update(id, { name, updatedAt: Date.now() });
    const dto = await this.#db.sessions.get(id);
    return dtoToSession(dto);
  }

  /** @inheritDoc */
  async deleteCascade(id) {
    await this.#db.transaction("rw", this.#db.sessions, this.#db.solves, async () => {
      await this.#db.solves.where("sessionId").equals(id).delete();
      await this.#db.sessions.delete(id);
    });
  }

  /** @inheritDoc */
  async mergeDuplicates() {
    return this.#db.transaction("rw", this.#db.sessions, this.#db.solves, async () => {
      const dtos = await this.#db.sessions.toArray();
      /** @type {Map<string, import("../dto/session_dto.js").SessionDto[]>} */
      const groups = new Map();

      for (const dto of dtos) {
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
          if (a.updatedAt !== b.updatedAt) return a.updatedAt - b.updatedAt;
          return a.id.localeCompare(b.id);
        });
        const keeper = group[0].id;
        const orphans = group.slice(1).map((d) => d.id);

        await this.#db.solves
          .where("sessionId")
          .anyOf(orphans)
          .modify({ sessionId: keeper });

        await this.#db.sessions.bulkDelete(orphans);
        merged++;
      }

      return { merged };
    });
  }
}
