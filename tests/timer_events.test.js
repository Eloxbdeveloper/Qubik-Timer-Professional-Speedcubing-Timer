/*
   TIMER EVENTS — Suite de regresión para la máquina de estados del cronómetro
   (src/scrambler/timer.js) enfocada en BUG-07 / TIM-06:

   El antiguo cerrojo temporal de 950 ms tras detener un solve "tragaba"
   silenciosamente las pulsaciones nuevas. El reemplazo es una guarda
   semántica (`ignoreNextRelease`) que solo descarta la liberación de la
   MISMA interacción que paró el timer.

   Estrategia:
   - jsdom carga el index.html real para satisfacer los queries de módulo.
   - Los módulos impuros (container, DB_render, averages, active,
     scrambler_engine, render) se mockean con mock.module ANTES de importar
     timer.js; los módulos puros (ui_state, time_format, constants) se usan
     reales.
   - mock.timers congela Date/setInterval/setTimeout: cada hold, solve y
     verificación de MIN_HOLD_MS avanza con tick() determinista.
*/

import { describe, it, beforeEach, afterEach, mock } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import path from "node:path";
import { JSDOM } from "jsdom";
import { MIN_HOLD_MS } from "../src/domain/constants.js";

/* =========================================================
   SETUP GLOBAL: jsdom + referencias DOM + stubs + mocks de módulo
   (se ejecuta una vez, antes de que timer.js se importe)
========================================================= */

const rootDir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const html = readFileSync(path.join(rootDir, "index.html"), "utf8");

const dom = new JSDOM(html, {
    url: "https://qubiktimer.com/",
    pretendToBeVisual: true,
});

globalThis.window = dom.window;
globalThis.document = dom.window.document;

const doc = dom.window.document;
const cronometro = doc.querySelector(".time");
const touchZone = doc.querySelector(".contenedor");
const ocultarEl = doc.querySelector(".ocultar");
const notacionEl = doc.querySelector(".notacion");
const btnRefresh = doc.querySelectorAll(".btn2")[0];

// Estado observable de los stubs
let scrambleClicks = 0;
btnRefresh.addEventListener("click", () => scrambleClicks++);
notacionEl.value = "R U R' U'";

/** Config simulada del settingsService (mutable entre tests). */
const configValues = {
    manualInput: false,
    hideTime: false,
    inspection: false,
};

/** Solves capturados vía solveService.addSolve (DTO de entrada). */
const addedSolves = [];

const containerStub = {
    settingsService: {
        getConfig: async () => ({ ...configValues }),
    },
    solveService: {
        addSolve: async (data) => {
            const solve = { id: `solve-${addedSolves.length + 1}`, ...data };
            addedSolves.push(solve);
            return solve;
        },
    },
};

// Los binds deben capturarse DESPUÉS de crear el DOM y ANTES de mock.module
mock.module(import.meta.resolve("../src/core/container.js"), {
    namedExports: {
        getContainer: () => containerStub,
    },
});

mock.module(import.meta.resolve("../src/sessions/active.js"), {
    namedExports: {
        getActiveCombo: () => ({ event: "3x3x3", modality: "normal" }),
        getActiveSessionId: () => "session-test",
    },
});

mock.module(import.meta.resolve("../src/database/DB_render.js"), {
    namedExports: {
        contenedor: touchZone,
        appendNewSolve: () => {},
        repaintSolveRow: () => {},
        removeSolveRow: () => {},
    },
});

mock.module(import.meta.resolve("../src/averages/session_stats_cache.js"), {
    namedExports: {
        getSessionStatsCache: () => ({ append: () => {} }),
    },
});

mock.module(import.meta.resolve("../src/averages/average_render.js"), {
    namedExports: {
        promedios_front: async () => {},
    },
});

mock.module(import.meta.resolve("../src/scrambler/render.js"), {
    namedExports: {
        menuScramble: doc.querySelectorAll(".btn2"),
        isEditable: false,
    },
});

mock.module(import.meta.resolve("../src/scrambler/scrambler_engine.js"), {
    namedExports: {
        notacion: notacionEl,
        scramblePendiente: () => false,
    },
});

// Importación dinámica: timer.js captura aquí los mocks ya instalados
const { eventosTimer, refreshManualState } = await import(
    "../src/scrambler/timer.js"
);

eventosTimer();

