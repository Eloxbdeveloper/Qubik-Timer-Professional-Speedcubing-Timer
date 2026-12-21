import { TIMER_FONTS } from "../domain/theme.js";
import { createSegmented } from "../utils/segmented.js";

const FONT = "--timer-font";
const SCALE = "--timer-scale";
const DECIMALS = "--timer-decimals-scale";
const SMALL_DECIMALS = "0.6";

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

/**
 * Ajustes del cronómetro: fuente, tamaño y decimales pequeños. Mismo contrato que
 * createColorEditor: avisa con onLive/onCommit/onReset y quien lo usa aplica y persiste.
 * @returns {{ nodes: HTMLElement[], refresh: () => void }}
 */
export function createTimerEditor({ getOverrides, onLive, onCommit, onReset }) {
  const title = document.createElement("div");
  title.classList.add("config-section-title");
  title.textContent = "Timer";

  const fontNames = Object.keys(TIMER_FONTS);
  const fontSeg = createSegmented(fontNames, { label: "Timer font" });
  fontSeg.addEventListener("change", () => {
    if (fontSeg.value === fontNames[0]) {
      onReset([FONT]);
    } else {
      onLive({ [FONT]: TIMER_FONTS[fontSeg.value] });
      onCommit();
    }
  });

  const size = document.createElement("input");
  size.type = "range";
  size.min = "60";
  size.max = "140";
  size.step = "5";
  size.classList.add("range-input");
  size.setAttribute("aria-label", "Timer size");
  const sizeValue = document.createElement("span");
  sizeValue.classList.add("config-text", "range-value");
  const sizeReset = document.createElement("button");
  sizeReset.type = "button";
  sizeReset.classList.add("btn", "btn--ghost", "btn--sm");
  sizeReset.textContent = "↺";
  sizeReset.setAttribute("aria-label", "Reset timer size");
  size.addEventListener("input", () => {
    sizeValue.textContent = `${size.value}%`;
    onLive({ [SCALE]: (Number(size.value) / 100).toString() });
  });
  size.addEventListener("change", () => onCommit());
  sizeReset.addEventListener("click", () => onReset([SCALE]));

  const decimalsSeg = createSegmented(["Off", "On"], { label: "Small decimals" });
  decimalsSeg.addEventListener("change", () => {
    if (decimalsSeg.value === "On") {
      onLive({ [DECIMALS]: SMALL_DECIMALS });
      onCommit();
    } else {
      onReset([DECIMALS]);
    }
  });

  function refresh() {
    const overrides = getOverrides();
    fontSeg.value = fontNames.find((name) => TIMER_FONTS[name] === overrides[FONT]) ?? fontNames[0];
    const pct = Math.round(Number(overrides[SCALE] ?? 1) * 100);
    size.value = String(pct);
    sizeValue.textContent = `${pct}%`;
    sizeReset.disabled = !(SCALE in overrides);
    decimalsSeg.value = DECIMALS in overrides ? "On" : "Off";
  }

  return {
    nodes: [title, item("Font", fontSeg), item("Size", size, sizeValue, sizeReset), item("Small decimals", decimalsSeg)],
    refresh,
  };
}
