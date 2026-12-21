import { isEvent, listModalities, PENALTY_VALUES, MAX_MANUAL_TIME_MS } from "../constants.js";
import { ValidationError } from "../errors.js";
import { isValidUuid, randomUuid } from "../../utils/uuid.js";
import { createSessionDto } from "../../infrastructure/database/dto/session_dto.js";
import { validateSessionName } from "../validators.js";
import { EXPORT_VERSION } from "./export_builder.js";
import { validateTheme } from "../theme.js";

/**
 * @typedef {object} ImportPayload
 * @property {number} version
 * @property {number} exportedAt
 * @property {import("../../infrastructure/database/dto/session_dto.js").SessionDto[]} sessions
 * @property {ImportSolve[]} solves
 * @property {object} [settings]
 */

/**
 * @typedef {object} ImportSolve
 * @property {string} id UUID del solve.
 * @property {string} sessionId UUID de la sesión (referencia principal).
 * @property {string} event
 * @property {string} modality
 * @property {string} sessionName
 * @property {number} timeMs
 * @property {string} scramble
 * @property {null | "+2" | "DNF"} penalty
 * @property {number} createdAt
 * @property {number | null} updatedAt
 * @property {boolean} isDeleted
 * @property {number | null} deletedAt
 */

const VALID_ROOT_KEYS = Object.freeze(["version", "exportedAt", "sessions", "solves", "settings"]);
const VALID_SESSION_KEYS = Object.freeze(["id", "event", "modality", "name", "createdAt", "updatedAt", "isDeleted", "deletedAt", "isDefault"]);
const VALID_SOLVE_KEYS = Object.freeze(["id", "sessionId", "event", "modality", "sessionName", "timeMs", "scramble", "penalty", "createdAt", "updatedAt", "isDeleted", "deletedAt"]);
const VALID_SETTING_KEYS = Object.freeze(["config", "averagePrefs"]);
const CONFIG_KEYS = Object.freeze(["inspection", "hideTime", "manualInput", "stackmat", "stackmatDevice", "visualization", "solvesLayout", "theme"]);
const AVERAGE_KEYS = Object.freeze(["Mo3", "Ao5", "Ao12", "Ao25", "Ao50", "Ao100"]);
const AVERAGE_MODES = Object.freeze(["current", "best"]);
const VISUALIZATION_VALUES = Object.freeze(["2D", "3D"]);
const SOLVES_LAYOUT_VALUES = Object.freeze(["grid", "list"]);

/**
 * Valida y normaliza un payload de importacion.
 * Lanza ValidationError si el archivo no es valido.
 *
 * @param {unknown} raw
 * @returns {ImportPayload}
 */
export function validateImportPayload(raw) {
  if (raw === null || typeof raw !== "object" || Array.isArray(raw)) {
    throw new ValidationError("Import payload must be an object");
  }

  const payload = /** @type {object} */ (raw);

  assertNoUnknownRootKeys(payload);

  assertFieldExists(payload, "version");
  assertFieldExists(payload, "sessions");
  assertFieldExists(payload, "solves");

  const version = assertNumber(payload, "version");
  if (version !== EXPORT_VERSION) {
    throw new ValidationError(`Unsupported export version: ${version}`);
  }

  const exportedAt = payload.exportedAt !== undefined
    ? assertPositiveInt(payload, "exportedAt")
    : undefined;

  const sessions = assertArray(payload, "sessions").map((item, index) =>
    validateSession(item, index),
  );

  const solves = assertArray(payload, "solves").map((item, index) =>
    validateSolve(item, index),
  );

  assertNoDuplicateSessions(sessions);

  const settings = payload.settings !== undefined
    ? validateSettings(payload.settings)
    : undefined;

  assertNoOrphanSolves(solves, sessions);

  return {
    version,
    exportedAt,
    sessions,
    solves,
    settings,
  };
}

function validateSession(item, index) {
  if (item === null || typeof item !== "object") {
    throw new ValidationError(`Session at index ${index} must be an object`);
  }
  assertNoUnknownKeys(item, VALID_SESSION_KEYS, `Session at index ${index}`);
  if (item.id !== undefined && !isValidUuid(item.id)) {
    throw new ValidationError(`Session at index ${index}: id must be a valid UUID v4`);
  }
  // Normalizar isDeleted/deletedAt/isDefault defaults
  const normalized = {
    isDeleted: false,
    deletedAt: null,
    updatedAt: null,
    isDefault: false,
    ...item,
  };
  if (normalized.id === undefined) {
    normalized.id = randomUuid();
  }
  try {
    const dto = createSessionDto(normalized);
    assertTemporalCoherence(dto.createdAt, dto.updatedAt, `Session at index ${index}`);
    return dto;
  } catch (error) {
    throw new ValidationError(`Session at index ${index}: ${error.message}`);
  }
}

