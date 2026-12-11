package com.zone.erp.android;

import android.app.Activity;
import android.content.ActivityNotFoundException;
import android.content.Intent;
import android.net.Uri;
import android.os.Bundle;
import android.os.CancellationSignal;
import android.os.ParcelFileDescriptor;
import android.print.PageRange;
import android.print.PrintAttributes;
import android.print.PrintDocumentAdapter;
import android.print.PrintManager;
import android.util.Base64;
import android.webkit.WebView;
import android.webkit.WebViewClient;
import androidx.activity.result.ActivityResult;
import androidx.core.content.FileProvider;
import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.ActivityCallback;
import com.getcapacitor.annotation.CapacitorPlugin;
import java.io.File;
import java.io.FileOutputStream;
import java.io.IOException;
import java.io.OutputStream;
import java.nio.charset.StandardCharsets;

@CapacitorPlugin(name = "ZoneExport")
public class ZoneExportPlugin extends Plugin {
    private static final String PDF = "application/pdf";
    private static final int MAX_CONTENT_LENGTH = 16 * 1024 * 1024;

    @PluginMethod
    public void saveText(PluginCall call) {
        String mime = call.getString("mime");
        if (!"text/csv".equals(mime) && !"text/html".equals(mime)) {
            call.reject("Unsupported export format");
            return;
        }
        if (validContent(call, "text") != null) {
            chooseSaveLocation(call, mime, mime.equals("text/csv") ? ".csv" : ".html");
        }
    }

    @PluginMethod
    public void openPdf(PluginCall call) {
        String encoded = validContent(call, "base64");
        if (encoded == null) return;
        try {
            byte[] bytes = Base64.decode(encoded, Base64.DEFAULT);
            if (bytes.length < 5 || !new String(bytes, 0, 5, StandardCharsets.US_ASCII).equals("%PDF-")) {
                call.reject("Invalid PDF");
                return;
            }

            File cache = new File(getContext().getCacheDir(), "invoice-exports");
            if (!cache.isDirectory() && !cache.mkdirs()) throw new IOException("Cannot create export cache");
            File file = File.createTempFile("invoice-", ".pdf", cache);
            try (OutputStream stream = new FileOutputStream(file)) {
                stream.write(bytes);
            }
            Uri uri = FileProvider.getUriForFile(
                getContext(), getContext().getPackageName() + ".fileprovider", file, filename(call, ".pdf")
            );
            Intent view = new Intent(Intent.ACTION_VIEW)
                .setDataAndType(uri, PDF)
                .addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION);
            getActivity().runOnUiThread(() -> {
                try {
                    getActivity().startActivity(view);
                    resolve(call, "opened");
                } catch (ActivityNotFoundException ignored) {
                    chooseSaveLocation(call, PDF, ".pdf");
                } catch (RuntimeException error) {
                    call.reject("Could not open the PDF", error);
                }
            });
        } catch (IOException | RuntimeException error) {
            call.reject("Could not prepare the PDF", error);
        }
    }

    private void chooseSaveLocation(PluginCall call, String mime, String extension) {
        Intent save = new Intent(Intent.ACTION_CREATE_DOCUMENT)
            .addCategory(Intent.CATEGORY_OPENABLE)
            .setType(mime)
            .putExtra(Intent.EXTRA_TITLE, filename(call, extension));
        try {
            startActivityForResult(call, save, "onSaveLocation");
        } catch (RuntimeException error) {
            call.reject("Could not open the Android file picker", error);
        }
    }

    @ActivityCallback
    private void onSaveLocation(PluginCall call, ActivityResult result) {
        if (call == null) return;
        if (result.getResultCode() != Activity.RESULT_OK || result.getData() == null
            || result.getData().getData() == null) {
            resolve(call, "cancelled");
            return;
        }

        getBridge().execute(() -> {
            try (OutputStream stream = getContext().getContentResolver().openOutputStream(result.getData().getData(), "wt")) {
                if (stream == null) throw new IOException("File unavailable");
                String encoded = call.getString("base64");
                byte[] bytes = encoded == null
                    ? call.getString("text", "").getBytes(StandardCharsets.UTF_8)
                    : Base64.decode(encoded, Base64.DEFAULT);
                stream.write(bytes);
            } catch (IOException | RuntimeException error) {
                call.reject("Could not save the file", error);
                return;
            }
            resolve(call, "saved");
        });
    }

    @PluginMethod
    public void printHtml(PluginCall call) {
        String html = validContent(call, "html");
        String title = call.getString("title", "ZONE ERP");
        if (html == null) return;
        getActivity().runOnUiThread(() -> {
            PrintManager manager = getActivity().getSystemService(PrintManager.class);
            if (manager == null) {
                call.reject("Android printing is unavailable");
                return;
            }
            WebView printView = new WebView(getActivity());
            printView.getSettings().setBlockNetworkLoads(true);
            printView.getSettings().setAllowFileAccess(false);
            printView.getSettings().setAllowContentAccess(false);
            printView.setWebViewClient(new WebViewClient() {
                private boolean started;

                @Override
                public void onPageFinished(WebView view, String url) {
                    if (started) return;
                    started = true;
                    try {
                        PrintDocumentAdapter adapter = view.createPrintDocumentAdapter(title);
                        manager.print(title, new ReportPrintAdapter(adapter, view), new PrintAttributes.Builder().build());
                        call.resolve();
                    } catch (RuntimeException error) {
                        view.destroy();
                        call.reject("Could not open the Android print dialog", error);
                    }
                }
            });
            printView.loadDataWithBaseURL(null, html, "text/html", "UTF-8", null);
        });
    }

    private static String validContent(PluginCall call, String key) {
        String content = call.getString(key);
        if (content != null && !content.isEmpty() && content.length() <= MAX_CONTENT_LENGTH) return content;
        call.reject("Export is empty or too large");
        return null;
    }

    private static String filename(PluginCall call, String extension) {
        String name = call.getString("filename", "zone-export").replaceAll("[\\\\/:*?\"<>|\\p{Cntrl}]", "-");
        if (name.endsWith(extension)) name = name.substring(0, name.length() - extension.length());
        if (name.trim().isEmpty()) name = "zone-export";
        return name.substring(0, Math.min(name.length(), 100)) + extension;
    }

    private static void resolve(PluginCall call, String outcome) {
        JSObject result = new JSObject();
        result.put("outcome", outcome);
        call.resolve(result);
    }

    private static class ReportPrintAdapter extends PrintDocumentAdapter {
        private final PrintDocumentAdapter delegate;
        private final WebView view;

        ReportPrintAdapter(PrintDocumentAdapter delegate, WebView view) {
            this.delegate = delegate;
            this.view = view;
        }

        @Override
        public void onStart() {
            delegate.onStart();
        }

        @Override
        public void onLayout(PrintAttributes oldAttrs, PrintAttributes newAttrs, CancellationSignal signal,
                             LayoutResultCallback callback, Bundle extras) {
            delegate.onLayout(oldAttrs, newAttrs, signal, callback, extras);
        }

        @Override
        public void onWrite(PageRange[] pages, ParcelFileDescriptor file, CancellationSignal signal,
                            WriteResultCallback callback) {
            delegate.onWrite(pages, file, signal, callback);
        }

        @Override
        public void onFinish() {
            try {
                delegate.onFinish();
            } finally {
                view.destroy();
            }
        }
    }
}
