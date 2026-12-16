import { test } from "node:test";
import assert from "node:assert/strict";

import { validateImportPayload } from "../src/domain/export/import_validator.js";
import { listCombos, MAX_MANUAL_TIME_MS } from "../src/domain/constants.js";

let sessionCounter = 0;
function nextSessionId() {
  sessionCounter++;
  const hex = sessionCounter.toString(16).padStart(12, "0");
  return `00000000-0000-4000-a000-${hex}`;
}

function validSession(overrides = {}) {
  return {
    id: nextSessionId(),
    event: "3x3x3",
    modality: "standard",
    name: "Session 1",
    createdAt: 1,
    updatedAt: 2,
    isDeleted: false,
    deletedAt: null,
    ...overrides,
  };
}

function validSolve(overrides = {}) {
  return {
    id: "11111111-1111-4111-9111-111111111111",
    sessionId: "00000000-0000-4000-a000-000000000001",
    event: "3x3x3",
    modality: "standard",
    sessionName: "Session 1",
    timeMs: 12_345,
    scramble: "R U R' U'",
    penalty: null,
    createdAt: 3,
    updatedAt: 4,
    isDeleted: false,
    deletedAt: null,
    ...overrides,
  };
}

function validPayload(overrides = {}) {
  const session = validSession();
  const solve = validSolve({ sessionId: session.id, sessionName: session.name });
  const payload = {
    version: 1,
    sessions: [session],
    solves: [solve],
    ...overrides,
  };
  // Auto-fix solves sessionId for tests that provide solves without matching sessionId
  if (Array.isArray(overrides.solves)) {
    const validIds = new Set(Array.isArray(payload.sessions) ? payload.sessions.map((s) => s.id) : []);
    payload.solves = payload.solves.map((s) => {
      if (s && validIds.has(s.sessionId)) return s;
      // Keep intentional orphans (999... or 888...)
      if (s && s.sessionId && s.sessionId.startsWith("99999999")) return s;
      if (s && s.sessionId && s.sessionId.startsWith("88888888")) return s;
      // Default case: patch to first session id
      if (s && s.sessionId === "00000000-0000-4000-a000-000000000001" && validIds.size > 0) {
        return { ...s, sessionId: Array.from(validIds)[0] };
      }
      // If custom sessionName test without sessionId, keep as is for orphan test
      return s;
    });
  }
  if (Array.isArray(overrides.sessions) && !overrides.solves) {
    // Adjust default solve to match new session
    if (Array.isArray(payload.sessions) && payload.sessions[0]) {
      payload.solves = payload.solves.map((s) => ({ ...s, sessionId: payload.sessions[0].id, sessionName: payload.sessions[0].name }));
    }
  }
  return payload;
}

test("valida un payload completo", () => {
  const result = validateImportPayload(validPayload());
  assert.equal(result.version, 1);
  assert.equal(result.sessions.length, 1);
  assert.equal(result.solves.length, 1);
  assert.equal(result.solves[0].id, "11111111-1111-4111-9111-111111111111");
});

test("rechaza payload que no es objeto", () => {
  assert.throws(() => validateImportPayload(null), /Import payload must be an object/);
});

test("rechaza version faltante", () => {
  const payload = validPayload();
  delete payload.version;
  assert.throws(() => validateImportPayload(payload), /Missing required field: version/);
});

test("rechaza version no soportada", () => {
  assert.throws(
    () => validateImportPayload(validPayload({ version: 2 })),
    /Unsupported export version: 2/,
  );
});

test("rechaza sessions no array", () => {
  assert.throws(
    () => validateImportPayload(validPayload({ sessions: "bad" })),
    /Invalid sessions: must be an array/,
  );
});

test("rechaza solves no array", () => {
  assert.throws(
    () => validateImportPayload(validPayload({ solves: "bad" })),
    /Invalid solves: must be an array/,
  );
});

test("rechaza session con evento invalido", () => {
  assert.throws(
    () => validateImportPayload(validPayload({ sessions: [validSession({ event: "4x4" })] })),
    /Session at index 0: Unknown event: "4x4"/,
  );
});

test("rechaza session con modalidad invalida", () => {
  assert.throws(
    () =>
      validateImportPayload(
        validPayload({ sessions: [validSession({ event: "2x2x2", modality: "blindfolded" })] }),
      ),
    /Session at index 0: Invalid modality/,
  );
});

