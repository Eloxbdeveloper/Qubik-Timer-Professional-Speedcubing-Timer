import { describe, it, beforeEach, mock } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import path from "node:path";
import { JSDOM } from "jsdom";
import { PENALTY, PLUS_TWO_MS } from "../src/domain/constants.js";
import { Penalty } from "../src/domain/values/penalty.js";

const rootDir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const html = readFileSync(path.join(rootDir, "index.html"), "utf8");

const dom = new JSDOM(html, {
  url: "https://qubiktimer.com/",
  pretendToBeVisual: true,
});

globalThis.window = dom.window;
globalThis.document = dom.window.document;

const doc = dom.window.document;
const cronometro = doc.querySelector(".time");
const touchZone = doc.querySelector(".contenedor");
const notacionEl = doc.querySelector(".notacion");
notacionEl.value = "R U R' U'";

let lastUpdatedPenalty = null;
let lastUpdatedSolveId = null;
let repaintedSolveId = null;
let promediosCalled = 0;

let mockSolves = [];

const containerStub = {
  settingsService: {
    getConfig: async () => ({ manualInput: false, hideTime: false, inspection: false }),
  },
  solveService: {
    updatePenalty: async (id, penalty) => {
      lastUpdatedSolveId = id;
      lastUpdatedPenalty = penalty;
    },
    addSolve: async (data) => data,
  },
};

const cacheStub = {
  get solvesNewestFirst() {
    return mockSolves;
  },
  updatePenalty: (id, penaltyValue) => {
    const solve = mockSolves.find((s) => s.id === id);
    if (!solve) return null;
    solve.penalty = Penalty.from(penaltyValue);
    return solve;
  },
  append: () => {},
};

mock.module(import.meta.resolve("../src/core/container.js"), {
  namedExports: {
    getContainer: () => containerStub,
  },
});

mock.module(import.meta.resolve("../src/sessions/active.js"), {
  namedExports: {
    getActiveCombo: () => ({ event: "3x3x3", modality: "normal" }),
    getActiveSessionId: () => "session-test",
  },
});

mock.module(import.meta.resolve("../src/database/DB_render.js"), {
  namedExports: {
    contenedor: touchZone,
    appendNewSolve: () => {},
    repaintSolveRow: (id) => {
      repaintedSolveId = id;
    },
  },
});

mock.module(import.meta.resolve("../src/averages/session_stats_cache.js"), {
  namedExports: {
    getSessionStatsCache: () => cacheStub,
  },
});

mock.module(import.meta.resolve("../src/averages/average_render.js"), {
  namedExports: {
    promedios_front: async () => {
      promediosCalled++;
    },
  },
});

mock.module(import.meta.resolve("../src/scrambler/render.js"), {
  namedExports: {
    menuScramble: doc.querySelectorAll(".btn2"),
    isEditable: false,
  },
});

mock.module(import.meta.resolve("../src/scrambler/scrambler_engine.js"), {
  namedExports: {
    notacion: notacionEl,
    scramblePendiente: () => false,
  },
});

const { eventosTimer } = await import("../src/scrambler/timer.js");
eventosTimer();

function sendKeyDown(options = {}) {
  doc.dispatchEvent(
    new dom.window.KeyboardEvent("keydown", {
      bubbles: true,
      cancelable: true,
      ...options,
    })
  );
}

describe("Atajos de teclado UX (Esc, 2, d)", () => {
  beforeEach(() => {
    lastUpdatedPenalty = null;
    lastUpdatedSolveId = null;
    repaintedSolveId = null;
    promediosCalled = 0;
    mockSolves = [
      {
        id: "solve-1",
        timeMs: 12340,
        penalty: Penalty.none(),
      },
    ];
    cronometro.textContent = "12.34";
    cronometro.style.color = "#f5f5f5";
    doc.activeElement?.blur?.();
  });

  it("1. Tecla Esc: limpia el timer a 0.00 cuando está en reposo", () => {
    cronometro.textContent = "15.82";
    cronometro.style.color = "orange";

    sendKeyDown({ key: "Escape", code: "Escape" });

    assert.equal(cronometro.textContent, "0.00");
    assert.equal(cronometro.style.color, "rgb(245, 245, 245)");
  });

  it("2. Tecla 2: conmuta penalización +2 en el último solve", async () => {
    sendKeyDown({ key: "2", code: "Digit2" });

    // Permite que la promesa asíncrona de actualización se resuelva
    await new Promise((resolve) => setTimeout(resolve, 10));

    assert.equal(lastUpdatedSolveId, "solve-1");
    assert.equal(lastUpdatedPenalty, PENALTY.PLUS_TWO);
    assert.equal(repaintedSolveId, "solve-1");
    assert.equal(cronometro.textContent, "14.34+");
    assert.equal(cronometro.style.color, "orange");
    assert.equal(promediosCalled, 1);

    // Si se presiona '2' de nuevo, debe conmutar de vuelta a NONE
    sendKeyDown({ key: "2", code: "Digit2" });
    await new Promise((resolve) => setTimeout(resolve, 10));

    assert.equal(lastUpdatedPenalty, PENALTY.NONE);
    assert.equal(cronometro.textContent, "12.34");
    assert.equal(cronometro.style.color, "rgb(245, 245, 245)");
  });

  it("3. Tecla d: conmuta penalización DNF en el último solve", async () => {
    sendKeyDown({ key: "d", code: "KeyD" });
    await new Promise((resolve) => setTimeout(resolve, 10));

    assert.equal(lastUpdatedSolveId, "solve-1");
    assert.equal(lastUpdatedPenalty, PENALTY.DNF);
    assert.equal(repaintedSolveId, "solve-1");
    assert.equal(cronometro.textContent, "DNF");
    assert.equal(cronometro.style.color, "red");
    assert.equal(promediosCalled, 1);

    // Si se presiona 'd' de nuevo, debe conmutar a NONE
    sendKeyDown({ key: "d", code: "KeyD" });
    await new Promise((resolve) => setTimeout(resolve, 10));

    assert.equal(lastUpdatedPenalty, PENALTY.NONE);
    assert.equal(cronometro.textContent, "12.34");
  });

  it("4. No conmuta penalizaciones si hay un input enfocado", async () => {
    const input = doc.querySelector(".manually_times");
    input.focus();

    sendKeyDown({ key: "2", code: "Digit2" });
    await new Promise((resolve) => setTimeout(resolve, 10));

    assert.equal(lastUpdatedPenalty, null);
    assert.equal(cronometro.textContent, "12.34");
  });
});
