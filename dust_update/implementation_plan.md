# Implementation Plan - Stochastic Space Dust

Implement a dense, glittering field of tiny 3D triangles that react to ship lighting and follow a procedurally generated density map.

## Proposed Changes

### Assets
- **[NEW] [dust_texture.png](file:///d:/soft/N_physics/assets/dust_texture.png)**: 16x16 PBR texture for triangle particles.

### Client Systems
- **[NEW] [StochasticDustSystem.js](file:///d:/soft/N_physics/src/client/renderer/systems/StochasticDustSystem.js)**:
    - Manage `THREE.InstancedMesh` for triangles.
    - Implement 5-layer depth logic.
    - Implement radial spawning around ship (light radius + scalar).
    - Implement procedural XY density map (3-projection math).
    - Lifecycle: `update(shipX, shipY, lightRadius, config, dt)`.

### Client Shaders
- **[NEW] [dust.glsl.js](file:///d:/soft/N_physics/src/client/renderer/shaders/dust.glsl.js)**:
    - Vertex: Handle instanced rotation, depth scaling, and world projection.
    - Fragment: Pitch black base, reflective edges for foreground, dispersion/glitter.

### Renderer & UI
- **[MODIFY] [renderer.js](file:///d:/soft/N_physics/src/client/renderer.js)**:
    - Integrate `StochasticDustSystem`.
    - Pass light radius and config.
- **[MODIFY] [devPanel.js](file:///d:/soft/N_physics/src/client/devPanel.js)**:
    - Add `dustRadiusScalar` slider to the rendering section.

## Verification Plan

### Manual Verification
- **Density Check**: Fly between different regions and verify that density changes mathematically according to the XY map.
- **Lighting Check**: Rotate the ship and verify that triangles "glisten" as the beam hits them.
- **Depth Check**: Verify that smaller triangles appear in far layers and larger/edge-reflective ones appear in foreground layers.
- **UI Check**: Use the Dev Panel to adjust the spawn radius scalar and confirm the ring of dust moves accordingly.
