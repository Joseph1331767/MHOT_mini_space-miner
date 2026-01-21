
export class Solver {
    constructor() {
    }

    solve(entities, constraints, dt, subSteps) {
        // XPBD Solver Loop
        // We run this multiple times per frame (subSteps) handled by the World loop
        // But if this `solve` is called ONCE per substep (which is typical), 
        // then we just iterate the constraints here.

        // In this architecture, World.js handles the sub-stepping loop of (Integrate -> Solve -> UpdateVel).
        // So here we just iterate the constraints.

        for (const constraint of constraints) {
            constraint.solve(dt, this.config, entities);
        }
    }
}
