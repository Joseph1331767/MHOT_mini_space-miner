
const canvas = document.getElementById('gameCanvas');
const ctx = canvas.getContext('2d');
const thrustSlider = document.getElementById('thrust-slider');
const thrustValueDisplay = document.getElementById('thrust-value');
const resetBtn = document.getElementById('reset-sim');

const W = 1920, H = 1080;
const STAR_W = 4000, STAR_H = 4000;

function resize() {
    canvas.width = window.innerWidth;
    canvas.height = window.innerHeight;
}
window.addEventListener('resize', resize);
resize();

const input = {
    forward: false, backward: false, left: false, right: false,
    rotLeft: false, rotRight: false, power: 0.5, reset: false,
    ctrl: false
};

const keyMap = {
    'w': 'forward', 's': 'backward', 'a': 'left', 'd': 'right', 'q': 'rotLeft', 'e': 'rotRight'
};

let shiftHeld = false;
let autoPulseTimer = 0;
const AUTO_PULSE_INTERVAL = 100; // 10Hz

const handleKey = (e, val) => {
    const key = e.key.toLowerCase();
    if (key === 'shift') {
        shiftHeld = val;
        return;
    }
    if (key === 'control') {
        input.ctrl = val;
        sendInput();
        return;
    }
    const action = keyMap[key];
    if (action) { input[action] = val; sendInput(); }
};
window.addEventListener('keydown', (e) => {
    if (e.repeat) return;
    handleKey(e, true);
});
window.addEventListener('keyup', (e) => handleKey(e, false));

window.addEventListener('keydown', (e) => {
    if (e.key === ' ' || e.code === 'Space') {
        e.preventDefault();
        triggerPing();
    }
});

window.addEventListener('wheel', (e) => {
    const zoomSpeed = 0.1;
    if (e.deltaY < 0) {
        globalZoom = Math.min(10.0, globalZoom + zoomSpeed);
    } else {
        globalZoom = Math.max(1.0, globalZoom - zoomSpeed);
    }
}, { passive: true });

function triggerPing() {
    const now = performance.now();
    if (now - lastPingTime < PING_COOLDOWN) return;
    if (!myInterp) { console.log("Ping failed: No interpolation data"); return; }

    lastPingTime = now;
    const wave = new PingWave(myInterp.x, myInterp.y);
    pingWaves.push(wave);

    console.log("Ping triggered at:", myInterp.x, myInterp.y);

    // Find nearest checkpoint for return wave
    if (serverState && serverState.state && serverState.state.checkpoints) {
        let nearestDist = Infinity;
        let nearestCP = null;

        serverState.state.checkpoints.forEach(cp => {
            if (cp.passed || cp.capturedBy !== null) return;
            const dx = cp.x - myInterp.x;
            const dy = cp.y - myInterp.y;
            const dist = Math.sqrt(dx * dx + dy * dy);
            if (dist < nearestDist) {
                nearestDist = dist;
                nearestCP = cp;
            }
        });

        if (nearestCP) {
            wave.targetCheckpoint = nearestCP;
            wave.targetDist = nearestDist;
            wave.targetX = nearestCP.x;
            wave.targetY = nearestCP.y;
        } else if (serverState && serverState.state && serverState.state.plannedCheckpoint) {
            pingSystem.update(16);
            pingSystem.drawPings(ctx, camera);
            pingSystem.drawTargets(ctx, camera, state.plannedCheckpoint);

            // Update velocity meter
            const player = state.ships.find(s => s.id === playerId);
            if (player) {
                const speed = Math.sqrt(player.vx * player.vx + player.vy * player.vy);
                const velocityValue = document.getElementById('velocity-value');
                const maxCaptureSpeed = state.config?.capture?.maxSpeed || 50;

                velocityValue.textContent = Math.round(speed);
                velocityValue.className = '';

                if (speed < maxCaptureSpeed) {
                    velocityValue.classList.add('safe');
                } else if (speed < maxCaptureSpeed * 1.5) {
                    velocityValue.classList.add('warning');
                } else {
                    velocityValue.classList.add('danger');
                }
            }
            const plan = serverState.state.plannedCheckpoint;
            const dx = plan.x - myInterp.x;
            const dy = plan.y - myInterp.y;
            wave.targetX = plan.x;
            wave.targetY = plan.y;
            wave.targetDist = Math.sqrt(dx * dx + dy * dy);
            // Ensure the outward wave can reach the target
            wave.maxRadius = Math.max(wave.maxRadius, wave.targetDist + 500);
            console.log("Return ping targeted at planned gate:", plan.x, plan.y, "Distance:", wave.targetDist);
        } else {
            console.log("Ping failed: No valid server targets");
        }
    }
}

thrustSlider.addEventListener('input', (e) => {
    input.power = parseFloat(e.target.value);
    thrustValueDisplay.innerText = `${Math.round(input.power * 100)}%`;
    sendInput();
});

let isFPV = true;

