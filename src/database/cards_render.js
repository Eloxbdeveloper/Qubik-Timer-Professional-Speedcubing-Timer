import { eliminar, leer } from "./crud.js";            
import { db } from "./init_DB.js";                                 
import { scrambler} from "../scrambler/scrambler_engine.js"; 
import { crearCaras } from "../scrambler/cube_render.js";         
import { promedios_front } from "../averages/average_render.js";   
import { obtenerStoreActivo } from "../sessions/sessions.js";
import { archivador, contenedor, dataDiv, verificarEstadoVacio } from "./DB_render.js";
import { select_categoria } from "../sessions/sessions.js";

// Función auxiliar interna para convertir formato m:ss.ss o mm:ss.ss a segundos totales
function parseTimeToSeconds(timeStr) {
    if (typeof timeStr !== "string") return Number(timeStr);
    if (timeStr.includes(":")) {
        const partes = timeStr.split(":");
        const minutos = Number(partes[0]);
        const segundos = Number(partes[1]);
        return (minutos * 60) + segundos;
    }
    return Number(timeStr);
}

// Función auxiliar interna para volver a formatear segundos a formato minutos si supera o es igual a 60 segundos
function formatSecondsToTime(seconds) {
    const numSec = Number(seconds);
    if (isNaN(numSec)) return seconds;
    if (numSec >= 60) {
        const minutos = Math.floor(numSec / 60);
        const segundosRestantes = numSec % 60;
        const segundosStr = segundosRestantes < 10 ? "0" + segundosRestantes.toFixed(2) : segundosRestantes.toFixed(2);
        return `${minutos}:${segundosStr}`;
    }
    return numSec.toFixed(2);
}

/*
  datoCard(index)
  Recorre IndexedDB mediante un cursor hasta encontrar el solve
  correspondiente al índice visual y genera su vista detallada (card).
*/
export async function datoCard(index){

    // Obtiene el almacén de datos (object store) que se encuentra activo en la sesión actual
    let store = await obtenerStoreActivo()
    // Abre una transacción de lectura y escritura en la base de datos para dicho almacén
    let transaccion = db.transaction(store, "readwrite")
    let confirmar = transaccion.objectStore(store)
            
    // Abre un cursor para iterar de manera secuencial sobre los registros del almacén
    let request = confirmar.openCursor()
    // Contador interno para emparejar la posición en IndexedDB con el índice visual (UI)
    let contador = 0

    // Manejador de éxito al abrir o avanzar el cursor
    request.onsuccess = (e) => {
        let cursor = e.target.result
        if (cursor) {
            // Si el contador coincide con el índice solicitado, se procesa el registro actual
            if (contador === index) {
                crearCard(cursor.value, index)
                return // Finaliza la ejecución al encontrar el elemento
            }
            // Incrementa el contador y desplaza el cursor al siguiente registro
            contador++
            cursor.continue()
        }
    }

    // Manejador de errores en la consulta del cursor
    request.onerror = (e) => {
        console.error("Error al buscar por índice:", e.target.error)
    }
}

