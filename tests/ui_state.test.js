import { test } from "node:test";
import assert from "node:assert/strict";

import {
    BLOCKING_OVERLAY_SELECTOR,
    hasOpenOverlay,
    hasOpenBottomSheet,
    isTimerKeyboardBlocked,
} from "../src/scrambler/ui_state.js";

// Emula un contenedor con un overlay cuyas clases son las reales del DOM.
// La consulta se resuelve contra el selector compartido, igual que en runtime.
function fakeContenedor({ overlayClasses = null, navOpen = false } = {}) {
    return {
        querySelector: (selector) => {
            if (!overlayClasses) return null;
            const selectors = selector.split(",").map((s) => s.trim());
            const match = selectors.some((s) =>
                overlayClasses.includes(s.slice(1)),
            );
            return match ? { classList: overlayClasses } : null;
        },
        classList: {
            contains: (clase) => clase === "nav-open" && navOpen,
        },
    };
}

function fakeDoc({ sheets = [] } = {}) {
    return {
        querySelector: (selector) => (sheets.includes(selector) ? {} : null),
    };
}

test("BLOCKING_OVERLAY_SELECTOR cubre los overlays existentes", () => {
    assert.ok(BLOCKING_OVERLAY_SELECTOR.includes(".config-overlay"));
    assert.ok(BLOCKING_OVERLAY_SELECTOR.includes(".overlay_card"));
});

test("hasOpenOverlay detecta Settings (solo .config-overlay)", () => {
    assert.equal(
        hasOpenOverlay(fakeContenedor({ overlayClasses: ["config-overlay"] })),
        true,
    );
});

test("hasOpenOverlay detecta Import/Export (.config-overlay.data-overlay)", () => {
    assert.equal(
        hasOpenOverlay(
            fakeContenedor({
                overlayClasses: ["config-overlay", "data-overlay"],
            }),
        ),
        true,
    );
});

test("hasOpenOverlay detecta Donate (.config-overlay.donate-overlay)", () => {
    assert.equal(
        hasOpenOverlay(
            fakeContenedor({
                overlayClasses: ["config-overlay", "donate-overlay"],
            }),
        ),
        true,
    );
});

test("hasOpenOverlay detecta cards de solve/estadísticas (.overlay_card)", () => {
    assert.equal(
        hasOpenOverlay(fakeContenedor({ overlayClasses: ["overlay_card"] })),
        true,
    );
});

test("hasOpenOverlay es false sin overlays abiertos", () => {
    assert.equal(hasOpenOverlay(fakeContenedor()), false);
});

test("hasOpenOverlay tolera contenedor nulo", () => {
    assert.equal(hasOpenOverlay(null), false);
});

test("hasOpenBottomSheet detecta fila_front abierta", () => {
    assert.equal(
        hasOpenBottomSheet(fakeDoc({ sheets: [".fila_front.open"] })),
        true,
    );
});

test("hasOpenBottomSheet detecta promedios expandidos", () => {
    assert.equal(
        hasOpenBottomSheet(fakeDoc({ sheets: [".promedios.expanded"] })),
        true,
    );
});

test("hasOpenBottomSheet es false sin sheets abiertas", () => {
    assert.equal(hasOpenBottomSheet(fakeDoc()), false);
});

test("isTimerKeyboardBlocked bloquea con isEditable activo", () => {
    assert.equal(
        isTimerKeyboardBlocked({
            contenedor: fakeContenedor(),
            doc: fakeDoc(),
            isEditable: true,
        }),
        true,
    );
});

test("isTimerKeyboardBlocked bloquea con nav abierto", () => {
    assert.equal(
        isTimerKeyboardBlocked({
            contenedor: fakeContenedor({ navOpen: true }),
            doc: fakeDoc(),
            isEditable: false,
        }),
        true,
    );
});

test("isTimerKeyboardBlocked bloquea con overlay abierto", () => {
    assert.equal(
        isTimerKeyboardBlocked({
            contenedor: fakeContenedor({
                overlayClasses: ["config-overlay", "data-overlay"],
            }),
            doc: fakeDoc(),
            isEditable: false,
        }),
        true,
    );
});

test("isTimerKeyboardBlocked bloquea con sheet abierta", () => {
    assert.equal(
        isTimerKeyboardBlocked({
            contenedor: fakeContenedor(),
            doc: fakeDoc({ sheets: [".promedios.expanded"] }),
            isEditable: false,
        }),
        true,
    );
});

test("isTimerKeyboardBlocked no bloquea sin estados interactivos", () => {
    assert.equal(
        isTimerKeyboardBlocked({
            contenedor: fakeContenedor(),
            doc: fakeDoc(),
            isEditable: false,
        }),
        false,
    );
});
