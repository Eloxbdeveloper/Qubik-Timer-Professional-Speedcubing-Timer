import { contenedor } from "./DB_render.js";
import { crearCard } from "./cards_render.js";
import { getCombo } from "../sessions/sessions.js";
import { comboLabel } from "../sessions/combo.js";
import { getSessionStatsCache } from "../averages/session_stats_cache.js";
import {
    meanOf3,
    averageOfN,
    sessionMean,
} from "../domain/stats/wca_stats.js";
import {
    formatTime,
    formatAverageTime,
    formatSolveDate,
} from "../utils/solve_format.js";
import { PENALTY } from "../domain/constants.js";

/** Tamaño de ventana por métrica de promedio. */
const MEDIA_N = { Mo3: 3, Ao5: 5, Ao12: 12, Ao25: 25, Ao50: 50, Ao100: 100 };

/** Filas iniciales y bloque para el modal "Media". */
const MEDIA_MODAL_WINDOW = 200;
const MEDIA_MODAL_CHUNK = 200;

/** Formatea un valor de estadística (ms) a su representación visual. */
function formatStat(value) {
    if (value === null) return "--";
    if (value === "DNF") return "DNF";
    return formatAverageTime(value);
}

/**
 * Renderiza un bloque de filas de solves dentro del modal de estadísticas.
 * @param {HTMLElement} listStats
 * @param {import("../domain/entities/solve.js").Solve[]} newestFirst
 * @param {(number|null)[]} times
 * @param {number} startIndex índice en newest-first donde empieza el bloque
 * @param {number} count cuántas filas renderizar
 * @param {HTMLElement | null} beforeNode nodo antes del cual insertar (null = al final)
 */
function renderModalRows(listStats, newestFirst, times, startIndex, count, beforeNode = null) {
    const fragment = document.createDocumentFragment();
    for (let i = 0; i < count; i++) {
        const solveIndex = startIndex + i;
        if (solveIndex >= newestFirst.length) break;
        const solve = newestFirst[solveIndex];

        const solveStats = document.createElement("div");
        solveStats.classList.add("solve_stats");

        const textList = document.createElement("div");
        textList.classList.add("text_list");

        const indexStats = document.createElement("span");
        indexStats.classList.add("index_stats");

        // Índice visual 1-based (1 = más antiguo).
        const realIndex = times.length - solveIndex;
        indexStats.textContent = realIndex + ". ";

        const timeStats = document.createElement("span");
        timeStats.classList.add("time_stats");

        textList.append(indexStats, timeStats);

        const btnView = document.createElement("button");
        btnView.classList.add("btn", "btn--sm");
        btnView.textContent = "View Solve";

        solveStats.append(textList, btnView);
        fragment.appendChild(solveStats);

        if (solve.isDnf) {
            timeStats.textContent = "DNF";
            timeStats.style.color = "var(--danger)";
        } else if (solve.penalty.value === PENALTY.PLUS_TWO) {
            timeStats.textContent = formatTime(solve.effectiveTimeMs);
            timeStats.style.color = "var(--state-hold)";
        } else {
            timeStats.textContent = formatTime(solve.effectiveTimeMs);
            timeStats.style.color = "var(--success)";
        }

        btnView.addEventListener("click", async () => {
            await crearCard(solve, false);
        });
    }

    if (beforeNode) {
        listStats.insertBefore(fragment, beforeNode);
    } else {
        listStats.appendChild(fragment);
    }
}

/**
 * Calcula el segmento de solves y el valor de la estadística solicitada.
 * Devuelve solves en orden newest-first con su índice de inicio dentro de `newestFirst`.
 */
function calcularSegmento(stats, actual, newestFirst, times) {
    if (stats === "Media") {
        return {
            value: sessionMean(times),
            solves: newestFirst,
            startIndex: 0,
        };
    }

    const n = MEDIA_N[stats];
    if (!n) return { value: null, solves: [], startIndex: 0 };

    if (actual === true) {
        let value = n === 3 ? meanOf3(times) : averageOfN(times, n);
        if (value === null && times.length >= n) value = "DNF";
        return { value, solves: newestFirst.slice(0, n), startIndex: 0 };
    }

    const statsData = getSessionStatsCache().getStats();
    const best = statsData.bestWindows[n];
    if (!best) {
        if (times.length >= n) {
            return {
                value: "DNF",
                solves: newestFirst.slice(0, n),
                startIndex: 0,
            };
        }
        return { value: null, solves: [], startIndex: 0 };
    }
    return {
        value: best.value,
        solves: newestFirst.slice(best.startIndex, best.startIndex + n),
        startIndex: best.startIndex,
    };
}

