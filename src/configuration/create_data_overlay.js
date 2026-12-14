import { contenedor } from "../database/DB_render.js";
import { getContainer } from "../core/container.js";
import { downloadTextFile } from "../infrastructure/files/file_writer.js";
import { readFileAsText } from "../infrastructure/files/file_reader.js";
import { syncSelects } from "../sessions/sessions.js";
import { hideSplash, showSplash } from "../utils/splash.js";
import { refreshManualState, toggleManualUI } from "../scrambler/timer.js";
import { refreshAveragePrefsUI } from "../averages/average_render.js";

const dataButton = document.querySelector(".js-open-data-modal");

/**
 * Crea el modal de Importacion/Exportacion de datos.
 * Sigue el patron de createConfigOverlay: overlay + tarjeta con cierre por backdrop o X.
 */
export function createDataOverlay() {
  const existingOverlay = contenedor.querySelector(".data-overlay");
  if (existingOverlay) return;

  const overlay = document.createElement("div");
  overlay.classList.add("config-overlay", "data-overlay");

  const card = document.createElement("div");
  card.classList.add("config-card", "data-card");

  const btnClose = document.createElement("button");
  btnClose.classList.add("btn", "btn--ghost", "btn--icon", "btn-close");
  btnClose.textContent = "×";
  btnClose.setAttribute("aria-label", "Close");

  const title = document.createElement("div");
  title.classList.add("config-title");
  title.textContent = "Data";

  const scroll = document.createElement("div");
  scroll.classList.add("config-scroll");

  const resultBox = document.createElement("div");
  resultBox.classList.add("data-result");
  resultBox.style.display = "none";

  scroll.appendChild(buildExportSection(resultBox));
  scroll.appendChild(buildImportSection(resultBox));

  card.appendChild(btnClose);
  card.appendChild(title);
  card.appendChild(scroll);
  card.appendChild(resultBox);
  overlay.appendChild(card);
  contenedor.appendChild(overlay);

  overlay.addEventListener("click", (e) => {
    if (e.target === overlay) {
      overlay.remove();
    }
  });
  btnClose.addEventListener("click", () => overlay.remove());
}

function buildExportSection(resultBox) {
  const section = document.createElement("div");
  section.classList.add("data-section");

  const heading = document.createElement("h3");
  heading.classList.add("data-heading");
  heading.textContent = "Export";

  const description = document.createElement("p");
  description.classList.add("data-description");
  description.textContent = "Download a JSON backup with all your sessions, solves and settings.";

  const btnExport = document.createElement("button");
  btnExport.classList.add("btn");
  btnExport.textContent = "Download JSON";

  btnExport.addEventListener("click", async () => {
    showSplash("Exporting your data…");
    try {
      const { filename, content } = await getContainer().exportService.export();
      downloadTextFile(content, filename);
      showResult(resultBox, "Export downloaded successfully.", false);
    } catch (error) {
      showResult(resultBox, `Export failed: ${error.message}`, true);
    } finally {
      hideSplash();
    }
  });

  section.appendChild(heading);
  section.appendChild(description);
  section.appendChild(btnExport);

  return section;
}

function buildImportSection(resultBox) {
  const section = document.createElement("div");
  section.classList.add("data-section");

  const heading = document.createElement("h3");
  heading.classList.add("data-heading");
  heading.textContent = "Import";

  const description = document.createElement("p");
  description.classList.add("data-description");
  description.textContent = "Import a previously exported JSON file. Existing data is never overwritten or duplicated.";

  const fileInput = document.createElement("input");
  fileInput.type = "file";
  fileInput.accept = ".json,application/json";
  fileInput.classList.add("data-file-input");
  fileInput.id = "data-import-file";

  const fileLabel = document.createElement("label");
  fileLabel.htmlFor = "data-import-file";
  fileLabel.classList.add("btn");
  fileLabel.textContent = "Choose JSON file";

  const fileName = document.createElement("span");
  fileName.classList.add("data-file-name");
  fileName.textContent = "No file selected";

  fileInput.addEventListener("change", () => {
    const file = fileInput.files[0];
    fileName.textContent = file ? file.name : "No file selected";
  });

  const settingsRow = document.createElement("label");
  settingsRow.classList.add("data-checkbox-row");

  const settingsCheckbox = document.createElement("input");
  settingsCheckbox.type = "checkbox";
  settingsCheckbox.classList.add("data-checkbox");

  const settingsText = document.createElement("span");
  settingsText.textContent = "Import settings (merge with current)";

  settingsRow.appendChild(settingsCheckbox);
  settingsRow.appendChild(settingsText);

  const btnImport = document.createElement("button");
  btnImport.classList.add("btn", "btn--primary");
  btnImport.textContent = "Import JSON";

  btnImport.addEventListener("click", async () => {
    const file = fileInput.files[0];
    if (!file) {
      showResult(resultBox, "Please select a JSON file first.", true);
      return;
    }

    showSplash("Importing your data…");
    try {
      const content = await readFileAsText(file);
      const result = await getContainer().importService.import(content, {
        importSettings: settingsCheckbox.checked,
      });

      await syncSelects();

      // Resincroniza estado en memoria y UI con la configuración importada.
      // Reusa los mecanismos existentes (refreshManualState, toggleManualUI,
      // refreshAveragePrefsUI) para evitar desincronización sin recargar.
      if (settingsCheckbox.checked) {
        try {
          await refreshManualState();
          const config = await getContainer().settingsService.getConfig();
          toggleManualUI(config.manualInput === true);
          await refreshAveragePrefsUI();
        } catch (syncError) {
          console.warn("Settings UI sync after import failed:", syncError);
        }
      }

      const messages = [
        `Sessions: ${result.sessionsImported} imported, ${result.sessionsReused} reused, ${result.sessionsSkipped} skipped, ${result.sessionsDiscarded} discarded, ${result.sessionsDeleted} deleted, ${result.sessionsUpdated} updated.`,
        `Solves: ${result.solvesImported} imported, ${result.solvesSkipped} skipped, ${result.solvesDiscarded} discarded, ${result.solvesDeleted} deleted, ${result.solvesUpdated} updated.`,
      ];
      if (result.warnings.length > 0) {
        messages.push(...result.warnings);
      }
      showResult(resultBox, messages.join("\n"), false);
    } catch (error) {
      showResult(resultBox, `Import failed: ${error.message}`, true);
    } finally {
      hideSplash();
    }
  });

  section.appendChild(heading);
  section.appendChild(description);
  section.appendChild(fileInput);
  section.appendChild(fileLabel);
  section.appendChild(fileName);
  section.appendChild(settingsRow);
  section.appendChild(btnImport);

  return section;
}

function showResult(element, message, isError) {
  element.textContent = message;
  element.style.display = "block";
  element.classList.toggle("data-result--error", isError);
  element.classList.toggle("data-result--success", !isError);
}

if (dataButton) {
  dataButton.addEventListener("click", createDataOverlay);
}
