import express from 'express';
import http from 'http';
import { WebSocketServer, WebSocket } from 'ws';
import path from 'path';
import fs from 'fs';
import { fileURLToPath } from 'url';
import { PhysicsWorld } from './physics/World.js';
import { processAssets } from './assetProcessor.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const app = express();
const server = http.createServer(app);
const wss = new WebSocketServer({ server });

// Process assets before starting server logic
await processAssets();

// --- UPDATE CONFIG POOLS DYNAMICALLY ---
let world;
try {
    const manifestPath = path.join(__dirname, '../../public/assets/asteroid_manifest.json');
    const manifest = JSON.parse(fs.readFileSync(manifestPath, 'utf8'));
    world = new PhysicsWorld();

    const layerMap = { rock_deep: 0, rock_level: 1, rock_top: 2 };
    Object.entries(manifest).forEach(([group, count]) => {
        const layerIdx = layerMap[group];
        if (world.config.asteroid.layers[layerIdx]) {
            world.config.asteroid.layers[layerIdx].pool = count;
        }
    });
    console.log('[Server] Asset pools initialized from manifest:', manifest);
} catch (e) {
    console.warn('[Server] Failed to load asteroid manifest, using defaults:', e);
    world = new PhysicsWorld();
}

const inputs = new Map();

// Serve static files (optional in Vite, as Vite serves frontend)
app.use(express.static(path.join(__dirname, '../../dist')));

wss.on('connection', (ws) => {
    const id = Math.random().toString(36).substring(7);
    console.log(`Client connected: ${id}`);

    const localPlayerId = id; // Reference for sending init
    world.addShip(id);
    inputs.set(id, { power: 0.5 }); // Default state
    ws.send(JSON.stringify({ type: 'init', id }));
    ws.send(JSON.stringify({ type: 'configSync', config: world.config }));

    ws.on('message', (message) => {
        try {
            const data = JSON.parse(message);
            if (data.type === 'updateConfig') {
                world.updateConfig(data.config);
                const configMsg = JSON.stringify({ type: 'configSync', config: world.config });
                wss.clients.forEach(c => {
                    if (c.readyState === WebSocket.OPEN) c.send(configMsg);
                });
            } else {
                inputs.set(id, data);
            }
        } catch (e) {
            // Ignore malformed packets
        }
    });

    ws.on('close', () => {
        console.log(`Client disconnected: ${id}`);
        world.removeShip(id);
        inputs.delete(id);
    });
});

let lastTime = Date.now();
const tick = () => {
    const now = Date.now();
    const dt = (now - lastTime) / 1000;
    lastTime = now;

    const cappedDt = Math.min(dt, 0.1);
    world.update(cappedDt, inputs);

    const state = world.getState(inputs);
    const message = JSON.stringify({ type: 'update', state, ts: now });

    wss.clients.forEach((client) => {
        if (client.readyState === WebSocket.OPEN) {
            client.send(message);
        }
    });
};

setInterval(tick, 1000 / 60);

const PORT = process.env.PORT || 3000;
server.listen(PORT, () => {
    console.log(`Server running on http://localhost:${PORT}`);
});
