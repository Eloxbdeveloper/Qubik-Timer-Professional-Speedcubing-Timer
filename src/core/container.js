import { createDatabase } from "../infrastructure/database/db.js";
import { SETTINGS_KEYS } from "../infrastructure/database/settings_keys.js";
import { DexieSolveRepository } from "../infrastructure/database/repositories/dexie_solve_repository.js";
import { DexieSessionRepository } from "../infrastructure/database/repositories/dexie_session_repository.js";
import { DexieSettingsRepository } from "../infrastructure/database/repositories/dexie_settings_repository.js";
import { DexieMigrationRepository } from "../infrastructure/database/repositories/dexie_migration_repository.js";
import { DexieImportRepository } from "../infrastructure/database/repositories/dexie_import_repository.js";
import { LegacyDatabase } from "../infrastructure/migration/legacy_db.js";
import { buildLegacySnapshot } from "../infrastructure/migration/legacy_snapshot.js";
import { SolveService } from "../application/services/solve_service.js";
import { SessionService } from "../application/services/session_service.js";
import { SettingsService } from "../application/services/settings_service.js";
import { MigrationService } from "../application/services/migration_service.js";
import { ExportService } from "../application/services/export_service.js";
import { ImportService } from "../application/services/import_service.js";
import { BrowserWakeLockProvider } from "../infrastructure/browser/wake_lock_provider.js";
import { WakeLockService } from "../application/services/wake_lock_service.js";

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
  const migrationRepository = new DexieMigrationRepository(db);
  const importRepository = new DexieImportRepository(db);

  const wakeLockProvider = new BrowserWakeLockProvider();

  const solveService = new SolveService(solveRepository);
  const sessionService = new SessionService(sessionRepository);
  const settingsService = new SettingsService(settingsRepository, SETTINGS_KEYS);
  const migrationService = new MigrationService({
    repository: migrationRepository,
    legacyDb: new LegacyDatabase(),
    settingsRepository,
    keys: SETTINGS_KEYS,
    buildSnapshot: buildLegacySnapshot,
  });
  const exportService = new ExportService({ sessionService, solveService, settingsService });
  const importService = new ImportService({
    sessionService,
    solveService,
    settingsService,
    importRepository,
  });
  const wakeLockService = new WakeLockService(wakeLockProvider);

  return Object.freeze({
    db,
    solveRepository,
    sessionRepository,
    settingsRepository,
    migrationRepository,
    importRepository,
    solveService,
    sessionService,
    settingsService,
    migrationService,
    exportService,
    importService,
    wakeLockService,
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
