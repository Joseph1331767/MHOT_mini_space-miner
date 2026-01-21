
const express = require('express');
const http = require('http');
const WebSocket = require('ws');
const path = require('path');
const { PhysicsWorld } = require('./physics');

const app = express();
const server = http.createServer(app);
const wss = new WebSocket.Server({ server });

const world = new PhysicsWorld();
const inputs = new Map();

// Serve static files
app.use(express.static(path.join(__dirname, 'public')));

wss.on('connection', (ws) => {
    const id = Math.random().toString(36).substring(7);
    console.log(`Client connected: ${id}`);

    world.addShip(id);
    inputs.set(id, { power: 0.5 }); // Default state
    ws.send(JSON.stringify({ type: 'init', id }));

    ws.on('message', (message) => {
        try {
            const data = JSON.parse(message);
            if (data.type === 'updateConfig') {
                world.updateConfig(data.config);
                // Broadcast config update to all clients to keep them in sync
                const configMsg = JSON.stringify({ type: 'configSync', config: world.config });
                wss.clients.forEach(c => {
                    if (c.readyState === WebSocket.OPEN) c.send(configMsg);
                });
            } else {
                // Default to input message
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

// Precise Game Loop
let lastTime = Date.now();
const tick = () => {
    const now = Date.now();
    const dt = (now - lastTime) / 1000;
    lastTime = now;

    // Cap dt to avoid huge jumps if server lags
    const cappedDt = Math.min(dt, 0.1);
    world.update(cappedDt, inputs);

    const state = world.getState();
    const message = JSON.stringify({ type: 'update', state, ts: now });

    wss.clients.forEach((client) => {
        if (client.readyState === WebSocket.OPEN) {
            client.send(message);
        }
    });
};

// 60 Tickrate
setInterval(tick, 1000 / 60);

const PORT = process.env.PORT || 3000;
server.listen(PORT, () => {
    console.log(`Server running on http://localhost:${PORT}`);
});
