import * as THREE from 'three';
import { DUST_VERTEX, DUST_FRAGMENT } from '../shaders/dust.glsl.js';

export class StochasticDustSystem {
    constructor(scene) {
        this.scene = scene;
        this.MAX_DUST = 10000;
        this.layers = 5;

        // --- 1. DETERMINISTIC TEXTURE GENERATION ---
        this.texture = this.generateDustTexture();

        // --- 2. INSTANCED MESH SETUP ---
        const geo = new THREE.BufferGeometry();
        const vertices = new Float32Array([
            -0.5, -0.5, 0,
            0.5, -0.5, 0,
            -0.5, 0.5, 0
        ]);
        geo.setAttribute('position', new THREE.BufferAttribute(vertices, 3));

        this.aSpawnPos = new Float32Array(this.MAX_DUST * 3);
        this.aVelocity = new Float32Array(this.MAX_DUST * 3);
        this.aPhase = new Float32Array(this.MAX_DUST * 1);
        this.aRotationAxis = new Float32Array(this.MAX_DUST * 3);
        this.aScale = new Float32Array(this.MAX_DUST * 1);
        this.aLayer = new Float32Array(this.MAX_DUST * 1);

        // --- Added for dynamic shimmering on hit ---
        this.aSpinSpeed = new Float32Array(this.MAX_DUST);
        this.aBaseSpinSpeed = new Float32Array(this.MAX_DUST);

        const instGeo = new THREE.InstancedBufferGeometry().copy(geo);
        instGeo.instanceCount = this.MAX_DUST;
        instGeo.setAttribute('aSpawnPos', new THREE.InstancedBufferAttribute(this.aSpawnPos, 3));
        instGeo.setAttribute('aVelocity', new THREE.InstancedBufferAttribute(this.aVelocity, 3));
        instGeo.setAttribute('aPhase', new THREE.InstancedBufferAttribute(this.aPhase, 1));
        instGeo.setAttribute('aRotationAxis', new THREE.InstancedBufferAttribute(this.aRotationAxis, 3));
        instGeo.setAttribute('aScale', new THREE.InstancedBufferAttribute(this.aScale, 1));
        instGeo.setAttribute('aLayer', new THREE.InstancedBufferAttribute(this.aLayer, 1));

        this.material = new THREE.ShaderMaterial({
            uniforms: {
                uTime: { value: 0 },
                uShipPos: { value: new THREE.Vector2(0, 0) },
                uLightPos: { value: new THREE.Vector3(0, 0, 10) },
                uLightIntensity: { value: 1.0 },
                uDustMap: { value: this.texture },
                uRadiusScalar: { value: 1.0 },
                uSizeScalar: { value: 1.0 },
                uDensityScalar: { value: 1.0 },
                uGlintStrength: { value: 1.0 },
                uViewRadius: { value: 2000.0 },
                uLightDecay: { value: 2.0 },
                uSpotActive: { value: 0.0 },
                uSpotDir: { value: new THREE.Vector2(0, 0) },
                uSpotIntensity: { value: 0.0 },
                uSpotCosCutoff: { value: 0.0 },
                uSpotRange: { value: 2000.0 },
                uSpotDecay: { value: 2.0 }
            },
            vertexShader: DUST_VERTEX,
            fragmentShader: DUST_FRAGMENT,
            transparent: true,
            depthWrite: false,
            side: THREE.DoubleSide,
            blending: THREE.AdditiveBlending
        });

        this.mesh = new THREE.Mesh(instGeo, this.material);
        this.mesh.frustumCulled = false;
        this.scene.add(this.mesh);

        this.audioManager = null;
        this.lastDustSoundTime = 0;
        this.initDust();
    }

    generateDustTexture() {
        const size = 16;
        const data = new Uint8Array(size * size * 4);

        for (let y = 0; y < size; y++) {
            for (let x = 0; x < size; x++) {
                const idx = (y * size + x) * 4;
                const isInside = (x >= 2 && y >= 2 && (x + y) <= 16);

                if (isInside) {
                    data[idx + 0] = 80;
                    const dX = x - 2;
                    const dY = y - 2;
                    const dH = 16 - (x + y);
                    const minDist = Math.min(dX, dY, dH);
                    const reflectivity = minDist < 1 ? 255 : (minDist < 2 ? 180 : 100);
                    data[idx + 1] = reflectivity;
                    data[idx + 2] = 200;
                    data[idx + 3] = 255;
                } else {
                    data[idx + 0] = 0; data[idx + 1] = 0; data[idx + 2] = 0; data[idx + 3] = 0;
                }
            }
        }
        const tex = new THREE.DataTexture(data, size, size, THREE.RGBAFormat);
        tex.needsUpdate = true;
        return tex;
    }

