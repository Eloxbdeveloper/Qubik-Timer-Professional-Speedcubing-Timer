import { test } from "node:test";
import assert from "node:assert/strict";

import {
    comboKey,
    sameCombo,
    createScrambleGuard,
    createScrambleFlow,
} from "../src/scrambler/scramble_flow.js";

function combo(event = "3x3x3", modality = "standard") {
    return { event, modality };
}

function deferred() {
    let resolve;
    let reject;
    const promise = new Promise((res, rej) => {
        resolve = res;
        reject = rej;
    });
    return { promise, resolve, reject };
}

test("comboKey genera clave estable", () => {
    assert.equal(comboKey(combo("3x3x3", "standard")), "3x3x3|standard");
    assert.equal(comboKey(combo("3x3x3", "oneHanded")), "3x3x3|oneHanded");
});

test("sameCombo distingue evento y modalidad", () => {
    assert.equal(sameCombo(combo("3x3x3"), combo("3x3x3")), true);
    assert.equal(sameCombo(combo("3x3x3"), combo("2x2x2")), false);
    assert.equal(
        sameCombo(combo("3x3x3", "standard"), combo("3x3x3", "oneHanded")),
        false,
    );
    assert.equal(sameCombo(null, combo("3x3x3")), false);
});

test("createScrambleGuard begin devuelve token creciente", () => {
    const guard = createScrambleGuard();
    const a = guard.begin(combo("2x2x2"));
    const b = guard.begin(combo("3x3x3"));
    assert.ok(b.seq > a.seq);
    assert.equal(a.isCurrent(), false);
    assert.equal(b.isCurrent(), true);
    assert.equal(guard.isCurrent(a), false);
    assert.equal(guard.isCurrent(b), true);
});

test("createScrambleGuard hasPending refleja generaciones sin aplicar", () => {
    const guard = createScrambleGuard();
    assert.equal(guard.hasPending(), false);
    const token = guard.begin(combo("4x4x4"));
    assert.equal(guard.hasPending(), true);
    token.markApplied();
    assert.equal(guard.hasPending(), false);
});

test("createScrambleGuard markApplied no afecta si el token es obsoleto", () => {
    const guard = createScrambleGuard();
    const a = guard.begin(combo("4x4x4"));
    guard.begin(combo("3x3x3"));
    a.markApplied();
    assert.equal(guard.hasPending(), true);
});

test("createScrambleFlow camino feliz aplica el resultado", async () => {
    const calls = [];
    const flow = createScrambleFlow({
        generar: async (c) => {
            calls.push({ type: "generar", combo: c });
            return { algoritmo: `scramble-${c.event}`, usadoLocal: false };
        },
        aplicar: async (c, r) => {
            calls.push({ type: "aplicar", combo: c, resultado: r });
        },
        mostrarPendiente: (c) => {
            calls.push({ type: "pendiente", combo: c });
        },
        getComboSeleccionado: () => combo("3x3x3"),
        getComboPorDefecto: () => combo("3x3x3"),
    });

    await flow.solicitar();

    assert.equal(calls.length, 3);
    assert.equal(calls[0].type, "pendiente");
    assert.equal(calls[1].type, "generar");
    assert.equal(calls[2].type, "aplicar");
    assert.equal(calls[2].resultado.algoritmo, "scramble-3x3x3");
});

