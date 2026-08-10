import { test } from "node:test";
import assert from "node:assert/strict";

import {
  solveFingerprint,
  findNewSolves,
  groupSolvesByFingerprint,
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
