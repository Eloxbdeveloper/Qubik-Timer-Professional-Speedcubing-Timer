/*
 * Helpers de parseo y formateo de tiempos en milisegundos nativos.
 * Fuente única de verdad para convertir entre ms (almacenamiento) y las
 * cadenas que ve el usuario ("SS.CS", "MM:SS.CS", "HH:MM:SS.CS").
 * Módulo puro: sin DOM ni IndexedDB, seguro de importar desde cualquier capa.
 */

import { MAX_MANUAL_TIME_MS } from "../domain/constants.js";

/**
 * Interpreta un entero puro (solo dígitos) con la regla Stackmat:
 * - Cero a la izquierda -> decimal sub-segundo   ("02" -> 0.2s, "023" -> 0.23s)
 * - 1-2 dígitos          -> segundos             ("90" -> 90 s)
 * - 3-4 dígitos          -> centésimas sin punto ("178" -> 1.78 s)
 * - >=5 dígitos          -> agrupación derecha-a-izquierda MM:SS.CS
 *                           ("10000" -> 1:00.00, "255600" -> 25:56.00)
 * @param {string} value Entero puro ya validado (/^\d+$/).
 * @returns {number} Tiempo en milisegundos enteros.
 */
function parseStackmatInteger(value) {
    if (value.startsWith("0")) {
        // El cero inicial actúa como parte entera: "02" -> "0.2".
        return Math.round(Number("0." + value.slice(1)) * 1000);
    }
    if (value.length >= 5) {
        const centisegundos = Number(value.slice(-2));
        const segundos = Number(value.slice(-4, -2));
        const minutos = Number(value.slice(0, -4));
        return Math.round((minutos * 60 + segundos + centisegundos / 100) * 1000);
    }
    if (value.length === 3 || value.length === 4) {
        return Math.round((Number(value) / 100) * 1000);
    }
    return Number(value) * 1000;
}

/**
 * Convierte una cadena de tiempo a milisegundos enteros.
 * Acepta "12.34", "1:02.45", "1:05:32.10", ".58" y enteros puros con la
 * regla Stackmat (el usuario no necesita escribir ":" ni ".").
 * Redondea a ms para evitar drift de float.
 * @param {string | number} input
 * @returns {number | null} ms enteros, o null si el formato es inválido.
 */
export function parseToMs(input) {
    const value = String(input ?? "").trim();
    if (value === "") return null;

    if (value.includes(":")) {
        const partes = value.split(":");
        if (partes.length < 2 || partes.length > 3) return null;

        const parteEntera = /^\d+$/;
        const parteSegundos = /^\d+(\.\d+)?$/;
        const ultima = partes.length - 1;
        const todasValidas = partes.every((parte, i) =>
            i === ultima ? parteSegundos.test(parte) : parteEntera.test(parte),
        );
        if (!todasValidas) return null;

        const segundos = partes.reduce((total, parte, i) => {
            const valor = Number(parte) || 0;
            return total + valor * Math.pow(60, partes.length - 1 - i);
        }, 0);
        return Math.round(segundos * 1000);
    }

    const numero = /^(\d+(\.\d+)?|\.\d+)$/;
    if (!numero.test(value)) return null;

    // Entero puro -> regla Stackmat; decimales (".58", "12.34") -> segundos.
    if (/^\d+$/.test(value)) {
        return parseStackmatInteger(value);
    }

    let seg = Number(value);
    if (value.startsWith(".")) seg = Number("0" + value);
    return Math.round(seg * 1000);
}

/**
 * Formatea milisegundos a la cadena de cronómetro:
 * - < 60 s: "SS.CC"           (ej: "9.43")
 * - < 1 h : "MM:SS.CC"        (ej: "01:02.45")
 * - >= 1 h: "HH:MM:SS.CC"     (ej: "01:05:32.10")
 * @param {number} ms
 * @returns {string}
 */
export function formatMsToTime(ms) {
    const totalMs = Number(ms);
    if (Number.isNaN(totalMs)) return String(ms);

    const totalCentisegundos = Math.round(totalMs / 10);
    const centisegundos = totalCentisegundos % 100;
    const totalSegundos = Math.floor(totalCentisegundos / 100);
    const segundos = totalSegundos % 60;
    const minutos = Math.floor(totalSegundos / 60) % 60;
    const horas = Math.floor(totalSegundos / 3600);

    const centStr =
        centisegundos < 10 ? "0" + centisegundos : String(centisegundos);
    const segStr = segundos < 10 ? "0" + segundos : String(segundos);

    if (horas > 0) {
        const minStr = String(minutos).padStart(2, "0");
        const hourStr = String(horas).padStart(2, "0");
        return `${hourStr}:${minStr}:${segStr}.${centStr}`;
    }
    if (minutos > 0) {
        const minStr = String(minutos).padStart(2, "0");
        return `${minStr}:${segStr}.${centStr}`;
    }
    return `${segundos}.${centStr}`;
}

/**
 * Parsea una entrada manual ("12.34", "1:02.45", "255600").
 * Solo acepta valores de tiempo: las penalizaciones (DNF / +2) se aplican
 * desde el archivador, por lo que los tokens de penalización devuelven null.
 * @param {string} value
 * @returns {{ timeMs: number, penalty: null } | null}
 */
export function parseManualEntry(value) {
    const raw = String(value ?? "").trim();
    if (raw === "") return null;

    const timeMs = parseToMs(raw);
    if (timeMs === null || timeMs === 0) return null;
    if (timeMs > MAX_MANUAL_TIME_MS) return null;

    return { timeMs, penalty: null };
}
