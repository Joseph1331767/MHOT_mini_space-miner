import * as THREE from 'three';

/**
 * TrackerPingSystem - Manages high-fidelity radial scan line effects for player pings
 * and tracker return signals with timing based on distance.
 * 
 * Features:
 * - Shader-based "noise crawl" effect on expanding scan lines
 * - Distance-based timing for tracker return signals (2s max round-trip)
 * - Dynamic color gradient for trackers (oldest=blue, newest=red)
 * - Off-screen wave front rendering
 */

// Shader for the radial ping scan line with noise crawl effect
const PingScanLineShader = {
    uniforms: {
        uTime: { value: 0 },
        uRadius: { value: 0 },
        uMaxRadius: { value: 1000 },
        uColor: { value: new THREE.Color(0x00f2ff) },
        uNoiseScale: { value: 30.0 },
        uLineWidth: { value: 8.0 },
        uOpacity: { value: 0.8 }
    },

    vertexShader: `
        varying vec2 vUv;
        varying vec2 vWorldPos;
        
        void main() {
            vUv = uv;
            vec4 worldPos = modelMatrix * vec4(position, 1.0);
            vWorldPos = worldPos.xy;
            gl_Position = projectionMatrix * viewMatrix * worldPos;
        }
    `,

    fragmentShader: `
        uniform float uTime;
        uniform float uRadius;
        uniform float uMaxRadius;
        uniform vec3 uColor;
        uniform float uNoiseScale;
        uniform float uLineWidth;
        uniform float uOpacity;
        
        varying vec2 vUv;
        varying vec2 vWorldPos;
        
        // Hash function for noise
        float hash(vec2 p) {
            return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453);
        }
        
        // Value noise
        float noise(vec2 p) {
            vec2 i = floor(p);
            vec2 f = fract(p);
            f = f * f * (3.0 - 2.0 * f);
            
            float a = hash(i);
            float b = hash(i + vec2(1.0, 0.0));
            float c = hash(i + vec2(0.0, 1.0));
            float d = hash(i + vec2(1.0, 1.0));
            
            return mix(mix(a, b, f.x), mix(c, d, f.x), f.y);
        }
        
        // Fractal brownian motion for more detail
        float fbm(vec2 p) {
            float value = 0.0;
            float amplitude = 0.5;
            for (int i = 0; i < 4; i++) {
                value += amplitude * noise(p);
                p *= 2.0;
                amplitude *= 0.5;
            }
            return value;
        }
        
        void main() {
            // Calculate distance from center (uv is 0-1, convert to -1 to 1)
            vec2 centeredUv = vUv * 2.0 - 1.0;
            float dist = length(centeredUv) * uMaxRadius;
            
            // Calculate angle for noise sampling (creates crawling effect around the ring)
            float angle = atan(centeredUv.y, centeredUv.x);
            
            // Sample noise along the ring with time offset for animation
            vec2 noiseCoord = vec2(angle * uNoiseScale / 3.14159, uTime * 2.5 + dist * 0.005);
            float noiseVal = fbm(noiseCoord);
            float noiseOffset = noiseVal * uLineWidth * 2.0;

            // Base scan line position
            float scanDist = uRadius + noiseOffset - uLineWidth;
            float diff = abs(dist - scanDist);
            
            // Thicker line with faded edges (smoothstep)
            float edgeSoftness = uLineWidth * 0.4;
            float lineAlpha = 1.0 - smoothstep(uLineWidth - edgeSoftness, uLineWidth, diff);
            
            if (lineAlpha > 0.0) {
                // Fade out as wave expands
                float distanceFade = 1.0 - smoothstep(0.4, 1.0, uRadius / uMaxRadius);
                
                // --- PIXELATED GAS RING / STOCHASTIC NOISE ---
                // Low-res grid for pixelated feel
                vec2 pixelatedPos = floor(vWorldPos * 0.5); 
                float stochastic = hash(pixelatedPos + floor(uTime * 15.0));
                
                // Combine noise textures for "gaseous" feel
                float gassy = noise(vWorldPos * 0.05 + uTime * 2.0) * 0.5 + 0.5;
                
                // Stochastic "dither" check: creates the sparkly pixelated gaps
                if (stochastic > (lineAlpha * gassy * 0.8)) discard;
                
                // Alpha falloff at extreme radius
                float radialStrength = 1.0 - smoothstep(uMaxRadius * 0.7, uMaxRadius, uRadius);
                
                float finalAlpha = lineAlpha * distanceFade * uOpacity * radialStrength * 0.5;
                
                gl_FragColor = vec4(uColor, finalAlpha);
            } else {
                discard;
            }
        }
    `
};

