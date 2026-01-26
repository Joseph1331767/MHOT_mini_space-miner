class LoFiProcessor extends AudioWorkletProcessor {
    constructor() {
        super();
        this.phase = 0;
        this.lastSample = 0;
    }

    static get parameterDescriptors() {
        return [
            { name: 'bits', defaultValue: 16, minValue: 1, maxValue: 16 },
            { name: 'srr', defaultValue: 44100, minValue: 500, maxValue: 44100 }
        ];
    }

    process(inputs, outputs, parameters) {
        const input = inputs[0];
        const output = outputs[0];

        // Handle empty input
        if (!input || input.length === 0) return true;

        // We process only the first channel for now (mono-centric radio)
        const inChannel = input[0];
        const outChannel = output[0];

        const bits = parameters.bits[0]; // Assuming constant for the 128-sample block
        const srr = parameters.srr[0];

        const step = Math.pow(0.5, bits);
        const phaseStep = srr / sampleRate;

        for (let i = 0; i < inChannel.length; i++) {
            // Safety: If input is extremely low (digital silence), zero out lastSample to prevent constant DC offset
            if (Math.abs(inChannel[i]) < 1e-6) {
                this.lastSample = 0;
                outChannel[i] = 0;
                continue;
            }

            this.phase += phaseStep;
            if (this.phase >= 1) {
                this.phase -= 1;
                // Bit crushing logic
                this.lastSample = Math.round(inChannel[i] / step) * step;
            }
            outChannel[i] = this.lastSample;
        }

        return true;
    }
}

registerProcessor('lofi-processor', LoFiProcessor);
