import { ImportRepository } from "../../../application/repositories/import_repository.js";
import { Session } from "../../../domain/entities/session.js";
import { Solve } from "../../../domain/entities/solve.js";
import { MAX_SESSIONS_PER_EVENT } from "../../../domain/constants.js";
import { createSessionDto } from "../dto/session_dto.js";
import { createSolveDto } from "../dto/solve_dto.js";

/**
 * Implementacion de ImportRepository sobre Dexie.
 * Ejecuta la insercion de sesiones y solves dentro de una transaccion atomica.
 * Identidad de sesión por UUID.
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
   * `solvesToCreate` ya contiene `sessionId` (UUID) resuelto.
   * `solvesToUpdate` ya contiene `sessionId` (resuelto desde la BD).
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

      /** @type {Map<string, string>} UUID -> UUID */
      const sessionIds = new Map(existingSessionIds);

      /** @type {Map<string, {name:string}[]>} cache por combo */
      const comboSessions = new Map();
      const createdIds = new Set();

      for (const session of sessionsToCreate) {
        if (createdIds.has(session.id)) {
          throw new Error(`Duplicate session id "${session.id}"`);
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

        // Si ya existe una sesión con ese UUID (carrera), es error recuperable para retry
        const existsById = await this.#db.sessions.get(session.id);
        if (existsById) {
          throw new Error(`Session "${session.name}" with id "${session.id}" already exists`);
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
          id: session.id,
          event: session.event,
          modality: session.modality,
          name: session.name,
          createdAt: session.createdAt,
          updatedAt: session.updatedAt,
        });
        await this.#db.sessions.add(dto);
        sessionIds.set(session.id, session.id);
        createdIds.add(session.id);
        existing.push({ name: dto.name });
        sessionsImported++;
      }

      const solveDtosToCreate = [];
      for (const solve of solvesToCreate) {
        const sessionId = solve.sessionId;
        if (!sessionId || !sessionIds.has(sessionId)) {
          // Verificar si la sesión existe en DB (reused pero no en map por carrera)
          const exists = await this.#db.sessions.get(sessionId);
          if (!exists) {
            throw new Error(
              `Solve references unresolved session "${solve.sessionName}" for ${solve.event}/${solve.modality}`,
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
