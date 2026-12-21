import { getContainer } from "../core/container.js";
import { getActiveSessionId } from "../sessions/active.js";
import { PENALTY, PLUS_TWO_MS } from "../domain/constants.js";
import { formatTime, formatAverageTime } from "../utils/solve_format.js";
import { crearCard } from "./cards_render.js";
import { promedios_front } from "../averages/average_render.js";
import { getSessionStatsCache } from "../averages/session_stats_cache.js";

/*
  Referencias principales del DOM:
  - archivador: contenedor lateral o sección donde se listan de forma secuencial los solves.
  - contenedor: wrapper general de la aplicación donde se inyectan overlays de tipo modal (cards).
*/
export const archivador = document.querySelector(".archivador");
export const contenedor = document.querySelector(".contenedor");

/** Contenedor padre de datos (.contenedor_data). */
const contenedorData = document.querySelector(".contenedor_data");

/** Filas visibles inicialmente y tamaño de cada bloque de "Ver más". */
const WINDOW_SIZE = 200;
const CHUNK_SIZE = 200;

/** Cuántas filas hay actualmente en el DOM (incluidas las cargadas con "Ver más"). */
let renderedCount = 0;

/** Botón "Ver más" (se recrea según el estado). */
let loadMoreButton = null;

/** @type {Map<string, () => void>} pintores por solve.id para actualizar filas sin re-renderizar. */
const rowPainters = new Map();

/** Estado de ordenamiento: "default" (newest-first) | "best" (mejor a peor). */
let sortOrder = "default";

/** Término de búsqueda activo (número principal). */
let searchQuery = "";

// Elementos UI de la barra de herramientas y pie de resumen
let solvesToolbar = null;
let solvesFooter = null;
let footerCountEl = null;
let footerMeanEl = null;
let searchInput = null;
let sortToggleBtn = null;

/**
 * Inicializa la barra superior de herramientas (ordenamiento y búsqueda)
 * y el pie de resumen estadístico dentro de .contenedor_data.
 */
function initToolbarAndFooter() {
    if (!contenedorData || solvesToolbar) return;

    // --- Toolbar ---
    solvesToolbar = document.createElement("div");
    solvesToolbar.classList.add("solves_toolbar");

    // Botón para alternar ordenamiento (Normal / Mejor a Peor)
    sortToggleBtn = document.createElement("button");
    sortToggleBtn.type = "button";
    sortToggleBtn.classList.add("btn", "btn--sm", "solves_tool_btn", "btn_sort");
    sortToggleBtn.title = "Sort: Most Recent First";
    sortToggleBtn.setAttribute(
        "aria-label",
        "Sort solves by Most Recent or Best to Worst",
    );
    sortToggleBtn.innerHTML = `
        <svg class="icon_sort" viewBox="0 -960 960 960" fill="currentColor" width="16" height="16">
            <path d="M120-240v-80h240v80H120Zm0-200v-80h480v80H120Zm0-200v-80h720v80H120Z"/>
        </svg>
        <span class="sort_label">Most Recent</span>
    `;

    sortToggleBtn.addEventListener("click", (e) => {
        // updateSortButtonUI reemplaza el contenido del botón: sin esto el clic llega
        // al handler global con un target ya desconectado y cierra la hoja inferior.
        e.stopPropagation();
        sortOrder = sortOrder === "default" ? "best" : "default";
        updateSortButtonUI();
        renderInitialWindow();
    });

    // Contenedor de búsqueda con icono de lupa
    const searchWrapper = document.createElement("div");
    searchWrapper.classList.add("solves_search_wrapper");

    const searchIcon = document.createElement("span");
    searchIcon.classList.add("search_icon");
    searchIcon.innerHTML = `
        <svg viewBox="0 -960 960 960" fill="currentColor" width="14" height="14">
            <path d="M784-120 532-372q-30 24-69 38t-83 14q-109 0-184.5-75.5T120-580q0-109 75.5-184.5T380-840q109 0 184.5 75.5T640-580q0 44-14 83t-38 69l252 252-56 56ZM380-400q75 0 127.5-52.5T560-580q0-75-52.5-127.5T380-760q-75 0-127.5 52.5T200-580q0 75 52.5 127.5T380-400Z"/>
        </svg>
    `;

    searchInput = document.createElement("input");
    searchInput.type = "text";
    searchInput.classList.add("solves_search_input");
    searchInput.placeholder = "Search (e.g., 8.23, 1:05)";
    searchInput.setAttribute("aria-label", "Search solves by main number");

    searchInput.addEventListener("input", (e) => {
        searchQuery = e.target.value.trim();
        renderInitialWindow();
    });

    searchWrapper.appendChild(searchIcon);
    searchWrapper.appendChild(searchInput);

    solvesToolbar.appendChild(sortToggleBtn);
    solvesToolbar.appendChild(searchWrapper);

    // Insertar toolbar antes del archivador
    contenedorData.insertBefore(solvesToolbar, archivador);

    // --- Footer ---
    solvesFooter = document.createElement("div");
    solvesFooter.classList.add("solves_footer");

    footerCountEl = document.createElement("span");
    footerCountEl.classList.add("solves_footer_count");
    footerCountEl.textContent = "Solves / Total: 0/0";

    footerMeanEl = document.createElement("span");
    footerMeanEl.classList.add("solves_footer_mean");
    footerMeanEl.textContent = "Mean: --";

    solvesFooter.appendChild(footerCountEl);
    solvesFooter.appendChild(footerMeanEl);

    // Insertar footer después del archivador
    contenedorData.appendChild(solvesFooter);
}

