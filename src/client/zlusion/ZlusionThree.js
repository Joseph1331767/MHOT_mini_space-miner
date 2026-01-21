/**
 * ZlusionThree.js
 * 
 * A Three.js helper to inject Zlusion logic into standard materials.
 * Handles "vUv Shadowing" to ensure all internal Three.js chunks (albedo, normals, lighting)
 * automatically use the warped coordinates.
 */

import { ZlusionShader } from './ZlusionShader.js';

export const ZlusionThree = {

    /**
     * Injects Zlusion logic into a Three.js material.
     * 
     * @param {THREE.Material} material - The material to upgrade.
     * @param {Object} options - Configuration and initial textures.
     */
    apply(material, options = {}) {
        // 1. Prepare Uniforms
        const zlusionUniforms = {};
        for (const key in ZlusionShader.uniforms) {
            zlusionUniforms[key] = { value: ZlusionShader.uniforms[key].value };
        }

        if (options.dataTexture) zlusionUniforms.u_data.value = options.dataTexture;
        if (options.flipY !== undefined) zlusionUniforms.u_flipY.value = options.flipY;
        if (options.imageWidth) zlusionUniforms.u_imageWidth.value = options.imageWidth;
        if (options.axisOffset) zlusionUniforms.u_axisOffset.value = options.axisOffset;

        material.onBeforeCompile = (shader) => {
            // Merge uniforms
            Object.assign(shader.uniforms, zlusionUniforms);

            // 2. Vertex Shader: Provide the unwarped UV
            shader.vertexShader = shader.vertexShader.replace(
                '#include <uv_pars_vertex>',
                `#include <uv_pars_vertex>\nvarying vec2 v_zlusionUV;`
            ).replace(
                '#include <uv_vertex>',
                `#include <uv_vertex>\nv_zlusionUV = uv;`
            );

            // 3. Fragment Shader: Inject Core Logic and Shadow vUv
            // Strip the internal varying declaration to avoid collisions
            const fragCore = ZlusionShader.fragment.replace(/varying vec2 v_zlusionUV;/g, '// shad-sync');

            shader.fragmentShader = shader.fragmentShader.replace(
                '#include <uv_pars_fragment>',
                `#include <uv_pars_fragment>\nvarying vec2 v_zlusionUV;\n${fragCore}`
            ).replace(
                /void\s+main\s*\(\s*\)\s*\{/g,
                `void main() {
                    ZlusionResult zRes = zlusion_compute(v_zlusionUV);
                    vec2 vWRP = zRes.uv;
                    #define vUv vWRP
                    #define vMapUv vWRP
                    #define vAlphaMapUv vWRP
                    #define vEmissiveMapUv vWRP
                    #define vSpecularMapUv vWRP
                    #define vRoughnessMapUv vWRP
                    #define vMetalnessMapUv vWRP
                    #define vNormalMapUv vWRP
                    if (zRes.discardPixel) discard;`
            ).replace(
                '#include <normal_fragment_maps>',
                `#ifdef USE_NORMALMAP
                    vec3 mapN = texture2D( normalMap, vWRP ).xyz * 2.0 - 1.0;
                    mapN.xy *= normalScale;
                    
                    // Apply Zlusion curvature (Rotates the tangent normal)
                    vec3 curvedN = zlusion_applyCurrentNormal(mapN, zRes.geoAngles);
                    
                    // Robust Manual TBN (Bypassing perturbNormal2Arb signature issues)
                    // We use the STABLE v_zlusionUV for derivatives to avoid seams.
                    vec3 q0 = dFdx( -vViewPosition.xyz );
                    vec3 q1 = dFdy( -vViewPosition.xyz );
                    vec2 st0 = dFdx( v_zlusionUV );
                    vec2 st1 = dFdy( v_zlusionUV );

                    vec3 N = normalize( normal ); // Geometry normal
                    vec3 q1perp = cross( q1, N );
                    vec3 q0perp = cross( N, q0 );

                    vec3 T = q1perp * st0.x + q0perp * st1.x;
                    vec3 B = q1perp * st0.y + q0perp * st1.y;

                    float det = max( dot( T, T ), dot( B, B ) );
                    float scale = ( det == 0.0 ) ? 0.0 : inversesqrt( det );

                    // Handle Backfacing
                    float side = gl_FrontFacing ? 1.0 : -1.0;
                    
                    // Final Perturbed Normal
                    normal = normalize( T * ( curvedN.x * scale ) + B * ( curvedN.y * scale ) + N * ( curvedN.z * side ) );
                #endif`
            );

            material.userData.shader = shader;
        };

        // Export controls to material
        material.userData.zlusion = {
            uniforms: zlusionUniforms,
            setAngle: (val) => { zlusionUniforms.u_angle.value = val; },
            applyMetadata: (metadata) => {
                if (metadata.stripWidth !== undefined) zlusionUniforms.u_stripWidth.value = metadata.stripWidth;
                if (metadata.axisOffset !== undefined) zlusionUniforms.u_axisOffset.value = metadata.axisOffset;
                if (metadata.globalMaxRadius !== undefined) zlusionUniforms.u_globalMaxRadius.value = metadata.globalMaxRadius;
            }
        };

        material.needsUpdate = true;
    }
};
