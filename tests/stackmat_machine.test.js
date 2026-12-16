import { test } from "node:test";
import assert from "node:assert/strict";

import { createStackmatMachine, DISCONNECT_MS } from "../src/domain/stackmat/stackmat_machine.js";

function setup(options = {}) {
    let t = 0;
    const events = [];
    const machine = createStackmatMachine({ now: () => t, onEvent: (e) => events.push(e), ...options });
    const feed = (status, ms = 0) => machine.feed({ status, ms, digits: 6 });
    const types = () => events.map((e) => e.type);
    return { machine, events, feed, types, advance: (ms) => (t += ms) };
}

test("flujo normal: una sola solve guardada con el ms del paquete S", () => {
    const { feed, events, types } = setup();
    feed("I");
    feed("C");
    feed("A");
    feed(" ", 0);
    feed(" ", 1500);
    feed(" ", 9000);
    feed("S", 9876);
    assert.deepEqual(types(), ["connection", "reset", "hands", "ready", "running", "running", "running", "stopped"]);
    assert.deepEqual(events.at(-1), { type: "stopped", ms: 9876 });
    assert.equal(events.find((e) => e.type === "running").first, true);
});

test("el paquete S repetido guarda una sola vez", () => {
    const { feed, types } = setup();
    feed("A");
    feed(" ", 100);
    for (let i = 0; i < 20; i++) feed("S", 5000);
    assert.equal(types().filter((x) => x === "stopped").length, 1);
});

test("conectar con el timer ya en S no guarda nada", () => {
    const { feed, types } = setup();
    feed("S", 7000);
    feed("S", 7000);
    assert.equal(types().includes("stopped"), false);
});

test("un reset permite guardar la siguiente solve", () => {
    const { feed, types } = setup();
    feed("A");
    feed(" ", 10);
    feed("S", 2000);
    feed("I");
    feed("A");
    feed(" ", 10);
    feed("S", 3000);
    assert.equal(types().filter((x) => x === "stopped").length, 2);
});

test("L/R/C tras S no guarda de nuevo, y S no se vuelve a guardar al quitar las manos", () => {
    const { feed, types } = setup();
    feed("A");
    feed(" ", 10);
    feed("S", 4000);
    feed("L", 4000);
    feed("C", 4000);
    feed("S", 4000);
    assert.equal(types().filter((x) => x === "stopped").length, 1);
});

test("L/R/C que tapa al S justo tras correr cuenta como detenido", () => {
    const { feed, events } = setup();
    feed("A");
    feed(" ", 3000);
    feed("C", 3210);
    feed("C", 3210);
    const stops = events.filter((e) => e.type === "stopped");
    assert.deepEqual(stops, [{ type: "stopped", ms: 3210 }]);
});

test("conectar a mitad de solve sigue y guarda el tiempo del timer", () => {
    const { feed, events } = setup();
    feed(" ", 2500);
    feed("S", 6000);
    assert.deepEqual(events.filter((e) => e.type === "stopped"), [{ type: "stopped", ms: 6000 }]);
});

test("desconexión a más de 1 s y reconexión en S sin guardar", () => {
    const { machine, feed, advance, events } = setup();
    feed("A");
    feed(" ", 100);
    advance(DISCONNECT_MS);
    machine.tick();
    assert.equal(events.some((e) => e.type === "connection" && !e.connected), false);
    advance(1);
    machine.tick();
    assert.deepEqual(events.at(-1), { type: "connection", connected: false });
    feed("S", 8000); // vuelve ya detenido: no es una solve vista
    assert.equal(events.some((e) => e.type === "stopped"), false);
    assert.deepEqual(events.at(-1), { type: "connection", connected: true });
});

