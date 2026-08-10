import { test } from "node:test";
import assert from "node:assert/strict";

// Polyfill IndexedDB antes de importar Dexie.
import "fake-indexeddb/auto";

import { createDatabase } from "../src/infrastructure/database/db.js";
import { DexieSolveRepository } from "../src/infrastructure/database/repositories/dexie_solve_repository.js";
import { DexieSessionRepository } from "../src/infrastructure/database/repositories/dexie_session_repository.js";
import { DexieSettingsRepository } from "../src/infrastructure/database/repositories/dexie_settings_repository.js";
import { SolveService } from "../src/application/services/solve_service.js";
import { SessionService } from "../src/application/services/session_service.js";
import { SettingsService } from "../src/application/services/settings_service.js";
import { ExportService } from "../src/application/services/export_service.js";
import { SETTINGS_KEYS } from "../src/infrastructure/database/settings_keys.js";

let dbCounter = 0;

function createTestServices() {
  const db = createDatabase(`test-export-${Date.now()}-${dbCounter++}`);
  const solveRepository = new DexieSolveRepository(db);
  const sessionRepository = new DexieSessionRepository(db);
  const settingsRepository = new DexieSettingsRepository(db);

  return {
    db,
    solveService: new SolveService(solveRepository),
    sessionService: new SessionService(sessionRepository),
    settingsService: new SettingsService(settingsRepository, SETTINGS_KEYS),
  };
}

function createExportService(services) {
  return new ExportService({
    sessionService: services.sessionService,
    solveService: services.solveService,
    settingsService: services.settingsService,
  });
}

test("exporta sesiones, solves y settings", async () => {
  const services = createTestServices();
  const exportService = createExportService(services);

  const session = await services.sessionService.createSession({
    event: "3x3x3",
    modality: "standard",
    name: "Export Session",
  });

  await services.solveService.addSolve({
    sessionId: session.id,
    event: "3x3x3",
    modality: "standard",
    timeMs: 12_345,
    scramble: "R U R' U'",
    penalty: null,
  });

  await services.settingsService.setConfig({ hideTime: true });
  await services.settingsService.setAveragePrefs({ Ao5: "best" });

  const { filename, content } = await exportService.export();

  assert.equal(filename, "qubik-timer-backup.json");

  const payload = JSON.parse(content);
  assert.equal(payload.version, 1);
  assert.equal(payload.sessions.length, 1);
  assert.equal(payload.sessions[0].name, "Export Session");
  assert.equal(payload.sessions[0].id, undefined);
  assert.equal(payload.solves.length, 1);
  assert.equal(payload.solves[0].timeMs, 12_345);
  assert.equal(payload.solves[0].sessionName, "Export Session");
  assert.equal(payload.solves[0].sessionId, undefined);
  assert.equal(payload.solves[0].id, undefined);
  assert.equal(payload.settings.config.hideTime, true);
  assert.equal(payload.settings.averagePrefs.Ao5, "best");
});

test("export vacio genera payload valido", async () => {
  const services = createTestServices();
  const exportService = createExportService(services);

  // Seed crea sesiones por defecto, asi que usamos una DB limpia.
  await services.db.delete();
  const cleanServices = createTestServices();
  const cleanExportService = createExportService(cleanServices);

  const { content } = await cleanExportService.export();
  const payload = JSON.parse(content);
  assert.equal(payload.sessions.length, 0);
  assert.equal(payload.solves.length, 0);
  assert.equal(payload.settings.config.hideTime, false);
});

test("no exporta active ni migrated", async () => {
  const services = createTestServices();
  const exportService = createExportService(services);

  await services.settingsService.setActive({ event: "3x3x3", modality: "standard", sessionId: 1 });
  await services.settingsService.setMigrationMark({ migrated: true });

  const { content } = await exportService.export();
  const payload = JSON.parse(content);
  assert.equal(payload.settings.active, undefined);
  assert.equal(payload.settings.migrated, undefined);
});
