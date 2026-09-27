import { test } from "node:test";
import assert from "node:assert/strict";

import { formatTime, formatAverageTime } from "../src/utils/solve_format.js";
import { formatMsToTime, parseManualEntry, parseToMs } from "../src/utils/time_format.js";

// Helpers de conversión
const ms = (h, m, s, cs = 0) => ((h * 3600 + m * 60 + s) * 1000 + cs * 10);

// ------------------------------------------------------------------
// formatTime — nuevo formato MM:SS.CS / HH:MM:SS.CS con ceros iniciales
// ------------------------------------------------------------------
test("formatTime: tiempos menores a una hora usan MM:SS.CS con ceros", () => {
    assert.equal(formatTime(0), "0.00");
    assert.equal(formatTime(890), "0.89");
    assert.equal(formatTime(12540), "12.54");
    assert.equal(formatTime(60000), "01:00.00");
    assert.equal(formatTime(65570), "01:05.57");
    assert.equal(formatTime(9 * 60000 + 9 * 1000 + 90), "09:09.09");
    assert.equal(formatTime(59 * 60000 + 59 * 1000 + 990), "59:59.99");
    assert.equal(formatTime(null), "DNF");
});

test("formatTime: transición 59:59.99 → 01:00:00.00", () => {
    assert.equal(formatTime(3599990), "59:59.99");
    assert.equal(formatTime(3600000), "01:00:00.00");
    assert.equal(formatTime(3600010), "01:00:00.01");
});

test("formatTime: tiempos superiores a una hora usan HH:MM:SS.CS", () => {
    assert.equal(formatTime(ms(1, 5, 32, 10)), "01:05:32.10");
    assert.equal(formatTime(ms(1, 0, 0, 0)), "01:00:00.00");
    assert.equal(formatTime(ms(2, 3, 4, 5)), "02:03:04.05");
    assert.equal(formatTime(ms(10, 0, 0, 0)), "10:00:00.00");
    assert.equal(formatTime(ms(99, 59, 59, 99)), "99:59:59.99");
});

test("formatTime: límite 99:59:59.99 y truncado (no redondeo)", () => {
    assert.equal(formatTime(359999990), "99:59:59.99");
    // Trunca centésimas, no redondea: 9.999s → 9.99
    assert.equal(formatTime(9999), "9.99");
    assert.equal(formatTime(9995), "9.99");
});

test("formatTime: padding consistente de dos dígitos", () => {
    // Minutos <10 debe mostrar 0 delante
    assert.equal(formatTime(1 * 60000 + 2 * 1000 + 450), "01:02.45");
    assert.equal(formatTime(5 * 60000 + 3 * 1000 + 120), "05:03.12");
    // Horas <10 debe mostrar 0 delante
    assert.equal(formatTime(ms(1, 0, 0, 0)), "01:00:00.00");
    assert.equal(formatTime(ms(9, 9, 9, 9)), "09:09:09.09");
});

// ------------------------------------------------------------------
// formatMsToTime — mismo formato para el cronómetro en vivo
// ------------------------------------------------------------------
test("formatMsToTime: tiempos menores a una hora", () => {
    assert.equal(formatMsToTime(0), "0.00");
    assert.equal(formatMsToTime(9430), "9.43");
    assert.equal(formatMsToTime(60000), "01:00.00");
    assert.equal(formatMsToTime(62450), "01:02.45");
    assert.equal(formatMsToTime(549090), "09:09.09");
    assert.equal(formatMsToTime(3599990), "59:59.99");
});

test("formatMsToTime: transición dinámica 59:59.99 → 01:00:00.00", () => {
    assert.equal(formatMsToTime(3599990), "59:59.99");
    assert.equal(formatMsToTime(3600000), "01:00:00.00");
    assert.equal(formatMsToTime(3600090), "01:00:00.09");
    // Simula el contador incrementando cada 10ms alrededor del límite
    const before = 3599990;
    const at = 3600000;
    const after = 3600100;
    assert.equal(formatMsToTime(before), "59:59.99");
    assert.equal(formatMsToTime(at), "01:00:00.00");
    assert.equal(formatMsToTime(after), "01:00:00.10");
});

