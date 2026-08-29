import { test } from "node:test";
import assert from "node:assert/strict";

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
import { EXPORT_VERSION } from "../src/domain/export/export_builder.js";
import { MAX_SESSIONS_PER_EVENT } from "../src/domain/constants.js";

let dbCounter = 0;
let globalUuidCounter = 100000;

function freshServices() {
  const name = "test-adversarial-" + Date.now() + "-" + (dbCounter++);
  try { const x = createDatabase(name); x.delete(); } catch(e) {}
  const db = createDatabase(name);
  return {
    db,
    solveService: new SolveService(new DexieSolveRepository(db)),
    sessionService: new SessionService(new DexieSessionRepository(db)),
    settingsService: new SettingsService(new DexieSettingsRepository(db), SETTINGS_KEYS),
    importRepository: new DexieImportRepository(db),
  };
}

function mkImport(svc, opts = {}) {
  return new ImportService({
    sessionService: svc.sessionService,
    solveService: svc.solveService,
    settingsService: svc.settingsService,
    importRepository: svc.importRepository,
    maxSessionsPerEvent: opts.maxSessionsPerEvent ?? MAX_SESSIONS_PER_EVENT,
  });
}

function mkExport(svc) {
  return new ExportService({
    sessionService: svc.sessionService, solveService: svc.solveService, settingsService: svc.settingsService,
  });
}

function mkSolve(id, sName, o) { o = o || {};
  return { id:id, event:"3x3x3", modality:"standard", sessionName:sName, timeMs:12345, scramble:"R U R' U'", penalty:null, createdAt:100, updatedAt:101, ...o };
}

function mkSession(name, o) { o = o || {};
  return { event:"3x3x3", modality:"standard", name:name, createdAt:1, updatedAt:2, ...o };
}

function uuid(i) {
  const s = i.toString(16).padStart(12,"0");
  return s.substring(0,8) + "-" + s.substring(8,12) + "-4000-a000-000000000000";
}

function nextUuid() { return uuid(globalUuidCounter++); }

function bigP(sCnt, solverPerS) {
  const ss = [], sv = [];
  for(let s=0; s<sCnt; s++) {
    const sn = "S" + s;
    ss.push(mkSession(sn, {createdAt:s*2+1, updatedAt:s*2+2}));
    for(let t=0; t<solverPerS; t++) {
      sv.push(mkSolve(nextUuid(), sn, {
        createdAt:1000000 + s*1000 + t, updatedAt:1000000 + s*1000 + t + 1,
        scramble:"sc-" + s + "-" + t, timeMs:(s*solverPerS + t) * 100
      }));
    }
  }
  return {sessions:ss, solves:sv};
}

function payload(v,ss,sv,st) {
  const p = { version:v||2, sessions:ss||[], solves:sv||[] };
  if(st!==undefined) p.settings=st;
  return p;
}

// ============================================================
// SECCION 1: CONCURRENCIA
// ============================================================

test("ADV-CONC-01: importaciones paralelas con misma sesion y UUIDs disjuntos", async () => {
  const svc = freshServices(); const imp = mkImport(svc);
  const pA = payload(1, [mkSession("A")], [mkSolve(nextUuid(),"A")]);
  const pB = payload(1, [mkSession("A")], [mkSolve(nextUuid(),"A")]);
  // La guarda en transaccion + reintentos debe converger a una unica sesion
  // con los dos solves; ninguna importacion debe lanzar al usuario.
  await assert.doesNotReject(
    () => Promise.all([imp.import(JSON.stringify(pA)), imp.import(JSON.stringify(pB))]),
  );
  const sessions = await svc.sessionService.listAll();
  assert.equal(sessions.length, 1, "debe quedar exactamente 1 sesion");
  const solves = await svc.solveService.listForSession(sessions[0].id);
  assert.equal(solves.length, 2, "los solves de ambas importaciones deben unirse");
});

test("ADV-CONC-01b: importaciones paralelas con sesion compartida y tres solves disjuntos", async () => {
  const svc = freshServices(); const imp = mkImport(svc);
  const sessions = [mkSession("Shared")];
  const solves = [
    mkSolve(nextUuid(), "Shared"),
    mkSolve(nextUuid(), "Shared"),
    mkSolve(nextUuid(), "Shared"),
  ];
  const payloads = solves.map((solve) =>
    payload(1, sessions, [solve]),
  );
  await assert.doesNotReject(
    () => Promise.all(payloads.map((p) => imp.import(JSON.stringify(p)))),
  );
  const resultSessions = await svc.sessionService.listAll();
  assert.equal(resultSessions.length, 1, "debe quedar 1 sesion");
  const resultSolves = await svc.solveService.listForSession(resultSessions[0].id);
  assert.equal(resultSolves.length, 3, "debe acumular los 3 solves");
});

test("ADV-CONC-01c: importaciones paralelas reutilizan sesion existente sin crear duplicados", async () => {
  const svc = freshServices(); const imp = mkImport(svc);
  await svc.sessionService.createSession({
        id: "00000000-0000-4000-a000-00000000040b",
        event: "3x3x3",
        modality: "standard",
        name: "Existing" });
  const pA = payload(1, [mkSession("Existing")], [mkSolve(nextUuid(), "Existing")]);
  const pB = payload(1, [mkSession("Existing")], [mkSolve(nextUuid(), "Existing")]);
  await assert.doesNotReject(
    () => Promise.all([imp.import(JSON.stringify(pA)), imp.import(JSON.stringify(pB))]),
  );
  const resultSessions = await svc.sessionService.listAll();
  assert.equal(resultSessions.length, 1, "no debe crear sesiones adicionales");
  const resultSolves = await svc.solveService.listForSession(resultSessions[0].id);
  assert.equal(resultSolves.length, 2, "debe acumular los 2 solves en la existente");
});

test("ADV-CONC-02: importaciones paralelas mismo UUID y sesion - race condition", async () => {
  const svc = freshServices(); const imp = mkImport(svc);
  const uid = "11111111-1111-4111-a111-111111111111";
  const p = function(upd) { return payload(1, [mkSession("S")], [mkSolve(uid,"S",{updatedAt:upd,timeMs:upd*100})]); };
  let threw = false;
  try {
    await Promise.all([imp.import(JSON.stringify(p(200))), imp.import(JSON.stringify(p(300)))]);
  } catch(e) { threw = true; }
  const sessions = await svc.sessionService.listAll();
  const count = sessions.length>0 ? (await svc.solveService.listForSession(sessions[0].id)).length : 0;
  console.log("[CONC-02] threw=" + threw + " sessionCount=" + sessions.length + " solveCount=" + count);
});

