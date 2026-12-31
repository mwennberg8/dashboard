package se.markus.filmserier.tv;

import android.app.Activity;
import android.content.Intent;
import android.content.pm.PackageManager;
import android.content.pm.ResolveInfo;
import android.graphics.Color;
import android.net.Uri;
import android.os.Bundle;
import android.os.Handler;
import android.os.SystemClock;
import android.view.KeyEvent;
import android.view.View;
import android.webkit.JavascriptInterface;
import android.webkit.RenderProcessGoneDetail;
import android.webkit.ValueCallback;
import android.webkit.WebResourceError;
import android.webkit.WebResourceRequest;
import android.webkit.WebResourceResponse;
import android.webkit.WebSettings;
import android.webkit.WebView;
import android.webkit.WebViewClient;

import java.io.IOException;
import java.net.Inet4Address;
import java.net.InetAddress;
import java.net.NetworkInterface;
import java.net.SocketException;
import java.security.SecureRandom;
import java.util.Collections;
import java.util.Locale;

/**
 * Visar Film &amp; Serier i helskärm, skickar fjärrkontrollens knappar till sidan och öppnar
 * streamingtjänsternas appar. Sidan ligger på webben, så den uppdateras utan att appen
 * installeras om.
 */
public final class MainActivity extends Activity implements TvServer.Lyssnare {
    private static final String ORIGIN = "https://mwennberg8.github.io";
    private static final String VY = ORIGIN + "/dashboard/film/?tv=1";
    private static final String INGET_NAT = "<!doctype html><html lang=\"sv\"><meta charset=\"utf-8\"><meta name=\"viewport\" content=\"width=device-width\">"
            + "<body style=\"margin:0;height:100vh;display:flex;flex-direction:column;align-items:center;justify-content:center;background:#1b0c0e;color:#fbf1ef;font-family:sans-serif\">"
            + "<h1 style=\"font-size:30px;margin:0 0 12px\">Tv:n f\u00e5r ingen kontakt</h1><p style=\"font-size:18px;margin:0;color:#dfcbc8\">Kontrollera att tv:n har internet. Appen f\u00f6rs\u00f6ker igen av sig sj\u00e4lv.</p>";
    /* Utan tecken som är lätta att blanda ihop: 0/O, 1/I/L, 2/Z, 5/S, 8/B. */
    private static final String TECKEN = "ACDEFGHJKMNPQRTUVWXY34679";
    private static final long BORTA_MS = 30 * 60 * 1000L;

    private final Handler tid = new Handler();
    private final Runnable igen = new Runnable() { @Override public void run() { ladda(); } };
    private WebView webb;
    private TvServer server;
    private String kod;
    private volatile String koppling = "";
    private volatile boolean framme;
    private boolean fel;
    private long borta;

    @Override protected void onCreate(Bundle sparat) {
        super.onCreate(sparat);
        SecureRandom slump = new SecureRandom();
        StringBuilder b = new StringBuilder();
        for (int i = 0; i < 6; i++) b.append(TECKEN.charAt(slump.nextInt(TECKEN.length())));
        kod = b.toString();
        server = new TvServer(kod, ORIGIN, this);
        bygg();
    }

    private void bygg() {
        webb = new WebView(this);
        webb.setBackgroundColor(Color.rgb(27, 12, 14));
        webb.setVerticalScrollBarEnabled(false);
        webb.setHorizontalScrollBarEnabled(false);
        WebSettings s = webb.getSettings();
        s.setJavaScriptEnabled(true);
        s.setDomStorageEnabled(true);
        s.setUseWideViewPort(true);
        s.setLoadWithOverviewMode(true);
        s.setTextZoom(100);
        webb.addJavascriptInterface(new Bro(), "TvApp");
        webb.setWebViewClient(new Klient());
        setContentView(webb);
        ladda();
    }

    private void ladda() {
        tid.removeCallbacks(igen);
        fel = false;
        webb.loadUrl(VY);
    }

