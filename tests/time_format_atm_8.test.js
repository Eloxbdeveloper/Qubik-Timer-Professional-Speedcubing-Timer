import { test } from "node:test";
import assert from "node:assert/strict";

import {
    deleteManualDigitAtCaret,
    formatManualMask,
    formatMsToManualRaw,
    isValidManualMask,
    manualMaskMinutes,
    manualMaskSeconds,
    manualRawIndexToMaskedPos,
    maskPosToManualRawIndex,
    parseManualEntry,
    parsePastedManualText,
    parseToMs,
    pushManualDigit,
    replaceManualSelection,
} from "../src/utils/time_format.js";

// 8-digit ATM mask: "HH:MM:SS.CS" (11 chars, max 99:59:59.99)

test("formatManualMask aplica la grid ATM HH:MM:SS.CS (derecha a izquierda) — 8 dígitos", () => {
    assert.equal(formatManualMask(""), "");
    assert.equal(formatManualMask("2"), "00:00:00.02");
    assert.equal(formatManualMask("23"), "00:00:00.23");
    assert.equal(formatManualMask("234"), "00:00:02.34");
    assert.equal(formatManualMask("2345"), "00:00:23.45");
    assert.equal(formatManualMask("23456"), "00:02:34.56");
    assert.equal(formatManualMask("234567"), "00:23:45.67");
    assert.equal(formatManualMask("2345678"), "02:34:56.78");
    assert.equal(formatManualMask("12345678"), "12:34:56.78");
    assert.equal(formatManualMask("10000000"), "10:00:00.00");
    assert.equal(formatManualMask("99595999"), "99:59:59.99");
});

test("formatManualMask limpia no-dígitos y recorta a 8", () => {
    assert.equal(formatManualMask("12.34"), "00:00:12.34");
    assert.equal(formatManualMask("1:02.45"), "00:01:02.45");
    assert.equal(formatManualMask("1:05:32.10"), "01:05:32.10");
    assert.equal(formatManualMask("12:34:56.78"), "12:34:56.78");
    assert.equal(formatManualMask("123456789"), "12:34:56.78"); // recorta a 8 (slice 0,8)
    assert.equal(formatManualMask("  23  "), "00:00:00.23");
    assert.equal(formatManualMask(null), "");
});

test("pushManualDigit acumula dígitos en ráfaga para la máscara 8 dígitos", () => {
    let raw = "";
    for (const d of "12345678") raw = pushManualDigit(raw, d);
    assert.equal(raw, "12345678");
    assert.equal(formatManualMask(raw), "12:34:56.78");
});

test("pushManualDigit descarta no-dígitos y respeta el tope de 8", () => {
    assert.equal(pushManualDigit("", "1"), "1");
    assert.equal(pushManualDigit("1", "2"), "12");
    assert.equal(pushManualDigit("12", "."), "12");
    assert.equal(pushManualDigit("12", ":"), "12");
    assert.equal(pushManualDigit("12", "34"), "1234");
    assert.equal(pushManualDigit("12", "3456789"), "12345678");
    assert.equal(pushManualDigit("12345678", "9"), "12345678");
    assert.equal(pushManualDigit("1a2", "3"), "123");
    assert.equal(pushManualDigit(null, "1"), "1");
    assert.equal(pushManualDigit("", ""), "");
});

test("pushManualDigit descarta ceros a la izquierda redundantes (8 dígitos)", () => {
    assert.equal(pushManualDigit("", "0"), "");
    assert.equal(pushManualDigit("0", "0"), "");
    assert.equal(pushManualDigit("00", "1"), "1");
    let raw = "";
    for (const d of "00000012") raw = pushManualDigit(raw, d);
    assert.equal(raw, "12");
    assert.equal(formatManualMask(raw), "00:00:00.12");
    raw = "";
    for (const d of "00100000") raw = pushManualDigit(raw, d);
    assert.equal(raw, "100000");
    assert.equal(formatManualMask(raw), "00:10:00.00");
});

