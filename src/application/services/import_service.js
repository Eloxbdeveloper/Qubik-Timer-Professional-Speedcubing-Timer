import { Session } from "../../domain/entities/session.js";
import { ValidationError } from "../../domain/errors.js";
import { validateImportPayload } from "../../domain/export/import_validator.js";
import { indexByUuid, classifySolves } from "../../domain/export/import_deduplicator.js";
import { MAX_SESSIONS_PER_EVENT } from "../../domain/constants.js";

const MAX_RETRY_ATTEMPTS = 3;

/**
 * Caso de uso: importar datos desde un archivo JSON de forma no destructiva.
 * No conoce ni IndexedDB ni el DOM; delega la persistencia atomica en ImportRepository.
 * Identidad de sesión: UUID.
 */
export class ImportService {
  /** @type {import("./session_service.js").SessionService} */
  #sessionService;

  /** @type {import("./solve_service.js").SolveService} */
  #solveService;

  /** @type {import("./settings_service.js").SettingsService} */
  #settingsService;

  /** @type {import("../repositories/import_repository.js").ImportRepository} */
  #importRepository;

  /** @type {number} */
  #maxSessionsPerEvent;

  /**
   * @param {object} deps
   * @param {import("./session_service.js").SessionService} deps.sessionService
   * @param {import("./solve_service.js").SolveService} deps.solveService
   * @param {import("./settings_service.js").SettingsService} deps.settingsService
   * @param {import("../repositories/import_repository.js").ImportRepository} deps.importRepository
   * @param {number} [deps.maxSessionsPerEvent]
   */
  constructor({ sessionService, solveService, settingsService, importRepository, maxSessionsPerEvent = MAX_SESSIONS_PER_EVENT }) {
    this.#sessionService = sessionService;
    this.#solveService = solveService;
    this.#settingsService = settingsService;
    this.#importRepository = importRepository;
    this.#maxSessionsPerEvent = maxSessionsPerEvent;
  }

  /**
   * Importa un archivo JSON.
   *
   * @param {string} jsonString
   * @param {object} [options]
   * @param {boolean} [options.importSettings=false]
   * @returns {Promise<{ sessionsImported: number, sessionsReused: number, sessionsSkipped: number, solvesImported: number, solvesUpdated: number, solvesSkipped: number, solvesDiscardedBySessionLimit: number, warnings: string[] }>}
   */
  async import(jsonString, { importSettings = false } = {}) {
    if (typeof jsonString !== "string") {
      throw new ValidationError("Import data must be a string");
    }

    let payload;
    try {
      payload = JSON.parse(jsonString);
    } catch (error) {
      throw new ValidationError(`Invalid JSON file: ${error.message}`);
    }

    const { sessions, solves, settings } = validateImportPayload(payload);

    const result = await this.#executeImport(sessions, solves);

    if (importSettings && settings) {
      await this.#importSettings(settings);
    }

    return result;
  }

  /**
   * Ejecuta la fase de resolucion + escritura con reintentos para manejar
   * escrituras concurrentes (race condition entre pestañas o llamadas paralelas).
   */
  async #executeImport(sessions, solves) {
    let lastError;

    for (let attempt = 0; attempt < MAX_RETRY_ATTEMPTS; attempt++) {
      const { sessionsToCreate, existingSessionIds, payloadNameToId, warnings } = await this.#resolveSessions(sessions);
      const { solvesToCreate, solvesToUpdate, solvesSkipped, solvesDiscardedBySessionLimit } = await this.#resolveSolves(
        solves,
        existingSessionIds,
        sessionsToCreate,
        payloadNameToId,
      );

