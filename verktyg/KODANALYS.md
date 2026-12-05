# Överlämning – smarta hemmet, läget 2026-12-05

Från molnsessionen "Kodanalys" till projektet **Smarthome**. Den här filen och
mappen `verktyg/` ligger bara på arbetsgrenen `claude/code-analysis-8yizds`,
inte på `main`.

## Projektet

- Repo `mwennberg8/dashboard`, publicerat med GitHub Pages från `main`
  (mwennberg8.github.io/dashboard). En push till `main` är live inom en minut.
- Läs `CLAUDE.md` först: svenska, höj versionen vid varje ändring, ämnesfilerna
  i `js/` har bara funktioner (konstanter i `js/start.js`), husvakten ska vara
  tecken för tecken identisk i `index.html` och `gbg/gbg.html`, kör
  `node --check` och demotestet före push.
- **Senaste versioner:** Gottskär **v951** (`js/start.js`), Göteborg
  **v1.112.0** (`gbg/gbg.html`).
- **Arbetssätt hittills:** commit på arbetsgrenen, sedan cherry-pick till
  `main` för att göra live. Commit-rad: `v952: …` eller `gbg v1.113.0: …`.
- `main` kan ha ändringar från andra sessioner som grenen saknar (hände med
  `gbg/gbg.html`). Utgå alltid från `origin/main` för filen du ändrar.
- Gottskär och Göteborg ligger på samma adress och delar localStorage. Använd
  egna nycklar per hus.

## Homey

- **Gottskär** `65ae5b626f8c3918be8a18e2` (lokalt 192.168.50.147, nät
  192.168.50.0/24). **Göteborg** ("Markus Homey") `65857c585f407045e73ddfdc`.
- Ändringar i hur Homey styr kräver Markus ja, om han inte själv bett om dem.
- Nycklar och tokens skrivs aldrig i chatten.

### Kodflöden i Gottskär (HomeyScript, körs varje minut)

| Flöde | Id | Version | Fil på grenen |
|---|---|---|---|
| Energi · styrning (kod) | `662c75e3-…` | 3.24.0 | `verktyg/homey-skript/energistyr-3.24.0.js` |
| Energi · batteriplan (kod) | `70f2a7ef-…` | 1.3.2 | `verktyg/homey-skript/batteriplan-live.js` |
| Energi · tidslinje (kod) | `cca36dbb-…` | 1.2.0 | (bara i Homey) |

**Så uppdateras kodflödena:**

1. Committa filen till grenen och pusha.
2. Räkna ut längd och kontrollsumma: `h=(h*31+charCode)>>>0`.
3. Ett tillfälligt advanced flow med ett HomeyScript hämtar filen från
   `raw.githubusercontent.com/mwennberg8/dashboard/<commit>/…`, kontrollerar
   den och kör sedan
   `Homey.flow.updateAdvancedFlow({ id, advancedflow: { cards } })`. Obs: litet
   f – `advancedFlow` ger "Missing Parameter".
4. Resultatet skrivs i en tillfällig logikvariabel.
5. Jämför sedan koden i Homey med filen. Stäng av patchflödet
   (`025817a1-…`, "Tillfällig · patch (använd, avstängd)") och ta bort
   variabeln.

### Energistyrningen just nu

- **Säkringsvakten** (bilen): gränsen står i `sakring_max_a` (just nu 25 A),
  tolerans `sakring_tol_a`/`sakring_tol_min` (2 A i 2 min). Bilen sänks direkt,
  höjs i steg och pausas och startas om när utrymmet räcker.
- **Batterivakten** (3.23.0/3.24.0), bilen först: står husbatteriet i Ladda max
  (4/3) sänks laddeffekten med kortet `setcharging` (0–5000 W i steg) så att
  den värsta fasen ryms. Bilen får vald ström eller 16 A, batteriet det som blir
  över.
  - Sänks direkt, höjs efter 3 minuter med utrymme.
  - Skyddar också säkringen när bara batteriet laddar.
  - Logikvariabeln `battladd_grans` = `{w, skal, at}` läses av dashboarden
    ("På nu").
  - Ladda nu eller en bokad start medan batteriet sänks väntar en minut.
    Dashboarden startar då inte bilen själv.
