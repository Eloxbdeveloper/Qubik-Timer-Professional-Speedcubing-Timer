import { getStackmatController } from "./stackmat_controller.js";

/**
 * Línea de estado junto al cronómetro (.stackmat-status). Solo se ve en modo Stackmat; cuando el audio quedó
 * suspendido (p. ej. al recargar) es un botón: el primer clic o tecla lo activa.
 */
export function bindStackmatStatus(controller = getStackmatController(), root = document) {
    const el = root.querySelector(".stackmat-status");
    if (!el) return () => {};

    // Se coloca justo bajo el cronómetro midiéndolo: vale en escritorio, tablet y móvil sin tocar su layout.
    const time = root.querySelector(".time");
    const penalties = root.querySelector(".mobile-penalties");
    function place() {
        if (el.hidden || !time) return;
        const menu = el.offsetParent;
        if (!menu) return;
        // En móvil los botones +2/DNF van justo bajo el cronómetro: el estado va debajo de ellos.
        const below = penalties?.offsetParent ? penalties : time;
        const m = menu.getBoundingClientRect();
        const t = time.getBoundingClientRect();
        el.style.top = `${below.getBoundingClientRect().bottom - m.top + 2}px`;
        el.style.left = `${t.left + t.width / 2 - m.left}px`;
    }
    if (time && typeof ResizeObserver !== "undefined") {
        const observer = new ResizeObserver(place);
        observer.observe(time);
        const menu = root.querySelector(".scramble-menu");
        if (menu) observer.observe(menu);
    }
    window.addEventListener("resize", place);

    function render() {
        const { text, tone } = controller.describe();
        el.hidden = text === "";
        el.textContent = text;
        el.dataset.tone = tone;
        el.disabled = controller.snapshot().audioState !== "suspended";
        place();
    }

    el.addEventListener("click", () => controller.resume());
    const off = controller.on((event) => {
        if (event.type === "status") render();
    });
    render();
    return off;
}

/**
 * Arranca el Stackmat si la configuración lo tiene activo. Sin gesto previo el AudioContext queda suspendido:
 * se reanuda con el primer clic o tecla de la página.
 */
export async function initStackmatFromConfig(config, controller = getStackmatController()) {
    controller.setInspection(config.inspection === true);
    if (config.stackmat !== true) {
        await controller.disable();
        return;
    }
    await controller.enable(config.stackmatDevice ?? "");
    const wake = () => {
        controller.resume();
        document.removeEventListener("pointerdown", wake, true);
        document.removeEventListener("keydown", wake, true);
    };
    document.addEventListener("pointerdown", wake, true);
    document.addEventListener("keydown", wake, true);
}