resetBtn.addEventListener('click', () => {
    input.reset = true;
    sendInput();
    setTimeout(() => { input.reset = false; }, 100);
});

const ws = new WebSocket(`${window.location.protocol === 'https:' ? 'wss' : 'ws'}://${window.location.host}`);
let serverState = null, prevState = null, lastServerMsgTime = 0, myId = null, myInterp = null;

// Star system positions
let stars = [];
const LAYER_CONFIGS = [
    { count: 1800, parallax: 0.0, sizeRange: [0.5, 1.2] }, // Layer 0 (Bottom/Static)
    { count: 200, parallax: 0.02, sizeRange: [0.5, 1.5] }, // Layer 1
    { count: 50, parallax: 0.05, sizeRange: [0.8, 1.8] }, // Layer 2
    { count: 10, parallax: 0.08, sizeRange: [1.0, 2.2] }, // Layer 3
    { count: 2, parallax: 0.1, sizeRange: [1.5, 2.5] }  // Layer 4 (Top/Extremely Sparse)
];

LAYER_CONFIGS.forEach((cfg) => {
    for (let i = 0; i < cfg.count; i++) {
        stars.push({
            x: Math.random() * STAR_W,
            y: Math.random() * STAR_H,
            s: cfg.sizeRange[0] + Math.random() * (cfg.sizeRange[1] - cfg.sizeRange[0]),
            parallax: cfg.parallax,
            phase: Math.random() * Math.PI * 2 // For glimmer effect
        });
    }
});

// Ship Sprites (Loadup)
const shipOn = new Image(); shipOn.src = '/assets/ship_on.png';
const shipOff = new Image(); shipOff.src = '/assets/ship_off.png';

// Asteroid Pool Sprites
const asteroidPools = {
    0: [], // Deep
    1: [], // Level
    2: []  // Top
};

// Folders: 0 -> rock_deep, 1 -> rock_level, 2 -> rock_top
const groupNames = ['rock_deep', 'rock_level', 'rock_top'];
groupNames.forEach((name, layer) => {
    // Current confirmed count is 3, but we could try to load more if needed.
    // Setting count to 3 for now as per user instruction "dynamic amount... 1 to max"
    for (let k = 1; k <= 3; k++) {
        const img = new Image();
        img.src = `/assets/ran_asset_pools/${name}/asteroid_${k}.png`;
        asteroidPools[layer].push(img);
    }
});
const checkpointImg = new Image(); checkpointImg.src = '/assets/checkpoint.png';

// Continuous offsets for stars
let starBaseX = 0, starBaseY = 0;
let fpvOffset = { x: 0, y: 0 }, fpvVel = { x: 0, y: 0 };
let lastFrameTime = performance.now();
let globalZoom = 1.0;

// Ping System
let pingWaves = [];
let lastPingTime = 0;
const PING_COOLDOWN = 2000;
let pulsedThisFrame = false;

class PingWave {
    constructor(x, y, isReturn = false, targetX = null, targetY = null, targetDist = 0) {
        this.x = x;
        this.y = y;
        this.radius = 0;
        this.maxRadius = 10000; // Increased to reach theoretical gates
        this.baseSpeed = 800; // Starting speed
        this.isReturn = isReturn;
        this.targetX = targetX;
        this.targetY = targetY;
        this.targetDist = targetDist;
        this.alpha = 1.0;
        this.age = 0; // Track time alive
    }

    update(dt) {
        this.age += dt;

        if (this.isReturn && this.targetX !== null) {
            // Return wave with exponential speed based on remaining distance
            const dx = this.targetX - this.x;
            const dy = this.targetY - this.y;
            const dist = Math.sqrt(dx * dx + dy * dy);
            if (dist < 10) return true;

            // Exponential speed: faster when farther, slower as approaching
            const speedMultiplier = 1 + Math.pow(dist / 1000, 1.5);
            const currentSpeed = this.baseSpeed * speedMultiplier;

            this.x += (dx / dist) * currentSpeed * dt;
            this.y += (dy / dist) * currentSpeed * dt;
            this.alpha = Math.min(1.0, dist / 200);
        } else {
            // Outward wave with exponential speed
            const speedMultiplier = 1 + Math.pow(this.radius / 500, 1.2);
            const currentSpeed = this.baseSpeed * speedMultiplier;

            this.radius += currentSpeed * dt;
            if (this.radius > this.maxRadius) return true;
            this.alpha = 1.0 - (this.radius / this.maxRadius);
        }
        return false;
    }
}


ws.onmessage = (event) => {
    const data = JSON.parse(event.data);
    if (data.type === 'init') {
        myId = data.id;
        console.log("Connected as:", myId);
    } else if (data.type === 'update') {
        prevState = serverState;
        serverState = data;
        lastServerMsgTime = performance.now();
    }
};

function sendInput() {
    if (ws.readyState === WebSocket.OPEN) ws.send(JSON.stringify(input));
}

let particles = [];
let localParticles = [];

