# Dashboarden

Hemmets dashboard för Homey – energi, väder och styrning. Ren HTML, CSS och JS
utan byggsteg, publicerad med GitHub Pages från `main`
(mwennberg8.github.io/dashboard). En push till `main` är live inom en minut;
öppna dashboarder laddar om sig själva när ingen använder dem.

Två hus:

- **Gottskär** – `index.html` + `js/`
- **Göteborg** – `gbg/gbg.html`, en enda fil med all kod

Kommentarer, namn och commits skrivs på svenska.

## Gottskär: `index.html` och `js/`

`index.html` har bara HTML, CSS och fyra små inline-skript: manifestet,
plattramen, skissen (den senaste bilden av sidan, suddig tills den är live) och
husvakten. All annan kod ligger i `js/`:

- **Ämnesfilerna** (`grund.js`, `grafer.js`, `vader.js`, `batteri.js`,
  `installningar.js` med flera) innehåller **bara funktionsdeklarationer**.
  Lägg aldrig kod som körs vid laddning där. Den kan anropa en funktion i en fil
  som inte hunnit laddas.
- **`js/start.js` laddas sist.** Där ligger konstanter, tillstånd och allt som
  körs direkt vid laddning, i samma ordning som när koden låg i en enda fil.
  Rubrikerna `[fil.js]` visar var avsnittets funktioner ligger.
- **Ny js-fil:** lägg till en `<script src="js/….js">` före `start.js` i
  `index.html`, och lägg in filen i `SKAL` i `sw.js`.
- **Version:** höj `APP_VERSION` i `js/start.js` (`v764` → `v765`) vid varje
  ändring.

Funktionerna är globala och anropas från `onclick` i HTML-strängar. Escapa
text som hamnar i HTML med `esc()`.

### Husbilden (sedan v826)

Startsidan börjar med huset ovanifrån (`#huspanel`, ritas av `js/huset.js`,
geometrin under `[huset.js]` i `js/start.js`, bilderna i `bild/`). Ägaren
flyttar fönster och lampor i `hus-redigera.html` och skickar listorna som text.

- `index-backup.html` är startsidan som den såg ut före husbilden (v825). Den
  delar `js/` med `index.html` men har ingen `#huspanel`. Ändra den inte.
- `index2.html` var betan och skickar nu vidare till `index.html`.

### Andra skärmars layout (sedan v985)

`js/fjarr.js`: varje skärm lägger upp sin layout i dashboard-appens backup
(`skarm_<enhetsid>`), och telefonen kan öppna en annan skärm i en ram
(`?ram=1&fjarr=<id>`), ändra och skicka (`skarmin_<id>`, kvitto i
`skarmkvitt_<id>`). I ramen går alla skrivningar till localStorage till ett
lager i värdsidan och bara GET går ut på nätet. Därför står avsnittet
`[fjarr.js]` **först** i `js/start.js`. Den fasta backupen (`fjarr_backup_v1`
lokalt, `skarmbackup_<id>` i appen) skrivs en gång och aldrig över.

### Film & Serier (sedan v1024, hette Filmkväll till v1031)

`film/index.html` + `film/film.js`: egen liten app som visar vad som finns på
streamingtjänsterna i Sverige. Öppnas från raden med appar i TV-popupen
(`filmOppna` i `js/styrning.js`). Titlar och tjänster kommer från TMDB, priser
från Movie of the Night och IMDb-betyg från OMDb. Nycklarna matas in i appen och delas via Homeys
Logic-variabel `film_app_v1` – de får aldrig läggas i repot. Egna betyg (betyg =
sedd), listan Sparade och valda tjänster sparas per person i `film_sedda_v2` och slås ihop rad för rad. Demoläge:
`film/index.html?demo=1`. Bara ägarens enheter får välja
person, andra låses med en personlig länk från Inställningar (v1062). Länken fungerar också
för någon utanför hemmet (sedan v1058): deras telefon går via minidatorn, se `film/server/README.md`, prov:
`node film/server/prov.js`. Appen har egna färger (Biosalong, sedan v1051) och
följer inte dashboardens. Tips mellan personer (v1.2.0) ligger som egna rader
i samma variabel, se "Tips" i `film/film.js`. Nya radtyper måste också in i
`film/server/rader.js`, och den ligger på minidatorn: den ska uppdateras först. Svajpa (v1.4.0) är ett eget
avsnitt i `film/film.js` och tar sina förslag från `slumpaFram`.

