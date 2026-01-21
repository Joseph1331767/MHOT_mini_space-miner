
export class LinkConstraint {
    constructor(entityA, entityB, length, stiffness, damping) {
        this.entityA = entityA;
        this.entityB = entityB;
        this.length = length;
        this.stiffness = stiffness || 100;
        this.damping = damping; // Not directly used in positional solve, but maybe for velocity damping if added

        // XPBD
        this.compliance = 0.0;
        if (this.stiffness < 100000) {
            this.compliance = 1.0 / this.stiffness;
        }
        this.lambda = 0.0;
    }

    update(dt) {
        this.lambda = 0.0;
    }

    solve(dt, config, entities) {
        const tA = this.entityA.getComponent('TransformComponent');
        const pA = this.entityA.getComponent('PhysicsComponent');
        const tB = this.entityB.getComponent('TransformComponent');
        const pB = this.entityB.getComponent('PhysicsComponent');

        if (!tA || !pA || !tB || !pB) return;

        const dx = tA.x - tB.x;
        const dy = tA.y - tB.y;
        const dist = Math.sqrt(dx * dx + dy * dy);

        if (dist === 0) return;

        // Equality Constraint (Rope/Chain usually doesn't push back? LinkConstraint was for towing... likely Rope behavior)
        // Original checked: if (dist > length)
        if (dist < this.length) {
            this.lambda = 0;
            return;
        }

        const C = dist - this.length;
        const nx = dx / dist;
        const ny = dy / dist;

        const w1 = 1.0 / pA.mass;
        const w2 = 1.0 / pB.mass;
        const w = w1 + w2;
        if (w === 0) return;

        const alpha = this.compliance / (dt * dt);
        const deltaLambda = (-C - alpha * this.lambda) / (w + alpha);
        this.lambda += deltaLambda;

        const px = deltaLambda * nx;
        const py = deltaLambda * ny;

        tA.x += px * w1;
        tA.y += py * w1;
        tB.x -= px * w2;
        tB.y -= py * w2;
    }
}
