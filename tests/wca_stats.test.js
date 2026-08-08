import { test } from "node:test";
import assert from "node:assert/strict";

import {
    meanOf3,
    averageOfN,
    bestWindowAverage,
    bestSingleEffective,
    globalMean,
    sessionTotal,
    toEffectiveTimes,
} from "../src/domain/stats/wca_stats.js";
import { formatTime } from "../src/utils/solve_format.js";

/** @param {number | null} ms */
const solve = (ms) => ({ effectiveTimeMs: ms });

test("meanOf3 devuelve null con menos de 3 tiempos", () => {
    assert.equal(meanOf3([1000, 2000]), null);
    assert.equal(meanOf3([]), null);
});

test("meanOf3 con un DNF devuelve el literal DNF", () => {
    assert.equal(meanOf3([1000, null, 2000]), "DNF");
});

test("meanOf3 calcula la media de la terna", () => {
    assert.equal(meanOf3([9000, 10000, 11000]), 10000);
});

test("averageOfN lanza con tamaño no soportado", () => {
    assert.throws(() => averageOfN([1000], 4), /Unsupported average size/);
});

test("averageOfN devuelve null si faltan tiempos", () => {
    assert.equal(averageOfN([1000, 2000, 3000, 4000], 5), null);
});

test("averageOfN descarta mejor y peor (regla WCA)", () => {
    const times = [9840, 7920, 8330, 10260, 9640];
    assert.equal(averageOfN(times, 5), 9270);
});

test("averageOfN tolera un DNF contándolo como peor", () => {
    const times = [null, 7920, 8330, 10260, 9640];
    assert.equal(averageOfN(times, 5), 9410);
});

test("averageOfN invalida con dos DNFs", () => {
    const times = [null, null, 8330, 10260, 9640];
    assert.equal(averageOfN(times, 5), null);
});

test("averageOfN respeta tolerancia de DNFs para Ao12", () => {
    const base = Array(10).fill(9000);
    const withOneDnf = [null, ...base, 9500, 9800];
    assert.equal(typeof averageOfN(withOneDnf, 12), "number");
    const withTwoDnfs = [null, null, ...base.slice(0, 8), 9500, 9800, 9700, 9900];
    assert.equal(averageOfN(withTwoDnfs, 12), null);
});

test("bestWindowAverage devuelve la mejor ventana con su índice", () => {
    const times = [11000, 9000, 10000, 12000];
    const best = bestWindowAverage(times, 3);
    assert.deepEqual(best, { value: 10000, startIndex: 0 });
});

test("bestWindowAverage devuelve null con menos solves que la ventana", () => {
    assert.equal(bestWindowAverage([9000, 10000], 5), null);
});

test("bestWindowAverage omite ventanas inválidas", () => {
    const times = [null, null, 9000, 10000, 11000, 12000];
    const best = bestWindowAverage(times, 5);
    assert.deepEqual(best, { value: 11000, startIndex: 1 });
});

test("bestSingleEffective ignora DNFs y devuelve la referencia del Solve", () => {
    const solves = [solve(1200), solve(1500), solve(null)];
    const best = bestSingleEffective(solves);
    assert.equal(best.solve, solves[0]);
    assert.equal(best.effectiveMs, 1200);
});

test("bestSingleEffective devuelve null con solo DNFs", () => {
    assert.equal(bestSingleEffective([solve(null), solve(null)]), null);
});

test("toEffectiveTimes extrae effectiveTimeMs preservando orden", () => {
    const solves = [solve(1200), solve(null), solve(800)];
    assert.deepEqual(toEffectiveTimes(solves), [1200, null, 800]);
});

test("globalMean devuelve null sin solves", () => {
    assert.equal(globalMean([]), null);
});

test("globalMean promedia todos los tiempos sin DNFs", () => {
    assert.equal(globalMean([9000, 10000, 11000]), 10000);
});

test("globalMean con <=12 solves y un DNF elimina el mejor tiempo válido", () => {
    const times = [null, 10000, 11000, 9000];
    assert.equal(globalMean(times), 10500);
});

test("globalMean con <=12 solves y dos DNFs es inválida", () => {
    assert.equal(globalMean([null, null, 9000, 10000]), null);
});

test("globalMean entre 13 y 100 descarta DNFs y promedia el resto", () => {
    const times = [null, null, ...Array(13).fill(10000)];
    assert.equal(globalMean(times), 10000);
});

test("globalMean con >100 aplica tolerancia por bloques", () => {
    const base = Array(100).fill(10000);
    const cincoDnf = [null, null, null, null, null, ...base];
    assert.equal(globalMean(cincoDnf), 10000);

    const tooManyDnf = [...Array(8).fill(null), ...base.slice(0, 100)];
    assert.equal(globalMean(tooManyDnf), null);
});

test("sessionTotal suma tiempos efectivos omitiendo DNFs", () => {
    const solves = [solve(1000), solve(null), solve(2000)];
    assert.equal(sessionTotal(solves), 3000);
});

test("sessionTotal devuelve null sin solves", () => {
    assert.equal(sessionTotal([]), null);
});

test("formatTime formatea tiempos WCA", () => {
    assert.equal(formatTime(12540), "12.54");
    assert.equal(formatTime(890), "0.89");
    assert.equal(formatTime(65570), "1:05.57");
    assert.equal(formatTime(60000), "1:00.00");
    assert.equal(formatTime(null), "DNF");
    assert.equal(formatTime(0), "0.00");
});
