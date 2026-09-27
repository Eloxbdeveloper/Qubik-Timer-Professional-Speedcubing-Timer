import { test } from "node:test";
import assert from "node:assert/strict";

import {
    parseToMs,
    parseManualEntry,
} from "../src/utils/time_format.js";

test("parseToMs: 1-2 dígitos se interpretan como segundos", () => {
    assert.equal(parseToMs("1"), 1000);
    assert.equal(parseToMs("90"), 90000);
    assert.equal(parseToMs("99"), 99000);
});

test("parseToMs: 3-4 dígitos se interpretan como centésimas sin punto", () => {
    assert.equal(parseToMs("100"), 1000);
    assert.equal(parseToMs("178"), 1780);
    assert.equal(parseToMs("1000"), 10000);
    assert.equal(parseToMs("9999"), 99990);
});

test("parseToMs: 5+ dígitos se agrupan MM:SS.CS (derecha a izquierda)", () => {
    assert.equal(parseToMs("10000"), 60000);
    assert.equal(parseToMs("100000"), 600000);
    assert.equal(parseToMs("255600"), 1556000);
    assert.equal(parseToMs("600000"), 3600000);
});

test("parseToMs: el cero a la izquierda indica un decimal sub-segundo", () => {
    assert.equal(parseToMs("02"), 200);
    assert.equal(parseToMs("05"), 500);
    assert.equal(parseToMs("023"), 230);
    assert.equal(parseToMs("099"), 990);
    assert.equal(parseToMs("00100"), 10);
});

test("parseToMs: decimales y formatos con dos puntos no cambian", () => {
    assert.equal(parseToMs("12.34"), 12340);
    assert.equal(parseToMs("12.3"), 12300);
    assert.equal(parseToMs("1:02.45"), 62450);
    assert.equal(parseToMs("2:25"), 145000);
    assert.equal(parseToMs("1:00:00"), 3600000);
    assert.equal(parseToMs(".58"), 580);
});

test("parseToMs rechaza formatos inválidos", () => {
    assert.equal(parseToMs(""), null);
    assert.equal(parseToMs("abc"), null);
    assert.equal(parseToMs("12:34:56:78"), null);
    assert.equal(parseToMs(null), null);
});

test("parseManualEntry devuelve el DTO de tiempo con la regla Stackmat", () => {
    assert.deepEqual(parseManualEntry("1"), { timeMs: 1000, penalty: null });
    assert.deepEqual(parseManualEntry("02"), { timeMs: 200, penalty: null });
    assert.deepEqual(parseManualEntry("90"), { timeMs: 90000, penalty: null });
    assert.deepEqual(parseManualEntry("100"), { timeMs: 1000, penalty: null });
    assert.deepEqual(parseManualEntry("255600"), { timeMs: 1556000, penalty: null });
    assert.deepEqual(parseManualEntry("12.34"), { timeMs: 12340, penalty: null });
});

test("parseManualEntry rechaza DNF y +2 (penalización solo desde el archivador)", () => {
    assert.equal(parseManualEntry("DNF"), null);
    assert.equal(parseManualEntry("+2"), null);
    assert.equal(parseManualEntry("12.34+2"), null);
    assert.equal(parseManualEntry("90+2"), null);
});

test("parseManualEntry rechaza el tiempo 0", () => {
    assert.equal(parseManualEntry("0"), null);
    assert.equal(parseManualEntry("00"), null);
    assert.equal(parseManualEntry("000"), null);
});

test("parseManualEntry respeta el límite de 99:59:59.99", () => {
    assert.deepEqual(parseManualEntry("600000"), { timeMs: 3600000, penalty: null });
    assert.deepEqual(parseManualEntry("1:00:00"), { timeMs: 3600000, penalty: null });
    assert.deepEqual(parseManualEntry("1:00:01"), { timeMs: 3601000, penalty: null });
    assert.deepEqual(parseManualEntry("600001"), { timeMs: 3600010, penalty: null });
    assert.deepEqual(parseManualEntry("3600010"), { timeMs: 21600100, penalty: null });
    // Límite superior 99:59:59.99
    assert.deepEqual(parseManualEntry("99:59:59.99"), { timeMs: 359999990, penalty: null });
    assert.equal(parseManualEntry("100:00:00.00"), null);
    assert.equal(parseManualEntry("99:59:59.991"), null);
    assert.equal(parseManualEntry("100:00:00"), null);
});