    initDust() {
        for (let i = 0; i < this.MAX_DUST; i++) {
            this.aSpawnPos[i * 3 + 0] = (Math.random() - 0.5) * 8000;
            this.aSpawnPos[i * 3 + 1] = (Math.random() - 0.5) * 8000;
            this.aSpawnPos[i * 3 + 2] = 0;

            const speed = Math.pow(Math.random(), 3.0) * 150.0;
            const angle = Math.random() * Math.PI * 2;
            this.aVelocity[i * 3 + 0] = Math.cos(angle) * speed;
            this.aVelocity[i * 3 + 1] = Math.sin(angle) * speed;
            this.aVelocity[i * 3 + 2] = 0;

            this.aPhase[i] = Math.random() * Math.PI * 2;
            this.aRotationAxis[i * 3 + 0] = Math.random() - 0.5;
            this.aRotationAxis[i * 3 + 1] = Math.random() - 0.5;
            this.aRotationAxis[i * 3 + 2] = Math.random() - 0.5;

            this.aScale[i] = 2.0 + Math.random() * 4.0;
            this.aLayer[i] = Math.floor(Math.random() * this.layers);

            const baseSpin = 3.0 + Math.random() * 7.0;
            this.aBaseSpinSpeed[i] = baseSpin;
            this.aSpinSpeed[i] = baseSpin;
        }

        const geo = this.mesh.geometry;
        geo.attributes.aSpawnPos.needsUpdate = true;
        geo.attributes.aVelocity.needsUpdate = true;
        geo.attributes.aPhase.needsUpdate = true;
        geo.attributes.aRotationAxis.needsUpdate = true;
        geo.attributes.aScale.needsUpdate = true;
        geo.attributes.aLayer.needsUpdate = true;
    }

    setAudioManager(audioManager) {
        this.audioManager = audioManager;
    }

