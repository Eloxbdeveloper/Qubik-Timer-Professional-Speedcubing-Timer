import { test } from "node:test";
import assert from "node:assert/strict";

import {
    tieneErroresVendor,
    createNotacionErrorState,
} from "../src/scrambler/scramble_validation.js";

// Emula el classList de un elemento DOM real (Set + toggle con fuerza).
function fakeElemento() {
    const clases = new Set();
    return {
        classList: {
            toggle(nombre, fuerza) {
                if (fuerza === undefined) {
                    if (clases.has(nombre)) clases.delete(nombre);
                    else clases.add(nombre);
                } else if (fuerza) {
                    clases.add(nombre);
                } else {
                    clases.delete(nombre);
                }
            },
            contains: (nombre) => clases.has(nombre),
        },
    };
}

// Issues con la misma forma que emite la señal puzzleAlg del vendor.
const issuesInvalidos = { errors: ["Malformed alg: Error(...)"], warnings: [] };
const issuesValidos = { errors: [], warnings: [] };

test("tieneErroresVendor detecta errores del vendor", () => {
    assert.equal(tieneErroresVendor(issuesInvalidos), true);
});

test("tieneErroresVendor es false con issues válidos", () => {
    assert.equal(tieneErroresVendor(issuesValidos), false);
});

test("tieneErroresVendor es false solo con warnings", () => {
    assert.equal(
        tieneErroresVendor({ errors: [], warnings: ["Alg is non-canonical!"] }),
        false,
    );
});

test("tieneErroresVendor tolera null/undefined y errors ausente", () => {
    assert.equal(tieneErroresVendor(null), false);
    assert.equal(tieneErroresVendor(undefined), false);
    assert.equal(tieneErroresVendor({}), false);
});

test("sincronizar aplica notacion--error con entrada inválida en edición", () => {
    const elemento = fakeElemento();
    const estado = createNotacionErrorState({
        elemento,
        esEditable: () => true,
    });

    estado.sincronizar(issuesInvalidos);

    assert.equal(elemento.classList.contains("notacion--error"), true);
});

test("sincronizar retira notacion--error con entrada válida", () => {
    const elemento = fakeElemento();
    const estado = createNotacionErrorState({
        elemento,
        esEditable: () => true,
    });

    estado.sincronizar(issuesInvalidos);
    estado.sincronizar(issuesValidos);

    assert.equal(elemento.classList.contains("notacion--error"), false);
});

test("sincronizar nunca marca error fuera del modo edición", () => {
    const elemento = fakeElemento();
    const estado = createNotacionErrorState({
        elemento,
        esEditable: () => false,
    });

    estado.sincronizar(issuesInvalidos);

    assert.equal(elemento.classList.contains("notacion--error"), false);
});

test("sincronizar tolera issues nulos o indefinidos", () => {
    const elemento = fakeElemento();
    const estado = createNotacionErrorState({
        elemento,
        esEditable: () => true,
    });

    estado.sincronizar(null);
    estado.sincronizar(undefined);

    assert.equal(elemento.classList.contains("notacion--error"), false);
});

test("limpiar retira siempre el estado de error", () => {
    const elemento = fakeElemento();
    const estado = createNotacionErrorState({
        elemento,
        esEditable: () => true,
    });

    estado.sincronizar(issuesInvalidos);
    assert.equal(elemento.classList.contains("notacion--error"), true);

    estado.limpiar();
    assert.equal(elemento.classList.contains("notacion--error"), false);
});

test("flujo real: inválido marca, corrección recupera, salir de edición limpia", () => {
    const elemento = fakeElemento();
    let editable = true;
    const estado = createNotacionErrorState({
        elemento,
        esEditable: () => editable,
    });

    // El usuario escribe "R U" (válido).
    estado.sincronizar({ errors: [], warnings: [] });
    assert.equal(elemento.classList.contains("notacion--error"), false);

    // Escribe "X Y Z 123" (inválido): borde rojo.
    estado.sincronizar(issuesInvalidos);
    assert.equal(elemento.classList.contains("notacion--error"), true);

    // Corrige a "R U R' U'": sin error.
    estado.sincronizar(issuesValidos);
    assert.equal(elemento.classList.contains("notacion--error"), false);

    // Vuelve a fallar y sale del modo edición: limpiar lo retira.
    estado.sincronizar(issuesInvalidos);
    editable = false;
    estado.limpiar();
    assert.equal(elemento.classList.contains("notacion--error"), false);
});
