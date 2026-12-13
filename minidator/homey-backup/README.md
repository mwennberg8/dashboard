# homey-backup

Nattlig säkerhetskopia av båda Homey (Gottskär och Göteborg) på minidatorn.
Läser bara från Homey. Arkivet ligger i `~/gottskar/homey-backup` och har
ingen remote: Logic-variablerna och appinställningarna innehåller API-nycklar
och ska aldrig lämna datorn.

## Vad som sparas

Per hus (`gottskar/`, `goteborg/`):

- `floden/`, `avancerade-floden/` – ett flöde per fil (namn_id.json)
- `homeyscript/` – biblioteksskripten, koden som .js
- `variabler.json` – Logic-variabler med värden
- `enheter.json`, `rum.json`, `appar.json`, `appinstallningar/`
- `stamningar.json`, `anvandare.json`, `dashboards.json`, `larm.json`
- `system.json` – version och när Homeys egen molnbackup senast lyckades

`appkallor/` – källkoden i `~/gottskar/homey-appar` som git-buntar
(`git clone appkallor/<app>.bundle`), plus ej committade ändringar som patch.

## Läsa

    cd ~/gottskar/homey-backup
    git log --stat              # vad som ändrats natt för natt
    git log -p -- gottskar/avancerade-floden/Energistyrning*   # ett flödes historik
    cat logg/$(date +%Y-%m).log # körloggen
    cat status.json             # senaste körningen

## Köra för hand

    ~/gottskar/homey-backup/kor.sh            # båda husen
    ~/gottskar/homey-backup/kor.sh gottskar   # bara ett

Körs 02:30 varje natt från crontab. Inloggningen är Homey CLI:ns
(`~/.athom-cli/settings.json`). Står det "log in" i loggen: kör `homey login`.
