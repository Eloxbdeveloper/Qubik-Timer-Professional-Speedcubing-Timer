import { getContainer } from "../core/container.js";
import { getActiveSessionId } from "../sessions/active.js";
import { PENALTY, PLUS_TWO_MS } from "../domain/constants.js";
import { formatTime } from "../utils/solve_format.js";
import { crearCard } from "./cards_render.js";
import { promedios_front } from "../averages/average_render.js";
import {
  getSessionStatsCache,
} from "../averages/session_stats_cache.js";

/*
  Referencias principales del DOM:
  - archivador: contenedor lateral o sección donde se listan de forma secuencial los solves.
  - contenedor: wrapper general de la aplicación donde se inyectan overlays de tipo modal (cards).
*/
export const archivador = document.querySelector(".archivador")
export const contenedor = document.querySelector(".contenedor")

/** Filas visibles inicialmente y tamaño de cada bloque de "Ver más". */
const WINDOW_SIZE = 200;
const CHUNK_SIZE = 200;

/** Cuántas filas hay actualmente en el DOM (incluidas las cargadas con "Ver más"). */
let renderedCount = 0;

/** Botón "Ver más" (se recrea según el estado). */
let loadMoreButton = null;

/** @type {Map<string, () => void>} pintores por solve.id para actualizar filas sin re-renderizar. */
const rowPainters = new Map();

/*
  createRow(idx, solve)
  Crea los nodos HTML de una fila del historial y devuelve el elemento raíz.
  Registra un pintor para actualizar la fila tras cambios de penalización.
*/
function createRow(globalIdx, solve) {
    if (archivador) archivador.classList.remove("vacio");

    const data = document.createElement("DIV")
    const record = document.createElement("DIV")
    const indice = document.createElement("SPAN")
    const time = document.createElement("SPAN")
    const btns = document.createElement("DIV")
    const btn1 = document.createElement("BUTTON") // +2
    const btn2 = document.createElement("BUTTON") // DNF
    const btn3 = document.createElement("BUTTON") // Delete

    data.classList.add("data")
    data.dataset.solveId = solve.id
    record.classList.add("record")
    indice.classList.add("indice")
    time.classList.add("tiempo")
    btns.classList.add("btns")

    btn1.classList.add("mini_btn", "masdos")
    btn2.classList.add("mini_btn", "dnf")
    btn3.classList.add("mini_btn", "delete")

    btns.appendChild(btn1)
    btns.appendChild(btn2)
    btns.appendChild(btn3)

    record.appendChild(indice)
    record.appendChild(time)

    data.appendChild(record)
    data.appendChild(btns)

    btn1.textContent = "+2"
    btn2.textContent = "DNF"
    btn3.textContent = "X"

    indice.textContent = globalIdx + ".  "

    let currentSolve = solve;

    const pintar = () => {
        const fresh = getSessionStatsCache().getById(currentSolve.id);
        if (fresh) {
            currentSolve = fresh;
        }
        const penaltyActual = currentSolve.penalty.value;
        if (penaltyActual === PENALTY.DNF) {
            time.textContent = "DNF"
            time.style.color = "red"
            btn2.style.color = "red"
            btn1.style.color = ""
        } else if (penaltyActual === PENALTY.PLUS_TWO) {
            time.textContent = formatTime(currentSolve.timeMs + PLUS_TWO_MS)
            time.style.color = "orange"
            btn1.style.color = "orange"
            btn2.style.color = ""
        } else {
            time.textContent = formatTime(currentSolve.timeMs)
            time.style.color = ""
            btn1.style.color = ""
            btn2.style.color = ""
        }
    }
    pintar()

    rowPainters.set(currentSolve.id, pintar)

    btn3.addEventListener("click", async () => {
        await getContainer().solveService.deleteSolve(currentSolve.id)
        await refreshSolveList()
    })

    btn2.addEventListener("click", async () => {
        const fresh = getSessionStatsCache().getById(currentSolve.id) ?? currentSolve;
        const nextPenalty = fresh.penalty.value === PENALTY.DNF ? PENALTY.NONE : PENALTY.DNF;
        await getContainer().solveService.updatePenalty(currentSolve.id, nextPenalty)
        const updated = getSessionStatsCache().updatePenalty(currentSolve.id, nextPenalty)
        if (updated) currentSolve = updated
        pintar()
        await promedios_front()
    })

    btn1.addEventListener("click", async () => {
        const fresh = getSessionStatsCache().getById(currentSolve.id) ?? currentSolve;
        const nextPenalty = fresh.penalty.value === PENALTY.PLUS_TWO ? PENALTY.NONE : PENALTY.PLUS_TWO;
        await getContainer().solveService.updatePenalty(currentSolve.id, nextPenalty)
        const updated = getSessionStatsCache().updatePenalty(currentSolve.id, nextPenalty)
        if (updated) currentSolve = updated
        pintar()
        await promedios_front()
    })

    time.addEventListener("click", async () => {
        const fresh = getSessionStatsCache().getById(currentSolve.id) ?? currentSolve;
        await crearCard(fresh, true)
    })

    return data
}

