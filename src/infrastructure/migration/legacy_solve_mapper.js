import { PENALTY } from "../../domain/constants.js";

/**
 * Convierte un solve legacy (almacenado en segundos) a un DTO de migración
 * con `timeMs` en milisegundos y penalización WCA normalizada.
 * Descarta filas inválidas (tiempo no numérico) con warning, sin abortar.
 */

/**
 * @param {string} date Fecha legacy "January 1, 2026 at 2:30 PM".
 * @returns {number} Época en ms, o 0 si no se puede parsear.
 */
export function parseLegacyDate(date) {
  if (typeof date !== "string" || date.trim() === "") return 0;
  const match = date.match(
    /^([A-Za-z]+)\s+(\d{1,2}),\s*(\d{4})\s+at\s+(\d{1,2})(?::(\d{2}))?\s*(AM|PM)$/i,
  );
  if (!match) return 0;
  const [, monthName, day, year, hour, minute = "0", meridiem] = match;
  const MONTH_INDEX = {
    january: 0, february: 1, march: 2, april: 3, may: 4, june: 5,
    july: 6, august: 7, september: 8, october: 9, november: 10, december: 11,
  };
  const monthIndex = MONTH_INDEX[monthName.toLowerCase()];
  if (monthIndex === undefined) return 0;
  let hours = Number(hour) % 12;
  if (meridiem.toUpperCase() === "PM") hours += 12;
  const timestamp = new Date(
    Number(year),
    monthIndex,
    Number(day),
    hours,
    Number(minute),
  ).getTime();
  return Number.isFinite(timestamp) ? timestamp : 0;
}

/**
 * Mapea una fila de solve legacy a los campos necesarios para el snapshot.
 * @param {object} record
 * @returns {{ timeMs: number, scramble: string, penalty: null | "+2" | "DNF", createdAt: number, updatedAt: number } | null}
 */
export function mapLegacySolve(record) {
  if (!record || typeof record !== "object") {
    console.warn("[migration] solve legacy inválido (no object) descartado");
    return null;
  }
  const rawTime = record.time;
  if (rawTime === undefined || rawTime === null || rawTime === "") {
    console.warn(`[migration] solve legacy descartado (time inválido): ${rawTime}`);
    return null;
  }
  const timeSeconds = Number(rawTime);
  if (!Number.isFinite(timeSeconds) || timeSeconds < 0) {
    console.warn(`[migration] solve legacy descartado (time inválido): ${rawTime}`);
    return null;
  }
  const timeMs = Math.round(timeSeconds * 1000);
  const penalty = record.dnf
    ? PENALTY.DNF
    : record.masDos
      ? PENALTY.PLUS_TWO
      : PENALTY.NONE;
  const createdAt = parseLegacyDate(record.date) || Date.now();
  return {
    timeMs,
    scramble: typeof record.scramble === "string" ? record.scramble : "",
    penalty,
    createdAt,
    updatedAt: null,
    isDeleted: false,
    deletedAt: null,
  };
}
