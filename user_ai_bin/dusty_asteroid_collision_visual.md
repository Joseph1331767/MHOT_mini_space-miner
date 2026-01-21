# DUST UPDATE REPORT — Asteroid Imposters (Normal-Offset Overlay)

---

## ☐ GOAL

- ☐ Believable stochastic dust on asteroid imposters  
- ☐ Visible thickness at silhouette edges  
- ☐ Dust rolls, peels, and ejects on impact  
- ☐ Reveals underlying asteroid material  
- ☐ No granular physics simulation  
- ☐ Scales to large asteroid counts  

---

## ☐ ASSET ARCHITECTURE

### ☐ Base Asteroid Imposter
- ☐ Immutable PBR material (rock / metal)
- ☐ Full albedo, normal, roughness
- ☐ Never modified by dust logic
- ☐ Handles transforms (position, rotation, spin)

### ☐ Dust Overlay Imposter
- ☐ Same shape and orientation as base
- ☐ Offset **outward along surface normals**
  - ☐ Offset magnitude: **1–3% of asteroid radius**
  - ☐ Never use uniform scaling
- ☐ Fully mutable surface state
- ☐ Alpha-masked

---

## ☐ DUST OVERLAY MATERIAL (IDLE STATE)

- ☐ Albedo
  - ☐ Lighter / desaturated dust tint
- ☐ Roughness
  - ☐ Higher than base asteroid
- ☐ Normals
  - ☐ Softened base normals
  - ☐ Added micro-noise for grain
- ☐ Alpha
  - ☐ Procedural, patchy coverage
  - ☐ Stochastic per-asteroid seed

**Result:**  
- ☐ Reads as thin regolith coating  
- ☐ Convincing silhouette thickness (≤ ~20–30 cm implied)

---

## ☐ DEPTH & RENDERING SAFEGUARDS

- ☐ Apply depth bias or polygon offset
- ☐ OR render dust overlay after base imposter
- ☐ Feather alpha near silhouettes
- ☐ Clamp edge normal deviation (≤ ~10–15°)
- ☐ Prevent z-fighting and halo artifacts

---

## ☐ IMPACT EVENT HANDLING

**Inputs**
- ☐ Impact point **P**
- ☐ Surface normal **N**
- ☐ Impact direction **I**

Impact triggers a **radial dust-update wave** affecting the dust overlay only.

---

### ☐ PHASE 1 — ROLL / SHEAR (0–150 ms)

- ☐ Expanding radial mask
- ☐ Increase roughness in mask region
- ☐ Slight albedo darkening
- ☐ Directionally biased normal noise (tangential)
- ☐ Dust appears to roll / bunch along surface

---

### ☐ PHASE 2 — PEEL / LIFT (150–400 ms)

- ☐ Continue radial expansion
- ☐ Reduce dust alpha toward 0
- ☐ Tilt rim normals outward (fake crater rim)
- ☐ Center fully cleared
- ☐ Base imposter revealed
- ☐ Local silhouette thickness collapses

---

### ☐ PHASE 3 — EJECTION (LEADING EDGE ONLY)

- ☐ Spawn real dust particles at mask front
- ☐ Compute tangential direction:
