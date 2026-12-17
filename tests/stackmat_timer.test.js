/*
   STACKMAT + TIMER — integración de timer.js con los eventos del Stackmat.
   Mismo montaje que timer_events.test.js (jsdom + mocks de módulo + mock.timers), con un controlador
   Stackmat falso que emite eventos a mano.
*/

import { describe, it, beforeEach, afterEach, mock } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import path from "node:path";
import { JSDOM } from "jsdom";
import { MIN_HOLD_MS } from "../src/domain/constants.js";

const rootDir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const html = readFileSync(path.join(rootDir, "index.html"), "utf8");
const dom = new JSDOM(html, { url: "https://qubiktimer.com/", pretendToBeVisual: true });
globalThis.window = dom.window;
globalThis.document = dom.window.document;

const doc = dom.window.document;
const cronometro = doc.querySelector(".time");
const touchZone = doc.querySelector(".contenedor");
const ocultarEl = doc.querySelector(".ocultar");
const notacionEl = doc.querySelector(".notacion");
const btnRefresh = doc.querySelectorAll(".btn2")[0];

let scrambleClicks = 0;
btnRefresh.addEventListener("click", () => scrambleClicks++);
notacionEl.value = "R U R' U'";

const configValues = { manualInput: false, hideTime: false, inspection: false, stackmat: true };
const addedSolves = [];
const containerStub = {
    settingsService: { getConfig: async () => ({ ...configValues }) },
    solveService: {
        addSolve: async (data) => {
            const solve = { id: `solve-${addedSolves.length + 1}`, ...data };
            addedSolves.push(solve);
            return solve;
        },
    },
};

let listener = null;
const fakeController = {
    on: (fn) => ((listener = fn), () => {}),
};
const emit = (type, extra = {}) => listener({ type, ...extra });

mock.module(import.meta.resolve("../src/core/container.js"), { namedExports: { getContainer: () => containerStub } });
mock.module(import.meta.resolve("../src/scrambler/stackmat_controller.js"), {
    namedExports: { getStackmatController: () => fakeController },
});
mock.module(import.meta.resolve("../src/sessions/active.js"), {
    namedExports: {
        getActiveCombo: () => ({ event: "3x3x3", modality: "normal" }),
        getActiveSessionId: () => "session-test",
    },
});
mock.module(import.meta.resolve("../src/database/DB_render.js"), {
    namedExports: { contenedor: touchZone, appendNewSolve: () => {}, repaintSolveRow: () => {}, removeSolveRow: () => {} },
});
mock.module(import.meta.resolve("../src/averages/session_stats_cache.js"), {
    namedExports: { getSessionStatsCache: () => ({ append: () => {} }) },
});
mock.module(import.meta.resolve("../src/averages/average_render.js"), { namedExports: { promedios_front: async () => {} } });
mock.module(import.meta.resolve("../src/scrambler/render.js"), {
    namedExports: { menuScramble: doc.querySelectorAll(".btn2"), isEditable: false },
});
mock.module(import.meta.resolve("../src/scrambler/scrambler_engine.js"), {
    namedExports: { notacion: notacionEl, scramblePendiente: () => false },
});

const { eventosTimer, refreshManualState } = await import("../src/scrambler/timer.js");
eventosTimer();

const COLOR_IDLE = "var(--text-1)";
const COLOR_ARMED = "var(--danger)";
const COLOR_READY = "var(--state-ready)";
const EPOCH_OFFSET_MS = 86_400_000;

const keyEvent = (type, code = "Space") =>
    doc.dispatchEvent(new dom.window.KeyboardEvent(type, { code, bubbles: true, cancelable: true }));

async function setConfig(patch) {
    Object.assign(configValues, patch);
    await refreshManualState();
}

let perfNow = 0;

