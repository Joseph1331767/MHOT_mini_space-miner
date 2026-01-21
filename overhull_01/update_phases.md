# Update Phases: Overhaul 01 (Revised)

This plan has been adjusted to prioritize a **Three.js** migration, ensuring compatibility with the host game and unlocking advanced visual effects.

## Phase 1: Foundation & Three.js Bootstrap
**Goal**: Establish a modular project structure and a basic 2D-in-3D rendering scene.
- **Backups**: Create a full snapshot of the legacy codebase in `/backups/legacy_v1/`.
- **Three.js Setup**: Initialize a Three.js scene with an orthographic camera (simulating 2D).
- **Core Modules**: Split `physics.js` and `server.js` into separate files.
- **Testing**: Establish the automated testing runner (see `testing_protocol.md`).

## Phase 2: Architecture & Constraints
**Goal**: Move to a flexible Entity-Component architecture and clean math.
- **Vector Math**: Replace manual `Math.sqrt` calculations with Three.js `Vector2` or `Vector3`.
- **ECS Lite**: Implement Entity management for all game objects.
- **LinkConstraint System**: Refactor physics to support generic tethering (ships, chains, structures).
- **Multiplayer State Ready**: Implement a snapshot buffer on the client to handle network jitter (Snapshot Interpolation).
- **JSON Configs**: Move all entity properties to external data files.

## Phase 3: Visual Overhaul & Lighting
**Goal**: Implement the "stunning" isolated space look.
- **Asset Processing**: Create normal/depth maps for asteroid and ship sprites.
- **Ship Lights**: Implement the point-light system with dynamic shadows on asteroids.
- **Thruster Overhaul**: Replace current effects with high-pressure "Gas Puffs" (white).
- **Light Mechanics**: Add 'F' toggle and the Cooldown/Recharge logic (enguaging thrusters recharges battery).

## Phase 4: Retro UI & Post-Processing
**Goal**: Finalize the "minigame-on-a-device" aesthetic.
- **Retro-Software UI**: Build the themed viewing panel and HUD.
- **Shader Pass**: Implement Bloom, Glow, and Ping Distortion (refraction) using Three.js shaders.
- **Atmosphere**: Add space dust, parallax nebulae, and high-quality star varieties.

## Phase 5: Polish & Verification
**Goal**: Final stability and "feel" tuning.
- **Cinematic Cam**: Implement smooth zoom transitions and screen shake.
- **Collision Overhaul**: Add persistent debris and spark effects.
- **Final Protocol**: Perform the full testing protocol before "launching" the overhaul.
