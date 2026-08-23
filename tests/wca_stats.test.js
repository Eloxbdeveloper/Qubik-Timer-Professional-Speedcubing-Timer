import { test } from "node:test";
import assert from "node:assert/strict";

import {
    meanOf3,
    averageOfN,
    bestWindowAverage,
    bestSingleEffective,
    sessionMean,
    sessionTotal,
    toEffectiveTimes,
} from "../src/domain/stats/wca_stats.js";
import { formatTime, formatAverageTime } from "../src/utils/solve_format.js";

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

test("bestWindowAverage deslizante coincide con fuerza bruta (propiedad)", () => {
    // Generador determinista para reproducibilidad.
    let seed = 42;
    const rnd = () => {
        seed = (seed * 9301 + 49297) % 233280;
        return seed / 233280;
    };

    function bruteBestWindow(times, n) {
        let best = null;
        for (let start = 0; start + n <= times.length; start++) {
            const value = averageOfN(times.slice(start, start + n), n);
            if (value === null) continue;
            if (best === null || value < best.value) {
                best = { value, startIndex: start };
            }
        }
        return best;
    }

    for (let run = 0; run < 200; run++) {
        const len = Math.floor(rnd() * 150) + 3;
        const times = Array.from({ length: len }, () =>
            rnd() < 0.12 ? null : Math.floor(rnd() * 60000) + 1000,
        );
        for (const n of [3, 5, 12, 25, 50, 100]) {
            if (len < n) continue;
            const sliding = bestWindowAverage(times, n);
            const brute = bruteBestWindow(times, n);
            assert.deepEqual(
                sliding,
                brute,
                `mismatch len=${len} n=${n} run=${run}`,
            );
        }
    }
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

test("sessionMean devuelve null sin solves", () => {
    assert.equal(sessionMean([]), null);
});

test("sessionMean promedia todos los tiempos con <5 solves", () => {
    assert.equal(sessionMean([9000, 10000, 11000]), 10000);
    assert.equal(sessionMean([9000, 10000, 11000, 12000]), 10500);
});

test("sessionMean con 5 solves aplica el mismo recorte que Ao5", () => {
    const times = [9840, 7920, 8330, 10260, 9640];
    assert.equal(sessionMean(times), 9270);
});

test("sessionMean con 5 solves y un DNF lo cuenta como peor (igual que Ao5)", () => {
    const times = [null, 7920, 8330, 10260, 9640];
    assert.equal(sessionMean(times), 9410);
});

test("sessionMean con <5 solves y un DNF es DNF (sin recorte disponible)", () => {
    assert.equal(sessionMean([null, 9000, 10000, 11000]), "DNF");
});

test("sessionMean con 5 solves y dos DNFs es DNF", () => {
    const times = [null, null, 8330, 10260, 9640];
    assert.equal(sessionMean(times), "DNF");
});

test("sessionMean aplica la regla 5% (recorte de 2) en una sesión de 25", () => {
    const base = Array(23).fill(9000);
    assert.equal(sessionMean([null, null, ...base]), 9000);
    const tooManyDnf = [null, null, null, ...base.slice(0, 22)];
    assert.equal(sessionMean(tooManyDnf), "DNF");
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
    assert.equal(formatTime(65570), "01:05.57");
    assert.equal(formatTime(60000), "01:00.00");
    assert.equal(formatTime(null), "DNF");
    assert.equal(formatTime(0), "0.00");
});

test("formatAverageTime redondea a la centésima (los individuales truncan)", () => {
    assert.equal(formatAverageTime(1254), "1.25");
    assert.equal(formatAverageTime(1256), "1.26");
    assert.equal(formatAverageTime(9995), "10.00");
    assert.equal(formatTime(9995), "9.99");
    assert.equal(formatAverageTime(null), "DNF");
});
