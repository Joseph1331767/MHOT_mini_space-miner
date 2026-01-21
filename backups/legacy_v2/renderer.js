import * as THREE from 'three';
import { EffectComposer, RenderPass, BloomEffect, EffectPass } from 'postprocessing';

export class GameRenderer {
    constructor(containerId) {
        this.container = document.getElementById(containerId);
        this.scene = new THREE.Scene();
        this.scene.background = new THREE.Color(0x000000);

        const aspect = window.innerWidth / window.innerHeight;
        const d = 1000;
        this.camera = new THREE.OrthographicCamera(-d * aspect, d * aspect, d, -d, 1, 10000);
        this.camera.position.z = 1000;

        this.renderer = new THREE.WebGLRenderer({
            antialias: false,
            powerPreference: "high-performance"
        });
        this.renderer.setSize(window.innerWidth, window.innerHeight);
        this.renderer.setPixelRatio(window.devicePixelRatio);
        this.container.appendChild(this.renderer.domElement);

        // --- POST-PROCESSING ---
        this.composer = new EffectComposer(this.renderer);
        this.composer.addPass(new RenderPass(this.scene, this.camera));

        this.bloomEffect = new BloomEffect({
            intensity: 1.5,
            luminanceThreshold: 0.1,
            luminanceSmoothing: 0.9,
            mipmapBlur: true,
            radius: 0.4
        });
        this.composer.addPass(new EffectPass(this.camera, this.bloomEffect));

        // --- LIGHTING ---
        // Ambient light removed for true darkness

        this.entities = new Map();

        // --- PARTICLE SYSTEM ---
        this.particles = [];
        // Soft circular geometry for puffs
        this.particleGeo = new THREE.CircleGeometry(6, 8);
        this.particleMat = new THREE.MeshBasicMaterial({
            color: 0xffffff, // White thrusters
            transparent: true,
            opacity: 0.6,
            blending: THREE.AdditiveBlending
        });

        // Geometries
        this.shipGeo = new THREE.PlaneGeometry(60, 60);
        this.astGeo = new THREE.PlaneGeometry(1, 1);
        this.cpGeo = new THREE.PlaneGeometry(60, 60);

        this.textureLoader = new THREE.TextureLoader();

        // --- ASSET POOLS ---
        this.assetPools = { 0: [], 1: [], 2: [] };
        this.normalPools = { 0: [], 1: [], 2: [] };
        this.heightPools = { 0: [], 1: [], 2: [] };

        this.sphereBaseHeight = this.textureLoader.load('/assets/sphere_base_height.png');
        this.crescentMask = this.textureLoader.load('/assets/crescent_occlusion_mask.png');

        const groupNames = ['rock_deep', 'rock_level', 'rock_top'];
        groupNames.forEach((name, layer) => {
            for (let k = 1; k <= 3; k++) {
                const url = `/assets/ran_asset_pools/${name}/asteroid_${k}.png`;
                const normUrl = `/assets/ran_asset_pools/${name}/asteroid_${k}_normal.png`;
                const heightUrl = `/assets/ran_asset_pools/${name}/asteroid_${k}_height.png`;
                this.assetPools[layer].push(this.textureLoader.load(url));
                this.normalPools[layer].push(this.textureLoader.load(normUrl));
                this.heightPools[layer].push(this.textureLoader.load(heightUrl));
            }
        });

        this.shipOnTex = this.textureLoader.load('/assets/ship_on.png');
        this.shipOffTex = this.textureLoader.load('/assets/ship_off.png');
        this.shipNormalTex = this.textureLoader.load('/assets/ship_off_normal.png');

        this.starBaseX = 0;
        this.starBaseY = 0;
        this.pingWaves = [];

        this.initStarfield();

        window.addEventListener('resize', () => this.onWindowResize());

        // this.shadowTexture = this.generateShadowTexture();

        // --- PHASE 11: CAMERA & ZOOM SETUP ---
        this.zoomState = 0; // 0=Mid, 1=Far, 2=Close
        this.zoomTarget = 1200;
        this.zoomCurrent = 1200;
        this.zoomConfig = {
            0: { center: 1200, min: 800, max: 1800 },   // Mid (Combat)
            1: { center: 3000, min: 2000, max: 10000 }, // Far (Tactical)
            2: { center: 500, min: 200, max: 700 }      // Close (Detail)
        };

        // Window Events for Zoom
        window.addEventListener('keydown', (e) => {
            if (e.key.toLowerCase() === 'c') {
                // Cycle: 0 (Mid) -> 1 (Far) -> 2 (Close) -> 0
                this.zoomState = (this.zoomState + 1) % 3;
                this.zoomTarget = this.zoomConfig[this.zoomState].center;
            }
        });

        // Velocity Smoothing State
        // Velocity Smoothing State
        // this.camLeadVx = 0; // Removed per user feedback
        // this.camLeadVy = 0;

        window.addEventListener('wheel', (e) => {
            const range = this.zoomConfig[this.zoomState];
            const direction = Math.sign(e.deltaY);
            // Zoom OUT (positive delta) -> Increase View Size (increase zoomTarget)
            // Zoom IN (negative delta) -> Decrease View Size
            const step = this.zoomState === 0 ? 100 : 250;
            this.zoomTarget += direction * step;

            // Clamp
            this.zoomTarget = Math.max(range.min, Math.min(range.max, this.zoomTarget));
        });
    }

