# Blockers & Risk Checklist (Revised)

Each phase must be checked off before proceeding to the next to prevent technical debt accumulation.

## Phase Completion Checkpoints
- [x] **Phase 1 Completion**: 
    - [x] Legacy backup folder created.
    - [x] Three.js scene renders a basic sprite cube.
    - [x] Server/Client still communicate via WebSocket.
- [ ] **Phase 2 Completion**:
    - [ ] All manual math replaced by Three.js Vector calls.
    - [ ] Ship can tow a payload using the new `LinkConstraint` system.
- [ ] **Phase 3 Completion**:
    - [ ] "Gas Puff" thrusters verified visually.
    - [ ] Light battery recharges correctly during engine burn.

## Technical Hurdles & Risks
- [x] **Asset Processing**: Generation of Normal/Depth masks for asteroid pools.
- [ ] **Three.js Integration**: Syncing the server-side 2D physics world with the Three.js 3D rendering scene.
- [ ] **Client-Side Prediction**: High risk of jitter- [ ] **Networking Latency**: Complex constraints (chains/clusters) can become unstable on high ping without Client-Side Prediction.
- [ ] **Multiplayer Scaling**: Syncing high-frequency physics (60Hz+) for multiple players over raw WebSockets.
- [ ] **Legacy Code Removal**: Ensuring existing ship mechanics aren't broken during the modularization phase. (make backups for future error handling)

## Critical Dependencies
- [ ] **Backup Verification**: Ensuring backups include all assets and server-side logic before refactoring.
- [ ] **Three.js Library**: Ensure the version matches the host game for seamless integration.
