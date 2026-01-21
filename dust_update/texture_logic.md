# Procedural Dust Texture Logic

The texture will be a 16x16 `DataTexture`. 

## Right Triangle Mapping (Deterministic)

We define a right triangle inside the 16x16 grid:
- Vertex A: (2, 2)
- Vertex B: (14, 2)
- Vertex C: (2, 14)

For each pixel (px, py):

1. **Inside Check**: Use barycentric coordinates or simple bounds for a right triangle.
   - If `px >= 2 && py >= 2 && (px + py) <= 16`: Inside.
   - Else: Outside (Transparent/Black).

2. **Encoding**:
   - **R (Albedo)**: 0.0 (Pitch Black).
   - **G (Reflectivity)**: Edge detection. 
     - Distance to edges `x=2`, `y=2`, and `x+y=16`.
     - If distance < 1px: value = 0.8 to 1.0 (Mirror Edge).
     - If distance > 2px: value = 0.1 (Flat interior).
   - **B (Roughness/Dispersion)**:
     - 0.5 + 0.5 * stochastic_noise (per-pixel jitter).
   - **A (Alpha)**: 1.0 inside, 0.0 outside.

This ensures a sharp, deterministic triangle with a physical edge glint.
