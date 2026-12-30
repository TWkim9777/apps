package com.twkim.workout;

import android.Manifest;
import android.app.Activity;
import android.appwidget.AppWidgetManager;
import android.content.ActivityNotFoundException;
import android.content.ComponentName;
import android.content.Context;
import android.content.Intent;
import android.content.SharedPreferences;
import android.content.pm.PackageManager;
import android.net.Uri;
import android.os.Build;
import android.os.Bundle;
import android.view.ViewGroup;
import android.webkit.JavascriptInterface;
import android.webkit.RenderProcessGoneDetail;
import android.webkit.WebChromeClient;
import android.webkit.WebResourceError;
import android.webkit.WebResourceRequest;
import android.webkit.WebSettings;
import android.webkit.WebView;
import android.webkit.WebViewClient;
import org.json.JSONObject;

/** 운동 앱 화면은 저장소의 웹앱을 그대로 띄운다. 화면만 고칠 때는 이 앱을 다시 안 깔아도 된다 */
public class MainActivity extends Activity {
    private static final String SITE = BuildConfig.SITE;
    private WebView web;
    private String setup = "";      // 웹앱에서 넘겨받은 연결 값. 화면이 한 번 가져가면 지운다

    @Override protected void onCreate(Bundle b) {
        super.onCreate(b);
        take(getIntent());
        open();
        Context app = getApplicationContext();
        new Thread(() -> { if (Art.refresh(app)) DragonWidget.refresh(app); }).start();
    }

    @Override protected void onNewIntent(Intent i) {
        super.onNewIntent(i);
        if (take(i)) web.loadUrl(SITE);
    }

    private boolean take(Intent i) {
        if (i == null || i.getData() == null || !"workoutapp".equals(i.getData().getScheme())) return false;
        String s = i.getStringExtra("data");
        if (s == null || s.length() > 200_000) return false;
        setup = s;
        i.setData(null);
        return true;
    }

    private void open() {
        web = new WebView(this);
        web.setBackgroundColor(0xFF0F1218);
        WebSettings s = web.getSettings();
        s.setJavaScriptEnabled(true);
        s.setDomStorageEnabled(true);
        s.setMediaPlaybackRequiresUserGesture(false);
        s.setAllowFileAccess(false);
        s.setAllowContentAccess(false);
        s.setTextZoom(100);
        WebView.setWebContentsDebuggingEnabled(BuildConfig.DEBUG);
        web.addJavascriptInterface(new Bridge(), "WorkoutApp");
        web.setWebChromeClient(new WebChromeClient());
        web.setWebViewClient(new WebViewClient() {
            // 운동 앱 밖의 주소는 브라우저로. 이 창에는 운동 앱만 뜨게 해서 다른 사이트가 앱 기능을 못 부르게 한다
            @Override public boolean shouldOverrideUrlLoading(WebView v, WebResourceRequest r) {
                if (r.getUrl().toString().startsWith(SITE)) return false;
                if (r.isForMainFrame()) outside(r.getUrl().toString());
                return true;
            }
            @Override public void onReceivedError(WebView v, WebResourceRequest r, WebResourceError e) {
                if (!r.isForMainFrame()) return;
                v.loadDataWithBaseURL(null, "<meta name=viewport content='width=device-width'><body style='background:#0f1218;color:#e5e7eb;font:17px sans-serif;display:grid;place-content:center;height:90vh;text-align:center'>"
                        + "인터넷이 안 돼서 못 열었어요<p><a href='" + SITE + "' style='color:#22c55e;font-weight:700'>다시 열기</a>", "text/html", "utf-8", null);
            }
            @Override public boolean onRenderProcessGone(WebView v, RenderProcessGoneDetail d) {
                ((ViewGroup) v.getParent()).removeView(v);
                v.destroy();
                open();
                return true;
            }
        });
        setContentView(web);
        web.loadUrl(SITE);
    }

    private void outside(String url) {
        if (!url.startsWith("https://")) return;
        try { startActivity(new Intent(Intent.ACTION_VIEW, Uri.parse(url)).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)); }
        catch (ActivityNotFoundException ignored) { }
    }

    @SuppressWarnings("deprecation")
    @Override public void onBackPressed() { moveTaskToBack(true); }

    @Override public void onRequestPermissionsResult(int code, String[] names, int[] got) {
        remindOn(got.length > 0 && got[0] == PackageManager.PERMISSION_GRANTED);
    }

    private void remindOn(boolean ok) {
        Store.of(this).edit().putBoolean("remind", ok).apply();
        Clock.schedule(this);
        web.evaluateJavascript("window.onAppRemind&&onAppRemind(" + ok + ")", null);
    }

    /** 화면(index.html)이 부르는 것 */
    private final class Bridge {
        @JavascriptInterface public int version() { return BuildConfig.VERSION_CODE; }

        /** 용의 상태가 바뀔 때마다: 위젯이 바로 따라 바뀐다 */
        @JavascriptInterface public void dragon(int level, boolean done, String today) {
            if (level < 0 || !today.matches("\\d{4}-\\d{2}-\\d{2}")) return;
            Context c = getApplicationContext();
            SharedPreferences p = Store.of(c);
            String on = done ? today : "";
            if (done) Clock.clearNote(c);
            if (p.getInt("level", -1) == level && p.getString("doneOn", "").equals(on)) return;
            p.edit().putInt("level", level).putString("doneOn", on).putLong("pokeUntil", 0).commit();
            DragonWidget.refresh(c);
        }

        @JavascriptInterface public boolean hasWidget() { return DragonWidget.ids(getApplicationContext()).length > 0; }

        @JavascriptInterface public boolean pin() {
            AppWidgetManager m = AppWidgetManager.getInstance(getApplicationContext());
            return m.isRequestPinAppWidgetSupported() && m.requestPinAppWidget(new ComponentName(getApplicationContext(), DragonWidget.class), null, null);
        }

        @JavascriptInterface public boolean reminding() { return Store.of(getApplicationContext()).getBoolean("remind", false); }

        @JavascriptInterface public void remind(boolean on) {
            runOnUiThread(() -> {
                if (on && Build.VERSION.SDK_INT >= 33 && checkSelfPermission(Manifest.permission.POST_NOTIFICATIONS) != PackageManager.PERMISSION_GRANTED)
                    requestPermissions(new String[]{Manifest.permission.POST_NOTIFICATIONS}, 1);
                else remindOn(on);
            });
        }

        @JavascriptInterface public void open(String url) { runOnUiThread(() -> outside(url)); }

        /** 웹앱에서 넘겨받은 연결 값(한 번만) */
        @JavascriptInterface public synchronized String setup() {
            String s = setup;
            setup = "";
            try { return s.isEmpty() ? "" : new JSONObject(s).toString(); } catch (Exception e) { return ""; }
        }
    }
}
