# MHOT Mini Space Miner

A 2D physics-based space mining simulation game featuring realistic orbital mechanics, asteroid fields, and advanced visual effects.

## Overview

MHOT Mini Space Miner is an immersive space simulation where players navigate through an endless asteroid field, manage complex ship physics, and experience stunning visual effects including ion trails, dynamic lighting, and shader-based illusions.

## Key Features

### Physics & Mechanics
- **Realistic 2D Physics Simulation**: Advanced physics engine with orbital mechanics
- **Complex Ship Controls**: Precision maneuvering with thruster-based propulsion
- **Payload System**: Capture and transport payloads with cluster physics
- **Collision Detection**: Dynamic interactions with asteroids and environmental objects

### Visual Effects
- **Ion Trail System**: GPU-accelerated particle effects for ship exhausts
- **Shader-Based Illusions**: Advanced WebGL shaders for asteroid rotation and visual effects
- **Dynamic Lighting**: Dual-beam headlamp system with configurable intensity and falloff
- **Asteroid Imposters**: Convincing 3D rotation illusions on 2D billboards

### Gameplay
- **Endless Asteroid Field**: Procedurally spawned asteroids with density scaling
- **Distance Tracking**: Monitor your journey from spawn point
- **Checkpoint System**: Navigate using ping-based detection system
- **Audio Feedback**: Immersive sound design with granular volume control

## Tech Stack

- **Rendering**: WebGL with custom shader pipeline
- **Physics**: Custom 2D physics engine
- **Audio**: WebAudio API with AudioManager
- **UI**: Real-time dev panel for debugging and tweaking

## Getting Started

### Prerequisites
- Node.js (v16 or higher recommended)
- npm or yarn

### Installation

```bash
# Clone the repository
git clone https://github.com/YOUR_USERNAME/MHOT_mini_space-miner.git
cd MHOT_mini_space-miner

# Install dependencies
npm install

# Start the development server
npm start
```

### Running the Game

```bash
# Development mode
./start.ps1
```

## Project Structure

```
N_physics/
├── client/           # Client-side rendering and UI
├── server/           # Physics server and game logic
├── shared/           # Shared utilities and constants
├── assets/           # Sprites, textures, and audio
└── shaders/          # GLSL shader files
```

## Development

The project features a comprehensive Dev Panel for real-time tweaking:
- Physics parameters
- Visual effects settings
- Audio volume controls
- Camera and zoom settings
- Debug visualization tools

## Recent Updates

- ✅ Implemented dual-horizon projection for asteroid textures
- ✅ Added triple zoom camera states
- ✅ Enhanced ion trail visual effects
- ✅ Implemented cluster physics for payload handling
- ✅ Added checkpoint ping burst system
- ✅ Integrated sound effects with granular controls

## Contributing

This is a private project. If you have access and want to contribute, please follow the standard fork and pull request workflow.

## License

Private - All Rights Reserved

## Acknowledgments

Built with passion for realistic physics simulation and stunning visual effects.