function validateSolve(item, index) {
  if (item === null || typeof item !== "object") {
    throw new ValidationError(`Solve at index ${index} must be an object`);
  }

  assertNoUnknownKeys(item, VALID_SOLVE_KEYS, `Solve at index ${index}`);

  const {
    id,
    sessionId,
    event,
    modality,
    sessionName,
    timeMs,
    scramble,
    penalty,
    createdAt,
    updatedAt = null,
    isDeleted = false,
    deletedAt = null,
  } = item;

  if (!isValidUuid(id)) {
    throw new ValidationError(`Solve at index ${index}: id must be a valid UUID v4`);
  }
  if (sessionId !== undefined && sessionId !== null) {
    if (!isValidUuid(sessionId)) {
      throw new ValidationError(`Solve at index ${index}: sessionId must be a valid UUID v4`);
    }
  }
  try {
    validateSessionName(sessionName);
  } catch (error) {
    throw new ValidationError(`Solve at index ${index}: ${error.message}`);
  }
  if (!isEvent(event)) {
    throw new ValidationError(`Solve at index ${index}: Unknown event: "${event}"`);
  }
  if (!listModalities(event).includes(modality)) {
    throw new ValidationError(
      `Solve at index ${index}: Invalid modality "${modality}" for event "${event}"`,
    );
  }
  if (!Number.isInteger(timeMs) || timeMs < 0 || timeMs > MAX_MANUAL_TIME_MS) {
    throw new ValidationError(`Solve at index ${index}: Invalid timeMs: ${timeMs}`);
  }
  if (typeof scramble !== "string") {
    throw new ValidationError(`Solve at index ${index}: scramble must be a string`);
  }
  if (penalty !== null && !PENALTY_VALUES.includes(penalty)) {
    throw new ValidationError(`Solve at index ${index}: Invalid penalty: "${penalty}"`);
  }
  if (!Number.isInteger(createdAt) || createdAt <= 0) {
    throw new ValidationError(`Solve at index ${index}: Invalid createdAt: ${createdAt}`);
  }
  if (updatedAt !== null && (!Number.isInteger(updatedAt) || updatedAt <= 0)) {
    throw new ValidationError(`Solve at index ${index}: Invalid updatedAt: ${updatedAt}`);
  }
  if (typeof isDeleted !== "boolean") {
    throw new ValidationError(`Solve at index ${index}: isDeleted must be boolean`);
  }
  if (deletedAt !== null && (!Number.isInteger(deletedAt) || deletedAt <= 0)) {
    throw new ValidationError(`Solve at index ${index}: deletedAt must be integer timestamp > 0 or null`);
  }
  if (isDeleted && deletedAt === null) {
    throw new ValidationError(`Solve at index ${index}: deletedAt must be set when isDeleted is true`);
  }
  if (!isDeleted && deletedAt !== null) {
    throw new ValidationError(`Solve at index ${index}: deletedAt must be null when isDeleted is false`);
  }
  assertTemporalCoherence(createdAt, updatedAt, `Solve at index ${index}`);

  return {
    id,
    sessionId,
    event,
    modality,
    sessionName: validateSessionName(sessionName),
    timeMs,
    scramble,
    penalty,
    createdAt,
    updatedAt,
    isDeleted,
    deletedAt,
  };
}

function validateSettings(raw) {
  if (raw === null || typeof raw !== "object" || Array.isArray(raw)) {
    throw new ValidationError("settings must be an object");
  }

  for (const key of Object.keys(raw)) {
    if (!VALID_SETTING_KEYS.includes(key)) {
      throw new ValidationError(`Unknown settings key: "${key}"`);
    }
  }

  if (raw.config !== undefined) {
    validateConfig(raw.config);
  }
  if (raw.averagePrefs !== undefined) {
    validateAveragePrefs(raw.averagePrefs);
  }

  return raw;
}

