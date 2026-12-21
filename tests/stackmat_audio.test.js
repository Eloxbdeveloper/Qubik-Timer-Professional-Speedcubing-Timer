import { test } from "node:test";
import assert from "node:assert/strict";

import { createStackmatAudio, AUDIO_STATE } from "../src/infrastructure/browser/stackmat_audio.js";
import { encodePacket } from "../src/domain/stackmat/packet.js";
import { synthesize } from "./helpers/stackmat_signal.js";

function fakeEnv({ denyWith = null, contextState = "running" } = {}) {
    const calls = { constraints: null, closed: 0, stopped: 0, node: null };
    class FakeContext {
        sampleRate = 48000;
        state = contextState;
        destination = {};
        audioWorklet = { addModule: async () => {} };
        createMediaStreamSource() {
            return { connect() {} };
        }
        createGain() {
            return { gain: {}, connect() {} };
        }
        async resume() {
            this.state = "running";
        }
        async close() {
            calls.closed++;
        }
    }
    class FakeNode {
        port = {};
        constructor() {
            calls.node = this;
        }
        connect() {}
    }
    const mediaDevices = {
        getUserMedia: async (constraints) => {
            calls.constraints = constraints;
            if (denyWith) throw Object.assign(new Error("x"), { name: denyWith });
            return {
                getTracks: () => [{ stop: () => calls.stopped++ }],
                getAudioTracks: () => [
                    { getSettings: () => ({ deviceId: "d1", echoCancellation: false, noiseSuppression: false, autoGainControl: false }) },
                ],
            };
        },
        enumerateDevices: async () => [
            { kind: "audioinput", deviceId: "d1", label: "USB Audio" },
            { kind: "videoinput", deviceId: "v1", label: "Cam" },
            { kind: "audioinput", deviceId: "d2", label: "" },
        ],
    };
    return { env: { mediaDevices, AudioContext: FakeContext, AudioWorkletNode: FakeNode, workletUrl: "x" }, calls };
}

test("pide el micrófono sin filtros y con el dispositivo exacto", async () => {
    const { env, calls } = fakeEnv();
    const audio = createStackmatAudio({ onPacket() {}, env });
    const result = await audio.start("d1");
    assert.equal(result.ok, true);
    assert.equal(result.sampleRate, 48000);
    assert.equal(result.filtersOff, true);
    assert.deepEqual(calls.constraints.audio, {
        deviceId: { exact: "d1" },
        channelCount: 1,
        echoCancellation: false,
        noiseSuppression: false,
        autoGainControl: false,
    });
    assert.equal(audio.state, AUDIO_STATE.LISTENING);
});

test("los bloques del worklet llegan al decodificador y emiten paquetes y nivel", async () => {
    const { env, calls } = fakeEnv();
    const packets = [];
    const levels = [];
    let t = 0;
    env.now = () => (t += 50);
    const audio = createStackmatAudio({ onPacket: (p) => packets.push(p.status + p.ms), onLevel: (l) => levels.push(l), env });
    await audio.start();
    const samples = synthesize([encodePacket("S", 4321, 6), encodePacket("I", 0, 6)], { sampleRate: 48000 });
    for (let i = 0; i < samples.length; i += 128) calls.node.port.onmessage({ data: samples.subarray(i, i + 128) });
    assert.deepEqual(packets, ["S4321", "I0"]);
    assert.ok(levels.length > 0 && levels[0].peak > 0.4);
});

test("sin permiso o dispositivo ausente informa el estado y limpia", async () => {
    for (const [name, state] of [
        ["NotAllowedError", AUDIO_STATE.DENIED],
        ["OverconstrainedError", AUDIO_STATE.MISSING],
        ["Boom", AUDIO_STATE.ERROR],
    ]) {
        const { env, calls } = fakeEnv({ denyWith: name });
        const states = [];
        const audio = createStackmatAudio({ onPacket() {}, onState: (s) => states.push(s), env });
        const result = await audio.start("d9");
        assert.equal(result.ok, false);
        assert.equal(audio.state, state);
        assert.equal(calls.closed, 1);
    }
});

test("contexto suspendido hasta un gesto, y stop libera pistas y contexto", async () => {
    const { env, calls } = fakeEnv({ contextState: "suspended" });
    const audio = createStackmatAudio({ onPacket() {}, env });
    // resume() de la prueba lo pone en marcha; simula un navegador que lo rechaza
    env.AudioContext.prototype.resume = async function () {};
    await audio.start();
    assert.equal(audio.state, AUDIO_STATE.SUSPENDED);
    env.AudioContext.prototype.resume = async function () {
        this.state = "running";
    };
    assert.equal(await audio.resume(), true);
    assert.equal(audio.state, AUDIO_STATE.LISTENING);
    await audio.stop();
    assert.equal(calls.stopped, 1);
    assert.equal(calls.closed, 1);
    assert.equal(audio.state, AUDIO_STATE.STOPPED);
});

test("sin soporte del navegador devuelve unsupported", async () => {
    const audio = createStackmatAudio({ onPacket() {}, env: { mediaDevices: {}, AudioContext: null, AudioWorkletNode: null } });
    assert.deepEqual(await audio.start(), { ok: false, reason: "unsupported" });
});

test("listInputs filtra entradas de audio y pone nombre a las sin etiqueta", async () => {
    const { env } = fakeEnv();
    const audio = createStackmatAudio({ onPacket() {}, env });
    assert.deepEqual(await audio.listInputs(), [
        { deviceId: "d1", label: "USB Audio" },
        { deviceId: "d2", label: "Input 2" },
    ]);
});
