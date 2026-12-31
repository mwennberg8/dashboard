import se.markus.filmserier.tv.TvServer;

/** Kör tv-appens riktiga server på en dator: java Provserver <port> <origin>. Skriver ut det telefonen lämnar. */
public final class Provserver {
    public static void main(String[] a) throws Exception {
        TvServer s = new TvServer("ACDEFG", a[1], json -> System.out.println("KOPPLING " + json));
        System.out.println("PORT " + s.starta(Integer.parseInt(a[0])));
        System.in.read();
        s.stoppa();
    }
}
