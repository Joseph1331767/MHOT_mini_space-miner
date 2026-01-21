/**
 * ZlusionShader.js
 * 
 * Provides the GLSL chunks required to implement Zlusion in any WebGL shader.
 * Updated to support Baking-Pipeline (Baked Strip Width, Emissive Data Texture).
 */

export const ZlusionShader = {

    /**
     * Standard Uniforms definition.
     */
    uniforms: {
        u_data: { value: null },      // The packed Emissive Texture (RGBA8)
        u_angle: { value: 0.0 },      // 0.0 to 1.0 (or more)
        u_imageWidth: { value: 512 }, // Width of the source image
        u_stripWidth: { value: 1.0 }, // Width of a simulation strip (Might be #defined if baked)
        u_warpCol: { value: 1.0 },    // Column stretch factor
        u_mirror: { value: 0.5 },     // Mirror oscillation (0.5 = Full flip)
        u_loopMode: { value: 1 },     // 0=Loop, 1=PingPong, 2=Clamp
        u_slopeStrength: { value: 0.5 }, // Strength of profile derivatives (Reduced to minimize artifacts)
        u_useProfiles: { value: false }, // Toggle for dynamic profile distortion
        u_axisOffset: { value: 0.0 },    // Vertical offset for the rotation axis
        u_globalMaxRadius: { value: 1.0 }, // The maximum radius found in the asteroid
        u_flipY: { value: true },        // Toggle for Y-axis inversion
        u_blendMode: { value: 2 },        // 0=Step, 1=Linear, 2=Smoothstep
    },

    /**
     * Vertex Shader Chunks
     */
    vertex: `
        varying vec2 v_zlusionUV;
        void zlusion_setup(vec2 uv) {
            v_zlusionUV = uv;
        }
    `,

    /**
     * Fragment Shader Source
     */
    fragment: `
        // --- ZLUSION CORE START ---
        varying vec2 v_zlusionUV;
        uniform sampler2D u_data;
        uniform float u_angle;
        uniform float u_imageWidth;
        uniform float u_stripWidth;
        uniform float u_warpCol;
        uniform float u_mirror;
        uniform int u_loopMode; // 0=Loop, 1=PingPong, 2=Clamp
        uniform int u_blendMode; // 0=Step, 1=Linear, 2=Smoothstep
        uniform float u_slopeStrength; // Strength of silhouette-based derivatives
        uniform float u_axisOffset;    // Vertical offset for the rotation axis
        uniform float u_globalMaxRadius; // The maximum radius found in the asteroid
        uniform bool u_useProfiles;    // Toggle for dynamic profile distortion
        uniform bool u_flipY;          // Toggle for Y-axis inversion

        #ifndef PI
        #define PI 3.14159265
        #endif

        struct ZlusionResult {
            vec2 uv;       // The transformed UV to sample from your texture
            bool discardPixel; // True if outside the physical volume
            vec3 debugColor;   // For visualization
            bool isBackwards;  // True if in the return phase of PingPong
            vec2 geoAngles;    // x=theta (Vertical/Rolling), y=phi (Horizontal/Static)
        };

        // Helper: Apply the geometric curvature to a tangent-space normal
        vec3 zlusion_applyCurrentNormal(vec3 localNormal, vec2 geoAngles) {
            float theta = geoAngles.x;
            float phi = geoAngles.y;

            // 1. Apply Horizontal Curvature (Rotate around Y)
            float cp = cos(phi);
            float sp = sin(phi);
            vec3 n_h = vec3(
                localNormal.x * cp + localNormal.z * sp,
                localNormal.y,
                -localNormal.x * sp + localNormal.z * cp
            );

            // 2. Apply Vertical/Rolling Curvature (Rotate around X)
            float ct = cos(theta);
            float st = sin(theta);
            
            return vec3(
                n_h.x,
                n_h.y * ct - n_h.z * st,
                n_h.y * st + n_h.z * ct
            );
        }

        // Helper to fetch data for a specific strip index
        // Data Texture is 2 pixels high. All pixels Opaque (A=255).
        // Row0: R=TopH, G=TopL, B=HeightH, A=255
        // Row1: R=HeightL, G=Bias, B=Dev, A=255
        vec4 getDataForStrip(float index, float numStrips) {
            float stripU = (index + 0.5) / numStrips;
            
            // Sample centers of Row 0 and Row 1
            vec4 row0 = texture2D(u_data, vec2(stripU, 0.25));
            vec4 row1 = texture2D(u_data, vec2(stripU, 0.75));

            // Decode 16-bit Top (Row0.RG)
            float val16_top = (row0.r * 255.0 * 256.0) + (row0.g * 255.0);
            float top = val16_top / 65535.0;
            
            // Decode 16-bit Height (Row0.B + Row1.R)
            float val16_h = (row0.b * 255.0 * 256.0) + (row1.r * 255.0);
            float height = val16_h / 65535.0;

            float bias = row1.g;
            float dev = row1.b;

            return vec4(top, height, bias, dev);
        }

        ZlusionResult zlusion_compute(vec2 inputUV) {
            ZlusionResult res;
            res.discardPixel = false;
            res.debugColor = vec3(0.0);

            float u = inputUV.x;
            float v = u_flipY ? (1.0 - inputUV.y) : inputUV.y;

            // 1. Strip Calculation
            float numStrips = u_imageWidth / u_stripWidth;
            float rawIndex = u * numStrips;
            float indexFloor = floor(rawIndex);
            
            // 2. Fetch Data (Interpolated)
            vec4 data;
            
            // Use Linear for now as default if not stepping
            // For RGBA8 texture, we get interpolated values automatically if filter is Linear?
            // Actually u_data is often set to NEAREST to prevent bleeding between strips if we want hard edges.
            // But if we want smooth strip transitions, we use Linear on Texture?
            // Let's assume u_blendMode handles logic.
            
            if (u_blendMode == 0) {
                // STEP (Nearest)
                data = getDataForStrip(indexFloor, numStrips);
            } else {
                // Manual interpolation
                float interpPos = rawIndex - 0.5;
                float iDown = floor(interpPos);
                float iUp = iDown + 1.0;
                float fraction = fract(interpPos);
                
                vec4 dataA = getDataForStrip(iDown, numStrips);
                vec4 dataB = getDataForStrip(iUp, numStrips);
                
                float blendT = fraction;
                if (u_blendMode == 2) {
                    blendT = fraction * fraction * (3.0 - 2.0 * fraction); // Smoothstep
                }
                data = mix(dataA, dataB, blendT);
            }

            // Decode Data (RGBA8 -> Floats 0..1)
            // R=Top, G=Height, B=Bias, A=Deviation
            // GLTF UVs are Top-Down (0=Top).
            // data.r is distance from Top. So top = data.r.
            
            float top = data.r;
            float height = data.g;
            // Bias (offset). Analyzer: 0.5 is center. 
            // In Top-Down, +Offset means Shift Down.
            // Shader 'axisY' logic below expects 0.5 to be center.
            
            float density = data.a;

            // Check if strip is empty
            if (height <= 0.001) {
                res.discardPixel = true;
                return res;
            }

            // 2b. Calculate Slopes
            vec4 dataL = getDataForStrip(indexFloor - 1.0, numStrips);
            vec4 dataR = getDataForStrip(indexFloor + 1.0, numStrips);
            
            if (dataL.g <= 0.001) dataL = data;
            if (dataR.g <= 0.001) dataR = data;

            // Top-Down Slopes
            // If R is lower (larger Y) than L, slope is positive/negative?
            // Let's stick to dTop = (R - L).
            float topL = dataL.r; 
            float botL = topL + dataL.g;
            float topR = dataR.r; 
            float botR = topR + dataR.g;
            
            float dTop = (topR - topL) * 0.5;
            float dBot = (botR - botL) * 0.5;
            
            float stripV = (v - top) / height; 
            float currentSlope = mix(dTop, dBot, stripV);
            // In Top-Down, positive slope means "Down and to the Right".
            // In Spherical, we want Phi Delta.
            currentSlope *= u_slopeStrength * 10.0;

            // 3. Mirror / Wobble Calculation
            float localCenter = top + height * 0.5;
            float axisY = 0.5 + u_axisOffset;
            float distFromAxis = localCenter - axisY;
            
            // Wobble: oscillations.
            float wobble = distFromAxis * cos(u_angle * 4.0 * PI * u_mirror);
            float shiftedCenter = axisY + wobble;

            float currentTop = shiftedCenter - height * 0.5;
            float currentBottom = shiftedCenter + height * 0.5;

            // 4. Bounds Check (With Seam Tolerance)
            // We allow a small epsilon overlap to prevent "dark cracks".
            // 2px padding = ~0.004. We strictly limit to that safety zone.
            float epsilon = 0.004; 
            
            if (v < currentTop - epsilon || v > currentBottom + epsilon) {
                res.discardPixel = true;
                return res;
            }

            // 5. Spherical Mapping
            float distTop = abs(currentTop - 0.5);
            float distBot = abs(currentBottom - 0.5);
            float maxRadius = max(distTop, distBot);
            
            // --- STABLE GEOMETRY DISTORTION ---
            float radialNormalTilt = 0.0;
            float flowDistortion = 0.0;

            if (u_useProfiles) {
                float dev = (data.a - 0.5) * 1.0 + 1.0;
                
                // y_approx (Normalized -1..1). v=0 -> y=1?
                // Top-Down: v=0 (Top) should correspond to Sphere Top (+Y or -Y?).
                // Usually Sphere Top is +Y.
                // So v=0 -> y=1.
                // y = - (v - 0.5) * 2.0 ?
                // Let's use standard logic: y_approx relative to maxRadius
                float y_approx = -(v - 0.5) / maxRadius;
                
                float theta_approx = asin(clamp(y_approx, -0.999, 0.999));
                float vWeight = abs(cos(theta_approx)); 

                float devL = (dataL.a - 0.5) * 1.0 + 1.0;
                float devR = (dataR.a - 0.5) * 1.0 + 1.0;
                
                float dRadius = (devR - devL) * 0.5;
                radialNormalTilt = atan(dRadius * vWeight * u_slopeStrength * 5.0);

                flowDistortion = (1.0 - dev) * 0.3 * vWeight;
            }

            // --- LOCAL-CENTER MAPPING ---
            // Extend the mathematical sphere radius slightly to cover the epsilon tolerance.
            // This prevents y_local from hitting 1.0 (clamping) during the overlap,
            // allowing the texture to flow naturally into the padding pixels instead of stretching.
            float localRadius = height * 0.5 + epsilon;
            // y_local: +1 at Top, -1 at Bottom.
            // v is smaller at Top. shiftedCenter is center.
            // (shiftedCenter - v) is positive at Top.
            float y_local = (shiftedCenter - v) / localRadius;
            float theta = asin(clamp(y_local, -0.9999, 0.9999));

            theta += flowDistortion;
            
            float x_spherical = (u - 0.5) * 2.0;
            x_spherical = clamp(x_spherical, -0.99, 0.99);
            float phiBase = asin(x_spherical);
            
            float phiDelta = atan(currentSlope);
            float phi = phiBase + phiDelta + radialNormalTilt;

            res.geoAngles = vec2(theta, phi);
            
            // 6. Apply Rotation
            float finalTheta = theta + (u_angle * 2.0 * PI);

            // 7. Loop Logic
            float normalizedTheta = (finalTheta / PI) + 0.5;
            float sampledV = 0.0;
            res.isBackwards = false;

            if (u_loopMode == 0) {
                sampledV = fract(normalizedTheta);
            } else if (u_loopMode == 1) {
                float cycle = fract(normalizedTheta * 0.5);
                sampledV = 1.0 - abs(cycle * 2.0 - 1.0);
                if (cycle > 0.5) res.isBackwards = true;
            } else {
                sampledV = clamp(normalizedTheta, 0.0, 1.0);
            }

            // 8. Final UV
            // We must map back using the RAW top/height because the texture is untransformed
            float rawTexTop = data.r; 
            // Wait, top = 1.0 - rawTop - h
            // UV.y=0 is Top. UV.y=1 is Bottom.
            // Texture is defined from Top down usually.
            // If data.r = 0.1, it starts 10% from top.
            // So uv.y = 0.1 + sampledV * height.
            // Yes.
            // Clamp: Allow sampling slightly outside the strip (utilizing the 2px padding).
            // Range [-0.003, 1.003] covers ~1.5px. safe within the 2px padding.
            sampledV = clamp(sampledV, -0.003, 1.003);

            res.uv = vec2(u, rawTexTop + sampledV * height);
            
            return res;
        }
        // --- ZLUSION CORE END ---
    `
}
