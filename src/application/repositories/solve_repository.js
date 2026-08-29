/**
 * @abstract Interfaz de repositorio de solves.
 * Trabaja con entidades Solve (capa de dominio); la implementación concreta
 * vive en infraestructura y es la única que conoce Dexie/DTOs.
 */
export class SolveRepository {
  /**
   * @param {import("../../../domain/entities/solve.js").Solve} solve
   * @returns {Promise<import("../../../domain/entities/solve.js").Solve>} Solve persistido (con id).
   */
  async add(solve) {
    throw new Error("SolveRepository#add is not implemented");
  }

  /**
   * Solves de una sesión, orden ascendente por fecha de creación.
   * @param {string} sessionId UUID de la sesión
   * @param {object} [opts]
   * @param {boolean} [opts.includeDeleted=false]
   * @returns {Promise<import("../../../domain/entities/solve.js").Solve[]>}
   */
  async listBySession(sessionId, { includeDeleted = false } = {}) {
    throw new Error("SolveRepository#listBySession is not implemented");
  }

  /**
   * Últimos solves de una sesión, orden descendente por fecha.
   * @param {string} sessionId UUID de la sesión
   * @param {number} limit
   * @param {object} [opts]
   * @param {boolean} [opts.includeDeleted=false]
   * @returns {Promise<import("../../../domain/entities/solve.js").Solve[]>}
   */
  async listRecentBySession(sessionId, limit, { includeDeleted = false } = {}) {
    throw new Error("SolveRepository#listRecentBySession is not implemented");
  }

  /**
   * @param {string} id
   * @param {null | "+2" | "DNF"} penaltyValue Valor ya validado.
   * @returns {Promise<void>}
   */
  async updatePenalty(id, penaltyValue) {
    throw new Error("SolveRepository#updatePenalty is not implemented");
  }

  /**
   * Busca varios solves por sus UUIDs.
   * Nota: con PK compuesta [id+sessionId], este método busca solo por id (puede devolver varios con mismo id en distintas sesiones).
   * Para identidad exacta por solveId+sessionId, usar findByCompositeKeys.
   * @param {string[]} ids
   * @param {object} [opts]
   * @param {boolean} [opts.includeDeleted=true]
   * @returns {Promise<import("../../../domain/entities/solve.js").Solve[]>} Solo los encontrados (sin nulls).
   */
  async findByIds(ids, { includeDeleted = true } = {}) {
    throw new Error("SolveRepository#findByIds is not implemented");
  }

  /**
   * Busca un solve por identidad compuesta solveId + sessionId.
   * @param {string} id UUID del solve.
   * @param {string} sessionId UUID de la sesión.
   * @param {object} [opts]
   * @param {boolean} [opts.includeDeleted=true]
   * @returns {Promise<import("../../../domain/entities/solve.js").Solve | null>}
   */
  async getByCompositeKey(id, sessionId, { includeDeleted = true } = {}) {
    throw new Error("SolveRepository#getByCompositeKey is not implemented");
  }

  /**
   * Busca múltiples solves por claves compuestas [id+sessionId].
   * @param {Array<{id: string, sessionId: string}>} keys
   * @param {object} [opts]
   * @param {boolean} [opts.includeDeleted=true]
   * @returns {Promise<import("../../../domain/entities/solve.js").Solve[]>} Solo los encontrados (sin nulls).
   */
  async findByCompositeKeys(keys, { includeDeleted = true } = {}) {
    throw new Error("SolveRepository#findByCompositeKeys is not implemented");
  }

  /**
   * Reemplaza un solve existente por una nueva version de la entidad.
   * El solve debe tener un id valido y existir en persistencia.
   * @param {import("../../../domain/entities/solve.js").Solve} solve
   * @returns {Promise<void>}
   */
  async update(solve) {
    throw new Error("SolveRepository#update is not implemented");
  }

  /**
   * Soft-delete de un solve.
   * @param {string} id
   * @returns {Promise<void>}
   */
  async delete(id) {
    throw new Error("SolveRepository#delete is not implemented");
  }

  /**
   * @param {string} id UUID
   * @param {object} [opts]
   * @param {boolean} [opts.includeDeleted=true]
   * @returns {Promise<import("../../../domain/entities/solve.js").Solve | null>}
   */
  async getById(id, { includeDeleted = true } = {}) {
    throw new Error("SolveRepository#getById is not implemented");
  }
}