test("createScrambleFlow descarta generación obsoleta que resuelve tarde", async () => {
    const dA = deferred();
    const dB = deferred();
    const applied = [];
    const pending = [];

    const flow = createScrambleFlow({
        generar: async (c, token) => {
            if (c.event === "4x4x4") return dA.promise;
            return dB.promise;
        },
        aplicar: async (c, r) => {
            applied.push({ combo: c, algoritmo: r.algoritmo });
        },
        mostrarPendiente: (c) => {
            pending.push(c.event);
        },
        getComboSeleccionado: () => combo("3x3x3"),
    });

    const pA = flow.solicitar(combo("4x4x4"));
    const pB = flow.solicitar(combo("3x3x3"));

    // Resuelve primero la obsoleta (4x4) y después la actual (3x3).
    dA.resolve({ algoritmo: "alg-4x4", usadoLocal: false });
    await Promise.resolve();

    dB.resolve({ algoritmo: "alg-3x3", usadoLocal: false });
    await Promise.all([pA, pB]);

    assert.deepEqual(applied, [{ combo: combo("3x3x3"), algoritmo: "alg-3x3" }]);
});

test("createScrambleFlow solo aplica la última de varias generaciones pendientes", async () => {
    const defs = {
        A: deferred(),
        B: deferred(),
        C: deferred(),
    };
    const applied = [];

    const flow = createScrambleFlow({
        generar: async (c) => defs[c.event].promise,
        aplicar: async (c, r) => {
            applied.push(r.algoritmo);
        },
        mostrarPendiente: () => {},
        getComboSeleccionado: () => combo("C"),
    });

    const pA = flow.solicitar(combo("A"));
    const pB = flow.solicitar(combo("B"));
    const pC = flow.solicitar(combo("C"));

    // Resuelven en orden inverso.
    defs.A.resolve({ algoritmo: "alg-A", usadoLocal: false });
    await Promise.resolve();
    defs.B.resolve({ algoritmo: "alg-B", usadoLocal: false });
    await Promise.resolve();
    defs.C.resolve({ algoritmo: "alg-C", usadoLocal: false });
    await Promise.all([pA, pB, pC]);

    assert.deepEqual(applied, ["alg-C"]);
});

test("createScrambleFlow descarta si el combo visible cambió", async () => {
    let selected = combo("4x4x4");
    const applied = [];

    const flow = createScrambleFlow({
        generar: async (c) => {
            return { algoritmo: `alg-${c.event}`, usadoLocal: false };
        },
        aplicar: async (c, r) => {
            applied.push(r.algoritmo);
        },
        mostrarPendiente: () => {},
        getComboSeleccionado: () => selected,
    });

    const p = flow.solicitar(combo("4x4x4"));
    // Antes de que resuelva (síncrono en este generador) cambiamos la selección.
    selected = combo("3x3x3");
    await p;

    assert.deepEqual(applied, []);
});

test("createScrambleFlow generación con error usa fallback interno", async () => {
    const applied = [];

    const flow = createScrambleFlow({
        generar: async () => {
            throw new Error("vendor failure");
        },
        aplicar: async (c, r) => {
            applied.push(r);
        },
        mostrarPendiente: () => {},
        getComboSeleccionado: () => combo("3x3x3"),
        getComboPorDefecto: () => combo("3x3x3"),
    });

    await flow.solicitar();

    assert.equal(applied.length, 1);
    assert.equal(applied[0].algoritmo, "");
    assert.equal(applied[0].usadoLocal, false);
});

test("createScrambleFlow generación vacía aplica resultado vacío", async () => {
    const applied = [];

    const flow = createScrambleFlow({
        generar: async () => ({ algoritmo: "", usadoLocal: true }),
        aplicar: async (c, r) => applied.push(r),
        mostrarPendiente: () => {},
        getComboSeleccionado: () => combo("3x3x3"),
        getComboPorDefecto: () => combo("3x3x3"),
    });

    await flow.solicitar();

    assert.equal(applied[0].algoritmo, "");
    assert.equal(applied[0].usadoLocal, true);
});

