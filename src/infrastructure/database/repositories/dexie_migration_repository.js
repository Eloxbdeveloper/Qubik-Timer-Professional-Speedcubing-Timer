import { MigrationRepository } from "../../../application/repositories/migration_repository.js";
import { SETTINGS_KEYS } from "../settings_keys.js";
import { createSessionDto } from "../dto/session_dto.js";
import { createSolveDto } from "../dto/solve_dto.js";
import { randomUuid } from "../../../utils/uuid.js";

/**
 * Implementación de MigrationRepository sobre Dexie.
 * Escribe el snapshot (sesiones, solves, settings y marca de migración) en una
 * única transacción rw atómica sobre la base nueva.
 */
export class DexieMigrationRepository extends MigrationRepository {
  /** @type {Dexie} */
  #db;

  /** @param {Dexie} db */
  constructor(db) {
    super();
    this.#db = db;
  }

  /**
   * @inheritDoc
   * @param {object} snapshot `{ sessions, solves, settings, mark }`
   */
  async writeSnapshot({ sessions, solves, settings, mark }) {
    await this.#db.transaction(
      "rw",
      this.#db.sessions,
      this.#db.solves,
      this.#db.settings,
      async () => {
        const idBySessionKey = new Map();
        for (const session of sessions) {
          const id = randomUuid();
          await this.#db.sessions.add(
            createSessionDto({
              id,
              event: session.event,
              modality: session.modality,
              name: session.name,
              createdAt: session.createdAt,
              updatedAt: session.updatedAt,
            }),
          );
          idBySessionKey.set(session.sessionKey, id);
        }

        for (const solve of solves) {
          const sessionId = idBySessionKey.get(solve.sessionKey);
          if (sessionId === undefined) continue;
          await this.#db.solves.add(
            createSolveDto({
              id: randomUuid(),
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

        if (settings) {
          if (Object.keys(settings.config ?? {}).length > 0) {
            await this.#db.settings.put({ key: SETTINGS_KEYS.CONFIG, value: settings.config });
          }
          if (Object.keys(settings.averagePrefs ?? {}).length > 0) {
            await this.#db.settings.put({ key: SETTINGS_KEYS.AVERAGE_PREFS, value: settings.averagePrefs });
          }
          if (settings.activeSessionKey && idBySessionKey.has(settings.activeSessionKey)) {
            const session = sessions.find((s) => s.sessionKey === settings.activeSessionKey);
            await this.#db.settings.put({
              key: SETTINGS_KEYS.ACTIVE,
              value: {
                event: session.event,
                modality: session.modality,
                sessionId: idBySessionKey.get(settings.activeSessionKey),
              },
            });
          }
        }

        if (mark) {
          await this.#db.settings.put({ key: SETTINGS_KEYS.MIGRATION, value: mark });
        }
      },
    );

    return { sessions: sessions.length, solves: solves.length };
  }
}
