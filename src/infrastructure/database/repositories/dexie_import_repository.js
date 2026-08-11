import { ImportRepository } from "../../../application/repositories/import_repository.js";
import { Session } from "../../../domain/entities/session.js";
import { Solve } from "../../../domain/entities/solve.js";
import { Penalty } from "../../../domain/values/penalty.js";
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
  async importBatch({ sessionsToCreate, existingSessionIds, solvesToCreate, solvesToUpdate }) {
    return this.#db.transaction("rw", this.#db.sessions, this.#db.solves, async () => {
      let sessionsImported = 0;
      let solvesImported = 0;
      let solvesUpdated = 0;

      /** @type {Map<string, number>} */
      const sessionIds = new Map(existingSessionIds);

      for (const session of sessionsToCreate) {
        const dto = createSessionDto({
          event: session.event,
          modality: session.modality,
          name: session.name,
          createdAt: session.createdAt,
          updatedAt: session.updatedAt,
        });
        const id = await this.#db.sessions.add(dto);
        sessionIds.set(sessionKey(dto), id);
        sessionsImported++;
      }

      for (const solve of solvesToCreate) {
        const sessionId = sessionIds.get(sessionKeyFromSolve(solve));
        if (sessionId === undefined) {
          throw new Error(
            `Solve references unresolved session "${solve.sessionName}" for ${solve.event}/${solve.modality}`,
          );
        }

        const dto = createSolveDto({
          id: solve.id,
          sessionId,
          event: solve.event,
          modality: solve.modality,
          timeMs: solve.timeMs,
          scramble: solve.scramble,
          penalty: solve.penalty,
          createdAt: solve.createdAt,
          updatedAt: solve.updatedAt,
        });
        await this.#db.solves.add(dto);
        solvesImported++;
      }

      for (const solve of solvesToUpdate) {
        const dto = createSolveDto({
          id: solve.id,
          sessionId: solve.sessionId,
          event: solve.event,
          modality: solve.modality,
          timeMs: solve.timeMs,
          scramble: solve.scramble,
          penalty: solve.penalty,
          createdAt: solve.createdAt,
          updatedAt: solve.updatedAt,
        });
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
        solvesUpdated++;
      }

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
