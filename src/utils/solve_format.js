/**
 * Formateo de tiempos WCA (puro, sin DOM).
 * Compatible con la salida legada de `tiempo_2f/tiempo_ms` (p.ej. "12.34",
 * "1:05.67", "DNF", "0.89").
 */

const MS_PER_HOUR = 3600000;
const MS_PER_MINUTE = 60000;
const MS_PER_SECOND = 1000;

/**
 * Formatea milisegundos como WCA. Los valores null devuelven "DNF".
 * @param {number | null} ms
 * @returns {string}
 */
export function formatTime(ms) {
  if (ms === null) return "DNF";
  const hours = Math.floor(ms / MS_PER_HOUR);
  const minutes = Math.floor((ms % MS_PER_HOUR) / MS_PER_MINUTE);
  const seconds = Math.floor((ms % MS_PER_MINUTE) / MS_PER_SECOND);
  const centiseconds = Math.floor((ms % MS_PER_SECOND) / 10);
  if (hours > 0) {
    return `${String(hours).padStart(2, "0")}:${String(minutes).padStart(2, "0")}:${String(seconds).padStart(2, "0")}.${String(centiseconds).padStart(2, "0")}`;
  }
  if (minutes > 0) {
    return `${String(minutes).padStart(2, "0")}:${String(seconds).padStart(2, "0")}.${String(centiseconds).padStart(2, "0")}`;
  }
  return `${seconds}.${String(centiseconds).padStart(2, "0")}`;
}

/**
 * Formatea un promedio/media como WCA (reglas 9f1/9f2): redondeado a la
 * centésima de segundo si es < 10:00, o al segundo si es >= 10:00.
 * A diferencia de formatTime (truncado, para tiempos individuales), aquí el
 * resultado se redondea antes de formatear. Los null devuelven "DNF".
 * @param {number | null} ms
 * @returns {string}
 */
export function formatAverageTime(ms) {
  if (ms === null) return "DNF";
  const rounded =
    ms >= 10 * MS_PER_MINUTE
      ? Math.round(ms / MS_PER_SECOND) * MS_PER_SECOND
      : Math.round(ms / 10) * 10;
  return formatTime(rounded);
}

/**
 * Formatea la fecha de creación de un solve (época en ms) con el mismo
 * formato legado ("June 15, 2026, 3:45 PM").
 * @param {number} createdAt
 * @returns {string}
 */
export function formatSolveDate(createdAt) {
  return new Date(createdAt).toLocaleString("en-US", {
    month: "long",
    day: "2-digit",
    year: "numeric",
    hour: "numeric",
    minute: "2-digit",
    hour12: true,
  });
}
