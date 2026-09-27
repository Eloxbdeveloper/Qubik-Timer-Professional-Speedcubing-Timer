import { describe, it, beforeEach } from "node:test";
import assert from "node:assert/strict";
import { JSDOM } from "jsdom";
import { mostrarModalConfirmacion, DELETE_TIME_TITLE } from "../src/database/confirm_modal.js";

describe("Modal de confirmación para eliminar tiempo", () => {
    let dom;
    let doc;

    beforeEach(() => {
        dom = new JSDOM(
            `<!DOCTYPE html><html><body><div class="contenedor"></div></body></html>`,
            {
                url: "https://qubiktimer.com/",
            },
        );
        doc = dom.window.document;
        globalThis.window = dom.window;
        globalThis.document = doc;
    });

    it("Renderiza la estructura completa del modal con título, detalle y botones", () => {
        mostrarModalConfirmacion({
            titulo: DELETE_TIME_TITLE,
            detalle: "12.34",
            mensaje: "This action cannot be undone.",
        });

        const overlay = doc.querySelector(".confirm-overlay");
        assert.ok(overlay, "El overlay debe existir en el DOM");
        assert.equal(overlay.getAttribute("role"), "dialog");
        assert.equal(overlay.getAttribute("aria-modal"), "true");

        const title = overlay.querySelector(".confirm-title");
        assert.equal(title.textContent, DELETE_TIME_TITLE);

        const detail = overlay.querySelector(".confirm-detail");
        assert.equal(detail.textContent, "12.34");

        const msg = overlay.querySelector(".confirm-msg");
        assert.equal(msg.textContent, "This action cannot be undone.");

        const btnCancel = overlay.querySelector(".btn_confirm_cancel");
        const btnConfirm = overlay.querySelector(".btn_confirm_delete");
        assert.ok(btnCancel, "Botón cancelar debe existir");
        assert.ok(btnConfirm, "Botón confirmar debe existir");
    });

    it("Confirmar con click en el botón de eliminar ejecuta onConfirm y cierra el modal", () => {
        let confirmado = false;
        let cancelado = false;

        mostrarModalConfirmacion({
            onConfirm: () => {
                confirmado = true;
            },
            onCancel: () => {
                cancelado = true;
            },
        });

        const btnConfirm = doc.querySelector(".btn_confirm_delete");
        btnConfirm.click();

        assert.equal(confirmado, true);
        assert.equal(cancelado, false);
        assert.equal(doc.querySelector(".confirm-overlay"), null);
    });

    it("Cancelar con click en el botón cancelar ejecuta onCancel y cierra el modal", () => {
        let confirmado = false;
        let cancelado = false;

        mostrarModalConfirmacion({
            onConfirm: () => {
                confirmado = true;
            },
            onCancel: () => {
                cancelado = true;
            },
        });

        const btnCancel = doc.querySelector(".btn_confirm_cancel");
        btnCancel.click();

        assert.equal(confirmado, false);
        assert.equal(cancelado, true);
        assert.equal(doc.querySelector(".confirm-overlay"), null);
    });

    it("Click en el overlay fuera de la tarjeta cancela y cierra", () => {
        let cancelado = false;

        mostrarModalConfirmacion({
            onCancel: () => {
                cancelado = true;
            },
        });

        const overlay = doc.querySelector(".confirm-overlay");
        overlay.click();

        assert.equal(cancelado, true);
        assert.equal(doc.querySelector(".confirm-overlay"), null);
    });

    it("Presionar Enter en el teclado confirma y cierra el modal", () => {
        let confirmado = false;

        mostrarModalConfirmacion({
            onConfirm: () => {
                confirmado = true;
            },
        });

        dom.window.dispatchEvent(
            new dom.window.KeyboardEvent("keydown", {
                key: "Enter",
                code: "Enter",
                bubbles: true,
            }),
        );

        assert.equal(confirmado, true);
        assert.equal(doc.querySelector(".confirm-overlay"), null);
    });

    it("Presionar Esc en el teclado cancela y cierra el modal", () => {
        let cancelado = false;

        mostrarModalConfirmacion({
            onCancel: () => {
                cancelado = true;
            },
        });

        dom.window.dispatchEvent(
            new dom.window.KeyboardEvent("keydown", {
                key: "Escape",
                code: "Escape",
                bubbles: true,
            }),
        );

        assert.equal(cancelado, true);
        assert.equal(doc.querySelector(".confirm-overlay"), null);
    });
});