**Aviseringar** (sedan v1.9.0): minidatorn skickar dem (`film/server/avis.js`), `film/avis.js` tar emot. Den är en egen
service worker för `film/avis/`, så att dashboardens `sw.js` och dess prenumeration är orörda. Appen frågar en gång, sedan finns valet
under Inställningar. En ny tjänst i `TJANSTER` ska också in i `film/server/tjanster.js`.

**På tv** (sedan v1.5.0): samma sida med `?tv=1`, som också laddar `film/tv/tv.js` (fjärrkontroll, koppling)
och `film/tv/tv.css`. Tv:n är den fasta personen `tv` (`TVID`): inga egna betyg, räknas inte i `personer()`.
Den kopplas med en QR-kod som ägarens telefon öppnar (`visaTvPar`) och synkar sedan som en inbjuden. Android-appen
ligger i `film/tv/app` (`bygg.sh`) och blir `film/tv.apk`. Nyckeln den signeras med ligger **inte** i repot.
Höj `versionCode` när appen byggs om. Prova allt nytt i filmappen också med `?tv=1` i 960 × 540.

**Länkar till tjänsterna** (sedan v1.6.0): på Android pekar de på tjänstens egen app (`app` i `TJANSTER`, `utlank`), med webbsidan
som reserv. TV4, SVT och Viaplay slås upp i `film/lankar/*.json`, som `.github/workflows/film-lankar.yml` hämtar på nytt varje måndag.

**Egen version:** höj `FILM_VERSION` i `film/film.js` (`v1.0.0` → `v1.1.0`) vid
varje ändring i `film/`, och låt `APP_VERSION` vara. Rör ändringen också `js/`
eller `index.html` (till exempel knappen i TV-popupen) höjs båda. Versionerna
till och med v1073 delade nummer med dashboarden.

## Göteborg: `gbg/gbg.html`

En fil. Höj `APP_VERSION` (`v1.81.0` → `v1.82.0`) vid varje ändring.

## Husvakten

Blocket `husvakt 1.10.1` sist i både `index.html` och `gbg/gbg.html` väljer vilket
hus som visas. Det ska vara **tecken för tecken identiskt** i båda filerna.
Ändras det på ett ställe ändras det på båda, och versionen i rubriken höjs.

## Självomladdning (sedan v1074 / gbg v1.120.0)

Öppna dashboarder kollar varje minut om det finns en ny version. Gottskär laddar
om bara när `APP_VERSION` i `js/start.js` har ändrats, så en ändring som inte
höjer den når inte skärmar som redan är öppna. Omladdningen väntar tills ingen
använder skärmen (`uppdLedig`): 3 minuter orörd på startsidan, 30 minuter i de
andra vyerna, aldrig med en ruta öppen. Kommer sidan fram ur bakgrunden laddas
den om direkt.

## Service worker (`sw.js`)

Delas av båda husen. Den hämtar från nätet först och använder cachen bara
offline. Ändras listan `SKAL`, höj `CACHE` (`dashboard-v3` → `dashboard-v4`).

## Innan du pushar

- Syntaxkontroll av alla js-filer: `for f in js/*.js sw.js; do node --check "$f"; done`
- Demoläget fungerar utan Homey. Öppna sidan, välj demo i startrutan och gå
  igenom flikarna (Hem, Insikter, Jämför, Väder) utan JS-fel. Chromium och
  Playwright finns i molnmiljön.
- Ladda aldrig upp en gammal hel `index.html` – den har kod som numera ligger i
  `js/` och skulle krocka.

## Commits

En rad som börjar med versionen och sammanfattar vad som ändrats och varför:

- `v765: …` för Gottskär
- `gbg v1.82.0: …` för Göteborg
- `film v1.1.0: …` för Film & Serier

Arbeta på en egen gren om inget annat sägs. Pusha till `main` när ägaren ber om
att ändringen ska bli live.
