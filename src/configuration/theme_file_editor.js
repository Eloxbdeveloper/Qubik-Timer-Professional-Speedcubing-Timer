import { getContainer } from "../core/container.js";
import { downloadTextFile } from "../infrastructure/files/file_writer.js";
import { ValidationError } from "../domain/errors.js";
import { THEME_FILE_NAME, buildThemeFile, parseThemeFile } from "../domain/theme_file.js";
import { BACKGROUND_KEY, BackgroundError, blobToDataUrl, dataUrlToBlob, showBackground } from "../utils/background_image.js";

/**
 * Exportar e importar el tema (colores, estilo, pegatinas e imagen de fondo) como un archivo JSON.
 * Importar valida todo antes de aplicar nada.
 * @returns {{ nodes: HTMLElement[], refresh: () => void }}
 */
export function createThemeFileEditor({ getTheme, onReplace }) {
  const repo = () => getContainer().settingsRepository;

  const row = document.createElement("div");
  row.classList.add("config-item");
  const label = document.createElement("span");
  label.classList.add("config-text");
  label.textContent = "Theme file";
  const box = document.createElement("span");
  box.classList.add("config-controls");

  const exportBtn = document.createElement("button");
  exportBtn.type = "button";
  exportBtn.classList.add("btn", "btn--secondary", "btn--sm");
  exportBtn.textContent = "Export";
  const importBtn = document.createElement("button");
  importBtn.type = "button";
  importBtn.classList.add("btn", "btn--secondary", "btn--sm");
  importBtn.textContent = "Import…";
  const file = document.createElement("input");
  file.type = "file";
  file.accept = "application/json,.json";
  file.hidden = true;
  box.append(exportBtn, importBtn, file);
  row.append(label, box);

  const notice = document.createElement("div");
  notice.classList.add("config-warn");
  notice.setAttribute("role", "status");
  notice.hidden = true;
  const say = (text) => {
    notice.textContent = text;
    notice.hidden = !text;
  };

  exportBtn.addEventListener("click", async () => {
    const blob = await repo().get(BACKGROUND_KEY);
    downloadTextFile(buildThemeFile(getTheme(), blob ? await blobToDataUrl(blob) : null), THEME_FILE_NAME);
    say("");
  });

  importBtn.addEventListener("click", () => file.click());
  file.addEventListener("change", async () => {
    const picked = file.files[0];
    file.value = "";
    if (!picked) return;
    try {
      const { theme, background } = parseThemeFile(await picked.text());
      const blob = background ? await dataUrlToBlob(background) : null; // valida la imagen antes de tocar nada
      if (background === null) await repo().remove(BACKGROUND_KEY);
      else if (blob) await repo().set(BACKGROUND_KEY, blob);
      if (background !== undefined) showBackground(blob);
      await onReplace(theme);
      say("Theme imported.");
    } catch (error) {
      if (!(error instanceof ValidationError || error instanceof BackgroundError)) throw error;
      say(`Not imported: ${error.message.replace(/\.$/, "")}.`);
    }
  });

  return { nodes: [row, notice], refresh() {} };
}
