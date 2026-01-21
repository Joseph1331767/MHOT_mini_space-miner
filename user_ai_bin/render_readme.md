# Volumetric Rendering & Layered Lighting: Technical Manifest

This document serves as the "Source of Truth" for the overhull rendering system. It documents the technical requirements, the hurdles overcome, and the final architectural solutions implemented to achieve high-fidelity 3D volumetrics using 2D sprites.

## 1. Core Objectives
- **3D from 2D**: Transform flat asteroid sprites into shaded, spherical volumes using world-space normals.
- **Orientation Isolation**: Shadows must remain locked to the light source regardless of the asteroid's rotation/spin.
- **Absolute Darkness**: Regions in shadow MUST be pitch-black ($0,0,0$), blocking all emissive, specular, and ambient light.
- **Atmospheric Depth**: Three distinct layers (Deep, Mid, Top) with unique shading behaviors and physical Z-depths.

---

## 2. Technical Hurdles & Solutions

### A. The "Washed Out" Shadow Problem
**Issue**: As the player moved farther from an asteroid, the light vector flattened, causing the shadow terminator to disappear or become "flat".
**Solution: Virtual Light Perspective**
We calculate a `virtualShipPos` much closer to the asteroid along the true light vector:
```glsl
vec3 shipToAst = uAsteroidPos - uLightPos;
vec3 virtualShipPos = uAsteroidPos - normalize(shipToAst) * (uRadius * uVirtualDist); 
vec3 lightDir = normalize(virtualShipPos - fragWorldPos);
```
This preserves a dramatic "terminator" line regardless of the ship's world distance.

### B. Shadow-Rotation Coupling
**Issue**: Standard UV-based sampling causes the shadow to spin with the asset (the "Pizza Box" effect).
**Solution: Orientation Isolation**
In the shader, we perform a reverse-rotation on the UVs sampled for the Occlusion Mask using the calculated light angle ($uRotation - uLightAngle$):
```glsl
float cosA = cos(uRotation - uLightAngle);
float sinA = sin(uRotation - uLightAngle);
mat2 rot = mat2(cosA, sinA, -sinA, cosA);
vec2 maskUv = rot * (vMapUv - 0.5) * 0.95 + 0.5;
float occ = texture2D(uOcclusionMask, maskUv).r;
```
Result: The rock can spin at 1000 RPM, but the shadow stays stationary.

### C. Light Leaking (Emissive/Ambient)
**Issue**: Even in "shadow", the emissive map and ambient light were causing the back side to glow.
**Solution: Hard Master Masking (Hard Kill Switch)**
We calculate a `finalMultiplier` and aggressively multiply EVERY component of the lighting pipeline before final output:
```glsl
diffuseColor.rgb *= finalMultiplier;
totalEmissiveRadiance *= finalMultiplier;
reflectedLight.directDiffuse *= finalMultiplier;
reflectedLight.directSpecular *= finalMultiplier;
reflectedLight.indirectDiffuse *= finalMultiplier;
reflectedLight.indirectSpecular *= finalMultiplier;
```

### D. The "Moon" Aesthetic
**Issue**: Shading alone felt too "clean".
**Solution: Crescent Occlusion Mask**
A procedurally generated 512x512 mask with a noisy, soft edge. It acts as a "Smart Occlusion" lookup, paired with a mathematically accurate spherical height map ($val = \sqrt{1.0 - distSq}$).

---

## 3. Layer Architecture (Z-Order)

| Layer | Z-Depth | Role | Shading Logic |
| :--- | :--- | :--- | :--- |
| **0 (Deep)** | -20 | Background | Bypasses crescent occlusion for a distant, smooth look. |
| **1 (Mid)** | 0 | Interactive | **Primary volumetric layer.** High-contrast crescent occlusion. |
| **Ship (Player)**| 10 | Player | Standard Three.js PBR lighting. |
| **2 (Top)** | 30 | Foreground | Rendered above player. Uses "Faked Light Z" to preserve highlight while player is underneath. |

---

## 4. Key Shader Uniforms
- `uVirtualDist`: Controls how dramatic the shadow curve is.
- `uShadowCutoff`: Shifts the terminator line (compensated by ship distance).
- `uShadowSoftness`: Organic transition width.
- `uSphereStrength`: Dynamic scaling of the spherical height based on asset radius.

---

> [!IMPORTANT]
> **Maintainance Note**: Layer 1 logic is considered "Locked". Before modifying the shader, refer to the `// PHASE 3.25 COMPLETE` comments in `renderer.js`. Do not change the `lights_fragment_begin` hook without verifying mask pluralization.
