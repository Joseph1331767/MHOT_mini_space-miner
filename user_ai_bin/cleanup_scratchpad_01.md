# Cleanup Scratchpad - Initial Thoughts

## Goals
- Scan for memory leaks.
- Scan for unused code.
- Scan for incomplete tasks.
- Generate a clean report in `user_ai_bin/cleanup_report_02.md`.

## Initial Inventory
- `src/server`: Physics, assets, constraints.
- `src/client`: UI, renderer, input, snapshots.
- `user_ai_bin`: Reports, scratchpads.
- `dust_update`: Dust system specific tasks.
- `overhull_01`: Large scale refactor trackers.

## Potential Memory Leak Sources
- Event listeners in `renderer.js`, `input.js`, `ui.js`.
- THREE.js objects in `StochasticDustSystem.js` and `GameRenderer`.
- Asset caches in `assetProcessor.js`.
- WebWorker or WebSocket connections if not closed properly.

## Potential Unused Code Sources
- Old "Purged" logic markers.
- Commented out chunks in shaders.
- `render_helper.js` might have unused exports.
- `entities.json` might have obsolete definitions.
