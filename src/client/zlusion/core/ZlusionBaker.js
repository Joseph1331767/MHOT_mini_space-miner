/**
 * ZlusionBaker.js
 * 
 * The Orchestrator.
 * 1. Analyzes the image.
 * 2. Generates Normal Map (if missing).
 * 3. Encodes Data Layer.
 * 4. Packs everything into a GLB.
 */

import { ZlusionAnalyzer } from './ZlusionAnalyzer.js';
import { NormalGen } from '../utils/NormalGen.js';
import { GLBPacker } from '../formatters/GLBPacker.js';

export class ZlusionBaker {

    /**
     * Bakes a Zlusion ASset (GLB) from the inputs.
     * @param {Object} inputs
     * @param {HTMLImageElement|HTMLCanvasElement} inputs.albedo
     * @param {HTMLImageElement|HTMLCanvasElement} [inputs.normal]
     * @param {Object} options - Zlusion Analysis Options
     * @returns {Promise<Object>} { glb: ArrayBuffer, metadata: Object }
     */
    static async bake(inputs, options = {}) {

        // 1. Analyze
        // Note: Analyzer returns the *rotated* image if rotation was applied. 
        // We should use THIS as the Albedo source for consistency.
        const analysis = ZlusionAnalyzer.analyze(inputs.albedo, options);

        const albedoCanvas = analysis.processedImage;
        const width = analysis.width;
        const height = analysis.height;

        // 2. Normals
        let normalCanvas;
        if (inputs.normal) {
            // Always generate fresh normals from the rotated albedo
            // to ensure pixel-perfect alignment.
            normalCanvas = NormalGen.generate(albedoCanvas);
        } else {
            normalCanvas = NormalGen.generate(albedoCanvas);
        }

        // 3. Encode Data Texture (Precision Packing)
        // We use a 2-pixel high texture to enable 16-bit precision for Top/Height.
        // Row 0: R=TopHigh, G=TopLow, B=HeightHigh, A=HeightLow
        // Row 1: R=Bias, G=Deviation, B=0, A=255

        let dataCanvas;
        if (typeof document !== 'undefined') {
            dataCanvas = document.createElement('canvas');
        } else { throw new Error("Need DOM"); }

        dataCanvas.width = width;
        dataCanvas.height = 2; // 2 Rows
        const dataCtx = dataCanvas.getContext('2d');
        const rawData = analysis.data;
        const outPixels = new Uint8ClampedArray(width * 2 * 4); // 2 rows

        for (let i = 0; i < width; i++) {
            // Raw Floats
            const top = Math.max(0, Math.min(1, rawData[i * 4 + 0]));
            const h = Math.max(0, Math.min(1, rawData[i * 4 + 1]));
            const bias = Math.max(0, Math.min(1, rawData[i * 4 + 2]));
            const dev = Math.max(0, Math.min(1, rawData[i * 4 + 3]));

            // 16-bit Encoding (Scale by 65535)
            const top16 = Math.floor(top * 65535);
            const h16 = Math.floor(h * 65535);

            // Split High/Low Bytes
            const topH = (top16 >> 8) & 0xFF;
            const topL = top16 & 0xFF;
            const hH = (h16 >> 8) & 0xFF;
            const hL = h16 & 0xFF;

            // Row 0 Index: TopH, TopL, HeightH, 255
            const idx0 = i * 4;
            outPixels[idx0 + 0] = topH;
            outPixels[idx0 + 1] = topL;
            outPixels[idx0 + 2] = hH;
            outPixels[idx0 + 3] = 255; // Opaque

            // Row 1 Index: HeightL, Bias, Dev, 255
            const idx1 = (width + i) * 4;
            outPixels[idx1 + 0] = hL;
            outPixels[idx1 + 1] = Math.floor(bias * 255);
            outPixels[idx1 + 2] = Math.floor(dev * 255);
            outPixels[idx1 + 3] = 255; // Opaque
        }

        const dataImageData = new ImageData(outPixels, width, 2);
        dataCtx.putImageData(dataImageData, 0, 0);

        // 4. Convert Canvases to Buffers
        const getBuffer = async (canv) => {
            return new Promise(resolve => {
                canv.toBlob(blob => {
                    const reader = new FileReader();
                    reader.onloadend = () => resolve(reader.result);
                    reader.readAsArrayBuffer(blob);
                }, 'image/png');
            });
        };

        const [albedoBuf, normalBuf, dataBuf] = await Promise.all([
            getBuffer(albedoCanvas),
            getBuffer(normalCanvas),
            getBuffer(dataCanvas)
        ]);

        // 5. Pack
        // Merge analysis metadata with bake options (like stripWidth)
        const fullMetadata = {
            ...analysis.metadata,
            stripWidth: options.stripWidth || 1,
            alphaThreshold: options.alphaThreshold || 10,
            rotationAngle: options.rotationAngle || 0,
            axisOffset: options.axisOffset !== undefined ? options.axisOffset : (analysis.metadata.axisOffset || 0)
        };

        const glb = GLBPacker.pack({
            albedo: albedoBuf,
            normal: normalBuf,
            data: dataBuf,
            extras: fullMetadata
        });

        return {
            glb: glb,
            metadata: fullMetadata
        };
    }
}
