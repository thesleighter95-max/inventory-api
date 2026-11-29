import sharp from 'sharp';
import { mkdir } from 'node:fs/promises';
import { resolve } from 'node:path';

const projectDir = resolve(import.meta.dirname, '..');
const sourceSvg = resolve(projectDir, '../../public/dsh-icon.svg');
const assetsDir = resolve(projectDir, 'assets');

await mkdir(assetsDir, { recursive: true });
const svg = sharp(sourceSvg).resize(1024, 1024, { fit: 'contain' });
await svg.clone().png().toFile(resolve(assetsDir, 'icon-only.png'));
await svg.clone().png().toFile(resolve(assetsDir, 'icon-foreground.png'));
console.log('DSH icon generated from public/dsh-icon.svg');