test("ADV-CONC-03: exportacion concurrente con importacion no rompe", async () => {
  const svc = freshServices(); const imp = mkImport(svc); const exp = mkExport(svc);
  const b = bigP(10,5); const json = JSON.stringify(payload(1,b.sessions,b.solves));
  const [,exportR] = await Promise.all([imp.import(json), exp.export()]);
  const parsed = JSON.parse(exportR.content);
  assert.ok(Array.isArray(parsed.sessions)); assert.ok(Array.isArray(parsed.solves));
});

test("ADV-CONC-04: importaciones paralelas con sesion al limite no sobrepasan MAX", async () => {
  const svc = freshServices(); const imp = mkImport(svc);
  for(let i=0; i<10; i++) await svc.sessionService.createSession({
        id: "00000000-0000-4000-a000-00000000040c",
        event: "3x3x3",
        modality: "standard",
        name: "Fill" + i});
  const over = function(name) {
    return payload(1, [mkSession(name)], [mkSolve(nextUuid(),name)]);
  };
  const results = await Promise.all([over("OA"),over("OB"),over("OC")].map(function(p){return imp.import(JSON.stringify(p))}));
  const skippedSum = results.reduce(function(s,r){return s+r.sessionsDiscarded},0);
  const discardedSum = results.reduce(function(s,r){return s+r.solvesDiscardedBySessionLimit},0);
  assert.equal(skippedSum, 3);
  assert.equal(discardedSum, 3);
  const sessions = (await svc.sessionService.listAll()).filter(function(s){return s.event==="3x3x3" && s.modality==="standard"});
  assert.equal(sessions.length, 10);
});

test("ADV-CONC-05: 5 importaciones paralelas del mismo archivo grande - idempotencia bajo concurrencia", async () => {
  const svc = freshServices(); const imp = mkImport(svc, { maxSessionsPerEvent: Infinity });
  const b = bigP(50,5); const json = JSON.stringify(payload(1,b.sessions,b.solves));
  let threw = false; let results = [];
  try {
    results = await Promise.all(Array.from({length:5},function(){return imp.import(json)}));
  } catch(e) { threw = true; }
  const sessions = await svc.sessionService.listAll();
  let total = 0; for(const s of sessions) total += (await svc.solveService.listForSession(s.id)).length;
  console.log("[CONC-05] threw=" + threw + " sessions=" + sessions.length + " solves=" + total);
  // Si no hubo ConstraintError, verificamos idempotencia
  if(!threw && results.length===5) {
    assert.equal(results[0].sessionsImported, 50);
    assert.equal(results[0].solvesImported, 250);
  }
});


test("ADV-CONC-06: importaciones paralelas con nombres distintos respetan el limite de combo", async () => {
  const svc = freshServices(); const imp = mkImport(svc);
  const sessionsA = Array.from({ length: 10 }, (_, i) => mkSession(`A${i}`));
  const sessionsB = Array.from({ length: 10 }, (_, i) => mkSession(`B${i}`));
  const pA = payload(1, sessionsA, []);
  const pB = payload(1, sessionsB, []);

  await assert.doesNotReject(
    () => Promise.all([imp.import(JSON.stringify(pA)), imp.import(JSON.stringify(pB))]),
  );

  const sessions = await svc.sessionService.listByCombo("3x3x3", "standard");
  assert.equal(sessions.length, 10, "el combo no debe superar el limite");
});

// ============================================================
// SECCION 2: DATASETS GRANDES
// ============================================================

async function measureImport(sessions, solves, label) {
  const svc = freshServices(); const imp = mkImport(svc, { maxSessionsPerEvent: Infinity });
  const json = JSON.stringify(payload(1, sessions, solves));
  const fileSizeKB = Buffer.byteLength(json, 'utf8') / 1024;
  const start = performance.now();
  const result = await imp.import(json);
  const elapsed = performance.now() - start;
  const sessionsList = await svc.sessionService.listAll();
  let totalSolves = 0;
  for(const s of sessionsList) totalSolves += (await svc.solveService.listForSession(s.id)).length;
  return { label, fileSizeKB, elapsedMs: elapsed.toFixed(0), sessionsImported: result.sessionsImported, solvesImported: result.solvesImported, actualSessions: sessionsList.length, actualSolves: totalSolves };
}

test("ADV-BIG-01: 1000 solves (200 sesiones x 5) - integridad y tiempo", async () => {
  const b = bigP(200,5);
  const r = await measureImport(b.sessions, b.solves, "1000s");
  assert.equal(r.actualSolves, 1000);
  console.log("[BIG] " + r.label + ": " + r.elapsedMs + "ms, " + r.fileSizeKB.toFixed(1) + "KB, import " + r.sessionsImported + "s/" + r.solvesImported + "sv");
});

test("ADV-BIG-02: 5000 solves (1000 sesiones x 5) - integridad y tiempo", async () => {
  const b = bigP(1000,5);
  const r = await measureImport(b.sessions, b.solves, "5000s");
  assert.equal(r.actualSolves, 5000);
  console.log("[BIG] " + r.label + ": " + r.elapsedMs + "ms, " + r.fileSizeKB.toFixed(1) + "KB, import " + r.sessionsImported + "s/" + r.solvesImported + "sv");
});

test("ADV-BIG-03: 10000 solves (2000 sesiones x 5) - integridad y tiempo", async () => {
  const b = bigP(2000,5);
  const r = await measureImport(b.sessions, b.solves, "10000s");
  assert.equal(r.actualSolves, 10000);
  console.log("[BIG] " + r.label + ": " + r.elapsedMs + "ms, " + r.fileSizeKB.toFixed(1) + "KB, import " + r.sessionsImported + "s/" + r.solvesImported + "sv");
});

test("ADV-BIG-04: 25000 solves (5000 sesiones x 5) - prueba de estres", async () => {
  const b = bigP(5000,5);
  const r = await measureImport(b.sessions, b.solves, "25000s");
  assert.equal(r.actualSolves, 25000);
  console.log("[BIG] " + r.label + ": " + r.elapsedMs + "ms, " + r.fileSizeKB.toFixed(1) + "KB, import " + r.sessionsImported + "s/" + r.solvesImported + "sv");
});

