const GLOBAL_CONFIG = {
    physics: {
        drag: 1.0,
        angularDrag: 1.0,
        subSteps: 4,
        stiffness: 300,
        tetherDamping: 20.0,
        hingeFriction: 5.0
    },
    ship: {
        thrustImpulse: 15,
        torqueImpulse: 0.8,
        precisionMultiplier: 0.05,
        rearAnchorOffset: -20,
        imbalanceMultiplier: 0.0,
        mass: 1.0
    },
    asteroid: {
        spawnRadius: 5000,
        innerSpawnRadius: 2500,
        pruneRadius: 6000,
        baseDensity: 150,
        layers: [
            { id: 0, density: 2.0, size: 0.5, pool: 3 },
            { id: 1, density: 1.0, size: 1.0, pool: 3 },
            { id: 2, density: 0.5, size: 2.0, pool: 3 }
        ]
    },
    payload: {
        firstLinkLength: 200,
        chainLinkLength: 20,
        hookMass: 0.5,
        baseMass: 1.0,
        pruneRadius: 7000
    },
    capture: {
        maxSpeed: 50
    }
};

class Asteroid {
    constructor(id, x, y, radius, type, layer = 1, assetIndex = 1) {
        this.id = id;
        this.x = x;
        this.y = y;
        this.vx = (Math.random() - 0.5) * 5;
        this.vy = (Math.random() - 0.5) * 5;
        this.radius = radius;
        this.t = type;
        this.layer = layer;
        this.k = assetIndex;
        this.a = Math.random() * Math.PI * 2;
        this.av = (Math.random() - 0.5) * 0.5;
    }

    update(dt) {
        this.x += this.vx * dt;
        this.y += this.vy * dt;
        this.a += this.av * dt;
    }
}

class Checkpoint {
    constructor(id, x, y, angle, gapWidth, scale = 1.0) {
        this.id = id;
        this.x = x;
        this.y = y;
        this.vx = 0;
        this.vy = 0;
        this.angle = angle;
        this.gapWidth = gapWidth;
        this.height = 100;
        this.passed = false;
        this.scale = scale || 1.0;
        this.mass = GLOBAL_CONFIG.payload.baseMass * this.scale;
        this.radius = 20 * this.scale;
        this.capturedBy = null;
        this.towedBy = null;
        this.tetherLength = GLOBAL_CONFIG.payload.firstLinkLength;
        this.nextInChain = null;
    }

    update(dt) {
        if (!this.capturedBy && this.vx === 0 && this.vy === 0) return;
        this.x += this.vx * dt;
        this.y += this.vy * dt;
    }
}

class Ship {
    constructor(id, x, y) {
        this.id = id;
        this.spawnX = x;
        this.spawnY = y;
        this.x = x;
        this.y = y;
        this.vx = 0;
        this.vy = 0;
        this.angle = 0;
        this.angularVelocity = 0;
        this.radius = 15;
        this.score = 0;
        this.mass = GLOBAL_CONFIG.ship.mass;
        this.towing = null;
    }

    getAnchor() {
        const offset = GLOBAL_CONFIG.ship.rearAnchorOffset;
        return {
            x: this.x + Math.cos(this.angle) * offset,
            y: this.y + Math.sin(this.angle) * offset
        };
    }

    reset(world) {
        if (world && this.towing) {
            let currentId = this.towing;
            let safety = 0;
            while (currentId && safety++ < 100) {
                const cp = world.checkpoints.get(currentId);
                if (!cp) break;
                const next = cp.nextInChain;
                cp.capturedBy = null;
                cp.towedBy = null;
                cp.nextInChain = null;
                currentId = next;
            }
        }
        this.x = this.spawnX;
        this.y = this.spawnY;
        this.vx = 0;
        this.vy = 0;
        this.angularVelocity = 0;
        this.towing = null;
    }

    update(dt) {
        this.x += this.vx * dt;
        this.y += this.vy * dt;
        this.angle += this.angularVelocity * dt;

        if (GLOBAL_CONFIG.physics.drag < 1.0) {
            this.vx *= Math.pow(GLOBAL_CONFIG.physics.drag, dt * 60);
            this.vy *= Math.pow(GLOBAL_CONFIG.physics.drag, dt * 60);
        }
        if (GLOBAL_CONFIG.physics.angularDrag < 1.0) {
            this.angularVelocity *= Math.pow(GLOBAL_CONFIG.physics.angularDrag, dt * 60);
        }
    }

