/**
 * Panel de ajustes del Stackmat (pestaña Timer): entrada de audio, nivel de señal, estado y registro de
 * paquetes para soporte. Solo se muestra con el modo Stackmat activo.
 *
 * @param {object} options
 * @param {ReturnType<import("../scrambler/stackmat_controller.js").createStackmatController>} options.controller
 * @param {() => string} options.getDevice Id guardado de la entrada.
 * @param {(deviceId: string) => void} options.onDeviceChange Guarda y reinicia la captura.
 * @returns {{ nodes: HTMLElement[], refresh: () => Promise<void>, destroy: () => void, setVisible: (v: boolean) => void }}
 */
export function createStackmatPanel({ controller, getDevice, onDeviceChange }) {
    const title = document.createElement("div");
    title.classList.add("config-section-title");
    title.textContent = "Stackmat";

    const deviceRow = document.createElement("div");
    deviceRow.classList.add("config-item");
    const deviceLabel = document.createElement("span");
    deviceLabel.classList.add("config-text");
    deviceLabel.textContent = "Audio input";
    const select = document.createElement("select");
    select.classList.add("stackmat-select");
    select.setAttribute("aria-label", "Stackmat audio input");
    select.addEventListener("change", () => onDeviceChange(select.value));
    deviceRow.append(deviceLabel, select);

    const statusRow = document.createElement("div");
    statusRow.classList.add("config-item");
    const statusLabel = document.createElement("span");
    statusLabel.classList.add("config-text");
    statusLabel.textContent = "Signal";
    const statusBox = document.createElement("span");
    statusBox.classList.add("stackmat-signal");
    const meter = document.createElement("span");
    meter.classList.add("stackmat-meter");
    meter.setAttribute("role", "meter");
    meter.setAttribute("aria-label", "Input level");
    meter.setAttribute("aria-valuemin", "0");
    meter.setAttribute("aria-valuemax", "100");
    const meterFill = document.createElement("span");
    meterFill.classList.add("stackmat-meter__fill");
    meter.append(meterFill);
    const statusText = document.createElement("span");
    statusText.classList.add("config-text", "stackmat-state");
    statusText.setAttribute("role", "status");
    statusBox.append(meter, statusText);
    statusRow.append(statusLabel, statusBox);

    const logRow = document.createElement("div");
    logRow.classList.add("config-item");
    const logLabel = document.createElement("span");
    logLabel.classList.add("config-text");
    logLabel.textContent = "Packet log (for support)";
    const copy = document.createElement("button");
    copy.type = "button";
    copy.classList.add("btn", "btn--sm");
    copy.textContent = "Copy";
    copy.addEventListener("click", async () => {
        try {
            await navigator.clipboard.writeText(controller.getLog());
            copy.textContent = "Copied";
        } catch {
            copy.textContent = "Not copied";
        }
        setTimeout(() => (copy.textContent = "Copy"), 1500);
    });
    logRow.append(logLabel, copy);

    const tip = document.createElement("p");
    tip.classList.add("config-warn");
    tip.textContent =
        "Use a 2.5 mm to 3.5 mm cable on a dedicated microphone input or a USB sound card. A laptop's combined headset jack does not work.";

    const nodes = [title, deviceRow, statusRow, logRow, tip];

    function renderStatus() {
        const { text, tone } = controller.describe();
        statusText.textContent = text || "Off";
        statusText.dataset.tone = tone;
    }

    async function refresh() {
        const inputs = await controller.listInputs();
        const saved = getDevice();
        select.replaceChildren();
        const auto = new Option("Default input", "");
        select.add(auto);
        for (const { deviceId, label } of inputs) select.add(new Option(label, deviceId));
        const known = inputs.some((i) => i.deviceId === saved);
        select.value = known ? saved : "";
        renderStatus();
    }

    const off = controller.on((event) => {
        if (event.type === "level") {
            const pct = Math.min(100, Math.round(Math.sqrt(event.peak) * 100));
            meterFill.style.width = `${pct}%`;
            meter.setAttribute("aria-valuenow", String(pct));
        } else if (event.type === "status") renderStatus();
        else if (event.type === "devices") refresh();
    });

    return {
        nodes,
        refresh,
        destroy: off,
        setVisible(visible) {
            for (const node of nodes) node.hidden = !visible;
        },
    };
}
