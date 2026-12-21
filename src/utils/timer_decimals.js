/**
 * Muestra los decimales del cronómetro en fuente pequeña.
 *
 * El timer escribe `.textContent` en muchos sitios, así que en lugar de tocar cada uno se
 * observa el nodo y se reenvuelven los decimales en un <span class="time__dec">. `textContent`
 * no cambia, de modo que las comparaciones del timer (p. ej. "0.00") siguen funcionando.
 * Solo está activo cuando el usuario lo enciende; apagado, el DOM queda como siempre.
 */
const DECIMALS = /^(.*?)(\.\d+)(.*)$/;
let observer = null;

function wrap(el) {
  const text = el.textContent;
  const match = DECIMALS.exec(text);
  if (!match) return;
  const [, head, decimals, tail] = match;
  const span = document.createElement("span");
  span.className = "time__dec";
  span.textContent = decimals;
  el.replaceChildren(document.createTextNode(head), span, document.createTextNode(tail));
}

/** @param {boolean} on */
export function setSmallDecimals(on, el = document.querySelector(".time")) {
  if (!el) return;
  const watch = () => observer.observe(el, { childList: true, characterData: true, subtree: true });
  if (on && !observer) {
    observer = new MutationObserver(() => {
      observer.disconnect(); // las mutaciones propias no se observan, así no hay bucle
      wrap(el);
      watch();
    });
    wrap(el);
    watch();
  } else if (!on && observer) {
    observer.disconnect();
    observer = null;
    el.textContent = el.textContent;
  }
}