    applyInput(input, dt, world) {
        if (!this.lastInput) this.lastInput = {};

        let currentMass = this.mass || 1.0;
        if (this.towing) {
            currentMass += GLOBAL_CONFIG.payload.hookMass;
            let currentId = this.towing;
            let safety = 0;
            while (currentId && safety++ < 100) {
                const p = world.checkpoints.get(currentId);
                if (!p) break;
                currentMass += p.mass;
                currentId = p.nextInChain;
            }
        }

        if (isNaN(currentMass) || currentMass <= 0) currentMass = 1.0;

        const power = typeof input.power === 'number' ? input.power : 0.5;
        const impulse = (GLOBAL_CONFIG.ship.thrustImpulse * power) / currentMass;
        const baseTorque = (GLOBAL_CONFIG.ship.torqueImpulse * power) / currentMass;
        const torqueImpulse = baseTorque * (input.ctrl ? GLOBAL_CONFIG.ship.precisionMultiplier : 1.0);

        const checkPulse = (key) => {
            if (!input[key]) return false;
            return !this.lastInput[key] || (input.retrigger !== this.lastInput.retrigger);
        };

        if (checkPulse('forward')) {
            this.vx += Math.cos(this.angle) * impulse;
            this.vy += Math.sin(this.angle) * impulse;
        }
        if (checkPulse('backward')) {
            this.vx -= Math.cos(this.angle) * impulse;
            this.vy -= Math.sin(this.angle) * impulse;
        }
        if (checkPulse('left')) {
            this.vx += Math.cos(this.angle - Math.PI / 2) * impulse;
            this.vy += Math.sin(this.angle - Math.PI / 2) * impulse;
            this.angularVelocity += baseTorque * GLOBAL_CONFIG.ship.imbalanceMultiplier;
        }
        if (checkPulse('right')) {
            this.vx += Math.cos(this.angle + Math.PI / 2) * impulse;
            this.vy += Math.sin(this.angle + Math.PI / 2) * impulse;
            this.angularVelocity -= baseTorque * GLOBAL_CONFIG.ship.imbalanceMultiplier;
        }
        if (checkPulse('rotLeft')) {
            this.angularVelocity -= torqueImpulse;
        }
        if (checkPulse('rotRight')) {
            this.angularVelocity += torqueImpulse;
        }
        if (checkPulse('reset')) {
            this.reset(world);
        }

        this.lastInput = { ...input };
    }
}

class PhysicsWorld {
    constructor() {
        this.ships = new Map();
        this.asteroids = new Map();
        this.checkpoints = new Map();
        this.width = 1920;
        this.height = 1080;
        this.nextCheckpointId = 0;
        this.plannedCheckpoint = { x: 3000, y: 0, angle: Math.PI / 2 };
        this.config = GLOBAL_CONFIG;
    }

    updateConfig(newConfig) {
        const merge = (target, source) => {
            for (const key in source) {
                if (source[key] && typeof source[key] === 'object' && !Array.isArray(source[key])) {
                    if (!target[key]) target[key] = {};
                    merge(target[key], source[key]);
                } else {
                    target[key] = source[key];
                }
            }
        };
        merge(this.config, newConfig);
    }

    addShip(id) {
        const ship = new Ship(id, 0, 0);
        this.ships.set(id, ship);
        return ship;
    }

    removeShip(id) {
        this.ships.delete(id);
    }

