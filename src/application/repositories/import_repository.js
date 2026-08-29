/**
 * @abstract Puerto de repositorio para importacion masiva.
 * Encapsula la escritura atomica de sesiones y solves durante una importacion.
 * Identidad de sesión por UUID (string).
 */
export class ImportRepository {
  /**
   * Inserta sesiones y solves de forma atomica.
   *
   * @param {object} input
   * @param {import("../../domain/entities/session.js").Session[]} input.sessionsToCreate Sesiones con UUID.
   * @param {object[]} input.sessionsToUpdate Sesiones existentes a actualizar (isDeleted, deletedAt, name, updatedAt).
   * @param {Map<string, string>} input.existingSessionIds Mapa UUID payload -> UUID DB para sesiones ya existentes.
   * @param {object[]} input.solvesToCreate Datos planos de solves con `sessionId` (UUID ya resuelto).
   * @param {object[]} input.solvesToUpdate Solves existentes a reemplazar por la version importada.
   * @param {number} [input.maxSessionsPerEvent] Limite de sesiones por combo; por defecto usa el valor de produccion.
   * @returns {Promise<{ sessionsImported: number, sessionsUpdated: number, sessionsDeleted: number, solvesImported: number, solvesUpdated: number, solvesDeleted: number }>}
   */
  async importBatch({ sessionsToCreate, sessionsToUpdate, existingSessionIds, solvesToCreate, solvesToUpdate }) {
    throw new Error("ImportRepository#importBatch is not implemented");
  }
}
