import { getContainer } from "../core/container.js";
import { getActiveSessionId } from "../sessions/active.js";
import { PENALTY, PLUS_TWO_MS } from "../domain/constants.js";
import { formatTime } from "../utils/solve_format.js";
import { crearCard } from "./cards_render.js";
import { promedios_front } from "../averages/average_render.js";

/*
  Referencias principales del DOM:
  - archivador: contenedor lateral o sección donde se listan de forma secuencial los solves.
  - contenedor: wrapper general de la aplicación donde se inyectan overlays de tipo modal (cards).
*/
export const archivador = document.querySelector(".archivador")
export const contenedor = document.querySelector(".contenedor")

/*
  dataDiv(idx, solve)
  Crea de forma dinámica los nodos HTML del DOM para un solve dentro de la lista principal,
  formateando textos, colores y asociando eventos reactivos basándose en el estado de penalizaciones.
  Las mutaciones (borrar / +2 / DNF) se ejecutan sobre el container por solve.id.
*/
export const dataDiv = (idx, solve) => {

    // Al insertar un solve, aseguramos remover la clase de estado vacío para restaurar estilos activos
    if (archivador) archivador.classList.remove("vacio");

    // Creación de elementos y nodos base que conforman un registro visual completo
    const contenedor_data = document.createElement("DIV") 
    const data = document.createElement("DIV")
    const record = document.createElement("DIV")
    const indice = document.createElement("SPAN")
    const time = document.createElement("SPAN")
    const btns = document.createElement("DIV")
    const btn1 = document.createElement("BUTTON") // +2
    const btn2 = document.createElement("BUTTON") // DNF
    const btn3 = document.createElement("BUTTON") // Delete

    // Asignación de clases CSS predefinidas para aplicar los estilos de la interfaz
    contenedor_data.classList.add("contenedor_data")
    data.classList.add("data")
    record.classList.add("record")
    indice.classList.add("indice")
    time.classList.add("tiempo")
    btns.classList.add("btns")

    btn1.classList.add("mini_btn", "masdos")
    btn2.classList.add("mini_btn", "dnf")
    btn3.classList.add("mini_btn", "delete")

    // Ensamblaje jerárquico del bloque de botones de control rápido
    btns.appendChild(btn1)
    btns.appendChild(btn2)
    btns.appendChild(btn3)

    // Agrupación visual del número de solve y el tiempo medido
    record.appendChild(indice)
    record.appendChild(time)

    // Unión de los datos de solve y sus respectivos botones en la fila del registro
    data.appendChild(record)
    data.appendChild(btns)

    // Inyección de textos estáticos y etiquetas visibles para el usuario
    btn1.textContent = "+2"
    btn2.textContent = "DNF"
    btn3.textContent = "X"

    // Formatea el prefijo numérico de orden visual (ej: "1.  ")
    indice.textContent = idx + ".  "

    // Penalización vigente de esta fila (se conmuta en memoria antes de persistir)
    let penaltyActual = solve.penalty.value;

    // Pintado visual del tiempo según el estado de penalización
    const pintar = () => {
        if (penaltyActual === PENALTY.DNF) {
            time.textContent = "DNF"
            time.style.color = "red"
            btn2.style.color = "red"
            btn1.style.color = ""
        } else if (penaltyActual === PENALTY.PLUS_TWO) {
            time.textContent = formatTime(solve.timeMs + PLUS_TWO_MS)
            time.style.color = "orange"
            btn1.style.color = "orange"
            btn2.style.color = ""
        } else {
            time.textContent = formatTime(solve.timeMs)
            time.style.color = ""
            btn1.style.color = ""
            btn2.style.color = ""
        }
    }
    pintar()

    // Evento de eliminación directa desde la lista
    btn3.addEventListener("click", async () => {
        await getContainer().solveService.deleteSolve(solve.id)
        await refreshSolveList()
    })

    // Evento para conmutar el estado de descalificación DNF desde la fila del historial
    btn2.addEventListener("click", async () => {
        penaltyActual = penaltyActual === PENALTY.DNF ? PENALTY.NONE : PENALTY.DNF
        await getContainer().solveService.updatePenalty(solve.id, penaltyActual)
        pintar()
        await promedios_front()
    })

    // Evento para conmutar la penalización de +2 segundos en tiempo real sobre la fila seleccionada
    btn1.addEventListener("click", async () => {
        penaltyActual = penaltyActual === PENALTY.PLUS_TWO ? PENALTY.NONE : PENALTY.PLUS_TWO
        await getContainer().solveService.updatePenalty(solve.id, penaltyActual)
        pintar()
        await promedios_front()
    })

    // Al pulsar directamente sobre el texto del tiempo se invoca el renderizador para abrir el modal descriptivo
    time.addEventListener("click", async () => {
        await crearCard(solve, true)
    })

    // Inserta el nuevo registro al inicio del archivador (orden descendente para visualizar el solve más reciente arriba)
    archivador.prepend(data)
    // Fuerza el scroll automático al tope superior del contenedor para mantener visibilidad del último tiempo guardado
    archivador.scrollTop = 0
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
  Relee los solves de la sesión activa desde el container (orden de inserción),
  reconstruye la lista principal y refresca los promedios del front.
*/
export async function refreshSolveList() {
    const sessionId = getActiveSessionId();
    const container = getContainer();
    const solves = sessionId
        ? await container.solveService.listForSession(sessionId)
        : [];

    if (archivador) archivador.innerHTML = "";
    solves.forEach((solve, idx) => dataDiv(idx + 1, solve));
    await promedios_front();
    verificarEstadoVacio();
}

// Ejecución analítica de seguridad inicial para determinar si hay que renderizar el placeholder vacío en el arranque
verificarEstadoVacio()
