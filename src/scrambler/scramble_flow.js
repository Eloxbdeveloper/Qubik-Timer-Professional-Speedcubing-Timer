/**
 * Orquestación pura de la generación de scrambles.
 *
 * Centraliza el guard de secuencia (token monótono) y la lógica de cancelación
 * cooperativa. No depende del DOM, por lo que es testeable con node:test.
 *
 * Arquitectura:
 *   - createScrambleGuard(): token { seq, combo } + isCurrent().
 *   - createScrambleFlow(deps): expone solicitar(combo?) y estaPendiente().
 */

/** @param {{ event: string, modality: string }} combo */
export function comboKey(combo) {
    return `${combo.event}|${combo.modality}`;
}

/** @param {object|null} a @param {object|null} b @returns {boolean} */
export function sameCombo(a, b) {
    if (!a || !b) return false;
    return a.event === b.event && a.modality === b.modality;
}

/**
 * Guard de secuencia monótona.
 * @returns {{
 *   begin: (combo: {event: string, modality: string}) => {seq: number, combo: object, isCurrent(): boolean, markApplied(): void},
 *   isCurrent: (token: {seq: number}) => boolean,
 *   hasPending: () => boolean,
 * }}
 */
export function createScrambleGuard() {
    let seq = 0;
    let appliedSeq = 0;

    return {
        begin(combo) {
            const currentSeq = ++seq;
            return {
                seq: currentSeq,
                combo,
                isCurrent() {
                    return currentSeq === seq;
                },
                markApplied() {
                    if (currentSeq === seq) {
                        appliedSeq = currentSeq;
                    }
                },
            };
        },
        isCurrent(token) {
            return token != null && token.seq === seq;
        },
        hasPending() {
            return appliedSeq < seq;
        },
    };
}

/**
 * Crea el orquestador de generación de scrambles.
 *
 * @param {{
 *   generar: (combo: {event: string, modality: string}, token: {seq: number, isCurrent(): boolean}) => Promise<{algoritmo: string, usadoLocal: boolean}>,
 *   aplicar: (combo: {event: string, modality: string}, resultado: {algoritmo: string, usadoLocal: boolean}) => Promise<void>|void,
 *   mostrarPendiente: (combo: {event: string, modality: string}, token: {seq: number}) => void,
 *   getComboSeleccionado?: () => {event: string, modality: string}|null,
 *   getComboPorDefecto?: () => {event: string, modality: string},
 *   comboLabel?: (combo: {event: string, modality: string}) => string,
 * }} deps
 */
export function createScrambleFlow(deps) {
    const {
        generar,
        aplicar,
        mostrarPendiente,
        getComboSeleccionado,
        getComboPorDefecto = getComboSeleccionado,
        comboLabel = (combo) => combo.event,
    } = deps;

    const guard = createScrambleGuard();

    function validateCombo(combo) {
        if (!combo || typeof combo.event !== "string" || typeof combo.modality !== "string") {
            throw new Error("[scramble_flow] Combo inválido para generar scramble");
        }
    }

    async function solicitar(comboSolicitado) {
        const combo = comboSolicitado ?? getComboPorDefecto?.();
        validateCombo(combo);

        const token = guard.begin(combo);

        // Estado pendiente síncrono: siempre refleja la última solicitud.
        mostrarPendiente(combo, token);

        let resultado = { algoritmo: "", usadoLocal: false };
        try {
            resultado = await generar(combo, token);
        } catch (err) {
            console.error(
                `[scramble_flow] Error generando scramble para ${comboLabel(combo)}:`,
                err,
            );
            resultado = { algoritmo: "", usadoLocal: false };
        }

        // Gate 1: solo la última generación puede continuar.
        if (!token.isCurrent()) {
            console.debug(
                `[scramble_flow] Generación obsoleta descartada para ${comboLabel(combo)}`,
            );
            return;
        }

        // Gate 2 (defensa en profundidad): el combo visible debe coincidir con el snapshot.
        const seleccionado = getComboSeleccionado?.() ?? combo;
        if (!sameCombo(combo, seleccionado)) {
            console.warn(
                `[scramble_flow] Combo cambió mientras se generaba. ` +
                    `Snapshot: ${comboLabel(combo)}, seleccionado: ${comboLabel(seleccionado)}`,
            );
            return;
        }

        token.markApplied();
        await aplicar(combo, resultado);
    }

    function estaPendiente() {
        return guard.hasPending();
    }

    return {
        solicitar,
        estaPendiente,
        // Expuesto únicamente para tests unitarios.
        __guard: guard,
    };
}