    generateShadowTexture() {
        const size = 512;
        const canvas = document.createElement('canvas');
        canvas.width = size;
        canvas.height = size;
        const ctx = canvas.getContext('2d');

        // Clear
        ctx.fillStyle = '#000000'; // Start full black
        ctx.fillRect(0, 0, size, size);

        // Draw "Lit" area (Transparent)
        // We simulate light coming from the RIGHT (+X)
        const cx = size / 2;
        const cy = size / 2;
        const radius = size * 0.45;

        // Create a radial gradient that is offset to the right to simulate directional light
        // Outer circle is the asteroid edge.
        // We want the right side to be transparent (lit), left side black (shadow).

        // 1. Mask out the circle shape first (so corners are transparent/ignored? No, corners of overlay should be transparent... wait)
        // The overlay sits ON TOP of the asteroid.
        // We want the overlay to darken the asteroid.
        // So pixels = (Original * Overlay).
        // Transparent (alpha=0) = No change? 
        // No, we want "Shadow" to be Black Color with High Alpha. "Lit" to be Transparent (Alpha 0).

        ctx.clearRect(0, 0, size, size); // Start fully transparent

        // Draw the Shadow (Black)
        // We want a gradient from Left (Black) to Right (Transparent) but spherical

        const grd = ctx.createRadialGradient(cx - radius * 0.4, cy, radius * 0.2, cx, cy, radius);
        grd.addColorStop(0, 'rgba(0,0,0,0)'); // Highlight spot? No, we want shadow map.

        // Let's invert: Draw a big black circle, then erase the "lit" part?
        // Better: Draw the "Shadow Crescent".

        ctx.fillStyle = 'rgba(0,0,0,1)';

        // Draw full black circle
        ctx.beginPath();
        ctx.arc(cx, cy, radius, 0, Math.PI * 2);
        ctx.fill();

        // Composite mode to "cut out" the light
        ctx.globalCompositeOperation = 'destination-out';

        // Draw the "Light Source" sphere shifting right
        const lightGrd = ctx.createRadialGradient(cx + radius * 0.5, cy, radius * 0.2, cx + radius * 0.2, cy, radius * 1.2);
        lightGrd.addColorStop(0, 'rgba(0,0,0,1)'); // Cut out completely at hot spot
        lightGrd.addColorStop(0.6, 'rgba(0,0,0,0.5)'); // Soft falloff
        lightGrd.addColorStop(1, 'rgba(0,0,0,0)');

        ctx.fillStyle = lightGrd;
        ctx.beginPath();
        ctx.arc(cx, cy, radius * 1.5, 0, Math.PI * 2); // Larger arc to cut
        ctx.fill();

        // Reset
        ctx.globalCompositeOperation = 'source-over';

        const tex = new THREE.CanvasTexture(canvas);
        tex.minFilter = THREE.LinearFilter; // Smooth
        tex.magFilter = THREE.LinearFilter;
        return tex;
    }

    initStarfield() {
        this.starLayers = [];
        const LAYER_CONFIGS = [
            { count: 1800, parallax: 0, size: 1.2, color: new THREE.Color(0x333333), z: -800 },
            { count: 400, parallax: 0.02, size: 1.8, color: new THREE.Color(0x555555), z: -700 },
            { count: 150, parallax: 0.05, size: 2.5, color: new THREE.Color(0x888888), z: -600 }
        ];

        const starVertexShader = `
            uniform float uTime;
            uniform vec2 uOffset;
            uniform float uParallax;
            uniform float uBoxSize;
            uniform float uSize;
            attribute float aPhase;
            varying float vAlpha;

            void main() {
                vec3 pos = position;
                
                // The key: Apply modulo to the offset BEFORE applying parallax
                // This keeps numbers small and prevents precision issues at large distances
                float halfBox = uBoxSize * 0.5;
                
                // Wrap the offset itself so it never grows too large
                vec2 wrappedOffset = mod(uOffset * uParallax + halfBox, uBoxSize) - halfBox;
                
                // Now apply the wrapped offset to star position
                pos.xy -= wrappedOffset;
                
                // Wrap the resulting position back into the visible box
                pos.x = mod(pos.x + halfBox, uBoxSize) - halfBox;
                pos.y = mod(pos.y + halfBox, uBoxSize) - halfBox;
                
                vec4 mvPosition = modelViewMatrix * vec4(pos, 1.0);
                gl_PointSize = uSize * (1.0 + 0.2 * sin(uTime * 2.0 + aPhase));
                gl_Position = projectionMatrix * mvPosition;
                
                // Add a bit of fading near the edges of the box to prevent popping
                float dist = length(pos.xy / halfBox);
                vAlpha = smoothstep(1.0, 0.8, dist);
            }
        `;

        const starFragmentShader = `
            uniform vec3 uColor;
            varying float vAlpha;
            void main() {
                float d = length(gl_PointCoord - 0.5);
                if (d > 0.5) discard;
                gl_FragColor = vec4(uColor, vAlpha * 0.8);
            }
        `;

        LAYER_CONFIGS.forEach(cfg => {
            const geo = new THREE.BufferGeometry();
            const pos = [];
            const phases = [];
            for (let i = 0; i < cfg.count; i++) {
                pos.push((Math.random() - 0.5) * 4000, (Math.random() - 0.5) * 4000, cfg.z);
                phases.push(Math.random() * Math.PI * 2);
            }
            geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
            geo.setAttribute('aPhase', new THREE.Float32BufferAttribute(phases, 1));

            const mat = new THREE.ShaderMaterial({
                uniforms: {
                    uTime: { value: 0 },
                    uOffset: { value: new THREE.Vector2(0, 0) },
                    uParallax: { value: cfg.parallax },
                    uBoxSize: { value: 4000.0 },
                    uColor: { value: cfg.color },
                    uSize: { value: cfg.size }
                },
                vertexShader: starVertexShader,
                fragmentShader: starFragmentShader,
                transparent: true,
                depthWrite: false
            });

            const points = new THREE.Points(geo, mat);
            this.scene.add(points);
            this.starLayers.push(points);
        });
    }

    onWindowResize() {
        const aspect = window.innerWidth / window.innerHeight;
        const d = this.zoomCurrent || 1000;
        this.camera.left = -d * aspect;
        this.camera.right = d * aspect;
        this.camera.top = d;
        this.camera.bottom = -d;
        this.camera.updateProjectionMatrix();
        this.renderer.setSize(window.innerWidth, window.innerHeight);
        this.composer.setSize(window.innerWidth, window.innerHeight);
    }

