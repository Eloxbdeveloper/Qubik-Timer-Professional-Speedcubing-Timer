import { getContainer } from "./container.js";
import { hideSplash } from "../utils/splash.js";
import { loadActive, saveActive } from "../sessions/active.js";
import { syncSelects } from "../sessions/sessions.js";
import { crearPromedios } from "../averages/average_render.js";
import { refreshSolveList } from "../database/DB_render.js";
import { checkManualInput } from "../configuration/create_config_overlay.js";
import { refreshManualState } from "../scrambler/timer.js";
import { bindStackmatStatus, initStackmatFromConfig } from "../scrambler/stackmat_status.js";
import { EVENTS, MODALITY } from "../domain/constants.js";

/**
 * ARRANQUE DE LA APLICACIÓN (Boot):
 * - Migra la base legacy "registros" al container Dexie "qubik_timer".
 * - Aplica el seed de sesiones si la tabla está vacía (instalación nueva).
 * - Restaura (o inicializa) la sesión activa.
 * - Construye el panel de promedios, sincroniza los selectores, hidrata el
 *   historial y aplica la configuración del cronómetro.
 */
async function iniciarApp() {
    const container = getContainer();

    // Migración idempotente de la base legacy (no-op si ya se migró)
    const migracion = await container.migrationService.migrate();
    if (migracion.status === "failed") {
        console.error("Migración fallida:", migracion.error);
    }

    // Limpieza one-time de sesiones duplicadas causadas por versiones anteriores
    // (BUG-03) o provenientes de la migración legacy. Idempotente: si no hay
    // duplicados no realiza escrituras.
    await container.sessionService.mergeDuplicateSessions();

    // Seed de sesiones por defecto (solo si la tabla de sesiones está vacía)
    await container.sessionService.seedDefaults();

    // Restaura (o inicializa) la sesión activa persistida. Si no existe
    // (instalación nueva) o apuntaba a una sesión borrada en la limpieza,
    // activa la primera sesión del primer combo.
    let activo = await loadActive();
    if (activo) {
      try {
        await container.sessionService.assertSessionExists(activo.sessionId);
      } catch {
        activo = null;
      }
    }
    if (!activo) {
        const sesiones = await container.sessionService.listByCombo(
            EVENTS[0],
            MODALITY.STANDARD,
        );
        const primera = sesiones[0];
        if (primera) {
            activo = await saveActive({
                event: EVENTS[0],
                modality: MODALITY.STANDARD,
                sessionId: primera.id,
            });
        }
    }

    // Sincroniza los selectores sin recargar el historial todavía.
    await syncSelects({ skipReload: true });

    // Construye el panel de promedios antes de cargar solves.
    // Si el caché está vacío mostrará placeholders; refreshSolveList() lo
    // actualizará justo después. Esto evita que promedios_front() intente
    // escribir en nodos que aún no existen.
    await crearPromedios();

    // Carga el caché de estadísticas y renderiza la ventana inicial del historial
    // (una sola lectura de la sesión activa).
    await refreshSolveList();

    // Aplica la configuración persistida del cronómetro (modo manual, ocultar tiempo, inspección)
    await checkManualInput();
    await refreshManualState();

    // Stackmat: línea de estado y arranque de la captura si el modo está activo.
    bindStackmatStatus();
    // Sin await: pedir el micrófono no debe retrasar el arranque de la interfaz.
    container.settingsService
        .getConfig()
        .then(initStackmatFromConfig)
        .catch((error) => console.warn("Stackmat init failed:", error));

    // Mantiene la pantalla despierta mientras la app está visible y el usuario interactúa.
    const wakeLockService = container.wakeLockService;

    function ensureWakeLock() {
        wakeLockService.ensureActive().catch(() => {});
    }

    ensureWakeLock();

    ["pointerdown", "keydown", "touchstart", "click"].forEach((type) => {
        document.addEventListener(type, ensureWakeLock, { once: true, passive: true });
    });

    document.addEventListener("visibilitychange", () => {
        if (document.visibilityState === "visible") {
            ensureWakeLock();
        }
    });
}

iniciarApp()
    .catch((error) => {
        console.error("Error en el arranque:", error);
    })
    .finally(() => {
        // El arranque terminó: desvanece el splash de carga para que la
        // interfaz (panel de promedios incluido) sea interactiva.
        hideSplash();
    });
