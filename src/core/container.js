import { createDatabase } from "../infrastructure/database/db.js";
import { SETTINGS_KEYS } from "../infrastructure/database/settings_keys.js";
import { DexieSolveRepository } from "../infrastructure/database/repositories/dexie_solve_repository.js";
import { DexieSessionRepository } from "../infrastructure/database/repositories/dexie_session_repository.js";
import { DexieSettingsRepository } from "../infrastructure/database/repositories/dexie_settings_repository.js";
import { SolveService } from "../application/services/solve_service.js";
import { SessionService } from "../application/services/session_service.js";
import { SettingsService } from "../application/services/settings_service.js";

/**
 * Composition Root: construye el grafo de dependencias e inyecta
 * repositorios en los servicios. El único punto que conoce todas las capas.
 * @param {Dexie} [db]
 * @returns {object}
 */
export function createContainer(db = createDatabase()) {
  const solveRepository = new DexieSolveRepository(db);
  const sessionRepository = new DexieSessionRepository(db);
  const settingsRepository = new DexieSettingsRepository(db);

  const solveService = new SolveService(solveRepository);
  const sessionService = new SessionService(sessionRepository);
  const settingsService = new SettingsService(settingsRepository, SETTINGS_KEYS);

  return Object.freeze({
    db,
    solveRepository,
    sessionRepository,
    settingsRepository,
    solveService,
    sessionService,
    settingsService,
  });
}

/** Instancia singleton del contenedor para el resto de la aplicación. */
let instance = null;

/**
 * @returns {object} Contenedor compartido (singleton perezoso).
 */
export function getContainer() {
  if (!instance) {
    instance = createContainer();
  }
  return instance;
}
