import { resolveComboByLabel } from "./legacy_combo_map.js";

/**
 * Convierte los stores de metadatos legacy (promDB, configDB, selects_db) a
 * los ajustes de la base nueva. Se resuelven por clave de registro (stats /
 * configuration), no por posición, tolerando registros ausentes.
 */

const AVERAGE_PREFS_KEYS = ["Mo3", "Ao5", "Ao12", "Ao25", "Ao50", "Ao100"];

/** Mapeo configuration legacy → clave de config nueva. */
const CONFIG_KEYS = Object.freeze({
  inspeccion: "inspection",
  ocultarTiempo: "hideTime",
  ingresoManual: "manualInput",
  visualizacion: "visualization",
});

/**
 * @param {unknown[]} [promDB]
 * @param {unknown[]} [configDB]
 * @param {unknown[]} [selects_db]
 * @returns {{
 *   config: Record<string, boolean | string>,
 *   averagePrefs: Record<string, "current" | "best">,
 *   activeSessionKey: string | null,
 * }}
 */
export function mapLegacySettings({
  promDB = [],
  configDB = [],
  selects_db = [],
} = {}) {
  const averagePrefs = {};
  for (const record of promDB) {
    const stats = record?.stats;
    if (typeof stats === "string" && AVERAGE_PREFS_KEYS.includes(stats)) {
      averagePrefs[stats] = record.actual === true ? "current" : "best";
    }
  }

  const config = {};
  for (const record of configDB) {
    const legacyKey = record?.configuration;
    if (typeof legacyKey === "string" && legacyKey in CONFIG_KEYS) {
      if (legacyKey === "visualizacion") {
        config.visualization = record.state === true ? "3D" : "2D";
      } else {
        config[CONFIG_KEYS[legacyKey]] = record.state === true;
      }
    }
  }

  const selectsVisualization = selects_db.find(
    (record) => record && typeof record.visualization !== "undefined",
  );
  if (selectsVisualization) {
    config.visualization = selectsVisualization.visualization === true ? "3D" : "2D";
  }

  let activeSessionKey = null;
  const activeRecord = selects_db.find((record) => record && record.state === true);
  if (activeRecord) {
    const combo = resolveComboByLabel(activeRecord.categoria);
    if (combo) {
      activeSessionKey = combo.sessionKey;
    }
  }

  return { config, averagePrefs, activeSessionKey };
}
