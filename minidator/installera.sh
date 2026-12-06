#!/usr/bin/env bash
# Installationsskript för minidatorn i Gottskär (Ubuntu Server 24.04 LTS).
# Körs EN gång som din vanliga användare (inte root), direkt efter installationen:
#
#   curl -fsSL https://raw.githubusercontent.com/mwennberg8/dashboard/claude/project-thread-jotrko/minidator/installera.sh -o installera.sh
#   bash installera.sh
#
# Skriptet går att köra om flera gånger utan att något förstörs.
# Det gör: uppdateringar + automatiska säkerhetsuppdateringar, stänger av viloläge,
# Docker, Tailscale, CUPS med Epson-skrivaren, schemalagd testsida,
# Claude Code och en tjänst som håller Remote Control igång.

set -euo pipefail

# ---- Inställningar (ändra här om något inte stämmer) ----
SKRIVARE_IP="${SKRIVARE_IP:-192.168.50.227}"     # Epson ET-2750 enligt nätverksskanningen
SKRIVARE_NAMN="Epson_ET2750"
TESTSIDA_NAR="${TESTSIDA_NAR:-Sun *-*-* 10:00:00}" # systemd-tid: söndagar kl 10
RC_NAMN="${RC_NAMN:-Gottskär}"                     # namnet på sessionen i claude.ai/code
ARBETSMAPP="$HOME/gottskar"                        # där Claude jobbar

ANV="$(id -un)"
steg() { printf '\n\033[1;34m==> %s\033[0m\n' "$*"; }
ok()   { printf '\033[1;32m    %s\033[0m\n' "$*"; }
varn() { printf '\033[1;33m    %s\033[0m\n' "$*"; }

if [ "$(id -u)" -eq 0 ]; then
  echo "Kör skriptet som din vanliga användare, inte med sudo. Det frågar efter lösenord själv." >&2
  exit 1
fi
sudo -v

# ---- 1. Uppdateringar och grundpaket ----
steg "1/8 Uppdaterar systemet och installerar grundpaket"
export DEBIAN_FRONTEND=noninteractive
sudo apt-get update
sudo -E apt-get -y full-upgrade
sudo -E apt-get -y install ca-certificates curl gnupg git tmux htop \
  unattended-upgrades avahi-daemon openssh-server
sudo dpkg-reconfigure -f noninteractive unattended-upgrades
sudo timedatectl set-timezone Europe/Stockholm
ok "Klart. Säkerhetsuppdateringar installeras nu automatiskt."

# ---- 2. Alltid på ----
steg "2/8 Stänger av viloläge (datorn ska alltid vara på)"
sudo systemctl mask sleep.target suspend.target hibernate.target hybrid-sleep.target >/dev/null
ok "Viloläge avstängt."

# ---- 3. Docker ----
steg "3/8 Installerar Docker"
if ! command -v docker >/dev/null; then
  sudo install -m 0755 -d /etc/apt/keyrings
  sudo curl -fsSL https://download.docker.com/linux/ubuntu/gpg -o /etc/apt/keyrings/docker.asc
  sudo chmod a+r /etc/apt/keyrings/docker.asc
  . /etc/os-release
  echo "deb [arch=$(dpkg --print-architecture) signed-by=/etc/apt/keyrings/docker.asc] https://download.docker.com/linux/ubuntu ${VERSION_CODENAME} stable" \
    | sudo tee /etc/apt/sources.list.d/docker.list >/dev/null
  sudo apt-get update
  sudo -E apt-get -y install docker-ce docker-ce-cli containerd.io docker-buildx-plugin docker-compose-plugin
fi
sudo usermod -aG docker "$ANV"
sudo systemctl enable --now docker >/dev/null
ok "Docker $(docker --version 2>/dev/null | cut -d' ' -f3 | tr -d ,) installerat."

# ---- 4. Tailscale ----
steg "4/8 Installerar Tailscale"
if ! command -v tailscale >/dev/null; then
  curl -fsSL https://tailscale.com/install.sh | sh
fi
if ! tailscale status >/dev/null 2>&1; then
  varn "Nu visas en länk. Öppna den på laptopen och logga in med samma konto som på laptopen."
  sudo tailscale up --ssh --hostname=gottskar
fi
ok "Tailscale igång. Adress: $(tailscale ip -4 2>/dev/null | head -1)  (namn: gottskar)"

# ---- 5. CUPS och skrivaren ----
steg "5/8 Installerar CUPS och lägger till skrivaren"
sudo -E apt-get -y install cups cups-ipp-utils printer-driver-escpr
sudo usermod -aG lpadmin "$ANV"
sudo systemctl enable --now cups >/dev/null
if lpstat -p "$SKRIVARE_NAMN" >/dev/null 2>&1; then
  ok "Skrivaren finns redan."
