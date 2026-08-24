/**
 * @abstract Interfaz de repositorio de sesiones.
 * Trabaja con entidades Session (capa de dominio); la implementación concreta
 * vive en infraestructura y es la única que conoce Dexie/DTOs.
 */
export class SessionRepository {
  /**
   * @param {import("../../../domain/entities/session.js").Session} session
   * @returns {Promise<import("../../../domain/entities/session.js").Session>} Sesión persistida.
   */
  async add(session) {
    throw new Error("SessionRepository#add is not implemented");
  }

  /**
   * @param {string} id UUID
   * @returns {Promise<import("../../../domain/entities/session.js").Session | null>}
   */
  async getById(id) {
    throw new Error("SessionRepository#getById is not implemented");
  }

  /**
   * Sesiones de un combo, orden ascendente por creación.
   * @param {string} event
   * @param {string} modality
   * @returns {Promise<import("../../../domain/entities/session.js").Session[]>}
   */
  async listByCombo(event, modality) {
    throw new Error("SessionRepository#listByCombo is not implemented");
  }

  /**
   * @returns {Promise<import("../../../domain/entities/session.js").Session[]>}
   */
  async listAll() {
    throw new Error("SessionRepository#listAll is not implemented");
  }

  /**
   * @param {string} event
   * @param {string} modality
   * @returns {Promise<number>}
   */
  async countByCombo(event, modality) {
    throw new Error("SessionRepository#countByCombo is not implemented");
  }

  /**
   * @returns {Promise<number>}
   */
  async countAll() {
    throw new Error("SessionRepository#countAll is not implemented");
  }

  /**
   * @param {string} id UUID
   * @param {string} name
   * @returns {Promise<import("../../../domain/entities/session.js").Session>}
   */
  async rename(id, name) {
    throw new Error("SessionRepository#rename is not implemented");
  }

  /**
   * Elimina la sesión y sus solves en cascada, de forma atómica.
   * @param {string} id UUID
   * @returns {Promise<void>}
   */
  async deleteCascade(id) {
    throw new Error("SessionRepository#deleteCascade is not implemented");
  }

  /**
   * Fusiona sesiones duplicadas dentro del mismo combo (misma tripleta
   * event+modality+name). Mueve todos los solves a la sesión sobreviviente
   * (menor createdAt / UUID ordenado) y borra las cáscaras duplicadas. Idempotente: retorna 0 si
   * no hay duplicados.
   * @returns {Promise<{ merged: number }>} Número de grupos duplicados fusionados.
   */
  async mergeDuplicates() {
    throw new Error("SessionRepository#mergeDuplicates is not implemented");
  }
}
