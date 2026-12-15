import { crearCardStats } from "../database/stats_render.js";
import { crearCard } from "../database/cards_render.js";
import {
    promedios_p,
    mediaSingle_p,
    selects,
    currentAverageTab,
    setCurrentAverageTab,
    promediosTabBtns,
} from "./average_state.js";
import { getContainer } from "../core/container.js";
import { getSessionStatsCache } from "./session_stats_cache.js";
import {
    meanOf3,
    averageOfN,
    sessionMean,
    bestSingleEffective,
} from "../domain/stats/wca_stats.js";
import { formatTime, formatAverageTime } from "../utils/solve_format.js";

// Elemento contenedor raíz del DOM donde se inyectarán las estadísticas visuales
const promedios = document.querySelector(".promedios");

/** Tamaño de ventana por métrica de promedio. */
const MEDIA_N = { Mo3: 3, Ao5: 5, Ao12: 12, Ao25: 25, Ao50: 50, Ao100: 100 };

/** Formatea un valor de estadística (ms) a su representación visual. */
function formatStat(value) {
    if (value === null) return "--";
    if (value === "DNF") return "DNF";
    return formatAverageTime(value);
}

/** Lee solves y tiempos efectivos desde el caché de sesión (newest-first). */
function leerDatos() {
    const cache = getSessionStatsCache();
    return { solves: cache.solvesNewestFirst, times: cache.times };
}

/**
 * Valor del promedio actual (racha más reciente).
 * "--" solo cuando faltan solves; si hay suficientes pero el resultado es
 * DNF (demasiados DNFs en la ventana), se muestra el literal "DNF".
 */
function valorActual(key, times) {
    const n = MEDIA_N[key];
    if (times.length < n) return null;
    const value = n === 3 ? meanOf3(times) : averageOfN(times, n);
    return value === null ? "DNF" : value;
}

/**
 * Valor del mejor promedio histórico (mejor ventana móvil).
 * "--" solo cuando faltan solves; si ninguna ventana fue válida, el mejor
 * promedio es "DNF".
 */
function valorMejor(key, bestWindows, totalCount) {
    const n = MEDIA_N[key];
    const best = bestWindows[n];
    if (!best) {
        return totalCount >= n ? "DNF" : null;
    }
    return best.value;
}

/**
 * Genera de forma dinámica la interfaz gráfica de promedios (Single, Media, pestañas Current/Best y tarjetas Mo3/AoN).
 * Lee las preferencias de visualización (Current/Best) desde settingsService.
 */