    render(state, localPlayerId) {
        if (!state) return;

        // Sync Ships
        this.syncEntities(state.ships, 'ship', (mesh, data) => {
            mesh.position.set(data.x, data.y, 10); // Standard ship plane
            mesh.rotation.z = data.angle - Math.PI / 2;

            if (data.id === localPlayerId) {
                // PHASE 11: SMOOTH ZOOM LERP
                const zoomLerpSpeed = 0.05; // 5% per frame
                if (Math.abs(this.zoomCurrent - this.zoomTarget) > 1.0) {
                    this.zoomCurrent += (this.zoomTarget - this.zoomCurrent) * zoomLerpSpeed;
                    // Update projection
                    this.onWindowResize(); // Lazy way to update projection bounds
                }

                // PHASE 14.2: SYSTEM CENTROID CAMERA
                // No "lead", just center on the weighted average of the ship + payloads.
                // This keeps the ship from swinging off-screen during heavy turns but stays stable.

                let targetX = data.x;
                let targetY = data.y;

                let payloadCount = 0;
                let payloadX = 0;
                let payloadY = 0;

                if (state.checkpoints) {
                    state.checkpoints.forEach(cp => {
                        if (cp.capturedBy === localPlayerId) {
                            payloadX += cp.x;
                            payloadY += cp.y;
                            payloadCount++;
                        }
                    });
                }

                if (payloadCount > 0) {
                    // Weighted Center: Ship counts as 2, Payloads count as 1?
                    // Or simple average? Simple average pulls camera too far back.
                    // Weighted: Ship is main focus.
                    const shipWeight = 2.0;
                    const avgPayloadX = payloadX / payloadCount;
                    const avgPayloadY = payloadY / payloadCount;

                    targetX = (targetX * shipWeight + avgPayloadX) / (shipWeight + 1);
                    targetY = (targetY * shipWeight + avgPayloadY) / (shipWeight + 1);
                }

                // Sync Camera Position Directly (No lerp on position itself, just locked to calculcated target)
                this.camera.position.set(targetX, targetY, 1000);

                this.camera.rotation.z = data.angle - Math.PI / 2;

                // Update Starfield - layers follow camera, shader handles parallax offset
                this.starLayers.forEach((layer, idx) => {
                    // Physically move star layers to camera position
                    layer.position.set(this.camera.position.x, this.camera.position.y, layer.position.z);

                    // Pass the camera position for parallax calculation in shader
                    layer.material.uniforms.uOffset.value.set(this.camera.position.x, this.camera.position.y);
                    layer.material.uniforms.uTime.value = performance.now() / 1000;
                });
            }

            const input = data.input;
            if (input) {
                const active = input.forward || input.backward || input.left || input.right || input.rotLeft || input.rotRight;
                mesh.material.map = active ? this.shipOnTex : this.shipOffTex;

                // Burst spawning based on input changes or retrigger
                if (!mesh.userData.lastRetrigger) mesh.userData.lastRetrigger = 0;
                if (!mesh.userData.lastInput) mesh.userData.lastInput = {};

                const checkBurst = (key) => input[key] && (!mesh.userData.lastInput[key] || input.retrigger !== mesh.userData.lastRetrigger);

                if (active) {
                    this.triggerThrusterPuffs(mesh, data, input, checkBurst);
                }

                // Trigger Ping on Space bar (only for local player)
                if (data.id === localPlayerId) {
                    if (input.ping && !mesh.userData.lastPing) {
                        this.triggerPing(data.x, data.y, state);
                    }
                    mesh.userData.lastPing = input.ping;
                }

                mesh.userData.lastInput = { ...input };
                mesh.userData.lastRetrigger = input.retrigger;
            }

            if (mesh.userData.light) {
                const l = mesh.userData.light;
                const rCfg = state.config?.rendering || {};
                l.position.set(data.x, data.y, rCfg.lightZ ?? 10.0);
                l.visible = data.light ? data.light.on : false;
                l.intensity = data.light ? (data.light.battery / 100) * (rCfg.lightIntensity || 3500000) : 0;
                l.decay = rCfg.lightDecay || 2.0;
            }
        });

        // Update global rendering uniforms (Bloom, Volumetrics) once per frame
        if (state.config?.rendering) {
            const rCfg = state.config.rendering;
            const bloomPass = this.composer.passes.find(p => p.bloomEffect);
            if (bloomPass) {
                bloomPass.bloomEffect.intensity = rCfg.bloomIntensity;
                bloomPass.bloomEffect.luminanceMaterial.threshold = rCfg.bloomThreshold;
            }

            const localShip = state.ships.find(s => s.id === localPlayerId);
            const lightPos = localShip ? new THREE.Vector3(localShip.x, localShip.y, rCfg.lightZ ?? 10.0) : new THREE.Vector3(0, 0, 1000);

            this.entities.forEach((mesh) => {
                // Global sync for non-asteroid entities if needed, but asteroids have their own loop
            });
        }

        // Sync Asteroids
        this.syncEntities(state.asteroids, 'asteroid', (mesh, data) => {
            // PHASE 3.26: Z-Depth Overhaul
            let z = 0;
            if (data.layer === 0) z = -20;
            else if (data.layer === 1) z = 0;
            else if (data.layer === 2) z = 30; // Above player

            mesh.position.set(data.x, data.y, z);
            mesh.rotation.z = data.a;
            mesh.scale.set(data.r * 2 * 1.5, data.r * 2 * 1.5, 1);

            const mat = mesh.material;
            if (mat.userData.uRadius) {
                const rCfg = state.config?.rendering || {};
                const localShip = state.ships.find(s => s.id === localPlayerId);
                const lZ = rCfg.lightZ ?? 5.0; // Slider is 1-40, default to something low if missing
                const lightPos = localShip ? new THREE.Vector3(localShip.x, localShip.y, lZ) : new THREE.Vector3(0, 0, 1000);

                mat.userData.uRadius.value = data.r;
                mat.userData.uRotation.value = data.a;
                mat.userData.uLayer.value = data.layer;
                mat.userData.uHeightStrength.value = rCfg.heightStrength ?? 0.4;
                mat.userData.uSphereStrength.value = (rCfg.sphereStrength ?? 0.6) * (data.r * 0.1);
                mat.userData.uAsteroidPos.value.copy(mesh.position);

                // Sync Light Position
                let effectiveLightPos = lightPos.clone();
                if (data.layer === 2) {
                    // Fake the light to be above the top layer to preserve the volumetric highlight
                    // Previous delta was 8 (Ship 10, Ast 2). Now Ast is 30, so fake ship at 38.
                    effectiveLightPos.z = mesh.position.z + 8.0;
                }
                mat.userData.uLightPos.value.copy(effectiveLightPos);

                // New Phase 3.24 Lighting Controls
                mat.userData.uShadowSoftness.value = rCfg.shadowSoftness ?? 0.1;
                mat.userData.uVirtualDist.value = rCfg.virtualDist ?? 6.0;

                // Dynamic Cutoff: Increase cutoff as distance increases to simulate sunset/shallowing light
                const distToShip = mesh.position.distanceTo(lightPos);
                const distFactor = Math.min(0.5, distToShip / 8000.0); // Shift horizon by up to 0.5 at 8k distance
                mat.userData.uShadowCutoff.value = (rCfg.shadowCutoff ?? 0.0) + distFactor;

                // Phase 3.25: Light Angle for Orientation Isolation
                const dx = lightPos.x - mesh.position.x;
                const dy = lightPos.y - mesh.position.y;
                mat.userData.uLightAngle.value = Math.atan2(dy, dx);

                // --- SHADOW OVERLAY SYNC (DISABLED) ---
                /*
                if (mat.userData.uLayer.value === 1 && mesh.children.length > 0) {
                    const shadowMesh = mesh.children[0];
                    if (shadowMesh.userData.isShadow) {
                        // Calculate angle to light
                        const dx = lightPos.x - mesh.position.x;
                        const dy = lightPos.y - mesh.position.y;
                        const angleToLight = Math.atan2(dy, dx);
 
                        // Set world rotation of shadow to face light
                        // Child rotation = Desired World Rotation - Parent World Rotation
                        shadowMesh.rotation.z = angleToLight - mesh.rotation.z;
 
                        // Sync intensity with sphereStrength slider
                        // rCfg.sphereStrength usually 0.0 - 2.0.
                        // Shadow opacity mapping:
                        shadowMesh.material.opacity = (rCfg.sphereStrength ?? 0.6) * 1.5; // Bump it up a bit
                    }
                }
                */
            }

            const pool = this.assetPools[data.layer] || this.assetPools[1];
            const normPool = this.normalPools[data.layer] || this.normalPools[1];
            const heightPool = this.heightPools[data.layer] || this.heightPools[1];
            const k = Math.max(0, (data.k || 1) - 1);

            if (mat && mat.map !== pool[k]) {
                mat.map = pool[k];
                mat.normalMap = normPool[k];
                mat.userData.heightMap.value = heightPool[k];
                mat.userData.sphereBase.value = this.sphereBaseHeight;

                if (data.layer === 0) { mat.opacity = 0.3; mat.color.set(0x444444); }
                else if (data.layer === 2) { mat.color.set(0xffffff); mat.opacity = 1.0; } // Keep white so rim can be colored!
                else { mat.opacity = 1.0; mat.color.set(0xffffff); }
                mat.needsUpdate = true;
            }
            mesh.material.normalScale.set(1.5, 1.5);
        });

        // Sync Checkpoints
        this.syncEntities(state.checkpoints, 'cp', (mesh, data) => {
            mesh.position.set(data.x, data.y, 8);
            mesh.rotation.z = data.angle - Math.PI / 2;
            const s = (data.scale || 1.0) * 0.8;
            mesh.scale.set(s, s, 1);
            mesh.material.map = data.capturedBy ? this.shipOnTex : this.shipOffTex;
            mesh.material.opacity = data.passed ? 0.3 : 1.0;
        });

        this.updateParticles();
        this.updatePingWaves();
        const rCfg = state.config?.rendering || {};
        this.updateTrails(state, localPlayerId, rCfg);

        // --- BLOOM UPDATE ---
        if (this.bloomEffect) {
            this.bloomEffect.intensity = rCfg.bloomIntensity ?? 1.5;
            this.bloomEffect.luminanceMaterial.threshold = rCfg.bloomThreshold ?? 0.1;
        }

        const stateIds = new Set([
            ...state.ships.map(s => s.id),
            ...state.asteroids.map(a => a.id),
            ...state.checkpoints.map(c => c.id)
        ]);

        for (const [id, mesh] of this.entities) {
            if (!stateIds.has(id)) {
                if (mesh.userData.light) this.scene.remove(mesh.userData.light);
                this.scene.remove(mesh);
                this.entities.delete(id);
            }
        }

        this.composer.render();
    }

