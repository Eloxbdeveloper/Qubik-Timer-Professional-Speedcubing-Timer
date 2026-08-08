/**
 * @abstract Interfaz de repositorio de ajustes (tabla clave-valor).
 * La implementación concreta vive en infraestructura.
 */
export class SettingsRepository {
  /**
   * @template T
   * @param {string} key
   * @param {T} [defaultValue=null]
   * @returns {Promise<T>}
   */
  async get(key, defaultValue = null) {
    throw new Error("SettingsRepository#get is not implemented");
  }

  /**
   * @param {string} key
   * @param {unknown} value
   * @returns {Promise<void>}
   */
  async set(key, value) {
    throw new Error("SettingsRepository#set is not implemented");
  }

  /**
   * @param {string} key
   * @returns {Promise<void>}
   */
  async remove(key) {
    throw new Error("SettingsRepository#remove is not implemented");
  }
}
