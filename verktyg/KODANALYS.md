# Kodanalys – läget 2026-11-29

Överlämning från molnsessionen "Kodanalys" till en lokal session på Markus dator.
Den här filen och mappen `verktyg/` ligger bara på arbetsgrenen
`claude/code-analysis-8yizds`, inte på `main`.

## Projektet

- Repo `mwennberg8/dashboard`, publicerat med GitHub Pages från `main`.
- Läs `CLAUDE.md` först: svenska, höj versionen vid varje ändring, ämnesfilerna
  i `js/` har bara funktioner, husvakten ska vara identisk i båda filerna, kör
  `node --check` och demotestet före push.
- Senaste versioner: Gottskär **v943** (`js/start.js`), Göteborg **v1.111.0**
  (`gbg/gbg.html`).
- Två Homey Pro:
  - Gottskär `65ae5b626f8c3918be8a18e2`, lokalt 192.168.50.147, nät 192.168.50.0/24.
  - Göteborg ("Markus Homey") `65857c585f407045e73ddfdc`.

## Egna Homey-appar

Installeras från datorn med `homey app install` i appens mapp. Får man
"Missing File": `npm install -g homey@latest` och försök igen.

| App | Var | Läge |
|---|---|---|
| homey-dashboard-app (2.67.0) | Markus Downloads | installerad |
| se.markus.ocpp (OCPP-laddboxen) | troligen bara på datorn | installerad; källan finns inte i molnet |
| se.markus.ivt 1.0.1 (IVT bergvärme via K40RF lokalt API) | `verktyg/homey-appar/se.markus.ivt` | 1.0.0 installerad och fungerar; 1.0.1 skickad men inte installerad än |
| se.markus.volvo 1.0.0 (egen Volvo-app) | `verktyg/homey-appar/se.markus.volvo` | byggd men inte provad – kräver Markus egen API-applikation på developer.volvocars.com |

## Gjort nyligen

- Datorläge i båda dashboarderna.
- Göteborg: 3D-vy av lägenheten med redigerare för enheter och möbler.
- Gottskär:
  - C40 visas från Markus Homey, eftersom C40 är borttagen ur Gottskärs Homey.
    Enheten i Göteborg är `3ee5f318-ce98-46f7-abd1-53b8f74e3e34`. Nyckeln
    till Markus Homey ställs in under Inställningar → Uppdatering.
  - Bilar som är offline i Homey märks ut.
  - Bilpopupen visar laddboxens inställda och aktuella ström.
  - AC Uterum räknas inte i förbrukningens fördelning, eftersom MELCloud
    rapporterar ungefär 2,855 gånger för hög effekt.
- Homey: energistyrningen är 3.22.0, där säkringsvaktens push och avisering är
  borttagna. Koden finns i `verktyg/homey-skript/`.
  - Koden patchas via det tillfälliga flödet `02badaec…`, som kör ett
    HomeyScript.
  - Anropet är `Homey.flow.updateAdvancedFlow({ id, advancedflow: { cards } })`,
    med litet f.
- IVT bergvärmepump: enheten "Bergvärmepump" (`6a68ad7b-…`) ger bra värden.
  Energin för värme och varmvatten visar 0. Appen loggar gatewayens råsvar i
  sina inställningar, så det går att rätta.

## Pågående: Mitsubishi-pumparna lokalt

Markus vill veta vilken WiFi-adapter som sitter i Breveden och i Uterum. Båda
använder MELCloud och appen `com.mecloud` i Homey.

- Sök igenom 192.168.50.1–254 med ping och `arp -a`, och slå upp
  MAC-tillverkarna.
- Prova `http://IP/` och titta på Server-huvudet.
- Ändra ingenting i adaptrarna.
- Är det en **MAC-577IF2-E** finns lokal styrning via pymitsubishi-protokollet
  (github.com/pymitsubishi). Då kan vi bygga en Homey-app på samma sätt som
  IVT-appen.
- Är det en äldre **MAC-567IF-E** finns ingen känd lokal väg via adaptern. Då
  återstår en ESP32 på CN105 med ESPHome `mitsubishi_cn105`.

## Erbjudet, väntar på svar

- Molnstyrning av IVT via Boschs PointT med SingleKey ID-inloggning, alltså
  extra varmvatten och börvärden. Alternativet är SG Ready eller EVU-ingång
  via ett relä.
- "Läs konfiguration" (OCPP GetConfiguration) i OCPP-appen, för att se
  `ConnectorSwitch3to1PhaseSupported`. Laddboxen "EVN22B", troligen EN+,
  ignorerar en fas. Det kräver källkoden till se.markus.ocpp från datorn.
- Lägga in bergvärmepumpen i Gottskärs dashboard: effekt, andel av
  förbrukningen, varmvatten och framledning.

## Kräver datorn

- Nätverkssökningen ovan. Molnet når inte hemnätet.
- Källkoden till se.markus.ocpp och installationen av apparna med homey CLI.
- Nycklar och tokens skrivs aldrig i chatten. De matas in i Homey eller i
  dashboardens inställningar.
