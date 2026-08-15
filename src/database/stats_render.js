import { contenedor } from "./DB_render.js";
import { crearCard } from "./cards_render.js";
import { getCombo } from "../sessions/sessions.js";
import { comboLabel } from "../sessions/combo.js";
import { getContainer } from "../core/container.js";
import { getActiveSessionId } from "../sessions/active.js";
import {
    toEffectiveTimes,
    meanOf3,
    averageOfN,
    bestWindowAverage,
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

/** Formatea un valor de estadística (ms) a su representación visual. */
function formatStat(value) {
    if (value === null) return "--";
    if (value === "DNF") return "DNF";
    return formatAverageTime(value);
}

/**
 * Calcula el segmento de solves y el valor de la estadística solicitada.
 * Devuelve solves en orden newest-first con su índice de inicio dentro de `newestFirst`.
 */
function calcularSegmento(stats, actual, newestFirst, times) {
    if (stats === "Media") {
        return {
            value: sessionMean(times),
            solves: newestFirst.slice(),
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

    const best = bestWindowAverage(times, n);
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
    const sessionId = getActiveSessionId();
    const solves = sessionId
        ? await getContainer().solveService.listForSession(sessionId)
        : [];
    const newestFirst = [...solves].reverse();
    const times = toEffectiveTimes(newestFirst);

    // Contenedor principal de fondo oscuro (modal/overlay) para bloquear la vista trasera
    const overlayCard = document.createElement("div");
    overlayCard.classList.add("overlay_card");

    // Contenedor físico de la tarjeta de estadísticas
    const card = document.createElement("div");
    card.classList.add("card_stats");
    overlayCard.appendChild(card);

    // Botón de cierre de la ventana modal
    const btnClose = document.createElement("button");
    btnClose.classList.add("close_stats");
    btnClose.textContent = "x";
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
    const btnCube = document.createElement("button");
    btnCube.classList.add("btn_card_end", "typecube_stats");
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

    // Renderizado secuencial de cada solve implicado en el promedio
    for (let i = 0; i < segmento.length; i++) {
        const solve = segmento[i];

        const solveStats = document.createElement("div");
        solveStats.classList.add("solve_stats");

        const textList = document.createElement("div");
        textList.classList.add("text_list");

        const indexStats = document.createElement("span");
        indexStats.classList.add("index_stats");

        // Calcula el índice visual inequívoco del solve (1 = el más antiguo de la sesión;
        // el solve más reciente obtiene el número mayor).
        const realIndex = times.length - (startIndex + i);
        indexStats.textContent = realIndex + ". ";

        const timeStats = document.createElement("span");
        timeStats.classList.add("time_stats");

        textList.append(indexStats, timeStats);

        // Botón interactivo para examinar los detalles específicos de este solve (scramble, cubo en 2D, etc.)
        const btnView = document.createElement("button");
        btnView.classList.add("btn_card_end");
        btnView.textContent = "View Solve";

        solveStats.append(textList, btnView);
        listStats.appendChild(solveStats);

        // Asigna estilos cromáticos y textos basados en las penalizaciones de cada solve interno
        if (solve.isDnf) {
            timeStats.textContent = "DNF";
            timeStats.style.color = "red";
        } else if (solve.penalty.value === PENALTY.PLUS_TWO) {
            timeStats.textContent = formatTime(solve.effectiveTimeMs);
            timeStats.style.color = "orange";
        } else {
            timeStats.textContent = formatTime(solve.effectiveTimeMs);
            timeStats.style.color = "#00b85c";
        }

        // Dispara el visualizador de tarjetas generales al pulsar en ver solve (marcado como no modificable)
        btnView.addEventListener("click", async () => {
            await crearCard(solve, false);
        });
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
