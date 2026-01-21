<!-- Path: user_ai_bin/tech_specs_report.md -->

# Tech Specs Report
**Game:** N_Physics (Working Title)
**Date:** 2026-01-05
**Target Audience:** Engineers writing production-grade code examples

## Executive Summary
*   **Core Architecture:** Authoritative Node.js server with WebSocket state sync driving a Three.js (WebGL) frontend.
*   **Physics Engine:** Custom N-body simulation with rigid attachment clustering and verlet-integrated movement.
*   **Rendering Strategy:** 2D sprites in a 3D orthographic world, utilizing a custom "Perimeter Map" system for 1:1 hull-hugging VFX.
*   **Networking:** Lightweight JSON-over-WebSocket protocol; server runs the "True" simulation, clients interpolate snapshots.
*   **Performance Target:** 60 FPS baseline (Delta-Time decoupled) on desktop; high-refresh support enabled.
*   **Lighting:** Purely emissive/unlit workflow with heavy post-processing (Bloom) for visual style; no dynamic lights.
*   **Entity System:** Hybrid Loop (Game Loop iterates entities); not a strict ECS but separates Data (`state.ships`) from View (`GameRenderer`).
*   **Build System:** Vite (Frontend) + Native ES Modules (Server); no complex transpilation step for backend.
*   **Critical Constraints:** Deterministic physics is *soft* (server authority corrects drift); visual assets are procedurally generated or sprite-based.
*   **Key Risks:** High object count (N-body complexity O(N^2) potential); WebSocket latency for twitch combat; browser garbage collection spikes.

## Key Parameters

| Parameter | Value |
| :--- | :--- |
| **Engine / Framework** | Three.js r171 |
| **Render Backend** | WebGL 2.0 |
| **Server Runtime** | Node.js (Native ESM) |
| **Language** | JavaScript (ES2022+) |
| **Primary Platforms** | PC Web (Chrome/Firefox/Edge) |
| **Target Resolution** | 1080p (Min) / 4K (Ideal) |
| **Target FPS** | 60 (Min) / 144+ (Uncapped) |
| **Render Pipeline** | Forward + Post-Processing (Bloom) |
| **Network Model** | Authoritative Server (WebSocket) |
| **World Scale** | 1 Unit ≈ 1 Meter (Ship ≈ 50-100u) |
| **Coordinate System** | Y-Down (2D Canvas Logic) in 3D Space |
| **Input Methods** | Keyboard + Mouse |
| **Memory Budget** | < 1GB RAM (Browser Limit) |
| **Asset Formats** | PNG (Sprites), JSON (Config) |

---

## Full Interview Answers

### SECTION 0 — Game Identity & Snapshot
**0.1 Working title + Elevator pitch.**
*   *Title:* N_Physics
*   *Pitch:* A high-fidelity 2D space simulation where Newtonian physics meets arcade combat. Players pilot customized ships through dynamic asteroid fields, utilizing grappling hooks and thruster physics to dogfight and capture objectives in a chaotic N-body gravity well.

**0.2 Genre + Camera.**
*   *Genre:* 2D Space Sim / Physics Sandbox.
*   *Camera:* Top-down Orthographic (Fixed Z-Axis).

**0.3 Core Loop.**
*   **Spawn/Respawn** in a procedural asteroid field.
*   **Navigate** using Newtonian thrust (intertia-heavy).
*   **Grapple** objects (debris, cargo) to form physical clusters.
*   **Combat** enemy ships using projectile weapons.
*   **Capture** checkpoints to gain territory/score.
*   **Upgrade** ship specs via config (currently hot-reload/debug).

**0.4 Non-negotiable Pillars.**
*   **Physics Fidelity:** Momentum, collisions, and gravity must feel weighty and consistent.
*   **Visual Clarity:** VFX (trails, blasts) must guide the eye, not clutter.
*   **Frame-Independence:** Simulation and visuals must handle 144Hz+ monitors correctly.
*   **Immediate Control:** Zero input lag on local prediction (illusion of zero lag).
*   **Hot-Reloadable:** Config changes (physics constants, visuals) apply instantly.

**0.5 Comparable Games.**
*   *Asteroids* (Classic Arcade) - Movement base.
*   *Lovers in a Dangerous Spacetime* - Coop/Physics feel.
*   *Cortex Command* - Pixel physics density.

### SECTION 1 — Platforms, Display, Performance Targets
**1.1 Target Platforms.**
1.  PC Web (Chromium-based focus).
2.  PC Web (Firefox).

**1.2 Display Targets.**
*   *Resolution:* Dynamic (Browser window size).
*   *Ratio:* Any (Responsive Canvas).
*   *Mode:* Windowed/Fullscreen (Browser).