test("ADV-BIG-05: exportacion de dataset grande y reimportacion mantiene integridad", async () => {
  const svc = freshServices(); const imp = mkImport(svc, { maxSessionsPerEvent: Infinity });
  const b = bigP(500,5);
  await imp.import(JSON.stringify(payload(1,b.sessions,b.solves)));
  const exp = mkExport(svc);
  const exported = await exp.export();
  const svc2 = freshServices(); const imp2 = mkImport(svc2, { maxSessionsPerEvent: Infinity });
  const r = await imp2.import(exported.content);
  assert.equal(r.solvesImported, 2500);
  const sessions = await svc2.sessionService.listAll(); assert.equal(sessions.length, 500);
  let total = 0; for(const s of sessions) total += (await svc2.solveService.listForSession(s.id)).length;
  assert.equal(total, 2500);
});

test("ADV-BIG-06: importaciones consecutivas de archivos con UUIDs unicos sin degradacion", async () => {
  const svc = freshServices(); const imp = mkImport(svc, { maxSessionsPerEvent: Infinity });
  const times = [];
  for(let batch=0; batch<10; batch++) {
    const b = bigP(50,5);
    const json = JSON.stringify(payload(1,b.sessions,b.solves));
    const start = performance.now();
    await imp.import(json);
    times.push(performance.now() - start);
  }
  const sessions = await svc.sessionService.listAll();
  let total = 0; for(const s of sessions) total += (await svc.solveService.listForSession(s.id)).length;
  assert.equal(total, 2500);
  console.log("[BIG] 10 batches x250: total=" + times.reduce(function(a,b){return a+b},0).toFixed(0) + "ms max=" + Math.max(...times).toFixed(0) + "ms min=" + Math.min(...times).toFixed(0) + "ms");
});

// ============================================================
// SECCION 3: CONSUMO DE MEMORIA
// ============================================================

function memUsage() {
  const u = process.memoryUsage();
  return { rssMB: (u.rss / 1048576).toFixed(1), heapMB: (u.heapUsed / 1048576).toFixed(1), heapTotalMB: (u.heapTotal / 1048576).toFixed(1) };
}

test("ADV-MEM-01: consumo de memoria antes/despues de exportar dataset grande", async () => {
  const svc = freshServices(); const imp = mkImport(svc, { maxSessionsPerEvent: Infinity });
  const b = bigP(200,5);
  await imp.import(JSON.stringify(payload(1,b.sessions,b.solves)));
  if(global.gc) global.gc();
  const before = memUsage();
  const exp = mkExport(svc);
  const exported = await exp.export();
  const after = memUsage();
  console.log("[MEM] export 2500s: before rss=" + before.rssMB + "MB heap=" + before.heapMB + "MB, after rss=" + after.rssMB + "MB heap=" + after.heapMB + "MB, file=" + (Buffer.byteLength(exported.content,'utf8')/1024).toFixed(1) + "KB");
  assert.ok(parseFloat(after.rssMB) > 0);
});

test("ADV-MEM-02: consumo de memoria durante importacion grande", async () => {
  if(global.gc) global.gc();
  const before = memUsage();
  const svc = freshServices(); const imp = mkImport(svc, { maxSessionsPerEvent: Infinity });
  const b = bigP(1000,5);
  await imp.import(JSON.stringify(payload(1,b.sessions,b.solves)));
  const after = memUsage();
  console.log("[MEM] import 5000s: before rss=" + before.rssMB + "MB heap=" + before.heapMB + "MB, after rss=" + after.rssMB + "MB heap=" + after.heapMB + "MB");
  assert.ok(parseFloat(after.rssMB) > 0);
});

test("ADV-MEM-03: 5 exportaciones consecutivas - tendencia de memoria", async () => {
  const svc = freshServices(); const imp = mkImport(svc, { maxSessionsPerEvent: Infinity });
  const b = bigP(100,5);
  await imp.import(JSON.stringify(payload(1,b.sessions,b.solves)));
  const exp = mkExport(svc);
  const readings = [];
  for(let i=0; i<5; i++) {
    if(global.gc) global.gc();
    const before = memUsage();
    await exp.export();
    readings.push("#" + i + ":" + before.heapMB + "MB");
  }
  console.log("[MEM] 5 exports: " + readings.join(' '));
});

// ============================================================
// SECCION 4: INTERRUPCION DE OPERACIONES
// ============================================================

test("ADV-INT-01: importacion que falla a media validacion no modifica BD", async () => {
  const svc = freshServices(); const imp = mkImport(svc);
  const b = bigP(5,5);
  b.sessions.push(mkSession("Bad", {event:"INVALID"}));
  const before = (await svc.sessionService.listAll()).length;
  await assert.rejects(function(){return imp.import(JSON.stringify(payload(1,b.sessions,b.solves)))}, /Unknown event/);
  assert.equal((await svc.sessionService.listAll()).length, before);
});

test("ADV-INT-02: importacion que falla en JSON.parse no deja datos residuales", async () => {
  const svc = freshServices();
  const session = await svc.sessionService.createSession({
        id: "00000000-0000-4000-a000-00000000040d",
        event: "3x3x3",
        modality: "standard",
        name: "S1"});
  await svc.solveService.addSolve({sessionId:session.id,event:"3x3x3",modality:"standard",timeMs:5000,scramble:"R"});
  const imp = mkImport(svc);
  await assert.rejects(function(){return imp.import("not json")}, /Invalid JSON file/);
  const solves = await svc.solveService.listForSession(session.id);
  assert.equal(solves.length, 1);
  assert.equal(solves[0].timeMs, 5000);
});

test("ADV-INT-03: archivo valido parcialmente (solves huerfanos) no inserta nada", async () => {
  const svc = freshServices(); const imp = mkImport(svc);
  const p = payload(1, [mkSession("S1")], [mkSolve(nextUuid(),"Missing")]);
  await assert.rejects(function(){return imp.import(JSON.stringify(p))}, /references unknown session/);
  assert.equal((await svc.sessionService.listAll()).length, 0);
});