function addParticles(worldX, worldY, angle, qty, speed) {
    for (let i = 0; i < qty; i++) {
        const a = angle + (Math.random() - 0.5) * 0.4;
        const s = speed * (0.5 + Math.random() * 0.5);
        particles.push({
            x: worldX, y: worldY,
            vx: Math.cos(a) * s, vy: Math.sin(a) * s,
            life: 1.0, decay: 0.02 + Math.random() * 0.03
        });
    }
}

function addLocalParticles(screenX, screenY, angle, qty, speed) {
    for (let i = 0; i < qty; i++) {
        const a = angle + (Math.random() - 0.5) * 0.6; // Wider spread
        const s = speed * (0.5 + Math.random() * 0.7);
        localParticles.push({
            x: screenX, y: screenY,
            vx: Math.cos(a) * s, vy: Math.sin(a) * s,
            life: 1.5, decay: 0.02 + Math.random() * 0.03 // Longer lived
        });
    }
}

let lastVisualInput = {};

function drawShip(x, y, angle, scale, isLocal, shipSimX, shipSimY) {
    ctx.save();
    ctx.translate(x, y);
    ctx.rotate(angle);
    const s = 15 * scale;

    if (isLocal) {
        const checkBurst = (key) => input[key] && (!lastVisualInput[key] || pulsedThisFrame);
        const pwr = typeof input.power === 'number' ? input.power : 0.5;
        const burstCount = Math.max(5, Math.round(80 * pwr));
        const burstSpeed = Math.max(5, 25 * pwr);

        // Visual Screen Directions (Corrected alignment)
        const SCREEN_UP = -Math.PI / 2;
        const SCREEN_DOWN = Math.PI / 2;
        const SCREEN_LEFT = Math.PI;
        const SCREEN_RIGHT = 0;

        // Forward (W) -> Exhaust moves DOWN (pushes ship up)
        if (checkBurst('forward')) {
            addLocalParticles(x, y + s, SCREEN_DOWN, burstCount, burstSpeed);
        }
        // Backward (S) -> Exhaust moves UP (pushes ship down)
        if (checkBurst('backward')) {
            addLocalParticles(x, y - s, SCREEN_UP, burstCount, burstSpeed);
        }
        // Left (A) -> Exhaust moves RIGHT (pushes ship left)
        if (checkBurst('left')) {
            addLocalParticles(x + s, y, SCREEN_RIGHT, burstCount, burstSpeed);
        }
        // Right (D) -> Exhaust moves LEFT (pushes ship right)
        if (checkBurst('right')) {
            addLocalParticles(x - s, y, SCREEN_LEFT, burstCount, burstSpeed);
        }

        // Rotation Jets (Sync'd for spin)
        if (checkBurst('rotRight')) {
            // Spin CW: Front-Left side jet fires LEFT, Rear-Right side jet fires RIGHT
            addLocalParticles(x - s, y - s * 0.6, SCREEN_LEFT, burstCount * 0.5, burstSpeed);
            addLocalParticles(x + s, y + s * 0.6, SCREEN_RIGHT, burstCount * 0.5, burstSpeed);
        }
        if (checkBurst('rotLeft')) {
            // Spin CCW: Front-Right side jet fires RIGHT, Rear-Left side jet fires LEFT
            addLocalParticles(x + s, y - s * 0.6, SCREEN_RIGHT, burstCount * 0.5, burstSpeed);
            addLocalParticles(x - s, y + s * 0.6, SCREEN_LEFT, burstCount * 0.5, burstSpeed);
        }

        lastVisualInput = { ...input };
    }

    // Draw Sprite
    const isThrusterActive = isLocal && (input.forward || input.backward || input.left || input.right || input.rotLeft || input.rotRight);
    const img = isThrusterActive ? shipOn : shipOff;

    // Fixed aspect ratio handling
    const aspect = img.width / img.height;
    const baseSize = 60;
    let drawW, drawH;

    if (aspect > 1) {
        drawW = baseSize;
        drawH = baseSize / aspect;
    } else {
        drawH = baseSize;
        drawW = baseSize * aspect;
    }

    // The sprite needs to be rotated 90 degrees CW per user request
    ctx.rotate(Math.PI / 2);

    ctx.drawImage(img, -drawW * scale / 2, -drawH * scale / 2, drawW * scale, drawH * scale);

    ctx.restore();
}

