import { test } from "node:test";
import assert from "node:assert/strict";

import "fake-indexeddb/auto";

import { createDatabase } from "../src/infrastructure/database/db.js";
import { DexieSettingsRepository } from "../src/infrastructure/database/repositories/dexie_settings_repository.js";
import { SettingsService } from "../src/application/services/settings_service.js";
import { SETTINGS_KEYS } from "../src/infrastructure/database/settings_keys.js";

let counter = 0;

function dbName() {
  return `test-settings-${Date.now()}-${counter++}`;
}

function createServices(name = dbName()) {
  const db = createDatabase(name);
  const repository = new DexieSettingsRepository(db);
  const settingsService = new SettingsService(repository, SETTINGS_KEYS);
  return { db, repository, settingsService, name };
}

test("setAveragePrefs fusiona parciales y conserva las demás preferencias", async () => {
  const { settingsService } = createServices();

  await settingsService.setAveragePrefs({ Ao5: "best" });
  await settingsService.setAveragePrefs({ Mo3: "best" });

  const prefs = await settingsService.getAveragePrefs();
  assert.equal(prefs.Ao5, "best");
  assert.equal(prefs.Mo3, "best");
  assert.equal(prefs.Ao12, "current");
});

test("setAveragePrefs permite actualizar la misma preferencia varias veces", async () => {
  const { settingsService } = createServices();

  await settingsService.setAveragePrefs({ Ao5: "best" });
  await settingsService.setAveragePrefs({ Ao5: "current" });
  await settingsService.setAveragePrefs({ Ao5: "best" });

  const exported = await settingsService.exportAveragePrefs();
  assert.deepEqual(exported, { Ao5: "best" });
});

test("setAveragePrefs funciona cuando averagePrefs no existe", async () => {
  const { settingsService } = createServices();

  await settingsService.setAveragePrefs({ Mo3: "best" });

  const exported = await settingsService.exportAveragePrefs();
  assert.deepEqual(exported, { Mo3: "best" });
});

test("setAveragePrefs conserva preferencias parcialmente definidas", async () => {
  const { settingsService } = createServices();

  await settingsService.setAveragePrefs({ Ao5: "best", Ao12: "current" });
  await settingsService.setAveragePrefs({ Mo3: "best" });

  const exported = await settingsService.exportAveragePrefs();
  assert.deepEqual(exported, {
    Ao5: "best",
    Ao12: "current",
    Mo3: "best",
  });
});

test("las preferencias persisten y sobreviven a una recarga de la aplicación", async () => {
  const name = dbName();
  const { db, settingsService } = createServices(name);

  await settingsService.setAveragePrefs({ Ao5: "best" });
  await settingsService.setAveragePrefs({ Mo3: "best" });

  const raw = await db.settings.get(SETTINGS_KEYS.AVERAGE_PREFS);
  assert.deepEqual(raw.value, { Ao5: "best", Mo3: "best" });

  await db.close();

  const db2 = createDatabase(name);
  const settingsService2 = new SettingsService(
    new DexieSettingsRepository(db2),
    SETTINGS_KEYS,
  );
  const prefs = await settingsService2.getAveragePrefs();

  assert.equal(prefs.Ao5, "best");
  assert.equal(prefs.Mo3, "best");
  assert.equal(prefs.Ao12, "current");
});

test("setAveragePrefs valida antes de escribir y no altera storage en errores", async () => {
  const { settingsService } = createServices();

  await settingsService.setAveragePrefs({ Ao5: "best" });

  await assert.rejects(
    () => settingsService.setAveragePrefs({ InvalidKey: "best" }),
    /Unknown average/,
  );

  await assert.rejects(
    () => settingsService.setAveragePrefs({ Ao5: "invalid" }),
    /Invalid mode/,
  );

  const exported = await settingsService.exportAveragePrefs();
  assert.deepEqual(exported, { Ao5: "best" });
});

test("setAveragePrefs no escribe valores por defecto en storage", async () => {
  const { settingsService } = createServices();

  await settingsService.setAveragePrefs({ Ao5: "best" });

  const exported = await settingsService.exportAveragePrefs();
  assert.equal(exported.Ao5, "best");
  assert.equal("Ao12" in exported, false);

  const prefs = await settingsService.getAveragePrefs();
  assert.equal(prefs.Ao12, "current");
});

test("actualizaciones consecutivas sobre claves distintas acumulan correctamente", async () => {
  const { settingsService } = createServices();

  await settingsService.setAveragePrefs({ Mo3: "best" });
  await settingsService.setAveragePrefs({ Ao5: "best" });
  await settingsService.setAveragePrefs({ Ao12: "best" });
  await settingsService.setAveragePrefs({ Ao25: "best" });
  await settingsService.setAveragePrefs({ Ao50: "best" });
  await settingsService.setAveragePrefs({ Ao100: "best" });

  const exported = await settingsService.exportAveragePrefs();
  assert.deepEqual(exported, {
    Mo3: "best",
    Ao5: "best",
    Ao12: "best",
    Ao25: "best",
    Ao50: "best",
    Ao100: "best",
  });
});

test("getConfig devuelve el tema oscuro por defecto y rechaza un tema inválido", async () => {
  const { settingsService } = createServices();
  const config = await settingsService.getConfig();
  assert.deepEqual(config.theme, { preset: "dark", overrides: {} });

  await settingsService.setConfig({ ...config, theme: { preset: "light", overrides: { "--accent": "#ff8800" } } });
  assert.equal((await settingsService.getConfig()).theme.preset, "light");

  await assert.rejects(
    () => settingsService.setConfig({ theme: { preset: "dark", overrides: { "--accent": "x" } } }),
    /#rrggbb/,
  );
});

test("stackmat: defaults, tipos y exclusión con manualInput", async () => {
  const { settingsService } = createServices();

  const config = await settingsService.getConfig();
  assert.equal(config.stackmat, false);
  assert.equal(config.stackmatDevice, "");

  await settingsService.setConfig({ stackmat: true, stackmatDevice: "mic-1" });
  assert.deepEqual(
    [(await settingsService.getConfig()).stackmat, (await settingsService.getConfig()).stackmatDevice],
    [true, "mic-1"],
  );

  await assert.rejects(() => settingsService.setConfig({ stackmat: "yes" }), /stackmat must be a boolean/);
  await assert.rejects(() => settingsService.setConfig({ stackmatDevice: 5 }), /stackmatDevice must be a string/);
  await assert.rejects(
    () => settingsService.setConfig({ stackmat: true, manualInput: true }),
    /cannot both be enabled/,
  );
});
