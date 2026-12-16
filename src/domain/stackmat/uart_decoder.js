import { parsePacket, isTerminator } from "./packet.js";

const BAUD = 1200;
const MIN_THRESHOLD = 0.0005;
const PEAK_FRACTION = 0.4;
const PEAK_DECAY_SECONDS = 0.5;
const MAX_BUFFER = 12;

/**
 * Receptor UART 8N1 para un nivel lógico dado. Muestrea cada bit en su centro tras el flanco de inicio.
 * `onByte(byte)` se llama por cada byte con bit de parada válido.
 */
function createReceiver(samplesPerBit, onByte) {
    let state = "idle"; // idle | start | data | stop
    let next = 0;
    let bitIndex = 0;
    let byte = 0;
    let startAt = 0;

    return function step(n, logical) {
        if (state === "idle") {
            if (logical === 0) {
                state = "start";
                startAt = n;
                next = n + samplesPerBit * 0.5;
            }
            return;
        }
        if (n < next) return;
        if (state === "start") {
            if (logical !== 0) {
                state = "idle"; // pico espurio, no era un bit de inicio
                return;
            }
            state = "data";
            bitIndex = 0;
            byte = 0;
            next = startAt + samplesPerBit * 1.5;
        } else if (state === "data") {
            byte |= logical << bitIndex;
            bitIndex++;
            next = startAt + samplesPerBit * (1.5 + bitIndex);
            if (bitIndex === 8) state = "stop";
        } else {
            if (logical === 1) onByte(byte);
            state = "idle";
        }
    };
}

/** Acumula bytes hasta el final de paquete (CR LF o LF CR) y emite el paquete si valida (10 bytes primero, luego 9). */
function createAssembler(onPacket) {
    let buffer = [];
    return function push(byte) {
        buffer.push(byte);
        if (buffer.length > MAX_BUFFER) buffer.shift();
        const n = buffer.length;
        if (n < 2 || !isTerminator(buffer[n - 2], buffer[n - 1])) return;
        const packet = parsePacket(buffer.slice(-10)) ?? parsePacket(buffer.slice(-9));
        buffer = [];
        if (packet) onPacket(packet);
    };
}

/**
 * Decodificador del puerto de datos del Stackmat. Implementación propia (no deriva de csTimer ni cs0x7f).
 *
 * Los flancos se detectan comparando cada muestra con la de un cuarto de bit antes: así el acoplamiento AC
 * (que hace caer el nivel de la señal) no desplaza el umbral. El nivel se reconstruye con histéresis sobre
 * esos flancos y se decodifica en las dos polaridades a la vez; el checksum descarta la incorrecta.
 *
 * @param {object} options
 * @param {number} options.sampleRate Frecuencia real del AudioContext.
 * @param {(packet: {status: string, ms: number, digits: 5 | 6}, info: {inverted: boolean}) => void} options.onPacket
 * @param {(byte: number, info: {inverted: boolean}) => void} [options.onByte] Cada byte con parada válida, aunque el paquete no valide (diagnóstico).
 * @returns {{ push: (samples: ArrayLike<number>) => void, reset: () => void }}
 */
export function createStackmatDecoder({ sampleRate, onPacket, onByte }) {
    const samplesPerBit = sampleRate / BAUD;
    const lag = Math.max(1, Math.round(samplesPerBit / 4));
    const decay = 1 - 1 / (sampleRate * PEAK_DECAY_SECONDS);

    const history = new Float32Array(lag);
    let head = 0;
    let level = 0;
    let peak = 0;
    let n = 0;

    const feedNormal = createAssembler((p) => onPacket(p, { inverted: false }));
    const feedInverted = createAssembler((p) => onPacket(p, { inverted: true }));
    const normal = createReceiver(samplesPerBit, (byte) => {
        onByte?.(byte, { inverted: false });
        feedNormal(byte);
    });
    const inverted = createReceiver(samplesPerBit, (byte) => {
        onByte?.(byte, { inverted: true });
        feedInverted(byte);
    });

    function push(samples) {
        for (let i = 0; i < samples.length; i++, n++) {
            const x = samples[i];
            const diff = x - history[head];
            history[head] = x;
            head = (head + 1) % lag;

            const magnitude = Math.abs(diff);
            peak = magnitude > peak ? magnitude : peak * decay;
            const threshold = Math.max(MIN_THRESHOLD, peak * PEAK_FRACTION);
            if (diff > threshold) level = 1;
            else if (diff < -threshold) level = 0;

            normal(n, level);
            inverted(n, 1 - level);
        }
    }

    function reset() {
        history.fill(0);
        head = 0;
        level = 0;
        peak = 0;
    }

    return { push, reset };
}
