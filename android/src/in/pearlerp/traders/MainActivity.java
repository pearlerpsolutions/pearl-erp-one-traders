/* Android app: one web view that opens the files packed inside the app.
 * It asks for no permission. Saving uses the system file picker, and the daily
 * copy goes to Download/Pearl ERP One.
 * SPDX-License-Identifier: GPL-3.0-or-later
 */
package in.pearlerp.traders;

import android.app.Activity;
import android.content.ContentResolver;
import android.content.ContentValues;
import android.content.Context;
import android.content.Intent;
import android.database.Cursor;
import android.net.Uri;
import android.os.Build;
import android.os.Bundle;
import android.print.PrintAttributes;
import android.print.PrintManager;
import android.webkit.JavascriptInterface;
import android.webkit.ValueCallback;
import android.webkit.WebChromeClient;
import android.webkit.WebSettings;
import android.webkit.WebView;
import android.webkit.WebViewClient;
import android.widget.Toast;

import java.io.ByteArrayInputStream;
import java.io.File;
import java.io.FileInputStream;
import java.io.FileOutputStream;
import java.io.IOException;
import java.io.InputStream;
import java.io.OutputStream;
import java.util.Arrays;
import java.util.Comparator;

public class MainActivity extends Activity {
    private static final int SAVE = 1, PICK = 2, KEEP_DAYS = 30;
    private static final String HOME = "file:///android_asset/www/index.html";
    private static final String FOLDER = "Download/Pearl ERP One/";
    private static final Uri DOWNLOADS = Uri.parse("content://media/external/downloads");

    private WebView web;
    private ValueCallback<Uri[]> picking;
    private String saveId;

    @Override
    protected void onCreate(Bundle state) {
        super.onCreate(state);
        if (state != null) saveId = state.getString("saveId");
        web = new WebView(this);
        setContentView(web);
        WebSettings s = web.getSettings();
        s.setJavaScriptEnabled(true);
        s.setDomStorageEnabled(true);
        s.setDatabaseEnabled(true);
        s.setBuiltInZoomControls(false);
        s.setSupportMultipleWindows(false);
        web.addJavascriptInterface(new Bridge(), "PearlNative");
        web.setWebViewClient(new WebViewClient() {
            @Override
            public boolean shouldOverrideUrlLoading(WebView v, String url) {
                return !url.startsWith("file:///android_asset/");
            }
        });
        web.setWebChromeClient(new WebChromeClient() {
            @Override
            public boolean onShowFileChooser(WebView v, ValueCallback<Uri[]> cb, FileChooserParams p) {
                if (picking != null) picking.onReceiveValue(null);
                picking = cb;
                try {
                    String[] types = p.getAcceptTypes();
                    boolean image = types != null && types.length > 0 && types[0] != null && types[0].startsWith("image/");
                    Intent i = new Intent(Intent.ACTION_OPEN_DOCUMENT);
                    i.addCategory(Intent.CATEGORY_OPENABLE);
                    i.setType(image ? "image/*" : "*/*");
                    startActivityForResult(i, PICK);
                    return true;
                } catch (Exception e) {
                    picking = null;
                    say("No app on this phone can open files");
                    return false;
                }
            }
        });
        web.loadUrl(HOME);
    }

    @Override
    protected void onSaveInstanceState(Bundle out) {
        super.onSaveInstanceState(out);
        out.putString("saveId", saveId);
    }

    /** The page decides: close a box, go back a page, or say "exit". */
    @Override
    public void onBackPressed() {
        web.evaluateJavascript("window.PearlBack ? PearlBack() : 'exit'", new ValueCallback<String>() {
            @Override
            public void onReceiveValue(String r) {
                if (r == null || r.contains("exit") || r.equals("null")) moveTaskToBack(true);
            }
        });
    }

    /** Leaving the app is a good moment to refresh the day's copy. */
    @Override
    protected void onStop() {
        super.onStop();
        if (saveId == null && picking == null) web.evaluateJavascript("window.PearlAutoBackup && PearlAutoBackup(), 0", null);
    }

    @Override
    protected void onDestroy() {
        web.destroy();
        super.onDestroy();
    }

    @Override
    protected void onActivityResult(int code, int result, Intent data) {
        Uri uri = result == RESULT_OK && data != null ? data.getData() : null;
        if (code == PICK) {
            if (picking != null) picking.onReceiveValue(uri == null ? null : new Uri[]{uri});
            picking = null;
        } else if (code == SAVE) {
            String id = saveId;
            saveId = null;
            if (uri == null) {
                reply(id, false, "");
                return;
            }
            try {
                OutputStream o = getContentResolver().openOutputStream(uri, "w");
                copy(new FileInputStream(pending("save")), o);
                reply(id, true, "the place you chose");
            } catch (Exception e) {
                reply(id, false, "The file could not be written.");
            }
        }
    }

    private File pending(String what) {
        return new File(getCacheDir(), what + ".tmp");
    }

    private static void copy(InputStream in, OutputStream out) throws IOException {
        if (out == null) throw new IOException("closed");
        try {
            byte[] b = new byte[65536];
            int n;
            while ((n = in.read(b)) > 0) out.write(b, 0, n);
            out.flush();
        } finally {
            in.close();
            out.close();
        }
    }

    private void say(final String t) {
        runOnUiThread(new Runnable() {
            @Override
            public void run() {
                Toast.makeText(MainActivity.this, t, Toast.LENGTH_LONG).show();
            }
        });
    }

