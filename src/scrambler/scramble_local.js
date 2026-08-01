// Scrambles de respaldo generados localmente.
// Se usan cuando cdn.cubing.net no responde, para que el cronómetro
// nunca se quede sin scramble aunque el CDN falle temporalmente.

const SUFIJOS = ["", "'", "2"];

const OPUESTAS = {
    R: "L",
    L: "R",
    U: "D",
    D: "U",
    F: "B",
    B: "F",
};

function aleatorio(arr) {
    return arr[Math.floor(Math.random() * arr.length)];
}

function generarSecuencia(caras, longitud, opuestas = {}) {
    const secuencia = [];
    for (let i = 0; i < longitud; i++) {
        let mov = aleatorio(caras);
        let base = mov[0];
        let intentos = 0;
        while (intentos < 50 && secuencia.length > 0) {
            const baseAnterior = secuencia[secuencia.length - 1][0];
            const repetida = base === baseAnterior;
            const patronParalelo =
                secuencia.length > 1 &&
                secuencia[secuencia.length - 2][0] === base &&
                opuestas[base] === baseAnterior;
            if (repetida || patronParalelo) {
                mov = aleatorio(caras);
                base = mov[0];
                intentos++;
            } else {
                break;
            }
        }
        secuencia.push(mov + aleatorio(SUFIJOS));
    }
    return secuencia.join(" ");
}

function carasBigCube(tamaño) {
    const caras = ["R", "L", "U", "D", "F", "B"];
    if (tamaño >= 4) {
        caras.push("Rw", "Lw", "Uw", "Dw", "Fw", "Bw");
    }
    return caras;
}

function generarSquare1() {
    const opciones = [
        "/",
        "(1,0)",
        "(-1,0)",
        "(0,1)",
        "(0,-1)",
        "(1,1)",
        "(-1,-1)",
        "(2,0)",
        "(3,0)",
        "(0,2)",
        "(0,3)",
        "(2,2)",
        "(3,3)",
        "(0,4)",
        "(4,0)",
    ];
    const secuencia = [];
    let anterior = null;
    for (let i = 0; i < 18; i++) {
        let token = aleatorio(opciones);
        let intentos = 0;
        while (
            intentos < 30 &&
            (token === anterior || (token === "/" && anterior === "/"))
        ) {
            token = aleatorio(opciones);
            intentos++;
        }
        secuencia.push(token);
        anterior = token;
    }
    return secuencia.join(" ");
}

function generarClock() {
    const valor = () => Math.floor(Math.random() * 6);
    const signo = () => (Math.random() < 0.5 ? "+" : "-");
    const tokens = [];
    for (const pin of ["UR", "DR", "DL", "UL"]) {
        tokens.push(`${pin}${valor()}${signo()}`);
    }
    tokens.push(`ALL${valor()}${signo()}`);
    tokens.push("y2");
    for (const ajuste of ["U", "R", "D", "L"]) {
        tokens.push(`${ajuste}${valor()}${signo()}`);
    }
    tokens.push(`ALL${valor()}${signo()}`);
    return tokens.join(" ");
}

export function scrambleLocal(evento) {
    switch (evento) {
        case "2x2":
            return generarSecuencia(["R", "L", "U", "D", "F", "B"], 9, OPUESTAS);
        case "3x3":
            return generarSecuencia(["R", "L", "U", "D", "F", "B"], 20, OPUESTAS);
        case "3x3 OH":
            return generarSecuencia(["R", "L", "U", "D", "F", "B"], 20, OPUESTAS);
        case "3x3 Blind":
            return generarSecuencia(["R", "L", "U", "D", "F", "B"], 25, OPUESTAS);
        case "4x4":
        case "4x4 Blind":
            return generarSecuencia(carasBigCube(4), 40, OPUESTAS);
        case "5x5":
        case "5x5 Blind":
            return generarSecuencia(carasBigCube(5), 60, OPUESTAS);
        case "6x6":
            return generarSecuencia(carasBigCube(6), 80, OPUESTAS);
        case "7x7":
            return generarSecuencia(carasBigCube(7), 100, OPUESTAS);
        case "Megaminx":
            return generarSecuencia(["U", "R", "D", "L", "F"], 60);
        case "Clock":
            return generarClock();
        case "Square-1":
            return generarSquare1();
        case "Pyraminx":
            return generarSecuencia(["U", "R", "L", "B"], 12);
        case "Skewb":
            return generarSecuencia(["U", "R", "L", "B"], 10);
        case "FTO":
            return generarSecuencia(["U", "B", "L", "R", "F", "D"], 30, OPUESTAS);
        default:
            return generarSecuencia(["R", "L", "U", "D", "F", "B"], 20, OPUESTAS);
    }
}