    update(shipX, shipY, shipVX, shipVY, lightRadius, config, dt, asteroids = [], spotActive = false, spotDir = null) {
        const now = performance.now() / 1000;
        this.material.uniforms.uTime.value = now;
        this.material.uniforms.uShipPos.value.set(shipX, shipY);
        this.material.uniforms.uRadiusScalar.value = config.dustRadiusScalar || 1.0;
        this.material.uniforms.uSizeScalar.value = config.dustSizeScalar || 1.0;
        this.material.uniforms.uDensityScalar.value = config.dustDensityScalar || 1.0;
        this.material.uniforms.uGlintStrength.value = config.dustGlintStrength || 1.0;
        this.material.uniforms.uViewRadius.value = 2000.0;

        const lZ = config.lightZ || 12; // Matching the user's latest default
        this.material.uniforms.uLightPos.value.set(shipX, shipY, lZ);
        this.material.uniforms.uLightDecay.value = config.lightDecay || 2.0;
        // Normalize light intensity for shader
        this.material.uniforms.uLightIntensity.value = (config.lightIntensity || 100000) / 100000.0;

        // SPOT LIGHT UPDATE
        this.material.uniforms.uSpotActive.value = spotActive ? 1.0 : 0.0;
        if (spotActive && spotDir) {
            this.material.uniforms.uSpotDir.value.copy(spotDir);
            this.material.uniforms.uSpotIntensity.value = (config.spotLightIntensity || 200000) / 100000.0;
            const fovRad = (config.spotLightFOV || 15) * Math.PI / 180;
            this.material.uniforms.uSpotCosCutoff.value = Math.cos(fovRad);
            this.material.uniforms.uSpotRange.value = config.spotLightRange || 2000;
            this.material.uniforms.uSpotDecay.value = config.spotLightDecay ?? 2.0;
        }

        const boxSize = 2500 * (config.dustRadiusScalar || 1.0) + 1000;
        const halfBox = boxSize * 0.5;

        // --- COLLISION LOGIC ---
        // Optimization: Broad-phase filter for nearby asteroids
        const nearbyAsteroids = asteroids.filter(ast => {
            const dx = ast.x - shipX;
            const dy = ast.y - shipY;
            return (dx * dx + dy * dy) < 2250000; // 1500 units radius
        });

        const attrPos = this.mesh.geometry.attributes.aSpawnPos;
        const pos = attrPos.array;
        const attrPhase = this.mesh.geometry.attributes.aPhase;
        const phase = attrPhase.array;
        const vel = this.aVelocity;
        const spin = this.aSpinSpeed;
        const baseSpin = this.aBaseSpinSpeed;
        const restitution = 0.2;
        const shipRadius = 15;

        for (let i = 0; i < this.MAX_DUST; i++) {
            // 1. ROBUST COORDINATE WRAPPING (Move relative to ship first)
            // This ensures collision detection happens in current frame's space
            pos[i * 3 + 0] = ((pos[i * 3 + 0] - shipX + halfBox) % boxSize + boxSize) % boxSize + shipX - halfBox;
            pos[i * 3 + 1] = ((pos[i * 3 + 1] - shipY + halfBox) % boxSize + boxSize) % boxSize + shipY - halfBox;

            // 2. COLLISION PREDICTION
            const px = pos[i * 3 + 0] + vel[i * 3 + 0] * dt;
            const py = pos[i * 3 + 1] + vel[i * 3 + 1] * dt;

            let hit = false;
            let nx = 0, ny = 0;
            let hitRadius = 0;
            let hitOriginX = 0, hitOriginY = 0;
            let hitVelX = 0, hitVelY = 0;

            // Ship Check
            const dxShip = px - shipX;
            const dyShip = py - shipY;
            const distSqShip = dxShip * dxShip + dyShip * dyShip;
            if (distSqShip < shipRadius * shipRadius) {
                hit = true;
                hitOriginX = shipX;
                hitOriginY = shipY;
                hitRadius = shipRadius;
                hitVelX = shipVX;
                hitVelY = shipVY;
                const d = Math.sqrt(distSqShip) || 0.001;
                nx = dxShip / d;
                ny = dyShip / d;
            }

            // Asteroid Check
            if (!hit) {
                for (let j = 0; j < nearbyAsteroids.length; j++) {
                    const ast = nearbyAsteroids[j];
                    const dx = px - ast.x;
                    const dy = py - ast.y;
                    const r = ast.radius || 30;
                    const distSq = dx * dx + dy * dy;
                    if (distSq < r * r) {
                        hit = true;
                        hitOriginX = ast.x;
                        hitOriginY = ast.y;
                        hitRadius = r;
                        hitVelX = ast.vx || 0;
                        hitVelY = ast.vy || 0;
                        const d = Math.sqrt(distSq) || 0.001;
                        nx = dx / d;
                        ny = dy / d;
                        break;
                    }
                }
            }

            if (hit) {
                // RELATIVE VELOCITY REFLECTION
                // v_rel = v_dust - v_collider
                const rvX = vel[i * 3 + 0] - hitVelX;
                const rvY = vel[i * 3 + 1] - hitVelY;

                const dot = rvX * nx + rvY * ny;
                if (dot < 0) {
                    const nrvX = (rvX - 2 * dot * nx) * restitution;
                    const nrvY = (rvY - 2 * dot * ny) * restitution;

                    // v_dust_new = v_rel_new + v_collider
                    vel[i * 3 + 0] = nrvX + hitVelX;
                    vel[i * 3 + 1] = nrvY + hitVelY;
                }

                // PENETRATION RESOLUTION
                pos[i * 3 + 0] = hitOriginX + nx * (hitRadius + 0.1);
                pos[i * 3 + 1] = hitOriginY + ny * (hitRadius + 0.1);

                // SPIN EXCITATION (Sell the illusion with flicker boost)
                spin[i] = 150.0;

                // DUST COLLISION SOUND (stochastic skipping based on density)
                const now = performance.now();
                if (this.audioManager && (config.sound?.master ?? 1.0) > 0.01) {
                    // Calculate skip probability: if density is high, we skip more often to avoid noise fatigue
                    const localDensity = this.getDensity(px, py); // px, py is collision point

                    // Stochastic settings from config
                    const stochasticity = config.sound?.dustStochasticity ?? 0.5;
                    // Relaxed Base: 0.8 / (1.0 + density * 2.0)
                    // Then interpolate towards 1.0 (always play) if stochasticity is low
                    const baseProb = 0.8 / (1.0 + localDensity * 2.0);
                    const prob = 1.0 - (stochasticity * (1.0 - baseProb));

                    // Intensity based on relative velocity
                    const relVelSq = rvX * rvX + rvY * rvY;
                    const intensity = Math.min(1.5, Math.sqrt(relVelSq) / 50.0);

                    this.audioManager.trigger('dust', {
                        intensity,
                        probability: prob,
                        throttle: 25, // Lower throttle since we have prob skipping
                        pitchRange: 0.3
                    });
                }
            } else {
                pos[i * 3 + 0] = px;
                pos[i * 3 + 1] = py;
            }

            // 3. SPIN UPDATE
            spin[i] = spin[i] * 0.9 + baseSpin[i] * 0.1; // Quick decay to base
            phase[i] += spin[i] * dt;
        }

        attrPos.needsUpdate = true;
        attrPhase.needsUpdate = true;
    }

    getDensity(x, y) {
        const dOrigin = Math.sqrt(x * x + y * y);
        const originBias = (dOrigin < 1000) ? (1.0 - dOrigin / 1000.0) : 0.0;

        const p1 = Math.sin(x * 0.001) * Math.cos(y * 0.001);
        const p2 = Math.sin(x * 0.0003 + y * 0.0002) * 0.5;
        const p3 = Math.cos(x * 0.0005 - y * 0.0004) * 0.3;

        return Math.max(0.1, (p1 + p2 + p3 + 1.0) * 0.5 + originBias);
    }

    destroy() {
        if (this.mesh) {
            if (this.mesh.geometry) this.mesh.geometry.dispose();
            if (this.mesh.material) this.mesh.material.dispose();
            this.scene.remove(this.mesh);
        }
        if (this.texture) this.texture.dispose();
    }
}
