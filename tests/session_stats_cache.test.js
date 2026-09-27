import { test, describe } from "node:test";
import assert from "node:assert/strict";
import { SessionStatsCache } from "../src/averages/session_stats_cache.js";
import {
  bestSingleEffective,
  bestWindowAverage,
  sessionMean,
  toEffectiveTimes,
} from "../src/domain/stats/wca_stats.js";
import { PENALTY } from "../src/domain/constants.js";
import { Penalty } from "../src/domain/values/penalty.js";
import { Solve } from "../src/domain/entities/solve.js";
import { randomUuid } from "../src/utils/uuid.js";

const EVENT = "3x3x3";
const MODALITY = "standard";
const SESSION_ID = "11111111-1111-4111-9111-111111111111";

function makeSolve(timeMs, penaltyValue = null, opts = {}) {
  return new Solve({
    id: opts.id ?? randomUuid(),
    sessionId: opts.sessionId ?? SESSION_ID,
    event: opts.event ?? EVENT,
    modality: opts.modality ?? MODALITY,
    timeMs,
    scramble: "R U R' U'",
    penalty: Penalty.from(penaltyValue),
    createdAt: opts.createdAt ?? Date.now(),
    updatedAt: opts.updatedAt ?? Date.now(),
  });
}

function bruteForceStats(solvesNewestFirst) {
  const times = toEffectiveTimes(solvesNewestFirst);
  return {
    count: solvesNewestFirst.length,
    bestSingle: bestSingleEffective(solvesNewestFirst),
    sessionMean: sessionMean(times),
    bestWindows: {
      3: bestWindowAverage(times, 3),
      5: bestWindowAverage(times, 5),
      12: bestWindowAverage(times, 12),
      25: bestWindowAverage(times, 25),
      50: bestWindowAverage(times, 50),
      100: bestWindowAverage(times, 100),
    },
  };
}

function assertStatsEqual(actual, expected) {
  assert.equal(actual.count, expected.count, "count");
  assert.deepEqual(
    actual.bestSingle ? { effectiveMs: actual.bestSingle.effectiveMs } : null,
    expected.bestSingle ? { effectiveMs: expected.bestSingle.effectiveMs } : null,
    "bestSingle",
  );
  assert.equal(actual.sessionMean, expected.sessionMean, "sessionMean");
  for (const n of [3, 5, 12, 25, 50, 100]) {
    assert.deepEqual(
      actual.bestWindows[n],
      expected.bestWindows[n],
      `bestWindow ${n}`,
    );
  }
}

