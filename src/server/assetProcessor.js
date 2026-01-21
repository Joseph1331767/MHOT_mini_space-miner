import { Jimp } from 'jimp';
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import { ZlusionServerBaker } from './zlusion/ZlusionServerBaker.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const PUBLIC_DIR = path.join(__dirname, '../../public');

export async function processAssets() {
    console.log('[AssetProcessor] Scanning for assets recursively...');
    const assetPath = path.join(PUBLIC_DIR, 'assets');
    const bakedDir = path.join(assetPath, 'baked');

    if (!fs.existsSync(assetPath)) {
        console.warn(`[AssetProcessor] Path not found: ${assetPath}`);
        return;
    }
    if (!fs.existsSync(bakedDir)) fs.mkdirSync(bakedDir);

    const walk = async (dir) => {
        const files = fs.readdirSync(dir);
        for (const file of files) {
            const fullPath = path.join(dir, file);
            if (fs.statSync(fullPath).isDirectory()) {
                await walk(fullPath);
            } else if (file.endsWith('.png') && !file.includes('_normal') && !file.includes('_height') && !file.includes('sphere_base') && !file.includes('crescent_occlusion')) {
                const normalPath = fullPath.replace('.png', '_normal.png');
                const heightPath = fullPath.replace('.png', '_height.png');

                if (!fs.existsSync(normalPath)) {
                    await generateNormalMap(fullPath, normalPath);
                }
                if (!fs.existsSync(heightPath)) {
                    await generateHeightMap(fullPath, heightPath);
                }

                // --- ZLUSION SERVER BAKE ---
                if (file.startsWith('asteroid_')) {
                    const bakedFile = file.replace('.png', '.glb');
                    const bakedPath = path.join(bakedDir, bakedFile);
                    if (!fs.existsSync(bakedPath)) {
                        console.log(`[AssetProcessor] Baking Zlusion GLB for ${file}...`);
                        try {
                            const glbBuf = await ZlusionServerBaker.bake(fullPath);
                            fs.writeFileSync(bakedPath, glbBuf);
                        } catch (err) {
                            console.error(`[AssetProcessor] Failed to bake ${file}:`, err);
                        }
                    }
                }
            }
        }
    };

    const spherePath = path.join(assetPath, 'sphere_base_height.png');
    await generateSphereBaseHeight(spherePath);

    const crescentPath = path.join(assetPath, 'crescent_occlusion_mask.png');
    await generateCrescentOcclusionMask(crescentPath);

    await walk(assetPath);

    // --- CREATE MANIFEST ---
    const poolsDir = path.join(assetPath, 'ran_asset_pools');
    const manifest = { rock_deep: 0, rock_level: 0, rock_top: 0 };

    if (fs.existsSync(poolsDir)) {
        const groups = Object.keys(manifest);
        groups.forEach(group => {
            const groupPath = path.join(poolsDir, group);
            if (fs.existsSync(groupPath)) {
                const files = fs.readdirSync(groupPath);
                // Count base pngs (those WITHOUT _normal or _height)
                const count = files.filter(f => f.startsWith('asteroid_') && !f.includes('_normal') && !f.includes('_height')).length;
                manifest[group] = count;
            }
        });
    }

    const manifestPath = path.join(assetPath, 'asteroid_manifest.json');
    fs.writeFileSync(manifestPath, JSON.stringify(manifest, null, 2));
    console.log(`[AssetProcessor] Manifest generated: ${manifestPath}`, manifest);

    console.log('[AssetProcessor] Asset processing complete.');
}

