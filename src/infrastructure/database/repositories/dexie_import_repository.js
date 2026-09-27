import { ImportRepository } from "../../../application/repositories/import_repository.js";
import { MAX_SESSIONS_PER_EVENT } from "../../../domain/constants.js";
import { createSessionDto } from "../dto/session_dto.js";
import { createSolveDto } from "../dto/solve_dto.js";

/**
 * Implementacion de ImportRepository sobre Dexie.
 * Ejecuta la insercion de sesiones y solves dentro de una transaccion atomica.
 * Identidad de sesión por UUID. Soporta soft-delete con isDeleted/deletedAt.
 */
export class DexieImportRepository extends ImportRepository {
  /** @type {Dexie} */
  #db;

  /** @param {Dexie} db */
  constructor(db) {
    super();
    this.#db = db;
  }

  /**
   * @inheritDoc
   */
  async importBatch({
    sessionsToCreate,
    sessionsToUpdate = [],
    existingSessionIds,
    solvesToCreate,
    solvesToUpdate,
    maxSessionsPerEvent = MAX_SESSIONS_PER_EVENT,
  }) {
    return this.#db.transaction("rw", this.#db.sessions, this.#db.solves, async () => {
      let sessionsImported = 0;
      let sessionsUpdated = 0;
      let sessionsDeleted = 0;
      let solvesImported = 0;
      let solvesUpdated = 0;
      let solvesDeleted = 0;

      /** @type {Map<string, string>} UUID -> UUID */
      const sessionIds = new Map(existingSessionIds);

      /** @type {Map<string, {name:string,isDeleted:boolean}[]>} cache por combo (solo activas para límite) */
      const comboSessions = new Map();
      const createdIds = new Set();

      for (const session of sessionsToCreate) {
        if (createdIds.has(session.id)) {
          throw new Error(`Duplicate session id "${session.id}"`);
        }

        const comboKey = `${session.event}|${session.modality}`;
        let existing = comboSessions.get(comboKey);
        if (existing === undefined) {
          const all = await this.#db.sessions
            .where("[event+modality]")
            .equals([session.event, session.modality])
            .toArray();
          existing = all.filter((s) => !s.isDeleted);
          comboSessions.set(comboKey, existing);
        }

        const existsById = await this.#db.sessions.get(session.id);
        if (existsById) {
          throw new Error(`Session "${session.name}" with id "${session.id}" already exists`);
        }

        if (existing.some((s) => s.name === session.name && !s.isDeleted)) {
          throw new Error(
            `Session "${session.name}" for ${session.event}/${session.modality} already exists`,
          );
        }

        const isDeleted = session.isDeleted ?? false;
        if (!isDeleted && maxSessionsPerEvent !== Infinity && existing.length >= maxSessionsPerEvent) {
          throw new Error(
            `Max sessions (${maxSessionsPerEvent}) reached for combo ${session.event}/${session.modality}`,
          );
        }

        const dto = createSessionDto({
          id: session.id,
          event: session.event,
          modality: session.modality,
          name: session.name,
          createdAt: session.createdAt,
          updatedAt: session.updatedAt,
          isDeleted: session.isDeleted ?? false,
          deletedAt: session.deletedAt ?? null,
          isDefault: session.isDefault ?? false,
        });
        await this.#db.sessions.add(dto);
        sessionIds.set(session.id, session.id);
        createdIds.add(session.id);
        if (!isDeleted) {
          existing.push({ name: dto.name, isDeleted: dto.isDeleted });
        }
        sessionsImported++;
      }

      // Aplicar actualizaciones de sesiones existentes (soft-delete, restore, rename)
      const cascadedSessionIds = new Set();
      for (const upd of sessionsToUpdate) {
        const existing = await this.#db.sessions.get(upd.id);
        if (!existing) continue;
        const isRealDelete = upd.isDeleted === true && existing.isDeleted === false;
        const patch = {};
        if (upd.name !== undefined && upd.name !== existing.name) patch.name = upd.name;
        if (upd.isDeleted !== undefined && upd.isDeleted !== existing.isDeleted) {
          patch.isDeleted = upd.isDeleted;
          patch.deletedAt = upd.deletedAt ?? null;
        }
        // Solo incluir updatedAt si no es un borrado real (requerimiento: updatedAt no cambia al eliminar)
        if (upd.updatedAt !== undefined && !isRealDelete) patch.updatedAt = upd.updatedAt;
        // Solo actualizar si hay cambios
        if (Object.keys(patch).length > 0) {
          await this.#db.sessions.update(upd.id, patch);
          if (isRealDelete) {
            // Contar solo como deleted, no como updated
            sessionsDeleted++;
            cascadedSessionIds.add(upd.id);
            // Soft-delete en cascada de sus solves (sin tocar updatedAt)
            const deletedAt = patch.deletedAt ?? Date.now();
            const activeSolves = await this.#db.solves.where("sessionId").equals(upd.id).filter((s) => !s.isDeleted).toArray();
            if (activeSolves.length > 0) {
              solvesDeleted += activeSolves.length;
              await this.#db.solves.where("sessionId").equals(upd.id).filter((s) => !s.isDeleted).modify({ isDeleted: true, deletedAt });
            }
          } else {
            sessionsUpdated++;
          }
        }
      }

      const solveDtosToCreate = [];
      for (const solve of solvesToCreate) {
        const sessionId = solve.sessionId;
        if (!sessionId || !sessionIds.has(sessionId)) {
          const exists = await this.#db.sessions.get(sessionId);
          if (!exists) {
            throw new Error(
              `Solve references unresolved session "${solve.sessionName ?? solve.sessionId}" for ${solve.event}/${solve.modality}`,
            );
          }
          sessionIds.set(sessionId, sessionId);
        }

        solveDtosToCreate.push(
          createSolveDto({
            id: solve.id,
            sessionId,
            event: solve.event,
            modality: solve.modality,
            timeMs: solve.timeMs,
            scramble: solve.scramble,
            penalty: solve.penalty,
            createdAt: solve.createdAt,
            updatedAt: solve.updatedAt,
            isDeleted: solve.isDeleted ?? false,
            deletedAt: solve.deletedAt ?? null,
          }),
        );
      }
      await bulkAddInChunks(this.#db.solves, solveDtosToCreate, 5000);
      solvesImported += solveDtosToCreate.length;

      // Separar solves a actualizar en borrados reales vs actualizaciones normales
      const solvesToDelete = [];
      const solvesToUpdateNormal = [];
      if (solvesToUpdate.length > 0) {
        const keys = solvesToUpdate.map((s) => [s.id, s.sessionId]);
        const existingDtos = await this.#db.solves.bulkGet(keys);
        const existingMap = new Map();
        for (let i = 0; i < keys.length; i++) {
          const dto = existingDtos[i];
          if (dto) existingMap.set(`${keys[i][0]}|${keys[i][1]}`, dto);
        }
        for (const solve of solvesToUpdate) {
          // Si el solve pertenece a una sesion ya borrada en cascada, ya fue contado
          if (cascadedSessionIds.has(solve.sessionId)) continue;
          const key = `${solve.id}|${solve.sessionId}`;
          const existing = existingMap.get(key);
          const isRealDelete = solve.isDeleted === true && existing && existing.isDeleted === false;
          if (isRealDelete) {
            solvesToDelete.push(solve);
          } else {
            solvesToUpdateNormal.push(solve);
          }
        }
      }

      // Aplicar borrados sin tocar updatedAt
      for (const solve of solvesToDelete) {
        const deletedAt = solve.deletedAt ?? Date.now();
        await this.#db.solves.update([solve.id, solve.sessionId], { isDeleted: true, deletedAt });
        solvesDeleted++;
      }

      const solveDtosToUpdateNormal = solvesToUpdateNormal.map((solve) =>
        createSolveDto({
          id: solve.id,
          sessionId: solve.sessionId,
          event: solve.event,
          modality: solve.modality,
          timeMs: solve.timeMs,
          scramble: solve.scramble,
          penalty: solve.penalty,
          createdAt: solve.createdAt,
          updatedAt: solve.updatedAt,
          isDeleted: solve.isDeleted ?? false,
          deletedAt: solve.deletedAt ?? null,
        }),
      );
      await bulkPutInChunks(this.#db.solves, solveDtosToUpdateNormal, 5000);
      solvesUpdated += solveDtosToUpdateNormal.length;

      return { sessionsImported, sessionsUpdated, sessionsDeleted, solvesImported, solvesUpdated, solvesDeleted };
    });
  }
}

async function bulkAddInChunks(table, items, chunkSize) {
  for (let i = 0; i < items.length; i += chunkSize) {
    const chunk = items.slice(i, i + chunkSize);
    await table.bulkAdd(chunk);
  }
}

async function bulkPutInChunks(table, items, chunkSize) {
  for (let i = 0; i < items.length; i += chunkSize) {
    const chunk = items.slice(i, i + chunkSize);
    await table.bulkPut(chunk);
  }
}
