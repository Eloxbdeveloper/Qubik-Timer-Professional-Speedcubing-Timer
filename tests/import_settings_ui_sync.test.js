import { test, describe, beforeEach, mock } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { JSDOM } from "jsdom";
import "fake-indexeddb/auto";

import { createDatabase } from "../src/infrastructure/database/db.js";
import { DexieSolveRepository } from "../src/infrastructure/database/repositories/dexie_solve_repository.js";
import { DexieSessionRepository } from "../src/infrastructure/database/repositories/dexie_session_repository.js";
import { DexieSettingsRepository } from "../src/infrastructure/database/repositories/dexie_settings_repository.js";
import { DexieImportRepository } from "../src/infrastructure/database/repositories/dexie_import_repository.js";
import { SolveService } from "../src/application/services/solve_service.js";
import { SessionService } from "../src/application/services/session_service.js";
import { SettingsService } from "../src/application/services/settings_service.js";
import { ImportService } from "../src/application/services/import_service.js";
import { SETTINGS_KEYS } from "../src/infrastructure/database/settings_keys.js";

// ---------- Helpers persistence ----------
let dbCounter = 0;
function createTestServices() {
    const db = createDatabase(`test-ui-sync-${Date.now()}-${dbCounter++}`);
    return {
        db,
        solveService: new SolveService(new DexieSolveRepository(db)),
        sessionService: new SessionService(new DexieSessionRepository(db)),
        settingsService: new SettingsService(
            new DexieSettingsRepository(db),
            SETTINGS_KEYS,
        ),
        importRepository: new DexieImportRepository(db),
    };
}
function createImportService(s) {
    return new ImportService({
        sessionService: s.sessionService,
        solveService: s.solveService,
        settingsService: s.settingsService,
        importRepository: s.importRepository,
    });
}
function buildPayload(overrides = {}) {
    return {
        version: 1,
        sessions: [
            {
                event: "3x3x3",
                modality: "standard",
                name: "SyncSession",
                createdAt: 1,
                updatedAt: 2,
            },
        ],
        solves: [
            {
                id: "11111111-1111-4111-9111-111111111111",
                event: "3x3x3",
                modality: "standard",
                sessionName: "SyncSession",
                timeMs: 12345,
                scramble: "R U R' U'",
                penalty: null,
                createdAt: 100,
                updatedAt: 101,
            },
        ],
        settings: {
            config: {
                hideTime: false,
                inspection: false,
                manualInput: false,
                visualization: "2D",
            },
            averagePrefs: { Ao5: "current" },
            ...overrides.settings,
            ...(overrides.settings?.config
                ? {
                      config: {
                          ...{
                              hideTime: false,
                              inspection: false,
                              manualInput: false,
                              visualization: "2D",
                          },
                          ...overrides.settings.config,
                      },
                  }
                : {}),
            ...(overrides.settings?.averagePrefs
                ? {
                      averagePrefs: {
                          ...{ Ao5: "current" },
                          ...overrides.settings.averagePrefs,
                      },
                  }
                : {}),
        },
        ...overrides,
    };
}
function payloadWithManual(v) {
    return buildPayload({ settings: { config: { manualInput: v } } });
}

