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
import { isValidUuid } from "../src/utils/uuid.js";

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
  assert.ok(isValidUuid(payload.sessions[0].id));
  assert.equal(payload.sessions[0].isDeleted, false);
  assert.equal(payload.sessions[0].deletedAt, null);
  assert.equal(payload.solves.length, 1);
  assert.equal(payload.solves[0].timeMs, 12_345);
  assert.equal(payload.solves[0].sessionName, "Export Session");
  assert.ok(isValidUuid(payload.solves[0].sessionId));
  assert.equal(payload.solves[0].sessionId, session.id);
  assert.equal(payload.solves[0].isDeleted, false);
  assert.equal(payload.solves[0].deletedAt, null);
  assert.ok(isValidUuid(payload.solves[0].id), "solve id must be a valid UUID v4");
  assert.equal(payload.settings.config.hideTime, true);
  assert.equal(payload.settings.averagePrefs.Ao5, "best");
  assert.equal(payload.settings.config.manualInput, undefined);
  assert.equal(payload.settings.averagePrefs.Ao12, undefined);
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
  assert.deepEqual(payload.settings.config, {});
  assert.deepEqual(payload.settings.averagePrefs, {});
});

test("no exporta active ni migrated", async () => {
  const services = createTestServices();
  const exportService = createExportService(services);

  const s = await services.sessionService.createSession({ event: "3x3x3", modality: "standard", name: "ActiveTest" });
  await services.settingsService.setActive({ event: "3x3x3", modality: "standard", sessionId: s.id });
  await services.settingsService.setMigrationMark({ migrated: true });

  const { content } = await exportService.export();
  const payload = JSON.parse(content);
  assert.equal(payload.settings.active, undefined);
  assert.equal(payload.settings.migrated, undefined);
});

// --- Adversarial / edge case tests below ---

test("exporta sesion sin solves", async () => {
  const services = createTestServices();
  const exportService = createExportService(services);

  await services.sessionService.createSession({
        event: "3x3x3",
        modality: "standard",
        name: "Empty Session",
  });

  const { content } = await exportService.export();
  const payload = JSON.parse(content);
  assert.equal(payload.sessions.length, 1);
  assert.equal(payload.sessions[0].name, "Empty Session");
  assert.equal(payload.solves.length, 0);
});

test("exporta sesiones con mismo nombre en distintos combos", async () => {
  const services = createTestServices();
  const exportService = createExportService(services);

  const s1 = await services.sessionService.createSession({
        event: "3x3x3",
        modality: "standard",
        name: "Session A",
  });
  const s2 = await services.sessionService.createSession({
        event: "3x3x3",
        modality: "oneHanded",
        name: "Session A",
  });

  await services.solveService.addSolve({
    sessionId: s1.id,
    event: "3x3x3",
    modality: "standard",
    timeMs: 10_000,
    scramble: "R U",
    penalty: null,
  });
  await services.solveService.addSolve({
    sessionId: s2.id,
    event: "3x3x3",
    modality: "oneHanded",
    timeMs: 20_000,
    scramble: "F R",
    penalty: null,
  });

  const { content } = await exportService.export();
  const payload = JSON.parse(content);
  assert.equal(payload.sessions.length, 2);
  assert.equal(payload.solves.length, 2);

  const std = payload.solves.find((s) => s.modality === "standard");
  const oh = payload.solves.find((s) => s.modality === "oneHanded");
  assert.equal(std.sessionName, "Session A");
  assert.equal(std.timeMs, 10_000);
  assert.equal(oh.sessionName, "Session A");
  assert.equal(oh.timeMs, 20_000);
});

test("exporta todas las penalizaciones posibles", async () => {
  const services = createTestServices();
  const exportService = createExportService(services);

  const session = await services.sessionService.createSession({
        event: "3x3x3",
        modality: "standard",
        name: "Penalties",
  });

  for (const penalty of [null, "+2", "DNF"]) {
    await services.solveService.addSolve({
      sessionId: session.id,
      event: "3x3x3",
      modality: "standard",
      timeMs: 12_000,
      scramble: `scramble-${penalty ?? "none"}`,
      penalty,
    });
  }

  const { content } = await exportService.export();
  const payload = JSON.parse(content);
  assert.equal(payload.solves.length, 3);
  assert.ok(payload.solves.some((s) => s.penalty === null));
  assert.ok(payload.solves.some((s) => s.penalty === "+2"));
  assert.ok(payload.solves.some((s) => s.penalty === "DNF"));
});

test("exporta solves con timeMs cero y tiempo muy alto", async () => {
  const services = createTestServices();
  const exportService = createExportService(services);

  const session = await services.sessionService.createSession({
        event: "3x3x3",
        modality: "standard",
        name: "Times",
  });

  await services.solveService.addSolve({
    sessionId: session.id,
    event: "3x3x3",
    modality: "standard",
    timeMs: 0,
    scramble: "zero",
    penalty: null,
  });
  await services.solveService.addSolve({
    sessionId: session.id,
    event: "3x3x3",
    modality: "standard",
    timeMs: 3_599_999,
    scramble: "high",
    penalty: null,
  });

  const { content } = await exportService.export();
  const payload = JSON.parse(content);
  assert.equal(payload.solves.length, 2);
  assert.ok(payload.solves.some((s) => s.timeMs === 0));
  assert.ok(payload.solves.some((s) => s.timeMs === 3_599_999));
});

test("exporta sessionId de solve y mantiene sessionName", async () => {
  const services = createTestServices();
  const exportService = createExportService(services);

  const session = await services.sessionService.createSession({
        event: "3x3x3",
        modality: "standard",
        name: "No Local IDs",
  });
  const solve = await services.solveService.addSolve({
    sessionId: session.id,
    event: "3x3x3",
    modality: "standard",
    timeMs: 1_000,
    scramble: "R",
    penalty: null,
  });

  const { content } = await exportService.export();
  const payload = JSON.parse(content);
  assert.ok(isValidUuid(payload.sessions[0].id));
  assert.ok(isValidUuid(payload.solves[0].sessionId));
  assert.equal(payload.solves[0].sessionId, session.id);
  assert.equal(payload.solves[0].sessionName, "No Local IDs");
  assert.equal(payload.solves[0].id, solve.id);
  assert.ok(isValidUuid(payload.solves[0].id));
});
