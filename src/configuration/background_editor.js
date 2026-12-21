import { getContainer } from "../core/container.js";
import { ACCEPTED_TYPES, BACKGROUND_KEY, BackgroundError, prepareBackground, showBackground } from "../utils/background_image.js";

const OPACITY = "--bg-image-opacity";
const DEFAULT_OPACITY = "0.25";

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
 * Imagen de fondo: elegir, quitar y opacidad. La imagen se guarda en IndexedDB (no en la
 * configuración); solo la opacidad es parte del tema.
 * @returns {{ nodes: HTMLElement[], refresh: () => void }}
 */
export function createBackgroundEditor({ getOverrides, onLive, onCommit, onReset }) {
  const repo = () => getContainer().settingsRepository;
  let hasImage = false;

  const title = document.createElement("div");
  title.classList.add("config-section-title");
  title.textContent = "Background image";

  const file = document.createElement("input");
  file.type = "file";
  file.accept = ACCEPTED_TYPES.join(",");
  file.hidden = true;

  const warn = document.createElement("div");
  warn.classList.add("config-warn");
  warn.setAttribute("role", "status");
  warn.hidden = true;

  const choose = document.createElement("button");
  choose.type = "button";
  choose.classList.add("btn", "btn--secondary", "btn--sm");
  choose.textContent = "Choose…";
  choose.addEventListener("click", () => file.click());

  const remove = document.createElement("button");
  remove.type = "button";
  remove.classList.add("btn", "btn--ghost", "btn--sm");
  remove.textContent = "Remove";

  const opacity = document.createElement("input");
  opacity.type = "range";
  opacity.min = "5";
  opacity.max = "100";
  opacity.step = "5";
  opacity.classList.add("range-input");
  opacity.setAttribute("aria-label", "Background image opacity");
  const opacityValue = document.createElement("span");
  opacityValue.classList.add("config-text", "range-value");
  opacity.addEventListener("input", () => {
    opacityValue.textContent = `${opacity.value}%`;
    onLive({ [OPACITY]: (Number(opacity.value) / 100).toString() });
  });
  opacity.addEventListener("change", () => onCommit());

  function sync() {
    remove.disabled = !hasImage;
    opacity.disabled = !hasImage;
    const pct = Math.round(Number(getOverrides()[OPACITY] ?? DEFAULT_OPACITY) * 100);
    opacity.value = String(pct);
    opacityValue.textContent = `${pct}%`;
  }

  file.addEventListener("change", async () => {
    const picked = file.files[0];
    file.value = "";
    if (!picked) return;
    warn.hidden = true;
    try {
      const blob = await prepareBackground(picked);
      await repo().set(BACKGROUND_KEY, blob);
      showBackground(blob);
      hasImage = true;
      sync();
    } catch (error) {
      if (!(error instanceof BackgroundError)) throw error;
      warn.textContent = error.message;
      warn.hidden = false;
    }
  });

  remove.addEventListener("click", async () => {
    await repo().remove(BACKGROUND_KEY);
    showBackground(null);
    hasImage = false;
    warn.hidden = true;
    onReset([OPACITY]);
  });

  async function refresh() {
    hasImage = (await repo().get(BACKGROUND_KEY)) != null;
    sync();
  }

  return {
    nodes: [title, item("Image", choose, remove, file), item("Opacity", opacity, opacityValue), warn],
    refresh,
  };
}
