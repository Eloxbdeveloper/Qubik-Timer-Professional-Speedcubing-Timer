import { db } from "../database/init_DB.js";
import { leer } from "../database/crud.js"
import { dataDiv, archivador, verificarEstadoVacio } from "../database/DB_render.js";
import { promedios_front } from "../averages/average_render.js";
import { menuScramble } from "../scrambler/render.js";
import { scrambler, generador } from "../scrambler/scrambler_engine.js";

// Captura de selectores HTML de categorías y sesiones de resolución
export const select_categoria = document.querySelector(".select_categoria")
export const select_sessiones = document.querySelector(".select_sesiones")
export const select_visualization = document.querySelector(".select_visualization")
export const cube_image = document.querySelector(".cube_image")

// Categorías que cubing.js fuerza a visualización 2D (el selector 3D/2D no tiene efecto)
const CATEGORIAS_VISUALIZACION_2D = new Set(["Square-1", "Clock"])

/**
 * Muestra u oculta el selector de visualización (2D/3D) según la categoría activa.
 * Las categorías forzadas a 2D por cubing.js no deben ofrecer un control inútil.
 */
function actualizarVisibilidadSelectorVisualizacion() {
    if (!select_visualization) return;
    const esVisualizacion2DPura = CATEGORIAS_VISUALIZACION_2D.has(
        select_categoria?.value,
    );
    select_visualization.style.display = esVisualizacion2DPura ? "none" : "";
}

// Diccionario interno para mapear nombres de categoría a raíces de base de datos
// Diccionario interno para mapear nombres de categoría del HTML a raíces de base de datos
const categoriasDB = {
    "2x2": "cube2x2",
    "3x3": "cube3x3",
    "4x4": "cube4x4",
    "5x5": "cube5x5",
    "6x6": "cube6x6",
    "7x7": "cube7x7",
    "Megaminx": "cubeMegaminx",
    "Clock": "cubeClock",
    "Square-1": "cubeSq1",
    "Pyraminx": "cubePiraminx",
    "Skewb": "cubeSkewb",
    "3x3 OH": "cube3x3_oh",
    "3x3 Blind": "cube3x3_blind",
    "4x4 Blind": "cube4x4_blind",
    "5x5 Blind": "cube5x5_blind",
    "FTO": "cubeFTO"
};

// Mapeo directo y exacto contemplando tanto la nomenclatura con guiones/espacios como la interna
const mapaStoresCompleto = {
    // 3x3 y variantes
    "3x3 Session 1": "cube3x3",
    "3x3 Session 2": "cube3x3_session2",
    "3x3 Session 3": "cube3x3_session3",
    "3x3_oh Session 1": "cube3x3_oh",
    "3x3_oh Session 2": "cube3x3_oh_session2",
    "3x3_oh Session 3": "cube3x3_oh_session3",
    "3x3 OH Session 1": "cube3x3_oh",
    "3x3 OH Session 2": "cube3x3_oh_session2",
    "3x3 OH Session 3": "cube3x3_oh_session3",
    "3x3_blind Session 1": "cube3x3_blind",
    "3x3_blind Session 2": "cube3x3_blind_session2",
    "3x3_blind Session 3": "cube3x3_blind_session3",
    "3x3 Blind Session 1": "cube3x3_blind",
    "3x3 Blind Session 2": "cube3x3_blind_session2",
    "3x3 Blind Session 3": "cube3x3_blind_session3",

    // Cubos básicos
    "2x2 Session 1": "cube2x2",
    "2x2 Session 2": "cube2x2_session2",
    "2x2 Session 3": "cube2x2_session3",
    "4x4 Session 1": "cube4x4",
    "4x4 Session 2": "cube4x4_session2",
    "4x4 Session 3": "cube4x4_session3",
    "5x5 Session 1": "cube5x5",
    "5x5 Session 2": "cube5x5_session2",
    "5x5 Session 3": "cube5x5_session3",
    "6x6 Session 1": "cube6x6",
    "6x6 Session 2": "cube6x6_session2",
    "6x6 Session 3": "cube6x6_session3",
    "7x7 Session 1": "cube7x7",
    "7x7 Session 2": "cube7x7_session2",
    "7x7 Session 3": "cube7x7_session3",

    // Blindfolded grandes
    "4x4_blind Session 1": "cube4x4_blind",
    "4x4_blind Session 2": "cube4x4_blind_session2",
    "4x4_blind Session 3": "cube4x4_blind_session3",
    "4x4 Blind Session 1": "cube4x4_blind",
    "4x4 Blind Session 2": "cube4x4_blind_session2",
    "4x4 Blind Session 3": "cube4x4_blind_session3",
    "5x5_blind Session 1": "cube5x5_blind",
    "5x5_blind Session 2": "cube5x5_blind_session2",
    "5x5_blind Session 3": "cube5x5_blind_session3",
    "5x5 Blind Session 1": "cube5x5_blind",
    "5x5 Blind Session 2": "cube5x5_blind_session2",
    "5x5 Blind Session 3": "cube5x5_blind_session3",

    // Otros puzles (Soportando Square-1 y Sq1 por seguridad)
    "Megaminx Session 1": "cubeMegaminx",
    "Megaminx Session 2": "cubeMegaminx_session2",
    "Megaminx Session 3": "cubeMegaminx_session3",
    "Clock Session 1": "cubeClock",
    "Clock Session 2": "cubeClock_session2",
    "Clock Session 3": "cubeClock_session3",
    "Square-1 Session 1": "cubeSq1",
    "Square-1 Session 2": "cubeSq1_session2",
    "Square-1 Session 3": "cubeSq1_session3",
    "Sq1 Session 1": "cubeSq1",
    "Sq1 Session 2": "cubeSq1_session2",
    "Sq1 Session 3": "cubeSq1_session3",
    "Piraminx Session 1": "cubePiraminx",
    "Piraminx Session 2": "cubePiraminx_session2",
    "Piraminx Session 3": "cubePiraminx_session3",
    "Skewb Session 1": "cubeSkewb",
    "Skewb Session 2": "cubeSkewb_session2",
    "Skewb Session 3": "cubeSkewb_session3",
    "FTO Session 1": "cubeFTO",
    "FTO Session 2": "cubeFTO_session2",
    "FTO Session 3": "cubeFTO_session3"
};

