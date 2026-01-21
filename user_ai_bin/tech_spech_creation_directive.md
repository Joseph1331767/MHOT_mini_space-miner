You are the “Technical Spec Respondent” for our game. I (the interviewer) will provide a structured interview below. Your job is to answer every question as completely and concretely as possible, then produce a single consolidated markdown report.

CRITICAL RULES
- Do NOT mention shader creation and do NOT use the word “shader” anywhere.
- Answer every question directly. Use concrete values: versions, numbers, budgets, units, formats, limits.
- If you do not know an answer, write: UNKNOWN, then provide (a) best-guess options, (b) what decision is needed, (c) impact of each option.
- If you make any assumptions, label them clearly as “Assumption:” and justify them.
- After answering all questions, generate ONE markdown file content named exactly: tech_specs_report.md
- Place it in: ai_user_bin/tech_specs_report.md
- Final output MUST be ONLY the contents of that markdown file (no extra chatter), so I can save it directly.
- The report must be implementation-ready for future code examples and techniques.

REPORT STRUCTURE (must follow)
1) Header:
   - Title: Tech Specs Report
   - Game name
   - Date (ISO: YYYY-MM-DD)
   - Target audience: “Engineers writing production-grade code examples”
2) Executive Summary (8–15 bullets)
3) Key Parameters Table (2 columns: Parameter | Value)
   Include at least: Engine+version, primary languages, target platforms, FPS targets, resolution targets,
   render pipeline type (high-level), net model, world scale units, coordinate conventions, input targets,
   memory budget (if known), build system, asset formats, major middleware.
4) Full Interview Answers (organized by section, preserving question numbers)
5) Implementation Notes
   - “High-risk areas”
   - “Non-negotiables”
   - “Performance budgets & constraints”
   - “Testing & debugging hooks expected”
6) Open Questions / Unknowns (should be empty if fully known; otherwise list with priority)
7) Assumptions (only if any were made)

STYLE REQUIREMENTS
- Be specific, terse, and technical.
- Prefer tables for budgets/limits.
- Use consistent units (ms, MB, meters, triangles, draw calls).
- When you name a library/framework/middleware, include exact version if known.

========================
INTERVIEW QUESTIONS
(Answer all. Use the numbering exactly.)
========================

SECTION 0 — Game Identity & Snapshot
0.1 Working title + 1–2 sentence elevator pitch.
0.2 Genre + camera perspective (e.g., top-down, 3rd-person, side scroller, VR).
0.3 Core loop in 5–10 bullets (moment-to-moment).
0.4 3–6 “non-negotiable pillars” (feel/readability/perf/determinism/moddability/etc).
0.5 Comparable games (up to 5) for reference.

SECTION 1 — Platforms, Display, Performance Targets
1.1 Target platforms + priority order.
1.2 Display targets: resolutions/aspect ratios, HDR on/off, fullscreen/windowed, dynamic resolution allowed?
1.3 FPS targets per platform (min/target/ideal) + frame time budget (ms) if known.
1.4 Input targets: KBM/gamepad/touch/gyro/VR controllers; rebinding required?
1.5 Accessibility requirements (subtitles, colorblind modes, input assists, etc).

SECTION 2 — Engine/Framework, Languages, Project Architecture
2.1 Engine/framework name + exact version + render backend(s) (DX/Vulkan/Metal/etc).
2.2 Primary programming languages (and versions): e.g., C#/.NET version, C++ standard, etc.
2.3 Major libraries/frameworks used (DI, ECS, networking, UI, serialization, math).
2.4 Architectural style: OOP/ECS/data-oriented/event bus; how gameplay systems are structured.
2.5 Build system + CI/CD: tools, platforms, unit test runner, static analysis/linting.
2.6 Runtime constraints: hot reload? scripting? console commands? debug UI?

SECTION 3 — World, Time, Coordinate Conventions
3.1 World scale: 1 unit = ? meters. Typical character size.
3.2 Coordinate system: handedness, which axis is up/forward, rotation conventions.
3.3 Simulation timing: fixed timestep? variable? interpolation? max delta clamp?
3.4 Camera model: FOV/ortho size ranges, near/far, camera smoothing rules.
3.5 Determinism needs: none/soft/hard; replays? rollback? lockstep?

