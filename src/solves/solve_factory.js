import { notacion } from "../scrambler/scrambler_engine.js";
// Importamos las referencias de penalización actuales del módulo del cronómetro
import { cronometro, penalizacionMasDos, penalizacionDNF } from "../scrambler/timer.js";
import { getCombo } from "../sessions/sessions.js"; // Combo activo [evento, modalidad] para tipar el solve
import { comboLabel } from "../sessions/combo.js";

// Referencia al campo de inserción manual de tiempos de la interfaz
const manually_times = document.querySelector(".manually_times");

// Límite máximo permitido en el ingreso manual (2 horas)
const MAX_MANUAL_SECONDS = 7200;


/*
 * arrayInfo()
 * Factoría encargada de construir, formatear y tipar el objeto de la resolución actual.
 * Procesa tanto el flujo del cronómetro en tiempo real como la entrada manual por teclado,
 * aceptando formatos de segundos puros (12.34), MM:SS (1:02.45), HH:MM:SS (1:05:32.10), DNF y +2.
 * El tiempo se persiste en segundos (número) en IndexedDB.
 */
export const arrayInfo = () => {

    // Modo manual activo cuando el campo de entrada está visible en la interfaz
    const enModoManual = manually_times.style.display === "flex";

    let currentTime = "";
    let manualDnf = false;
    let manualMasDos = false;

    // --- SECCIÓN 1: CAPTURA Y EXTRACCIÓN DEL TIEMPO RAW ---
    if (enModoManual) {
        currentTime = manually_times.value.trim().toUpperCase();
    } else {
        // Si el string incluye (+2) o es DNF lo limpiamos para extraer solo la base numérica del tiempo
        let rawText = cronometro.textContent.trim();
        if (rawText.includes("(+2)")) {
            currentTime = rawText.replace("(+2)", "").trim();
        } else if (rawText === "DNF") {
            currentTime = "0.00"; 
        } else {
            currentTime = rawText;
        }
    }

    // Limpieza reactiva del input manual una vez extraído su valor en memoria
    if (enModoManual) {
        manually_times.value = "";
    }

    // --- SECCIÓN 1.1: VALIDACIÓN DE CARACTERES PERMITIDOS ---
    // Solo se admiten números, ".", ":", "+" (exclusivo del sufijo +2) o el token exacto "DNF".
    // Cualquier otro carácter invalida el formato por completo.
    const esDNF = currentTime === "DNF";
    const esMasDos = currentTime === "+2" || currentTime.endsWith("+2");
    // El recorte con trim() admite el espacio que suele escribirse antes del sufijo (ej: "1:02 +2")
    const baseSinMasDos = esMasDos ? currentTime.slice(0, -2).trim() : currentTime;

    if (
        !esDNF &&
        !(baseSinMasDos === "" || /^[\d:.+]+$/.test(baseSinMasDos))
    ) {
        return null;
    }

    // --- SECCIÓN 1.2: DETECCIÓN DE LETRAS ESPECIALES (DNF o +2 manual) ---
    if (esDNF) {
        manualDnf = true;
        currentTime = "0.00";
    } else if (esMasDos) {
        const baseTemporal = currentTime.replace("+2", "").trim();
        // En modo manual, un "+2" sin base de tiempo es inválido (no hay tiempo al que penalizar)
        if (enModoManual && baseTemporal === "") {
            return null;
        }
        manualMasDos = true;
        currentTime = baseTemporal === "" ? "0.00" : baseTemporal;
    }

    // --- SECCIÓN 1.3: CONVERSIÓN DE FORMATO MM:SS.SS o HH:MM:SS.SS ---
    if (currentTime.includes(":")) {
        const partes = currentTime.split(":");

        // Solo el último segmento (segundos) admite decimales; horas y minutos deben ser enteros.
        const parteEntera = /^\d+$/;
        const parteSegundos = /^\d+(\.\d+)?$/;
        const ultimaParte = partes.length - 1;
        const todasValidas = partes.every((parte, i) =>
            i === ultimaParte
                ? parteSegundos.test(parte)
                : parteEntera.test(parte),
        );
        if (!todasValidas) {
            return null;
        }

        let totalSegundosCalculados = 0;

        if (partes.length === 2) {
            // Formato MM:SS.SS (ej: 1:32.69 -> 1 minuto, 32.69 segundos)
            const minutos = Number(partes[0]) || 0;
            const segundos = Number(partes[1]) || 0;
            totalSegundosCalculados = (minutos * 60) + segundos;
        } else if (partes.length === 3) {
            // Formato HH:MM:SS.SS (ej: 1:05:32.10 -> 1 hora, 5 minutos, 32.10 segundos)
            const horas = Number(partes[0]) || 0;
            const minutos = Number(partes[1]) || 0;
            const segundos = Number(partes[2]) || 0;
            totalSegundosCalculados = (horas * 3600) + (minutos * 60) + segundos;
        } else {
            return null;
        }

        // Solo en modo manual: rechaza tiempos base superiores a 2 horas (MAX_MANUAL_SECONDS s)
        if (enModoManual && totalSegundosCalculados > MAX_MANUAL_SECONDS) {
            return null;
        }

        currentTime = totalSegundosCalculados.toString();
    }

    // --- SECCIÓN 2: VALIDACIÓN SINTÁCTICA NUMÉRICA Y NORMALIZACIÓN ---
    // Los números sin ":" se interpretan como segundos puros (ej: 1245 -> 1245 s)
    const validNumber = /^(\d+(\.\d+)?|\.\d+)$/;

    if (!validNumber.test(currentTime)) {
        return null;
    }

    let timeNumber = Number(currentTime);

    // Caso de punto flotante inicial (ej: ".58" -> se normaliza internamente a "0.58")
    if (currentTime.startsWith(".")) {
        timeNumber = Number("0" + currentTime);
    }

    // Solo en modo manual:
    // - Rechaza tiempos de 0 s (probable tipeo accidental), salvo los solves DNF
    // - Rechaza tiempos que excedan 2 horas, contando también la penalización +2 (MAX_MANUAL_SECONDS s)
    if (enModoManual) {
        const penalizado = timeNumber + (manualMasDos ? 2 : 0);
        if ((timeNumber === 0 && !manualDnf) || penalizado > MAX_MANUAL_SECONDS) {
            return null;
        }
    }

    // --- SECCIÓN 4: CONSTRUCCIÓN DEL OBJETO DE PERSISTENCIA ---
    let solve = {

        // Guardamos como segundos (número) en IndexedDB
        time: timeNumber,

        scramble: notacion.value,

        // Estructuración de fecha en formato regional estadounidense de lectura natural
        date: new Date().toLocaleString('en-US', { 
            month: 'long', 
            day: '2-digit', 
            year: 'numeric', 
            hour: 'numeric', 
            minute: '2-digit', 
            hour12: true 
        }),

        // En modo manual se usan SOLO las flags de la entrada manual; las penalizaciones del
        // cronómetro/inspección no deben filtrarse a una solve escrita a mano.
        dnf: enModoManual ? manualDnf : penalizacionDNF,
        masDos: enModoManual ? manualMasDos : penalizacionMasDos,

        // Pre-cálculo alternativo de marcas de tiempo penalizadas para lectura rápida en la UI
        timeMasDos: timeNumber + 2,

        timeDNF: "DNF",

        // Asignación dinámica basada en el combo activo [evento, modalidad]
        typeCube: comboLabel(getCombo().event, getCombo().modality)
    };

    return solve;
};