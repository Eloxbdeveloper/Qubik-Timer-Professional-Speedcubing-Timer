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
import { ExportService } from "../src/application/services/export_service.js";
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

let sessionCounter2 = 100;
function nextSid() { sessionCounter2++; const hex = sessionCounter2.toString(16).padStart(12,'0'); return `00000000-0000-4000-a000-${hex}`; }
function buildPayload(overrides = {}) {
  return {
    version: 1,
    sessions: [
      {
        id: nextSid(),
        event: "3x3x3",
        modality: "standard",
        name: "Session 1",
        createdAt: 1,
        updatedAt: 2,
      },
    ],
    solves: [
      {
        id: "11111111-1111-4111-9111-111111111111",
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
        id: "00000000-0000-4000-a000-0000000003e9",
        event: "3x3x3",
        modality: "standard",
        name: "Session 1",
  });

  // Creamos un solve cuyo UUID coincide con el del JSON importado.
  const existing = await services.solveService.addSolve({
    sessionId: session.id,
    event: "3x3x3",
    modality: "standard",
    timeMs: 12_345,
    scramble: "R U R' U'",
    penalty: null,
  });

  const payload = buildPayload({
    solves: [
      {
        id: existing.id,
        event: "3x3x3",
        modality: "standard",
        sessionName: "Session 1",
        timeMs: 12_345,
        scramble: "R U R' U'",
        penalty: null,
        createdAt: existing.createdAt,
        updatedAt: existing.updatedAt,
      },
    ],
  });
  const result = await importService.import(JSON.stringify(payload));

  assert.equal(result.sessionsImported, 0);
  assert.equal(result.sessionsReused, 1);
  assert.equal(result.solvesImported, 0);
  assert.equal(result.solvesUpdated, 0);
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
        id: "11111111-1111-4111-9111-111111111111",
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
        id: "22222222-2222-4222-a222-222222222222",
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
  assert.equal(result.solvesUpdated, 0);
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

  const payload = buildPayload({ sessions: [{
        id: "00000000-0000-4000-a000-0000000003ea",
        event: "bad",
        modality: "standard",
        name: "X", createdAt: 1, updatedAt: 2 }] });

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
      {
        id: "00000000-0000-4000-a000-0000000003eb",
        event: "3x3x3",
        modality: "standard",
        name: "Extra", createdAt: 1, updatedAt: 2 },
    ],
    solves: [
      {
        id: "99999999-9999-4999-a999-999999999999",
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
  assert.equal(result.sessionsDiscarded, 1);
  assert.equal(result.solvesImported, 0);
  assert.equal(result.solvesSkipped, 0);
  assert.equal(result.solvesDiscardedBySessionLimit, 1);
  assert.equal(result.warnings.length, 1);
});

test("limita a 10 sesiones nuevas cuando el payload trae 11 del mismo combo", async () => {
  const services = createTestServices();
  const importService = createImportService(services);

  const sessions = Array.from({ length: 11 }, (_, i) => ({
    event: "3x3x3",
    modality: "standard",
    name: `Session ${i + 1}`,
    createdAt: i * 2 + 1,
    updatedAt: i * 2 + 2,
  }));
  const payload = buildPayload({
    sessions,
    solves: [
      {
        id: "99999999-9999-4999-a999-999999999999",
        event: "3x3x3",
        modality: "standard",
        sessionName: "Session 11",
        timeMs: 999,
        scramble: "R",
        penalty: null,
        createdAt: 300,
        updatedAt: 301,
      },
    ],
  });

  const result = await importService.import(JSON.stringify(payload));
  assert.equal(result.sessionsImported, 10);
  assert.equal(result.sessionsDiscarded, 1);
  assert.equal(result.solvesImported, 0);
  assert.equal(result.solvesDiscardedBySessionLimit, 1);
  assert.equal(result.warnings.length, 1);

  const combo = await services.sessionService.listByCombo("3x3x3", "standard");
  assert.equal(combo.length, 10);
  assert.ok(!combo.some((s) => s.name === "Session 11"));
});

test("omite sesiones sobrantes respetando el orden del archivo", async () => {
  const services = createTestServices();
  const importService = createImportService(services);

  for (let i = 0; i < 8; i++) {
    await services.sessionService.createSession({ event: "3x3x3", modality: "standard" });
  }

  const payload = buildPayload({
    sessions: [
      {
        id: "00000000-0000-4000-a000-0000000003ec",
        event: "3x3x3",
        modality: "standard",
        name: "A", createdAt: 1, updatedAt: 2 },
      {
        id: "00000000-0000-4000-a000-0000000003ed",
        event: "3x3x3",
        modality: "standard",
        name: "B", createdAt: 3, updatedAt: 4 },
      {
        id: "00000000-0000-4000-a000-0000000003ee",
        event: "3x3x3",
        modality: "standard",
        name: "C", createdAt: 5, updatedAt: 6 },
      {
        id: "00000000-0000-4000-a000-0000000003ef",
        event: "3x3x3",
        modality: "standard",
        name: "D", createdAt: 7, updatedAt: 8 },
    ],
    solves: [],
  });

  const result = await importService.import(JSON.stringify(payload));
  assert.equal(result.sessionsImported, 2);
  assert.equal(result.sessionsDiscarded, 2);

  const names = (await services.sessionService.listByCombo("3x3x3", "standard"))
    .map((s) => s.name);
  assert.ok(names.includes("A"));
  assert.ok(names.includes("B"));
  assert.ok(!names.includes("C"));
  assert.ok(!names.includes("D"));
});

test("el limite es independiente por evento", async () => {
  const services = createTestServices();
  const importService = createImportService(services);

  const sessions = [
    ...Array.from({ length: 11 }, (_, i) => ({
      event: "3x3x3",
      modality: "standard",
      name: `S3 ${i + 1}`,
      createdAt: i * 2 + 1,
      updatedAt: i * 2 + 2,
    })),
    ...Array.from({ length: 5 }, (_, i) => ({
      event: "2x2x2",
      modality: "standard",
      name: `S2 ${i + 1}`,
      createdAt: i * 2 + 100,
      updatedAt: i * 2 + 101,
    })),
  ];

  const result = await importService.import(JSON.stringify(buildPayload({ sessions, solves: [] })));
  assert.equal(result.sessionsImported, 15);
  assert.equal(result.sessionsDiscarded, 1);

  assert.equal((await services.sessionService.listByCombo("3x3x3", "standard")).length, 10);
  assert.equal((await services.sessionService.listByCombo("2x2x2", "standard")).length, 5);
});

test("el limite es independiente por modalidad", async () => {
  const services = createTestServices();
  const importService = createImportService(services);

  const sessions = [
    ...Array.from({ length: 11 }, (_, i) => ({
      event: "3x3x3",
      modality: "standard",
      name: `Std ${i + 1}`,
      createdAt: i * 2 + 1,
      updatedAt: i * 2 + 2,
    })),
    ...Array.from({ length: 5 }, (_, i) => ({
      event: "3x3x3",
      modality: "blindfolded",
      name: `Bld ${i + 1}`,
      createdAt: i * 2 + 100,
      updatedAt: i * 2 + 101,
    })),
  ];

  const result = await importService.import(JSON.stringify(buildPayload({ sessions, solves: [] })));
  assert.equal(result.sessionsImported, 15);
  assert.equal(result.sessionsDiscarded, 1);

  assert.equal((await services.sessionService.listByCombo("3x3x3", "standard")).length, 10);
  assert.equal((await services.sessionService.listByCombo("3x3x3", "blindfolded")).length, 5);
});

test("las sesiones existentes no consumen cupo al importar", async () => {
  const services = createTestServices();
  const importService = createImportService(services);

  for (let i = 0; i < 10; i++) {
    await services.sessionService.createSession({
      event: "3x3x3",
      modality: "standard",
      name: `Existing ${i + 1}`,
    });
  }

  const payload = buildPayload({
    sessions: [
      ...Array.from({ length: 10 }, (_, i) => ({
        event: "3x3x3",
        modality: "standard",
        name: `Existing ${i + 1}`,
        createdAt: i * 2 + 1,
        updatedAt: i * 2 + 2,
      })),
      {
        id: "00000000-0000-4000-a000-0000000003f0",
        event: "3x3x3",
        modality: "standard",
        name: "Extra", createdAt: 1, updatedAt: 2 },
    ],
    solves: [],
  });

  const result = await importService.import(JSON.stringify(payload));
  assert.equal(result.sessionsImported, 0);
  assert.equal(result.sessionsReused, 10);
  assert.equal(result.sessionsDiscarded, 1);

  const combo = await services.sessionService.listByCombo("3x3x3", "standard");
  assert.equal(combo.length, 10);
});

test("importa solves de sesiones creadas y descarta solves de sesiones omitidas por limite", async () => {
  const services = createTestServices();
  const importService = createImportService(services);

  const sessions = Array.from({ length: 11 }, (_, i) => ({
    event: "3x3x3",
    modality: "standard",
    name: `S${i}`,
    createdAt: i * 2 + 1,
    updatedAt: i * 2 + 2,
  }));

  const payload = buildPayload({
    sessions,
    solves: [
      {
        id: "aaaaaaaa-aaaa-4aaa-aaaa-aaaaaaaaaaaa",
        event: "3x3x3",
        modality: "standard",
        sessionName: "S0",
        timeMs: 100,
        scramble: "R",
        penalty: null,
        createdAt: 1000,
        updatedAt: 1001,
      },
      {
        id: "bbbbbbbb-bbbb-4bbb-bbbb-bbbbbbbbbbbb",
        event: "3x3x3",
        modality: "standard",
        sessionName: "S10",
        timeMs: 200,
        scramble: "U",
        penalty: null,
        createdAt: 2000,
        updatedAt: 2001,
      },
    ],
  });

  const result = await importService.import(JSON.stringify(payload));
  assert.equal(result.sessionsImported, 10);
  assert.equal(result.sessionsDiscarded, 1);
  assert.equal(result.solvesImported, 1);
  assert.equal(result.solvesDiscardedBySessionLimit, 1);

  const comboSessions = await services.sessionService.listByCombo("3x3x3", "standard");
  const s0 = comboSessions.find((s) => s.name === "S0");
  assert.ok(s0);
  assert.equal((await services.solveService.listForSession(s0.id)).length, 1);
});

test("reimportar archivo parcial importado es idempotente", async () => {
  const services = createTestServices();
  const importService = createImportService(services);

  const sessions = Array.from({ length: 11 }, (_, i) => ({
    event: "3x3x3",
    modality: "standard",
    name: `Session ${i + 1}`,
    createdAt: i * 2 + 1,
    updatedAt: i * 2 + 2,
  }));
  const json = JSON.stringify(buildPayload({ sessions, solves: [] }));

  const first = await importService.import(json);
  assert.equal(first.sessionsImported, 10);
  assert.equal(first.sessionsDiscarded, 1);

  const second = await importService.import(json);
  assert.equal(second.sessionsImported, 0);
  assert.equal(second.sessionsReused, 10);
  assert.equal(second.sessionsDiscarded, 1);

  assert.equal((await services.sessionService.listByCombo("3x3x3", "standard")).length, 10);
});

// --- Sesiones duplicadas intra-payload (BUG-03) ---

test("rechaza archivo con sesiones duplicadas y no escribe nada", async () => {
  const services = createTestServices();
  const importService = createImportService(services);

  const payload = buildPayload({
    sessions: [
      {
        id: "00000000-0000-4000-a000-0000000003f1",
        event: "3x3x3",
        modality: "standard",
        name: "Session 1", createdAt: 1, updatedAt: 2 },
      {
        id: "00000000-0000-4000-a000-0000000003f2",
        event: "3x3x3",
        modality: "standard",
        name: "Session 1", createdAt: 3, updatedAt: 4 },
    ],
  });

  await assert.rejects(
    () => importService.import(JSON.stringify(payload)),
    /Session at index 1 duplicates session at index 0/,
  );

  const sessions = await services.sessionService.listAll();
  assert.equal(sessions.length, 0);
  const solves = await services.solveService.findByIds(["11111111-1111-4111-9111-111111111111"]);
  assert.equal(solves.length, 0);
});

test("rechazo por sesiones duplicadas no afecta datos existentes", async () => {
  const services = createTestServices();
  const importService = createImportService(services);

  const existing = await services.sessionService.createSession({
        id: "00000000-0000-4000-a000-0000000003f3",
        event: "3x3x3",
        modality: "standard",
        name: "Existing",
  });
  await services.solveService.addSolve({
    sessionId: existing.id,
    event: "3x3x3",
    modality: "standard",
    timeMs: 5_000,
    scramble: "KEEP",
    penalty: null,
  });

  const payload = buildPayload({
    sessions: [
      {
        id: "00000000-0000-4000-a000-0000000003f4",
        event: "3x3x3",
        modality: "standard",
        name: "Session 1", createdAt: 1, updatedAt: 2 },
      {
        id: "00000000-0000-4000-a000-0000000003f5",
        event: "3x3x3",
        modality: "standard",
        name: "Session 1", createdAt: 3, updatedAt: 4 },
    ],
  });

  await assert.rejects(() => importService.import(JSON.stringify(payload)));

  const sessions = await services.sessionService.listAll();
  assert.equal(sessions.length, 1);
  const stillExisting = await services.solveService.listForSession(existing.id);
  assert.equal(stillExisting.length, 1);
  assert.equal(stillExisting[0].scramble, "KEEP");
});

// --- Adversarial / edge case tests below ---

function payloadWithSessionAndSolve(sessionOverrides = {}, solveOverrides = {}) {
  return buildPayload({
    sessions: [
      {
        id: "00000000-0000-4000-a000-0000000003f6",
        event: "3x3x3",
        modality: "standard",
        name: "Session 1",
        createdAt: 1,
        updatedAt: 2,
        ...sessionOverrides,
      },
    ],
    solves: [
      {
        id: "11111111-1111-4111-9111-111111111111",
        event: "3x3x3",
        modality: "standard",
        sessionName: "Session 1",
        timeMs: 12_345,
        scramble: "R U R' U'",
        penalty: null,
        createdAt: 100,
        updatedAt: 101,
        ...solveOverrides,
      },
    ],
  });
}

test("importar mismo archivo 5 veces es idempotente", async () => {
  const services = createTestServices();
  const importService = createImportService(services);

  const payload = payloadWithSessionAndSolve();
  const json = JSON.stringify(payload);

  for (let i = 0; i < 5; i++) {
    const result = await importService.import(json);
    assert.equal(result.sessionsImported, i === 0 ? 1 : 0, `iter ${i} sessionsImported`);
    assert.equal(result.sessionsReused, i === 0 ? 0 : 1, `iter ${i} sessionsReused`);
    assert.equal(result.sessionsSkipped, 0, `iter ${i} sessionsSkipped`);
    assert.equal(result.solvesImported, i === 0 ? 1 : 0, `iter ${i} solvesImported`);
    assert.equal(result.solvesSkipped, i === 0 ? 0 : 1, `iter ${i} solvesSkipped`);
  }

  const sessions = await services.sessionService.listAll();
  assert.equal(sessions.length, 1);
  const solves = await services.solveService.listForSession(sessions[0].id);
  assert.equal(solves.length, 1);
});

test("importar archivos diferentes con solves compartidos no duplica", async () => {
  const services = createTestServices();
  const importService = createImportService(services);

  const payloadA = payloadWithSessionAndSolve({}, { scramble: "A", createdAt: 1, updatedAt: 2 });
  const payloadB = payloadWithSessionAndSolve(
    {},
    { scramble: "A", createdAt: 1, updatedAt: 2 },
  );

  const resultA = await importService.import(JSON.stringify(payloadA));
  assert.equal(resultA.solvesImported, 1);

  const resultB = await importService.import(JSON.stringify(payloadB));
  assert.equal(resultB.solvesImported, 0);
  assert.equal(resultB.solvesSkipped, 1);

  const sessions = await services.sessionService.listAll();
  assert.equal(sessions.length, 1);
  assert.equal((await services.solveService.listForSession(sessions[0].id)).length, 1);
});

test("importar archivo con solves duplicados internos solo inserta uno", async () => {
  const services = createTestServices();
  const importService = createImportService(services);

  const payload = buildPayload({
    solves: [
      {
        id: "11111111-1111-4111-9111-111111111111",
        event: "3x3x3",
        modality: "standard",
        sessionName: "Session 1",
        timeMs: 1_000,
        scramble: "DUPLICATE",
        penalty: null,
        createdAt: 100,
        updatedAt: 101,
      },
      {
        id: "11111111-1111-4111-9111-111111111111",
        event: "3x3x3",
        modality: "standard",
        sessionName: "Session 1",
        timeMs: 2_000,
        scramble: "DUPLICATE",
        penalty: null,
        createdAt: 100,
        updatedAt: 102,
      },
    ],
  });

  const result = await importService.import(JSON.stringify(payload));
  assert.equal(result.solvesImported, 1);
  assert.equal(result.solvesUpdated, 0);
  assert.equal(result.solvesSkipped, 0);

  const sessions = await services.sessionService.listAll();
  const solves = await services.solveService.listForSession(sessions[0].id);
  assert.equal(solves.length, 1);
  assert.equal(solves[0].timeMs, 2_000);
  assert.equal(solves[0].updatedAt, 102);
});

test("importar solapamiento parcial en distintas sesiones funciona correctamente", async () => {
  const services = createTestServices();
  const importService = createImportService(services);

  const first = buildPayload({
    sessions: [
      {
        id: "00000000-0000-4000-a000-0000000003f7",
        event: "3x3x3",
        modality: "standard",
        name: "A", createdAt: 1, updatedAt: 2 },
      {
        id: "00000000-0000-4000-a000-0000000003f8",
        event: "3x3x3",
        modality: "standard",
        name: "B", createdAt: 3, updatedAt: 4 },
    ],
    solves: [
      {
        id: "11111111-1111-4111-9111-111111111111",
        event: "3x3x3",
        modality: "standard",
        sessionName: "A",
        timeMs: 1_000,
        scramble: "A1",
        penalty: null,
        createdAt: 10,
        updatedAt: 11,
      },
    ],
  });
  await importService.import(JSON.stringify(first));

  const second = buildPayload({
    sessions: [
      {
        id: "00000000-0000-4000-a000-0000000003f9",
        event: "3x3x3",
        modality: "standard",
        name: "A", createdAt: 1, updatedAt: 2 },
      {
        id: "00000000-0000-4000-a000-0000000003fa",
        event: "3x3x3",
        modality: "standard",
        name: "C", createdAt: 5, updatedAt: 6 },
    ],
    solves: [
      {
        id: "11111111-1111-4111-9111-111111111111",
        event: "3x3x3",
        modality: "standard",
        sessionName: "A",
        timeMs: 2_000,
        scramble: "A1",
        penalty: null,
        createdAt: 10,
        updatedAt: 11,
      },
      {
        id: "22222222-2222-4222-a222-222222222222",
        event: "3x3x3",
        modality: "standard",
        sessionName: "C",
        timeMs: 3_000,
        scramble: "C1",
        penalty: null,
        createdAt: 20,
        updatedAt: 21,
      },
    ],
  });
  const result = await importService.import(JSON.stringify(second));
  assert.equal(result.sessionsImported, 1);
  assert.equal(result.sessionsReused, 1);
  assert.equal(result.solvesImported, 1);
  assert.equal(result.solvesUpdated, 0);
  assert.equal(result.solvesSkipped, 1);

  const sessions = await services.sessionService.listAll();
  assert.equal(sessions.length, 3);
  // Nota: solveService no expone listAll en el repo actual; verificar manualmente por sesion.
  let totalSolves = 0;
  for (const s of sessions) {
    totalSolves += (await services.solveService.listForSession(s.id)).length;
  }
  assert.equal(totalSolves, 2);
});

test("importar archivo vacio (sin sesiones ni solves) es valido", async () => {
  const services = createTestServices();
  const importService = createImportService(services);

  const payload = { version: 1, sessions: [], solves: [] };
  const result = await importService.import(JSON.stringify(payload));
  assert.equal(result.sessionsImported, 0);
  assert.equal(result.sessionsReused, 0);
  assert.equal(result.sessionsSkipped, 0);
  assert.equal(result.solvesImported, 0);
  assert.equal(result.solvesUpdated, 0);
  assert.equal(result.solvesSkipped, 0);
  assert.equal(result.solvesDiscardedBySessionLimit, 0);
});

test("sesion omitida por limite descarta multiples solves", async () => {
  const services = createTestServices();
  const importService = createImportService(services);

  for (let i = 0; i < 10; i++) {
    await services.sessionService.createSession({
      event: "3x3x3",
      modality: "standard",
      name: `Session ${i + 1}`,
    });
  }

  const payload = buildPayload({
    sessions: [
      {
        id: "00000000-0000-4000-a000-0000000003fb",
        event: "3x3x3",
        modality: "standard",
        name: "Extra", createdAt: 1, updatedAt: 2 },
    ],
    solves: [
      {
        id: "99999999-9999-4999-a999-999999999999",
        event: "3x3x3",
        modality: "standard",
        sessionName: "Extra",
        timeMs: 100,
        scramble: "R",
        penalty: null,
        createdAt: 300,
        updatedAt: 301,
      },
      {
        id: "99999998-9999-4999-a999-999999999998",
        event: "3x3x3",
        modality: "standard",
        sessionName: "Extra",
        timeMs: 200,
        scramble: "U",
        penalty: null,
        createdAt: 400,
        updatedAt: 401,
      },
    ],
  });

  const result = await importService.import(JSON.stringify(payload));
  assert.equal(result.sessionsImported, 0);
  assert.equal(result.sessionsDiscarded, 1);
  assert.equal(result.solvesImported, 0);
  assert.equal(result.solvesSkipped, 0);
  assert.equal(result.solvesDiscardedBySessionLimit, 2);
  assert.equal(result.warnings.length, 1);
});

test("contadores de solvesSkipped y solvesDiscardedBySessionLimit son independientes", async () => {
  const services = createTestServices();
  const importService = createImportService(services);

  // Crear una sesion "Existing" con un solve para generar un UUID duplicado.
  const existingSession = await services.sessionService.createSession({
        id: "00000000-0000-4000-a000-0000000003fc",
        event: "3x3x3",
        modality: "standard",
        name: "Existing",
  });
  const existing = await services.solveService.addSolve({
    sessionId: existingSession.id,
    event: "3x3x3",
    modality: "standard",
    timeMs: 10_000,
    scramble: "SAME",
    penalty: null,
  });

  // Llenar el combo hasta el limite (10 sesiones en total).
  for (let i = 0; i < 9; i++) {
    await services.sessionService.createSession({
      event: "3x3x3",
      modality: "standard",
      name: `Session ${i + 1}`,
    });
  }

  const payload = buildPayload({
    sessions: [
      {
        id: "00000000-0000-4000-a000-0000000003fd",
        event: "3x3x3",
        modality: "standard",
        name: "Existing", createdAt: 1, updatedAt: 2 },
      {
        id: "00000000-0000-4000-a000-0000000003fe",
        event: "3x3x3",
        modality: "standard",
        name: "Extra", createdAt: 3, updatedAt: 4 },
    ],
    solves: [
      {
        id: existing.id,
        event: "3x3x3",
        modality: "standard",
        sessionName: "Existing",
        timeMs: 99_999,
        scramble: "SAME",
        penalty: null,
        createdAt: existing.createdAt,
        updatedAt: existing.updatedAt,
      },
      {
        id: "99999999-9999-4999-a999-999999999999",
        event: "3x3x3",
        modality: "standard",
        sessionName: "Extra",
        timeMs: 100,
        scramble: "R",
        penalty: null,
        createdAt: 300,
        updatedAt: 301,
      },
    ],
  });

  const result = await importService.import(JSON.stringify(payload));
  assert.equal(result.sessionsImported, 0);
  assert.equal(result.sessionsReused, 1);
  assert.equal(result.sessionsDiscarded, 1);
  assert.equal(result.solvesImported, 0);
  assert.equal(result.solvesSkipped, 1);
  assert.equal(result.solvesDiscardedBySessionLimit, 1);
  assert.equal(result.warnings.length, 1);
});

test("importSettings fusiona settings parciales sin destruir existentes", async () => {
  const services = createTestServices();
  const importService = createImportService(services);

  await services.settingsService.setConfig({ hideTime: false, inspection: false, manualInput: true });
  await services.settingsService.setAveragePrefs({ Ao5: "current" });

  const payload = buildPayload({
    settings: {
      config: { inspection: true },
      averagePrefs: { Ao5: "best" },
    },
  });

  await importService.import(JSON.stringify(payload), { importSettings: true });

  const config = await services.settingsService.getConfig();
  const prefs = await services.settingsService.getAveragePrefs();
  assert.equal(config.hideTime, false);
  assert.equal(config.inspection, true);
  assert.equal(config.manualInput, true);
  assert.equal(prefs.Ao5, "best");
});

test("importSettings true con archivo sin settings no falla", async () => {
  const services = createTestServices();
  const importService = createImportService(services);

  const payload = buildPayload();
  delete payload.settings;

  const result = await importService.import(JSON.stringify(payload), { importSettings: true });
  assert.equal(result.sessionsImported, 1);
});

test("rechaza JSON invalido", async () => {
  const services = createTestServices();
  const importService = createImportService(services);

  await assert.rejects(
    () => importService.import("not json"),
    /Invalid JSON file/,
  );
});

test("array como payload es rechazado como objeto invalido", async () => {
  const services = createTestServices();
  const importService = createImportService(services);

  await assert.rejects(
    () => importService.import(JSON.stringify([1, 2, 3])),
    /Import payload must be an object/,
  );
});

test("rechaza input no string", async () => {
  const services = createTestServices();
  const importService = createImportService(services);

  await assert.rejects(
    () => importService.import(123),
    /Import data must be a string/,
  );
});

test("importacion no destruye datos existentes de otras sesiones", async () => {
  const services = createTestServices();
  const importService = createImportService(services);

  const existing = await services.sessionService.createSession({
        id: "00000000-0000-4000-a000-0000000003ff",
        event: "3x3x3",
        modality: "standard",
        name: "Existing",
  });
  await services.solveService.addSolve({
    sessionId: existing.id,
    event: "3x3x3",
    modality: "standard",
    timeMs: 5_000,
    scramble: "KEEP",
    penalty: null,
  });

  const payload = payloadWithSessionAndSolve();
  await importService.import(JSON.stringify(payload));

  const stillExisting = await services.solveService.listForSession(existing.id);
  assert.equal(stillExisting.length, 1);
  assert.equal(stillExisting[0].scramble, "KEEP");
});

test("resuelve sessionName con espacios al importar", async () => {
  const services = createTestServices();
  const importService = createImportService(services);

  const session = await services.sessionService.createSession({
        id: "00000000-0000-4000-a000-000000000400",
        event: "3x3x3",
        modality: "standard",
        name: "  Session 1  ",
  });

  assert.equal(session.name, "Session 1");

  const payload = payloadWithSessionAndSolve({ name: "Session 1" }, { sessionName: "Session 1" });
  const result = await importService.import(JSON.stringify(payload));
  assert.equal(result.sessionsReused, 1);
  assert.equal(result.sessionsImported, 0);

  const sessions = await services.sessionService.listAll();
  assert.equal(sessions.length, 1);
  assert.ok(sessions.some((s) => s.name === "Session 1"));
});

// --- Tests de identidad por UUID y resolucion de conflictos ---

test("actualiza solve existente cuando updatedAt importado es mayor", async () => {
  const services = createTestServices();
  const importService = createImportService(services);

  const session = await services.sessionService.createSession({
        id: "00000000-0000-4000-a000-000000000401",
        event: "3x3x3",
        modality: "standard",
        name: "Session 1",
  });
  const existing = await services.solveService.addSolve({
    sessionId: session.id,
    event: "3x3x3",
    modality: "standard",
    timeMs: 10_000,
    scramble: "SAME",
    penalty: null,
  });

  const payload = buildPayload({
    sessions: [
      {
        id: session.id,
        event: "3x3x3",
        modality: "standard",
        name: "Session 1",
        createdAt: 1,
        updatedAt: 2,
        isDeleted: false,
        deletedAt: null,
      },
    ],
    solves: [
      {
        id: existing.id,
        sessionId: session.id,
        event: "3x3x3",
        modality: "standard",
        sessionName: "Session 1",
        timeMs: 99_999,
        scramble: "SAME",
        penalty: "+2",
        createdAt: existing.createdAt,
        updatedAt: Date.now(),
        isDeleted: false,
        deletedAt: null,
      },
    ],
  });

  const result = await importService.import(JSON.stringify(payload));
  assert.equal(result.solvesImported, 0);
  assert.equal(result.solvesUpdated, 1);
  assert.equal(result.solvesSkipped, 0);

  const solves = await services.solveService.listForSession(session.id);
  assert.equal(solves.length, 1);
  assert.equal(solves[0].timeMs, 99_999);
  assert.equal(solves[0].penalty.value, "+2");
});

test("ignora solve importado cuando updatedAt es menor o igual al existente", async () => {
  const services = createTestServices();
  const importService = createImportService(services);

  const session = await services.sessionService.createSession({
        id: "00000000-0000-4000-a000-000000000402",
        event: "3x3x3",
        modality: "standard",
        name: "Session 1",
  });
  const existing = await services.solveService.addSolve({
    sessionId: session.id,
    event: "3x3x3",
    modality: "standard",
    timeMs: 10_000,
    scramble: "SAME",
    penalty: null,
  });

  const payload = buildPayload({
    solves: [
      {
        id: existing.id,
        event: "3x3x3",
        modality: "standard",
        sessionName: "Session 1",
        timeMs: 99_999,
        scramble: "SAME",
        penalty: "+2",
        createdAt: existing.createdAt,
        updatedAt: existing.updatedAt,
      },
    ],
  });

  const result = await importService.import(JSON.stringify(payload));
  assert.equal(result.solvesImported, 0);
  assert.equal(result.solvesUpdated, 0);
  assert.equal(result.solvesSkipped, 1);

  const solves = await services.solveService.listForSession(session.id);
  assert.equal(solves.length, 1);
  assert.equal(solves[0].timeMs, 10_000);
  assert.equal(solves[0].penalty.value, null);
});

test("modificaciones posteriores se propagan mediante export/import", async () => {
  const sourceServices = createTestServices();
  const sourceExportService = new ExportService({
    sessionService: sourceServices.sessionService,
    solveService: sourceServices.solveService,
    settingsService: sourceServices.settingsService,
  });
  const sourceSession = await sourceServices.sessionService.createSession({
        id: "00000000-0000-4000-a000-000000000403",
        event: "3x3x3",
        modality: "standard",
        name: "Session 1",
  });
  const solve = await sourceServices.solveService.addSolve({
    sessionId: sourceSession.id,
    event: "3x3x3",
    modality: "standard",
    timeMs: 10_000,
    scramble: "SAME",
    penalty: null,
  });

  const firstExport = await sourceExportService.export();

  const targetServices = createTestServices();
  await createImportService(targetServices).import(firstExport.content);

  // Simulamos una modificacion en el origen: cambiamos el tiempo y la penalizacion.
  await sourceServices.db.solves.update([solve.id, solve.sessionId], {
    timeMs: 20_000,
    penalty: "DNF",
    updatedAt: Date.now(),
  });

  const secondExport = await sourceExportService.export();
  const result = await createImportService(targetServices).import(secondExport.content);

  assert.equal(result.solvesUpdated, 1);
  assert.equal(result.solvesImported, 0);
  assert.equal(result.solvesSkipped, 0);

  const sessions = await targetServices.sessionService.listAll();
  const importedSolves = await targetServices.solveService.listForSession(sessions[0].id);
  assert.equal(importedSolves.length, 1);
  assert.equal(importedSolves[0].timeMs, 20_000);
  assert.equal(importedSolves[0].penalty.value, "DNF");
});

test("importar solve marcado como eliminado incrementa solvesDeleted no solvesUpdated", async () => {
  const services = createTestServices();
  const importService = createImportService(services);

  const session = await services.sessionService.createSession({
    event: "3x3x3",
    modality: "standard",
    name: "Session 1",
  });
  const existing = await services.solveService.addSolve({
    sessionId: session.id,
    event: "3x3x3",
    modality: "standard",
    timeMs: 10000,
    scramble: "R U R' U'",
    penalty: null,
  });

  const now = Date.now();
  const payload = buildPayload({
    sessions: [
      {
        id: session.id,
        event: "3x3x3",
        modality: "standard",
        name: "Session 1",
        createdAt: 1,
        updatedAt: 2,
        isDeleted: false,
        deletedAt: null,
      },
    ],
    solves: [
      {
        id: existing.id,
        sessionId: session.id,
        event: "3x3x3",
        modality: "standard",
        sessionName: "Session 1",
        timeMs: 10000,
        scramble: "R U R' U'",
        penalty: null,
        createdAt: existing.createdAt,
        updatedAt: now,
        isDeleted: true,
        deletedAt: now,
      },
    ],
  });

  const result = await importService.import(JSON.stringify(payload));

  assert.equal(result.solvesDeleted, 1);
  assert.equal(result.solvesUpdated, 0);
  assert.equal(result.solvesImported, 0);
  assert.equal(result.solvesSkipped, 0);

  const solves = await services.solveService.listForSession(session.id, { includeDeleted: true });
  assert.equal(solves.length, 1);
  assert.equal(solves[0].isDeleted, true);
  assert.notEqual(solves[0].deletedAt, null);
});

test("importar sesion marcada como eliminada incrementa sessionsDeleted y cascada solvesDeleted", async () => {
  const services = createTestServices();
  const importService = createImportService(services);

  const session = await services.sessionService.createSession({
    event: "3x3x3",
    modality: "standard",
    name: "Session 1",
  });
  const solves = [];
  for (let i = 0; i < 3; i++) {
    solves.push(
      await services.solveService.addSolve({
        sessionId: session.id,
        event: "3x3x3",
        modality: "standard",
        timeMs: (i + 1) * 1000,
        scramble: "R U R' U'",
        penalty: null,
      }),
    );
  }

  const now = Date.now();
  const payload = buildPayload({
    sessions: [
      {
        id: session.id,
        event: "3x3x3",
        modality: "standard",
        name: "Session 1",
        createdAt: 1,
        updatedAt: 2,
        isDeleted: true,
        deletedAt: now,
      },
    ],
    solves: solves.map((s, i) => ({
      id: s.id,
      sessionId: session.id,
      event: "3x3x3",
      modality: "standard",
      sessionName: "Session 1",
      timeMs: (i + 1) * 1000,
      scramble: "R U R' U'",
      penalty: null,
      createdAt: s.createdAt,
      updatedAt: now,
      isDeleted: true,
      deletedAt: now,
    })),
  });

  const result = await importService.import(JSON.stringify(payload));

  assert.equal(result.sessionsDeleted, 1);
  assert.equal(result.sessionsUpdated, 0);
  assert.equal(result.sessionsImported, 0);

  // Los solves del payload ya vienen borrados; la cascada de sesion suma
  // los que aun estaban activos. Verificamos que no haya doble conteo de updated.
  assert.equal(result.solvesUpdated, 0);
  // solvesDeleted incluye al menos los 3 de la cascada (puede ser 3)
  assert.ok(result.solvesDeleted >= 3, `expected solvesDeleted >= 3, got ${result.solvesDeleted}`);
  assert.equal(result.solvesImported, 0);

  const dbSessions = await services.sessionService.listAll({ includeDeleted: true });
  const dbSession = dbSessions.find((s) => s.id === session.id);
  assert.equal(dbSession.isDeleted, true);

  const dbSolves = await services.solveService.listForSession(session.id, { includeDeleted: true });
  assert.equal(dbSolves.length, 3);
  for (const s of dbSolves) {
    assert.equal(s.isDeleted, true);
    assert.notEqual(s.deletedAt, null);
  }
});

test("importar solve restaurado (isDeleted false tras true) incrementa solvesUpdated", async () => {
  const services = createTestServices();
  const importService = createImportService(services);

  const session = await services.sessionService.createSession({
    event: "3x3x3",
    modality: "standard",
    name: "Session 1",
  });
  const existing = await services.solveService.addSolve({
    sessionId: session.id,
    event: "3x3x3",
    modality: "standard",
    timeMs: 10000,
    scramble: "R U R' U'",
    penalty: null,
  });
  await services.solveService.deleteSolve(existing.id);

  const now = Date.now();
  const payload = buildPayload({
    sessions: [
      {
        id: session.id,
        event: "3x3x3",
        modality: "standard",
        name: "Session 1",
        createdAt: 1,
        updatedAt: now,
        isDeleted: false,
        deletedAt: null,
      },
    ],
    solves: [
      {
        id: existing.id,
        sessionId: session.id,
        event: "3x3x3",
        modality: "standard",
        sessionName: "Session 1",
        timeMs: 10000,
        scramble: "R U R' U'",
        penalty: null,
        createdAt: existing.createdAt,
        updatedAt: now,
        isDeleted: false,
        deletedAt: null,
      },
    ],
  });

  const result = await importService.import(JSON.stringify(payload));

  assert.equal(result.solvesUpdated, 1);
  assert.equal(result.solvesDeleted, 0);
  assert.equal(result.solvesImported, 0);

  const solves = await services.solveService.listForSession(session.id);
  assert.equal(solves.length, 1);
  assert.equal(solves[0].isDeleted, false);
  assert.equal(solves[0].deletedAt, null);
});
