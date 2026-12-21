import { contrastRatio, readableInk, rgbToHex } from "../domain/color.js";

/**
 * Filas del editor. `key` es la variable que se lee y se muestra; `companions`
 * calcula variables que deben cambiar con ella (p. ej. el texto sobre el acento).
 * `check` describe los avisos de contraste: contra qué fila y el mínimo WCAG.
 */
const ROWS = [
  { id: "text", label: "Text", key: "--text-1", check: { against: "bg", min: 4.5 } },
  { id: "bg", label: "Background", key: "--bg-mid" },
  { id: "panel", label: "Dialogs", key: "--panel", check: { against: "text", min: 4.5, text: true } },
  { id: "accent", label: "Accent and buttons", key: "--accent", companions: (hex) => ({ "--accent-ink": readableInk(hex) }), check: { against: "bg", min: 4.5 } },
  { id: "pb", label: "Best time", key: "--pb", check: { against: "bg", min: 4.5 } },
  { id: "success", label: "Success", key: "--success", check: { against: "bg", min: 4.5 } },
  { id: "danger", label: "Danger", key: "--danger", companions: (hex) => ({ "--danger-strong": hex, "--danger-ink": readableInk(hex) }), check: { against: "bg", min: 4.5 } },
  { id: "hold", label: "Timer: holding", key: "--state-hold", group: "Timer states", check: { against: "bg", min: 3 } },
  { id: "ready", label: "Timer: ready", key: "--state-ready", check: { against: "bg", min: 3 } },
  { id: "error", label: "Timer: error", key: "--state-error", check: { against: "bg", min: 3 } },
  { id: "penalty", label: "Timer: penalty", key: "--state-penalty", check: { against: "bg", min: 3 } },
];
const BY_ID = Object.fromEntries(ROWS.map((row) => [row.id, row]));
const CONFUSABLE = ["hold", "ready", "error"]; // estados que no deben distinguirse solo por matiz
// Pares cuyo contraste mínimo se impone al confirmar: por debajo la interfaz queda ilegible
// (incluido el propio botón de restablecer), así que el cambio se revierte.
const HARD_PAIRS = [["text", "bg"], ["text", "panel"]];
const HARD_MIN = 2.5;

const varsOf = (row) => [row.key, ...Object.keys(row.companions?.("#000000") ?? {})];

/** Color efectivo de una variable CSS como `#rrggbb` (resuelve var() mediante un nodo de prueba). */
function effectiveColor(probe, name) {
  probe.style.color = `var(${name})`;
  const [r, g, b] = getComputedStyle(probe).color.match(/[\d.]+/g).map(Number);
  return rgbToHex([r, g, b]);
}

/**
 * Editor de colores del tema. No guarda por sí mismo: avisa con `onLive` mientras el
 * usuario arrastra el selector y con `onCommit` al soltarlo; quien lo usa aplica y persiste.
 *
 * @param {{ getOverrides: () => Record<string,string>, onLive: (vars: object) => void,
 *           onCommit: () => void, onReset: (names: string[]) => void }} api
 * @returns {{ nodes: HTMLElement[], refresh: () => void }}
 */
export function createColorEditor({ getOverrides, onLive, onCommit, onReset }) {
  const probe = document.createElement("span");
  probe.style.display = "none";
  const nodes = [probe];
  const rows = new Map();
  const notices = new Map(); // id de fila -> mensaje de cambio revertido

  for (const row of ROWS) {
    if (row.group) {
      const title = document.createElement("div");
      title.classList.add("config-section-title");
      title.textContent = row.group;
      nodes.push(title);
    }
    const item = document.createElement("div");
    item.classList.add("config-item", "config-item--color");
    const text = document.createElement("span");
    text.classList.add("config-text");
    text.textContent = row.label;
    const input = document.createElement("input");
    input.type = "color";
    input.classList.add("color-input");
    input.setAttribute("aria-label", row.label);
    const reset = document.createElement("button");
    reset.type = "button";
    reset.classList.add("btn", "btn--ghost", "btn--sm");
    reset.textContent = "↺";
    reset.setAttribute("aria-label", `Reset ${row.label}`);
    const controls = document.createElement("span");
    controls.classList.add("config-controls");
    controls.append(input, reset);
    const warn = document.createElement("div");
    warn.classList.add("config-warn");
    warn.hidden = true;
    item.append(text, controls);
    nodes.push(item, warn);
    rows.set(row.id, { row, input, reset, warn });

    input.addEventListener("input", () => {
      notices.delete(row.id);
      onLive({ [row.key]: input.value, ...row.companions?.(input.value) });
      refresh(row.id);
    });
    input.addEventListener("change", () => {
      const unreadable = HARD_PAIRS.some(
        ([a, b]) => (a === row.id || b === row.id) && contrastRatio(currentValue(a), currentValue(b)) < HARD_MIN,
      );
      if (unreadable) {
        notices.set(row.id, "Not applied: the text would be unreadable. Restored the default.");
        onReset(varsOf(row));
        refresh();
      } else {
        onCommit();
      }
    });
    reset.addEventListener("click", () => {
      onReset(varsOf(row));
      refresh();
    });
  }

  const currentValue = (id) => effectiveColor(probe, BY_ID[id].key);

  /** Recalcula valores, estado de "restablecer" y avisos. `skipId` no reescribe el selector en uso. */
  function refresh(skipId) {
    if (!probe.isConnected) document.body.appendChild(probe);
    const overrides = getOverrides();
    const value = {};
    for (const { row, input, reset } of rows.values()) {
      value[row.id] = effectiveColor(probe, row.key);
      if (row.id !== skipId) input.value = value[row.id];
      reset.disabled = !varsOf(row).some((name) => name in overrides);
    }
    for (const { row, warn } of rows.values()) {
      const messages = [];
      if (row.check) {
        const ratio = contrastRatio(value[row.id], value[row.check.against]);
        if (ratio < row.check.min) {
          messages.push(
            row.check.text
              ? `Text is hard to read on this color (${ratio.toFixed(1)}:1)`
              : `Low contrast against the ${BY_ID[row.check.against].label.toLowerCase()} (${ratio.toFixed(1)}:1)`,
          );
        }
      }
      if (CONFUSABLE.includes(row.id)) {
        // Solo se avisa cuando el usuario cambió alguno: los valores por defecto son la convención del cronómetro.
        const touched = (id) => BY_ID[id].key in overrides;
        const similar = CONFUSABLE.filter(
          (id) => id !== row.id && (touched(id) || touched(row.id)) && contrastRatio(value[row.id], value[id]) < 1.4,
        );
        if (similar.length) {
          messages.push(`Too close in brightness to ${similar.map((id) => BY_ID[id].label.toLowerCase()).join(" and ")}`);
        }
      }
      if (notices.has(row.id)) messages.unshift(notices.get(row.id));
      warn.hidden = messages.length === 0;
      warn.textContent = messages.join(". ");
    }
  }

  return { nodes, refresh: () => refresh() };
}
