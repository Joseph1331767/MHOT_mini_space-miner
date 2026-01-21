# Cleanup Report: N_physics

This report outlines the recommended steps to clean up the existing codebase for improved maintainability, performance, and readability.

## 1. Code Duplication & Consolidation
- **Consolidate Drawing Logic**: Both `drawShip` and the checkpoint rendering block in `client.js` share massive amounts of code for aspect-ratio handling and sprite rotation. These should be moved into a shared `SpriteRenderer` utility.
- **Shared Constants**: `GLOBAL_CONFIG` in `physics.js` and constants like `STAR_W`, `STAR_H` in `client.js` should be unified in a `shared/constants.js` if possible, or at least standardized.
- **Particle Systems**: There are separate `particles` and `localParticles` arrays with slightly different update loops. These should be unified into a single class-based particle system that handles both world-space and screen-space particles.

## 2. Physics Engine Refinement
- **Vector Math Library**: The code currently does all vector math manually (e.g., `Math.sqrt(dx * dx + dy * dy)`). Using a small 2D vector library (like `gl-matrix` or a custom lightweight class) would significantly reduce boilerplate and math errors.
- **Sub-stepping Logic**: The sub-stepping in `physics.js` is good, but the "Cluster Physics" logic inside the loop is very dense. This should be extracted into a `ConstraintSolver` class or similar.
- **Collision Branching**: In `PhysicsWorld.update`, collisions are handled via nested loops. For a physics sim, separating "Integration", "Constraint Solving", and "Collision Detection" into distinct phases is cleaner.

## 3. Rendering Optimizations
- **Offscreen Canvases**: The starfield and background asteroids could be cached on an offscreen canvas to avoid recalculating their positions and filters every frame when the player isn't moving fast.
- **Canvas Context State**: There are many `ctx.save()` and `ctx.restore()` calls. While safe, minimizing these or grouping draw calls by "material" (e.g., all ships together, all asteroids together) can improve performance.
- **Filter Overuse**: Using `ctx.filter` (like `brightness(0.2)`) every frame is expensive on some browsers. Pre-tinting sprites or using a global composite operation is often faster.

## 4. State Management
- **Interpolation Logic**: The manual T-based interpolation in `loop()` is scattered. This should be encapsulated in an `Interpolator` utility that takes the previous and current server states.
- **Input System**: `input` is a global object modified by event listeners and read by `sendInput`. A more robust `InputManager` class would handle key buffering and pulse-logic cleaner.

## 5. File Structure
- **Break up `client.js`**: At nearly 1000 lines, `client.js` is becoming a "God Object". It should be split into:
    - `camera.js`: Viewing transforms and FPV logic.
    - `renderer.js`: Canvas drawing functions.
    - `connection.js`: WebSocket logic.
    - `stars.js`: Starfield generation and logic.
