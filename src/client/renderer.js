import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { EffectComposer, RenderPass, BloomEffect, EffectPass } from 'postprocessing';
import { StochasticDustSystem } from './renderer/systems/StochasticDustSystem.js';
import { shortestAngleDist, ASTEROID_UNIFORMS, ASTEROID_FRAGMENT_INJECTION } from './render_helper.js';
import { ZlusionRuntime, ZlusionThree, ZlusionBaker } from './zlusion/index.js';
import { TrackerPingSystem } from './renderer/TrackerPingSystem.js';

export class GameRenderer {
    constructor(containerId) {
        this.container = document.getElementById(containerId);
        this.scene = new THREE.Scene();
        this.scene.background = new THREE.Color(0x000000); // Black space restored

        const aspect = window.innerWidth / window.innerHeight;
        const d = 1000;
        this.camera = new THREE.OrthographicCamera(-d * aspect, d * aspect, d, -d, 1, 10000);
        this.camera.position.z = 1000;

        this.renderer = new THREE.WebGLRenderer({
            antialias: true, // Switched to true for better diegetic screen quality
            powerPreference: "high-performance",
            alpha: true
        });
        this.renderer.setSize(window.innerWidth, window.innerHeight);
        this.renderer.setPixelRatio(window.devicePixelRatio);
        this.renderer.shadowMap.enabled = true;
        this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
        if (this.container) {
            this.container.appendChild(this.renderer.domElement);
        }

        // --- RTT SUPPORT ---
        this.renderTarget = null;
        this.isRTT = false;

        // --- SHADOW PROXIES ---
        // Shared InstancedMesh for Layer 1 shadows
        const proxyMat = new THREE.MeshBasicMaterial({
            color: 0x000000,
            colorWrite: false, // Invisible to camera
            depthWrite: true,  // Solid to shadows
            side: THREE.DoubleSide
        });

        // Geometry: "Shallow Scoop" (Sub-divided Parabolic disk)
        // Using RingGeometry(0, 1, ...) creates a disk with multiple radial rings.
        // This is ESSENTIAL to avoid a cone shape and get a smooth curve.
        const proxyGeo = new THREE.RingGeometry(0, 1, 64, 16);
        const posAttr = proxyGeo.getAttribute('position');
        for (let i = 0; i < posAttr.count; i++) {
            const x = posAttr.getX(i);
            const y = posAttr.getY(i);
            const r2 = x * x + y * y;
            // Parabolic curve: z = 0.5 * (r^2 - 1.0)
            // Rim (r=1): z = 0 (Fixed)
            // Center (r=0): z = -0.5 (Hug core)
            posAttr.setZ(i, 0.5 * (r2 - 1.0));
        }
        posAttr.needsUpdate = true;
        proxyGeo.computeVertexNormals();

        this.shadowProxyMesh = new THREE.InstancedMesh(
            proxyGeo,
            proxyMat,
            2000
        );
        this.shadowProxyMesh.castShadow = true;
        this.shadowProxyMesh.receiveShadow = false;
        this.scene.add(this.shadowProxyMesh);
        this.shadowProxyCount = 0;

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
        this.dummyTexture = new THREE.CanvasTexture(document.createElement('canvas'));
        this.dummyTexture.image.width = 1;
        this.dummyTexture.image.height = 1;
        this.dummyTexture.image.getContext('2d').fillStyle = '#000';
        this.dummyTexture.image.getContext('2d').fillRect(0, 0, 1, 1);
        this.dummyTexture.needsUpdate = true;

        // --- ASSET POOLS ---
        this.assetPools = { 0: [], 1: [], 2: [] };
        this.normalPools = { 0: [], 1: [], 2: [] };
        this.heightPools = { 0: [], 1: [], 2: [] };

        this.sphereBaseHeight = this.textureLoader.load('/assets/sphere_base_height.png');
        this.crescentMask = this.textureLoader.load('/assets/crescent_occlusion_mask.png');

        fetch('/assets/asteroid_manifest.json')
            .then(res => res.json())
            .then(manifest => {
                const groupNames = ['rock_deep', 'rock_level', 'rock_top'];
                groupNames.forEach((name, layer) => {
                    const count = manifest[name] || 3;
                    for (let k = 1; k <= count; k++) {
                        const url = `/assets/ran_asset_pools/${name}/asteroid_${k}.png`;
                        const normUrl = `/assets/ran_asset_pools/${name}/asteroid_${k}_normal.png`;
                        const heightUrl = `/assets/ran_asset_pools/${name}/asteroid_${k}_height.png`;
                        this.assetPools[layer].push(this.textureLoader.load(url));
                        this.normalPools[layer].push(this.textureLoader.load(normUrl));
                        this.heightPools[layer].push(this.textureLoader.load(heightUrl));
                    }
                });
                console.log('[Renderer] Asset pools initialized from manifest:', manifest);
            })
            .catch(err => {
                console.warn('[Renderer] Failed to load manifest, falling back to 3 assets:', err);
                const groupNames = ['rock_deep', 'rock_level', 'rock_top'];
                groupNames.forEach((name, layer) => {
                    for (let k = 1; k <= 3; k++) {
                        this.assetPools[layer].push(this.textureLoader.load(`/assets/ran_asset_pools/${name}/asteroid_${k}.png`));
                        this.normalPools[layer].push(this.textureLoader.load(`/assets/ran_asset_pools/${name}/asteroid_${k}_normal.png`));
                        this.heightPools[layer].push(this.textureLoader.load(`/assets/ran_asset_pools/${name}/asteroid_${k}_height.png`));
                    }
                });
            });

        this.shipOnTex = this.textureLoader.load('/assets/ship_on.png');
        this.shipOffTex = this.textureLoader.load('/assets/ship_off.png');
        this.shipNormalTex = this.textureLoader.load('/assets/ship_off_normal.png');

        // --- THRUSTER CUBE MODEL ---
        this.thrusterCubeModel = null;
        const gltfLoader = new GLTFLoader();
        console.log('[Renderer] Loading Thruster_cube.glb...');
        gltfLoader.load('/assets/player_ship/ship_parts/Thruster_cube.glb', (gltf) => {
            this.thrusterCubeModel = gltf.scene;

            // --- AUTOMATED SCALING ---
            // Calculate scale based on bounding box
            const box = new THREE.Box3().setFromObject(this.thrusterCubeModel);
            const size = new THREE.Vector3();
            box.getSize(size);
            const maxDim = Math.max(size.x, size.y, size.z);

            // We want the cube to be roughly 25% of the 60-unit ship's largest dim (which is 15)
            const targetSize = 15;
            const scaleFactor = targetSize / maxDim;

            this.thrusterCubeModel.scale.set(scaleFactor, scaleFactor, scaleFactor);
            console.log(`[Renderer] Thruster cube model loaded. Original size: ${maxDim.toFixed(2)}, Scale factor applied: ${scaleFactor.toFixed(4)}`);
        }, (progress) => {
            console.log('[Renderer] Loading progress:', (progress.loaded / progress.total * 100).toFixed(2) + '%');
        }, (error) => {
            console.error('[Renderer] Failed to load thruster cube:', error);
        });

        // --- TRACKING CUBE MODEL ---
        this.trackerCubeModel = null;
        gltfLoader.load('/assets/player_ship/ship_parts/tracking_cube.glb', (gltf) => {
            this.trackerCubeModel = gltf.scene;
            const box = new THREE.Box3().setFromObject(this.trackerCubeModel);
            const size = new THREE.Vector3();
            box.getSize(size);
            const maxDim = Math.max(size.x, size.y, size.z);
            const scaleFactor = 15 / maxDim;
            this.trackerCubeModel.scale.set(scaleFactor, scaleFactor, scaleFactor);
            console.log(`[Renderer] Tracker cube model loaded. Scale factor: ${scaleFactor.toFixed(4)}`);
        }, undefined, (error) => {
            console.error('[Renderer] Failed to load tracker cube:', error);
        });

        // --- ZLUSION ASSETS ---
        this.zlusionAssets = new Map(); // asset index -> {albedoTex, normalTex, dataTex, metadata}
        this.starBaseX = 0;
        this.starBaseY = 0;
        this.pingWaves = []; // Legacy ping waves (fallback)
        this.lastScannedAsteroidId = null;
        this.lastScanTime = 0;
        this.scannerActiveUI = false;
        this.lastGDown = false;
        this.lastScannerActive = false;

        // --- TRACKER PING SYSTEM ---
        // High-fidelity shader-based ping and return signal system
        // Will be fully initialized after scene is ready
        this.trackerPingSystem = null;

        this.initStarfield();
        this.initZlusionAssets();

        this.onResize = () => this.onWindowResize();
        window.addEventListener('resize', this.onResize);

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
        this.onKeydown = (e) => {
            // Ignore 'C' if Ctrl is held (used for Diegetic Zoom)
            if (e.ctrlKey) return;

            if (e.key.toLowerCase() === 'c') {
                // Cycle: 0 (Mid) -> 1 (Far) -> 2 (Close) -> 0
                this.zoomState = (this.zoomState + 1) % 3;
                this.zoomTarget = this.zoomConfig[this.zoomState].center;
            }
        };
        window.addEventListener('keydown', this.onKeydown);

        // Velocity Smoothing State
        // Velocity Smoothing State
        this.onWheel = (e) => {
            const range = this.zoomConfig[this.zoomState];
            const direction = Math.sign(e.deltaY);
            // Zoom OUT (positive delta) -> Increase View Size (increase zoomTarget)
            // Zoom IN (negative delta) -> Decrease View Size
            const step = this.zoomState === 0 ? 100 : 250;
            this.zoomTarget += direction * step;

            // Clamp
            this.zoomTarget = Math.max(range.min, Math.min(range.max, this.zoomTarget));
        };
        window.addEventListener('wheel', this.onWheel);

        this.clock = new THREE.Clock();
        this.dustSystem = new StochasticDustSystem(this.scene);
        this.input = null;
        this.audioManager = null;
        this.audio = null; // Alias for scanner logic
        this.lastSpotVector = new THREE.Vector2(0, -1);
    }