test("los ceros a la izquierda redundantes no consumen posiciones de la grid (8 dígitos)", () => {
    let raw = "";
    for (const d of "00002500") raw = pushManualDigit(raw, d);
    assert.equal(raw, "2500");
    assert.equal(formatManualMask(raw), "00:00:25.00");
    assert.equal(isValidManualMask(formatManualMask(raw)), true);
    assert.deepEqual(parseManualEntry(formatManualMask(raw)), {
        timeMs: 25000,
        penalty: null,
    });
    raw = pushManualDigit(raw, "5");
    assert.equal(raw, "25005");
    assert.equal(formatManualMask(raw), "00:02:50.05");

    raw = "";
    for (const d of "00000002") raw = pushManualDigit(raw, d);
    assert.equal(raw, "2");
    assert.equal(formatManualMask(raw), "00:00:00.02");
    assert.deepEqual(parseManualEntry(formatManualMask(raw)), {
        timeMs: 20,
        penalty: null,
    });

    raw = "";
    for (const d of "012") raw = pushManualDigit(raw, d);
    assert.equal(raw, "12");
    assert.equal(formatManualMask(raw), "00:00:00.12");
});

test("parsePastedManualText reconstruye la grid desde formatos pegados (8 dígitos)", () => {
    assert.equal(parsePastedManualText("12.34"), "1234");
    assert.equal(parsePastedManualText("1:02.45"), "10245");
    assert.equal(parsePastedManualText("00:01:02.45"), "10245");
    assert.equal(parsePastedManualText("00:23.45"), "2345");
    assert.equal(parsePastedManualText(".58"), "58");
    assert.equal(parsePastedManualText("0.58"), "58");
    assert.equal(parsePastedManualText("60:00.00"), "1000000");
    assert.equal(parsePastedManualText("1:05:32.10"), "1053210");
    assert.equal(parsePastedManualText("01:05:32.10"), "1053210");
    assert.equal(parsePastedManualText("99:59:59.99"), "99595999");
    assert.equal(parsePastedManualText("00:00.00"), null);
    assert.equal(parsePastedManualText("1:05:32"), "1053200");
    assert.equal(parsePastedManualText("100:00:00.00"), null);
    assert.equal(parsePastedManualText("99:59:59.991"), null);
    // Solo dígitos: flujo de la grid
    assert.equal(parsePastedManualText("2500"), "2500");
    assert.equal(parsePastedManualText("002500"), "2500");
    assert.equal(parsePastedManualText("12345678"), "12345678");
    assert.equal(parsePastedManualText("90"), "90");
    assert.equal(parsePastedManualText(""), "");
});

test("formatMsToManualRaw convierte ms a la cadena cruda de la grid 8 dígitos", () => {
    assert.equal(formatMsToManualRaw(20), "2");
    assert.equal(formatMsToManualRaw(120), "12");
    assert.equal(formatMsToManualRaw(580), "58");
    assert.equal(formatMsToManualRaw(25000), "2500");
    assert.equal(formatMsToManualRaw(12340), "1234");
    assert.equal(formatMsToManualRaw(62450), "10245");
    assert.equal(formatMsToManualRaw(90000), "13000");
    assert.equal(formatMsToManualRaw(754560), "123456");
    assert.equal(formatMsToManualRaw(3600000), "1000000"); // 1:00:00.00 -> 01:00:00.00 -> raw "1000000"
    assert.equal(formatMsToManualRaw(3932100), "1053210"); // 1:05:32.10 -> 01:05:32.10 -> "1053210"
    assert.equal(formatMsToManualRaw(359999990), "99595999"); // 99:59:59.99
    assert.equal(formatMsToManualRaw(360000000), null); // 100h > grid
});

test("maskPosToManualRawIndex mapea posiciones de la máscara HH:MM:SS.CS a la raw (8 dígitos)", () => {
    // raw 4 dígitos "2500" -> "00:00:25.00" (padded 8, offset 4). Grid positions: 4..8 occupied.
    // Máscara "00:00:25.00" indices: 0 0 : 0 0 : 2 5 . 0 0
    assert.equal(maskPosToManualRawIndex(0, 4), 0);
    assert.equal(maskPosToManualRawIndex(6, 4), 0); // '2' position
    assert.equal(maskPosToManualRawIndex(7, 4), 1);
    assert.equal(maskPosToManualRawIndex(9, 4), 2);
    assert.equal(maskPosToManualRawIndex(11, 4), 4); // final
    assert.equal(maskPosToManualRawIndex(11, 8), 8); // grid completa
    assert.equal(maskPosToManualRawIndex(0, 0), 0);
});

