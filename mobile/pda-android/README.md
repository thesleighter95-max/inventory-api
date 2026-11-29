# DSH Mobile (Android)

This is an isolated Capacitor wrapper for the existing online DSH/PDA-MINI web application.

- Android application name: **DSH Mobile**
- Android application ID: `com.dsh.mobile`
- Existing web app: `https://pda-mini-mataram.vercel.app`
- Launcher artwork source: `../../public/dsh-icon.svg`

## Important behavior

The Android app loads the existing hosted web application. It does not copy, rename, or replace the web application, and it does not change the existing PDA-MINI identity in the backend/database.

The web app continues to run on its current domain, so its same-origin API configuration remains intact. The wrapper is isolated under `mobile/pda-android`; do not move this configuration into the root web app.

## Required location access

On launch, the native Android activity displays a clear explanation and requests precise or approximate location permission. If permission is denied, the app closes rather than allowing the web app to be used. On a later launch Android can show the permission prompt again; if Android has permanently blocked another prompt, the app offers a shortcut to its system app settings.

Location permission and the device location switch are separate. If location services are switched off, the app asks the user to enable them in Android Location settings. This launch gate does not implement background tracking or server-side radius monitoring.

## Build

Run from this directory:

```bash
npm install
npm run icons
npx @capacitor/assets generate --android --iconBackgroundColor '#07111f'
npx cap add android
node scripts/patch-android-manifest.mjs
node scripts/patch-android-location-gate.mjs
npx cap sync android
cd android
./gradlew assembleDebug
```

The debug APK is generated at:

```
android/app/build/outputs/apk/debug/app-debug.apk
```

A GitHub Actions workflow builds the APK when changes are pushed to the `mobile/pda-mini-android` branch, or when manually dispatched from the Actions tab.

## Validation required

Test first launch, denial once, denial with “don't ask again”, enabling permission in Settings, disabling device Location, sign-in, camera capture, barcode scanning, photo upload, and file selection on a physical Android device.
