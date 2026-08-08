import {
  LEGACY_DATABASE_NAME,
  isLegacyStoreName,
  isLegacySolveStore,
} from "./legacy_combo_map.js";

/** Error lanzado cuando la base antigua tiene un schema no compatible. */
export class IncompatibleLegacyDatabaseError extends Error {
  constructor(message) {
    super(message);
    this.name = new.target.name;
  }
}

/**
 * Promisifica una petición IndexedDB (request).
 * @template T
 * @param {IDBRequest<T>} request
 * @returns {Promise<T>}
 */
function requestToPromise(request) {
  return new Promise((resolve, reject) => {
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
}

/**
 * Lector de la base de datos legacy "registros".
 * Conoce el schema antiguo y expone las operaciones de lectura/borrado;
 * nunca escribe en ella. La escritura de la migración es responsabilidad
 * del repositorio sobre la base nueva.
 */
export class LegacyDatabase {
  /** @type {IDBDatabase | null} */
  #connection = null;

  /**
   * Comprueba si la base antigua existe, sin efectos colaterales.
   * Usa `indexedDB.databases()` cuando está disponible; el fallback abre la
   * base sin versión y, si la creó (no existía), la borra para no dejar huella.
   * @returns {Promise<boolean>}
   */
  async exists() {
    if (typeof indexedDB !== "undefined" && typeof indexedDB.databases === "function") {
      try {
        const dbs = await indexedDB.databases();
        return dbs.some((db) => db.name === LEGACY_DATABASE_NAME);
      } catch {
        // Si falla, se intenta el fallback de apertura.
      }
    }
    return this.#existsByProbe();
  }

  /**
   * Fallback de `exists()` para entornos sin `indexedDB.databases()`.
   * @returns {Promise<boolean>}
   */
  #existsByProbe() {
    return new Promise((resolve) => {
      let created = false;
      const request = indexedDB.open(LEGACY_DATABASE_NAME);
      request.onupgradeneeded = () => {
        created = true;
      };
      request.onsuccess = () => {
        const db = request.result;
        db.close();
        if (created) {
          const del = indexedDB.deleteDatabase(LEGACY_DATABASE_NAME);
          del.onsuccess = () => resolve(false);
          del.onerror = () => resolve(false);
          del.onblocked = () => resolve(false);
        } else {
          resolve(true);
        }
      };
      request.onerror = () => resolve(false);
      request.onblocked = () => resolve(false);
    });
  }

  /**
   * Abre la base legacy y valida su schema. Si hay un store desconocido o
   * la base no tiene ningún store de solves, lanza IncompatibleLegacyDatabaseError.
   * @returns {Promise<void>}
   */
  async open() {
    if (this.#connection) {
      await this.close();
    }
    const db = await this.#openRaw();
    try {
      this.#assertCompatibleSchema(db);
    } catch (error) {
      db.close();
      throw error;
    }
    this.#connection = db;
  }

  /**
   * @returns {Promise<IDBDatabase>}
   */
  #openRaw() {
    return new Promise((resolve, reject) => {
      const request = indexedDB.open(LEGACY_DATABASE_NAME);
      request.onsuccess = () => resolve(request.result);
      request.onerror = () => reject(request.error);
      request.onblocked = () => reject(new Error(`Database "${LEGACY_DATABASE_NAME}" is blocked`));
    });
  }

  /**
   * Valida que todos los stores pertenezcan al schema legacy y que exista al
   * menos un store de solves (evita migrar una base vacía o ajena).
   * @param {IDBDatabase} db
   */
  #assertCompatibleSchema(db) {
    const storeNames = Array.from(db.objectStoreNames);
    const unknown = storeNames.filter((name) => !isLegacyStoreName(name));
    if (unknown.length > 0) {
      throw new IncompatibleLegacyDatabaseError(
        `Legacy database has unknown object store(s): ${unknown.join(", ")}`,
      );
    }
    if (!storeNames.some(isLegacySolveStore)) {
      throw new IncompatibleLegacyDatabaseError(
        `Legacy database has no solve stores: ${storeNames.join(", ")}`,
      );
    }
  }

  /**
   * Lee el contenido de todos los stores de la base legacy.
   * @returns {Promise<Record<string, unknown[]>>} store name → registros.
   */
  async readAll() {
    this.#assertOpen();
    const db = this.#connection;
    const storeNames = Array.from(db.objectStoreNames);
    const result = {};
    for (const storeName of storeNames) {
      result[storeName] = await this.#getAll(db, storeName);
    }
    return result;
  }

  /**
   * @param {IDBDatabase} db
   * @param {string} storeName
   * @returns {Promise<unknown[]>}
   */
  #getAll(db, storeName) {
    return new Promise((resolve, reject) => {
      const transaction = db.transaction(storeName, "readonly");
      const request = transaction.objectStore(storeName).getAll();
      request.onsuccess = () => resolve(request.result ?? []);
      request.onerror = () => reject(request.error);
      transaction.onerror = () => reject(transaction.error);
    });
  }

  /** @returns {boolean} True si hay una conexión abierta. */
  get isOpen() {
    return this.#connection !== null;
  }

  /**
   * Cierra la conexión interna, si existe.
   * @returns {Promise<void>}
   */
  async close() {
    if (this.#connection) {
      this.#connection.close();
      this.#connection = null;
    }
  }

  /**
   * Borra la base legacy (cerrando antes la conexión interna).
   * Resuelve `{ deleted: true }` en éxito o `{ deleted: false, blocked }` si
   * otra conexión la mantiene abierta (p. ej. la app legacy en ejecución).
   * @returns {Promise<{ deleted: boolean, blocked?: boolean }>}
   */
  async delete() {
    await this.close();
    return new Promise((resolve) => {
      const request = indexedDB.deleteDatabase(LEGACY_DATABASE_NAME);
      request.onsuccess = () => resolve({ deleted: true });
      request.onerror = () => resolve({ deleted: false });
      request.onblocked = () => resolve({ deleted: false, blocked: true });
    });
  }

  /** @private */
  #assertOpen() {
    if (!this.#connection) {
      throw new Error("LegacyDatabase is not open");
    }
  }
}