    triggerThrusterPuffs(mesh, data, input, checkBurst) {
        const s = 30; // Half-size of ship (60/2)
        const angle = data.angle;
        const cos = Math.cos(angle), sin = Math.sin(angle);
        const perpX = -sin, perpY = cos;

        // Exhaust directions in world space
        const DIR_BACK = angle + Math.PI;
        const DIR_FRONT = angle;
        const DIR_LEFT = angle - Math.PI / 2;
        const DIR_RIGHT = angle + Math.PI / 2;

        const pwr = input.power || 0.5;
        const qty = Math.max(3, Math.round(15 * pwr));
        const spd = Math.max(4, 12 * pwr);

        const addPuff = (offsetX, offsetY, dir) => {
            for (let i = 0; i < qty; i++) {
                const p = new THREE.Mesh(this.particleGeo, this.particleMat.clone());
                // Rotate offset by ship angle
                const wx = data.x + offsetX * cos - offsetY * sin;
                const wy = data.y + offsetX * sin + offsetY * cos;
                p.position.set(wx, wy, 10); // Thrusters on ship plane
                const a = dir + (Math.random() - 0.5) * 0.6;
                const v = spd * (0.5 + Math.random() * 0.5);
                p.userData = { vx: Math.cos(a) * v, vy: Math.sin(a) * v, life: 1.0 };
                this.scene.add(p);
                this.particles.push(p);
            }
        };

        // Logic aligned with input.js swap:
        // 'forward' input comes from 'S' key (Rear Thrusters) -> Expect puff from rear (DIR_BACK) pushing ship forward
        // 'backward' input comes from 'W' key (Front Thrusters) -> Expect puff from front (DIR_FRONT) pushing ship backward
        if (checkBurst('forward')) addPuff(-s, 0, DIR_BACK);
        if (checkBurst('backward')) addPuff(s, 0, DIR_FRONT);
        if (checkBurst('left')) addPuff(0, s, DIR_RIGHT);
        if (checkBurst('right')) addPuff(0, -s, DIR_LEFT);

        if (checkBurst('rotRight')) {
            addPuff(s * 0.8, -s * 0.6, DIR_LEFT);
            addPuff(-s * 0.8, s * 0.6, DIR_RIGHT);
        }
        if (checkBurst('rotLeft')) {
            addPuff(s * 0.8, s * 0.6, DIR_RIGHT);
            addPuff(-s * 0.8, -s * 0.6, DIR_LEFT);
        }
    }

