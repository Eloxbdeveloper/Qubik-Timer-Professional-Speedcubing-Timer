import { SessionRepository } from "../../../application/repositories/session_repository.js";
import { sessionToDto, dtoToSession } from "../mappers/session_mapper.js";
import { createSessionDto } from "../dto/session_dto.js";

/**
 * Implementación de SessionRepository sobre Dexie.
 * `deleteCascade` borra la sesión y sus solves en una única transacción atómica.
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
    const id = await this.#db.sessions.add(dto);
    return dtoToSession(createSessionDto({ ...dto, id }));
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
      .sortBy("id");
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
      /** @type {Map<string, number[]>} */
      const groups = new Map();

      for (const dto of dtos) {
        const key = `${dto.event}|${dto.modality}|${dto.name}`;
        if (!groups.has(key)) {
          groups.set(key, []);
        }
        groups.get(key).push(dto.id);
      }

      let merged = 0;
      for (const ids of groups.values()) {
        if (ids.length < 2) continue;
        ids.sort((a, b) => a - b);
        const [keeper, ...orphans] = ids;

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