describe("BUG-11: persistencia settings tras import", () => {
    test("manualInput:true persiste", async () => {
        const s = createTestServices();
        const imp = createImportService(s);
        await s.settingsService.setConfig({ manualInput: false });
        await imp.import(JSON.stringify(payloadWithManual(true)), {
            importSettings: true,
        });
        const cfg = await s.settingsService.getConfig();
        assert.equal(cfg.manualInput, true);
    });
    test("manualInput:false persiste", async () => {
        const s = createTestServices();
        const imp = createImportService(s);
        await s.settingsService.setConfig({ manualInput: true });
        await imp.import(JSON.stringify(payloadWithManual(false)), {
            importSettings: true,
        });
        const cfg = await s.settingsService.getConfig();
        assert.equal(cfg.manualInput, false);
    });
    test("fusiona config parcial", async () => {
        const s = createTestServices();
        const imp = createImportService(s);
        await s.settingsService.setConfig({
            manualInput: true,
            hideTime: true,
            inspection: false,
        });
        await imp.import(
            JSON.stringify(
                buildPayload({ settings: { config: { inspection: true } } }),
            ),
            { importSettings: true },
        );
        const cfg = await s.settingsService.getConfig();
        assert.equal(cfg.manualInput, true);
        assert.equal(cfg.hideTime, true);
        assert.equal(cfg.inspection, true);
    });
    test("hideTime e inspection", async () => {
        const s = createTestServices();
        const imp = createImportService(s);
        await s.settingsService.setConfig({
            hideTime: false,
            inspection: false,
        });
        await imp.import(
            JSON.stringify(
                buildPayload({
                    settings: { config: { hideTime: true, inspection: true } },
                }),
            ),
            { importSettings: true },
        );
        const cfg = await s.settingsService.getConfig();
        assert.equal(cfg.hideTime, true);
        assert.equal(cfg.inspection, true);
    });
    test("visualization", async () => {
        const s = createTestServices();
        const imp = createImportService(s);
        await s.settingsService.setConfig({ visualization: "2D" });
        await imp.import(
            JSON.stringify(
                buildPayload({ settings: { config: { visualization: "3D" } } }),
            ),
            { importSettings: true },
        );
        const cfg = await s.settingsService.getConfig();
        assert.equal(cfg.visualization, "3D");
    });
    test("averagePrefs", async () => {
        const s = createTestServices();
        const imp = createImportService(s);
        await s.settingsService.setAveragePrefs({
            Ao5: "current",
            Ao12: "current",
        });
        await imp.import(
            JSON.stringify(
                buildPayload({ settings: { averagePrefs: { Ao5: "best" } } }),
            ),
            { importSettings: true },
        );
        const p = await s.settingsService.getAveragePrefs();
        assert.equal(p.Ao5, "best");
        assert.equal(p.Ao12, "current");
    });
    test("importSettings false no altera", async () => {
        const s = createTestServices();
        const imp = createImportService(s);
        await s.settingsService.setConfig({ manualInput: true });
        await imp.import(JSON.stringify(payloadWithManual(false)), {
            importSettings: false,
        });
        const cfg = await s.settingsService.getConfig();
        assert.equal(cfg.manualInput, true);
    });
    test("payload sin settings no falla", async () => {
        const s = createTestServices();
        const imp = createImportService(s);
        await s.settingsService.setConfig({ manualInput: true });
        const p = buildPayload();
        delete p.settings;
        await imp.import(JSON.stringify(p), { importSettings: true });
        const cfg = await s.settingsService.getConfig();
        assert.equal(cfg.manualInput, true);
    });
});

// ---------- UI tests: setup DOM global ----------
const rootDir = path.resolve(
    path.dirname(fileURLToPath(import.meta.url)),
    "..",
);
const html = readFileSync(path.join(rootDir, "index.html"), "utf8");
const dom = new JSDOM(html, {
    url: "https://qubiktimer.test/",
    pretendToBeVisual: true,
});
globalThis.window = dom.window;
globalThis.document = dom.window.document;
globalThis.requestAnimationFrame = (cb) => setTimeout(cb, 0);
globalThis.Node = dom.window.Node;
globalThis.customElements = dom.window.customElements;
globalThis.HTMLElement = dom.window.HTMLElement;

describe("BUG-11: UI timer refleja manualInput sin recarga", () => {
    let cronometro;
    let manually_times;
    let manually_group;
    beforeEach(() => {
        cronometro = document.querySelector(".time");
        manually_times = document.querySelector(".manually_times");
        manually_group = document.querySelector(".manually-group");
        if (cronometro) {
            cronometro.style.display = "";
            cronometro.textContent = "0.00";
            cronometro.style.color = "#f5f5f5";
        }
        if (manually_times) manually_times.style.display = "none";
        if (manually_group) manually_group.style.display = "none";
    });

    test("toggleManualUI true muestra entrada manual", async () => {
        const { toggleManualUI } = await import("../src/scrambler/timer.js");
        toggleManualUI(false);
        assert.equal(manually_times.style.display, "none");
        toggleManualUI(true);
        assert.equal(manually_times.style.display, "flex");
        assert.equal(cronometro.style.display, "none");
    });
    test("toggleManualUI false oculta entrada manual", async () => {
        const { toggleManualUI } = await import("../src/scrambler/timer.js");
        toggleManualUI(true);
        assert.equal(manually_times.style.display, "flex");
        toggleManualUI(false);
        assert.equal(manually_times.style.display, "none");
        assert.equal(cronometro.style.display, "flex");
    });
    test("import manualInput:true + sync UI muestra panel", async () => {
        const s = createTestServices();
        const imp = createImportService(s);
        await s.settingsService.setConfig({ manualInput: false });
        await imp.import(JSON.stringify(payloadWithManual(true)), {
            importSettings: true,
        });
        const cfg = await s.settingsService.getConfig();
        assert.equal(cfg.manualInput, true);
        const { toggleManualUI } = await import("../src/scrambler/timer.js");
        toggleManualUI(cfg.manualInput === true);
        assert.equal(manually_times.style.display, "flex");
        assert.equal(cronometro.style.display, "none");
        // revertir
        await imp.import(JSON.stringify(payloadWithManual(false)), {
            importSettings: true,
        });
        const cfg2 = await s.settingsService.getConfig();
        toggleManualUI(cfg2.manualInput === true);
        assert.equal(manually_times.style.display, "none");
    });
});

