import { generador, scrambler } from "./scrambler_engine.js";
import { cubo } from "./cube_render.js";
import { select_categoria } from "../sessions/sessions.js";

const notacion = document.querySelector(".notacion");
notacion.readOnly = true;
export let checked = false;
export const menuScramble = document.querySelectorAll(".btn2");

export function eventosScramble() {
    
    // === Botón 1: Generación de un nuevo Scramble (Refrescar) ===
    menuScramble[0].addEventListener("click", async () => {
        await scrambler(); // Ejecuta el scrambler para actualizar el textarea y el twisty-player
    });

    // === Listener para cambios en la categoría ===

    // === Botón 2: Activar / Conmutar modo de Edición Manual ===
    menuScramble[1].addEventListener("click", () => {
        checked = !checked;
        notacion.readOnly = !checked;
        if (checked) {
            notacion.focus();
            notacion.classList.add("borde_textarea");
        } else {
            notacion.blur();
            notacion.classList.remove("borde_textarea");
        }
    });

    // === Botón 3: Copiar la combinación ===
    menuScramble[2].addEventListener("click", (e) => {
        if (notacion.value) {
            navigator.clipboard.writeText(notacion.value);
            const boton = e.currentTarget;
            boton.classList.add("animacion-copiado");
            setTimeout(() => boton.classList.remove("animacion-copiado"), 800);
        }
    });
}