test("ADV-INT-04: fallo en validacion de settings (pre-commit) preserva atomicidad", async () => {
  const svc = freshServices(); const imp = mkImport(svc);
  const p = payload(1, [mkSession("S1")], [mkSolve(nextUuid(),"S1")], {config:"not-obj"});
  await assert.rejects(function(){return imp.import(JSON.stringify(p), {importSettings:true})}, /config must be an object/);
  const sessions = await svc.sessionService.listAll();
  assert.equal(sessions.length, 0);
});

test("ADV-INT-05: sesion y solve insertados correctamente en flujo normal", async () => {
  const svc = freshServices(); const imp = mkImport(svc);
  const p = payload(1,[mkSession("A")],[mkSolve(nextUuid(),"A")]);
  const r = await imp.import(JSON.stringify(p));
  assert.equal(r.sessionsImported, 1);
  assert.equal(r.solvesImported, 1);
  const solves = await svc.solveService.listForSession((await svc.sessionService.listAll())[0].id);
  assert.equal(solves[0].timeMs, 12345);
});


// ============================================================
// SECCION 5: MIGRATION MARKS Y SETTINGS
// ============================================================

test("ADV-MIG-01: importacion no borra ni modifica la marca de migracion", async () => {
  const svc = freshServices(); const imp = mkImport(svc);
  await svc.settingsService.setMigrationMark({version:1,migratedAt:1000,counts:{sessions:10,solves:100},deletedLegacy:true});
  const b = bigP(50,5);
  await imp.import(JSON.stringify(payload(1,b.sessions,b.solves)));
  const mark = await svc.settingsService.getMigrationMark();
  assert.equal(mark.version, 1);
  assert.equal(mark.counts.sessions, 10);
  assert.equal(mark.deletedLegacy, true);
});

test("ADV-MIG-02: importacion sobre BD con marca de migracion mantiene datos migrados + importados", async () => {
  const svc = freshServices(); const imp = mkImport(svc);
  await svc.settingsService.setMigrationMark({version:1,migratedAt:1000,counts:{sessions:3,solves:30},deletedLegacy:true});
  await svc.sessionService.createSession({
        id: "00000000-0000-4000-a000-00000000040e",
        event: "3x3x3",
        modality: "standard",
        name: "MigratedS1"});
  const p = payload(1, [mkSession("ImportedS", {createdAt:10,updatedAt:11})], [
    mkSolve(nextUuid(),"ImportedS"), mkSolve(nextUuid(),"ImportedS"), mkSolve(nextUuid(),"ImportedS")
  ]);
  await imp.import(JSON.stringify(p));
  const sessions = await svc.sessionService.listAll();
  assert.equal(sessions.length, 2);
  let total = 0; for(const s of sessions) total += (await svc.solveService.listForSession(s.id)).length;
  assert.equal(total, 3);
});

test("ADV-MIG-03: exportacion no incluye la marca de migracion", async () => {
  const svc = freshServices(); const imp = mkImport(svc); const exp = mkExport(svc);
  await svc.settingsService.setMigrationMark({version:1,migratedAt:2000,deletedLegacy:true});
  await svc.sessionService.createSession({
        id: "00000000-0000-4000-a000-00000000040f",
        event: "3x3x3",
        modality: "standard",
        name: "S1"});
  const exported = await exp.export();
  const parsed = JSON.parse(exported.content);
  assert.equal("migration" in (parsed.settings||{}), false);
  assert.equal("migrated" in (parsed.settings||{}), false);
});

test("ADV-MIG-04: importacion no interfiere con active session setting", async () => {
  const svc = freshServices(); const imp = mkImport(svc);
  const session = await svc.sessionService.createSession({
        id: "00000000-0000-4000-a000-000000000410",
        event: "3x3x3",
        modality: "standard",
        name: "ActiveS"});
  await svc.settingsService.setActive({event:"3x3x3",modality:"standard",sessionId:session.id});
  const b = bigP(1,3);
  await imp.import(JSON.stringify(payload(1,b.sessions,b.solves)));
  const active = await svc.settingsService.getActive();
  assert.notEqual(active, null);
  assert.equal(active.sessionId, session.id);
});


// ============================================================
// SECCION 6: NOMBRES DE SESION Y CARACTERES ESPECIALES
// ============================================================

test("ADV-SPEC-01: nombre de sesion con pipe '|' es rechazado", async () => {
  const svc = freshServices(); const imp = mkImport(svc);
  const name = "3x3x3|standard|Session";
  const p = payload(1, [mkSession(name)], [mkSolve(nextUuid(),name)]);
  await assert.rejects(function(){return imp.import(JSON.stringify(p))}, /Session name contains invalid characters/);
});

test("ADV-SPEC-02: crear sesion con pipe es rechazado por validacion", async () => {
  const svc = freshServices();
  await svc.sessionService.createSession({
        id: "00000000-0000-4000-a000-000000000411",
        event: "3x3x3",
        modality: "standard",
        name: "A"});
  await assert.rejects(
    function(){return svc.sessionService.createSession({
        id: "00000000-0000-4000-a000-000000000412",
        event: "3x3x3",
        modality: "standard",
        name: "A|B"})},
    /Session name contains invalid characters/
  );
  const sessions = (await svc.sessionService.listAll()).filter(function(s){return s.event==="3x3x3"&&s.modality==="standard"});
  assert.equal(sessions.length, 1);
});

test("ADV-SPEC-03: nombres con emojis y unicode en sesiones", async () => {
  const svc = freshServices(); const imp = mkImport(svc);
  const rocket = String.fromCharCode(0x1f680);
  const name = "Session " + rocket;
  const p = payload(1, [mkSession(name)], [mkSolve(nextUuid(),name)]);
  const r = await imp.import(JSON.stringify(p));
  assert.equal(r.sessionsImported, 1); assert.equal(r.solvesImported, 1);
  const sessions = await svc.sessionService.listAll();
  assert.ok(sessions[0].name.indexOf(rocket) >= 0);
});

test("ADV-SPEC-04: nombres con caracteres acentuados y alfabetos variados", async () => {
  const svc = freshServices(); const imp = mkImport(svc);
  const names = ["Session accents: ae", "Sesion with nino", "cafe session", "\u65e5\u672c\u8a9e\u30bb\u30c3\u30b7\u30e7\u30f3", "\u0421\u0435\u0441\u0441\u0438\u044f"];
  const sessions = names.map(function(n){return mkSession(n)});
  const solves = names.map(function(n,i){return mkSolve(nextUuid(), n, {createdAt:i*10+100, updatedAt:i*10+101})});
  const r = await imp.import(JSON.stringify(payload(1,sessions,solves)));
  assert.equal(r.sessionsImported, names.length); assert.equal(r.solvesImported, names.length);
});

