import { test } from "node:test";
import assert from "node:assert/strict";

import {
    listLegacySolveStores,
    isLegacySolveStore,
    resolveComboByLabel,
} from "../src/infrastructure/migration/legacy_combo_map.js";
import { mapLegacySettings } from "../src/infrastructure/migration/legacy_settings_mapper.js";
import { parseLegacyDate } from "../src/infrastructure/migration/legacy_solve_mapper.js";

test("legacy_combo_map: solo expone los 9 stores de solves de `main`", () => {
    const stores = listLegacySolveStores();
    assert.deepEqual(stores, [
        "cube3x3",
        "cube3x3_session2",
        "cube3x3_session3",
        "cube3x3_oh",
        "cube3x3_oh_session2",
        "cube3x3_oh_session3",
        "cube3x3_blind",
        "cube3x3_blind_session2",
        "cube3x3_blind_session3",
    ]);
});

test("legacy_combo_map: reconoce stores de `main` y rechaza stores exclusivos de develop", () => {
    assert.equal(isLegacySolveStore("cube3x3"), true);
    assert.equal(isLegacySolveStore("cube3x3_oh_session2"), true);
    assert.equal(isLegacySolveStore("cube3x3_blind_session3"), true);

    assert.equal(isLegacySolveStore("cube2x2"), false);
    assert.equal(isLegacySolveStore("cube4x4"), false);
    assert.equal(isLegacySolveStore("cube5x5_blind"), false);
    assert.equal(isLegacySolveStore("cubeFTO"), false);
});

test("legacy_combo_map: resuelve labels exactos de `main`", () => {
    const standard = resolveComboByLabel("3x3 Session 1");
    assert.equal(standard.event, "3x3x3");
    assert.equal(standard.modality, "standard");
    assert.equal(standard.sessionIndex, 1);

    const oh = resolveComboByLabel("3x3 OH Session 2");
    assert.equal(oh.event, "3x3x3");
    assert.equal(oh.modality, "oneHanded");
    assert.equal(oh.sessionIndex, 2);

    const blind = resolveComboByLabel("3x3 Blind Session 3");
    assert.equal(blind.event, "3x3x3");
    assert.equal(blind.modality, "blindfolded");
    assert.equal(blind.sessionIndex, 3);
});

test("legacy_combo_map: rechaza labels de eventos no presentes en `main`", () => {
    assert.equal(resolveComboByLabel("2x2 Session 1"), null);
    assert.equal(resolveComboByLabel("4x4 Session 1"), null);
    assert.equal(resolveComboByLabel("Megaminx Session 1"), null);
    assert.equal(resolveComboByLabel("FTO Session 1"), null);
});

test("legacy_settings_mapper: migra config keys de `main`", () => {
    const configDB = [
        { configuration: "inspeccion", state: true },
        { configuration: "ocultarTiempo", state: false },
        { configuration: "ingresoManual", state: true },
    ];

    const result = mapLegacySettings({ configDB });

    assert.equal(result.config.inspection, true);
    assert.equal(result.config.hideTime, false);
    assert.equal(result.config.manualInput, true);
});

test("legacy_settings_mapper: ignora config keys exclusivas de develop", () => {
    const configDB = [
        { configuration: "visualizacion", state: true },
        { configuration: "inspeccion", state: false },
    ];

    const result = mapLegacySettings({ configDB });

    assert.equal("visualization" in result.config, false);
    assert.equal(result.config.inspection, false);
});

test("legacy_settings_mapper: ignora campo visualization en selects_db de develop", () => {
    const selects_db = [
        { categoria: "3x3 Session 1", state: true, visualization: true },
    ];

    const result = mapLegacySettings({ selects_db });

    assert.equal("visualization" in result.config, false);
    assert.equal(result.activeSessionKey, "3x3x3|standard|1");
});

test("legacy_settings_mapper: extrae sesion activa desde selects_db de `main`", () => {
    const selects_db = [
        { categoria: "3x3 Session 1", state: true },
        { categoria: "3x3 OH Session 1", state: false },
    ];

    const result = mapLegacySettings({ selects_db });

    assert.equal(result.activeSessionKey, "3x3x3|standard|1");
});

test("legacy_solve_mapper: parseLegacyDate interpreta la fecha como hora local", () => {
    const legacyDate = "August 09, 2026 at 8:38 PM";
    const parsed = parseLegacyDate(legacyDate);
    const expected = new Date(2026, 7, 9, 20, 38).getTime();

    assert.equal(parsed, expected);
});

test("legacy_solve_mapper: parseLegacyDate maneja AM correctamente", () => {
    const legacyDate = "January 1, 2026 at 2:30 AM";
    const parsed = parseLegacyDate(legacyDate);
    const expected = new Date(2026, 0, 1, 2, 30).getTime();

    assert.equal(parsed, expected);
});

test("legacy_solve_mapper: parseLegacyDate devuelve 0 para fechas inválidas", () => {
    assert.equal(parseLegacyDate(""), 0);
    assert.equal(parseLegacyDate("no es fecha"), 0);
    assert.equal(parseLegacyDate(null), 0);
});