test("replaceManualSelection respeta selección y posición del cursor (8 dígitos)", () => {
    // Ctrl+A + tecleo: reemplaza todo
    assert.equal(replaceManualSelection("2500", 0, 11, "99"), "99");
    // Sin selección, cursor al inicio: inserta delante
    assert.equal(replaceManualSelection("2500", 0, 0, "9"), "92500");
    // Selección parcial del "5" en "00:00:25.00" (descubrir posiciones): reemplaza
    // Para 8-digit, "00:00:25.00": '2' at masked pos 6, '5' at 7
    assert.equal(replaceManualSelection("2500", 7, 8, "9"), "2900");
    assert.equal(formatManualMask(replaceManualSelection("2500", 7, 8, "9")), "00:00:29.00");
    // Sin selección, cursor al final: inserta al final
    assert.equal(replaceManualSelection("2500", 11, 11, "5"), "25005");
    assert.equal(formatManualMask("25005"), "00:02:50.05");
    // Ctrl+A + Backspace: vacía
    assert.equal(replaceManualSelection("2500", 0, 11, ""), "");
    // Campo vacío
    assert.equal(replaceManualSelection("", 0, 0, "2500"), "2500");
    // No-dígitos descartados
    assert.equal(replaceManualSelection("25", 0, 0, "9."), "925");
    // Ceros a la izquierda no consumen tope
    assert.equal(replaceManualSelection("", 0, 0, "0012"), "12");
});

test("replaceManualSelection: grid completo 8 dígitos + sin selección actúa como typeover", () => {
    // "12:34:56.78" raw "12345678", cursor al inicio + "9" -> "92:34:56.78"
    const primero = replaceManualSelection("12345678", 0, 0, "9");
    assert.equal(primero, "92345678");
    assert.equal(formatManualMask(primero), "92:34:56.78");
    const segundo = replaceManualSelection(primero, 1, 1, "8");
    assert.equal(segundo, "98345678");
    assert.equal(formatManualMask(segundo), "98:34:56.78");

    // En medio reemplaza el dígito bajo el cursor (pos 4 = M1)
    const medio = replaceManualSelection("12345678", 4, 4, "9");
    assert.equal(medio, "12395678");

    // Al final del campo lleno no-op
    assert.equal(replaceManualSelection("12345678", 11, 11, "3"), "12345678");

    // Varios dígitos
    const varios = replaceManualSelection("12345678", 0, 0, "98");
    assert.equal(varios, "98345678");

    // Con selección sigue reemplazando el rango
    const conSeleccion = replaceManualSelection("12345678", 0, 2, "98");
    assert.equal(conSeleccion, "98345678");
});

test("manualRawIndexToMaskedPos sitúa el cursor en la máscara HH:MM:SS.CS (inversa 8 dígitos)", () => {
    // Grid completa 8 dígitos: mapping g->pos: 0,1,3,4,6,7,9,10,11
    assert.equal(manualRawIndexToMaskedPos(0, 8), 0);
    assert.equal(manualRawIndexToMaskedPos(1, 8), 1);
    assert.equal(manualRawIndexToMaskedPos(2, 8), 3);
    assert.equal(manualRawIndexToMaskedPos(3, 8), 4);
    assert.equal(manualRawIndexToMaskedPos(4, 8), 6);
    assert.equal(manualRawIndexToMaskedPos(5, 8), 7);
    assert.equal(manualRawIndexToMaskedPos(6, 8), 9);
    assert.equal(manualRawIndexToMaskedPos(7, 8), 10);
    assert.equal(manualRawIndexToMaskedPos(8, 8), 11);
    // raw 4 dígitos -> offset 4, g positions 4..8
    assert.equal(manualRawIndexToMaskedPos(0, 4), 6);
    assert.equal(manualRawIndexToMaskedPos(4, 4), 11);
    // vacío
    assert.equal(manualRawIndexToMaskedPos(0, 0), 11);
});

