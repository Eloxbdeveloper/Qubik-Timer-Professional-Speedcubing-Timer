/*
 * Helpers de parseo y formateo de tiempos en milisegundos nativos.
 * Fuente única de verdad para convertir entre ms (almacenamiento) y las
 * cadenas que ve el usuario ("SS.SS", "M:SS.SS", "H:MM:SS.SS").
 * Módulo puro: sin DOM ni IndexedDB, seguro de importar desde cualquier capa.
 */

import { PENALTY, PLUS_TWO_MS, MANUAL_INPUT_UNIT_MS, DEFAULT_MANUAL_INPUT_UNIT } from "../domain/constants.js";

/** Límite de tiempo manual aceptado (1 hora) en milisegundos. */
const MAX_MANUAL_MS = 1 * 60 * 60 * 1000;

/**
 * Convierte una cadena de tiempo a milisegundos enteros.
 * Acepta "12.34", "1:02.45", "1:05:32.10", ".58" y números sin separadores
 * ("1234") que se interpretan según la unidad indicada (default centésimas).
 * Redondea a ms para evitar drift de float.
 * @param {string | number} input
 * @param {keyof typeof MANUAL_INPUT_UNIT_MS} [unit] Unidad de un entero sin separadores.
 * @returns {number | null} ms enteros, o null si el formato es inválido.
 */
export function parseToMs(input, unit = DEFAULT_MANUAL_INPUT_UNIT) {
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

    let seg = Number(value);
    if (value.startsWith(".")) seg = Number("0" + value);

    // Un número sin separadores usa la unidad configurada; los decimales son segundos.
    const esEnteroPuro = /^\d+$/.test(value);
    const multiplicador = esEnteroPuro
        ? MANUAL_INPUT_UNIT_MS[unit] ?? MANUAL_INPUT_UNIT_MS[DEFAULT_MANUAL_INPUT_UNIT]
        : 1000;
    return Math.round(seg * multiplicador);
}

/**
 * Formatea milisegundos a la cadena de cronómetro:
 * - < 60 s: "SS.CC"           (ej: "9.43")
 * - < 1 h : "M:SS.CC"         (ej: "1:02.45")
 * - >= 1 h: "H:MM:SS.CC"      (ej: "1:05:32.10")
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
        const minStr = minutos < 10 ? "0" + minutos : String(minutos);
        return `${horas}:${minStr}:${segStr}.${centStr}`;
    }
    if (minutos > 0) return `${minutos}:${segStr}.${centStr}`;
    return `${segundos}.${centStr}`;
}

/**
 * Parsea una entrada manual completa ("12.34", "1:02.45", "DNF", "12.34+2").
 * Centraliza la detección de tokens de penalización y las validaciones del
 * modo manual (base requerida para +2, tiempo 0 inválido salvo DNF, 1 h máx).
 * @param {string} value
 * @param {keyof typeof MANUAL_INPUT_UNIT_MS} [unit] Unidad de un entero sin separadores.
 * @returns {{ timeMs: number, penalty: null | "+2" | "DNF" } | null}
 */
export function parseManualEntry(value, unit = DEFAULT_MANUAL_INPUT_UNIT) {
    const raw = String(value ?? "")
        .trim()
        .toUpperCase();
    if (raw === "") return null;

    const esDNF = raw === "DNF";
    const esMasDos = raw === "+2" || raw.endsWith("+2");
    const base = esMasDos ? raw.slice(0, -2).trim() : raw;

    if (!esDNF && !(base === "" || /^[\d:.+]+$/.test(base))) return null;

    if (esDNF) {
        return { timeMs: 0, penalty: PENALTY.DNF };
    }

    if (esMasDos) {
        const baseTemporal = raw.replace("+2", "").trim();
        // Un "+2" sin base de tiempo es inválido (no hay tiempo que penalizar)
        if (baseTemporal === "") return null;
        return finalizeManualEntry(baseTemporal, PENALTY.PLUS_TWO, unit);
    }

    return finalizeManualEntry(raw, PENALTY.NONE, unit);
}

/** @param {string} base @param {null | "+2" | "DNF"} penalty @param {keyof typeof MANUAL_INPUT_UNIT_MS} unit @returns {{ timeMs: number, penalty: null | "+2" | "DNF" } | null} */
function finalizeManualEntry(base, penalty, unit) {
    const timeMs = parseToMs(base, unit);
    if (timeMs === null) return null;

    const efectivo = timeMs + (penalty === PENALTY.PLUS_TWO ? PLUS_TWO_MS : 0);
    if (timeMs === 0 || efectivo > MAX_MANUAL_MS) return null;

    return { timeMs, penalty };
}