    setInput(inputManager) {
        this.input = inputManager;
    }

    setAudioManager(audioManager) {
        this.audioManager = audioManager;
        this.audio = audioManager; // Compatibility alias
        if (this.dustSystem) this.dustSystem.setAudioManager(audioManager);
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

    async initZlusionAssets() {
        console.log('[Zlusion] Initializing global Zlusion pool...');

        try {
            const resp = await fetch('/assets/asteroid_manifest.json');
            const manifest = await resp.json();
            // All pools (rock_deep, level, top) share the same underlying asset files (asteroid_1..N)
            const poolSize = manifest.rock_level || 23;

            console.log(`[Zlusion] Loading ${poolSize} pre-baked asteroid assets...`);

            // Baking function for a single asset (actually just loading pre-baked ones)
            const bakeAsset = async (index) => {
                const glbPath = `/assets/baked/asteroid_${index}.glb`;
                const resp = await fetch(glbPath);
                if (!resp.ok) throw new Error(`GLB not found: ${glbPath}`);

                const buffer = await resp.arrayBuffer();
                const view = new Uint8Array(buffer, 0, 4);
                console.log(`[Zlusion] Fetched ${glbPath}, size: ${buffer.byteLength}, first 4 bytes:`, Array.from(view).map(b => b.toString(16).padStart(2, '0')).join(' '));

                const asset = await ZlusionRuntime.load(buffer);

                const configureTex = (img, type = 'albedo') => {
                    const tex = new THREE.Texture(img);
                    tex.flipY = false;
                    if (type === 'data') {
                        tex.minFilter = THREE.NearestFilter;
                        tex.magFilter = THREE.NearestFilter;
                    } else {
                        tex.minFilter = THREE.LinearMipmapLinearFilter;
                        tex.magFilter = THREE.LinearFilter;
                    }
                    tex.needsUpdate = true;
                    return tex;
                };

                this.zlusionAssets.set(index, {
                    albedoTex: configureTex(asset.albedo, 'albedo'),
                    normalTex: configureTex(asset.normal, 'normal'),
                    dataTex: configureTex(asset.data, 'data'),
                    metadata: asset.metadata
                });
            };

            // Bake all in parallel (ZlusionBaker uses offscreen canvas, GPU should handle it)
            const bakes = [];
            for (let i = 1; i <= poolSize; i++) {
                bakes.push(bakeAsset(i));
            }
            await Promise.all(bakes);

            console.log(`[Zlusion] Global pool initialization complete. ${this.zlusionAssets.size} assets baked.`);
        } catch (err) {
            console.error('[Zlusion] Failed to initialize global assets:', err);
        }
    }


    loadImage(src) {
        return new Promise((resolve, reject) => {
            const img = new Image();
            img.crossOrigin = 'anonymous';
            img.onload = () => resolve(img);
            img.onerror = reject;
            img.src = src;
        });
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

    render(state, localPlayerId, target = null, aspectOverride = null) {
        if (!state) return;

        // Correctly handle target as object or boolean
        this.renderTarget = (target instanceof THREE.WebGLRenderTarget) ? target : null;
        this.isRTT = !!target;
        this.aspectOverride = aspectOverride;

        // Initialize TrackerPingSystem on first render when camera is ready
        if (!this.trackerPingSystem) {
            this.trackerPingSystem = new TrackerPingSystem(this.scene, this.camera);
        }

        // Diagnostic: Log asteroid state count if it changes
        if (state.asteroids && state.asteroids.length !== this._lastAstCount) {
            console.log('[Renderer] Asteroid state count changed:', state.asteroids.length);
            this._lastAstCount = state.asteroids.length;
        }

        const dt = this.clock.getDelta();

        // --- SCANNER UI LOGIC ---
        if (this.audio && this.input) {
            const inputState = this.input.getState();
            const gDown = !!inputState.scanner;
            if (gDown && !this.lastGDown) {
                this.scannerActiveUI = !this.scannerActiveUI;
                console.log(`[Scanner] UI Toggle: ${this.scannerActiveUI ? 'ENABLED' : 'DISABLED'}`);
            }
            this.lastGDown = gDown;
        }

        // Find local ship early for state tracking
        const localShipData = state.ships.find(s => s.id === localPlayerId);
        const scannerActive = !!(this.scannerActiveUI && localShipData && localShipData.light && localShipData.light.on);

        if (this.audio && scannerActive !== this.lastScannerActive) {
            console.log(`[Scanner] ${scannerActive ? 'ACTIVATED' : 'DEACTIVATED'}`);
            this.audio.updateScannerState(scannerActive);
            this.lastScannerActive = scannerActive;
        }

        // --- HANDLE EVENTS ---
        if (state.events) {
            state.events.forEach(ev => {
                if (ev.type === 'dock') {
                    this.createPuffCloud(ev.x, ev.y);
                } else if (ev.type === 'collision') {
                    this.createBreakupEffect(ev.x, ev.y, ev.intensity);
                } else if (ev.type === 'bump') {
                    // Tiny white dust cloud
                    // Re-use CreatePuffCloud but smaller/faster?
                    // Or call trailSystem to spawn a burst.
                    // Let's us trailSystem.spawnBurst for consistency if available, 
                    // or just createPuffCloud with scale override?
                    // createPuffCloud isn't defined in snippet, likely separate method.
                    // Assuming createPuffCloud exists (called by dock).
                    // I'll call it with a scale param if implementation supports, or just call it.
                    // Actually, let's implement a specific 'createDustPuff'.
                    this.createDustPuff(ev.x, ev.y, ev.intensity);
                } else if (ev.type === 'projectileImpact') {
                    this.createProjectileImpact(ev.x, ev.y);
                }
            });
        }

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
                    layer.position.set(this.camera.position.x, this.camera.position.y, layer.position.z);
                    layer.material.uniforms.uOffset.value.set(this.camera.position.x, this.camera.position.y);
                    layer.material.uniforms.uTime.value = performance.now() / 1000;
                });
            }

