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
    textoCancelar = "Cancel",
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

    // Ícono de advertencia / eliminación
    const iconContainer = document.createElement("div");
    iconContainer.className = "confirm-icon";
    iconContainer.innerHTML = `
    <svg class="icon" viewBox="0 -960 960 960" fill="currentColor">
      <path d="M280-120q-33 0-56.5-23.5T200-200v-520h-40v-80h200v-40h240v40h200v80h-40v520q0 33-23.5 56.5T680-120H280Zm400-600H280v520h400v-520ZM360-280h80v-360h-80v360Zm160 0h80v-360h-80v360ZM280-720v520-520Z"/>
    </svg>
  `;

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
    btnCancel.className = "btn_confirm btn_confirm_cancel";
    btnCancel.innerHTML = `${textoCancelar} <span class="confirm-key-hint">Esc</span>`;

    const btnConfirm = document.createElement("button");
    btnConfirm.type = "button";
    btnConfirm.className = "btn_confirm btn_confirm_delete";
    btnConfirm.innerHTML = `${textoConfirmar} <span class="confirm-key-hint">Enter</span>`;

    actionsEl.appendChild(btnCancel);
    actionsEl.appendChild(btnConfirm);

    card.appendChild(iconContainer);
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