test("rechaza solve con sessionName vacio", () => {
  assert.throws(
    () => validateImportPayload(validPayload({ solves: [validSolve({ sessionName: "" })] })),
    /Solve at index 0: Session name must be a non-empty string/,
  );
});

test("rechaza solve con tiempo negativo", () => {
  assert.throws(
    () => validateImportPayload(validPayload({ solves: [validSolve({ timeMs: -1 })] })),
    /Solve at index 0: Invalid timeMs: -1/,
  );
});

test("rechaza solve con penalizacion invalida", () => {
  assert.throws(
    () => validateImportPayload(validPayload({ solves: [validSolve({ penalty: "X" })] })),
    /Solve at index 0: Invalid penalty: "X"/,
  );
});

test("rechaza solve sin id", () => {
  assert.throws(
    () => {
      const solve = validSolve();
      delete solve.id;
      validateImportPayload(validPayload({ solves: [solve] }));
    },
    /Solve at index 0: id must be a valid UUID v4/,
  );
});

test("rechaza solve con id invalido", () => {
  assert.throws(
    () => validateImportPayload(validPayload({ solves: [validSolve({ id: "not-a-uuid" })] })),
    /Solve at index 0: id must be a valid UUID v4/,
  );
});

test("rechaza solve con id que no es UUID v4", () => {
  assert.throws(
    () =>
      validateImportPayload(
        validPayload({ solves: [validSolve({ id: "aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa" })] }),
      ),
    /Solve at index 0: id must be a valid UUID v4/,
  );
});

test("acepta solves con id duplicado (se resuelve en importacion)", () => {
  const result = validateImportPayload(validPayload({ solves: [validSolve(), validSolve()] }));
  assert.equal(result.solves.length, 2);
});

// --- Duplicados de sesion ---

test("rechaza dos sesiones con la misma tripleta event/modality/name", () => {
  assert.throws(
    () => validateImportPayload(validPayload({ sessions: [validSession(), validSession()] })),
    /Session at index 1 duplicates session at index 0: "Session 1" for 3x3x3\/standard/,
  );
});

test("rechaza tres o mas sesiones con la misma tripleta", () => {
  assert.throws(
    () =>
      validateImportPayload(
        validPayload({ sessions: [validSession(), validSession(), validSession()] }),
      ),
    /Session at index 1 duplicates session at index 0/,
  );
});

test("acepta sesiones con mismo nombre pero distinto evento", () => {
  const result = validateImportPayload(
    validPayload({
      sessions: [
        validSession({
        id: "00000000-0000-4000-a000-000000000407",
        event: "3x3x3",
        modality: "standard",
        name: "S" }),
        validSession({
        id: "00000000-0000-4000-a000-000000000408",
        event: "2x2x2",
        modality: "standard",
        name: "S" }),
      ],
      solves: [validSolve({ sessionId: "00000000-0000-4000-a000-000000000407", event: "3x3x3", modality: "standard", sessionName: "S" })],
    }),
  );
  assert.equal(result.sessions.length, 2);
});

test("acepta sesiones con mismo nombre y evento pero distinta modalidad", () => {
  const result = validateImportPayload(
    validPayload({
      sessions: [
        validSession({
        id: "00000000-0000-4000-a000-000000000409",
        event: "3x3x3",
        modality: "standard",
        name: "S" }),
        validSession({
        id: "00000000-0000-4000-a000-00000000040a",
        event: "3x3x3",
        modality: "blindfolded",
        name: "S" }),
      ],
      solves: [validSolve({ sessionId: "00000000-0000-4000-a000-000000000409", event: "3x3x3", modality: "standard", sessionName: "S" })],
    }),
  );
  assert.equal(result.sessions.length, 2);
});

test("rechaza sesiones duplicadas que solo difieren en espacios", () => {
  assert.throws(
    () =>
      validateImportPayload(
        validPayload({
          sessions: [
            validSession({ name: "Session 1" }),
            validSession({ name: "  Session 1  " }),
          ],
        }),
      ),
    /Session at index 1 duplicates session at index 0: "Session 1" for 3x3x3\/standard/,
  );
});

test("rechaza payload mixto con sesiones validas y una duplicada", () => {
  assert.throws(
    () =>
      validateImportPayload(
        validPayload({
          sessions: [
            validSession({ name: "A" }),
            validSession({ name: "B" }),
            validSession({ name: "A" }),
          ],
        }),
      ),
    /Session at index 2 duplicates session at index 0: "A" for 3x3x3\/standard/,
  );
});

