# DSH Mobile (Android)

This is an isolated Capacitor wrapper for the existing online DSH/PDA-MINI web application.

- Android application name: **DSH Mobile**
- Android application ID: `com.dsh.mobile`
- Existing web app: `https://pda-mini-mataram.vercel.app`
- Launcher artwork source: `../../public/dsh-icon.svg`

## Important behavior

The Android app loads the existing hosted web application. It does not copy, rename, or replace the web application, and it does not change the existing PDA-MINI identity in the backend/database.

The web app continues to run on its current domain, so its same-origin API configuration remains intact. The wrapper is isolated under `mobile/pda-android`; do not move this configuration into the root web app.

## Build

Run from this directory:

```bash
npm install
npm run icons
npx @capacitor/assets generate --android --iconBackgroundColor '#07111f'
npx cap add android
npx cap sync android
cd android
./gradlew assembleDebug
```

The debug APK is generated at:

```
android/app/build/outputs/apk/debug/app-debug.apk
```

A GitHub Actions workflow builds the APK when changes are pushed to the `mobile/pda-mini-android` branch, or when manually dispatched from the Actions tab.

## Validation still required

Test sign-in, camera capture, barcode scanning, GPS/location, photo upload, and file selection on a physical Android device. These browser APIs depend on Android WebView permissions and the deployed website's HTTPS origin.
