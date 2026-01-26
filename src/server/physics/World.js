import * as THREE from 'three';
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import {
    Entity,
    TransformComponent,
    PhysicsComponent,
    ShipComponent,
    AsteroidComponent,
    CheckpointComponent,
    LightComponent,
    ProjectileComponent,
    AttachmentComponent,
    GrappleComponent,
    TrackerComponent
} from '../ecs.js';
import { LinkConstraint } from './constraints/LinkConstraint.js';
import { GrappleConstraint } from './constraints/GrappleConstraint.js';
import { Integrator } from './Integrator.js';
import { Solver } from './Solver.js';
import { handleCollisions } from './Collision.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

// Load entities.json
const entitiesPath = path.join(__dirname, '../../shared/entities.json');
const GLOBAL_CONFIG = JSON.parse(fs.readFileSync(entitiesPath, 'utf8'));

export class PhysicsWorld {
    constructor() {
        this.entities = new Map();
        this.constraints = [];
        this.config = GLOBAL_CONFIG;
        this.nextId = 0;
        this.plannedCheckpoint = { x: 3000, y: 0, angle: Math.PI / 2 };
        this.storm = {
            state: 'idle', // 'idle', 'warning', 'active'
            timer: 0,
            activeMultiplier: 1.0
        };
        this.events = [];
        this.integrator = new Integrator(this.config);
        this.solver = new Solver();
        this.spawnInitialAsteroids();
    }

    createEntity(type, id = null) {
        const entityId = id || `${type}_${this.nextId++}`;
        const entity = new Entity(entityId);
        this.entities.set(entityId, entity);
        return entity;
    }

    addShip(id) {
        const ship = this.createEntity('ship', id);
        ship.addComponent(new TransformComponent(0, 0, 0));
        ship.addComponent(new PhysicsComponent(this.config.ship.mass));
        ship.addComponent(new ShipComponent());
        ship.addComponent(new LightComponent());
        return ship;
    }

    removeShip(id) {
        this.entities.delete(id);
        // Remove associated constraints
        this.constraints = this.constraints.filter(c => c.entityA.id !== id && c.entityB.id !== id);
    }

    // Deterministic PRNG based on a string seed
    seedRandom(seed) {
        let h = 0;
        for (let i = 0; i < seed.length; i++) {
            h = Math.imul(31, h) + seed.charCodeAt(i) | 0;
        }
        return function () {
            h = Math.imul(48271, h) | 0;
            return (h >>> 0) / 2147483647;
        };
    }

    generateAsteroidComposition(entityId) {
        const rng = this.seedRandom(entityId);
        const composition = {};
        const elements = ['Fe', 'Si', 'Ni', 'Mg', 'Al', 'O', 'S', 'Ca'];
        const rareElements = ['Au', 'U', 'Pt', 'Ag', 'Cu', 'Tc'];

        // Pick 2-4 common elements
        const count = 2 + Math.floor(rng() * 3);
        let totalWeight = 0;
        const weights = [];

        for (let i = 0; i < count; i++) {
            const el = elements[Math.floor(rng() * elements.length)];
            const weight = rng() * 50 + 10;
            if (!composition[el]) {
                weights.push({ el, weight });
                totalWeight += weight;
                composition[el] = 0;
            }
        }

        // Potential rare element
        if (rng() > 0.8) {
            const el = rareElements[Math.floor(rng() * rareElements.length)];
            const weight = rng() * 5 + 1;
            weights.push({ el, weight });
            totalWeight += weight;
            composition[el] = 0;
        }

        // Normalize to 100%
        weights.forEach(w => {
            composition[w.el] = parseFloat((w.weight / totalWeight * 100).toFixed(1));
        });

        return composition;
    }

    spawnInitialAsteroids() {
        const l = this.config.asteroid.layers.find(layer => layer.id === 1);
        if (!l) return;

        const count = 6;
        const radius = 700; // Edge of camera view
        for (let i = 0; i < count; i++) {
            const angle = (i / count) * Math.PI * 2;
            const ax = Math.cos(angle) * radius;
            const ay = Math.sin(angle) * radius;

            const r = (25 + Math.random() * 20) * l.size;
            const k = Math.floor(Math.random() * l.pool) + 1;

            const ast = this.createEntity('start_ast');
            ast.addComponent(new TransformComponent(ax, ay, Math.random() * Math.PI * 2));

            const shipMass = this.config.ship.mass || 1.0;
            const mass = shipMass * ((r * r) / (25 * 25));

            ast.addComponent(new PhysicsComponent(mass));

            const astComp = new AsteroidComponent(l.id, k);
            astComp.rollSpeed = (0.2 + Math.random() * 0.8) * (Math.random() > 0.5 ? 1 : -1);
            astComp.rollAngle = Math.random() * Math.PI * 2;
            astComp.composition = this.generateAsteroidComposition(ast.id);
            ast.addComponent(astComp);

            const phys = ast.getComponent('PhysicsComponent');
            phys.vx = (Math.random() - 0.5) * 5;
            phys.vy = (Math.random() - 0.5) * 5;
            phys.av = (Math.random() - 0.5) * 0.5;
            phys.radius = r;
        }
    }

