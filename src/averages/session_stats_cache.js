import { Solve } from "../domain/entities/solve.js";
import { Penalty } from "../domain/values/penalty.js";
import {
  toEffectiveTimes,
  bestSingleEffective,
  bestWindowAverage,
  sessionMeanFromSorted,
  averageOfN,
} from "../domain/stats/wca_stats.js";

/** Tamaños de ventana WCA soportados. */
const AVERAGE_WINDOWS = Object.freeze([3, 5, 12, 25, 50, 100]);

/**
 * Caché de estadísticas de la sesión activa.
 *
 * Mantiene los solves en memoria (Opción A del plan) y actualiza los
 * agregados de forma incremental: best single, best window averages y
 * session mean. Toda la lógica es pura (sin DOM ni IndexedDB) y puede
 * testearse con node:test.
 *
 * Convención interna: los arrays se almacenan newest-first (índice 0 =
 * solve más reciente), igual que el resto del sistema de estadísticas.
 */
export class SessionStatsCache {
  /** @type {Solve[]} */
  #solves = [];
  /** @type {(number | null)[]} tiempos efectivos, newest-first */
  #times = [];
  /** @type {number[]} tiempos ordenados asc, DNF como Infinity */
  #sortedTimes = [];
  /** @type {number} */
  #totalValidSum = 0;
  /** @type {number} */
  #dnfCount = 0;
  /** @type {{ solve: Solve, effectiveMs: number } | null} */
  #bestSingle = null;
  /** @type {Map<number, { value: number, startIndex: number } | null>} */
  #bestWindows = new Map();

  /**
   * Carga o recarga el caché con todos los solves de una sesión.
   * @param {Solve[]} solves orden de inserción (oldest-first), como devuelve listForSession
   */
  load(solves) {
    this.#solves = [...solves].reverse();
    this.#times = toEffectiveTimes(this.#solves);
    this.#dnfCount = 0;
    this.#totalValidSum = 0;
    for (const t of this.#times) {
      if (t === null) this.#dnfCount++;
      else this.#totalValidSum += t;
    }
    this.#sortedTimes = this.#times.map((t) => (t === null ? Infinity : t));
    this.#sortedTimes.sort((a, b) => a - b);

    this.#bestSingle = bestSingleEffective(this.#solves);
    this.#bestWindows.clear();
    for (const n of AVERAGE_WINDOWS) {
      this.#bestWindows.set(n, bestWindowAverage(this.#times, n));
    }
  }

  /** Vacía el caché. */
  clear() {
    this.#solves = [];
    this.#times = [];
    this.#sortedTimes = [];
    this.#totalValidSum = 0;
    this.#dnfCount = 0;
    this.#bestSingle = null;
    this.#bestWindows.clear();
  }

