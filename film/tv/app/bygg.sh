#!/usr/bin/env bash
# Bygger tv-appen utan Gradle och Android Studio. Behöver på Ubuntu:
#   apt install aapt apksigner zipalign dalvik-exchange android-sdk-platform-23 openjdk-21-jdk-headless
# Nyckeln ligger INTE i repot. Samma nyckel måste användas varje gång, annars går
# en ny version inte att installera ovanpå den gamla:
#   NYCKEL=/sökväg/film-tv.p12 NYCKELORD=... ./bygg.sh
set -euo pipefail
cd "$(dirname "$0")"
: "${NYCKEL:?Ange NYCKEL}" "${NYCKELORD:?Ange NYCKELORD}"
export NYCKELORD
JAR=/usr/lib/android-sdk/platforms/android-23/android.jar
UT=$(mktemp -d); trap 'rm -rf "$UT"' EXIT
mkdir -p "$UT/klasser" "$UT/stubbar"
javac -nowarn --release 8 -classpath "$JAR" -d "$UT/stubbar" $(find stubbar -name '*.java')
javac -nowarn --release 8 -classpath "$JAR:$UT/stubbar" -d "$UT/klasser" $(find src -name '*.java')
dalvik-exchange --dex --min-sdk-version=26 --output="$UT/classes.dex" "$UT/klasser"
# Android 11+ kräver att resources.arsc ligger okomprimerad (-0 arsc).
aapt package -f -0 arsc -M AndroidManifest.xml -S res -I "$JAR" -F "$UT/ra.apk"
(cd "$UT" && aapt add ra.apk classes.dex >/dev/null)
zipalign -f 4 "$UT/ra.apk" "$UT/klar.apk"
apksigner sign --ks "$NYCKEL" --ks-type PKCS12 --ks-pass env:NYCKELORD --out ../../tv.apk "$UT/klar.apk"
rm -f ../../tv.apk.idsig
ls -l ../../tv.apk
