/**
 * ZlusionRuntime.js
 * 
 * Helper class to load Zlusion Asset GLBs.
 * Parses the GLB binary, extracts the textures, and prepares them for the shader.
 */

export class ZlusionRuntime {

    /**
     * Loads a Zlusion GLB into standard HTML Image objects.
     * @param {ArrayBuffer} glbBuffer 
     * @returns {Promise<Object>} { albedo: Image, normal: Image, data: Image, metadata: Object }
     */
    static async load(glbBuffer) {
        // 1. Parse Header
        const view = new DataView(glbBuffer);
        const magic = view.getUint32(0, true);
        if (magic !== 0x46546C67) throw new Error("Invalid GLB Magic");
        const version = view.getUint32(4, true);
        if (version !== 2) throw new Error("Unsupported GLTF Version");

        let cursor = 12;
        let jsonChunk = null;
        let binChunk = null;

        while (cursor < glbBuffer.byteLength) {
            const chunkLen = view.getUint32(cursor, true);
            const chunkType = view.getUint32(cursor + 4, true);
            cursor += 8;

            if (chunkType === 0x4E4F534A) { // JSON
                const jsonBytes = new Uint8Array(glbBuffer, cursor, chunkLen);
                const decoder = new TextDecoder('utf-8');
                jsonChunk = JSON.parse(decoder.decode(jsonBytes));
            } else if (chunkType === 0x004E4942) { // BIN
                binChunk = new Uint8Array(glbBuffer, cursor, chunkLen);
            }
            cursor += chunkLen;
        }

        if (!jsonChunk || !binChunk) throw new Error("Incomplete GLB");

        const materials = jsonChunk.materials || [];
        if (materials.length === 0) throw new Error("No Material found in GLB");

        const material = materials[0];
        const pbr = material.pbrMetallicRoughness || {};

        // Helper to extract image blob from bufferView
        const getImage = async (texInfo) => {
            if (!texInfo) return null;
            const texIndex = texInfo.index;
            const textureDef = jsonChunk.textures[texIndex];
            const imageDef = jsonChunk.images[textureDef.source];
            const bufferView = jsonChunk.bufferViews[imageDef.bufferView];

            const byteOffset = (bufferView.byteOffset || 0);
            const byteLength = bufferView.byteLength;

            const imgBytes = binChunk.subarray(byteOffset, byteOffset + byteLength);
            const blob = new Blob([imgBytes], { type: imageDef.mimeType });

            const img = new Image();
            img.src = URL.createObjectURL(blob);
            await new Promise((resolve) => img.onload = resolve);
            return img;
        };

        const [albedo, normal, data] = await Promise.all([
            getImage(pbr.baseColorTexture),
            getImage(material.normalTexture),
            getImage(material.emissiveTexture)
        ]);

        return {
            albedo,
            normal,
            data,
            // Metadata from GLB Extras
            metadata: (jsonChunk.asset && jsonChunk.asset.extras) ? jsonChunk.asset.extras : {}
        };
    }
}
