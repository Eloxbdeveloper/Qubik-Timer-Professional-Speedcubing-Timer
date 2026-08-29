/**
 * Estadística WCA pura.
 * Funciones sin DOM ni IndexedDB, seguras de importar desde cualquier capa
 * y unit-testear con node:test.
 *
 * Convención de orden: los arrays de tiempos llegan **newest-first** (el solve
 * más reciente en el índice 0), igual que devuelve `StatsService.listBySession`.
 * Por eso "current" es siempre el prefijo del array y las ventanas móviles
 * avanzan de los solves más nuevos a los más antiguos.
 *
 * Representación de tiempos: números en milisegundos; `null` = DNF.
 * Un promedio inválido (ventanas insuficientes o DNFs que exceden la
 * tolerancia WCA) se devuelve como `null`. Mo3 devuelve el literal `"DNF"`
 * cuando algún solve de la terna es DNF (compatibilidad con la UI legada).
 */

/** Reglas de truncado WCA por tamaño de ventana. */
const AVERAGE_RULES = Object.freeze({
  3: { best: 0, worst: 0, maxDnf: 0 },
  5: { best: 1, worst: 1, maxDnf: 1 },
  12: { best: 1, worst: 1, maxDnf: 1 },
  25: { best: 2, worst: 2, maxDnf: 2 },
  50: { best: 3, worst: 3, maxDnf: 3 },
  100: { best: 5, worst: 5, maxDnf: 5 },
});

/** @param {number[]} values @returns {number} */
function mean(values) {
  if (values.length === 0) return null;
  return values.reduce((sum, value) => sum + value, 0) / values.length;
}

/**
 * Convierte solves a tiempos efectivos en ms (`null` para DNF).
 * @param {import("../../entities/solve.js").Solve[]} solves
 * @returns {(number | null)[]}
 */
export function toEffectiveTimes(solves) {
  return solves.map((solve) => solve.effectiveTimeMs);
}

/**
 * Mean of 3: cualquier DNF invalida la terna.
 * @param {(number | null)[]} times Newest-first.
 * @returns {number | "DNF" | null} Media en ms; "DNF" si la terna tiene un DNF; null si hay <3.
 */
export function meanOf3(times) {
  if (times.length < 3) return null;
  const [a, b, c] = [times[0], times[1], times[2]];
  if (a === null || b === null || c === null) return "DNF";
  return (a + b + c) / 3;
}

/**
 * Average of N (WCA): descarta los N/5 mejores y N/5 peores tiempos; los DNFs
 * ocupan los puestos de los peores. DNFs por encima de la tolerancia → null.
 * @param {(number | null)[]} times Newest-first.
 * @param {3 | 5 | 12 | 25 | 50 | 100} n
 * @returns {number | null} Promedio en ms, o null si es inválido/insuficiente.
 */
export function averageOfN(times, n) {
  const rule = AVERAGE_RULES[n];
  if (!rule) throw new Error(`Unsupported average size: ${n}`);
  if (times.length < n) return null;

  const valid = [];
  let dnf = 0;
  for (let i = 0; i < n; i++) {
    if (times[i] === null) dnf++;
    else valid.push(times[i]);
  }
  if (dnf > rule.maxDnf) return null;

  valid.sort((a, b) => a - b);
  const kept = valid.slice(rule.best);
  const worstToDrop = rule.worst - dnf;
  if (worstToDrop > 0) kept.splice(kept.length - Math.min(worstToDrop, kept.length));

  return mean(kept);
}

/**
 * Calcula el promedio de una ventana a partir de sus tiempos válidos ya
 * ordenados y el número de DNFs. Equivalente a averageOfN pero sin volver a
 * ordenar. Usado por el caché de sesión y por bestWindowAverage deslizante.
 *
 * @param {number[]} sortedValidAsc tiempos válidos ordenados ascendentemente
 * @param {number} dnfCount número de DNFs en la ventana
 * @param {3 | 5 | 12 | 25 | 50 | 100} n tamaño de ventana
 * @returns {number | null}
 */
export function trimmedWindowMean(sortedValidAsc, dnfCount, n) {
  const rule = AVERAGE_RULES[n];
  if (!rule) throw new Error(`Unsupported average size: ${n}`);
  if (sortedValidAsc.length + dnfCount !== n) {
    throw new Error("Inconsistent window state");
  }
  if (dnfCount > rule.maxDnf) return null;

  const worstToDrop = rule.worst - dnfCount;
  const keptCount = n - rule.best - rule.worst;
  if (keptCount <= 0) return null;

  let sum = 0;
  for (const value of sortedValidAsc) sum += value;

  let dropBestSum = 0;
  for (let i = 0; i < rule.best; i++) dropBestSum += sortedValidAsc[i];

  let dropWorstSum = 0;
  const len = sortedValidAsc.length;
  for (let i = 0; i < worstToDrop; i++) dropWorstSum += sortedValidAsc[len - 1 - i];

  return (sum - dropBestSum - dropWorstSum) / keptCount;
}

/**
 * Inserta un valor numérico en un array ordenado ascendente.
 * Complejidad O(n), n<=100, lo suficientemente rápido para ventanas WCA.
 * @param {number[]} arr
 * @param {number} value
 */
