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

    // WCA 9f1: los tiempos individuales se truncan (no redondean) a centésimas.
    // Debe coincidir con formatTime() y con guardarSolve() (Math.floor(timeMs/10)*10).
    const totalCentisegundos = Math.floor(totalMs / 10);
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

/* =========================================================
   MÁSCARA ATM DE ENTRADA MANUAL — Opción A (8 dígitos HH:MM:SS.CS)
   Formateo directo derecha-a-izquierda: conforme se teclean dígitos,
   el valor se muestra ya formateado en una grid fija de 8 posiciones.
   El usuario nunca escribe ":" ni "."; la cadena resultante es
   directamente parseable por parseToMs. Límite 99:59:59.99 coincide
   con MAX_MANUAL_TIME_MS y con el display del cronómetro live.
   ========================================================= */

/** Número máximo de dígitos de la grid (HH:MM:SS.CS). */
const MANUAL_MASK_DIGITS = 8;

/**
 * Aplica la máscara ATM a una entrada de dígitos en crudo.
 * - Elimina todo carácter no numérico y recorta a 8 dígitos.
 * - Vacío -> "" (para mostrar el placeholder).
 * - Con dígitos: rellena a la izquierda hasta 8 y agrupa HH:MM:SS.CS.
 * @param {string} rawDigits Cadena cruda tecleada por el usuario.
 * @returns {string} "HH:MM:SS.CS" (p. ej. "10000000" -> "10:00:00.00"), o "" si no hay dígitos.
 */
export function formatManualMask(rawDigits) {
    const digits = String(rawDigits ?? "")
        .replace(/\D+/g, "")
        .slice(0, MANUAL_MASK_DIGITS);
    if (digits === "") return "";

    const padded = digits.padStart(MANUAL_MASK_DIGITS, "0");
    const hh = padded.slice(0, 2);
    const mm = padded.slice(2, 4);
    const ss = padded.slice(4, 6);
    const cs = padded.slice(6, 8);
    return `${hh}:${mm}:${ss}.${cs}`;
}

/**
 * Normaliza una cadena cruda de la grid: solo dígitos, sin ceros a la
 * izquierda redundantes (el relleno de la máscara los produce) y con el
 * tope de 8 posiciones. Invariante de manualRaw en el modo manual.
 * @param {string} value Cadena a normalizar.
 * @returns {string} Cadena cruda limpia (0-8 dígitos).
 */
export function normalizeManualRaw(value) {
    return String(value ?? "")
        .replace(/\D+/g, "")
        .replace(/^0+/, "")
        .slice(0, MANUAL_MASK_DIGITS);
}

/**
 * Simula una pulsación de tecla en el modo manual: añade el texto
 * introducido a la cadena cruda, descartando no-dígitos y respetando
 * el tope de la grid (8 dígitos). Se mantiene el estado como dígitos
 * puros (sin relleno) para que la máscara siga desplazándose mientras
 * se teclea en ráfaga; no debe reconstruirse a partir del valor ya
 * enmascarado, que siempre contiene ceros de relleno.
 * Los ceros a la izquierda son redundantes: la grid los produce al rellenar
 * con padStart, así que se descartan para no consumir posiciones del tope
 * ("0 0 25 0 0" -> "2500", que sigue mostrando 00:00:25.00 con hueco libre).
 * @param {string} raw Cadena cruda actual.
 * @param {string} input Texto introducido (dígito, pegado, carácter suelto...).
 * @returns {string} Nueva cadena cruda (0-8 dígitos, sin ceros sobrantes).
 */
export function pushManualDigit(raw, input) {
    return normalizeManualRaw(String(raw ?? "") + String(input ?? ""));
}

/**
 * Mapea una posición del texto enmascarado "HH:MM:SS.CS" al índice dentro de la
 * cadena cruda de dígitos significativos. Permite insertar/borrar respetando
 * la selección y la posición real del cursor sobre la grid (que puede quedar
 * en medio al hacer clic o con las flechas).
 * Mask "HH:MM:SS.CS" = 11 chars (índices 0..10), cursor 0..11.
 * Grid positions 0..8 -> maskedPos mapping: [0,1,2,2,3,4,4,5,6,6,7,8]
 * @param {number} maskedPos Posición (0-11) dentro de "HH:MM:SS.CS".
 * @param {number} rawLen Longitud de la cadena cruda (0-8).
 * @returns {number} Índice (0-rawLen) en la cadena cruda.
 */
