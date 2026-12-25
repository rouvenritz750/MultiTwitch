#!/bin/bash
# bau.sh N  -> erzeugt turm/modelle/mensch/kleidungN.sculta + kleidungN.glb
# Liest nur aus dem Repo (koerper.glb, waffeN.sculta/.glb); Zwischendateien in einem temporären Ordner.
set -e
N=${1:?Stufe 1, 2 oder 3 angeben}
STRICT=${STRICT---strict}
SCULTA=${SCULTA:-/home/user/sculta/sculta-main/target/release/sculta}
GEN="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
MENSCH="$(dirname "$GEN")"
TMP="$(mktemp -d)"
trap 'rm -rf "$TMP"' EXIT
cd "$GEN"
python3 -c "import sys; sys.argv=['gen.py','$N']; sys.dont_write_bytecode=True; exec(open('gen.py').read()); print('\n'.join(lib.out))" > "$TMP/k$N.body"
{ echo "# Grenzwacht – Mensch Stufe $N: Kleidung (Agent KLEIDUNG). Erzeugt mit kleidung_gen/ (Python) aus Querschnitten des"
  echo "# eigenen Körpers koerper.glb: Stoffhüllen (facets) mit Falten, SDF-Vereinigung (smooth_add), Schnitt an den Gelenkebenen."
  echo "# Sculta Z-oben, Blick -Y, Meter. Jede benannte Variable = ein Teil (<knochen>_<was>)."
  cat "$TMP/k$N.body"; } > "$TMP/kleidung$N.sculta"
cd "$TMP"
"$SCULTA" eval $STRICT --scene --out "$TMP/kleidung$N.glb" < "$TMP/kleidung$N.sculta" > "$TMP/log.txt" 2>&1 || { grep -E "ERR|error" "$TMP/log.txt" | cut -c1-300; exit 1; }
grep -E "ERR|error" "$TMP/log.txt" | cut -c1-300 || true
cp "$TMP/kleidung$N.sculta" "$MENSCH/kleidung$N.sculta"
cp "$TMP/kleidung$N.glb" "$MENSCH/kleidung$N.glb"
echo "kleidung$N.sculta + kleidung$N.glb geschrieben ($(grep -c ' = ' "$TMP/kleidung$N.sculta") Zeilen)"
