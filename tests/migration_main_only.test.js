import { test } from "node:test";
import assert from "node:assert/strict";

import {
    listLegacySolveStores,
    isLegacySolveStore,
    resolveComboByLabel,
} from "../src/infrastructure/migration/legacy_combo_map.js";
import { mapLegacySettings } from "../src/infrastructure/migration/legacy_settings_mapper.js";
import {
    parseLegacyDate,
    mapLegacySolve,
} from "../src/infrastructure/migration/legacy_solve_mapper.js";
import { buildLegacySnapshot } from "../src/infrastructure/migration/legacy_snapshot.js";
import { PENALTY } from "../src/domain/constants.js";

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

test("legacy_solve_mapper: mapea penalizaciones correctamente", () => {
    const none = mapLegacySolve({ time: "12.34", dnf: false, masDos: false, date: "" });
    assert.equal(none.penalty, PENALTY.NONE);

    const plusTwo = mapLegacySolve({ time: "12.34", dnf: false, masDos: true, date: "" });
    assert.equal(plusTwo.penalty, PENALTY.PLUS_TWO);

    const dnf = mapLegacySolve({ time: "12.34", dnf: true, masDos: false, date: "" });
    assert.equal(dnf.penalty, PENALTY.DNF);

    const both = mapLegacySolve({ time: "12.34", dnf: true, masDos: true, date: "" });
    assert.equal(both.penalty, PENALTY.DNF);
});

test("legacy_solve_mapper: descarta solves con tiempo inválido", () => {
    assert.equal(mapLegacySolve({ time: "abc" }), null);
    assert.equal(mapLegacySolve({ time: "-1" }), null);
    assert.equal(mapLegacySolve({ time: null }), null);
    assert.equal(mapLegacySolve({ time: undefined }), null);
});

test("legacy_solve_mapper: acepta tiempo cero como válido", () => {
    const solve = mapLegacySolve({ time: "0", dnf: false, masDos: false, date: "" });
    assert.equal(solve.timeMs, 0);
});

test("legacy_solve_mapper: convierte tiempo de segundos a ms", () => {
    const solve = mapLegacySolve({ time: "12.345", dnf: false, masDos: false, date: "" });
    assert.equal(solve.timeMs, 12345);
});

test("legacy_solve_mapper: usa scramble vacío si falta o no es string", () => {
    const withoutScramble = mapLegacySolve({ time: "12.34", dnf: false, masDos: false, date: "" });
    assert.equal(withoutScramble.scramble, "");

    const nullScramble = mapLegacySolve({ time: "12.34", dnf: false, masDos: false, scramble: null, date: "" });
    assert.equal(nullScramble.scramble, "");
});

test("legacy_snapshot: construye snapshot vacío sin errores", () => {
    const snapshot = buildLegacySnapshot({
        promDB: [],
        configDB: [],
        selects_db: [],
    });

    assert.equal(snapshot.sessions.length, 0);
    assert.equal(snapshot.solves.length, 0);
    assert.deepEqual(snapshot.settings.config, {});
    assert.deepEqual(snapshot.settings.averagePrefs, {});
    assert.equal(snapshot.settings.activeSessionKey, null);
});

test("legacy_snapshot: crea sesiones aunque los stores estén vacíos", () => {
    const snapshot = buildLegacySnapshot({
        cube3x3: [],
        cube3x3_session2: [],
        cube3x3_session3: [],
        cube3x3_oh: [],
        cube3x3_oh_session2: [],
        cube3x3_oh_session3: [],
        cube3x3_blind: [],
        cube3x3_blind_session2: [],
        cube3x3_blind_session3: [],
        promDB: [],
        configDB: [],
        selects_db: [],
    });

    assert.equal(snapshot.sessions.length, 9);
    assert.equal(snapshot.solves.length, 0);
});

