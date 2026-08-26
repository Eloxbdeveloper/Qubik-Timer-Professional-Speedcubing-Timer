import { Session } from "../../domain/entities/session.js";
import { ValidationError } from "../../domain/errors.js";
import { validateImportPayload } from "../../domain/export/import_validator.js";
import { indexByCompositeKey, classifySolves, solveCompositeKey } from "../../domain/export/import_deduplicator.js";
import { MAX_SESSIONS_PER_EVENT } from "../../domain/constants.js";

const MAX_RETRY_ATTEMPTS = 3;

/**
 * Caso de uso: importar datos desde un archivo JSON de forma no destructiva.
 * No conoce ni IndexedDB ni el DOM; delega la persistencia atomica en ImportRepository.
 * Identidad de sesión: UUID. Los solves referencian sessionId directamente.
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
   * @returns {Promise<{ sessionsImported: number, sessionsReused: number, sessionsSkipped: number, sessionsDiscarded: number, sessionsDeleted: number, sessionsUpdated: number, solvesImported: number, solvesUpdated: number, solvesDeleted: number, solvesSkipped: number, solvesDiscarded: number, solvesDiscardedBySessionLimit: number, warnings: string[] }>}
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
      const { sessionsToCreate, sessionsToUpdate, existingSessionIds, sessionsDiscarded, warnings } = await this.#resolveSessions(sessions);
      const { solvesToCreate, solvesToUpdate, solvesSkipped, solvesDiscardedBySessionLimit } = await this.#resolveSolves(
        solves,
        existingSessionIds,
        sessionsToCreate,
        sessions,
      );

      try {
        const result = await this.#importRepository.importBatch({
          sessionsToCreate,
          sessionsToUpdate,
          existingSessionIds,
          solvesToCreate,
          solvesToUpdate,
          maxSessionsPerEvent: this.#maxSessionsPerEvent,
        });

        const sessionsDeleted = result.sessionsDeleted ?? 0;
        const sessionsUpdated = result.sessionsUpdated ?? 0;
        const solvesDeleted = result.solvesDeleted ?? 0;
        const solvesUpdated = result.solvesUpdated ?? 0;
        const solvesDiscarded = solvesDiscardedBySessionLimit;

        // existingSessionIds incluye todas las sesiones que ya existían (reutilizadas + eliminadas + actualizadas)
        const sessionsReused = Math.max(0, existingSessionIds.size - sessionsDeleted - sessionsUpdated);
        const sessionsSkipped = Math.max(
          0,
          sessions.length - result.sessionsImported - sessionsReused - sessionsDiscarded - sessionsDeleted - sessionsUpdated,
        );

        return {
          sessionsImported: result.sessionsImported,
          sessionsReused,
          sessionsSkipped,
          sessionsDiscarded,
          sessionsDeleted,
          sessionsUpdated,
          solvesImported: result.solvesImported,
          solvesUpdated,
          solvesDeleted,
          solvesSkipped,
          solvesDiscarded,
          solvesDiscardedBySessionLimit: solvesDiscarded,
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
   * Identidad por UUID. Respeta el limite de sesiones por combo (solo activas).
   * Maneja soft-delete/restore y renombre con LWW (updatedAt).
   */
  async #resolveSessions(payloadSessions) {
    /** @type {Map<string, string>} payload UUID -> DB UUID (reused) */
    const existingSessionIds = new Map();
    /** @type {Session[]} */
    const sessionsToCreate = [];
    /** @type {object[]} */
    const sessionsToUpdate = [];
    /** @type {string[]} */
    const warnings = [];
    let sessionsDiscarded = 0;

    /** @type {Map<string, { existing: import("../../domain/entities/session.js").Session[]; pendingCount: number }>} */
    const comboState = new Map();

    for (const payloadSession of payloadSessions) {
      const comboKey = `${payloadSession.event}|${payloadSession.modality}`;
      let state = comboState.get(comboKey);
      if (state === undefined) {
        state = {
          existing: await this.#sessionService.listByCombo(
            payloadSession.event,
            payloadSession.modality,
            { includeDeleted: true },
          ),
          pendingCount: 0,
        };
        comboState.set(comboKey, state);
      }

      const matchById = state.existing.find((s) => s.id === payloadSession.id) ?? null;

      if (matchById) {
        existingSessionIds.set(payloadSession.id, matchById.id);

        // Manejo de soft-delete / restore
        if (payloadSession.isDeleted !== matchById.isDeleted) {
          // Si isDeleted difiere, propagar estado del payload (siempre, incluso si updatedAt es null, para asegurar borrados)
          // Pero si ambos tienen updatedAt, respetar LWW: solo actualizar si payload es más reciente
          const payloadUpdated = payloadSession.updatedAt ?? -1;
          const localUpdated = matchById.updatedAt ?? -1;
          const shouldApply = payloadSession.isDeleted ? true : payloadUpdated > localUpdated;
          // Para borrados: siempre aplicar (para evitar zombies). Para restores: solo si más reciente.
          if (payloadSession.isDeleted || shouldApply) {
            if (payloadSession.isDeleted) {
              // Borrado: no tocar updatedAt, solo isDeleted/deletedAt
              sessionsToUpdate.push({
                id: matchById.id,
                isDeleted: true,
                deletedAt: payloadSession.deletedAt,
              });
            } else {
              sessionsToUpdate.push({
                id: matchById.id,
                isDeleted: payloadSession.isDeleted,
                deletedAt: payloadSession.deletedAt,
                updatedAt: payloadSession.updatedAt ?? Date.now(),
              });
            }
          }
          continue;
        }

        // Si payload está eliminado y local también, no hacer nada
        if (payloadSession.isDeleted && matchById.isDeleted) {
          continue;
        }

        // Renombrado con LWW
        if (matchById.name !== payloadSession.name) {
          const payloadUpdated = payloadSession.updatedAt ?? -1;
          const localUpdated = matchById.updatedAt ?? -1;
          if (payloadUpdated > localUpdated) {
            // Verificar duplicado de nombre entre activas
            const duplicate = state.existing.find((s) => s.id !== matchById.id && !s.isDeleted && s.name === payloadSession.name);
            if (!duplicate) {
              sessionsToUpdate.push({
                id: matchById.id,
                name: payloadSession.name,
                updatedAt: payloadSession.updatedAt ?? Date.now(),
              });
            }
          }
        }
        continue;
      }

      // Remap por isDefault: misma sesion semilla cross-device pese a UUIDs distintos
      // Si ambas son isDefault y mismo combo, son la misma sesion logica -> reutilizar UUID local
      if (payloadSession.isDefault) {
        const localDefault = state.existing.find(
          (s) => s.isDefault && !s.isDeleted && s.event === payloadSession.event && s.modality === payloadSession.modality,
        );
        if (localDefault) {
          existingSessionIds.set(payloadSession.id, localDefault.id);

          // Propagar isDeleted si difiere (LWW para borrados)
          if (payloadSession.isDeleted !== localDefault.isDeleted) {
            const payloadUpdated = payloadSession.updatedAt ?? -1;
            const localUpdated = localDefault.updatedAt ?? -1;
            const shouldApply = payloadSession.isDeleted ? true : payloadUpdated > localUpdated;
            if (payloadSession.isDeleted || shouldApply) {
              if (payloadSession.isDeleted) {
                sessionsToUpdate.push({
                  id: localDefault.id,
                  isDeleted: true,
                  deletedAt: payloadSession.deletedAt,
                });
              } else {
                sessionsToUpdate.push({
                  id: localDefault.id,
                  isDeleted: payloadSession.isDeleted,
                  deletedAt: payloadSession.deletedAt,
                  updatedAt: payloadSession.updatedAt ?? Date.now(),
                });
              }
            }
            continue;
          }

          // Si ambas no eliminadas, aplicar LWW para renombre
          if (!payloadSession.isDeleted && !localDefault.isDeleted && payloadSession.name !== localDefault.name) {
            const payloadUpdated = payloadSession.updatedAt ?? -1;
            const localUpdated = localDefault.updatedAt ?? -1;
            if (payloadUpdated > localUpdated) {
              const duplicate = state.existing.find((s) => s.id !== localDefault.id && !s.isDeleted && s.name === payloadSession.name);
              if (!duplicate) {
                sessionsToUpdate.push({
                  id: localDefault.id,
                  name: payloadSession.name,
                  updatedAt: payloadSession.updatedAt ?? Date.now(),
                });
              }
            }
          }
          continue;
        }
      }

      // Fallback por nombre para compatibilidad con payloads sin UUID estable (tests antiguos)
      const matchByName = state.existing.find((s) => !s.isDeleted && s.name.trim() === payloadSession.name);
      if (matchByName) {
        existingSessionIds.set(payloadSession.id, matchByName.id);
        continue;
      }

      // No existe -> crear
      const activeInCombo = state.existing.filter((s) => !s.isDeleted).length;
      const isDeleted = payloadSession.isDeleted ?? false;
      // Solo las activas consumen cupo
      if (!isDeleted && activeInCombo + state.pendingCount >= this.#maxSessionsPerEvent) {
        warnings.push(
          `Skipped session "${payloadSession.name}" for ${payloadSession.event}/${payloadSession.modality}: ` +
            `max sessions reached (${this.#maxSessionsPerEvent}).`,
        );
        sessionsDiscarded++;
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
          isDeleted: payloadSession.isDeleted ?? false,
          deletedAt: payloadSession.deletedAt ?? null,
          isDefault: payloadSession.isDefault ?? false,
        }),
      );
      if (!isDeleted) state.pendingCount++;
    }

    return { sessionsToCreate, sessionsToUpdate, existingSessionIds, sessionsDiscarded, warnings };
  }

  /**
   * Clasifica solves entrantes en insertar / actualizar / ignorar usando
   * la identidad compuesta solveId + sessionId y la lógica de isDeleted + updatedAt.
   * Usa sessionId directo (sin payloadNameToId) resuelto antes de deduplicar.
   */
  async #resolveSolves(payloadSolves, existingSessionIds, sessionsToCreate, payloadSessions) {
    const newSessionIds = new Set(sessionsToCreate.map((s) => s.id));
    const payloadSessionMap = new Map(payloadSessions.map((s) => [s.id, s]));
    // Fallback para payloads legacy sin sessionId (vía sessionName)
    const payloadNameToId = new Map();
    for (const ps of payloadSessions) {
      payloadNameToId.set(sessionKey(ps), ps.id);
    }

    // Resolver sessionId para cada solve entrante antes de deduplicar (clave compuesta necesita sessionId resuelto)
    const resolvedIncoming = [];
    let solvesDiscardedBySessionLimit = 0;
    for (const solve of payloadSolves) {
      let payloadSessionId = solve.sessionId;
      if (!payloadSessionId) {
        payloadSessionId = payloadNameToId.get(sessionKey(solve)) ?? null;
      }
      if (!payloadSessionId) {
        solvesDiscardedBySessionLimit++;
        continue;
      }
      const actualSessionId = existingSessionIds.get(payloadSessionId) ?? (newSessionIds.has(payloadSessionId) ? payloadSessionId : null);
      if (!actualSessionId) {
        solvesDiscardedBySessionLimit++;
        continue;
      }
      // Si la sesión de destino está eliminada y el solve no lo está, descartar para evitar zombie en sesión borrada
      const payloadSession = payloadSessionMap.get(payloadSessionId);
      const sessionIsDeleted = payloadSession ? payloadSession.isDeleted : false;
      if (sessionIsDeleted && !solve.isDeleted) {
        solvesDiscardedBySessionLimit++;
        continue;
      }
      resolvedIncoming.push({ ...solve, sessionId: actualSessionId, _payloadSessionId: payloadSessionId });
    }

    const incomingByKey = indexByCompositeKey(resolvedIncoming);
    const incomingKeys = Array.from(incomingByKey.values()).map((s) => ({ id: s.id, sessionId: s.sessionId }));

    const existingSolves = incomingKeys.length > 0
      ? await this.#solveService.findByCompositeKeys(incomingKeys, { includeDeleted: true })
      : [];
    const existingByKey = new Map(
      existingSolves.map((solve) => [
        solveCompositeKey(solve),
        { updatedAt: solve.updatedAt, isDeleted: solve.isDeleted, sessionId: solve.sessionId },
      ]),
    );

    const { toInsert, toUpdate, skipped } = classifySolves(
      incomingByKey,
      existingByKey,
    );

    /** @type {object[]} */
    const solvesToCreate = [];
    /** @type {object[]} */
    const solvesToUpdate = [];
    const solvesSkipped = skipped;

    for (const solve of toInsert) {
      const { _payloadSessionId, ...rest } = solve;
      solvesToCreate.push(rest);
    }

    for (const solve of toUpdate) {
      const { _payloadSessionId, ...rest } = solve;
      solvesToUpdate.push(rest);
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
