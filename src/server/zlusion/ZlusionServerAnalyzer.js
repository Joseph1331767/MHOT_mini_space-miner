/**
 * ZlusionServerAnalyzer.js
 * 
 * Server-side port of the low-level pixel crunching engine.
 * Uses Jimp for pixel access.
 */

export class ZlusionServerAnalyzer {

    /**
     * @typedef {Object} AnalysisResult
     * @property {number} width
     * @property {number} height
     * @property {Float32Array} data - The strip data Buffer (R=Top, G=Height, B=Bias, A=Deviation).
     * @property {Object} metadata
     * @property {number} metadata.globalMaxRadius
     * @property {number} metadata.centerOffset
     */

    /**
     * @param {import('jimp').Jimp} image - Jimp image instance.
     * @param {Object} options
     * @returns {AnalysisResult}
     */
    static analyze(image, options = {}) {
        const stripWidth = options.stripWidth || 1;
        const alphaThreshold = options.alphaThreshold || 10;

        const { width, height } = image.bitmap;
        const pixels = image.bitmap.data;

        // Output Buffer: 4 floats per column (R=Top, G=Height, B=Bias, A=Deviation)
        const colData = new Float32Array(width * 4);
        const globalCenter = height / 2;

        // CoM Accumulators
        let comSumY = 0;
        let comPixelCount = 0;

        // --- SCAN PASS ---
        for (let x = 0; x < width; x++) {
            let bestStart = -1;
            let bestEnd = -1;
            let maxSegHeight = 0;
            let currentStart = -1;

            for (let y = 0; y < height; y++) {
                const alpha = pixels[(y * width + x) * 4 + 3];
                const isOpaque = alpha > alphaThreshold;

                if (isOpaque) {
                    if (currentStart === -1) currentStart = y;
                } else {
                    if (currentStart !== -1) {
                        const h = y - currentStart;
                        if (h > maxSegHeight) {
                            maxSegHeight = h;
                            bestStart = currentStart;
                            bestEnd = y - 1;
                        }
                        currentStart = -1;
                    }
                }
            }
            if (currentStart !== -1) {
                const h = height - currentStart;
                if (h > maxSegHeight) {
                    maxSegHeight = h;
                    bestStart = currentStart;
                    bestEnd = height - 1;
                }
            }

            let first = bestStart;
            let last = bestEnd;

            // Seam Correction
            if (first !== -1 && (last - first) >= 4) {
                first += 2;
                last -= 2;
            } else if (first !== -1 && (last - first) >= 2) {
                first += 1;
                last -= 1;
            }

            let pixelCount = 0;
            let sumY = 0;
            if (first !== -1) {
                for (let y = first; y <= last; y++) {
                    const a = pixels[(y * width + x) * 4 + 3];
                    if (a > alphaThreshold) {
                        sumY += y;
                        pixelCount++;
                    }
                }
                comSumY += sumY;
                comPixelCount += pixelCount;
            }

            // Write raw stats
            colData[x * 4 + 0] = first === -1 ? 0 : first;
            colData[x * 4 + 1] = first === -1 ? 0 : (last - first + 1);
            colData[x * 4 + 2] = pixelCount;
            colData[x * 4 + 3] = sumY;
        }

        // --- FILTER PASS ---
        if (stripWidth > 1) {
            for (let s = 0; s < width; s += stripWidth) {
                let avgTop = 0, avgH = 0, avgCount = 0, avgSumY = 0, validInStrip = 0;
                const end = Math.min(s + stripWidth, width);
                for (let x = s; x < end; x++) {
                    if (colData[x * 4 + 1] > 0) {
                        avgTop += colData[x * 4 + 0];
                        avgH += colData[x * 4 + 1];
                        avgCount += colData[x * 4 + 2];
                        avgSumY += colData[x * 4 + 3];
                        validInStrip++;
                    }
                }
                if (validInStrip > 0) {
                    avgTop /= validInStrip; avgH /= validInStrip;
                    const c = avgCount / validInStrip;
                    const sY = avgSumY / validInStrip;
                    for (let x = s; x < end; x++) {
                        colData[x * 4 + 0] = avgTop;
                        colData[x * 4 + 1] = avgH;
                        colData[x * 4 + 2] = c;
                        colData[x * 4 + 3] = sY;
                    }
                }
            }
        }

        // --- NORMALIZE PASS ---
        let totalHeight = 0, validColumns = 0;
        for (let x = 0; x < width; x++) {
            if (colData[x * 4 + 1] > 0) {
                totalHeight += colData[x * 4 + 1];
                validColumns++;
            }
        }
        const meanHeight = validColumns > 0 ? totalHeight / validColumns : 1;

        for (let x = 0; x < width; x++) {
            const rawTop = colData[x * 4 + 0];
            const rawH = colData[x * 4 + 1];
            const pCount = colData[x * 4 + 2];
            const sY = colData[x * 4 + 3];

            if (rawH > 0) {
                colData[x * 4 + 0] = rawTop / height;
                colData[x * 4 + 1] = rawH / height;
                const avgY = sY / pCount;
                colData[x * 4 + 2] = ((avgY - globalCenter) / height) + 0.5;
                const radialRatio = rawH / meanHeight;
                colData[x * 4 + 3] = Math.max(0, Math.min(1, (radialRatio - 1.0) * 1.0 + 0.5));
            } else {
                colData[x * 4 + 0] = 0;
                colData[x * 4 + 1] = 0;
                colData[x * 4 + 2] = 0.5;
                colData[x * 4 + 3] = 0.5;
            }
        }

        // --- METADATA ---
        let globalMaxRadius = 0;
        for (let x = 0; x < width; x++) {
            if (colData[x * 4 + 1] > 0) {
                const rt = colData[x * 4 + 0] * height;
                const rh = colData[x * 4 + 1] * height;
                globalMaxRadius = Math.max(globalMaxRadius, Math.abs(rt - globalCenter), Math.abs((rt + rh) - globalCenter));
            }
        }

        return {
            width, height,
            data: colData,
            metadata: {
                globalMaxRadius: globalMaxRadius / height,
                centerOffset: options.centerOnGravity ? -1.0 * ((comSumY / comPixelCount) - globalCenter) / height : 0
            }
        };
    }
}
