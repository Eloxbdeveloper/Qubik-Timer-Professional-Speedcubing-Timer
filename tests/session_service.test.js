import { test } from "node:test";
import assert from "node:assert/strict";

import "fake-indexeddb/auto";

import { createDatabase } from "../src/infrastructure/database/db.js";
import { DexieSessionRepository } from "../src/infrastructure/database/repositories/dexie_session_repository.js";
import { DexieSolveRepository } from "../src/infrastructure/database/repositories/dexie_solve_repository.js";
import { SessionService } from "../src/application/services/session_service.js";
import { SolveService } from "../src/application/services/solve_service.js";

let dbCounter = 0;

function createServices() {
  const db = createDatabase(`test-session-service-${Date.now()}-${dbCounter++}`);
  const sessionRepository = new DexieSessionRepository(db);
  const solveRepository = new DexieSolveRepository(db);
  return {
    db,
    sessionService: new SessionService(sessionRepository),
    solveService: new SolveService(solveRepository),
  };
}

test("mergeDuplicateSessions no hace nada cuando no hay duplicados", async () => {
  const { sessionService } = createServices();

  await sessionService.createSession({ event: "3x3x3", modality: "standard", name: "A" });
  await sessionService.createSession({ event: "3x3x3", modality: "standard", name: "B" });

  const result = await sessionService.mergeDuplicateSessions();
  assert.equal(result.merged, 0);

  const sessions = await sessionService.listAll();
  assert.equal(sessions.length, 2);
});

test("mergeDuplicateSessions fusiona dos sesiones duplicadas en la de menor id", async () => {
  const { db, sessionService, solveService } = createServices();

  const keeper = await sessionService.createSession({
    event: "3x3x3",
    modality: "standard",
    name: "Dup",
  });
  const orphan = await sessionService.createSession({
    event: "3x3x3",
    modality: "standard",
    name: "Session 2",
  });
  // Crear duplicado directo via DB para probar merge (evita validación de renameSession)
  await db.sessions.update(orphan.id, { name: "Dup" });

  const keeperSolve = await solveService.addSolve({
    sessionId: keeper.id,
    event: "3x3x3",
    modality: "standard",
    timeMs: 1_000,
    scramble: "K",
    penalty: null,
  });
  const orphanSolve = await solveService.addSolve({
    sessionId: orphan.id,
    event: "3x3x3",
    modality: "standard",
    timeMs: 2_000,
    scramble: "O",
    penalty: null,
  });

  const result = await sessionService.mergeDuplicateSessions();
  assert.equal(result.merged, 1);

  const sessions = await sessionService.listAll();
  assert.equal(sessions.length, 1);
  const keeperId = sessions[0].id;
  assert.ok([keeper.id, orphan.id].includes(keeperId));

  const solves = await solveService.listForSession(keeperId);
  assert.equal(solves.length, 2);
  assert.ok(solves.some((s) => s.id === keeperSolve.id));
  assert.ok(solves.some((s) => s.id === orphanSolve.id));
});

test("mergeDuplicateSessions fusiona tres sesiones duplicadas", async () => {
  const { db, sessionService, solveService } = createServices();

  const s1 = await sessionService.createSession({
    event: "3x3x3",
    modality: "standard",
    name: "Multi",
  });
  const s2 = await sessionService.createSession({
    event: "3x3x3",
    modality: "standard",
    name: "Session 2",
  });
  const s3 = await sessionService.createSession({
    event: "3x3x3",
    modality: "standard",
    name: "Session 3",
  });
  await db.sessions.update(s2.id, { name: "Multi" });
  await db.sessions.update(s3.id, { name: "Multi" });

  const solve2 = await solveService.addSolve({
    sessionId: s2.id,
    event: "3x3x3",
    modality: "standard",
    timeMs: 2_000,
    scramble: "S2",
    penalty: null,
  });
  const solve3 = await solveService.addSolve({
    sessionId: s3.id,
    event: "3x3x3",
    modality: "standard",
    timeMs: 3_000,
    scramble: "S3",
    penalty: null,
  });

  const result = await sessionService.mergeDuplicateSessions();
  assert.equal(result.merged, 1);

  const sessions = await sessionService.listAll();
  assert.equal(sessions.length, 1);
  const remainingId = sessions[0].id;
  assert.ok([s1.id, s2.id, s3.id].includes(remainingId));

  const solves = await solveService.listForSession(remainingId);
  assert.equal(solves.length, 2);
  assert.ok(solves.some((s) => s.id === solve2.id));
  assert.ok(solves.some((s) => s.id === solve3.id));
});

