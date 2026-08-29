/**
 * @abstract Interfaz de repositorio de migración.
 * Persiste un snapshot de la base legacy en la base nueva de forma atómica.
 */
export class MigrationRepository {
  /**
   * Escribe sesiones, solves, settings y la marca de migración en una única
   * transacción atómica. Si falla, no queda ningún dato de la migración.
   * @param {object} snapshot
   * @returns {Promise<{ sessions: number, solves: number }>} conteos escritos.
   */
  async writeSnapshot(snapshot) {
    throw new Error("MigrationRepository#writeSnapshot is not implemented");
  }
}
