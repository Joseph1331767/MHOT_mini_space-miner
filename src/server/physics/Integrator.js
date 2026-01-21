
export class Integrator {
    constructor(config) {
        this.config = config;
    }

    integrate(entities, dt) {
        // Semi-implicit Euler / XPBD Prediction Step
        // x_pred = x + v * dt

        for (const entity of entities.values()) {
            const transform = entity.getComponent('TransformComponent');
            const physics = entity.getComponent('PhysicsComponent');
            const asteroid = entity.getComponent('AsteroidComponent');

            if (!transform || !physics) continue;

            // Save previous position for XPBD velocity update
            physics.prevX = transform.x;
            physics.prevY = transform.y;
            physics.prevAngle = transform.angle;

            // Apply External Forces (Gravity, Input, etc) -> Velocity
            // (Input was applied in World.js before this step)

            // Drag
            if (this.config.physics.drag < 1.0) {
                const dragFactor = Math.pow(this.config.physics.drag, dt * 60);
                physics.vx *= dragFactor;
                physics.vy *= dragFactor;
            }
            if (this.config.physics.angularDrag < 1.0) {
                physics.av *= Math.pow(this.config.physics.angularDrag, dt * 60);
            }

            // Asteroid Damping (Very subtle, allows momentum transfer)
            if (asteroid && asteroid.grappleCount > 0) {
                const damp = Math.pow(0.993, dt * 60);
                asteroid.rollSpeed *= damp;
                physics.av *= damp;
            }

            // Integrate Position
            transform.x += physics.vx * dt;
            transform.y += physics.vy * dt;
            transform.angle += physics.av * dt;

            // Handle implicit roll for asteroids
            if (asteroid) {
                asteroid.rollAngle += (asteroid.rollSpeed || 0) * dt;
            }
        }
    }

    updateVelocities(entities, dt) {
        // w/ XPBD: v = (x - prevX) / dt
        const invDt = 1.0 / dt;

        for (const entity of entities.values()) {
            const transform = entity.getComponent('TransformComponent');
            const physics = entity.getComponent('PhysicsComponent');

            if (!transform || !physics) continue;

            // XPBD Velocity Update
            // This captures the changes made by the Constraint Solver
            physics.vx = (transform.x - physics.prevX) * invDt;
            physics.vy = (transform.y - physics.prevY) * invDt;

            // Angular velocity update 
            let dAngle = transform.angle - physics.prevAngle;
            // Wrap angle diff
            while (dAngle > Math.PI) dAngle -= Math.PI * 2;
            while (dAngle < -Math.PI) dAngle += Math.PI * 2;

            physics.av = dAngle * invDt;
        }
    }
}
