import { test } from "node:test";
import assert from "node:assert/strict";

// Polyfill IndexedDB antes de importar Dexie.
import "fake-indexeddb/auto";

import { createDatabase } from "../src/infrastructure/database/db.js";
import { DexieSolveRepository } from "../src/infrastructure/database/repositories/dexie_solve_repository.js";
import { DexieSessionRepository } from "../src/infrastructure/database/repositories/dexie_session_repository.js";
import { DexieSettingsRepository } from "../src/infrastructure/database/repositories/dexie_settings_repository.js";
import { DexieImportRepository } from "../src/infrastructure/database/repositories/dexie_import_repository.js";
import { SolveService } from "../src/application/services/solve_service.js";
import { SessionService } from "../src/application/services/session_service.js";
import { SettingsService } from "../src/application/services/settings_service.js";
import { ImportService } from "../src/application/services/import_service.js";
import { SETTINGS_KEYS } from "../src/infrastructure/database/settings_keys.js";

let dbCounter = 0;

function createTestServices() {
  const db = createDatabase(`test-import-${Date.now()}-${dbCounter++}`);
  const solveRepository = new DexieSolveRepository(db);
  const sessionRepository = new DexieSessionRepository(db);
  const settingsRepository = new DexieSettingsRepository(db);
  const importRepository = new DexieImportRepository(db);

  return {
    db,
    solveService: new SolveService(solveRepository),
    sessionService: new SessionService(sessionRepository),
    settingsService: new SettingsService(settingsRepository, SETTINGS_KEYS),
    importRepository,
  };
}

function createImportService(services) {
  return new ImportService({
    sessionService: services.sessionService,
    solveService: services.solveService,
    settingsService: services.settingsService,
    importRepository: services.importRepository,
  });
}

function buildPayload(overrides = {}) {
  return {
    version: 1,
    sessions: [
      {
        event: "3x3x3",
        modality: "standard",
        name: "Session 1",
        createdAt: 1,
        updatedAt: 2,
      },
    ],
    solves: [
      {
        event: "3x3x3",
        modality: "standard",
        sessionName: "Session 1",
        timeMs: 12_345,
        scramble: "R U R' U'",
        penalty: null,
        createdAt: 100,
        updatedAt: 101,
      },
    ],
    settings: {
      config: { hideTime: true },
      averagePrefs: { Ao5: "best" },
    },
    ...overrides,
  };
}

test("importa sesion y solve nuevos", async () => {
  const services = createTestServices();
  const importService = createImportService(services);

  const payload = buildPayload();
  const result = await importService.import(JSON.stringify(payload));

  assert.equal(result.sessionsImported, 1);
  assert.equal(result.sessionsReused, 0);
  assert.equal(result.sessionsSkipped, 0);
  assert.equal(result.solvesImported, 1);
  assert.equal(result.solvesSkipped, 0);

  const sessions = await services.sessionService.listAll();
  assert.equal(sessions.length, 1);

  const solves = await services.solveService.listForSession(sessions[0].id);
  assert.equal(solves.length, 1);
  assert.equal(solves[0].timeMs, 12_345);
});

test("reutiliza sesion existente y no duplica solves", async () => {
  const services = createTestServices();
  const importService = createImportService(services);

  const session = await services.sessionService.createSession({
    event: "3x3x3",
    modality: "standard",
    name: "Session 1",
  });

  // Insertamos un solve con el mismo identificador compuesto del JSON importado.
  await services.db.solves.add({
    sessionId: session.id,
    event: "3x3x3",
    modality: "standard",
    timeMs: 12_345,
    scramble: "R U R' U'",
    penalty: null,
    createdAt: 100,
    updatedAt: 101,
  });

  const payload = buildPayload();
  const result = await importService.import(JSON.stringify(payload));

  assert.equal(result.sessionsImported, 0);
  assert.equal(result.sessionsReused, 1);
  assert.equal(result.solvesImported, 0);
  assert.equal(result.solvesSkipped, 1);

  const solves = await services.solveService.listForSession(session.id);
  assert.equal(solves.length, 1);
});