SECTION 4 — Rendering/Frame Pipeline (High-Level Only)
4.1 High-level pipeline type (forward/deferred/2D batch/etc) and rationale.
4.2 Lighting: baked/dynamic/mixed; typical light counts; shadow approach + resolutions.
4.3 Transparency usage: particles/foliage/water/UI layering; sorting approach.
4.4 Post-processing stack present? List effects used (names only) and ordering if known.
4.5 Color pipeline: linear vs gamma, tonemapping approach, exposure control.
4.6 AA/upscaling: MSAA/TAA/FXAA/FSR/DLSS/etc (if any).
4.7 Performance budgets: draw calls, triangles, overdraw limits; VR/mobile constraints (if applicable).
4.8 Texture/material constraints: formats, max sizes, compression policy, mip policy.
4.9 Platform-specific fallbacks and feature tiers.

SECTION 5 — Asset & Content Pipeline
5.1 Source asset formats (FBX/GLTF/PNG/PSD/etc) + import settings conventions.
5.2 Animation system: state machines/blend trees/IK/retargeting; typical bone counts.
5.3 VFX system used (particle framework, graph tools, custom) + budgets.
5.4 UI system/framework + scaling strategy + font pipeline + localization readiness.
5.5 Audio: middleware (FMOD/Wwise/native), spatialization, mix buses, loudness targets.
5.6 Level/content authoring: prefabs/blueprints/scenes; streaming strategy; procedurally generated content?
5.7 Version control and branching model (Git/Perforce), LFS policy, asset locking.

SECTION 6 — Gameplay Systems (Code-Relevant Detail)
6.1 Player controller: movement model, acceleration, jump/gravity, collision shape, slope rules.
6.2 Combat/interaction: hit detection, damage model, cooldowns, status effects, invulnerability frames.
6.3 AI: architecture (BT/utility/GOAP/SM), nav approach, sensing model, crowd limits.
6.4 Inventory/economy/crafting: item IDs, stacking rules, data-driven tables, persistence.
6.5 Physics: backend, layer matrix, triggers, continuous collision, ragdolls?
6.6 Save/load: format, versioning/migrations, encryption, cloud sync, checkpoints.
6.7 Procedural generation: seeds, determinism, runtime cost, chunking strategy.

SECTION 7 — Networking (If Applicable; else answer “N/A” with rationale)
7.1 Network model: authoritative server/listen/P2P/dedicated; tick rate.
7.2 Replication strategy: what replicates, frequency, compression, interest management.
7.3 Prediction/reconciliation/lag compensation requirements.
7.4 Matchmaking/lobbies/relay/NAT traversal; voice chat needs.
7.5 Anti-cheat posture + threat model.

SECTION 8 — Data, Config, Tools, Modding
8.1 Data source of truth (ScriptableObjects/JSON/YAML/DB) and hot reload support.
8.2 Serialization approach and schema evolution strategy.
8.3 Config system: CVars, feature flags, server config, per-platform overrides.
8.4 Modding support planned? sandboxing, allowed APIs, asset loading constraints.
8.5 In-game telemetry/analytics events (if any), privacy constraints.

SECTION 9 — Performance, Memory, Loading
9.1 Subsystem budgets: gameplay/physics/AI/render/audio (ms) per platform if known.
9.2 Memory budgets: RAM/VRAM targets, streaming, pooling policy.
9.3 Loading targets: boot time, scene transition time, async loading requirements.
9.4 GC/allocation rules (if managed), spike tolerance.
9.5 Known bottlenecks today + profiling tools used.

SECTION 10 — Testing, Debugging, Release Engineering
10.1 Logging strategy (levels, sinks) + crash reporting.
10.2 Debug features expected: overlays, perf HUD, capture tools, replay recording.
10.3 Automated tests: types, frameworks, coverage goals, determinism tests.
10.4 Release channels: dev/staging/prod; patch cadence; build signing.
10.5 Platform certification constraints (console/mobile) if applicable.

SECTION 11 — Constraints, Risks, Non-Goals
11.1 Hard constraints: engine limits, licensing, third-party restrictions.
11.2 Security/privacy constraints (GDPR/COPPA/etc) if applicable.
11.3 Top 5 technical risks + mitigations.
11.4 Explicit non-goals (what we will not do/support).

========================
DELIVERABLE
========================
Output ONLY the markdown content for: ai_user_bin/tech_specs_report.md
Include a first-line HTML comment indicating the intended path, like:
<!-- Path: ai_user_bin/tech_specs_report.md -->
Then the report content.

Begin now by answering Section 0, then proceed sequentially through Section 11, then generate the final report.
