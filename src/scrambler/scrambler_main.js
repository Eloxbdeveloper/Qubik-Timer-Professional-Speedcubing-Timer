// Importa la función ejecutora que mapea los estados de pulsación del teclado (Espacio) para el cronómetro
import { eventosTimer } from "./timer.js";

// Importa el controlador periférico encargado de acoplar los clicks de la barra de herramientas del scramble
import { eventosScramble } from "./render.js";

// Importa el control de pantalla completa del visor principal (doble clic sobre .cubo)
import { initCubeFullscreen } from "./cube_fullscreen.js";

/*
 * Listener: 'DOMContentLoaded' sobre la ventana global (window)
 * Actúa como el orquestador principal de arranque de la aplicación. Garantiza que toda la estructura de nodos
 * HTML esté parseada y disponible en memoria antes de inyectar los escuchadores de eventos interactivos.
 */
window.addEventListener("DOMContentLoaded", () => {
    // Instancia e inicializa los controladores de escucha asincronos para el cronometro principal
    eventosTimer();

    // Acopla los listeners interactivos correspondientes a los botones de manipulacion del scramble (Copia, Nuevo, Edicion)
    eventosScramble();

    // Acopla el gesto de doble clic sobre .cubo para pantalla completa + panel de controles
    initCubeFullscreen();

    /* ======================================================================
     SECCION: CONTROLES RESPONSIVE MOVIL (HAMBURGER + BOTTOM SHEETS)
     ====================================================================== */

    const hamburgerBtn = document.querySelector(".hamburger-btn");
    const navBar = document.querySelector(".navbar");
    const contenedor = document.querySelector(".contenedor");
    const filaFront = document.querySelector(".fila_front");
    const promedios = document.querySelector(".promedios");
    const statsInline = document.querySelector(".stats-inline");

    // --- Hamburger: toggle sidebar off-canvas ---
    function openNav() {
        navBar?.classList.add("open");
        contenedor?.classList.add("nav-open");
        const overlay = document.createElement("div");
        overlay.classList.add("nav-overlay");
        overlay.addEventListener("click", closeNav);
        contenedor?.appendChild(overlay);

        document
            .querySelector(".js-open-donation-modal")
            ?.addEventListener("click", closeNav, { once: true });
        document
            .querySelector(".js-open-settings-modal")
            ?.addEventListener("click", closeNav, { once: true });
    }

    function closeNav() {
        navBar?.classList.remove("open");
        contenedor?.classList.remove("nav-open");
        contenedor?.querySelector(".nav-overlay")?.remove();
    }

    hamburgerBtn?.addEventListener("click", (e) => {
        e.stopPropagation();
        if (navBar?.classList.contains("open")) closeNav();
        else openNav();
    });

    // --- Bottom Sheet A (times) ---
    const sheetHandle = filaFront?.querySelector(".sheet-handle");

    function setSheetExpanded(isOpen) {
        sheetHandle?.setAttribute("aria-expanded", String(isOpen));
    }

    sheetHandle?.addEventListener("click", (e) => {
        e.stopPropagation();
        const isOpen = filaFront.classList.toggle("open");
        setSheetExpanded(isOpen);
    });

    sheetHandle?.addEventListener("keydown", (e) => {
        if (e.key === "Enter" || e.key === " ") {
            e.preventDefault();
            e.stopPropagation();
            const isOpen = filaFront.classList.toggle("open");
            setSheetExpanded(isOpen);
        }
    });

    // Compatibilidad: click en el área del handle sin .sheet-handle (fallback)
    filaFront?.addEventListener("click", function (e) {
        if (sheetHandle?.contains(e.target)) return;
        // Si existe handle, solo él controla el toggle
        if (sheetHandle) return;
        e.stopPropagation();
        const rect = this.getBoundingClientRect();
        const clickY = e.clientY - rect.top;
        const handleHeight = 44;
        if (clickY <= handleHeight) {
            const isOpen = this.classList.toggle("open");
            setSheetExpanded(isOpen);
        }
    });

    // --- Cerrar al hacer clic afuera ---
    document.addEventListener("click", function (e) {
        if (filaFront && !filaFront.contains(e.target)) {
            filaFront.classList.remove("open");
            setSheetExpanded(false);
        }
    });

    // --- Bottom Sheet B (stats) ---
    statsInline?.addEventListener("click", (e) => {
        e.stopPropagation();
        const isExpanded = promedios?.classList.contains("expanded");
        if (!isExpanded) {
            document.body.appendChild(promedios);
        } else {
            filaFront?.appendChild(promedios);
        }
        promedios?.classList.toggle("expanded");
    });

    promedios?.addEventListener("click", function (e) {
        e.stopPropagation();
        if (!this.classList.contains("expanded")) return;
        const rect = this.getBoundingClientRect();
        const clickY = e.clientY - rect.top;
        const handleHeight = 36;

        if (clickY <= handleHeight) {
            this.classList.remove("expanded");
            filaFront?.appendChild(promedios);
        }
    });

    document.addEventListener("click", () => {
        if (promedios?.classList.contains("expanded")) {
            promedios.classList.remove("expanded");
            filaFront?.appendChild(promedios);
        }
    });

    // --- Limpieza al salir del modo mobile (resize) ---
    const mobileMQ = window.matchMedia("(max-width: 1000px)");
    const resetMobileSheets = (e) => {
        if (e.matches) return;
        if (filaFront?.classList.contains("open")) {
            filaFront.classList.remove("open");
            setSheetExpanded(false);
        }
        if (promedios?.classList.contains("expanded")) {
            promedios.classList.remove("expanded");
            filaFront?.appendChild(promedios);
        }
    };
    if (mobileMQ.addEventListener)
        mobileMQ.addEventListener("change", resetMobileSheets);
    else mobileMQ.addListener(resetMobileSheets); // fallback Safari < 14

    // --- Quick Stats: sincronizar stats-inline con los promedios renderizados ---
    function updateQuickStats() {
        const singleH2 = document.querySelector(".dates h2:first-child");
        const mediaH2 = document.querySelector(".dates h2:last-child");
        const mo3El = document.querySelector(
            ".promedios_ao5:nth-child(1) .time_promedio",
        );
        const ao5El = document.querySelector(
            ".promedios_ao5:nth-child(2) .time_promedio",
        );
        const ao12El = document.querySelector(
            ".promedios_ao5:nth-child(3) .time_promedio",
        );

        const bestVal = document.querySelector(
            '.quick-stat[data-type="best"] .quick-stat-value',
        );
        const meanVal = document.querySelector(
            '.quick-stat[data-type="mean"] .quick-stat-value',
        );
        const mo3Val = document.querySelector(
            '.quick-stat[data-type="mo3"] .quick-stat-value',
        );
        const ao5Val = document.querySelector(
            '.quick-stat[data-type="ao5"] .quick-stat-value',
        );
        const ao12Val = document.querySelector(
            '.quick-stat[data-type="ao12"] .quick-stat-value',
        );

        if (singleH2 && bestVal)
            bestVal.textContent = singleH2.textContent.replace("Single: ", "");
        if (mediaH2 && meanVal)
            meanVal.textContent = mediaH2.textContent.replace("Mean: ", "");
        if (mo3El && mo3Val) mo3Val.textContent = mo3El.textContent;
        if (ao5El && ao5Val) ao5Val.textContent = ao5El.textContent;
        if (ao12El && ao12Val) ao12Val.textContent = ao12El.textContent;
    }

    // Observer: detecta cuando se renderizan los promedios en el DOM.
    // Los quick-stats solo son visibles en mobile (<=1000px), por lo que en
    // desktop el callback hace early-return para evitar trabajo innecesario.
    if (promedios) {
        const statsObserver = new MutationObserver(() => {
            if (!mobileMQ.matches) return;
            updateQuickStats();
        });
        statsObserver.observe(promedios, { childList: true, subtree: true });
    }

    // Sincronizacion unica al entrar al breakpoint movil: los promedios pueden
    // haber cambiado mientras stats-inline permanecio oculto en desktop.
    const syncQuickStats = (e) => {
        if (e.matches) updateQuickStats();
    };
    if (mobileMQ.addEventListener)
        mobileMQ.addEventListener("change", syncQuickStats);
    else mobileMQ.addListener(syncQuickStats); // fallback Safari < 14

    // Llamada inicial unicamente si arrancamos ya en mobile
    if (mobileMQ.matches) updateQuickStats();
});
