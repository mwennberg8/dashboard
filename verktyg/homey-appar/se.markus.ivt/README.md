# IVT (lokal) – Homey-app

IVT-värmepumpen i Homey via gatewayen **K 40 RF** och Boschs lokala API
(github.com/bosch-home-comfort/api-docs). Homey läser direkt från gatewayen
på det egna nätet – inget moln, ingen inloggning som går ut. Bara läsning.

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