            const input = data.input;
            if (input) {
                const active = input.forward || input.backward || input.left || input.right || input.rotLeft || input.rotRight;
                mesh.material.map = active ? this.shipOnTex : this.shipOffTex;

                if (!mesh.userData.lastRetrigger) mesh.userData.lastRetrigger = 0;
                if (!mesh.userData.lastInput) mesh.userData.lastInput = {};

                const checkBurst = (key) => input[key] && (!mesh.userData.lastInput[key] || input.retrigger !== mesh.userData.lastRetrigger);

                if (active) {
                    this.triggerThrusterPuffs(mesh, data, input, checkBurst);
                }

                if (data.id === localPlayerId) {
                    if (input.ping && !mesh.userData.lastPing) {
                        const isWarning = state.storm && state.storm.state === 'warning';
                        this.trackerPingSystem.setLocalPlayerId(localPlayerId);
                        this.trackerPingSystem.triggerPing(data.x, data.y, isWarning, data.id);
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

                if (mesh.userData.spotLight) {
                    const sl = mesh.userData.spotLight;
                    sl.position.copy(l.position);
                    sl.visible = l.visible;
                    sl.target.position.set(
                        data.x + this.lastSpotVector.x * 500,
                        data.y + this.lastSpotVector.y * 500,
                        l.position.z
                    );
                    const spotInt = rCfg.spotLightIntensity || 7000000;
                    sl.intensity = (data.light ? (data.light.battery / 100) : 0) * spotInt;
                    sl.distance = rCfg.spotLightRange || 4000;
                    sl.angle = (rCfg.spotLightFOV || 25) * Math.PI / 180;
                    sl.penumbra = 0.5;
                    sl.decay = rCfg.spotLightDecay || 2.0;
                }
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

        // Reset shadow proxies
        this.shadowProxyCount = 0;

        // Sync Asteroids
        this.syncEntities(state.asteroids, 'asteroid', (mesh, data) => {
            if (!mesh.userData.syncLogged) {
                console.log('[Renderer] First sync for asteroid:', data.id, 'zlusion:', data.zlusion);
                mesh.userData.syncLogged = true;
            }

            // Depth / Layer Logic (Synchronized with server via entities.json)
            let z = 0;
            const layers = state.config?.asteroid?.layers || [];
            const layerCfg = layers.find(l => l.id === data.layer);
            if (layerCfg && layerCfg.zPos !== undefined) {
                z = layerCfg.zPos;
            }

            mesh.position.set(data.x, data.y, z);
            mesh.rotation.z = data.a; // sync server-side angle (Spin) for ALL asteroids
            mesh.scale.set(data.r * 2 * 1.5, data.r * 2 * 1.5, 1);

            const mat = mesh.material;
            const rCfg = state.config?.rendering || {};
            const localShip = state.ships.find(s => s.id === localPlayerId);
            const lZ = rCfg.lightZ ?? 10.0;
            const lightPos = localShip ? new THREE.Vector3(localShip.x, localShip.y, lZ) : new THREE.Vector3(0, 0, 1000);

            // Update Shadow Proxy (Sub-divided Shallow Scoop)
            if (data.layer === 1 && this.shadowProxyCount < 2000 && localShip) {
                const dummy = new THREE.Object3D();
                dummy.position.set(data.x, data.y, z); // Rim anchored at Z=0 plane

                // Uniform scale to match asteroid radius
                dummy.scale.set(data.r, data.r, data.r);

                // Orient towards the ACTUAL light source (at Z=10) for correct shadow tilt
                dummy.lookAt(lightPos);

                dummy.updateMatrix();
                this.shadowProxyMesh.setMatrixAt(this.shadowProxyCount++, dummy.matrix);
            }

            if (mat.userData.zlusion) {
                // --- UNIFIED ZLUSION UPDATE PATH ---
                // Sync roll angle (0..1 range for shader)
                mat.userData.zlusion.setAngle(data.rollAngle / (Math.PI * 2));

                // Zlusion Light Angle
                const dxZ = lightPos.x - mesh.position.x;
                const dyZ = lightPos.y - mesh.position.y;
                if (mat.userData.uLightAngle) {
                    mat.userData.uLightAngle.value = Math.atan2(dyZ, dxZ);
                }

                // Layer-specific visual overrides
                const zAsset = this.zlusionAssets.get(data.k);

                // If asset was baked late, apply it now
                if (zAsset && mat.userData.zlusion.uniforms.u_data.value !== zAsset.dataTex) {
                    mat.userData.zlusion.uniforms.u_data.value = zAsset.dataTex;
                    mat.userData.zlusion.uniforms.u_imageWidth.value = (zAsset.albedoTex.image?.width || 512);
                    mat.userData.zlusion.applyMetadata(zAsset.metadata);
                    mat.map = zAsset.albedoTex;
                    mat.normalMap = zAsset.normalTex;
                }

                if (data.layer === 0) {
                    mat.opacity = 0.3;
                    mat.color.set(0x444444);
                } else if (data.layer === 2) {
                    mat.color.set(0xffffff);
                    mat.opacity = 1.0;
                } else {
                    mat.opacity = 1.0;
                    mat.color.set(0xffffff);
                }

                mat.needsUpdate = (mat.needsUpdate || false);
            }

            // Spotlight Uniforms (Native)
            // No longer need manual uSpotActive/uSpotDir syncing
        });

        // --- ASTEROID DETECTION LOGIC ---
        if (scannerActive && localShipData && this.audio) {
            const shipPos = new THREE.Vector2(localShipData.x, localShipData.y);
            const scanDir = this.lastSpotVector;

            const range = state.config?.equipment?.scannerRange ?? 2000;
            const fov = (state.config?.equipment?.scannerFOV ?? 45) * Math.PI / 180;
            const cosFOV = Math.cos(fov * 0.5);
            const sinFOV = Math.sin(fov * 0.5);

            let bestAst = null;
            let minDist = range;
            let bestPan = 0;
            let bestVolume = 0;

            state.asteroids.forEach(ast => {
                const astPos = new THREE.Vector2(ast.x, ast.y);
                const toAst = astPos.clone().sub(shipPos);
                const dist = toAst.length();

                if (dist < minDist) {
                    const normToAst = toAst.normalize();
                    const dot = normToAst.dot(scanDir);
                    if (dot > cosFOV) {
                        minDist = dist;
                        bestAst = ast;

                        // Calculate stereo pan (-1 to 1)
                        const cross = scanDir.x * normToAst.y - scanDir.y * normToAst.x;
                        bestPan = Math.max(-1, Math.min(1, -cross / sinFOV));

                        // Angular-based volume (Fade to 0 at edges of FOV)
                        // dot is 1.0 at center, cosFOV at edges
                        const angularVol = Math.max(0, (dot - cosFOV) / (1.0 - cosFOV + 0.0001));

                        // Total Volume = Distance Falloff * Angular Fade
                        bestVolume = Math.max(0, 1.0 - (dist / range)) * angularVol;
                    }
                }
            });

            if (bestAst) {
                const now = performance.now();
                if (this.lastScannedAsteroidId !== bestAst.id || (now - (this.lastAsteroidScanTime || 0) > 1000)) {
                    console.log(`[Scanner] Detected: ${bestAst.id}, Dist: ${minDist.toFixed(0)}, Vol: ${bestVolume.toFixed(2)}, Pan: ${bestPan.toFixed(2)}`);
                    this.audio.playAsteroidScan(bestAst.composition, bestPan, bestVolume);
                    this.lastScannedAsteroidId = bestAst.id;
                    this.lastAsteroidScanTime = now;
                }
            } else {
                // If no asteroid is in the cone, stop any active scan sound
                if (this.lastScannedAsteroidId !== null) {
                    this.audio.playAsteroidScan(null);
                    this.lastScannedAsteroidId = null;
                }
            }
            this.lastScannerActive = true; // Mark scanner as active this frame
        } else {
            // If scanner is inactive, ensure audio stops
            if (this.audio && this.lastScannerActive) {
                this.audio.playAsteroidScan(null);
            }
            this.lastScannedAsteroidId = null;
            this.lastScannerActive = false;
        }

        // Sync Checkpoints
        this.syncEntities(state.checkpoints, 'cp', (mesh, data) => {
            const s = (data.scale || 1.0) * 0.8;
            mesh.scale.set(s, s, 1);
            mesh.material.map = data.capturedBy ? this.shipOnTex : this.shipOffTex;
            mesh.material.opacity = data.passed ? 0.3 : 1.0;
        });

        // Sync Projectiles
        if (state.projectiles) {
            this.syncEntities(state.projectiles, 'projectile', (mesh, data) => {
                mesh.position.set(data.x, data.y, data.z);
                if (data.qw !== undefined) {
                    mesh.quaternion.set(data.qx, data.qy, data.qz, data.qw);
                } else {
                    mesh.rotation.z = data.angle;
                }

                // Tracker visual distinction with emissive strobe
                if (data.isTracker) {
                    // Calculate dynamic color based on tracker order
                    const trackerColor = this.trackerPingSystem.calculateTrackerColor(
                        data,
                        state.trackers || []
                    );

                    // Strobe effect: pulse emissive intensity
                    const pulse = 0.3 + 0.7 * Math.abs(Math.sin(performance.now() / 400));

                    mesh.traverse(child => {
                        if (child.isMesh && child.material) {
                            child.material.color?.set(0xffffff);
                            child.material.emissive?.copy(trackerColor);
                            child.material.emissiveIntensity = pulse;
                        }
                    });
                }
                // Grapple visual distinction
                else if (data.isGrapple) {
                    mesh.traverse(child => {
                        if (child.isMesh) {
                            child.material.color?.set(0x00ff00);
                            child.material.emissive?.set(0x003300);
                        }
                    });
                } else {
                    mesh.traverse(child => {
                        if (child.isMesh) {
                            child.material.color?.set(0xffffff);
                            child.material.emissive?.set(0x000000);
                        }
                    });
                }
            });
        }

        // Grappling Cables Sync
        this.currentCableIds = new Set();
        if (state.projectiles) {
            const grapples = state.projectiles.filter(p => p.isGrapple && p.pairedWith);
            grapples.forEach(g => {
                const partner = state.projectiles.find(p => p.id === g.pairedWith);
                if (partner) {
                    const cableId = `cable_${[g.id, partner.id].sort().join('_')}`;
                    this.currentCableIds.add(cableId);

                    let line = this.entities.get(cableId);
                    if (!line) {
                        const geo = new THREE.BufferGeometry().setFromPoints([
                            new THREE.Vector3(g.x, g.y, g.z),
                            new THREE.Vector3(partner.x, partner.y, partner.z)
                        ]);
                        const mat = new THREE.LineBasicMaterial({ color: 0x888888, transparent: true, opacity: 0.6 });
                        line = new THREE.Line(geo, mat);
                        this.entities.set(cableId, line);
                        this.scene.add(line);
                    } else {
                        const pos = line.geometry.attributes.position.array;
                        pos[0] = g.x; pos[1] = g.y; pos[2] = g.z;
                        pos[3] = partner.x; pos[4] = partner.y; pos[5] = partner.z;
                        line.geometry.attributes.position.needsUpdate = true;
                    }
                }
            });
        }

        this.updateParticles();
        if (this.trackerPingSystem) {
            this.trackerPingSystem.update(dt, state, this.camera.position.x, this.camera.position.y);
        }
        const rCfg = state.config?.rendering || {};

        const localShip = state.ships.find(s => s.id === localPlayerId);
        if (localShip) {
            const dustCfg = { ...rCfg, zoom: this.camera.zoom || 1000 };

            // CALCULATE SPOT LIGHT DIRECTION
            let spotActive = true;
            let spotVector = this.lastSpotVector;

            if (this.input?.input.mousedown) {
                // NDC: Screen to [-1, 1]
                const ndcX = (this.input.input.mousePos.x / window.innerWidth) * 2 - 1;
                const ndcY = -(this.input.input.mousePos.y / window.innerHeight) * 2 + 1;

                // UNPROJECT to World Space
                const vector = new THREE.Vector3(ndcX, ndcY, 0.5);
                vector.unproject(this.camera);

                // Direction from ship to mouse
                const dirX = vector.x - localShip.x;
                const dirY = vector.y - localShip.y;
                const len = Math.sqrt(dirX * dirX + dirY * dirY) || 1;

                this.lastSpotVector.set(dirX / len, dirY / len);
                spotVector = this.lastSpotVector;
            }

            this.dustSystem.update(
                localShip.x, localShip.y,
                localShip.vx || 0, localShip.vy || 0,
                0, dustCfg, dt, state.asteroids,
                spotActive, spotVector
            );
        }

        // --- BLOOM UPDATE ---
        if (this.bloomEffect) {
            this.bloomEffect.intensity = rCfg.bloomIntensity ?? 1.5;
            this.bloomEffect.luminanceMaterial.threshold = rCfg.bloomThreshold ?? 0.1;
        }

        const stateIds = new Set([
            ...state.ships.map(s => s.id),
            ...state.asteroids.map(a => a.id),
            ...state.checkpoints.map(c => c.id),
            ...(state.projectiles || []).map(p => p.id),
            ...(this.currentCableIds || [])
        ]);

        for (const [id, mesh] of this.entities) {
            if (!stateIds.has(id)) {
                if (mesh.userData.light) {
                    this.scene.remove(mesh.userData.light);
                    mesh.userData.light.dispose();
                }

                // --- RESOURCE DISPOSAL ---
                if (mesh.geometry) mesh.geometry.dispose();
                if (mesh.material) {
                    if (Array.isArray(mesh.material)) {
                        mesh.material.forEach(m => m.dispose());
                    } else {
                        mesh.material.dispose();
                    }
                }

                this.scene.remove(mesh);
                this.entities.delete(id);
            }
        }

        // Update Camera Frustum based on Aspect Ratio
        const aspect = this.aspectOverride || (window.innerWidth / window.innerHeight);
        const d = this.zoomCurrent || 1000;
        this.camera.left = -d * aspect;
        this.camera.right = d * aspect;
        this.camera.top = d;
        this.camera.bottom = -d;
        this.camera.updateProjectionMatrix();

        // Finalize Shadow Proxies
        this.shadowProxyMesh.instanceMatrix.needsUpdate = true;
        this.shadowProxyMesh.count = this.shadowProxyCount;

        // Final Render
        if (this.isRTT && this.renderTarget) {
            // Render with composer into internal buffers
            this.composer.renderToScreen = false;
            this.composer.render(dt);

            // Manual Blit: Copy composer output to the diegetic screen's stable target
            this.renderer.setRenderTarget(this.renderTarget);
            this.renderer.clear();
            // Using the composer's internal output texture
            const outputTex = this.composer.outputBuffer.texture;
            // Use a simple full-screen quad or direct copy if supported
            // For stability across Three.js versions, we use the renderer's setRenderTarget + composer combination
            this.renderer.render(this.scene, this.camera);
            // NOTE: Actually, if we just want the post-processed result:
            // We should ideally use a CopyPass, but we'll stick to composer.renderToScreen = true 
            // while specifying the render target.
            this.renderer.setRenderTarget(this.renderTarget);
            this.composer.renderToScreen = true;
            this.composer.render(dt);
            this.renderer.setRenderTarget(null);
        } else {
            // Normal screen render
            this.composer.renderToScreen = true;
            this.composer.render(dt);
        }
    }

    getTexture() {
        // Support vanruesc/postprocessing internal buffer access
        if (this.composer && this.composer.outputBuffer) {
            return this.composer.outputBuffer.texture;
        }
        return null;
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
            // Rotate offset by ship angle
            const wx = data.x + offsetX * cos - offsetY * sin;
            const wy = data.y + offsetX * sin + offsetY * cos;
            this.spawnBurst(wx, wy, dir, 0xffffff, qty, spd);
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
                if (!mesh) return; // Skip if mesh creation failed (e.g., model not loaded)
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

            mat.onBeforeCompile = (shader) => {
                // Ion Rim shader injection removed
            };

            const mesh = new THREE.Mesh(this.shipGeo, mat);

            // Ship's Main Point Light
            const light = new THREE.PointLight(0xffffff, 1, 0, 2.0);
            light.castShadow = true;
            light.shadow.bias = -0.005;
            light.shadow.mapSize.width = 1024;
            light.shadow.mapSize.height = 1024;
            light.shadow.camera.near = 1;
            light.shadow.camera.far = 4000;
            this.scene.add(light);
            mesh.userData.light = light;

            // Ship's Spotlight (Native Migrated)
            const spotLight = new THREE.SpotLight(0xffffff, 1, 2000, 0.3, 0.5, 2.0);
            spotLight.castShadow = true;
            spotLight.shadow.bias = -0.005;
            spotLight.shadow.mapSize.width = 1024;
            spotLight.shadow.mapSize.height = 1024;
            spotLight.shadow.camera.near = 1;
            spotLight.shadow.camera.far = 4000;
            this.scene.add(spotLight);
            this.scene.add(spotLight.target);
            mesh.userData.spotLight = spotLight;

            return mesh;
        } else if (type === 'asteroid') {
            const zAsset = this.zlusionAssets.get(data.k);

            // Create a Standard Material as the base for Zlusion upgrade
            mat = new THREE.MeshStandardMaterial({
                transparent: true,
                alphaTest: 0.5,
                metalness: 0.1,
                roughness: 0.9
            });

            if (zAsset) {
                mat.map = zAsset.albedoTex;
                mat.normalMap = zAsset.normalTex;

                ZlusionThree.apply(mat, {
                    flipY: false,
                    dataTexture: zAsset.dataTex,
                    imageWidth: zAsset.albedoTex.image.width
                });
                mat.userData.zlusion.applyMetadata(zAsset.metadata);
            } else {
                // Asset not baked yet (should only happen during initial loading phase)
                mat.map = this.dummyTexture;
                ZlusionThree.apply(mat, {
                    flipY: false,
                    dataTexture: this.dummyTexture,
                    imageWidth: 512
                });
            }

            mat.userData.uLightAngle = { value: 0.0 };

            const mesh = new THREE.Mesh(this.astGeo, mat);
            // Only Layer 1 uses the curved shadow proxy, so we disable direct shadow casting here
            // to prevent a "double shadow" effect (flat billboard shadow + curved proxy shadow).
            mesh.castShadow = (data.layer !== 1);
            mesh.receiveShadow = true;
            return mesh;
        } else if (type === 'projectile') {
            // Select model based on projectile type
            const modelToClone = data.isTracker ? this.trackerCubeModel : this.thrusterCubeModel;
            const modelName = data.isTracker ? 'Tracker cube' : 'Thruster cube';

            if (!modelToClone) {
                console.warn(`[Renderer] ${modelName} model not loaded yet, cannot create projectile`);
                return null;
            }

            const clone = modelToClone.clone();
            clone.traverse((child) => {
                if (child.isMesh) {
                    child.castShadow = false;
                    child.receiveShadow = false;
                    if (child.material) {
                        child.material = child.material.clone();
                    }
                }
            });
            console.log(`[Renderer] Created ${data.isTracker ? 'tracker' : 'projectile'} from GLB model`);
            return clone;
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

        // RED RAIN: If storm is warning, color the ping red
        const isWarning = state.storm && state.storm.state === 'warning';
        const pingColor = isWarning ? 0xff3300 : 0x00f2ff;
        const pingAlpha = isWarning ? 0.6 : 0.4;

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
            alpha: pingAlpha,
            returnSpawned: false,
            mesh: new THREE.LineLoop(
                new THREE.CircleGeometry(1, 128), // More segments for smoother circle
                new THREE.LineBasicMaterial({ color: pingColor, transparent: true, opacity: pingAlpha, linewidth: 1 })
            )
        };
        wave.mesh.position.set(x, y, 5); // Behind ship layer
        this.scene.add(wave.mesh);
        this.pingWaves.push(wave);
    }

    updatePingWaves(state) {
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

                const isWarning = state.storm && state.storm.state === 'warning';
                const returnColor = isWarning ? 0xff4422 : 0x00f2ff;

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
                                    new THREE.MeshBasicMaterial({ color: returnColor, transparent: true, opacity: 0.6 })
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

    // Ion Trails Update Method Removed

    spawnBurst(x, y, dir, color, qty, speed) {
        for (let i = 0; i < qty; i++) {
            const mat = this.particleMat.clone();
            mat.color.set(color);
            const p = new THREE.Mesh(this.particleGeo, mat);
            p.position.set(x, y, 10);
            const a = dir + (Math.random() - 0.5) * 0.6;
            const v = speed * (0.5 + Math.random() * 0.5);
            p.userData = { vx: Math.cos(a) * v, vy: Math.sin(a) * v, life: 1.0 };
            this.scene.add(p);
            this.particles.push(p);
        }
    }

    createPuffCloud(x, y) {
        // Landing puff: uniform radial burst
        for (let i = 0; i < 8; i++) {
            this.spawnBurst(x, y, i * (Math.PI / 4), 0xffffff, 2, 4);
        }
    }

    createDustPuff(x, y, intensity) {
        // Tiny puff for bumps
        // Random small directions
        for (let i = 0; i < 5 + (intensity * 10); i++) {
            const angle = Math.random() * Math.PI * 2;
            const speed = 2 + (intensity * 5);
            this.spawnBurst(x, y, angle, 0xaaaaaa, 1, speed);
        }
    }

    createBreakupEffect(x, y, intensity) {
        // Procedural non-physical breakup debris
        const count = Math.min(50, Math.floor(intensity * 2));
        this.spawnBurst(x, y, Math.random() * Math.PI * 2, 0x888888, count, intensity * 0.5 + 5);
    }

    createProjectileImpact(x, y) {
        // Orange/yellow impact burst
        const count = 20;
        const speed = 8;
        this.spawnBurst(x, y, Math.random() * Math.PI * 2, 0xffaa00, count, speed);
    }

    destroy() {
        window.removeEventListener('resize', this.onResize);
        window.removeEventListener('keydown', this.onKeydown);
        window.removeEventListener('wheel', this.onWheel);

        if (this.container && this.renderer && this.renderer.domElement.parentElement === this.container) {
            this.container.removeChild(this.renderer.domElement);
        }

        if (this.renderer) this.renderer.dispose();
        if (this.composer) this.composer.dispose();
        if (this.dustSystem && this.dustSystem.destroy) this.dustSystem.destroy();
        if (this.trackerPingSystem) this.trackerPingSystem.dispose();

        this.entities.forEach((mesh) => {
            if (mesh.userData.light) mesh.userData.light.dispose();
            if (mesh.userData.spotLight) {
                this.scene.remove(mesh.userData.spotLight.target);
                mesh.userData.spotLight.dispose();
            }
            if (mesh.geometry) mesh.geometry.dispose();
            if (mesh.material) {
                if (Array.isArray(mesh.material)) {
                    mesh.material.forEach(m => m.dispose());
                } else {
                    mesh.material.dispose();
                }
            }
        });
        this.entities.clear();
    }
}