      try {
        const result = await this.#importRepository.importBatch({
          sessionsToCreate,
          existingSessionIds,
          solvesToCreate,
          solvesToUpdate,
          maxSessionsPerEvent: this.#maxSessionsPerEvent,
        });

        return {
          sessionsImported: result.sessionsImported,
          sessionsReused: existingSessionIds.size,
          sessionsSkipped: sessions.length - result.sessionsImported - existingSessionIds.size,
          solvesImported: result.solvesImported,
          solvesUpdated: result.solvesUpdated,
          solvesSkipped,
          solvesDiscardedBySessionLimit,
          warnings,
        };
      } catch (error) {
        lastError = error;
      }
    }

    throw new ValidationError(
      `Import failed after ${MAX_RETRY_ATTEMPTS} attempts: ${lastError.message}`,
    );
  }

  /**
   * Resuelve que sesiones ya existen y cuales deben crearse.
   * Identidad por UUID. Respeta el limite de sesiones por combo.
   */
  async #resolveSessions(payloadSessions) {
    /** @type {Map<string, string>} payload UUID -> DB UUID (reused) */
    const existingSessionIds = new Map();
    /** @type {Session[]} */
    const sessionsToCreate = [];
    /** @type {string[]} */
    const warnings = [];
    /** @type {Map<string, string>} sessionKey(name) -> payload UUID */
    const payloadNameToId = new Map();

    for (const ps of payloadSessions) {
      payloadNameToId.set(sessionKey(ps), ps.id);
    }

    /** @type {Map<string, { existing: Session[]; pendingCount: number }>} */
    const comboState = new Map();

    for (const payloadSession of payloadSessions) {
      const comboKey = `${payloadSession.event}|${payloadSession.modality}`;
      let state = comboState.get(comboKey);
      if (state === undefined) {
        state = {
          existing: await this.#sessionService.listByCombo(
            payloadSession.event,
            payloadSession.modality,
          ),
          pendingCount: 0,
        };
        comboState.set(comboKey, state);
      }

      const matchById = payloadSession.id ? state.existing.find((s) => s.id === payloadSession.id) : null;

      if (matchById) {
        existingSessionIds.set(payloadSession.id, matchById.id);
        // Si el nombre cambió, renombrar la sesión existente
        if (matchById.name !== payloadSession.name) {
          try {
            await this.#sessionService.renameSession(matchById.id, payloadSession.name);
            const idx = state.existing.findIndex((s) => s.id === matchById.id);
            if (idx >= 0) {
              state.existing[idx] = await this.#sessionService.listByCombo(payloadSession.event, payloadSession.modality)
                .then((list) => list.find((s) => s.id === matchById.id));
            }
          } catch {
            // Si falla el rename (p.ej. nombre duplicado), se ignora
          }
        }
        continue;
      }

      // Fallback por nombre para compatibilidad con payloads sin UUID correcto (tests antiguos)
      const matchByName = state.existing.find((s) => s.name.trim() === payloadSession.name);
      if (matchByName) {
        // Mapea el UUID del payload al UUID real en BD
        existingSessionIds.set(payloadSession.id, matchByName.id);
        continue;
      }

      if (state.existing.length + state.pendingCount >= this.#maxSessionsPerEvent) {
        warnings.push(
          `Skipped session "${payloadSession.name}" for ${payloadSession.event}/${payloadSession.modality}: ` +
            `max sessions reached (${this.#maxSessionsPerEvent}).`,
        );
        continue;
      }

      sessionsToCreate.push(
        new Session({
          id: payloadSession.id,
          event: payloadSession.event,
          modality: payloadSession.modality,
          name: payloadSession.name,
          createdAt: payloadSession.createdAt,
          updatedAt: payloadSession.updatedAt,
        }),
      );
      state.pendingCount++;
    }

    return { sessionsToCreate, existingSessionIds, payloadNameToId, warnings };
  }

  /**
   * Clasifica solves entrantes en insertar / actualizar / ignorar usando
   * el UUID como identidad y updatedAt para resolver conflictos.
   *
   * Los solves a insertar ya llevan sessionId (UUID) resuelto.
   * Los solves a actualizar ya llevan su sessionId resuelto desde la BD.
   */
  async #resolveSolves(payloadSolves, existingSessionIds, sessionsToCreate, payloadNameToId) {
    const incomingByUuid = indexByUuid(payloadSolves);
    const incomingUuids = Array.from(incomingByUuid.keys());

    const existingSolves = await this.#solveService.findByIds(incomingUuids);
    const existingByUuid = new Map(
      existingSolves.map((solve) => [
        solve.id,
        { updatedAt: solve.updatedAt, sessionId: solve.sessionId },
      ]),
    );

    const { toInsert, toUpdate: uuidsToUpdate, skipped } = classifySolves(
      incomingByUuid,
      existingByUuid,
    );

    const newSessionIds = new Set(sessionsToCreate.map((s) => s.id));

    /** @type {object[]} */
    const solvesToCreate = [];
    /** @type {object[]} */
    const solvesToUpdate = [];
    let solvesSkipped = skipped;
    let solvesDiscardedBySessionLimit = 0;

    for (const solve of toInsert) {
      const payloadSessionId = payloadNameToId.get(sessionKey(solve));
      if (!payloadSessionId) {
        solvesDiscardedBySessionLimit++;
        continue;
      }
      const actualSessionId = existingSessionIds.get(payloadSessionId) ?? (newSessionIds.has(payloadSessionId) ? payloadSessionId : null);
      if (!actualSessionId) {
        solvesDiscardedBySessionLimit++;
        continue;
      }
      solvesToCreate.push({ ...solve, sessionId: actualSessionId });
    }

    for (const solve of uuidsToUpdate) {
      const existing = /** @type {{ sessionId: string }} */ (existingByUuid.get(solve.id));
      solvesToUpdate.push({ ...solve, sessionId: existing.sessionId });
    }

    return { solvesToCreate, solvesToUpdate, solvesSkipped, solvesDiscardedBySessionLimit };
  }

  /**
   * Aplica settings de forma no destructiva: fusiona con los actuales.
   */
  async #importSettings(settings) {
    if (settings.config) {
      const current = await this.#settingsService.exportConfig();
      await this.#settingsService.setConfig({ ...current, ...settings.config });
    }
    if (settings.averagePrefs) {
      const current = await this.#settingsService.exportAveragePrefs();
      await this.#settingsService.setAveragePrefs({ ...current, ...settings.averagePrefs });
    }
  }
}

function sessionKey(sessionLike) {
  const name = sessionLike.name ?? sessionLike.sessionName;
  return `${sessionLike.event}|${sessionLike.modality}|${name}`;
}
