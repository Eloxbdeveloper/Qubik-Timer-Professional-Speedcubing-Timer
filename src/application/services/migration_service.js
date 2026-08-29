import { IncompatibleLegacyDatabaseError } from "../../infrastructure/migration/legacy_db.js";

/**
 * Estados de resultado de la migración.
 */
export const MIGRATION_STATUS = Object.freeze({
  MIGRATED: "migrated",
  ALREADY_MIGRATED: "already-migrated",
  NO_LEGACY: "no-legacy",
  INCOMPATIBLE: "incompatible",
  FAILED: "failed",
});

/**
 * Caso de uso de migración. Orquesta el acceso a la base legacy, el build del
 * snapshot y el repositorio de la base nueva, garantizando atomicidad:
 * - Si falla antes/ durante la transacción de escritura → sin marca ni borrado,
 *   se reintenta en el próximo arranque.
 * - Si el borrado de la legacy queda bloqueado pero la copia fue exitosa → la
 *   marca ya escrita (deletedLegacy:false) evita duplicados y se reintenta el
 *   borrado en el próximo arranque.
 */
export class MigrationService {
  /** @type {import("../repositories/migration_repository.js").MigrationRepository} */
  #repository;

  /** @type {import("../../infrastructure/migration/legacy_db.js").LegacyDatabase} */
  #legacyDb;

  /** @type {import("../repositories/settings_repository.js").SettingsRepository} */
  #settingsRepository;

  /** @type {object} Claves de persistencia definidas en infraestructura. */
  #keys;

  /** @type {(raw: Record<string, unknown[]>) => object} Builder de snapshot. */
  #buildSnapshot;

  /**
   * @param {object} deps
   * @param {import("../repositories/migration_repository.js").MigrationRepository} deps.repository
   * @param {import("../../infrastructure/migration/legacy_db.js").LegacyDatabase} deps.legacyDb
   * @param {import("../repositories/settings_repository.js").SettingsRepository} deps.settingsRepository
   * @param {object} deps.keys
   * @param {(raw: Record<string, unknown[]>) => object} deps.buildSnapshot
   */
  constructor({ repository, legacyDb, settingsRepository, keys, buildSnapshot }) {
    this.#repository = repository;
    this.#legacyDb = legacyDb;
    this.#settingsRepository = settingsRepository;
    this.#keys = keys;
    this.#buildSnapshot = buildSnapshot;
  }

  /**
   * Ejecuta la migración de "registros" a la base nueva.
   * @returns {Promise<{ status: string, counts?: { sessions: number, solves: number }, error?: string }>}
   */
  async migrate() {
    const existingMark = await this.#settingsRepository.get(this.#keys.MIGRATION, null);
    if (existingMark) {
      await this.#retryLegacyCleanup(existingMark);
      return { status: MIGRATION_STATUS.ALREADY_MIGRATED };
    }

    if (!(await this.#legacyDb.exists())) {
      return { status: MIGRATION_STATUS.NO_LEGACY };
    }

    try {
      await this.#legacyDb.open();
    } catch (error) {
      if (error instanceof IncompatibleLegacyDatabaseError) {
        return { status: MIGRATION_STATUS.INCOMPATIBLE, error: error.message };
      }
      return { status: MIGRATION_STATUS.FAILED, error: error.message };
    }

    try {
      const raw = await this.#legacyDb.readAll();
      const snapshot = this.#buildSnapshot(raw);
      const counts = {
        sessions: snapshot.sessions.length,
        solves: snapshot.solves.length,
      };

      const mark = {
        version: 1,
        migratedAt: Date.now(),
        counts,
        deletedLegacy: false,
      };

      await this.#repository.writeSnapshot({ ...snapshot, mark });

      await this.#markLegacyDeleted(mark);
      return { status: MIGRATION_STATUS.MIGRATED, counts };
    } catch (error) {
      await this.#legacyDb.close();
      return { status: MIGRATION_STATUS.FAILED, error: error.message };
    }
  }

  /**
   * Borra la base legacy y actualiza la marca. Si el borrado queda bloqueado
   * (p. ej. la app legacy mantiene la conexión abierta), la marca conserva
   * `deletedLegacy:false` para reintentarlo en el próximo arranque.
   * @param {object} mark
   */
  async #markLegacyDeleted(mark) {
    const result = await this.#legacyDb.delete();
    if (result.deleted) {
      await this.#settingsRepository.set(this.#keys.MIGRATION, {
        ...mark,
        deletedLegacy: true,
      });
    }
  }

  /**
   * En una migración ya completada, intenta terminar el borrado pendiente.
   * @param {object} existingMark
   */
  async #retryLegacyCleanup(existingMark) {
    if (existingMark.deletedLegacy) return;
    const result = await this.#legacyDb.delete();
    if (result.deleted) {
      await this.#settingsRepository.set(this.#keys.MIGRATION, {
        ...existingMark,
        deletedLegacy: true,
      });
    }
  }
}