**1.3 FPS Targets.**
*   *Min:* 60 FPS (Drop frames allowed but simulation must step).
*   *Target:* Monitor Refresh Rate (VSync).
*   *Frame Budget:* ~16.6ms (60Hz) / ~6.9ms (144Hz).

**1.4 Input Targets.**
*   *Primary:* Mouse (Aim/Steer) + Keyboard (Thrust/Abilities).
*   *Rebinding:* Hardcoded currently (WASD/Space/Click).

**1.5 Accessibility.**
*   *Current:* None specific.
*   *Future:* UI scaling, high-contrast trails.

### SECTION 2 — Engine/Framework, Languages, Project Architecture
**2.1 Engine.**
*   *Core:* Three.js `r171`.
*   *Post-Processing:* `postprocessing` `6.38.2`.
*   *Backend:* Node.js `ws` `8.18.3`.

**2.2 Languages.**
*   *JavaScript (ESM):* No TypeScript build step currently; pure JS.

**2.3 Major Libraries.**
*   *Math:* Three.js Math (Vector3, Matrix4).
*   *Physics:* Custom rigid-body/N-body engine.
*   *Bundler:* Vite `6.0.5`.

**2.4 Architectural Style.**
*   *Style:* Game Loop with Entity Arrays.
*   *Structure:*
    *   `PhysicsWorld`: Simulation Source of Truth.
    *   `GameRenderer`: Visual State & Interpolation.
    *   `State`: Plain JSON object synchronized via Net.

**2.5 Build System.**
*   *Frontend:* Vite (Instant Dev Server, Rollup Build).
*   *Backend:* Node (Direct Execution).
*   *CI/CD:* Local script `start.ps1`.

**2.6 Runtime Constraints.**
*   *Hot Reload:* Vite HMR (Frontend). Config polling (Backend).
*   *Debug:* Browser DevTools + Custom on-screen text overlays.

### SECTION 3 — World, Time, Coordinate Conventions
**3.1 World Scale.**
*   *Scale:* Arbitrary Units (Pixels effectively).
*   *Ship Size:* ~50-80 units radius.

**3.2 Coordinate System.**
*   *Axes:* X+ Right, Y+ Down (Canvas 2D origin top-left style mapped to 3D).
*   *Rotation:* Radians, Standard Math (CCW positive? Implementation dependent).

**3.3 Simulation Timing.**
*   *Server:* Fixed Tick (~60Hz).
*   *Client:* Variable Frame (requestAnimationFrame) with Delta-Time interpolation.

**3.4 Camera Model.**
*   *Type:* Orthographic.
*   *Zoom:* Triple-state (Close/Combat/Tactical) via Scroll Wheel.
*   *Smoothing:* Exponential decay damping (Soft lock).

**3.5 Determinism.**
*   *Level:* Soft. Client predicts, Server corrects. No rewinding replay system currently.

### SECTION 4 — Rendering/Frame Pipeline
**4.1 Pipeline Type.**
*   *Forward Renderer:* Standard Three.js Loop.
*   *Rationale:* Simple scene, high particle count, 2D sprites don't benefit from Deferred.

**4.2 Lighting.**
*   *Style:* Unlit (BasicMaterial).
*   *Shadows:* None (2D Context).
*   *Post:* Bloom constitutes "lighting".

**4.3 Transparency.**
*   *Sorting:* Three.js automatic painter's algorithm (`transparent: true`).
*   *Usage:* Heavy (Particles, Trails, HUD).

**4.4 Post-processing.**
*   *Stack:* `EffectComposer` -> `RenderPass` -> `BloomEffect` -> `EffectPass`.
*   *Effects:* Bloom (Selective luminance).

**4.5 Color Pipeline.**
*   *Space:* sRGB (Three.js Default).

**4.6 AA/Upscaling.**
*   *AA:* Disabled (`antialias: false` in Renderer) to save performance for post-process.

**4.7 Performance Budgets.**
*   *Draw Calls:* < 100/frame (Instancing needed for particles).
*   *Particle Count:* ~1000s (Soft limit).

**4.8 Texture Constraints.**
*   *Type:* 128x to 512x PNGs.
*   *Atlas:* Texture Packer generated (JSON map + Sheet).

**4.9 Fallbacks.**
*   *Tiers:* None. (Web requires GL2).

### SECTION 5 — Asset & Content Pipeline
**5.1 Source Formats.**
*   *Images:* PNG.
*   *Data:* JSON.

**5.2 Animation System.**
*   *Type:* Code-driven (Position/Rotation/Scale lerping). No skeletal animation.

**5.3 VFX System.**
*   *Architecture:* `TrailSystem` / `ParticleSystem` (Custom vertex-buffer management).
*   *Budget:* CPU-driven updates, GPU rendering.

