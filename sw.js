/*  sw.js — service worker för dashboarden
 *  ---------------------------------------------------------------------------
 *  Enda uppgiften: sidan ska gå att öppna utan internet.
 *
 *  Filen ligger på GitHub Pages, men datan hämtas lokalt från Homey. Utan cache
 *  betyder det att en trasig internetförbindelse gör dashboarden oåtkomlig —
 *  trots att Homey står tre meter bort och svarar utmärkt.
 *
 *  STRATEGI: nätet först, cachen som reserv.
 *
 *  Det motsatta — cachen först — hade startat snabbare, men lett till en
 *  loop: dashboarden har en egen uppdateringskontroll som hämtar sidan med
 *  `cache: 'no-store'`, jämför mot den laddade, och laddar om vid skillnad.
 *  Serverade vi den gamla ur cachen efter omladdningen skulle den upptäcka
 *  skillnaden igen, och om igen, i all oändlighet.
 *
 *  Med nätet först får man alltid den färska filen när man är uppkopplad,
 *  precis som utan service worker, och cachen används bara när nätet tiger.
 *
 *  Anrop till Homey, SMHI, Open-Meteo och kartrutor rörs aldrig. De ska vara
 *  färska eller misslyckas — en cachad temperatur är värre än ingen.
 */

const CACHE = 'dashboard-v11';

/* Det som behövs för att sidan ska kunna starta. Ikonerna har versionslösa
   namn men byts sällan; blir de fel räcker en avinstallation. */
const SKAL = [
  './',
  './index.html',
  /* Göteborgsdashboarden ligger under samma scope och måste finnas i cachen —
     annars faller en offline-navigering dit tillbaka på startsidan, som är
     Gottskär. Det ser ut som ett växlingsfel men är den här reserven. */
  './gbg/gbg.html',
  /* Gottskärsdashboardens kod. Samma lista som skripttaggarna i index.html;
     glöms en fil här hamnar den ändå i cachen första gången den hämtas. */
  './js/grund.js',
  './js/grafer.js',
  './js/insikter.js',
  './js/vader.js',
  './js/notiser.js',
  './js/historik.js',
  './js/batteri.js',
  './js/rutor.js',
  './js/sol.js',
  './js/enheter.js',
  './js/data.js',
  './js/installningar.js',
  './js/sidan.js',
  './js/styrning.js',
  './js/huset.js',
  './js/el.js',
  './js/dator.js',
  './js/fjarr.js',
  './js/start.js',
  /* Den gamla adressen till Film & Serier, som har en egen adress och cache (v1076). */
  './film/index.html',
  './manifest.webmanifest',
  './icon-192.png',
  './icon-512.png',
  './icon-maskable-512.png',
  './icon-morgon.png',
  './icon-kvall.png',
  './icon-pris.png',
  './icon-sammanfattning.png',
  './badge-96.png',
  /* Husbilderna (456 kB tillsammans): utan dem blev husbilden trasig om sidan
     startade offline innan bilden hämtats en gång. */
  './bild/hus-host-natt.webp',
  './bild/hus-host.webp',
  './bild/hus-ovanifran-natt.webp',
  './bild/hus-ovanifran.webp',
  './bild/hus-sommar-natt.webp',
  './bild/hus-sommar.webp',
  './bild/hus-var-natt.webp',
  './bild/hus-var.webp',
  './bild/hus-vinter-natt.webp',
  './bild/hus-vinter-utan-sno-natt.webp',
  './bild/hus-vinter-utan-sno.webp',
  './bild/hus-vinter.webp',
];

self.addEventListener('install', (e) => {
  /* addAll faller om EN enda fil saknas, och då installeras ingenting alls.
     Var fil för sig, så en saknad ikon inte sänker hela cachen. */
  e.waitUntil((async () => {
    const c = await caches.open(CACHE);
    await Promise.all(SKAL.map((u) => c.add(u).catch(() => {})));
    /* Vänta inte på att alla flikar stängs. */
    await self.skipWaiting();
  })());
});

