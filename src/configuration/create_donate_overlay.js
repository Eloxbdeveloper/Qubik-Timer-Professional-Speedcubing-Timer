import { contenedor } from "../database/DB_render.js";

// Selección de elementos interactivos del menú lateral o barra de navegación para el manejo de eventos
const donationButton = document.querySelector(".js-open-donation-modal");

/**
 * Crea e inyecta dinámicamente un modal/overlay interactivo en el DOM para la sección de donaciones.
 * Renderiza la opción de pago PayPal
 * y gestiona su propia destrucción al cerrar la interfaz.
 */
export function createDonateOverlay() {
    const donateOverlayExists = contenedor.querySelector(".donate-overlay");
    const configOverlayExists = contenedor.querySelector(
        ".config-overlay:not(.donate-overlay)",
    );
    if (configOverlayExists) configOverlayExists.remove();
    if (donateOverlayExists) return;
    // Capa de fondo oscura/translúcida que bloquea la interacción con el temporizador principal
    const overlay = document.createElement("div");
    overlay.classList.add("config-overlay", "donate-overlay");

    // Tarjeta central contenedora de la información física del modal
    const card = document.createElement("div");
    card.classList.add("config-card", "donate-card");

    // Botón de cierre superior derecho (Manejo de accesibilidad básica)
    const btnClose = document.createElement("button");
    btnClose.classList.add("btn", "btn--ghost", "btn--icon", "btn-close");
    btnClose.textContent = "×";
    btnClose.setAttribute("aria-label", "Close");

    // Espacio visual superior destinado al banner estético de la marca
    const banner = document.createElement("div");
    banner.classList.add("banner");
    const bannerDark = document.createElement("img");
    bannerDark.classList.add("banner__logo", "banner__logo--dark");
    bannerDark.src = new URL("../images/brand-banner-dark.svg", import.meta.url).href;
    bannerDark.alt = "";
    bannerDark.setAttribute("aria-hidden", "true");
    const bannerLight = document.createElement("img");
    bannerLight.classList.add("banner__logo", "banner__logo--light");
    bannerLight.src = new URL("../images/brand-banner-light.svg", import.meta.url).href;
    bannerLight.alt = "";
    bannerLight.setAttribute("aria-hidden", "true");
    banner.append(bannerDark, bannerLight);

    const title = document.createElement("h2");
    title.classList.add("donate-title");
    title.textContent = "Support Qubik Timer";

    // Texto informativo que detalla el propósito de la recaudación para la comunidad
    const text = document.createElement("p");
    text.classList.add("text_donate");
    text.textContent =
        "Qubik Timer is an independent project created for the speedcubing community. Therefore, donations help maintain development, add new features, and continue the growth of speedcubing in Latin America.";

    // Contenedor central de la opción PayPal
    const qrContainer = document.createElement("div");
    qrContainer.classList.add("qr_container");

    const paypalMethod = document.createElement("div");
    paypalMethod.classList.add("donate_method");

    const qrInternational = document.createElement("div");
    qrInternational.classList.add("qr_international");

    const paypalText = document.createElement("span");
    paypalText.textContent = "PayPal";

    paypalMethod.appendChild(qrInternational);
    paypalMethod.appendChild(paypalText);

    // Ensamble de la opción de recaudo
    qrContainer.appendChild(paypalMethod);

    // Construcción jerárquica de la tarjeta informativa
    card.appendChild(btnClose);
    card.appendChild(banner);
    card.appendChild(title);
    card.appendChild(text);
    card.appendChild(qrContainer);

    // Integración final del árbol de nodos en el DOM
    overlay.appendChild(card);
    contenedor.appendChild(overlay);

    overlay.addEventListener("click", (e) => {
        if (e.target === overlay) {
            overlay.remove();
        }
        e.stopPropagation();
    });
    // Despachador de evento de cierre: Remueve por completo el overlay del árbol de nodos para liberar memoria
    btnClose.addEventListener("click", () => {
        overlay.remove();
    });
}

// CONTROLADORES DE EVENTOS DE LA APLICACIÓN (LISTENERS):

// Asigna el disparador del modal al botón o etiqueta correspondiente de donación
donationButton.addEventListener("click", createDonateOverlay);