function loop() {
    const now = performance.now();
    const dt = (now - lastFrameTime) / 1000;
    lastFrameTime = now;

    const canvasScale = Math.min(canvas.width / W, canvas.height / H) * globalZoom;

    ctx.fillStyle = '#000000'; // Pitch Black
    ctx.fillRect(0, 0, canvas.width, canvas.height);

    const t = Math.min(1.5, Math.max(0, (now - lastServerMsgTime) / (1000 / 60)));

    if (serverState && myId) {
        const ship = serverState.state.ships.find(s => s.id === myId);
        if (ship) {
            const prev = prevState && prevState.state ? prevState.state.ships.find(s => s.id === myId) : null;
            let rx = ship.x, ry = ship.y, ra = ship.angle;
            if (prev) {
                let dx = ship.x - prev.x, dy = ship.y - prev.y;
                rx = prev.x + dx * t;
                ry = prev.y + dy * t;
                let da = ship.angle - prev.angle;
                if (da > Math.PI) da -= Math.PI * 2; if (da < -Math.PI) da += Math.PI * 2;
                ra = prev.angle + da * t;
            }
            myInterp = { x: rx, y: ry, angle: ra, vx: ship.vx, vy: ship.vy };

            // In FPV, we want the ship to be closer to center when zooming
            // The camera "zooms in" on the ship.

            starBaseX += ship.vx * dt;
            starBaseY += ship.vy * dt;

            if (isFPV) {
                const k = 150, d = 15, push = 200;
                let ax = 0, ay = 0;
                if (input.forward) ay += push;
                if (input.backward) ay -= push * 0.5;
                if (input.left) ax += push * 0.5;
                if (input.right) ax -= push * 0.5;

                fpvVel.x += (ax - k * fpvOffset.x - d * fpvVel.x) * dt;
                fpvVel.y += (ay - k * fpvOffset.y - d * fpvVel.y) * dt;
                fpvOffset.x += fpvVel.x * dt;
                fpvOffset.y += fpvVel.y * dt;
            }
        }
    }

    const getRelPos = (worldX, worldY) => {
        if (!myInterp) return { dx: worldX, dy: worldY };
        return { dx: worldX - myInterp.x, dy: worldY - myInterp.y };
    };

    const applyFPVTransform = (relX, relY, parallax = 1.0) => {
        if (!myInterp) return null;
        const rot = -myInterp.angle - Math.PI / 2;
        const cos = Math.cos(rot), sin = Math.sin(rot);
        const rx = (relX * cos - relY * sin) * parallax;
        const ry = (relX * sin + relY * cos) * parallax;
        return {
            x: rx * canvasScale + canvas.width / 2,
            y: ry * canvasScale + canvas.height / 2
        };
    };

    // --- Stars ---
    const speed = myInterp ? Math.sqrt(myInterp.vx ** 2 + myInterp.vy ** 2) : 0;
    stars.forEach(st => {
        // Endless starfield: use modulo on relative pos
        let dx = st.x - starBaseX * st.parallax;
        let dy = st.y - starBaseY * st.parallax;

        // Loop stars in a localized box around player
        const BOX = 2500;
        dx = (dx % BOX + BOX) % BOX - BOX / 2;
        dy = (dy % BOX + BOX) % BOX - BOX / 2;

        let sx, sy;
        if (myInterp) {
            const rot = -myInterp.angle - Math.PI / 2;
            const cos = Math.cos(rot), sin = Math.sin(rot);
            sx = (dx * cos - dy * sin) * canvasScale + canvas.width / 2;
            sy = (dx * sin + dy * cos) * canvasScale + canvas.height / 2;
        } else {
            sx = dx * canvasScale + canvas.width / 2;
            sy = dy * canvasScale + canvas.height / 2;
        }

        // Culling
        if (sx < -50 || sx > canvas.width + 50 || sy < -50 || sy > canvas.height + 50) return;

        const flicker = 0.8 + 0.2 * Math.sin(now * 0.005 + st.phase);
        // Ensure background stars are still white/visible by using a higher base alpha
        const alpha = Math.min(1.0, (0.5 + 0.5 * st.parallax) * flicker);

        if (speed > 200 && st.parallax > 0.1) {
            const rot = -myInterp.angle - Math.PI / 2;
            const rvx = myInterp.vx * Math.cos(rot) - myInterp.vy * Math.sin(rot);
            const rvy = myInterp.vx * Math.sin(rot) + myInterp.vy * Math.cos(rot);
            const angle = Math.atan2(rvy, rvx);
            const streakLen = (speed / 1000) * 100 * st.parallax * canvasScale;
            ctx.strokeStyle = `rgba(255, 255, 255, ${alpha})`;
            ctx.lineWidth = st.s * canvasScale;
            ctx.beginPath(); ctx.moveTo(sx, sy);
            ctx.lineTo(sx - Math.cos(angle) * streakLen, sy - Math.sin(angle) * streakLen);
            ctx.stroke();
        } else {
            // Glow effect for larger stars
            if (st.s > 1.8) {
                const grad = ctx.createRadialGradient(sx, sy, 0, sx, sy, st.s * 4 * canvasScale);
                grad.addColorStop(0, `rgba(255, 255, 255, ${alpha})`);
                grad.addColorStop(1, 'rgba(255, 255, 255, 0)');
                ctx.fillStyle = grad;
                ctx.beginPath(); ctx.arc(sx, sy, st.s * 4 * canvasScale, 0, Math.PI * 2); ctx.fill();
            }
            ctx.fillStyle = `rgba(255, 255, 255, ${alpha})`;
            ctx.beginPath(); ctx.arc(sx, sy, st.s * canvasScale, 0, Math.PI * 2); ctx.fill();
        }
    });

    // --- Asteroids (Layer 0 - Deep) ---
    if (serverState && serverState.state && serverState.state.asteroids) {
        serverState.state.asteroids.forEach(ast => {
            if (ast.layer === 0) drawAsteroid(ast);
        });
    }

    // --- Ships ---
    if (serverState && serverState.state && serverState.state.ships) {
        serverState.state.ships.forEach(ship => {
            const isMe = ship.id === myId;
            let rx = ship.x, ry = ship.y, ra = ship.angle;
            const prev = prevState && prevState.state && prevState.state.ships ? prevState.state.ships.find(s => s.id === ship.id) : null;
            if (prev) {
                rx = prev.x + (ship.x - prev.x) * t;
                ry = prev.y + (ship.y - prev.y) * t;
                let da = ship.angle - prev.angle;
                if (da > Math.PI) da -= Math.PI * 2; if (da < -Math.PI) da += Math.PI * 2;
                ra = prev.angle + da * t;
            }

            if (myInterp) {
                if (isMe) {
                    drawShip(canvas.width / 2 + fpvOffset.x, canvas.height / 2 + fpvOffset.y, -Math.PI / 2, canvasScale, true, rx, ry);
                } else {
                    const rel = getRelPos(rx, ry);
                    const p = applyFPVTransform(rel.dx, rel.dy, 1.0);
                    drawShip(p.x, p.y, ra - myInterp.angle - Math.PI / 2, canvasScale, false, rx, ry);
                }
            }
        });
    }

    // --- Checkpoints (Ship Clones) ---
    if (serverState && serverState.state && serverState.state.checkpoints) {
        serverState.state.checkpoints.forEach(cp => {
            let rx = cp.x, ry = cp.y;
            const prev = prevState && prevState.state && prevState.state.checkpoints ? prevState.state.checkpoints.find(c => c.id === cp.id) : null;
            if (prev) {
                rx = prev.x + (cp.x - prev.x) * t;
                ry = prev.y + (cp.y - prev.y) * t;
            } else if (cp.vx !== undefined) {
                // If no prev state, use velocity for basic interp
                rx += cp.vx * (t * 1 / 60);
                ry += cp.vy * (t * 1 / 60);
            }

            const rel = getRelPos(rx, ry);
            const p = applyFPVTransform(rel.dx, rel.dy, 1.0);
            if (!p) return;

            // Culling
            if (p.x < -200 || p.x > canvas.width + 200 || p.y < -200 || p.y > canvas.height + 200) return;

            // Proximity Check
            let distToMe = Infinity;
            if (myInterp) {
                const dx = cp.x - myInterp.x;
                const dy = cp.y - myInterp.y;
                distToMe = Math.sqrt(dx * dx + dy * dy);
            }

            // Decide which ship sprite to use
            const isLit = distToMe < 200 || cp.passed;
            const img = isLit ? shipOn : shipOff;

            ctx.save();
            ctx.translate(p.x, p.y);
            // Rotate the ship clone. 
            const rot = cp.angle - (myInterp ? myInterp.angle + Math.PI / 2 : 0);
            ctx.rotate(rot);

            // Aspect ratio handling (cloning drawShip logic)
            const aspect = img.width / img.height;
            // Ensure even the tiniest seeds are visible with a min scale and a glisten
            const visualScale = Math.max(cp.scale || 1.0, 0.05);
            const baseSize = 60 * visualScale;
            let drawW, drawH;
            if (aspect > 1) {
                drawW = baseSize;
                drawH = baseSize / aspect;
            } else {
                drawH = baseSize;
                drawW = baseSize * aspect;
            }

            ctx.rotate(Math.PI / 2); // Sprite rotation
            ctx.globalAlpha = cp.passed ? 0.3 : 1.0;
            ctx.drawImage(img, -drawW * canvasScale / 2, -drawH * canvasScale / 2, drawW * canvasScale, drawH * canvasScale);

            // Subtle glisten for tiny ships
            if (cp.scale < 0.2) {
                const pulse = (Math.sin(performance.now() / 200) + 1) / 2;
                ctx.beginPath();
                ctx.arc(0, 0, 1.5 * canvasScale, 0, Math.PI * 2);
                ctx.fillStyle = `rgba(255, 255, 255, ${0.3 + pulse * 0.7})`;
                ctx.fill();
            }

            ctx.globalAlpha = 1.0;
            ctx.restore();

            // Render Cable if captured (using towedBy for linking)
            if (cp.capturedBy === myId && cp.towedBy) {
                let startX, startY;
                if (cp.towedBy === myId && myInterp) {
                    // Linked directly to ship
                    const shipX = myInterp.x;
                    const shipY = myInterp.y;
                    const shipRot = myInterp.angle;
                    const rearDist = 20;
                    startX = shipX - Math.cos(shipRot) * rearDist;
                    startY = shipY - Math.sin(shipRot) * rearDist;
                } else {
                    // Linked to another payload in the chain
                    const leader = serverState.state.checkpoints.find(c => c.id === cp.towedBy);
                    if (leader) {
                        startX = leader.x;
                        startY = leader.y;
                    }
                }

                if (startX !== undefined) {
                    const startP = applyFPVTransform(getRelPos(startX, startY).dx, getRelPos(startX, startY).dy, 1.0);
                    const endP = p;
                    if (startP && endP) {
                        ctx.strokeStyle = '#000000'; // Black cable
                        ctx.lineWidth = 2 * canvasScale;
                        ctx.beginPath();
                        ctx.moveTo(startP.x, startP.y);
                        ctx.lineTo(endP.x, endP.y);
                        ctx.stroke();
                    }
                }
            }
        });
    }

    // --- Asteroids (Layer 1 - Player Level) ---
    if (serverState && serverState.state && serverState.state.asteroids) {
        serverState.state.asteroids.forEach(ast => {
            if (ast.layer === 1) drawAsteroid(ast);
        });
    }

    // Helper for drawing asteroids with effects
    function drawAsteroid(ast) {
        // Define Parallax factors: Deep slower (0.6), Level 1:1 (1.0), Top faster (1.6)
        const parallaxFactors = { 0: 0.6, 1: 1.0, 2: 1.6 };
        const pFactor = parallaxFactors[ast.layer] ?? 1.0;

        const rel = getRelPos(ast.x, ast.y);
        const p = applyFPVTransform(rel.dx, rel.dy, pFactor);
        if (!p) return;
        if (p.x < -400 || p.x > canvas.width + 400 || p.y < -400 || p.y > canvas.height + 400) return;

        const pool = asteroidPools[ast.layer] || asteroidPools[1];
        const img = pool[Math.max(0, (ast.k || 1) - 1)] || pool[0];

        ctx.save();
        ctx.translate(p.x, p.y);
        ctx.rotate(ast.a - (myInterp ? myInterp.angle + Math.PI / 2 : 0));

        // Visual effects for non-player layers
        if (ast.layer === 0) {
            ctx.filter = 'brightness(0.2)'; // Even darker as requested
        } else if (ast.layer === 2) {
            ctx.filter = 'brightness(0)';
        }

        const size = ast.r * 2 * canvasScale;
        ctx.drawImage(img, -size / 2, -size / 2, size, size);
        ctx.restore();
        ctx.filter = 'none';
    }

    // --- World Particles ---
    for (let i = particles.length - 1; i >= 0; i--) {
        const p = particles[i];
        p.x = p.x + p.vx;
        p.y = p.y + p.vy;
        p.life -= p.decay;
        if (p.life <= 0) { particles.splice(i, 1); continue; }
        if (myInterp) {
            const rel = getRelPos(p.x, p.y, W, H);
            const s = applyFPVTransform(rel.dx, rel.dy, 1.0);
            ctx.fillStyle = `rgba(0, 242, 255, ${p.life})`;
            ctx.beginPath(); ctx.arc(s.x, s.y, p.life * 4 * canvasScale, 0, Math.PI * 2); ctx.fill();
        }
    }

    // --- Asteroids (Layer 2 - Top/Foreground) ---
    if (serverState && serverState.state && serverState.state.asteroids) {
        serverState.state.asteroids.forEach(ast => {
            if (ast.layer === 2) drawAsteroid(ast);
        });
    }

    // --- Local Particles (Thruster Effects) ---
    for (let i = localParticles.length - 1; i >= 0; i--) {
        const p = localParticles[i];
        p.x += p.vx;
        p.y += p.vy;
        p.life -= p.decay;
        if (p.life <= 0) {
            localParticles.splice(i, 1);
            continue;
        }
        const alpha = Math.pow(p.life / 1.5, 0.5);
        const size = p.life * 3 * canvasScale;
        ctx.fillStyle = `rgba(0, 242, 255, ${alpha})`;
        ctx.beginPath();
        ctx.arc(p.x, p.y, size, 0, Math.PI * 2);
        ctx.fill();
    }

    // --- Ping Waves Update & Render ---
    for (let i = pingWaves.length - 1; i >= 0; i--) {
        const wave = pingWaves[i];
        const done = wave.update(dt);

        if (done) {
            pingWaves.splice(i, 1);
            continue;
        }

        // Check if outward wave reached target distance and spawn 3-burst return
        if (!wave.isReturn && wave.targetX !== null && wave.radius >= wave.targetDist && !wave.returnSpawned) {
            wave.returnSpawned = true;

            // Spawn 3-burst return waves with delays
            for (let i = 0; i < 3; i++) {
                setTimeout(() => {
                    if (!myInterp) return;
                    const returnWave = new PingWave(
                        wave.targetX,
                        wave.targetY,
                        true,
                        myInterp.x,
                        myInterp.y,
                        0
                    );
                    pingWaves.push(returnWave);
                }, i * 100); // 100ms between bursts
            }
        }

        // Render wave
        if (wave.isReturn) {
            // Render return wave as a moving dot
            const rel = getRelPos(wave.x, wave.y);
            const p = applyFPVTransform(rel.dx, rel.dy, 1.0);
            if (p) {
                ctx.fillStyle = `rgba(0, 242, 255, ${wave.alpha})`;
                ctx.beginPath();
                ctx.arc(p.x, p.y, 8 * canvasScale, 0, Math.PI * 2);
                ctx.fill();

                // Add glow effect
                ctx.strokeStyle = `rgba(0, 242, 255, ${wave.alpha * 0.5})`;
                ctx.lineWidth = 3 * canvasScale;
                ctx.beginPath();
                ctx.arc(p.x, p.y, 15 * canvasScale, 0, Math.PI * 2);
                ctx.stroke();
            }
        } else {
            // Render outward expanding ring
            const rel = getRelPos(wave.x, wave.y);
            const p = applyFPVTransform(rel.dx, rel.dy, 1.0);
            if (p) {
                ctx.strokeStyle = `rgba(0, 242, 255, ${wave.alpha})`;
                ctx.lineWidth = 2 * canvasScale;
                ctx.beginPath();
                ctx.arc(p.x, p.y, wave.radius * canvasScale, 0, Math.PI * 2);
                ctx.stroke();
            }
        }
    }

    // --- HUD ---
    if (myInterp) {
        const dist = Math.sqrt(myInterp.x * myInterp.x + myInterp.y * myInterp.y);
        const myShip = serverState && serverState.state && serverState.state.ships ? serverState.state.ships.find(s => s.id === myId) : null;
        const score = myShip ? myShip.score : 0;

        ctx.fillStyle = "#fff";
        ctx.font = `${Math.round(20 * canvasScale)}px Inter, sans-serif`;
        ctx.textAlign = "center";
        ctx.fillText(`DISTANCE: ${Math.round(dist)}m`, canvas.width / 2, canvas.height - 75 * canvasScale);
        ctx.fillText(`DENSITY: ${Math.min(100, Math.floor(dist / 200))}%`, canvas.width / 2, canvas.height - 50 * canvasScale);
        ctx.fillText(`SCORE: ${score}`, canvas.width / 2, canvas.height - 25 * canvasScale);
    }

    // --- Pulse Inputs (Shift Auto-Clicker) ---
    pulsedThisFrame = false;
    if (shiftHeld) {
        autoPulseTimer += dt * 1000;
        if (autoPulseTimer >= AUTO_PULSE_INTERVAL) {
            autoPulseTimer = 0;
            // Only pulse if at least one thrust action is held
            if (input.forward || input.backward || input.left || input.right || input.rotLeft || input.rotRight) {
                input.retrigger = (input.retrigger || 0) + 1;
                pulsedThisFrame = true;
                sendInput();
            }
        }
    } else {
        autoPulseTimer = 0;
    }

    requestAnimationFrame(loop);
}