    update(dt, inputs) {
        for (const [id, ship] of this.ships) {
            const input = inputs.get(id);
            if (input) ship.applyInput(input, dt, this);
        }

        const subSteps = this.config.physics.subSteps;
        const subDt = dt / subSteps;

        for (let s = 0; s < subSteps; s++) {
            for (const ship of this.ships.values()) ship.update(subDt);
            for (const cp of this.checkpoints.values()) cp.update(subDt);
            for (const ast of this.asteroids.values()) ast.update(subDt);

            // CLUSTER PHYSICS: All payloads attach directly to ship hook
            for (const ship of this.ships.values()) {
                if (!ship.towing) continue;

                let leader = ship;
                let followerId = ship.towing;
                let safety = 0;

                while (followerId && safety++ < 100) {
                    const follower = this.checkpoints.get(followerId);
                    if (!follower) break;

                    const anchor = ship.getAnchor();
                    const dx = follower.x - anchor.x;
                    const dy = follower.y - anchor.y;
                    const dist = Math.sqrt(dx * dx + dy * dy);

                    if (dist > 0.001 && dist > follower.tetherLength) {
                        const overlap = dist - follower.tetherLength;
                        const nx = dx / dist;
                        const ny = dy / dist;

                        const stiffness = this.config.physics.stiffness;
                        const fx = nx * overlap * stiffness;
                        const fy = ny * overlap * stiffness;

                        const shipMass = ship.mass || 1.0;
                        const fMass = follower.mass || 1.0;
                        const effShipMass = shipMass + this.config.payload.hookMass;
                        const effFollowerMass = fMass + this.config.payload.hookMass;

                        ship.vx += fx * subDt / effShipMass;
                        ship.vy += fy * subDt / effShipMass;

                        const offset = this.config.ship.rearAnchorOffset;
                        const rx = Math.cos(ship.angle) * offset;
                        const ry = Math.sin(ship.angle) * offset;
                        const torque = rx * fy - ry * fx;
                        const inertia = shipMass * 500;
                        ship.angularVelocity += (torque / inertia) * subDt;

                        follower.vx -= fx * subDt / effFollowerMass;
                        follower.vy -= fy * subDt / effFollowerMass;

                        const lvx = ship.vx + (-ship.angularVelocity * Math.sin(ship.angle) * offset);
                        const lvy = ship.vy + (ship.angularVelocity * Math.cos(ship.angle) * offset);
                        const relativeVx = follower.vx - lvx;
                        const relativeVy = follower.vy - lvy;

                        // Dynamic damping
                        let damping = this.config.physics.tetherDamping;
                        const stretchRatio = overlap / follower.tetherLength;
                        if (stretchRatio > 0.1) {
                            damping += (stretchRatio - 0.1) * 200;
                        }

                        const dot = relativeVx * nx + relativeVy * ny;
                        const dfx = nx * dot * damping;
                        const dfy = ny * dot * damping;

                        ship.vx += dfx * subDt / effShipMass;
                        ship.vy += dfy * subDt / effShipMass;
                        const dTorque = rx * dfy - ry * dfx;
                        ship.angularVelocity += (dTorque / inertia) * subDt;

                        follower.vx -= dfx * subDt / effFollowerMass;
                        follower.vy -= dfy * subDt / effFollowerMass;

                        // Hinge friction
                        const hf = this.config.physics.hingeFriction;
                        if (hf > 0) {
                            const relTx = relativeVx - dot * nx;
                            const relTy = relativeVy - dot * ny;
                            const hfx_v = relTx * hf;
                            const hfy_v = relTy * hf;

                            ship.vx += hfx_v * subDt / effShipMass;
                            ship.vy += hfy_v * subDt / effShipMass;
                            const hTorque = rx * hfy_v - ry * hfx_v;
                            ship.angularVelocity += (hTorque / inertia) * subDt;

                            follower.vx -= hfx_v * subDt / effFollowerMass;
                            follower.vy -= hfy_v * subDt / effFollowerMass;
                        }

                        // Emergency position clamp
                        if (stretchRatio > 0.5) {
                            const pullBack = (overlap - follower.tetherLength * 0.5) * 0.5;
                            const ratio = effFollowerMass / (effShipMass + effFollowerMass);
                            ship.x += nx * pullBack * (1 - ratio);
                            ship.y += ny * pullBack * (1 - ratio);
                            follower.x -= nx * pullBack * ratio;
                            follower.y -= ny * pullBack * ratio;
                        }
                    }

                    followerId = follower.nextInChain;
                }
            }
        }

        for (const ship of this.ships.values()) {
            for (const asteroid of this.asteroids.values()) {
                if (asteroid.layer !== 1) continue;
                const dx = ship.x - asteroid.x;
                const dy = ship.y - asteroid.y;
                const distSqr = dx * dx + dy * dy;
                const minDist = ship.radius + asteroid.radius;
                if (distSqr < minDist * minDist) {
                    ship.reset(this);
                    break;
                }
            }

            for (const cp of this.checkpoints.values()) {
                if (cp.capturedBy === null && !cp.passed) {
                    const dx = ship.x - cp.x;
                    const dy = ship.y - cp.y;
                    const distSqr = dx * dx + dy * dy;
                    const minDist = ship.radius + cp.radius;

                    if (distSqr < minDist * minDist) {
                        // VELOCITY-BASED CAPTURE: Check ship speed
                        const shipSpeed = Math.sqrt(ship.vx * ship.vx + ship.vy * ship.vy);
                        const maxCaptureSpeed = this.config.capture.maxSpeed;

                        if (shipSpeed >= maxCaptureSpeed) {
                            // Too fast! Reset ship
                            ship.reset(this);
                            break;
                        } else if (ship.towing === null) {
                            // Slow enough to capture first payload
                            cp.capturedBy = ship.id;
                            cp.towedBy = ship.id;
                            const len = this.config.payload.firstLinkLength;
                            cp.tetherLength = len;
                            ship.towing = cp.id;

                            // SMOOTH CAPTURE: Snap to tether length immediately from ANCHOR
                            const anchor = ship.getAnchor();
                            const adx = cp.x - anchor.x;
                            const ady = cp.y - anchor.y;
                            const aDist = Math.sqrt(adx * adx + ady * ady);
                            if (aDist > 0.001) {
                                const nx = adx / aDist;
                                const ny = ady / aDist;
                                cp.x = anchor.x + nx * len;
                                cp.y = anchor.y + ny * len;
                            }
                            cp.vx = ship.vx;
                            cp.vy = ship.vy;
                        }
                    }

                    // CLUSTER CAPTURE: Subsequent payloads attach to same ship hook
                    if (ship.towing && cp.capturedBy === null) {
                        // Check if any existing payload is close to this new checkpoint
                        let currentId = ship.towing;
                        let safety = 0;
                        let found = false;

                        while (currentId && safety++ < 100) {
                            const p = this.checkpoints.get(currentId);
                            if (!p || p.id === cp.id) break;

                            const pdx = p.x - cp.x;
                            const pdy = p.y - cp.y;
                            const pDistSqr = pdx * pdx + pdy * pdy;
                            const pMinDist = p.radius + cp.radius;

                            if (pDistSqr < pMinDist * pMinDist && p.nextInChain === null) {
                                // VELOCITY CHECK: Use ship velocity, not payload velocity
                                const shipSpeed = Math.sqrt(ship.vx * ship.vx + ship.vy * ship.vy);
                                const maxCaptureSpeed = this.config.capture.maxSpeed;

                                if (shipSpeed >= maxCaptureSpeed) {
                                    // Too fast! Reset ship
                                    ship.reset(this);
                                    found = true;
                                    break;
                                } else {
                                    // Attach new payload to END of chain, pointing to ship
                                    cp.capturedBy = ship.id;
                                    cp.towedBy = ship.id;  // Point directly to ship, not to payload
                                    cp.tetherLength = this.config.payload.firstLinkLength;  // Same distance as first
                                    p.nextInChain = cp.id;  // Link in chain for iteration only

                                    // SMOOTH CAPTURE: Position relative to ship anchor
                                    const anchor = ship.getAnchor();
                                    const adx = cp.x - anchor.x;
                                    const ady = cp.y - anchor.y;
                                    const aDist = Math.sqrt(adx * adx + ady * ady);
                                    if (aDist > 0.001) {
                                        const nx = adx / aDist;
                                        const ny = ady / aDist;
                                        cp.x = anchor.x + nx * cp.tetherLength;
                                        cp.y = anchor.y + ny * cp.tetherLength;
                                    }
                                    cp.vx = ship.vx;
                                    cp.vy = ship.vy;
                                    found = true;
                                    break;
                                }
                            }
                            currentId = p.nextInChain;
                        }

                        if (found) break; // Exit checkpoint loop if we reset
                    }
                }
            }
        }

        this.manageAsteroids();
        this.manageCheckpoints();
    }