/*
  crearCard(dato, index, modificable)
  Construye de forma dinámica en el DOM la tarjeta modal interactiva (overlay) 
  con los detalles de un solve específico (tiempo, scramble, penalizaciones, render del cubo).
*/
export const crearCard = (dato, index, modificable) => {

    // Contenedor principal de fondo oscuro (modal/overlay)
    const overlayCard = document.createElement("div")
    overlayCard.classList.add("overlay_card")

    // Contenedor físico de la tarjeta
    const card = document.createElement("div")
    card.classList.add("card")
    overlayCard.appendChild(card)

    // Fila superior para botones de control rápido (Cerrar, Borrar, Copiar)
    const btnsTop = document.createElement("div")
    btnsTop.classList.add("btns_card_top")

    // Botón para copiar la combinación del scramble al portapapeles
    const btnCopy = document.createElement("button")
    btnCopy.classList.add("btn_card_start")
    btnCopy.textContent = "Copy Scramble"

    // Botón para cerrar la modal de la tarjeta
    const btnClose = document.createElement("button")
    btnClose.classList.add("btn_card_start","close_card")
    btnClose.textContent = "x"
    btnClose.style.padding="20px 0px"

    btnsTop.append(btnCopy)
    card.appendChild(btnsTop)

    // Sección central que agrupa la información principal y el tiempo del solve
    const optionsCard = document.createElement("div")
    optionsCard.classList.add("options_card")

    const timeCard = document.createElement("span")
    timeCard.classList.add("time_card")

    // Determina el formato de visualización del tiempo según su estado de penalización (Normal, DNF o +2)
    if (!dato.dnf && !dato.masDos) {
        timeCard.textContent = formatSecondsToTime(parseTimeToSeconds(dato.time))
    } else if (dato.dnf) {
        timeCard.textContent = dato.timeDNF
    } else if (dato.masDos) {
        timeCard.textContent = formatSecondsToTime(parseTimeToSeconds(dato.timeMasDos)) + "+"
    }

    optionsCard.appendChild(timeCard)

    // Fila inferior para etiquetas y botones de penalizaciones directas
    const btnsBottom = document.createElement("div")
    btnsBottom.classList.add("btn_card_bottom")

    // Etiqueta indicadora del tipo de cubo (ej. "3x3")
    const btn3x3 = document.createElement("button")
    btn3x3.classList.add("btn_card_end", "masdos")
    btn3x3.textContent = dato.typeCube

    btnsBottom.append(btn3x3)

    // Declaramos el select fuera del bloque `if` para que esté disponible al configurar el twisty-player
    const select_visualitation_card = document.createElement("select")
    select_visualitation_card.classList.add("btn_card_start", "select_visualitation_card")

    const select_option_2D = document.createElement("option")
    const select_option_3D = document.createElement("option")
    select_option_2D.classList.add("option_select")
    select_option_3D.classList.add("option_select")
    select_option_2D.value = "2D"
    select_option_2D.textContent = "2D"
    select_option_3D.value = "3D"
    select_option_3D.textContent = "3D"

    select_visualitation_card.append(select_option_2D, select_option_3D)

    // Recupera la preferencia global de localStorage (si no existe ninguna, por defecto será "2D")
    const preferenciaGlobal = localStorage.getItem("qubik_global_visualization") || "2D";
    select_visualitation_card.value = preferenciaGlobal;

    // Si la tarjeta permite modificaciones (por defecto sí), se inyectan opciones de edición y borrado
    if(modificable!=false){
        btnClose.style.padding="20px"
        
        const btnMas2 = document.createElement("button")
        btnMas2.classList.add("btn_card_end", "masdos")
        btnMas2.textContent = "+2"

        const btnDNF = document.createElement("button")
        btnDNF.classList.add("btn_card_end", "dnf")
        btnDNF.textContent = "DNF"

        const btnDelete = document.createElement("button")
        btnDelete.classList.add("btn_card_start", "delete")
        btnDelete.textContent = "Delete"

        btnsTop.append(btnDelete)
        btnsBottom.append(btnMas2, btnDNF, select_visualitation_card)
        
        // Evento para eliminar definitivamente el solve de la interfaz y de la base de datos
        btnDelete.addEventListener("click", (e) => {
            e.target.closest(".overlay_card").remove()
            eliminar(index, "card")
        })

        // Evento para conmutar el estado de DNF (Did Not Finish) en IndexedDB
        btnDNF.addEventListener("click", async function (){

            let store = await obtenerStoreActivo()
            let transaccion = db.transaction(store, "readwrite")
            let confirmar = transaccion.objectStore(store)
        
            let request = confirmar.openCursor()
            let contador = 0;

            request.onsuccess = (e) => {
                let cursor = e.target.result;
                if (cursor) {
                    if (contador === index) {
                        let registro = cursor.value;

                        // Alterna el flag de DNF e invalida cualquier penalización de +2 previa
                        registro.dnf = !registro.dnf;
                        registro.masDos = false;

                        // Actualiza dinámicamente los estilos visuales y textos de la tarjeta modal
                        if (registro.dnf) {
                            btnDNF.style.backgroundColor = "red";
                            btnMas2.style.backgroundColor = "rgba(255, 255, 255, 0.05)";
                            timeCard.textContent = registro.timeDNF;
                        } else {
                            btnDNF.style.backgroundColor = "rgba(255, 255, 255, 0.05)";
                            timeCard.textContent = formatSecondsToTime(parseTimeToSeconds(registro.time));
                        }

                        // Persiste la actualización en IndexedDB
                        cursor.update(registro);

                        // Vuelve a leer el almacén completo para redibujar el historial general (sidebar/lista)
                        leer((array) => {
                            archivador.innerHTML = ""; 
                            array.forEach((item, idx) => {
                                dataDiv(idx + 1, item.time, item.dnf, item.masDos, item.timeMasDos, item.timeDNF);
                            });
                            verificarEstadoVacio();
                        });

                        return;
                    }
                    contador++;
                    cursor.continue();
                }
            };

            // Intercepta la finalización de la transacción para recalcular los promedios globales en el frontend
            let oldOncomplete = transaccion.oncomplete;
            transaccion.oncomplete = (e) => {
                if (typeof oldOncomplete === "function") oldOncomplete(e);
                promedios_front();
            }
        });

        // Evento para conmutar la penalización de +2 segundos en IndexedDB
        btnMas2.addEventListener("click", async function (){

            let store = await obtenerStoreActivo()
            let transaccion = db.transaction(store, "readwrite")
            let confirmar = transaccion.objectStore(store)
        
            let request = confirmar.openCursor()
            let contador = 0;

            request.onsuccess = (e) => {
                let cursor = e.target.result;
                if (cursor) {
                    if (contador === index) {
                        let registro = cursor.value;

                        // Alterna el flag de +2 segundos e invalida el estado DNF previo
                        registro.masDos = !registro.masDos;
                        registro.dnf = false;

                        // Actualiza dinámicamente los estilos visuales y textos de la tarjeta modal
                        if (registro.masDos) {
                            btnMas2.style.backgroundColor = "orange";
                            btnDNF.style.backgroundColor = "rgba(255, 255, 255, 0.05)";
                            timeCard.textContent = formatSecondsToTime(parseTimeToSeconds(registro.timeMasDos))+"+";
                        } else {
                            btnMas2.style.backgroundColor = "rgba(255, 255, 255, 0.05)";
                            timeCard.textContent = formatSecondsToTime(parseTimeToSeconds(registro.time));
                        }

                        // Persiste la actualización en IndexedDB
                        cursor.update(registro);

                        // Vuelve a leer el almacén completo para redibujar el historial general (sidebar/lista)
                        leer((array) => {
                            archivador.innerHTML = ""; 
                            array.forEach((item, idx) => {
                                dataDiv(idx + 1, item.time, item.dnf, item.masDos, item.timeMasDos, item.timeDNF);
                            });
                            verificarEstadoVacio();
                        });

                        return;
                    }
                    contador++;
                    cursor.continue();
                }
            };
            
            // Intercepta la finalización de la transacción para recalcular los promedios globales en el frontend
            let oldOncomplete = transaccion.oncomplete;
            transaccion.oncomplete = (e) => {
                if (typeof oldOncomplete === "function") oldOncomplete(e);
                promedios_front();
            }
        })
        // Mantiene los colores de estado correctos si el registro ya contaba con penalizaciones activas al abrirse
        if (dato.masDos) btnMas2.style.backgroundColor = "orange"
        if (dato.dnf) btnDNF.style.backgroundColor = "red"
    } else {
        // Si no es modificable, agregamos el select directamente a btnsBottom para que se vea igual
        btnsBottom.append(select_visualitation_card)
    }
    
    btnsTop.append(btnClose)
    optionsCard.appendChild(btnsBottom)

    // Agrega la fecha de realización del solve a la tarjeta
    const dateCard = document.createElement("span")
    dateCard.classList.add("date_card")
    dateCard.textContent = dato.date
    optionsCard.appendChild(dateCard)

    card.appendChild(optionsCard)

    // Sección para la representación visual y textual del estado del cubo
    const scrambleCard = document.createElement("div")
    scrambleCard.classList.add("scramble_card")

    const cuboCard = document.createElement("div")
    cuboCard.classList.add("cubo_card")

    const mini_cubo = document.createElement("div")
    mini_cubo.classList.add("mini_cubo")

    const twistyplayer = document.createElement("twisty-player")
    twistyplayer.classList.add("cube_image")
   
    let event = select_categoria.value;
    let puzzleId = "3x3x3";

    if (event == "3x3" || event == "3x3 OH") {
        puzzleId = "3x3x3";
    }
    else if (event == "3x3 Blind") {
        puzzleId = "3x3x3";
    }
    else if (event == "2x2") {
        puzzleId = "2x2x2";
    }
    else if (event == "4x4" || event == "4x4 Blind") {
        puzzleId = "4x4x4";
    }
    else if (event == "5x5" || event == "5x5 Blind") {
        puzzleId = "5x5x5";
    }
    else if (event == "6x6") {
        puzzleId = "6x6x6";
    }
    else if (event == "7x7") {
        puzzleId = "7x7x7";
    }
    else if (event == "Skewb") {
        puzzleId = "skewb";
    }
    else if (event == "Square-1") {
        puzzleId = "square1";
    }
    else if (event == "Clock") {
        puzzleId = "clock";
    }
    else if (event == "Megaminx") {
        puzzleId = "megaminx";
    }
    else if (event == "Pyraminx") {
        puzzleId = "pyraminx";
    }
    else if (event == "FTO") {
        puzzleId = "fto";
    }

    twistyplayer.setAttribute("puzzle", puzzleId)
    // Aplica la preferencia global recuperada directamente al reproductor de esta carta
    twistyplayer.setAttribute("visualization", preferenciaGlobal);
    twistyplayer.setAttribute("alg", dato.scramble)
    twistyplayer.setAttribute("background", "none")
    twistyplayer.setAttribute("control-panel", "none")
    twistyplayer.setAttribute("hint-facelets", "none")

    // Evento para actualizar y guardar la preferencia global en localStorage y sincronizar las cartas abiertas
    select_visualitation_card.addEventListener("change", (e) => {
        const nuevoValor = e.target.value; // "2D" o "3D"
        
        // Guarda la preferencia general en el navegador
        localStorage.setItem("qubik_global_visualization", nuevoValor);

        // Sincroniza únicamente los selectores y visualizadores de las cartas abiertas actualmente
        document.querySelectorAll(".select_visualitation_card").forEach(sel => {
            sel.value = nuevoValor;
        });
        document.querySelectorAll(".overlay_card twisty-player").forEach(tp => {
            tp.visualization = nuevoValor;
        });
    });

    mini_cubo.appendChild(twistyplayer)
    cuboCard.appendChild(mini_cubo)

    // Texto plano que muestra la secuencia de movimientos (scramble)
    const pCombination = document.createElement("p")
    pCombination.classList.add("combination_card")
    pCombination.textContent = dato.scramble

    cuboCard.appendChild(pCombination)
    scrambleCard.appendChild(cuboCard)
    card.appendChild(scrambleCard)

    // Inserta la modal completamente estructurada en el contenedor principal del DOM
    contenedor.appendChild(overlayCard)

    // Evento de cierre manual al pulsar el botón 'x'
    btnClose.addEventListener("click", (e) => {
        e.target.closest(".overlay_card").remove()
    })

    // Cierre al hacer click fuera de la tarjeta (sobre el fondo del overlay)
    // stopPropagation evita que el clic cierre capas inferiores (.fila_front.open, .promedios.expanded)
    overlayCard.addEventListener("click", (e) => {
        if (e.target === overlayCard) overlayCard.remove();
        e.stopPropagation();
    })

    // Evento para copiar el texto del scramble y disparar una animación de confirmación temporal
    btnCopy.addEventListener("click",()=>{
        navigator.clipboard.writeText(dato.scramble);
        btnCopy.classList.add("animacion-copiado");

        setTimeout(() => {
            btnCopy.classList.remove("animacion-copiado");
        }, 800);
    })
}