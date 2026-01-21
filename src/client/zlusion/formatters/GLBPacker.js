/**
 * GLBPacker.js
 * 
 * A minimal, dependency-free GLB writer.
 * Packs a standardized Quad mesh with 3 textures (Albedo, Normal, Emissive) into a .glb file.
 */

export class GLBPacker {

    /**
     * Packs the provided image buffers into a GLB with a standard quad mesh.
     * 
     * @param {Object} payload
     * @param {ArrayBuffer} payload.albedo - PNG/JPG buffer for base color.
     * @param {ArrayBuffer} payload.normal - PNG/JPG buffer for normal map.
     * @param {ArrayBuffer} payload.data - PNG/JPG buffer for emissive (Zlusion Data).
     * @returns {ArrayBuffer} The complete GLB file.
     */
    static pack(payload) {
        // 1. Prepare Mesh Data
        const vertices = new Float32Array([
            -0.5, -0.5, 0.0,
            0.5, -0.5, 0.0,
            -0.5, 0.5, 0.0,
            0.5, 0.5, 0.0
        ]);
        // UVs: Standard 0-1
        // TL(0,0), TR(1,0), BL(0,1), BR(1,1)
        // Vertices above are: BL, BR, TL, TR in Y-up?
        // -0.5, -0.5 is Bottom-Left. > UV 0, 1? 
        // In WebGL, 0,0 is usually Bottom-Left texture coordinate.
        // GLTF uses Top-Left origin for UVs (0,0 is Top-Left of logic).
        // Let's assume standard UV mapping:
        const uvs = new Float32Array([
            0.0, 1.0,
            1.0, 1.0,
            0.0, 0.0,
            1.0, 0.0
        ]);
        const indices = new Uint16Array([0, 1, 2, 2, 1, 3]);

        // 2. Align Buffers & Calculate Offsets
        const bufferViews = [];
        const accessors = [];
        const images = [];
        const textures = [];
        const materials = [];

        const padding = (n) => n % 4 === 0 ? 0 : 4 - (n % 4);

        let currentOffset = 0;
        const binaryChunks = []; // array of { buffer, padding }

        function addBuffer(buffer, target) {
            const byteLength = buffer.byteLength;
            const pad = padding(byteLength);
            const viewIndex = bufferViews.length;

            bufferViews.push({
                buffer: 0,
                byteOffset: currentOffset,
                byteLength: byteLength,
                target: target
            });

            binaryChunks.push({ data: buffer, pad });
            currentOffset += byteLength + pad;
            return viewIndex;
        }

        // Add Mesh Buffers
        const indicesViewIdx = addBuffer(indices.buffer, 34963);
        accessors.push({
            bufferView: indicesViewIdx,
            componentType: 5123, // UNSIGNED_SHORT
            count: 6,
            type: "SCALAR"
        });

        const posViewIdx = addBuffer(vertices.buffer, 34962);
        accessors.push({
            bufferView: posViewIdx,
            componentType: 5126, // FLOAT
            count: 4,
            type: "VEC3",
            min: [-0.5, -0.5, 0.0],
            max: [0.5, 0.5, 0.0]
        });

        const uvViewIdx = addBuffer(uvs.buffer, 34962);
        accessors.push({
            bufferView: uvViewIdx,
            componentType: 5126, // FLOAT
            count: 4,
            type: "VEC2"
        });

        // Add Images
        const imgBuffers = [payload.albedo, payload.normal, payload.data];
        const texIndices = [];

        imgBuffers.forEach((buf) => {
            if (buf) {
                const viewIdx = addBuffer(buf, undefined);
                const imgIdx = images.length;
                images.push({
                    bufferView: viewIdx,
                    mimeType: "image/png"
                });

                const texIdx = textures.length;
                textures.push({ source: imgIdx });
                texIndices.push(texIdx);
            } else {
                texIndices.push(undefined);
            }
        });

        // 3. Define Material & Samplers
        const samplers = [{ magFilter: 9728, minFilter: 9728, wrapS: 33071, wrapT: 33071 }];

        const material = {
            name: "ZlusionMaterial",
            pbrMetallicRoughness: {
                baseColorTexture: texIndices[0] !== undefined ? { index: texIndices[0] } : undefined,
                metallicFactor: 0.0,
                roughnessFactor: 1.0
            }
        };

        if (texIndices[1] !== undefined) {
            material.normalTexture = { index: texIndices[1] };
        }

        if (texIndices[2] !== undefined) {
            material.emissiveTexture = { index: texIndices[2] };
            material.emissiveFactor = [1, 1, 1];
            // Assign NEAREST Sampler (index 0) to Data Texture
            if (textures[texIndices[2]]) textures[texIndices[2]].sampler = 0;
        }

        materials.push(material);

        // 4. Construct JSON
        const json = {
            asset: {
                version: "2.0",
                generator: "ZlusionLib",
                extras: payload.extras
            },
            scenes: [{ nodes: [0] }],
            nodes: [{ mesh: 0 }],
            meshes: [{
                primitives: [{
                    attributes: {
                        POSITION: 1,
                        TEXCOORD_0: 2
                    },
                    indices: 0,
                    material: 0,
                    mode: 4
                }]
            }],
            materials: materials,
            textures: textures,
            images: images,
            samplers: samplers,
            accessors: accessors,
            bufferViews: bufferViews,
            buffers: [{ byteLength: currentOffset }]
        };

        const jsonString = JSON.stringify(json);
        const jsonBuffer = new TextEncoder().encode(jsonString);
        const jsonPad = padding(jsonBuffer.byteLength);

        // 5. Build Final Binary
        const totalSize = 12 + 8 + jsonBuffer.byteLength + jsonPad + 8 + currentOffset;

        const glb = new ArrayBuffer(totalSize);
        const dataView = new DataView(glb);

        let cursor = 0;

        // Header
        dataView.setUint32(0, 0x46546C67, true); // magic 'glTF'
        dataView.setUint32(4, 2, true);          // version
        dataView.setUint32(8, totalSize, true);  // length
        cursor += 12;

        // JSON Chunk
        const jsonLen = jsonBuffer.byteLength + jsonPad;
        dataView.setUint32(cursor, jsonLen, true);
        dataView.setUint32(cursor + 4, 0x4E4F534A, true); // 'JSON'
        cursor += 8;

        const glbBytes = new Uint8Array(glb);
        glbBytes.set(jsonBuffer, cursor);
        cursor += jsonBuffer.byteLength;
        for (let i = 0; i < jsonPad; i++) glbBytes[cursor + i] = 0x20;
        cursor += jsonPad;

        // BIN Chunk
        dataView.setUint32(cursor, currentOffset, true);
        dataView.setUint32(cursor + 4, 0x004E4942, true); // 'BIN'
        cursor += 8;

        binaryChunks.forEach(chunk => {
            const view = new Uint8Array(chunk.data);
            glbBytes.set(view, cursor);
            cursor += view.byteLength;
            for (let i = 0; i < chunk.pad; i++) glbBytes[cursor + i] = 0x00;
            cursor += chunk.pad;
        });

        return glb;
    }
}
