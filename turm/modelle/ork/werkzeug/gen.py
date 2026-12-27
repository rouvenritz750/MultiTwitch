import os as _os_w
WERKZEUG = _os_w.path.dirname(_os_w.path.abspath(__file__))
DATEN = _os_w.path.join(WERKZEUG, 'daten')
ORK = _os_w.path.abspath(_os_w.path.join(WERKZEUG, '..'))
# Generator für turm/modelle/ork/koerper.sculta (Ork-Späher, Agent KÖRPER).
# Aufbau wie beim Menschen (turm/modelle/mensch/werkzeug): glatte Grundformen (Lofts) + Anatomie-Bausteine, je Körperteil
# eine Region (Bausteine auf Kasten beschnitten, mit smooth_add zu EINER Haut verschmolzen), an den Gelenkebenen mit
# kleiner Überlappung beschnitten, alles zu `koerper_roh` vereinigt. teile.py macht daraus EIN Netz und zerteilt es erst
# danach (identische Randpunkte der Nachbarteile).
# Eigener Entwurf: Rumpf- und Gliedmaßen-Querschnitte stammen aus dem eigenen Menschen-Parametermodell
# (daten/grund_mensch.json) und werden auf die Ork-Gelenke umgerechnet: lange Arme, große Hände, hager, runder oberer
# Rücken, Schultern nach vorn, Kopf vor. Kopf und Hals: eigenes Abstandsfeld (orkkopf.py).
import json, sys, numpy as np
sys.path.insert(0, WERKZEUG)
import orkkopf

G = {k: np.array(v, float) for k, v in json.load(open(_os_w.path.join(ORK, 'gelenke.json'))).items()}
H = json.load(open(_os_w.path.join(DATEN, 'grund_mensch.json')))
L = []
def w(s=''): L.append(s)
def f(v): return ('%.5f' % v).rstrip('0').rstrip('.') if abs(v) > 1e-9 else '0'
def P(p): return '(%s, %s, %s)' % (f(p[0]), f(p[1]), f(p[2]))
def unit(v): v = np.asarray(v, float); return v / np.linalg.norm(v)
def euler(R):
    R = np.asarray(R)
    ay = -np.arcsin(np.clip(R[2, 0], -1, 1)); ax = np.arctan2(R[2, 1], R[2, 2]); az = np.arctan2(R[1, 0], R[0, 0])
    return np.degrees([ax, ay, az])
def rotm(ax, ay, az):
    a, b, g = np.radians([ax, ay, az])
    Rx = np.array([[1, 0, 0], [0, np.cos(a), -np.sin(a)], [0, np.sin(a), np.cos(a)]])
    Ry = np.array([[np.cos(b), 0, np.sin(b)], [0, 1, 0], [-np.sin(b), 0, np.cos(b)]])
    Rz = np.array([[np.cos(g), -np.sin(g), 0], [np.sin(g), np.cos(g), 0], [0, 0, 1]])
    return Rz @ Ry @ Rx
def frame_from(zdir, xhint):
    ez = unit(zdir); ex = np.asarray(xhint, float) - np.dot(xhint, ez) * ez; ex = unit(ex); ey = np.cross(ez, ex)
    return np.stack([ex, ey, ez], 1)
def drehung(a, b):
    a = unit(a); b = unit(b); v = np.cross(a, b); c = float(np.dot(a, b)); s = np.linalg.norm(v)
    if s < 1e-12: return np.eye(3)
    K = np.array([[0, -v[2], v[1]], [v[2], 0, -v[0]], [-v[1], v[0], 0]])
    return np.eye(3) + K + K @ K * ((1 - c) / s ** 2)
