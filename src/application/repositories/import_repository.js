/**
 * @abstract Puerto de repositorio para importacion masiva.
 * Encapsula la escritura atomica de sesiones y solves durante una importacion.
 */
export class ImportRepository {
  /**
   * Inserta sesiones y solves de forma atomica.
   *
   * @param {object} input
   * @param {import("../../domain/entities/session.js").Session[]} input.sessionsToCreate Sesiones sin id.
   * @param {Map<string, number>} input.existingSessionIds Mapa clave de sesion -> id para sesiones ya existentes.
   * @param {object[]} input.solvesToCreate Datos planos de solves con `sessionName` (aun no resuelto a sessionId).
   * @param {object[]} input.solvesToUpdate Solves existentes a reemplazar por la version importada.
   * @returns {Promise<{ sessionsImported: number, solvesImported: number, solvesUpdated: number }>}
   */
  async importBatch({ sessionsToCreate, existingSessionIds, solvesToCreate, solvesToUpdate }) {
    throw new Error("ImportRepository#importBatch is not implemented");
  }
}
