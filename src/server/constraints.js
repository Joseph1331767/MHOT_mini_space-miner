import * as THREE from 'three';

export class LinkConstraint {
    constructor(entityA, entityB, length, stiffness, damping, hingeFriction) {
        this.entityA = entityA;
        this.entityB = entityB;
        this.length = length;
        this.stiffness = stiffness;
        this.damping = damping;
        this.hingeFriction = hingeFriction;
    }

    solve(subDt, config, entities) {
        const tA = this.entityA.getComponent('TransformComponent');
        const pA = this.entityA.getComponent('PhysicsComponent');
        const tB = this.entityB.getComponent('TransformComponent');
        const pB = this.entityB.getComponent('PhysicsComponent');

        if (!tA || !pA || !tB || !pB) return;

        let anchorAX = tA.x;
        let anchorAY = tA.y;

        if (this.entityA.hasComponent('ShipComponent')) {
            const offset = config.ship.rearAnchorOffset;
            anchorAX += Math.cos(tA.angle) * offset;
            anchorAY += Math.sin(tA.angle) * offset;
        }

        const dx = tB.x - anchorAX;
        const dy = tB.y - anchorAY;
        const dist = Math.sqrt(dx * dx + dy * dy);

        if (dist > 0.001 && dist > this.length) {
            const overlap = dist - this.length;
            const nx = dx / dist;
            const ny = dy / dist;

            const fx = nx * overlap * this.stiffness;
            const fy = ny * overlap * this.stiffness;

            const massA = pA.mass;
            // Phase 5: Minimum Hook Mass
            // Clamp massB to prevent instability with very light payloads
            const minMass = config.stabilization?.minHookMass || 0.5;
            const massB = Math.max(pB.mass, minMass);

            pA.vx += (fx * subDt) / massA;
            pA.vy += (fy * subDt) / massA;

            if (this.entityA.hasComponent('ShipComponent')) {
                const offset = config.ship.rearAnchorOffset;
                const rx = Math.cos(tA.angle) * offset;
                const ry = Math.sin(tA.angle) * offset;

                // Existing linear torque from constraint force
                const torque = rx * fy - ry * fx;
                const inertia = massA * 500;
                pA.av += (torque / inertia) * subDt;

                // Phase 6: Rotational Stabilization (Hinge Friction)
                // 1. Calculate the angular velocity of the tether itself (rope swing speed)
                // Use the relative velocity of the endpoints (calculated later as relVx/relVy, but we need it now)

                // Recalculate anchor velocity for this step
                const av_vx = pA.vx - pA.av * ry;
                const av_vy = pA.vy + pA.av * rx;

                const dvx = pB.vx - av_vx;
                const dvy = pB.vy - av_vy;

                // Cross product of R (dx, dy) and V_rel (dvx, dvy) divided by R^2 gives Omega
                const distSqr = dist * dist;
                const tetherOmega = (dx * dvy - dy * dvx) / distSqr;

                // 2. Relative angular velocity (Ship vs Tether)
                const relOmega = pA.av - tetherOmega;

                // 3. Apply Damping Torque
                // Proportional to Hinge Friction AND Tension (overlap)
                // We use 'overlap' as a proxy for tension magnitude to avoid huge numbers
                const tensionFactor = Math.max(0, overlap);
                const hfScale = config.stabilization?.hingeFrictionScale || 50.0;
                const dampingTorque = -relOmega * this.hingeFriction * tensionFactor * hfScale; // Scaler to tune effect

                pA.av += (dampingTorque / inertia) * subDt;

                // Phase 7: Rotational Braking Assist
                // Nerf physics when player tries to stop rotation while tether is taut
                const shipComp = this.entityA.getComponent('ShipComponent');
                if (shipComp && shipComp.lastInput) {
                    const input = shipComp.lastInput;
                    const av = pA.av;

                    // Detect if player is trying to brake (counter-steer against spin)
                    // limit threshold to avoid jitter at near-zero speeds
                    const isBraking = (av > 0.5 && input.rotRight) || (av < -0.5 && input.rotLeft);

                    if (isBraking && tensionFactor > 0.05) {
                        // Apply GLOBAL damping to the ship (which drags the system)
                        // Proportional to tension: Tighter line = more authority to dump momentum
                        const brakingPower = config.stabilization?.brakingPower || 800.0;
                        // Torque opposing current spin
                        const brakeTorque = -av * brakingPower;
                        pA.av += (brakeTorque / inertia) * subDt;
                    }

                    // Phase 8: Alignment Spring & Damping
                    // Simulate "Dual Anchor" stability: Apply restoring torque based on angle misalignment

                    // 1. Calculate Target Angle (Angle of the tether vector)
                    // dx, dy is vector from Anchor to B (Payload). 
                    const tetherAngle = Math.atan2(dy, dx);

                    // 2. Calculate Ship's Rear Angle
                    // Ship faces 'tA.angle'. Rear is 'tA.angle + PI'.
                    // We want Rear to align with Tether.
                    // normalize angle diff to -PI/2 to PI/2 range
                    let angleDiff = (tA.angle + Math.PI) - tetherAngle;
                    while (angleDiff > Math.PI) angleDiff -= Math.PI * 2;
                    while (angleDiff < -Math.PI) angleDiff += Math.PI * 2;

                    // 3. Apply Restoring Spring Torque
                    // Proportional to misalignment * tension
                    // "make it like a dampened spring where it really wants to align"
                    const springStiffness = config.stabilization?.alignmentSpringStiffness || 5000.0; // High stiffness for strong alignment
                    const springTorque = -angleDiff * springStiffness * tensionFactor;
                    pA.av += (springTorque / inertia) * subDt;

                    // 4. Extra Damping for the Spring (prevent bounce)
                    // We already added hinge friction (Phase 6), but this spring needs its own critical damping
                    // Damping based on relative angular velocity (which Phase 6 calculates as relOmega)
                    // Ideally, Damping ~= 2 * sqrt(Stiffness * Inertia) for critical damping
                    // But simpler to just add extra scaling to the existing relative damping

                    const springDampScale = config.stabilization?.alignmentSpringDamping || 200.0;
                    const springDamping = -relOmega * springDampScale * tensionFactor; // Extra damping for the spring mode
                    pA.av += (springDamping / inertia) * subDt;

                    // Phase 9: Anisotropic Drag (Side-Slip Damping)
                    // "Virtual Keel" for the payload (Entity B) to prevent thrashing
                    // 1. Determine Reference Axis from Ship (A)
                    let refDx, refDy;
                    const speedSqr = pA.vx * pA.vx + pA.vy * pA.vy;
                    if (speedSqr > 0.01) {
                        // High speed: Align with Velocity Vector (Frictionless coasting)
                        const speed = Math.sqrt(speedSqr);
                        refDx = pA.vx / speed;
                        refDy = pA.vy / speed;
                    } else {
                        // Low speed: Align with Facing Vector (Drift stability)
                        refDx = Math.cos(tA.angle);
                        refDy = Math.sin(tA.angle);
                    }

                    // 2. Decompose Payload Velocity (pB) relative to Reference Axis
                    // We only care about dampening the payload's motion relative to the ship's motion frame
                    // But global damping is simpler and safer for stability: 
                    // Dampen payload's GLOBAL velocity components causing side-slip

                    const dotParallel = pB.vx * refDx + pB.vy * refDy;
                    const paraVx = refDx * dotParallel;
                    const paraVy = refDy * dotParallel;

                    const perpVx = pB.vx - paraVx;
                    const perpVy = pB.vy - paraVy;

                    // 3. Apply Damping ONLY to Perpendicular Component
                    // This kills "thrashing" but allows infinite forward coasting
                    const slipDamping = config.stabilization?.sideSlipDamping || 2.0;
                    const sideSlipDamping = slipDamping * tensionFactor; // Strong damping when taut

                    pB.vx -= perpVx * sideSlipDamping * subDt;
                    pB.vy -= perpVy * sideSlipDamping * subDt;
                }
            }

            pB.vx -= (fx * subDt) / massB;
            pB.vy -= (fy * subDt) / massB;

            const lvxA = pA.vx + (this.entityA.hasComponent('ShipComponent') ? (-pA.av * Math.sin(tA.angle) * config.ship.rearAnchorOffset) : 0);
            const lvyA = pA.vy + (this.entityA.hasComponent('ShipComponent') ? (pA.av * Math.cos(tA.angle) * config.ship.rearAnchorOffset) : 0);

            const relVx = pB.vx - lvxA;
            const relVy = pB.vy - lvyA;

            let damping = this.damping;
            const stretchRatio = overlap / this.length;

            // Phase 5: Emergency Damping
            // If excessive stretch is detected, apply massive damping to relative velocity
            // This stops "explosions" without killing global momentum
            if (stretchRatio > 0.5) {
                const emergencyFactor = config.stabilization?.emergencyDampFactor || 5.0;
                damping *= emergencyFactor; // 5x damping in emergency
            } else if (stretchRatio > 0.1) {
                damping += (stretchRatio - 0.1) * 200;
            }

            const dot = relVx * nx + relVy * ny;
            let dfx = nx * dot * damping;
            let dfy = ny * dot * damping;

            // Phase 5: Full Vector Damping in Emergency
            // If in emergency mode (high stretch), dampen tangential motion too
            if (stretchRatio > 0.5) {
                // Apply damping to the full relative velocity vector, not just the normal component
                // This stops the "swinging" explosion
                const emergencyFactor = config.stabilization?.emergencyDampFactor || 5.0;
                dfx = relVx * (this.damping * emergencyFactor);
                dfy = relVy * (this.damping * emergencyFactor);
            }

            pA.vx += dfx * subDt / massA;
            pA.vy += dfy * subDt / massA;
            pB.vx -= dfx * subDt / massB;
            pB.vy -= dfy * subDt / massB;

            if (stretchRatio > 0.5) {
                const pullBack = (overlap - this.length * 0.5) * 0.5;
                const ratio = massB / (massA + massB);
                tA.x += nx * pullBack * (1 - ratio);
                tA.y += ny * pullBack * (1 - ratio);
                tB.x -= nx * pullBack * ratio;
                tB.y -= ny * pullBack * ratio;
            }
        }
    }
}