    private static String quote(String s) {
        return "'" + String.valueOf(s).replace("\\", "\\\\").replace("'", "\\'").replace("\n", " ").replace("\r", " ") + "'";
    }

    private void reply(final String id, final boolean ok, final String info) {
        runOnUiThread(new Runnable() {
            @Override
            public void run() {
                web.evaluateJavascript("window.PearlReply && PearlReply(" + quote(id) + "," + ok + "," + quote(info) + ")", null);
            }
        });
    }

    /** What the page can ask the phone to do. */
    private class Bridge {
        private StringBuilder text = new StringBuilder();

        @JavascriptInterface
        public synchronized void begin() {
            text = new StringBuilder();
        }

        @JavascriptInterface
        public synchronized void append(String part) {
            text.append(part);
        }

        private byte[] take() throws IOException {
            byte[] b = text.toString().getBytes("UTF-8");
            text = new StringBuilder();
            return b;
        }

        @JavascriptInterface
        public synchronized void save(final String id, final String name, final String mime) {
            try {
                // Kept on disk, so the save still works if Android closes the app while you choose a folder.
                copy(new ByteArrayInputStream(take()), new FileOutputStream(pending("save")));
            } catch (Exception e) {
                reply(id, false, "There is not enough free space on this phone.");
                return;
            }
            runOnUiThread(new Runnable() {
                @Override
                public void run() {
                    try {
                        Intent i = new Intent(Intent.ACTION_CREATE_DOCUMENT);
                        i.addCategory(Intent.CATEGORY_OPENABLE);
                        i.setType(mime);
                        i.putExtra(Intent.EXTRA_TITLE, name);
                        saveId = id;
                        startActivityForResult(i, SAVE);
                    } catch (Exception e) {
                        saveId = null;
                        reply(id, false, "No app on this phone can save files.");
                    }
                }
            });
        }

        @JavascriptInterface
        public String backupPlace() {
            return Build.VERSION.SDK_INT >= 29 ? "Downloads, inside the folder \"Pearl ERP One\"" : "the app's own folder in phone storage (Android/data/in.pearlerp.traders)";
        }

        @JavascriptInterface
        public synchronized void autoBackup(String id, String name) {
            try {
                byte[] b = take();
                if (Build.VERSION.SDK_INT >= 29) toDownloads(name, b);
                else toOwnFolder(name, b);
                reply(id, true, backupPlace());
            } catch (Exception e) {
                reply(id, false, "The daily copy could not be written.");
            }
        }

        @JavascriptInterface
        public void print(final String title) {
            runOnUiThread(new Runnable() {
                @Override
                public void run() {
                    try {
                        PrintManager pm = (PrintManager) getSystemService(Context.PRINT_SERVICE);
                        pm.print(title, web.createPrintDocumentAdapter(title), new PrintAttributes.Builder().setMediaSize(PrintAttributes.MediaSize.ISO_A4).build());
                    } catch (Exception e) {
                        say("Printing is not available on this phone");
                    }
                }
            });
        }
    }

    /** Android 10 and later: the shared Downloads folder, which needs no permission for our own files. */
    private void toDownloads(String name, byte[] b) throws IOException {
        ContentResolver r = getContentResolver();
        ContentValues v = new ContentValues();
        v.put("_display_name", name);
        v.put("mime_type", "application/json");
        v.put("relative_path", FOLDER);
        Uri fresh = r.insert(DOWNLOADS, v);
        if (fresh == null) throw new IOException("insert");
        copy(new ByteArrayInputStream(b), r.openOutputStream(fresh, "w"));
        // The new copy is safe on disk. Now remove today's older one, and copies past 30 days.
        long mine = Long.parseLong(fresh.getLastPathSegment());
        String stem = name.replaceAll("\\.json$", "");
        Cursor c = r.query(DOWNLOADS, new String[]{"_id", "_display_name"}, "relative_path=? AND _display_name LIKE 'Auto %'", new String[]{FOLDER}, "_id DESC");
        if (c == null) return;
        try {
            int kept = 0;
            while (c.moveToNext()) {
                long id = c.getLong(0);
                String n = String.valueOf(c.getString(1));
                if (id == mine) {
                    kept++;
                    continue;
                }
                if (n.startsWith(stem) || ++kept > KEEP_DAYS) r.delete(Uri.withAppendedPath(DOWNLOADS, String.valueOf(id)), null, null);
            }
        } finally {
            c.close();
        }
    }

    private void toOwnFolder(String name, byte[] b) throws IOException {
        File dir = getExternalFilesDir("Backups");
        if (dir == null) dir = new File(getFilesDir(), "Backups");
        if (!dir.exists() && !dir.mkdirs()) throw new IOException("folder");
        File part = new File(dir, name + ".part"), whole = new File(dir, name);
        copy(new ByteArrayInputStream(b), new FileOutputStream(part));
        if (whole.exists() && !whole.delete()) throw new IOException("old");
        if (!part.renameTo(whole)) throw new IOException("rename");
        File[] all = dir.listFiles();
        if (all == null || all.length <= KEEP_DAYS) return;
        Arrays.sort(all, new Comparator<File>() {
            @Override
            public int compare(File x, File y) {
                return Long.compare(x.lastModified(), y.lastModified());
            }
        });
        for (int i = 0; i < all.length - KEEP_DAYS; i++) if (!all[i].delete()) break;
    }
}