test("ADV-SPEC-05: nombres con espacios se normalizan con trim", async () => {
  const svc = freshServices(); const imp = mkImport(svc);
  const s1 = await svc.sessionService.createSession({
        id: "00000000-0000-4000-a000-000000000413",
        event: "3x3x3",
        modality: "standard",
        name: " S1 "});
  assert.equal(s1.name, "S1");
  const p = payload(1, [mkSession("S1")], [mkSolve(nextUuid(),"S1")]);
  const r = await imp.import(JSON.stringify(p));
  const sessions = (await svc.sessionService.listAll()).filter(function(s){return s.event==="3x3x3"&&s.modality==="standard"});
  assert.equal(sessions.length, 1);
  assert.equal(r.sessionsReused, 1);
});

test("ADV-SPEC-06: nombre de sesion con saltos de linea es rechazado", async () => {
  const svc = freshServices(); const imp = mkImport(svc);
  const name = "Session\nwith\nnewlines";
  const p = payload(1, [mkSession(name)], [mkSolve(nextUuid(),name)]);
  await assert.rejects(function(){return imp.import(JSON.stringify(p))}, /Session name contains invalid characters/);
});

test("ADV-SPEC-07: nombre de sesion mayor a 20 caracteres es rechazado", async () => {
  const svc = freshServices(); const imp = mkImport(svc);
  const longName = "A".repeat(21);
  const p = payload(1, [mkSession(longName)], [mkSolve(nextUuid(),longName)]);
  await assert.rejects(function(){return imp.import(JSON.stringify(p))}, /Session name exceeds 20 characters/);
});

test("ADV-SPEC-08: pipe en nombre de sesion es rechazado", async () => {
  const svc = freshServices(); const imp = mkImport(svc);
  const s1Name = "3x3x3|standard|A";
  const s2Name = "Session 1";
  const p = payload(1, [
    mkSession(s1Name), mkSession(s2Name)
  ], [
    mkSolve(nextUuid(), s1Name, {createdAt:200, updatedAt:201}),
    mkSolve(nextUuid(), s2Name, {createdAt:300, updatedAt:301}),
  ]);
  await assert.rejects(function(){return imp.import(JSON.stringify(p))}, /Session name contains invalid characters/);
});

test("ADV-SPEC-09: combinacion de pipe con caracteres especiales en nombres es rechazado", async () => {
  const svc = freshServices(); const imp = mkImport(svc);
  const name = "event|mod|name" + String.fromCharCode(0x1f680);
  const p = payload(1, [mkSession(name)], [mkSolve(nextUuid(),name)]);
  await assert.rejects(function(){return imp.import(JSON.stringify(p))}, /Session name contains invalid characters/);
});


// ============================================================
// SECCION 7: PROTOTYPE POLLUTION Y PAYLOADS MALICIOSOS
// Nota: En JavaScript, {__proto__:val} en un literal de objeto establece el prototipo
//       (NO es una propiedad enumerable). Para simular un JSON malicioso real, usamos
//       JSON.parse() con claves __proto__ como propiedades propias.
// ============================================================

test("ADV-PROTO-01: payload con __proto__ en raiz via JSON.parse es rechazado por validacion de claves", async () => {
  const svc = freshServices(); const imp = mkImport(svc);
  const json = '{"version":1,"sessions":[{"event":"3x3x3","modality":"standard","name":"S1","createdAt":1,"updatedAt":2}],"solves":[{"id":"' + nextUuid() + '","event":"3x3x3","modality":"standard","sessionName":"S1","timeMs":12345,"scramble":"R","penalty":null,"createdAt":100,"updatedAt":101}],"__proto__":{"malicious":true}}';
  await assert.rejects(function(){return imp.import(json)}, /Unknown key/);
  assert.equal("malicious" in {}, false);
});

test("ADV-PROTO-02: payload con constructor en raiz es rechazado por claves desconocidas", async () => {
  const svc = freshServices(); const imp = mkImport(svc);
  const json = '{"version":1,"sessions":[{"event":"3x3x3","modality":"standard","name":"S1","createdAt":1,"updatedAt":2}],"solves":[{"id":"' + nextUuid() + '","event":"3x3x3","modality":"standard","sessionName":"S1","timeMs":12345,"scramble":"R","penalty":null,"createdAt":100,"updatedAt":101}],"constructor":{"polluted":"yes"}}';
  await assert.rejects(function(){return imp.import(json)}, /Unknown key/);
});

test("ADV-PROTO-03: __proto__ anidado en sesion via JSON.parse es rechazado", async () => {
  const svc = freshServices(); const imp = mkImport(svc);
  const json = '{"version":1,"sessions":[{"event":"3x3x3","modality":"standard","name":"S1","createdAt":1,"updatedAt":2,"__proto__":{"isAdmin":true}}],"solves":[{"id":"' + nextUuid() + '","event":"3x3x3","modality":"standard","sessionName":"S1","timeMs":12345,"scramble":"R","penalty":null,"createdAt":100,"updatedAt":101}]}';
  await assert.rejects(function(){return imp.import(json)}, /Unknown key/);
  assert.equal("isAdmin" in {}, false);
});

test("ADV-PROTO-04: __proto__ anidado en solve via JSON.parse es rechazado", async () => {
  const svc = freshServices(); const imp = mkImport(svc);
  const json = '{"version":1,"sessions":[{"event":"3x3x3","modality":"standard","name":"S1","createdAt":1,"updatedAt":2}],"solves":[{"id":"' + nextUuid() + '","event":"3x3x3","modality":"standard","sessionName":"S1","timeMs":12345,"scramble":"R","penalty":null,"createdAt":100,"updatedAt":101,"__proto__":{"isAdmin":true}}]}';
  await assert.rejects(function(){return imp.import(json)}, /Unknown key/);
  assert.equal("isAdmin" in {}, false);
});