test("deleteManualDigitAtCaret borra el dígito junto al cursor (8 dígitos)", () => {
    // "00:12:34.56" raw "123456", cursor tras "2" (en HH:MM parte) + Backspace borra "2"
    // Para 8-digit, "00:12:34.56" raw "123456" (offset 2). Mask "00:12:34.56"
    // positions: 0 0 : 1 2 : 3 4 . 5 6
    // Cursor tras "2" = position 4? Actually "00:12:34.56": 0:'0',1:'0',2:':',3:'1',4:'2',5:':',6:'3',...
    const caso = deleteManualDigitAtCaret("123456", 4, "backward");
    assert.equal(caso.raw, "23456");
    assert.equal(formatManualMask(caso.raw), "00:02:34.56");

    // Supr en posición 3 borra '1'
    const caso2 = deleteManualDigitAtCaret("123456", 3, "forward");
    assert.equal(caso2.raw, "23456");
    assert.equal(formatManualMask(caso2.raw), "00:02:34.56");

    // Backspace al final: odómetro
    const fin = deleteManualDigitAtCaret("12345678", 11, "backward");
    assert.equal(fin.raw, "1234567");
    assert.equal(formatManualMask(fin.raw), "01:23:45.67");

    // Supr al final: no-op
    const finSupr = deleteManualDigitAtCaret("12345678", 11, "forward");
    assert.deepEqual(finSupr, { raw: "12345678", caret: 8 });

    // Backspace al inicio: no-op
    assert.deepEqual(deleteManualDigitAtCaret("12345678", 0, "backward"), {
        raw: "12345678",
        caret: 0,
    });
});

test("isValidManualMask exige MM y SS 00-59 en HH:MM:SS.CS", () => {
    assert.equal(isValidManualMask(""), true);
    assert.equal(isValidManualMask("00:00:00.00"), true);
    assert.equal(isValidManualMask("12:34:56.78"), true);
    assert.equal(isValidManualMask("99:59:59.99"), true);
    assert.equal(isValidManualMask("00:60:00.00"), false); // MM 60 inválido
    assert.equal(isValidManualMask("00:00:60.00"), false); // SS 60 inválido
    assert.equal(isValidManualMask("00:00:00.60"), true); // CS no se valida
    assert.equal(isValidManualMask("00:12:60.99"), false);
    assert.equal(isValidManualMask("00:12:3.45"), false);
    assert.equal(isValidManualMask("ab:cd:ef.gh"), false);
});

test("manualMaskSeconds y manualMaskMinutes extraen de HH:MM:SS.CS", () => {
    assert.equal(manualMaskSeconds("00:00:00.00"), 0);
    assert.equal(manualMaskSeconds("12:34:56.78"), 56);
    assert.equal(manualMaskSeconds("00:01:66.66"), 66);
    assert.equal(manualMaskMinutes("12:34:56.78"), 34);
    assert.equal(manualMaskMinutes("00:60:00.00"), 60);
    assert.equal(manualMaskSeconds(""), null);
    assert.equal(manualMaskSeconds("12:3.45"), null);
    assert.equal(manualMaskSeconds(null), null);
});

test("parseManualEntry parsea la máscara HH:MM:SS.CS y mantiene Stackmat", () => {
    assert.deepEqual(parseManualEntry("00:00:00.23"), { timeMs: 230, penalty: null });
    assert.deepEqual(parseManualEntry("00:00:23.45"), { timeMs: 23450, penalty: null });
    assert.deepEqual(parseManualEntry("00:10:00.00"), { timeMs: 600000, penalty: null });
    assert.deepEqual(parseManualEntry("01:05:32.10"), { timeMs: 3932100, penalty: null });
    assert.deepEqual(parseManualEntry("99:59:59.99"), { timeMs: 359999990, penalty: null });
    // Compatibilidad Stackmat
    assert.deepEqual(parseManualEntry("1"), { timeMs: 1000, penalty: null });
    assert.deepEqual(parseManualEntry("90"), { timeMs: 90000, penalty: null });
    assert.deepEqual(parseManualEntry("12.34"), { timeMs: 12340, penalty: null });
});

test("parseManualEntry rechaza 0 y respeta límite 99:59:59.99", () => {
    assert.equal(parseManualEntry("00:00:00.00"), null);
    assert.equal(parseManualEntry("0"), null);
    assert.deepEqual(parseManualEntry("99:59:59.99"), { timeMs: 359999990, penalty: null });
    assert.equal(parseManualEntry("100:00:00.00"), null);
    assert.equal(parseManualEntry("99:59:59.991"), null);
});

test("round-trip: formatMsToManualRaw -> formatManualMask -> parseManualEntry", () => {
    const casos = [20, 12340, 62450, 754560, 3600000, 3932100, 359999990];
    for (const ms of casos) {
        const raw = formatMsToManualRaw(ms);
        assert.ok(raw !== null, `raw null for ${ms}`);
        const masked = formatManualMask(raw);
        const parsed = parseManualEntry(masked);
        assert.deepEqual(parsed.timeMs, Math.floor(ms / 10) * 10);
    }
});
