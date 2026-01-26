import * as THREE from 'three';
import { DiegeticScene } from './DiegeticScene.js';

export class DiegeticManager {
    constructor(renderer) {
        this.gameRenderer = renderer;
        this.diegeticScene = new DiegeticScene();

        this.isZoomedOut = false;

        // Start with window-matching target
        this.screenRenderTarget = this.createRenderTarget(window.innerWidth / window.innerHeight);
        this.init();
    }

    createRenderTarget(aspect) {
        const dpr = window.devicePixelRatio || 1;
        // HIGH PERFORMANCE TARGET: 2560px baseline for 1:1 zoom clarity
        const targetWidth = 2560 * dpr;
        const targetHeight = targetWidth / aspect;

        const target = new THREE.WebGLRenderTarget(targetWidth, targetHeight, {
            format: THREE.RGBAFormat,
            type: THREE.UnsignedByteType,
            minFilter: THREE.LinearMipmapLinearFilter,
            magFilter: THREE.LinearFilter,
            generateMipmaps: true,
            samples: 4
        });

        const maxAnisotropy = this.gameRenderer.renderer.capabilities.getMaxAnisotropy();
        target.texture.anisotropy = maxAnisotropy;

        return target;
    }

    async init() {
        await this.diegeticScene.loadDevice();

        // Finalize target with TRUE aspect ratio from mesh
        const aspect = this.diegeticScene.screenAspect || (window.innerWidth / window.innerHeight);
        this.screenRenderTarget.dispose();
        this.screenRenderTarget = this.createRenderTarget(aspect);

        this.diegeticScene.setGameTexture(this.screenRenderTarget.texture);

        window.addEventListener('keydown', (e) => {
            if (e.ctrlKey && e.key.toLowerCase() === 'c') {
                this.isZoomedOut = !this.isZoomedOut;
            }
        });

        window.addEventListener('resize', () => {
            const aspect = this.diegeticScene.screenAspect || (window.innerWidth / window.innerHeight);
            const dpr = window.devicePixelRatio || 1;
            const targetWidth = 2560 * dpr;
            const targetHeight = targetWidth / aspect;

            this.screenRenderTarget.setSize(targetWidth, targetHeight);
            this.diegeticScene.onResize();
        });
    }

    render(state, playerId, dt) {
        const config = state.config?.diegetic;
        if (config) {
            // USER LOCKED DEFAULTS: Z:5, Y:0.45
            const targetDist = this.isZoomedOut ? (config.revealDistance || 2.22) : (config.cameraDistance || 5.0);
            const targetHeight = config.cameraHeight || 0.45;

            // Frame-rate independent camera LERP
            const lerpFactor = 1.0 - Math.exp(-6.0 * dt);
            this.diegeticScene.camera.position.z = THREE.MathUtils.lerp(this.diegeticScene.camera.position.z, targetDist, lerpFactor);
            this.diegeticScene.camera.position.y = THREE.MathUtils.lerp(this.diegeticScene.camera.position.y, targetHeight, lerpFactor);

            this.diegeticScene.camera.lookAt(0, targetHeight * 0.8, 0);

            if (config.autoRotate && this.diegeticScene.device) {
                const speed = (config.autoRotateSpeed || 1.0) * dt;
                this.diegeticScene.device.rotation.y += speed;
            }
        }

        // 1. Render game with aspect override to prevent stretching
        this.gameRenderer.render(state, playerId, this.screenRenderTarget, this.diegeticScene.screenAspect);

        // 2. Render diegetic scene to screen
        const renderer = this.gameRenderer.renderer;
        renderer.setRenderTarget(null);
        renderer.render(this.diegeticScene.scene, this.diegeticScene.camera);
    }
}