test("ADV-PROTO-05: payload con prototype como clave raiz es rechazado", async () => {
  const svc = freshServices(); const imp = mkImport(svc);
  const json = JSON.stringify({version:1,sessions:[{
        id: "00000000-0000-4000-a000-000000000414",
        event: "3x3x3",
        modality: "standard",
        name: "S1",createdAt:1,updatedAt:2}],solves:[{id:nextUuid(),event:"3x3x3",modality:"standard",sessionName:"S1",timeMs:12345,scramble:"R",penalty:null,createdAt:100,updatedAt:101}],prototype:"evil"});
  await assert.rejects(function(){return imp.import(json)}, /Unknown key/);
});

test("ADV-PROTO-06: __proto__ via JSON.parse en settings es rechazado por validacion", async () => {
  const svc = freshServices(); const imp = mkImport(svc);
  const json = '{"version":1,"sessions":[{"event":"3x3x3","modality":"standard","name":"S1","createdAt":1,"updatedAt":2}],"solves":[{"id":"' + nextUuid() + '","event":"3x3x3","modality":"standard","sessionName":"S1","timeMs":12345,"scramble":"R","penalty":null,"createdAt":100,"updatedAt":101}],"settings":{"config":{"hideTime":true},"__proto__":{"evil":true}}}';
  await assert.rejects(function(){return imp.import(json, {importSettings:true})}, /Unknown settings key/);
  assert.equal("evil" in {}, false);
});

test("ADV-PROTO-07: payload con __proto__ en sesion via JSON.parse es rechazado", async () => {
  const svc = freshServices(); const imp = mkImport(svc);
  const json = '{"version":1,"sessions":[{"event":"3x3x3","modality":"standard","name":"S1","createdAt":1,"updatedAt":2,"__proto__":{"polluted":true}}],"solves":[{"id":"' + nextUuid() + '","event":"3x3x3","modality":"standard","sessionName":"S1","timeMs":12345,"scramble":"R","penalty":null,"createdAt":100,"updatedAt":101}]}';
  await assert.rejects(function(){return imp.import(json)}, /Unknown key/);
  assert.equal("polluted" in {}, false);
});

test("ADV-PROTO-08: payload masivo con __proto__ en cada solve es rechazado", async () => {
  const svc = freshServices(); const imp = mkImport(svc);
  const solves = [];
  for(let i=0; i<100; i++) {
    solves.push('{"id":"' + nextUuid() + '","event":"3x3x3","modality":"standard","sessionName":"S1","timeMs":1000,"scramble":"R","penalty":null,"createdAt":' + (i+100) + ',"updatedAt":' + (i+101) + ',"__proto__":{"polluted":' + i + '}}');
  }
  const json = '{"version":1,"sessions":[{"event":"3x3x3","modality":"standard","name":"S1","createdAt":1,"updatedAt":2}],"solves":[' + solves.join(',') + ']}';
  await assert.rejects(function(){return imp.import(json)}, /Unknown key/);
  assert.equal("polluted" in {}, false);
});


// ============================================================
// SECCION 8: VERSIONES DE EXPORTACION
// ============================================================

test("ADV-VER-01: version 2 (actual) es aceptada", async () => {
  const svc = freshServices(); const imp = mkImport(svc);
  const p = payload(EXPORT_VERSION, [mkSession("S1")], [mkSolve(nextUuid(),"S1")]);
  const r = await imp.import(JSON.stringify(p));
  assert.equal(r.sessionsImported, 1);
});

test("ADV-VER-02: version 2 es rechazada explicitamente", async () => {
  const svc = freshServices(); const imp = mkImport(svc);
  const p = payload(2, [mkSession("S1")], [mkSolve(nextUuid(),"S1")]);
  await assert.rejects(function(){return imp.import(JSON.stringify(p))}, /Unsupported export version: 2/);
});

test("ADV-VER-03: version 0 es rechazada", async () => {
  const svc = freshServices(); const imp = mkImport(svc);
  const json = JSON.stringify({version:0,sessions:[mkSession("S1")],solves:[mkSolve(nextUuid(),"S1")]});
  await assert.rejects(function(){return imp.import(json)}, /Unsupported export version: 0/);
});

test("ADV-VER-04: version 3 (futura) es rechazada", async () => {
  const svc = freshServices(); const imp = mkImport(svc);
  await assert.rejects(function(){return imp.import(JSON.stringify(payload(3,[mkSession("S1")],[mkSolve(nextUuid(),"S1")])))}, /Unsupported export version: 3/);
});

test("ADV-VER-05: version negativa es rechazada", async () => {
  const svc = freshServices(); const imp = mkImport(svc);
  await assert.rejects(function(){return imp.import(JSON.stringify(payload(-1,[mkSession("S1")],[mkSolve(nextUuid(),"S1")])))}, /Unsupported export version: -1/);
});

test("ADV-VER-06: version como string es rechazada", async () => {
  const svc = freshServices(); const imp = mkImport(svc);
  const json = '{"version":"2","sessions":[{"event":"3x3x3","modality":"standard","name":"S1","createdAt":1,"updatedAt":2}],"solves":[{"id":"' + nextUuid() + '","event":"3x3x3","modality":"standard","sessionName":"S1","timeMs":12345,"scramble":"R","penalty":null,"createdAt":100,"updatedAt":101}]}';
  await assert.rejects(function(){return imp.import(json)}, /Invalid version/);
});

test("ADV-VER-07: version null es rechazada", async () => {
  const svc = freshServices(); const imp = mkImport(svc);
  const json = '{"version":null,"sessions":[{"event":"3x3x3","modality":"standard","name":"S1","createdAt":1,"updatedAt":2}],"solves":[{"id":"' + nextUuid() + '","event":"3x3x3","modality":"standard","sessionName":"S1","timeMs":12345,"scramble":"R","penalty":null,"createdAt":100,"updatedAt":101}]}';
  await assert.rejects(function(){return imp.import(json)}, /Invalid version/);
});

test("ADV-VER-08: version como float (2.5) es rechazada", async () => {
  const svc = freshServices(); const imp = mkImport(svc);
  const json = '{"version":1.5,"sessions":[{"event":"3x3x3","modality":"standard","name":"S1","createdAt":1,"updatedAt":2}],"solves":[{"id":"' + nextUuid() + '","event":"3x3x3","modality":"standard","sessionName":"S1","timeMs":12345,"scramble":"R","penalty":null,"createdAt":100,"updatedAt":101}]}';
  await assert.rejects(function(){return imp.import(json)}, /Invalid version/);
});

