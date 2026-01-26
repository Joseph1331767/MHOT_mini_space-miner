import { GameRenderer } from './renderer.js';
// Diegetic mining system initialized
import { InputManager } from './input.js';
import { SnapshotManager } from './snapshots.js';
import { UIManager } from './ui.js';
import { DevPanel } from './devPanel.js';
import { AudioManager } from './audio.js';
import { DiegeticManager } from './diegetic/DiegeticManager.js';

class GameClient {
    constructor() {
        this.renderer = new GameRenderer('game-container');
        this.inputManager = new InputManager();
        this.renderer.setInput(this.inputManager);
        this.snapshotManager = new SnapshotManager();
        this.uiManager = new UIManager();
        this.devPanel = null;
        this.audioManager = null;
        this.ws = null;
        this.playerId = null;
        this.lastServerMsgTime = 0;

        this.initConnection();
        this.frameId = null;
        this.inputInterval = null;
        this.isDestroyed = false;
        this.audioManager = new AudioManager(this.renderer.camera);
        this.renderer.setAudioManager(this.audioManager);
        this.diegeticManager = new DiegeticManager(this.renderer);
        this.loop();
    }

    initConnection() {
        const protocol = window.location.protocol === 'https:' ? 'wss' : 'ws';
        // Note: In development with Vite, we might need to point to port 3000
        const host = window.location.hostname + ':3000';
        this.ws = new WebSocket(`${protocol}://${host}`);
        this.devPanel = new DevPanel(this.ws);

        this.ws.onmessage = (event) => {
            const data = JSON.parse(event.data);
            if (data.type === 'init') {
                this.playerId = data.id;
                console.log("Connected as:", this.playerId);
            } else if (data.type === 'update') {
                this.snapshotManager.addSnapshot(data.state, data.ts);
                if (data.state.config) {
                    this.devPanel.updateConfig(data.state.config);
                    if (this.audioManager) this.audioManager.updateConfig(data.state.config);
                }
            } else if (data.type === 'configSync') {
                this.devPanel.updateConfig(data.config);
                if (this.audioManager) this.audioManager.updateConfig(data.config);
            }
        };

        this.inputInterval = setInterval(() => this.sendInput(), 1000 / 60);
    }

    sendInput() {
        if (this.ws && this.ws.readyState === WebSocket.OPEN) {
            this.ws.send(JSON.stringify(this.inputManager.getState()));
        }
    }

    loop() {
        if (this.isDestroyed) return;
        this.frameId = requestAnimationFrame(() => this.loop());

        const now = performance.now();
        const dt = (now - (this.lastFrameTime || now)) / 1000;
        this.lastFrameTime = now;

        this.inputManager.update(dt);
        const state = this.snapshotManager.getInterpolatedState(now);
        if (state) {
            // Handle audio events
            if (state.events && this.audioManager) {
                state.events.forEach(ev => {
                    const options = { intensity: ev.intensity ?? 1.0 };
                    if (ev.type === 'dock') {
                        this.audioManager.trigger('docking', options);
                    } else if (ev.type === 'collision') {
                        this.audioManager.trigger('collision', options);
                    } else if (ev.type === 'bump') {
                        this.audioManager.trigger('dust', options);
                    }
                });
            }

            // Thruster sound trigger
            const input = this.inputManager.getState();
            if (this.audioManager && (input.forward || input.backward || input.left || input.right)) {
                this.audioManager.playThruster();
            }

            // Rotation Alarm trigger (Ship rotation > 1 rps = 2 * PI rad/s)
            const playerShip = state.ships.find(s => s.id === this.playerId);
            if (playerShip && this.audioManager) {
                const rotationSpeed = Math.abs(playerShip.av);
                const threshold = 2 * Math.PI; // 1 rotation per second
                if (rotationSpeed > threshold) {
                    if (!this.alarmActive) {
                        this.audioManager.trigger('alarm', { loop: true });
                        this.alarmActive = true;
                    }
                } else {
                    if (this.alarmActive) {
                        this.audioManager.stop('alarm');
                        this.alarmActive = false;
                    }
                }
            }

            // Inject the latest config into the interpolated state for the renderer
            if (this.devPanel && this.devPanel.currentConfig) {
                state.config = this.devPanel.currentConfig;
            }

            if (this.diegeticManager) {
                this.diegeticManager.render(state, this.playerId, dt);
            } else {
                this.renderer.render(state, this.playerId);
            }
            if (this.uiManager && this.uiManager.update) {
                this.uiManager.update(state, this.playerId);
            }
        }
    }

    cleanup() {
        this.isDestroyed = true;
        if (this.frameId) cancelAnimationFrame(this.frameId);
        if (this.inputInterval) clearInterval(this.inputInterval);

        if (this.renderer) this.renderer.destroy();
        if (this.inputManager) this.inputManager.destroy();
        if (this.devPanel) this.devPanel.destroy();

        if (this.ws) {
            this.ws.onmessage = null;
            this.ws.close();
        }
    }
}

new GameClient();
