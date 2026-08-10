/**
 * Deduplicacion de solves basada en el identificador compuesto:
 * event + modality + scramble + createdAt.
 * Funciones puras, sin dependencias de infraestructura.
 */

/**
 * @typedef {object} SolveLike
 * @property {string} event
 * @property {string} modality
 * @property {string} scramble
 * @property {number} createdAt
 */

/**
 * Genera la clave compuesta que identifica un solve de forma unica.
 *
 * @param {SolveLike} solve
 * @returns {string}
 */
export function solveFingerprint(solve) {
  return `${solve.event}|${solve.modality}|${solve.scramble}|${solve.createdAt}`;
}

/**
 * Filtra los solves entrantes eliminando los que ya existen.
 *
 * @param {SolveLike[]} existingSolves Solves ya persistidos.
 * @param {SolveLike[]} incomingSolves Solves candidatos a importar.
 * @returns {SolveLike[]} Solves que realmente son nuevos.
 */
export function findNewSolves(existingSolves, incomingSolves) {
  const existingKeys = new Set(existingSolves.map(solveFingerprint));
  return incomingSolves.filter((solve) => !existingKeys.has(solveFingerprint(solve)));
}

/**
 * Agrupa solves por clave compuesta.
 * Util para detectar duplicados internos dentro del mismo archivo.
 *
 * @param {SolveLike[]} solves
 * @returns {Map<string, SolveLike[]>}
 */
export function groupSolvesByFingerprint(solves) {
  const groups = new Map();
  for (const solve of solves) {
    const key = solveFingerprint(solve);
    if (!groups.has(key)) {
      groups.set(key, []);
    }
    groups.get(key).push(solve);
  }
  return groups;
}
