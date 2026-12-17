import { test } from "node:test";
import assert from "node:assert/strict";

import { createStackmatDecoder } from "../src/domain/stackmat/uart_decoder.js";
import { encodePacket } from "../src/domain/stackmat/packet.js";
import { synthesize } from "./helpers/stackmat_signal.js";

const SEQUENCE = [
    encodePacket("I", 0, 6),
    encodePacket("A", 0, 6),
    encodePacket(" ", 1234, 6),
    encodePacket(" ", 5678, 6),
    encodePacket("S", 9876, 6),
];
const EXPECTED = [
    { status: "I", ms: 0 },
    { status: "A", ms: 0 },
    { status: " ", ms: 1234 },
    { status: " ", ms: 5678 },
    { status: "S", ms: 9876 },
];

function decode(samples, sampleRate, chunk = 128) {
    const packets = [];
    const infos = [];
    const decoder = createStackmatDecoder({
        sampleRate,
        onPacket: (p, info) => {
            packets.push({ status: p.status, ms: p.ms });
            infos.push(info);
        },
    });
    for (let i = 0; i < samples.length; i += chunk) decoder.push(samples.subarray(i, i + chunk));
    return { packets, infos };
}

for (const sampleRate of [44100, 48000]) {
    for (const inverted of [false, true]) {
        test(`decodifica una secuencia limpia a ${sampleRate} Hz, invertida=${inverted}`, () => {
            const { packets, infos } = decode(synthesize(SEQUENCE, { sampleRate, inverted }), sampleRate);
            assert.deepEqual(packets, EXPECTED);
            assert.ok(infos.every((i) => i.inverted === inverted));
        });
    }
}

test("decodifica paquetes de 9 bytes (centésimas)", () => {
    const seq = [encodePacket(" ", 4560, 5), encodePacket("S", 12340, 5)];
    const { packets } = decode(synthesize(seq), 44100);
    assert.deepEqual(packets, [
        { status: " ", ms: 4560 },
        { status: "S", ms: 12340 },
    ]);
});

test("decodifica con amplitudes de 0.5 a 0.003", () => {
    for (const amplitude of [0.5, 0.1, 0.02, 0.003]) {
        const { packets } = decode(synthesize(SEQUENCE, { amplitude }), 44100);
        assert.deepEqual(packets, EXPECTED, `amplitud ${amplitude}`);
    }
});

test("decodifica con acoplamiento AC (paso-alto 2 a 100 Hz)", () => {
    for (const highpassHz of [2, 20, 100]) {
        for (const inverted of [false, true]) {
            const samples = synthesize(SEQUENCE, { highpassHz, inverted });
            assert.deepEqual(decode(samples, 44100).packets, EXPECTED, `${highpassHz} Hz inv=${inverted}`);
        }
    }
});

test("decodifica con ruido moderado", () => {
    const samples = synthesize(SEQUENCE, { sampleRate: 48000, amplitude: 0.5, noise: 0.05, highpassHz: 20 });
    assert.deepEqual(decode(samples, 48000).packets, EXPECTED);
});

test("el tamaño del bloque de audio no cambia el resultado", () => {
    const samples = synthesize(SEQUENCE, { sampleRate: 48000 });
    for (const chunk of [1, 37, 128, 1024]) {
        assert.deepEqual(decode(samples, 48000, chunk).packets, EXPECTED, `bloque ${chunk}`);
    }
});

test("ruido puro y silencio no producen paquetes", () => {
    const noise = synthesize([], { noise: 0.2, leadMs: 3000 });
    assert.deepEqual(decode(noise, 44100).packets, []);
    assert.deepEqual(decode(new Float32Array(44100), 44100).packets, []);
});

test("recupera la sincronía tras ruido en medio de la secuencia", () => {
    const junk = synthesize([], { noise: 0.3, leadMs: 200, seed: 7 });
    const a = synthesize(SEQUENCE.slice(0, 2));
    const b = synthesize(SEQUENCE.slice(2));
    const all = new Float32Array(a.length + junk.length + b.length);
    all.set(a, 0);
    all.set(junk, a.length);
    all.set(b, a.length + junk.length);
    const { packets } = decode(all, 44100);
    assert.deepEqual(packets, EXPECTED);
});

test("onByte entrega cada byte recibido, también los de paquetes inválidos", () => {
    const bytes = [];
    const bad = encodePacket("S", 1234, 6);
    bad[7] += 1; // checksum roto: no hay paquete, pero los bytes sí llegan
    const decoder = createStackmatDecoder({
        sampleRate: 44100,
        onPacket: () => assert.fail("no debe haber paquete"),
        onByte: (b, info) => !info.inverted && bytes.push(b),
    });
    decoder.push(synthesize([bad], { sampleRate: 44100 }));
    assert.deepEqual(bytes, bad);
});

test("decodifica paquetes con final LF CR (capturado en un timer QY Toys real)", () => {
    const flip = (p) => [...p.slice(0, -2), 10, 13];
    const seq = [flip(encodePacket("I", 0, 6)), flip(encodePacket(" ", 2500, 6)), flip(encodePacket("S", 8765, 6))];
    for (const inverted of [false, true]) {
        const { packets } = decode(synthesize(seq, { inverted }), 44100);
        assert.deepEqual(packets, [
            { status: "I", ms: 0 },
            { status: " ", ms: 2500 },
            { status: "S", ms: 8765 },
        ]);
    }
});
