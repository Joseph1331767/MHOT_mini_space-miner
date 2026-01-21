# Cleanup Report v2.0 - Analysis Results

This report outlines the findings from a full codebase scan focusing on memory leaks, unused code, and incomplete tasks within the `N_physics` project.

## 1. Memory Leak Analysis (CRITICAL)

The following patterns have been identified as high-risk for long-term memory accumulation, specifically in the rendering layer.

### A. Three.js Resource Leak (High Risk)
- **Location**: `src/client/renderer.js`
- **Issue**: The `syncEntities` method removes meshes from the scene but fails to call `.dispose()` on their associated geometries and materials.
- **Details**: Every time an asteroid or ship is spawned, a new `MeshStandardMaterial` is instantiated. In an endless runner where thousands of asteroids are spawned and pruned, these materials stay in GPU memory indefinitely.
- **Recommendation**: Implement a cleanup routine that calls `mesh.geometry.dispose()` and `mesh.material.dispose()` when an entity is removed from `this.entities`.

### B. Zombie Event Listeners
- **Location**: `src/client/renderer.js`, `src/client/input.js`, `src/client/devPanel.js`
- **Issue**: Event listeners are added to the `window` or `document` in constructors but are never removed.
- **Details**: While these are currently "singletons," if the game ever restarts by re-instantiating the `GameClient`, listeners will stack, leading to multiple recalls and performance degradation.
- **Recommendation**: Implement a `destroy()` or `cleanup()` method in each manager to call `removeEventListener`.

### C. Uncleared Intervals
- **Location**: `src/client/main.js` (`initConnection` method)
- **Issue**: `setInterval(() => this.sendInput(), 1000 / 60)` is called without being assigned to a variable or cleared.
- **Details**: This interval will persist even if the connection is closed or the client is reset.
- **Recommendation**: Store the interval ID and clear it on connection close.

---

## 2. Unused Code & Redundancies

Overall the codebase is lean, but several areas contain "dead" logic or markers from previous iterations.

### A. Feature "Purge" Markers
- **Location**: `src/client/renderer.js`, `src/client/render_helper.js`
- **Findings**: Multiple comments refer to `Ion Rim Logic Purged` or `shader injection removed`. These serve as useful breadcrumbs but the associated variables/uniforms in the shaders should be audited to ensure no no-op code is still executing.

### B. Static Configuration Overhang
- **Location**: `src/shared/entities.json`
- **Findings**: 
    - `ship.imbalanceMultiplier`: Set to 0 and used in physics logic, effectively a no-op.
    - `physics.hingeFriction`: Configuration exists but the `LinkConstraint` system's usage of it is minimal in current gameplay.

---

## 3. Incomplete Task Audit

Several decentralized task files exist with varying degrees of completion.

### A. `overhull_01/blockers_checklist.md` (LAGGING)
- **Status**: Majority of items from Phase 1, 2, and 3 are UNCHECKED.
- **Key Missing Checkpoints**:
    - Replacement of all manual math with Three.js Vector calls.
    - Risk assessment for Client-Side Prediction and Multiplayer Scaling.

### B. `dust_update/task.md` (PARTIAL)
- **Status**: The Stochastic Dust System is implemented and functional, but the checklist still marks "Asset Creation" and "Planning" as incomplete.

### C. Source Code TODOs
- **Status**: **CLEAN**. No `TODO` or `FIXME` comments were found in the `src` directory, indicating that inline technical debt is being addressed or simply not documented in that format.

---

## 4. Summary & Next Steps

> [!IMPORTANT]
> The primary focus should be the **Three.js resource disposal** in the renderer. This is the most likely cause of performance degradation over long play sessions.

**Immediate Recommendations**:
1.  **Refactor `GameRenderer`** to handle resource disposal for all removed entities.
2.  **Synchronize Task Files**: Mark completed items in `overhull_01` and `dust_update` to provide an accurate picture of current progress.
3.  **Encapsulation**: Wrap event listeners in a lifecycle management system to prevent zombie listeners if the client reloads.

*Report generated on 2026-01-06 17:50.*