// --- Dev Settings System ---
const devPanel = document.getElementById('dev-panel');
const devScrollArea = document.getElementById('dev-scroll-area');
const exportDefaultsBtn = document.getElementById('export-defaults');
let currentConfig = null;

const devSettingsDef = [
    {
        group: "Physics Core",
        settings: [
            { path: "physics.drag", label: "Global Drag", min: 0.9, max: 1.0, step: 0.001, desc: "1.0 is perpetual motion. Lower adds atmospheric drag." },
            { path: "physics.angularDrag", label: "Angular Drag", min: 0.9, max: 1.0, step: 0.001, desc: "Controls how long the ship keeps spinning." },
            { path: "physics.subSteps", label: "Physics Sub-steps", min: 1, max: 10, step: 1, desc: "Higher = more stable/stiff, but uses more CPU." },
            { path: "physics.stiffness", label: "Tether Stiffness", min: 50, max: 800, step: 10, desc: "How hard the tether pulls back." },
            { path: "physics.tetherDamping", label: "Tether Damping", min: 0, max: 100, step: 1, desc: "Reduces oscillations in the tether chain." },
            { path: "physics.hingeFriction", label: "Hinge Friction", min: 0, max: 50, step: 0.5, desc: "Resists orbital motion. Adds back-torque to ship." }
        ]
    },
    {
        group: "Ship & Controls",
        settings: [
            { path: "ship.thrustImpulse", label: "Thrust Impulse", min: 5, max: 50, step: 1, desc: "Power of a single engine pulse." },
            { path: "ship.torqueImpulse", label: "Torque Impulse", min: 0.1, max: 5.0, step: 0.1, desc: "How fast the ship rotates." },
            { path: "ship.precisionMultiplier", label: "Precision Multiplier", min: 0.01, max: 0.5, step: 0.01, desc: "Thrust scaler when holding CTRL." },
            { path: "ship.rearAnchorOffset", label: "Rear Anchor Offset", min: -50, max: 0, step: 1, desc: "Distance from center to tether point." },
            { path: "ship.imbalanceMultiplier", label: "Thrust Imbalance", min: 0.0, max: 0.05, step: 0.001, desc: "Adds rotation when strafing." }
        ]
    },
    {
        group: "Capture",
        settings: [
            { path: "capture.maxSpeed", label: "Max Capture Speed", min: 10, max: 200, step: 5, desc: "Max safe speed to capture payloads. Faster = death." }
        ]
    },
    {
        group: "Payload & Towers",
        settings: [
            { path: "payload.firstLinkLength", label: "Hook Length", min: 50, max: 500, step: 10, desc: "Distance from ship to first payload." },
            { path: "payload.chainLinkLength", label: "Chain Gap", min: 10, max: 100, step: 5, desc: "Distance between payloads in a chain." },
            { path: "payload.hookMass", label: "Hook Mass", min: 0.1, max: 2.0, step: 0.1, desc: "Mass of the virtual cable hook." },
            { path: "payload.baseMass", label: "Base Payload Mass", min: 0.1, max: 5.0, step: 0.1, desc: "Multiply this by payload scale for total mass." }
        ]
    },
    {
        group: "Asteroid Field",
        settings: [
            { path: "asteroid.spawnRadius", label: "Spawn Outer Radius", min: 1000, max: 10000, step: 100, desc: "How far away asteroids spawn." },
            { path: "asteroid.innerSpawnRadius", label: "Spawn Inner Radius", min: 500, max: 5000, step: 100, desc: "Prevents asteroids popping in too close." },
            { path: "asteroid.baseDensity", label: "Base Density", min: 10, max: 1000, step: 10, desc: "Target asteroid count at high distance." }
        ]
    }
];

