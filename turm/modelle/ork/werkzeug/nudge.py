import os as _os_w
WERKZEUG = _os_w.path.dirname(_os_w.path.abspath(__file__))
DATEN = _os_w.path.join(WERKZEUG, 'daten')
# reads a sculta log; if a boolean approximate error names a tool operand, bump its nudge counter. exit 0 if nudged.
import re, json, sys, os
log = open(sys.argv[1]).read()
m = re.search(r'SCULTA_BOOLEAN_APPROXIMATE.*?\[operands: \S+ (?:add|cut) (\S+)\]', log)
if not m: sys.exit(1)
NJ = DATEN + '/nudge.json'
d = json.load(open(NJ)) if os.path.exists(NJ) else {}
d[m.group(1)] = d.get(m.group(1), 0) + 1
json.dump(d, open(NJ, 'w')); print('nudged', m.group(1), d[m.group(1)])