test("formatMsToTime: tiempos superiores a una hora", () => {
    assert.equal(formatMsToTime(ms(1, 5, 32, 10)), "01:05:32.10");
    assert.equal(formatMsToTime(ms(10, 0, 0, 0)), "10:00:00.00");
    assert.equal(formatMsToTime(ms(99, 59, 59, 99)), "99:59:59.99");
});

test("formatMsToTime: padding de dos dígitos", () => {
    assert.equal(formatMsToTime(ms(0, 1, 2, 45)), "01:02.45");
    assert.equal(formatMsToTime(ms(1, 2, 3, 4)), "01:02:03.04");
    assert.equal(formatMsToTime(ms(9, 0, 5, 0)), "09:00:05.00");
});

test("formatMsToTime: límite 99:59:59.99", () => {
    assert.equal(formatMsToTime(359999990), "99:59:59.99");
    assert.equal(formatMsToTime(359999990 + 10), "100:00:00.00"); // overflow visual: ya fuera de límite pero formateo no corta
});

test("formatMsToTime: maneja NaN devolviendo String(ms)", () => {
    assert.equal(formatMsToTime(NaN), "NaN");
});

// ------------------------------------------------------------------
// Consistencia entre formatTime y formatMsToTime (ambos deben coincidir)
// ------------------------------------------------------------------
test("formatTime y formatMsToTime coinciden en el rango común (truncado vs redondeado)", () => {
    // Para valores alineados a centésima (múltiplos de 10ms) deben coincidir
    const samples = [
        0, 890, 12540, 60000, 65570, 3599990, 3600000, ms(1, 5, 32, 10), ms(99, 59, 59, 99),
    ];
    for (const v of samples) {
        assert.equal(formatTime(v), formatMsToTime(v), `mismatch at ${v} ms`);
    }
});

// ------------------------------------------------------------------
// Regresión bug 10.09 → 10.08: formatMsToTime debe truncar (WCA 9f1)
// ------------------------------------------------------------------
test("formatMsToTime trunca (no redondea) centésimas como WCA 9f1", () => {
    // 9.999s → WCA trunca a 9.99, NO redondea a 10.00
    assert.equal(formatMsToTime(9995), "9.99");
    assert.equal(formatMsToTime(9999), "9.99");
    assert.equal(formatMsToTime(10005), "10.00");
    // Caso reportado: 10085ms debe mostrar 10.08 (truncado), no 10.09 (redondeado)
    assert.equal(formatMsToTime(10085), "10.08");
    assert.equal(formatMsToTime(10089), "10.08");
    assert.equal(formatMsToTime(10090), "10.09");
    assert.equal(formatMsToTime(10095), "10.09");
});

test("formatMsToTime y formatTime coinciden con truncado WCA para cualquier ms", () => {
    const samples = [0, 1, 5, 9, 10, 11, 9995, 9999, 10000, 10005, 10080, 10085, 10089, 10090, 10091, 10095, 60000, 60005, 60009];
    for (const v of samples) {
        const truncated = Math.floor(v / 10) * 10;
        assert.equal(
            formatMsToTime(v),
            formatTime(truncated),
            `formatMsToTime(${v}) debe coincidir con formatTime(truncado ${truncated})`,
        );
        assert.equal(
            formatMsToTime(v),
            formatMsToTime(truncated),
            `formatMsToTime debe ser idempotente tras truncar: ${v} vs ${truncated}`,
        );
    }
});

test("bug reportado 10.09 → 10.08: display, persistencia y lista consistentes", () => {
    const elapsedMs = 10085; // tiempo real al detener el timer
    const display = formatMsToTime(elapsedMs);
    const truncatedMs = Math.floor(elapsedMs / 10) * 10; // lógica de guardarSolve
    const listDisplay = formatTime(truncatedMs);

    assert.equal(display, "10.08");
    assert.equal(truncatedMs, 10080);
    assert.equal(listDisplay, "10.08");
    assert.equal(display, listDisplay, "display y lista deben coincidir");
});

