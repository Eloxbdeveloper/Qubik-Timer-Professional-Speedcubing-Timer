/**
 * Deduplicacion de solves.
 * La identidad principal es el UUID del solve; el fingerprint compuesto
 * (event + modality + scramble + createdAt) se conserva solo como auxiliar
 * de diagnostico.
 */

/**
 * @typedef {object} SolveLike
 * @property {string} id UUID del solve.
 * @property {string} event
 * @property {string} modality
 * @property {string} scramble
 * @property {number} createdAt
 * @property {number} updatedAt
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

/**
 * Indexa solves por UUID. Si un mismo UUID aparece varias veces, conserva
 * la version con el updatedAt mas reciente.
 *
 * @param {SolveLike[]} solves
 * @returns {Map<string, SolveLike>}
 */
export function indexByUuid(solves) {
  const map = new Map();
  for (const solve of solves) {
    const existing = map.get(solve.id);
    if (!existing || solve.updatedAt > existing.updatedAt) {
      map.set(solve.id, solve);
    }
  }
  return map;
}

/**
 * Clasifica solves entrantes frente a los existentes.
 *
 * @param {Map<string, SolveLike>} incoming Indexados por UUID.
 * @param {Map<string, { updatedAt: number }>} existing UUID -> { updatedAt } de la BD.
 * @returns {{ toInsert: SolveLike[], toUpdate: SolveLike[], skipped: number }}
 */
export function classifySolves(incoming, existing) {
  const toInsert = [];
  const toUpdate = [];
  let skipped = 0;

  for (const [uuid, solve] of incoming) {
    const current = existing.get(uuid);
    if (!current) {
      toInsert.push(solve);
    } else if (solve.updatedAt > current.updatedAt) {
      toUpdate.push(solve);
    } else {
      skipped++;
    }
  }

  return { toInsert, toUpdate, skipped };
}