test("reimportar mismo archivo no duplica datos", async () => {
  const services = createTestServices();
  const importService = createImportService(services);

  const payload = buildPayload();
  const json = JSON.stringify(payload);

  const first = await importService.import(json);
  assert.equal(first.solvesImported, 1);

  const second = await importService.import(json);
  assert.equal(second.sessionsImported, 0);
  assert.equal(second.sessionsReused, 1);
  assert.equal(second.solvesImported, 0);
  assert.equal(second.solvesSkipped, 1);

  const sessions = await services.sessionService.listAll();
  assert.equal(sessions.length, 1);
  const solves = await services.solveService.listForSession(sessions[0].id);
  assert.equal(solves.length, 1);
});

test("importa solapamiento parcial sin duplicar", async () => {
  const services = createTestServices();
  const importService = createImportService(services);

  const firstPayload = buildPayload();
  await importService.import(JSON.stringify(firstPayload));

  const secondPayload = buildPayload({
    solves: [
      {
        event: "3x3x3",
        modality: "standard",
        sessionName: "Session 1",
        timeMs: 12_345,
        scramble: "R U R' U'",
        penalty: null,
        createdAt: 100,
        updatedAt: 101,
      },
      {
        event: "3x3x3",
        modality: "standard",
        sessionName: "Session 1",
        timeMs: 20_000,
        scramble: "F R U R' U' F'",
        penalty: null,
        createdAt: 200,
        updatedAt: 201,
      },
    ],
  });

  const result = await importService.import(JSON.stringify(secondPayload));
  assert.equal(result.solvesImported, 1);
  assert.equal(result.solvesSkipped, 1);

  const sessions = await services.sessionService.listAll();
  const solves = await services.solveService.listForSession(sessions[0].id);
  assert.equal(solves.length, 2);
});

test("importa settings solo cuando se solicita", async () => {
  const services = createTestServices();
  const importService = createImportService(services);

  await services.settingsService.setConfig({ hideTime: false });
  await services.settingsService.setAveragePrefs({ Ao5: "current" });

  const payload = buildPayload();

  // Sin importSettings no cambia nada.
  await importService.import(JSON.stringify(payload));
  let config = await services.settingsService.getConfig();
  let prefs = await services.settingsService.getAveragePrefs();
  assert.equal(config.hideTime, false);
  assert.equal(prefs.Ao5, "current");

  // Con importSettings = true fusiona.
  await importService.import(JSON.stringify(payload), { importSettings: true });
  config = await services.settingsService.getConfig();
  prefs = await services.settingsService.getAveragePrefs();
  assert.equal(config.hideTime, true);
  assert.equal(prefs.Ao5, "best");
});

test("rechaza JSON invalido", async () => {
  const services = createTestServices();
  const importService = createImportService(services);

  await assert.rejects(
    () => importService.import("not json"),
    /Invalid JSON file/,
  );
});

test("rechaza payload con datos invalidos", async () => {
  const services = createTestServices();
  const importService = createImportService(services);

  const payload = buildPayload({ sessions: [{ event: "bad", modality: "standard", name: "X", createdAt: 1, updatedAt: 2 }] });

  await assert.rejects(
    () => importService.import(JSON.stringify(payload)),
    /Session at index 0: Unknown event/,
  );
});

test("respeta limite maximo de sesiones por combo", async () => {
  const services = createTestServices();
  const importService = createImportService(services);

  // Llenar el combo con 10 sesiones.
  for (let i = 0; i < 10; i++) {
    await services.sessionService.createSession({
      event: "3x3x3",
      modality: "standard",
      name: `Session ${i + 1}`,
    });
  }

  const payload = buildPayload({
    sessions: [
      { event: "3x3x3", modality: "standard", name: "Extra", createdAt: 1, updatedAt: 2 },
    ],
    solves: [
      {
        event: "3x3x3",
        modality: "standard",
        sessionName: "Extra",
        timeMs: 999,
        scramble: "R",
        penalty: null,
        createdAt: 300,
        updatedAt: 301,
      },
    ],
  });

  const result = await importService.import(JSON.stringify(payload));
  assert.equal(result.sessionsImported, 0);
  assert.equal(result.sessionsSkipped, 1);
  assert.equal(result.solvesImported, 0);
  assert.equal(result.solvesSkipped, 1);
  assert.equal(result.warnings.length, 1);
});
