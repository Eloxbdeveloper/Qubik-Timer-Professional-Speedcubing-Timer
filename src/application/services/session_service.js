import { Session } from "../../domain/entities/session.js";
import {
  DEFAULT_SESSIONS_PER_EVENT,
  MAX_SESSIONS_PER_EVENT,
  isValidCombo,
  listCombos,
} from "../../domain/constants.js";
import {
  DuplicateSessionError,
  LastSessionError,
  MaxSessionsReachedError,
  NotFoundError,
  ValidationError,
} from "../../domain/errors.js";
import { validateSessionName } from "../../domain/validators.js";
import { isValidUuid } from "../../utils/uuid.js";

let lastCreatedAt = 0;

/**
 * Casos de uso de sesiones. Orquesta el repositorio inyectado; no conoce Dexie.
 * Reglas de negocio:
 * - Máximo MAX_SESSIONS_PER_EVENT (10) sesiones por combo (solo activas).
 * - No se puede eliminar la última sesión de un combo (siempre queda una activa).
 * - El seed solo corre cuando la tabla está vacía (primer arranque o migración).
 * - updatedAt solo se actualiza cuando hay cambio real.
 * Identidad por UUID.
 */
export class SessionService {
  /** @type {import("../repositories/session_repository.js").SessionRepository} */
  #repository;

  /** @param {import("../repositories/session_repository.js").SessionRepository} repository */
  constructor(repository) {
    this.#repository = repository;
  }

  /**
   * Sesiones de un combo, en orden de creación.
   * @param {string} event
   * @param {string} modality
   * @param {object} [opts]
   * @param {boolean} [opts.includeDeleted=false]
   * @returns {Promise<Session[]>}
   */
  async listByCombo(event, modality, { includeDeleted = false } = {}) {
    assertValidCombo(event, modality);
    return this.#repository.listByCombo(event, modality, { includeDeleted });
  }

  /**
   * @param {object} [opts]
   * @param {boolean} [opts.includeDeleted=false]
   * @returns {Promise<Session[]>}
   */
  async listAll({ includeDeleted = false } = {}) {
    return this.#repository.listAll({ includeDeleted });
  }

  /**
   * Crea una sesión validando el límite del combo.
   * @param {object} input
   * @param {string} input.event
   * @param {string} input.modality
   * @param {string} [input.name] Si se omite, se auto-numera (Session N).
   * @returns {Promise<Session>}
   */
  async createSession({ event, modality, name }) {
    assertValidCombo(event, modality);
    const count = await this.#repository.countByCombo(event, modality, { includeDeleted: false });
    if (count >= MAX_SESSIONS_PER_EVENT) {
      throw new MaxSessionsReachedError(
        `Max sessions reached (${MAX_SESSIONS_PER_EVENT}) for "${event}/${modality}"`,
      );
    }

    let finalName;
    if (name !== undefined && name !== null) {
      finalName = validateSessionName(name);
      const sessions = await this.#repository.listByCombo(event, modality, { includeDeleted: false });
      if (sessions.some((s) => s.name === finalName)) {
        throw new DuplicateSessionError(
          `A session named "${finalName}" already exists in "${event}/${modality}"`,
        );
      }
    } else {
      // Auto-numeración evitando colisión con nombres existentes (p. ej. tras borrados)
      const sessions = await this.#repository.listByCombo(event, modality, { includeDeleted: false });
      const existingNames = new Set(sessions.map((s) => s.name));
      let n = count + 1;
      while (existingNames.has(`Session ${n}`) && n <= MAX_SESSIONS_PER_EVENT + sessions.length + 10) n++;
      finalName = `Session ${n}`;
    }

    let now = Date.now();
    if (now <= lastCreatedAt) now = lastCreatedAt + 1;
    lastCreatedAt = now;
    const session = new Session({
      event,
      modality,
      name: finalName,
      createdAt: now,
      updatedAt: null,
      isDeleted: false,
      deletedAt: null,
      isDefault: false,
    });
    return this.#repository.add(session);
  }

  /**
   * @param {string} id UUID
   * @param {string} name
   * @returns {Promise<Session>}
   */
  async renameSession(id, name) {
    if (!isValidUuid(id)) throw new ValidationError(`Invalid session id: ${id}`);
    const normalizedName = validateSessionName(name);
    const session = await this.assertSessionExists(id);
    if (session.isDeleted) {
      throw new NotFoundError(`Session ${id} is deleted`);
    }
    if (session.name === normalizedName) {
      return session; // Sin cambio -> no tocar updatedAt
    }
    const sessionsInCombo = await this.#repository.listByCombo(session.event, session.modality, { includeDeleted: false });
    const duplicate = sessionsInCombo.find(
      (s) => s.id !== id && s.name === normalizedName,
    );
    if (duplicate) {
      throw new DuplicateSessionError(
        `A session named "${normalizedName}" already exists in "${session.event}/${session.modality}"`,
      );
    }
    return this.#repository.rename(id, normalizedName);
  }

  /**
   * Elimina la sesión y sus solves en cascada (soft-delete). Bloquea si es la última del combo.
   * @param {string} id UUID
   * @returns {Promise<void>}
   */
  async deleteSession(id) {
    if (!isValidUuid(id)) throw new ValidationError(`Invalid session id: ${id}`);
    const session = await this.assertSessionExists(id);
    if (session.isDeleted) return;
    const remaining = await this.#repository.countByCombo(session.event, session.modality, { includeDeleted: false });
    if (remaining <= 1) {
      throw new LastSessionError(
        `Cannot delete the last session of "${session.event}/${session.modality}"`,
      );
    }
    await this.#repository.deleteCascade(id);
  }

  /**
   * Crea DEFAULT_SESSIONS_PER_EVENT sesiones en cada combo sin ninguna.
   * Idempotente: en instalaciones nuevas siembra todos los combos y en bases
   * existentes solo hace backfill de los combos añadidos posteriormente
   * (p. ej. nuevas modalidades), sin tocar los datos ya creados.
   * @returns {Promise<{ created: number }>}
   */
  async seedDefaults() {
    const now = Date.now();
    let created = 0;
    for (const { event, modality } of listCombos()) {
      const count = await this.#repository.countByCombo(event, modality, { includeDeleted: false });
      if (count > 0) continue;
      for (let i = 1; i <= DEFAULT_SESSIONS_PER_EVENT; i++) {
        await this.#repository.add(
          new Session({ event, modality, name: `Session ${i}`, createdAt: now, updatedAt: null, isDeleted: false, deletedAt: null, isDefault: true }),
        );
        created++;
      }
    }
    return { created };
  }

  /**
   * Fusiona sesiones duplicadas dentro de cada combo (misma tripleta
   * event+modality+name). Mueve todos los solves a la sesión sobreviviente
   * y elimina las cáscaras duplicadas. Idempotente.
   * @returns {Promise<{ merged: number }>}
   */
  async mergeDuplicateSessions() {
    return this.#repository.mergeDuplicates();
  }

  /**
   * @param {string} id UUID
   * @returns {Promise<Session>}
   */
  async assertSessionExists(id) {
    if (!isValidUuid(id)) throw new ValidationError(`Invalid session id: ${id}`);
    const session = await this.#repository.getById(id, { includeDeleted: true });
    if (!session) {
      throw new NotFoundError(`Session ${id} not found`);
    }
    return session;
  }
}

/** @param {string} event @param {string} modality */
function assertValidCombo(event, modality) {
  if (!isValidCombo(event, modality)) {
    throw new ValidationError(`Invalid combo: "${event}/${modality}"`);
  }
}