// Shader for tracker return signal (flickering thin ring)
const TrackerReturnShader = {
    uniforms: {
        uTime: { value: 0 },
        uRadius: { value: 0 },
        uMaxRadius: { value: 10000 },
        uColor: { value: new THREE.Color(0x0000ff) },
        uLineWidth: { value: 4.0 },
        uOpacity: { value: 0.8 },
        uFlickerPhase: { value: 0 },
        uPlayerPos: { value: new THREE.Vector2(0, 0) },
        uLightAngle: { value: 0 },
        uLightOn: { value: false },
        uLightFOV: { value: 0.52 }, // ~30 degrees total
        uVisibilityThreshold: { value: 7500.0 }
    },

    vertexShader: `
        varying vec2 vUv;
        varying vec2 vWorldPos;
        
        void main() {
            vUv = uv;
            vec4 worldPos = modelMatrix * vec4(position, 1.0);
            vWorldPos = worldPos.xy;
            gl_Position = projectionMatrix * viewMatrix * worldPos;
        }
    `,

    fragmentShader: `
        uniform float uTime;
        uniform float uRadius;
        uniform float uMaxRadius;
        uniform vec3 uColor;
        uniform float uLineWidth;
        uniform float uOpacity;
        uniform float uFlickerPhase;
        uniform vec2 uPlayerPos;
        uniform float uLightAngle;
        uniform bool uLightOn;
        uniform float uLightFOV;
        uniform float uVisibilityThreshold;
        
        varying vec2 vUv;
        varying vec2 vWorldPos;
        
        float hash(vec2 p) {
            return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453);
        }
        
        void main() {
            vec2 centeredUv = vUv * 2.0 - 1.0;
            float dist = length(centeredUv) * uMaxRadius;
            
            float diff = abs(dist - uRadius);
            
            // Thicker line with faded edges
            float edgeSoftness = uLineWidth * 0.5;
            float lineAlpha = 1.0 - smoothstep(uLineWidth - edgeSoftness, uLineWidth, diff);
            
            if (lineAlpha > 0.0) {
                // --- DIRECTIONAL MASKING ---
                float distToPlayer = distance(vWorldPos, uPlayerPos);
                if (distToPlayer > uVisibilityThreshold) {
                    if (!uLightOn) discard;

                    vec2 toPixel = normalize(vWorldPos - uPlayerPos);
                    float angleToPixel = atan(toPixel.y, toPixel.x);
                    
                    // Shortest angle distance logic
                    float angDiff = abs(mod(angleToPixel - uLightAngle + 3.14159, 6.28318) - 3.14159);
                    
                    if (angDiff > uLightFOV * 0.5) discard;
                    
                    // Extra fade at the edges of the cone
                    lineAlpha *= 1.0 - smoothstep(uLightFOV * 0.3, uLightFOV * 0.5, angDiff);
                }

                // Flicker effect
                float flicker = 0.5 + 0.5 * sin(uTime * 25.0 + uFlickerPhase);
                flicker *= 0.6 + 0.4 * sin(uTime * 12.0 + uFlickerPhase * 1.5);
                
                // Stochastic pixelated gaps
                float angle = atan(centeredUv.y, centeredUv.x);
                float staticNoise = hash(vec2(angle * 15.0, floor(uTime * 20.0) + uFlickerPhase));
                
                if (staticNoise > 0.75) {
                    lineAlpha *= 0.2;
                }
                
                // Pixelated noise texture
                float px = hash(floor(vUv * 500.0) + floor(uTime * 30.0));
                if (px > 0.8) lineAlpha *= 0.5;

                float finalAlpha = lineAlpha * uOpacity * (0.4 + 0.6 * flicker);
                
                gl_FragColor = vec4(uColor, finalAlpha);
            } else {
                discard;
            }
        }
    `
};

export class TrackerPingSystem {
    constructor(scene, camera) {
        this.scene = scene;
        this.camera = camera;

        // Player ping waves
        this.pingWaves = [];

        // Tracker return signals
        this.returnWaves = [];

        // Config
        this.config = {
            signalSpeed: 3750, // units/second (for 2s round-trip at 7500 units max)
            maxSignalTime: 2.0, // seconds
            maxSignalDistance: 7500 // signalSpeed * maxSignalTime
        };

        this.localPlayerId = null;
    }

