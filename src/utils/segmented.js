/**
 * Switch segmentado (mismo aspecto que Current/Best).
 * Conserva el contrato de un <select>: propiedad `.value` y evento "change",
 * de modo que el código que ya escuchaba el select no cambia.
 */

/** Crea un switch con las opciones dadas (cada una es el texto y el valor). */
export function createSegmented(options, { className = "", label = "" } = {}) {
    const root = document.createElement("div");
    root.className = `seg ${className}`.trim();
    root.setAttribute("role", "tablist");
    if (label) root.setAttribute("aria-label", label);
    for (const opt of options) {
        const b = document.createElement("button");
        b.type = "button";
        b.className = "seg__item";
        b.setAttribute("role", "tab");
        b.dataset.value = opt;
        b.textContent = opt;
        root.append(b);
    }
    return initSegmented(root);
}

/** Da comportamiento de select a un contenedor `.seg` con botones `.seg__item[data-value]`. */
export function initSegmented(root) {
    const items = [...root.querySelectorAll(".seg__item")];
    let value =
        items.find((b) => b.classList.contains("active"))?.dataset.value ??
        items[0]?.dataset.value;

    const paint = () =>
        items.forEach((b) => {
            const on = b.dataset.value === value;
            b.classList.toggle("active", on);
            b.setAttribute("aria-selected", String(on));
        });

    Object.defineProperty(root, "value", {
        get: () => value,
        set: (v) => {
            value = v;
            paint();
        },
    });

    items.forEach((b) =>
        b.addEventListener("click", (e) => {
            e.stopPropagation(); // no dispara gestos del contenedor (p. ej. pantalla completa del cubo)
            if (b.dataset.value === value) return;
            root.value = b.dataset.value;
            root.dispatchEvent(new Event("change"));
        }),
    );

    paint();
    return root;
}
