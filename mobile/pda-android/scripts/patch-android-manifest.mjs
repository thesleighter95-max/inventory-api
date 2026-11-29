import { readFile, writeFile } from 'node:fs/promises';
import { resolve } from 'node:path';

const manifestPath = resolve(import.meta.dirname, '../android/app/src/main/AndroidManifest.xml');
let xml = await readFile(manifestPath, 'utf8');

if (!xml.includes('android.permission.USE_BIOMETRIC')) {\n  const permission = '    <uses-permission android:name="android.permission.USE_BIOMETRIC" />\\n';\n  if (!xml.includes('</manifest>')) throw new Error('AndroidManifest.xml closing manifest tag not found');\n  xml = xml.replace('</manifest>', permission + '</manifest>');\n}\n\nif (!xml.includes('android.permission.CAMERA')) {
  const permission = '    <uses-permission android:name="android.permission.CAMERA" />\n';
  if (!xml.includes('</manifest>')) throw new Error('AndroidManifest.xml closing manifest tag not found');
  xml = xml.replace('</manifest>', permission + '</manifest>');
}

if (!xml.includes('android.hardware.camera')) {
  const feature = '    <uses-feature android:name="android.hardware.camera" android:required="false" />\n';
  xml = xml.replace('</manifest>', feature + '</manifest>');
}

await writeFile(manifestPath, xml, 'utf8');
console.log('Android CAMERA permission added to generated manifest.');
