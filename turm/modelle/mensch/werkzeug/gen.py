import os as _os_w
WERKZEUG = _os_w.path.dirname(_os_w.path.abspath(__file__))
DATEN = _os_w.path.join(WERKZEUG, 'daten')
# Generator für turm/modelle/mensch/koerper.sculta (Agent KÖRPER).
import json, numpy as np, sys
sys.path.insert(0, WERKZEUG)
from features import FEAT   # Kopf/Hand/Fuß-Bausteine (Text) und Parameter
M = json.load(open(DATEN + '/meas.json'))
L = []
def w(s=''): L.append(s)
def f(v): return ('%.4f' % v).rstrip('0').rstrip('.') if abs(v) > 1e-9 else '0'
def fv(vs): return '[' + ', '.join(f(v) for v in vs) + ']'

def euler(R):
    R = np.asarray(R)
    ay = -np.arcsin(np.clip(R[2, 0], -1, 1))
    ax = np.arctan2(R[2, 1], R[2, 2])
    az = np.arctan2(R[1, 0], R[0, 0])
    return np.degrees([ax, ay, az])

def sym_expr(N, tv):
    terms = ['c[0]']
    for k in range(1, N + 1):
        fn = 'cos' if k % 2 == 0 else 'sin'
        terms.append('c[%d]*%s(%d*%s)' % (k, fn, k, tv) if k > 1 else 'c[%d]*%s(%s)' % (k, fn, tv))
    return ' + '.join(terms)
def full_expr(N, tv):
    terms = ['c[0]']; j = 1
    for k in range(1, N + 1):
        a = '%d*%s' % (k, tv) if k > 1 else tv
        terms.append('c[%d]*cos(%s)' % (j, a)); terms.append('c[%d]*sin(%s)' % (j + 1, a)); j += 2
    return ' + '.join(terms)

w('# Grenzwacht – Mensch: nackter Grundkörper (Mann, 1,80 m) – Agent KÖRPER, Neubau.')
w('# Erzeugt aus einem eigenen Parameter-Modell (Querschnitts-Tabellen + Anatomie-Bausteine).')
w('# Maßvorlage für Längen/Querschnitte: MakeHuman-Grundkörper (CC0); keine Punkte übernommen –')
w('# jeder Querschnitt ist eine eigene Fourier-Kurve r(t) = c0 + Σ ck·cos/sin(k·t), danach männlich angepasst')
w('# (flache Brust, schmalere Hüfte, breitere Schultern, kräftigerer Hals/Arme, Kiefer, Adamsapfel).')
w('#')
w('# Koordinaten: Meter, Z oben, Blick nach −Y, linke Körperseite = +X, Füße auf z = 0, A-Pose.')
w('# Ablauf: (1) glatte Grundformen (Lofts) + Anatomie-Bausteine, (2) je Körperteil eine Region:')
w('# alle Bausteine auf Region+Rand beschnitten, mit smooth_add zu EINER Haut verschmolzen (Surface Nets),')
w('# (3) an den Gelenkebenen mit bisect geschnitten – Nachbarteile entstehen aus derselben Hautformel, die')
w('# Schnittkanten liegen deckungsgleich aufeinander (Kappen innen). Mittelteile: linke Hälfte + mirror(x).')
w('# (4) decimate (QEM) auf das Dreiecksbudget, weiche Normalen. Rechte Gliedmaßen = linke gespiegelt.')
w()
w('def haut(m) = mat(m, "haut", color=(0.80, 0.58, 0.46), roughness=0.55)')
w('def lippe(m) = mat(m, "lippen", color=(0.76, 0.52, 0.46), roughness=0.45)')
w('def nagel(m) = mat(m, "naegel", color=(0.86, 0.68, 0.62), roughness=0.3)')
w('def ell(rx, ry, rz, x, y, z) = sphere(1, segs=28, rings=16) | scale(rx, ry, rz) | move(x, y, z)')
w('def ellr(rx, ry, rz, x, y, z, ax, ay, az) = sphere(1, segs=28, rings=16) | scale(rx, ry, rz) | rot(ax, ay, az) | move(x, y, z)')
w('def kl(rx, ry, rz, x, y, z) = sphere(1, segs=12, rings=7) | scale(rx, ry, rz) | move(x, y, z)')
w('# Schnittkörper: Kasten (Region) und Halbraum-Schnitt')
w('def bx(x0, y0, z0, x1, y1, z1) = box(x1 - x0, y1 - y0, z1 - z0, at=((x0 + x1) / 2, (y0 + y1) / 2, (z0 + z1) / 2))')
w()
NT, NH, NN = 48, 56, 40
w('# Querschnitte: symmetrisch (Rumpf/Hals/Kopf, Mitte x = 0) bzw. frei (Gliedmaßen, lokaler Rahmen)')
w('def S8(z, cy, c) = (z, [((%s) * cos(i * %s), cy + (%s) * sin(i * %s)) for i in range(%d)])' % (
    sym_expr(8, '(i*%s)' % f(2 * np.pi / NT)), f(2 * np.pi / NT), sym_expr(8, '(i*%s)' % f(2 * np.pi / NT)), f(2 * np.pi / NT), NT))
w('def S6(z, cy, c) = (z, [((%s) * cos(i * %s), cy + (%s) * sin(i * %s)) for i in range(%d)])' % (
    sym_expr(6, '(i*%s)' % f(2 * np.pi / NN)), f(2 * np.pi / NN), sym_expr(6, '(i*%s)' % f(2 * np.pi / NN)), f(2 * np.pi / NN), NN))