/** Actualiza visualmente el botón de ordenamiento */
function updateSortButtonUI() {
    if (!sortToggleBtn) return;
    if (sortOrder === "best") {
        sortToggleBtn.classList.add("active");
        sortToggleBtn.title = "Sort: Best to Worst";
        sortToggleBtn.innerHTML = `
<svg class="icon_sort" viewBox="0 0 512 512" fill="currentColor" width="16" height="16">
    <path fill-rule="evenodd" d="M399 294 L370 293 L347 300 L335 308 L326 317 L317 330 L312 343 L310 352 L310 376 L312 385 L321 404 L336 420 L352 429 L370 433 L385 433 L400 430 L413 424 L419 419 L420 420 L416 436 L408 452 L403 459 L388 472 L374 477 L361 478 L351 477 L332 471 L322 502 L337 508 L354 511 L381 510 L396 506 L416 496 L430 484 L443 467 L450 454 L458 432 L462 411 L463 382 L460 360 L454 342 L445 326 L434 313 L421 303 Z M363 331 L375 326 L391 327 L404 334 L412 342 L420 355 L424 372 L423 382 L420 388 L413 395 L397 402 L380 402 L366 397 L356 388 L350 377 L348 360 L350 349 L354 341 Z M372 0 L318 52 L342 76 L360 59 L367 49 L369 49 L369 186 L321 187 L321 218 L454 218 L454 187 L407 186 L407 0 Z M119 0 L114 3 L112 8 L112 401 L56 402 L50 405 L48 413 L51 418 L141 508 L146 511 L151 511 L247 416 L248 407 L241 402 L185 401 L184 5 L182 2 L178 0 Z"/>
</svg>
            <span class="sort_label">Best to Worst</span>
        `;
    } else {
        sortToggleBtn.classList.remove("active");
        sortToggleBtn.title = "Sort: Most Recent First";
        sortToggleBtn.innerHTML = `
            <svg class="icon_sort" viewBox="0 -960 960 960" fill="currentColor" width="16" height="16">
                <path d="M120-240v-80h240v80H120Zm0-200v-80h480v80H120Zm0-200v-80h720v80H120Z"/>
            </svg>
            <span class="sort_label">Most Recent</span>
        `;
    }
}

/**
 * Actualiza los contadores del footer:
 * Solves / Total: válidos / total
 * Mean: media de la sesión
 */
export function updateSolvesFooter() {
    if (!footerCountEl || !footerMeanEl) return;
    const cache = getSessionStatsCache();
    const total = cache.count;
    const times = cache.times;
    const validCount = times.filter((t) => t !== null).length;

    footerCountEl.textContent = `Solves / Total: ${validCount}/${total}`;

    const stats = cache.getStats();
    if (stats.sessionMean === null || total === 0) {
        footerMeanEl.textContent = "Mean: --";
    } else if (stats.sessionMean === "DNF") {
        footerMeanEl.textContent = "Mean: DNF";
    } else {
        footerMeanEl.textContent = `Mean: ${formatAverageTime(stats.sessionMean)}`;
    }
}

