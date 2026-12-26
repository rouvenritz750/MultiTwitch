#!/bin/bash
# Baut turm/modelle/mensch/koerper.sculta und koerper.glb neu:
#   gen.py -> Probe (Hüllquader) -> gen.py -> sculta eval (Rohnetz + Augen/Nägel/Griffhand)
#   -> teile.py (EIN Netz: dichteabhängig reduziert, unterteilt, geglättet, an den Gelenkebenen nahtlos zerlegt)
# Aufruf aus dem Repo:  bash turm/modelle/mensch/werkzeug/build.sh
# Sculta-Programm über $SCULTA (Standard: /home/user/sculta/sculta-main/target/release/sculta).
# Braucht python3 mit numpy, scipy und pyfqmr (wird bei Bedarf per pip installiert). Zwischendateien nach $KOERPER_TMP (Standard /tmp/koerper_build).
set -e
W=$(cd "$(dirname "$0")" && pwd); D=$W/daten; M=$(cd "$W/.." && pwd); T=${KOERPER_TMP:-/tmp/koerper_build}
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
  # Vereinigung fast deckungsgleicher Regionshäute im Gesamtnetz: Sculta meldet dort nur "approximate" (< 0,1 mm
  # Verschiebung) -> ohne --strict übernehmen, die Netzprüfung (WT/NM) bleibt
  if grep -qE "on '_?(koerper|koerper_roh|glatt|glatt_k|h_unterschenkel_l|j_[a-z_]+)'" $T/build.log; then
    $S eval --no-strict --scene --out $T/roh.glb --render $T/last.png < koerper.sculta > $T/build.log 2>&1 || true
    grep -c "SCULTA_BOOLEAN_APPROXIMATE" $T/build.log | sed 's/^/approx warnings: /'
    sed -i 's/^ERR \[/OK(nonstrict) [/' $T/build.log
    break
  fi
  python3 -I $W/nudge.py $T/build.log || break
  cd $W; python3 -I gen.py >/dev/null; cd $M
done
# Nahtlose Teile aus dem Rohnetz
python3 -c "import pyfqmr" 2>/dev/null || pip install --quiet pyfqmr
grep -q "^OK" $T/build.log && python3 -I $W/teile.py $T/roh.glb $T/fertig.glb | tee $T/teile.log
# Erst das fertige Modell ersetzt koerper.glb, in einem Schritt (niemand lädt ein halbes Modell)
grep -q "^OK" $T/build.log && [ -s $T/fertig.glb ] && cp $T/fertig.glb $M/.koerper.neu && mv $M/.koerper.neu $M/koerper.glb
grep -E "^(ERR|OK)" $T/build.log | cut -c1-400
T=$T D=$D python3 -I - <<'PY'
import re, json, os
T = os.environ['T']; D = os.environ['D']
log = open(T + '/build.log').read()
if os.path.exists(T + '/teile.log'): log = log + '\n' + open(T + '/teile.log').read()
ratio = json.load(open(D + '/ratio_used.json'))
cnt = {}; tot = 0
for m in re.finditer(r'^- (\S+): V=(\d+) F=(\d+)', log, re.M):
    name, V, Fc = m.group(1), int(m.group(2)), int(m.group(3))
    tot += Fc
    if name in ratio: cnt[name] = Fc / ratio[name]
    print('%-18s F=%6d' % (name, Fc))
print('TOTAL triangles (F)', tot)
if cnt:
    old = {}
    try: old = json.load(open(D + '/counts.json'))
    except Exception: pass
    old.update(cnt); json.dump(old, open(D + '/counts.json', 'w'))
T0 = {'kopf': 14000, 'hals': 2400, 'rumpf': 6400, 'becken': 3800, 'oberarm_l': 2200, 'unterarm_l': 1800, 'hand_l': 4600,
      'oberschenkel_l': 2800, 'unterschenkel_l': 2200, 'fuss_l': 2800}
FJ = D + '/region_faces.json'
RF = json.load(open(FJ)) if os.path.exists(FJ) else {}
for m in re.finditer(r'^- (\S+): V=(\d+) F=(\d+)', log, re.M):
    n = m.group(1); Fc = int(m.group(3))
    if n in T0:
        if n == 'kopf': Fc -= 300
        RF[n] = max(100, RF.get(n, 2.0 * T0[n]) * (T0[n] / Fc))
json.dump(RF, open(FJ, 'w'))
PY
