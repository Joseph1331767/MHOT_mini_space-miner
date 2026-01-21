export const DUST_VERTEX = `
    attribute vec3 aSpawnPos;
    attribute float aPhase;
    attribute vec3 aRotationAxis;
    attribute float aScale;
    attribute float aLayer;

    uniform float uTime;
    uniform vec2 uShipPos;
    uniform float uRadiusScalar;
    uniform float uSizeScalar;
    uniform float uDensityScalar;
    uniform float uViewRadius;

    varying vec3 vWorldPos;
    varying float vLayer;
    varying vec2 vUv;
    varying mat3 vRotation;
    varying float vVisibility;

    // --- 3D ROTATION HELPER ---
    mat3 rotationMatrix(vec3 axis, float angle) {
        axis = normalize(axis);
        float s = sin(angle);
        float c = cos(angle);
        float oc = 1.0 - c;
        
        return mat3(
            oc * axis.x * axis.x + c,           oc * axis.x * axis.y - axis.z * s,  oc * axis.z * axis.x + axis.y * s,
            oc * axis.x * axis.y + axis.z * s,  oc * axis.y * axis.y + c,           oc * axis.y * axis.z - axis.x * s,
            oc * axis.z * axis.x - axis.y * s,  oc * axis.y * axis.z + axis.x * s,  oc * axis.z * axis.z + c
        );
    }

    // Procedural Density Math
    float getDensity(vec2 p) {
        // High density at origin
        float distOrigin = length(p);
        float originBias = (distOrigin < 1000.0) ? (1.0 - distOrigin / 1000.0) * 1.5 : 0.0;

        float p1 = sin(p.x * 0.001) * cos(p.y * 0.001);
        float p2 = sin(p.x * 0.0003 + p.y * 0.0002) * 0.5;
        float p3 = cos(p.x * 0.0005 - p.y * 0.0004) * 0.3;
        return (p1 + p2 + p3 + 1.0) * 0.5 + originBias;
    }

    void main() {
        vLayer = aLayer;
        vUv = position.xy + 0.5; 

        // 1. DYNAMIC ROTATION
        // aPhase is now updated in JS for absolute rotation control
        mat3 rot = rotationMatrix(aRotationAxis, aPhase);
        vRotation = rot;

        // 2. DENSITY MASKING (Stochastic Spawn/Cull)
        // Only visible if density is high enough for this specific particle's ID
        float d = getDensity(aSpawnPos.xy);
        float threshold = fract(aPhase * 87.654); // Deterministic "ID-based" random
        
        float vis = 1.0;
        if (d * uDensityScalar < threshold * 0.8) vis = 0.0;

        // Radial Shell (Independent of sub-pixel zoom multiplier)
        float distToShip = distance(aSpawnPos.xy, uShipPos);
        float ringMin = 15.0; // Match ship collision radius
        float ringMax = uViewRadius * uRadiusScalar;
        
        vis *= smoothstep(ringMin - 5.0, ringMin, distToShip);
        vis *= (1.0 - smoothstep(ringMax - 200.0, ringMax, distToShip));
        
        vVisibility = vis;

        // 4. POSITION & DEPTH
        float z = (aLayer - 2.0) * 80.0;
        vec3 worldPos = vec3(aSpawnPos.xy, z);
        
        // Final position
        vec3 localPos = rot * (position * aScale * uSizeScalar);
        vec4 mvPosition = modelViewMatrix * vec4(worldPos + localPos, 1.0);
        
        vWorldPos = worldPos;
        gl_Position = projectionMatrix * mvPosition;
    }
`;

export const DUST_FRAGMENT = `
    varying vec3 vWorldPos;
    varying float vLayer;
    varying vec2 vUv;
    varying mat3 vRotation;
    varying float vVisibility;

    uniform vec3 uLightPos;
    uniform float uLightIntensity;
    uniform float uGlintStrength;
    uniform sampler2D uDustMap;
    uniform float uTime;
    uniform float uLightDecay;
    uniform float uSpotActive;
    uniform vec2 uSpotDir;
    uniform float uSpotIntensity;
    uniform float uSpotCosCutoff;
    uniform float uSpotRange;
    uniform float uSpotDecay;

    void main() {
        if (vVisibility < 0.01) discard;
        vec4 dustData = texture2D(uDustMap, vUv);
        if (dustData.a < 0.1) discard;

        // Surface Normal
        vec3 normal = normalize(vRotation * vec3(0.0, 0.0, 1.0));
        
        vec3 lightVector = uLightPos - vWorldPos;
        float distToLight = length(lightVector);
        vec3 lightDir = normalize(lightVector);
        
        float NoL = dot(normal, lightDir);
        
        float reflectivity = dustData.g; 
        float flicker = 0.7 + 0.5 * sin(uTime * 15.0 + vWorldPos.x * 0.2);
        
        // Specular highlight (glitters)
        float specular = pow(max(0.0, abs(NoL)), 24.0) * reflectivity * flicker * uGlintStrength;
        
        // Rim highlight 
        float rim = pow(1.0 - abs(NoL), 4.0) * reflectivity * 0.5;
        
        // Physics-inspired Falloff
        // k is a normalization factor to keep light useful at ~1000 units
        float k = 0.0000005; 
        if (uLightDecay > 1.9 && uLightDecay < 2.1) k = 0.0000005; // Standard Inverse Square
        else if (uLightDecay < 1.1) k = 0.001; // Linear-ish
        
        float lightFactor = uLightIntensity / (1.0 + pow(distToLight, uLightDecay) * k);
        
        // --- SPOT LIGHT CALCULATION ---
        if (uSpotActive > 0.5) {
            vec2 toParticle = normalize(vWorldPos.xy - uLightPos.xy);
            float cosAngle = dot(toParticle, uSpotDir);
            
            if (cosAngle > uSpotCosCutoff - 0.1 && distToLight < uSpotRange) {
                // Smooth cone edge: fades as it approaches the cutoff
                float spotEffect = smoothstep(uSpotCosCutoff - 0.05, uSpotCosCutoff, cosAngle);
                
                // Range falloff
                float rangeFalloff = 1.0 - smoothstep(uSpotRange * 0.5, uSpotRange, distToLight);
                
                float k_spot = 0.0000005;
                if (uSpotDecay < 1.1) k_spot = 0.001; 

                lightFactor += (uSpotIntensity * spotEffect * rangeFalloff) / (1.0 + pow(distToLight, uSpotDecay) * k_spot);
            }
        }
        
        // Final Albedo & Specular depend on lightFactor
        vec3 albedo = vec3(dustData.r / 255.0) * vVisibility * 2.5 * lightFactor; 
        vec3 specColor = vec3(0.5, 0.9, 1.0);
        
        vec3 finalRGB = albedo + specColor * (specular + rim) * lightFactor * 25.0;
        
        // Alpha: Linked to lightFactor (fades in dark)
        float alpha = vVisibility * (specular * 35.0 + 0.35) * dustData.a * lightFactor;
        
        gl_FragColor = vec4(finalRGB, alpha);
    }
`;
