import { createSegmented } from "../utils/segmented.js";

const SOLID = "--panel-solid";
const BLUR = "--panel-blur";
const RADIUS = "--radius-scale";
const SHADOW = "--shadow-scale";
const BORDER = "--border-scale";

/** Estilos de panel: cada uno es un par (opacidad, desenfoque). Vidrio es el predeterminado. */
const PANEL_STYLES = {
  Glass: null,
  Flat: { [SOLID]: "0.6", [BLUR]: "0", [SHADOW]: "0" },
  Solid: { [SOLID]: "1", [BLUR]: "0", [SHADOW]: "0" },
};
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

/**
 * Estilo de la interfaz: paneles (vidrio, plano, sólido), esquinas y desenfoque.
 * Mismo contrato que los otros editores. Si los valores no coinciden con un estilo
 * (p. ej. un tema importado), ninguna opción queda marcada.
 * @returns {{ nodes: HTMLElement[], refresh: () => void }}
 */
export function createStyleEditor({ getOverrides, onLive, onCommit, onReset }) {
  const title = document.createElement("div");
  title.classList.add("config-section-title");
  title.textContent = "Style";

  const styleNames = Object.keys(PANEL_STYLES);
  const styleSeg = createSegmented(styleNames, { label: "Panel style" });
  styleSeg.addEventListener("change", () => {
    const style = PANEL_STYLES[styleSeg.value];
    if (style) {
      onLive(style);
      onCommit();
    } else {
      onReset([SOLID, BLUR, SHADOW]);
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
    const solid = o[SOLID] ?? "0";
    const px = o[BLUR] ?? "14";
    const shade = o[SHADOW] ?? "1";
    const style = nameOf(PANEL_STYLES, (s) => (s ? s[SOLID] === solid && s[BLUR] === px && s[SHADOW] === shade : !(SOLID in o) && !(BLUR in o) && !(SHADOW in o)));
    styleSeg.value = style ?? "";
    cornerSeg.value = nameOf(CORNERS, (v) => (v ? v === o[RADIUS] : !(RADIUS in o))) ?? "";
    blur.value = px;
    blurValue.textContent = `${px}px`;
    shadow.set(shade);
    borders.set(o[BORDER] ?? "1");
  }

  return {
    nodes: [title, item("Panels", styleSeg), item("Corners", cornerSeg), item("Glass blur", blur, blurValue), item("Shadows", ...shadow.controls), item("Borders", ...borders.controls)],
    refresh,
  };
}