    syncEntities(dataList, type, updateFn) {
        dataList.forEach(data => {
            let mesh = this.entities.get(data.id);
            if (!mesh) {
                mesh = this.createMesh(type, data);
                this.entities.set(data.id, mesh);
                this.scene.add(mesh);
            }
            updateFn(mesh, data);
        });
    }

    createMesh(type, data) {
        let mat;
        if (type === 'ship') {
            mat = new THREE.MeshStandardMaterial({
                map: this.shipOffTex,
                normalMap: this.shipNormalTex,
                transparent: true,
                emissive: 0x000000
            });
            const mesh = new THREE.Mesh(this.shipGeo, mat);
            const light = new THREE.PointLight(0xffffff, 1, 0, 2.0);
            this.scene.add(light);
            mesh.userData.light = light;
            return mesh;
        } else if (type === 'asteroid') {
            mat = new THREE.MeshStandardMaterial({
                transparent: true,
                metalness: 0.1,
                roughness: 0.9
            });

            // Initialize all uniforms in userData before compilation
            mat.userData.heightMap = { value: null };
            mat.userData.sphereBase = { value: this.sphereBaseHeight };
            mat.userData.uHeightStrength = { value: 0.4 };
            mat.userData.uSphereStrength = { value: 0.6 };
            mat.userData.uLayer = { value: 0.0 };
            mat.userData.uLightPos = { value: new THREE.Vector3() };
            mat.userData.uAsteroidPos = { value: new THREE.Vector3() };
            mat.userData.uRadius = { value: 1.0 };
            mat.userData.uRotation = { value: 0.0 };

            // Phase 3.24 Uniforms
            mat.userData.uShadowCutoff = { value: 0.0 };
            mat.userData.uShadowSoftness = { value: 0.1 };
            mat.userData.uVirtualDist = { value: 6.0 };

            // Phase 3.25 Uniforms
            mat.userData.uOcclusionMask = { value: this.crescentMask };
            mat.userData.uLightAngle = { value: 0.0 };

            // --- ATTACH SHADOW OVERLAY (DISABLED) ---
            /*
            const shadowMat = new THREE.MeshBasicMaterial({
                map: this.shadowTexture,
                transparent: true,
                color: 0x000000,
                opacity: 0.8,
                depthWrite: false, // Don't write to depth buffer (overlay)
                blending: THREE.NormalBlending // Normal blending because texture alpha defines transparency
                // If texture is white=transparent, black=opaque, we might need different blend.
                // Our texture: Clear pixels = Lit. Black pixels = Shadow.
            });
 
            const shadowMesh = new THREE.Mesh(this.astGeo, shadowMat);
            shadowMesh.scale.set(1.02, 1.02, 1); // Slight scale up to avoid z-fight
            shadowMesh.position.z = 0.1; // Slight offset
            shadowMesh.userData.isShadow = true;
 
            const mesh = new THREE.Mesh(this.astGeo, mat);
            mesh.add(shadowMesh); // Attach as child
            */
            const mesh = new THREE.Mesh(this.astGeo, mat);

            mat.onBeforeCompile = (shader) => {
                // Link shader uniforms to our userData objects
                shader.uniforms.uHeightMap = mat.userData.heightMap;
                shader.uniforms.uSphereBase = mat.userData.sphereBase;
                shader.uniforms.uHeightStrength = mat.userData.uHeightStrength;
                shader.uniforms.uSphereStrength = mat.userData.uSphereStrength;
                shader.uniforms.uLightPos = mat.userData.uLightPos;
                shader.uniforms.uAsteroidPos = mat.userData.uAsteroidPos;
                shader.uniforms.uRadius = mat.userData.uRadius;
                shader.uniforms.uRotation = mat.userData.uRotation;
                shader.uniforms.uLayer = mat.userData.uLayer;
                shader.uniforms.uShadowCutoff = mat.userData.uShadowCutoff;
                shader.uniforms.uShadowSoftness = mat.userData.uShadowSoftness;
                shader.uniforms.uVirtualDist = mat.userData.uVirtualDist;
                shader.uniforms.uOcclusionMask = mat.userData.uOcclusionMask;
                shader.uniforms.uLightAngle = mat.userData.uLightAngle;

                shader.vertexShader = `
                    ${shader.vertexShader}
                `.replace(
                    '#include <begin_vertex>',
                    '#include <begin_vertex>'
                );

                shader.fragmentShader = `
                    uniform sampler2D uHeightMap;
                    uniform sampler2D uSphereBase;
                    uniform float uHeightStrength;
                    uniform float uSphereStrength;
                    uniform vec3 uLightPos;
                    uniform vec3 uAsteroidPos;
                    uniform float uRadius;
                    uniform float uRotation;
                    uniform float uLayer;
                    uniform float uShadowCutoff;
                    uniform float uShadowSoftness;
                    uniform float uVirtualDist;
                    uniform sampler2D uOcclusionMask;
                    uniform float uLightAngle;
                    ${shader.fragmentShader}
                `.replace(
                    '#include <lights_fragment_begin>',
                    `
                    // --- VOLUMETRIC & OCCLUSION LOGIC (Phase 3.25) ---
                    float h = texture2D(uHeightMap, vMapUv).r;
                    float baseH = texture2D(uSphereBase, vMapUv).r;

                    // 1. Reconstruct Fragment World Position
                    vec2 uvCentered = vMapUv - 0.5;
                    float c = cos(uRotation);
                    float s = sin(uRotation);
                    vec2 rotatedOffset = vec2(
                        uvCentered.x * c - uvCentered.y * s,
                        uvCentered.x * s + uvCentered.y * c
                    ) * uRadius; 
                    
                    vec3 fragWorldPos = vec3(uAsteroidPos.xy + rotatedOffset, 0.0);

                    // 1.5 PHASE 3.25: ORIENTATION ISOLATED OCCLUSION
                    float cosA = cos(uRotation - uLightAngle);
                    float sinA = sin(uRotation - uLightAngle);
                    mat2 rot = mat2(cosA, sinA, -sinA, cosA);
                    vec2 maskUv = rot * (vMapUv - 0.5) * 0.95 + 0.5;
                    float occ = texture2D(uOcclusionMask, maskUv).r;

                    // 2. VIRTUAL LIGHT PERSPECTIVE
                    vec3 shipToAst = uAsteroidPos - uLightPos;
                    vec3 virtualShipPos = uAsteroidPos - normalize(shipToAst) * (uRadius * uVirtualDist); 
                    vec3 lightDir = normalize(virtualShipPos - fragWorldPos);

                    // 3. Reconstruct World-Space Normal
                    vec2 nXY_local = uvCentered * 2.0;
                    float distSq = dot(nXY_local, nXY_local);
                    float nZ = sqrt(max(0.001, 1.0 - distSq));
                    vec3 sphereNormalWorld = vec3(
                    nXY_local.x * c - nXY_local.y * s,
                    nXY_local.x * s + nXY_local.y * c,
                    nZ
                );

                    // 4. Shadow Logic
                    float dotL = dot(normalize(sphereNormalWorld), lightDir);
                    float shadow = smoothstep(-uShadowSoftness, uShadowSoftness, dotL - uShadowCutoff);

                    if (uLayer < 0.5) { 
                         // LAYER 0: Distant background, no occlusion mask
                         shadow = smoothstep(-0.4, 0.4, dotL + 0.2); 
                    } else if (abs(uLayer - 1.0) < 0.1) {
                         // PHASE 3.25 COMPLETE: DO NOT MODIFY LAYER 1 LOGIC
                         // Primary crescent occlusion layer
                         shadow = smoothstep(-uShadowSoftness, uShadowSoftness, dotL - uShadowCutoff);
                    } else if (abs(uLayer - 2.0) < 0.1) {
                         // LAYER 2: Foreground/Top layer
                         float rim = pow(1.0 - max(0.0, nZ), 4.0);
                         shadow = rim * smoothstep(-0.1, 0.2, dotL) * 2.5; 
                    } 
                    
                    // 5. Final Composite Mask
                    float detail = h * uHeightStrength;
                    float shape = baseH * uSphereStrength; 
                    
                    // Layer 0 bypasses 'occ'
                    float maskFactor = (uLayer < 0.5) ? 1.0 : occ;
                    float finalMultiplier = shadow * (detail + shape + 0.01) * maskFactor; 

                    #include <lights_fragment_begin>

                    // HARD KILL SWITCH
                    diffuseColor.rgb *= finalMultiplier;
                totalEmissiveRadiance *= finalMultiplier;
                reflectedLight.directDiffuse *= finalMultiplier;
                reflectedLight.directSpecular *= finalMultiplier;
                reflectedLight.indirectDiffuse *= finalMultiplier;
                reflectedLight.indirectSpecular *= finalMultiplier;
                `
                );
            };
            return mesh;
        } else {
            mat = new THREE.MeshStandardMaterial({ color: 0xffff00, map: this.shipOffTex, transparent: true, emissive: 0xffff00, emissiveIntensity: 0.2 });
            return new THREE.Mesh(this.cpGeo, mat);
        }
    }

