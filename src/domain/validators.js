import { ValidationError } from "./errors.js";

const MAX_SESSION_NAME_LENGTH = 20;

const FORBIDDEN_CHARS = /[\n\r|]/;

/**
 * Valida y normaliza un nombre de sesion.
 * Aplica trim, rechaza nombres vacios/solo espacios, saltos de linea,
 * el caracter pipe (delimitador de sessionKey) y longitud > 20 caracteres.
 *
 * @param {string} name
 * @returns {string} Nombre normalizado (trimmed)
 * @throws {ValidationError}
 */
export function validateSessionName(name) {
  if (typeof name !== "string") {
    throw new ValidationError("Session name must be a string");
  }

  const trimmed = name.trim();

  if (trimmed === "") {
    throw new ValidationError("Session name must be a non-empty string");
  }

  if (FORBIDDEN_CHARS.test(trimmed)) {
    throw new ValidationError("Session name contains invalid characters");
  }

  if (trimmed.length > MAX_SESSION_NAME_LENGTH) {
    throw new ValidationError(`Session name exceeds ${MAX_SESSION_NAME_LENGTH} characters`);
  }

  return trimmed;
}

export { MAX_SESSION_NAME_LENGTH };