    manageCheckpoints() {
        let maxRadialDist = 0;
        let referencePos = { x: 0, y: 0 };
        for (const ship of this.ships.values()) {
            const d = Math.sqrt(ship.x * ship.x + ship.y * ship.y);
            if (d > maxRadialDist) {
                maxRadialDist = d;
                referencePos = { x: ship.x, y: ship.y };
            }
        }

        const MATERIALIZE_DIST = 1500;
        let shouldMaterialize = false;
        const dx = referencePos.x - this.plannedCheckpoint.x, dy = referencePos.y - this.plannedCheckpoint.y;
        if (dx * dx + dy * dy < MATERIALIZE_DIST * MATERIALIZE_DIST) shouldMaterialize = true;

        if (shouldMaterialize) {
            const dist = Math.sqrt(this.plannedCheckpoint.x ** 2 + this.plannedCheckpoint.y ** 2);
            const density = 1 - Math.exp(-dist / 100000);
            const scale = 0.01 + Math.random() * density * 0.99;
            const id = `cp_${this.nextCheckpointId++}`;
            const cp = new Checkpoint(id, this.plannedCheckpoint.x, this.plannedCheckpoint.y, this.plannedCheckpoint.angle, 200, scale);
            this.checkpoints.set(id, cp);

            const currentAngle = Math.atan2(this.plannedCheckpoint.y, this.plannedCheckpoint.x);
            const nextDist = dist + 3000 + Math.random() * 2000;
            const nextAngle = currentAngle + (Math.random() - 0.5) * (Math.PI / 4);
            this.plannedCheckpoint = {
                x: Math.cos(nextAngle) * nextDist,
                y: Math.sin(nextAngle) * nextDist,
                angle: nextAngle + Math.PI / 2
            };
        }

        for (const [id, cp] of this.checkpoints) {
            let close = false;
            for (const ship of this.ships.values()) {
                const dx = ship.x - cp.x, dy = ship.y - cp.y;
                if (dx * dx + dy * dy < this.config.payload.pruneRadius ** 2) { close = true; break; }
            }
            if (!close) this.checkpoints.delete(id);
        }
    }

