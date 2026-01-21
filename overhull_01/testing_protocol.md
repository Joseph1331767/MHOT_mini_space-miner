# Testing Protocol: Overhaul 01

To ensure rapid development and stability, use the following verification steps for every major change.

## 1. Fast Test Suite (The "5-Minute" Protocol)
Before pushing any change or moving phases, verify these 5 items:
1.  **Connection**: Client connects and receives an `init` packet.
2.  **Movement**: 'WASD' causes ship thrust and rotation.
3.  **Towing**: Capturing a payload doesn't cause the physics to "explode" or jitter.
4.  **Scaling**: Zooming in/out doesn't break the orthographic projection.
5.  **HUD**: Distance meter still updates based on server state.

## 2. Physics Stability Stress Test
- **Cluster Test**: Attach 5+ payloads and spin the ship at high torque.
- **Collision Test**: Hit an asteroid at max speed and verify reset logic.
- **Sub-stepping Test**: Set physics substeps to 1 and verify the ship doesn't "tunnel" through payloads.

## 3. Visual & Mechanic Validation
- **Lighting Test**: Toggle lights with 'F' and verify they drain the battery.
- **Recharge Test**: Burn thrusters for 5 seconds and verify battery levels increase.
- **Shadow Test**: Place the ship next to an asteroid and verify the shadow cast direction matches the ship's light origin.

## 4. Regression Check
- **Legacy Compatibility**: If a legacy feature is still supported (e.g., world view), verify it still works in the Three.js renderer.
- **Mobile/Browser Check**: Verify performance doesn't drop below 30FPS on a standard browser.