export const crearPromedios = async () => {
    const prefs = await getContainer().settingsService.getAveragePrefs();
    const { solves, times } = leerDatos();
    const stats = getSessionStatsCache().getStats();

    // Determinar la pestaña inicial ("best" si alguna métrica guardada era "best", o "current" por defecto)
    const initialMode = Object.values(prefs).includes("best") ? "best" : "current";
    setCurrentAverageTab(initialMode);

    // Bloque estructural para los encabezados globales (Single y Media general)
    const dates = document.createElement("div");
    dates.classList.add("dates");

    // Construcción y almacenamiento referencial del nodo de Mejor Tiempo Individual (Single PB)
    const h2Single = document.createElement("h2");
    const single = stats.bestSingle;
    h2Single.textContent =
        "Single: " + (single ? formatTime(single.effectiveMs) : "--");

    mediaSingle_p[0] = h2Single; // Se respalda en el estado global para actualizaciones reactivas sin re-renderizar todo

    // Construcción y almacenamiento referencial del nodo de Media de Sesión (Media acumulada)
    const h2Media = document.createElement("h2");
    h2Media.textContent = "Mean: " + formatStat(stats.sessionMean);

    dates.appendChild(h2Single);
    dates.appendChild(h2Media);

    mediaSingle_p[1] = h2Media; // Respaldo del nodo Media en el objeto de estados

    // Contenedor de pestañas globales (Current vs Best)
    const tabsContainer = document.createElement("nav");
    tabsContainer.classList.add("promedios_tabs", "seg");
    tabsContainer.setAttribute("role", "tablist");

    const btnTabCurrent = document.createElement("button");
    btnTabCurrent.classList.add("promedios_tab", "seg__item");
    btnTabCurrent.setAttribute("role", "tab");
    btnTabCurrent.setAttribute("data-tab", "current");
    btnTabCurrent.textContent = "Current";

    const btnTabBest = document.createElement("button");
    btnTabBest.classList.add("promedios_tab", "seg__item");
    btnTabBest.setAttribute("role", "tab");
    btnTabBest.setAttribute("data-tab", "best");
    btnTabBest.textContent = "Best";

    if (initialMode === "best") {
        btnTabBest.classList.add("active");
        btnTabBest.setAttribute("aria-selected", "true");
        btnTabCurrent.setAttribute("aria-selected", "false");
    } else {
        btnTabCurrent.classList.add("active");
        btnTabCurrent.setAttribute("aria-selected", "true");
        btnTabBest.setAttribute("aria-selected", "false");
    }

    promediosTabBtns.current = btnTabCurrent;
    promediosTabBtns.best = btnTabBest;

    async function switchTab(tab) {
        if (currentAverageTab === tab) return;
        setCurrentAverageTab(tab);

        btnTabCurrent.classList.toggle("active", tab === "current");
        btnTabCurrent.setAttribute("aria-selected", tab === "current" ? "true" : "false");
        btnTabBest.classList.toggle("active", tab === "best");
        btnTabBest.setAttribute("aria-selected", tab === "best" ? "true" : "false");

        // Sincronizar todos los select stubs para mantener compatibilidad con tests o consumidores legacy
        for (const key of Object.keys(MEDIA_N)) {
            if (selects[key]) {
                selects[key].value = tab === "best" ? "Best" : "Current";
            }
        }

        // Persistir la preferencia global en todas las métricas
        const updatedPrefs = {};
        for (const key of Object.keys(MEDIA_N)) {
            updatedPrefs[key] = tab;
        }
        await getContainer().settingsService.setAveragePrefs(updatedPrefs);

        await promedios_front();
    }

    btnTabCurrent.addEventListener("click", () => switchTab("current"));
    btnTabBest.addEventListener("click", () => switchTab("best"));

    tabsContainer.appendChild(btnTabCurrent);
    tabsContainer.appendChild(btnTabBest);

    // Contenedor principal de la rejilla de promedios específicos (Mo3 hasta Ao100)
    const boxPromedios = document.createElement("div");
    boxPromedios.classList.add("box_promedios");

    // Arreglo maestro de iteración para mapear los formatos de estadísticas admitidos
    let medias = ["Mo3", "Ao5", "Ao12", "Ao25", "Ao50", "Ao100"];

    for (const i of medias) {
        // Contenedor individual de la tarjeta del promedio actual
        let prom1 = document.createElement("div");
        prom1.classList.add("promedios_ao5");

        // Etiqueta tipográfica limpia del promedio
        let label1 = document.createElement("span");
        label1.classList.add("label_promedio");
        label1.textContent = i;

        // Stub de select en memoria para preservar compatibilidad con lecturas externas y tests existentes
        let stubSelect = document.createElement("select");
        stubSelect.classList.add("select_promedio", "hidden_select");
        stubSelect.style.display = "none";
        let opt1a = document.createElement("option");
        opt1a.value = "Current";
        let opt1b = document.createElement("option");
        opt1b.value = "Best";
        stubSelect.appendChild(opt1a);
        stubSelect.appendChild(opt1b);
        stubSelect.value = initialMode === "best" ? "Best" : "Current";
        selects[i] = stubSelect;

        // Elemento textual donde se pintará el resultado del tiempo calculado
        let p1 = document.createElement("p");
        p1.classList.add("time_promedio", "valido");

        prom1.appendChild(label1);
        prom1.appendChild(stubSelect);
        prom1.appendChild(p1);

        promedios_p[i] = p1; // Registro del nodo del párrafo para mutaciones rápidas desde promedios_front()

        // Cálculo inicial según la pestaña activa
        let num =
            initialMode === "best" ? valorMejor(i, stats.bestWindows, stats.count) : valorActual(i, times);
        p1.textContent = formatStat(num);

        boxPromedios.appendChild(prom1);

        // Subfunción interactiva: Dispara una tarjeta emergente (Modal/Card) con el desglose de estadísticas
        async function card() {
            // Solo abre si el promedio posee datos procesables (se descartan solo los vacíos)
            if (p1.textContent != "--") {
                const modoActual = currentAverageTab === "current";
                crearCardStats(i, modoActual); // Renderiza la ventana de detalle estadístico
            }
        }

        prom1.addEventListener("click", card); // Ejecuta el modal al hacer clic en cualquier parte de la tarjeta
    }

    // Listener para la Media de Sesión: Levanta el modal con el reporte completo de la sesión al hacer clic
    h2Media.addEventListener("click", async function () {
        const { times: freshTimes } = leerDatos();
        if (sessionMean(freshTimes) !== null) {
            crearCardStats("Media", true);
        }
    });

    // Listener para el Single Individual: Al hacer clic, busca el objeto exacto de la resolución
    // y pinta una tarjeta con los detalles particulares (tiempo, scramble específico, penalización, etc.)
    async function single_obj() {
        const { solves: freshSolves } = leerDatos();
        const best = bestSingleEffective(freshSolves);
        if (best) await crearCard(best.solve, false);
    }

    h2Single.addEventListener("click", single_obj);

    // Inyección final de los componentes ensamblados en el contenedor padre del DOM
    promedios.appendChild(dates);
    promedios.appendChild(tabsContainer);
    promedios.appendChild(boxPromedios);
};