/**
 * Obtiene y procesa los solves de la sesión aplicando el ordenamiento y el filtro de búsqueda activos.
 * @returns {Array<{ solve: import("../domain/entities/solve.js").Solve }>}
 */
function getProcessedSolves() {
    const cache = getSessionStatsCache();
    const rawSolves = cache.solvesNewestFirst; // newest-first

    let list = rawSolves.map((solve) => ({ solve }));

    // Filtrar por número principal si hay búsqueda
    if (searchQuery) {
        list = list.filter(({ solve }) => {
            const timeMs = solve.effectiveTimeMs;
            if (timeMs === null) {
                // DNF coincide si se busca "dnf"
                return searchQuery.toLowerCase() === "dnf";
            }
            const formatted = formatTime(timeMs); // ej: "8.23", "1:05.67", "0.89"
            // Coincidencia: el tiempo principal (segundos) o comienzo del número coincide
            // Ej: "8" coincide con "8.23", "8.12", "8.57", "08.23"
            const parts = formatted.split(".");
            const mainNumber = parts[0]; // "8", "1:05", "0"
            const normalizedSearch = searchQuery.replace(/^0+/, "") || "0";
            const normalizedMain = mainNumber.replace(/^0+/, "") || "0";
            return (
                normalizedMain === normalizedSearch ||
                formatted.startsWith(searchQuery)
            );
        });
    }

    // Ordenar si se seleccionó "best"
    if (sortOrder === "best") {
        list.sort((a, b) => {
            const timeA = a.solve.effectiveTimeMs;
            const timeB = b.solve.effectiveTimeMs;
            // DNFs al final
            if (timeA === null && timeB === null) return 0;
            if (timeA === null) return 1;
            if (timeB === null) return -1;
            return timeA - timeB;
        });
    }

    return list;
}

/*
  createRow(idx, solve)
  Crea los nodos HTML de una fila del historial y devuelve el elemento raíz.
  Registra un pintor para actualizar la fila tras cambios de penalización.
*/
function createRow(solve) {
    if (archivador) archivador.classList.remove("vacio");

    // Cada solve es una celda del grid: el botón principal abre el modal del tiempo
    // (+2, DNF y borrado también viven ahí). En desktop, al pasar el mouse aparecen
    // atajos de +2 y DNF; son hermanos del botón principal, no hijos (no se anidan botones).
    const data = document.createElement("DIV");
    const open = document.createElement("BUTTON");
    const time = document.createElement("SPAN");
    const actions = document.createElement("DIV");

    data.classList.add("data");
    data.dataset.solveId = solve.id;
    open.type = "button";
    open.classList.add("data__open");
    time.classList.add("tiempo");
    actions.classList.add("data__actions");

    open.append(time);
    data.append(open, actions);

    let currentSolve = solve;

    const quickButtons = [
        [PENALTY.PLUS_TWO, "+2"],
        [PENALTY.DNF, "DNF"],
    ].map(([penalty, label]) => {
        const btn = document.createElement("BUTTON");
        btn.type = "button";
        btn.classList.add("data__act");
        btn.textContent = label;
        btn.addEventListener("click", async () => {
            const next =
                currentSolve.penalty.value === penalty ? PENALTY.NONE : penalty;
            await getContainer().solveService.updatePenalty(currentSolve.id, next);
            getSessionStatsCache().updatePenalty(currentSolve.id, next);
            // En orden "best" un cambio de penalización reordena la lista.
            if (sortOrder === "best") renderInitialWindow();
            else repaintSolveRow(currentSolve.id);
            await promedios_front();
        });
        actions.append(btn);
        return [penalty, btn];
    });

    const pintar = () => {
        const fresh = getSessionStatsCache().getById(currentSolve.id);
        if (fresh) {
            currentSolve = fresh;
        }
        paintSolveTime(time, currentSolve);
        for (const [penalty, btn] of quickButtons) {
            const on = currentSolve.penalty.value === penalty;
            btn.classList.toggle("is-on", on);
            btn.setAttribute("aria-pressed", String(on));
        }
        applyHighlights();
        updateSolvesFooter();
    };
    pintar();

    rowPainters.set(currentSolve.id, pintar);

    open.addEventListener("click", async () => {
        const fresh =
            getSessionStatsCache().getById(currentSolve.id) ?? currentSolve;
        await crearCard(fresh, true);
    });

    return data;
}

