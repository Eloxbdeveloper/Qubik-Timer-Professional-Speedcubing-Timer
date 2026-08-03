/*
 * Helpers compartidos de formateo de tiempos.
 * - parseTimeToSeconds: convierte a segundos (acepta números o strings, incluyendo "m:ss.ss" de datos antiguos).
 * - formatSecondsToTime: formatea segundos a "SS.SS" (< 60 s) o "MM:SS.SS" (>= 60 s).
 */

export function parseTimeToSeconds(timeStr) {
    if (typeof timeStr !== "string") return Number(timeStr);
    if (timeStr.includes(":")) {
        const partes = timeStr.split(":");
        const minutos = Number(partes[0]);
        const segundos = Number(partes[1]);
        return minutos * 60 + segundos;
    }
    return Number(timeStr);
}

export function formatSecondsToTime(seconds) {
    const numSec = Number(seconds);
    if (isNaN(numSec)) return seconds;
    if (numSec >= 60) {
        const minutos = Math.floor(numSec / 60);
        const segundosRestantes = numSec % 60;
        const segundosStr =
            segundosRestantes < 10
                ? "0" + segundosRestantes.toFixed(2)
                : segundosRestantes.toFixed(2);
        return `${minutos}:${segundosStr}`;
    }
    return numSec.toFixed(2);
}
