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
let deletedSolveId = null;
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
    deleteSolve: async (id) => {
      deletedSolveId = id;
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
  remove: (id) => {
    mockSolves = mockSolves.filter((s) => s.id !== id);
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
    removeSolveRow: () => {},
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

const { eventosTimer, actualizarBotonDelete } = await import("../src/scrambler/timer.js");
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
    const btnPlus2 = doc.querySelector(".btn-penalty-plus2");
    const btnDnf = doc.querySelector(".btn-penalty-dnf");
    const btnDelete = doc.querySelector(".btn-delete-current");
    if (btnPlus2) btnPlus2.disabled = false;
    if (btnDnf) btnDnf.disabled = false;
    if (btnDelete) btnDelete.disabled = false;
    deletedSolveId = null;
    doc.activeElement?.blur?.();
  });

  it("1. Tecla Esc: limpia el timer a 0.00 cuando está en reposo", () => {
    cronometro.textContent = "15.82";
    cronometro.style.color = "orange";

    sendKeyDown({ key: "Escape", code: "Escape" });

    assert.equal(cronometro.textContent, "0.00");
    assert.equal(cronometro.style.color, "var(--text-1)");
  });

  it("2. Tecla 2: conmuta penalización +2 en el último solve", async () => {
    sendKeyDown({ key: "2", code: "Digit2" });

    // Permite que la promesa asíncrona de actualización se resuelva
    await new Promise((resolve) => setTimeout(resolve, 10));

    assert.equal(lastUpdatedSolveId, "solve-1");
    assert.equal(lastUpdatedPenalty, PENALTY.PLUS_TWO);
    assert.equal(repaintedSolveId, "solve-1");
    assert.equal(cronometro.textContent, "14.34+");
    assert.equal(cronometro.style.color, "var(--state-hold)");
    assert.equal(promediosCalled, 1);

    // Si se presiona '2' de nuevo, debe conmutar de vuelta a NONE
    sendKeyDown({ key: "2", code: "Digit2" });
    await new Promise((resolve) => setTimeout(resolve, 10));

    assert.equal(lastUpdatedPenalty, PENALTY.NONE);
    assert.equal(cronometro.textContent, "12.34");
    assert.equal(cronometro.style.color, "var(--text-1)");
  });

  it("3. Tecla d: conmuta penalización DNF en el último solve", async () => {
    sendKeyDown({ key: "d", code: "KeyD" });
    await new Promise((resolve) => setTimeout(resolve, 10));

    assert.equal(lastUpdatedSolveId, "solve-1");
    assert.equal(lastUpdatedPenalty, PENALTY.DNF);
    assert.equal(repaintedSolveId, "solve-1");
    assert.equal(cronometro.textContent, "DNF");
    assert.equal(cronometro.style.color, "var(--danger)");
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

  it("5. Botón móvil +2: conmuta penalización +2 al hacer click", async () => {
    const btnPlus2 = doc.querySelector(".btn-penalty-plus2");
    assert.ok(btnPlus2, "El botón móvil de +2 debe existir en el DOM");

    btnPlus2.click();
    await new Promise((resolve) => setTimeout(resolve, 10));

    assert.equal(lastUpdatedSolveId, "solve-1");
    assert.equal(lastUpdatedPenalty, PENALTY.PLUS_TWO);
    assert.ok(btnPlus2.classList.contains("active-plus2"));
    assert.equal(cronometro.textContent, "14.34+");

    // Click de nuevo para conmutar a NONE
    btnPlus2.click();
    await new Promise((resolve) => setTimeout(resolve, 10));

    assert.equal(lastUpdatedPenalty, PENALTY.NONE);
    assert.ok(!btnPlus2.classList.contains("active-plus2"));
    assert.equal(cronometro.textContent, "12.34");
  });

  it("6. Botón móvil DNF: conmuta penalización DNF al hacer click", async () => {
    const btnDnf = doc.querySelector(".btn-penalty-dnf");
    assert.ok(btnDnf, "El botón móvil de DNF debe existir en el DOM");

    btnDnf.click();
    await new Promise((resolve) => setTimeout(resolve, 10));

    assert.equal(lastUpdatedSolveId, "solve-1");
    assert.equal(lastUpdatedPenalty, PENALTY.DNF);
    assert.ok(btnDnf.classList.contains("active-dnf"));
    assert.equal(cronometro.textContent, "DNF");

    // Click de nuevo para conmutar a NONE
    btnDnf.click();
    await new Promise((resolve) => setTimeout(resolve, 10));

    assert.equal(lastUpdatedPenalty, PENALTY.NONE);
    assert.ok(!btnDnf.classList.contains("active-dnf"));
    assert.equal(cronometro.textContent, "12.34");
  });

  it("7. Cuando el contador está en 0.00, los botones están inhabilitados y no alteran tiempos", async () => {
    const btnPlus2 = doc.querySelector(".btn-penalty-plus2");
    const btnDnf = doc.querySelector(".btn-penalty-dnf");

    cronometro.textContent = "0.00";
    btnPlus2.disabled = true;
    btnDnf.disabled = true;

    // Intentar atajos de teclado '2' y 'd'
    sendKeyDown({ key: "2", code: "Digit2" });
    await new Promise((resolve) => setTimeout(resolve, 10));
    assert.equal(lastUpdatedPenalty, null, "No debe registrar penalización con tecla 2 en 0.00");

    sendKeyDown({ key: "d", code: "KeyD" });
    await new Promise((resolve) => setTimeout(resolve, 10));
    assert.equal(lastUpdatedPenalty, null, "No debe registrar penalización con tecla d en 0.00");

    // Intentar click en botones
    btnPlus2.click();
    await new Promise((resolve) => setTimeout(resolve, 10));
    assert.equal(lastUpdatedPenalty, null, "Click en +2 no debe alterar solve en 0.00");

    btnDnf.click();
    await new Promise((resolve) => setTimeout(resolve, 10));
    assert.equal(lastUpdatedPenalty, null, "Click en DNF no debe alterar solve en 0.00");
  });

  it("8. Al presionar Esc, el timer vuelve a 0.00 y los botones de penalización se inhabilitan", () => {
    const btnPlus2 = doc.querySelector(".btn-penalty-plus2");
    const btnDnf = doc.querySelector(".btn-penalty-dnf");

    cronometro.textContent = "12.34";
    btnPlus2.disabled = false;
    btnDnf.disabled = false;

    sendKeyDown({ key: "Escape", code: "Escape" });

    assert.equal(cronometro.textContent, "0.00");
    assert.equal(btnPlus2.disabled, true);
    assert.equal(btnDnf.disabled, true);
  });

  it("9. Botón Delete: inhabilitado en 0.00, habilitado cuando hay un tiempo mostrado", () => {
    const btnDelete = doc.querySelector(".btn-delete-current");
    assert.ok(btnDelete, "El botón .btn-delete-current debe existir");

    actualizarBotonDelete(null);
    assert.equal(btnDelete.disabled, true);

    actualizarBotonDelete(mockSolves[0]);
    assert.equal(btnDelete.disabled, false);

    cronometro.textContent = "0.00";
    actualizarBotonDelete(mockSolves[0]);
    assert.equal(btnDelete.disabled, true);
  });

  it("10. Click en Delete cuando el timer no es 0.00 abre modal de confirmación", () => {
    const btnDelete = doc.querySelector(".btn-delete-current");
    cronometro.textContent = "12.34";
    btnDelete.disabled = false;

    btnDelete.click();

    const overlay = doc.querySelector(".confirm-overlay");
    assert.ok(overlay, "El modal de confirmación debe mostrarse");
    assert.equal(overlay.querySelector(".confirm-detail")?.textContent, "12.34");

    overlay.remove();
  });

  it("11. Presionar Esc dentro del modal de confirmación cancela la eliminación", async () => {
    const btnDelete = doc.querySelector(".btn-delete-current");
    cronometro.textContent = "12.34";
    btnDelete.disabled = false;

    btnDelete.click();
    assert.ok(doc.querySelector(".confirm-overlay"), "Modal abierto");

    dom.window.dispatchEvent(
      new dom.window.KeyboardEvent("keydown", { key: "Escape", code: "Escape", bubbles: true })
    );

    assert.equal(doc.querySelector(".confirm-overlay"), null, "Modal debe cerrarse");
    assert.equal(deletedSolveId, null, "No debe eliminarse el solve");
    assert.equal(cronometro.textContent, "12.34", "El tiempo debe mantenerse");
  });

  it("12. Presionar Enter dentro del modal de confirmación confirma la eliminación", async () => {
    const btnDelete = doc.querySelector(".btn-delete-current");
    cronometro.textContent = "12.34";
    btnDelete.disabled = false;

    btnDelete.click();
    assert.ok(doc.querySelector(".confirm-overlay"), "Modal abierto");

    dom.window.dispatchEvent(
      new dom.window.KeyboardEvent("keydown", { key: "Enter", code: "Enter", bubbles: true })
    );
    await new Promise((resolve) => setTimeout(resolve, 10));

    assert.equal(doc.querySelector(".confirm-overlay"), null, "Modal debe cerrarse");
    assert.equal(deletedSolveId, "solve-1", "Debe llamar a deleteSolve con el solve actual");
    assert.equal(cronometro.textContent, "0.00", "El cronómetro debe resetearse a 0.00");
    assert.equal(btnDelete.disabled, true, "El botón delete debe inhabilitarse tras borrar");
  });

  it("13. Tecla Delete física abre el modal de confirmación solo si el display no es 0.00", () => {
    cronometro.textContent = "0.00";
    sendKeyDown({ key: "Delete", code: "Delete" });
    assert.equal(doc.querySelector(".confirm-overlay"), null, "En 0.00 no debe abrir modal");

    cronometro.textContent = "14.50";
    sendKeyDown({ key: "Delete", code: "Delete" });
    const overlay = doc.querySelector(".confirm-overlay");
    assert.ok(overlay, "Con tiempo visible, Delete abre el modal");

    overlay.remove();
  });
});