function getByPath(obj, path) {
    if (!obj) return null;
    return path.split('.').reduce((acc, part) => acc && acc[part], obj);
}

function setByPath(obj, path, value) {
    if (!obj) return;
    const parts = path.split('.');
    const last = parts.pop();
    const target = parts.reduce((acc, part) => acc[part], obj);
    if (target) target[last] = value;
}

function renderDevSettings() {
    if (!currentConfig) return;
    devScrollArea.innerHTML = '';

    devSettingsDef.forEach(groupDef => {
        const groupEl = document.createElement('div');
        groupEl.className = 'dev-group';
        groupEl.innerHTML = `<h3>${groupDef.group}</h3>`;

        groupDef.settings.forEach(s => {
            const val = getByPath(currentConfig, s.path);
            const settingEl = document.createElement('div');
            settingEl.className = 'dev-setting';
            settingEl.innerHTML = `
                <div class="dev-setting-label">
                    <span>${s.label}</span>
                    <span class="dev-val">${val}</span>
                </div>
                <div class="dev-setting-desc">${s.desc}</div>
                <input type="range" min="${s.min}" max="${s.max}" step="${s.step}" value="${val}" data-path="${s.path}">
            `;

            const slider = settingEl.querySelector('input');
            const valDisplay = settingEl.querySelector('.dev-val');
            slider.addEventListener('input', (e) => {
                const newV = parseFloat(e.target.value);
                valDisplay.innerText = newV;
                setByPath(currentConfig, s.path, newV);
                syncConfig();
            });

            groupEl.appendChild(settingEl);
        });

        devScrollArea.appendChild(groupEl);
    });
}

