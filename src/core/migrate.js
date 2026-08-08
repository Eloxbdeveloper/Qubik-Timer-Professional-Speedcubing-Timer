import { getContainer } from "./container.js";

/**
 * Punto de entrada de la migración desde la base antigua "registros" a la
 * nueva "qubik_timer". Expuesto para la integración en el arranque (F4).
 * @returns {Promise<{ status: string, counts?: object, error?: string }>}
 */
export async function runMigration() {
  return getContainer().migrationService.migrate();
}