    manageAsteroids() {
        let maxRadialDist = 0;
        let refX = 0, refY = 0;
        for (const ship of this.ships.values()) {
            const d = Math.sqrt(ship.x * ship.x + ship.y * ship.y);
            if (d > maxRadialDist) {
                maxRadialDist = d;
                refX = ship.x; refY = ship.y;
            }
        }

        const density = 1 - Math.exp(-maxRadialDist / 100000);
        const baseTarget = Math.floor(density * this.config.asteroid.baseDensity) + 10;

        this.config.asteroid.layers.forEach(l => {
            const layerTarget = Math.floor(baseTarget * l.density);
            const current = Array.from(this.asteroids.values()).filter(a => a.layer === l.id);

            if (current.length < layerTarget) {
                const angle = Math.random() * Math.PI * 2;
                const radius = this.config.asteroid.innerSpawnRadius + Math.random() * (this.config.asteroid.spawnRadius - this.config.asteroid.innerSpawnRadius);
                const ax = refX + Math.cos(angle) * radius, ay = refY + Math.sin(angle) * radius;
                const id = `ast_${Date.now()}_${Math.random()}`;
                const r = (15 + Math.random() * 30) * l.size;
                const k = Math.floor(Math.random() * l.pool) + 1;
                this.asteroids.set(id, new Asteroid(id, ax, ay, r, 1, l.id, k));
            }
        });

        for (const [id, ast] of this.asteroids) {
            let close = false;
            for (const ship of this.ships.values()) {
                const dx = ast.x - ship.x, dy = ast.y - ship.y;
                if (dx * dx + dy * dy < this.config.asteroid.pruneRadius ** 2) { close = true; break; }
            }
            if (close === false) this.asteroids.delete(id);
        }
    }

    getState() {
        return {
            ships: Array.from(this.ships.values()).map(s => ({
                id: s.id, x: s.x, y: s.y, angle: s.angle, vx: s.vx, vy: s.vy, av: s.angularVelocity, score: s.score
            })),
            asteroids: Array.from(this.asteroids.values()).map(a => ({
                id: a.id, x: a.x, y: a.y, r: a.radius, t: a.t, a: a.a, layer: a.layer, k: a.k
            })),
            checkpoints: Array.from(this.checkpoints.values()).map(c => ({
                id: c.id, x: c.x, y: c.y, vx: c.vx, vy: c.vy, angle: c.angle, gap: c.gapWidth, h: c.height, passed: c.passed,
                capturedBy: c.capturedBy, towedBy: c.towedBy, nextInChain: c.nextInChain, tetherLength: c.tetherLength, scale: c.scale
            })),
            plannedCheckpoint: this.plannedCheckpoint,
            config: this.config
        };
    }
}

module.exports = { PhysicsWorld };