// Test separado para refreshAveragePrefsUI y pestañas globales
describe("BUG-11: refreshAveragePrefsUI sincroniza selects y pestañas", () => {
    test("actualiza selects Current/Best segun settings", async () => {
        const promEl = document.querySelector(".promedios");
        if (promEl) promEl.innerHTML = "";
        const { selects } = await import("../src/averages/average_state.js");
        for (const k of Object.keys(selects)) delete selects[k];

        const { getContainer } = await import("../src/core/container.js");
        const container = getContainer();
        await container.settingsService.setAveragePrefs({
            Ao5: "current",
            Ao12: "current",
            Mo3: "current",
            Ao25: "current",
            Ao50: "current",
            Ao100: "current",
        });

        const { crearPromedios, refreshAveragePrefsUI } =
            await import("../src/averages/average_render.js");
        await crearPromedios();
        assert.equal(selects["Ao5"].value, "Current");
        assert.equal(selects["Ao12"].value, "Current");

        await container.settingsService.setAveragePrefs({ Ao5: "best" });
        await refreshAveragePrefsUI();
        assert.equal(
            selects["Ao5"].value,
            "Best",
            "Ao5 debe pasar a Best tras refresco",
        );
        assert.equal(selects["Ao12"].value, "Current");
    });

    test("renderiza pestañas Current y Best e intercambia la pestaña activa al hacer clic", async () => {
        const promEl = document.querySelector(".promedios");
        if (promEl) promEl.innerHTML = "";
        const { selects, currentAverageTab, promediosTabBtns } =
            await import("../src/averages/average_state.js");
        for (const k of Object.keys(selects)) delete selects[k];

        const { getContainer } = await import("../src/core/container.js");
        const container = getContainer();
        await container.settingsService.setAveragePrefs({
            Ao5: "current",
            Ao12: "current",
            Mo3: "current",
            Ao25: "current",
            Ao50: "current",
            Ao100: "current",
        });

        const { crearPromedios } =
            await import("../src/averages/average_render.js");
        await crearPromedios();

        const tabsNav = promEl.querySelector(".promedios_tabs");
        assert.ok(
            tabsNav,
            "El contenedor de pestañas .promedios_tabs debe existir",
        );

        const btnCurrent = promediosTabBtns.current;
        const btnBest = promediosTabBtns.best;
        assert.ok(btnCurrent, "El botón tab Current debe existir");
        assert.ok(btnBest, "El botón tab Best debe existir");

        assert.equal(btnCurrent.classList.contains("active"), true);
        assert.equal(btnBest.classList.contains("active"), false);

        // Simular clic en Best
        btnBest.click();
        const { currentAverageTab: tabAfterBest } =
            await import("../src/averages/average_state.js");
        assert.equal(tabAfterBest, "best");
        assert.equal(btnBest.classList.contains("active"), true);
        assert.equal(btnCurrent.classList.contains("active"), false);

        // Simular clic en Current
        btnCurrent.click();
        const { currentAverageTab: tabAfterCurrent } =
            await import("../src/averages/average_state.js");
        assert.equal(tabAfterCurrent, "current");
        assert.equal(btnCurrent.classList.contains("active"), true);
        assert.equal(btnBest.classList.contains("active"), false);
    });

    test("renderiza barra de herramientas y resumen inferior con resoluciones y media en contenedor_data", async () => {
        const { refreshSolveList } =
            await import("../src/database/DB_render.js");
        await refreshSolveList();

        const toolbar = document.querySelector(".solves_toolbar");
        const footer = document.querySelector(".solves_footer");
        const countEl = document.querySelector(".solves_footer_count");
        const meanEl = document.querySelector(".solves_footer_mean");
        const searchInput = document.querySelector(".solves_search_input");
        const sortBtn = document.querySelector(".btn_sort");

        assert.ok(toolbar, "Toolbar debe existir");
        assert.ok(footer, "Footer debe existir");
        assert.ok(countEl, "Contador de resoluciones debe existir");
        assert.ok(meanEl, "Indicador de media debe existir");
        assert.ok(searchInput, "Input de búsqueda debe existir");
        assert.ok(sortBtn, "Botón de ordenar debe existir");

        assert.ok(countEl.textContent.includes("Solves / Total"));
        assert.ok(meanEl.textContent.includes("Mean:"));
    });
});
