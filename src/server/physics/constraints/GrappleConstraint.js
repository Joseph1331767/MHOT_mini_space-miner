
import { GrappleComponent } from '../../ecs.js';

export class GrappleConstraint {
    constructor(entityA, entityB, length, stiffness) {
        this.entityA = entityA;
        this.entityB = entityB;
        this.length = length; // Rest length
        this.stiffness = stiffness; // Used to derive compliance
        // XPBD Compliance mapping: Compliance = 1 / Stiffness
        this.compliance = 0.0;
        if (stiffness < 100000) {
            this.compliance = 1.0 / Math.max(0.1, stiffness);
        }

        this.lambda = 0.0; // Accumulated constraint multiplier for XPBD

        this.isWinching = false;
        this.minWinchLength = 5; // Restored to allow pinning
        this.winchSpeed = 150; // Stable winch speed
    }

    update(dt) {
        // Reset lambda at the start of each frame
        this.lambda = 0.0;

        // Winch Logic
        if (this.isWinching && this.length > this.minWinchLength) {
            this.length = Math.max(this.minWinchLength, this.length - this.winchSpeed * dt);
        }
    }

    solve(dt, config, entities) {
        const tA = this.entityA.getComponent('TransformComponent');
        const pA = this.entityA.getComponent('PhysicsComponent');
        const tB = this.entityB.getComponent('TransformComponent');
        const pB = this.entityB.getComponent('PhysicsComponent');

        if (!tA || !pA || !tB || !pB) return;

        // Parent Body Resolution
        let bodyA = { t: tA, p: pA, w: 1.0 / pA.mass, isParent: false, attach: null };
        let bodyB = { t: tB, p: pB, w: 1.0 / pB.mass, isParent: false, attach: null };

        const attachA = this.entityA.getComponent('AttachmentComponent');
        if (attachA && entities) {
            const parentA = entities.get(attachA.attachedToId);
            if (parentA) {
                bodyA.t = parentA.getComponent('TransformComponent');
                bodyA.p = parentA.getComponent('PhysicsComponent');
                bodyA.w = 1.0 / bodyA.p.mass;
                bodyA.isParent = true;
                bodyA.attach = attachA;
            }
        }

        const attachB = this.entityB.getComponent('AttachmentComponent');
        if (attachB && entities) {
            const parentB = entities.get(attachB.attachedToId);
            if (parentB) {
                bodyB.t = parentB.getComponent('TransformComponent');
                bodyB.p = parentB.getComponent('PhysicsComponent');
                bodyB.w = 1.0 / bodyB.p.mass;
                bodyB.isParent = true;
                bodyB.attach = attachB;
            }
        }

        // --- SOLVE POSITION (XPBD) ---
        // Distance between ANCHORS (The Grapple entities themselves), not Parent Centers
        const tAOriginal = this.entityA.getComponent('TransformComponent');
        const tBOriginal = this.entityB.getComponent('TransformComponent');
        if (!tAOriginal || !tBOriginal) return;

        const dx = tAOriginal.x - tBOriginal.x;
        const dy = tAOriginal.y - tBOriginal.y;
        const dist = Math.sqrt(dx * dx + dy * dy);

        // Inequality Constraint: Slack allowed
        if (dist < this.length) {
            return;
        }

        if (dist < 0.0001) return;

        const nx = dx / dist;
        const ny = dy / dist;
        const C = dist - this.length;

        // Total generalized mass (we treat Grapples as part of the parent body's mass)
        const w = (bodyA.w + bodyB.w);
        if (w === 0) return;

        const alpha = this.compliance / (dt * dt);
        const deltaLambda = (-C - alpha * this.lambda) / (w + alpha);
        this.lambda += deltaLambda;

        const px = deltaLambda * nx;
        const py = deltaLambda * ny;

        // 1. Move Parent Body A
        bodyA.t.x += px * bodyA.w;
        bodyA.t.y += py * bodyA.w;

        // 2. Move Parent Body B
        bodyB.t.x -= px * bodyB.w;
        bodyB.t.y -= py * bodyB.w;

        // 2.5 Damping (Resist relative velocity along the cable)
        // This transfers momentum between the two bodies smoothly
        const damping = 0.5; // Hand-tuned damping factor
        const rvx = (bodyA.p.vx - bodyB.p.vx);
        const rvy = (bodyA.p.vy - bodyB.p.vy);
        const relVel = rvx * nx + rvy * ny;

        if (Math.abs(relVel) > 0.01) {
            const dampImpulse = relVel * damping;
            bodyA.p.vx -= nx * dampImpulse * bodyA.w;
            bodyA.p.vy -= ny * dampImpulse * bodyA.w;
            bodyB.p.vx += nx * dampImpulse * bodyB.w;
            bodyB.p.vy += ny * dampImpulse * bodyB.w;
        }

        // 3. Stable Angular Correction (XPBD Rigid Body Approximation)
        // We apply a rotation change such that the anchor point moves toward the target
        const applyTorque = (body, anchorT, localDeltaX, localDeltaY) => {
            if (!body.isParent) return;

            // Vector from center of mass to anchor point in world space
            const rx = anchorT.x - body.t.x;
            const ry = anchorT.y - body.t.y;

            // 2D Pseudo-cross product for torque component in correction
            // Torque factor = r x deltaP
            const torque = rx * localDeltaY - ry * localDeltaX;

            // Improved Moment of Inertia approximation for Asteroid/Player
            // I = 0.5 * m * r^2. We use body.p.radius if available, else estimate.
            const radius = body.p.radius || 30;
            const I = 0.5 * body.p.mass * (radius * radius);
            const w_angular = 1.0 / Math.max(0.01, I);

            // Apply angular correction
            // Stabilization: Use a small fraction or damp to prevent oscillation if substeps are low
            const dampingFactor = 0.8;
            body.t.angle += torque * w_angular * dampingFactor;
        };

        applyTorque(bodyA, tAOriginal, px * bodyA.w, py * bodyA.w);
        applyTorque(bodyB, tBOriginal, -px * bodyB.w, -py * bodyB.w);
    }
}
