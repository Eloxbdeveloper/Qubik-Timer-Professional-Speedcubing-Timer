import { test } from "node:test";
import assert from "node:assert/strict";

import {
  solveFingerprint,
  findNewSolves,
  groupSolvesByFingerprint,
  indexByUuid,
  classifySolves,
} from "../src/domain/export/import_deduplicator.js";

function solve(event = "3x3x3", modality = "standard", scramble = "R U", createdAt = 1) {
  return { event, modality, scramble, createdAt };
}

test("solveFingerprint genera clave compuesta", () => {
  assert.equal(
    solveFingerprint(solve("3x3x3", "standard", "R U R' U'", 123)),
    "3x3x3|standard|R U R' U'|123",
  );
});

test("findNewSolves retorna todos cuando no hay existentes", () => {
  const incoming = [solve(), solve("3x3x3", "standard", "R U", 2)];
  assert.deepEqual(findNewSolves([], incoming), incoming);
});

test("findNewSolves elimina duplicados exactos", () => {
  const existing = [solve("3x3x3", "standard", "R U R' U'", 100)];
  const incoming = [
    solve("3x3x3", "standard", "R U R' U'", 100),
    solve("3x3x3", "standard", "R U", 200),
  ];
  const result = findNewSolves(existing, incoming);
  assert.equal(result.length, 1);
  assert.equal(result[0].scramble, "R U");
});

test("findNewSolves distingue por createdAt", () => {
  const existing = [solve("3x3x3", "standard", "R U", 100)];
  const incoming = [solve("3x3x3", "standard", "R U", 200)];
  assert.equal(findNewSolves(existing, incoming).length, 1);
});

test("findNewSolves distingue por event y modality", () => {
  const existing = [solve("3x3x3", "standard", "R U", 100)];
  const incoming = [
    solve("3x3x3", "oneHanded", "R U", 100),
    solve("2x2x2", "standard", "R U", 100),
  ];
  assert.equal(findNewSolves(existing, incoming).length, 2);
});

test("groupSolvesByFingerprint agrupa duplicados internos", () => {
  const solves = [
    solve("3x3x3", "standard", "R U", 100),
    solve("3x3x3", "standard", "R U", 100),
    solve("3x3x3", "standard", "R U", 200),
  ];
  const groups = groupSolvesByFingerprint(solves);
  assert.equal(groups.size, 2);
  assert.equal(groups.get("3x3x3|standard|R U|100").length, 2);
  assert.equal(groups.get("3x3x3|standard|R U|200").length, 1);
});

// --- Adversarial / edge case tests below ---

test("findNewSolves no descarta solves con mismo fingerprint pero distinto timeMs", () => {
  // El fingerprint ignora timeMs/penalty/updatedAt: cambiar el tiempo no evita
  // que se consideren duplicados aunque el solve sea "diferente".
  const existing = [{ event: "3x3x3", modality: "standard", scramble: "R U", createdAt: 100, timeMs: 5_000 }];
  const incoming = [{ event: "3x3x3", modality: "standard", scramble: "R U", createdAt: 100, timeMs: 9_000 }];
  assert.equal(findNewSolves(existing, incoming).length, 0);
});

test("findNewSolves distingue por scramble", () => {
  const existing = [solve("3x3x3", "standard", "R U", 100)];
  const incoming = [solve("3x3x3", "standard", "R U'", 100)];
  assert.equal(findNewSolves(existing, incoming).length, 1);
});

test("findNewSolves con arrays vacios retorna vacio", () => {
  assert.deepEqual(findNewSolves([], []), []);
});

test("findNewSolves retorna todos cuando incoming es distinto", () => {
  const incoming = Array.from({ length: 100 }, (_, i) =>
    solve("3x3x3", "standard", `R U ${i}`, i + 1),
  );
  assert.equal(findNewSolves([], incoming).length, 100);
});

