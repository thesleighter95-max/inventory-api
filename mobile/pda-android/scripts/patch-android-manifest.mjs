import { readFile, writeFile } from 'node:fs/promises';
import { resolve } from 'node:path';

const manifestPath = resolve(import.meta.dirname, '../android/app/src/main/AndroidManifest.xml');
let xml = await readFile(manifestPath, 'utf8');

function addBeforeClose(tag) {
  if (!xml.includes(tag.trim())) xml = xml.replace('</manifest>', tag + '</manifest>');
}

if (!xml.includes('</manifest>')) throw new Error('AndroidManifest.xml closing manifest tag not found');
addBeforeClose('    <uses-permission android:name="android.permission.CAMERA" />\n');
addBeforeClose('    <uses-permission android:name="android.permission.USE_BIOMETRIC" />\n');
addBeforeClose('    <uses-permission android:name="android.permission.ACCESS_FINE_LOCATION" />\n');
addBeforeClose('    <uses-permission android:name="android.permission.ACCESS_COARSE_LOCATION" />\n');
addBeforeClose('    <uses-feature android:name="android.hardware.camera" android:required="false" />\n');

await writeFile(manifestPath, xml, 'utf8');
console.log('Android CAMERA, BIOMETRIC, and LOCATION permissions configured.');
