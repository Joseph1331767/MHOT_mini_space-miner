/**
 * NormalGen.js
 * 
 * Generates a normal map from an image using a simple Sobel-like filter.
 */

export class NormalGen {
    /**
     * Generates a normal map texture/canvas from the source image.
     * 
     * @param {HTMLImageElement|HTMLCanvasElement} img
     * @returns {HTMLCanvasElement} A canvas containing the normal map
     */
    static generate(img) {
        // Create working canvas
        let canvas;
        if (typeof document !== 'undefined') {
            canvas = document.createElement('canvas');
        } else {
            throw new Error("NormalGen requires a DOM environment or Canvas polyfill.");
        }

        canvas.width = img.width;
        canvas.height = img.height;
        const ctx = canvas.getContext('2d');
        ctx.drawImage(img, 0, 0);

        const imgData = ctx.getImageData(0, 0, canvas.width, canvas.height);
        const pixels = imgData.data;
        const w = canvas.width;
        const h = canvas.height;

        // 1. Grayscale/Brightness Pass
        const floatData = new Float32Array(pixels.length / 4);
        for (let i = 0; i < pixels.length; i += 4) {
            floatData[i / 4] = (pixels[i] + pixels[i + 1] + pixels[i + 2]) / 3.0 / 255.0;
        }

        const normalData = new Uint8ClampedArray(pixels.length);

        for (let y = 0; y < h; y++) {
            for (let x = 0; x < w; x++) {
                // Neighbors
                const hL = floatData[y * w + Math.max(0, x - 1)];
                const hR = floatData[y * w + Math.min(w - 1, x + 1)];
                const hU = floatData[Math.max(0, y - 1) * w + x];
                const hD = floatData[Math.min(h - 1, y + 1) * w + x];

                // Gradients
                const dx = (hL - hR) * 2.0; // Strength
                const dy = (hU - hD) * 2.0;
                const dz = 1.0 / 2.0; // Z Scale

                // Normalize
                const len = Math.sqrt(dx * dx + dy * dy + dz * dz);
                const nx = dx / len;
                const ny = dy / len;
                const nz = dz / len;

                // Map -1..1 to 0..255
                const idx = (y * w + x) * 4;
                normalData[idx + 0] = Math.floor((nx * 0.5 + 0.5) * 255);
                normalData[idx + 1] = Math.floor((ny * 0.5 + 0.5) * 255);
                normalData[idx + 2] = Math.floor((nz * 0.5 + 0.5) * 255);
                normalData[idx + 3] = 255;
            }
        }

        // Put back
        const resultCtx = canvas.getContext('2d');
        const resultData = new ImageData(normalData, w, h);
        resultCtx.putImageData(resultData, 0, 0);

        return canvas;
    }
}
