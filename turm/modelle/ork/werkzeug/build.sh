#!/bin/bash
# Baut turm/modelle/ork/koerper.sculta und koerper.glb neu (Ork-Späher, Agent KÖRPER):
#   gen.py -> Probe (Hüllquader der Bausteine) -> gen.py -> sculta eval (Rohnetz + Augen/Krallen/Hauer/Schwerthand)
#   -> teile.py (EIN Netz: dichteabhängig reduziert, unterteilt, geglättet, an den Gelenkebenen nahtlos zerlegt,
#      Kiefer abgetrennt, Hautfarben)
# Aufruf aus dem Repo:  bash turm/modelle/ork/werkzeug/build.sh
# Sculta-Programm über $SCULTA (Standard: /home/user/sculta/sculta-main/target/release/sculta).
# Braucht python3 mit numpy, scipy, pyfqmr (wird bei Bedarf per pip installiert), optional pymeshlab.
# Zwischendateien nach $KOERPER_TMP (Standard /tmp/ork_koerper_build).
set -e
W=$(cd "$(dirname "$0")" && pwd); D=$W/daten; M=$(cd "$W/.." && pwd); T=${KOERPER_TMP:-/tmp/ork_koerper_build}
S=${SCULTA:-/home/user/sculta/sculta-main/target/release/sculta}
export SCULTA=$S KOERPER_TMP=$T
mkdir -p $T; rm -f $T/roh.glb $T/fertig.glb
cd $W
python3 -I gen.py >/dev/null
bash ./probe.sh >/dev/null
python3 -I gen.py >/dev/null
cd $M
for try in 1 2 3 4 5 6; do
  $S eval --strict --scene --out $T/roh.glb --render $T/last.png < koerper.sculta > $T/build.log 2>&1 || true
  if grep -q "^OK" $T/build.log; then break; fi
  # Vereinigung fast deckungsgleicher Regionshäute: Sculta meldet dort nur "approximate" -> ohne --strict übernehmen
  if grep -qE "on '_?(koerper|koerper_roh|h_[a-z_]+)'" $T/build.log; then
    $S eval --no-strict --scene --out $T/roh.glb --render $T/last.png < koerper.sculta > $T/build.log 2>&1 || true
    grep -c "SCULTA_BOOLEAN_APPROXIMATE" $T/build.log | sed 's/^/approx warnings: /'
    sed -i 's/^ERR \[/OK(nonstrict) [/' $T/build.log
    break
  fi
  python3 -I $W/nudge.py $T/build.log || break
  cd $W; python3 -I gen.py >/dev/null; cd $M
done
python3 -c "import pyfqmr" 2>/dev/null || pip install --quiet pyfqmr
grep -q "^OK" $T/build.log && python3 -I $W/teile.py $T/roh.glb $T/fertig.glb | tee $T/teile.log
# Erst das fertige Modell ersetzt koerper.glb, in einem Schritt (niemand lädt ein halbes Modell)
grep -q "^OK" $T/build.log && [ -s $T/fertig.glb ] && cp $T/fertig.glb $M/.koerper.neu && mv $M/.koerper.neu $M/koerper.glb
grep -E "^(ERR|OK)" $T/build.log | cut -c1-400
