/**
 * Utilidades para UUID v4.
 * Centraliza el formato y la validacion usados por solves.
 */

const UUID_V4_REGEX = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

/**
 * @param {unknown} value
 * @returns {boolean}
 */
export function isValidUuid(value) {
  return typeof value === "string" && UUID_V4_REGEX.test(value);
}

/**
 * Genera un UUID v4 usando la API del navegador.
 * Wrapper para facilitar testing y futuros cambios de generador.
 * @returns {string}
 */
export function randomUuid() {
  return crypto.randomUUID();
}
