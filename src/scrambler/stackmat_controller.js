import { createStackmatAudio, AUDIO_STATE } from "../infrastructure/browser/stackmat_audio.js";
import { createStackmatMachine } from "../domain/stackmat/stackmat_machine.js";

const TICK_MS = 250;
const SIGNAL_PEAK = 0.005; // por debajo de esto la entrada es silencio
const UNREADABLE_AFTER_MS = 2000;
const RATE_WINDOW_MS = 5000;
const LOG_LIMIT = 300;

/**
 * Texto y tono del estado del Stackmat a partir de una instantánea. Puro: lo usan el panel y la línea junto
 * al cronómetro.
 * @param {object} s Instantánea de `controller.snapshot()`.
 * @returns {{ text: string, tone: "idle" | "ok" | "warn" | "error" }}
 */
export function describeStatus(s) {
    if (!s.enabled) return { text: "", tone: "idle" };
    switch (s.audioState) {
        case AUDIO_STATE.DENIED:
            return { text: "Microphone blocked: allow it in the browser", tone: "error" };
        case AUDIO_STATE.MISSING:
            return { text: "Input not found: pick another one", tone: "error" };
        case AUDIO_STATE.ERROR:
            return { text: "Audio input not available", tone: "error" };
        case AUDIO_STATE.SUSPENDED:
            return { text: "Click to activate Stackmat", tone: "warn" };
        case AUDIO_STATE.LISTENING:
            break;
        default:
            return { text: "Stackmat off", tone: "idle" };
    }
    if (s.connected) {
        const decimals = s.digits === 6 ? "3 decimals" : "2 decimals";
        return { text: `Connected (${decimals})`, tone: "ok" };
    }
    if (s.everConnected) return { text: "Timer disconnected", tone: "warn" };
    if (s.signalPresent && s.listeningMs > UNREADABLE_AFTER_MS) return { text: "Signal unreadable", tone: "warn" };
    return { text: "Listening…", tone: "idle" };
}

/**
 * Orquesta captura de audio → decodificador → máquina de estados y expone el resultado. Es la única instancia
 * que conoce el Stackmat en tiempo de ejecución: el temporizador, el panel de ajustes y la línea de estado se
 * suscriben aquí.
 *
 * @param {object} [deps] Sustitutos para pruebas.
 */
export function createStackmatController(deps = {}) {
    const now = deps.now ?? (() => performance.now());
    const makeAudio = deps.createAudio ?? createStackmatAudio;
    const setTimer = deps.setInterval ?? setInterval;
    const clearTimer = deps.clearInterval ?? clearInterval;

    const listeners = new Set();
    let enabled = false;
    let inspection = false;
    let audioState = AUDIO_STATE.STOPPED;
    let connected = false;
    let everConnected = false;
    let digits = 6;
    let inverted = false;
    let level = { rms: 0, peak: 0 };
    let lastSignalAt = 0;
    let listeningSince = 0;
    let packetTimes = [];
    let log = [];
    let capture = {};
    const rawBytes = { norm: [], inv: [] };
    let timer = null;
    let lastText = "";

    const machine = createStackmatMachine({
        now,
        inspection: false,
        onEvent: (event) => {
            if (event.type === "connection") {
                connected = event.connected;
                if (connected) everConnected = true;
                notifyStatus(true);
            }
            emit(event);
        },
    });

    const audio = makeAudio({
        onPacket: (packet, info) => {
            digits = packet.digits;
            inverted = info.inverted;
            const t = now();
            packetTimes.push(t);
            log.push(`${Math.round(t)},${packet.status === " " ? "_" : packet.status},${packet.ms},${packet.digits},${info.inverted ? "inv" : "norm"}`);
            if (log.length > LOG_LIMIT) log.shift();
            machine.feed(packet);
        },
        onByte: (byte, info) => {
            const list = rawBytes[info.inverted ? "inv" : "norm"];
            list.push(byte.toString(16).padStart(2, "0"));
            if (list.length > 120) list.shift();
        },
        onLevel: (next) => {
            level = next;
            if (next.peak > SIGNAL_PEAK) lastSignalAt = now();
            emit({ type: "level", ...next });
        },
        onState: (next) => {
            audioState = next;
            if (next === AUDIO_STATE.LISTENING) listeningSince = now();
            notifyStatus(true);
        },
        onDevicesChanged: () => emit({ type: "devices" }),
    });

    function emit(event) {
        for (const listener of listeners) listener(event);
    }

    function snapshot() {
        const t = now();
        packetTimes = packetTimes.filter((p) => t - p <= RATE_WINDOW_MS);
        return {
            enabled,
            audioState,
            connected,
            everConnected,
            digits,
            inverted,
            level,
            signalPresent: t - lastSignalAt < 1000,
            listeningMs: listeningSince ? t - listeningSince : 0,
            packetsPerSecond: packetTimes.length / (RATE_WINDOW_MS / 1000),
        };
    }

    function notifyStatus(force = false) {
        const text = describeStatus(snapshot()).text;
        if (!force && text === lastText) return;
        lastText = text;
        emit({ type: "status" });
    }

    function startTicking() {
        if (timer) return;
        timer = setTimer(() => {
            machine.tick();
            notifyStatus();
        }, TICK_MS);
    }

    /** Activa el Stackmat. Llamar desde un gesto del usuario (clic) para que el audio arranque. */
    async function enable(deviceId = "") {
        enabled = true;
        connected = false;
        everConnected = false;
        packetTimes = [];
        rawBytes.norm.length = 0;
        rawBytes.inv.length = 0;
        startTicking();
        notifyStatus(true);
        const result = await audio.start(deviceId);
        capture = result;
        return result;
    }

    async function disable() {
        enabled = false;
        if (timer) clearTimer(timer);
        timer = null;
        connected = false;
        await audio.stop();
        notifyStatus(true);
    }

    return {
        enable,
        disable,
        resume: () => audio.resume(),
        listInputs: () => audio.listInputs(),
        snapshot,
        describe: () => describeStatus(snapshot()),
        getLog: () =>
            [
                `capture: sampleRate=${capture.sampleRate ?? "?"} filtersOff=${capture.filtersOff ?? "?"} peak=${level.peak.toFixed(4)} rms=${level.rms.toFixed(4)}`,
                `raw bytes (hex), normal polarity: ${rawBytes.norm.join(" ")}`,
                `raw bytes (hex), inverted polarity: ${rawBytes.inv.join(" ")}`,
                "ms,status,time_ms,digits,polarity",
                ...log,
            ].join("\n"),
        setInspection(value) {
            inspection = value === true;
            machine.setInspection(inspection);
        },
        cancelInspection: () => machine.cancelInspection(),
        /** Suscripción a eventos de la máquina y de estado. Devuelve la función para cancelar. */
        on(listener) {
            listeners.add(listener);
            return () => listeners.delete(listener);
        },
    };
}

let instance = null;
/** Instancia única de la aplicación. */
export function getStackmatController() {
    instance ??= createStackmatController();
    return instance;
}