  /**
   * Añade un solve recién creado (el más reciente).
   * @param {Solve} solve
   */
  append(solve) {
    const effectiveMs = solve.effectiveTimeMs;

    this.#solves.unshift(solve);
    this.#times.unshift(effectiveMs);

    if (effectiveMs === null) {
      this.#dnfCount++;
      this.#insertSorted(Infinity);
    } else {
      this.#totalValidSum += effectiveMs;
      this.#insertSorted(effectiveMs);
      if (!this.#bestSingle || effectiveMs < this.#bestSingle.effectiveMs) {
        this.#bestSingle = { solve, effectiveMs };
      }
    }

    for (const n of AVERAGE_WINDOWS) {
      if (this.#solves.length < n) {
        this.#bestWindows.set(n, null);
        continue;
      }
      const previous = this.#bestWindows.get(n);
      // Al insertar al frente, todas las ventanas anteriores se desplazan +1.
      const shifted = previous
        ? { ...previous, startIndex: previous.startIndex + 1 }
        : null;
      // Solo la ventana 0 es nueva y puede mejorar el best.
      const value = averageOfN(this.#times.slice(0, n), n);
      const candidate = value !== null ? { value, startIndex: 0 } : null;
      this.#bestWindows.set(n, SessionStatsCache.#chooseBest(shifted, candidate));
    }
  }

  /**
   * Actualiza la penalización de un solve y recalcula agregados afectados.
   * @param {string} id
   * @param {null | "+2" | "DNF"} penaltyValue
   * @returns {Solve | null} solve actualizado, o null si no se encontró
   */
  updatePenalty(id, penaltyValue) {
    const idx = this.#findIndex(id);
    if (idx < 0) return null;

    const oldSolve = this.#solves[idx];
    if (oldSolve.penalty.value === penaltyValue) return oldSolve;
    const updatedSolve = new Solve({
      id: oldSolve.id,
      sessionId: oldSolve.sessionId,
      event: oldSolve.event,
      modality: oldSolve.modality,
      timeMs: oldSolve.timeMs,
      scramble: oldSolve.scramble,
      penalty: Penalty.from(penaltyValue),
      createdAt: oldSolve.createdAt,
      updatedAt: Date.now(),
      isDeleted: oldSolve.isDeleted,
      deletedAt: oldSolve.deletedAt,
    });

    const oldTime = this.#times[idx];
    const newTime = updatedSolve.effectiveTimeMs;

    this.#solves[idx] = updatedSolve;
    this.#times[idx] = newTime;

    // Mantener estructuras ordenadas y sumas.
    this.#removeSorted(oldTime === null ? Infinity : oldTime);
    this.#insertSorted(newTime === null ? Infinity : newTime);
    if (oldTime !== null) this.#totalValidSum -= oldTime;
    if (newTime !== null) this.#totalValidSum += newTime;
    if (oldTime === null && newTime !== null) this.#dnfCount--;
    if (oldTime !== null && newTime === null) this.#dnfCount++;

    this.#recomputeBestSingleAfterMutation(id);
    this.#recomputeBestWindowsAfterMutation(idx, "update");

    return updatedSolve;
  }

  /**
   * Elimina un solve del caché.
   * @param {string} id
   * @returns {boolean}
   */
  remove(id) {
    const idx = this.#findIndex(id);
    if (idx < 0) return false;

    const time = this.#times[idx];
    this.#solves.splice(idx, 1);
    this.#times.splice(idx, 1);

    this.#removeSorted(time === null ? Infinity : time);
    if (time !== null) this.#totalValidSum -= time;
    else this.#dnfCount--;

    this.#recomputeBestSingleAfterMutation(id);
    this.#recomputeBestWindowsAfterMutation(idx, "remove");

    return true;
  }

  /** @returns {Solve[]} solves en orden newest-first */
  get solvesNewestFirst() {
    return this.#solves;
  }

  /** @returns {(number | null)[]} tiempos efectivos en orden newest-first */
  get times() {
    return this.#times;
  }

  /** @returns {number} total de solves */
  get count() {
    return this.#solves.length;
  }

  /** @returns {boolean} */
  isEmpty() {
    return this.#solves.length === 0;
  }

  /**
   * @param {string} id
   * @returns {Solve | undefined}
   */
  getById(id) {
    return this.#solves.find((s) => s.id === id);
  }

  /**
   * Devuelve una porción contigua desde el más reciente hacia atrás.
   * @param {number} offset
   * @param {number} limit
   * @returns {Solve[]}
   */
  sliceNewest(offset, limit) {
    return this.#solves.slice(offset, offset + limit);
  }

  /**
   * Devuelve el índice global (1-based, oldest=1) de un solve por su posición
   * en el array newest-first.
   * @param {number} newestFirstIndex
   * @returns {number}
   */
  globalIndex(newestFirstIndex) {
    return this.#solves.length - newestFirstIndex;
  }

  /**
   * Snapshot de estadísticas lista para pintar en la UI.
   * @returns {{
   *   count: number,
   *   bestSingle: { solve: Solve, effectiveMs: number } | null,
   *   sessionMean: number | "DNF" | null,
   *   bestWindows: Record<number, { value: number, startIndex: number } | null>
   * }}
   */
  getStats() {
    return {
      count: this.#solves.length,
      bestSingle: this.#bestSingle,
      sessionMean: sessionMeanFromSorted(this.#sortedTimes, this.#dnfCount),
      bestWindows: Object.fromEntries(this.#bestWindows),
    };
  }

  /** @param {string} id @returns {number} */
  #findIndex(id) {
    return this.#solves.findIndex((s) => s.id === id);
  }

  /** @param {number} value */
  #insertSorted(value) {
    let i = 0;
    while (i < this.#sortedTimes.length && this.#sortedTimes[i] <= value) i++;
    this.#sortedTimes.splice(i, 0, value);
  }

  /** @param {number} value */
  #removeSorted(value) {
    const idx = this.#sortedTimes.indexOf(value);
    if (idx >= 0) this.#sortedTimes.splice(idx, 1);
  }

  /**
   * Recomputa best single tras una mutación. Si el solve mutado/borrado era el
   * best, o si no hay best, recalcula desde cero.
   * @param {string} mutatedId
   */
  #recomputeBestSingleAfterMutation(mutatedId) {
    if (!this.#bestSingle || this.#bestSingle.solve.id === mutatedId) {
      this.#bestSingle = bestSingleEffective(this.#solves);
    }
  }