test("rechaza solve huerfano", () => {
  assert.throws(
    () =>
      validateImportPayload(
        validPayload({ solves: [validSolve({ sessionId: "99999999-9999-4999-a999-999999999999", sessionName: "Otra sesion" })] }),
      ),
    /references unknown sessionId "99999999-9999-4999-a999-999999999999"/,
  );
});

test("valida settings correctos", () => {
  const payload = validPayload({
    settings: {
      config: { inspection: true, visualization: "3D" },
      averagePrefs: { Ao5: "best" },
    },
  });
  const result = validateImportPayload(payload);
  assert.deepEqual(result.settings, payload.settings);
});

test("rechaza settings con config invalido", () => {
  assert.throws(
    () =>
      validateImportPayload(
        validPayload({ settings: { config: { visualization: "4D" } } }),
      ),
    /config.visualization must be "2D" or "3D"/,
  );
});

test("rechaza settings con averagePrefs invalido", () => {
  assert.throws(
    () =>
      validateImportPayload(
        validPayload({ settings: { averagePrefs: { Ao5: "average" } } }),
      ),
    /Invalid mode for "Ao5"/,
  );
});

test("rechaza settings con clave desconocida", () => {
  assert.throws(
    () => validateImportPayload(validPayload({ settings: { unknown: {} } })),
    /Unknown settings key: "unknown"/,
  );
});

test("acepta payload sin settings", () => {
  const payload = validPayload();
  delete payload.settings;
  const result = validateImportPayload(payload);
  assert.equal(result.settings, undefined);
});

// --- Adversarial / edge case tests below ---

test("rechaza payload nulo", () => {
  assert.throws(() => validateImportPayload(null), /Import payload must be an object/);
});

test("rechaza payload undefined", () => {
  assert.throws(() => validateImportPayload(undefined), /Import payload must be an object/);
});

test("payload array deberia rechazarse como objeto invalido", () => {
  assert.throws(() => validateImportPayload([]), /Import payload must be an object/);
});

test("rechaza payload que es un string JSON", () => {
  assert.throws(() => validateImportPayload('{"version":1}'), /Import payload must be an object/);
});

test("rechaza version undefined", () => {
  assert.throws(() => validateImportPayload(validPayload({ version: undefined })), /Invalid version: undefined/);
});

test("rechaza version negativa", () => {
  assert.throws(() => validateImportPayload(validPayload({ version: -1 })), /Unsupported export version: -1/);
});

test("rechaza version decimal", () => {
  assert.throws(() => validateImportPayload(validPayload({ version: 1.5 })), /Invalid version: 1.5/);
});

test("rechaza version como string", () => {
  assert.throws(() => validateImportPayload(validPayload({ version: "1" })), /Invalid version: 1/);
});

test("rechaza exportedAt cero", () => {
  assert.throws(() => validateImportPayload(validPayload({ exportedAt: 0 })), /Invalid exportedAt: 0/);
});

test("rechaza exportedAt negativo", () => {
  assert.throws(() => validateImportPayload(validPayload({ exportedAt: -1 })), /Invalid exportedAt: -1/);
});

test("rechaza exportedAt decimal", () => {
  assert.throws(() => validateImportPayload(validPayload({ exportedAt: 1.5 })), /Invalid exportedAt: 1.5/);
});

test("acepta exportedAt futuro", () => {
  const future = Date.now() + 10_000_000;
  const result = validateImportPayload(validPayload({ exportedAt: future }));
  assert.equal(result.exportedAt, future);
});

test("rechaza sessions como null", () => {
  assert.throws(() => validateImportPayload(validPayload({ sessions: null })), /Invalid sessions: must be an array/);
});

test("rechaza solves como undefined", () => {
  assert.throws(() => validateImportPayload(validPayload({ solves: undefined })), /Invalid solves: must be an array/);
});

test("rechaza session que es string", () => {
  assert.throws(
    () => validateImportPayload(validPayload({ sessions: ["not an object"] })),
    /Session at index 0 must be an object/,
  );
});

test("rechaza session con createdAt cero", () => {
  assert.throws(
    () => validateImportPayload(validPayload({ sessions: [validSession({ createdAt: 0 })] })),
    /Session at index 0: Invalid createdAt: 0/,
  );
});

