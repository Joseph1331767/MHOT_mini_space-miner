/**
 * ZlusionAnalyzer.js
 * 
 * The low-level pixel crunching engine.
 * Takes an input image (or canvas), optionally rotates it, and analyzes vertical strips
 * to derive volumetric properties (Top, Height, Bias, Deviation).
 */

export class ZlusionAnalyzer {

    /**
     * @typedef {Object} AnalysisResult
     * @property {number} width - The width of the analyzed data (and rotated image).
     * @property {number} height - The height of the analyzed data.
     * @property {Float32Array} data - The strip data Buffer (R=Top, G=Height, B=Bias, A=Deviation).
     * @property {HTMLCanvasElement} processedImage - The (potentially rotated) image canvas.
     * @property {Object} metadata
     * @property {number} metadata.globalMaxRadius - Normalized max radius (0-0.5).
     * @property {number} metadata.centerOffset - The CoM offset (-0.5 to 0.5).
     */

    /**
     * detailed pixel analysis to build the strip model.
     * 
     * @param {HTMLImageElement|HTMLCanvasElement|ImageBitmap} imageSource 
     * @param {Object} options
     * @param {number} [options.stripWidth=1] - Pixel width of each analysis strip.
     * @param {number} [options.alphaThreshold=10] - 0-255 threshold for opacity.
     * @param {number} [options.rotationAngle=0] - Pre-rotation in degrees.
     * @param {boolean} [options.smoothRotation=true] - Use linear interpolation for rotation.
     * @param {boolean} [options.centerOnGravity=false] - Calculate and return CoM offset.
     * @returns {AnalysisResult}
     */
    static analyze(imageSource, options = {}) {
        const stripWidth = options.stripWidth || 1;
        const alphaThreshold = options.alphaThreshold || 10;
        const rotationAngle = options.rotationAngle || 0;
        const centerOnGravity = options.centerOnGravity !== undefined ? options.centerOnGravity : false;

        // 1. Prepare Processed Image (Rotation Handling)
        let width = imageSource.width;
        let height = imageSource.height;
        let ctx;

        // We use an off-DOM canvas for processing.
        // In a headless Node environment, this would need a 'canvas' polyfill or abstraction.
        // For 'portable_client_sim', standard document.createElement is fine.
        let tempCanvas;

        // Check for node-canvas or browser
        if (typeof document !== 'undefined') {
            tempCanvas = document.createElement('canvas');
        } else {
            // Fallback for purely headless if the user provides a canvas-like object factory
            // For now assuming browser-like env or proper polyfill.
            throw new Error("ZlusionAnalyzer requires a DOM environment or Canvas polyfill.");
        }

        tempCanvas.width = width;
        tempCanvas.height = height;
        ctx = tempCanvas.getContext('2d');

        if (Math.abs(rotationAngle) > 0.1) {
            const rad = rotationAngle * Math.PI / 180;
            const smooth = options.smoothRotation !== undefined ? options.smoothRotation : true;

            ctx.imageSmoothingEnabled = smooth;
            if (smooth) ctx.imageSmoothingQuality = 'high';

            ctx.translate(width / 2, height / 2);
            ctx.rotate(rad);
            ctx.drawImage(imageSource, -width / 2, -height / 2);
        } else {
            ctx.drawImage(imageSource, 0, 0);
        }

        // 2. Pixel Read
        const imgData = ctx.getImageData(0, 0, width, height);
        const pixels = imgData.data;

        // Output Buffer: 4 floats per column (R=Top, G=Height, B=Bias, A=Deviation)
        // We initialize per-column (1px) even if stripWidth > 1, then box-filter later.
        const colData = new Float32Array(width * 4);
        const globalCenter = height / 2;

        // CoM Accumulators
        let comSumY = 0;
        let comPixelCount = 0;

        // --- SCAN PASS ---
        for (let x = 0; x < width; x++) {
            let first = -1;
            let last = -1;
            let pixelCount = 0;
            let sumY = 0;

            let bestStart = -1;
            let bestEnd = -1;
            let maxSegHeight = 0;
            let currentStart = -1;

            // Find largest contiguous segment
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

            first = bestStart;
            last = bestEnd;

            // Seam Correction: Pad 1px inwards to avoid transparent/black artifacts at the edge
            // Seam Correction: Pad 2px inwards to avoid transparent/black artifacts at the edge
            // Aggressive: Apply 2px padding if strip height >= 5 (diff >= 4). Keeps at least 1px.
            if (first !== -1 && (last - first) >= 4) {
                first += 2;
                last -= 2;
            } else if (first !== -1 && (last - first) >= 2) {
                // Fallback for tiny strips (height 3 or 4): 1px padding
                first += 1;
                last -= 1;
            }
            if (first !== -1) {
                // Calculate stats for the Best Segment
                let segPixels = 0;
                sumY = 0;
                for (let y = first; y <= last; y++) {
                    const a = pixels[(y * width + x) * 4 + 3];
                    if (a > alphaThreshold) {
                        sumY += y;
                        segPixels++;
                    }
                }
                pixelCount = segPixels;
                comSumY += sumY;
                comPixelCount += pixelCount;
            }

            // Write raw stats
            colData[x * 4 + 0] = first === -1 ? 0 : first;
            colData[x * 4 + 1] = first === -1 ? 0 : (last - first + 1);
            colData[x * 4 + 2] = pixelCount;
            colData[x * 4 + 3] = sumY;
        }

        // --- FILTER PASS (Strip Averaging) ---
        if (stripWidth > 1) {
            for (let s = 0; s < width; s += stripWidth) {
                let avgTop = 0;
                let avgH = 0;
                let avgCount = 0;
                let avgSumY = 0;
                let validInStrip = 0;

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
                    avgTop /= validInStrip;
                    avgH /= validInStrip;
                    const c = avgCount / validInStrip;
                    const sY = avgSumY / validInStrip;

                    // Write back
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
        // Calc mean height for Deviation
        let totalHeight = 0;
        let validColumns = 0;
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
                // R: Top (0-1)
                const topNorm = rawTop / height;
                // G: Height (0-1)
                const heightNorm = rawH / height;

                // B: Bias (0-1). 0.5 = Center.
                const avgY = sY / pCount;
                const biasNorm = ((avgY - globalCenter) / height) + 0.5;

                // A: Deviation (0-1). 0.5 = Mean Height.
                const radialRatio = rawH / meanHeight;
                // Map 0.0x..2.0x -> 0.0..1.0? 
                // Previous logic: (ratio - 1.0)*1.0 + 0.5. 
                // Ratio 1.0 -> 0.5. Ratio 1.5 -> 1.0. Ratio 0.5 -> 0.0.
                const encodedDeviation = Math.max(0, Math.min(1, (radialRatio - 1.0) * 1.0 + 0.5));

                colData[x * 4 + 0] = topNorm;
                colData[x * 4 + 1] = heightNorm;
                colData[x * 4 + 2] = biasNorm;
                colData[x * 4 + 3] = encodedDeviation;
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
                const rawTop = colData[x * 4 + 0] * height;
                const rawH = colData[x * 4 + 1] * height;
                const distTop = Math.abs(rawTop - globalCenter);
                const distBot = Math.abs((rawTop + rawH) - globalCenter);
                globalMaxRadius = Math.max(globalMaxRadius, distTop, distBot);
            }
        }
        const globalMaxRadiusNorm = globalMaxRadius / height;

        let centerOffset = 0;
        if (centerOnGravity && comPixelCount > 0) {
            const globalCoM = comSumY / comPixelCount;
            centerOffset = -1.0 * (globalCoM - globalCenter) / height;
        }

        return {
            width,
            height,
            data: colData,
            processedImage: tempCanvas,
            metadata: {
                globalMaxRadius: globalMaxRadiusNorm,
                axisOffset: centerOffset
            }
        };
    }
}
