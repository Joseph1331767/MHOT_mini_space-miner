import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';

export class DiegeticScene {
    constructor() {
        this.scene = new THREE.Scene();
        this.scene.background = new THREE.Color(0x000000);

        this.camera = new THREE.PerspectiveCamera(45, window.innerWidth / window.innerHeight, 0.1, 1000);

        // LOCKED CAMERA: Z: 5, Y: 0.45
        this.camera.position.set(0, 0.45, 5);
        this.camera.lookAt(0, 0, 0);

        this.loader = new GLTFLoader();
        this.device = null;
        this.screenPrimaryMaterial = null;
        this.metricsScreenMaterial = null;
        this.screenAspect = 1.0; // Default

        this.initLights();
        this.initMetricsScreen();
    }

    initLights() {
        this.scene.add(new THREE.AmbientLight(0xffffff, 0.5));
        const topLight = new THREE.DirectionalLight(0xffffff, 2.0);
        topLight.position.set(2, 10, 5);
        this.scene.add(topLight);
    }

    initMetricsScreen() {
        const canvas = document.createElement('canvas');
        canvas.width = 512;
        canvas.height = 256;
        const ctx = canvas.getContext('2d');
        ctx.fillStyle = '#111';
        ctx.fillRect(0, 0, 512, 256);
        ctx.strokeStyle = '#0ff';
        ctx.lineWidth = 4;
        ctx.strokeRect(10, 10, 492, 236);
        ctx.fillStyle = '#0ff';
        ctx.font = 'bold 30px monospace';
        ctx.textAlign = 'left';
        ctx.fillText('DIAGNOSTICS: STABLE', 40, 60);
        ctx.fillText('CORE: ACTIVE', 40, 100);
        ctx.fillText('SIGNAL: CONNECTED', 40, 140);

        this.metricsTexture = new THREE.CanvasTexture(canvas);
        this.metricsScreenMaterial = new THREE.MeshBasicMaterial({
            map: this.metricsTexture,
            side: THREE.DoubleSide
        });
    }

    async loadDevice() {
        return new Promise((resolve, reject) => {
            this.loader.load('/assets/diegetic_01/diegetic_mine-scope.glb', (gltf) => {
                this.device = gltf.scene;
                this.scene.add(this.device);

                this.device.traverse((node) => {
                    if (node.isMesh) {
                        const lowerName = node.name.toLowerCase();

                        if (lowerName.includes('screen_primary')) {
                            this.screenPrimaryMaterial = new THREE.MeshBasicMaterial({
                                color: 0xffffff,
                                side: THREE.DoubleSide,
                                depthWrite: true,
                                depthTest: true
                            });
                            node.material = this.screenPrimaryMaterial;
                            node.renderOrder = 1000;
                            node.position.z += 0.002;

                            // AUTO-DETECT ASPECT RATIO
                            const box = new THREE.Box3().setFromObject(node);
                            const size = new THREE.Vector3();
                            box.getSize(size);
                            this.screenAspect = size.x / size.y;
                            console.log('[DiegeticScene] Detected Primary Screen Aspect:', this.screenAspect);
                        } else if (lowerName.includes('screen_metrics')) {
                            node.material = this.metricsScreenMaterial;
                            node.renderOrder = 1000;
                            node.position.z += 0.002;
                        } else if (lowerName.includes('glass')) {
                            node.material.transparent = true;
                            node.material.opacity = 0.05;
                            node.material.color.set(0xaabbff);
                            node.renderOrder = 1001;
                        }
                    }
                });

                resolve(this.device);
            }, undefined, reject);
        });
    }

    setGameTexture(texture) {
        if (!texture) return;
        if (this.screenPrimaryMaterial) {
            texture.flipY = false;
            texture.colorSpace = THREE.SRGBColorSpace;
            this.screenPrimaryMaterial.map = texture;
            this.screenPrimaryMaterial.needsUpdate = true;
        }
    }

    onResize() {
        this.camera.aspect = window.innerWidth / window.innerHeight;
        this.camera.updateProjectionMatrix();
    }
}