function syncConfig() {
    if (ws.readyState === WebSocket.OPEN) {
        ws.send(JSON.stringify({
            type: 'updateConfig',
            config: currentConfig
        }));
    }
}

// Toggle Dev Panel
window.addEventListener('keydown', (e) => {
    if (e.key === 'Tab') {
        e.preventDefault();
        devPanel.classList.toggle('hidden');
        if (!devPanel.classList.contains('hidden')) {
            renderDevSettings();
        }
    }
});

// Export Defaults
exportDefaultsBtn.addEventListener('click', () => {
    if (!currentConfig) return;
    const dataStr = "data:text/json;charset=utf-8," + encodeURIComponent(JSON.stringify(currentConfig, null, 4));
    const downloadAnchorNode = document.createElement('a');
    downloadAnchorNode.setAttribute("href", dataStr);
    downloadAnchorNode.setAttribute("download", "export_default.json");
    document.body.appendChild(downloadAnchorNode);
    downloadAnchorNode.click();
    downloadAnchorNode.remove();
});

// Update onmessage to catch config sync
const originalOnMessage = ws.onmessage;
ws.onmessage = (event) => {
    const data = JSON.parse(event.data);
    if (data.type === 'configSync') {
        currentConfig = data.config;
        if (!devPanel.classList.contains('hidden')) {
            renderDevSettings();
        }
        return;
    }
    if (data.type === 'update' && data.state.config) {
        if (!currentConfig) {
            currentConfig = data.state.config;
        }
    }
    originalOnMessage(event);
};

requestAnimationFrame(loop);