elif ! ping -c1 -W2 "$SKRIVARE_IP" >/dev/null 2>&1; then
  varn "Skrivaren svarar inte på $SKRIVARE_IP. Slå på den och kör skriptet igen,"
  varn "eller ange rätt adress: SKRIVARE_IP=192.168.50.xxx bash installera.sh"
else
  # Drivrutinsfritt (IPP Everywhere) i första hand, Epsons escpr-drivrutin som reserv
  if ! sudo lpadmin -p "$SKRIVARE_NAMN" -E -v "ipp://$SKRIVARE_IP/ipp/print" -m everywhere 2>/dev/null; then
    PPD="$(sudo lpinfo -m | grep -i 'ET-2750' | head -1 | cut -d' ' -f1)"
    sudo lpadmin -p "$SKRIVARE_NAMN" -E -v "ipp://$SKRIVARE_IP/ipp/print" -m "${PPD:?Hittar ingen drivrutin för ET-2750}"
  fi
  sudo lpadmin -d "$SKRIVARE_NAMN"
  ok "Skrivaren $SKRIVARE_NAMN tillagd och vald som standard."
fi

# ---- 6. Schemalagd testsida ----
steg "6/8 Schemalägger testsida ($TESTSIDA_NAR)"
sudo tee /usr/local/bin/testsida >/dev/null <<SKRIPT
#!/bin/sh
# Skriver ut CUPS testsida (alla färger) så att bläckmunstyckena inte torkar.
exec lp -d "$SKRIVARE_NAMN" -t "Testsida \$(date +%F)" /usr/share/cups/data/testprint
SKRIPT
sudo chmod 755 /usr/local/bin/testsida
sudo tee /etc/systemd/system/testsida.service >/dev/null <<UNIT
[Unit]
Description=Skriv ut testsida på $SKRIVARE_NAMN
After=cups.service network-online.target
Wants=network-online.target

[Service]
Type=oneshot
ExecStart=/usr/local/bin/testsida
UNIT
sudo tee /etc/systemd/system/testsida.timer >/dev/null <<UNIT
[Unit]
Description=Testsida enligt schema

[Timer]
OnCalendar=$TESTSIDA_NAR
Persistent=true

[Install]
WantedBy=timers.target
UNIT
sudo systemctl daemon-reload
sudo systemctl enable --now testsida.timer >/dev/null
ok "Nästa testsida: $(systemctl show testsida.timer -p NextElapseUSecRealtime --value)"
ok "Skriv ut en direkt med: testsida"

# ---- 7. Claude Code ----
steg "7/8 Installerar Claude Code"
if ! command -v claude >/dev/null && [ ! -x "$HOME/.local/bin/claude" ]; then
  curl -fsSL https://claude.ai/install.sh | bash
fi
grep -q '.local/bin' "$HOME/.bashrc" || echo 'export PATH="$HOME/.local/bin:$PATH"' >> "$HOME/.bashrc"
export PATH="$HOME/.local/bin:$PATH"
mkdir -p "$ARBETSMAPP"
ok "Claude Code $(claude --version 2>/dev/null || echo installerat)."

# ---- 8. Remote Control som tjänst ----
steg "8/8 Förbereder Remote Control-tjänsten"
# tmux ger Claude en terminal att köra i, så tjänsten startar om sig själv efter omstart.
sudo tee /etc/systemd/system/claude-rc.service >/dev/null <<UNIT
[Unit]
Description=Claude Code Remote Control ($RC_NAMN)
After=network-online.target
Wants=network-online.target

[Service]
Type=forking
User=$ANV
WorkingDirectory=$ARBETSMAPP
Environment=PATH=$HOME/.local/bin:/usr/local/bin:/usr/bin:/bin
ExecStart=/usr/bin/tmux new-session -d -s claude "claude remote-control --name '$RC_NAMN'"
ExecStop=/usr/bin/tmux kill-session -t claude
Restart=on-failure
RestartSec=30

[Install]
WantedBy=multi-user.target
UNIT
sudo systemctl daemon-reload
ok "Tjänsten claude-rc är skapad men inte startad än."

cat <<SLUT

$(printf '\033[1;32m')Klart med det automatiska!$(printf '\033[0m') Tre saker kvar som bara du kan göra:

  1. Logga ut och in igen (eller kör: newgrp docker) så att docker fungerar utan sudo.

  2. Logga in Claude och godkänn Remote Control en gång:
       cd $ARBETSMAPP
       claude            ->  skriv /login, logga in med ditt claude.ai-konto, svara ja på
                             "Trust this folder", avsluta med /exit
       claude rc         ->  svara y på "Enable Remote Control?", vänta tills en länk
                             visas, tryck Ctrl+C

  3. Starta tjänsten så att den alltid är igång, även efter omstart:
       sudo systemctl enable --now claude-rc

  Sessionen "$RC_NAMN" syns sedan på claude.ai/code och i Claude-appen.
  Från laptopen: ssh $ANV@gottskar   (via Tailscale, var du än är)
SLUT