/*
  paintSolveTime(el, solve)
  Escribe el tiempo efectivo de un solve y lo tiñe según su penalización
  (DNF en rojo, +2 en ámbar con sufijo "+", sin penalización en el color base).
*/
function paintSolveTime(el, solve) {
    const penalty = solve.penalty.value;
    el.classList.toggle("tiempo--dnf", penalty === PENALTY.DNF);
    el.classList.toggle("tiempo--plus2", penalty === PENALTY.PLUS_TWO);
    if (penalty === PENALTY.DNF) {
        el.textContent = "DNF";
    } else if (penalty === PENALTY.PLUS_TWO) {
        el.textContent = formatTime(solve.timeMs + PLUS_TWO_MS) + "+";
    } else {
        el.textContent = formatTime(solve.timeMs);
    }
}

/*
  setSolvesLayout(layout)
  Cambia la vista del historial entre "grid" (rejilla de celdas) y "list" (una fila por tiempo).
  El estilo vive en CSS, vía [data-layout] del archivador.
*/
export function setSolvesLayout(layout) {
    if (archivador) archivador.dataset.layout = layout === "list" ? "list" : "grid";
}

/*
  applyHighlights()
  Marca en el grid el mejor single de la sesión (verde, siempre) y, en orden
  "Best to Worst", el top 3 de la sesión en oro, plata y bronce.
*/
function applyHighlights() {
    if (!archivador) return;
    const cache = getSessionStatsCache();
    const bestId = cache.getStats().bestSingle?.solve.id;
    const podium =
        sortOrder === "best"
            ? cache.solvesNewestFirst
                  .filter((s) => s.effectiveTimeMs !== null)
                  .sort((a, b) => a.effectiveTimeMs - b.effectiveTimeMs)
                  .slice(0, 3)
                  .map((s) => s.id)
            : [];
    for (const el of archivador.querySelectorAll(".data")) {
        const id = el.dataset.solveId;
        el.classList.toggle("data--best", id === bestId);
        const rank = podium.indexOf(id) + 1; // 1 oro, 2 plata, 3 bronce; 0 = fuera del podio
        if (rank) el.dataset.rank = rank;
        else delete el.dataset.rank;
    }
}

/*
  createLoadMoreButton()
  Crea el botón "Ver más" que carga bloques de solves más antiguos.
*/
function createLoadMoreButton() {
    const button = document.createElement("button");
    button.classList.add("archivador-load-more");
    button.type = "button";
    button.textContent = "Ver más";
    button.addEventListener("click", () => {
        renderOlderChunk();
    });
    return button;
}

/*
  updateLoadMoreButton()
  Muestra u oculta el botón "Ver más" según cuántas filas queden por renderizar.
*/
function updateLoadMoreButton(totalItems = null) {
    const itemsCount =
        totalItems !== null ? totalItems : getProcessedSolves().length;
    const remaining = itemsCount - renderedCount;

    if (remaining <= 0) {
        if (loadMoreButton && loadMoreButton.parentNode) {
            loadMoreButton.remove();
        }
        loadMoreButton = null;
        return;
    }

    if (!loadMoreButton) {
        loadMoreButton = createLoadMoreButton();
        archivador.appendChild(loadMoreButton);
    }

    loadMoreButton.textContent = `Ver más (${remaining} restantes)`;
}

/*
  renderRows(items)
  Renderiza un bloque de items contiguos `{ solve }`.
*/
function renderRows(items) {
    const fragment = document.createDocumentFragment();
    for (let i = 0; i < items.length; i++) {
        const row = createRow(items[i].solve);
        fragment.appendChild(row);
    }
    archivador.appendChild(fragment);
    renderedCount += items.length;
    applyHighlights();
}