/*
 * actualizarVisualizacionActiva(es3D)
 * Guarda la preferencia booleana (true = 3D, false = 2D) en todos los registros de selects_db.
 */
function actualizarVisualizacionActiva(es3D) {
    if (!db) return;

    const tx = db.transaction("selects_db", "readwrite");
    const store = tx.objectStore("selects_db");
    const req = store.getAll();

    req.onsuccess = () => {
        const registros = req.result;
        registros.forEach(item => {
            item.visualization = es3D;
            store.put(item);
        });
    };

    tx.onerror = (e) => {
        console.error("Error al actualizar la visualización en selects_db", e.target.error);
    };
}

// Evento de cambio para el selector de visualización (false = 2D, true = 3D)
if (select_visualization && cube_image) {
    select_visualization.addEventListener("change", () => {
        const es3D = select_visualization.value === "3D" || select_visualization.value === "true";
        cube_image.visualization = es3D ? "3D" : "2D";
        actualizarVisualizacionActiva(es3D);
    });
}

// Convertida en Promesa para asegurar que IndexedDB termine de escribir antes de continuar
export function actualizarCategoriaActiva(categoriaSeleccionada, sesionSeleccionada) {
    return new Promise((resolve, reject) => {
        if (!db) {
            resolve();
            return;
        }

        const stringCompletoDB = `${categoriaSeleccionada} ${sesionSeleccionada}`;
        const tx = db.transaction("selects_db", "readwrite");
        const store = tx.objectStore("selects_db");
        const req = store.getAll();

        req.onsuccess = () => {
            const registros = req.result;
            let completados = 0;

            if (registros.length === 0) {
                resolve();
                return;
            }

            registros.forEach(item => {
                item.state = (item.categoria === stringCompletoDB);
                const putReq = store.put(item);
                putReq.onsuccess = () => {
                    completados++;
                    if (completados === registros.length) {
                        resolve();
                    }
                };
                putReq.onerror = (e) => {
                    console.error("Error al guardar item individual", e);
                };
            });
        };

        tx.onerror = (e) => {
            console.error("Error al actualizar estados en selects_db", e.target.error);
            reject(e.target.error);
        };
    });
}

