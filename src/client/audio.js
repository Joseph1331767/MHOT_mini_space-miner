import * as THREE from 'three';

export class AudioManager {
    constructor(camera) {
        this.listener = new THREE.AudioListener();
        camera.add(this.listener);

        this.audioLoader = new THREE.AudioLoader();
        this.sounds = new Map(); // buffer cache: fileName -> AudioBuffer
        this.config = null;
        this.initialized = false;

        this.assetPath = '/assets/ran_asset_pools/sounds/';

        // Categories and Pools
        this.categories = {
            thruster: { files: ['thruster_pulse.wav'], defaultVolume: 0.3 },
            docking: { files: ['attach_to_asteroid.wav'], defaultVolume: 0.4 },
            collision: { files: ['after_collision_alarm.wav'], defaultVolume: 0.6 },
            dust: {
                files: [
                    'space_dust_colision_01.wav',
                    'space_dust_colision_02.wav',
                    'space_dust_colision_03.wav',
                    'space_dust_colision_04.wav'
                ],
                defaultVolume: 0.1
            },
            ambient: { files: ['ambient_radio_near_asteroid_01.wav', 'ambient_radio_near_asteroid_02.wav'], defaultVolume: 0.2 },
            alarm: { files: ['heavy_ship_rotation_alarm.wav'], defaultVolume: 0.4 }
        };

        // Internal tracking for looping sounds or throttled sounds
        this.activeSounds = new Map(); // groupId -> THREE.Audio
        this.lastTriggerTime = new Map();

        this.loadAll();
    }

    updateConfig(config) {
        this.config = config.sound;
        // Optionally update any active looping sounds volume here if needed
        this.activeSounds.forEach((sound, category) => {
            const vol = (this.config.master ?? 1.0) * (this.config[category] ?? this.categories[category]?.defaultVolume ?? 1.0);
            sound.setVolume(vol);
        });
    }

    async loadAll() {
        const promises = [];
        const allFiles = new Set();
        Object.values(this.categories).forEach(cat => cat.files.forEach(f => allFiles.add(f)));

        for (const file of allFiles) {
            promises.push(new Promise((resolve) => {
                this.audioLoader.load(this.assetPath + file, (buffer) => {
                    this.sounds.set(file, buffer);
                    resolve();
                }, undefined, (err) => {
                    console.warn(`[Audio] Failed to load: ${file}`, err);
                    resolve();
                });
            }));
        }
        await Promise.all(promises);
        this.initialized = true;
        console.log('[Audio] Modular system initialized');
    }

    /**
     * Triggers a sound with advanced controls.
     * @param {string} category - The category to play from.
     * @param {object} options - Options: intensity, probability, loop, pitchRange, throttle
     */
    trigger(category, options = {}) {
        if (!this.initialized || !this.config) return null;

        // Backward compatibility for 'bump'
        const catKey = category === 'bump' ? 'dust' : category;
        const pool = this.categories[catKey];
        if (!pool) return null;

        // 1. STOCHASTIC CHECK
        const probability = options.probability ?? 1.0;
        if (Math.random() > probability) return null;

        // 2. THROTTLE CHECK
        const throttle = options.throttle ?? 0;
        if (throttle > 0) {
            const now = performance.now();
            const lastTime = this.lastTriggerTime.get(catKey) || 0;
            if (now - lastTime < throttle) return null;
            this.lastTriggerTime.set(catKey, now);
        }

        // 3. SELECTION
        const file = pool.files[Math.floor(Math.random() * pool.files.length)];
        const buffer = this.sounds.get(file);
        if (!buffer) return null;

        // 4. CREATION
        const sound = new THREE.Audio(this.listener);
        sound.setBuffer(buffer);
        sound.setLoop(options.loop ?? false);

        // 5. VOLUME & INTENSITY
        const baseVol = this.config[catKey] ?? pool.defaultVolume;
        const masterVol = this.config.master ?? 1.0;
        const intensity = options.intensity ?? 1.0;
        sound.setVolume(masterVol * baseVol * intensity);

        // 6. PITCH VARIATION
        const pitchRange = options.pitchRange ?? 0.1; // 10% variation
        const pitch = 1.0 + (Math.random() - 0.5) * pitchRange;
        sound.setPlaybackRate(pitch);

        sound.play();

        if (options.loop) {
            this.stop(catKey); // Ensure only one loop per category
            this.activeSounds.set(catKey, sound);
        }

        return sound;
    }

    stop(category) {
        const sound = this.activeSounds.get(category);
        if (sound) {
            sound.stop();
            this.activeSounds.delete(category);
        }
    }

    play(category, loop = false) {
        return this.trigger(category, { loop });
    }

    // Specialized high-freq pulse
    playThruster() {
        this.trigger('thruster', { throttle: 100, pitchRange: 0.2 });
    }
}
