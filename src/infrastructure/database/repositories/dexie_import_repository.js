import { ImportRepository } from "../../../application/repositories/import_repository.js";
import { Session } from "../../../domain/entities/session.js";
import { Solve } from "../../../domain/entities/solve.js";
import { Penalty } from "../../../domain/values/penalty.js";
import { MAX_SESSIONS_PER_EVENT } from "../../../domain/constants.js";
import { createSessionDto } from "../dto/session_dto.js";
import { createSolveDto } from "../dto/solve_dto.js";

/**
 * Implementacion de ImportRepository sobre Dexie.
 * Ejecuta la insercion de sesiones y solves dentro de una transaccion atomica.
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
   *
   * `solvesToCreate` contiene `sessionName`; el repositorio lo resuelve al
   * `sessionId` real combinando las sesiones existentes con las nuevas.
   * `solvesToUpdate` ya contiene `sessionId` (resuelto desde la BD) porque un
   * solve existente no debe cambiar de sesion durante la importacion.
   */
  async importBatch({
    sessionsToCreate,
    existingSessionIds,
    solvesToCreate,
    solvesToUpdate,
    maxSessionsPerEvent = MAX_SESSIONS_PER_EVENT,
  }) {
    return this.#db.transaction("rw", this.#db.sessions, this.#db.solves, async () => {
      let sessionsImported = 0;
      let solvesImported = 0;
      let solvesUpdated = 0;

      /** @type {Map<string, number>} */
      const sessionIds = new Map(existingSessionIds);

      /**
       * Cache por combo de las sesiones existentes dentro de la transaccion,
       * para detectar duplicados creados concurrentemente sin repetir lecturas.
       * @type {Map<string, {name:string}[]>}
       */
      const comboSessions = new Map();

      /** Claves de sesion ya insertadas en esta transaccion (defensa en profundidad). */
      const createdKeys = new Set();

      for (const session of sessionsToCreate) {
        const key = sessionKey(session);
        if (createdKeys.has(key)) {
          throw new Error(
            `Duplicate session "${session.name}" for ${session.event}/${session.modality}`,
          );
        }

        const comboKey = `${session.event}|${session.modality}`;
        let existing = comboSessions.get(comboKey);
        if (existing === undefined) {
          existing = await this.#db.sessions
            .where("[event+modality]")
            .equals([session.event, session.modality])
            .toArray();
          comboSessions.set(comboKey, existing);
        }

        if (existing.some((s) => s.name === session.name)) {
          throw new Error(
            `Session "${session.name}" for ${session.event}/${session.modality} already exists`,
          );
        }

        if (maxSessionsPerEvent !== Infinity && existing.length >= maxSessionsPerEvent) {
          throw new Error(
            `Max sessions (${maxSessionsPerEvent}) reached for combo ${session.event}/${session.modality}`,
          );
        }

        const dto = createSessionDto({
          event: session.event,
          modality: session.modality,
          name: session.name,
          createdAt: session.createdAt,
          updatedAt: session.updatedAt,
        });
        const id = await this.#db.sessions.add(dto);
        sessionIds.set(key, id);
        createdKeys.add(key);
        existing.push({ name: dto.name });
        sessionsImported++;
      }

      const solveDtosToCreate = [];
      for (const solve of solvesToCreate) {
        const sessionId = sessionIds.get(sessionKeyFromSolve(solve));
        if (sessionId === undefined) {
          throw new Error(
            `Solve references unresolved session "${solve.sessionName}" for ${solve.event}/${solve.modality}`,
          );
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
          }),
        );
      }
      await bulkAddInChunks(this.#db.solves, solveDtosToCreate, 5000);
      solvesImported += solveDtosToCreate.length;

      const solveDtosToUpdate = solvesToUpdate.map((solve) =>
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
        }),
      );
      await bulkPutInChunks(this.#db.solves, solveDtosToUpdate, 5000);
      solvesUpdated += solveDtosToUpdate.length;

      return { sessionsImported, solvesImported, solvesUpdated };
    });
  }
}

function sessionKey(session) {
  return `${session.event}|${session.modality}|${session.name}`;
}

function sessionKeyFromSolve(solve) {
  return `${solve.event}|${solve.modality}|${solve.sessionName}`;
}

/**
 * bulkAdd por chunks para evitar el coste de miles de awaits secuenciales
 * dentro de una transacción.
 * @param {Dexie.Table} table
 * @param {object[]} items
 * @param {number} chunkSize
 */
async function bulkAddInChunks(table, items, chunkSize) {
  for (let i = 0; i < items.length; i += chunkSize) {
    const chunk = items.slice(i, i + chunkSize);
    await table.bulkAdd(chunk);
  }
}

/**
 * bulkPut por chunks.
 * @param {Dexie.Table} table
 * @param {object[]} items
 * @param {number} chunkSize
 */
async function bulkPutInChunks(table, items, chunkSize) {
  for (let i = 0; i < items.length; i += chunkSize) {
    const chunk = items.slice(i, i + chunkSize);
    await table.bulkPut(chunk);
  }
}
