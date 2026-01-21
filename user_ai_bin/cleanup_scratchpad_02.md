# Cleanup Scratchpad - Investigation Results (Final)

## TODO / Incomplete Tasks
- **Checklists**:
    - `overhull_01/blockers_checklist.md`: Many items in Phase 1, 2, and 3 are marked `[ ]`. Risks like Client-Side Prediction and Multiplayer Scaling are not checked.
    - `dust_update/task.md`: Appears partially complete but not fully marked. (Stochastic system is in, but checklist says "Asset Creation" and "Planning" are still `[ ]` or `[/]`).
- **Code Comments**:
    - No `TODO` or `FIXME` found in `src`.

## Unused Code
- **Renderer.js**:
    - "Ion Rim Logic Purged" comments found in several places.
    - `shortestAngleDist` export exists in `render_helper.js` and is used, but other older math helpers might be redundant.
- **Entities.json**:
    - `ship.imbalanceMultiplier` (value 0) - used in physics calculation but currently has no effect.
    - `ship.precisionMultiplier` (value 0.05) - used for `input.ctrl` precision torque.

## Memory Leak Concerns
- **THREE.js Resource Management**: 
    - `GameRenderer.syncEntities`: Meshes are removed but their materials and geometries are NOT `.dispose()`'d. Over time, as asteroids are spawned and pruned, materials will accumulate in GPU memory.
    - `createMesh`: Dynamically creates `MeshStandardMaterial` for every new ship or asteroid without a disposal strategy.
- **Event Listeners**:
    - `GameRenderer` adds `window` resize and keydown listeners in the constructor but has no `destroy` method to remove them.
    - `InputManager` adds `window` mouse/key listeners.
    - `DevPanel` adds listeners.
- **Intervals and Timers**:
    - `GameClient.initConnection`: Starts a `setInterval` for `sendInput` (60fps) that is never cleared.
    - `PhysicsWorld`: `setInterval(tick, 1000/60)` is started in `server.js`.
- **WebSocket Handle**:
    - Connections in `server.js` are cleaned up on `close`, which is good.