/* =========================================================
   HELPERS DE EVENTOS
========================================================= */

// El timer pinta con tokens CSS (var(--...)); jsdom los devuelve tal cual
const COLOR_IDLE = "var(--text-1)";
const COLOR_ARMED = "var(--danger)";
const COLOR_READY = "var(--state-ready)";
const COLOR_INSPECTION = "var(--state-hold)";
const COLOR_PLUS_TWO = "var(--state-penalty)";

// El reloj mockeado arranca en la época (0). Un timestamp 0 es falsy en el
// guard `presionInicio ? ... : 0` del código de producción, así que se adelanta
// el reloj un día completo antes de cada test para trabajar con valores realistas.
const EPOCH_OFFSET_MS = 86_400_000;

function keyDown(code = "Space", repeat = false) {
    doc.dispatchEvent(
        new dom.window.KeyboardEvent("keydown", {
            code,
            repeat,
            bubbles: true,
            cancelable: true,
        }),
    );
}

function keyUp(code = "Space") {
    doc.dispatchEvent(
        new dom.window.KeyboardEvent("keyup", { code, bubbles: true, cancelable: true }),
    );
}

function touchStart() {
    touchZone.dispatchEvent(
        new dom.window.Event("touchstart", { bubbles: true, cancelable: true }),
    );
}

function touchEnd() {
    touchZone.dispatchEvent(
        new dom.window.Event("touchend", { bubbles: true, cancelable: true }),
    );
}

/** Hold válido (>=MIN_HOLD_MS) + liberación -> deja el solve corriendo.
 *  Usa el borde inclusivo exacto: cubre `duracion >= MIN_HOLD_MS`. */
function startSolveKeystroke() {
    keyDown();
    mock.timers.tick(MIN_HOLD_MS);
    keyUp();
}

/** Presión sobre solve en curso (detiene y guarda) + liberación consumida. */
function stopSolveKeystroke() {
    keyDown();
    keyUp();
}

async function setConfig(patch) {
    Object.assign(configValues, patch);
    await refreshManualState();
}

/* =========================================================
   SUITE
========================================================= */