function insertSorted(arr, value) {
  let i = 0;
  while (i < arr.length && arr[i] <= value) i++;
  arr.splice(i, 0, value);
}

/**
 * Elimina una ocurrencia de un valor de un array ordenado ascendente.
 * @param {number[]} arr
 * @param {number} value
 */
function removeSorted(arr, value) {
  const idx = arr.indexOf(value);
  if (idx >= 0) arr.splice(idx, 1);
}

/**
 * Mejor ventana móvil de tamaño `n` (índice del inicio en el array, no float).
 * Implementación deslizante O(n·w) con w<=100; produce exactamente el mismo
 * resultado que el algoritmo naive de fuerza bruta.
 * @param {(number | null)[]} times Newest-first.
 * @param {number} n
 * @returns {{ value: number, startIndex: number } | null}
 */
export function bestWindowAverage(times, n) {
  if (times.length < n) return null;
  const rule = AVERAGE_RULES[n];
  if (!rule) throw new Error(`Unsupported average size: ${n}`);

  /** @type {number[]} */
  let sortedValid = [];
  let dnfCount = 0;

  // Primera ventana (índice 0)
  for (let i = 0; i < n; i++) {
    const t = times[i];
    if (t === null) dnfCount++;
    else insertSorted(sortedValid, t);
  }

  let best = null;
  const evaluate = () => {
    const value = trimmedWindowMean(sortedValid, dnfCount, n);
    return value;
  };

  for (let start = 0; start + n <= times.length; start++) {
    if (start > 0) {
      // Deslizar: sale times[start - 1], entra times[start + n - 1]
      const outgoing = times[start - 1];
      if (outgoing === null) dnfCount--;
      else removeSorted(sortedValid, outgoing);

      const incoming = times[start + n - 1];
      if (incoming === null) dnfCount++;
      else insertSorted(sortedValid, incoming);
    }

    const value = evaluate();
    if (value === null) continue;
    if (best === null || value < best.value) {
      best = { value, startIndex: start };
    }
  }

  return best;
}

/**
 * Mejor single válido: devuelve la referencia del Solve (no un índice ni un
 * float) con el `effectiveTimeMs` mínimo, ignorando DNFs.
 * @param {import("../../entities/solve.js").Solve[]} solves
 * @returns {{ solve: import("../../entities/solve.js").Solve, effectiveMs: number } | null}
 */
export function bestSingleEffective(solves) {
  let best = null;
  for (const solve of solves) {
    const effectiveMs = solve.effectiveTimeMs;
    if (effectiveMs === null) continue;
    if (best === null || effectiveMs < best.effectiveMs) {
      best = { solve, effectiveMs };
    }
  }
  return best;
}

/**
 * Media de la sesión completa con la regla de recorte WCA/csTimer (5% por
 * extremo, redondeado hacia arriba y mínimo 1 a partir de 5 solves): se
 * descartan los mejores y peores tiempos; los DNF ocupan los puestos de los
 * peores. Si sobran DNFs sin recortar, la media es "DNF".
 * @param {(number | null)[]} times Newest-first.
 * @returns {number | "DNF" | null} Media en ms, "DNF" si la sesión resulta
 * descalificada, o null si no hay solves.
 */
export function sessionMean(times) {
  const total = times.length;
  if (total === 0) return null;

  const valid = times.filter((time) => time !== null);
  const dnf = total - valid.length;
  const trim = total < 5 ? 0 : Math.ceil(total * 0.05);

  if (dnf > trim) return "DNF";

  valid.sort((a, b) => a - b);
  const kept = valid.slice(trim);
  if (dnf < trim) kept.splice(kept.length - (trim - dnf));
  return mean(kept);
}

/**
 * Variante incremental de sessionMean: recibe los tiempos ya ordenados de
 * forma ascendente, con los DNFs representados como `Infinity` al final.
 * Produce el mismo resultado que sessionMean.
 * @param {number[]} sortedAsc tiempos ordenados asc, DNF como Infinity
 * @param {number} dnfCount
 * @returns {number | "DNF" | null}
 */
export function sessionMeanFromSorted(sortedAsc, dnfCount) {
  const total = sortedAsc.length;
  if (total === 0) return null;

  const trim = total < 5 ? 0 : Math.ceil(total * 0.05);
  if (dnfCount > trim) return "DNF";

  const kept = sortedAsc.slice(trim, total - trim);
  if (kept.length === 0) return null;

  let sum = 0;
  for (const value of kept) sum += value;
  return sum / kept.length;
}

/**
 * Total acumulado de la sesión: omite DNFs y suma `timeMs + 2000` en "+2".
 * @param {import("../../entities/solve.js").Solve[]} solves
 * @returns {number | null} Suma en ms, o null si no hay solves.
 */
export function sessionTotal(solves) {
  if (solves.length === 0) return null;
  let total = 0;
  for (const solve of solves) {
    const effectiveMs = solve.effectiveTimeMs;
    if (effectiveMs !== null) total += effectiveMs;
  }
  return total;
}
