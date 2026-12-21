import { THEME_GALLERY, matchPreset, presetToTheme } from "../domain/theme_presets.js";
import { PANEL_STYLES } from "../domain/panel_styles.js";
import { createSegmented } from "../utils/segmented.js";

// Colores de las bases (Dark/Light no llevan ajustes): solo para dibujar su miniatura
const BASE_LOOK = {
  dark: { "--bg-mid": "#1a1a1a", "--panel": "#18181c", "--text-1": "#f1f1f1", "--accent": "#4d9bff", "--accent-ink": "#07111f" },
  light: { "--bg-mid": "#f3f3f0", "--panel": "#ffffff", "--text-1": "#15181d", "--accent": "#0b5fd6", "--accent-ink": "#ffffff" },
};
const GROUPS = [["dark", "Dark"], ["light", "Light"]];

/**
 * Galería de temas: tarjetas con miniatura para elegir uno y volver a él tras editarlo.
 * Se agrupan por estilo de panel y luego por base, y dos filtros acotan la lista. Elegir reemplaza el tema
 * entero (la imagen de fondo no se toca). Es un grupo de radio con flechas sobre las tarjetas visibles:
 * una sola parada de tabulador.
 * @returns {{ nodes: HTMLElement[], refresh: () => void }}
 */
export function createThemesGallery({ getTheme, onReplace }) {
  let lastId = matchPreset(getTheme()) ?? getTheme().preset; // último elegido, para "Restore preset"

  const status = document.createElement("div");
  status.classList.add("config-item");
  const statusText = document.createElement("span");
  statusText.classList.add("config-text");
  statusText.setAttribute("role", "status");
  const restore = document.createElement("button");
  restore.type = "button";
  restore.classList.add("btn", "btn--secondary", "btn--sm");
  restore.textContent = "Restore preset";
  status.append(statusText, restore);

  const grid = document.createElement("div");
  grid.classList.add("theme-gallery");
  grid.setAttribute("role", "radiogroup");
  grid.setAttribute("aria-label", "Themes");

  const styleLabel = Object.fromEntries(PANEL_STYLES.map((s) => [s.id, s.label]));
  const filters = document.createElement("div");
  filters.classList.add("theme-filters");
  const styleFilter = createSegmented(["All", ...PANEL_STYLES.map((s) => s.label)], { label: "Filter by panel style" });
  const baseFilter = createSegmented(["All", "Dark", "Light"], { label: "Filter by base" });
  filters.append(styleFilter, baseFilter);

  const cards = new Map();
  const groups = [];
  for (const style of PANEL_STYLES) for (const [base, heading] of GROUPS) {
    const entries = THEME_GALLERY.filter((p) => p.style === style.id && p.base === base);
    if (!entries.length) continue;
    const title = document.createElement("div");
    title.classList.add("config-section-title", "theme-gallery-title");
    title.textContent = `${style.label} · ${heading}`;
    grid.appendChild(title);
    const group = { style: style.id, base, title, cards: [] };
    groups.push(group);
    for (const entry of entries) {
      const look = { ...BASE_LOOK[base], ...entry.overrides };
      const card = document.createElement("button");
      card.type = "button";
      card.classList.add("theme-card");
      card.setAttribute("role", "radio");
      card.dataset.id = entry.id;
      for (const name of ["--bg-mid", "--panel", "--text-1", "--accent", "--accent-ink"]) card.style.setProperty("--pv" + name.slice(1), look[name]);

      const preview = document.createElement("span");
      preview.classList.add("theme-preview");
      preview.setAttribute("aria-hidden", "true");
      const panel = document.createElement("span");
      panel.classList.add("theme-preview-panel");
      const time = document.createElement("span");
      time.classList.add("theme-preview-time");
      time.textContent = "10.42";
      const pill = document.createElement("span");
      pill.classList.add("theme-preview-pill");
      panel.append(time, pill);
      preview.appendChild(panel);

      const name = document.createElement("span");
      name.classList.add("theme-card-name");
      name.textContent = entry.label;
      const summary = document.createElement("span");
      summary.classList.add("theme-card-summary");
      summary.textContent = entry.summary;
      card.append(preview, name, summary);
      card.addEventListener("click", () => {
        lastId = entry.id;
        onReplace(presetToTheme(entry.id));
      });
      cards.set(entry.id, card);
      group.cards.push(card);
      grid.appendChild(card);
    }
  }

  // Flechas: mueven el foco y eligen, como un grupo de radio
  grid.addEventListener("keydown", (e) => {
    const step = { ArrowRight: 1, ArrowDown: 1, ArrowLeft: -1, ArrowUp: -1 }[e.key];
    if (!step) return;
    const list = [...cards.values()].filter((c) => !c.hidden);
    const next = list[(list.indexOf(document.activeElement) + step + list.length) % list.length];
    e.preventDefault();
    next.focus();
    next.click();
  });

  restore.addEventListener("click", () => onReplace(presetToTheme(lastId)));

  // Una sola parada de tabulador: la tarjeta elegida si se ve, si no la primera visible
  function fixTabStop(current) {
    const visible = [...cards.values()].filter((c) => !c.hidden);
    const stop = visible.find((c) => c.dataset.id === (current ?? lastId)) ?? visible[0];
    for (const card of cards.values()) card.tabIndex = card === stop ? 0 : -1;
  }

  function applyFilter() {
    const wantStyle = styleFilter.value, wantBase = baseFilter.value.toLowerCase();
    for (const g of groups) {
      const show = (wantStyle === "All" || styleLabel[g.style] === wantStyle) && (wantBase === "all" || g.base === wantBase);
      g.title.hidden = !show;
      for (const card of g.cards) card.hidden = !show;
    }
    fixTabStop(matchPreset(getTheme()));
  }
  styleFilter.addEventListener("change", applyFilter);
  baseFilter.addEventListener("change", applyFilter);

  function refresh() {
    const current = matchPreset(getTheme());
    if (current) lastId = current;
    for (const [id, card] of cards) card.setAttribute("aria-checked", String(id === current));
    fixTabStop(current);
    const based = THEME_GALLERY.find((p) => p.id === lastId)?.label ?? "Dark";
    statusText.textContent = current ? `Theme: ${based}` : `Custom, based on ${based}`;
    restore.disabled = Boolean(current);
  }
  refresh();

  return { nodes: [status, filters, grid], refresh };
}
