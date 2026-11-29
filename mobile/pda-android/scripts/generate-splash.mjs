import { readFile, mkdir } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import sharp from 'sharp';

const sourcePath = new URL('../assets/splash.svg', import.meta.url);
const outputPath = fileURLToPath(new URL('../assets/splash.png', import.meta.url));
const assetsPath = fileURLToPath(new URL('../assets/', import.meta.url));

const source = await readFile(sourcePath);
await mkdir(assetsPath, { recursive: true });
await sharp(source).resize(2732, 2732, { fit: 'cover' }).png().toFile(outputPath);
console.log('Generated DSH Mobile splash artwork.');
