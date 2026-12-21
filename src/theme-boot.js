// Aplica el tema guardado antes del primer pintado, para evitar el parpadeo del tema por defecto.
// Script clásico y síncrono: no puede importar módulos, así que repite una validación mínima.
// La fuente de verdad es config.theme en IndexedDB; src/utils/theme.js reescribe este espejo.
(function () {
  try {
    var saved = JSON.parse(localStorage.getItem("qubik-theme"));
    if (!saved || (saved.preset !== "dark" && saved.preset !== "light")) return;
    var root = document.documentElement;
    root.dataset.theme = saved.preset;
    var overrides = saved.overrides || {};
    Object.keys(overrides).forEach(function (name) {
      if (/^--[a-z0-9-]+$/.test(name) && /^(#[0-9a-fA-F]{6}|\d{1,2}(\.\d+)?|[A-Za-z0-9 ,"'-]{3,120})$/.test(overrides[name])) {
        root.style.setProperty(name, overrides[name]);
      }
    });
  } catch (e) {
    // Espejo ausente o dañado: se usa el tema por defecto.
  }
})();
