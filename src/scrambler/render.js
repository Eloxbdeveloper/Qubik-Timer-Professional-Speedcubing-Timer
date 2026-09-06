import {
    limpiarErrorNotacion,
    scrambler,
    scramblePendiente,
} from "./scrambler_engine.js";

const notacion = document.querySelector(".notacion");

notacion.readOnly = true;
export let isEditable = false;

// Colección de botones de control para el menú superior del scramble (Nuevo, Editar, Copiar)
export const menuScramble = document.querySelectorAll(".botones .btn2");

export function eventosScramble() {
    // === Botón 1: Generación de un nuevo Scramble (Refrescar) ===
    menuScramble[0].addEventListener("click", async () => {
        await scrambler(); // Ejecuta el scrambler para actualizar el textarea y el twisty-player
    });

    // === Listener para cambios en la categoría ===

    // === Botón 2: Activar / Conmutar modo de Edición Manual ===
    menuScramble[1].addEventListener("click", () => {
        // Alterna de forma lógica el estado binario de la bandera de edición
        isEditable = !isEditable;

        // Sincroniza la propiedad readOnly de la interfaz basándose en la flag invertida de 'isEditable'
        notacion.readOnly = !isEditable;
        notacion.classList.toggle("borde_textarea");
        if (isEditable)
            notacion.focus(); // Transfiere el foco del teclado directamente al campo de texto
        else {
            notacion.blur(); // Retira el foco del cursor del elemento actual
            limpiarErrorNotacion();
        }
    });

    // === Botón 3: Copiar la combinación ===
    menuScramble[2].addEventListener("click", (e) => {
        if (scramblePendiente()) return; // Evita copiar el placeholder.
        if (notacion.value) {
            navigator.clipboard.writeText(notacion.value);
            const boton = e.currentTarget;
            boton.classList.add("animacion-copiado");
            setTimeout(() => boton.classList.remove("animacion-copiado"), 800);
        }
    });
}

// Detectar clic fuera para desactivar edición
document.addEventListener("click", (e) => {
    if (!isEditable) return;

    // Verificamos si el clic NO fue en la notación y NO fue en ninguno de los botones del menú
    const clickEnNotacion = notacion.contains(e.target);
    const clickEnBotones = Array.from(menuScramble).some((btn) =>
        btn.contains(e.target),
    );

    if (!clickEnNotacion && !clickEnBotones) {
        isEditable = false;
        notacion.readOnly = true;
        notacion.classList.remove("borde_textarea");
        limpiarErrorNotacion();
        notacion.blur();
    }
});
