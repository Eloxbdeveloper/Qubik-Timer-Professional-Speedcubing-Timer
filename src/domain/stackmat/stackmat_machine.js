import { STACKMAT_STATUS as S } from "./packet.js";

/** Sin paquetes válidos durante este tiempo, el timer se considera desconectado. */
export const DISCONNECT_MS = 1000;

const HANDS = new Set([S.LEFT, S.RIGHT, S.BOTH]);

/**
 * Máquina de estados del Stackmat: paquetes válidos → eventos de timer. Sin DOM ni reloj propio.
 *
 *   I (reset) → L/R/C (manos) → A (listo) → ' ' (corriendo) → S (detenido) → I
 *
 * Capturado en un timer QY Toys real (6 dígitos): al parar no llega `S`; el estado pasa de ' ' directamente a `I` con el
 * tiempo final y se queda en `I` mostrándolo hasta el reset (`I` con 0). Por eso un `I` con tiempo > 0 justo
 * tras correr es la parada, y solo `I` con 0 es el reset. `S` se sigue aceptando para otros modelos.
 *
 * Eventos (`onEvent`):
 *   connection {connected}      hands {status}      ready      reset
 *   running {ms, first}         stopped {ms}        (una sola vez por solve)
 *
 * El tiempo oficial es el del paquete, nunca el del navegador. `stopped` se emite una vez por solve: la bandera
 * `committed` solo se limpia con `I`, así que los `S` repetidos, o un `S` ya presente al conectar, no guardan nada.
 *
 * @param {object} options
 * @param {() => number} options.now Reloj en ms (inyectable para pruebas).
 * @param {(event: object) => void} options.onEvent
 */
export function createStackmatMachine({ now, onEvent }) {
    let prev = null; // último estado visto; null = sin conexión
    let committed = false;
    let lastMs = 0;
    let lastPacketAt = 0;
    let connected = false;
    let atZero = false; // el último paquete fue un reset (I con 0)

    function emit(event) {
        onEvent(event);
    }

    function stop(ms) {
        committed = true;
        emit({ type: "stopped", ms });
    }

    function feed(packet) {
        const t = now();
        lastPacketAt = t;
        if (!connected) {
            connected = true;
            emit({ type: "connection", connected: true });
        }

        const { status, ms } = packet;
        const first = prev === null;
        const changed = status !== prev;
        const wasAtZero = atZero;
        atZero = status === S.RESET && ms === 0;

        if (status === S.RESET) {
            if (ms > 0) {
                // El timer muestra un tiempo: tras correr es la parada; al conectar, no es una solve vista.
                if (prev === S.RUNNING && !committed && ms >= lastMs) stop(ms);
                else if (first) committed = true;
            } else {
                committed = false;
                if (!wasAtZero) emit({ type: "reset" });
            }
        } else if (status === S.READY) {
            if (changed) emit({ type: "ready" });
        } else if (status === S.RUNNING) {
            if (first) committed = false; // se conectó a mitad de solve
            if (!committed) {
                emit({ type: "running", ms, first: changed });
                lastMs = ms;
            }
        } else if (status === S.STOPPED) {
            if (first) committed = true; // ya estaba detenido al conectar: no es una solve nueva
            else if (!committed) stop(ms);
        } else if (HANDS.has(status)) {
            // Las manos pueden tapar al paquete S: un L/R/C justo tras correr cuenta como detenido.
            if (prev === S.RUNNING && !committed && ms >= lastMs) stop(ms);
            if (changed) emit({ type: "hands", status });
        }
        prev = status;
    }

    /** Comprueba la desconexión; llamar periódicamente (p. ej. cada 250 ms). */
    function tick() {
        if (connected && now() - lastPacketAt > DISCONNECT_MS) {
            connected = false;
            prev = null;
            emit({ type: "connection", connected: false });
        }
    }

    return { feed, tick };
}
