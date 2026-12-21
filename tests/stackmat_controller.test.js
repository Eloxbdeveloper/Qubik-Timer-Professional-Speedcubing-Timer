import { test } from "node:test";
import assert from "node:assert/strict";

import { createStackmatController, describeStatus } from "../src/scrambler/stackmat_controller.js";
import { AUDIO_STATE } from "../src/infrastructure/browser/stackmat_audio.js";

const base = { enabled: true, audioState: AUDIO_STATE.LISTENING, connected: false, everConnected: false, digits: 6, signalPresent: false, listeningMs: 0 };

test("describeStatus: cada estado visible", () => {
    assert.equal(describeStatus({ ...base, enabled: false }).text, "");
    assert.equal(describeStatus({ ...base, audioState: AUDIO_STATE.DENIED }).tone, "error");
    assert.equal(describeStatus({ ...base, audioState: AUDIO_STATE.MISSING }).tone, "error");
    assert.equal(describeStatus({ ...base, audioState: AUDIO_STATE.SUSPENDED }).text, "Click to activate Stackmat");
    assert.equal(describeStatus(base).text, "Listening…");
    assert.equal(describeStatus({ ...base, signalPresent: true, listeningMs: 500 }).text, "Listening…");
    assert.equal(describeStatus({ ...base, signalPresent: true, listeningMs: 5000 }).text, "Signal unreadable");
    assert.equal(describeStatus({ ...base, connected: true }).text, "Connected (3 decimals)");
    assert.equal(describeStatus({ ...base, connected: true, digits: 5 }).text, "Connected (2 decimals)");
    assert.equal(describeStatus({ ...base, everConnected: true }).text, "Timer disconnected");
});

function setup() {
    let t = 0;
    let hooks;
    let tickFn = () => {};
    const calls = [];
    const createAudio = (h) => {
        hooks = h;
        return {
            start: async (id) => (calls.push(["start", id]), h.onState(AUDIO_STATE.LISTENING), { ok: true }),
            stop: async () => (calls.push(["stop"]), h.onState(AUDIO_STATE.STOPPED)),
            resume: async () => true,
            listInputs: async () => [],
        };
    };
    const controller = createStackmatController({ now: () => t, createAudio, setInterval: (fn) => ((tickFn = fn), 1), clearInterval: () => {} });
    const events = [];
    controller.on((e) => events.push(e));
    return { controller, tick: () => tickFn(), hooks: () => hooks, events, calls, advance: (ms) => (t += ms) };
}

test("controlador: paquetes válidos conectan y se guardan en el log", async () => {
    const { controller, hooks, events, advance } = setup();
    await controller.enable("dev1");
    assert.equal(controller.describe().text, "Listening…");
    advance(10);
    hooks().onPacket({ status: "I", ms: 0, digits: 6 }, { inverted: true });
    const snap = controller.snapshot();
    assert.equal(snap.connected, true);
    assert.equal(snap.inverted, true);
    assert.equal(controller.describe().text, "Connected (3 decimals)");
    assert.ok(events.some((e) => e.type === "connection" && e.connected));
    assert.match(controller.getLog(), /ms,status,time_ms,digits,polarity\n10,I,0,6,inv$/);
    assert.match(controller.getLog(), /^capture: sampleRate=\?/);
});

test("controlador: una solve produce un solo stopped y disable limpia", async () => {
    const { controller, hooks, events, calls } = setup();
    await controller.enable();
    for (const [s, ms] of [["A", 0], [" ", 100], ["S", 4321], ["S", 4321]]) hooks().onPacket({ status: s, ms, digits: 6 }, { inverted: false });
    assert.deepEqual(events.filter((e) => e.type === "stopped"), [{ type: "stopped", ms: 4321 }]);
    await controller.disable();
    assert.equal(controller.describe().text, "");
    assert.deepEqual(calls.at(-1), ["stop"]);
});

test("controlador: la desconexión se detecta con el reloj", async () => {
    const { controller, hooks, advance, tick } = setup();
    await controller.enable();
    hooks().onPacket({ status: "I", ms: 0, digits: 6 }, { inverted: false });
    advance(1500);
    tick();
    assert.equal(controller.snapshot().connected, false);
    assert.equal(controller.describe().text, "Timer disconnected");
});
