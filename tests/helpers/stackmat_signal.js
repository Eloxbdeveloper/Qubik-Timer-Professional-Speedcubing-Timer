/**
 * Generador de señal sintética del Stackmat para pruebas: bytes → UART 8N1 a 1200 baudios → muestras.
 * Sustituye al hardware hasta tener capturas reales.
 */

const BAUD = 1200;

/** PRNG determinista (mulberry32) para que el ruido sea reproducible. */
function rng(seed) {
    let a = seed >>> 0;
    return () => {
        a = (a + 0x6d2b79f5) >>> 0;
        let t = a;
        t = Math.imul(t ^ (t >>> 15), t | 1);
        t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
        return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
}

/** Bits de línea de un byte: inicio 0, 8 datos LSB primero, parada 1. */
function byteBits(byte) {
    const bits = [0];
    for (let i = 0; i < 8; i++) bits.push((byte >> i) & 1);
    bits.push(1);
    return bits;
}

/**
 * @param {number[][]} packets Paquetes (arrays de bytes) en orden.
 * @param {object} [opts]
 * @param {number} [opts.sampleRate=44100]
 * @param {boolean} [opts.inverted=false] Polaridad invertida (nivel alto = 0 lógico).
 * @param {number} [opts.amplitude=0.5]
 * @param {number} [opts.highpassHz=0] Acoplamiento AC (filtro paso-alto de un polo); 0 = sin filtro.
 * @param {number} [opts.noise=0] Amplitud del ruido blanco.
 * @param {number} [opts.gapMs=100] Silencio (línea en reposo) tras cada paquete.
 * @param {number} [opts.leadMs=50] Reposo inicial.
 * @param {number} [opts.seed=1]
 * @returns {Float32Array}
 */
export function synthesize(packets, opts = {}) {
    const {
        sampleRate = 44100,
        inverted = false,
        amplitude = 0.5,
        highpassHz = 0,
        noise = 0,
        gapMs = 100,
        leadMs = 50,
        seed = 1,
    } = opts;
    const spb = sampleRate / BAUD;
    const rand = rng(seed);

    // Línea lógica a nivel de bit; reposo = 1.
    const bits = new Array(Math.round((leadMs / 1000) * BAUD)).fill(1);
    for (const packet of packets) {
        for (const byte of packet) bits.push(...byteBits(byte));
        for (let i = 0; i < Math.round((gapMs / 1000) * BAUD); i++) bits.push(1);
    }

    const length = Math.ceil(bits.length * spb);
    const out = new Float32Array(length);
    const rc = highpassHz > 0 ? 1 / (2 * Math.PI * highpassHz) : 0;
    const alpha = rc ? rc / (rc + 1 / sampleRate) : 0;
    let prevX = 0;
    let prevY = 0;
    for (let n = 0; n < length; n++) {
        const logical = bits[Math.min(bits.length - 1, Math.floor(n / spb))];
        let x = (inverted ? 1 - logical : logical) * amplitude;
        x += (rand() * 2 - 1) * noise;
        let y = x;
        if (rc) {
            y = alpha * (prevY + x - prevX);
            prevX = x;
            prevY = y;
        }
        out[n] = y;
    }
    return out;
}