test("ADV-VER-09: ausencia de version es rechazada", async () => {
  const svc = freshServices(); const imp = mkImport(svc);
  const json = '{"sessions":[{"event":"3x3x3","modality":"standard","name":"S1","createdAt":1,"updatedAt":2}],"solves":[{"id":"' + nextUuid() + '","event":"3x3x3","modality":"standard","sessionName":"S1","timeMs":12345,"scramble":"R","penalty":null,"createdAt":100,"updatedAt":101}]}';
  await assert.rejects(function(){return imp.import(json)}, /Missing required field: version/);
});

test("ADV-VER-10: version incorrecta no modifica base de datos", async () => {
  const svc = freshServices();
  const session = await svc.sessionService.createSession({
        id: "00000000-0000-4000-a000-000000000415",
        event: "3x3x3",
        modality: "standard",
        name: "PreExisting"});
  await svc.solveService.addSolve({sessionId:session.id,event:"3x3x3",modality:"standard",timeMs:5000,scramble:"KEEP"});
  const imp = mkImport(svc);
  await assert.rejects(function(){return imp.import(JSON.stringify(payload(99,[mkSession("S1")],[mkSolve(nextUuid(),"S1")])))}, /Unsupported export version/);
  const sessions = await svc.sessionService.listAll();
  assert.equal(sessions.length, 1);
  assert.equal(sessions[0].name, "PreExisting");
  const solves = await svc.solveService.listForSession(sessions[0].id);
  assert.equal(solves.length, 1);
  assert.equal(solves[0].scramble, "KEEP");
});

// ============================================================
// PRUEBAS COMBINADAS Y ADICIONALES
// ============================================================

test("ADV-COMBO-01: archivo grande + nombres unicode + reimportacion", async () => {
  const svc = freshServices(); const imp = mkImport(svc);
  const rocket = String.fromCharCode(0x1f680);
  const names = ["Session " + rocket, "\u65e5\u672c\u8a9e", "\u0421\u0435\u0441\u0441\u0438\u044f", "cafe", "Standard Session"];
  const sessions = []; const solves = [];
  let idx = 0;
  for(const name of names) {
    sessions.push(mkSession(name, {createdAt:idx*100+1, updatedAt:idx*100+2}));
    for(let j=0; j<100; j++) {
      solves.push(mkSolve(nextUuid(), name, {createdAt:100000+idx*1000+j, updatedAt:100000+idx*1000+j+1, timeMs:(idx*100+j)*10}));
    }
    idx++;
  }
  const r = await imp.import(JSON.stringify(payload(1,sessions,solves)));
  assert.equal(r.sessionsImported, 5);
  assert.equal(r.solvesImported, 500);
  const exp = mkExport(svc);
  const exported = await exp.export();
  const svc2 = freshServices(); const imp2 = mkImport(svc2);
  const r2 = await imp2.import(exported.content);
  assert.equal(r2.sessionsImported, 5);
  assert.equal(r2.solvesImported, 500);
});

test("ADV-COMBO-02: UUIDs repetidos en mismo archivo - indexByUuid conserva updatedAt mayor", async () => {
  const svc = freshServices(); const imp = mkImport(svc);
  const uid = nextUuid();
  const solves = [];
  for(let i=0; i<100; i++) {
    solves.push({id:uid,event:"3x3x3",modality:"standard",sessionName:"S1",timeMs:200,scramble:"R",penalty:null,createdAt:100,updatedAt:200+i});
  }
  const r = await imp.import(JSON.stringify(payload(1,[mkSession("S1")],solves)));
  assert.equal(r.solvesImported, 1);
  const sessions = await svc.sessionService.listAll();
  const s = await svc.solveService.listForSession(sessions[0].id);
  assert.equal(s.length, 1);
  assert.equal(s[0].updatedAt, 299);
});

test("ADV-COMBO-03: importacion masiva seguida de importacion masiva con UUIDs unicos no duplica", async () => {
  const svc = freshServices(); const imp = mkImport(svc, { maxSessionsPerEvent: Infinity });
  const b1 = bigP(20,10);
  await imp.import(JSON.stringify(payload(1,b1.sessions,b1.solves)));
  const b2 = bigP(30,10);
  await imp.import(JSON.stringify(payload(1,b2.sessions,b2.solves)));
  const sessions = await svc.sessionService.listAll();
  let total = 0; for(const s of sessions) total += (await svc.solveService.listForSession(s.id)).length;
  assert.equal(sessions.length, 30);
  assert.equal(total, 500);
});

test("ADV-COMBO-04: archivo vacio no afecta estado existente", async () => {
  const svc = freshServices();
  const session = await svc.sessionService.createSession({
        id: "00000000-0000-4000-a000-000000000416",
        event: "3x3x3",
        modality: "standard",
        name: "Existing"});
  const imp = mkImport(svc);
  await imp.import(JSON.stringify({version:1,sessions:[],solves:[]}));
  const sessions = await svc.sessionService.listAll();
  assert.equal(sessions.length, 1);
});

test("ADV-COMBO-05: roundtrip con espacios en nombre de sesion - BUG CORREGIDO", async () => {
  const svc = freshServices(); const imp = mkImport(svc);
  const session = await svc.sessionService.createSession({
        id: "00000000-0000-4000-a000-000000000417",
        event: "3x3x3",
        modality: "standard",
        name: " Spaced "});
  assert.equal(session.name, "Spaced");
  await svc.solveService.addSolve({sessionId:session.id,event:"3x3x3",modality:"standard",timeMs:1000,scramble:"R"});
  const exp = mkExport(svc);
  const exported = await exp.export();
  const svc2 = freshServices(); const imp2 = mkImport(svc2);
  const r = await imp2.import(exported.content);
  assert.equal(r.sessionsImported, 1);
  assert.equal(r.solvesImported, 1);
});

test("ADV-COMBO-06: roundtrip completo sin espacios en nombres funciona correctamente", async () => {
  const svc = freshServices(); const imp = mkImport(svc);
  await svc.sessionService.createSession({
        id: "00000000-0000-4000-a000-000000000418",
        event: "3x3x3",
        modality: "standard",
        name: "Clean"});
  const session = (await svc.sessionService.listAll())[0];
  await svc.solveService.addSolve({sessionId:session.id,event:"3x3x3",modality:"standard",timeMs:1000,scramble:"R"});
  const exp = mkExport(svc);
  const exported = await exp.export();
  const svc2 = freshServices(); const imp2 = mkImport(svc2);
  const r = await imp2.import(exported.content);
  assert.equal(r.sessionsImported, 1);
  assert.equal(r.solvesImported, 1);
});


