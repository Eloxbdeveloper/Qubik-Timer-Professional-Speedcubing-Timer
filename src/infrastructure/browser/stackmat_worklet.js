// AudioWorkletProcessor: reenvía el canal 0 de cada bloque (128 muestras) al hilo principal, donde se decodifica.
class StackmatTap extends AudioWorkletProcessor {
    process(inputs) {
        const channel = inputs[0]?.[0];
        if (channel) {
            const copy = new Float32Array(channel);
            this.port.postMessage(copy, [copy.buffer]);
        }
        return true;
    }
}

registerProcessor("stackmat-tap", StackmatTap);