- **Mjukstart:** flödet "Batteri · ladda max" (`565bae12-…`) sätter nu 1 kW
  (förut 5 kW). Vakten höjer, och 5 kW återställs efter två varv utanför
  Ladda max.
- **L2** har cirka 16–20 A annan last (AC Uterum med flera) med toppar på
  +8–9 A. L1 och L3 ligger på cirka 4–6 A. Laddboxen kan inte köra en fas.
- **Ej provat på riktigt:** batterivakten och mjukstarten på anläggningen.
  Följ loggen nästa gång Ladda max startar medan bilen laddar.

## Gjort nyligen i dashboarderna

**Gottskär**
- "På nu" visar orsaken när batteriet sparar eller laddar av något annat skäl
  än prisplanen (v944/945).
- Bilar visas som offline först efter 3 minuter i följd (v946).
- Förbrukningspopupen utan summeringar och årsjämförelser – de finns på Jämför
  (v947).
- Fasgrafen i en egen popup med bakåtknapp, öppnas från fasstaplarna i Elnät
  (v948).
- Spotprisgrafen har lagret "Elnät import" för igår och idag (v949).
- AC Uterum och AC Breveden räknas inte i förbrukningens fördelning, eftersom
  MELCloud-värdena är fel (v943, v950).
- Uterummet lyste för starkt i husbilden. Uttaget "Fönster" räknas som 30 %
  (`HUS_LJUS_UTAN_DIM`) och glastaket har styrka 0,8 (v951).

**Göteborg**
- Suddig skiss av sidan medan den laddar, som i Gottskär (`gbgskiss_v1`,
  v1.112.0).

## Pågående och väntar på svar

- **Flödet "Vardagsrum (Claude)"** `ed1a3aaa-…` i Gottskär är byggt men
  **avstängt**.
  - Det ersätter det gamla "Vardagsrum" (`e3a1d3e1-…`, fortfarande på).
  - Kvällständning efter 15:00, kl 15:00 om det redan är mörkt, och senast vid
    solnedgång. Hallampan släcks vid soluppgång när den är efter 08:00.
  - Markus har inte svarat om bytet än, och inte heller om två frågor: ska
    knappen av också släcka lekrummet och fönsterlamporna, och är hallampan
    nattlampa?
- **IVT bergvärme:** appen `se.markus.ivt` 1.0.1 ger värden (enheten
  "Bergvärmepump" `6a68ad7b-…`). Erbjudet men inte gjort: styrning via Boschs
  moln eller SG Ready, och bergvärmepumpen i dashboarden.
- **Volvo:** egen app `se.markus.volvo` 1.0.0 är byggd men inte provad. Den
  kräver Markus egen API-applikation på developer.volvocars.com.
- **Mitsubishi** (Breveden och Uterum) lokalt: adaptermodellen är okänd. Det
  kräver en nätverkssökning på hemnätet från Markus dator.
- **OCPP-laddboxen och fasväxling:** "Läs konfiguration" kräver källkoden till
  `se.markus.ocpp`, som bara finns på datorn.
- **Hjälpvariabler:** variabeln `patch_resultat` är borttagen. Inga tillfälliga
  variabler ligger kvar.

## Egna Homey-appar

Installeras från datorn med `homey app install` i appens mapp. Får man
"Missing File": `npm install -g homey@latest`.

| App | Var | Läge |
|---|---|---|
| homey-dashboard-app | Markus dator | installerad |
| se.markus.ocpp | Markus dator | installerad, källan finns inte i molnet |
| se.markus.ivt 1.0.1 | `verktyg/homey-appar/se.markus.ivt` | installerad och fungerar |
| se.markus.volvo 1.0.0 | `verktyg/homey-appar/se.markus.volvo` | byggd, inte provad |