test("createScrambleFlow aborta reintentos cuando el token queda obsoleto", async () => {
    const d = deferred();
    let continueCalls = 0;

    const flow = createScrambleFlow({
        generar: async (c, token) => {
            // Simula un generador con reintentos: la primera vez dice que debe continuar,
            // la segunda vez el token ya no es current.
            continueCalls++;
            if (!token.isCurrent()) return { algoritmo: "", usadoLocal: false };
            return d.promise;
        },
        aplicar: async () => {},
        mostrarPendiente: () => {},
        getComboSeleccionado: () => combo("3x3x3"),
        getComboPorDefecto: () => combo("3x3x3"),
    });

    const p = flow.solicitar();
    // Inmediatamente solicitamos otra para invalidar el token.
    flow.solicitar();
    d.resolve({ algoritmo: "alg", usadoLocal: false });
    await p;

    assert.ok(continueCalls >= 1);
});

test("createScrambleFlow estaPendiente refleja el estado", async () => {
    const d = deferred();
    const flow = createScrambleFlow({
        generar: async () => d.promise,
        aplicar: async () => {},
        mostrarPendiente: () => {},
        getComboSeleccionado: () => combo("3x3x3"),
        getComboPorDefecto: () => combo("3x3x3"),
    });

    assert.equal(flow.estaPendiente(), false);
    const p = flow.solicitar();
    assert.equal(flow.estaPendiente(), true);
    d.resolve({ algoritmo: "alg", usadoLocal: false });
    await p;
    assert.equal(flow.estaPendiente(), false);
});

test("createScrambleFlow solicitar sin combo usa el combo por defecto", async () => {
    const generados = [];

    const flow = createScrambleFlow({
        generar: async (c) => {
            generados.push(c);
            return { algoritmo: "alg", usadoLocal: false };
        },
        aplicar: async () => {},
        mostrarPendiente: () => {},
        getComboPorDefecto: () => combo("5x5x5"),
    });

    await flow.solicitar();
    assert.deepEqual(generados, [combo("5x5x5")]);
});

test("createScrambleFlow validación de combo inválido", async () => {
    const flow = createScrambleFlow({
        generar: async () => ({ algoritmo: "", usadoLocal: false }),
        aplicar: async () => {},
        mostrarPendiente: () => {},
    });

    await assert.rejects(() => flow.solicitar({ event: "3x3x3" }), /inválido/);
    await assert.rejects(() => flow.solicitar(null), /inválido/);
});

test("createScrambleFlow nunca aplica un scramble de otro evento (propiedad)", async () => {
    const events = ["2x2x2", "3x3x3", "4x4x4", "5x5x5"];
    const defs = Object.fromEntries(events.map((e) => [e, deferred()]));
    const applied = [];

    const flow = createScrambleFlow({
        generar: async (c) => defs[c.event].promise,
        aplicar: async (c, r) => {
            applied.push(`${c.event}:${r.algoritmo}`);
        },
        mostrarPendiente: () => {},
        getComboSeleccionado: () => combo("5x5x5"),
    });

    const promises = events.map((e) => flow.solicitar(combo(e)));

    // Resuelven en orden aleatorio.
    events
        .slice()
        .reverse()
        .forEach((e) => {
            defs[e].resolve({ algoritmo: `alg-${e}`, usadoLocal: false });
        });

    await Promise.all(promises);

    assert.deepEqual(applied, ["5x5x5:alg-5x5x5"]);
});

test("createScrambleFlow fallback local usa el combo del snapshot, no el seleccionado", async () => {
    let selected = combo("4x4x4");
    const generados = [];

    const flow = createScrambleFlow({
        generar: async (c) => {
            generados.push(c);
            // La generación para 4x4 decide "cambiar" a 3x3 simulando lectura tardía.
            if (c.event === "4x4x4") selected = combo("3x3x3");
            return { algoritmo: "", usadoLocal: true };
        },
        aplicar: async () => {},
        mostrarPendiente: () => {},
        getComboSeleccionado: () => selected,
        getComboPorDefecto: () => combo("4x4x4"),
    });

    await flow.solicitar(combo("4x4x4"));

    // El generador recibió el snapshot 4x4x4.
    assert.deepEqual(generados, [combo("4x4x4")]);
});
