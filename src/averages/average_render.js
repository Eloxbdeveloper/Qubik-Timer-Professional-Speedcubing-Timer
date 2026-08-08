import { crearCardStats } from "../database/stats_render.js"
import { crearCard } from "../database/cards_render.js"
import { promedios_p, mediaSingle_p, selects } from "./average_state.js"
import { getContainer } from "../core/container.js"
import { getActiveSessionId } from "../sessions/active.js"
import {
    toEffectiveTimes,
    meanOf3,
    averageOfN,
    bestWindowAverage,
    sessionMean,
    bestSingleEffective,
    sessionTotal,
} from "../domain/stats/wca_stats.js"
import { formatTime, formatAverageTime } from "../utils/solve_format.js"

// Elemento contenedor raíz del DOM donde se inyectarán las estadísticas visuales
const promedios = document.querySelector(".promedios")

/** Tamaño de ventana por métrica de promedio. */
const MEDIA_N = { Mo3: 3, Ao5: 5, Ao12: 12, Ao25: 25, Ao50: 50, Ao100: 100 }

/** Formatea un valor de estadística (ms) a su representación visual. */
function formatStat(value) {
    if (value === null) return "--"
    if (value === "DNF") return "DNF"
    return formatAverageTime(value)
}

/** Lee los solves de la sesión activa y sus tiempos efectivos (newest-first para promedios). */
async function leerDatos() {
    const sessionId = getActiveSessionId()
    const solves = sessionId
        ? await getContainer().solveService.listForSession(sessionId)
        : []
    return { solves, times: toEffectiveTimes([...solves].reverse()) }
}

/**
 * Valor del promedio actual (racha más reciente).
 * "--" solo cuando faltan solves; si hay suficientes pero el resultado es
 * DNF (demasiados DNFs en la ventana), se muestra el literal "DNF".
 */
function valorActual(key, times) {
    const n = MEDIA_N[key]
    if (times.length < n) return null
    const value = n === 3 ? meanOf3(times) : averageOfN(times, n)
    return value === null ? "DNF" : value
}

/**
 * Valor del mejor promedio histórico (mejor ventana móvil).
 * "--" solo cuando faltan solves; si ninguna ventana fue válida, el mejor
 * promedio es "DNF".
 */
function valorMejor(key, times) {
    const n = MEDIA_N[key]
    if (times.length < n) return null
    const best = bestWindowAverage(times, n)
    return best ? best.value : "DNF"
}

/**
 * Genera de forma dinámica la interfaz gráfica de promedios (Single, Media y selectores Mo3/AoN).
 * Lee las preferencias de visualización (Current/Best) desde settingsService.
 */