describe("timer events (BUG-07 / TIM-06)", () => {
    beforeEach(() => {
        mock.timers.enable({ apis: ["Date", "setInterval", "setTimeout"] });
        mock.timers.tick(EPOCH_OFFSET_MS);
    });

    afterEach(() => {
        // Aborta cualquier solve/inspección residual y libera pulsaciones a medias
        keyDown("Escape");
        keyUp();
        mock.timers.reset();
        addedSolves.length = 0;
        scrambleClicks = 0;
    });

    it("hold válido (>=MIN_HOLD_MS) arma y arranca el solve", () => {
        keyDown();
        assert.equal(cronometro.style.color, COLOR_ARMED);

        mock.timers.tick(MIN_HOLD_MS + 10);
        assert.equal(cronometro.style.color, COLOR_READY); // armado válido

        keyUp();
        assert.equal(corriendoTexto(), "0.00"); // solve iniciado

        mock.timers.tick(150);
        assert.equal(corriendoTexto(), "0.15"); // intervalo de actualización vivo

        keyDown("Escape"); // aborta sin guardar
    });

    it("parar el solve guarda el tiempo, aplica scramble nuevo y muestra el resultado", () => {
        startSolveKeystroke();
        mock.timers.tick(1000);

        keyDown(); // STOP: guarda + flag
        keyUp(); // libera y consume la guarda

        assert.equal(addedSolves.length, 1);
        assert.equal(addedSolves[0].timeMs, 1000); // truncado a centésimas
        assert.equal(addedSolves[0].penalty, null);
        assert.equal(addedSolves[0].scramble, "R U R' U'");
        assert.equal(addedSolves[0].sessionId, "session-test");
        assert.equal(scrambleClicks, 1);
        assert.equal(corriendoTexto(), "1.00");
    });

    it("BUG-07: una pulsación NUEVA inmediata tras parar arma el timer (antes se tragaba)", () => {
        startSolveKeystroke();
        mock.timers.tick(500);

        keyDown(); // stop + guarda pendiente de liberar
        keyUp(); // consume la guarda de la interacción anterior
        keyDown(); // NUEVA pulsación inmediata

        assert.equal(cronometro.style.color, COLOR_ARMED); // feedback visible al instante

        // Limpieza: soltar al instante es falso arranque y resetea
        keyUp();
        assert.equal(cronometro.style.color, COLOR_IDLE);
        assert.equal(addedSolves.length, 1);
    });

    it("BUG-07: la liberación TARDÍA de la pulsación que paró NO inicia otro solve", () => {
        startSolveKeystroke();
        mock.timers.tick(300);

        keyDown(); // stop (guarda solve #1, marca guarda)
        mock.timers.tick(600); // sigue presionado mucho más allá de cualquier umbral de hold
        keyUp(); // suelta tarde: debe CONSUMIRSE, no iniciar nada

        mock.timers.tick(400);
        assert.equal(addedSolves.length, 1); // ningún solve extra
        assert.equal(cronometro.style.color, COLOR_IDLE);
    });

    it("racha de 5 solves rápidos (~1 s) registra los 5 sin pérdidas ni duplicados", () => {
        for (let i = 0; i < 5; i++) {
            keyDown();
            mock.timers.tick(MIN_HOLD_MS + 10); // hold corto tipo cuber rápido
            keyUp(); // arranca solve i+1
            mock.timers.tick(1000); // dura ~1 s
            stopSolveKeystroke(); // para, guarda y consume guarda
        }

        assert.equal(addedSolves.length, 5);
        assert.deepEqual(
            addedSolves.map((solve) => solve.timeMs),
            [1000, 1000, 1000, 1000, 1000],
        );
        assert.equal(scrambleClicks, 5); // un scramble nuevo por solve, sin duplicados
    });

    it("event.repeat durante el solve NO lo detiene (mantener tecla no para)", () => {
        startSolveKeystroke();

        keyDown("Space", true); // auto-repeat del SO
        keyDown("Space", true);
        mock.timers.tick(200);

        assert.equal(corriendoTexto(), "0.20"); // siguió corriendo
        assert.equal(addedSolves.length, 0);

        keyDown(); // pulsación física real sí detiene
        keyUp();
        assert.equal(addedSolves.length, 1);
        assert.equal(addedSolves[0].timeMs, 200);
    });

    it("event.repeat tras parar NO re-arma el timer (sin rojo fantasma)", () => {
        startSolveKeystroke();
        mock.timers.tick(200);

        keyDown(); // stop
        keyDown("Space", true); // usuario aún manteniendo la tecla
        keyDown("Space", true);

        assert.equal(cronometro.style.color, COLOR_IDLE); // nunca se armó

        keyUp(); // consume guarda
        keyUp(); // sobrante inofensivo
        assert.equal(addedSolves.length, 1);
    });

    it("hold corto (<MIN_HOLD_MS) es falso arranque: resetea color y no guarda", () => {
        keyDown();
        assert.equal(cronometro.style.color, COLOR_ARMED);

        mock.timers.tick(100);
        keyUp();

        assert.equal(cronometro.style.color, COLOR_IDLE);
        assert.equal(addedSolves.length, 0);

        // Sanity: un hold completo posterior funciona normalmente
        startSolveKeystroke();
        mock.timers.tick(50);
        assert.equal(corriendoTexto(), "0.05");
        keyDown("Escape");
    });

    it("Escape aborta solve en curso sin guardar y limpia el estado", () => {
        startSolveKeystroke();
        mock.timers.tick(700);

        keyDown("Escape");
        assert.equal(corriendoTexto(), "0.00");
        assert.equal(cronometro.style.color, COLOR_IDLE);

        keyUp(); // liberación posterior no inicia nada
        mock.timers.tick(500);
        assert.equal(addedSolves.length, 0); // abortado, NO persistido
    });

    it("BUG-16: Escape durante el armado (rojo, <MIN_HOLD_MS) cancela el hold y restaura la UI", () => {
        keyDown();
        assert.equal(cronometro.style.color, COLOR_ARMED);
        assert.equal(ocultarEl.classList.contains("activo"), true);

        keyDown("Escape");
        assert.equal(cronometro.style.color, COLOR_IDLE);
        assert.equal(ocultarEl.classList.contains("activo"), false);

        keyUp(); // liberación posterior a la cancelación no inicia nada
        mock.timers.tick(400);
        assert.equal(addedSolves.length, 0);

        // Sanity: el estado interno quedó limpio; una pulsación nueva arma normal
        keyDown();
        assert.equal(cronometro.style.color, COLOR_ARMED);
        mock.timers.tick(100);
        keyUp(); // falso arranque intencional, resetea
        assert.equal(cronometro.style.color, COLOR_IDLE);
    });

    it("BUG-16: Escape durante el armado válido (verde, tecla aún apoyada) también cancela", () => {
        keyDown();
        mock.timers.tick(MIN_HOLD_MS + 10);
        assert.equal(cronometro.style.color, COLOR_READY); // verde = listo para disparar

        keyDown("Escape");
        assert.equal(cronometro.style.color, COLOR_IDLE);
        assert.equal(ocultarEl.classList.contains("activo"), false);

        // CRÍTICO: soltar Space tras la cancelación NO debe iniciar el solve
        keyUp();
        mock.timers.tick(500);
        assert.equal(addedSolves.length, 0);
    });

    it("BUG-16: tras cancelar con Escape un hold completo posterior arranca normalmente", () => {
        keyDown();
        mock.timers.tick(MIN_HOLD_MS + 10);
        keyDown("Escape");
        keyUp();
        assert.equal(addedSolves.length, 0);

        startSolveKeystroke(); // hold + liberación estándares
        assert.equal(corriendoTexto(), "0.00");
        mock.timers.tick(150);
        assert.equal(corriendoTexto(), "0.15");

        keyDown("Escape"); // limpieza final
    });

    it("overlay bloqueante intercepta el keyup, resetea la pulsación y no deja bloqueos residuales", () => {
        keyDown();
        assert.equal(cronometro.style.color, COLOR_ARMED); // armado

        const overlay = doc.createElement("div");
        overlay.classList.add("config-overlay");
        touchZone.appendChild(overlay);

        mock.timers.tick(100);
        keyUp(); // liberación con overlay abierto -> resetPressState
        assert.equal(cronometro.style.color, COLOR_IDLE);

        keyDown(); // con overlay abierto el keydown se ignora por completo
        assert.equal(cronometro.style.color, COLOR_IDLE);

        overlay.remove();
        keyDown(); // ya sin overlay, una pulsación nueva arma normalmente
        assert.equal(cronometro.style.color, COLOR_ARMED);

        keyUp(); // falso arranque instantáneo, resetea
        assert.equal(cronometro.style.color, COLOR_IDLE);
        assert.equal(ocultarEl.classList.contains("activo"), false);
    });

    it("touch: ciclo completo equivalente y arranque INMEDIATO del siguiente intento", () => {
        touchStart(); // arma
        assert.equal(cronometro.style.color, COLOR_ARMED);
        mock.timers.tick(MIN_HOLD_MS + 10);
        touchEnd(); // arranca
        assert.equal(corriendoTexto(), "0.00");

        mock.timers.tick(800);
        touchStart(); // para + guarda + marca guarda
        touchEnd(); // consume guarda
        assert.equal(addedSolves.length, 1);
        assert.equal(addedSolves[0].timeMs, 800);

        touchStart(); // BUG-07 en táctil: nuevo toque inmediato debe armar
        assert.equal(cronometro.style.color, COLOR_ARMED);
        mock.timers.tick(MIN_HOLD_MS + 10);
        touchEnd(); // arranca el segundo solve
        assert.equal(corriendoTexto(), "0.00");

        keyDown("Escape"); // aborta el segundo solve sin guardar
    });

    it("modo manual ignora Space para cronometrar", async () => {
        await setConfig({ manualInput: true });
        try {
            keyDown();
            assert.notEqual(cronometro.style.color, COLOR_ARMED);
            keyUp();
            mock.timers.tick(400);
            assert.equal(addedSolves.length, 0);
        } finally {
            await setConfig({ manualInput: false });
        }
    });

    it("inspección WCA: preparación, +2 por exceder 15 s y guardado con penalización", async () => {
        await setConfig({ inspection: true });
        try {
            keyDown();
            assert.equal(cronometro.style.color, COLOR_ARMED);
            mock.timers.tick(MIN_HOLD_MS + 10);
            keyUp();
            assert.equal(corriendoTexto(), "15"); // inspección activa
            assert.equal(cronometro.style.color, COLOR_INSPECTION);

            mock.timers.tick(15000); // agota los 15 s
            assert.equal(corriendoTexto(), "+2");
            assert.equal(cronometro.style.color, COLOR_PLUS_TWO);

            keyDown(); // preparando desde inspección
            assert.equal(cronometro.style.color, COLOR_READY);
            keyUp(); // dispara el solve
            assert.equal(corriendoTexto(), "0.00");

            mock.timers.tick(900);
            keyDown(); // stop: guarda con penalización +2
            keyUp();
            assert.equal(addedSolves.length, 1);
            assert.equal(addedSolves[0].penalty, "+2");
            assert.equal(addedSolves[0].timeMs, 900);
        } finally {
            await setConfig({ inspection: false });
        }
    });

    it("BUG-22: DNF a los 17s detiene el intervalo y no sigue actualizando", async () => {
        await setConfig({ inspection: true });
        try {
            keyDown();
            mock.timers.tick(MIN_HOLD_MS + 10);
            keyUp();
            assert.equal(corriendoTexto(), "15");

            mock.timers.tick(15000);
            assert.equal(corriendoTexto(), "+2");

            mock.timers.tick(1000); // 16s -> sigue +2
            assert.equal(corriendoTexto(), "+2");

            mock.timers.tick(1000); // 17s -> DNF
            assert.equal(corriendoTexto(), "DNF");
            assert.equal(cronometro.style.color, "var(--danger)");

            // Tras DNF el intervalo debe estar detenido: ticks posteriores no alteran UI
            mock.timers.tick(5000);
            assert.equal(corriendoTexto(), "DNF");
            assert.equal(cronometro.style.color, "var(--danger)");

            // Escape sigue limpiando correctamente tras DNF
            keyDown("Escape");
            assert.equal(corriendoTexto(), "0.00");
            assert.equal(cronometro.style.color, COLOR_IDLE);
        } finally {
            await setConfig({ inspection: false });
        }
    });

    it("BUG-22: tras DNF se puede iniciar el solve y guarda con penalización DNF", async () => {
        await setConfig({ inspection: true });
        try {
            keyDown();
            mock.timers.tick(MIN_HOLD_MS + 10);
            keyUp();
            mock.timers.tick(17000); // hasta DNF
            assert.equal(corriendoTexto(), "DNF");

            keyDown(); // preparar desde DNF
            assert.equal(cronometro.style.color, COLOR_READY);
            keyUp(); // dispara solve
            assert.equal(corriendoTexto(), "0.00");

            mock.timers.tick(600);
            keyDown();
            keyUp();
            assert.equal(addedSolves.length, 1);
            assert.equal(addedSolves[0].penalty, "DNF");
            assert.equal(addedSolves[0].timeMs, 600);
        } finally {
            await setConfig({ inspection: false });
        }
    });

    it("BUG-22: tras DNF el intervalo no queda activo y una nueva inspección cuenta normal", async () => {
        await setConfig({ inspection: true });
        try {
            keyDown();
            mock.timers.tick(MIN_HOLD_MS + 10);
            keyUp();
            mock.timers.tick(17000);
            assert.equal(corriendoTexto(), "DNF");

            keyDown("Escape");
            assert.equal(corriendoTexto(), "0.00");

            // Nueva inspección debe arrancar limpia desde 15
            keyDown();
            mock.timers.tick(MIN_HOLD_MS + 10);
            keyUp();
            assert.equal(corriendoTexto(), "15");
            mock.timers.tick(1000);
            assert.equal(corriendoTexto(), "14");
            mock.timers.tick(1000);
            assert.equal(corriendoTexto(), "13");
        } finally {
            await setConfig({ inspection: false });
        }
    });

    it("BUG-22: antes del DNF la cuenta regresiva funciona normal (15..1, +2)", async () => {
        await setConfig({ inspection: true });
        try {
            keyDown();
            mock.timers.tick(MIN_HOLD_MS + 10);
            keyUp();
            assert.equal(corriendoTexto(), "15");
            mock.timers.tick(1000);
            assert.equal(corriendoTexto(), "14");
            mock.timers.tick(13000);
            assert.equal(corriendoTexto(), "1");
            mock.timers.tick(1000);
            assert.equal(corriendoTexto(), "+2");
            mock.timers.tick(500);
            assert.equal(corriendoTexto(), "+2");
        } finally {
            await setConfig({ inspection: false });
        }
    });
});

/** Texto visible del cronómetro (única ventana observable del estado interno). */
function corriendoTexto() {
    return cronometro.textContent;
}
