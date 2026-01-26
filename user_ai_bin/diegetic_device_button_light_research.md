# Research: Diegetic Virtual Console Architecture

## 1. Concept: The Diegetic UI
"Diegetic" refers to UI elements that exist physically within the game world (like the Pip-Boy in *Fallout* or terminals in *Doom 3*). Our goal is to create a **Virtual Console** wrapper that hosts the minigame on a pseudo-3D hardware device.

## 2. Professional Architecture: Render-to-Texture (RTT)
The most future-proof approach is the **"Scene-in-Texture"** workflow:
*   **Internal Scene (The Game)**: The physics engine and gameplay render to a `WebGLRenderTarget` (an off-screen buffer).
*   **External Scene (The Device)**: A second 3D scene containing the Console Mesh, Room/Background, and Lighting.
*   **The Link**: The output of the Internal Scene is applied as the `map` (texture) for the "Screen" mesh on the physical device.

### Advantages:
- **Portability**: The minigame can be "plugged into" any 3D monitor in a future main game cockpit with zero code changes.
- **Visual separation**: Apply "CRT" shaders or screen glare to the monitor without affecting game logic.
- **Performance**: High-res console (4K) vs. optimized game resolution.
- **Zoom separation**: In-game camera zoom mechanics are unaffected by the diegetic wrapper distance.
- **Memory Optimization**: The interaction mask can be significantly lower resolution (e.g., 1024px) than the visual 4K texture and stored as an 8-bit PNG to save RAM without losing click precision.
- **Modular Multi-GLB**: Separating the Background from the Controller allows for independent asset updates and easier skinning.

## 3. Zoom and Navigation Mechanics
To create a seamless feel between "Full Screen" and "Device View":
*   **No State Swaps**: The game is *always* on the virtual screen.
*   **Camera Interpolation**: "Zooming out" is simply moving the 3D camera from a position where the screen fills the viewport to a wider angle where the device frame is visible.
*   **Panning**: Moving to the "Lower Screen" (metrics) is a simple vertical camera pan within the same 3D coordinate space.

## 4. Asset Specification (GLB & Textures)
To maximize visual fidelity on a "2.5D" (flat layer) console:
*   **Mesh Naming**: `Console_Body`, `Screen_Primary`, `Screen_Metrics`, `Glass_Overlay`.
*   **ORM Packing**: Occlusion (R), Roughness (G), Metallic (B) packed into one 4K map for memory efficiency.
*   **Normal Mapping**: Use a high-frequency Normal Map to fake physical button depth and surface grain on a flat plane.
*   **Emissive Maps**: A black-background map where only the lit numerals/LEDs have color.

## 5. Interaction: The "Brain" Mask
Instead of complex 3D collision, we use a **Button Mask**:
*   **Format**: A lossless, uncompressed PNG-24 (separate from the GLB to avoid compression artifacts).
*   **Logic**: Every interactive button is assigned a unique **Solid Hex Color** (e.g., `#FF0000` = Zoom).
*   **Workflow**: When the player clicks the device, the code samples the pixel color at that UV coordinate to identify the button pressed.

## 6. Lighting Optimization: The "Illusion of Light"
In a cockpit with 28+ interactive buttons, performance is managed by avoiding "True" light sources:
*   **Bloom & Haze**: Use a Bloom post-processing pass to make Emissive button labels look like they are glowing and casting light into the air.
*   **Dynamic Reflections**: The **Normal + Roughness maps** allow the device to catch glints from the environment automatically (e.g., a flash from the ship's engine).
*   **Proxy Lights**: Use a single real `PointLight` or `SpotLight` to provide general room illumination that matches the console's state.

## 7. The Light Bleed Challenge (Advanced)
A major challenge is making the colored light from a button appear to "hit" the surrounding plastic surface.
*   **The "Indie" approach (Recommended)**: Rely on high-quality additive **Bloom**. Colors blend naturally in the "haze," which covers 95% of use cases with zero performance cost.
*   **The "AAA" approach (Shader Splatting)**: Use a separate "Glow Mask" texture. A custom shader then "paints" the light splash onto the frame normals dynamically based on which buttons are active.

## 9. Hardware-ID Convention (The JSON-less Approach)
To create a fully rebindable, "Hardware-Agnostic" console, we use a numeric index convention for the Button Mask. This removes the need for a separate manifest for basic interaction.

- **Convention**: The Hex Color of a button corresponds directly to its ID.
  - `#000001` = `Button_01`
  - `#00000F` = `Button_15`
  - `#0000FF` = `Button_255`
- **Workflow**: Click -> Read Hex -> Convert to Decimal -> Trigger `input_map[index]`.

## 11. Multi-GLB Layering & Parallax
To achieve a high-end "Cockpit" feel, we use a layered 3D approach:
- **Background Layer (GLB #1)**: A dedicated 3D mesh for the room/interior. This can be low-poly but high-atmosphere.
- **Controller Layer (GLB #2)**: The high-resolution interactive device.
- **Dynamic Parallax**: By separating these, a tiny camera "sway" or "head-bob" creates a convincing sense of depth as the Controller moves slightly against the Background.
