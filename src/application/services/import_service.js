import { Session } from "../../domain/entities/session.js";
import { ValidationError } from "../../domain/errors.js";
import { validateImportPayload } from "../../domain/export/import_validator.js";
import { indexByUuid, classifySolves } from "../../domain/export/import_deduplicator.js";
import { MAX_SESSIONS_PER_EVENT } from "../../domain/constants.js";

const MAX_RETRY_ATTEMPTS = 3;

/**
 * Caso de uso: importar datos desde un archivo JSON de forma no destructiva.
 * No conoce ni IndexedDB ni el DOM; delega la persistencia atomica en ImportRepository.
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
      const { sessionsToCreate, existingSessionIds, warnings } = await this.#resolveSessions(sessions);
      const { solvesToCreate, solvesToUpdate, solvesSkipped, solvesDiscardedBySessionLimit } = await this.#resolveSolves(
        solves,
        existingSessionIds,
        sessionsToCreate,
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
   * Respeta el limite de sesiones por combo, acumulando las sesiones
   * encoladas en la misma importacion para no superar el maximo.
   */
  async #resolveSessions(payloadSessions) {
    /** @type {Map<string, number>} */
    const existingSessionIds = new Map();
    /** @type {Session[]} */
    const sessionsToCreate = [];
    /** @type {string[]} */
    const warnings = [];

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

      const match = state.existing.find(
        (session) => session.name.trim() === payloadSession.name,
      );

      if (match) {
        existingSessionIds.set(sessionKey(payloadSession), match.id);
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
          event: payloadSession.event,
          modality: payloadSession.modality,
          name: payloadSession.name,
          createdAt: payloadSession.createdAt,
          updatedAt: payloadSession.updatedAt,
        }),
      );
      state.pendingCount++;
    }

    return { sessionsToCreate, existingSessionIds, warnings };
  }

  /**
   * Clasifica solves entrantes en insertar / actualizar / ignorar usando
   * el UUID como identidad y updatedAt para resolver conflictos.
   *
   * Los solves a actualizar ya llevan su sessionId resuelto desde la BD;
   * los solves a insertar conservan sessionName para que el repositorio
   * resuelva el sessionId despues de crear las sesiones nuevas.
   */
  async #resolveSolves(payloadSolves, existingSessionIds, sessionsToCreate) {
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

    const newSessionKeys = new Set(
      sessionsToCreate.map((session) =>
        sessionKey({ event: session.event, modality: session.modality, name: session.name }),
      ),
    );

    /** @type {object[]} */
    const solvesToCreate = [];
    /** @type {object[]} */
    const solvesToUpdate = [];
    let solvesSkipped = skipped;
    let solvesDiscardedBySessionLimit = 0;

    for (const solve of toInsert) {
      const key = sessionKey(solve);
      const isExisting = existingSessionIds.has(key);
      const isNew = newSessionKeys.has(key);

      if (!isExisting && !isNew) {
        // La sesion fue omitida por limite; el solve se descarta.
        solvesDiscardedBySessionLimit++;
        continue;
      }
      solvesToCreate.push(solve);
    }

    for (const solve of uuidsToUpdate) {
      const existing = /** @type {{ sessionId: number }} */ (existingByUuid.get(solve.id));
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
