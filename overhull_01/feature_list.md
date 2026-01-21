# Feature List: Overhaul 01 (Revised)

## Core Gameplay (Physics)
- [ ] **Three.js Integration**: 2D gameplay rendered via Three.js for performance and future-proofing.
- [ ] **Newtonian 2D Physics**: High-fidelity momentum and torque conservation.
- [ ] **Generic Constraint System**: Link anything to anything (cables, structural beams).
- [ ] **Velocity-Based Capture**: Skill-based payload retrieval.

## Visal & Isolation Mechanics
- [ ] **Isolated Space Feel**: Pitch black background with meaningful light sources.
- [ ] **Ship Lights (F Toggle)**: Manually toggleable lights with dedicated point-light intensity.
- [ ] **Light Cooldown/Recharge**: Limited light battery that recharges as you use thrusters.
- [ ] **Dynamic Shadows**: Real-time shadowing on asteroids based on ship light.
- [ ] **"Gas Puff" Thrusters**: Realistic white gas exhaust effects.
- [ ] **Normal/Depth Mapping**: 2D assets that respond to 3D lighting.

## User Interface (HUD/UX)
- [ ] **Retro-Software HUD**: Themed as a device screen within the host game.
- [ ] **Diegetic Telemetry**: Contextual data displayed near the ship or on the "screen" edges.
- [ ] **Cinematic Camera**: Smooth zoom transitions and high-frequency screen shake.

## Technical / Infrastructure
- [ ] **Modular Codebase**: Clean separation of physics, rendering, and networking.
- [ ] **Multiplayer Foundations**:
    - [ ] **Snapshot Interpolation**: Support for world state buffering.
    - [ ] **Authority Management**: Robust server-side physics validation.
    - [ ] **Client-Side Prediction**: Instant local response for ship thrust.
- [ ] **Testing Protocol**: Dedicated scripts for fast verification of each phase.
