# Skill: sk_rtt
Description: Best practices for stable Render-to-Texture (RTT) when using the `postprocessing` (vanruesc) library in Three.js.

## Core Mechanics
The `postprocessing` library uses a dual-buffer (read/write) system that swaps every frame. Direct references to `composer.outputBuffer.texture` can become stale or blacked out.

### 1. Stable Target Pattern
Always render into a dedicated `WebGLRenderTarget` owned by the display object.
```javascript
// Inside display manager
this.rttTarget = new THREE.WebGLRenderTarget(width, height);
this.material.map = this.rttTarget.texture;
```

### 2. Composer Target Pass
To correctly output post-processed frames to an external target:
```javascript
// Inside renderer
if (isRTT && target) {
    renderer.setRenderTarget(target);
    composer.renderToScreen = true; // Use target as 'screen'
    composer.render(dt);
    renderer.setRenderTarget(null);
}
```

### 3. Aspect Ratio Management
Diegetic screens typically have fixed UV coordinates. When the window is resized, the RTT target size must be adjusted or the camera aspect ratio must be locked to prevent stretching.
- **Lock Camera Aspect**: `camera.aspect = screenWidth / screenHeight`
- **Dynamic Resizing**: Update `rttTarget.setSize()` on window resize.

### 4. Common Troubleshooting
- **Black Screen**: Ensure `target instanceof THREE.WebGLRenderTarget` is checked before binding. Passing a boolean often causes silently failing WebGL states.
- **Flickering**: Ensure `composer.renderToScreen` is toggled correctly; if false, it may bypass the target.
- **Color Space**: Always set `texture.colorSpace = THREE.SRGBColorSpace` and `texture.flipY = false` for GLB-based texture mapping.
