/**
 * Paquete serie del Stackmat (1200 baudios, 8N1). Implementación propia a partir del
 * protocolo público; no deriva de csTimer ni de cs0x7f/stackmat (GPL-3.0).
 *
 *   9 bytes  (Gen 2 y clones): estado, m ss cc (5 dígitos), checksum, CR, LF
 *  10 bytes  (Gen 4/5):        estado, m ss mmm (6 dígitos), checksum, CR, LF
 * checksum = 64 + suma de los dígitos. El formato de Gen 3 no está confirmado: se aceptan ambos.
 * El final del paquete son CR y LF; un timer QY Toys real (capturado) los envía como LF CR, así que se acepta cualquier orden.
 */

export const STACKMAT_STATUS = Object.freeze({
    RESET: "I",
    READY: "A",
    RUNNING: " ",
    STOPPED: "S",
    LEFT: "L",
    RIGHT: "R",
    BOTH: "C",
});

const VALID_STATUS = new Set(Object.values(STACKMAT_STATUS));
const CR = 13;
const LF = 10;

/** @param {number} a @param {number} b */
export function isTerminator(a, b) {
    return (a === CR && b === LF) || (a === LF && b === CR);
}
const ZERO = 48;

/**
 * @param {ArrayLike<number>} bytes Un paquete completo (9 o 10 bytes).
 * @returns {{ status: string, ms: number, digits: 5 | 6 } | null} null si no es válido.
 */
export function parsePacket(bytes) {
    const n = bytes?.length;
    if (n !== 9 && n !== 10) return null;
    if (!isTerminator(bytes[n - 2], bytes[n - 1])) return null;

    const status = String.fromCharCode(bytes[0]);
    if (!VALID_STATUS.has(status)) return null;

    const digitCount = n - 4;
    const d = [];
    let sum = 0;
    for (let i = 1; i <= digitCount; i++) {
        const v = bytes[i] - ZERO;
        if (!(v >= 0 && v <= 9)) return null;
        d.push(v);
        sum += v;
    }
    if (bytes[n - 3] !== 64 + sum) return null;

    const minutes = d[0];
    const seconds = d[1] * 10 + d[2];
    const fraction = digitCount === 6 ? d[3] * 100 + d[4] * 10 + d[5] : (d[3] * 10 + d[4]) * 10;
    return { status, ms: (minutes * 60 + seconds) * 1000 + fraction, digits: digitCount };
}

/**
 * Inverso de parsePacket; lo usan las pruebas y el generador de señal.
 * @param {string} status
 * @param {number} ms
 * @param {5 | 6} [digits]
 * @returns {number[]}
 */
export function encodePacket(status, ms, digits = 6) {
    const total = Math.floor(digits === 6 ? ms : ms / 10);
    const frac = digits === 6 ? total % 1000 : total % 100;
    const whole = Math.floor(total / (digits === 6 ? 1000 : 100));
    const minutes = Math.min(9, Math.floor(whole / 60));
    const seconds = whole % 60;
    const text =
        String(minutes) +
        String(seconds).padStart(2, "0") +
        String(frac).padStart(digits === 6 ? 3 : 2, "0");
    const sum = [...text].reduce((acc, c) => acc + Number(c), 0);
    return [
        status.charCodeAt(0),
        ...[...text].map((c) => c.charCodeAt(0)),
        64 + sum,
        CR,
        LF,
    ];
}
