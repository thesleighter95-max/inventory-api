import { readdir, readFile, writeFile } from 'node:fs/promises';
import { resolve, join } from 'node:path';

const javaRoot = resolve(import.meta.dirname, '../android/app/src/main/java');

async function findMainActivity(dir) {
  for (const entry of await readdir(dir, { withFileTypes: true })) {
    const path = join(dir, entry.name);
    if (entry.isDirectory()) {
      const found = await findMainActivity(path);
      if (found) return found;
    } else if (entry.name === 'MainActivity.java') {
      return path;
    }
  }
  return null;
}

const activityPath = await findMainActivity(javaRoot);
if (!activityPath) throw new Error('Generated Capacitor MainActivity.java was not found.');

const original = await readFile(activityPath, 'utf8');
const packageLine = original.match(/^package\s+([\w.]+);/m)?.[0];
if (!packageLine || !original.includes('extends BridgeActivity')) {
  throw new Error('MainActivity is not the expected default Capacitor BridgeActivity. Refusing to overwrite it.');
}

const java = `${packageLine}

import android.Manifest;
import android.app.AlertDialog;
import android.content.Intent;
import android.content.SharedPreferences;
import android.content.pm.PackageManager;
import android.location.LocationManager;
import android.os.Bundle;
import android.provider.Settings;
import android.content.ContentValues;
import android.net.Uri;
import android.os.Build;
import android.os.Environment;
import android.provider.MediaStore;
import android.util.Base64;
import android.webkit.JavascriptInterface;
import android.widget.Toast;
import java.io.OutputStream;

import androidx.activity.OnBackPressedCallback;
import androidx.core.app.ActivityCompat;
import androidx.core.content.ContextCompat;

import com.getcapacitor.BridgeActivity;

public class MainActivity extends BridgeActivity {
    private static final int LOCATION_PERMISSION_REQUEST = 7314;
    private static final String PREFS = "dsh_location_gate";
    private static final String ASKED_BEFORE = "asked_location_before";
    private boolean gateStarted = false;
    private boolean settingsDialogVisible = false;
    private boolean gatePassed = false;
    private OnBackPressedCallback gateBackCallback;

    @Override
    public void onCreate(Bundle savedInstanceState) {
        super.onCreate(savedInstanceState);
        getBridge().getWebView().addJavascriptInterface(new DshDownloadBridge(), "DSHDownload");
        gateStarted = true;
        gateBackCallback = new OnBackPressedCallback(true) {
            @Override public void handleOnBackPressed() {
                // Abaikan tombol Back sampai izin lokasi dan layanan lokasi siap.
            }
        };
        getOnBackPressedDispatcher().addCallback(this, gateBackCallback);
        enforceLocationGate();
    }

    @Override
    public void onResume() {
        super.onResume();
        if (!gateStarted) return;
        if (hasLocationPermission() && isLocationEnabled()) {
            gatePassed = true;
            if (gateBackCallback != null) gateBackCallback.setEnabled(false);
        } else {
            gatePassed = false;
            if (gateBackCallback != null) gateBackCallback.setEnabled(true);
            if (hasLocationPermission()) showLocationServicesDialog();
        }
    }

    private boolean hasLocationPermission() {
        return ContextCompat.checkSelfPermission(this, Manifest.permission.ACCESS_FINE_LOCATION)
                == PackageManager.PERMISSION_GRANTED
            || ContextCompat.checkSelfPermission(this, Manifest.permission.ACCESS_COARSE_LOCATION)
                == PackageManager.PERMISSION_GRANTED;
    }

    private boolean isLocationEnabled() {
        LocationManager manager = (LocationManager) getSystemService(LOCATION_SERVICE);
        if (manager == null) return false;
        try {
            return manager.isProviderEnabled(LocationManager.GPS_PROVIDER)
                || manager.isProviderEnabled(LocationManager.NETWORK_PROVIDER);
        } catch (Exception ignored) {
            return false;
        }
    }

    private void enforceLocationGate() {
        if (hasLocationPermission()) {
            if (!isLocationEnabled()) showLocationServicesDialog();
            else { gatePassed = true; if (gateBackCallback != null) gateBackCallback.setEnabled(false); }
            return;
        }

        SharedPreferences prefs = getSharedPreferences(PREFS, MODE_PRIVATE);
        boolean askedBefore = prefs.getBoolean(ASKED_BEFORE, false);
        boolean canAskAgain = ActivityCompat.shouldShowRequestPermissionRationale(
            this, Manifest.permission.ACCESS_FINE_LOCATION
        ) || ActivityCompat.shouldShowRequestPermissionRationale(
            this, Manifest.permission.ACCESS_COARSE_LOCATION
        );

        if (askedBefore && !canAskAgain) {
            showAppSettingsDialog();
            return;
        }

        new AlertDialog.Builder(this)
            .setTitle("Izin lokasi diperlukan")
            .setMessage("DSH Mobile memerlukan izin lokasi saat aplikasi digunakan untuk validasi area operasional. Lokasi tidak digunakan secara tersembunyi. Jika izin ditolak, aplikasi akan ditutup.")
            .setCancelable(false)
            .setPositiveButton("Lanjutkan", (dialog, which) -> {
                prefs.edit().putBoolean(ASKED_BEFORE, true).apply();
                ActivityCompat.requestPermissions(
                    this,
                    new String[] {
                        Manifest.permission.ACCESS_FINE_LOCATION,
                        Manifest.permission.ACCESS_COARSE_LOCATION
                    },
                    LOCATION_PERMISSION_REQUEST
                );
            })
            .show();
    }

    @Override
    public void onRequestPermissionsResult(int requestCode, String[] permissions, int[] grantResults) {
        super.onRequestPermissionsResult(requestCode, permissions, grantResults);
        if (requestCode != LOCATION_PERMISSION_REQUEST) return;

        if (hasLocationPermission()) {
            if (!isLocationEnabled()) showLocationServicesDialog();
            else { gatePassed = true; if (gateBackCallback != null) gateBackCallback.setEnabled(false); }
        } else {
            finishAndRemoveTask();
        }
    }

    private void showAppSettingsDialog() {
        if (settingsDialogVisible || isFinishing()) return;
        settingsDialogVisible = true;
        new AlertDialog.Builder(this)
            .setTitle("Izin lokasi diblokir")
            .setMessage("Android tidak menampilkan permintaan izin lagi. Aktifkan izin Lokasi untuk DSH Mobile melalui Pengaturan aplikasi.")
            .setCancelable(false)
            .setPositiveButton("Buka Pengaturan", (dialog, which) -> {
                settingsDialogVisible = false;
                Intent intent = new Intent(Settings.ACTION_APPLICATION_DETAILS_SETTINGS);
                intent.setData(android.net.Uri.parse("package:" + getPackageName()));
                startActivity(intent);
            })
            .setNegativeButton("Keluar", (dialog, which) -> finishAndRemoveTask())
            .show();
    }

    private void showLocationServicesDialog() {
        if (settingsDialogVisible || isFinishing()) return;
        settingsDialogVisible = true;
        new AlertDialog.Builder(this)
            .setTitle("GPS belum aktif")
            .setMessage("Aktifkan layanan Lokasi perangkat agar DSH Mobile dapat digunakan.")
            .setCancelable(false)
            .setPositiveButton("Pengaturan Lokasi", (dialog, which) -> {
                settingsDialogVisible = false;
                startActivity(new Intent(Settings.ACTION_LOCATION_SOURCE_SETTINGS));
            })
            .setNegativeButton("Keluar", (dialog, which) -> finishAndRemoveTask())
            .show();
    }
    private final class DshDownloadBridge {
        @JavascriptInterface
        public void saveBase64File(String fileName, String mimeType, String base64Data) {
            String safeName = fileName == null ? "DSH_Report.xlsx" : fileName.replaceAll("[\\\\/:*?\\\"<>|]", "_");
            if (safeName.trim().isEmpty()) safeName = "DSH_Report.xlsx";
            String safeMime = (mimeType == null || mimeType.trim().isEmpty())
                ? "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet" : mimeType;
            try {
                byte[] bytes = Base64.decode(base64Data, Base64.DEFAULT);
                if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) {
                    ContentValues values = new ContentValues();
                    values.put(MediaStore.Downloads.DISPLAY_NAME, safeName);
                    values.put(MediaStore.Downloads.MIME_TYPE, safeMime);
                    values.put(MediaStore.Downloads.RELATIVE_PATH, Environment.DIRECTORY_DOWNLOADS + "/DSH Reports");
                    values.put(MediaStore.Downloads.IS_PENDING, 1);
                    Uri savedUri = getContentResolver().insert(MediaStore.Downloads.EXTERNAL_CONTENT_URI, values);
                    if (savedUri == null) throw new IllegalStateException("Android tidak dapat membuat file di folder Download.");
                    try (OutputStream output = getContentResolver().openOutputStream(savedUri)) {
                        if (output == null) throw new IllegalStateException("Tidak dapat membuka file tujuan.");
                        output.write(bytes);
                        output.flush();
                    }
                    ContentValues done = new ContentValues();
                    done.put(MediaStore.Downloads.IS_PENDING, 0);
                    getContentResolver().update(savedUri, done, null, null);
                } else {
                    java.io.File folder = new java.io.File(getExternalFilesDir(Environment.DIRECTORY_DOWNLOADS), "DSH Reports");
                    if (!folder.exists() && !folder.mkdirs()) throw new IllegalStateException("Folder Download tidak dapat dibuat.");
                    java.io.File outputFile = new java.io.File(folder, safeName);
                    try (java.io.FileOutputStream output = new java.io.FileOutputStream(outputFile)) { output.write(bytes); }
                }
                runOnUiThread(() -> Toast.makeText(MainActivity.this, "File tersimpan di Download/DSH Reports", Toast.LENGTH_LONG).show());
            } catch (Exception error) {
                String message = error.getMessage() == null ? "Gagal menyimpan file." : error.getMessage();
                runOnUiThread(() -> Toast.makeText(MainActivity.this, message, Toast.LENGTH_LONG).show());
            }
        }
    }

}
`;

await writeFile(activityPath, java, 'utf8');
console.log(`Native DSH location gate installed in ${activityPath}`);