// ------------------------------------------------------------------
// formatAverageTime: mantiene regla de redondeo con nuevo formato
// ------------------------------------------------------------------
test("formatAverageTime: mantiene redondeo <10 min a centésima y >=10 min a segundo", () => {
    // <10 min → centésima
    assert.equal(formatAverageTime(1254), "1.25");
    assert.equal(formatAverageTime(1256), "1.26");
    // Truncado vs redondeado: 9.995s → average redondea a 10.00
    assert.equal(formatAverageTime(9995), "10.00");
    assert.equal(formatTime(9995), "9.99");
    // >=10 min → segundo (pero se muestra con .00 porque formatTime siempre muestra centésimas)
    const tenMin = 10 * 60000;
    // 10:00.40 → redondea a 10:00.00
    assert.equal(formatAverageTime(tenMin + 400), "10:00.00");
    // 10:00.50 → redondea a 10:01.00
    assert.equal(formatAverageTime(tenMin + 500), "10:01.00");
});

test("formatAverageTime: con horas respeta mismo redondeo y muestra HH:MM:SS.CS", () => {
    // 01:00:00.40 → >=10 min así que redondea a segundo → 01:00:00.00
    assert.equal(formatAverageTime(ms(1, 0, 0, 40)), "01:00:00.00");
    assert.equal(formatAverageTime(ms(1, 0, 0, 50)), "01:00:01.00");
    // Verifica padding y redondeo a segundo
    assert.equal(formatAverageTime(ms(1, 5, 32, 49)), "01:05:32.00");
    assert.equal(formatAverageTime(ms(1, 5, 32, 50)), "01:05:33.00");
});

test("formatAverageTime: borde 59:59.99 y 01:00:00.00", () => {
    // 59:59.99 con regla >=10 min redondea a 01:00:00.00 (3600s)
    assert.equal(formatAverageTime(3599990), "01:00:00.00");
    assert.equal(formatAverageTime(3600000), "01:00:00.00");
});

test("formatAverageTime: límite 99:59:59.99", () => {
    // 99:59:59.99 redondea a 100:00:00.00 (100 horas) por regla >=10 min
    assert.equal(formatAverageTime(359999990), "100:00:00.00");
    assert.equal(formatAverageTime(null), "DNF");
});

// ------------------------------------------------------------------
// parseToMs y parseManualEntry: parsing del nuevo formato
// ------------------------------------------------------------------
test("parseToMs lee HH:MM:SS.CS correctamente", () => {
    assert.equal(parseToMs("01:00:00.00"), 3600000);
    assert.equal(parseToMs("01:05:32.10"), ms(1, 5, 32, 10));
    assert.equal(parseToMs("99:59:59.99"), 359999990);
    assert.equal(parseToMs("09:09.09"), 549090);
    assert.equal(parseToMs("01:02.45"), 62450);
});

test("parseManualEntry respeta límite 99:59:59.99 para formatos con horas", () => {
    assert.deepEqual(parseManualEntry("99:59:59.99"), { timeMs: 359999990, penalty: null });
    assert.equal(parseManualEntry("100:00:00.00"), null);
    assert.deepEqual(parseManualEntry("01:00:00.00"), { timeMs: 3600000, penalty: null });
});

test("comportamiento dinámico del contador: secuencia alrededor de 1h", () => {
    const seq = [
        [3599970, "59:59.97"],
        [3599980, "59:59.98"],
        [3599990, "59:59.99"],
        [3600000, "01:00:00.00"],
        [3600010, "01:00:00.01"],
        [3600100, "01:00:00.10"],
    ];
    for (const [input, expected] of seq) {
        assert.equal(formatMsToTime(input), expected, `formatMsToTime(${input})`);
        assert.equal(formatTime(input), expected, `formatTime(${input})`);
    }
});
