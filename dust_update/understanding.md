# Understanding: Stochastic Space Dust Update

The goal is to create a highly atmospheric, "glittering" space dust effect that feels natural, non-repeating (stochastic), and integrates with the ship's lighting.

## Core Requirements

-   **Visual Style**:
    -   Very tiny triangles (1% - 5% of ship size).
    -   Pitch black meshes with high reflectivity and dispersion.
    -   Foreground particles have reflectivity primarily at the edges.
    -   16x16 texture used for PBR layers.
-   **Behavior**:
    -   **Stochastic**: Random, no noticeable rhythm.
    -   **Spin**: 3D 2-axis random spin to catch light and "flicker".
    -   **Velocity**: Stochastic drift, biased toward slow but with a wide range.
-   **Spatial Distribution**:
    -   5 depth layers around the player.
    -   Density controlled by a global XY density map (mathematical, not sampled).
    -   Density based on three 2D orthogonal projections.
-   **Spawning**:
    -   Spawned in a ring/shell starting just outside the reach of the ship's lights.
    -   Spawn radius scalar controllable via a Dev Panel slider.

## Technical Approach

### 1. Rendering Architecture
-   **InstancedMesh**: To handle "dense" amounts of triangles with 3D rotations and different scales (depth layers) efficiently in Three.js.
-   **Custom Shader (PBR-Lite)**: A optimized shader to handle:
    -   Directional reflectivity based on ship lights.
    -   Per-particle random rotation in the vertex shader.
    -   Edge-only reflectivity for foreground layers.
    -   Dispersion/glitter effect.

### 2. Density Math
Instead of a big 2D array, we'll use a procedural function:
`Density(x, y) = fSync(orthoProj1(x,y), orthoProj2(x,y), orthoProj3(x,y))`
This ensures deterministic but complex-looking variation across the universe without memory overhead.

### 3. Integration
-   **System**: A `StochasticDustSystem.js` that updates every frame.
-   **UI**: Add a `dustRadius` slider to the existing rendering config UI.

## File Structure (Planned)
- `d:/soft/N_physics/dust_update/`
    - `understanding.md` (This file)
    - `task.md`
    - `implementation_plan.md`
- `d:/soft/N_physics/src/client/renderer/systems/StochasticDustSystem.js`
- `d:/soft/N_physics/src/client/renderer/shaders/dust.glsl.js`