test("findNewSolves detecta duplicados en orden parcial", () => {
  const existing = [
    solve("3x3x3", "standard", "A", 1),
    solve("3x3x3", "standard", "B", 2),
  ];
  const incoming = [
    solve("3x3x3", "standard", "C", 3),
    solve("3x3x3", "standard", "A", 1),
    solve("3x3x3", "standard", "D", 4),
    solve("3x3x3", "standard", "B", 2),
  ];
  const result = findNewSolves(existing, incoming);
  assert.equal(result.length, 2);
  assert.equal(result[0].scramble, "C");
  assert.equal(result[1].scramble, "D");
});

test("findNewSolves no elimina duplicados internos dentro de incoming", () => {
  // BUG documentado: la funcion solo compara contra existing, no entre si.
  const incoming = [
    solve("3x3x3", "standard", "R U", 100),
    solve("3x3x3", "standard", "R U", 100),
  ];
  const result = findNewSolves([], incoming);
  assert.equal(result.length, 2);
});

test("groupSolvesByFingerprint detecta duplicados internos listos para descartar", () => {
  const solves = [
    solve("3x3x3", "standard", "R U", 100),
    solve("3x3x3", "standard", "R U", 100),
  ];
  const groups = groupSolvesByFingerprint(solves);
  assert.equal(groups.size, 1);
  assert.equal(groups.get("3x3x3|standard|R U|100").length, 2);
});

// --- Identidad por UUID ---

function solveWithUuid(id, updatedAt = 1, overrides = {}) {
  return {
    id,
    event: "3x3x3",
    modality: "standard",
    scramble: "R U",
    createdAt: 1,
    updatedAt,
    ...overrides,
  };
}

test("indexByUuid indexa solves por UUID", () => {
  const solves = [
    solveWithUuid("11111111-1111-4111-9111-111111111111", 10),
    solveWithUuid("22222222-2222-4222-a222-222222222222", 20),
  ];
  const indexed = indexByUuid(solves);
  assert.equal(indexed.size, 2);
  assert.equal(indexed.get("11111111-1111-4111-9111-111111111111").updatedAt, 10);
  assert.equal(indexed.get("22222222-2222-4222-a222-222222222222").updatedAt, 20);
});

test("indexByUuid resuelve duplicados internos por updatedAt", () => {
  const solves = [
    solveWithUuid("11111111-1111-4111-9111-111111111111", 10, { timeMs: 1_000 }),
    solveWithUuid("11111111-1111-4111-9111-111111111111", 20, { timeMs: 2_000 }),
  ];
  const indexed = indexByUuid(solves);
  assert.equal(indexed.size, 1);
  assert.equal(indexed.get("11111111-1111-4111-9111-111111111111").timeMs, 2_000);
});

test("classifySolves clasifica insert, update y skip", () => {
  const incoming = indexByUuid([
    solveWithUuid("11111111-1111-4111-9111-111111111111", 100),
    solveWithUuid("22222222-2222-4222-a222-222222222222", 200),
    solveWithUuid("33333333-3333-4333-b333-333333333333", 50),
  ]);
  const existing = new Map([
    ["22222222-2222-4222-a222-222222222222", { updatedAt: 100 }],
    ["33333333-3333-4333-b333-333333333333", { updatedAt: 100 }],
  ]);

  const { toInsert, toUpdate, skipped } = classifySolves(incoming, existing);
  assert.equal(toInsert.length, 1);
  assert.equal(toInsert[0].id, "11111111-1111-4111-9111-111111111111");
  assert.equal(toUpdate.length, 1);
  assert.equal(toUpdate[0].id, "22222222-2222-4222-a222-222222222222");
  assert.equal(skipped, 1);
});

test("classifySolves ignora incoming con updatedAt menor o igual", () => {
  const incoming = indexByUuid([
    solveWithUuid("11111111-1111-4111-9111-111111111111", 100),
  ]);
  const existing = new Map([
    ["11111111-1111-4111-9111-111111111111", { updatedAt: 100 }],
  ]);

  const { toInsert, toUpdate, skipped } = classifySolves(incoming, existing);
  assert.equal(toInsert.length, 0);
  assert.equal(toUpdate.length, 0);
  assert.equal(skipped, 1);
});
