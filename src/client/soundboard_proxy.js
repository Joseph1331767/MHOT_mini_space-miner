import { CoreEngine } from '../../lib/soundboard/src/engine/CoreEngine';
import { SoundBoardEngine } from '../../lib/soundboard/src/engine/SoundBoardEngine';
import { SpaceRadioProfile } from '../../lib/soundboard/src/effects/RadioChatterEffect';
import RadioDefaults from '../../lib/soundboard/src/defaults/radio_defaults.json';

export class SoundBoardProxy {
    constructor(audioContext) {
        try {
            this.context = audioContext;

            // Master gain for the whole scanner system
            this.masterGain = this.context.createGain();
            this.masterGain.gain.value = 0.0; // Start off

            // Pass the Three.js context and our masterGain as the output node
            this.core = new CoreEngine(this.context, this.masterGain);
            this.engine = new SoundBoardEngine(this.context);

            // Setup Radio Chatter Stack correctly via CoreEngine
            const stack = SpaceRadioProfile.createStack(this.context);
            stack.forEach(fx => {
                if (fx) this.core.addEffect(fx);
            });

            // Additional Gain for Scanner-specific volume control (on top of core master)
            this.scannerVolumeGain = this.context.createGain();
            this.scannerVolumeGain.gain.value = 1.0;

            // Stereo Panner for positional scanning
            this.scannerPanner = this.context.createStereoPanner();
            this.scannerPanner.pan.value = 0;

            // CRITICAL FIX: Connect panner to core FIRST
            this.core.setInputSource(this.scannerPanner);
            // THEN connect volume gain to panner
            this.scannerVolumeGain.connect(this.scannerPanner);
            // THEN connect engine output to the volume gain
            this.engine.output.connect(this.scannerVolumeGain);

            // Apply global settings from defaults manually
            if (RadioDefaults && RadioDefaults.global) {
                if (RadioDefaults.global.masterVolume !== undefined) {
                    this.core.setMasterVolume(RadioDefaults.global.masterVolume);
                }
                if (RadioDefaults.global.inputGain !== undefined) {
                    this.core.setInputGain(RadioDefaults.global.inputGain);
                }
            }

            // Start the processing loop
            this.core.start();

            this.output = this.masterGain;
            this.isActive = false;
            this.isScanningAsteroid = false;
            this.isResumed = false;
            this.initialized = true;

            // Start silent
            this.setSensitivity(0);

            console.log('[SoundBoardProxy] Initialized successfully');
        } catch (e) {
            console.error('[SoundBoardProxy] Failed to initialize:', e);
            this.initialized = false;
        }
    }

    setMasterVolume(value) {
        if (!this.initialized) return;
        // masterGain is the final node connected to Three.js listener
        this.masterGain.gain.setTargetAtTime(value, this.context.currentTime, 0.1);
    }

    setRadioVolume(value) {
        if (!this.initialized) return;
        this.core.setMasterVolume(value);
    }

    setScannerVolume(value, isConfig = false) {
        if (!this.initialized) return;

        if (isConfig) {
            this.configScannerVolume = value;
            return;
        }

        // value here is the dynamic multiplier (e.g. from distance)
        // We multiply it by the configured scanner volume and the requested 2x boost
        const baseVol = this.configScannerVolume ?? 0.7;
        const boostedValue = value * baseVol * 2.0;
        this.scannerVolumeGain.gain.setTargetAtTime(boostedValue, this.context.currentTime, 0.1);
    }

    setScannerPan(value) {
        if (!this.initialized) return;
        // value should be -1 to 1
        this.scannerPanner.pan.setTargetAtTime(value, this.context.currentTime, 0.1);
    }

    async setSensitivity(value) {
        if (!this.initialized) return;

        this.isActive = value > 0;
        const targetGain = this.isActive ? 1.0 : 0.0;

        if (this.isActive && !this.isResumed) {
            try {
                // CoreEngine.resume() ensures the AudioContext is resumed
                await this.core.resume();
                this.isResumed = true;
            } catch (e) {
                console.error('[SoundBoardProxy] Failed to resume audio context:', e);
            }
        }

        this.masterGain.gain.setTargetAtTime(targetGain, this.context.currentTime, 0.2);

        if (this.isActive) {
            this.engine.setSensitivity(1.0);
        } else {
            this.engine.setSensitivity(0.0);
            this.stopAll();
        }
    }

    async playComposition(composition) {
        if (!this.initialized || !this.isActive) return;

        console.log('[SoundBoardProxy] Playing composition:', composition);
        this.isScanningAsteroid = true;

        // Duck the radio chatter noise intensities (NOT the module levels)
        this.core.effects.forEach(fx => {
            if (fx.id === 'radio-thermal' || fx.id === 'radio-interference') {
                fx.applyProfile({
                    id: fx.id,
                    parameters: [{ id: 'intensity', value: 0.05 }]
                });
            }
        });

        // Ensure composition values are numbers
        const cleanComposition = {};
        for (const [symbol, value] of Object.entries(composition)) {
            const num = parseFloat(value);
            if (!isNaN(num) && num > 0) {
                cleanComposition[symbol] = num;
            }
        }

        if (Object.keys(cleanComposition).length === 0) {
            console.warn('[SoundBoardProxy] Clean composition is empty');
            return;
        }

        const sample = { composition: cleanComposition, name: 'Asteroid Scan' };
        try {
            await this.engine.loadAndPlaySample(JSON.stringify(sample));
            console.log('[SoundBoardProxy] Sample triggered successfully');
        } catch (e) {
            console.error('[SoundBoardProxy] Failed to play composition:', e);
        }
    }

    stopAll() {
        if (!this.initialized) return;
        this.engine.generator.stopAll();
        this.isScanningAsteroid = false;

        // Restore radio levels and intensities from defaults
        this.core.effects.forEach(fx => {
            if (fx.id === 'radio-thermal' || fx.id === 'radio-interference') {
                const config = (RadioDefaults && RadioDefaults.effects) ? RadioDefaults.effects.find(e => e.id === fx.id) : null;
                if (config) {
                    const levelParam = config.parameters.find(p => p.id === 'level');
                    const intensityParam = config.parameters.find(p => p.id === 'intensity');

                    const updates = [];
                    if (levelParam) updates.push({ id: 'level', value: levelParam.value });
                    if (intensityParam) updates.push({ id: 'intensity', value: intensityParam.value });

                    if (updates.length > 0) {
                        fx.applyProfile({
                            id: fx.id,
                            parameters: updates
                        });
                    }
                }
            }
        });
    }
}