test("rechaza session con updatedAt negativo", () => {
  assert.throws(
    () => validateImportPayload(validPayload({ sessions: [validSession({ updatedAt: -5 })] })),
    /Session at index 0: Invalid updatedAt: -5/,
  );
});

test("rechaza session con createdAt posterior a updatedAt", () => {
  assert.throws(
    () =>
      validateImportPayload(
        validPayload({ sessions: [validSession({ createdAt: 200, updatedAt: 100 })] }),
      ),
    /Session at index 0: createdAt \(200\) must be <= updatedAt \(100\)/,
  );
});

test("acepta session con createdAt igual a updatedAt", () => {
  const result = validateImportPayload(validPayload({ sessions: [validSession({ createdAt: 100, updatedAt: 100 })] }));
  assert.equal(result.sessions[0].createdAt, 100);
  assert.equal(result.sessions[0].updatedAt, 100);
});

test("acepta session con createdAt anterior a updatedAt", () => {
  const result = validateImportPayload(
    validPayload({ sessions: [validSession({ createdAt: 100, updatedAt: 200 })] }),
  );
  assert.equal(result.sessions[0].createdAt, 100);
  assert.equal(result.sessions[0].updatedAt, 200);
});

test("rechaza session con name solo espacios", () => {
  assert.throws(
    () => validateImportPayload(validPayload({ sessions: [validSession({ name: "   " })] })),
    /Session at index 0: Session name must be a non-empty string/,
  );
});

test("rechaza session con clave desconocida", () => {
  assert.throws(
    () => validateImportPayload(validPayload({ sessions: [validSession({ extraField: "bad" })] })),
    /Session at index 0: Unknown key "extraField"/,
  );
});

test("rechaza solve con timeMs negativo", () => {
  assert.throws(
    () => validateImportPayload(validPayload({ solves: [validSolve({ timeMs: -1 })] })),
    /Solve at index 0: Invalid timeMs: -1/,
  );
});

test("acepta solve con timeMs cero", () => {
  const result = validateImportPayload(validPayload({ solves: [validSolve({ timeMs: 0 })] }));
  assert.equal(result.solves[0].timeMs, 0);
});

test("rechaza solve con timeMs muy grande", () => {
  const big = Number.MAX_SAFE_INTEGER;
  assert.throws(
    () => validateImportPayload(validPayload({ solves: [validSolve({ timeMs: big })] })),
    /Solve at index 0: Invalid timeMs:/,
  );
});

test("rechaza solve con timeMs 9e15", () => {
  assert.throws(
    () => validateImportPayload(validPayload({ solves: [validSolve({ timeMs: 9e15 })] })),
    /Solve at index 0: Invalid timeMs: 9000000000000000/,
  );
});

test("acepta solve con timeMs en el maximo permitido", () => {
  const result = validateImportPayload(validPayload({ solves: [validSolve({ timeMs: MAX_MANUAL_TIME_MS })] }));
  assert.equal(result.solves[0].timeMs, MAX_MANUAL_TIME_MS);
});

test("rechaza solve con timeMs superior al maximo por 1", () => {
  assert.throws(
    () => validateImportPayload(validPayload({ solves: [validSolve({ timeMs: MAX_MANUAL_TIME_MS + 1 })] })),
    /Solve at index 0: Invalid timeMs:/,
  );
});

test("acepta solve con timeMs valido intermedio", () => {
  const result = validateImportPayload(validPayload({ solves: [validSolve({ timeMs: 12345 })] }));
  assert.equal(result.solves[0].timeMs, 12345);
});

test("rechaza solve con timeMs decimal", () => {
  assert.throws(
    () => validateImportPayload(validPayload({ solves: [validSolve({ timeMs: 12.5 })] })),
    /Solve at index 0: Invalid timeMs: 12.5/,
  );
});

test("rechaza solve con timeMs NaN", () => {
  assert.throws(
    () => validateImportPayload(validPayload({ solves: [validSolve({ timeMs: NaN })] })),
    /Solve at index 0: Invalid timeMs: NaN/,
  );
});

test("rechaza solve con createdAt cero", () => {
  assert.throws(
    () => validateImportPayload(validPayload({ solves: [validSolve({ createdAt: 0 })] })),
    /Solve at index 0: Invalid createdAt: 0/,
  );
});