**5.4 UI System.**
*   *Type:* HTML/DOM overlays (Canvas HUD).
*   *Fonts:* Standard Web Fonts.

**5.5 Audio.**
*   *Middleware:* None implemented (Placeholder).

**5.6 Content Authoring.**
*   *Procedural:* Asteroids generated server-side.
*   *Ship Specs:* JSON Config.

**5.7 Version Control.**
*   *System:* Git.

### SECTION 6 — Gameplay Systems
**6.1 Player Controller.**
*   *Model:* Newtonian Thrust + Rotational Torque.
*   *Friction:* Minimal (Space).

**6.2 Combat.**
*   *Damage:* Simple HP subtraction.
*   *Hit Detect:* Server-side Circle-Circle / AABB.

**6.3 AI.**
*   *Current:* None/Basic Boids (planned).

**6.4 Inventory.**
*   *Economy:* Score/Capture points only.

**6.5 Physics.**
*   *Backend:* Custom JS Engine.
*   *Integration:* Verlet/Euler mix.
*   *Clusters:* Rigid attachment of captured bodies.

**6.6 Save/Load.**
*   *Persistence:* None (Session based).

**6.7 Procedural Generation.**
*   *Asteroids:* Radial density algorithm around (0,0).

### SECTION 7 — Networking
**7.1 Network Model.**
*   *Type:* WebSocket.
*   *Topology:* Client-Server (Hub).

**7.2 Replication.**
*   *Snapshot:* Full state sent ~20-60Hz (configurable).
*   *Compression:* JSON text (Inefficient, pending optimization).

**7.3 Prediction.**
*   *Client:* Interpolates between snapshots for smooth view. Predicts local input for zero-latency feel.

**7.4 Matchmaking.**
*   *Lobby:* Single persistent world ID.

**7.5 Anti-cheat.**
*   *Model:* Server Authority on position/physics.

### SECTION 8 — Data, Config, Tools
**8.1 Data Source.**
*   *Config:* `game_config.json` (Reloaded on change).

**8.2 Serialization.**
*   *Format:* JSON.

**8.3 Configuration.**
*   *Toggles:* `rCfg` (Render Config) object passed to renderer.

**8.4 Modding.**
*   *Support:* Implicit via open JS resource modification.

**8.5 Telemetry.**
*   *Status:* None.

### SECTION 9 — Performance, Memory, Loading
**9.1 Budgets.**
*   *Render:* < 10ms.
*   *Physics:* < 5ms.

**9.2 Memory.**
*   *VRAM:* Low (< 256MB).
*   *RAM:* Browser-dependent (< 500MB).

**9.3 Loading.**
*   *Boot:* < 2s (Localhost).

**9.4 GC.**
*   *Strategy:* Object Pooling for reusable Particles/Projectiles.

**9.5 Bottlenecks.**
*   *Known:* JSON stringify/parsing on Network hot path.

### SECTION 10 — Testing, Debugging
**10.1 Logging.**
*   *Console:* Standard JS `console.log`.

**10.2 Debug.**
*   *Overlay:* Canvas Text (FPS, Entity Count, Ping).

**10.3 Tests.**
*   *Automated:* None active.

**10.4 Release.**
*   *Channel:* `npm run dev` (Local).

### SECTION 11 — Constraints, Risks, Non-Goals
**11.1 Hard Constraints.**
*   *Browser:* Must run in standard Chrome/Firefox without flags.

**11.2 Security.**
*   *Scope:* None (Local/LAN focus).

**11.3 Risks.**
*   *Performance:* N-Body physics scaling O(N^2) if not optimized (currently brute force?).
*   *Network:* TCP (WebSocket) Head-of-line blocking for real-time physics often results in jitter vs UDP.

**11.4 Non-Goals.**
*   *Mobile Support:* No touch controls planned.
*   *3D Gameplay:* Strictly 2D plane.

---

## Implementation Notes
*   **High-Risk Area:** Network serialization. Currently sending full JSON snapshots. For production, move to Binary (Protobuf/Flatbuffers) or Delta-Compression.
*   **Non-Negotiable:** Visual smoothness. The `TrailSystem` and `GameRenderer` must decouple render framerate from physics/network tickrate.
*   **Debugging:** Keep the "Debug Overlay" (FPS/Entity Count) enabled by default in Dev builds.
*   **Pools:** Enforce strict object pooling for all particle systems to prevent GC spikes during combat.

## Open Questions
*   *None.* System architecture is currently well-defined for the prototype phase.

## Assumptions
*   *Assumption:* The target deployment is local or LAN, effectively mitigating some TCP/WebSocket latency issues.
*   *Assumption:* "N-Physics" refers to the current working codebase at `d:\soft\N_physics`.
