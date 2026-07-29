import { movesRL, movesUD, movesFB } from "./rotations.js";
import { colors } from "./cube_render.js";
import { randomScrambleForEvent } from "https://cdn.cubing.net/v0/js/cubing/scramble";
import { select_categoria } from "../sessions/sessions.js";
import { cubo } from "./cube_render.js";
import { isEditable } from "./render.js"; // Importamos el estado de edición si lo necesitas, o lo validamos con readOnly

export const notacion = document.querySelector(".notacion");

// Mantenemos el readOnly en true por defecto para que respete tu lógica de edición
notacion.readOnly = true;

export const moves = [
    "R",
    "R'",
    "R2",
    "L",
    "L'",
    "L2",
    "U",
    "U'",
    "U2",
    "D",
    "D'",
    "D2",
    "F",
    "F'",
    "F2",
    "B",
    "B'",
    "B2",
];
const twistyPlayer = document.querySelector(".cubo twisty-player");

export async function generador() {
    const event = select_categoria.value;
    let algoritmoObjeto;
    let puzzleId = "3x3x3";

    if (event == "3x3" || event == "3x3 OH") {
        algoritmoObjeto = await randomScrambleForEvent("333");
        puzzleId = "3x3x3";
    } else if (event == "3x3 Blind") {
        algoritmoObjeto = await randomScrambleForEvent("333bf");
        puzzleId = "3x3x3";
    } else if (event == "2x2") {
        algoritmoObjeto = await randomScrambleForEvent("222");
        puzzleId = "2x2x2";
    } else if (event == "4x4" || event == "4x4 Blind") {
        algoritmoObjeto = await randomScrambleForEvent("444");
        puzzleId = "4x4x4";
    } else if (event == "5x5" || event == "5x5 Blind") {
        algoritmoObjeto = await randomScrambleForEvent("555");
        puzzleId = "5x5x5";
    } else if (event == "6x6") {
        algoritmoObjeto = await randomScrambleForEvent("666");
        puzzleId = "6x6x6";
    } else if (event == "7x7") {
        algoritmoObjeto = await randomScrambleForEvent("777");
        puzzleId = "7x7x7";
    } else if (event == "Skewb") {
        algoritmoObjeto = await randomScrambleForEvent("skewb");
        puzzleId = "skewb";
    } else if (event == "Square-1") {
        algoritmoObjeto = await randomScrambleForEvent("sq1");
        puzzleId = "square1";
    } else if (event == "Clock") {
        algoritmoObjeto = await randomScrambleForEvent("clock");
        puzzleId = "clock";
    } else if (event == "Megaminx") {
        // Corregido el error tipográfico "randomScrowaveForEvent"
        algoritmoObjeto = await randomScrambleForEvent("minx");
        puzzleId = "megaminx";
    } else if (event == "Pyraminx") {
        algoritmoObjeto = await randomScrambleForEvent("pyram");
        puzzleId = "pyraminx";
    } else if (event == "FTO") {
        algoritmoObjeto = await randomScrambleForEvent("fto");
        puzzleId = "fto";
    }

    if (twistyPlayer) {
        twistyPlayer.puzzle = puzzleId;
    }

    return algoritmoObjeto ? algoritmoObjeto.toString() : "";
}

export async function scrambler() {
    let algoritmo = await generador();
    notacion.value = algoritmo;
    notacion.value = algoritmo
        .replace(/[\r\n]+/g, " ")
        .replace(/\s+/g, " ")
        .trim();

    const len = notacion.value.length;
    let fontSize;
    if (len < 25) fontSize = 22;
    else if (len < 55) fontSize = 18;
    else if (len < 100) fontSize = 15;
    else if (len < 160) fontSize = 13;
    else fontSize = 11;
    notacion.style.fontSize = `${fontSize}px`;

    notacion.style.height = 'auto';
    notacion.style.height = `${Math.max(notacion.scrollHeight, 40)}px`;

    if (twistyPlayer) {
        twistyPlayer.alg = notacion.value;
    }
}

// ESCUCHADOR EN TIEMPO REAL + AUTO-RESIZE: Solo actúa si el input NO está en readonly
if (notacion && twistyPlayer) {
    notacion.addEventListener("input", () => {
        if (!notacion.readOnly) {
            twistyPlayer.alg = notacion.value;
            notacion.style.height = 'auto';
            notacion.style.height = `${Math.max(notacion.scrollHeight, 40)}px`;
        }
    });

    // Bloquea el salto de línea al presionar Enter en el campo de notación
    notacion.addEventListener("keydown", (event) => {
        if (event.key === "Enter") {
            event.preventDefault();
        }
    });
}
