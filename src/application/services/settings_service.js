import { isValidCombo } from "../../domain/constants.js";
import { ValidationError } from "../../domain/errors.js";
import { isValidUuid } from "../../utils/uuid.js";
import { DEFAULT_THEME, validateTheme } from "../../domain/theme.js";

/** Valores por defecto de la configuración de usuario. */
export const DEFAULT_CONFIG = Object.freeze({
  inspection: false,
  hideTime: false,
  manualInput: false,
  stackmat: false,
  stackmatDevice: "",
  visualization: "2D",
  solvesLayout: "grid",
  theme: DEFAULT_THEME,
});

/** Valores por defecto de las preferencias de promedios. */
export const DEFAULT_AVERAGE_PREFS = Object.freeze({
  Mo3: "current",
  Ao5: "current",
  Ao12: "current",
  Ao25: "current",
  Ao50: "current",
  Ao100: "current",
});

const AVERAGE_KEYS = Object.freeze(Object.keys(DEFAULT_AVERAGE_PREFS));
const AVERAGE_MODES = Object.freeze(["current", "best"]);
const VISUALIZATION_VALUES = Object.freeze(["2D", "3D"]);
const SOLVES_LAYOUT_VALUES = Object.freeze(["grid", "list"]);

/**
 * Casos de uso de ajustes: expone acceso tipado sobre la tabla clave-valor.
 * Recibe el repositorio genérico y las claves de persistencia (inyección de dependencias).
 */
export class SettingsService {
  /** @type {import("../repositories/settings_repository.js").SettingsRepository} */
  #repository;

  /** @type {object} Claves de persistencia definidas en infraestructura. */
  #keys;

  /**
   * @param {import("../repositories/settings_repository.js").SettingsRepository} repository
   * @param {object} keys
   */
  constructor(repository, keys) {
    this.#repository = repository;
    this.#keys = keys;
  }

  /** @returns {Promise<object>} Configuración completa con defaults. */
  async getConfig() {
    const config = await this.#repository.get(this.#keys.CONFIG, {});
    return { ...DEFAULT_CONFIG, ...config };
  }

  /** @returns {Promise<object>} Solo los valores persistidos, sin defaults. */
  async exportConfig() {
    return this.#repository.get(this.#keys.CONFIG, {});
  }

  /** @param {object} config */
  async setConfig(config) {
    if (typeof config.visualization !== "undefined" && !VISUALIZATION_VALUES.includes(config.visualization)) {
      throw new ValidationError(`Invalid visualization: "${config.visualization}"`);
    }
    if (typeof config.solvesLayout !== "undefined" && !SOLVES_LAYOUT_VALUES.includes(config.solvesLayout)) {
      throw new ValidationError(`Invalid solvesLayout: "${config.solvesLayout}"`);
    }
    if (typeof config.theme !== "undefined") validateTheme(config.theme, "theme");
    for (const key of ["inspection", "hideTime", "manualInput", "stackmat"]) {
      if (typeof config[key] !== "undefined" && typeof config[key] !== "boolean") {
        throw new ValidationError(`${key} must be a boolean`);
      }
    }
    if (typeof config.stackmatDevice !== "undefined" && typeof config.stackmatDevice !== "string") {
      throw new ValidationError("stackmatDevice must be a string");
    }
    if (config.stackmat === true && config.manualInput === true) {
      throw new ValidationError("stackmat and manualInput cannot both be enabled");
    }
    await this.#repository.set(this.#keys.CONFIG, config);
  }

  /** @returns {Promise<object>} Preferencias de promedios con defaults. */
  async getAveragePrefs() {
    const prefs = await this.#repository.get(this.#keys.AVERAGE_PREFS, {});
    return { ...DEFAULT_AVERAGE_PREFS, ...prefs };
  }

  /** @returns {Promise<object>} Solo los valores persistidos, sin defaults. */
  async exportAveragePrefs() {
    return this.#repository.get(this.#keys.AVERAGE_PREFS, {});
  }

  /**
   * Actualiza las preferencias de promedios de forma parcial.
   * Fusiona las preferencias recibidas con las ya persistidas; las demás
   * preferencias existentes se conservan intactas.
   * @param {object} prefs
   */
  async setAveragePrefs(prefs) {
    for (const key of Object.keys(prefs)) {
      if (!AVERAGE_KEYS.includes(key)) {
        throw new ValidationError(`Unknown average: "${key}"`);
      }
      if (!AVERAGE_MODES.includes(prefs[key])) {
        throw new ValidationError(`Invalid mode for "${key}": "${prefs[key]}"`);
      }
    }
    const current = await this.#repository.get(this.#keys.AVERAGE_PREFS, {});
    await this.#repository.set(this.#keys.AVERAGE_PREFS, { ...current, ...prefs });
  }

  /**
   * Sesión activa de la UI.
   * @returns {Promise<{ event: string, modality: string, sessionId: string } | null>}
   */
  async getActive() {
    return this.#repository.get(this.#keys.ACTIVE, null);
  }

  /**
   * @param {{ event: string, modality: string, sessionId: string }} active
   * @returns {Promise<void>}
   */
  async setActive({ event, modality, sessionId }) {
    if (!isValidCombo(event, modality)) {
      throw new ValidationError(`Invalid combo: "${event}/${modality}"`);
    }
    if (!isValidUuid(sessionId)) {
      throw new ValidationError("sessionId must be a valid UUID v4");
    }
    await this.#repository.set(this.#keys.ACTIVE, { event, modality, sessionId });
  }

  /**
   * Marcador de migración (evita re-migrar o borrar la base antigua dos veces).
   * @returns {Promise<object | null>}
   */
  async getMigrationMark() {
    return this.#repository.get(this.#keys.MIGRATION, null);
  }

  /** @param {object} mark */
  async setMigrationMark(mark) {
    await this.#repository.set(this.#keys.MIGRATION, mark);
  }
}