export function maskPosToManualRawIndex(maskedPos, rawLen) {
    const p = Math.max(0, Math.min(11, maskedPos));
    // gridPos for each masked cursor position
    const GRID_BY_POS = [0, 1, 2, 2, 3, 4, 4, 5, 6, 6, 7, 8];
    const gridPos = GRID_BY_POS[p];
    const offset = Math.max(0, MANUAL_MASK_DIGITS - rawLen);
    return Math.max(0, Math.min(rawLen, gridPos - offset));
}

/**
 * Sustituye la selección (o posición de cursor) de la máscara por texto nuevo
 * y devuelve la cadena cruda normalizada resultante. Una selección completa
 * (Ctrl+A) equivale a reemplazar todo el contenido; sin selección, el texto se
 * inserta en la posición del cursor.
 * Con el grid completo (8 dígitos) y sin selección, el texto tecleado actúa en
 * modo typeover: reemplaza el dígito bajo el cursor (y avanza) en lugar de
 * desplazar los dígitos y descartar el último; al final del campo, donde no
 * hay dígito que reemplazar, no hace nada.
 * @param {string} raw Cadena cruda actual.
 * @param {number} selIni selectionStart sobre "HH:MM:SS.CS".
 * @param {number} selFin selectionEnd sobre "HH:MM:SS.CS".
 * @param {string} insertion Texto a insertar (solo se conservan dígitos).
 * @returns {string} Nueva cadena cruda normalizada (0-8 dígitos).
 */
export function replaceManualSelection(raw, selIni, selFin, insertion) {
    const base = normalizeManualRaw(raw);
    const ini = maskPosToManualRawIndex(selIni, base.length);
    const fin = maskPosToManualRawIndex(selFin, base.length);
    const [inicio, final] = fin < ini ? [fin, ini] : [ini, fin];
    const insert = String(insertion ?? "").replace(/\D+/g, "");
    if (base.length === MANUAL_MASK_DIGITS && final === inicio) {
        if (inicio >= base.length) return base;
        const sobrante = Math.min(insert.length, base.length - inicio);
        return normalizeManualRaw(
            base.slice(0, inicio) +
                insert.slice(0, sobrante) +
                base.slice(inicio + sobrante),
        );
    }
    return normalizeManualRaw(
        base.slice(0, inicio) + insert + base.slice(final),
    );
}

/**
 * Convierte un índice de la cadena cruda a la posición del cursor dentro del
 * texto enmascarado "HH:MM:SS.CS". Es la inversa de maskPosToManualRawIndex y se
 * usa para dejar el cursor en el punto exacto donde se editó (borrar o
 * insertar) en lugar de saltar siempre al final.
 * @param {number} rawIndex Índice (0-rawLen) en la cadena cruda.
 * @param {number} rawLen Longitud de la cadena cruda (0-8).
 * @returns {number} Posición (0-11) dentro de "HH:MM:SS.CS".
 */
export function manualRawIndexToMaskedPos(rawIndex, rawLen) {
    const i = Math.max(0, Math.min(rawLen, rawIndex));
    const gridPos = Math.max(0, MANUAL_MASK_DIGITS - rawLen) + i;
    const g = Math.min(8, gridPos);
    if (g <= 1) return g;
    if (g <= 3) return g + 1;
    if (g <= 5) return g + 2;
    return g + 3;
}

/**
 * Borra el dígito adyacente a la posición del cursor sobre la máscara cuando
 * no hay selección (Backspace elimina el dígito anterior, Supr el que ocupa el
 * cursor; al final del campo Backspace sigue haciendo de odómetro). Devuelve
 * la nueva cadena cruda y la posición donde queda el cursor para continuar
 * editando en el mismo punto.
 * @param {string} raw Cadena cruda actual.
 * @param {number} maskedPos Posición del cursor (0-11) en "HH:MM:SS.CS".
 * @param {"backward" | "forward"} direction Sentido del borrado.
 * @returns {{ raw: string, caret: number }} Nueva cruda y posición del cursor.
 */
export function deleteManualDigitAtCaret(raw, maskedPos, direction) {
    const base = normalizeManualRaw(raw);
    const idx = maskPosToManualRawIndex(maskedPos, base.length);
    if (direction === "forward") {
        if (idx >= base.length) return { raw: base, caret: idx };
        return {
            raw: base.slice(0, idx) + base.slice(idx + 1),
            caret: idx,
        };
    }
    if (idx === 0) return { raw: base, caret: 0 };
    return {
        raw: base.slice(0, idx - 1) + base.slice(idx),
        caret: idx - 1,
    };
}