describe("Stackmat integrado en el timer", () => {
    beforeEach(async () => {
        mock.timers.enable({ apis: ["Date", "setInterval", "setTimeout"] });
        mock.timers.tick(EPOCH_OFFSET_MS);
        perfNow = 1000;
        mock.method(performance, "now", () => perfNow);
        await setConfig({ stackmat: true, inspection: false, hideTime: false });
        emit("reset");
    });

    afterEach(() => {
        keyEvent("keydown", "Escape");
        emit("reset");
        mock.timers.reset();
        mock.restoreAll();
        addedSolves.length = 0;
        scrambleClicks = 0;
    });

    it("Espacio y toque no inician nada en modo Stackmat", () => {
        keyEvent("keydown");
        mock.timers.tick(MIN_HOLD_MS + 50);
        keyEvent("keyup");
        touchZone.dispatchEvent(new dom.window.Event("touchstart", { bubbles: true, cancelable: true }));
        touchZone.dispatchEvent(new dom.window.Event("touchend", { bubbles: true, cancelable: true }));
        mock.timers.tick(500);
        assert.equal(cronometro.style.color, COLOR_IDLE);
        assert.equal(cronometro.textContent, "0.00");
    });

    it("manos en rojo, listo en verde, reset vuelve al color normal", () => {
        emit("hands", { status: "C" });
        assert.equal(cronometro.style.color, COLOR_ARMED);
        assert.ok(ocultarEl.classList.contains("activo"));
        emit("ready");
        assert.equal(cronometro.style.color, COLOR_READY);
        emit("reset");
        assert.equal(cronometro.style.color, COLOR_IDLE);
        assert.equal(ocultarEl.classList.contains("activo"), false);
    });

    it("una solve completa guarda el tiempo del paquete S, una sola vez", () => {
        emit("hands", { status: "C" });
        emit("ready");
        emit("running", { ms: 0, first: true });
        perfNow += 100;
        emit("running", { ms: 6000, first: false });
        assert.equal(cronometro.textContent, "6.00");
        perfNow += 100;
        mock.timers.tick(30);
        assert.equal(cronometro.textContent, "6.10"); // interpolación entre paquetes
        emit("stopped", { ms: 12345 });
        emit("stopped", { ms: 12345 });

        assert.equal(addedSolves.length, 1);
        assert.equal(addedSolves[0].timeMs, 12340); // truncado a centésimas (regla WCA 9f1)
        assert.equal(addedSolves[0].scramble, "R U R' U'");
        assert.equal(scrambleClicks, 1);
        assert.equal(cronometro.textContent, "12.34");
        // manos sobre los pads tras parar no vuelven a pintar de rojo ni a difuminar
        emit("hands", { status: "L" });
        assert.equal(ocultarEl.classList.contains("activo"), false);
        // el reset del timer físico limpia la pantalla
        emit("reset");
        assert.equal(cronometro.textContent, "0.00");
        assert.equal(cronometro.style.color, COLOR_IDLE);
    });

    it("hide time muestra solving mientras corre", () => {
        configValues.hideTime = true;
        return refreshManualState().then(() => {
            emit("running", { ms: 1000, first: true });
            assert.equal(cronometro.textContent, "solving");
            emit("stopped", { ms: 2000 });
            assert.equal(addedSolves.length, 1);
        });
    });

    // Con inspección, Espacio/toque arrancan la cuenta; el primer paquete "corriendo" del timer la cierra.
    const startInspectionWithSpace = () => {
        keyEvent("keydown");
        mock.timers.tick(MIN_HOLD_MS);
        keyEvent("keyup");
    };

    it("inspección: Espacio arranca la cuenta y el timer físico inicia la solve", async () => {
        await setConfig({ inspection: true });
        startInspectionWithSpace();
        assert.equal(cronometro.textContent, "15");
        mock.timers.tick(3000);
        assert.equal(cronometro.textContent, "12");
        emit("running", { ms: 20, first: true });
        mock.timers.tick(3000); // la cuenta de inspección ya no sigue
        assert.notEqual(cronometro.textContent, "9");
        emit("running", { ms: 4000, first: false });
        emit("stopped", { ms: 4000 });
        assert.equal(addedSolves.length, 1);
        assert.equal(addedSolves[0].penalty, null);
        assert.equal(addedSolves[0].timeMs, 4000);
    });

    it("inspección: pasar de 15 s deja +2 en la solve guardada", async () => {
        await setConfig({ inspection: true });
        startInspectionWithSpace();
        mock.timers.tick(15000);
        assert.equal(cronometro.textContent, "+2");
        emit("running", { ms: 20, first: true });
        emit("stopped", { ms: 5000 });
        assert.equal(addedSolves[0].penalty, "+2");
    });

    it("inspección: un segundo Espacio durante la cuenta no hace nada", async () => {
        await setConfig({ inspection: true });
        startInspectionWithSpace();
        mock.timers.tick(2000);
        startInspectionWithSpace();
        assert.equal(cronometro.textContent, "13");
    });

    it("inspección: el reset del timer físico cancela la cuenta y muestra la interfaz", async () => {
        await setConfig({ inspection: true });
        startInspectionWithSpace();
        ocultarEl.classList.add("activo");
        mock.timers.tick(4000);
        emit("reset");
        assert.equal(cronometro.textContent, "0.00");
        assert.equal(cronometro.style.color, COLOR_IDLE);
        assert.equal(ocultarEl.classList.contains("activo"), false);
        mock.timers.tick(5000); // la cuenta ya no avanza
        assert.equal(cronometro.textContent, "0.00");
        assert.equal(addedSolves.length, 0);
        // se puede volver a empezar la inspección
        startInspectionWithSpace();
        assert.equal(cronometro.textContent, "15");
    });

    it("inspección: Escape cancela la cuenta y no guarda", async () => {
        await setConfig({ inspection: true });
        startInspectionWithSpace();
        keyEvent("keydown", "Escape");
        assert.equal(cronometro.textContent, "0.00");
        mock.timers.tick(5000);
        assert.equal(cronometro.textContent, "0.00");
        assert.equal(addedSolves.length, 0);
    });

    it("Escape aborta y los paquetes siguientes se ignoran hasta el reset", () => {
        emit("running", { ms: 1000, first: true });
        keyEvent("keydown", "Escape");
        assert.equal(cronometro.textContent, "0.00");
        emit("running", { ms: 2000, first: false });
        emit("stopped", { ms: 3000 });
        assert.equal(addedSolves.length, 0);
        emit("reset");
        emit("running", { ms: 0, first: true });
        emit("stopped", { ms: 1000 });
        assert.equal(addedSolves.length, 1);
    });

    it("reset del timer con la solve corriendo la descarta y deja 0.00", () => {
        emit("running", { ms: 1000, first: true });
        mock.timers.tick(30);
        assert.notEqual(cronometro.textContent, "0.00");
        emit("reset");
        assert.equal(cronometro.textContent, "0.00");
        assert.equal(cronometro.style.color, COLOR_IDLE);
        assert.equal(ocultarEl.classList.contains("activo"), false);
        mock.timers.tick(500); // el contador en vivo ya no repinta
        assert.equal(cronometro.textContent, "0.00");
        assert.equal(addedSolves.length, 0);
        // la siguiente solve funciona con normalidad
        emit("running", { ms: 10, first: true });
        emit("stopped", { ms: 2000 });
        assert.equal(addedSolves.length, 1);
    });

    it("desconexión a mitad de solve la cancela sin guardar", () => {
        emit("running", { ms: 1000, first: true });
        emit("connection", { connected: false });
        emit("stopped", { ms: 5000 });
        assert.equal(addedSolves.length, 0);
        assert.equal(cronometro.textContent, "0.00");
    });

    it("con el modo Stackmat apagado los eventos se ignoran y vuelve el teclado", async () => {
        await setConfig({ stackmat: false });
        emit("running", { ms: 1000, first: true });
        emit("stopped", { ms: 2000 });
        assert.equal(addedSolves.length, 0);

        keyEvent("keydown");
        mock.timers.tick(MIN_HOLD_MS);
        keyEvent("keyup");
        mock.timers.tick(1000);
        keyEvent("keydown");
        keyEvent("keyup");
        assert.equal(addedSolves.length, 1);
        assert.equal(addedSolves[0].timeMs, 1000);
    });
});