    @Override protected void onStart() {
        super.onStart();
        framme = true;
        /* Efter en film är sidan gammal: nya betyg, nya förslag och kanske en ny version. */
        if (fel || (borta > 0 && SystemClock.elapsedRealtime() - borta > BORTA_MS)) ladda();
    }

    @Override protected void onResume() {
        super.onResume();
        webb.onResume();
        webb.setSystemUiVisibility(View.SYSTEM_UI_FLAG_IMMERSIVE_STICKY | View.SYSTEM_UI_FLAG_FULLSCREEN
                | View.SYSTEM_UI_FLAG_HIDE_NAVIGATION | View.SYSTEM_UI_FLAG_LAYOUT_STABLE);
    }

    @Override protected void onPause() {
        webb.onPause();
        super.onPause();
    }

    @Override protected void onStop() {
        framme = false;
        borta = SystemClock.elapsedRealtime();
        tid.removeCallbacks(igen);
        super.onStop();
    }

    @Override protected void onDestroy() {
        tid.removeCallbacks(igen);
        server.stoppa();
        webb.destroy();
        super.onDestroy();
    }

    /** Pilar, OK och Tillbaka går till sidan. Volym och hem fungerar som vanligt. */
    @Override public boolean dispatchKeyEvent(KeyEvent e) {
        boolean ner = e.getAction() == KeyEvent.ACTION_DOWN;
        if (e.getKeyCode() == KeyEvent.KEYCODE_BACK) {
            if (ner) return true;
            if (fel) { finish(); return true; }
            webb.evaluateJavascript("window.tvBak ? tvBak() : false", new ValueCallback<String>() {
                @Override public void onReceiveValue(String svar) { if (!"true".equals(svar)) finish(); }
            });
            return true;
        }
        String knapp = knappnamn(e.getKeyCode());
        if (knapp == null) return super.dispatchKeyEvent(e);
        boolean ok = knapp.equals("ok");
        if (ner && (!ok || e.getRepeatCount() == 0)) {
            if (fel) { if (ok) ladda(); }
            else webb.evaluateJavascript("window.tvKnapp && tvKnapp('" + knapp + "')", null);
        }
        return true;
    }

    private static String knappnamn(int kod) {
        switch (kod) {
            case KeyEvent.KEYCODE_DPAD_UP: return "upp";
            case KeyEvent.KEYCODE_DPAD_DOWN: return "ned";
            case KeyEvent.KEYCODE_DPAD_LEFT: return "vanster";
            case KeyEvent.KEYCODE_DPAD_RIGHT: return "hoger";
            case KeyEvent.KEYCODE_DPAD_CENTER:
            case KeyEvent.KEYCODE_ENTER:
            case KeyEvent.KEYCODE_NUMPAD_ENTER: return "ok";
            default: return null;
        }
    }

    /** Telefonen har lämnat inbjudan. Sidan hämtar den själv via bryggan, så inget från nätet körs som kod. */
    @Override public void koppling(String json) {
        koppling = json;
        runOnUiThread(new Runnable() {
            @Override public void run() { if (!isDestroyed()) webb.evaluateJavascript("window.tvKopplad && tvKopplad()", null); }
        });
    }

    /** Tv:ns adress på hemnätet. Kabel och wifi går före vpn och liknande. */
    private static String ip() {
        String reserv = "";
        try {
            for (NetworkInterface n : Collections.list(NetworkInterface.getNetworkInterfaces())) {
                if (!n.isUp() || n.isLoopback()) continue;
                for (InetAddress a : Collections.list(n.getInetAddresses())) {
                    if (!(a instanceof Inet4Address) || !a.isSiteLocalAddress()) continue;
                    if (n.getName().startsWith("eth") || n.getName().startsWith("wlan")) return a.getHostAddress();
                    reserv = a.getHostAddress();
                }
            }
        } catch (SocketException e) { /* inget nätverk just nu */ }
        return reserv;
    }

