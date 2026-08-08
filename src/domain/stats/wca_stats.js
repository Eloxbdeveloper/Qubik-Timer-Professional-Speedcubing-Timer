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

/** @param {number} total */
function dnfBlockTolerance(total) {
  const bloques = Math.trunc(total / 100);
  const residuo = total - bloques * 100;
  let marginal = 0;
  if (residuo > 0 && residuo <= 25) marginal = 2;
  else if (residuo > 25 && residuo <= 50) marginal = 3;
  else if (residuo > 50 && residuo <= 75) marginal = 4;
  else if (residuo > 75) marginal = 5;
  return bloques * 5 + marginal;
}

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
 * Mejor ventana móvil de tamaño `n` (índice del inicio en el array, no float).
 * @param {(number | null)[]} times Newest-first.
 * @param {number} n
 * @returns {{ value: number, startIndex: number } | null}
 */
export function bestWindowAverage(times, n) {
  if (times.length < n) return null;
  let best = null;
  for (let start = 0; start + n <= times.length; start++) {
    const value = averageOfN(times.slice(start, start + n), n);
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
 * Media global de la sesión con tolerancia de DNFs por bloques (regla legacy):
 * - total ≤ 12: máx 1 DNF (eliminado como peor tiempo).
 * - total > 100: tolerancia de 5 DNFs por bloque de 100 + marginal por residuo.
 * - 13..100: los DNFs se descartan y se promedia el resto (compatibilidad legacy).
 * @param {(number | null)[]} times Newest-first.
 * @returns {number | null} Media en ms, o null si es inválida.
 */
export function globalMean(times) {
  const total = times.length;
  if (total === 0) return null;

  const valid = times.filter((time) => time !== null);
  const dnf = total - valid.length;

  if (dnf === 0) return mean(valid);

  if (total <= 12) {
    if (dnf >= 2) return null;
    valid.sort((a, b) => a - b);
    valid.shift();
    return mean(valid);
  }

  if (total > 100) {
    if (dnf > dnfBlockTolerance(total)) return null;
    valid.sort((a, b) => a - b);
    return mean(valid.slice(dnf));
  }

  return mean(valid);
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
