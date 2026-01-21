import { Jimp } from 'jimp';
import fs from 'fs';
import { ZlusionServerAnalyzer } from './ZlusionServerAnalyzer.js';
import { GLBPacker } from '../../client/zlusion/formatters/GLBPacker.js';

export class ZlusionServerBaker {

    /**
     * @param {string} albedoPath 
     * @returns {Promise<Buffer>} The GLB buffer.
     */
    static async bake(albedoPath) {
        const image = await Jimp.read(albedoPath);
        const { width, height } = image.bitmap;

        // 1. Analyze
        const analysis = ZlusionServerAnalyzer.analyze(image, { stripWidth: 4 });

        // 2. Normal Map
        const normalPath = albedoPath.replace('.png', '_normal.png');
        let normalImg;
        if (fs.existsSync(normalPath)) {
            normalImg = await Jimp.read(normalPath);
        } else {
            normalImg = new Jimp({ width, height, color: 0x8080ffff });
        }

        // 3. Encode Data Texture
        const dataImg = new Jimp({ width, height: 2 });
        const dataPixels = dataImg.bitmap.data;
        const rawData = analysis.data;

        for (let i = 0; i < width; i++) {
            const top = Math.max(0, Math.min(1, rawData[i * 4 + 0]));
            const h = Math.max(0, Math.min(1, rawData[i * 4 + 1]));
            const bias = Math.max(0, Math.min(1, rawData[i * 4 + 2]));
            const dev = Math.max(0, Math.min(1, rawData[i * 4 + 3]));

            const top16 = Math.floor(top * 65535);
            const h16 = Math.floor(h * 65535);

            const idx0 = i * 4;
            dataPixels[idx0 + 0] = (top16 >> 8) & 0xFF; // TopH
            dataPixels[idx0 + 1] = top16 & 0xFF;        // TopL
            dataPixels[idx0 + 2] = (h16 >> 8) & 0xFF;   // HeightH
            dataPixels[idx0 + 3] = 255;

            const idx1 = (width + i) * 4;
            dataPixels[idx1 + 0] = h16 & 0xFF;          // HeightL
            dataPixels[idx1 + 1] = Math.floor(bias * 255);
            dataPixels[idx1 + 2] = Math.floor(dev * 255);
            dataPixels[idx1 + 3] = 255;
        }

        // 4. Get Buffers
        const albedoBuf = await image.getBuffer('image/png');
        const normalBuf = await normalImg.getBuffer('image/png');
        const dataBuf = await dataImg.getBuffer('image/png');

        // 5. Pack
        const fullMetadata = {
            ...analysis.metadata,
            stripWidth: 4,
            rotationAngle: 0,
            axisOffset: 0
        };

        const glbArrayBuffer = GLBPacker.pack({
            albedo: bufferToArrayBuffer(albedoBuf),
            normal: bufferToArrayBuffer(normalBuf),
            data: bufferToArrayBuffer(dataBuf),
            extras: fullMetadata
        });

        return Buffer.from(glbArrayBuffer);
    }
}

function bufferToArrayBuffer(buf) {
    const ab = new ArrayBuffer(buf.length);
    const view = new Uint8Array(ab);
    for (let i = 0; i < buf.length; ++i) {
        view[i] = buf[i];
    }
    return ab;
}
