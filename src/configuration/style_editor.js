import { createSegmented } from "../utils/segmented.js";
import { PANEL_STYLES, PANEL_VARIABLES, fullStyleVars, matchPanelStyle } from "../domain/panel_styles.js";

const BLUR = "--panel-blur";
const RADIUS = "--radius-scale";
const SHADOW = "--shadow-scale";
const BORDER = "--border-scale";
const CORNERS = { Square: "0.2", Soft: null, Round: "1.5" };

function item(label, ...controls) {
  const row = document.createElement("div");
  row.classList.add("config-item");
  const text = document.createElement("span");
  text.classList.add("config-text");
  text.textContent = label;
  const box = document.createElement("span");
  box.classList.add("config-controls");
  box.append(...controls);
  row.append(text, box);
  return row;
}

/** Deslizador de porcentaje para una escala (1 = 100 %) con su botón de restablecer. */
function scaleControl(label, name, max, step, { onLive, onCommit, onReset }) {
  const input = document.createElement("input");
  input.type = "range";
  input.min = "0";
  input.max = String(max);
  input.step = String(step);
  input.classList.add("range-input");
  input.setAttribute("aria-label", label);
  const value = document.createElement("span");
  value.classList.add("config-text", "range-value");
  const reset = document.createElement("button");
  reset.type = "button";
  reset.classList.add("btn", "btn--ghost", "btn--sm");
  reset.textContent = "↺";
  reset.setAttribute("aria-label", `Reset ${label.toLowerCase()}`);
  input.addEventListener("input", () => {
    value.textContent = `${input.value}%`;
    onLive({ [name]: (Number(input.value) / 100).toString() });
  });
  input.addEventListener("change", () => onCommit());
  reset.addEventListener("click", () => onReset([name]));
  return {
    controls: [input, value, reset],
    set(scale) {
      input.value = String(Math.round(Number(scale) * 100));
      value.textContent = `${input.value}%`;
    },
  };
}

/** Entrada: valor guardado o null; salida: nombre de la opción cuyo valor coincide. */
function nameOf(table, matches) {
  return Object.keys(table).find((name) => matches(table[name])) ?? null;
}

/** Tarjetas con miniatura para elegir el estilo de panel: grupo de radio con flechas (una parada de tabulador). */
function createPanelStylePicker(onPick) {
  const group = document.createElement("div");
  group.classList.add("panel-styles");
  group.setAttribute("role", "radiogroup");
  group.setAttribute("aria-label", "Panel style");
  const cards = new Map();
  for (const style of PANEL_STYLES) {
    const card = document.createElement("button");
    card.type = "button";
    card.classList.add("theme-card", "panel-card");
    card.setAttribute("role", "radio");
    card.dataset.look = style.id;
    const preview = document.createElement("span");
    preview.classList.add("panel-card-preview");
    preview.setAttribute("aria-hidden", "true");
    const sample = document.createElement("span");
    sample.classList.add("panel-card-sample");
    sample.textContent = "10.42";
    preview.appendChild(sample);
    const name = document.createElement("span");
    name.classList.add("theme-card-name");
    name.textContent = style.label;
    const summary = document.createElement("span");
    summary.classList.add("theme-card-summary");
    summary.textContent = style.summary;
    card.append(preview, name, summary);
    card.addEventListener("click", () => onPick(style));
    cards.set(style.id, card);
    group.appendChild(card);
  }
  group.addEventListener("keydown", (e) => {
    const step = { ArrowRight: 1, ArrowDown: 1, ArrowLeft: -1, ArrowUp: -1 }[e.key];
    if (!step) return;
    const list = [...cards.values()];
    const next = list[(list.indexOf(document.activeElement) + step + list.length) % list.length];
    e.preventDefault();
    next.focus();
    next.click();
  });
  return {
    group,
    set(id) {
      for (const [key, card] of cards) {
        card.setAttribute("aria-checked", String(key === id));
        card.tabIndex = key === (id ?? "glass") ? 0 : -1;
      }
    },
  };
}

/**
 * Estilo de la interfaz: paneles (Glass, Tone, Outline), esquinas y desenfoque.
 * Mismo contrato que los otros editores. Si los valores no coinciden con un estilo
 * (p. ej. un tema importado), ninguna opción queda marcada.
 * @returns {{ nodes: HTMLElement[], refresh: () => void }}
 */
export function createStyleEditor({ getOverrides, onLive, onCommit, onReset }) {
  const title = document.createElement("div");
  title.classList.add("config-section-title");
  title.textContent = "Style";

  const picker = createPanelStylePicker((style) => {
    if (Object.keys(style.vars).length) {
      onLive(fullStyleVars(style));
      onCommit();
    } else {
      onReset(PANEL_VARIABLES);
    }
  });

  const cornerNames = Object.keys(CORNERS);
  const cornerSeg = createSegmented(cornerNames, { label: "Corners" });
  cornerSeg.addEventListener("change", () => {
    const scale = CORNERS[cornerSeg.value];
    if (scale) {
      onLive({ [RADIUS]: scale });
      onCommit();
    } else {
      onReset([RADIUS]);
    }
  });

  const blur = document.createElement("input");
  blur.type = "range";
  blur.min = "0";
  blur.max = "30";
  blur.step = "1";
  blur.classList.add("range-input");
  blur.setAttribute("aria-label", "Panel blur");
  const blurValue = document.createElement("span");
  blurValue.classList.add("config-text", "range-value");
  blur.addEventListener("input", () => {
    blurValue.textContent = `${blur.value}px`;
    onLive({ [BLUR]: blur.value });
  });
  blur.addEventListener("change", () => onCommit());

  const shadow = scaleControl("Shadows", SHADOW, 200, 5, { onLive, onCommit, onReset });
  const borders = scaleControl("Borders", BORDER, 300, 5, { onLive, onCommit, onReset });

  function refresh() {
    const o = getOverrides();
    const px = o[BLUR] ?? "14";
    const shade = o[SHADOW] ?? "1";
    picker.set(matchPanelStyle(o));
    cornerSeg.value = nameOf(CORNERS, (v) => (v ? v === o[RADIUS] : !(RADIUS in o))) ?? "";
    blur.value = px;
    blurValue.textContent = `${px}px`;
    shadow.set(shade);
    borders.set(o[BORDER] ?? "1");
  }

  return {
    nodes: [title, item("Panels"), picker.group, item("Corners", cornerSeg), item("Glass blur", blur, blurValue), item("Shadows", ...shadow.controls), item("Borders", ...borders.controls)],
    refresh,
  };
}
