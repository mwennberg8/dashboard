# Minidatorn i Gottskär: från Windows 10 till Ubuntu Server

Målet: en dator som alltid är på, som du når säkert från laptopen var du än är
(Tailscale), där Claude kan köra saker åt dig (Claude Code + Remote Control),
och med Docker för framtida tjänster (t.ex. Home Assistant). Den schemalagda
testsidan på skrivaren tar vi i ett senare steg.

Tid: ungefär en timme, varav det mesta är väntan.

## Innan du börjar

- **Allt på minidatorn raderas.** Kopiera undan det du vill spara.
- Du behöver: ett **USB-minne på minst 4 GB** (det töms), skärm + tangentbord
  till minidatorn under installationen, och helst **nätverkskabel** till routern
  (Wi-Fi går också, men kabel är enklare och stabilare).
- Hitta på ett användarnamn och lösenord för datorn, t.ex. `gottskar`.

## 1. Gör ett installations-USB (på laptopen)

1. Ladda ner **Ubuntu Server 24.04 LTS** (senaste punktversionen, en .iso-fil):
   https://ubuntu.com/download/server
2. Ladda ner **Rufus**: https://rufus.ie (den portabla versionen räcker).
3. Sätt i USB-minnet, starta Rufus, välj USB-minnet under *Enhet*, klicka
   *VÄLJ* och peka på iso-filen. Låt resten vara som det är. Klicka *START*
   och svara OK på frågorna (skriv i ISO-läge).

## 2. Starta Asus VivoPC från USB-minnet

1. Stäng av minidatorn helt. Sätt i USB-minnet (gärna i en USB 3-port, den
   blå) och nätverkskabeln, och anslut skärm och tangentbord.
2. Slå på och tryck direkt **F8** upprepade gånger. Bootmenyn visas. Välj
   USB-minnet, gärna raden som börjar med **UEFI:**.
   - Fungerar inte F8: prova **Esc** på samma sätt.
3. Startar Windows ändå? Gå in i BIOS med **F2** (eller **Del**) direkt vid
   start:
   - *Boot* → stäng av **Fast Boot**.
   - *Security* (eller *Boot*) → stäng av **Secure Boot** om USB-minnet inte syns.
   - *Boot* → sätt USB-minnet som **Boot Option #1**.
   - *Save & Exit* (F10).
4. Nödutgång från Windows: *Inställningar → Uppdatering och säkerhet →
   Återställning → Avancerad start → Starta om nu → Använd en enhet* och välj
   USB-minnet.

## 3. Installera Ubuntu Server

Välj *Try or Install Ubuntu Server*. Gå sedan igenom stegen med piltangenter,
Tab och Enter:

1. **Språk**: English (felmeddelanden blir lättare att söka på).
2. **Tangentbord**: Swedish.
3. **Typ**: Ubuntu Server (inte "minimized").
4. **Nätverk**: kabeln ska få en adress automatiskt (192.168.50.x). För Wi-Fi:
   välj nätverkskortet, *Edit Wi-Fi*, och ange "Wennberg" + lösenord.
5. **Proxy**: lämna tomt. **Mirror**: låt stå.
6. **Disk**: *Use an entire disk*, välj minidatorns disk (inte USB-minnet!).
   Bekräfta med *Continue* att den raderas.
7. **Profil**: ditt namn, servernamn **`gottskar`**, användarnamn och lösenord.
8. **Ubuntu Pro**: *Skip for now*.
9. **SSH**: kryssa i **Install OpenSSH server**. (Hoppa över att importera nycklar.)
10. **Snaps**: kryssa inte i något (Docker installeras på rätt sätt av skriptet).
11. Vänta tills det står *Reboot Now*. Välj det, ta ut USB-minnet när du ombeds.

## 4. Kör installationsskriptet

Logga in på minidatorn med ditt användarnamn och lösenord. Du kan göra det
direkt på skärmen, eller från laptopen i Gottskär: skriv `hostname -I` på
minidatorn för att se dess adress, och sedan `ssh gottskar@192.168.50.xx` i
Windows Terminal. (Namnet `gottskar.local` fungerar först efter skriptet.)

Skriv:

```
curl -fsSL https://raw.githubusercontent.com/mwennberg8/dashboard/claude/project-thread-jotrko/minidator/installera.sh -o installera.sh
bash installera.sh
```

Skriptet frågar efter ditt lösenord och jobbar sedan i 5–15 minuter. Det gör:

- uppdaterar allt och slår på automatiska säkerhetsuppdateringar
- stänger av viloläge
- installerar **Docker**
- installerar **Tailscale** – mitt i visas en **länk**: öppna den på laptopen
  och logga in med samma konto som Tailscale på laptopen
- installerar **Claude Code** och förbereder **Remote Control** som tjänst

Till sist skriver skriptet ut tre saker du gör själv:
logga ut/in, logga in i Claude (`claude` → `/login`, sen `claude rc` → `y`),
och starta tjänsten med `sudo systemctl enable --now claude-rc`.

## 5. Kontrollera att allt fungerar

| Vad | Hur |
|---|---|
| Tailscale | på laptopen: `ssh gottskar@gottskar` (fungerar även från Göteborg) |
| Claude | claude.ai/code eller Claude-appen: sessionen **Gottskär** syns i listan |
| Docker | `docker run --rm hello-world` |

## Bra att veta

- **Ingen adress efter installationen?** Installationsprogrammet kan lämna
  nätverkskortet utan DHCP. Kör `sudo netplan set ethernets.enp3s0.dhcp4=true`
  och `sudo reboot`.

- **Laptopen behöver Tailscale**: https://tailscale.com/download/windows,
  logga in med samma konto.
- **Fast adress**: i ASUS-routern (192.168.50.1) under *LAN → DHCP Server*,
  lägg till en manuell tilldelning för minidatorn så att den inte byter adress.
- **Se vad Claude gör på datorn**: `tmux attach -t claude` (lämna med Ctrl+B, D).
- **Skriptet** kan köras om när som helst om något gick fel.