test("inspección: el primer disparo solo arranca la inspección; el segundo inicia la solve", () => {
    const { machine, feed, types, events } = setup({ inspection: true });
    feed("I");
    feed("A");
    feed(" ", 0); // primer disparo
    feed(" ", 800);
    feed("S", 900); // se detiene el timer del ciclo de inspección
    feed("I");
    feed("A");
    feed(" ", 0); // segundo disparo: solve real
    feed(" ", 1200);
    feed("S", 5432);
    assert.deepEqual(types().filter((x) => x.startsWith("inspection")), ["inspection-start", "inspection-end"]);
    assert.deepEqual(events.filter((e) => e.type === "stopped"), [{ type: "stopped", ms: 5432 }]);
    // Durante el ciclo de inspección no hay running ni stopped
    const startIdx = types().indexOf("inspection-start");
    const endIdx = types().indexOf("inspection-end");
    assert.deepEqual(types().slice(startIdx, endIdx).filter((x) => x === "running" || x === "stopped"), []);
    assert.equal(typeof machine.cancelInspection, "function");
});

test("inspección: cancelarla devuelve al primer disparo", () => {
    const { machine, feed, types } = setup({ inspection: true });
    feed("A");
    feed(" ", 0);
    feed("S", 300);
    machine.cancelInspection();
    feed("I");
    feed("A");
    feed(" ", 0);
    assert.equal(types().filter((x) => x === "inspection-start").length, 2);
});

test("sin inspección el primer disparo es la solve", () => {
    const { feed, types } = setup({ inspection: false });
    feed("A");
    feed(" ", 0);
    feed("S", 4000);
    assert.equal(types().includes("inspection-start"), false);
    assert.equal(types().at(-1), "stopped");
});

test("Stackmat Gen 4 real: al parar pasa de ' ' a I con el tiempo final y se guarda una vez", () => {
    // Secuencia tomada del registro de un timer real (1.761 s)
    const { feed, events, types } = setup();
    feed("I", 2510); // conecta mostrando el tiempo anterior: no es una solve
    feed("I", 2510);
    feed("I", 0); // reset
    feed(" ", 22);
    feed(" ", 1699);
    feed("I", 1761); // parada
    feed("I", 1761);
    feed("I", 1761);
    assert.deepEqual(events.filter((e) => e.type === "stopped"), [{ type: "stopped", ms: 1761 }]);
    assert.deepEqual(types().filter((x) => x === "reset"), ["reset"]);
    feed("I", 0); // reset: permite la siguiente
    feed(" ", 67);
    feed("I", 1752);
    assert.deepEqual(events.filter((e) => e.type === "stopped").map((e) => e.ms), [1761, 1752]);
});

test("Gen 4 real: conectar mostrando un tiempo no guarda y el reset se emite una vez", () => {
    const { feed, types } = setup();
    feed("I", 1761);
    feed("I", 1761);
    assert.equal(types().includes("stopped"), false);
    feed("I", 0);
    feed("I", 0);
    assert.deepEqual(types().filter((x) => x === "reset"), ["reset"]);
});

test("Gen 4 real con inspección: el primer ciclo se ignora y el segundo se guarda", () => {
    const { feed, types, events } = setup({ inspection: true });
    feed("I", 0);
    feed(" ", 50); // primer disparo: inspección
    feed("I", 900); // el timer se detiene
    feed("I", 0); // reset
    feed(" ", 50); // segundo disparo: solve
    feed(" ", 2000);
    feed("I", 3456);
    assert.deepEqual(types().filter((x) => x.startsWith("inspection")), ["inspection-start", "inspection-end"]);
    assert.deepEqual(events.filter((e) => e.type === "stopped"), [{ type: "stopped", ms: 3456 }]);
});

test("reset con el tiempo corriendo emite reset y no guarda; la siguiente solve sí", () => {
    const { feed, events, types } = setup();
    feed("I", 0);
    feed(" ", 50);
    feed(" ", 900);
    feed("I", 0); // reset pulsado en plena solve
    assert.equal(types().filter((x) => x === "reset").length, 2);
    assert.equal(types().includes("stopped"), false);
    feed(" ", 40);
    feed("I", 1500);
    assert.deepEqual(events.filter((e) => e.type === "stopped"), [{ type: "stopped", ms: 1500 }]);
});