    setLocalPlayerId(id) {
        this.localPlayerId = id;
    }

    /**
     * Trigger a player ping from the given position
     */
    triggerPing(x, y, isWarning = false, ownerId = null) {
        const pingColor = isWarning ? 0xff3300 : 0x00f2ff;

        // Create a large plane for the shader - must be large enough for 15,000 radius
        const size = 32000;
        const geometry = new THREE.PlaneGeometry(size, size);

        const material = new THREE.ShaderMaterial({
            uniforms: {
                uTime: { value: 0 },
                uRadius: { value: 0 },
                uMaxRadius: { value: 18000 }, // Fade buffer
                uColor: { value: new THREE.Color(pingColor) },
                uNoiseScale: { value: 30.0 },
                uLineWidth: { value: 25.0 },
                uOpacity: { value: 0.6 }
            },
            vertexShader: PingScanLineShader.vertexShader,
            fragmentShader: PingScanLineShader.fragmentShader,
            transparent: true,
            depthWrite: false,
            side: THREE.DoubleSide
        });

        const mesh = new THREE.Mesh(geometry, material);
        mesh.position.set(x, y, 5);
        this.scene.add(mesh);

        const wave = {
            id: 'ping_' + Date.now(),
            mesh,
            material,
            originX: x,
            originY: y,
            radius: 0,
            maxRadius: 15000,
            startTime: performance.now(),
            triggeredTrackers: new Set(),
            isPlayerPing: true,
            ownerId: ownerId
        };

        this.pingWaves.push(wave);
        return wave;
    }

    /**
     * Spawn a return signal from a tracker
     */
    spawnTrackerReturn(tracker, allTrackers, originPing) {
        const color = this.calculateTrackerColor(tracker, allTrackers);

        // Create geometry centered at tracker position
        const size = 32000;
        const geometry = new THREE.PlaneGeometry(size, size);

        const material = new THREE.ShaderMaterial({
            uniforms: {
                uTime: { value: 0 },
                uRadius: { value: 0 },
                uMaxRadius: { value: 16000 },
                uColor: { value: color },
                uLineWidth: { value: 12.0 }, // Thicker
                uOpacity: { value: 0.95 },
                uFlickerPhase: { value: Math.random() * Math.PI * 2 },
                uPlayerPos: { value: new THREE.Vector2(0, 0) },
                uLightAngle: { value: 0 },
                uLightOn: { value: false },
                uLightFOV: { value: 0.52 }, // ~30 degrees total
                uVisibilityThreshold: { value: 7500.0 }
            },
            vertexShader: TrackerReturnShader.vertexShader,
            fragmentShader: TrackerReturnShader.fragmentShader,
            transparent: true,
            depthWrite: false,
            side: THREE.DoubleSide
        });

        const mesh = new THREE.Mesh(geometry, material);
        mesh.position.set(tracker.x, tracker.y, 6);
        this.scene.add(mesh);

        const wave = {
            id: 'return_' + tracker.id + '_' + Date.now(),
            mesh,
            material,
            originX: tracker.x,
            originY: tracker.y,
            radius: 0,
            startTime: performance.now(),
            sourceTrackerId: tracker.id,
            color
        };

        this.returnWaves.push(wave);
    }

    /**
     * Calculate tracker color based on its order in the array
     * Oldest = deep blue (0, 0, 1), Newest = deep red (1, 0, 0)
     */
    calculateTrackerColor(trackerData, allTrackers) {
        if (allTrackers.length === 0) {
            return new THREE.Color(0.5, 0, 0.5);
        }

        // Sort by createdAt to determine position in gradient
        const sorted = [...allTrackers].sort((a, b) => a.createdAt - b.createdAt);
        const index = sorted.findIndex(t => t.id === trackerData.id);

        if (sorted.length === 1) {
            // Single tracker: midpoint color (purple)
            return new THREE.Color(0.5, 0, 0.5);
        }

        // t = 0 for oldest (blue), t = 1 for newest (red)
        const t = index / (sorted.length - 1);

        // Blue (0, 0, 0.8) -> Purple (0.5, 0, 0.5) -> Red (0.8, 0, 0)
        // No green in the mix
        return new THREE.Color(t * 0.8, 0, (1 - t) * 0.8);
    }

