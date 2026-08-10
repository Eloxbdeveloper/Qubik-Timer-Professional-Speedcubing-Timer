import { test } from "node:test";
import assert from "node:assert/strict";

import { validateImportPayload } from "../src/domain/export/import_validator.js";

function validSession(overrides = {}) {
  return {
    event: "3x3x3",
    modality: "standard",
    name: "Session 1",
    createdAt: 1,
    updatedAt: 2,
    ...overrides,
  };
}

function validSolve(overrides = {}) {
  return {
    event: "3x3x3",
    modality: "standard",
    sessionName: "Session 1",
    timeMs: 12_345,
    scramble: "R U R' U'",
    penalty: null,
    createdAt: 3,
    updatedAt: 4,
    ...overrides,
  };
}

function validPayload(overrides = {}) {
  return {
    version: 1,
    sessions: [validSession()],
    solves: [validSolve()],
    ...overrides,
  };
}

test("valida un payload completo", () => {
  const result = validateImportPayload(validPayload());
  assert.equal(result.version, 1);
  assert.equal(result.sessions.length, 1);
  assert.equal(result.solves.length, 1);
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
    /Solve at index 0: sessionName must be a non-empty string/,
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

test("rechaza solve huerfano", () => {
  assert.throws(
    () =>
      validateImportPayload(
        validPayload({ solves: [validSolve({ sessionName: "Otra sesion" })] }),
      ),
    /references unknown session "Otra sesion"/,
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
