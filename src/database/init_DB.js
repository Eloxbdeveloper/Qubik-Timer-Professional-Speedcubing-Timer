import { leer, añadir_JSON } from "./crud.js";
import { dataDiv } from "./DB_render.js";
import { checkDBProm } from "./average_DB.js";
import { crearPromedios } from "../averages/average_render.js";
import { checkManualInput } from "../configuration/create_config_overlay.js";
import { sincronizarSelectConDB } from "../sessions/sessions.js";
import {
    storeNameFor,
    legacyCategoryToCombo,
    legacySessionNumber,
    defaultSessionName,
} from "../sessions/combo.js";
import { listCombos, MAX_SESSIONS_PER_EVENT, DEFAULT_SESSIONS_PER_EVENT } from "../domain/constants.js";

const contenedor = document.querySelector(".contenedor");

// export seguro basado en promesa: Variable global que almacenará la instancia de la base de datos
export let db;

/**
 * Crea las object stores de solves para todos los combos (slots 1..10).
 * Los slots 1-3 reutilizan las stores legacy; los slots 4+ son nuevos.
 * Solo se ejecuta dentro de onupgradeneeded.
 */
function crearStoresSolves(database) {
    for (const combo of listCombos()) {
        for (let slot = 1; slot <= MAX_SESSIONS_PER_EVENT; slot++) {
            const nombre = storeNameFor(combo.event, combo.modality, slot);
            if (!database.objectStoreNames.contains(nombre)) {
                database.createObjectStore(nombre, {
                    keyPath: "id",
                    autoIncrement: true,
                });
            }
        }
    }
}

// Promesa global para controlar la asincronía y asegurar que la base de datos esté lista antes de operar
export const dbReady = new Promise((resolve, reject) => {
    // Abre la base de datos "registros". Versión incrementada para forzar actualización
    const request = indexedDB.open("registros", 52);

    // Evento de ciclo de vida: Se ejecuta si la base de datos no existe o si se incrementa la versión
    request.onupgradeneeded = function (e) {
        db = e.target.result;

        crearStoresSolves(db);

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

        // --- Almacén para el Estado Activo de los Combos/Sesiones en los selectores ---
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

        // --- Inicialización del listado y estado de combos/sesiones (selects_db) ---
        const tx_selects = db.transaction("selects_db", "readwrite");
        const store_selects = tx_selects.objectStore("selects_db");
        const req_selects = store_selects.getAll();

        req_selects.onsuccess = () => {
            let datos = req_selects.result;

            // Migración del esquema antiguo (categoría plana) al nuevo (evento + modalidad + sesión)
            const esEsquemaAntiguo =
                datos.length > 0 && datos[0].event === undefined;

            if (esEsquemaAntiguo) {
                const migrados = [];

                datos.forEach((item) => {
                    const combo = legacyCategoryToCombo(item.categoria);
                    if (!combo) return;
                    const sesion = legacySessionNumber(item.categoria);
                    migrados.push({
                        event: combo.event,
                        modality: combo.modality,
                        session: sesion,
                        name: defaultSessionName(sesion),
                        state: item.state === true,
                        visualization: item.visualization !== false,
                    });
                });

                store_selects.clear();
                migrados.forEach((item) => store_selects.add(item));
                datos = migrados;
            }

            // Si no hay registros (instalación nueva), crea los combos por defecto
            if (datos.length === 0) {
                const combos = listCombos();
                combos.forEach((combo, ci) => {
                    for (
                        let sesion = 1;
                        sesion <= DEFAULT_SESSIONS_PER_EVENT;
                        sesion++
                    ) {
                        store_selects.add({
                            event: combo.event,
                            modality: combo.modality,
                            session: sesion,
                            name: defaultSessionName(sesion),
                            state: ci === 0 && sesion === 1,
                            visualization: true,
                        });
                    }
                });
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
