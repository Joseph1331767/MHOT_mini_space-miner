## Root Cause Analysis

### 1. THE SMOKING GUN: Zoom Multiplier vs. World Units
- **The Bug**: `renderer.js` passes `this.camera.zoom` (which defaults to `1.0`) to the shader's `uZoom` uniform.
- **The Interaction**:
    - Shader code: `float ringMax = (uZoom * 0.8) * uRadiusScalar;`
    - Result: `ringMax = 1.0 * 0.8 * 1.0 = 0.8 world units`.
- **The Culling**: The system also has `ringMin = 50.0`.
- **Final Result**: The shader calculates that dust only exists between 50 and 0.8 units from the ship. This is impossible. **Every single particle is being culled to zero visibility.**

### 2. SECONDARY BUG: Missing geometry.instanceCount
- **The Bug**: `InstancedBufferGeometry` is being used with a standard `THREE.Mesh`. 
- **The Interaction**: Unlike `InstancedMesh`, `Mesh` + `InstancedBufferGeometry` requires the developer to manually set `geometry.instanceCount`. 
- **Final Result**: The draw call is likely drawing 0 instances because `instanceCount` was never initialized.

### 3. THE BACK-FACE CULLING BLINDSPOT
- **The Bug**: `ShaderMaterial` defaults to `THREE.FrontSide`. 
- **The Interaction**: The triangles have a stochastic 3D spin. Statistically, 50% of the triangles are "back-facing" the camera at any given moment.
- **Final Result**: Only half the potential triangles are rendered, and they "pop" out of existence as they rotate.

### 4. SUB-PIXEL INVISIBILITY
- **The Bug**: 1% of the ship (60 units) is 0.6 units.
- **The Interaction**: At current camera zoom (2000 units vertical), 0.6 units is ~0.3 pixels wide. 
- **Final Result**: Even with `AdditiveBlending`, a 0.3-pixel triangle is almost entirely culled by the GPU's rasterizer. They simply don't generate enough fragments to be seen.

### 5. ADDITIVE BLENDING ON BLACK
- **The Bug**: Using `AdditiveBlending` with dark albedo and low alpha.
- **The Interaction**: `finalRGB = albedo`. If `albedo` is dim (0.1 range) and `alpha` is low (0.2 range), the resulting added color is `0.02`. 
- **Final Result**: On a 0-255 scale, that's level 5 brightness. Most monitors will display this as perfect black.

## Conclusion
The dust isn't just "small" or "sparse"—it is mathematically prevented from rendering by the zoom/radius conflict and the missing instance count.
