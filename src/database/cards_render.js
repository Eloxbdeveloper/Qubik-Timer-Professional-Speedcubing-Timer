import { getCombo } from "../sessions/sessions.js";
import { comboLabel } from "../sessions/combo.js";
import {
    getScrambleConfig,
    PENALTY,
    PLUS_TWO_MS,
} from "../domain/constants.js";
import { contenedor, removeSolveRow, repaintSolveRow } from "./DB_render.js";
import { getSessionStatsCache } from "../averages/session_stats_cache.js";
import { promedios_front } from "../averages/average_render.js";
import { getContainer } from "../core/container.js";
import { formatTime, formatSolveDate } from "../utils/solve_format.js";
import { mostrarModalConfirmacion } from "./confirm_modal.js";

/*
  crearCard(solve, modificable)
  Construye de forma dinámica en el DOM la tarjeta modal interactiva (overlay)
  con los detalles de un solve específico (tiempo, scramble, penalizaciones, render del cubo).
  Las mutaciones (borrar / +2 / DNF) operan sobre el container por solve.id.
*/

/**
 * Resuelve la preferencia de visualización (2D/3D) desde la configuración global.
 * @returns {Promise<string>} "2D" | "3D"
 */
async function obtenerVisualizacion() {
    const config = await getContainer().settingsService.getConfig();
    return config.visualization ?? "2D";
}