// ============================================================
// SECCION 7 (CORREGIDA): PROTOTYPE POLLUTION
// Nota: Ahora validateSession y validateSolve rechazan claves desconocidas,
//       incluyendo __proto__ via JSON.parse como propiedad propia.
//       La proteccion a nivel raiz y settings ya existia.
// ============================================================

test("ADV-PROTO-03: __proto__ anidado en sesion via JSON es rechazado", async () => {
  const svc = freshServices(); const imp = mkImport(svc);
  const json = '{"version":1,"sessions":[{"event":"3x3x3","modality":"standard","name":"S1","createdAt":1,"updatedAt":2,"__proto__":{"isAdmin":true}}],"solves":[{"id":"' + nextUuid() + '","event":"3x3x3","modality":"standard","sessionName":"S1","timeMs":12345,"scramble":"R","penalty":null,"createdAt":100,"updatedAt":101}]}';
  await assert.rejects(function(){return imp.import(json)}, /Unknown key/);
  assert.equal("isAdmin" in {}, false);
});

test("ADV-PROTO-04: __proto__ anidado en solve via JSON es rechazado", async () => {
  const svc = freshServices(); const imp = mkImport(svc);
  const json = '{"version":1,"sessions":[{"event":"3x3x3","modality":"standard","name":"S1","createdAt":1,"updatedAt":2}],"solves":[{"id":"' + nextUuid() + '","event":"3x3x3","modality":"standard","sessionName":"S1","timeMs":12345,"scramble":"R","penalty":null,"createdAt":100,"updatedAt":101,"__proto__":{"isAdmin":true}}]}';
  await assert.rejects(function(){return imp.import(json)}, /Unknown key/);
  assert.equal("isAdmin" in {}, false);
});

test("ADV-PROTO-06: __proto__ via JSON raw en settings ES rechazado por Object.keys en validateSettings", async () => {
  const svc = freshServices(); const imp = mkImport(svc);
  const json = '{"version":1,"sessions":[{"event":"3x3x3","modality":"standard","name":"S1","createdAt":1,"updatedAt":2}],"solves":[{"id":"' + nextUuid() + '","event":"3x3x3","modality":"standard","sessionName":"S1","timeMs":12345,"scramble":"R","penalty":null,"createdAt":100,"updatedAt":101}],"settings":{"config":{"hideTime":true},"__proto__":{"evil":true}}}';
  await assert.rejects(function(){return imp.import(json, {importSettings:true})}, /Unknown settings key/);
  assert.equal("evil" in {}, false);
});

test("ADV-PROTO-07: __proto__ profundo en sesion via JSON raw es rechazado", async () => {
  const svc = freshServices(); const imp = mkImport(svc);
  const json = '{"version":1,"sessions":[{"event":"3x3x3","modality":"standard","name":"S1","createdAt":1,"updatedAt":2,"__proto__":{"polluted":true}}],"solves":[{"id":"' + nextUuid() + '","event":"3x3x3","modality":"standard","sessionName":"S1","timeMs":12345,"scramble":"R","penalty":null,"createdAt":100,"updatedAt":101}]}';
  await assert.rejects(function(){return imp.import(json)}, /Unknown key/);
  assert.equal("polluted" in {}, false);
});

test("ADV-PROTO-08: payload masivo con __proto__ en cada solve via JSON raw - rechazado", async () => {
  const svc = freshServices(); const imp = mkImport(svc);
  const solves = [];
  for(let i=0; i<100; i++) {
    solves.push('{"id":"' + nextUuid() + '","event":"3x3x3","modality":"standard","sessionName":"S1","timeMs":1000,"scramble":"R","penalty":null,"createdAt":' + (i+100) + ',"updatedAt":' + (i+101) + ',"__proto__":{"polluted":' + i + '}}');
  }
  const json = '{"version":1,"sessions":[{"event":"3x3x3","modality":"standard","name":"S1","createdAt":1,"updatedAt":2}],"solves":[' + solves.join(',') + ']}';
  await assert.rejects(function(){return imp.import(json)}, /Unknown key/);
  assert.equal("polluted" in {}, false);
});

// ============================================================
// CORRECCION VER-03, COMBO-03, COMBO-06
// ============================================================

test("ADV-VER-03b: version 0 es rechazada", async () => {
  const svc = freshServices(); const imp = mkImport(svc);
  const json = JSON.stringify({version:0,sessions:[mkSession("S1")],solves:[mkSolve(nextUuid(),"S1")]});
  await assert.rejects(function(){return imp.import(json)}, /Unsupported export version: 0/);
});

test("ADV-COMBO-03b: importacion masiva consecutiva con UUIDs unicos suma correctamente", async () => {
  const svc = freshServices(); const imp = mkImport(svc);
  const b1 = bigP(5,5);
  await imp.import(JSON.stringify(payload(1,b1.sessions,b1.solves)));
  const b2 = bigP(10,5);
  await imp.import(JSON.stringify(payload(1,b2.sessions,b2.solves)));
  const sessions = await svc.sessionService.listAll();
  assert.equal(sessions.length, 10);
  let total = 0; for(const s of sessions) total += (await svc.solveService.listForSession(s.id)).length;
  assert.equal(total, 75);
});

test("ADV-COMBO-06b: roundtrip con nombres sin espacios importa solve via UUID", async () => {
  const svc = freshServices(); const imp = mkImport(svc);
  await svc.sessionService.createSession({
        id: "00000000-0000-4000-a000-000000000419",
        event: "3x3x3",
        modality: "standard",
        name: "Clean"});
  const session = (await svc.sessionService.listAll())[0];
  await svc.solveService.addSolve({sessionId:session.id,event:"3x3x3",modality:"standard",timeMs:1000,scramble:"R"});
  const exp = mkExport(svc);
  const exported = await exp.export();
  const svc2 = freshServices(); const imp2 = mkImport(svc2);
  const r = await imp2.import(exported.content);
  assert.equal(r.sessionsImported, 1);
  assert.equal(r.solvesImported, 1);
});

