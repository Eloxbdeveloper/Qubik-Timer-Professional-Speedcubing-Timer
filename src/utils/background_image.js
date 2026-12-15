/**
 * Imagen de fondo del tema. Vive solo en este navegador (tabla `settings`, clave BACKGROUND_KEY)
 * y no entra en el respaldo general: solo viajará en el tema exportado.
 */
export const BACKGROUND_KEY = "themeBackground";
export const ACCEPTED_TYPES = ["image/png", "image/jpeg", "image/webp"];
export const MAX_BYTES = 8 * 1024 * 1024;
const MAX_SIDE = 1920;

/** Error con un mensaje apto para mostrar al usuario. */
export class BackgroundError extends Error {}

/** Comprueba tipo y tamaño antes de decodificar nada. */
export function checkBackgroundFile(file) {
  if (!ACCEPTED_TYPES.includes(file.type)) throw new BackgroundError("Use a PNG, JPEG or WebP image.");
  if (file.size > MAX_BYTES) throw new BackgroundError("The image is too large (8 MB maximum).");
}

/** Reduce la imagen a 1920 px de lado mayor y la recodifica a WebP (JPEG si no hay soporte). */
export async function prepareBackground(file) {
  checkBackgroundFile(file);
  let bitmap;
  try {
    bitmap = await createImageBitmap(file);
  } catch {
    throw new BackgroundError("That file is not a valid image.");
  }
  const scale = Math.min(1, MAX_SIDE / Math.max(bitmap.width, bitmap.height));
  const canvas = document.createElement("canvas");
  canvas.width = Math.round(bitmap.width * scale);
  canvas.height = Math.round(bitmap.height * scale);
  canvas.getContext("2d").drawImage(bitmap, 0, 0, canvas.width, canvas.height);
  bitmap.close();
  const blob = await new Promise((resolve) => canvas.toBlob(resolve, "image/webp", 0.82));
  if (!blob) throw new BackgroundError("The image could not be processed.");
  return blob;
}

/** Blob -> data URL (para el archivo de tema). */
export function blobToDataUrl(blob) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(reader.result);
    reader.onerror = () => reject(reader.error);
    reader.readAsDataURL(blob);
  });
}

/** data URL -> Blob, comprobando que el navegador la decodifica como imagen. */
export async function dataUrlToBlob(dataUrl) {
  const blob = await (await fetch(dataUrl)).blob();
  try {
    (await createImageBitmap(blob)).close();
  } catch {
    throw new BackgroundError("The background image in the file is not a valid image.");
  }
  return blob;
}

let layer = null;
let url = null;

/** Muestra el Blob como fondo (o quita el fondo con null). La opacidad sale de --bg-image-opacity. */
export function showBackground(blob) {
  if (url) URL.revokeObjectURL(url);
  url = null;
  if (!blob) {
    layer?.remove();
    layer = null;
    return;
  }
  if (!layer) {
    layer = document.createElement("div");
    layer.className = "theme-bg";
    layer.setAttribute("aria-hidden", "true");
    document.body.prepend(layer);
  }
  url = URL.createObjectURL(blob);
  layer.style.backgroundImage = `url("${url}")`;
}
