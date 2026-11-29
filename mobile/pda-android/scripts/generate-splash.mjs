import { readFile, mkdir } from 'node:fs/promises';
import sharp from 'sharp';

const source = await readFile(new URL('../assets/splash.svg', import.meta.url));
await mkdir(new URL('../assets/', import.meta.url), { recursive: true });
await sharp(source).resize(2732, 2732, { fit: 'cover' }).png().toFile(new URL('../assets/splash.png', import.meta.url));
console.log('Generated DSH Mobile splash artwork.');
