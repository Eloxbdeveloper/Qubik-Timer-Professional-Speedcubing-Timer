/**
 * Deduplicacion de solves.
 * La identidad principal es el UUID del solve; el fingerprint compuesto
 * (event + modality + scramble + createdAt) se conserva solo como auxiliar
 * de diagnostico.
 */

/**
 * @typedef {object} SolveLike
 * @property {string} id UUID del solve.
 * @property {string} sessionId UUID de la sesión.
 * @property {string} event
 * @property {string} modality
 * @property {string} scramble
 * @property {number} createdAt
 * @property {number | null} updatedAt
 * @property {boolean} [isDeleted]
 * @property {number | null} [deletedAt]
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
 * Genera la clave compuesta solveId + sessionId que identifica un solve de forma unica.
 *
 * @param {SolveLike} solve
 * @returns {string}
 */
export function solveCompositeKey(solve) {
  return `${solve.id}|${solve.sessionId}`;
}

/**
 * Indexa solves por UUID. Si un mismo UUID aparece varias veces, conserva
 * la version con el updatedAt mas reciente.
 * Prioriza: updatedAt no-null > null; si ambos no-null, mayor gana; si isDeleted difiere,
 * prioriza el que tiene isDeleted=true con mayor updatedAt o el más reciente.
 * @deprecated Usar indexByCompositeKey para identidad por solveId+sessionId.
 *
 * @param {SolveLike[]} solves
 * @returns {Map<string, SolveLike>}
 */
export function indexByUuid(solves) {
  const map = new Map();
  for (const solve of solves) {
    const existing = map.get(solve.id);
    if (!existing) {
      map.set(solve.id, solve);
      continue;
    }
    const existingUpdated = existing.updatedAt ?? -1;
    const incomingUpdated = solve.updatedAt ?? -1;
    if (incomingUpdated > existingUpdated) {
      map.set(solve.id, solve);
    } else if (incomingUpdated === existingUpdated) {
      // Desempate: isDeleted=true gana para propagar borrado
      if (solve.isDeleted && !existing.isDeleted) {
        map.set(solve.id, solve);
      }
    }
  }
  return map;
}

/**
 * Indexa solves por clave compuesta solveId + sessionId. Si la misma tupla
 * aparece varias veces, conserva la version con el updatedAt mas reciente.
 * Prioriza: updatedAt no-null > null; si ambos no-null, mayor gana; si isDeleted difiere,
 * prioriza el que tiene isDeleted=true con mayor updatedAt o el más reciente.
 *
 * @param {SolveLike[]} solves
 * @returns {Map<string, SolveLike>}
 */
export function indexByCompositeKey(solves) {
  const map = new Map();
  for (const solve of solves) {
    const key = solveCompositeKey(solve);
    const existing = map.get(key);
    if (!existing) {
      map.set(key, solve);
      continue;
    }
    const existingUpdated = existing.updatedAt ?? -1;
    const incomingUpdated = solve.updatedAt ?? -1;
    if (incomingUpdated > existingUpdated) {
      map.set(key, solve);
    } else if (incomingUpdated === existingUpdated) {
      if (solve.isDeleted && !existing.isDeleted) {
        map.set(key, solve);
      }
    }
  }
  return map;
}

/**
 * Clasifica solves entrantes frente a los existentes.
 * Considera isDeleted como cambio semántico que siempre requiere actualización
 * si difiere, independientemente de updatedAt. Para cambios no-delete,
 * compara updatedAt con LWW (last-writer-wins).
 * La clave del Map debe ser la identidad compuesta solveId+sessionId (solveCompositeKey).
 *
 * @param {Map<string, SolveLike>} incoming Indexados por clave compuesta solveId|sessionId.
 * @param {Map<string, { updatedAt: number | null, isDeleted: boolean }>} existing Clave compuesta -> { updatedAt, isDeleted } de la BD.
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
      continue;
    }
    // Si isDeleted difiere, siempre actualizar (propagar borrado/restauración)
    if (solve.isDeleted !== current.isDeleted) {
      toUpdate.push(solve);
      continue;
    }
    // Si ambos eliminados, no hacer nada
    if (solve.isDeleted && current.isDeleted) {
      skipped++;
      continue;
    }
    // Ambos no eliminados: comparar updatedAt (LWW)
    const incomingUpdated = solve.updatedAt ?? -1;
    const currentUpdated = current.updatedAt ?? -1;
    if (incomingUpdated > currentUpdated) {
      toUpdate.push(solve);
    } else {
      skipped++;
    }
  }

  return { toInsert, toUpdate, skipped };
}