    private static String enkel(CharSequence namn) {
        return String.valueOf(namn).toLowerCase(Locale.ROOT).replaceAll("[^a-z0-9]", "");
    }

    /** Paketet för en app på tv:n vars namn stämmer, först exakt och sedan som början av namnet. */
    private String sokApp(String namn) {
        String sokt = enkel(namn), nara = "";
        if (sokt.isEmpty()) return "";
        PackageManager pm = getPackageManager();
        for (String sort : new String[] { Intent.CATEGORY_LEANBACK_LAUNCHER, Intent.CATEGORY_LAUNCHER }) {
            for (ResolveInfo r : pm.queryIntentActivities(new Intent(Intent.ACTION_MAIN).addCategory(sort), 0)) {
                String n = enkel(r.loadLabel(pm)), paket = r.activityInfo.packageName;
                if (paket.equals(getPackageName())) continue;
                if (n.equals(sokt)) return paket;
                if (nara.isEmpty() && n.length() > 2 && (n.startsWith(sokt) || sokt.startsWith(n))) nara = paket;
            }
        }
        return nara;
    }

    private boolean start(Intent i) {
        if (i == null) return false;
        try {
            startActivity(i.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK));
            return true;
        } catch (RuntimeException e) {      /* appen finns inte, eller tar inte emot adressen */
            return false;
        }
    }

    private boolean oppnaPaket(String paket, String adress) {
        if (paket.isEmpty()) return false;
        Intent titel = new Intent(Intent.ACTION_VIEW, Uri.parse(adress)).setPackage(paket);
        if (paket.equals("com.netflix.ninja")) titel.putExtra("source", "30");
        if (start(titel)) return true;
        PackageManager pm = getPackageManager();
        return start(pm.getLeanbackLaunchIntentForPackage(paket)) || start(pm.getLaunchIntentForPackage(paket));
    }

    /** Det enda sidan kan be appen om. */
    public final class Bro {
        /** true: tv:n går att koppla, och svaret säger var. false: servern stängs. */
        @JavascriptInterface public String lyssna(boolean pa) {
            if (!pa) { server.stoppa(); return "{}"; }
            int port;
            try { port = server.starta(TvServer.PORT); } catch (IOException e) { port = 0; }
            return "{\"ip\":\"" + (port == 0 ? "" : ip()) + "\",\"port\":" + port + ",\"kod\":\"" + kod + "\"}";
        }
        @JavascriptInterface public String koppling() {
            String k = koppling;
            koppling = "";
            return k;
        }
        /** Öppnar titeln i tjänstens app, eller bara appen. false om den inte finns på tv:n. */
        @JavascriptInterface public boolean oppna(String adress, String paket, String namn) {
            if (!framme || adress == null || !adress.startsWith("https://")) return false;
            return oppnaPaket(paket == null ? "" : paket, adress) || oppnaPaket(sokApp(namn), adress);
        }
    }

    private final class Klient extends WebViewClient {
        /* De två utan @Override finns från Android 7 och 8. Bygget använder Android 6-biblioteket. */
        public boolean shouldOverrideUrlLoading(WebView v, WebResourceRequest r) {
            return !r.getUrl().toString().startsWith(ORIGIN + "/dashboard/film/");
        }
        /** Tv:n har ont om minne och stänger ibland sidan medan en film visas. */
        public boolean onRenderProcessGone(WebView v, RenderProcessGoneDetail d) {
            v.destroy();
            bygg();
            return true;
        }
        @Override public void onReceivedError(WebView v, WebResourceRequest r, WebResourceError e) { reserv(r); }
        @Override public void onReceivedHttpError(WebView v, WebResourceRequest r, WebResourceResponse s) { reserv(r); }
        private void reserv(WebResourceRequest r) {
            if (!r.isForMainFrame() || fel) return;
            fel = true;
            webb.loadDataWithBaseURL(null, INGET_NAT, "text/html", "utf-8", null);
            tid.postDelayed(igen, 8000);
        }
    }
}
