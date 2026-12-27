#!/bin/bash
# Probe: Kopf von koerper.sculta bis zu den Regionen + benannte Kopien -> Hüllquader der Bausteine (daten/probe_bb.json)
W=$(cd "$(dirname "$0")" && pwd); D=$W/daten; K=$W/../koerper.sculta; T=${KOERPER_TMP:-/tmp/ork_koerper_build}
S=${SCULTA:-/home/user/sculta/sculta-main/target/release/sculta}
mkdir -p $T
sed -n '1,/^# ======================================================= Regionen/p' $K > $T/probe.sculta
cat $D/probe_tail.txt >> $T/probe.sculta
$S eval --strict --scene --json < $T/probe.sculta > $T/probe.json 2>$T/probe.err
T=$T D=$D python3 -I - <<'PY'
import json, os
T = os.environ['T']; D = os.environ['D']
j = json.load(open(T + '/probe.json'))
def find(o):
    if isinstance(o, dict):
        if 'parts' in o: return o['parts']
        for v in o.values():
            r = find(v)
            if r: return r
    return None
parts = find(j); out = {}
it = parts.items() if isinstance(parts, dict) else [(p.get('name'), p) for p in parts]
for name, p in it:
    bb = [p['bbox_min'], p['bbox_max']]
    if isinstance(bb, dict): bb = [bb.get('min'), bb.get('max')]
    out[name[1:]] = bb
json.dump(out, open(D + '/probe_bb.json', 'w'))
print(len(out), 'bboxes')
PY