export const crearPromedios = async () => {
    const prefs = await getContainer().settingsService.getAveragePrefs()
    const { solves, times } = await leerDatos()

    // Bloque estructural para los encabezados globales (Single y Media general)
    const dates = document.createElement("div");
    dates.classList.add("dates");

    // Construcción y almacenamiento referencial del nodo de Mejor Tiempo Individual (Single PB)
    const h2Single = document.createElement("h2");
    const single = bestSingleEffective(solves);
    h2Single.textContent = "Single: " + (single ? formatTime(single.effectiveMs) : "--");

    mediaSingle_p[0] = h2Single // Se respalda en el estado global para actualizaciones reactivas sin re-renderizar todo

    // Construcción y almacenamiento referencial del nodo de Media de Sesión (Media acumulada)
    const h2Media = document.createElement("h2");
    h2Media.textContent = "Session Mean: " + formatStat(sessionMean(times));

    dates.appendChild(h2Single);
    dates.appendChild(h2Media);

    mediaSingle_p[1] = h2Media // Respaldo del nodo Media en el objeto de estados

    // Contenedor principal de la rejilla de promedios específicos (Mo3 hasta Ao100)
    const boxPromedios = document.createElement("div");
    boxPromedios.classList.add("box_promedios");

    // Arreglo maestro de iteración para mapear los formatos de estadísticas admitidos
    let medias = ["Mo3", "Ao5", "Ao12", "Ao25", "Ao50", "Ao100"]

    for (const i of medias) {

        // Contenedor individual de la tarjeta del promedio actual
        let prom1 = document.createElement("div");
        prom1.classList.add("promedios_ao5");

        // Lista desplegable para alternar la vista entre el promedio actual (Current) o histórico (Best)
        let sel1 = document.createElement("select");
        sel1.classList.add("select_promedio")

        let opt1a = document.createElement("option");
        opt1a.value = "Current";
        opt1a.textContent = `${i} Current`;

        let opt1b = document.createElement("option");
        opt1b.value = "Best";
        opt1b.textContent = `${i} Best`;

        sel1.appendChild(opt1a);
        sel1.appendChild(opt1b);

        selects[i] = sel1 // Registro global del nodo select para lecturas dinámicas externas

        // Elemento textual donde se pintará el resultado del tiempo calculado
        let p1 = document.createElement("p");
        p1.classList.add("time_promedio", "valido");

        prom1.appendChild(sel1);
        prom1.appendChild(p1);

        promedios_p[i] = p1 // Registro del nodo del párrafo para mutaciones rápidas desde promedios_front()

        // Preferencia persistida del usuario para esta métrica ("current" | "best")
        const modo = prefs[i] ?? "current"

        // Cálculo inicial según la preferencia de vista
        let num = modo === "best" ? valorMejor(i, times) : valorActual(i, times)
        p1.textContent = formatStat(num);

        boxPromedios.appendChild(prom1);

        // PERSISTENCIA EN INTERFAZ Y EVENTOS:
        // Sincroniza visualmente la opción seleccionada del 'select' con el estado guardado
        sel1.value = modo === "best" ? "Best" : "Current";

        // Manejador de cambio: Actualiza el estado en settings, refresca la vista
        sel1.addEventListener("change", async () => {
            const nuevo = sel1.value === "Best" ? "best" : "current";
            await getContainer().settingsService.setAveragePrefs({ [i]: nuevo });
            await promedios_front(); // Refresco reactivo e inmediato de todos los textos del front
        });

        // Subfunción interactiva: Dispara una tarjeta emergente (Modal/Card) con el desglose de estadísticas
        async function card() {

            // Solo abre si el promedio posee datos procesables (se descartan solo los vacíos)
            if (p1.textContent != "--") {

                const modoActual = sel1.value === "Best" ? false : true
                crearCardStats(i, modoActual) // Renderiza la ventana de detalle estadístico
            }
        }

        p1.addEventListener("click", card) // Ejecuta el modal al hacer clic sobre el número del promedio
    }

    // --- Tarjeta de resumen global (Total acumulado de la sesión activa) ---
    const totalCard = document.createElement("div");
    totalCard.classList.add("promedios_ao5", "total_card");

    const totalLabel = document.createElement("p");
    totalLabel.classList.add("total_label");
    totalLabel.textContent = "Total";

    const totalValue = document.createElement("p");
    totalValue.classList.add("time_promedio");
    const totalMs = sessionTotal(solves);
    totalValue.textContent = totalMs === null ? "--" : formatTime(totalMs);

    totalCard.appendChild(totalLabel);
    totalCard.appendChild(totalValue);

    promedios_p["Total"] = totalValue // Registro del nodo para mutaciones rápidas desde promedios_front()
    boxPromedios.appendChild(totalCard);

    // Listener para la Media de Sesión: Levanta el modal con el reporte completo de la sesión al hacer clic
    h2Media.addEventListener("click", async function () {
        if (sessionMean(times) !== null) {
            crearCardStats("Media", true)
        }
    })

    // Listener para el Single Individual: Al hacer clic, busca el objeto exacto de la resolución
    // y pinta una tarjeta con los detalles particulares (tiempo, scramble específico, penalización, etc.)
    async function single_obj() {
        const best = bestSingleEffective(solves)
        if (best) await crearCard(best.solve, false)
    }

    h2Single.addEventListener("click", single_obj)

    // Inyección final de los componentes ensamblados en el contenedor padre del DOM
    promedios.appendChild(dates);
    promedios.appendChild(boxPromedios);
}

/**
 * Función de actualización rápida (Hot-Update).
 * Vuelve a calcular y renderizar los textos de los promedios en la pantalla sin tener que reconstruir los nodos HTML.
 * Es invocada tras finalizar un solve o al alternar los selectores de tipo de vista.
 */
export const promedios_front = async () => {

    const { solves, times } = await leerDatos()

    // Recalcula los indicadores de cabecera generales
    const single = bestSingleEffective(solves)
    if (mediaSingle_p[0]) mediaSingle_p[0].textContent = "Single: " + (single ? formatTime(single.effectiveMs) : "--")
    if (mediaSingle_p[1]) mediaSingle_p[1].textContent = "Session Mean: " + formatStat(sessionMean(times))

    // Bucle de actualización reactiva por cada promedio configurado en la pantalla
    for (const key in MEDIA_N) {

        let valor

        // Evaluación dinámica del estado actual del combobox (select) de cada métrica
        if (selects[key] && selects[key].value === "Best") {
            valor = valorMejor(key, times)
        } else {
            valor = valorActual(key, times)
        }

        // Actualización directa del texto del nodo correspondiente guardado en promedios_p
        promedios_p[key].textContent = formatStat(valor)
    }

    // Tarjeta de resumen global: recalcula el total acumulado de la sesión activa
    const totalMs = sessionTotal(solves)
    promedios_p["Total"].textContent = totalMs === null ? "--" : formatTime(totalMs)
}
