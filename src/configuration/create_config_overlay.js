import { contenedor } from "../database/DB_render.js";
import {
    toggleManualUI,
    refreshManualState,
    notifyManualActive,
} from "../scrambler/timer.js";
import { getContainer } from "../core/container.js";

// Referencias a los contenedores interactivos globales del DOM para alternar interfaces
const manually_times = document.querySelector(".manually_times");
const settingsButton = document.querySelector(".js-open-settings-modal");

// Mapeo de las claves legacy de configuración a las claves de settingsService
const CONFIG_KEY_MAP = {
    inspeccion: "inspection",
    ocultarTiempo: "hideTime",
    ingresoManual: "manualInput",
    unidadEntero: "manualInputUnit",
};

/** Opciones visibles de la unidad de entrada manual (label → valor de settingsService). */
const MANUAL_INPUT_UNIT_OPTIONS = [
    { label: "Seconds", value: "seconds" },
    { label: "Centiseconds", value: "centiseconds" },
    { label: "Milliseconds", value: "milliseconds" },
];

/**
 * Genera de manera dinámica el panel de configuración (Overlay) inyectando elementos en el DOM.
 * Mapea las propiedades de configuración persistidas en settingsService a interruptores deslizantes (switches)
 * y gestiona los cambios de estado visual y lógico del temporizador.
 */
export function createConfigOverlay() {
    const donateOverlayExists = contenedor.querySelector(".donate-overlay");
    const configOverlayExists = contenedor.querySelector(
        ".config-overlay:not(.donate-overlay)",
    );
    if (donateOverlayExists) donateOverlayExists.remove();
    if (configOverlayExists) return;

    // Capa de fondo oscura translúcida que aísla la vista de configuración
    const overlay = document.createElement("div");
    overlay.classList.add("config-overlay");

    // Tarjeta contenedora de las opciones
    const card = document.createElement("div");
    card.classList.add("config-card");

    // Botón de cierre superior derecho del modal
    const btnClose = document.createElement("button");
    btnClose.classList.add("config-close");
    btnClose.textContent = "×";

    const title = document.createElement("div");
    title.classList.add("config-title");
    title.textContent = "Settings";

    card.appendChild(btnClose);
    card.appendChild(title);

    // Mapeo estructural de opciones vinculado directamente con las claves de configuración
    const items = [
        {
            text: "Use the inspection (15 seconds)",
            configuration: "inspeccion",
        },
        {
            text: "The time is not displayed during the solution.",
            configuration: "ocultarTiempo",
        },
        {
            text: "Enter the times manually (for stackmat)",
            configuration: "ingresoManual",
        },
        {
            text: "Unit when entering an integer (manual input)",
            configuration: "unidadEntero",
            type: "select",
            options: MANUAL_INPUT_UNIT_OPTIONS,
        },
        {
            text: "Report errors or inconsistencies",
            configuration: "reportarErrores",
        },
    ];

    // Carga inicial de la configuración persistida para hidratar los switches
    const configPromise = getContainer().settingsService.getConfig();

    // Iteración de elementos para construir la interfaz reactiva
    items.forEach((itemData) => {
        const item = document.createElement("div");
        item.classList.add("config-item");

        const span = document.createElement("span");
        span.classList.add("config-text");
        span.textContent = itemData.text;

        item.appendChild(span);

        // CASO ESPECIAL: Manejo diferenciado para el botón de reporte externo
        if (itemData.configuration === "reportarErrores") {
            const reportBtn = document.createElement("button");
            reportBtn.textContent = "REPORT";
            reportBtn.classList.add("config-report-btn");

            // Redirección directa al canal de soporte oficial
            reportBtn.addEventListener("click", () => {
                window.location.href =
                    "https://www.instagram.com/direct/t/17845540569665882/";
            });

            item.appendChild(reportBtn);
        } else if (itemData.type === "select") {
            // SELECT PARA PARÁMETROS CON VARIAS OPCIONES (no booleanos):
            const settingsKey = CONFIG_KEY_MAP[itemData.configuration];

            const select = document.createElement("select");
            select.classList.add("config-select");
            select.setAttribute("aria-label", itemData.text);

            itemData.options.forEach((option) => {
                const optionEl = document.createElement("option");
                optionEl.value = option.value;
                optionEl.textContent = option.label;
                select.appendChild(optionEl);
            });

            item.appendChild(select);

            // HIDRATACIÓN ASÍNCRONA DESDE settingsService:
            configPromise.then((config) => {
                select.value = config[settingsKey];
            });

            // CAPTURA DE EVENTO DE CAMBIO (MUTACIÓN ATÓMICA):
            select.addEventListener("change", async () => {
                const config = await getContainer().settingsService.getConfig();
                await getContainer().settingsService.setConfig({
                    ...config,
                    [settingsKey]: select.value,
                });
                await refreshManualState();
            });
        } else {
            // CONSTRUCCIÓN DE INTERRUPTORES (SWITCHES) PARA PARÁMETROS BOOLEANOS:
            const label = document.createElement("label");
            label.classList.add("config-switch");

            const input = document.createElement("input");
            input.type = "checkbox";

            const slider = document.createElement("span");
            slider.classList.add("config-slider");

            label.appendChild(input);
            label.appendChild(slider);

            item.appendChild(label);

            const settingsKey = CONFIG_KEY_MAP[itemData.configuration];

            // HIDRATACIÓN ASÍNCRONA DESDE settingsService:
            configPromise.then((config) => {
                // Sincroniza el estado del control binario en el DOM
                input.checked = config[settingsKey] === true;

                // Lógica de conmutación de pantallas exclusiva para la modalidad de entrada Stackmat
                if (itemData.configuration === "ingresoManual") {
                    toggleManualUI(config.manualInput === true);
                }
            });

            // CAPTURA DE EVENTO DE CAMBIO (MUTACIÓN ATÓMICA):
            // Escucha las interacciones del usuario y actualiza en caliente la configuración
            input.addEventListener("change", async () => {
                const config = await getContainer().settingsService.getConfig();
                await getContainer().settingsService.setConfig({
                    ...config,
                    [settingsKey]: input.checked,
                });

                // Alterna reactivamente la visibilidad de los elementos del front según la opción modificada
                if (itemData.configuration === "ingresoManual") {
                    toggleManualUI(input.checked);
                    if (input.checked) notifyManualActive();
                }

                // Notifica asíncronamente al motor central del timer para reconfigurar los listeners del teclado
                await refreshManualState();
            });
        }

        card.appendChild(item);
    });

    overlay.appendChild(card);
    contenedor.appendChild(overlay);

    overlay.addEventListener("click", (e) => {
        if (e.target === overlay) {
            overlay.remove();
            refocusManualInput();
        }
        e.stopPropagation();
    });
    // Destructor del modal: Remueve el árbol de nodos completo para evitar fugas de memoria (Memory Leaks)
    btnClose.addEventListener("click", () => {
        overlay.remove();
        refocusManualInput();
    });
}

// Si el modo de entrada manual está activo, devuelve el foco al input tras cerrar el modal
function refocusManualInput() {
    if (manually_times.style.display === "flex") {
        manually_times.focus();
    }
}

// Vincula el inicializador del panel al evento clic del elemento visual correspondiente en la UI
settingsButton.addEventListener("click", createConfigOverlay);

/**
 * Verificación de consistencia del estado de entrada manual.
 * Consulta la configuración durante la carga de la aplicación para asegurar
 * que la interfaz se acople correctamente a las preferencias guardadas.
 */
export async function checkManualInput() {
    const config = await getContainer().settingsService.getConfig();
    toggleManualUI(config.manualInput === true);
}