  /**
   * Elige el mejor promedio respetando el desempate por índice más bajo,
   * igual que bestWindowAverage naive.
   * @param {{value:number,startIndex:number}|null} a
   * @param {{value:number,startIndex:number}|null} b
   * @returns {{value:number,startIndex:number}|null}
   */
  static #chooseBest(a, b) {
    if (!a) return b;
    if (!b) return a;
    if (b.value < a.value) return b;
    if (b.value === a.value && b.startIndex < a.startIndex) return b;
    return a;
  }

  /**
   * Recomputa las ventanas afectadas tras una mutación en idx (newest-first).
   * @param {number} idx
   * @param {"update" | "remove"} kind
   */
  #recomputeBestWindowsAfterMutation(idx, kind) {
    const len = this.#solves.length;
    for (const n of AVERAGE_WINDOWS) {
      if (len < n) {
        this.#bestWindows.set(n, null);
        continue;
      }

      const current = this.#bestWindows.get(n);
      if (!current) {
        this.#bestWindows.set(n, bestWindowAverage(this.#times, n));
        continue;
      }

      // Ventanas que contenían el índice mutado en el array antiguo.
      const affectedOldStartMin = Math.max(0, idx - n + 1);
      const affectedOldStartMax = idx;
      const bestOverlaps =
        current.startIndex >= affectedOldStartMin &&
        current.startIndex <= affectedOldStartMax;

      if (bestOverlaps) {
        this.#bestWindows.set(n, bestWindowAverage(this.#times, n));
        continue;
      }

      // startIndex actual en el array después de la mutación.
      const currentStart =
        kind === "remove" && current.startIndex > idx
          ? current.startIndex - 1
          : current.startIndex;

      let nextBest = { ...current, startIndex: currentStart };

      // Evaluar las ventanas afectadas en el nuevo array.
      const affectedNewStartMin = Math.max(0, idx - n + 1);
      const affectedNewStartMax = Math.min(
        kind === "remove" ? idx - 1 : idx,
        len - n,
      );
      for (let start = affectedNewStartMin; start <= affectedNewStartMax; start++) {
        const value = averageOfN(this.#times.slice(start, start + n), n);
        if (value === null) continue;
        nextBest = SessionStatsCache.#chooseBest(nextBest, {
          value,
          startIndex: start,
        });
      }

      this.#bestWindows.set(n, nextBest);
    }
  }
}

/** Instancia compartida del caché (patrón de estado de módulo). */
let instance = null;

/** @returns {SessionStatsCache} */
export function getSessionStatsCache() {
  if (!instance) {
    instance = new SessionStatsCache();
  }
  return instance;
}

/**
 * Permite tests u otros consumidores reemplazar la instancia compartida.
 * @param {SessionStatsCache | null} cache
 */
export function setSessionStatsCache(cache) {
  instance = cache;
}