async function generateNormalMap(inputPath, outputPath) {
    console.log(`[AssetProcessor] Generating normal map for: ${path.basename(inputPath)}`);
    try {
        const image = await Jimp.read(inputPath);
        const { width, height, data } = image.bitmap;

        if (width === 0 || height === 0) return;

        const normals = new Jimp({ width, height });
        const normData = normals.bitmap.data;

        const strength = 0.15;

        for (let y = 0; y < height; y++) {
            for (let x = 0; x < width; x++) {
                const getGray = (px, py) => {
                    const cx = Math.max(0, Math.min(width - 1, px));
                    const cy = Math.max(0, Math.min(height - 1, py));
                    const idx = (cy * width + cx) * 4;
                    return (data[idx] + data[idx + 1] + data[idx + 2]) / 3;
                };

                const l = getGray(x - 1, y);
                const r = getGray(x + 1, y);
                const u = getGray(x, y - 1);
                const d = getGray(x, y + 1);

                const dx = (r - l) / 255;
                const dy = (d - u) / 255;
                const dz = strength;

                const len = Math.sqrt(dx * dx + dy * dy + dz * dz);
                const nx = (dx / len) * 0.5 + 0.5;
                const ny = (dy / len) * 0.5 + 0.5;
                const nz = (dz / len);

                const outIdx = (y * width + x) * 4;
                normData[outIdx] = Math.floor(nx * 255);
                normData[outIdx + 1] = Math.floor(ny * 255);
                normData[outIdx + 2] = Math.floor(nz * 255);
                normData[outIdx + 3] = 255;
            }
        }

        await normals.write(outputPath);
    } catch (err) {
        console.error(`[AssetProcessor] Failed to process ${inputPath}:`, err);
    }
}

async function generateHeightMap(inputPath, outputPath) {
    console.log(`[AssetProcessor] Generating height map for: ${path.basename(inputPath)}`);
    try {
        const image = await Jimp.read(inputPath);
        const { width, height, data } = image.bitmap;
        const heightImg = new Jimp({ width, height });
        const hData = heightImg.bitmap.data;

        for (let i = 0; i < data.length; i += 4) {
            const avg = (data[i] + data[i + 1] + data[i + 2]) / 3;
            hData[i] = avg;
            hData[i + 1] = avg;
            hData[i + 2] = avg;
            hData[i + 3] = 255;
        }
        await heightImg.write(outputPath);
    } catch (err) {
        console.error(`[AssetProcessor] Failed to generate height for ${inputPath}:`, err);
    }
}

async function generateSphereBaseHeight(outputPath) {
    console.log(`[AssetProcessor] Generating universal sphere base height mask (v2)...`);
    const size = 512; // Higher resolution for smoother gradient
    const image = new Jimp({ width: size, height: size });
    const data = image.bitmap.data;
    const center = size / 2;
    const radius = center - 2; // Small padding to ensure edges are black

    for (let y = 0; y < size; y++) {
        for (let x = 0; x < size; x++) {
            const dx = (x - center) / radius;
            const dy = (y - center) / radius;
            const distSq = dx * dx + dy * dy;

            // sqrt(1 - distSq) gives the height of a unit hemisphere
            let val = 0;
            if (distSq < 1.0) {
                // Non-linear spherical curve
                val = Math.sqrt(1.0 - distSq) * 255;
            }

            const idx = (y * size + x) * 4;
            data[idx] = Math.floor(val);
            data[idx + 1] = Math.floor(val);
            data[idx + 2] = Math.floor(val);
            data[idx + 3] = 255;
        }
    }
    await image.write(outputPath);
}

async function generateCrescentOcclusionMask(outputPath) {
    console.log(`[AssetProcessor] Generating crescent occlusion mask (organic soft edge)...`);
    const size = 512;
    const image = new Jimp({ width: size, height: size });
    const data = image.bitmap.data;
    const center = size / 2;

    for (let y = 0; y < size; y++) {
        for (let x = 0; x < size; x++) {
            const dx = (x - center) / center;
            const dy = (y - center) / center;
            const dist = Math.sqrt(dx * dx + dy * dy);

            // X-axis defines the split.
            // We'll add some "wobble" to the x=0 line using dy
            const wobble = Math.sin(dy * 20.0) * 0.05 + Math.sin(dy * 50.0) * 0.02;
            const threshold = dx + wobble;

            let val = 0;
            if (dist < 1.05) { // Slightly larger than unit circle to ensure coverage
                // Soft gradient around the wobble-line
                // threshold ranges from roughly -1.1 to 1.1
                // We want 255 on one side, 0 on other.
                // Smooth transition width = 0.3
                val = Math.floor(Math.max(0, Math.min(1, (threshold + 0.15) / 0.3)) * 255);
            }

            const idx = (y * size + x) * 4;
            data[idx] = val;
            data[idx + 1] = val;
            data[idx + 2] = val;
            data[idx + 3] = 255;
        }
    }
    await image.write(outputPath);
}
