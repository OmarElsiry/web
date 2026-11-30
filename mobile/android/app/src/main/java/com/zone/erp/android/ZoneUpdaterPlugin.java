package com.zone.erp.android;

import android.content.Context;
import android.content.Intent;
import android.content.pm.PackageInfo;
import android.content.pm.PackageManager;
import android.graphics.Color;
import android.net.Uri;
import android.os.Build;
import android.provider.Settings;
import android.view.View;
import android.view.Window;
import androidx.core.content.FileProvider;
import androidx.core.content.pm.PackageInfoCompat;
import androidx.core.view.WindowCompat;
import androidx.core.view.WindowInsetsControllerCompat;
import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;
import java.io.BufferedInputStream;
import java.io.File;
import java.io.FileOutputStream;
import java.io.InputStream;
import java.net.HttpURLConnection;
import java.net.URL;
import java.security.MessageDigest;
import java.util.Locale;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import java.util.concurrent.atomic.AtomicBoolean;

@CapacitorPlugin(name = "ZoneUpdater")
public class ZoneUpdaterPlugin extends Plugin {

    private final ExecutorService executor = Executors.newSingleThreadExecutor();
    private final AtomicBoolean isDownloading = new AtomicBoolean(false);
    private volatile File pendingInstallFile = null;

    @PluginMethod
    public void getAppInfo(PluginCall call) {
        try {
            Context ctx = getContext();
            PackageInfo info = ctx.getPackageManager().getPackageInfo(ctx.getPackageName(), 0);
            long versionCode = PackageInfoCompat.getLongVersionCode(info);
            String versionName = info.versionName != null ? info.versionName : "1.0.0";

            JSObject result = new JSObject();
            result.put("appId", ctx.getPackageName());
            result.put("versionCode", versionCode);
            result.put("versionName", versionName);
            result.put("canInstallPackages", canInstallPackagesInternal());
            call.resolve(result);
        } catch (Exception e) {
            call.reject("Failed to read app version info: " + e.getMessage());
        }
    }

    @PluginMethod
    public void canInstallPackages(PluginCall call) {
        JSObject result = new JSObject();
        result.put("allowed", canInstallPackagesInternal());
        call.resolve(result);
    }

    @PluginMethod
    public void openInstallPermissionSettings(PluginCall call) {
        openUnknownSourcesSettings();
        call.resolve();
    }

    @PluginMethod
    public void setTopBarColor(PluginCall call) {
        String hex = call.getString("color", "#FFFFFF");
        boolean darkIcons = Boolean.TRUE.equals(call.getBoolean("darkIcons", true));
        getActivity().runOnUiThread(() -> {
            try {
                Window window = getActivity().getWindow();
                View decor = window.getDecorView();
                decor.setBackgroundColor(Color.parseColor(hex));
                WindowInsetsControllerCompat controller = WindowCompat.getInsetsController(window, decor);
                if (controller != null) {
                    controller.setAppearanceLightStatusBars(darkIcons);
                    controller.setAppearanceLightNavigationBars(darkIcons);
                }
                call.resolve();
            } catch (Exception e) {
                call.reject("Invalid top bar color: " + e.getMessage());
            }
        });
    }

    @PluginMethod
    public void downloadAndInstall(PluginCall call) {
        String urlStr = call.getString("url", "");
        String expectedSha256 = call.getString("sha256", "");

        if (urlStr == null || !isTrustedUpdateUrl(urlStr)) {
            call.reject("Untrusted update URL");
            return;
        }

        if (!isDownloading.compareAndSet(false, true)) {
            call.reject("Update download is already in progress");
            return;
        }

        emitStatus("downloading", 0, 0, 0, null);

        executor.execute(() -> {
            HttpURLConnection connection = null;
            File tempFile = null;
            try {
                File updatesDir = new File(getContext().getCacheDir(), "updates");
                if (!updatesDir.exists() && !updatesDir.mkdirs()) {
                    throw new IllegalStateException("Unable to create updates cache directory");
                }
                tempFile = new File(updatesDir, "zone-erp-update.apk.tmp");
                File targetFile = new File(updatesDir, "zone-erp-update.apk");

                URL url = new URL(urlStr);
                connection = (HttpURLConnection) url.openConnection();
                connection.setInstanceFollowRedirects(true);
                connection.setConnectTimeout(15000);
                connection.setReadTimeout(60000);
                connection.setRequestProperty("Cache-Control", "no-cache");
                connection.connect();

                int statusCode = connection.getResponseCode();
                if (statusCode < 200 || statusCode >= 300) {
                    throw new IllegalStateException("Server returned HTTP " + statusCode);
                }

                long totalBytes = connection.getContentLengthLong();
                MessageDigest digest = MessageDigest.getInstance("SHA-256");

                try (
                    InputStream input = new BufferedInputStream(connection.getInputStream());
                    FileOutputStream output = new FileOutputStream(tempFile)
                ) {
                    byte[] buffer = new byte[16384];
                    long downloaded = 0;
                    int lastProgress = -1;
                    long lastEmitMs = 0;
                    int bytesRead;

                    while ((bytesRead = input.read(buffer)) != -1) {
                        output.write(buffer, 0, bytesRead);
                        digest.update(buffer, 0, bytesRead);
                        downloaded += bytesRead;

                        int progress = totalBytes > 0
                            ? (int) Math.min(99, (downloaded * 100L) / totalBytes)
                            : 0;
                        long now = System.currentTimeMillis();
                        if (progress != lastProgress && (progress - lastProgress >= 3 || now - lastEmitMs >= 150)) {
                            lastProgress = progress;
                            lastEmitMs = now;
                            emitStatus("downloading", progress, downloaded, totalBytes, null);
                        }
                    }
                    output.flush();
                }

                emitStatus("verifying", 100, tempFile.length(), totalBytes, null);

                String actualSha256 = toHex(digest.digest());
                if (expectedSha256 != null && !expectedSha256.trim().isEmpty()) {
                    if (!actualSha256.equalsIgnoreCase(expectedSha256.trim())) {
                        //noinspection ResultOfMethodCallIgnored
                        tempFile.delete();
                        throw new SecurityException("APK checksum verification failed");
                    }
                }

                if (targetFile.exists()) {
                    //noinspection ResultOfMethodCallIgnored
                    targetFile.delete();
                }
                if (!tempFile.renameTo(targetFile)) {
                    throw new IllegalStateException("Failed to finalize downloaded APK");
                }

                if (!canInstallPackagesInternal()) {
                    pendingInstallFile = targetFile;
                    emitStatus("needs_permission", 100, targetFile.length(), targetFile.length(), null);
                    openUnknownSourcesSettings();

                    JSObject result = new JSObject();
                    result.put("started", true);
                    result.put("needsPermission", true);
                    call.resolve(result);
                    return;
                }

                pendingInstallFile = null;
                emitStatus("installing", 100, targetFile.length(), targetFile.length(), null);
                launchApkInstaller(targetFile);

                JSObject result = new JSObject();
                result.put("started", true);
                result.put("needsPermission", false);
                call.resolve(result);
            } catch (Exception e) {
                if (tempFile != null && tempFile.exists()) {
                    //noinspection ResultOfMethodCallIgnored
                    tempFile.delete();
                }
                emitStatus("error", 0, 0, 0, e.getMessage());
                call.reject(e.getMessage() != null ? e.getMessage() : "Update download failed");
            } finally {
                if (connection != null) {
                    connection.disconnect();
                }
                isDownloading.set(false);
            }
        });
    }