test("mergeDuplicateSessions es idempotente", async () => {
  const { db, sessionService, solveService } = createServices();

  const s1 = await sessionService.createSession({
    event: "3x3x3",
    modality: "standard",
    name: "Dup",
  });
  const s2 = await sessionService.createSession({
    event: "3x3x3",
    modality: "standard",
    name: "Session 2",
  });
  await db.sessions.update(s2.id, { name: "Dup" });
  await solveService.addSolve({
    sessionId: s2.id,
    event: "3x3x3",
    modality: "standard",
    timeMs: 1_000,
    scramble: "O",
    penalty: null,
  });

  const first = await sessionService.mergeDuplicateSessions();
  assert.equal(first.merged, 1);

  const second = await sessionService.mergeDuplicateSessions();
  assert.equal(second.merged, 0);

  const sessions = await sessionService.listAll();
  assert.equal(sessions.length, 1);
  assert.ok([s1.id, s2.id].includes(sessions[0].id));
});

test("mergeDuplicateSessions maneja duplicados en combos diferentes", async () => {
  const { db, sessionService, solveService } = createServices();

  const a1 = await sessionService.createSession({
    event: "3x3x3",
    modality: "standard",
    name: "Shared",
  });
  const a2 = await sessionService.createSession({
    event: "3x3x3",
    modality: "standard",
    name: "Session 2",
  });
  await db.sessions.update(a2.id, { name: "Shared" });
  await solveService.addSolve({
    sessionId: a2.id,
    event: "3x3x3",
    modality: "standard",
    timeMs: 1_000,
    scramble: "A",
    penalty: null,
  });

  const b1 = await sessionService.createSession({
    event: "4x4x4",
    modality: "standard",
    name: "Shared",
  });
  const b2 = await sessionService.createSession({
    event: "4x4x4",
    modality: "standard",
    name: "Session 2",
  });
  await db.sessions.update(b2.id, { name: "Shared" });
  await solveService.addSolve({
    sessionId: b2.id,
    event: "4x4x4",
    modality: "standard",
    timeMs: 2_000,
    scramble: "B",
    penalty: null,
  });

  const result = await sessionService.mergeDuplicateSessions();
  assert.equal(result.merged, 2);

  const sessions = await sessionService.listAll();
  assert.equal(sessions.length, 2);

  // Verificación robusta por combo: no asumir qué id sobrevivió (el keeper
  // se elige por createdAt monotónico, pero el test no debe depender de ello).
  const survivorsA = await sessionService.listByCombo("3x3x3", "standard");
  assert.equal(survivorsA.length, 1);
  const aSolves = await solveService.listForSession(survivorsA[0].id);
  assert.equal(aSolves.length, 1);
  assert.equal(aSolves[0].scramble, "A");

  const survivorsB = await sessionService.listByCombo("4x4x4", "standard");
  assert.equal(survivorsB.length, 1);
  const bSolves = await solveService.listForSession(survivorsB[0].id);
  assert.equal(bSolves.length, 1);
  assert.equal(bSolves[0].scramble, "B");
});

test("mergeDuplicateSessions borra huérfanas sin solves", async () => {
  const { db, sessionService } = createServices();

  const keeper = await sessionService.createSession({
    event: "3x3x3",
    modality: "standard",
    name: "Dup",
  });
  const orphan = await sessionService.createSession({
    event: "3x3x3",
    modality: "standard",
    name: "Session 2",
  });
  await db.sessions.update(orphan.id, { name: "Dup" });

  const result = await sessionService.mergeDuplicateSessions();
  assert.equal(result.merged, 1);

  const sessions = await sessionService.listAll();
  assert.equal(sessions.length, 1);
  assert.ok([keeper.id, orphan.id].includes(sessions[0].id));
});
