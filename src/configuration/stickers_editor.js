import { STICKER_GROUPS, stickerVar } from "../domain/stickers.js";
import { createSegmented } from "../utils/segmented.js";

const FACE_LABELS = { U: "Up", F: "Front", R: "Right", D: "Down", B: "Back", L: "Left", BB: "Back", BL: "Back left", BR: "Back right",
  C: "C", A: "A", E: "E", I: "I" };
const NOTES = { Cube: "NxN cubes, 2x2x2, Skewb and Square-1", Pyraminx: "Pyraminx (3D)", FTO: "FTO (3D)", Megaminx: "Megaminx (3D view only)" };

/**
 * Paletas de pegatinas: un grupo a la vez (Cube, Pyraminx, FTO, Megaminx), con ↺ por color y por grupo.
 * @returns {{ nodes: HTMLElement[], refresh: () => void }}
 */
export function createStickersEditor({ getOverrides, onLive, onCommit, onReset }) {
  const title = document.createElement("div");
  title.classList.add("config-section-title");
  title.textContent = "Stickers";

  const names = Object.keys(STICKER_GROUPS);
  const groupSeg = createSegmented(names, { label: "Puzzle" });
  const segRow = document.createElement("div");
  segRow.classList.add("config-item", "config-item--stack");
  segRow.append(groupSeg);

  const head = document.createElement("div");
  head.classList.add("config-item");
  const note = document.createElement("span");
  note.classList.add("config-text");
  const resetGroup = document.createElement("button");
  resetGroup.type = "button";
  resetGroup.classList.add("btn", "btn--ghost", "btn--sm");
  resetGroup.textContent = "Reset colors";
  head.append(note, resetGroup);

  const list = document.createElement("div");
  let group = names[0];

  function row(face) {
    const name = stickerVar(group, face);
    const item = document.createElement("div");
    item.classList.add("config-item");
    const label = document.createElement("span");
    label.classList.add("config-text");
    label.textContent = group === "Megaminx" ? face : (FACE_LABELS[face] ?? face);
    const input = document.createElement("input");
    input.type = "color";
    input.classList.add("color-input");
    input.setAttribute("aria-label", `${group} ${label.textContent} sticker color`);
    input.value = getOverrides()[name] ?? STICKER_GROUPS[group].defaults[face];
    input.addEventListener("input", () => onLive({ [name]: input.value }));
    input.addEventListener("change", () => onCommit());
    const reset = document.createElement("button");
    reset.type = "button";
    reset.classList.add("btn", "btn--ghost", "btn--sm");
    reset.textContent = "↺";
    reset.setAttribute("aria-label", `Reset ${label.textContent}`);
    reset.disabled = !(name in getOverrides());
    reset.addEventListener("click", () => onReset([name]));
    const controls = document.createElement("span");
    controls.classList.add("config-controls");
    controls.append(input, reset);
    item.append(label, controls);
    return item;
  }

  function refresh() {
    const faces = Object.keys(STICKER_GROUPS[group].defaults);
    note.textContent = NOTES[group];
    resetGroup.disabled = !faces.some((face) => stickerVar(group, face) in getOverrides());
    list.replaceChildren(...faces.map(row));
  }

  groupSeg.addEventListener("change", () => {
    group = groupSeg.value;
    refresh();
  });
  resetGroup.addEventListener("click", () =>
    onReset(Object.keys(STICKER_GROUPS[group].defaults).map((face) => stickerVar(group, face))),
  );

  return { nodes: [title, segRow, head, list], refresh };
}