/**
 * Convierte milisegundos a la cadena cruda de la grid ATM
 * ("HH:MM:SS.CS" sin separadores, sin ceros redundantes).
 * Devuelve null si excede la capacidad de la grid (HH > 99).
 * @param {number} ms Tiempo en milisegundos.
 * @returns {string | null} Cadena cruda (0-8 dígitos) o null.
 */
export function formatMsToManualRaw(ms) {
    // WCA 9f1: truncado a centésimas, consistente con formatMsToTime/formatTime
    const totalCentisegundos = Math.floor(Number(ms) / 10);
    const cs = totalCentisegundos % 100;
    const totalSegundos = Math.floor(totalCentisegundos / 100);
    const ss = totalSegundos % 60;
    const totalMinutos = Math.floor(totalSegundos / 60);
    const mm = totalMinutos % 60;
    const hh = Math.floor(totalMinutos / 60);
    if (hh > 99) return null;
    const hhStr = String(hh).padStart(2, "0");
    const mmStr = String(mm).padStart(2, "0");
    const ssStr = String(ss).padStart(2, "0");
    const csStr = String(cs).padStart(2, "0");
    return normalizeManualRaw(`${hhStr}${mmStr}${ssStr}${csStr}`);
}

/**
 * Reconstruye la cadena cruda de la grid a partir de texto pegado.
 * - Con separadores (":" o "."): se interpreta como tiempo real con parseToMs
 *   y se regenera la grid exacta, evitando que "1:05:32.10" se corrompa a
 *   "10:53.21" al tratarse como flujo de dígitos.
 * - Sin separadores (solo dígitos): se normaliza como flujo de la grid.
 * Devuelve null si el texto no representa un tiempo válido (0 o > 99:59:59.99,
 * el tope de la grid ATM de 8 dígitos).
 * @param {string} texto Texto pegado en el campo.
 * @returns {string | null} Cadena cruda lista para la máscara, o null.
 */
export function parsePastedManualText(texto) {
    const txt = String(texto ?? "");
    if (/[:.]/.test(txt)) {
        const ms = parseToMs(txt);
        if (ms === null || ms === 0 || ms > MAX_MANUAL_TIME_MS) return null;
        return formatMsToManualRaw(ms);
    }
    return normalizeManualRaw(txt);
}

/** Patrón estructural de la máscara ATM "HH:MM:SS.CS" (todos los campos enteros). */
const MANUAL_MASK_PATTERN = /^(\d{2}):(\d{2}):(\d{2})\.(\d{2})$/;

/**
 * Valida la máscara ATM "HH:MM:SS.CS":
 * - HH, MM, SS y CS son enteros de 2 dígitos.
 * - MM y SS deben estar entre 00 y 59 (HH 00-99 siempre válido).
 * @param {string} masked Máscara generada por formatManualMask (o "" vacía).
 * @returns {boolean} true si el tiempo representado es estructuralmente válido.
 */
export function isValidManualMask(masked) {
    if (masked === "") return true;
    const match = MANUAL_MASK_PATTERN.exec(masked);
    if (!match) return false;
    return Number(match[2]) <= 59 && Number(match[3]) <= 59;
}

/**
 * Extrae los segundos (SS) de la máscara ATM "HH:MM:SS.CS".
 * Devuelve null si el texto no es una máscara completa (incluido el vacío).
 * Se mantiene para compatibilidad; para validación completa usar isValidManualMask.
 * @param {string} masked Máscara generada por formatManualMask.
 * @returns {number | null} Segundos (00-99) o null si no es una máscara.
 */
export function manualMaskSeconds(masked) {
    const match = MANUAL_MASK_PATTERN.exec(String(masked ?? ""));
    return match ? Number(match[3]) : null;
}

/**
 * Extrae minutos (MM) de la máscara ATM "HH:MM:SS.CS".
 * @param {string} masked Máscara generada por formatManualMask.
 * @returns {number | null} Minutos (00-99) o null.
 */
export function manualMaskMinutes(masked) {
    const match = MANUAL_MASK_PATTERN.exec(String(masked ?? ""));
    return match ? Number(match[2]) : null;
}

/**
 * Parsea una entrada manual.
 * La UI de entrada manual envía siempre la máscara ATM "HH:MM:SS.CS"
 * generada por formatManualMask; por compatibilidad también acepta texto
 * libre ("12.34", "1:02.45", "255600") con la regla Stackmat.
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
