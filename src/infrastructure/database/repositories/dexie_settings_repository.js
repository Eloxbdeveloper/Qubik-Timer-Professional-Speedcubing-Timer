import { SettingsRepository } from "../../../application/repositories/settings_repository.js";

/**
 * Implementación genérica de SettingsRepository sobre la tabla clave-valor `settings`.
 * Un único repositorio sirve a todas las claves (config, averagePrefs, active, migrated) — DRY.
 */
export class DexieSettingsRepository extends SettingsRepository {
  /** @type {Dexie} */
  #db;

  /** @param {Dexie} db */
  constructor(db) {
    super();
    this.#db = db;
  }

  /** @inheritDoc */
  async get(key, defaultValue = null) {
    const record = await this.#db.settings.get(key);
    return record ? record.value : defaultValue;
  }

  /** @inheritDoc */
  async set(key, value) {
    await this.#db.settings.put({ key, value });
  }

  /** @inheritDoc */
  async remove(key) {
    await this.#db.settings.delete(key);
  }
}
