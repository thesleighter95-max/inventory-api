import { copyFile, mkdir } from 'node:fs/promises';
import { resolve } from 'node:path';

const projectDir = resolve(import.meta.dirname, '..');
const sourceSvg = resolve(projectDir, '../../public/dsh-icon.svg');
const assetsDir = resolve(projectDir, 'assets');

await mkdir(assetsDir, { recursive: true });
await copyFile(sourceSvg, resolve(assetsDir, 'logo.svg'));
console.log('DSH logo copied from public/dsh-icon.svg');
