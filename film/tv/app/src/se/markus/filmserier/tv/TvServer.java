package se.markus.filmserier.tv;

import java.io.ByteArrayOutputStream;
import java.io.IOException;
import java.io.InputStream;
import java.io.OutputStream;
import java.net.InetSocketAddress;
import java.net.ServerSocket;
import java.net.Socket;
import java.nio.charset.StandardCharsets;

/**
 * Liten webbserver på hemnätet, igång bara medan tv:n visar QR-koden.
 * Telefonen lämnar tv:ns inbjudan med POST /koppla?k=KOD. Utan rätt kod svarar den 403.
 * Ett anrop i taget räcker. Klassen använder bara vanlig Java, så att den kan provas utan tv.
 */
public final class TvServer {
    public interface Lyssnare { void koppling(String json); }

    public static final int PORT = 8766;
    private static final int MAX_KROPP = 2 * 1024;
    private static final int MAX_HUVUD = 16 * 1024;

    private final String kod;
    private final String origin;
    private final Lyssnare lyssnare;
    private ServerSocket socket;

    public TvServer(String kod, String origin, Lyssnare lyssnare) {
        this.kod = kod;
        this.origin = origin;
        this.lyssnare = lyssnare;
    }

    /** Startar servern och svarar med porten. Är den vanliga porten upptagen provas de närmaste. */
    public synchronized int starta(int onskadPort) throws IOException {
        if (socket != null) return socket.getLocalPort();
        IOException sist = null;
        for (int port = onskadPort; port < onskadPort + 5; port++) {
            final ServerSocket s = new ServerSocket();
            try {
                s.setReuseAddress(true);
                s.bind(new InetSocketAddress(port), 8);
            } catch (IOException e) {
                sist = e;
                s.close();
                continue;
            }
            socket = s;
            Thread t = new Thread(new Runnable() {
                @Override public void run() { taEmot(s); }
            }, "tv-server");
            t.setDaemon(true);
            t.start();
            return port;
        }
        throw sist;
    }

    public synchronized void stoppa() {
        if (socket == null) return;
        try { socket.close(); } catch (IOException e) { /* redan stängd */ }
        socket = null;
    }

    private void taEmot(ServerSocket s) {
        while (!s.isClosed()) {
            try (Socket klient = s.accept()) {
                svara(klient);
            } catch (IOException e) {
                /* stängd, eller en telefon som försvann */
            } catch (InterruptedException e) {
                return;
            }
        }
    }

    private void svara(Socket klient) throws IOException, InterruptedException {
        klient.setSoTimeout(3000);
        InputStream in = klient.getInputStream();
        String huvud = lasHuvud(in);
        if (huvud == null) return;
        String[] rader = huvud.split("\r\n");
        String[] forsta = rader[0].split(" ");
        if (forsta.length < 2) { skicka(klient, 400); return; }
        String metod = forsta[0], vag = forsta[1], fran = "";
        int langd = 0;
        for (int i = 1; i < rader.length; i++) {
            int k = rader[i].indexOf(':');
            if (k < 0) continue;
            String namn = rader[i].substring(0, k).trim(), varde = rader[i].substring(k + 1).trim();
            if (namn.equalsIgnoreCase("Content-Length")) {
                try { langd = Integer.parseInt(varde); } catch (NumberFormatException e) { langd = -1; }
            } else if (namn.equalsIgnoreCase("Origin")) {
                fran = varde;
            }
        }
        /* Bara appens egen webbplats får prata med tv:n från en webbläsare. */
        if (!fran.equals(origin)) { skicka(klient, 403); return; }
        if (metod.equals("OPTIONS")) { skicka(klient, 204); return; }
        if (langd < 0 || langd > MAX_KROPP) { skicka(klient, 413); return; }
        byte[] kropp = new byte[langd];
        for (int last = 0, n; last < langd; last += n) if ((n = in.read(kropp, last, langd - last)) < 0) return;
        if (!metod.equals("POST") || !vag.startsWith("/koppla?")) { skicka(klient, 404); return; }
        if (!vag.equals("/koppla?k=" + kod)) {
            Thread.sleep(500);      /* bromsar den som gissar koder */
            skicka(klient, 403);
            return;
        }
        skicka(klient, 200);
        lyssnare.koppling(new String(kropp, StandardCharsets.UTF_8));
    }

    private static String lasHuvud(InputStream in) throws IOException {
        ByteArrayOutputStream ut = new ByteArrayOutputStream();
        int slut = 0, b;
        while (slut < 4 && ut.size() < MAX_HUVUD && (b = in.read()) >= 0) {
            ut.write(b);
            slut = (b == (slut % 2 == 0 ? '\r' : '\n')) ? slut + 1 : (b == '\r' ? 1 : 0);
        }
        return slut == 4 ? new String(ut.toByteArray(), StandardCharsets.ISO_8859_1) : null;
    }

    private void skicka(Socket klient, int status) throws IOException {
        String text = status == 200 ? "OK" : status == 204 ? "No Content" : status == 403 ? "Forbidden" : "Error";
        String huvud = "HTTP/1.1 " + status + " " + text + "\r\n"
                + "Access-Control-Allow-Origin: " + origin + "\r\n"
                + "Access-Control-Allow-Methods: POST\r\n"
                + "Access-Control-Allow-Headers: Content-Type\r\n"
                + "Access-Control-Allow-Private-Network: true\r\n"
                + "Vary: Origin\r\n"
                + "Cache-Control: no-store\r\n"
                + (status == 204 ? "" : "Content-Length: 0\r\n")
                + "Connection: close\r\n\r\n";
        OutputStream ut = klient.getOutputStream();
        ut.write(huvud.getBytes(StandardCharsets.ISO_8859_1));
        ut.flush();
    }
}