    @Override
    protected void handleOnResume() {
        super.handleOnResume();
        File pending = pendingInstallFile;
        if (pending != null && pending.exists() && canInstallPackagesInternal()) {
            pendingInstallFile = null;
            emitStatus("installing", 100, pending.length(), pending.length(), null);
            launchApkInstaller(pending);
        }
    }

    @Override
    protected void handleOnDestroy() {
        executor.shutdownNow();
        super.handleOnDestroy();
    }

    private boolean canInstallPackagesInternal() {
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
            return getContext().getPackageManager().canRequestPackageInstalls();
        }
        return true;
    }

    private void openUnknownSourcesSettings() {
        if (Build.VERSION.SDK_INT < Build.VERSION_CODES.O) {
            return;
        }
        getActivity().runOnUiThread(() -> {
            try {
                Intent intent = new Intent(
                    Settings.ACTION_MANAGE_UNKNOWN_APP_SOURCES,
                    Uri.parse("package:" + getContext().getPackageName())
                );
                intent.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
                getActivity().startActivity(intent);
            } catch (Exception ignored) {
                // Fallback ignored if OEM hides settings activity
            }
        });
    }

    private void launchApkInstaller(File apkFile) {
        getActivity().runOnUiThread(() -> {
            try {
                Context ctx = getContext();
                Uri apkUri = FileProvider.getUriForFile(
                    ctx,
                    ctx.getPackageName() + ".fileprovider",
                    apkFile
                );
                Intent intent = new Intent(Intent.ACTION_VIEW);
                intent.setDataAndType(apkUri, "application/vnd.android.package-archive");
                intent.addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION | Intent.FLAG_ACTIVITY_NEW_TASK);
                getActivity().startActivity(intent);
            } catch (Exception e) {
                emitStatus("error", 0, 0, 0, "Could not launch installer: " + e.getMessage());
            }
        });
    }

    private boolean isTrustedUpdateUrl(String rawUrl) {
        try {
            Uri uri = Uri.parse(rawUrl);
            String scheme = uri.getScheme();
            String host = uri.getHost();
            if (scheme == null || host == null) {
                return false;
            }
            String lowerHost = host.toLowerCase(Locale.US);
            if ("https".equalsIgnoreCase(scheme)) {
                return lowerHost.equals("stash-re.vercel.app") || lowerHost.endsWith(".vercel.app");
            }
            if ("http".equalsIgnoreCase(scheme)) {
                return lowerHost.equals("localhost") || lowerHost.equals("10.0.2.2") || lowerHost.equals("127.0.0.1");
            }
            return false;
        } catch (Exception e) {
            return false;
        }
    }

    private void emitStatus(String stage, int progress, long downloadedBytes, long totalBytes, String message) {
        JSObject data = new JSObject();
        data.put("stage", stage);
        data.put("progress", progress);
        data.put("downloadedBytes", downloadedBytes);
        data.put("totalBytes", totalBytes);
        if (message != null) {
            data.put("message", message);
        }
        notifyListeners("updateStatus", data);
    }

    private static String toHex(byte[] bytes) {
        StringBuilder sb = new StringBuilder(bytes.length * 2);
        for (byte b : bytes) {
            sb.append(String.format(Locale.US, "%02x", b));
        }
        return sb.toString();
    }
}
