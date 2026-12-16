import { test } from "node:test";
import assert from "node:assert/strict";

import { parsePacket, encodePacket } from "../src/domain/stackmat/packet.js";
import { synthesize } from "./helpers/stackmat_signal.js";

const ascii = (s) => [...s].map((c) => c.charCodeAt(0));

test("parsePacket: 10 bytes (Gen 4/5) con milésimas", () => {
    // S 0 12 345 → 12.345 s; checksum 64 + (0+1+2+3+4+5)
    const bytes = [...ascii("S012345"), 64 + 15, 13, 10];
    assert.deepEqual(parsePacket(bytes), { status: "S", ms: 12345, digits: 6 });
});

test("parsePacket: 9 bytes (Gen 2/clones) con centésimas", () => {
    const bytes = [...ascii("S01234"), 64 + 10, 13, 10];
    assert.deepEqual(parsePacket(bytes), { status: "S", ms: 12340, digits: 5 });
});

test("parsePacket: minutos y todos los estados", () => {
    const p = parsePacket(encodePacket("A", 125678, 6));
    assert.deepEqual(p, { status: "A", ms: 125678, digits: 6 });
    for (const s of ["I", "A", " ", "S", "L", "R", "C"]) {
        assert.equal(parsePacket(encodePacket(s, 1000, 6)).status, s);
    }
});

test("parsePacket: rechaza checksum, longitud, estado, dígitos y terminador inválidos", () => {
    const good = encodePacket("S", 9876, 6);
    assert.ok(parsePacket(good));
    assert.equal(parsePacket([...good.slice(0, 7), good[7] + 1, 13, 10]), null);
    assert.equal(parsePacket(good.slice(0, 8)), null);
    assert.equal(parsePacket([...ascii("X"), ...good.slice(1)]), null);
    assert.equal(parsePacket([good[0], 65, ...good.slice(2)]), null);
    assert.equal(parsePacket([...good.slice(0, 8), 10, 10]), null);
    assert.equal(parsePacket(null), null);
});

test("encodePacket/parsePacket: ida y vuelta con ambos formatos", () => {
    for (const ms of [0, 10, 999, 1000, 9990, 59999, 61230, 599990]) {
        assert.equal(parsePacket(encodePacket("S", ms, 6)).ms, ms);
        assert.equal(parsePacket(encodePacket("S", ms, 5)).ms, Math.floor(ms / 10) * 10);
    }
});

test("synthesize: longitud y polaridad de la señal", () => {
    const packet = encodePacket("I", 0, 6);
    const normal = synthesize([packet], { sampleRate: 48000 });
    const inverted = synthesize([packet], { sampleRate: 48000, inverted: true });
    assert.equal(normal.length, inverted.length);
    assert.equal(normal[0], 0.5); // reposo = 1 lógico
    assert.equal(inverted[0], 0);
    // 10 bytes × 10 bits + reposo inicial 60 bits + 120 bits de hueco, a 40 muestras/bit
    assert.equal(normal.length, (100 + 60 + 120) * 40);
});

test("parsePacket: acepta el final LF CR de un Stackmat real (captura Gen 4)", () => {
    // Bytes capturados: I 000000, checksum 0x40, 0x0a 0x0d
    const real = [0x49, 0x30, 0x30, 0x30, 0x30, 0x30, 0x30, 0x40, 0x0a, 0x0d];
    assert.deepEqual(parsePacket(real), { status: "I", ms: 0, digits: 6 });
    const swapped = encodePacket("S", 4321, 6);
    [swapped[swapped.length - 2], swapped[swapped.length - 1]] = [10, 13];
    assert.deepEqual(parsePacket(swapped), { status: "S", ms: 4321, digits: 6 });
});
