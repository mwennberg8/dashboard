# Film & Serier för inbjudna

Den som bjuds in från sidan Inställningar får en länk med en egen kod. Appen (GitHub
Pages) skickar och hämtar betyg via minidatorn i Gottskär, som lägger dem i Homey.

    telefonen -> Tailscale Funnel :8443/film -> rele -> gast -> ut/gast.json
                                                                    |
    Homey film_sedda_v2, film_inbjudan_v1, film_app_v1 <-------- brygga

- `gast.js` är det enda som läser något utifrån. Den körs utan nätverk, utan
  inloggning och med skrivskyddad disk. Den känner bara till kodernas sha256.
- `brygga.js` har Homey CLI:ns inloggning men ingen öppen port. Den kontrollerar
  allt från `gast.js` en gång till och släpper bara in personens egna rader.
- Tips (`r…`) lämnas bara till mottagaren, utan vilka fler som fick dem. Sparade,
  tjänster och stängda tips är personens egna.
- Aviseringar skickas av bryggan (`avis.js`, `push.js`): ett nytt tips direkt, och en gång om
  dagen klockan 17 de sparade titlar som kommit till en tjänst personen har. Enheterna är rader
  (`n<enhet>.<person>`) och får bara peka på webbläsarnas egna pushtjänster, se `PUSH` i
  `rader.js`. Den privata nyckeln och det redan skickade ligger i `minne/`, som bara bryggan ser.
  Tas mappen bort får alla enheter en ny nyckel nästa gång appen öppnas.
- `tjanster.js` har samma tjänster som `TJANSTER` i `film/film.js`. Ändras den ena ändras båda.
- Inga koder, nycklar eller adresser får ligga i det här repot.

## Installera

Mappen på minidatorn: `~/gottskar/film-gast/` med `compose.yml`, `kod/` (js-filerna),
`in/`, `ut/`, `minne/` (ägs av samma användare, annars är aviseringarna av) och `.env` (`FILM_ADRESS`, `HOMEY_CLI`, `ATHOM_CLI`).

    docker compose up -d

Vägen in öppnas en gång, med sudo:

    sudo tailscale funnel --bg --https=8443 --set-path=/film http://127.0.0.1:8766

och stängs med samma kommando och `off` sist.

## Prov

`node prov.js` startar gast, rele och brygga mot en låtsad Homey.