describe("SessionStatsCache", () => {
  test("load calcula los mismos agregados que fuerza bruta", () => {
    const cache = new SessionStatsCache();
    const solves = [];
    for (let i = 0; i < 120; i++) {
      const penalty =
        i % 17 === 0 ? PENALTY.DNF : i % 11 === 0 ? PENALTY.PLUS_TWO : PENALTY.NONE;
      solves.push(makeSolve(10000 + i * 100, penalty, { createdAt: 1000 + i }));
    }
    cache.load(solves);
    assertStatsEqual(cache.getStats(), bruteForceStats([...solves].reverse()));
  });

  test("append mantiene exactitud tras múltiples inserciones", () => {
    const cache = new SessionStatsCache();
    const solves = [];
    for (let i = 0; i < 130; i++) {
      const penalty =
        i % 19 === 0 ? PENALTY.DNF : i % 7 === 0 ? PENALTY.PLUS_TWO : PENALTY.NONE;
      const solve = makeSolve(15000 + i * 50, penalty, { createdAt: 2000 + i });
      solves.unshift(solve);
      cache.append(solve);
      assertStatsEqual(cache.getStats(), bruteForceStats([...solves]));
    }
  });

  test("updatePenalty mantiene exactitud incluyendo invalidación del best", () => {
    const cache = new SessionStatsCache();
    const solves = [];
    for (let i = 0; i < 80; i++) {
      solves.push(
        makeSolve(20000 + (i % 40) * 100, null, { createdAt: 3000 + i }),
      );
    }
    cache.load(solves);

    // Forzar que el mejor Ao5 esté en una posición que luego mutaremos.
    const newestFirst = [...solves].reverse();
    const best5 = bestWindowAverage(toEffectiveTimes(newestFirst), 5);
    assert.ok(best5);

    const target = newestFirst[best5.startIndex];
    cache.updatePenalty(target.id, PENALTY.DNF);
    target.penalty.value; // solo lectura; la actualización en caché es independiente

    // Reconstruir expected con el solve mutado.
    const mutated = solves.map((s) =>
      s.id === target.id
        ? new Solve({
            ...{
              id: s.id,
              sessionId: s.sessionId,
              event: s.event,
              modality: s.modality,
              timeMs: s.timeMs,
              scramble: s.scramble,
              createdAt: s.createdAt,
              updatedAt: s.updatedAt,
            },
            penalty: Penalty.from(PENALTY.DNF),
          })
        : s,
    );
    assertStatsEqual(cache.getStats(), bruteForceStats([...mutated].reverse()));
  });

  test("remove mantiene exactitud incluyendo reajuste de índices", () => {
    const cache = new SessionStatsCache();
    const solves = [];
    for (let i = 0; i < 90; i++) {
      solves.push(makeSolve(12000 + i * 30, null, { createdAt: 4000 + i }));
    }
    cache.load(solves);

    const newestFirst = [...solves].reverse();
    // Borrar el solve que inicia el mejor Ao12 para forzar recomputo.
    const best12 = bestWindowAverage(toEffectiveTimes(newestFirst), 12);
    assert.ok(best12);
    const target = newestFirst[best12.startIndex];

    cache.remove(target.id);
    const remaining = solves.filter((s) => s.id !== target.id);
    assertStatsEqual(cache.getStats(), bruteForceStats([...remaining].reverse()));
  });

  test("secuencia aleatoria de operaciones coincide con fuerza bruta", () => {
    const cache = new SessionStatsCache();
    const baseSolves = [];
    for (let i = 0; i < 70; i++) {
      baseSolves.push(makeSolve(10000 + i * 13, null, { createdAt: 5000 + i }));
    }
    cache.load(baseSolves);

    // Estado en orden oldest-first, igual que baseSolves. bruteForceStats
    // recibe oldest-first y lo invierte internamente.
    const state = [...baseSolves];
    // Semilla determinista para reproducibilidad.
    let seed = 12345;
    const rnd = () => {
      seed = (seed * 9301 + 49297) % 233280;
      return seed / 233280;
    };

    for (let step = 0; step < 60; step++) {
      const op = Math.floor(rnd() * 3);
      if (op === 0) {
        const solve = makeSolve(30000 + step * 7, null, { createdAt: 6000 + step });
        state.push(solve);
        cache.append(solve);
      } else if (op === 1 && state.length > 0) {
        const idx = Math.floor(rnd() * state.length);
        const old = state[idx];
        const penalty =
          rnd() < 0.33 ? PENALTY.DNF : rnd() < 0.5 ? PENALTY.PLUS_TWO : PENALTY.NONE;
        const updated = new Solve({
          id: old.id,
          sessionId: old.sessionId,
          event: old.event,
          modality: old.modality,
          timeMs: old.timeMs,
          scramble: old.scramble,
          penalty: Penalty.from(penalty),
          createdAt: old.createdAt,
          updatedAt: Date.now(),
        });
        state[idx] = updated;
        cache.updatePenalty(old.id, penalty);
      } else if (op === 2 && state.length > 10) {
        const idx = Math.floor(rnd() * state.length);
        const old = state[idx];
        state.splice(idx, 1);
        cache.remove(old.id);
      }
      assertStatsEqual(cache.getStats(), bruteForceStats([...state].reverse()));
    }
  });

  test("globalIndex devuelve índice 1-based coherente", () => {
    const cache = new SessionStatsCache();
    const solves = [];
    for (let i = 0; i < 10; i++) {
      solves.push(makeSolve(10000 + i, null, { createdAt: 100 + i }));
    }
    cache.load(solves);
    assert.equal(cache.globalIndex(0), 10);
    assert.equal(cache.globalIndex(9), 1);
  });

  test("sliceNewest respeta offset y limit", () => {
    const cache = new SessionStatsCache();
    const solves = [];
    for (let i = 0; i < 50; i++) {
      solves.push(makeSolve(10000 + i, null, { createdAt: 200 + i }));
    }
    cache.load(solves);
    const slice = cache.sliceNewest(5, 10);
    assert.equal(slice.length, 10);
    assert.equal(slice[0].createdAt, 244); // 249-5=244
  });
});