    /**
     * Update all waves
     */
    update(dt, state, cameraX, cameraY) {
        const now = performance.now();

        // Update player ping waves
        for (let i = this.pingWaves.length - 1; i >= 0; i--) {
            const wave = this.pingWaves[i];

            // Expand radius
            wave.radius += this.config.signalSpeed * dt;

            // Update shader uniforms
            wave.material.uniforms.uRadius.value = wave.radius;
            wave.material.uniforms.uTime.value = now / 1000;

            // Check for tracker triggers
            if (state && state.trackers) {
                state.trackers.forEach(tracker => {
                    if (wave.triggeredTrackers.has(tracker.id)) return;

                    const dx = tracker.x - wave.originX;
                    const dy = tracker.y - wave.originY;
                    const trackerDist = Math.sqrt(dx * dx + dy * dy);
                    const reachDist = wave.radius;

                    if (reachDist >= trackerDist) {
                        // Check for directional range extension (2x range)
                        let maxDist = this.config.maxSignalDistance;

                        // Use the owner of the wave (the pinger) for directional sensitivity
                        const ship = state.ships && state.ships.find(s => s.id === wave.ownerId);
                        const isLightOn = ship?.light?.on;

                        if (isLightOn) {
                            if (ship) {
                                // Direction must be from CURRENT ship position to tracker
                                const toTrackerActual = new THREE.Vector2(tracker.x - ship.x, tracker.y - ship.y).normalize();
                                const lightDir = new THREE.Vector2(Math.cos(ship.angle), Math.sin(ship.angle));
                                const dot = toTrackerActual.dot(lightDir);

                                // dot > 0.866 is 30 deg half-cone (60 deg total)
                                // We keep detection generous so it triggers before the shader masks it
                                if (dot > 0.85) {
                                    maxDist *= 2.0;
                                }
                            }
                        }

                        if (trackerDist <= maxDist) {
                            wave.triggeredTrackers.add(tracker.id);

                            // Calculate return delay based on distance
                            const returnDelay = trackerDist / this.config.signalSpeed;

                            setTimeout(() => {
                                this.spawnTrackerReturn(tracker, state.trackers, wave);
                            }, returnDelay * 1000);
                        }
                    }
                });
            }

            // Remove if past max radius
            if (wave.radius > wave.maxRadius * 1.2) {
                this.scene.remove(wave.mesh);
                wave.mesh.geometry.dispose();
                wave.material.dispose();
                this.pingWaves.splice(i, 1);
            }
        }

        // Update return waves
        for (let i = this.returnWaves.length - 1; i >= 0; i--) {
            const wave = this.returnWaves[i];

            // Expand radius
            wave.radius += this.config.signalSpeed * dt;

            // Update shader uniforms
            wave.material.uniforms.uRadius.value = wave.radius;
            wave.material.uniforms.uTime.value = now / 1000;

            // Update directional masking uniforms
            if (state.ships) {
                // Return signals should be masked based on the LOCAL player's light
                // Since this system is client-side, we should find the local player
                // If localPlayerId wasn't passed, we'll fallback to ships[0] but that's risky.
                // It's better to pass localPlayerId to update.
                const player = (this.localPlayerId) ?
                    state.ships.find(s => s.id === this.localPlayerId) :
                    state.ships[0];

                if (player) {
                    wave.material.uniforms.uPlayerPos.value.set(player.x, player.y);
                    wave.material.uniforms.uLightAngle.value = player.angle;
                    wave.material.uniforms.uLightOn.value = player.light?.on || false;
                }
            }

            // Check if reached player (camera position)
            const dx = cameraX - wave.originX;
            const dy = cameraY - wave.originY;
            const distToPlayer = Math.sqrt(dx * dx + dy * dy);

            // Fade out after passing player
            if (wave.radius > distToPlayer + 2000) {
                wave.material.uniforms.uOpacity.value *= 0.85;

                if (wave.material.uniforms.uOpacity.value < 0.01) {
                    this.scene.remove(wave.mesh);
                    wave.mesh.geometry.dispose();
                    wave.material.dispose();
                    this.returnWaves.splice(i, 1);
                }
            }
        }
    }

    /**
     * Dispose of all resources
     */
    dispose() {
        this.pingWaves.forEach(wave => {
            this.scene.remove(wave.mesh);
            wave.mesh.geometry.dispose();
            wave.material.dispose();
        });
        this.returnWaves.forEach(wave => {
            this.scene.remove(wave.mesh);
            wave.mesh.geometry.dispose();
            wave.material.dispose();
        });
        this.pingWaves = [];
        this.returnWaves = [];
    }
}

export { PingScanLineShader, TrackerReturnShader };