function validateConfig(config) {
  if (config === null || typeof config !== "object") {
    throw new ValidationError("settings.config must be an object");
  }
  for (const key of Object.keys(config)) {
    if (!CONFIG_KEYS.includes(key)) {
      throw new ValidationError(`Unknown config key: "${key}"`);
    }
  }
  for (const key of ["inspection", "hideTime", "manualInput", "stackmat"]) {
    if (config[key] !== undefined && typeof config[key] !== "boolean") {
      throw new ValidationError(`config.${key} must be a boolean`);
    }
  }
  if (config.stackmatDevice !== undefined && typeof config.stackmatDevice !== "string") {
    throw new ValidationError("config.stackmatDevice must be a string");
  }
  if (config.stackmat === true && config.manualInput === true) {
    throw new ValidationError("config.stackmat and config.manualInput cannot both be enabled");
  }
  if (config.visualization !== undefined && !VISUALIZATION_VALUES.includes(config.visualization)) {
    throw new ValidationError(`config.visualization must be "2D" or "3D"`);
  }
  if (config.solvesLayout !== undefined && !SOLVES_LAYOUT_VALUES.includes(config.solvesLayout)) {
    throw new ValidationError(`config.solvesLayout must be "grid" or "list"`);
  }
  if (config.theme !== undefined) validateTheme(config.theme, "config.theme");
}

function validateAveragePrefs(prefs) {
  if (prefs === null || typeof prefs !== "object") {
    throw new ValidationError("settings.averagePrefs must be an object");
  }
  for (const key of Object.keys(prefs)) {
    if (!AVERAGE_KEYS.includes(key)) {
      throw new ValidationError(`Unknown average key: "${key}"`);
    }
    if (!AVERAGE_MODES.includes(prefs[key])) {
      throw new ValidationError(`Invalid mode for "${key}": "${prefs[key]}"`);
    }
  }
}

function assertNoDuplicateSessions(sessions) {
  const seenById = new Map();
  const seenByKey = new Map();
  for (let index = 0; index < sessions.length; index++) {
    const session = sessions[index];
    if (seenById.has(session.id)) {
      throw new ValidationError(
        `Session at index ${index} duplicates session at index ${seenById.get(
          session.id,
        )}: id "${session.id}"`,
      );
    }
    seenById.set(session.id, index);
    const key = sessionKey(session.event, session.modality, session.name);
    if (seenByKey.has(key)) {
      throw new ValidationError(
        `Session at index ${index} duplicates session at index ${seenByKey.get(
          key,
        )}: "${session.name}" for ${session.event}/${session.modality}`,
      );
    }
    seenByKey.set(key, index);
  }
}

function assertNoOrphanSolves(solves, sessions) {
  const validIds = new Set(sessions.map((s) => s.id));
  const validKeys = new Set(sessions.map((s) => sessionKey(s.event, s.modality, s.name)));

  for (let i = 0; i < solves.length; i++) {
    const solve = solves[i];
    if (solve.sessionId) {
      if (!validIds.has(solve.sessionId)) {
        throw new ValidationError(
          `Solve at index ${i} references unknown sessionId "${solve.sessionId}" ` +
            `for combo ${solve.event}/${solve.modality}`,
        );
      }
    } else {
      const key = sessionKey(solve.event, solve.modality, solve.sessionName);
      if (!validKeys.has(key)) {
        throw new ValidationError(
          `Solve at index ${i} references unknown session "${solve.sessionName}" ` +
            `for combo ${solve.event}/${solve.modality}`,
        );
      }
    }
  }
}

function assertNoUnknownRootKeys(payload) {
  assertNoUnknownKeys(payload, VALID_ROOT_KEYS);
}

function assertNoUnknownKeys(obj, allowedKeys, context) {
  for (const key of Object.keys(obj)) {
    if (!allowedKeys.includes(key)) {
      throw new ValidationError(`${context ?? "object"}: Unknown key "${key}"`);
    }
  }
}

function assertFieldExists(payload, field) {
  if (!(field in payload)) {
    throw new ValidationError(`Missing required field: ${field}`);
  }
}

function assertNumber(payload, field) {
  const value = payload[field];
  if (!Number.isInteger(value)) {
    throw new ValidationError(`Invalid ${field}: ${value}`);
  }
  return value;
}

function assertPositiveInt(payload, field) {
  const value = payload[field];
  if (!Number.isInteger(value) || value <= 0) {
    throw new ValidationError(`Invalid ${field}: ${value}`);
  }
  return value;
}

function assertTemporalCoherence(createdAt, updatedAt, context) {
  if (updatedAt !== null && createdAt > updatedAt) {
    throw new ValidationError(
      `${context}: createdAt (${createdAt}) must be <= updatedAt (${updatedAt})`,
    );
  }
}

function assertArray(payload, field) {
  const value = payload[field];
  if (!Array.isArray(value)) {
    throw new ValidationError(`Invalid ${field}: must be an array`);
  }
  return value;
}

function sessionKey(event, modality, name) {
  return `${event}|${modality}|${name}`;
}
