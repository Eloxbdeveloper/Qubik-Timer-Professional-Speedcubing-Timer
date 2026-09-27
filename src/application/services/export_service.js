import { buildExportPayload, EXPORT_FILENAME } from "../../domain/export/export_builder.js";

/**
 * Caso de uso: exportar toda la informacion del usuario a un archivo JSON.
 * No conoce ni IndexedDB ni el DOM; delega la persistencia en los servicios inyectados.
 */
export class ExportService {
  /** @type {import("./session_service.js").SessionService} */
  #sessionService;

  /** @type {import("./solve_service.js").SolveService} */
  #solveService;

  /** @type {import("./settings_service.js").SettingsService} */
  #settingsService;

  /**
   * @param {object} deps
   * @param {import("./session_service.js").SessionService} deps.sessionService
   * @param {import("./solve_service.js").SolveService} deps.solveService
   * @param {import("./settings_service.js").SettingsService} deps.settingsService
   */
  constructor({ sessionService, solveService, settingsService }) {
    this.#sessionService = sessionService;
    this.#solveService = solveService;
    this.#settingsService = settingsService;
  }

  /**
   * Recolecta todos los datos exportables y devuelve el contenido JSON listo
   * para ser descargado.
   *
   * @returns {Promise<{ filename: string, content: string }>}
   */
  async export() {
    const sessions = await this.#sessionService.listAll({ includeDeleted: true });
    const solves = [];

    for (const session of sessions) {
      const sessionSolves = await this.#solveService.listForSession(session.id, { includeDeleted: true });
      for (const solve of sessionSolves) {
        solves.push({
          id: solve.id,
          sessionId: solve.sessionId,
          event: solve.event,
          modality: solve.modality,
          sessionName: session.name,
          timeMs: solve.timeMs,
          scramble: solve.scramble,
          penalty: solve.penalty.value,
          createdAt: solve.createdAt,
          updatedAt: solve.updatedAt,
          isDeleted: solve.isDeleted,
          deletedAt: solve.deletedAt,
        });
      }
    }

    const payload = buildExportPayload({
      sessions: sessions.map((session) => ({
        id: session.id,
        event: session.event,
        modality: session.modality,
        name: session.name,
        createdAt: session.createdAt,
        updatedAt: session.updatedAt,
        isDeleted: session.isDeleted,
        deletedAt: session.deletedAt,
        isDefault: session.isDefault,
      })),
      solves,
      settings: {
        config: await this.#settingsService.exportConfig(),
        averagePrefs: await this.#settingsService.exportAveragePrefs(),
      },
    });

    return {
      filename: EXPORT_FILENAME,
      content: JSON.stringify(payload, null, 2),
    };
  }
}
