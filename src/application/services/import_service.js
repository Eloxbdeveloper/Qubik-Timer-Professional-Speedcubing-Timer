import { Session } from "../../domain/entities/session.js";
import { ValidationError } from "../../domain/errors.js";
import { validateImportPayload } from "../../domain/export/import_validator.js";
import { findNewSolves } from "../../domain/export/import_deduplicator.js";
import { MAX_SESSIONS_PER_EVENT } from "../../domain/constants.js";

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
   * @returns {Promise<{ sessionsImported: number, sessionsReused: number, sessionsSkipped: number, solvesImported: number, solvesSkipped: number, warnings: string[] }>}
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

    const { sessionsToCreate, existingSessionIds, warnings } = await this.#resolveSessions(sessions);
    const solvesToCreate = await this.#resolveSolves(solves, existingSessionIds, sessionsToCreate);

    const result = await this.#importRepository.importBatch({
      sessionsToCreate,
      existingSessionIds,
      solvesToCreate,
    });

    if (importSettings && settings) {
      await this.#importSettings(settings);
    }

    return {
      sessionsImported: result.sessionsImported,
      sessionsReused: existingSessionIds.size,
      sessionsSkipped: sessions.length - result.sessionsImported - existingSessionIds.size,
      solvesImported: result.solvesImported,
      solvesSkipped: solves.length - result.solvesImported,
      warnings,
    };
  }

  /**
   * Resuelve que sesiones ya existen y cuales deben crearse.
   * Respeta el limite de sesiones por combo.
   */
  async #resolveSessions(payloadSessions) {
    /** @type {Map<string, number>} */
    const existingSessionIds = new Map();
    /** @type {Session[]} */
    const sessionsToCreate = [];
    /** @type {string[]} */
    const warnings = [];

    for (const payloadSession of payloadSessions) {
      const existing = await this.#sessionService.listByCombo(
        payloadSession.event,
        payloadSession.modality,
      );
      const match = existing.find((session) => session.name === payloadSession.name);

      if (match) {
        existingSessionIds.set(sessionKey(payloadSession), match.id);
        continue;
      }

      const count = existing.length;
      if (count >= this.#maxSessionsPerEvent) {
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
    }

    return { sessionsToCreate, existingSessionIds, warnings };
  }

  /**
   * Filtra solves duplicados contra los ya existentes en cada sesion.
   */
  async #resolveSolves(payloadSolves, existingSessionIds, sessionsToCreate) {
    /** @type {Map<string, object[]>} */
    const solvesBySession = new Map();
    for (const solve of payloadSolves) {
      const key = sessionKey(solve);
      if (!solvesBySession.has(key)) {
        solvesBySession.set(key, []);
      }
      solvesBySession.get(key).push(solve);
    }

    const newSessionKeys = new Set(
      sessionsToCreate.map((session) =>
        sessionKey({ event: session.event, modality: session.modality, name: session.name }),
      ),
    );

    /** @type {object[]} */
    const solvesToCreate = [];

    for (const [key, sessionSolves] of solvesBySession) {
      const isExisting = existingSessionIds.has(key);
      const isNew = newSessionKeys.has(key);

      if (!isExisting && !isNew) {
        // La sesion fue omitida por limite; todos sus solves se ignoran.
        continue;
      }

      let existingSolves = [];
      if (isExisting) {
        const sessionId = existingSessionIds.get(key);
        existingSolves = await this.#solveService.listForSession(sessionId);
      }

      const newSolves = findNewSolves(existingSolves, sessionSolves);
      solvesToCreate.push(...newSolves);
    }

    return solvesToCreate;
  }

  /**
   * Aplica settings de forma no destructiva: fusiona con los actuales.
   */
  async #importSettings(settings) {
    if (settings.config) {
      const current = await this.#settingsService.getConfig();
      await this.#settingsService.setConfig({ ...current, ...settings.config });
    }
    if (settings.averagePrefs) {
      const current = await this.#settingsService.getAveragePrefs();
      await this.#settingsService.setAveragePrefs({ ...current, ...settings.averagePrefs });
    }
  }
}

function sessionKey(sessionLike) {
  const name = sessionLike.name ?? sessionLike.sessionName;
  return `${sessionLike.event}|${sessionLike.modality}|${name}`;
}