export const crearCard = async (solve, modificable = true) => {
    // Contenedor principal de fondo oscuro (modal/overlay)
    const overlayCard = document.createElement("div");
    overlayCard.classList.add("overlay_card");

    // Contenedor físico de la tarjeta
    const card = document.createElement("div");
    card.classList.add("card");
    overlayCard.appendChild(card);

    // Fila superior para botones de control rápido (Cerrar, Borrar, Copiar)
    const btnsTop = document.createElement("div");
    btnsTop.classList.add("btns_card_top");

    // Botón para copiar la combinación del scramble al portapapeles
    const btnCopy = document.createElement("button");
    btnCopy.classList.add("btn_card_start");
    btnCopy.textContent = "Copy Scramble";

    // Botón para cerrar la modal de la tarjeta
    const btnClose = document.createElement("button");
    btnClose.classList.add("btn_card_start", "close_card");
    btnClose.textContent = "x";
    btnClose.style.padding = "20px 0px";

    btnsTop.append(btnCopy);
    card.appendChild(btnsTop);

    // Sección central que agrupa la información principal y el tiempo del solve
    const optionsCard = document.createElement("div");
    optionsCard.classList.add("options_card");

    const timeCard = document.createElement("span");
    timeCard.classList.add("time_card");

    optionsCard.appendChild(timeCard);

    // Fila inferior para etiquetas y botones de penalizaciones directas
    const btnsBottom = document.createElement("div");
    btnsBottom.classList.add("btn_card_bottom");

    // Etiqueta indicadora del tipo de cubo (ej. "3x3")
    const btn3x3 = document.createElement("button");
    btn3x3.classList.add("btn_card_end", "masdos");
    btn3x3.textContent = comboLabel(solve.event, solve.modality);

    btnsBottom.append(btn3x3);

    // Declaramos el select fuera del bloque `if` para que esté disponible al configurar el twisty-player
    const select_visualitation_card = document.createElement("select");
    select_visualitation_card.classList.add(
        "btn_card_start",
        "select_visualitation_card",
    );

    const select_option_2D = document.createElement("option");
    const select_option_3D = document.createElement("option");
    select_option_2D.classList.add("option_select");
    select_option_3D.classList.add("option_select");
    select_option_2D.value = "2D";
    select_option_2D.textContent = "2D";
    select_option_3D.value = "3D";
    select_option_3D.textContent = "3D";

    select_visualitation_card.append(select_option_2D, select_option_3D);

    // Recupera la preferencia de visualización de la configuración global (default "2D")
    const preferenciaGlobal = await obtenerVisualizacion();
    select_visualitation_card.value = preferenciaGlobal;

    // Penalización vigente de la tarjeta (se conmuta en memoria antes de persistir)
    let penaltyActual = solve.penalty.value;

    const btnMas2 = document.createElement("button");
    btnMas2.classList.add("btn_card_end", "masdos");
    btnMas2.textContent = "+2";

    const btnDNF = document.createElement("button");
    btnDNF.classList.add("btn_card_end", "dnf");
    btnDNF.textContent = "DNF";

    const btnDelete = document.createElement("button");
    btnDelete.classList.add("btn_card_start", "delete");
    btnDelete.textContent = "Delete";

    // Pintado reactivo del tiempo y de los botones de penalización según el estado vigente
    const pintarCard = () => {
        if (penaltyActual === PENALTY.DNF) {
            timeCard.textContent = "DNF";
            btnDNF.style.backgroundColor = "red";
            btnMas2.style.backgroundColor = "rgba(255, 255, 255, 0.05)";
        } else if (penaltyActual === PENALTY.PLUS_TWO) {
            timeCard.textContent = formatTime(solve.timeMs + PLUS_TWO_MS) + "+";
            btnMas2.style.backgroundColor = "orange";
            btnDNF.style.backgroundColor = "rgba(255, 255, 255, 0.05)";
        } else {
            timeCard.textContent = formatTime(solve.timeMs);
            btnMas2.style.backgroundColor = "rgba(255, 255, 255, 0.05)";
            btnDNF.style.backgroundColor = "rgba(255, 255, 255, 0.05)";
        }
    };
    pintarCard();

    // Si la tarjeta permite modificaciones (por defecto sí), se inyectan opciones de edición y borrado
    if (modificable != false) {
        btnClose.style.padding = "20px";

        btnsTop.append(btnDelete);
        btnsBottom.append(btnMas2, btnDNF, select_visualitation_card);

        // Evento para eliminar definitivamente el solve de la interfaz y de la base de datos
        btnDelete.addEventListener("click", (e) => {
            e.stopPropagation();
            mostrarModalConfirmacion({
                titulo: "Delete time?",
                detalle: timeCard.textContent,
                onConfirm: async () => {
                    const cardOverlay = e.target.closest(".overlay_card");
                    if (cardOverlay) cardOverlay.remove();
                    const cache = getSessionStatsCache();
                    const wasLastSolve =
                        cache.solvesNewestFirst[0]?.id === solve.id;
                    await getContainer().solveService.deleteSolve(solve.id);
                    cache.remove(solve.id);
                    removeSolveRow(solve.id);
                    await promedios_front();
                    if (wasLastSolve) {
                        const crono = document.querySelector(".time");
                        const btnDel = document.querySelector(
                            ".btn-delete-current",
                        );
                        const btnPlus2 =
                            document.querySelector(".btn-penalty-plus2");
                        const btnDnf =
                            document.querySelector(".btn-penalty-dnf");
                        if (crono && crono.textContent !== "0.00") {
                            crono.textContent = "0.00";
                            crono.style.color = "#f5f5f5";
                            if (btnDel) btnDel.disabled = true;
                            if (btnPlus2) {
                                btnPlus2.disabled = true;
                                btnPlus2.classList.remove("active-plus2");
                            }
                            if (btnDnf) {
                                btnDnf.disabled = true;
                                btnDnf.classList.remove("active-dnf");
                            }
                        }
                    }
                },
            });
        });

        // Evento para conmutar el estado de DNF (Did Not Finish) en el container
        btnDNF.addEventListener("click", async () => {
            penaltyActual =
                penaltyActual === PENALTY.DNF ? PENALTY.NONE : PENALTY.DNF;
            await getContainer().solveService.updatePenalty(
                solve.id,
                penaltyActual,
            );
            const updated = getSessionStatsCache().updatePenalty(
                solve.id,
                penaltyActual,
            );
            if (updated) solve = updated;
            pintarCard();
            repaintSolveRow(solve.id);
            await promedios_front();
        });

        // Evento para conmutar la penalización de +2 segundos en el container
        btnMas2.addEventListener("click", async () => {
            penaltyActual =
                penaltyActual === PENALTY.PLUS_TWO
                    ? PENALTY.NONE
                    : PENALTY.PLUS_TWO;
            await getContainer().solveService.updatePenalty(
                solve.id,
                penaltyActual,
            );
            const updated = getSessionStatsCache().updatePenalty(
                solve.id,
                penaltyActual,
            );
            if (updated) solve = updated;
            pintarCard();
            repaintSolveRow(solve.id);
            await promedios_front();
        });
    } else {
        // Si no es modificable, agregamos el select directamente a btnsBottom para que se vea igual
        btnsBottom.append(select_visualitation_card);
    }

    btnsTop.append(btnClose);
    optionsCard.appendChild(btnsBottom);

    // Agrega la fecha de realización del solve a la tarjeta
    const dateCard = document.createElement("span");
    dateCard.classList.add("date_card");
    dateCard.textContent = formatSolveDate(solve.createdAt);
    optionsCard.appendChild(dateCard);

    card.appendChild(optionsCard);

    // Sección para la representación visual y textual del estado del cubo
    const scrambleCard = document.createElement("div");
    scrambleCard.classList.add("scramble_card");

    const cuboCard = document.createElement("div");
    cuboCard.classList.add("cubo_card");

    const mini_cubo = document.createElement("div");
    mini_cubo.classList.add("mini_cubo");

    const twistyplayer = document.createElement("twisty-player");
    twistyplayer.classList.add("cube_image");

    // Configuración del puzzle a partir del combo activo [evento, modalidad]
    const { event, modality } = getCombo();
    const config = getScrambleConfig(event, modality);
    let puzzleId = "3x3x3";
    if (config) {
        puzzleId = config.puzzleId;
    }

    // Los scrambles de cubos grandes son mucho mas largos: se marca la
    // tarjeta para reducir el font-size de la combinacion
    if (["5x5x5", "6x6x6", "7x7x7", "megaminx"].includes(puzzleId)) {
        card.classList.add("big-cube");
    }

    twistyplayer.setAttribute("puzzle", puzzleId);
    // Aplica la preferencia global recuperada directamente al reproductor de esta carta
    twistyplayer.setAttribute("visualization", preferenciaGlobal);
    twistyplayer.setAttribute("alg", solve.scramble);
    twistyplayer.setAttribute("background", "none");
    twistyplayer.setAttribute("control-panel", "none");
    twistyplayer.setAttribute("hint-facelets", "none");

    // Evento para actualizar la preferencia global en la configuración y sincronizar
    // el selector principal (cubo) junto con las cartas abiertas
    select_visualitation_card.addEventListener("change", async (e) => {
        const nuevoValor = e.target.value; // "2D" o "3D"
        // Persiste la preferencia en la configuración global
        const config = await getContainer().settingsService.getConfig();
        await getContainer().settingsService.setConfig({
            ...config,
            visualization: nuevoValor,
        });

        // Sincroniza el cubo principal y los visualizadores de las cartas abiertas actualmente
        const cubePrincipal = document.querySelector(".cubo .cube_image");
        if (cubePrincipal) cubePrincipal.visualization = nuevoValor;

        // Sincroniza los selectores y visualizadores de las cartas abiertas actualmente
        document
            .querySelectorAll(".select_visualitation_card")
            .forEach((sel) => {
                sel.value = nuevoValor;
            });
        document
            .querySelectorAll(".overlay_card twisty-player")
            .forEach((tp) => {
                tp.visualization = nuevoValor;
            });
    });

    mini_cubo.appendChild(twistyplayer);
    cuboCard.appendChild(mini_cubo);

    // Texto plano que muestra la secuencia de movimientos (scramble)
    const pCombination = document.createElement("p");
    pCombination.classList.add("combination_card");
    pCombination.textContent = solve.scramble;

    cuboCard.appendChild(pCombination);
    scrambleCard.appendChild(cuboCard);
    card.appendChild(scrambleCard);

    // Inserta la modal completamente estructurada en el contenedor principal del DOM
    contenedor.appendChild(overlayCard);

    // Evento de cierre manual al pulsar el botón 'x'
    btnClose.addEventListener("click", (e) => {
        e.target.closest(".overlay_card").remove();
    });

    // Cierre al hacer click fuera de la tarjeta (sobre el fondo del overlay)
    // stopPropagation evita que el clic cierre capas inferiores (.fila_front.open, .promedios.expanded)
    overlayCard.addEventListener("click", (e) => {
        if (e.target === overlayCard) overlayCard.remove();
        e.stopPropagation();
    });

    // Evento para copiar el texto del scramble y disparar una animación de confirmación temporal
    btnCopy.addEventListener("click", () => {
        navigator.clipboard.writeText(solve.scramble);
        btnCopy.classList.add("animacion-copiado");

        setTimeout(() => {
            btnCopy.classList.remove("animacion-copiado");
        }, 800);
    });
};
