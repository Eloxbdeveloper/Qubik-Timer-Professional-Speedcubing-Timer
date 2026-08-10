/**
 * Adaptador para leer archivos del navegador.
 * Promisifica FileReader para mantener el codigo de la UI limpio.
 */

/**
 * Lee un objeto File como texto.
 *
 * @param {File} file
 * @returns {Promise<string>}
 */
export function readFileAsText(file) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();

    reader.addEventListener("load", () => {
      resolve(/** @type {string} */ (reader.result));
    });

    reader.addEventListener("error", () => {
      reject(new Error(`Failed to read file: ${file.name}`));
    });

    reader.readAsText(file);
  });
}