/**
 * Sincroniza las pestañas de promedio con la configuración persistida y
 * refresca la visualización. Centraliza la lógica de resincronización
 * tras un import de settings para evitar desincronización UI ↔ estado.
 */
export async function refreshAveragePrefsUI() {
    const prefs = await getContainer().settingsService.getAveragePrefs();
    // Determina el modo general de la pestaña: si la mayoría o alguna es best
    const mode = Object.values(prefs).includes("best") ? "best" : "current";
    setCurrentAverageTab(mode);

    if (promediosTabBtns.current && promediosTabBtns.best) {
        promediosTabBtns.current.classList.toggle("active", mode === "current");
        promediosTabBtns.current.setAttribute("aria-selected", mode === "current" ? "true" : "false");
        promediosTabBtns.best.classList.toggle("active", mode === "best");
        promediosTabBtns.best.setAttribute("aria-selected", mode === "best" ? "true" : "false");
    }

    for (const key of Object.keys(MEDIA_N)) {
        if (selects[key]) {
            const m = prefs[key] ?? mode;
            selects[key].value = m === "best" ? "Best" : "Current";
        }
    }
    await promedios_front(prefs);
}

/**
 * Función de actualización rápida (Hot-Update).
 * Vuelve a calcular y renderizar los textos de los promedios en la pantalla sin tener que reconstruir los nodos HTML.
 * Es invocada tras finalizar un solve o al alternar las pestañas Current/Best.
 * @param {object} [explicitPrefs] Preferencias explícitas opcionales por clave.
 */
export const promedios_front = async (explicitPrefs = null) => {
    const { times } = leerDatos();
    const stats = getSessionStatsCache().getStats();

    // Recalcula los indicadores de cabecera generales
    const single = stats.bestSingle;
    if (mediaSingle_p[0])
        mediaSingle_p[0].textContent =
            "Single: " + (single ? formatTime(single.effectiveMs) : "--");
    if (mediaSingle_p[1])
        mediaSingle_p[1].textContent =
            "Mean: " + formatStat(stats.sessionMean);

    const isBestTab = currentAverageTab === "best";

    // Bucle de actualización reactiva por cada promedio configurado en la pantalla
    for (const key in MEDIA_N) {
        let valor;

        // Si se pasaron explicitPrefs con modos mixtos, respetamos la preferencia específica
        const isKeyBest = explicitPrefs && explicitPrefs[key] !== undefined
            ? explicitPrefs[key] === "best"
            : isBestTab;

        if (isKeyBest) {
            valor = valorMejor(key, stats.bestWindows, stats.count);
        } else {
            valor = valorActual(key, times);
        }

        // Sincronizar select stubs si existen (solo sobreescribe si no hubo explicitPrefs)
        if (selects[key] && !explicitPrefs) {
            selects[key].value = isBestTab ? "Best" : "Current";
        }

        // Actualización directa del texto del nodo correspondiente guardado en promedios_p
        if (promedios_p[key]) {
            promedios_p[key].textContent = formatStat(valor);
        }
    }
};