export class GrappleConstraint {
    constructor(entityA, entityB, length, stiffness, damping) {
        this.entityA = entityA;
        this.entityB = entityB;
        this.length = length;
        this.stiffness = stiffness;
        this.damping = damping;
        this.isWinching = false;
        this.minWinchLength = 5;
        this.winchSpeed = 100; // units per second
    }

    solve(subDt, config, entities) {
        let entA = this.entityA;
        let tA = entA.getComponent('TransformComponent');
        let entB = this.entityB;
        let tB = entB.getComponent('TransformComponent');

        if (!tA || !tB) return;

        if (this.isWinching && this.length > this.minWinchLength) {
            this.length = Math.max(this.minWinchLength, this.length - this.winchSpeed * subDt);
        }

        const dx = tB.x - tA.x;
        const dy = tB.y - tA.y;
        const dist = Math.sqrt(dx * dx + dy * dy);

        if (dist > 0.001 && dist > this.length) {
            const overlap = dist - this.length;
            const nx = dx / dist;
            const ny = dy / dist;

            const fx = nx * overlap * this.stiffness;
            const fy = ny * overlap * this.stiffness;

            const applyForce = (entity, forceX, forceY, worldPoint) => {
                const physics = entity.getComponent('PhysicsComponent');
                const transform = entity.getComponent('TransformComponent');
                const attachment = entity.getComponent('AttachmentComponent');

                if (attachment) {
                    const parent = entities.get(attachment.attachedToId);
                    if (parent) {
                        const pPhys = parent.getComponent('PhysicsComponent');
                        const pTrans = parent.getComponent('TransformComponent');
                        if (pPhys && pTrans) {
                            // Linear motion
                            pPhys.vx += (forceX * subDt) / pPhys.mass;
                            pPhys.vy += (forceY * subDt) / pPhys.mass;

                            // Torque: Cross product of (WorldPoint - ParentCOM) and Force
                            const rx = worldPoint.x - pTrans.x;
                            const ry = worldPoint.y - pTrans.y;
                            const torque = rx * forceY - ry * forceX;

                            // Estimate inertia (solid disk: 1/2 * M * R^2)
                            const inertia = 0.5 * pPhys.mass * (pPhys.radius * pPhys.radius);
                            pPhys.av += (torque / inertia) * subDt;
                            return;
                        }
                    }
                }

                if (physics) {
                    physics.vx += (forceX * subDt) / physics.mass;
                    physics.vy += (forceY * subDt) / physics.mass;
                }
            };

            applyForce(entA, fx, fy, tA);
            applyForce(entB, -fx, -fy, tB);

            // Damping (based on relative world velocity of the grapple points)
            const getPointVel = (ent, trans) => {
                const attachment = ent.getComponent('AttachmentComponent');
                if (attachment) {
                    const parent = entities.get(attachment.attachedToId);
                    const pPhys = parent.getComponent('PhysicsComponent');
                    const pTrans = parent.getComponent('TransformComponent');
                    if (pPhys && pTrans) {
                        const rx = trans.x - pTrans.x;
                        const ry = trans.y - pTrans.y;
                        return {
                            vx: pPhys.vx - pPhys.av * ry,
                            vy: pPhys.vy + pPhys.av * rx
                        };
                    }
                }
                const phys = ent.getComponent('PhysicsComponent');
                return { vx: phys?.vx || 0, vy: phys?.vy || 0 };
            };

            const velA = getPointVel(entA, tA);
            const velB = getPointVel(entB, tB);

            const relVx = velB.vx - velA.vx;
            const relVy = velB.vy - velA.vy;
            const dot = relVx * nx + relVy * ny;
            const dfx = nx * dot * this.damping;
            const dfy = ny * dot * this.damping;

            applyForce(entA, dfx, dfy, tA);
            applyForce(entB, -dfx, -dfy, tB);
        }
    }
}
