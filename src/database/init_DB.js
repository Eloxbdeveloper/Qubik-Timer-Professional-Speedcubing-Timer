import { leer, añadir_JSON } from "./crud.js";
import { dataDiv } from "./DB_render.js";
import { checkDBProm } from "./average_DB.js";
import { crearPromedios } from "../averages/average_render.js";
import { checkManualInput } from "../configuration/create_config_overlay.js";
import { sincronizarSelectConDB } from "../sessions/sessions.js";

const contenedor = document.querySelector(".contenedor");

// export seguro basado en promesa: Variable global que almacenará la instancia de la base de datos
export let db;

let categories = [
    "cube2x2",
    "cube3x3",
    "cube4x4",
    "cube5x5",
    "cube6x6",
    "cube7x7",
    "cubeMegaminx",
    "cubeClock",
    "cubeSq1",
    "cubePiraminx",
    "cubeSkewb",
    "cube3x3_oh",
    "cube3x3_blind",
    "cube4x4_blind",
    "cube5x5_blind",
    "cubeFTO",
];

let categories_sessions = [];

// Generamos los nombres limpios que coinciden exactamente con los values del HTML y las sesiones
categories.forEach((cat) => {
    let nombreLimpia = cat.replace("cube", "");
    // Mapeo inverso temporal para alinear nombres internos con las etiquetas bonitas del HTML
    if (nombreLimpia === "Sq1") nombreLimpia = "Square-1";
    if (nombreLimpia === "Piraminx") nombreLimpia = "Pyraminx";
    if (nombreLimpia === "3x3_oh") nombreLimpia = "3x3 OH";
    if (nombreLimpia === "3x3_blind") nombreLimpia = "3x3 Blind";
    if (nombreLimpia === "4x4_blind") nombreLimpia = "4x4 Blind";
    if (nombreLimpia === "5x5_blind") nombreLimpia = "5x5 Blind";

    for (let session = 1; session <= 3; session++) {
        categories_sessions.push(`${nombreLimpia} Session ${session}`);
    }
});

// Promesa global para controlar la asincronía y asegurar que la base de datos esté lista antes de operar
export const dbReady = new Promise((resolve, reject) => {
    // Abre la base de datos "registros". Versión incrementada para forzar actualización
    const request = indexedDB.open("registros", 51);

    // Evento de ciclo de vida: Se ejecuta si la base de datos no existe o si se incrementa la versión
    request.onupgradeneeded = function (e) {
        db = e.target.result;

        for (let i = 0; i < categories.length; i++) {
            for (let session = 0; session < 3; session++) {
                if (session == 0) {
                    if (!db.objectStoreNames.contains(categories[i])) {
                        db.createObjectStore(categories[i], {
                            keyPath: "id",
                            autoIncrement: true,
                        });
                    }
                } else if (session == 1) {
                    if (
                        !db.objectStoreNames.contains(
                            `${categories[i]}_session2`,
                        )
                    ) {
                        db.createObjectStore(`${categories[i]}_session2`, {
                            keyPath: "id",
                            autoIncrement: true,
                        });
                    }
                } else if (session == 2) {
                    if (
                        !db.objectStoreNames.contains(
                            `${categories[i]}_session3`,
                        )
                    ) {
                        db.createObjectStore(`${categories[i]}_session3`, {
                            keyPath: "id",
                            autoIncrement: true,
                        });
                    }
                }
            }
        }

        // --- Almacén para Historial de Promedios y Estadísticas (Mo3, Ao5, Ao12...) ---
        if (!db.objectStoreNames.contains("promDB")) {
            db.createObjectStore("promDB", {
                keyPath: "id",
                autoIncrement: true,
            });
        }

        // --- Almacén para Configuraciones de la App (Inspección, Ocultar Tiempos...) ---
        if (!db.objectStoreNames.contains("configDB")) {
            db.createObjectStore("configDB", {
                keyPath: "id",
                autoIncrement: true,
            });
        }

        // --- Almacén para el Estado Activo de las Categorías/Sesiones en los selectores ---
        if (!db.objectStoreNames.contains("selects_db")) {
            db.createObjectStore("selects_db", {
                keyPath: "id",
                autoIncrement: true,
            });
        }
    };

    // Evento de éxito: Se ejecuta cuando la conexión y estructura están completamente establecidas
    request.onsuccess = function (e) {
        db = e.target.result;

        // ===== CARGA INICIAL Y POBLADO POR DEFECTO =====

        // Verifica si la propiedad de ingreso manual de tiempos está activa en los ajustes
        checkManualInput();

        // Recupera el historial de solves del almacén activo para renderizarlo en el DOM
        let leer_promise = leer((array) => {
            array.forEach((item, idx) => {
                dataDiv(idx + 1, item.time, item.dnf, item.masDos);
            });
        });

        // --- Inicialización del almacén de promedios (promDB) ---
        const tx = db.transaction("promDB", "readwrite");
        const store = tx.objectStore("promDB");
        const req = store.getAll();

        req.onsuccess = () => {
            let datos = req.result;
            let medias = ["Mo3", "Ao12", "Ao25", "Ao50", "Ao5", "Ao100"];

            if (datos.length > 0 && datos.length < medias.length) {
                store.clear();
                datos = [];
            }

            if (datos.length === 0) {
                for (let i = 0; i < medias.length; i++) {
                    añadir_JSON({ actual: true, stats: medias[i] }, "promDB");
                }
            }

            checkDBProm((datosActualizados) => {
                crearPromedios(datosActualizados);
            });
        };

        // --- Inicialización del almacén de opciones de configuración (configDB) ---
        const tx_config = db.transaction("configDB", "readwrite");
        const store_config = tx_config.objectStore("configDB");
        const req_config = store_config.getAll();

        req_config.onsuccess = () => {
            let datos = req_config.result;
            let configurations = [
                "inspeccion",
                "ocultarTiempo",
                "ingresoManual",
                "visualizacion",
            ];

            if (datos.length > 0 && datos.length < configurations.length) {
                store_config.clear();
                datos = [];
            }

            if (datos.length === 0) {
                for (let i = 0; i < configurations.length; i++) {
                    añadir_JSON(
                        {
                            configuration: configurations[i],
                            state: false,
                        },
                        "configDB",
                    );
                }
            }
        };

        // --- Inicialización del listado y estado de sesiones/selectores (selects_db) ---
        const tx_selects = db.transaction("selects_db", "readwrite");
        const store_selects = tx_selects.objectStore("selects_db");
        const req_selects = store_selects.getAll();

        req_selects.onsuccess = () => {
            let datos = req_selects.result;

            // Validación estricta: Si la cantidad de registros no coincide con el total actual, limpia y regenera
            if (datos.length !== categories_sessions.length) {
                store_selects.clear();
                datos = [];
            }

            if (datos.length === 0) {
                for (let i = 0; i < categories_sessions.length; i++) {
                    añadir_JSON(
                        {
                            categoria: categories_sessions[i],
                            state: i === 0,
                            visualization: true, // true para 3D, false para 2D
                        },
                        "selects_db",
                    );
                }
            }
        };

        // Sincroniza visualmente los menús desplegables (<select>) basándose en el estado guardado
        sincronizarSelectConDB();

        // Resuelve exitosamente la promesa general entregando la instancia de la base de datos lista
        resolve(db);
    };

    request.onerror = function (e) {
        reject(e.target.error);
    };
});
