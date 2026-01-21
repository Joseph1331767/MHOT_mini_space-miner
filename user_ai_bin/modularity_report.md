# Modularity Report: "Built for Extension"

To make the game easily expandable (adding new ship parts, weapons, enemy types, or game modes), I recommend a decoupled, Component-based architecture.

## 1. Entity Component System (ECS) Lite
Instead of hardcoded `Ship`, `Asteroid`, and `Checkpoint` classes, use a generic `Entity` class that holds "Components".
- **Example**: A ship is an Entity with `PositionComponent`, `PhysicsComponent`, `InputComponent`, and `SpriteComponent`.
- **Benefit**: To add a "turret" payload, you just give it a `CombatComponent`. To add a "moving" asteroid, you give it an `AIComponent`.

## 2. Plugin-style Physics Constraints
The "Cluster Physics" is currently hardcoded for ships and checkpoints.
- **Goal**: Turn this into a `LinkConstraint` system.
- **Expansion**: This allows you to easily add towing cables between players, grappling hooks that stick to asteroids, or even "space stations" held together by structural beams, all using the exact same math.

## 3. Configuration-Driven Content
Move all asset loading and property definition to a data format (like JSON).
- **Current**: Asteroid layers are hardcoded in `GLOBAL_CONFIG`.
- **Future**: A `content/entities.json` defines all possible objects, their mass, their sprites, and their behaviors.
- **Benefit**: You can add a new asteroid type or ship model without touching a single line of JS.

## 4. Message-Based Event System
Use an EventEmitter or a simple message bus for game events (e.g., `COLLIDE`, `CAPTURE`, `PING`).
- **Benefit**: If you want to add a sound system later, you just have a `SoundModule` listen for the `CAPTURE` event. You don't have to bury `playCaptureSound()` inside the physics loop.

## 5. Client-Side Rendering Modules
The renderer should not care what it's drawing.
- **System**: Maintain a registry of "Renderers".
- **Example**: `EntityRenderer` draws standard sprites. `ParticleRenderer` draws effects. `HUDLayer` draws text.
- **Extention**: To add a "minimap", you just create a `MinimapRenderer` that reads the same `serverState` but draws at a different scale and position.