self.addEventListener('activate', (e) => {
  e.waitUntil((async () => {
    const namn = await caches.keys();
    /* Bara dashboardens egna: cacharna delas med de andra apparna på samma domän. */
    await Promise.all(namn.filter((n) => n.startsWith('dashboard-') && n !== CACHE).map((n) => caches.delete(n)));
    await self.clients.claim();
  })());
});

/* Hämta med tidsgräns. Ett nät som svarar långsamt men inte alls — hotellwifi,
   mobil i källaren — är värre än ett som är helt nere, eftersom fetch då kan
   hänga i minuter innan den ger upp. */
function medTidsgrans(req, ms) {
  return new Promise((klar, fel) => {
    const t = setTimeout(() => fel(new Error('timeout')), ms);
    fetch(req).then((r) => { clearTimeout(t); klar(r); },
      (e) => { clearTimeout(t); fel(e); });
  });
}

self.addEventListener('fetch', (e) => {
  const req = e.request;
  if (req.method !== 'GET') return;

  let url;
  try { url = new URL(req.url); } catch (x) { return; }

  /* Bara vår egen katalog. Homey, SMHI, Open-Meteo och kartrutor går orörda
     förbi — de ska vara färska eller misslyckas. */
  if (url.origin !== self.location.origin) return;
  const bas = self.location.pathname.replace(/[^/]*$/, '');
  if (url.pathname.indexOf(bas) !== 0) return;
  /* Uppdateringskontrollen (checkForUpdate, ?uppd=1) går förbi: den ska jämföra
     med servern, aldrig med cachen. Ett cachat svar efter en tidsgräns gav
     annars ett annat versionsmärke och en omladdning i onödan. */
  if (url.searchParams.has('uppd')) return;

  /* v1069: HUSBILDERNA UR CACHEN DIREKT. De byts nästan aldrig, men varje
     omladdning väntade på servern och visade en tom ljus yta där huset ska stå.
     Den färska hämtas i bakgrunden och används vid nästa start. */
  if (/\/bild\/hus-[\w-]+\.webp$/.test(url.pathname)) {
    const farsk = fetch(new Request(req, { cache: 'no-cache' })).then(async (svar) => {
      if (svar && svar.ok && svar.status === 200) {
        const kopia = svar.clone();
        try { const c = await caches.open(CACHE); await c.put(req, kopia); } catch (x) { /* full disk */ }
      }
      return svar;
    });
    e.waitUntil(farsk.catch(() => {}));
    e.respondWith(caches.match(req, { ignoreSearch: true }).catch(() => null).then((c) => c || farsk));
    return;
  }

  e.respondWith((async () => {
    try {
      /* Fråga servern varje gång (svaret blir 304 om inget ändrats). Annars kan
         webbläsarens egen cache – tio minuter på GitHub Pages – ge en gammal
         js-fil till en ny index.html, och de två måste höra ihop. Det gäller
         ÄVEN sidan själv: förut undantogs navigeringen, och då kom ny js med
         gammal CSS – prisgrafens nya prick (v767) hade ingen stil och syntes
         inte. En navigering blir en vanlig förfrågan när den kopieras med nya
         val; omdirigeringsläget följer med, så en omdirigering går igenom. */
      const svar = await medTidsgrans(new Request(req, { cache: 'no-cache' }), 4000);
      /* Spara bara riktiga svar. En 404-sida i cachen är värre än inget:
         den serveras sedan glatt varje gång man är offline. */
      if (svar && svar.ok && svar.status === 200) {
        const kopia = svar.clone();
        caches.open(CACHE).then((c) => c.put(req, kopia)).catch(() => {});
      }
      return svar;
    } catch (fel) {
      const cachad = await caches.match(req, { ignoreSearch: true });
      if (cachad) return cachad;
      /* En navigering utan träff: fall tillbaka på startsidan. Adressen kan ha
         en frågesträng (?kronika=…) som aldrig cachats för sig. */
      if (req.mode === 'navigate') {
        /* Reservfil efter vilket hus adressen gäller. Hårdkodat index.html här
           gav Gottskär-dashboarden på Göteborgs adress när nätet var nere. */
        const gbg = url.pathname.indexOf(`${bas}gbg/`) === 0;
        const start = gbg
          ? (await caches.match(`${bas}gbg/gbg.html`) || await caches.match(`${bas}gbg/`))
          : (await caches.match(`${bas}index.html`) || await caches.match(bas));
        if (start) return start;
      }
      return new Response('Offline och inget i cachen.', {
        status: 503, headers: { 'Content-Type': 'text/plain; charset=utf-8' },
      });
    }
  })());
});