/*
  crearCardStats(stats, actual)
  Genera dinámicamente un componente modal (overlay) que detalla los tiempos
  e índices que componen un promedio específico (Mo3, Ao5, Ao12, etc.),
  diferenciando de forma lógica entre el promedio actual ("Current") y el mejor histórico ("Best").
*/
export async function crearCardStats(stats, actual) {
    const cache = getSessionStatsCache();
    const newestFirst = cache.solvesNewestFirst;
    const times = cache.times;

    // Contenedor principal de fondo oscuro (modal/overlay) para bloquear la vista trasera
    const overlayCard = document.createElement("div");
    overlayCard.classList.add("overlay_card");

    // Contenedor físico de la tarjeta de estadísticas
    const card = document.createElement("div");
    card.classList.add("card_stats");
    overlayCard.appendChild(card);

    // Botón de cierre de la ventana modal
    const btnClose = document.createElement("button");
    btnClose.classList.add("btn", "btn--ghost", "btn--icon", "btn-close");
    btnClose.textContent = "×";
    btnClose.setAttribute("aria-label", "Close");
    card.appendChild(btnClose);

    // Bloque de texto principal que describe el tipo de estadística
    const textCard = document.createElement("div");
    textCard.classList.add("text_card");

    // Etiqueta para discernir el estado temporal del promedio (Actual vs Mejor)
    const actualStats = document.createElement("span");
    actualStats.classList.add("actual_stats");

    if (actual == true) {
        actualStats.textContent = "Current ";
    } else if (actual == false) {
        actualStats.textContent = "Best ";
    }

    // Contenedor para el nombre descriptivo del promedio (ej. "Average Of 5:")
    const avgText = document.createElement("span");
    avgText.classList.add("avgtext_card");

    // Contenedor para el valor numérico final del cálculo del promedio
    const avgStats = document.createElement("span");
    avgStats.classList.add("avg_stats");

    textCard.append(actualStats, avgText, avgStats);
    card.appendChild(textCard);

    // Etiqueta de texto encargada de renderizar la fecha del solve de referencia
    const dateStats = document.createElement("span");
    dateStats.classList.add("date_stats");
    card.appendChild(dateStats);

    // Botón informativo del tipo de cubo/evento seleccionado
    const btnCube = document.createElement("span");
    btnCube.classList.add("chip", "typecube_stats");
    const { event: eventoCubo, modality: modalidadCubo } = getCombo();
    btnCube.textContent = comboLabel(eventoCubo, modalidadCubo);
    card.appendChild(btnCube);

    // Lista contenedora donde se inyectará secuencialmente cada solve implicado
    const listStats = document.createElement("div");
    listStats.classList.add("list_stats");

    // Resuelve la estadística solicitada sobre los datos de la sesión activa
    const {
        value,
        solves: segmento,
        startIndex,
    } = calcularSegmento(stats, actual, newestFirst, times);

    avgStats.textContent = formatStat(value);

    // Asigna la fecha de referencia (el solve más reciente del segmento)
    if (segmento.length > 0) {
        dateStats.textContent = formatSolveDate(
            newestFirst[startIndex].createdAt,
        );
    }

    if (stats === "Media") {
        // Media de sesión: ventana con "Ver más" para no renderizar miles de filas.
        let rendered = 0;
        const loadMore = document.createElement("button");
        loadMore.classList.add("btn", "btn--sm", "media-load-more");
        loadMore.type = "button";

        const updateLoadMore = () => {
            const remaining = newestFirst.length - rendered;
            if (remaining <= 0) {
                loadMore.remove();
                return;
            }
            loadMore.textContent = `Ver más (${remaining} restantes)`;
        };

        loadMore.addEventListener("click", () => {
            const next = Math.min(MEDIA_MODAL_CHUNK, newestFirst.length - rendered);
            renderModalRows(listStats, newestFirst, times, rendered, next, loadMore);
            rendered += next;
            updateLoadMore();
        });

        const initial = Math.min(MEDIA_MODAL_WINDOW, newestFirst.length);
        renderModalRows(listStats, newestFirst, times, 0, initial);
        rendered = initial;

        if (newestFirst.length > initial) {
            updateLoadMore();
            listStats.appendChild(loadMore);
        }
    } else {
        // AoN / Mo3: renderiza el segmento completo (siempre pequeño).
        renderModalRows(listStats, newestFirst, times, startIndex, segmento.length);
    }

    // --- Enrutador de Categorías: Asigna el nombre descriptivo de la estadística ---
    if (stats == "Media") {
        avgText.textContent = "Mean: ";
    } else if (stats == "Mo3") {
        avgText.textContent = "Mean of 3: ";
    } else if (stats == "Ao5") {
        avgText.textContent = "Average of 5: ";
    } else if (stats == "Ao12") {
        avgText.textContent = "Average of 12: ";
    } else if (stats == "Ao25") {
        avgText.textContent = "Average of 25: ";
    } else if (stats == "Ao50") {
        avgText.textContent = "Average of 50: ";
    } else if (stats == "Ao100") {
        avgText.textContent = "Average of 100: ";
    }

    // Adjunta e inyecta la lista estructurada al contenedor principal y lo acopla al DOM
    card.appendChild(listStats);
    contenedor.appendChild(overlayCard);

    // Evento para remover el nodo completo del DOM al cerrar la modal
    btnClose.addEventListener("click", () => overlayCard.remove());

    // Cierre al hacer click fuera de la tarjeta (sobre el fondo del overlay)
    // stopPropagation evita que el clic cierre capas inferiores (.fila_front.open, .promedios.expanded)
    overlayCard.addEventListener("click", (e) => {
        if (e.target === overlayCard) overlayCard.remove();
        e.stopPropagation();
    });
}
