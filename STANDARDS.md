# Project Standards & Instructions

This file serves as a persistent guide for the AI Agent (Antigravity) regarding project structure, coding style, and architectural preferences.

## 1. Modular Architecture
- **Rendering**: All rendering logic belongs in `src/client/renderer/`.
- **Shaders**: Shaders MUST be isolated in `src/client/renderer/shaders/`. Do not embed GLSL strings in logic files.
- **Systems**: Distinct rendering sub-systems (Trails, Particles, Shadows) should live in `src/client/renderer/systems/`.
- **Helpers**: General utilities can reside in `src/client/utils/` or `renderer/utils/`.

## 2. Coding Style
- **Separation of Concerns**: Logic and Rendering should be decoupled.
- **GLSL JS Wrappers**: When using GLSL in JS, export them as constants from `.glsl.js` files to allow for syntax highlighting (in some IDEs) and cleaner imports.

## 3. Workflow
- Always verify folder structure before creating new files.
- Refactor monolithic files (`renderer.js`, `physics.js`) into smaller modules when adding significant features.

## 4. Current Objectives
- Maintain the "Agentic" workflow: Updates to `task.md` and `walkthrough.md`.
- Prioritize GPU-bound effects for performance.