test("legacy_snapshot: mapea solves con su sesión, evento y modalidad correctos", () => {
    const snapshot = buildLegacySnapshot({
        cube3x3: [
            { time: "10.00", dnf: false, masDos: false, scramble: "R U R'", date: "August 09, 2026 at 8:38 PM" },
        ],
        cube3x3_oh: [
            { time: "15.00", dnf: false, masDos: true, scramble: "L F", date: "August 09, 2026 at 8:39 PM" },
        ],
        cube3x3_blind: [],
        cube3x3_session2: [],
        cube3x3_session3: [],
        cube3x3_oh_session2: [],
        cube3x3_oh_session3: [],
        cube3x3_blind_session2: [],
        cube3x3_blind_session3: [],
        promDB: [],
        configDB: [],
        selects_db: [],
    });

    assert.equal(snapshot.sessions.length, 9);
    assert.equal(snapshot.solves.length, 2);

    const standardSolve = snapshot.solves.find((s) => s.modality === "standard");
    assert.equal(standardSolve.event, "3x3x3");
    assert.equal(standardSolve.timeMs, 10000);
    assert.equal(standardSolve.penalty, PENALTY.NONE);

    const ohSolve = snapshot.solves.find((s) => s.modality === "oneHanded");
    assert.equal(ohSolve.event, "3x3x3");
    assert.equal(ohSolve.timeMs, 15000);
    assert.equal(ohSolve.penalty, PENALTY.PLUS_TWO);
});

test("legacy_snapshot: ignora stores desconocidos y mantiene metadata", () => {
    const snapshot = buildLegacySnapshot({
        cube3x3: [{ time: "10.00", dnf: false, masDos: false, scramble: "", date: "" }],
        configDB: [{ configuration: "inspeccion", state: true }],
        selects_db: [{ categoria: "3x3 Session 1", state: true }],
        promDB: [{ stats: "Ao5", actual: true }],
        unknown_store: [{ foo: "bar" }],
    });

    assert.equal(snapshot.sessions.length, 1);
    assert.equal(snapshot.solves.length, 1);
    assert.equal(snapshot.settings.config.inspection, true);
    assert.equal(snapshot.settings.activeSessionKey, "3x3x3|standard|1");
});

test("legacy_snapshot: sort estable - misma fecha preserva orden original de insercion", () => {
    const raw = {
        cube3x3: [
            { time: "10.00", dnf: false, masDos: false, scramble: "A", date: "August 10, 2026 at 9:51 PM" },
            { time: "11.00", dnf: false, masDos: true,  scramble: "B", date: "August 10, 2026 at 9:51 PM" },
            { time: "12.00", dnf: false, masDos: false, scramble: "C", date: "August 10, 2026 at 9:51 PM" },
            { time: "13.00", dnf: true,  masDos: false, scramble: "D", date: "August 10, 2026 at 9:51 PM" },
            { time: "14.00", dnf: true,  masDos: true,  scramble: "E", date: "August 10, 2026 at 9:51 PM" },
            { time: "15.00", dnf: true,  masDos: true,  scramble: "F", date: "August 10, 2026 at 9:51 PM" },
        ],
        cube3x3_session2: [],
        cube3x3_session3: [],
        cube3x3_oh: [],
        cube3x3_oh_session2: [],
        cube3x3_oh_session3: [],
        cube3x3_blind: [],
        cube3x3_blind_session2: [],
        cube3x3_blind_session3: [],
        promDB: [],
        configDB: [],
        selects_db: [],
    };

    const snapshot = buildLegacySnapshot(raw);
    assert.equal(snapshot.solves.length, 6);

    assert.equal(snapshot.solves[0].scramble, "A");
    assert.equal(snapshot.solves[1].scramble, "B");
    assert.equal(snapshot.solves[2].scramble, "C");
    assert.equal(snapshot.solves[3].scramble, "D");
    assert.equal(snapshot.solves[4].scramble, "E");
    assert.equal(snapshot.solves[5].scramble, "F");
});

