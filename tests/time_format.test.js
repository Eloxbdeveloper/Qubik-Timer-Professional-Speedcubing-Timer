import { test } from "node:test";
import assert from "node:assert/strict";

import {
    parseToMs,
    parseManualEntry,
} from "../src/utils/time_format.js";

test("parseToMs interpreta enteros como centésimas por defecto (csTimer)", () => {
    assert.equal(parseToMs("123"), 1230);
    assert.equal(parseToMs("1234"), 12340);
    assert.equal(parseToMs("45"), 450);
});

test("parseToMs interpreta enteros como segundos con unit=seconds", () => {
    assert.equal(parseToMs("123", "seconds"), 123000);
    assert.equal(parseToMs("45", "seconds"), 45000);
});

test("parseToMs interpreta enteros como milisegundos con unit=milliseconds", () => {
    assert.equal(parseToMs("123", "milliseconds"), 123);
    assert.equal(parseToMs("45", "milliseconds"), 45);
});

test("parseToMs ignora la unidad en decimales y formatos con dos puntos", () => {
    assert.equal(parseToMs("12.3", "centiseconds"), 12300);
    assert.equal(parseToMs("12.3", "seconds"), 12300);
    assert.equal(parseToMs("1:02.45", "centiseconds"), 62450);
    assert.equal(parseToMs("2:25", "centiseconds"), 145000);
    assert.equal(parseToMs("1:00:00", "centiseconds"), 3600000);
    assert.equal(parseToMs(".58", "centiseconds"), 580);
});

test("parseToMs rechaza formatos inválidos", () => {
    assert.equal(parseToMs(""), null);
    assert.equal(parseToMs("abc"), null);
    assert.equal(parseToMs("12:34:56:78"), null);
    assert.equal(parseToMs(null), null);
});

test("parseManualEntry aplica la unidad por defecto (centésimas)", () => {
    assert.deepEqual(parseManualEntry("123"), { timeMs: 1230, penalty: null });
    assert.deepEqual(parseManualEntry("12.34"), { timeMs: 12340, penalty: null });
});

test("parseManualEntry propaga la unidad configurada", () => {
    assert.deepEqual(parseManualEntry("123", "seconds"), { timeMs: 123000, penalty: null });
    assert.deepEqual(parseManualEntry("123", "milliseconds"), { timeMs: 123, penalty: null });
});

test("parseManualEntry maneja DNF y +2", () => {
    assert.deepEqual(parseManualEntry("DNF"), { timeMs: 0, penalty: "DNF" });
    assert.deepEqual(parseManualEntry("123+2"), { timeMs: 1230, penalty: "+2" });
    assert.equal(parseManualEntry("+2"), null);
});

test("parseManualEntry respeta el límite de 1 hora", () => {
    assert.equal(parseManualEntry("360001", "seconds"), null);
    assert.equal(parseManualEntry("3600010", "centiseconds"), null);
    assert.equal(parseManualEntry("3600", "seconds").timeMs, 3600000);
});