    triggerPing(x, y, state) {
        if (!state || !state.checkpoints) return;

        // Find nearest untaken checkpoint
        let nearestCP = null;
        let nearestDist = Infinity;
        state.checkpoints.forEach(cp => {
            if (cp.passed || cp.capturedBy) return;
            const dx = cp.x - x;
            const dy = cp.y - y;
            const dist = Math.sqrt(dx * dx + dy * dy);
            if (dist < nearestDist) {
                nearestDist = dist;
                nearestCP = cp;
            }
        });

        // If no checkpoints, try planned gate
        let targetX = null, targetY = null, targetDist = 0;
        if (nearestCP) {
            targetX = nearestCP.x;
            targetY = nearestCP.y;
            targetDist = nearestDist;
        } else if (state.plannedCheckpoint) {
            const plan = state.plannedCheckpoint;
            const dx = plan.x - x;
            const dy = plan.y - y;
            targetX = plan.x;
            targetY = plan.y;
            targetDist = Math.sqrt(dx * dx + dy * dy);
        }

        // SUBTLE PING: Thin radial scan line
        const wave = {
            id: 'ping_' + Date.now(),
            x: x, y: y,
            radius: 0,
            maxRadius: targetDist > 5000 ? targetDist + 2000 : 10000,
            baseSpeed: 1200, // Faster for a quick scan feel
            isReturn: false,
            targetX: targetX,
            targetY: targetY,
            targetDist: targetDist,
            alpha: 0.4, // Subtle starting opacity
            returnSpawned: false,
            mesh: new THREE.LineLoop(
                new THREE.CircleGeometry(1, 128), // More segments for smoother circle
                new THREE.LineBasicMaterial({ color: 0x00f2ff, transparent: true, opacity: 0.4, linewidth: 1 })
            )
        };
        wave.mesh.position.set(x, y, 5); // Behind ship layer
        this.scene.add(wave.mesh);
        this.pingWaves.push(wave);
    }