def ip(x, tab): return float(np.interp(x, [t[0] for t in tab], [t[1] for t in tab]))
def smooth01(x, a, b): t = np.clip((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t)

J = lambda n: G[n]
SJ, EL, WR = J('oberarm_l'), J('unterarm_l'), J('hand_l')
HP, KN, AN = J('oberschenkel_l'), J('unterschenkel_l'), J('fuss_l')

w('# Grenzwacht – Ork-Späher: nackter Grundkörper (1,80 m, hager, sehnig, lange Arme) – Agent KÖRPER.')
w('# Erzeugt von werkzeug/gen.py (eigenes Parameter-Modell): Rumpf- und Gliedmaßen-Querschnitte aus dem eigenen')
w('# Menschen-Grundmodell, auf die Ork-Gelenke (gelenke.json) umgerechnet; Kopf/Hals aus eigenem Abstandsfeld (orkkopf.py).')
w('# Koordinaten: Meter, Z oben, Blick nach −Y, linke Körperseite = +X, Füße auf z = 0, Ruhepose.')
w('# Ablauf: Grundformen + Bausteine -> je Körperteil eine Region (smooth_add) -> Gelenkebenen -> koerper_roh;')
w('# teile.py reduziert/glättet EIN Netz und zerteilt es (kopf, kiefer, hals, rumpf, becken, Glieder _l/_r).')
w()
w('def haut(m) = mat(m, "haut", color=(0.40, 0.45, 0.30), roughness=0.62)')
w('def ell(rx, ry, rz, x, y, z) = sphere(1, segs=28, rings=16) | scale(rx, ry, rz) | move(x, y, z)')
w('def bx(x0, y0, z0, x1, y1, z1) = box(x1 - x0, y1 - y0, z1 - z0, at=((x0 + x1) / 2, (y0 + y1) / 2, (z0 + z1) / 2))')
w()


# ======================================================================== Rumpf (Querschnitte umgerechnet)
def rsym(c, t):
    r = c[0] + 0 * t
    for k in range(1, len(c)): r = r + c[k] * (np.cos(k * t) if k % 2 == 0 else np.sin(k * t))
    return r
def rfull(c, t):
    r = c[0] + 0 * t; j = 1; k = 1
    while j < len(c): r = r + c[j] * np.cos(k * t) + c[j + 1] * np.sin(k * t); j += 2; k += 1
    return r

ZH = [0.835, 0.925, 0.961, 1.084, 1.235, 1.445, 1.525]
ZO = [0.790, 0.874, 0.913, 1.046, 1.210, 1.425, 1.505]
SHIFT = [(0.79, 0.0), (1.10, 0.0), (1.21, -0.008), (1.30, -0.022), (1.38, -0.042), (1.43, -0.060), (1.505, -0.088)]
SX = [(0.79, 0.88), (0.85, 0.91), (0.917, 0.91), (0.95, 0.89), (0.982, 0.88), (1.015, 0.91), (1.047, 0.98), (1.08, 1.08), (1.112, 1.17),
      (1.15, 1.24), (1.18, 1.28), (1.24, 1.28), (1.27, 1.24), (1.30, 1.18), (1.333, 1.14), (1.364, 1.11), (1.43, 1.11), (1.505, 1.0)]
SYF = [(0.79, 0.96), (0.95, 0.94), (1.03, 0.90), (1.10, 0.93), (1.18, 1.05), (1.26, 1.10), (1.34, 1.08), (1.42, 1.02), (1.505, 1.0)]
SYB = [(0.79, 0.97), (1.02, 0.95), (1.10, 0.92), (1.18, 1.02), (1.26, 1.18), (1.33, 1.36), (1.39, 1.46), (1.45, 1.40), (1.505, 1.16)]
PROT = [(1.28, 0.0), (1.40, 0.022), (1.45, 0.026), (1.505, 0.015)]
TZ = np.array([s['z'] for s in H['torso']]); TCY = np.array([s['cy'] for s in H['torso']])
def zmap(z): return float(np.interp(z, ZH, ZO, left=ZO[0] + (z - ZH[0]), right=ZO[-1] + (z - ZH[-1])))
def tw(p):
    """Punkt im Menschen-Rumpfraum -> Ork (Haltung, Breite, Tiefe)"""
    x, y, z = p; zo = zmap(z); cy = float(np.interp(z, TZ, TCY)); yr = y - cy
    yr = yr * (ip(zo, SYF) if yr < 0 else ip(zo, SYB))
    yo = cy + ip(zo, SHIFT) + yr - ip(zo, PROT) * smooth01(abs(x), 0.07, 0.16)
    return np.array([x * ip(zo, SX), yo, zo])
def tw_s(p):
    zo = zmap(p[2]); return np.array([ip(zo, SX), 0.5 * (ip(zo, SYF) + ip(zo, SYB)), 0.95])

TH48 = np.linspace(0, 2 * np.pi, 48, endpoint=False)
secs = H['torso'][::2] + ([H['torso'][-1]] if (len(H['torso']) - 1) % 2 else [])
w('# Rumpf: Schritt bis Halsansatz')
w('_rumpf = loft([')
for s in secs:
    r = rsym(s['coef'], TH48); x = r * np.cos(TH48); yr = r * np.sin(TH48)
    zo = zmap(s['z'])
    yr = np.where(yr < 0, yr * ip(zo, SYF), yr * ip(zo, SYB))
    yo = s['cy'] + ip(zo, SHIFT) + yr - ip(zo, PROT) * smooth01(np.abs(x), 0.07, 0.16)
    xo = x * ip(zo, SX)
    w('  (%s, [%s]),' % (f(zo), ', '.join('(%s, %s)' % (f(a), f(b)) for a, b in zip(xo, yo))))
w('])')
w()

# ======================================================================== Gliedmaßen (umgerechnet)
LIMB = {}
TH36 = np.linspace(0, 2 * np.pi, 36, endpoint=False)
def limb(name, prox, dist, kfun, ext_lo, ext_hi, step=2):
    m = H[name]; R = np.array(m['R']); dh = np.array(m['distal']); ph = np.array(m['proximal']); Lh = np.linalg.norm(ph - dh)
    Lo = np.linalg.norm(prox - dist); s = Lo / Lh
    Ro = drehung(unit(ph - dh), unit(prox - dist)) @ R
    rows = m['secs'][::step]
    if rows[-1] is not m['secs'][-1]: rows.append(m['secs'][-1])
    out = [(zz, m['secs'][0], k) for (zz, k) in ext_lo] + [(r_['z'], r_, 1.0) for r_ in rows] + [(zz, m['secs'][-1], k) for (zz, k) in ext_hi]
    w('# %s: lokaler Rahmen (z entlang des Knochens vom unteren Gelenk aufwärts), Länge %.3f (Mensch × %.2f)' % (name, Lo, s))
    w('_%s = loft([' % name)
    for (zz, sec, k) in out:
        kk = k * kfun(zz / Lh)
        r = rfull(sec['coef'], TH36) * kk
        x = sec['cx'] * kk + r * np.cos(TH36); y = sec['cy'] * kk + r * np.sin(TH36)
        w('  (%s, [%s]),' % (f(zz * s), ', '.join('(%s, %s)' % (f(a), f(b)) for a, b in zip(x, y))))
    ax, ay, az = euler(Ro)
    w(']) | rot(%s, %s, %s) | move(%s, %s, %s)' % (f(ax), f(ay), f(az), f(dist[0]), f(dist[1]), f(dist[2])))
    LIMB[name] = dict(R=R, dh=dh, Ro=Ro, do=dist, s=s, k=kfun, Lh=Lh, Lo=Lo)
def bump(u, c, s): return np.exp(-0.5 * ((u - c) / s) ** 2)
limb('oberarm', SJ, EL, lambda u: 1.12 + 0.06 * bump(u, 0.55, 0.20), [(-0.035, 0.78)], [(0.20, 1.0), (0.225, 0.92), (0.25, 0.70)])
limb('unterarm', EL, WR, lambda u: 1.28 + 0.17 * bump(u, 0.74, 0.20) - 0.06 * bump(u, 0.07, 0.07), [(-0.012, 0.82)], [(0.268, 0.90), (0.286, 0.81), (0.301, 0.68)])
limb('oberschenkel', HP, KN, lambda u: 1.0, [(-0.05, 0.84)], [(0.36, 1.0), (0.42, 0.97), (0.48, 0.86), (0.52, 0.68)])
limb('unterschenkel', KN, AN, lambda u: 1.0 + 0.08 * bump(u, 0.70, 0.13) - 0.03 * bump(u, 0.15, 0.10), [(-0.005, 0.95), (0.0, 0.9)], [(0.455, 0.92), (0.47, 0.80)])
def lm(name, p):
    """Punkt im Menschen-Weltraum -> Ork über den lokalen Rahmen des Glieds"""
    Lb = LIMB[name]; q = Lb['R'].T @ (np.asarray(p, float) - Lb['dh']); k = Lb['k'](q[2] / Lb['Lh'])
    return Lb['do'] + Lb['Ro'] @ (q * np.array([k, k, Lb['s']]))
def lrot(name, rot_local=(0, 0, 0)): return tuple(euler(LIMB[name]['Ro'] @ rotm(*rot_local)))
w()

# ======================================================================== Kopf und Hals (Abstandsfeld)
w('# Kopf und Hals: Loft aus dem eigenen Abstandsfeld (orkkopf.py): fliehende Stirn, Brauenwulst, Schnauze, breite')
w('# Nase, kräftiger Unterkiefer, Jochbeine, tiefe Augenhöhlen mit Lidschalen, Hals schräg nach vorn')
import hashlib
_kq = open(orkkopf.__file__).read() + json.dumps({k: list(v) for k, v in G.items() if k in ('auge_l', 'kiefer')})
_kc = _os_w.path.join(_os_w.environ.get('KOERPER_TMP', '/tmp/ork_koerper_build'), 'kopf_%s.txt' % hashlib.md5(_kq.encode()).hexdigest()[:12])
if not _os_w.path.exists(_kc):
    _os_w.makedirs(_os_w.path.dirname(_kc), exist_ok=True); open(_kc, 'w').write(orkkopf.loft_text('_kopfhaut', n=240, z0=1.43))
w(open(_kc).read())
w()


# ======================================================================== Bausteine
class Inp:
    def __init__(s, name, expr, bb, r, op='add'):
        s.name, s.expr, s.bb, s.r, s.op = name, expr, (np.array(bb[0], float), np.array(bb[1], float)), r, op
INP = []
def add(name, expr, bb, r, op='add'): INP.append(Inp(name, expr, bb, r, op))
def E(name, rad, c, r, op='add', rot=(0, 0, 0), segs=28):
    Rm = rotm(*rot); half = np.sqrt(((Rm * np.array(rad)[None, :]) ** 2).sum(1)); c = np.asarray(c, float)
    ex = 'sphere(1, segs=%d, rings=%d) | scale(%s, %s, %s)' % (segs, segs // 2 + 2, f(rad[0]), f(rad[1]), f(rad[2]))
    if tuple(rot) != (0, 0, 0): ex += ' | rot(%s, %s, %s)' % (f(rot[0]), f(rot[1]), f(rot[2]))
    ex += ' | move(%s, %s, %s)' % (f(c[0]), f(c[1]), f(c[2]))
    add(name, ex, (c - half, c + half), r, op)
def EF(name, rad, c, zdir, xhint, r, op='add', segs=24):
    E(name, rad, c, r, op, rot=tuple(euler(frame_from(zdir, xhint))), segs=segs)
def T(name, pts, rad, r, op='add'):
    pts = [np.asarray(p, float) for p in pts]; A = np.array(pts)
    add(name, 'tube([%s], r=%s)' % (', '.join(P(p) for p in pts), f(rad)), (A.min(0) - rad, A.max(0) + rad), r, op)

def sym_bb_rumpf():
    pts = []
    for s in secs:
        r = rsym(s['coef'], TH48); x = r * np.cos(TH48); yr = r * np.sin(TH48); zo = zmap(s['z'])
        yr = np.where(yr < 0, yr * ip(zo, SYF), yr * ip(zo, SYB))
        pts += list(np.stack([x * ip(zo, SX), s['cy'] + ip(zo, SHIFT) + yr - ip(zo, PROT) * smooth01(np.abs(x), 0.07, 0.16), np.full_like(x, zo)], 1))
    A = np.array(pts); return (A.min(0), A.max(0))
def limb_bb(name, ext=(-0.06, 0.06)):
    Lb = LIMB[name]; a = Lb['do'] + Lb['Ro'] @ np.array([0, 0, ext[0]]); b = Lb['do'] + Lb['Ro'] @ np.array([0, 0, Lb['Lo'] + ext[1]])
    rr = 0.075 if name in ('oberschenkel',) else 0.06
    return (np.minimum(a, b) - rr, np.maximum(a, b) + rr)

# ---------------------------------------------- Grundformen (Reihenfolge = Verschmelzungsreihenfolge)
add('_rumpf', '_rumpf', sym_bb_rumpf(), 0.0)
add('_kopfhaut', '_kopfhaut', ((-0.13, -0.37, 1.43), (0.13, 0.03, 1.81)), 0.0015)
add('_oberarm', '_oberarm', limb_bb('oberarm'), 0.010)
add('_unterarm', '_unterarm', limb_bb('unterarm'), 0.008)
add('_oberschenkel', '_oberschenkel', limb_bb('oberschenkel', (-0.07, 0.08)), 0.012)
add('_unterschenkel', '_unterschenkel', limb_bb('unterschenkel', (-0.02, 0.05)), 0.008)

# ---------------------------------------------- Hals, Nacken, Schulter, Brust
NOTCH = tw(np.array([0.0, -0.075, 1.458]))                  # Drosselgrube (Ork)
E('_trapez', (0.090, 0.052, 0.040), (0.092, -0.012, 1.478), 0.040, rot=(0, 24, 0))
T('_schluesselbein', [NOTCH + np.array([0.018, 0.004, 0.004]), tw((0.075, -0.090, 1.462)), tw((0.135, -0.074, 1.468)), SJ + np.array([-0.010, -0.004, 0.034])], 0.0072, 0.010)
E('_schulterhoehe', (0.040, 0.036, 0.020), SJ + np.array([0.008, 0.004, 0.022]), 0.024)
E('_deltamuskel', (0.052, 0.054, 0.095), LIMB['oberarm']['do'] + LIMB['oberarm']['Ro'] @ np.array([0.018, 0.0, 0.74 * LIMB['oberarm']['Lo']]), 0.024, rot=lrot('oberarm'))
E('_brustmuskel', (0.066, 0.010, 0.044), tw((0.078, -0.122, 1.350)), 0.016, rot=(0, -6, 12))
T('_gesaessfalte', [tw((0, 0.118, 0.985)), tw((0, 0.100, 0.900)), tw((0, 0.072, 0.845))], 0.013, 0.008, op='cut')
E('_bauchnabel', (0.0065, 0.008, 0.008), tw((0.0, -0.160, 1.062)) + np.array([0, 0.004, 0]), 0.004, op='cut')
# ---------------------------------------------- Arm und Bein
E('_ellbogen', (0.016, 0.013, 0.020), lm('oberarm', (0.338, 0.008, 1.262)), 0.008)
E('_kniescheibe', (0.022, 0.010, 0.025), lm('oberschenkel', (0.170, -0.078, 0.490)), 0.008)
E('_knoechel_innen', (0.013, 0.013, 0.017), lm('unterschenkel', (0.213, 0.003, 0.088)), 0.008)
E('_knoechel_aussen', (0.013, 0.013, 0.017), lm('unterschenkel', (0.262, 0.012, 0.078)), 0.008)

# ---------------------------------------------- Hand (aus den Fingergelenken der gelenke.json)
FN = ['zeige', 'mittel', 'ring', 'klein']
FG = {k: [J('finger_%s%d_l' % (k, i)) for i in range(1, 5)] for k in FN}
TG = [J('daumen%d_l' % i) for i in range(1, 5)]
lang = unit(J('finger_mittel2_l') - WR); quer = unit(FG['klein'][0] - FG['zeige'][0])
dors = unit(np.cross(quer, lang))
if dors @ (TG[1] - FG['zeige'][0]) > 0: dors = -dors
mcp = np.mean([FG[k][0] for k in FN], 0)
alen = unit(mcp - WR); wid = unit(quer - (quer @ alen) * alen)
E('_handgelenk', (0.030, 0.020, 0.030), WR + alen * 0.012, 0.014, rot=tuple(euler(np.stack([wid, np.cross(alen, wid), alen], 1))))
EF('_handflaeche', (0.050, 0.0175, 0.074), WR + (mcp - WR) * 0.50 - dors * 0.003, alen, wid, 0.016)
EF('_daumenballen', (0.020, 0.018, 0.040), TG[0] * 0.55 + TG[1] * 0.45 - dors * 0.010 + alen * 0.004, TG[1] - TG[0], dors, 0.014)
EF('_kleinfingerballen', (0.013, 0.015, 0.042), WR + (FG['klein'][0] - WR) * 0.50 - dors * 0.008 + wid * 0.008, alen, wid, 0.012)
hand_finger = []
for k in FN:
    p1, p2, p3, p4 = FG[k]; scl = 0.88 if k == 'klein' else 1.0
    d1 = unit(p2 - p1); rb = 0.0128 * scl
    T('_mittelhand_' + k, [WR + (p1 - WR) * 0.35, p1], rb * 0.95, 0.010)
    T('_finger1_' + k, [p1, p2], rb, 0.004)
    T('_finger2_' + k, [p2, p3], rb * 0.92, 0.003)
    tip = p4 - unit(p4 - p3) * rb * 0.80
    T('_finger3_' + k, [p3, tip], rb * 0.84, 0.003)
    E('_kuppe_' + k, (rb * 0.86, rb * 0.84, rb * 0.86), tip, 0.002)
    E('_knoechel_' + k, (0.0105 * scl, 0.0095 * scl, 0.0105 * scl), p1 + dors * 0.005, 0.006)
    EF('_mittelknoechel_' + k, (rb * 0.70, rb * 0.55, rb * 0.62), p2 + dors * rb * 0.62, d1, wid, 0.004)
    EF('_endknoechel_' + k, (rb * 0.56, rb * 0.45, rb * 0.50), p3 + dors * rb * 0.56, unit(p4 - p3), wid, 0.003)
    hand_finger.append((k, tip, unit(p4 - p3), rb * 0.84))
T('_daumen1', [TG[0], TG[1]], 0.0160, 0.008)
T('_daumen2', [TG[1], TG[2]], 0.0132, 0.004)
ttip = TG[3] - unit(TG[3] - TG[2]) * 0.0095
T('_daumen3', [TG[2], ttip], 0.0116, 0.003)
E('_daumenkuppe', (0.0112, 0.0112, 0.0112), ttip, 0.002)
_tu = unit(dors * 0.4 - quer * 0.9); _td = unit(TG[3] - TG[2])
hand_finger.append(('daumen', ttip, _td, 0.0112, unit(_tu - (_tu @ _td) * _td)))

# ---------------------------------------------- Fuß (eigenes Menschen-Fußmodell, breiter und länger)
AN_H = np.array([0.237, 0.001, 0.078]); SF = np.array([1.20, 1.08, 1.08])
def fm(p): return AN + (np.asarray(p, float) - AN_H) * SF
def fr(r): return tuple(np.asarray(r, float) * SF)
E('_ferse', fr((0.031, 0.037, 0.035)), fm((0.240, 0.019, 0.039)), 0.018)
E('_fusswurzel', fr((0.034, 0.055, 0.031)), fm((0.236, -0.040, 0.043)), 0.022)
E('_mittelfuss', fr((0.043, 0.055, 0.0165)), fm((0.236, -0.106, 0.025)), 0.02, rot=(9, 0, 0))
E('_fussballen', fr((0.046, 0.020, 0.0140)), fm((0.236, -0.141, 0.0160)), 0.012)
E('_fussgewoelbe', fr((0.022, 0.06, 0.012)), fm((0.195, -0.060, 0.004)), 0.012, op='cut')
toes = [(0.2045, -0.2080, 0.0104, 0.036), (0.2270, -0.2075, 0.0084, 0.038), (0.2450, -0.1995, 0.0078, 0.034), (0.2605, -0.1895, 0.0072, 0.031), (0.2735, -0.1765, 0.0066, 0.028)]
_rr = [r * (1.04 if i == 0 else 0.97) * 1.12 for i, (_, _, r, _) in enumerate(toes)]
_kb = [rr * (1.14 if i == 0 else 1.05) for i, rr in enumerate(_rr)]
_zx = [fm((toes[0][0] - 0.001, 0, 0))[0]]
for i in range(1, len(toes)): _zx.append(_zx[-1] + _kb[i - 1] + _kb[i] + 0.0012)
foot_toes = []
for i, (x, y, r, l) in enumerate(toes):
    rr = _rr[i]; X = _zx[i]; yy = fm((0, y, 0))[1]; ll = l * SF[1]
    base = np.array([X + 0.0015, yy + ll * (1.1 if i else 1.35), (0.017 if i else 0.022) * 1.08])
    mid = np.array([X + 0.0005, yy + ll * 0.50, rr * (1.18 if i == 0 else 1.30)])
    tipc = np.array([X, yy + rr * 0.95, rr * 0.98])
    T('_zeh%d' % i, [base, mid, tipc], rr, 0.003)
    E('_zehkuppe%d' % i, (rr * (1.14 if i == 0 else 1.05), rr * 1.0, rr * (0.80 if i == 0 else 0.88)), tipc, 0.002)
    sole = np.array([X + (0.002 if i else 0.0), (base[1] + mid[1]) / 2 + 0.004, rr * 0.55])
    E('_zehsohle%d' % i, (rr * 0.78, ll * 0.55, rr * 0.62), sole - np.array([0, 0.003, 0]), 0.0035)
    foot_toes.append((i, tipc, unit(tipc - mid), rr))
    if i:
        pb, pm = foot_toes[i - 1][1], foot_toes[i - 1][1]
        pmid = (np.array([_zx[i - 1], mid[1], mid[2]]) + mid) / 2
        E('_zehsteg%d' % i, ((abs(mid[0] - _zx[i - 1]) / 2 + 0.002), abs(base[1] - mid[1]) * 0.45, min(rr, _rr[i - 1]) * 0.55),
          (pmid[0], (base[1] + mid[1]) / 2, min(rr, _rr[i - 1]) * 0.75), 0.004)

# ---------------------------------------------- Nagelwälle (Haut über den Krallenwurzeln), Waden, Unterarm-Muskeln
def _nw(name, tip, dirn, r, up):
    up = unit(up - (up @ dirn) * dirn)
    EF(name, (r * 0.34, r * 0.62, r * 0.26), tip - dirn * r * 1.02 + up * r * 0.92, dirn, up, 0.0025)
E('_wade_innen', (0.026, 0.027, 0.072), lm('unterschenkel', (0.180, 0.010, 0.355)), 0.022, rot=lrot('unterschenkel'))
E('_wade_aussen', (0.022, 0.024, 0.062), lm('unterschenkel', (0.213, 0.008, 0.370)), 0.022, rot=lrot('unterschenkel'))

# ---------------------------------------------- Ausgabe der Bausteine (+ Spiegelung)
w('# ======================================================= Anatomie-Bausteine (linke Seite; _r = gespiegelt)')
for I in INP:
    if I.expr != I.name: w('%s = %s' % (I.name, I.expr))
MIR = []
for I in list(INP):
    if (I.bb[0][0] + I.bb[1][0]) / 2 > 0.004:
        lo = I.bb[0].copy(); hi = I.bb[1].copy(); lo[0], hi[0] = -I.bb[1][0], -I.bb[0][0]
        Jm = Inp(I.name + '_r', I.name + ' | scale(-1, 1, 1)', (lo, hi), I.r, I.op); MIR.append(Jm)
        w('%s = %s | scale(-1, 1, 1)' % (Jm.name, I.name))
NEW = []
for I in INP:
    NEW.append(I)
    for Jm in MIR:
        if Jm.name == I.name + '_r': NEW.append(Jm)
INP[:] = NEW
w()
PB = _os_w.path.join(DATEN, 'probe_bb.json')
if _os_w.path.exists(PB):
    pb = json.load(open(PB))
    for I in INP:
        if I.name in pb: I.bb = (np.array(pb[I.name][0]), np.array(pb[I.name][1]))
open(_os_w.path.join(DATEN, 'probe_tail.txt'), 'w').write('\n'.join('P%s = %s' % (I.name, I.name) for I in INP) + '\n')

# ======================================================================== Feine Kopfteile: Ohren, Lidspalten
# Ohr (lokal: x = Dicke/außen, y = Breite, z = Länge Wurzel -> Spitze), spitz, nach hinten oben, zwei Risse am Rand
w('# --- Ohr, fein (eigenes Raster 0,4 mm): spitz, nach hinten oben, eingerissen')
w('_ohr0 = ell(0.0046, 0.0185, 0.0240, 0, 0, 0.016)')
w('  | smooth_add(ell(0.0040, 0.0135, 0.0220, 0, 0.0025, 0.038), 0.006, voxel_size=0.0004)')
w('  | smooth_add(ell(0.0032, 0.0072, 0.0180, 0, 0.0045, 0.058), 0.005, voxel_size=0.0004)')
w('  | smooth_add(ell(0.0025, 0.0030, 0.0090, 0, 0.0055, 0.074), 0.004, voxel_size=0.0004)')
w('  | smooth_add(tube([(0.0016, 0.0165, 0.002), (0.0020, 0.0180, 0.018), (0.0018, 0.0140, 0.040), (0.0015, 0.0095, 0.060), (0.0010, 0.0062, 0.077)], r=0.0026), 0.0022, voxel_size=0.0004)')
w('  | smooth_add(ell(0.0042, 0.0080, 0.0090, 0, -0.0090, -0.0020), 0.005, voxel_size=0.0004)')
w('  | smooth_cut(ell(0.0050, 0.0105, 0.0150, 0.0050, -0.0010, 0.014), 0.0025, voxel_size=0.0004)')
w('  | smooth_cut(tube([(0.0042, 0.0080, 0.024), (0.0042, 0.0090, 0.040), (0.0038, 0.0060, 0.056)], r=0.0018), 0.0014, voxel_size=0.0004)')
w('  | smooth_cut(box(0.014, 0.0095, 0.0095) | rot(45, 0, 0) | rot(14, 0, 0) | move(0, 0.0190, 0.031), 0.0012, voxel_size=0.0004)')
w('  | smooth_cut(box(0.014, 0.0070, 0.0070) | rot(45, 0, 0) | rot(-10, 0, 0) | move(0, 0.0138, 0.054), 0.0011, voxel_size=0.0004)')
EAR_ROOT = np.array([0.071, -0.176, 1.630]); EAR_U = unit([0.50, 0.55, 0.67]); EAR_W = np.array([1.0, -0.40, -0.25])
Rear = frame_from(EAR_U, EAR_W)
ea = euler(Rear)
w('_ohr = _ohr0 | decimate(faces=1800) | scale(1.2, -1.2, 1.2) | rot(%s, %s, %s) | move(%s, %s, %s) | haut()' % (f(ea[0]), f(ea[1]), f(ea[2]), f(EAR_ROOT[0]), f(EAR_ROOT[1]), f(EAR_ROOT[2])))
w('_ohr_r = _ohr | scale(-1, 1, 1)')
EYE = orkkopf.EYE; RA = orkkopf.RA
a_, h1, h2 = 0.0096, 0.0030, 0.0025
R1 = (a_ * a_ + h1 * h1) / (2 * h1); R2 = (a_ * a_ + h2 * h2) / (2 * h2)
w('# --- Lidspalten (exakt ausgestanzt; kleine, leicht schräge Augen unter dem Brauenwulst)')
w('_lidspalte = circle2d(%s, at=(0, %s), segs=96) | intersect2d(circle2d(%s, at=(0, %s), segs=96)) | fillet2d(0.0008)' % (f(R1), f(h1 - R1), f(R2), f(R2 - h2)))
w('  | extrude2d(0, 0.030) | rot(90, 0, 0) | rot(0, -13, 0) | rot(0, 0, 14) | intersect(sphere(%s, segs=48, rings=24)) | move(%s, %s, %s)' % (f(orkkopf.RE + 0.0055), f(EYE[0]), f(EYE[1]), f(EYE[2])))
w('_lidspalte_r = _lidspalte | scale(-1, 1, 1)')
# --- Nasenlöcher und Mundspalte (ausgestanzt, nicht sternförmig -> nicht im Loft)
_m1, _m2, _ma = 0.0013, 0.0011, 0.0300
_M1 = (_ma * _ma + _m1 * _m1) / (2 * _m1); _M2 = (_ma * _ma + _m2 * _m2) / (2 * _m2)
_kw = np.degrees(np.arctan2(orkkopf.KIEFER[2] - orkkopf.MUND_Z, orkkopf.KIEFER[1] + 0.335))     # Neigung der Kieferschnittfläche
FINE = ['cut(_lidspalte)', 'cut(_lidspalte_r)']      # Nasenlöcher als weiche Mulden im Relief (relief.py), Schnitt gab Zacken
w()


# ======================================================================== Regionen / Teile
def plane_through(p0, n): n = unit(n); return (n, float(np.dot(n, p0)))
def flip(pl): return (-pl[0], -pl[1])
SH = plane_through(SJ + np.array([-0.022, 0, 0.055]), [0.9968, 0, 0.0797])            # rumpf-Seite
EL_ = plane_through(EL, unit(unit(EL - SJ) + unit(WR - EL)))                          # oberarm-Seite
WRp = plane_through(WR + unit(WR - EL) * 0.004, unit(WR - EL))                        # unterarm-Seite
GR = plane_through(HP + np.array([-0.083, 0.0152, -0.095]), [0.728, 0, -0.686])        # becken-Seite
KNp = plane_through(KN, unit(unit(KN - HP) + unit(AN - KN)))                          # oberschenkel-Seite
ANp = plane_through(AN + np.array([0, -0.001, 0.014]), [0.10, 0.0, -1.0])             # unterschenkel-Seite
WA = (np.array([0, 0, 1.0]), float(J('rumpf')[2] - 0.004))                             # becken-Seite
HR = plane_through(NOTCH + np.array([0, 0.004, 0.006]), [0, -0.558, 0.830])            # rumpf-Seite (unter der Ebene)
KH = plane_through((0, -0.170, 1.475), [0, -0.397, 0.918])                             # hals-Seite (unter der Ebene); ganze Kieferunterseite im Kopf
MID = None
X0 = lambda v: v
parts = [
    ('kopf', ((0.0, -0.37, 1.42), (0.13, 0.02, 1.81)), 0.010, [flip(KH)], True, J('kopf')),
    ('hals', ((0.0, -0.29, 1.40), (0.14, 0.06, 1.66)), 0.018, [KH, flip(HR)], True, J('hals')),
    ('rumpf', ((0.0, -0.21, 1.02), (0.235, 0.15, 1.54)), 0.040, [HR, flip(WA), SH], True, J('rumpf')),
    ('becken', ((0.0, -0.18, 0.75), (0.22, 0.15, 1.07)), 0.040, [WA, GR], True, J('becken')),
    ('oberarm_l', ((0.155, -0.165, 1.10), (0.48, 0.040, 1.53)), 0.030, [flip(SH), EL_], False, SJ),
    ('unterarm_l', ((0.38, -0.40, 0.93), (0.67, 0.010, 1.22)), 0.025, [flip(EL_), WRp], False, EL),
    ('hand_l', ((0.52, -0.62, 0.76), (0.77, -0.29, 1.03)), 0.008, [flip(WRp)], False, WR),
    ('oberschenkel_l', ((-0.03, -0.16, 0.42), (0.29, 0.13, 0.99)), 0.040, [flip(GR), KNp], False, HP),
    ('unterschenkel_l', ((0.11, -0.17, 0.0), (0.32, 0.11, 0.53)), 0.030, [flip(KNp), ANp], False, KN),
    ('fuss_l', ((0.17, -0.27, -0.002), (0.35, 0.075, 0.28)), 0.012, [flip(ANp)], False, AN),
]
XP = (np.array([-1.0, 0, 0]), 0.0)
ISO = {'oberschenkel_l': [XP, (np.array([1.0, 0, 0]), 0.32)], 'unterschenkel_l': [XP], 'fuss_l': [XP],
       'hand_l': [(np.array([-1.0, 0, 0]), -0.45)], 'unterarm_l': [(np.array([-1.0, 0, 0]), -0.30)]}
ISO_T = {'oberschenkel_l': [XP], 'unterschenkel_l': [XP], 'fuss_l': [XP]}
def jkey(n, d): return (round(float(n[0]), 3), round(float(n[1]), 3), round(float(n[2]), 3), round(float(d), 4))
JOFF = {}
for (pl, s_) in [(SH, -0.010), (GR, 0.035), (KNp, -0.04), (ANp, -0.12), (KH, 0.016)]:
    JOFF[jkey(pl[0], pl[1])] = s_; JOFF[jkey(pl[0] * np.array([-1, 1, 1]), pl[1])] = s_
# Bausteine, die eine Region nie berühren (Hüllquader überlappen, die Form selbst aber nicht -> leere Vereinigung)
ARM = ('_oberarm', '_unterarm', '_ellbogen', '_handgelenk', '_handflaeche', '_daumen', '_kleinfingerballen', '_mittelhand',
       '_finger', '_kuppe', '_knoechel_zeige', '_knoechel_mittel', '_knoechel_ring', '_knoechel_klein', '_deltamuskel',
       '_mittelknoechel', '_endknoechel', '_nagelwall')
BEIN = ('_oberschenkel', '_unterschenkel', '_kniescheibe', '_knoechel_innen', '_knoechel_aussen', '_ferse', '_fusswurzel',
        '_mittelfuss', '_fussballen', '_fussgewoelbe', '_zeh', '_wade')
EXCL = {'becken': ARM, 'oberschenkel_l': ARM, 'unterschenkel_l': ARM, 'fuss_l': ARM, 'hand_l': BEIN, 'unterarm_l': BEIN,
        'oberarm_l': BEIN, 'hals': ARM + BEIN, 'rumpf': BEIN[1:] + ('_unterarm', '_handgelenk', '_handflaeche', '_daumen', '_kleinfingerballen',
        '_mittelhand', '_finger', '_kuppe', '_knoechel_zeige', '_knoechel_mittel', '_knoechel_ring', '_knoechel_klein')}
KPRE = {'kopf': 46000, 'hals': 7000, 'rumpf': 20000, 'becken': 13000, 'oberarm_l': 11000, 'unterarm_l': 9000,
        'hand_l': 12000, 'oberschenkel_l': 9000, 'unterschenkel_l': 6500, 'fuss_l': 10000}
EPS = 0.0031
TEILE = []
SKIN = {}
def mir(pl): return (pl[0] * np.array([-1, 1, 1]), pl[1])
def tofs(n, d):
    k = jkey(n, d)
    if k in JOFF: return JOFF[k]
    k2 = jkey(-np.array(n), -d)
    if k2 in JOFF: return -JOFF[k2]
    return 0.0
BP = lambda n, d: ' | bisect(normal=(%s, %s, %s), offset=%s)' % (f(n[0]), f(n[1]), f(n[2]), f(d))
w('# ======================================================= Regionen -> Teile')
w('# Jede Region: Bausteine auf Kasten (Teil + Rand) beschnitten, der Reihe nach glatt verschmolzen;')
w('# voxel_size=0.0005 heißt: feinstes Raster, das die Region erlaubt (Sculta: max. 96 Zellen je Achse).')
for (name, bb, mg, planes, mirror_c, piv) in parts:
    lo = np.array(bb[0]) - mg; hi = np.array(bb[1]) + mg
    if mirror_c: lo[0] = -hi[0]
    sel = [I for I in INP if np.all(I.bb[1] > lo + 0.006) and np.all(I.bb[0] < hi - 0.006) and not I.name.startswith(EXCL.get(name, ('#',)))]
    pl2 = [p for p in planes if p is not None]
    if mirror_c: pl2 = pl2 + [mir(p) for p in pl2 if abs(p[0][0]) > 1e-6]
    cuts = ''.join(BP(n, d) for (n, d) in pl2)
    terr = ''.join(BP(n, d + tofs(n, d) + EPS) for (n, d) in pl2)
    iso = ''.join(BP(n, d) for (n, d) in ISO.get(name, []))
    isot = ''.join(BP(n, d) for (n, d) in ISO_T.get(name, []))
    SKIN[name] = (cuts + iso, pl2)
    w('# --- %s (%d Bausteine)' % (name, len(sel)))
    if name == 'kopf':
        w('_h_kopf = _kopfhaut | haut()')
        w('_c_kopf = _h_kopf%s | decimate(faces=%d)%s' % (''.join(' | ' + o for o in FINE), KPRE[name], terr))
        continue
    w('_k_%s = bx(%s, %s, %s, %s, %s, %s)' % (name, f(lo[0]), f(lo[1]), f(lo[2]), f(hi[0]), f(hi[1]), f(hi[2])))
    def piece(I):
        inside = np.all(I.bb[0] >= lo) and np.all(I.bb[1] <= hi)
        return I.name if inside else '%s | intersect(_k_%s)' % (I.name, name)
    base = [I for I in sel if I.op == 'add'][0]
    w('_h_%s = %s | haut()' % (name, piece(base)))
    for I in sel:
        if I is base: continue
        op = 'smooth_add' if I.op == 'add' else 'smooth_cut'
        if I.op == 'add': w('  | %s(%s | haut(), %s, voxel_size=0.0005)' % (op, piece(I), f(max(I.r, 0.0015))))
        else: w('  | %s(%s, %s, voxel_size=0.0005)' % (op, piece(I), f(max(I.r, 0.0015))))
    w('_c_%s = _h_%s | decimate(faces=%d)%s%s' % (name, name, KPRE[name], terr, isot))
w()
w('# ======================================================= Gesamtkörper: alle Regionsstücke vereinigt (teile.py macht daraus')
w('# EIN Netz, reduziert und glättet es und schneidet es an den Gelenkebenen in Teile)')
seq = []
for (name, bb, mg, planes, mirror_c, piv) in parts:
    seq.append('_c_%s' % name)
    if name.endswith('_l'): seq.append('(_c_%s | scale(-1, 1, 1))' % name)
w('_koerper = %s%s' % (seq[0], ''.join(' | add(%s)' % s for s in seq[1:])))
w('koerper_roh = _koerper | add(_ohr) | add(_ohr_r) | repair()')
import re as _re
def _pl(txt): return [([float(x) for x in m_.group(1).split(',')], float(m_.group(2))) for m_ in _re.finditer(r'bisect\(normal=\(([^)]*)\), offset=([-0-9.e]+)\)', txt)]
for (name, bb, mg, planes, mirror_c, piv) in parts:
    cuts2, pl2_ = SKIN[name]
    TEILE.append(dict(name=name, planes=_pl(cuts2), pivot=[float(x) for x in piv]))
    if name.endswith('_l'):
        _pr = [mir(p) for p in pl2_] + [mir(p) for p in ISO.get(name, [])]
        TEILE.append(dict(name=name[:-2] + '_r', planes=[([float(x) for x in n], float(d)) for (n, d) in _pr], pivot=[-float(piv[0]), float(piv[1]), float(piv[2])]))
w()

# ======================================================================== Augen, Krallen, Hauer (eigene Teile)
w('# ======================================================= Augen, Krallen, Hauer (eigene Teile, starr an kopf/hand/fuss/kiefer)')
w('def augapfel(x) = sphere(%s, segs=20, rings=12) | mat("auge_weiss", color=(0.70, 0.60, 0.32), roughness=0.15) | move(x, %s, %s)' % (f(RA), f(EYE[1]), f(EYE[2])))
w('def iris(x) = sphere(%s, segs=24, rings=18) | bisect(normal=(0, 1, 0), offset=%s) | mat("iris", color=(0.78, 0.55, 0.08), roughness=0.2) | move(x, %s, %s)' % (f(RA + 0.0001), f(-(RA * 0.80)), f(EYE[1]), f(EYE[2])))
w('def pupille(x) = sphere(%s, segs=24, rings=30) | bisect(normal=(0, 1, 0), offset=%s) | mat("pupille", color=(0.02, 0.02, 0.01), roughness=0.05) | move(x, %s, %s)' % (f(RA + 0.00016), f(-(RA * 0.975)), f(EYE[1]), f(EYE[2])))
w('kopf_augen = [augapfel(%s), iris(%s), pupille(%s), augapfel(%s), iris(%s), pupille(%s)] | smooth(60) | pivot(%s)' % (
    f(EYE[0]), f(EYE[0]), f(EYE[0]), f(-EYE[0]), f(-EYE[0]), f(-EYE[0]), P(J('kopf'))))
w('def kralle(m) = mat(m, "krallen", color=(0.16, 0.13, 0.10), roughness=0.35)')
def klaue(tip, dirn, r, up, lenf=1.0, flach=0.75, breit=1.0, back=0.95):
    # stumpfe Kralle im Nagelbett: liegt auf der Oberseite des Endglieds (Wurzel eingesenkt, vom Nagelwall bedeckt),
    # folgt dem Finger und ragt über die Kuppe hinaus; flach wie ein dicker Nagel
    up = unit(up - (up @ dirn) * dirn)
    base = tip - dirn * r * back + up * r * 0.90
    end = tip + dirn * r * 1.30 * lenf + up * r * 0.62
    d = unit(end - base); Lk = np.linalg.norm(end - base)
    R = frame_from(d, up); e = euler(R)
    return ('(cone(%s, %s, %s, segs=10) | move(0, 0, %s) | add(sphere(%s, segs=8, rings=5) | move(0, 0, %s)) | scale(%s, %s, 1) | rot(%s, %s, %s) | move(%s, %s, %s))' % (
        f(r * 0.62), f(r * 0.22), f(Lk), f(Lk / 2), f(r * 0.22), f(Lk), f(flach), f(breit), f(e[0]), f(e[1]), f(e[2]), f(base[0]), f(base[1]), f(base[2])))
def nagelwall(name, tip, dirn, r, up):
    """Hautwulst über der Krallenwurzel (Nagelbett)"""
    up = unit(up - (up @ dirn) * dirn)
    EF(name, (r * 0.34, r * 0.62, r * 0.26), tip - dirn * r * 1.02 + up * r * 0.92, dirn, up, 0.0025)
w('hand_l_naegel = [%s] | kralle() | smooth(50) | pivot(%s)' % (', '.join(klaue(h_[1], h_[2], h_[3], h_[4] if len(h_) > 4 else dors) for h_ in hand_finger), P(WR)))
w('hand_r_naegel = hand_l_naegel | scale(-1, 1, 1) | pivot(%s)' % P(WR * np.array([-1, 1, 1])))
w('fuss_l_naegel = [%s] | kralle() | smooth(50) | pivot(%s)' % (', '.join(klaue(tp, dn, r, np.array([0, 0, 1.0]), 0.22, 0.42, 1.30, 1.25) for (_, tp, dn, r) in foot_toes), P(AN)))
w('fuss_r_naegel = fuss_l_naegel | scale(-1, 1, 1) | pivot(%s)' % P(AN * np.array([-1, 1, 1])))
# Hauer: aus dem Unterkiefer vor der Oberlippe nach oben, leicht nach außen
HB = np.array([0.0240, -0.335, 1.577]); HT = np.array([0.0310, -0.347, 1.607])
Rh = frame_from(HT - HB, [0, -1.0, 0]); eh = euler(Rh); Lh_ = np.linalg.norm(HT - HB)
w('def hauer(x) = cone(0.0068, 0.0020, %s, segs=24) | move(0, 0, %s) | add(sphere(0.0018, segs=16, rings=10) | move(0, 0, %s)) | scale(1, 0.85, 1) | rot(%s, %s, %s) | move(x, %s, %s)' % (
    f(Lh_), f(Lh_ / 2), f(Lh_), f(eh[0]), f(eh[1]), f(eh[2]), f(HB[1]), f(HB[2])))
w('kiefer_hauer = [hauer(%s), hauer(%s) | scale(-1, 1, 1) | move(%s, 0, 0)] | mat("hauer", color=(0.78, 0.72, 0.58), roughness=0.4) | smooth(50) | pivot(%s)' % (
    f(HB[0]), f(HB[0]), f(0), P(J('kiefer'))))
# --- Zähne und Zunge (sichtbar nur bei offenem Mund): Zahnreihen entlang eines Bogens in der Kieferschnittebene;
# obere Reihe am Kopf, untere + Zunge am Kiefer; Kronen ragen 2,5 mm über die Ebene (geschlossen im anderen Teil verborgen)
_kwr = np.radians(_kw)
_nm = np.array([0.0, -np.sin(_kwr), np.cos(_kwr)])                       # Normale der Mundebene (oben)
def _zm(y): return orkkopf.MUND_Z + np.tan(_kwr) * (y + 0.335)
# Runde 2c: Zahnreihen dicht hinter der Lippe (Lippenkante in der Mundebene, gemessen am Körper 2b), kräftig und
# ungleichmäßig; die Mundhöhle (kopf_mund / kiefer_mund) baut teile.py um sie herum
def _lippe_y(x): return -0.3344 - 0.124 * x * x + 7298.0 * x ** 4
_mb = unit([0.0, np.cos(_kwr), np.sin(_kwr)])                              # in der Mundebene nach hinten
def _lippenpunkt(x, tiefe):
    p = np.array([x, _lippe_y(x), _zm(_lippe_y(x))]); return p + _mb * tiefe
def zahnreihe2(liste, oben, tiefe, seed):
    rng = np.random.default_rng(seed); out = []
    xs = np.linspace(0, 0.034, 600); P_ = np.array([_lippenpunkt(x, tiefe) for x in xs])
    sl = np.r_[0, np.cumsum(np.linalg.norm(np.diff(P_, axis=0), axis=1))]
    for sgn in (1, -1):
        s0 = 0.0003 if oben else 0.0005
        for (wd, dk, hh, art) in liste:
            wd_ = wd * rng.uniform(0.92, 1.08); sm = s0 + wd_ / 2; s0 += wd_ + rng.uniform(0.0002, 0.0009)
            i = min(np.searchsorted(sl, sm), len(xs) - 1)
            p = P_[i].copy(); tg = unit(P_[min(i + 1, len(xs) - 1)] - P_[max(i - 1, 0)])
            up = _nm if oben else -_nm
            hh_ = hh * rng.uniform(0.86, 1.12) * (0.72 if rng.random() < 0.12 else 1.0)       # ab und zu abgebrochen
            spitze = 0.0016                                                                # Krone über die Mundebene hinaus
            c = p - up * spitze + up * (hh_ / 2) + _mb * rng.uniform(-0.0007, 0.0007)
            R = np.stack([tg, np.cross(up, tg), up], 1)
            R = R @ frame_from(unit([rng.uniform(-0.16, 0.16), rng.uniform(-0.12, 0.12), 1]), [1, 0, 0])
            e = euler(R)
            if art == 'eck':
                g = 'cone(%s, %s, %s, segs=10) | scale(1, 0.85, 1)' % (f(wd_ * 0.16), f(wd_ / 2), f(hh_))
            else:
                g = 'cone(%s, %s, %s, segs=10) | scale(1, %s, 1)' % (f(wd_ * 0.40), f(wd_ * 0.52), f(hh_), f(dk / wd_))
            c_ = c.copy(); c_[0] *= sgn
            if sgn > 0:
                out.append('(%s | rot(%s, %s, %s) | move(%s, %s, %s))' % (g, f(e[0]), f(e[1]), f(e[2]), f(c[0]), f(c[1]), f(c[2])))
            else:
                out.append('(%s | rot(%s, %s, %s) | move(%s, %s, %s) | scale(-1, 1, 1))' % (g, f(e[0]), f(e[1]), f(e[2]), f(c[0]), f(c[1]), f(c[2])))
    return out
# (Breite, Tiefe, Höhe, Art) von der Mitte nach außen
OBEN = [(0.0068, 0.0052, 0.0115, 'b'), (0.0058, 0.0050, 0.0105, 'b'), (0.0070, 0.0068, 0.0130, 'eck'),
        (0.0068, 0.0072, 0.0095, 'b')]          # 2c: äußerster Backenzahn weg (kam bei 40° durch die Wange)
UNTEN = [(0.0056, 0.0048, 0.0105, 'b'), (0.0056, 0.0048, 0.0100, 'b'), (0.0064, 0.0060, 0.0100, 'b')]
w('kopf_zaehne = [%s] | mat("zahn", color=(0.70, 0.63, 0.46), roughness=0.5) | smooth(40) | pivot(%s)' % (
    ', '.join(zahnreihe2(OBEN, True, 0.0095, 3)), P(J('kopf'))))
w('kiefer_zaehne = [%s] | mat("zahn", color=(0.70, 0.63, 0.46), roughness=0.5) | smooth(40) | pivot(%s)' % (
    ', '.join(zahnreihe2(UNTEN, False, 0.0122, 5)), P(J('kiefer'))))
_zc = _lippenpunkt(0.0, 0.033) - _nm * 0.0080
w('kiefer_zunge = sphere(1, segs=18, rings=10) | scale(0.0185, 0.0225, 0.0072) | rot(%s, 0, 0) | move(%s, %s, %s) | mat("mund_zunge", color=(0.30, 0.10, 0.09), roughness=0.55) | pivot(%s)' % (
    f(_kw), f(_zc[0]), f(_zc[1]), f(_zc[2]), P(J('kiefer'))))
w()

# ======================================================================== Schwerthand rechts (Faust um den Griff)
# Griffachse nach masse() in turm/animation/clips-ork.js: quer durch die Faust, 22° zur Handlänge geneigt
s_ = 'r'; Jr = lambda n: J(n + '_r')
WRr = J('hand_r')
lang_r = unit(J('finger_mittel2_r') - WRr); quer_r = unit(Jr('finger_klein1') - Jr('finger_zeige1'))
rk = unit(np.cross(quer_r, lang_r))
if rk @ (Jr('daumen2') - Jr('finger_zeige1')) > 0: rk = -rk
hoch = Jr('finger_zeige1') - Jr('finger_klein1'); hoch = unit(hoch - lang_r * (hoch @ lang_r))
KL = unit(hoch * np.cos(np.radians(22)) + lang_r * np.sin(np.radians(22)))
# Griff des Schwerts (Agent WAFFE, waffe1.glb): Mitte und Richtung fest, oval (halbe Dicke zum Handrücken GA,
# halbe Breite quer dazu GB); Parierstange bei +104 mm, Knauf bei -94 mm entlang KL
GRIFF = np.array([-0.6649, -0.4601, 0.8554]); KL = unit([0.336, -0.898, 0.284])
GA, GB = 0.0165, 0.0188
RG = GB
E1 = unit(rk - (rk @ KL) * KL); E2 = np.cross(KL, E1)
if E2 @ lang_r < 0: E2 = -E2                                         # E2: zur Fingerspitzen-Seite
json.dump(dict(griff=list(GRIFF), klinge=list(KL), ruecken=list(rk), lang=list(lang_r), griffradius=RG, halbe_dicke=GA, halbe_breite=GB,
               e1=list(E1), e2=list(E2)), open(_os_w.path.join(DATEN, 'griff.json'), 'w'), indent=1)
def ell_r(u): a = u @ E1; b = u @ E2; return 1.0 / np.sqrt((a / GA) ** 2 + (b / GB) ** 2)
def polar(h, th, R): return GRIFF + KL * h + R * (np.cos(th) * E1 + np.sin(th) * E2)
def pol_von(p): v = p - GRIFF; h = v @ KL; v = v - KL * h; return h, np.arctan2(v @ E2, v @ E1), np.linalg.norm(v)
def spielraum(p0, p1, r0, r1):
    """kleinster Abstand Gliedoberfläche - Griffoberfläche entlang der Strecke p0-p1 (Radius r0 -> r1)"""
    s = np.linspace(0, 1, 25)[:, None]; Q = p0 + (p1 - p0) * s; V = (Q - GRIFF) - np.outer((Q - GRIFF) @ KL, KL)
    d = np.linalg.norm(V, axis=1); U = V / d[:, None]
    g = 1.0 / np.sqrt(((U @ E1) / GA) ** 2 + ((U @ E2) / GB) ** 2)
    return float((d - g - (r0 + (r1 - r0) * s[:, 0])).min())
def kette(h, th0, R0, Ls, radien, richtung=1.0, spiel=0.0008, hs=None, spiele=None):
    """Glieder als gerade Stücke um den Griff: jedes nächste Gelenk so weit herum wie möglich, ohne dass das Glied den
    Griff berührt (Spiel 0,8 mm) -> Finger liegen satt an. hs: Höhe je Gelenk (Daumen senkt sich auf den Zeigefinger)"""
    hs = hs or [h] * (len(Ls) + 1)
    pts = [polar(hs[0], th0, R0)]; th = th0; R = R0
    for i, Lk in enumerate(Ls):
        dh = hs[i + 1] - hs[i]; Lp = np.sqrt(max(Lk * Lk - dh * dh, 1e-8))
        for Rn in np.arange(0.012, 0.09, 0.0003):
            c = (R * R + Rn * Rn - Lp * Lp) / (2 * R * Rn)
            if abs(c) > 1: continue
            thn = th + richtung * np.arccos(c); q = polar(hs[i + 1], thn, Rn)
            if (spielraum(pts[-1], q, radien[i], radien[i + 1]) >= (spiele[i] if spiele else spiel)
                    and spielraum(q, q, radien[i + 1], radien[i + 1]) >= 0.0005): break
        th, R = thn, Rn; pts.append(q)
    return pts
GL = []
GL.append('_unterarm | scale(-1, 1, 1) | intersect(bx(%s, %s, %s, %s, %s, %s)) | haut()' % tuple(f(v) for v in (
    np.r_[np.minimum(WRr, WRr - unit(WRr - J('unterarm_r')) * 0.08) - 0.06, np.maximum(WRr, WRr - unit(WRr - J('unterarm_r')) * 0.08) + 0.06])))
Rw = np.stack([unit(quer_r - (quer_r @ lang_r) * lang_r), np.cross(lang_r, unit(quer_r - (quer_r @ lang_r) * lang_r)), lang_r], 1)
GL.append('smooth_add(sphere(1, segs=28, rings=16) | scale(0.030, 0.020, 0.030) | rot(%s, %s, %s) | move(%s, %s, %s) | haut(), 0.014, voxel_size=0.0005)' % (
    tuple(f(v) for v in euler(Rw)) + tuple(f(v) for v in WRr + lang_r * 0.012)))
griff_tips = []
# vier Finger dicht nebeneinander (Abstand = Summe der Radien + 0,4 mm), Zeigefinger zur Parierstange
RF = {'zeige': 0.0136, 'mittel': 0.0140, 'ring': 0.0132, 'klein': 0.0120}
HF = {}; hh = 0.027
for i, k in enumerate(FN):
    if i: hh -= RF[FN[i - 1]] + RF[k] + 0.0004
    HF[k] = hh
GRIFF_KETTEN = {}
for k in FN:
    p = [Jr('finger_%s%d' % (k, i)) for i in range(1, 5)]
    rf = RF[k]; rad = [rf, rf * 0.92, rf * 0.84, rf * 0.84]
    Ls = [np.linalg.norm(p[1] - p[0]), np.linalg.norm(p[2] - p[1]), np.linalg.norm(p[3] - p[2]) - rf * 0.8]
    h0, th0, R0 = pol_von(p[0])
    R0 = max(R0, ell_r(np.cos(th0) * E1 + np.sin(th0) * E2) + rf + 0.0015)
    ch = kette(HF[k], th0, R0, Ls, rad, spiele=[-0.0045, 0.0005, 0.0005])   # Grundglied darf ins Polster drücken (Griff stanzt es aus)
    GRIFF_KETTEN[k] = ch
    GL.append('smooth_add(tube([%s], r=%s) | haut(), 0.010, voxel_size=0.0005)' % (', '.join(P(q) for q in [WRr + (ch[0] - WRr) * 0.35, ch[0]]), f(rf * 0.95)))
    for i in range(3):
        GL.append('smooth_add(tube([%s, %s], r=%s) | haut(), %s, voxel_size=0.0005)' % (P(ch[i]), P(ch[i + 1]), f(rad[i]), f(0.004 if i == 0 else 0.0025)))
    GL.append('smooth_add(sphere(%s, segs=16, rings=10) | move(%s, %s, %s) | haut(), 0.002, voxel_size=0.0005)' % (f(rf * 0.86), f(ch[3][0]), f(ch[3][1]), f(ch[3][2])))
    GL.append('smooth_add(sphere(%s, segs=20, rings=12) | move(%s, %s, %s) | haut(), 0.006, voxel_size=0.0005)' % (f(rf * 0.78), *[f(v) for v in (ch[0] + E1 * 0.005)]))
    hk, tk, Rk = pol_von(ch[3])
    griff_tips.append((ch[3], unit(ch[3] - ch[2]), rf * 0.84, unit(np.cos(tk) * E1 + np.sin(tk) * E2)))
# Handfläche und Ballen (Polster zwischen Handgelenk und Griff)
mcp_r = np.mean([GRIFF_KETTEN[k][0] for k in FN], 0); al_r = unit(mcp_r - WRr)
Rp = frame_from(al_r, unit(quer_r - (quer_r @ al_r) * al_r)); ep = euler(Rp)
pc = WRr + (mcp_r - WRr) * 0.48 + rk * 0.003
GL.append('smooth_add(sphere(1, segs=32, rings=18) | scale(0.050, 0.0175, 0.070) | rot(%s, %s, %s) | move(%s, %s, %s) | haut(), 0.016, voxel_size=0.0005)' % (
    f(ep[0]), f(ep[1]), f(ep[2]), f(pc[0]), f(pc[1]), f(pc[2])))
# Daumen: vom Daumenballen um die Handflächenseite des Griffs, oberhalb des Zeigefingers; die Kuppe liegt auf dem
# Mittelglied des Zeigefingers
T0 = [Jr('daumen%d' % i) for i in range(1, 5)]
RT = [0.0160, 0.0140, 0.0125, 0.0118]
hT = HF['zeige'] + RF['zeige'] + RT[2] + 0.0006
zk = GRIFF_KETTEN['zeige']; hz_, tz_, Rz_ = pol_von((zk[1] + zk[2]) / 2)         # Mitte des Zeigefinger-Mittelglieds
LT = [np.linalg.norm(T0[2] - T0[1]), np.linalg.norm(T0[3] - T0[2]) - RT[3] * 0.8]
richt = -1.0                                                          # gegen die Finger: über die Handflächenseite
def daumen(thm):
    um = np.cos(thm) * E1 + np.sin(thm) * E2
    Rm = ell_r(um) + RT[1] + 0.006
    return kette(hT, thm, Rm, LT, RT[1:], richtung=richt, hs=[hT - 0.004, hT, hT - 0.004])
# Grundgelenk so wählen, dass die Kuppe über dem Zeigefinger-Mittelglied liegt
best = None
for thm in np.linspace(0, 2 * np.pi, 145, endpoint=False):
    th_ = daumen(thm); ht, tt, Rt = pol_von(th_[-1])
    d = abs((tt - tz_ + np.pi) % (2 * np.pi) - np.pi)
    if spielraum(T0[0], th_[0], RT[0], RT[1]) < 0.0008: continue
    lm_ = np.linalg.norm(th_[0] - T0[0]); d += max(0.0, lm_ - 1.12 * np.linalg.norm(T0[1] - T0[0])) * 200   # Mittelhand kaum dehnen
    if best is None or d < best[0]: best = (d, thm, th_)
th = [T0[0]] + best[2]
for i, rr in enumerate(RT[:3]):
    GL.append('smooth_add(tube([%s, %s], r=%s) | haut(), %s, voxel_size=0.0005)' % (P(th[i]), P(th[i + 1]), f(rr), f(0.008 if i == 0 else 0.003)))
GL.append('smooth_add(sphere(%s, segs=16, rings=10) | move(%s, %s, %s) | haut(), 0.002, voxel_size=0.0005)' % ((f(RT[3]),) + tuple(f(v) for v in th[3])))
GL.append('smooth_add(sphere(1, segs=24, rings=14) | scale(0.020, 0.018, 0.040) | rot(%s, %s, %s) | move(%s, %s, %s) | haut(), 0.014, voxel_size=0.0005)' % (
    tuple(f(v) for v in euler(frame_from(th[1] - th[0], rk))) + tuple(f(v) for v in (th[0] * 0.55 + th[1] * 0.45 - rk * 0.004))))
_ht, _tt, _ = pol_von(th[3])
griff_tips.append((th[3], unit(th[3] - th[2]), RT[3], unit(np.cos(_tt) * E1 + np.sin(_tt) * E2)))
print('Griffhand: Finger-Höhen', {k: round(v, 4) for k, v in HF.items()}, 'Daumen-Höhe %.4f, Kuppe-Winkelabstand zum Zeigefinger %.1f°' % (hT, np.degrees(best[0])))
for k in FN:
    c = GRIFF_KETTEN[k]; print('  %s: Gelenke (h, Winkel°, R) %s' % (k, [tuple(np.round([a, np.degrees(b), r], 4)) for a, b, r in map(pol_von, c)]))
print('  daumen: %s' % [tuple(np.round([a, np.degrees(b), r], 4)) for a, b, r in map(pol_von, th)])
print('  Daumen-Mittelhand %.3f (Gelenke: %.3f)' % (np.linalg.norm(th[1] - th[0]), np.linalg.norm(T0[1] - T0[0])))
w('# --- Schwerthand rechts (eigene Region, Faust um den Schwertgriff, Achse aus masse() in clips-ork.js)')
w('# Griffmitte %s, Klingenrichtung %s, Griffradius %s' % (P(GRIFF), P(KL), f(RG)))
eK = euler(np.stack([E1, E2, KL], 1))
GL.append('smooth_cut(cyl(1, 0.30, segs=48) | scale(%s, %s, 1) | rot(%s, %s, %s) | move(%s, %s, %s), 0.002, voxel_size=0.0005)' % (
    f(GA + 0.0011), f(GB + 0.0011), f(eK[0]), f(eK[1]), f(eK[2]), f(GRIFF[0]), f(GRIFF[1]), f(GRIFF[2])))   # ovaler Griff drückt sich in die Faust
w('_h_griff = ' + GL[0])
for l in GL[1:]: w('  | ' + l)
nW, dW = mir(WRp)
w('hand_r_griff = _h_griff | decimate(faces=1050) | subsurf(levels=1)%s | smooth(50) | pivot(%s)' % (BP(-nW, -dW), P(WRr)))
w('hand_r_griff_naegel = [%s] | kralle() | smooth(50) | pivot(%s)' % (', '.join(klaue(tp, dn, r, up) for (tp, dn, r, up) in griff_tips), P(WRr)))
_i0 = [i for i, l in enumerate(L) if l.startswith('_unterarm = loft([')][0]; _i1 = next(i for i in range(_i0, len(L)) if L[i].startswith(']) | rot('))
_ig = [i for i, l in enumerate(L) if l.startswith('# --- Schwerthand rechts')][0]
open(_os_w.path.join(_os_w.environ.get('KOERPER_TMP', '/tmp/ork_koerper_build'), 'griff.sculta'), 'w').write('\n'.join(
    [l for l in L if l.startswith('def ')][:4] + ['def kralle(m) = mat(m, "krallen", color=(0.16, 0.13, 0.10), roughness=0.35)'] + L[_i0:_i1 + 1] + L[_ig:]) + '\n')
TEILE.append(dict(name='kiefer', planes=[], pivot=[float(x) for x in J('kiefer')], feld='kiefer'))
json.dump(TEILE, open(_os_w.path.join(DATEN, 'teile.json'), 'w'), indent=1)
open(_os_w.environ.get('OUT', _os_w.path.join(ORK, 'koerper.sculta')), 'w').write('\n'.join(L) + '\n')
print('lines', len(L))
