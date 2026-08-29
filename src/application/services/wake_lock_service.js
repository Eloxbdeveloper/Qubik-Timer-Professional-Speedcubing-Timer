/**
 * Caso de uso: mantener la pantalla despierta mientras la app este activa.
 * No conoce el DOM ni `navigator`; delega toda la plataforma en el provider
 * inyectado.
 */
export class WakeLockService {
  /** @type {import("../../infrastructure/browser/wake_lock_provider.js").BrowserWakeLockProvider} */
  #provider;

  /** @type {Promise<boolean>|null} */
  #ensurePromise;

  /**
   * @param {import("../../infrastructure/browser/wake_lock_provider.js").BrowserWakeLockProvider} provider
   */
  constructor(provider) {
    this.#provider = provider;
    this.#ensurePromise = null;
  }

  /**
   * Garantiza que el wake lock este activo.
   * Es idempotente y maneja llamadas concurrentes sin duplicar solicitudes.
   * Nunca lanza excepciones.
   *
   * @returns {Promise<boolean>}
   */
  async ensureActive() {
    if (this.#provider.isActive) return true;
    if (this.#ensurePromise !== null) return this.#ensurePromise;

    this.#ensurePromise = this.#provider
      .request()
      .catch(() => false)
      .finally(() => {
        this.#ensurePromise = null;
      });

    return this.#ensurePromise;
  }

  /**
   * Libera el wake lock si esta activo.
   * Nunca lanza excepciones.
   *
   * @returns {Promise<boolean>}
   */
  async release() {
    try {
      await this.#provider.release();
      return true;
    } catch {
      return false;
    }
  }
}
