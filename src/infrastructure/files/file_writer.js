/**
 * Adaptador para escribir archivos en el navegador.
 * Aisla la logica de Blob, URL.createObjectURL y el click en un anchor.
 */

/**
 * Dispara la descarga de un archivo JSON en el navegador del usuario.
 *
 * @param {string} content Contenido textual del archivo.
 * @param {string} filename Nombre del archivo, incluyendo extension.
 */
export function downloadTextFile(content, filename) {
  const blob = new Blob([content], { type: "application/json" });
  const url = URL.createObjectURL(blob);

  const anchor = document.createElement("a");
  anchor.href = url;
  anchor.download = filename;
  anchor.style.display = "none";

  document.body.appendChild(anchor);
  anchor.click();

  document.body.removeChild(anchor);
  URL.revokeObjectURL(url);
}