test("rechaza solve con updatedAt negativo", () => {
  assert.throws(
    () => validateImportPayload(validPayload({ solves: [validSolve({ updatedAt: -1 })] })),
    /Solve at index 0: Invalid updatedAt: -1/,
  );
});

test("rechaza solve con createdAt posterior a updatedAt", () => {
  assert.throws(
    () =>
      validateImportPayload(
        validPayload({ solves: [validSolve({ createdAt: 200, updatedAt: 100 })] }),
      ),
    /Solve at index 0: createdAt \(200\) must be <= updatedAt \(100\)/,
  );
});

test("acepta solve con createdAt igual a updatedAt", () => {
  const result = validateImportPayload(validPayload({ solves: [validSolve({ createdAt: 100, updatedAt: 100 })] }));
  assert.equal(result.solves[0].createdAt, 100);
  assert.equal(result.solves[0].updatedAt, 100);
});

test("acepta solve con createdAt anterior a updatedAt", () => {
  const result = validateImportPayload(validPayload({ solves: [validSolve({ createdAt: 100, updatedAt: 200 })] }));
  assert.equal(result.solves[0].createdAt, 100);
  assert.equal(result.solves[0].updatedAt, 200);
});

test("rechaza solve con scramble no string", () => {
  assert.throws(
    () => validateImportPayload(validPayload({ solves: [validSolve({ scramble: 123 })] })),
    /Solve at index 0: scramble must be a string/,
  );
});

test("acepta solve con scramble vacio", () => {
  const result = validateImportPayload(validPayload({ solves: [validSolve({ scramble: "" })] }));
  assert.equal(result.solves[0].scramble, "");
});

test("rechaza solve con penalty string vacio", () => {
  assert.throws(
    () => validateImportPayload(validPayload({ solves: [validSolve({ penalty: "" })] })),
    /Solve at index 0: Invalid penalty: ""/,
  );
});

test("rechaza solve huerfano con sessionName que existe en DB pero no en payload", () => {
  assert.throws(
    () => validateImportPayload(validPayload({ solves: [validSolve({ sessionId: "99999999-9999-4999-a999-999999999999", sessionName: "Otra sesion" })] })),
    /references unknown sessionId "99999999-9999-4999-a999-999999999999"/,
  );
});

test("payload con campo extra de primer nivel deberia rechazarse", () => {
  assert.throws(
    () => validateImportPayload(validPayload({ extraField: "unexpected" })),
    /Unknown payload key|extraField/,
  );
});

test("rechaza settings null", () => {
  assert.throws(() => validateImportPayload(validPayload({ settings: null })), /settings must be an object/);
});

test("settings array deberia rechazarse", () => {
  assert.throws(() => validateImportPayload(validPayload({ settings: [] })), /settings must be an object/);
});

test("rechaza settings con averagePrefs vacio que no es modo valido", () => {
  assert.throws(
    () => validateImportPayload(validPayload({ settings: { averagePrefs: { Ao5: "" } } })),
    /Invalid mode for "Ao5": ""/,
  );
});

test("rechaza config con inspection como string", () => {
  assert.throws(
    () => validateImportPayload(validPayload({ settings: { config: { inspection: "true" } } })),
    /config.inspection must be a boolean/,
  );
});

test("valida todos los eventos y modalidades permitidas", () => {
  for (const { event, modality } of listCombos()) {
    const payload = validPayload({
      sessions: [validSession({ event, modality })],
      solves: [validSolve({ event, modality })],
    });
    assert.doesNotThrow(() => validateImportPayload(payload));
  }
});

test("acepta config con stackmat y stackmatDevice", () => {
  const out = validateImportPayload(
    validPayload({ settings: { config: { stackmat: true, stackmatDevice: "abc" } } }),
  );
  assert.equal(out.settings.config.stackmat, true);
  assert.equal(out.settings.config.stackmatDevice, "abc");
});

test("rechaza stackmat inválido o activo junto a manualInput", () => {
  assert.throws(
    () => validateImportPayload(validPayload({ settings: { config: { stackmat: "1" } } })),
    /config.stackmat must be a boolean/,
  );
  assert.throws(
    () => validateImportPayload(validPayload({ settings: { config: { stackmatDevice: 3 } } })),
    /config.stackmatDevice must be a string/,
  );
  assert.throws(
    () => validateImportPayload(validPayload({ settings: { config: { stackmat: true, manualInput: true } } })),
    /cannot both be enabled/,
  );
});