async function manejarCambioSesion() {
    if (!select_categoria || !select_sessiones) return;

    actualizarVisibilidadSelectorVisualizacion();

    archivador.innerHTML = "";
    
    await actualizarCategoriaActiva(select_categoria.value, select_sessiones.value);
    scrambler(); 
    
    try {
        const storeNombre = await obtenerStoreActivo();
        leer(storeNombre, (array) => {
            array.forEach((item, idx) => {
                dataDiv(idx + 1, item.time, item.dnf, item.masDos);
            });
            promedios_front();
            verificarEstadoVacio();
        });
    } catch (err) {
        console.error(err);
    }
}

if (select_categoria && select_sessiones) {
    select_categoria.addEventListener("change", manejarCambioSesion);
    select_sessiones.addEventListener("change", manejarCambioSesion);
}

export function obtenerStoreActivo() {
    return new Promise((resolve, reject) => {
        if (!db) {
            reject("La base de datos no está lista");
            return;
        }

        const tx = db.transaction("selects_db", "readonly");
        const store = tx.objectStore("selects_db");
        const req = store.getAll();

        req.onsuccess = () => {
            const registros = req.result;
            const activo = registros.find(item => item.state === true);

            if (activo && mapaStoresCompleto[activo.categoria]) {
                resolve(mapaStoresCompleto[activo.categoria]);
            } else {
                const catDOM = select_categoria ? select_categoria.value : "3x3";
                const sesDOM = select_sessiones ? select_sessiones.value : "Session 1";
                const combinacionDOM = `${catDOM} ${sesDOM}`;
                
                resolve(mapaStoresCompleto[combinacionDOM] || "cube3x3");
            }
        };

        req.onerror = (e) => {
            console.error("Error al leer selects_db", e.target.error);
            reject(e.target.error);
        };
    });
}

export function sincronizarSelectConDB() {
    return new Promise((resolve, reject) => {
        if (!db) {
            reject("La base de datos no está lista para sincronizar");
            return;
        }

        actualizarVisibilidadSelectorVisualizacion();

        const tx = db.transaction("selects_db", "readonly");
        const store = tx.objectStore("selects_db");
        const req = store.getAll();

        req.onsuccess = async () => {
            const registros = req.result;
            let activo = registros.find(item => item.state === true);

            if (!activo) {
                const catDefault = select_categoria ? select_categoria.value : "3x3";
                const sesDefault = select_sessiones ? select_sessiones.value : "Session 1";
                await actualizarCategoriaActiva(catDefault, sesDefault);
                scrambler();
                resolve();
                return;
            }

            if (activo) {
                if (activo.visualization !== undefined && select_visualization && cube_image) {
                    const es3D = Boolean(activo.visualization);
                    select_visualization.value = es3D ? "3D" : "2D";
                    cube_image.visualization = es3D ? "3D" : "2D";
                }

                if (select_categoria && select_sessiones) {
                    // Extraemos la sesión limpia del final ("Session 1", "Session 2" o "Session 3")
                    let sesionEncontrada = "Session 1";
                    if (activo.categoria.includes("Session 3")) {
                        sesionEncontrada = "Session 3";
                    } else if (activo.categoria.includes("Session 2")) {
                        sesionEncontrada = "Session 2";
                    }

                    // Obtenemos el nombre exacto de la categoría removiendo la sesión del string guardado
                    let categoriaLimpia = activo.categoria
                        .replace(" Session 1", "")
                        .replace(" Session 2", "")
                        .replace(" Session 3", "")
                        .trim();

                    // Verificamos si existe exactamente en el diccionario de categorías
                    if (categoriasDB.hasOwnProperty(categoriaLimpia)) {
                        select_categoria.value = categoriaLimpia;
                        select_sessiones.value = sesionEncontrada;
                    } else {
                        // Fallback seguro buscando por coincidencia exacta de claves largas primero
                        const claveEncontrada = Object.keys(categoriasDB)
                            .sort((a, b) => b.length - a.length)
                            .find(clave => categoriaLimpia === clave || categoriaLimpia.startsWith(clave));
                        
                        if (claveEncontrada) {
                            select_categoria.value = claveEncontrada;
                            select_sessiones.value = sesionEncontrada;
                        }
                    }
                }
            }
            actualizarVisibilidadSelectorVisualizacion();
            scrambler(); 
            resolve();
        };

        req.onerror = (e) => {
            console.error("Error al sincronizar los selects desde selects_db", e.target.error);
            reject(e.target.error);
        };
    });
}