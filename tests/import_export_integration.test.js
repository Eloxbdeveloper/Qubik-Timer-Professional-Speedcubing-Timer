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
import { ExportService } from "../src/application/services/export_service.js";
import { ImportService } from "../src/application/services/import_service.js";
import { SETTINGS_KEYS } from "../src/infrastructure/database/settings_keys.js";
import { EVENTS, EVENT_MODALITIES } from "../src/domain/constants.js";

let dbCounter = 0;

async function createTestServices() {
  const name = `test-integration-${Date.now()}-${dbCounter++}`;
  try {
    const existing = createDatabase(name);
    await existing.delete();
  } catch {
    // La base no existia; es correcto.
  }

  const db = createDatabase(name);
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

function createExportService(services) {
  return new ExportService({
    sessionService: services.sessionService,
    solveService: services.solveService,
    settingsService: services.settingsService,
  });
}

function createImportService(services, opts = {}) {
  return new ImportService({
    sessionService: services.sessionService,
    solveService: services.solveService,
    settingsService: services.settingsService,
    importRepository: services.importRepository,
    maxSessionsPerEvent: opts.maxSessionsPerEvent,
  });
}

function solveFactory(sessionName, overrides = {}) {
  return {
    id: "11111111-1111-4111-9111-111111111111",
    event: "3x3x3",
    modality: "standard",
    sessionName,
    timeMs: 12_345,
    scramble: "R U R' U'",
    penalty: null,
    createdAt: 100,
    updatedAt: 101,
    ...overrides,
  };
}

let sessionCounter3 = 200;
function nextSid3(){ sessionCounter3++; const hex=sessionCounter3.toString(16).padStart(12,'0'); return `00000000-0000-4000-a000-${hex}`; }
function sessionFactory(name, overrides = {}) {
  return {
    id: nextSid3(),
    event: "3x3x3",
    modality: "standard",
    name,
    createdAt: 1,
    updatedAt: 2,
    ...overrides,
  };
}

function buildPayload(sessions, solves, settings) {
  const payload = {
    version: 1,
    sessions,
    solves,
  };
  if (settings !== undefined) payload.settings = settings;
  return payload;
}

test("roundtrip completo: exportar, limpiar, importar, exportar => mismo contenido", async () => {
  const sourceServices = await createTestServices();
  const exportService = createExportService(sourceServices);

  const session = await sourceServices.sessionService.createSession({
        id: "00000000-0000-4000-a000-000000000404",
        event: "3x3x3",
        modality: "standard",
        name: "Roundtrip",
  });
  await sourceServices.solveService.addSolve({
    sessionId: session.id,
    event: "3x3x3",
    modality: "standard",
    timeMs: 12_345,
    scramble: "R U R' U'",
    penalty: "+2",
  });
  await sourceServices.settingsService.setConfig({ hideTime: true });
  await sourceServices.settingsService.setAveragePrefs({ Ao5: "best" });

  const { content: original } = await exportService.export();

  const targetServices = await createTestServices();
  const targetImport = createImportService(targetServices);
  await targetImport.import(original, { importSettings: true });

  const targetExport = createExportService(targetServices);
  const { content: reexported } = await targetExport.export();

  const a = JSON.parse(original);
  const b = JSON.parse(reexported);

  assert.deepEqual(a.sessions.map((s) => ({ event: s.event, modality: s.modality, name: s.name })),
    b.sessions.map((s) => ({ event: s.event, modality: s.modality, name: s.name })));
  assert.deepEqual(a.solves.map((s) => ({
    id: s.id,
    event: s.event, modality: s.modality, sessionName: s.sessionName,
    timeMs: s.timeMs, scramble: s.scramble, penalty: s.penalty,
  })), b.solves.map((s) => ({
    id: s.id,
    event: s.event, modality: s.modality, sessionName: s.sessionName,
    timeMs: s.timeMs, scramble: s.scramble, penalty: s.penalty,
  })));
  assert.deepEqual(a.settings, b.settings);
});

test("roundtrip con todos los eventos y modalidades validas", async () => {
  const sourceServices = await createTestServices();
  const exportService = createExportService(sourceServices);

  const sessions = [];
  let createdAtCounter = 1;

  for (const event of EVENTS) {
    for (const modality of EVENT_MODALITIES[event]) {
      const session = await sourceServices.sessionService.createSession({
        event,
        modality,
        name: `${event} ${modality}`,
      });
      sessions.push({
        event,
        modality,
        name: `${event} ${modality}`,
      });
      await sourceServices.solveService.addSolve({
        sessionId: session.id,
        event,
        modality,
        timeMs: createdAtCounter * 1_000,
        scramble: `scramble-${event}-${modality}`,
        penalty: createdAtCounter % 3 === 0 ? "DNF" : createdAtCounter % 2 === 0 ? "+2" : null,
      });
      createdAtCounter++;
    }
  }

  const { content } = await exportService.export();
  const parsed = JSON.parse(content);
  assert.equal(parsed.sessions.length, sessions.length);
  assert.equal(parsed.solves.length, sessions.length);

  const targetServices = await createTestServices();
  const targetImport = createImportService(targetServices);
  const result = await targetImport.import(content);
  assert.equal(result.sessionsImported, sessions.length);
  assert.equal(result.solvesImported, sessions.length);
});

test("importacion masiva no pierde datos", async () => {
  const services = await createTestServices();
  const importService = createImportService(services, { maxSessionsPerEvent: Infinity });

  const sessions = [];
  const solves = [];
  for (let i = 0; i < 50; i++) {
    sessions.push(sessionFactory(`Mass ${i}`));
    for (let j = 0; j < 5; j++) {
      solves.push(solveFactory(`Mass ${i}`, {
        id: `${i.toString(16).padStart(4, "0")}${j.toString(16).padStart(4, "0")}-0000-4000-a000-000000000000`,
        scramble: `scramble-${i}-${j}`,
        createdAt: 1_000_000 + i * 1000 + j,
        updatedAt: 1_000_000 + i * 1000 + j + 1,
      }));
    }
  }

  const payload = buildPayload(sessions, solves);
  const result = await importService.import(JSON.stringify(payload));
  assert.equal(result.sessionsImported, 50);
  assert.equal(result.solvesImported, 250);

  const importedSessions = await services.sessionService.listAll();
  assert.equal(importedSessions.length, 50);
  let totalSolves = 0;
  for (const s of importedSessions) {
    totalSolves += (await services.solveService.listForSession(s.id)).length;
  }
  assert.equal(totalSolves, 250);
});

test("exportar, modificar solve sin tocar updatedAt no sobrescribe existente", async () => {
  // Si updatedAt no cambia, el solve modificado se ignora (la version local es tan reciente).
  const services = await createTestServices();
  const exportService = createExportService(services);

  const session = await services.sessionService.createSession({
        id: "00000000-0000-4000-a000-000000000405",
        event: "3x3x3",
        modality: "standard",
        name: "NoOverwrite",
  });
  await services.solveService.addSolve({
    sessionId: session.id,
    event: "3x3x3",
    modality: "standard",
    timeMs: 10_000,
    scramble: "SAME",
    penalty: null,
  });

  const { content: first } = await exportService.export();
  const modified = JSON.parse(first);
  modified.solves[0].timeMs = 99_999;

  const result = await createImportService(services).import(JSON.stringify(modified));
  assert.equal(result.solvesImported, 0);
  assert.equal(result.solvesSkipped, 1);

  const solves = await services.solveService.listForSession(session.id);
  assert.equal(solves.length, 1);
  assert.equal(solves[0].timeMs, 10_000);
});

test("importaciones consecutivas desde distintos archivos suman solves sin duplicar", async () => {
  const services = await createTestServices();
  const importService = createImportService(services);

  const payload1 = buildPayload(
    [sessionFactory("S")],
    [solveFactory("S", { scramble: "A", createdAt: 1 })],
  );
  const payload2 = buildPayload(
    [sessionFactory("S")],
    [
      solveFactory("S", { scramble: "A", createdAt: 1 }),
      solveFactory("S", { id: "22222222-2222-4222-a222-222222222222", scramble: "B", createdAt: 2 }),
    ],
  );

  await importService.import(JSON.stringify(payload1));
  const result = await importService.import(JSON.stringify(payload2));
  assert.equal(result.solvesImported, 1);
  assert.equal(result.solvesSkipped, 1);

  const sessions = await services.sessionService.listAll();
  assert.equal((await services.solveService.listForSession(sessions[0].id)).length, 2);
});

test("importar archivo con sesiones y solves mezclados entre existentes y nuevos", async () => {
  const services = await createTestServices();
  const importService = createImportService(services);

  const existing = await services.sessionService.createSession({
        id: "00000000-0000-4000-a000-000000000406",
        event: "3x3x3",
        modality: "standard",
        name: "Existing",
  });
  // Creamos un solve con UUID conocido para simular una previa importacion.
  const existingSolve = await services.solveService.addSolve({
    sessionId: existing.id,
    event: "3x3x3",
    modality: "standard",
    timeMs: 1_000,
    scramble: "OLD",
    penalty: null,
  });

  const payload = buildPayload(
    [sessionFactory("Existing"), sessionFactory("New")],
    [
      solveFactory("Existing", { id: existingSolve.id, scramble: "OLD", createdAt: existingSolve.createdAt, updatedAt: existingSolve.updatedAt }),
      solveFactory("Existing", { id: "22222222-2222-4222-a222-222222222222", scramble: "NEW", createdAt: 200, updatedAt: 201 }),
      solveFactory("New", { id: "33333333-3333-4333-b333-333333333333", scramble: "N1", createdAt: 300, updatedAt: 301 }),
    ],
  );

  const result = await importService.import(JSON.stringify(payload));
  assert.equal(result.sessionsImported, 1);
  assert.equal(result.sessionsReused, 1);
  assert.equal(result.solvesImported, 2);
  assert.equal(result.solvesSkipped, 1);

  const sessions = (await services.sessionService.listAll()).filter(
    (s) => s.event === "3x3x3" && s.modality === "standard",
  );
  assert.equal(sessions.length, 2);
});

test("importar archivo con sesion omitida por limite descarta sus solves silenciosamente", async () => {
  const services = await createTestServices();
  const importService = createImportService(services);

  for (let i = 0; i < 10; i++) {
    await services.sessionService.createSession({
      event: "3x3x3",
      modality: "standard",
      name: `Fill ${i}`,
    });
  }

  const payload = buildPayload(
    [sessionFactory("Rejected")],
    [solveFactory("Rejected", { id: "99999999-9999-4999-a999-999999999999" })],
  );

  const result = await importService.import(JSON.stringify(payload));
  assert.equal(result.sessionsDiscarded, 1);
  assert.equal(result.solvesImported, 0);
  assert.equal(result.solvesSkipped, 0);
  assert.equal(result.solvesDiscardedBySessionLimit, 1);
  assert.equal(result.warnings.length, 1);
});

test("exportar e importar settings mantiene propiedades no incluidas", async () => {
  const sourceServices = await createTestServices();
  const exportService = createExportService(sourceServices);

  await sourceServices.settingsService.setConfig({ hideTime: true, inspection: false });
  await sourceServices.settingsService.setAveragePrefs({ Ao5: "best" });

  const { content } = await exportService.export();

  const targetServices = await createTestServices();
  await targetServices.settingsService.setConfig({ manualInput: true });
  await targetServices.settingsService.setAveragePrefs({ Ao12: "current" });

  const importService = createImportService(targetServices);
  await importService.import(content, { importSettings: true });

  const config = await targetServices.settingsService.getConfig();
  const prefs = await targetServices.settingsService.getAveragePrefs();
  assert.equal(config.hideTime, true);
  assert.equal(config.inspection, false);
  assert.equal(config.manualInput, true);
  assert.equal(prefs.Ao5, "best");
  assert.equal(prefs.Ao12, "current");
});

test("importar archivo con BOM al inicio falla por JSON invalido", async () => {
  const services = await createTestServices();
  const importService = createImportService(services);

  const payload = buildPayload([sessionFactory("BOM")], [solveFactory("BOM")]);
  const jsonWithBom = "\uFEFF" + JSON.stringify(payload);

  await assert.rejects(
    () => importService.import(jsonWithBom),
    /Invalid JSON file/,
  );
});

test("payload minificado y pretty printed producen el mismo estado final", async () => {
  const services = await createTestServices();
  const importService = createImportService(services);

  const payload = buildPayload([sessionFactory("Fmt")], [solveFactory("Fmt")]);
  const minified = JSON.stringify(payload);
  const pretty = JSON.stringify(payload, null, 2);

  // La primera importacion crea; la segunda reutiliza. Los contadores difieren,
  // pero el estado final debe ser identico.
  await importService.import(minified);
  await importService.import(pretty);

  const sessions = await services.sessionService.listAll();
  assert.equal(sessions.length, 1);
  assert.equal((await services.solveService.listForSession(sessions[0].id)).length, 1);
});