/*
  createLoadMoreButton()
  Crea el botón "Ver más" que carga bloques de solves más antiguos.
*/
function createLoadMoreButton() {
    const button = document.createElement("button")
    button.classList.add("archivador-load-more")
    button.type = "button"
    button.textContent = "Ver más"
    button.addEventListener("click", () => {
        renderOlderChunk()
    })
    return button
}

/*
  updateLoadMoreButton()
  Muestra u oculta el botón "Ver más" según cuántas filas queden por renderizar.
*/
function updateLoadMoreButton() {
    const cache = getSessionStatsCache()
    const remaining = cache.count - renderedCount

    if (remaining <= 0) {
        if (loadMoreButton && loadMoreButton.parentNode) {
            loadMoreButton.remove()
        }
        loadMoreButton = null
        return
    }

    if (!loadMoreButton) {
        loadMoreButton = createLoadMoreButton()
        archivador.appendChild(loadMoreButton)
    }

    loadMoreButton.textContent = `Ver más (${remaining} más antiguos)`
}

/*
  renumberVisibleRows()
  Actualiza el índice numérico de todas las filas visibles tras añadir/borrar.
*/
function renumberVisibleRows() {
    const cache = getSessionStatsCache()
    const rows = archivador.querySelectorAll(".data")
    rows.forEach((row, position) => {
        const globalIdx = cache.count - position
        const indice = row.querySelector(".indice")
        if (indice) indice.textContent = globalIdx + ".  "
    })
}

/*
  renderRows(solves, startGlobalIdx)
  Renderiza un bloque de solves contiguos en orden newest-first.
  startGlobalIdx es el índice global de la primera fila del bloque.
*/
function renderRows(solves, startGlobalIdx) {
    const fragment = document.createDocumentFragment()
    for (let i = 0; i < solves.length; i++) {
        const row = createRow(startGlobalIdx - i, solves[i])
        fragment.appendChild(row)
    }
    archivador.appendChild(fragment)
    renderedCount += solves.length
}

/*
  renderInitialWindow()
  Renderiza las WINDOW_SIZE filas más recientes. Usado en arranque/cambio de sesión.
*/
function renderInitialWindow() {
    if (!archivador) return
    archivador.innerHTML = ""
    rowPainters.clear()
    renderedCount = 0
    loadMoreButton = null

    const cache = getSessionStatsCache()
    if (cache.isEmpty()) {
        verificarEstadoVacio()
        return
    }

    const solves = cache.sliceNewest(0, WINDOW_SIZE)
    renderRows(solves, cache.count)
    updateLoadMoreButton()
    verificarEstadoVacio()
}

/*
  renderOlderChunk()
  Carga y renderiza el siguiente bloque de solves antiguos.
*/
function renderOlderChunk() {
    if (!archivador) return
    const cache = getSessionStatsCache()
    const solves = cache.sliceNewest(renderedCount, CHUNK_SIZE)
    if (solves.length === 0) return

    const startGlobalIdx = cache.count - renderedCount
    renderRows(solves, startGlobalIdx)
    updateLoadMoreButton()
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
    if (!archivador) return
    const cache = getSessionStatsCache()

    const row = createRow(cache.count, solve)
    archivador.prepend(row)
    renderedCount++

    archivador.scrollTop = 0
    renumberVisibleRows()
    updateLoadMoreButton()
    verificarEstadoVacio()
}

/*
  removeSolveRow(id)
  Elimina la fila del DOM y renumerá. Usado para borrados directos.
*/
export function removeSolveRow(id) {
    if (!archivador) return
    const row = archivador.querySelector(`.data[data-solve-id="${id}"]`)
    if (row) {
        row.remove()
        renderedCount--
        rowPainters.delete(id)
        renumberVisibleRows()
        updateLoadMoreButton()
        verificarEstadoVacio()
    }
}

/*
  repaintSolveRow(id)
  Fuerza el repintado de una fila existente (útil cuando se edita desde el modal).
*/
export function repaintSolveRow(id) {
    const painter = rowPainters.get(id)
    if (painter) {
        painter()
    } else if (archivador) {
        const row = archivador.querySelector(`.data[data-solve-id="${id}"]`)
        if (row) {
            const solve = getSessionStatsCache().getById(id)
            if (solve) {
                const timeEl = row.querySelector(".tiempo")
                const btn1 = row.querySelector(".masdos")
                const btn2 = row.querySelector(".dnf")
                if (timeEl) {
                    const penalty = solve.penalty.value
                    if (penalty === PENALTY.DNF) {
                        timeEl.textContent = "DNF"
                        timeEl.style.color = "red"
                        if (btn2) btn2.style.color = "red"
                        if (btn1) btn1.style.color = ""
                    } else if (penalty === PENALTY.PLUS_TWO) {
                        timeEl.textContent = formatTime(solve.timeMs + PLUS_TWO_MS)
                        timeEl.style.color = "orange"
                        if (btn1) btn1.style.color = "orange"
                        if (btn2) btn2.style.color = ""
                    } else {
                        timeEl.textContent = formatTime(solve.timeMs)
                        timeEl.style.color = ""
                        if (btn1) btn1.style.color = ""
                        if (btn2) btn2.style.color = ""
                    }
                }
            }
        }
    }
}

// Ejecución analítica de seguridad inicial para determinar si hay que renderizar el placeholder vacío en el arranque
verificarEstadoVacio()
