# Film & Serier på tv

`../index.html?tv=1` visar appen för tv: samma startsida, filmsidor, filter och Slumpa, men utan
betygsättning, sparade, tips, sökfält och Svajpa. `tv.js` tar hand om fjärrkontrollen och kopplingen,
`tv.css` om utseendet och `qr.js` är [qrcode-generator](https://github.com/kazuhikoarase/qrcode-generator) (MIT).

## Sidan

- **Menyn** (`tvMeny`) står till vänster på alla sidor utom titelsidan. Den nås med vänster från det som är längst till vänster.
  Avståndet till kanten ställs in under Inställningar (`tvInstallningar`, `tvKant`, sparas på tv:n i `film_tvkant`).
- **Scenen** (`tvScen`) är bilden och texten överst på startsidan. Den visar dagens förslag (`tvForslag`), och sedan den
  titel man står på i raderna. Raden man står i ligger alltid på höjden `TVRAD`.
- `tvGa` väljer nästa sak med pilarna. Meny, sida och knapparna i filtrets kant är egna zoner.

## Appen

`app/` är en liten Android-app som visar sidan i helskärm. Sidan ligger på webben, så appen behöver
bara installeras om när något i `app/` ändras.

- Pilar och OK skickas till `tvKnapp()`, Tillbaka till `tvBak()`.
- `TvApp.oppna(adress, paket, namn)` öppnar titeln i tjänstens app, annars bara appen. Hittas inte
  paketet letar den efter namnet bland tv:ns appar.
- `TvApp.lyssna(true)` startar en server på port 8766 medan QR-koden visas. Den tar emot ett enda
  slags anrop, `POST /koppla?k=KOD`, från appens egen webbplats och med koden på skärmen.

Bygg: `NYCKEL=… NYCKELORD=… app/bygg.sh` ger `film/tv.apk`. Höj `versionCode` först.

## Prov

`prov/Provserver.java` kör den riktiga servern på en dator. På en dator går sidan att styra med
piltangenterna, Enter och Esc.