test("legacy_snapshot: sort estable - misma fecha en sesiones de OH y Blind intercaladas", () => {
    const raw = {
        cube3x3: [
            { time: "10.00", dnf: false, masDos: false, scramble: "S1-A", date: "August 10, 2026 at 9:51 PM" },
            { time: "11.00", dnf: false, masDos: false, scramble: "S1-B", date: "August 10, 2026 at 9:51 PM" },
        ],
        cube3x3_oh: [
            { time: "12.00", dnf: false, masDos: false, scramble: "OH-A", date: "August 10, 2026 at 9:51 PM" },
            { time: "13.00", dnf: true,  masDos: false, scramble: "OH-B", date: "August 10, 2026 at 9:51 PM" },
        ],
        cube3x3_blind: [
            { time: "14.00", dnf: true,  masDos: true,  scramble: "BL-A", date: "August 10, 2026 at 9:51 PM" },
        ],
        cube3x3_session2: [],
        cube3x3_session3: [],
        cube3x3_oh_session2: [],
        cube3x3_oh_session3: [],
        cube3x3_blind_session2: [],
        cube3x3_blind_session3: [],
        promDB: [],
        configDB: [],
        selects_db: [],
    };

    const snapshot = buildLegacySnapshot(raw);
    assert.equal(snapshot.solves.length, 5);

    const standardSolves = snapshot.solves.filter((s) => s.modality === "standard");
    assert.equal(standardSolves.length, 2);
    assert.equal(standardSolves[0].scramble, "S1-A");
    assert.equal(standardSolves[1].scramble, "S1-B");

    const ohSolves = snapshot.solves.filter((s) => s.modality === "oneHanded");
    assert.equal(ohSolves.length, 2);
    assert.equal(ohSolves[0].scramble, "OH-A");
    assert.equal(ohSolves[1].scramble, "OH-B");

    const blindSolves = snapshot.solves.filter((s) => s.modality === "blindfolded");
    assert.equal(blindSolves.length, 1);
    assert.equal(blindSolves[0].scramble, "BL-A");
});

test("legacy_snapshot: sort por fecha - fechas diferentes dentro de la misma sesion", () => {
    const raw = {
        cube3x3: [
            { time: "16.00", dnf: false, masDos: false, scramble: "TARDE", date: "August 10, 2026 at 9:53 PM" },
            { time: "10.00", dnf: false, masDos: false, scramble: "PRIMERO", date: "August 10, 2026 at 9:50 PM" },
            { time: "14.00", dnf: false, masDos: false, scramble: "MEDIO", date: "August 10, 2026 at 9:51 PM" },
        ],
        cube3x3_session2: [],
        cube3x3_session3: [],
        cube3x3_oh: [],
        cube3x3_oh_session2: [],
        cube3x3_oh_session3: [],
        cube3x3_blind: [],
        cube3x3_blind_session2: [],
        cube3x3_blind_session3: [],
        promDB: [],
        configDB: [],
        selects_db: [],
    };

    const snapshot = buildLegacySnapshot(raw);
    assert.equal(snapshot.solves.length, 3);

    assert.equal(snapshot.solves[0].scramble, "PRIMERO");
    assert.equal(snapshot.solves[1].scramble, "MEDIO");
    assert.equal(snapshot.solves[2].scramble, "TARDE");
});

test("legacy_snapshot: sort estable - bloques de misma fecha intercalados con fechas distintas", () => {
    const raw = {
        cube3x3: [
            { time: "10.00", dnf: false, masDos: false, scramble: "9:50-A", date: "August 10, 2026 at 9:50 PM" },
            { time: "11.00", dnf: false, masDos: false, scramble: "9:50-B", date: "August 10, 2026 at 9:50 PM" },
            { time: "12.00", dnf: false, masDos: true,  scramble: "9:51-A", date: "August 10, 2026 at 9:51 PM" },
            { time: "13.00", dnf: true,  masDos: false, scramble: "9:51-B", date: "August 10, 2026 at 9:51 PM" },
            { time: "14.00", dnf: false, masDos: false, scramble: "9:50-C", date: "August 10, 2026 at 9:50 PM" },
            { time: "15.00", dnf: true,  masDos: true,  scramble: "9:52-A", date: "August 10, 2026 at 9:52 PM" },
        ],
        cube3x3_session2: [],
        cube3x3_session3: [],
        cube3x3_oh: [],
        cube3x3_oh_session2: [],
        cube3x3_oh_session3: [],
        cube3x3_blind: [],
        cube3x3_blind_session2: [],
        cube3x3_blind_session3: [],
        promDB: [],
        configDB: [],
        selects_db: [],
    };

    const snapshot = buildLegacySnapshot(raw);
    assert.equal(snapshot.solves.length, 6);

    assert.equal(snapshot.solves[0].scramble, "9:50-A");
    assert.equal(snapshot.solves[1].scramble, "9:50-B");
    assert.equal(snapshot.solves[2].scramble, "9:50-C");
    assert.equal(snapshot.solves[3].scramble, "9:51-A");
    assert.equal(snapshot.solves[4].scramble, "9:51-B");
    assert.equal(snapshot.solves[5].scramble, "9:52-A");
});