    updatePingWaves() {
        const dt = 1 / 60; // Assume 60fps for simplicity or use actual dt
        const now = performance.now();

        for (let i = this.pingWaves.length - 1; i >= 0; i--) {
            const wave = this.pingWaves[i];

            if (wave.isReturn) {
                // Return wave logic: Moves towards targetX/Y (ship)
                // In this implementation, targetX/Y should be updated to current ship pos if we want it to "home"
                // But legacy had it heading to "where ship was when spawned" or updating.
                // Let's make it home to the local camera center (where ship is)
                const dx = this.camera.position.x - wave.x;
                const dy = this.camera.position.y - wave.y;
                const dist = Math.sqrt(dx * dx + dy * dy);

                if (dist < 50) {
                    this.scene.remove(wave.mesh);
                    this.pingWaves.splice(i, 1);
                    continue;
                }

                const speedMultiplier = 1 + Math.pow(dist / 1000, 1.5);
                const currentSpeed = wave.baseSpeed * speedMultiplier;
                wave.x += (dx / dist) * currentSpeed * dt;
                wave.y += (dy / dist) * currentSpeed * dt;
                wave.alpha = Math.min(1.0, dist / 200);

                wave.mesh.position.set(wave.x, wave.y, 10.5);
                wave.mesh.material.opacity = wave.alpha;
            } else {
                // Outward wave logic
                const speedMultiplier = 1 + Math.pow(wave.radius / 500, 1.2);
                const currentSpeed = wave.baseSpeed * speedMultiplier;
                wave.radius += currentSpeed * dt;

                if (wave.radius > wave.maxRadius) {
                    this.scene.remove(wave.mesh);
                    this.pingWaves.splice(i, 1);
                    continue;
                }

                wave.alpha = 1.0 - (wave.radius / wave.maxRadius);
                wave.mesh.scale.set(wave.radius, wave.radius, 1);
                wave.mesh.material.opacity = wave.alpha;

                // Check for triggering return burst
                if (wave.targetX !== null && wave.radius >= wave.targetDist && !wave.returnSpawned) {
                    wave.returnSpawned = true;
                    // Spawn 3-burst return waves (subtle small dots)
                    for (let j = 0; j < 3; j++) {
                        setTimeout(() => {
                            const returnWave = {
                                id: 'return_' + Date.now() + '_' + j,
                                x: wave.targetX, y: wave.targetY,
                                radius: 0,
                                baseSpeed: 1200,
                                isReturn: true,
                                alpha: 0.6,
                                mesh: new THREE.Mesh(
                                    new THREE.CircleGeometry(4, 12), // Small dot
                                    new THREE.MeshBasicMaterial({ color: 0x00f2ff, transparent: true, opacity: 0.6 })
                                )
                            };
                            returnWave.mesh.position.set(wave.targetX, wave.targetY, 5);
                            this.scene.add(returnWave.mesh);
                            this.pingWaves.push(returnWave);
                        }, j * 100); // Faster burst spacing
                    }
                }
            }
        }
    }

    updateParticles() {
        for (let i = this.particles.length - 1; i >= 0; i--) {
            const p = this.particles[i];
            p.position.x += p.userData.vx;
            p.position.y += p.userData.vy;
            p.userData.life -= 0.04;
            p.material.opacity = p.userData.life * 0.4;
            const s = 0.5 + (1 - p.userData.life) * 1.5;
            p.scale.set(s, s, 1);
            if (p.userData.life <= 0) { this.scene.remove(p); this.particles.splice(i, 1); }
        }

    }

    // --- PHASE 12: TRAIL SYSTEM ---
    updateTrails(state, localPlayerId, rCfg) {
        if (!this.trailSystem) {
            this.trailSystem = new TrailSystem(this.scene);
        }

        // Find Local Ship to emit trail
        const ship = state.ships.find(s => s.id === localPlayerId);
        if (ship) {
            this.trailSystem.updateEmitter('ship_' + ship.id, ship.x, ship.y, ship.vx, ship.vy, 0x00ffff, 1.0, rCfg);
        }

        // Find Payloads to emit trail
        // We only trail checkpoints captured by us for now to reduce clutter? 
        // Or all moving checkpoints?
        // User said "behind the ship and its payloads".
        const localShipId = localPlayerId;
        if (state.checkpoints) {
            state.checkpoints.forEach(cp => {
                if (cp.capturedBy === localShipId) {
                    // It's our payload
                    this.trailSystem.updateEmitter('cp_' + cp.id, cp.x, cp.y, cp.vx, cp.vy, 0x00ff88, 0.6, rCfg);
                }
            });
        }

        this.trailSystem.update(rCfg);
    }
}

// --- HELPER CLASSES ---

class TrailSystem {
    constructor(scene) {
        this.scene = scene;
        this.emitters = new Map(); // id -> { mesh, positions, lifetimes, states, ... }
        this.MAX_PARTICLES = 1000;
        this.SHIP_RADIUS = 25; // Approximate radius for the "skin"
    }