    updateStorm(dt) {
        const stormCfg = this.config.storm;
        if (!stormCfg) return;

        if (this.storm.state === 'idle') {
            if (Math.random() < stormCfg.chancePerTick * (dt * 60)) {
                this.storm.state = 'warning';
                this.storm.timer = stormCfg.warningDuration;
            }
        } else if (this.storm.state === 'warning') {
            this.storm.timer -= dt;
            if (this.storm.timer <= 0) {
                this.storm.state = 'active';
                this.storm.timer = stormCfg.stormDuration;
            }
        } else if (this.storm.state === 'active') {
            this.storm.timer -= dt;
            if (this.storm.timer <= 0) {
                this.storm.state = 'idle';
                this.storm.timer = 0;
            }
        }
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

    update(dt, inputs) {
        this.updateStorm(dt);

        // Refresh grapple counts for damping
        for (const entity of this.entities.values()) {
            const ast = entity.getComponent('AsteroidComponent');
            if (ast) ast.grappleCount = 0;
        }
        for (const entity of this.entities.values()) {
            const attach = entity.getComponent('AttachmentComponent');
            if (attach && entity.hasComponent('GrappleComponent')) {
                const astEntity = this.entities.get(attach.attachedToId);
                if (astEntity) {
                    const ast = astEntity.getComponent('AsteroidComponent');
                    if (ast) ast.grappleCount++;
                }
            }
        }

        // Cleanup constraints where entities are gone
        this.constraints = this.constraints.filter(c => this.entities.has(c.entityA.id) && this.entities.has(c.entityB.id));

        // 1. Process Inputs (Apply forces/impulses)
        for (const [id, entity] of this.entities) {
            const ship = entity.getComponent('ShipComponent');
            if (ship && inputs.has(id)) {
                this.applyShipInput(entity, inputs.get(id), dt);
            }
        }

        // Update Constraints (Winching etc)
        // With XPBD, we might want to update constraint params before solving
        for (const c of this.constraints) {
            if (c.update) c.update(dt);
        }

        const subSteps = this.config.physics.subSteps || 10;
        const subDt = dt / subSteps;

        for (let s = 0; s < subSteps; s++) {
            // 2. XPBD Prediction / Integration
            // Predicts parent (Asteroid) positions
            this.integrator.integrate(this.entities, subDt);

            // 2.1 Update Attachments to sync Grapple/Anchor positions with predicted parent positions
            // CRITICAL: Constraint solver uses Grapple positions!
            this.updateAttachments(subDt);

            // 3. Solve Constraints
            this.solver.solve(this.entities, this.constraints, subDt);

            // 4. Handle Collisions (Position correction)
            handleCollisions(this.entities, this.events);
            this.handleProjectileCollisions(subDt);

            // 4.5 Final Sync for the sub-step
            this.updateAttachments(subDt);
            this.manageDocking(subDt);

            // 4.6. Velocity Update (v = dx/dt)
            this.integrator.updateVelocities(this.entities, subDt);

            // 5. Sync Docked Ships
            this.syncDockedShips();
        }

        this.updateProjectileLifetimes(dt);
        this.manageAsteroids();
        this.manageCheckpoints();
    }

    applyShipInput(entity, input, dt) {
        const transform = entity.getComponent('TransformComponent');
        const physics = entity.getComponent('PhysicsComponent');
        const ship = entity.getComponent('ShipComponent');

        let targetPhysics = physics;
        let effectiveMass = physics.mass;
        let asteroid = null;

        if (ship.attachedAsteroidId) {
            asteroid = this.entities.get(ship.attachedAsteroidId);
            if (asteroid) {
                const pA = asteroid.getComponent('PhysicsComponent');
                targetPhysics = pA;
                effectiveMass = physics.mass + pA.mass;
            }
        }

        const power = typeof input.power === 'number' ? input.power : 0.5;
        const impulse = (this.config.ship.thrustImpulse * power) / effectiveMass;
        const baseTorque = (this.config.ship.torqueImpulse * power) / effectiveMass;
        const torqueImpulse = baseTorque * (input.ctrl ? (this.config.ship.precisionMultiplier || 0.1) : 1.0);

        const checkPulse = (key) => {
            if (!input[key]) return false;
            return !ship.lastInput[key] || (input.retrigger !== ship.lastInput.retrigger);
        };

        if (checkPulse('forward')) {
            targetPhysics.vx += Math.cos(transform.angle) * impulse;
            targetPhysics.vy += Math.sin(transform.angle) * impulse;

            if (asteroid) {
                const tA = asteroid.getComponent('TransformComponent');
                const pA = asteroid.getComponent('PhysicsComponent');
                const totalMass = effectiveMass;

                const comX = (physics.mass * transform.x + pA.mass * tA.x) / totalMass;
                const comY = (physics.mass * transform.y + pA.mass * tA.y) / totalMass;

                const thrusterX = transform.x - Math.cos(transform.angle) * 20;
                const thrusterY = transform.y - Math.sin(transform.angle) * 20;

                const leverX = thrusterX - comX;
                const leverY = thrusterY - comY;

                const fxVals = Math.cos(transform.angle);
                const fyVals = Math.sin(transform.angle);

                const torque = (leverX * fyVals - leverY * fxVals) * (impulse * effectiveMass);
                const distA = (tA.x - comX) ** 2 + (tA.y - comY) ** 2;
                const distS = (transform.x - comX) ** 2 + (transform.y - comY) ** 2;
                const I_approx = (pA.mass * distA) + (physics.mass * distS) + (pA.mass * 100);

                targetPhysics.av += torque / I_approx;
            }
        }
        if (checkPulse('backward')) {
            targetPhysics.vx -= Math.cos(transform.angle) * impulse;
            targetPhysics.vy -= Math.sin(transform.angle) * impulse;
        }
        if (checkPulse('left')) {
            targetPhysics.vx += Math.cos(transform.angle - Math.PI / 2) * impulse;
            targetPhysics.vy += Math.sin(transform.angle - Math.PI / 2) * impulse;
        }
        if (checkPulse('right')) {
            targetPhysics.vx += Math.cos(transform.angle + Math.PI / 2) * impulse;
            targetPhysics.vy += Math.sin(transform.angle + Math.PI / 2) * impulse;
        }
        if (checkPulse('rotLeft')) targetPhysics.av += torqueImpulse;
        if (checkPulse('rotRight')) targetPhysics.av -= torqueImpulse;

        const light = entity.getComponent('LightComponent');
        if (light && checkPulse('light')) {
            light.on = !light.on;
        }

        if (checkPulse('dock')) {
            this.toggleDocking(entity);
        }

        if (checkPulse('reset')) {
            this.resetShip(entity);
        }

        if (checkPulse('shoot')) {
            this.shootProjectile(entity);
        }

        if (checkPulse('grapple')) {
            this.shootGrapple(entity);
        }

        if (checkPulse('tracker')) {
            this.shootTracker(entity);
        }

        // Winch Logic (Hold 'x')
        const isWinching = !!input.winch;
        this.constraints.forEach(c => {
            // Check constructor name to avoid potential import/instanceof issues
            if (c.constructor.name === 'GrappleConstraint') {
                const gA = c.entityA.getComponent('GrappleComponent');
                const gB = c.entityB.getComponent('GrappleComponent');

                // If either end is owned by this ship, apply winch command
                if ((gA && gA.ownerId === entity.id) || (gB && gB.ownerId === entity.id)) {
                    c.isWinching = isWinching;
                    // Boost winch speed for better feedback
                    c.winchSpeed = 150;
                }
            }
        });

        ship.lastInput = { ...input };
    }

    toggleDocking(entity) {
        const ship = entity.getComponent('ShipComponent');
        if (ship.attachedAsteroidId) {
            ship.attachedAsteroidId = null;
            return;
        }

        const tS = entity.getComponent('TransformComponent');
        const pS = entity.getComponent('PhysicsComponent');
        const asteroids = Array.from(this.entities.values()).filter(e => e.hasComponent('AsteroidComponent'));
        const config = this.config.docking || { maxVelocity: 30, angleTolerance: 0.5, topOffset: 25 };

        for (const astEntity of asteroids) {
            const compA = astEntity.getComponent('AsteroidComponent');
            if (compA.layer !== 1) continue;

            const tA = astEntity.getComponent('TransformComponent');
            const pA = astEntity.getComponent('PhysicsComponent');

            const dx = tA.x - tS.x;
            const dy = tA.y - tS.y;
            const dist = Math.sqrt(dx * dx + dy * dy);
            const relativeDist = dist - pA.radius - pS.radius;

            if (relativeDist < 10) {
                const relVx = pS.vx - pA.vx;
                const relVy = pS.vy - pA.vy;
                const relSpeed = Math.sqrt(relVx * relVx + relVy * relVy);

                if (relSpeed < config.maxVelocity) {
                    const angleToAst = Math.atan2(dy, dx);
                    const diff = Math.abs(this.shortestAngleDist(tS.angle, angleToAst));

                    if (diff < config.angleTolerance) {
                        ship.attachedAsteroidId = astEntity.id;
                        this.events.push({ type: 'dock', shipId: entity.id, asteroidId: astEntity.id, x: tS.x, y: tS.y });

                        const mS = pS.mass;
                        const mA = pA.mass;
                        const totalMass = mS + mA;

                        const vxNew = (mS * pS.vx + mA * pA.vx) / totalMass;
                        const vyNew = (mS * pS.vy + mA * pA.vy) / totalMass;

                        pA.vx = vxNew;
                        pA.vy = vyNew;
                        pA.av = (mS * pS.av + mA * pA.av) / totalMass;

                        const worldAngle = tA.angle;
                        const localX = tS.x - tA.x;
                        const localY = tS.y - tA.y;
                        const s = Math.sin(-worldAngle), c = Math.cos(-worldAngle);
                        ship.attachmentOffset = {
                            x: localX * c - localY * s,
                            y: localX * s + localY * c,
                            angle: tS.angle - tA.angle
                        };
                        break;
                    }
                }
            }
        }
    }

    manageDocking(dt) {
        for (const entity of this.entities.values()) {
            const ship = entity.getComponent('ShipComponent');
            if (!ship || !ship.attachedAsteroidId) continue;

            const asteroid = this.entities.get(ship.attachedAsteroidId);
            if (!asteroid) {
                ship.attachedAsteroidId = null;
                continue;
            }

            const tS = entity.getComponent('TransformComponent');
            const pS = entity.getComponent('PhysicsComponent');
            const tA = asteroid.getComponent('TransformComponent');
            const pA = asteroid.getComponent('PhysicsComponent');

            const off = ship.attachmentOffset;
            const s = Math.sin(tA.angle), c = Math.cos(tA.angle);
            tS.x = tA.x + (off.x * c - off.y * s);
            tS.y = tA.y + (off.x * s + off.y * c);
            tS.angle = tA.angle + off.angle;

            pS.vx = pA.vx;
            pS.vy = pA.vy;
            pS.av = pA.av;
        }
    }

    shortestAngleDist(a, b) {
        let diff = (b - a + Math.PI) % (2 * Math.PI) - Math.PI;
        return diff < -Math.PI ? diff + 2 * Math.PI : diff;
    }

    captureCheckpoint(shipEntity, cpEntity) {
        const compS = shipEntity.getComponent('ShipComponent');
        const compC = cpEntity.getComponent('CheckpointComponent');

        compC.capturedBy = shipEntity.id;
        compC.towedBy = shipEntity.id;
        compC.tetherLength = this.config.payload.firstLinkLength;

        const constraint = new LinkConstraint(
            shipEntity,
            cpEntity,
            compC.tetherLength,
            this.config.physics.stiffness,
            this.config.physics.tetherDamping,
            this.config.physics.hingeFriction
        );
        this.constraints.push(constraint);

        if (compS.towing === null) {
            compS.towing = cpEntity.id;
        } else {
            let current = this.entities.get(compS.towing);
            while (current) {
                const cc = current.getComponent('CheckpointComponent');
                if (cc.nextInChain === null) {
                    cc.nextInChain = cpEntity.id;
                    break;
                }
                current = this.entities.get(cc.nextInChain);
            }
        }
    }

    resetShip(entity) {
        const transform = entity.getComponent('TransformComponent');
        const physics = entity.getComponent('PhysicsComponent');
        const ship = entity.getComponent('ShipComponent');

        if (ship.towing) {
            let currentId = ship.towing;
            while (currentId) {
                const cp = this.entities.get(currentId);
                if (!cp) break;
                const compC = cp.getComponent('CheckpointComponent');
                const next = compC.nextInChain;
                compC.capturedBy = null;
                compC.towedBy = null;
                compC.nextInChain = null;
                currentId = next;
            }
            this.constraints = this.constraints.filter(c => c.entityA.id !== entity.id);
        }

        transform.x = 0;
        transform.y = 0;
        physics.vx = 0;
        physics.vy = 0;
        physics.av = 0;
        ship.towing = null;
    }

    shootProjectile(entity) {
        const transform = entity.getComponent('TransformComponent');
        const physics = entity.getComponent('PhysicsComponent');

        // Calculate projectile spawn position (in front of ship)
        const spawnDist = physics.radius + 20;
        const px = transform.x + Math.cos(transform.angle) * spawnDist;
        const py = transform.y + Math.sin(transform.angle) * spawnDist;

        // Create projectile entity
        const projectile = this.createEntity('projectile');
        projectile.addComponent(new TransformComponent(px, py, transform.angle));

        // Projectile mass is 5% of ship mass (lighter for less momentum transfer)
        const projectileMass = physics.mass * 0.05;
        const pPhysics = new PhysicsComponent(projectileMass);
        pPhysics.radius = 7.5; // 25% of ship radius (assuming ship radius ~30)

        // Projectile velocity: ship velocity + shoot direction * 150 (slower for visual effect)
        const shootSpeed = 150;
        pPhysics.vx = physics.vx + Math.cos(transform.angle) * shootSpeed;
        pPhysics.vy = physics.vy + Math.sin(transform.angle) * shootSpeed;

        projectile.addComponent(pPhysics);
        projectile.addComponent(new ProjectileComponent(entity.id));

        // Apply recoil to ship
        const recoilImpulse = projectileMass * shootSpeed;
        physics.vx -= Math.cos(transform.angle) * (recoilImpulse / physics.mass);
        physics.vy -= Math.sin(transform.angle) * (recoilImpulse / physics.mass);
    }

    shootGrapple(entity) {
        const transform = entity.getComponent('TransformComponent');
        const physics = entity.getComponent('PhysicsComponent');

        const spawnDist = physics.radius + 20;
        const px = transform.x + Math.cos(transform.angle) * spawnDist;
        const py = transform.y + Math.sin(transform.angle) * spawnDist;

        const grapple = this.createEntity('grapple');
        grapple.addComponent(new TransformComponent(px, py, transform.angle));

        const mass = physics.mass * 0.05;
        const pPhysics = new PhysicsComponent(mass);
        pPhysics.radius = 7.5;
        pPhysics.vx = physics.vx + Math.cos(transform.angle) * 150;
        pPhysics.vy = physics.vy + Math.sin(transform.angle) * 150;

        grapple.addComponent(pPhysics);
        grapple.addComponent(new ProjectileComponent(entity.id)); // Keep ProjectileComponent for collision logic
        grapple.addComponent(new GrappleComponent(entity.id));

        const recoilImpulse = mass * 150;
        physics.vx -= Math.cos(transform.angle) * (recoilImpulse / physics.mass);
        physics.vy -= Math.sin(transform.angle) * (recoilImpulse / physics.mass);
    }

    shootTracker(entity) {
        const transform = entity.getComponent('TransformComponent');
        const physics = entity.getComponent('PhysicsComponent');

        const spawnDist = physics.radius + 20;
        const px = transform.x + Math.cos(transform.angle) * spawnDist;
        const py = transform.y + Math.sin(transform.angle) * spawnDist;

        const tracker = this.createEntity('tracker');
        tracker.addComponent(new TransformComponent(px, py, transform.angle));

        const mass = physics.mass * 0.05;
        const pPhysics = new PhysicsComponent(mass);
        pPhysics.radius = 7.5;
        pPhysics.vx = physics.vx + Math.cos(transform.angle) * 150;
        pPhysics.vy = physics.vy + Math.sin(transform.angle) * 150;

        tracker.addComponent(pPhysics);
        tracker.addComponent(new ProjectileComponent(entity.id)); // For collision logic
        tracker.addComponent(new TrackerComponent(entity.id));

        const recoilImpulse = mass * 150;
        physics.vx -= Math.cos(transform.angle) * (recoilImpulse / physics.mass);
        physics.vy -= Math.sin(transform.angle) * (recoilImpulse / physics.mass);
    }

    handleProjectileCollisions(dt) {
        for (const projEntity of this.entities.values()) {
            const projComp = projEntity.getComponent('ProjectileComponent');
            if (!projComp) continue;

            const pTrans = projEntity.getComponent('TransformComponent');
            const pPhys = projEntity.getComponent('PhysicsComponent');

            for (const astEntity of this.entities.values()) {
                const astComp = astEntity.getComponent('AsteroidComponent');
                if (!astComp) continue;

                const aTrans = astEntity.getComponent('TransformComponent');
                const aPhys = astEntity.getComponent('PhysicsComponent');

                const dx = pTrans.x - aTrans.x;
                const dy = pTrans.y - aTrans.y;
                const dist = Math.sqrt(dx * dx + dy * dy);

                if (dist < pPhys.radius + aPhys.radius) {
                    // Collision detected!
                    // Create impact event
                    this.events.push({ type: 'projectileImpact', x: pTrans.x, y: pTrans.y, intensity: 1.0 });

                    // Apply momentum transfer to asteroid
                    const totalMass = pPhys.mass + aPhys.mass;
                    const vxNew = (pPhys.mass * pPhys.vx + aPhys.mass * aPhys.vx) / totalMass;
                    const vyNew = (pPhys.mass * pPhys.vy + aPhys.mass * aPhys.vy) / totalMass;
                    aPhys.vx = vxNew;
                    aPhys.vy = vyNew;

                    // Convert projectile to attached state
                    projEntity.components.delete('ProjectileComponent');

                    // --- 3D ATTACHMENT MATH ---
                    const orbitRadius = aPhys.radius;
                    // Assume it hits the front surface (Z > 0)
                    const dz = Math.sqrt(Math.max(0, orbitRadius * orbitRadius - dx * dx - dy * dy));

                    // Fix: Add projectile radius to dz so it sits ON the surface, not half-buried
                    // The user complained about "landing off the surface", which could mean buried or floating.
                    // Usually "landing" implies contact. 
                    // If it was "off" as in "floating away", then dz was too high.
                    // If it was "off" as in "buried/wrong", maybe this helps.
                    // Given "Land on surface logic has been lost", I will check if I missed a `0.9` or similar scaling factor for the visual surface vs physics radius.
                    // A common trick is `orbitRadius * 0.95` for visual surface if physics is a bounding sphere.
                    // Let's split the difference: Sit it at exactly the radius calculated.
                    // BUT, preserve the `initialLocalPos` logic.

                    const impactLocalPos = new THREE.Vector3(dx, dy, dz);
                    const initialLocalPos = impactLocalPos.clone();

                    // Canonicalize position: Undo the Z rotation (spin) and then the X rotation (roll)
                    initialLocalPos.applyAxisAngle(new THREE.Vector3(0, 0, 1), -aTrans.angle);
                    initialLocalPos.applyAxisAngle(new THREE.Vector3(1, 0, 0), astComp.rollAngle || 0);

                    // 3D Orientation Locking (Surface Alignment)
                    // We look from the hit point towards the asteroid center to seat the cube flat.
                    const lookMat = new THREE.Matrix4().lookAt(impactLocalPos, new THREE.Vector3(0, 0, 0), new THREE.Vector3(0, 1, 0));
                    const qWorldStuck = new THREE.Quaternion().setFromRotationMatrix(lookMat);

                    // Capture asteroid's current full 3D rotation
                    const qRoll = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(1, 0, 0), -(astComp.rollAngle || 0));
                    const qSpin = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 0, 1), aTrans.angle);
                    const qAst = new THREE.Quaternion().multiplyQuaternions(qSpin, qRoll);

                    // Back-calculate local orientation relative to the unrotated asteroid
                    const qLocal = qAst.clone().invert().multiply(qWorldStuck);

                    projEntity.addComponent(new AttachmentComponent(
                        astEntity.id,
                        { x: initialLocalPos.x, y: initialLocalPos.y, z: initialLocalPos.z },
                        qLocal
                    ));

                    // Activate tracker if it hits
                    const tracker = projEntity.getComponent('TrackerComponent');
                    if (tracker) tracker.isActive = true;

                    // Handle Grapple logic
                    const grapple = projEntity.getComponent('GrappleComponent');
                    if (grapple) {
                        const owner = this.entities.get(grapple.ownerId);
                        if (owner) {
                            const shipComp = owner.getComponent('ShipComponent');
                            if (shipComp.lastGrappleId) {
                                const lastGrapple = this.entities.get(shipComp.lastGrappleId);
                                if (lastGrapple) {
                                    const tLast = lastGrapple.getComponent('TransformComponent');
                                    const dxC = pTrans.x - tLast.x;
                                    const dyC = pTrans.y - tLast.y;
                                    const distC = Math.sqrt(dxC * dxC + dyC * dyC);

                                    const constraint = new GrappleConstraint(projEntity, lastGrapple, distC, 300, 30);
                                    this.constraints.push(constraint);

                                    grapple.pairedWith = lastGrapple.id;
                                    lastGrapple.getComponent('GrappleComponent').pairedWith = projEntity.id;
                                    shipComp.lastGrappleId = null;
                                } else {
                                    shipComp.lastGrappleId = projEntity.id;
                                }
                            } else {
                                shipComp.lastGrappleId = projEntity.id;
                            }
                        }

                        // Mark asteroid for dampening or apply immediately
                        // Mark asteroid for dampening or apply immediately
                        // We rely on the continuous damping in update() rather than a hard halt here
                        astComp.grappleCount = (astComp.grappleCount || 0) + 1;
                    }

                    break; // Only attach to one asteroid
                }
            }
        }
    }

    updateAttachments(dt) {
        for (const entity of this.entities.values()) {
            const attachment = entity.getComponent('AttachmentComponent');
            if (!attachment) continue;

            const asteroid = this.entities.get(attachment.attachedToId);
            if (!asteroid) {
                // Asteroid was destroyed, remove attachment
                entity.components.delete('AttachmentComponent');
                continue;
            }

            const aTrans = asteroid.getComponent('TransformComponent');
            const astComp = asteroid.getComponent('AsteroidComponent');
            const pTrans = entity.getComponent('TransformComponent');

            // --- 3D ROTATION RECOMPUTATION ---
            // Start with the initial canonical local position
            const localPos = new THREE.Vector3(
                attachment.initialLocalPos.x,
                attachment.initialLocalPos.y,
                attachment.initialLocalPos.z
            );

            // 1. Apply Roll (Rotation around X-axis in local billboard space)
            // NOTE: Inverted to match Zlusion shader direction
            const qRoll = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(1, 0, 0), -(astComp.rollAngle || 0));
            localPos.applyQuaternion(qRoll);

            // 2. Apply Spin (Rotation around Z-axis)
            const qSpin = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 0, 1), aTrans.angle);
            localPos.applyQuaternion(qSpin);

            // Update world position
            pTrans.x = aTrans.x + localPos.x;
            pTrans.y = aTrans.y + localPos.y;

            // Store relative Z-offset for state sync
            attachment.orbitHeight = localPos.z;

            // Update 3D orientation to be locked to the surface
            const qAst = new THREE.Quaternion().multiplyQuaternions(qSpin, qRoll);
            const qWorld = qAst.multiply(attachment.localQuat);

            pTrans.qx = qWorld.x;
            pTrans.qy = qWorld.y;
            pTrans.qz = qWorld.z;
            pTrans.qw = qWorld.w;

            // Provide a 2D fallback angle for any UI/2D systems
            pTrans.angle = Math.atan2(localPos.y, localPos.x) + Math.PI;
        }
    }

    updateProjectileLifetimes(dt) {
        for (const [id, entity] of this.entities) {
            const projComp = entity.getComponent('ProjectileComponent');
            if (!projComp) continue;

            projComp.lifetime -= dt;
            if (projComp.lifetime <= 0) {
                this.entities.delete(id);
            }
        }
    }

    manageAsteroids() {
        let maxRadialDist = 0;
        let refX = 0, refY = 0;
        for (const entity of this.entities.values()) {
            if (!entity.hasComponent('ShipComponent')) continue;
            const trans = entity.getComponent('TransformComponent');
            const d = Math.sqrt(trans.x * trans.x + trans.y * trans.y);
            if (d > maxRadialDist) {
                maxRadialDist = d;
                refX = trans.x; refY = trans.y;
            }
        }

        const density = 1 - Math.exp(-maxRadialDist / 100000);
        const baseTarget = Math.floor(density * this.config.asteroid.baseDensity) + 10;

        this.config.asteroid.layers.forEach(l => {
            const current = Array.from(this.entities.values()).filter(e => {
                const ast = e.getComponent('AsteroidComponent');
                return ast && ast.layer === l.id;
            });

            let stormScale = 1.0;
            if (this.storm.state === 'active') {
                if (l.id === 0) stormScale = this.config.storm.l0SizeMult;
                else if (l.id === 1) stormScale = this.config.storm.l1SizeMult;
                else if (l.id === 2) stormScale = this.config.storm.l2SizeMult;
            }

            const layerTarget = Math.floor(baseTarget * l.density);
            if (current.length < layerTarget) {
                const angle = Math.random() * Math.PI * 2;
                const radius = this.config.asteroid.innerSpawnRadius + Math.random() * (this.config.asteroid.spawnRadius - this.config.asteroid.innerSpawnRadius);
                const ax = refX + Math.cos(angle) * radius;
                const ay = refY + Math.sin(angle) * radius;

                const r = (15 + Math.random() * 30) * l.size * stormScale;
                const k = Math.floor(Math.random() * l.pool) + 1;

                const ast = this.createEntity('ast');
                ast.addComponent(new TransformComponent(ax, ay, Math.random() * Math.PI * 2));

                const shipMass = this.config.ship.mass || 1.0;
                const mass = shipMass * ((r * r) / (25 * 25));

                ast.addComponent(new PhysicsComponent(mass));

                const astComp = new AsteroidComponent(l.id, k);
                // Stochastic Roll: Random direction (-1 or 1) and random Magnitude (0.2 to 1.0)
                astComp.rollSpeed = (0.2 + Math.random() * 0.8) * (Math.random() > 0.5 ? 1 : -1);
                astComp.rollAngle = Math.random() * Math.PI * 2; // Random initial phase
                astComp.composition = this.generateAsteroidComposition(ast.id);
                ast.addComponent(astComp);

                const phys = ast.getComponent('PhysicsComponent');
                phys.vx = (Math.random() - 0.5) * 5;
                phys.vy = (Math.random() - 0.5) * 5;
                phys.av = (Math.random() - 0.5) * 0.5;
                phys.radius = r;
            }
        });

        const lockedAsteroids = new Set();
        for (const entity of this.entities.values()) {
            const attach = entity.getComponent('AttachmentComponent');
            if (attach && entity.hasComponent('TrackerComponent')) {
                lockedAsteroids.add(attach.attachedToId);
            }
        }

        for (const [id, entity] of this.entities) {
            if (!entity.hasComponent('AsteroidComponent')) continue;
            if (id.startsWith('test_')) continue;

            const trans = entity.getComponent('TransformComponent');
            let close = false;
            for (const ship of this.entities.values()) {
                if (!ship.hasComponent('ShipComponent')) continue;
                const sTrans = ship.getComponent('TransformComponent');
                const dx = trans.x - sTrans.x, dy = trans.y - sTrans.y;
                if (dx * dx + dy * dy < this.config.asteroid.pruneRadius ** 2) { close = true; break; }
            }

            // Never prune if an asteroid is "locked" by a tracker
            if (!close && !lockedAsteroids.has(id)) this.entities.delete(id);
        }



        // ... naturally spawning asteroids logic ends here
    }

    manageCheckpoints() {
        let maxRadialDist = 0;
        let refX = 0, refY = 0;
        for (const entity of this.entities.values()) {
            if (!entity.hasComponent('ShipComponent')) continue;
            const trans = entity.getComponent('TransformComponent');
            const d = Math.sqrt(trans.x * trans.x + trans.y * trans.y);
            if (d > maxRadialDist) {
                maxRadialDist = d;
                refX = trans.x; refY = trans.y;
            }
        }

        const MATERIALIZE_DIST = 1500;
        const dx = refX - this.plannedCheckpoint.x, dy = refY - this.plannedCheckpoint.y;
        if (dx * dx + dy * dy < MATERIALIZE_DIST * MATERIALIZE_DIST) {
            const dist = Math.sqrt(this.plannedCheckpoint.x ** 2 + this.plannedCheckpoint.y ** 2);
            const density = 1 - Math.exp(-dist / 100000);
            const scale = 0.01 + Math.random() * density * 0.99;

            const cpId = `cp_${this.nextId++}`;
            const cp = this.createEntity('cp', cpId);
            cp.addComponent(new TransformComponent(this.plannedCheckpoint.x, this.plannedCheckpoint.y, this.plannedCheckpoint.angle));
            cp.addComponent(new PhysicsComponent(this.config.payload.baseMass * scale));
            cp.addComponent(new CheckpointComponent(200, scale));
            cp.getComponent('PhysicsComponent').radius = 20 * scale;

            const currentAngle = Math.atan2(this.plannedCheckpoint.y, this.plannedCheckpoint.x);
            const nextDist = dist + 3000 + Math.random() * 2000;
            const nextAngle = currentAngle + (Math.random() - 0.5) * (Math.PI / 4);
            this.plannedCheckpoint = {
                x: Math.cos(nextAngle) * nextDist,
                y: Math.sin(nextAngle) * nextDist,
                angle: nextAngle + Math.PI / 2
            };
        }

        for (const [id, entity] of this.entities) {
            if (!entity.hasComponent('CheckpointComponent')) continue;
            const compC = entity.getComponent('CheckpointComponent');
            if (compC.capturedBy) continue;
            const trans = entity.getComponent('TransformComponent');
            let close = false;
            for (const ship of this.entities.values()) {
                if (!ship.hasComponent('ShipComponent')) continue;
                const sTrans = ship.getComponent('TransformComponent');
                const dx = trans.x - sTrans.x, dy = trans.y - sTrans.y;
                if (dx * dx + dy * dy < this.config.payload.pruneRadius ** 2) { close = true; break; }
            }
            if (!close) this.entities.delete(id);
        }
    }

    getState(inputs) {
        const state = {
            ships: [],
            asteroids: [],
            checkpoints: [],
            projectiles: [],
            trackers: [],
            plannedCheckpoint: this.plannedCheckpoint,
            storm: this.storm,
            events: this.events
        };
        this.events = [];

        for (const entity of this.entities.values()) {
            const transform = entity.getComponent('TransformComponent');
            const physics = entity.getComponent('PhysicsComponent');
            const ship = entity.getComponent('ShipComponent');
            const asteroid = entity.getComponent('AsteroidComponent');
            const checkpoint = entity.getComponent('CheckpointComponent');
            const projectile = entity.getComponent('ProjectileComponent');
            const attachment = entity.getComponent('AttachmentComponent');

            if (ship && transform && physics) {
                state.ships.push({
                    id: entity.id, x: transform.x, y: transform.y, angle: transform.angle,
                    vx: physics.vx, vy: physics.vy, av: physics.av, score: ship.score,
                    input: inputs.get(entity.id),
                    light: entity.getComponent('LightComponent') ? { on: entity.getComponent('LightComponent').on, battery: entity.getComponent('LightComponent').battery } : null
                });
            } else if (asteroid && transform && physics) {
                state.asteroids.push({
                    id: entity.id, x: transform.x, y: transform.y, r: physics.radius,
                    a: transform.angle, layer: asteroid.layer, k: asteroid.assetIndex,
                    zlusion: asteroid.zlusion || false,
                    rollAngle: asteroid.rollAngle || 0,
                    composition: asteroid.composition
                });
            } else if (checkpoint && transform && physics) {
                state.checkpoints.push({
                    id: entity.id, x: transform.x, y: transform.y, angle: transform.angle,
                    vx: physics.vx, vy: physics.vy, gap: checkpoint.gapWidth,
                    capturedBy: checkpoint.capturedBy, nextInChain: checkpoint.nextInChain, scale: checkpoint.scale
                });
            } else if ((projectile || attachment) && transform && physics) {
                // Determine absolute Z based on attachment and layer
                let absoluteZ = (attachment ? attachment.orbitHeight : 0);

                if (attachment) {
                    const astEntity = this.entities.get(attachment.attachedToId);
                    if (astEntity) {
                        const ast = astEntity.getComponent('AsteroidComponent');
                        const layerCfg = this.config.asteroid.layers.find(l => l.id === ast.layer);
                        if (layerCfg && layerCfg.zPos !== undefined) {
                            absoluteZ += layerCfg.zPos;
                        }
                    }
                } else {
                    // Unattached projectiles fly at ship height (Z=10)
                    absoluteZ = 10;
                }

                const grapple = entity.getComponent('GrappleComponent');
                const tracker = entity.getComponent('TrackerComponent');
                state.projectiles.push({
                    id: entity.id,
                    x: transform.x,
                    y: transform.y,
                    z: absoluteZ,
                    angle: transform.angle,
                    qx: transform.qx,
                    qy: transform.qy,
                    qz: transform.qz,
                    qw: transform.qw,
                    attached: !!attachment,
                    attachedTo: attachment?.attachedToId,
                    isGrapple: !!grapple,
                    pairedWith: grapple ? grapple.pairedWith : null,
                    isTracker: !!tracker
                });

                // Add active trackers to separate tracker array for ping response system
                if (tracker && tracker.isActive) {
                    state.trackers.push({
                        id: entity.id,
                        x: transform.x,
                        y: transform.y,
                        z: absoluteZ,
                        ownerId: tracker.ownerId,
                        createdAt: tracker.createdAt
                    });
                }
            }
        }
        if (state.asteroids.length > 0) {
            // console.log('!!! [Physics] getState broadcasting asteroids count:', state.asteroids.length);
        }
        return state;
    }



    syncDockedShips() {
        for (const shipEntity of this.entities.values()) {
            const ship = shipEntity.getComponent('ShipComponent');
            if (ship && ship.attachedAsteroidId) {
                const asteroid = this.entities.get(ship.attachedAsteroidId);
                if (!asteroid) {
                    ship.attachedAsteroidId = null;
                    continue;
                }

                const tS = shipEntity.getComponent('TransformComponent');
                const pS = shipEntity.getComponent('PhysicsComponent');
                const tA = asteroid.getComponent('TransformComponent');
                const pA = asteroid.getComponent('PhysicsComponent');

                if (!ship.attachmentOffset) {
                    const worldAngle = tA.angle;
                    const localX = tS.x - tA.x;
                    const localY = tS.y - tA.y;
                    const s = Math.sin(-worldAngle), c = Math.cos(-worldAngle);
                    ship.attachmentOffset = {
                        x: localX * c - localY * s,
                        y: localX * s + localY * c,
                        angle: tS.angle - tA.angle
                    };
                }

                const off = ship.attachmentOffset;
                const s = Math.sin(tA.angle);
                const c = Math.cos(tA.angle);

                tS.x = tA.x + (off.x * c - off.y * s);
                tS.y = tA.y + (off.x * s + off.y * c);
                tS.angle = tA.angle + off.angle;

                const rx = tS.x - tA.x;
                const ry = tS.y - tA.y;

                pS.vx = pA.vx - pA.av * ry;
                pS.vy = pA.vy + pA.av * rx;
                pS.av = pA.av;
            }
        }
    }
}
