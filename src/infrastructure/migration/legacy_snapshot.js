import {
  isLegacySolveStore,
  resolveComboByStoreName,
} from "./legacy_combo_map.js";
import { mapLegacySolve } from "./legacy_solve_mapper.js";
import { mapLegacySettings } from "./legacy_settings_mapper.js";

/**
 * Construye el snapshot de migración a partir del contenido crudo de la base
 * legacy: una sesión por cada store de solves presente (aunque esté vacío) y
 * sus solves mapeados. El snapshot es agnóstico de IndexedDB; el repositorio
 * lo persiste.
 */

/**
 * @param {Record<string, unknown[]>} raw Contenido por store (readAll de LegacyDatabase).
 * @returns {{
 *   sessions: object[],
 *   solves: object[],
 *   settings: { config: object, averagePrefs: object, activeSessionKey: string | null },
 * }}
 */
export function buildLegacySnapshot(raw) {
  const sessionsByKey = new Map();
  const solvesBySession = new Map();
  const now = Date.now();

  for (const storeName of Object.keys(raw)) {
    if (!isLegacySolveStore(storeName)) continue;

    const combo = resolveComboByStoreName(storeName);
    if (!combo) continue;

    const { sessionKey, event, modality, sessionName } = combo;
    if (!sessionsByKey.has(sessionKey)) {
      sessionsByKey.set(sessionKey, { sessionKey, event, modality, sessionName });
      solvesBySession.set(sessionKey, []);
    }

    for (const record of raw[storeName] ?? []) {
      const solve = mapLegacySolve(record);
      if (solve) {
        solvesBySession
          .get(sessionKey)
          .push({ ...solve, sessionKey, event, modality });
      }
    }
  }

  const sessions = [];
  for (const { sessionKey, event, modality, sessionName } of sessionsByKey.values()) {
    const sessionSolves = solvesBySession.get(sessionKey) ?? [];
    const createdAt =
      sessionSolves.length > 0
        ? Math.min(...sessionSolves.map((s) => s.createdAt))
        : now;
    const updatedAt =
      sessionSolves.length > 0
        ? Math.max(...sessionSolves.map((s) => s.updatedAt ?? s.createdAt))
        : null;
    sessions.push({
      sessionKey,
      event,
      modality,
      name: sessionName,
      createdAt,
      updatedAt,
      isDeleted: false,
      deletedAt: null,
    });
  }

  const solves = [];
  for (const sessionSolves of solvesBySession.values()) {
    sessionSolves.sort((a, b) => a.createdAt - b.createdAt);
    solves.push(...sessionSolves);
  }

  const settings = mapLegacySettings({
    promDB: raw.promDB ?? [],
    configDB: raw.configDB ?? [],
    selects_db: raw.selects_db ?? [],
  });

  return { sessions, solves, settings };
}
