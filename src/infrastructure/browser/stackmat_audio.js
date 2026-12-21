import { createStackmatDecoder } from "../../domain/stackmat/uart_decoder.js";

const LEVEL_INTERVAL_MS = 100;

/** Estados de la captura. */
export const AUDIO_STATE = Object.freeze({
    STOPPED: "stopped",
    SUSPENDED: "suspended", // AudioContext sin gesto del usuario: hace falta un clic
    LISTENING: "listening",
    DENIED: "denied",
    MISSING: "missing", // el dispositivo guardado ya no existe
    ERROR: "error",
});

/**
 * Captura de la entrada de audio donde llega la señal del Stackmat. Es el único punto que conoce
 * getUserMedia y AudioWorklet. Las dependencias del navegador se inyectan para poder probarlo sin él.
 *
 * `start()` debe llamarse desde un gesto del usuario (clic): el AudioContext se crea de forma síncrona antes
 * de pedir el micrófono para conservar ese gesto.
 *
 * @param {object} options
 * @param {(packet: object, info: {inverted: boolean}) => void} options.onPacket
 * @param {(byte: number, info: {inverted: boolean}) => void} [options.onByte]
 * @param {(level: {rms: number, peak: number}) => void} [options.onLevel]
 * @param {(state: string) => void} [options.onState]
 * @param {() => void} [options.onDevicesChanged]
 * @param {object} [options.env] Sustitutos para pruebas.
 */
export function createStackmatAudio({ onPacket, onByte, onLevel, onState, onDevicesChanged, env = {} }) {
    const mediaDevices = env.mediaDevices ?? globalThis.navigator?.mediaDevices;
    const AudioContextCtor = env.AudioContext ?? globalThis.AudioContext ?? globalThis.webkitAudioContext;
    const WorkletNodeCtor = env.AudioWorkletNode ?? globalThis.AudioWorkletNode;
    const workletUrl = env.workletUrl ?? new URL("./stackmat_worklet.js", import.meta.url).href;

    let state = AUDIO_STATE.STOPPED;
    let context = null;
    let stream = null;
    let node = null;
    let decoder = null;
    let levelSum = 0;
    let levelPeak = 0;
    let levelCount = 0;
    let levelSince = 0;

    function setState(next) {
        if (state === next) return;
        state = next;
        onState?.(next);
    }

    function handleBlock(samples) {
        decoder.push(samples);
        if (!onLevel) return;
        for (let i = 0; i < samples.length; i++) {
            const v = samples[i];
            levelSum += v * v;
            const a = v < 0 ? -v : v;
            if (a > levelPeak) levelPeak = a;
        }
        levelCount += samples.length;
        const t = (env.now ?? performance.now.bind(performance))();
        if (t - levelSince >= LEVEL_INTERVAL_MS) {
            onLevel({ rms: Math.sqrt(levelSum / levelCount), peak: levelPeak });
            levelSum = 0;
            levelPeak = 0;
            levelCount = 0;
            levelSince = t;
        }
    }

    async function start(deviceId = "") {
        await stop();
        if (!mediaDevices?.getUserMedia || !AudioContextCtor || !WorkletNodeCtor) {
            setState(AUDIO_STATE.ERROR);
            return { ok: false, reason: "unsupported" };
        }
        try {
            // Sin gesto previo el contexto queda "suspended"; se crea ya, antes de cualquier await.
            context = new AudioContextCtor({ latencyHint: "interactive" });
            stream = await mediaDevices.getUserMedia({
                audio: {
                    ...(deviceId ? { deviceId: { exact: deviceId } } : {}),
                    channelCount: 1,
                    echoCancellation: false,
                    noiseSuppression: false,
                    autoGainControl: false,
                },
            });
            await context.audioWorklet.addModule(workletUrl);

            decoder = createStackmatDecoder({ sampleRate: context.sampleRate, onPacket, onByte });
            node = new WorkletNodeCtor(context, "stackmat-tap");
            node.port.onmessage = (event) => handleBlock(event.data);

            const source = context.createMediaStreamSource(stream);
            const mute = context.createGain();
            mute.gain.value = 0; // el nodo solo se procesa si llega al destino
            source.connect(node);
            node.connect(mute);
            mute.connect(context.destination);

            mediaDevices.addEventListener?.("devicechange", handleDeviceChange);
            if (context.state === "suspended") await context.resume().catch(() => {});
            setState(context.state === "running" ? AUDIO_STATE.LISTENING : AUDIO_STATE.SUSPENDED);

            // Los filtros del navegador deforman la señal: se comprueba lo que realmente se aplicó.
            const settings = stream.getAudioTracks?.()[0]?.getSettings?.() ?? {};
            return {
                ok: true,
                sampleRate: context.sampleRate,
                deviceId: settings.deviceId ?? "",
                filtersOff:
                    settings.echoCancellation !== true &&
                    settings.noiseSuppression !== true &&
                    settings.autoGainControl !== true,
            };
        } catch (error) {
            await stop();
            const name = error?.name;
            if (name === "NotAllowedError" || name === "SecurityError") setState(AUDIO_STATE.DENIED);
            else if (name === "OverconstrainedError" || name === "NotFoundError") setState(AUDIO_STATE.MISSING);
            else setState(AUDIO_STATE.ERROR);
            return { ok: false, reason: state };
        }
    }

    function handleDeviceChange() {
        onDevicesChanged?.();
    }

    /** Reanuda el contexto tras un gesto del usuario (p. ej. al recargar con Stackmat guardado). */
    async function resume() {
        if (!context) return false;
        await context.resume().catch(() => {});
        if (context.state === "running") setState(AUDIO_STATE.LISTENING);
        return context.state === "running";
    }

    async function stop() {
        mediaDevices?.removeEventListener?.("devicechange", handleDeviceChange);
        if (node) node.port.onmessage = null;
        stream?.getTracks?.().forEach((track) => track.stop());
        const closing = context;
        node = null;
        stream = null;
        context = null;
        decoder = null;
        if (closing) await closing.close().catch(() => {});
        setState(AUDIO_STATE.STOPPED);
    }

    /** Entradas de audio disponibles. Las etiquetas solo aparecen tras conceder el permiso. */
    async function listInputs() {
        if (!mediaDevices?.enumerateDevices) return [];
        const all = await mediaDevices.enumerateDevices();
        return all
            .filter((d) => d.kind === "audioinput")
            .map((d, i) => ({ deviceId: d.deviceId, label: d.label || `Input ${i + 1}` }));
    }

    return {
        start,
        stop,
        resume,
        listInputs,
        get state() {
            return state;
        },
    };
}
