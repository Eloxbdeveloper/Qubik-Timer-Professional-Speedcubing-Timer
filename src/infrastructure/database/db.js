import Dexie from "../../vendor/dexie.js";

/** Nombre de la base de datos nueva. La vieja ("registros") solo la toca el migrador. */
export const DATABASE_NAME = "qubik_timer";

/**
 * Crea la conexión Dexie (injectable).
 * @param {string} name
 * @returns {Dexie}
 */
export function createDatabase(name = DATABASE_NAME) {
  const db = new Dexie(name);
  db.version(1).stores({
    solves: "id, sessionId, createdAt, isDeleted",
    sessions: "id, [event+modality], isDeleted",
    settings: "key",
  });
  db.version(2).stores({
    solves: "[id+sessionId], id, sessionId, createdAt, isDeleted",
    sessions: "id, [event+modality], isDeleted",
    settings: "key",
  });
  return db;
}
