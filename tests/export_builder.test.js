import { test } from "node:test";
import assert from "node:assert/strict";

import {
  buildExportPayload,
  EXPORT_VERSION,
  EXPORT_FILENAME,
} from "../src/domain/export/export_builder.js";

test("buildExportPayload construye el payload con version y exportedAt", () => {
  const payload = buildExportPayload({
    sessions: [],
    solves: [],
    exportedAt: 1_000_000,
  });

  assert.equal(payload.version, EXPORT_VERSION);
  assert.equal(payload.exportedAt, 1_000_000);
  assert.deepEqual(payload.sessions, []);
  assert.deepEqual(payload.solves, []);
  assert.equal(payload.settings, undefined);
});

test("buildExportPayload incluye sessions y solves", () => {
  const sessions = [
    { event: "3x3x3", modality: "standard", name: "Session 1", createdAt: 1, updatedAt: 2 },
  ];
  const solves = [
    {
      event: "3x3x3",
      modality: "standard",
      sessionName: "Session 1",
      timeMs: 12_345,
      scramble: "R U R' U'",
      penalty: null,
      createdAt: 3,
      updatedAt: 4,
    },
  ];
  const settings = { config: { hideTime: true }, averagePrefs: { Ao5: "best" } };

  const payload = buildExportPayload({ sessions, solves, settings });

  assert.deepEqual(payload.sessions, sessions);
  assert.deepEqual(payload.solves, solves);
  assert.deepEqual(payload.settings, settings);
});

test("buildExportPayload rechaza sessions no array", () => {
  assert.throws(
    () => buildExportPayload({ sessions: null, solves: [] }),
    /sessions must be an array/,
  );
});

test("buildExportPayload rechaza solves no array", () => {
  assert.throws(
    () => buildExportPayload({ sessions: [], solves: "no" }),
    /solves must be an array/,
  );
});

test("buildExportPayload rechaza settings no objeto", () => {
  assert.throws(
    () => buildExportPayload({ sessions: [], solves: [], settings: "bad" }),
    /settings must be an object/,
  );
});

test("EXPORT_FILENAME es qubik-timer-backup.json", () => {
  assert.equal(EXPORT_FILENAME, "qubik-timer-backup.json");
});
