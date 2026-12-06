# Minidatorn i Gottskär: från Windows 10 till Ubuntu Server

Målet: en dator som alltid är på, som du når säkert från laptopen var du än är
(Tailscale), där Claude kan köra saker åt dig (Claude Code + Remote Control),
med Docker för framtida tjänster (t.ex. Home Assistant) och som skriver ut en
testsida på Epson-skrivaren varje söndag så att bläcket inte torkar.

Tid: ungefär en timme, varav det mesta är väntan.

## Innan du börjar

- **Allt på minidatorn raderas.** Kopiera undan det du vill spara.
- Du behöver: ett **USB-minne på minst 4 GB** (det töms), skärm + tangentbord
  till minidatorn under installationen, och helst **nätverkskabel** till routern
  (Wi-Fi går också, men kabel är enklare och stabilare).
- Hitta på ett användarnamn och lösenord för datorn, t.ex. `markus`.

## 1. Gör ett installations-USB (på laptopen)

1. Ladda ner **Ubuntu Server 24.04 LTS** (senaste punktversionen, en .iso-fil):
   https://ubuntu.com/download/server
2. Ladda ner **Rufus**: https://rufus.ie (den portabla versionen räcker).
3. Sätt i USB-minnet, starta Rufus, välj USB-minnet under *Enhet*, klicka
   *VÄLJ* och peka på iso-filen. Låt resten vara som det är. Klicka *START*
   och svara OK på frågorna (skriv i ISO-läge).

## 2. Starta minidatorn från USB-minnet

1. Stäng av minidatorn, sätt i USB-minnet och kabeln, slå på.
2. Tryck direkt upprepade gånger på boot-menyknappen. Vanligast är **F12**,
   **F11**, **F7** eller **Esc** (beror på märke, se tabellen nedan).
   Välj USB-minnet (ofta med "UEFI" framför).
3. Om datorn bara startar Windows: gå in i BIOS (oftast **Del** eller **F2**),
   stäng av *Secure Boot* om USB-minnet inte syns, och sätt USB först i
   startordningen.

| Märke | Bootmeny | BIOS |
|---|---|---|
| Intel NUC | F10 | F2 |
| Lenovo ThinkCentre Tiny | F12 | F1 |
| HP EliteDesk/ProDesk Mini | F9 | F10 |
| Dell OptiPlex Micro | F12 | F2 |
| Beelink, Minisforum m.fl. | F7 eller Esc | Del |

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
direkt på skärmen, eller från laptopen i Gottskär med
`ssh markus@gottskar.local` i Windows Terminal.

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
- installerar **CUPS** och lägger till Epson ET-2750 (192.168.50.227)
- schemalägger en **testsida varje söndag kl 10**
- installerar **Claude Code** och förbereder **Remote Control** som tjänst

Till sist skriver skriptet ut tre saker du gör själv:
logga ut/in, logga in i Claude (`claude` → `/login`, sen `claude rc` → `y`),
och starta tjänsten med `sudo systemctl enable --now claude-rc`.

## 5. Kontrollera att allt fungerar

| Vad | Hur |
|---|---|
| Skrivaren | `testsida` – en färgtestsida ska komma ut |
| Schemat | `systemctl list-timers testsida.timer` |
| Tailscale | på laptopen: `ssh markus@gottskar` (fungerar även från Göteborg) |
| Claude | claude.ai/code eller Claude-appen: sessionen **Gottskär** syns i listan |
| Docker | `docker run --rm hello-world` |

## Bra att veta

- **Laptopen behöver Tailscale**: https://tailscale.com/download/windows,
  logga in med samma konto.
- **Fast adress för skrivaren**: i ASUS-routern (192.168.50.1) under
  *LAN → DHCP Server*, lägg till en manuell tilldelning för skrivaren
  (.227) så att den inte byter adress. Gärna även för minidatorn.
- **Ändra schemat**: `sudo systemctl edit --full testsida.timer` och ändra
  raden `OnCalendar=` (t.ex. `Wed,Sun *-*-* 10:00:00` för onsdag och söndag).
- **Se vad Claude gör på datorn**: `tmux attach -t claude` (lämna med Ctrl+B, D).
- **Skriptet** kan köras om när som helst om något gick fel.
