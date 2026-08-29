/**
 * Adapter de la Screen Wake Lock API del navegador.
 * Es el unico punto del proyecto que conoce `navigator.wakeLock`.
 * Captura errores de plataforma y nunca propaga excepciones al llamador.
 */
export class BrowserWakeLockProvider {
  /** @type {Navigator|undefined} */
  #navigator;

  /** @type {WakeLockSentinel|null} */
  #sentinel;

  /** @type {Promise<boolean>|null} */
  #requestPromise;

  /**
   * @param {Navigator|undefined} [navigator]
   */
  constructor(navigator = globalThis.navigator) {
    this.#navigator = navigator;
    this.#sentinel = null;
    this.#requestPromise = null;
  }

  /** @returns {boolean} */
  get isSupported() {
    return (
      this.#navigator !== undefined &&
      this.#navigator !== null &&
      typeof this.#navigator === "object" &&
      "wakeLock" in this.#navigator
    );
  }

  /** @returns {boolean} */
  get isActive() {
    return this.#sentinel !== null;
  }

  /**
   * Solicita el wake lock de pantalla.
   * Es idempotente: si ya hay un lock activo, no pide otro.
   * Las llamadas concurrentes comparten la promesa en vuelo.
   *
   * @returns {Promise<boolean>}
   */
  async request() {
    if (!this.isSupported) return false;
    if (this.#sentinel !== null) return true;
    if (this.#requestPromise !== null) return this.#requestPromise;

    this.#requestPromise = (async () => {
      try {
        // @ts-ignore — el getter isSupported ya verifico la existencia.
        const sentinel = await this.#navigator.wakeLock.request("screen");

        this.#sentinel = sentinel;

        sentinel.addEventListener(
          "release",
          () => {
            // Solo limpiar si seguimos teniendo el mismo sentinel.
            if (this.#sentinel === sentinel) {
              this.#sentinel = null;
            }
          },
          { once: true },
        );

        return true;
      } catch (error) {
        console.warn("No se pudo adquirir el wake lock:", error);
        return false;
      } finally {
        this.#requestPromise = null;
      }
    })();

    return this.#requestPromise;
  }

  /**
   * Libera el wake lock si esta activo.
   * Es seguro llamarlo cuando no hay lock.
   *
   * @returns {Promise<void>}
   */
  async release() {
    const sentinel = this.#sentinel;
    if (sentinel === null) return;

    this.#sentinel = null;

    try {
      await sentinel.release();
    } catch (error) {
      console.warn("Error al liberar el wake lock:", error);
    }
  }
}