/*
  renderInitialWindow()
  Renderiza las WINDOW_SIZE filas iniciales aplicando ordenamiento y filtro.
*/
function renderInitialWindow() {
    if (!archivador) return;
    archivador.innerHTML = "";
    archivador.dataset.sort = sortOrder; // el CSS distingue el orden (p. ej. atajos del primer tiempo)
    rowPainters.clear();
    renderedCount = 0;
    loadMoreButton = null;

    initToolbarAndFooter();

    const processed = getProcessedSolves();
    if (processed.length === 0) {
        verificarEstadoVacio();
        updateSolvesFooter();
        return;
    }

    const chunk = processed.slice(0, WINDOW_SIZE);
    renderRows(chunk);
    updateLoadMoreButton(processed.length);
    verificarEstadoVacio();
    updateSolvesFooter();
}

/*
  renderOlderChunk()
  Carga y renderiza el siguiente bloque de solves según el orden y filtro activos.
*/
function renderOlderChunk() {
    if (!archivador) return;
    const processed = getProcessedSolves();
    const chunk = processed.slice(renderedCount, renderedCount + CHUNK_SIZE);
    if (chunk.length === 0) return;

    renderRows(chunk);
    updateLoadMoreButton(processed.length);
}

/*
  verificarEstadoVacio()
  Realiza una inspección táctica del DOM dentro de la barra lateral de historial; si no encuentra
  ninguna fila renderizada con la clase ".data", conmuta estilos CSS para desplegar un mensaje de estado vacío.
*/
export const verificarEstadoVacio = () => {
    const tieneElementos = archivador.querySelector(".data");
    if (!tieneElementos) {
        archivador.classList.add("vacio");
    } else {
        archivador.classList.remove("vacio");
    }
};

/*
  refreshSolveList()
  Recarga el caché desde la base de datos y renderiza la ventana inicial.
  Punto de entrada para cambios que requieren sincronización completa
  (cambio de sesión, importación, borrado desde modal, etc.).
*/
export async function refreshSolveList() {
    const sessionId = getActiveSessionId();
    const container = getContainer();
    const solves = sessionId
        ? await container.solveService.listForSession(sessionId)
        : [];

    getSessionStatsCache().load(solves);
    renderInitialWindow();
    await promedios_front();
}

/*
  appendNewSolve(solve)
  Añade una única fila al inicio del archivador tras guardar un solve.
  Asume que el solve ya está persistido y en el caché.
*/
export function appendNewSolve(solve) {
    if (!archivador) return;

    // Si hay ordenamiento no por defecto o hay búsqueda, re-renderizamos la ventana inicial
    if (sortOrder !== "default" || searchQuery) {
        renderInitialWindow();
        return;
    }

    const cache = getSessionStatsCache();
    const row = createRow(solve);
    archivador.prepend(row);
    renderedCount++;

    archivador.scrollTop = 0;
    applyHighlights();
    updateLoadMoreButton();
    verificarEstadoVacio();
    updateSolvesFooter();
}

/*
  removeSolveRow(id)
  Elimina la fila del DOM y renumerá. Usado para borrados directos.
*/
export function removeSolveRow(id) {
    if (!archivador) return;

    if (sortOrder !== "default" || searchQuery) {
        renderInitialWindow();
        return;
    }

    const row = archivador.querySelector(`.data[data-solve-id="${id}"]`);
    if (row) {
        row.remove();
        renderedCount--;
        rowPainters.delete(id);
        applyHighlights();
        updateLoadMoreButton();
        verificarEstadoVacio();
        updateSolvesFooter();
    }
}

/*
  repaintSolveRow(id)
  Fuerza el repintado de una fila existente (útil cuando se edita desde el modal).
*/
export function repaintSolveRow(id) {
    const painter = rowPainters.get(id);
    if (painter) {
        painter();
    } else if (archivador) {
        const row = archivador.querySelector(`.data[data-solve-id="${id}"]`);
        const solve = getSessionStatsCache().getById(id);
        const timeEl = row?.querySelector(".tiempo");
        if (solve && timeEl) paintSolveTime(timeEl, solve);
    }
    updateSolvesFooter();
}

// Inicializar la estructura
initToolbarAndFooter();
verificarEstadoVacio();
updateSolvesFooter();
