# Generator für kleidung<N>.sculta  (python3 gen.py N > kleidung<N>.sculta)
import sys, numpy as np
import os
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import mess, werk, falten
from falten import falte
STUFE = 1
rng = np.random.default_rng(7)
out = []
def emit(s): out.append(s)
def fac(V, F): return werk.fmt(V, F)
def f4(x): return ("%.4f" % float(x)).rstrip('0').rstrip('.') if abs(float(x)) > 5e-5 else "0"
def pl(pts): return "[" + ",".join("(" + ",".join(f4(c) for c in p) + ")" for p in pts) + "]"
def smoothstep(a, b, x):
    t = np.clip((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t)

# ---------- Gelenke (Sculta, links) ----------
SCH = np.array([0.181, -0.016, 1.449]); ELL = np.array([0.338, -0.014, 1.26]); HG = np.array([0.466, -0.19, 1.147])
HUE = np.array([0.119, -0.013, 0.935]); KNIE = np.array([0.171, -0.035, 0.483]); KNOE = np.array([0.237, 0.001, 0.078])
# Schnittebenen des Körpers (Mitte, Normale zeigt zum Kind-Teil)
EB = {
 'schulter': (np.array([0.1734, -0.0069, 1.4318]), np.array([0.997, 0, 0.08])),
 'ellbogen': (np.array([0.3356, -0.0252, 1.2642]), np.array([0.633, -0.387, -0.67])),
 'handgelenk': (np.array([0.4656, -0.1927, 1.1419]), np.array([0.522, -0.718, -0.461])),
 'huefte': (np.array([0.0909, -0.0181, 0.8946]), np.array([0.728, 0, -0.686])),
 'knie': (np.array([0.1651, -0.0285, 0.4823]), np.array([0.138, 0.02, -0.99])),
 'knoechel': (np.array([0.2377, -0.0072, 0.0921]), np.array([0.1, 0, -0.995])),
}
for k, (c, n) in EB.items(): EB[k] = (c, n / np.linalg.norm(n))
def bis(c, n, keep_child=True, ueber=0.0):
    """Sculta-bisect: behält n·p < off. Kind-Seite = +n. Kind ragt 'ueber' ins Elternteil."""
    if keep_child:
        nn = -n; off = float(-np.dot(n, c)) + ueber
    else:
        nn = n; off = float(np.dot(n, c))
    return "bisect(normal=(%.4f,%.4f,%.4f), offset=%.5f)" % (nn[0], nn[1], nn[2], off)

# ---------- Materialien ----------
MAT = {}
def mat(name, col, rough=0.85, metal=0.0):
    MAT[name] = 'mat("%s", color=(%.3f,%.3f,%.3f), roughness=%.2f, metallic=%.2f)' % (name, col[0], col[1], col[2], rough, metal)
    return MAT[name]

# ---------- Rumpf-Karte ----------
TR_RUMPF = mess.tris('rumpf', 'becken', 'hals')
YC = -0.025
A_RUMPF = mess.Achse([(0, YC, 0.0), (0, YC, 2.0)], up=(1, 0, 0))
def rumpf_karte(z0, z1, dz, nt, sig=2.5):
    zs = np.arange(z0, z1 + 1e-9, dz)
    R, fr, th = mess.schnitt_karte(TR_RUMPF, A_RUMPF, zs, nt)
    R = mess.fill(R); R = mess.schliessen(R, sig, sig, 4)
    return zs, R, fr, th

def glied_karte(teile, pts, s0, s1, ds, nt, up=(0, 0, 1), sig=2.0):
    A = mess.Achse(pts, up=up)
    ss = np.arange(s0, s1 + 1e-9, ds)
    R, fr, th = mess.schnitt_karte(mess.tris(*teile), A, ss, nt)
    R = mess.fill(R); R = mess.schliessen(R, sig, sig, 3)
    return A, ss, R, fr, th


import os
if os.environ.get('CHECK'):
    import selbst
    _fac_alt = fac
    def fac(V, F):
        h = selbst.check(V, F, maxrep=3)
        if h: sys.stderr.write("SELBSTSCHNITT bei %d: %s\n" % (len(out), [ (p.round(3).tolist(), int(a), int(b)) for p, a, b in h]))
        return _fac_alt(V, F)