w('def S10(z, cy, c) = (z, [((%s) * cos(i * %s), cy + (%s) * sin(i * %s)) for i in range(%d)])' % (
    sym_expr(10, '(i*%s)' % f(2 * np.pi / NH)), f(2 * np.pi / NH), sym_expr(10, '(i*%s)' % f(2 * np.pi / NH)), f(2 * np.pi / NH), NH))
NL = 36
w('def S4(z, cx, cy, k, c) = (z, [(cx + k * (%s) * cos(i * %s), cy + k * (%s) * sin(i * %s)) for i in range(%d)])' % (
    full_expr(4, '(i*%s)' % f(2 * np.pi / NL)), f(2 * np.pi / NL), full_expr(4, '(i*%s)' % f(2 * np.pi / NL)), f(2 * np.pi / NL), NL))
w()

def table(name, secs, step, z0=None, z1=None, keys=('z', 'cy', 'coef')):
    rows = [s for s in secs if (z0 is None or s['z'] >= z0 - 1e-9) and (z1 is None or s['z'] <= z1 + 1e-9)]
    sel = rows[::step]
    if sel[-1] is not rows[-1]: sel.append(rows[-1])
    w('%s = [' % name)
    for s in sel:
        w('  (%s, %s, %s),' % (f(s['z']), f(s['cy']), fv(s['coef'])))
    w(']')

# ---------------- Rumpf
w('# ======================================================= Grundformen')
w('# Rumpf: Schritt (z 0.835) bis Halsansatz (z 1.525); oberhalb der Achsel seitlich bei |x| 0.172 begrenzt')
table('_T_RUMPF', M['torso'], 2)
w('_rumpf = loft([S8(s[0], s[1], s[2]) for s in _T_RUMPF])')
neck = [s for s in M['neck'] if 1.499 < s['z'] < 1.545]
top = dict(neck[-1]); top2 = dict(neck[-1]); top['z'] = 1.57; top2['z'] = 1.60; top2['cy'] = neck[-1]['cy'] + 0.01
table('_T_HALS', neck + [top, top2], 1)
w('_hals = loft([S6(s[0], s[1], [c * 1.05 for c in s[2]]) for s in _T_HALS])')
import kopfform
w('# Kopfhaut: hochaufgelöster Loft aus eigener Formel (Grundform + Gesichtszonen + Augenhöhlen/Lidschalen +')
w('# männliche Züge), siehe Kopfkommentar. Dient direkt als Kopf-Teil und als Eingang für den Hals.')
w(kopfform.loft_text('_kopfhaut'))
w('_schaedel = _kopfhaut')
w()

# ---------------- Gliedmaßen
from features import DX
LIMB = {}
def limb(name, scale, ext_lo, ext_hi, step=2):
    m = M[name]; secs = m['secs']; R = np.array(m['R']); d = list(m['distal'])
    if name in ('oberarm', 'unterarm'): d[0] += DX   # männlich: Schultern breiter, ganzer Arm nach außen
    rows = secs[::step]
    if rows[-1] is not secs[-1]: rows.append(secs[-1])
    out = []
    for (zz, k) in ext_lo:
        s = secs[0]; out.append((zz, s['cx'], s['cy'], k, s['coef']))
    def med(zz):   # männlich schmalere Hüfte: Oberschenkel oben nach innen versetzt
        if name != 'oberschenkel': return 0.0
        t = min(max((zz - 0.30) / 0.10, 0.0), 1.0); return -0.011 * t * t * (3 - 2 * t)
    def kw(zz):   # Handgelenk schlanker (Umfang an die Referenz): unterste 6 cm des Unterarms verjüngt
        if name != 'unterarm': return 1.0
        t = min(max(1 - zz / 0.06, 0.0), 1.0); return 1.0 - 0.11 * t * t * (3 - 2 * t)
    for s in rows: out.append((s['z'], s['cx'] + med(s['z']), s['cy'], kw(s['z']), s['coef']))
    for (zz, k) in ext_hi:
        s = secs[-1]; out.append((zz, s['cx'] + med(zz), s['cy'], k, s['coef']))
    ax, ay, az = euler(R)
    w('# %s: lokaler Rahmen (z entlang des Knochens vom unteren Gelenk aufwärts), Länge %.3f' % (name, m['L']))
    w('_T_%s = [' % name.upper())
    for (zz, cx, cy, k, c) in out:
        w('  (%s, %s, %s, %s, %s),' % (f(zz), f(cx), f(cy), f(k * scale), fv(c)))
    w(']')
    w('_%s = loft([S4(s[0], s[1], s[2], s[3], s[4]) for s in _T_%s]) | rot(%s, %s, %s) | move(%s, %s, %s)' % (
        name, name.upper(), f(ax), f(ay), f(az), f(d[0]), f(d[1]), f(d[2])))
    LIMB[name] = (R, d)
limb('oberarm', 1.0, [(-0.035, 0.78)], [(0.20, 1.0), (0.225, 0.92), (0.25, 0.70)])
limb('unterarm', 1.0, [(-0.012, 0.82)], [(0.268, 0.90), (0.286, 0.81), (0.301, 0.68)])
limb('oberschenkel', 1.0, [(-0.05, 0.84)], [(0.36, 1.0), (0.42, 0.97), (0.48, 0.86), (0.52, 0.68)])
limb('unterschenkel', 1.0, [(-0.005, 0.95), (0.0, 0.9)], [(0.455, 0.92), (0.47, 0.80)])
w()
def to_world(name, p):
    R, d = LIMB[name]; return np.array(d) + R @ np.array(p)
FEAT(w, f, to_world)
import os
open(os.environ.get('OUT', _os_w.path.join(WERKZEUG, '..', 'koerper.sculta')), 'w').write('\n'.join(L) + '\n')
print('lines', len(L))