    updateEmitter(id, x, y, vx, vy, colorHex, scale, rCfg) {
        let emitter = this.emitters.get(id);
        if (!emitter) {
            const geo = new THREE.BufferGeometry();
            const positions = new Float32Array(this.MAX_PARTICLES * 3);
            const sizes = new Float32Array(this.MAX_PARTICLES);
            const alphas = new Float32Array(this.MAX_PARTICLES);

            geo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
            geo.setAttribute('size', new THREE.BufferAttribute(sizes, 1));
            geo.setAttribute('alpha', new THREE.BufferAttribute(alphas, 1));

            const mat = new THREE.ShaderMaterial({
                uniforms: {
                    uColor: { value: new THREE.Color(colorHex) }
                },
                vertexShader: `
                    attribute float size;
                    attribute float alpha;
                    varying float vAlpha;
                    void main() {
                        vAlpha = alpha;
                        vec4 mvPosition = modelViewMatrix * vec4(position, 1.0);
                        gl_PointSize = size;
                        gl_Position = projectionMatrix * mvPosition;
                    }
                `,
                fragmentShader: `
                    uniform vec3 uColor;
                    varying float vAlpha;
                    void main() {
                        if (vAlpha <= 0.0) discard;
                        gl_FragColor = vec4(uColor, vAlpha);
                    }
                `,
                transparent: true,
                blending: THREE.AdditiveBlending,
                depthWrite: false
            });

            const mesh = new THREE.Points(geo, mat);
            mesh.frustumCulled = false;
            this.scene.add(mesh);

            emitter = {
                mesh,
                positions,
                alphas,
                lifetimes: new Float32Array(this.MAX_PARTICLES), // 0 to 1
                states: new Int8Array(this.MAX_PARTICLES),    // 0=dead, 1=rolling, 2=drizzle
                angles: new Float32Array(this.MAX_PARTICLES), // Angular position relative to ship
                sides: new Int8Array(this.MAX_PARTICLES),    // -1 or 1 for CW/CCW flow
                lastX: x, lastY: y,
                nextSpawnIdx: 0
            };
            this.emitters.set(id, emitter);
        }

        // --- DENSITY FACTOR (Distance from 0,0) ---
        const distFromOrigin = Math.sqrt(x * x + y * y);
        const densityFactor = 1.0 - Math.exp(-distFromOrigin / 100000);

        const velDep = rCfg.trailVelocityDependence ?? 1.0;
        const denDep = rCfg.trailDensityDependence ?? 1.0;
        const scalar = rCfg.trailScalar ?? 1.0;

        const speed = Math.sqrt(vx * vx + vy * vy);
        const speedFactor = Math.min(2.0, speed / 40.0) * velDep;
        const densityMultiplier = 1.0 + (densityFactor * denDep);
        const finalIntensity = Math.min(1.0, (speedFactor * densityMultiplier) * scalar * scale);

        const pos = emitter.positions;

        // --- SPAWN NEW PARTICLES ---
        if (speed > 5) {
            const spawnCount = Math.floor(finalIntensity * 12);
            const angleOfTravel = Math.atan2(vy, vx);

            for (let i = 0; i < spawnCount; i++) {
                const idx = emitter.nextSpawnIdx;
                emitter.states[idx] = 1; // Rolling
                emitter.lifetimes[idx] = 1.0;

                // Spawn near the "front" (angleOfTravel)
                const frontJitter = (Math.random() - 0.5) * 0.4;
                emitter.angles[idx] = angleOfTravel + frontJitter;
                emitter.sides[idx] = Math.random() > 0.5 ? 1 : -1;

                const lx = Math.cos(emitter.angles[idx]) * this.SHIP_RADIUS;
                const ly = Math.sin(emitter.angles[idx]) * this.SHIP_RADIUS;

                emitter.positions[idx * 3] = x + lx;
                emitter.positions[idx * 3 + 1] = y + ly;
                emitter.positions[idx * 3 + 2] = 11;

                emitter.nextSpawnIdx = (emitter.nextSpawnIdx + 1) % this.MAX_PARTICLES;
            }
        }

        // --- UPDATE EXISTING PARTICLES ---
        const dt = 1 / 60;
        const rollSpeed = 4.0 * (speed / 100 + 0.5); // Radians per sec
        const angleOfTravel = Math.atan2(vy, vx);

        for (let i = 0; i < this.MAX_PARTICLES; i++) {
            if (emitter.states[i] === 0) continue;

            if (emitter.states[i] === 1) { // Rolling phase
                // Move along the perimeter towards the rear
                emitter.angles[i] += emitter.sides[i] * rollSpeed * dt;

                emitter.positions[i * 3] = x + Math.cos(emitter.angles[i]) * this.SHIP_RADIUS;
                emitter.positions[i * 3 + 1] = y + Math.sin(emitter.angles[i]) * this.SHIP_RADIUS;

                // If passed the rear point, drizzle off
                const diff = Math.abs(this.shortestAngleDist(emitter.angles[i], angleOfTravel));
                if (diff > Math.PI * 0.9) {
                    emitter.states[i] = 2; // Drizzle phase
                }
                emitter.alphas[i] = finalIntensity * 0.8;
            } else if (emitter.states[i] === 2) { // Drizzle phase
                emitter.lifetimes[i] -= 0.05;
                if (emitter.lifetimes[i] <= 0) {
                    emitter.states[i] = 0;
                    emitter.alphas[i] = 0;
                } else {
                    emitter.positions[i * 3] += (Math.random() - 0.5) * 2;
                    emitter.positions[i * 3 + 1] += (Math.random() - 0.5) * 2;
                    emitter.alphas[i] = emitter.lifetimes[i] * finalIntensity * 0.5;
                }
            }
        }

        emitter.mesh.geometry.attributes.position.needsUpdate = true;
        emitter.mesh.geometry.attributes.alpha.needsUpdate = true;

        const sizes = emitter.mesh.geometry.attributes.size.array;
        sizes.fill(1.5); // Fine 1.5px dots
        emitter.mesh.geometry.attributes.size.needsUpdate = true;

        emitter.mesh.visible = true;
    }

    update(rCfg) {
        // Global cleanup could go here
    }

    shortestAngleDist(a, b) {
        let diff = (b - a + Math.PI) % (2 * Math.PI) - Math.PI;
        return diff < -Math.PI ? diff + 2 * Math.PI : diff;
    }
}
