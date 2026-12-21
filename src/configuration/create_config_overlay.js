import { contenedor, setSolvesLayout } from "../database/DB_render.js";
import {
    toggleManualUI,
    refreshManualState,
    notifyManualActive,
} from "../scrambler/timer.js";
import { getContainer } from "../core/container.js";
import { createSegmented } from "../utils/segmented.js";
import { applyTheme } from "../utils/theme.js";
import { createColorEditor } from "./appearance_editor.js";
import { createTimerEditor } from "./timer_editor.js";
import { createStyleEditor } from "./style_editor.js";
import { createBackgroundEditor } from "./background_editor.js";
import { createStickersEditor } from "./stickers_editor.js";
import { createStackmatPanel } from "./stackmat_panel.js";
import { getStackmatController } from "../scrambler/stackmat_controller.js";
import { createThemeFileEditor } from "./theme_file_editor.js";
import { DEFAULT_THEME } from "../domain/theme.js";
import { createThemesGallery } from "./themes_gallery.js";

// Referencias a los contenedores interactivos globales del DOM para alternar interfaces
const manually_times = document.querySelector(".manually_times");
const settingsButton = document.querySelector(".js-open-settings-modal");

// Mapeo de las claves legacy de configuración a las claves de settingsService
const CONFIG_KEY_MAP = {
    inspeccion: "inspection",
    ocultarTiempo: "hideTime",
    ingresoManual: "manualInput",
};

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
    card.classList.add("config-card", "config-card--settings");

    // Botón de cierre superior derecho del modal
    const btnClose = document.createElement("button");
    btnClose.classList.add("btn", "btn--ghost", "btn--icon", "btn-close");
    btnClose.textContent = "×";
    btnClose.setAttribute("aria-label", "Close");

    const title = document.createElement("div");
    title.classList.add("config-title");
    title.textContent = "Settings";

    card.appendChild(btnClose);
    card.appendChild(title);

    // Cuerpo en dos columnas: categorias a la izquierda, filas de la categoria activa
    // a la derecha. La zona de filas tiene scroll propio y el modal mantiene su tamano.
    const body = document.createElement("div");
    body.classList.add("config-body");
    const nav = document.createElement("nav");
    nav.classList.add("config-nav");
    nav.setAttribute("aria-label", "Settings sections");
    const scroll = document.createElement("div");
    scroll.classList.add("config-scroll");
    body.append(nav, scroll);
    card.appendChild(body);

    // Libera la suscripción del panel Stackmat al cerrar el modal
    let destroyStackmatPanel = () => {};

    // Filas de cada categoria; se montan en `scroll` al elegirla
    const sections = { general: [], themes: [], colors: [], style: [], timer: [], stickers: [], visual: [] };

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
            reportBtn.textContent = "Report";
            reportBtn.classList.add("btn", "btn--sm");

            // Redirección directa al canal de soporte oficial
            reportBtn.addEventListener("click", () => {
                window.location.href =
                    "https://www.instagram.com/direct/t/17845540569665882/";
            });

            item.appendChild(reportBtn);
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

        sections.general.push(item);
    });

    // Sección Visual: vista del cubo (2D/3D). Delega en el switch principal, que
    // actualiza el cubo y persiste la preferencia (también sirve cuando está oculto).
    const visualTitle = document.createElement("div");
    visualTitle.classList.add("config-section-title");
    visualTitle.textContent = "Visual";
    sections.visual.push(visualTitle);

    const viewItem = document.createElement("div");
    viewItem.classList.add("config-item");
    const viewText = document.createElement("span");
    viewText.classList.add("config-text");
    viewText.textContent = "Cube view";
    const viewSeg = createSegmented(["2D", "3D"], { label: "Cube view" });
    viewItem.append(viewText, viewSeg);
    sections.visual.push(viewItem);

    const mainSwitch = document.querySelector(".select_visualization");
    configPromise.then((config) => {
        viewSeg.value = mainSwitch?.value ?? config.visualization ?? "2D";
    });
    viewSeg.addEventListener("change", () => {
        if (!mainSwitch) return;
        mainSwitch.value = viewSeg.value;
        mainSwitch.dispatchEvent(new Event("change"));
    });

    // Vista del historial de tiempos: rejilla o lista (mobile, tablet y desktop)
    const layoutItem = document.createElement("div");
    layoutItem.classList.add("config-item");
    const layoutText = document.createElement("span");
    layoutText.classList.add("config-text");
    layoutText.textContent = "Times layout";
    const layoutSeg = createSegmented(["Grid", "List"], { label: "Times layout" });
    layoutItem.append(layoutText, layoutSeg);
    sections.visual.push(layoutItem);

    configPromise.then((config) => {
        layoutSeg.value = config.solvesLayout === "list" ? "List" : "Grid";
    });
    layoutSeg.addEventListener("change", async () => {
        const solvesLayout = layoutSeg.value === "List" ? "list" : "grid";
        setSolvesLayout(solvesLayout);
        const config = await getContainer().settingsService.getConfig();
        await getContainer().settingsService.setConfig({ ...config, solvesLayout });
    });

    // Reset: vuelve al tema por defecto (Dark, sin ajustes)
    const resetItem = document.createElement("div");
    resetItem.classList.add("config-item");
    const resetText = document.createElement("span");
    resetText.classList.add("config-text");
    resetText.textContent = "Reset appearance";
    const resetBtn = document.createElement("button");
    resetBtn.type = "button";
    resetBtn.classList.add("btn", "btn--sm");
    resetBtn.textContent = "Reset";
    resetItem.append(resetText, resetBtn);

    // Estado del tema en edición. `live` aplica sin guardar (mientras se arrastra un
    // selector de color); `save` aplica y persiste.
    let theme = { preset: DEFAULT_THEME.preset, overrides: {} };
    const editorApi = {
        getOverrides: () => theme.overrides,
        getTheme: () => theme,
        onReplace: (next) => save(next),
        onLive: (vars) => {
            theme = { ...theme, overrides: { ...theme.overrides, ...vars } };
            applyTheme(theme);
        },
        onCommit: () => save(theme),
        onReset: (names) => {
            const overrides = { ...theme.overrides };
            for (const name of names) delete overrides[name];
            save({ ...theme, overrides });
        },
    };
    const colorEditor = createColorEditor(editorApi);
    const timerEditor = createTimerEditor(editorApi);
    const styleEditor = createStyleEditor(editorApi);
    const backgroundEditor = createBackgroundEditor(editorApi);
    const stickersEditor = createStickersEditor(editorApi);
    const themeFileEditor = createThemeFileEditor(editorApi);
    const gallery = createThemesGallery(editorApi);
    const editor = { refresh: () => { gallery.refresh(); colorEditor.refresh(); timerEditor.refresh(); styleEditor.refresh(); backgroundEditor.refresh(); stickersEditor.refresh(); } };
    sections.themes.push(...gallery.nodes, resetItem, ...themeFileEditor.nodes);
    sections.colors.push(...colorEditor.nodes);
    sections.style.push(...styleEditor.nodes, ...sections.visual, ...backgroundEditor.nodes);
    // Entrada de tiempos: teclado/toque, Stackmat o manual (excluyentes). Cambiar el modo es un gesto del
    // usuario, así que aquí se puede pedir el micrófono.
    const stackmat = getStackmatController();
    const INPUT_MODES = { Keyboard: "keyboard", Stackmat: "stackmat", Manual: "manual" };
    let stackmatDevice = "";
    const inputTitle = document.createElement("div");
    inputTitle.classList.add("config-section-title");
    inputTitle.textContent = "Input";
    const inputSeg = createSegmented(Object.keys(INPUT_MODES), { label: "Time input" });
    const inputRow = document.createElement("div");
    inputRow.classList.add("config-item", "config-item--stack");
    const inputText = document.createElement("span");
    inputText.classList.add("config-text");
    inputText.textContent = "How times are entered";
    inputRow.append(inputText, inputSeg);
    const stackmatPanel = createStackmatPanel({
        controller: stackmat,
        getDevice: () => stackmatDevice,
        onDeviceChange: async (deviceId) => {
            stackmatDevice = deviceId;
            const config = await getContainer().settingsService.getConfig();
            await getContainer().settingsService.setConfig({ ...config, stackmatDevice: deviceId });
            await stackmat.enable(deviceId);
            stackmatPanel.refresh();
        },
    });
    stackmatPanel.setVisible(false);
    destroyStackmatPanel = stackmatPanel.destroy;
    configPromise.then((config) => {
        stackmatDevice = config.stackmatDevice ?? "";
        const mode = config.stackmat ? "Stackmat" : config.manualInput ? "Manual" : "Keyboard";
        inputSeg.value = mode;
        stackmatPanel.setVisible(mode === "Stackmat");
        if (mode === "Stackmat") stackmatPanel.refresh();
    });
    inputSeg.addEventListener("change", async () => {
        const mode = INPUT_MODES[inputSeg.value];
        const config = await getContainer().settingsService.getConfig();
        await getContainer().settingsService.setConfig({
            ...config,
            manualInput: mode === "manual",
            stackmat: mode === "stackmat",
        });
        toggleManualUI(mode === "manual");
        if (mode === "manual") notifyManualActive();
        stackmatPanel.setVisible(mode === "stackmat");
        if (mode === "stackmat") {
            await stackmat.enable(stackmatDevice);
            stackmatPanel.refresh();
        } else {
            await stackmat.disable();
        }
        await refreshManualState();
    });
    sections.timer.push(inputTitle, inputRow, ...stackmatPanel.nodes, ...timerEditor.nodes);
    sections.stickers.push(...stickersEditor.nodes);

    const categories = [
        ["general", "General"],
        ["timer", "Timer"],
        ["themes", "Themes"],
        ["colors", "Colors"],
        ["style", "Style"],
        ["stickers", "Stickers"],
    ];
    const navButtons = categories.map(([id, label]) => {
        const btn = document.createElement("button");
        btn.type = "button";
        btn.classList.add("config-nav-item");
        btn.textContent = label;
        btn.addEventListener("click", () => showSection(id));
        nav.appendChild(btn);
        return [id, btn];
    });
    function showSection(id) {
        scroll.replaceChildren(...sections[id]);
        scroll.scrollTop = 0;
        for (const [key, btn] of navButtons) {
            if (key === id) btn.setAttribute("aria-current", "true");
            else btn.removeAttribute("aria-current");
        }
    }
    showSection("general");

    const save = async (next) => {
        theme = next;
        applyTheme(theme);
        editor.refresh();
        const config = await getContainer().settingsService.getConfig();
        await getContainer().settingsService.setConfig({ ...config, theme });
    };
    configPromise.then((config) => {
        theme = { preset: config.theme.preset, overrides: { ...config.theme.overrides } };
        editor.refresh();
    });
    resetBtn.addEventListener("click", () => {
        save({ preset: DEFAULT_THEME.preset, overrides: {} });
    });

    overlay.appendChild(card);
    contenedor.appendChild(overlay);

    overlay.addEventListener("click", (e) => {
        if (e.target === overlay) {
            destroyStackmatPanel();
            overlay.remove();
            refocusManualInput();
        }
        e.stopPropagation();
    });
    // Destructor del modal: Remueve el árbol de nodos completo para evitar fugas de memoria (Memory Leaks)
    btnClose.addEventListener("click", () => {
        destroyStackmatPanel();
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
