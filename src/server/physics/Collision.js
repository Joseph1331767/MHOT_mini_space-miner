
export function handleCollisions(entities, events) {
    const asteroids = Array.from(entities.values()).filter(e => e.hasComponent('AsteroidComponent'));
    const ships = Array.from(entities.values()).filter(e => e.hasComponent('ShipComponent'));

    // Ship vs Asteroid
    for (const shipEntity of ships) {
        const sTrans = shipEntity.getComponent('TransformComponent');
        const sPhys = shipEntity.getComponent('PhysicsComponent');
        const sComp = shipEntity.getComponent('ShipComponent');

        if (sComp.attachedAsteroidId) continue;

        for (const astEntity of asteroids) {
            const aComp = astEntity.getComponent('AsteroidComponent');
            if (aComp.layer !== 1) continue;

            const aTrans = astEntity.getComponent('TransformComponent');
            const aPhys = astEntity.getComponent('PhysicsComponent');

            const dx = sTrans.x - aTrans.x;
            const dy = sTrans.y - aTrans.y;
            const dist = Math.sqrt(dx * dx + dy * dy);
            const minDist = sPhys.radius + aPhys.radius;

            if (dist < minDist) {
                const rvx = sPhys.vx - aPhys.vx;
                const rvy = sPhys.vy - aPhys.vy;
                const relSpeed = Math.sqrt(rvx * rvx + rvy * rvy);

                const FATAL_SPEED = 300;

                if (relSpeed > FATAL_SPEED) {
                    events.push({ type: 'collision', x: sTrans.x, y: sTrans.y, intensity: 1.0 });
                    // TODO: Need a better way to reset ship than calling world method directly if possible
                    // For now, return a signal or pass a callback? 
                    // Or just expose resetShip as a static helper or modify component state to 'dead'
                    // Keeping simple: WE NEED TO HANDLE RESET EXTERNALLY or pass the world context.
                    // For modularity, let's return 'events' that the World processes.
                    sComp.needsReset = true;
                } else {
                    const bumpIntensity = Math.min(1.0, relSpeed / FATAL_SPEED);
                    if (relSpeed > 5) {
                        events.push({ type: 'bump', x: sTrans.x, y: sTrans.y, intensity: bumpIntensity });
                    }
                    const nx = dx / dist;
                    const ny = dy / dist;
                    const pen = minDist - dist;

                    const totalMass = sPhys.mass + aPhys.mass;
                    const sRatio = aPhys.mass / totalMass;
                    const aRatio = sPhys.mass / totalMass;

                    sTrans.x += nx * pen * sRatio;
                    sTrans.y += ny * pen * sRatio;
                    aTrans.x -= nx * pen * aRatio;
                    aTrans.y -= ny * pen * aRatio;

                    const vn = rvx * nx + rvy * ny;
                    if (vn < 0) {
                        const restitution = 0.4;
                        const j = -(1 + restitution) * vn;
                        sPhys.vx += nx * j * sRatio;
                        sPhys.vy += ny * j * sRatio;
                        aPhys.vx -= nx * j * aRatio;
                        aPhys.vy -= ny * j * aRatio;
                    }
                }
            }
        }
    }

    // Asteroid vs Asteroid
    for (let i = 0; i < asteroids.length; i++) {
        for (let j = i + 1; j < asteroids.length; j++) {
            const a1 = asteroids[i];
            const a2 = asteroids[j];

            const ac1 = a1.getComponent('AsteroidComponent');
            const ac2 = a2.getComponent('AsteroidComponent');
            if (ac1.layer !== ac2.layer) continue;

            const t1 = a1.getComponent('TransformComponent');
            const t2 = a2.getComponent('TransformComponent');
            const p1 = a1.getComponent('PhysicsComponent');
            const p2 = a2.getComponent('PhysicsComponent');

            const dx = t1.x - t2.x;
            const dy = t1.y - t2.y;
            const distSq = dx * dx + dy * dy;
            const radSum = p1.radius + p2.radius;

            if (distSq < radSum * radSum) {
                const dist = Math.sqrt(distSq);
                const pen = radSum - dist;
                const nx = dx / dist;
                const ny = dy / dist;

                const totalMass = p1.mass + p2.mass;
                const r1 = p2.mass / totalMass;
                const r2 = p1.mass / totalMass;

                t1.x += nx * pen * r1;
                t1.y += ny * pen * r1;
                t2.x -= nx * pen * r2;
                t2.y -= ny * pen * r2;

                const rvx = p1.vx - p2.vx;
                const rvy = p1.vy - p2.vy;
                const vn = rvx * nx + rvy * ny;

                if (vn < 0) {
                    const restitution = 0.5;
                    const j = -(1 + restitution) * vn;
                    p1.vx += nx * j * r1;
                    p1.vy += ny * j * r1;
                    p2.vx -= nx * j * r2;
                    p2.vy -= ny * j * r2;
                }
            }
        }
    }
}