/*  ===== Push =====
 *  Chrome levererar även med skärmen släckt och fliken stängd. Nyttolasten
 *  kommer från Homey-appen och innehåller bara det som behövs: rubrik och
 *  vilken period notisen gäller.
 */
self.addEventListener('push', (e) => {
  let d = {};
  try { d = e.data ? e.data.json() : {}; } catch (x) { d = { titel: e.data ? e.data.text() : '' }; }
  const titel = d.titel || 'Ny sammanfattning';
  const bas = self.location.pathname.replace(/[^/]*$/, '');
  const url = d.dag ? `${bas}?notis=${encodeURIComponent(d.dag)}`
    : (d.period ? `${bas}?kronika=${encodeURIComponent(d.period)}` : bas);
  /* Ikon efter slag: sol på morgonen, måne på kvällen, prisstaplar för
     morgondagens elpris (id …-p, v1022), hus för
     sammanfattningarna. Notisen går att känna igen innan man läst den. */
  const slag = d.dag ? (/-k($|-)/.test(d.dag) ? 'kvall' : (/-p($|-)/.test(d.dag) ? 'pris' : 'morgon')) : 'sammanfattning';
  e.waitUntil(self.registration.showNotification(titel, {
    body: d.prov ? 'Provnotis — allt fungerar.' : (d.text ? String(d.text) : 'Tryck för att läsa.'),
    icon: `${bas}icon-${slag}.png`,
    /* BADGE är statusradsikonen, och Android maskar den till en silhuett: bara
       alfakanalen används, all färg kastas. Den färgglada appikonen blev därför
       en vit klump. badge-96.png är en ren form. */
    badge: `${bas}badge-96.png`,
    tag: d.dag ? `dag-${d.dag}` : (d.period ? `kronika-${d.period}` : 'kronika'),
    renotify: true,
    data: { url },
    actions: [{ action: 'las', title: 'Läs' }],
  }));
});

/* Klick: fokusera en flik som redan står på dashboarden i stället för att
   öppna en till. Att sluta med fem flikar är ett irritationsmoment som gör att
   man stänger av notiserna. */
self.addEventListener('notificationclick', (e) => {
  e.notification.close();
  const url = (e.notification.data && e.notification.data.url) || './';
  e.waitUntil((async () => {
    const bas = self.location.pathname.replace(/[^/]*$/, '');
    let lista = [];
    try {
      lista = await self.clients.matchAll({ type: 'window', includeUncontrolled: true });
    } catch (x) { lista = []; }

    /* En flik som redan står på dashboarden: navigera dit och fokusera.
       navigate() kastar om fliken inte kontrolleras av den här service workern,
       och FÖRUT svaldes felet — då gjorde klicket ingenting alls, notisen bara
       försvann. Nu faller vi tillbaka på att öppna ett fönster. */
    for (const c of lista) {
      if (c.url.indexOf(self.location.origin + bas) !== 0) continue;
      try {
        if (c.navigate) await c.navigate(url);
        if (c.focus) return await c.focus();
      } catch (x) {
        /* Gick inte att styra fliken — öppna i stället. */
        break;
      }
    }

    /* Inget fönster att återanvända, eller navigeringen föll: öppna ett nytt.
       openWindow kan också kasta, och då finns ingenting mer att göra — men
       felet ska synas i loggen i stället för att försvinna. */
    try {
      return await self.clients.openWindow(url);
    } catch (x) {
      /* Sista utvägen: fokusera vilket fönster som helst. Bättre att appen
         öppnas på fel sida än att trycket känns dött. */
      for (const c of lista) {
        try { if (c.focus) return await c.focus(); } catch (y) { /* nästa */ }
      }
      return null;
    }
  })());
});
