# IVT (lokal) – Homey-app

IVT-värmepumpen i Homey via gatewayen **K 40 RF** och Boschs lokala API
(github.com/bosch-home-comfort/api-docs). Homey läser direkt från gatewayen
på det egna nätet – inget moln, ingen inloggning som går ut.

Den lokala vägen går bara att läsa. Sedan 1.1.0 kan appen också **ändra** värden
(poolens börvärde först) via Boschs moln, samma väg som mobilappen IVT Anywhere II.
Det kräver att du loggar in med ditt SingleKey ID, se nedan.

Kräver gatewayens mjukvara 15.00.01 eller nyare (Inställningar → Uppkopplingsinfo
i IVT-/HomeCom-appen).

## Installera

```
homey login
cd se.markus.ivt
homey app install
```

## Lägg till pumpen

Enheter → **+** → IVT (lokal) → Värmepump.

1. Adressen fylls i om gatewayen hittas på nätet, annars skriver du den
   (Uppkopplingsinfo → IP-adress). Ge gatewayen en fast adress i routern.
2. Skriv **Login** och **Pass** från etiketten på gatewayen (bindestrecken i Pass
   tas bort av appen).
3. Tryck på gatewayens **WLAN** och **Wireless** samtidigt i ungefär en sekund –
   lamporna blinkar kort blått – och tryck **Koppla** inom fem minuter.

Kopplingen gäller sedan för alltid. Byter gatewayen adress: ändra den i enhetens
inställningar. Godtar gatewayen inte kopplingen längre: välj *Reparera*.

## Det som visas

Effekt (kompressor + elpatron, och var för sig), läge (värme, varmvatten, vila …),
varmvatten, framledning och dess börvärde, retur, köldbärare in och ut, ute, rum,
modulering, energi sedan start (totalt, kompressor, elpatron, värme, varmvatten),
producerad värme, värmefaktor sedan start, kompressorstarter.

Det pumpen inte har tas bort efter första läsningen. Loggen i appens
inställningar visar vilka värden som hittades och varifrån.

Uppdateras var 60:e sekund (ställbart), energin var 15:e minut.

## Ändra värden via Boschs moln (1.1.0)

1. Appens inställningar → **Boschs moln** → **Logga in**. Logga in med samma
   konto som i IVT Anywhere II, gärna i en datorwebbläsare.
2. Efter inloggningen försöker webbläsaren öppna en adress som börjar med
   `com.bosch.tt.dashtt.pointt://app/login?code=…` och visar ett fel. Kopiera den
   (adressfältet, eller konsolraden "Failed to launch …") och klistra in den.
3. Appen hittar gatewayen på kontot, letar upp poolens börvärde (`/pool/setpointTemp` hos oss, 10–45 °C)
   och lägger till reglaget **Pool, börvärde** på enheten. Hela listan över vad
   pumpen har under `/pool` hamnar i loggen.

Sedan finns:

- reglaget *Pool, börvärde* på enheten,
- flödeskortet **Ställ pooltemperaturen till … °C**,
- flödeskortet **Skriv ett värde i Boschs moln** (valfri skrivbar sökväg, avancerat),
- Molnet släpper bara igenom kända sökvägar: `/pool` själv ger 403, men
  `/pool/setpointTemp`, `/pool/enabled` och `/pool/currentTemp` svarar.
- `POST /api/app/se.markus.ivt/moln/utforska` med `{ "sokvag": "/dhwCircuits" }`
  som visar vad gatewayen har under en sökväg.

Pumpen tar emot ett nytt värde inom ungefär en minut. Börvärdet läses från molnet
var 15:e minut. API:t är inte officiellt och för många anrop ger 429, som kan stänga
ute även mobilappen en stund, så alla anrop går i kö med paus emellan och appen
pausar en kvart efter ett 429. Går inloggningen ut: logga in igen.

Hittas fel sökväg: skriv rätt i enhetens inställning *Poolens börvärde (sökväg i molnet)*.
