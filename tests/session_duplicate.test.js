import { test } from "node:test";
import assert from "node:assert/strict";

import "fake-indexeddb/auto";

import { createDatabase } from "../src/infrastructure/database/db.js";
import { DexieSessionRepository } from "../src/infrastructure/database/repositories/dexie_session_repository.js";
import { SessionService } from "../src/application/services/session_service.js";
import { DuplicateSessionError, ValidationError } from "../src/domain/errors.js";

let dbCounter = 0;

function createServices() {
  const db = createDatabase(`test-duplicate-${Date.now()}-${dbCounter++}`);
  const sessionRepository = new DexieSessionRepository(db);
  return { db, sessionService: new SessionService(sessionRepository) };
}

// --- renameSession ---

test("BUG-18: renameSession rechaza nombre duplicado en mismo combo", async () => {
  const { sessionService } = createServices();
  const s1 = await sessionService.createSession({ event: "3x3x3", modality: "standard", name: "Alpha" });
  const s2 = await sessionService.createSession({ event: "3x3x3", modality: "standard", name: "Beta" });

  await assert.rejects(
    () => sessionService.renameSession(s2.id, "Alpha"),
    (err) => {
      assert.ok(err instanceof DuplicateSessionError);
      assert.ok(err instanceof ValidationError);
      assert.match(err.message, /already exists/);
      return true;
    },
  );

  const sessions = await sessionService.listByCombo("3x3x3", "standard");
  assert.equal(sessions.find((s) => s.id === s2.id).name, "Beta");
});

test("BUG-18: renameSession permite conservar su propio nombre", async () => {
  const { sessionService } = createServices();
  const s1 = await sessionService.createSession({ event: "3x3x3", modality: "standard", name: "Solo" });

  const renamed = await sessionService.renameSession(s1.id, "Solo");
  assert.equal(renamed.name, "Solo");
});

test("BUG-18: renameSession permite conservar con espacios (trim)", async () => {
  const { sessionService } = createServices();
  const s1 = await sessionService.createSession({ event: "3x3x3", modality: "standard", name: "Solo" });

  const renamed = await sessionService.renameSession(s1.id, "  Solo  ");
  assert.equal(renamed.name, "Solo");
});

test("BUG-18: renameSession detecta duplicado tras trim", async () => {
  const { sessionService } = createServices();
  const s1 = await sessionService.createSession({ event: "3x3x3", modality: "standard", name: "A" });
  const s2 = await sessionService.createSession({ event: "3x3x3", modality: "standard", name: "B" });

  await assert.rejects(
    () => sessionService.renameSession(s2.id, "  A  "),
    (err) => err instanceof DuplicateSessionError,
  );
});

test("BUG-18: renameSession permite mismo nombre en combo diferente", async () => {
  const { sessionService } = createServices();
  await sessionService.createSession({ event: "3x3x3", modality: "standard", name: "Shared" });
  const s2 = await sessionService.createSession({ event: "4x4x4", modality: "standard", name: "Other" });

  const renamed = await sessionService.renameSession(s2.id, "Shared");
  assert.equal(renamed.name, "Shared");
});

test("BUG-18: renameSession es case-sensitive (no colisiona MeSma vs misma)", async () => {
  const { sessionService } = createServices();
  await sessionService.createSession({ event: "3x3x3", modality: "standard", name: "Alpha" });
  const s2 = await sessionService.createSession({ event: "3x3x3", modality: "standard", name: "Beta" });

  const renamed = await sessionService.renameSession(s2.id, "alpha");
  assert.equal(renamed.name, "alpha");
});

// --- createSession ---

test("BUG-18: createSession rechaza nombre duplicado en mismo combo", async () => {
  const { sessionService } = createServices();
  await sessionService.createSession({ event: "3x3x3", modality: "standard", name: "Dup" });

  await assert.rejects(
    () => sessionService.createSession({ event: "3x3x3", modality: "standard", name: "Dup" }),
    (err) => err instanceof DuplicateSessionError,
  );
});

test("BUG-18: createSession respeta trim al detectar duplicado", async () => {
  const { sessionService } = createServices();
  await sessionService.createSession({ event: "3x3x3", modality: "standard", name: "Dup" });

  await assert.rejects(
    () => sessionService.createSession({ event: "3x3x3", modality: "standard", name: "  Dup  " }),
    (err) => err instanceof DuplicateSessionError,
  );
});

test("BUG-18: createSession permite mismo nombre en combo diferente", async () => {
  const { sessionService } = createServices();
  await sessionService.createSession({ event: "3x3x3", modality: "standard", name: "Shared" });
  const s2 = await sessionService.createSession({ event: "4x4x4", modality: "standard", name: "Shared" });
  assert.equal(s2.name, "Shared");
});

test("BUG-18: createSession auto-numera evitando colisión tras borrados", async () => {
  const { sessionService } = createServices();
  // Crear Session 1, Session 2
  const s1 = await sessionService.createSession({ event: "3x3x3", modality: "standard", name: "Session 1" });
  // count=1 -> siguiente auto sería Session 2, pero ya existe Session 2 si lo creamos manual
  const s2 = await sessionService.createSession({ event: "3x3x3", modality: "standard", name: "Session 2" });
  // Borrar s1 queda count=1 pero Session 1 libre? Actually count es 1 tras borrar uno? Let's simular.
  // Para probar colisión, forzamos escenario: tenemos Session 1 y Session 2, borramos Session 1? count=1 but Session 2 exists.
  // Auto siguiente debe ser Session 3 para no colisionar con Session 2 existente.
  await sessionService.deleteSession(s1.id);
  // Ahora solo queda Session 2, count=1, auto debería ser Session 3 (no Session 2)
  const s3 = await sessionService.createSession({ event: "3x3x3", modality: "standard" });
  assert.notEqual(s3.name, "Session 2");
  assert.equal(s3.name, "Session 3");
  // Si queda espacio, no colisiona con Session 2
  const names = (await sessionService.listByCombo("3x3x3", "standard")).map((s) => s.name);
  assert.deepEqual(new Set(names).size, names.length, "no duplicados");
});
