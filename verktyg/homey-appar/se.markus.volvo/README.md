# Volvo (egen) – Homey-app

Volvo-bilar i Homey via Volvos officiella API, med en inloggning som delas av
alla bilar på kontot och förnyas i tid.

## Det här gör den annorlunda

- **En inloggning per Volvo-konto, delad av bilarna.** Volvo byter refresh-token vid
  varje förnyelse. Förnyar två bilar var för sig med samma token gör den ena den
  andras ogiltig. Här förnyas en gång i taget.
- **Förnyar i tid.** Två minuter innan access-token går ut, och minst var 20:e minut,
  så att Volvos inloggningssession aldrig hinner gå i vila (30 minuter).
- **Nätfel tappar inte bilen.** Når Homey inte Volvo försöker appen igen
  (30 s, 1, 2, 5, 10, 15 min). Bilen står kvar med senaste värdena och en varning.
  Bara när Volvo uttryckligen avvisar inloggningen behöver man reparera.
- **Loggen visar varför.** Appens inställningar visar varje inloggning och förnyelse,
  hur länge Volvo säger att refresh-token gäller och vad Volvo svarade när något gick fel.

## Förberedelse hos Volvo (en gång)

1. Logga in på **developer.volvocars.com** med ditt Volvo ID → *Your account* →
   *API applications* → skapa en ny applikation. Klient-id ska börja med `vid-dc-`.
2. Välj API:erna **Connected Vehicle**, **Energy** och **Location**, och de scopes
   som erbjuds (läsning, lås/lås upp, klimat, position).
3. Lägg till omdirigeringsadressen
   `https://callback.athom.com/oauth2/callback`
4. Publicera applikationen om portalen kräver det (knappen på sammanfattningssidan).
5. Notera **klient-id**, **klienthemlighet** och **VCC API-nyckeln** (primary key).

## Installera

```
homey login
cd se.markus.volvo
homey app install
```

## Lägg till bilarna

Enheter → **+** → Volvo (egen) → Bil.

1. Fyll i klient-id, klienthemlighet och VCC API-nyckel.
2. Logga in med ditt Volvo ID. **Kryssa i "Kom ihåg mig".**
3. Välj bilarna. Alla bilar på kontot visas, så båda läggs till på en gång.
   Finns den andra bilen på ett annat Volvo-konto: lägg till en bil till och
   logga in med det kontot.

Säger inloggningen `invalid_scope`: välj *Reparera* (eller lägg till igen), avmarkera
"Begär offline-åtkomst" och försök igen. Hjälper inte det, avmarkera också
"Lås, klimat och position".

## Det som visas

Batteri, räckvidd, laddning (status, effekt, tid till laddmål, laddmål, strömgräns),
laddkabel ansluten, låst, klimat (gå att slå på och av), motorn går, mätarställning,
position, avstånd hemifrån och hemma, samt när den senast uppdaterades.

Uppdateras var 5:e minut, och varannan minut när bilen laddar eller klimatet går.
Mätarställningen uppdateras var 30:e minut.

Flöden: *Starta klimatet*, *Stoppa klimatet*, *Uppdatera nu*, och kortet
*Inloggning krävs* som går när Volvo avvisar inloggningen.
