/**
 * Modal de confirmación estilizado para acciones destructivas (ej. eliminar solves).
 * Soporta confirmación con tecla Enter y cancelación con tecla Esc.
 */

let modalActivo = null;

export const DELETE_TIME_TITLE = "Delete time?";

export function mostrarModalConfirmacion({
    titulo = DELETE_TIME_TITLE,
    mensaje = "This action cannot be undone.",
    detalle = "",
    textoConfirmar = "Delete",
    textoCancelar = "Keep",
    onConfirm,
    onCancel,
} = {}) {
    // Si ya hay un modal abierto, cerrarlo limpiamente primero
    if (modalActivo) {
        modalActivo.cerrar(false);
    }

    const contenedor = document.querySelector(".contenedor") || document.body;

    // Overlay con clases para bloqueo y estilo
    const overlay = document.createElement("div");
    overlay.className = "overlay_card confirm-overlay";
    overlay.setAttribute("role", "dialog");
    overlay.setAttribute("aria-modal", "true");
    overlay.setAttribute("aria-labelledby", "confirm-modal-title");

    // Tarjeta central
    const card = document.createElement("div");
    card.className = "confirm-card";

    // Título
    const titleEl = document.createElement("h3");
    titleEl.id = "confirm-modal-title";
    titleEl.className = "confirm-title";
    titleEl.textContent = titulo;

    // Detalle (ej. tiempo "12.34" o "DNF")
    let detailEl = null;
    if (detalle) {
        detailEl = document.createElement("div");
        detailEl.className = "confirm-detail";
        detailEl.textContent = detalle;
    }

    // Mensaje
    const msgEl = document.createElement("p");
    msgEl.className = "confirm-msg";
    msgEl.textContent = mensaje;

    // Botones de acción
    const actionsEl = document.createElement("div");
    actionsEl.className = "confirm-actions";

    const btnCancel = document.createElement("button");
    btnCancel.type = "button";
    btnCancel.className = "btn btn_confirm btn_confirm_cancel";
    btnCancel.textContent = textoCancelar;

    const btnConfirm = document.createElement("button");
    btnConfirm.type = "button";
    btnConfirm.className = "btn btn--danger btn_confirm btn_confirm_delete";
    btnConfirm.textContent = textoConfirmar;

    actionsEl.appendChild(btnCancel);
    actionsEl.appendChild(btnConfirm);

    card.appendChild(titleEl);
    if (detailEl) card.appendChild(detailEl);
    card.appendChild(msgEl);
    card.appendChild(actionsEl);
    overlay.appendChild(card);

    function cerrar(ejecutarCancel = true) {
        window.removeEventListener("keydown", onKeydown, true);
        if (overlay.parentNode) {
            overlay.remove();
        }
        if (modalActivo?.overlay === overlay) {
            modalActivo = null;
        }
        if (ejecutarCancel && typeof onCancel === "function") {
            onCancel();
        }
    }

    function confirmar() {
        window.removeEventListener("keydown", onKeydown, true);
        if (overlay.parentNode) {
            overlay.remove();
        }
        if (modalActivo?.overlay === overlay) {
            modalActivo = null;
        }
        if (typeof onConfirm === "function") {
            onConfirm();
        }
    }

    function onKeydown(e) {
        if (e.key === "Escape" || e.code === "Escape") {
            e.preventDefault();
            e.stopPropagation();
            cerrar(true);
            return;
        }
        if (
            e.key === "Enter" ||
            e.code === "Enter" ||
            e.code === "NumpadEnter"
        ) {
            e.preventDefault();
            e.stopPropagation();
            confirmar();
            return;
        }
    }

    btnCancel.addEventListener("click", (e) => {
        e.stopPropagation();
        cerrar(true);
    });

    btnConfirm.addEventListener("click", (e) => {
        e.stopPropagation();
        confirmar();
    });

    // Click fuera de la tarjeta cierra y cancela
    overlay.addEventListener("click", (e) => {
        if (e.target === overlay) {
            e.stopPropagation();
            cerrar(true);
        }
    });

    // Escuchar teclado en fase de captura para intercepción inmediata
    window.addEventListener("keydown", onKeydown, true);

    modalActivo = { overlay, cerrar };

    contenedor.appendChild(overlay);

    // Foco inicial en el botón de confirmar para permitir Enter directo
    setTimeout(() => {
        try {
            btnConfirm.focus();
        } catch {}
    }, 30);
}
