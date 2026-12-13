#!/bin/bash
# homey-backup 1.0.0 – körs varje natt från crontab.
# 1) backup.js hämtar flöden, variabler, HomeyScript m.m. från båda Homey (bara läsning)
# 2) appkällorna i ~/gottskar/homey-appar sparas som git-buntar
# 3) allt committas i det lokala git-arkivet här, bara om något ändrats
# Skickas aldrig någonstans: arkivet har ingen remote.
set -u
umask 077
export PATH="$HOME/.local/node/bin:$PATH"
DIR="$(cd "$(dirname "$0")" && pwd)"
APPAR="$HOME/gottskar/homey-appar"
cd "$DIR" || exit 1
mkdir -p logg appkallor
LOGG="logg/$(date +%Y-%m).log"

# Bara en körning åt gången
exec 9>"$DIR/.lås"
flock -n 9 || { echo "$(date -Is) körs redan" >>"$LOGG"; exit 0; }

{
echo "=== $(date -Is) start"

node backup.js "$@"
KOD=$?

# Appkällor
if [ -d "$APPAR" ]; then
  for d in "$APPAR"/*; do
    n="$(basename "$d")"
    if [ -d "$d/.git" ]; then
      # Ny bunt bara när någon gren eller tagg flyttats
      REFS="$(git -C "$d" for-each-ref --format='%(objectname) %(refname)'; git -C "$d" rev-parse HEAD 2>/dev/null)"
      if [ "$REFS" != "$(cat "appkallor/$n.refs" 2>/dev/null)" ]; then
        git -C "$d" bundle create "$DIR/appkallor/$n.bundle" --all 2>&1 \
          && printf '%s\n' "$REFS" >"appkallor/$n.refs" \
          && echo "appkälla $n: ny bunt"
      fi
      # Ändringar som inte är committade än
      PATCH="$(git -C "$d" diff HEAD 2>/dev/null)"
      NYA="$(git -C "$d" ls-files --others --exclude-standard)"
      if [ -n "$PATCH$NYA" ]; then
        { printf '%s\n' "$PATCH"; [ -n "$NYA" ] && printf '\n# Ej spårade filer:\n%s\n' "$NYA"; } >"appkallor/$n.ej-committat.patch"
      else
        rm -f "appkallor/$n.ej-committat.patch"
      fi
    elif [ -d "$d" ]; then
      tar -C "$APPAR" --exclude=node_modules --sort=name --mtime=@0 \
        --owner=0 --group=0 --numeric-owner -cf "appkallor/$n.tar" "$n"
    elif [ -f "$d" ]; then
      mkdir -p appkallor/losa-filer
      cp -p "$d" appkallor/losa-filer/
    fi
  done
fi

# Commit om något ändrats
if [ ! -d .git ]; then git init -q -b main; fi
git add -A
if git diff --cached --quiet; then
  echo "inga ändringar"
else
  git -c user.name="homey-backup" -c user.email="homey-backup@gottskar" \
    commit -q -m "Säkerhetskopia $(date '+%Y-%m-%d %H:%M')" && echo "commit $(git rev-parse --short HEAD)"
  git diff --stat HEAD~1 HEAD 2>/dev/null | tail -1
fi

# Loggar äldre än ett år bort
find logg -name '*.log' -mtime +400 -delete
echo "=== $(date -Is) slut (kod $KOD)"
} >>"$LOGG" 2>&1

exit $KOD
