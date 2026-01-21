import * as THREE from 'three';


export function shortestAngleDist(a, b) {
    let diff = (b - a + Math.PI) % (2 * Math.PI) - Math.PI;
    return diff < -Math.PI ? diff + 2 * Math.PI : diff;
}

export const ASTEROID_UNIFORMS = `
    uniform sampler2D uHeightMap;
    uniform sampler2D uSphereBase;
    uniform float uHeightStrength;
    uniform float uSphereStrength;
    uniform vec3 uLightPos;
    uniform vec3 uAsteroidPos;
    uniform float uRadius;
    uniform float uRotation;
    uniform float uLayer;
    uniform float uShadowCutoff;
    uniform float uShadowSoftness;
    uniform float uVirtualDist;
    uniform sampler2D uOcclusionMask;
    uniform float uLightAngle;
`;



export const ASTEROID_FRAGMENT_INJECTION = `
    // --- VOLUMETRIC & OCCLUSION LOGIC (Phase 3.25) ---
    float h = texture2D(uHeightMap, vUv).r;
    float baseH = texture2D(uSphereBase, vUv).r;

    // 1. Reconstruct Fragment World Position
    vec2 uvCentered = vUv - 0.5;
    float c = cos(uRotation);
    float s = sin(uRotation);
    vec2 rotatedOffset = vec2(
        uvCentered.x * c - uvCentered.y * s,
        uvCentered.x * s + uvCentered.y * c
    ) * uRadius; 
    
    vec3 fragWorldPos = vec3(uAsteroidPos.xy + rotatedOffset, 0.0);

    // 1.5 PHASE 3.25: ORIENTATION ISOLATED OCCLUSION
    float cosA = cos(uRotation - uLightAngle);
    float sinA = sin(uRotation - uLightAngle);
    mat2 rot = mat2(cosA, sinA, -sinA, cosA);
    vec2 maskUv = rot * (vUv - 0.5) * 0.95 + 0.5;
    float occ = texture2D(uOcclusionMask, maskUv).r;

    // 2. VIRTUAL LIGHT PERSPECTIVE
    vec3 shipToAst = uAsteroidPos - uLightPos;
    vec3 virtualShipPos = uAsteroidPos - normalize(shipToAst) * (uRadius * uVirtualDist); 
    vec3 lightDir = normalize(virtualShipPos - fragWorldPos);

    // 3. Reconstruct World-Space Normal
    vec2 nXY_local = uvCentered * 2.0;
    float distSq = dot(nXY_local, nXY_local);
    float nZ = sqrt(max(0.001, 1.0 - distSq));
    vec3 sphereNormalWorld = vec3(
        nXY_local.x * c - nXY_local.y * s,
        nXY_local.x * s + nXY_local.y * c,
        nZ
    );

    // 4. Shadow Logic
    float dotL = dot(normalize(sphereNormalWorld), lightDir);
    float shadow = smoothstep(-uShadowSoftness, uShadowSoftness, dotL - uShadowCutoff);

    if (uLayer < 0.5) { 
            shadow = smoothstep(-0.4, 0.4, dotL + 0.2); 
    } else if (abs(uLayer - 1.0) < 0.1) {
            shadow = smoothstep(-uShadowSoftness, uShadowSoftness, dotL - uShadowCutoff);
    } else if (abs(uLayer - 2.0) < 0.1) {
            float rim = pow(1.0 - max(0.0, nZ), 4.0);
            shadow = rim * smoothstep(-0.1, 0.2, dotL) * 2.5; 
    } 
    
    // 5. Final Composite Mask
    float detail = h * uHeightStrength;
    float shape = baseH * uSphereStrength; 
    float maskFactor = (uLayer < 0.5) ? 1.0 : occ;

    /*
    // --- SPOT LIGHT LOGIC ---
    float spotMultiplier = 0.0;
    if (uSpotActive > 0.5) {
        vec2 toFrag = normalize(fragWorldPos.xy - uLightPos.xy);
        float cosAngle = dot(toFrag, uSpotDir);
        
        if (cosAngle > uSpotCosCutoff - 0.1) {
            float spotEffect = smoothstep(uSpotCosCutoff - 0.05, uSpotCosCutoff, cosAngle);
            float distToLight = length(uLightPos - fragWorldPos);
            float rangeFalloff = 1.0 - smoothstep(uSpotRange * 0.5, uSpotRange, distToLight);
            
            // Apply the same shadowing to the spotlight for consistency
            float k_spot = 0.0000005;
            if (uSpotDecay < 1.1) k_spot = 0.001; 
            
            spotMultiplier = (uSpotIntensity * spotEffect * rangeFalloff * shadow) / (1.0 + pow(distToLight, uSpotDecay) * k_spot);
        }
    }
    */
    float spotMultiplier = 0.0; // Disabled as we use native THREE.SpotLight

    float finalMultiplier = (shadow + spotMultiplier) * (detail + shape + 0.01) * maskFactor; 

    diffuseColor.rgb *= finalMultiplier;
    totalEmissiveRadiance *= finalMultiplier;
    reflectedLight.directDiffuse *= finalMultiplier;
    reflectedLight.directSpecular *= finalMultiplier;
    reflectedLight.indirectDiffuse *= finalMultiplier;
    reflectedLight.indirectSpecular *= finalMultiplier;
`;
