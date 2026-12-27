#!/bin/bash
# Baut turm/modelle/ork/kleidung1.sculta + kleidung1.glb (Ork-Späher, Kleidung).
# KOERPER=<glb> baut gegen einen anderen Körper (Standard: ../koerper.glb), SCULTA=<programm>, STRICT=--strict.
set -e
STRICT=${STRICT---strict}
SCULTA=${SCULTA:-/home/user/sculta/sculta-main/target/release/sculta}
GEN="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"; ORK="$(dirname "$GEN")"
TMP="$(mktemp -d)"; trap 'rm -rf "$TMP"' EXIT
cd "$GEN"
python3 -B -c "import sys; sys.argv=['gen.py']; __file__='$GEN/gen.py'; exec(open('gen.py').read()); print('\n'.join(lib.out))" > "$TMP/k.body"
{ echo "# Grenzwacht – Ork-Späher: Kleidung (Agent KLEIDUNG). Erzeugt mit kleidung_gen/ (Python) aus Querschnitten von koerper.glb:"
  echo "# Lendenschurz, Gürtel mit Schnalle/Beutel/Anhängern, Brustriemen (durch die Schildringe), Schulterstück rechts, Wickel."
  echo "# Sculta Z-oben, Blick -Y, Meter. Jede benannte Variable = ein Teil (<knochen>_<was>)."
  cat "$TMP/k.body"; } > "$TMP/kleidung1.sculta"
cd "$TMP"
"$SCULTA" eval $STRICT --scene --out "$TMP/kleidung1.glb" < "$TMP/kleidung1.sculta" > "$TMP/log.txt" 2>&1 || { grep -m5 "ERR" "$TMP/log.txt" || tail -n 5 "$TMP/log.txt"; exit 1; }
[ -n "$LOG" ] && cp "$TMP/log.txt" "$LOG"
cp "$TMP/kleidung1.sculta" "$ORK/kleidung1.sculta.neu"; cp "$TMP/kleidung1.glb" "$ORK/kleidung1.glb.neu"
mv "$ORK/kleidung1.sculta.neu" "$ORK/kleidung1.sculta"; mv "$ORK/kleidung1.glb.neu" "$ORK/kleidung1.glb"
echo "kleidung1.sculta + kleidung1.glb geschrieben ($(grep -c ' = ' "$TMP/kleidung1.sculta") Teile/Zeilen)"
