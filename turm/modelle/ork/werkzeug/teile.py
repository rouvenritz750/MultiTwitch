# Ork-Späher, nahtloser Körper (Agent KÖRPER; Werkzeug vom Menschen übernommen und angepasst):
# aus dem von Sculta vereinigten Rohnetz `koerper_roh` (alle Regionshäute + Ohren, Lidspalten ausgeschnitten) wird EIN
# Netz gemacht und erst danach in die Teile zerlegt.
#   1) Rohnetz verschweißen
#   2) dichteabhängige Reduktion (Kopf, Gesicht, Ohren, Hände, Zehen feiner), symmetrisch
#   3) Loop-Unterteilung (×4), Glättung der Verschneidungslinien (MLS, Taubin, Knickkanten)
#   4) Normalen am ganzen Netz
#   5) Zerlegen an den Gelenkebenen aus daten/teile.json (gemeinsame Schnittpunkte -> keine Naht), Kiefer aus dem Kopf
#      über eine Schnittfläche (Mundspalte vorn, hinter dem Kieferast, Kinn unten); Kappen innen (Mundinneres dunkel)
#   6) GLB schreiben: Körperteile + übrige Sculta-Teile (Augen, Krallen, Hauer, Schwerthand) unverändert
# Aufruf: teile.py roh.glb ziel.glb
import os, sys, json, struct
import numpy as np
from scipy.spatial import cKDTree
import pyfqmr
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import relief
smooth01 = relief.smooth01

WERKZEUG = os.path.dirname(os.path.abspath(__file__))
DATEN = os.path.join(WERKZEUG, 'daten')
ZIEL_DREIECKE = int(os.environ.get("KOERPER_BASIS", "11800"))   # vor der Unterteilung (danach ×4)

# ------------------------------------------------------------------ GLB lesen
def glb_lesen(pfad):
    b = open(pfad, 'rb').read()
    l0 = struct.unpack('<I', b[12:16])[0]; js = json.loads(b[20:20 + l0]); b0 = 20 + l0 + 8
    def acc(ai):
        a = js['accessors'][ai]; bv = js['bufferViews'][a['bufferView']]
        n = {'SCALAR': 1, 'VEC2': 2, 'VEC3': 3, 'VEC4': 4}[a['type']]
        dt = {5126: np.float32, 5125: np.uint32, 5123: np.uint16, 5121: np.uint8}[a['componentType']]
        arr = np.frombuffer(b, dt, a['count'] * n, b0 + bv.get('byteOffset', 0) + a.get('byteOffset', 0))
        return arr.reshape((-1, n)) if n > 1 else arr
    return js, acc

def s2g(P): return np.c_[P[:, 0], P[:, 2], -P[:, 1]]          # Sculta (Z oben) -> GLB (Y oben)
def g2s(P): return np.c_[P[:, 0], -P[:, 2], P[:, 1]]

# ------------------------------------------------------------------ Hilfen
def verschweissen(V, F, tol=1e-7):
    q = np.round(V / tol).astype(np.int64)
    u, idx, inv = np.unique(q, axis=0, return_index=True, return_inverse=True)
    F2 = inv.ravel()[F]
    ok = (F2[:, 0] != F2[:, 1]) & (F2[:, 1] != F2[:, 2]) & (F2[:, 0] != F2[:, 2])
    return V[idx], F2[ok]

def kanten(F):
    E = np.sort(np.vstack([F[:, [0, 1]], F[:, [1, 2]], F[:, [2, 0]]]), 1)
    Eu, inv, cnt = np.unique(E, axis=0, return_inverse=True, return_counts=True)
    return Eu, inv.ravel().reshape(3, -1).T, cnt

def flicken(V, F, runden=4):
    """kleine Netzfehler der angenäherten Sculta-Vereinigung beheben: Dreiecke um offene / mehrfach benutzte Kanten
    entfernen und die entstandenen Löcher mit Ohrenschnitt schließen"""
    for _ in range(runden):
        Eu, _, cnt = kanten(F)
        schlecht = np.unique(Eu[cnt != 2].ravel())
        if len(schlecht) == 0: return V, F
        m = np.isin(F, schlecht).any(1)
        F = F[~m]
        for (P, NN, T, lp) in kappen(V, F, None, mit_index=True):
            F = np.vstack([F, np.asarray(lp)[T]])
    return V, F

def normalen(V, F):
    fn = np.cross(V[F[:, 1]] - V[F[:, 0]], V[F[:, 2]] - V[F[:, 0]])
    N = np.zeros_like(V)
    for k in range(3): np.add.at(N, F[:, k], fn)
    return N / (np.linalg.norm(N, axis=1)[:, None] + 1e-20)

# ------------------------------------------------------------------ 2) dichteabhängige Reduktion
# (Mittelpunkt Sculta, Radius, Vergrößerung) – der Reihe nach angewandt; M < 3,2 hält die Verzerrung umkehrbar
LUPEN = [((0.0, -0.200, 1.650), 0.140, 1.45),      # ganzer Kopf
         ((0.0, -0.290, 1.615), 0.065, 1.90),      # Gesicht (Augen, Nase, Mund)
         ((0.0, -0.325, 1.600), 0.030, 1.60),      # Mund/Nase noch feiner
         ((0.095, -0.145, 1.668), 0.050, 2.60), ((-0.095, -0.145, 1.668), 0.050, 2.60),   # Ohren (Risse am Rand)
         ((0.037, -0.300, 1.650), 0.016, 1.60), ((-0.037, -0.300, 1.650), 0.016, 1.60),   # Lidränder
         ((0.655, -0.470, 0.880), 0.110, 1.40), ((-0.655, -0.470, 0.880), 0.110, 1.40),   # Hände
         ((0.262, -0.200, 0.020), 0.060, 1.35), ((-0.262, -0.200, 0.020), 0.060, 1.35)]   # Zehen
def lupe_vor(P, c, R, M):
    d = P - c; r = np.linalg.norm(d, axis=1)
    g = 1 + (M - 1) * np.exp(-(r / R) ** 2)
    return c + d * g[:, None]
def lupe_rueck(Q, c, R, M):
    d = Q - c; rq = np.linalg.norm(d, axis=1)
    lo = np.zeros_like(rq); hi = rq.copy()                    # r*g(r) ist monoton, r <= rq
    for _ in range(60):
        mid = (lo + hi) / 2
        f = mid * (1 + (M - 1) * np.exp(-(mid / R) ** 2))
        lo = np.where(f < rq, mid, lo); hi = np.where(f < rq, hi, mid)
    r = (lo + hi) / 2
    return c + d * (r / np.maximum(rq, 1e-15))[:, None]
def reduzieren(V, F, ziel):
    """symmetrisch: nur die linke Hälfte (x >= 0) wird reduziert, die rechte ist ihr Spiegelbild"""
    netz = Netz(V, np.zeros_like(V))
    links, _ = schneiden(netz, F, lambda P: -P[:, 0], ('X0',))
    VV, _ = netz.P()
    ids = np.unique(links); loc = -np.ones(len(VV), np.int64); loc[ids] = np.arange(len(ids))
    Vh = VV[ids].copy(); Fh = loc[links]
    Vh[np.abs(Vh[:, 0]) < 1e-9, 0] = 0.0
    Vh, Fh = _red(Vh, Fh, ziel // 2)
    Eu, _, cnt = kanten(Fh)
    rv = np.unique(Eu[cnt == 1].ravel()); Vh[rv, 0] = 0.0          # Randpunkte exakt auf die Mitte
    Vm = Vh * np.array([-1.0, 1.0, 1.0]); Fm = Fh[:, ::-1] + len(Vh)
    V2, F2 = verschweissen(np.vstack([Vh, Vm]), np.vstack([Fh, Fm]), 1e-9)
    return doppelte_weg(V2, F2)
def doppelte_weg(V, F):
    """doppelte Dreiecke der QEM-Reduktion (Kanten mit 4 Flächen): gegenläufige Paare ganz entfernen, gleichläufige einfach"""
    s_ = np.sort(F, 1)
    u, inv, c = np.unique(s_, axis=0, return_inverse=True, return_counts=True); inv = inv.ravel()
    weg = np.zeros(len(F), bool)
    for g in np.where(c > 1)[0]:
        ii = np.where(inv == g)[0]
        ref = F[ii[0]]
        gleich = [i for i in ii if np.any([np.array_equal(np.roll(F[i], r), ref) for r in range(3)])]
        gegen = [i for i in ii if i not in gleich]
        n = min(len(gleich), len(gegen))
        for i in gleich[:n] + gegen[:n]: weg[i] = True
        rest = [i for i in gleich[n:] + gegen[n:]]
        for i in rest[1:]: weg[i] = True
    return V, F[~weg]
def _red(V, F, ziel):
    cs = []; W = V.copy()
    for (c, R, M) in LUPEN:
        c = np.array(c, float)
        for (c0, R0, M0) in cs: c = lupe_vor(c[None], c0, R0, M0)[0]     # Mittelpunkt in den verzerrten Raum
        W = lupe_vor(W, c, R, M); cs.append((c, R, M))
    s = pyfqmr.Simplify(); s.setMesh(W, F)
    s.simplify_mesh(target_count=ziel, aggressiveness=5, preserve_border=True, verbose=False)
    W2, F2, _ = s.getMesh()
    for (c, R, M) in reversed(cs): W2 = lupe_rueck(W2, c, R, M)
    return verschweissen(np.asarray(W2, float), np.asarray(F2, np.int64))

# ------------------------------------------------------------------ 3) Loop-Unterteilung + Taubin
def loop(V, F):
    Eu, fe, cnt = kanten(F)
    nV = len(V); nE = len(Eu)
    # gegenüberliegende Ecken je Kante
    opp = np.full((nE, 2), -1)
    fill = np.zeros(nE, int)
    for k, (a, b) in enumerate([(0, 1), (1, 2), (2, 0)]):
        c = F[:, (b + 1) % 3]; e = fe[:, k]
        for fi in range(len(F)):
            ei = e[fi]
            if fill[ei] < 2: opp[ei, fill[ei]] = c[fi]
            fill[ei] += 1
    inner = (cnt == 2)
    EP = (V[Eu[:, 0]] + V[Eu[:, 1]]) * 0.5
    EP[inner] = 0.375 * (V[Eu[inner, 0]] + V[Eu[inner, 1]]) + 0.125 * (V[opp[inner, 0]] + V[opp[inner, 1]])
    # alte Ecken
    rand = np.zeros(nV, bool); rand[Eu[~inner].ravel()] = True
    S = np.zeros_like(V); np.add.at(S, Eu[:, 0], V[Eu[:, 1]]); np.add.at(S, Eu[:, 1], V[Eu[:, 0]])
    n = np.bincount(Eu.ravel(), minlength=nV).astype(float)
    beta = np.where(n > 3, 3.0 / (8.0 * np.maximum(n, 1)), 3.0 / 16.0)
    VP = (1 - n * beta)[:, None] * V + beta[:, None] * S
    VP[rand] = V[rand]
    V2 = np.vstack([VP, EP])
    e0, e1, e2 = fe[:, 0] + nV, fe[:, 1] + nV, fe[:, 2] + nV
    F2 = np.vstack([np.c_[F[:, 0], e0, e2], np.c_[F[:, 1], e1, e0], np.c_[F[:, 2], e2, e1], np.c_[e0, e1, e2]])
    return V2, F2

def taubin(V, F, w, schritte=6, lam=0.5, mu=-0.53):
    Eu, _, cnt = kanten(F)
    fest = np.zeros(len(V), bool); fest[Eu[cnt != 2].ravel()] = True
    m = (w > 0) & ~fest
    deg = np.bincount(Eu.ravel(), minlength=len(V)).astype(float)
    for _ in range(schritte):
        for l in (lam, mu):
            S = np.zeros_like(V); np.add.at(S, Eu[:, 0], V[Eu[:, 1]]); np.add.at(S, Eu[:, 1], V[Eu[:, 0]])
            L = S / np.maximum(deg, 1)[:, None] - V
            V[m] += (l * w[m])[:, None] * L[m]
    return V

def zonen_gewicht(V, zonen):
    w = np.zeros(len(V))
    for (c, r, st) in zonen:
        d = np.linalg.norm(V - np.array(c), axis=1)
        w = np.maximum(w, st * np.clip(1 - (d / r) ** 2, 0, 1))
    return w

def ohr_maske(P):
    x, y, z = np.abs(P[:, 0]), P[:, 1], P[:, 2]
    return (np.abs(x - 0.085) < 0.040) & (np.abs(y + 0.140) < 0.065) & (np.abs(z - 1.670) < 0.060)

def haende_fuesse(P):
    return (np.abs(P[:, 0]) > 0.50) | (P[:, 2] < 0.13)

def gesicht_maske(P):
    """Gesicht mit gewollt scharfen Formen: Lidspalten, Nase, Mund, Brauenwulst"""
    return (P[:, 2] > 1.560) & (P[:, 2] < 1.700) & (P[:, 1] < -0.255) & (np.abs(P[:, 0]) < 0.075)

def geschuetzt_maske(P):
    """Bereiche, deren Knicke gewollt sind: Gesicht, Ohren, Hände, Füße, Nabel"""
    return (gesicht_maske(P) | ohr_maske(P) | haende_fuesse(P) | (P[:, 2] > 1.72) |
            ((np.abs(P[:, 0]) < 0.02) & (np.abs(P[:, 2] - 1.025) < 0.02) & (P[:, 1] < -0.08)))

def naht_glaetten(V, F, radius=0.016, schritte=24):
    """Verschneidungslinien der Regionshäute (Sculta-Vereinigung) erkennt man an sehr kurzen Kanten (< 0,6 mm):
    dort entlang breit glätten, damit keine Rille/Linie bleibt"""
    Eu, _, _ = kanten(F)
    L = np.linalg.norm(V[Eu[:, 0]] - V[Eu[:, 1]], axis=1)
    kn = np.unique(Eu[L < 0.0006].ravel())
    kn = kn[~geschuetzt_maske(V[kn])]
    d, _ = cKDTree(V[kn]).query(V, distance_upper_bound=radius)
    w = np.where(np.isfinite(d), np.clip(1 - (d / radius) ** 2, 0, 1), 0.0)
    w[geschuetzt_maske(V)] *= 0.0
    print('teile: Nahtglättung an %d Punkten kurzer Kanten' % len(kn))
    return taubin(V, F, w, schritte=schritte)

def mls_glaetten(V, F, radius=0.016, fit=0.009, runden=3):
    """Verschneidungslinien (kurze Kanten < 0,6 mm) mit einer lokalen Flächenanpassung glätten: um jeden Punkt der
    Nahtzone eine quadratische Höhenfläche (flächengewichtet, Gauß) anpassen und den Punkt entlang seiner Normale
    darauf schieben. Unabhängig von der Dreiecksgröße (Splitterdreiecke an der Naht), erhält die Krümmung."""
    Eu, _, _ = kanten(F)
    L = np.linalg.norm(V[Eu[:, 0]] - V[Eu[:, 1]], axis=1)
    kn = np.unique(Eu[L < 0.0006].ravel())
    kn = kn[~geschuetzt_maske(V[kn])]
    if len(kn) == 0: return V
    d, _ = cKDTree(V[kn]).query(V, distance_upper_bound=radius)
    w = np.where(np.isfinite(d), np.clip(1 - (d / radius) ** 2, 0, 1), 0.0)
    if os.environ.get('KOERPER_MLS_GLOBAL', '1') == '1':
        w = np.maximum(w, 0.7)            # überall leicht (kleine Rillen auch ohne kurze Kanten), an Nähten voll
    g = geschuetzt_maske(V)
    # weicher Übergang an den Rändern der geschützten Bereiche
    if g.any():
        dg, _ = cKDTree(V[g]).query(V, distance_upper_bound=0.02)
        w *= np.where(np.isfinite(dg), np.clip(dg / 0.02, 0, 1), 1.0)
    zone = np.where(w > 0)[0]
    print('teile: MLS-Nahtglättung %d Nahtpunkte, %d Zonenpunkte' % (len(kn), len(zone)))
    for _ in range(runden):
        N = normalen(V, F)
        A = np.linalg.norm(np.cross(V[F[:, 1]] - V[F[:, 0]], V[F[:, 2]] - V[F[:, 0]]), axis=1) / 6
        Av = np.zeros(len(V)); np.add.at(Av, F.ravel(), np.repeat(A, 3))
        baum = cKDTree(V)
        nb = baum.query_ball_point(V[zone], fit)
        Vn = V.copy()
        for k, i in enumerate(zone):
            j = np.asarray(nb[k])
            if len(j) < 8: continue
            n = N[i]
            j = j[(N[j] @ n) > 0.5]                 # nur dieselbe Flächenseite
            if len(j) < 8: continue
            t1 = np.cross(n, [1.0, 0, 0]) if abs(n[0]) < 0.9 else np.cross(n, [0, 1.0, 0]); t1 /= np.linalg.norm(t1)
            t2 = np.cross(n, t1)
            q = V[j] - V[i]; u = q @ t1; v = q @ t2; h = q @ n
            g = Av[j] * np.exp(-(u * u + v * v) / (0.5 * fit) ** 2)
            M = np.stack([np.ones_like(u), u, v, u * u, u * v, v * v], 1) * np.sqrt(g)[:, None]
            c, *_ = np.linalg.lstsq(M, h * np.sqrt(g), rcond=None)
            Vn[i] = V[i] + w[i] * c[0] * n
        V = Vn
    return V

def normalen_raeumlich(V, F, N, radius=0.004, nur=None):
    """Schattierungsnormalen räumlich mitteln (flächengewichtete Dreiecksnormalen im Umkreis): Splitterdreiecke an
    Verschneidungslinien geben sonst unruhige Normalen und damit sichtbare Linien. Geschützte Bereiche bleiben scharf."""
    fn = np.cross(V[F[:, 1]] - V[F[:, 0]], V[F[:, 2]] - V[F[:, 0]])      # Länge = 2·Fläche
    fc = V[F].mean(1)
    g = geschuetzt_maske(V)
    dg, _ = cKDTree(V[g]).query(V, distance_upper_bound=0.02) if g.any() else (np.full(len(V), np.inf), None)
    w = np.where(np.isfinite(dg), np.clip(dg / 0.02, 0, 1), 1.0); w[g] = 0
    if nur is not None: w = np.asarray(nur, float)
    idx = np.where(w > 0)[0]
    baum = cKDTree(fc)
    nb = baum.query_ball_point(V[idx], radius)
    Nn = N.copy()
    for k, i in enumerate(idx):
        j = np.asarray(nb[k])
        if len(j) == 0: continue
        f = fn[j]; f = f[(f @ N[i]) > 0]
        if len(f) == 0: continue
        m = f.sum(0); m /= np.linalg.norm(m) + 1e-20
        v = (1 - w[i]) * N[i] + w[i] * m
        Nn[i] = v / (np.linalg.norm(v) + 1e-20)
    print('teile: Normalen räumlich gemittelt an %d Punkten (r=%.1f mm)' % (len(idx), radius * 1000))
    return Nn

def ebenen_einrasten(V, N, F, TEILE):
    """Punkte nahe einer Schnittebene entlang der Fläche auf die Ebene schieben: der Schnitt läuft dann durch
    vorhandene Punkte bzw. weit genug von ihnen weg -> keine Splitterdreiecke an der Schnittlinie"""
    Eu, _, _ = kanten(F)
    L = np.linalg.norm(V[Eu[:, 0]] - V[Eu[:, 1]], axis=1)
    le = np.zeros(len(V)); ne = np.zeros(len(V))
    np.add.at(le, Eu.ravel(), np.repeat(L, 2)); np.add.at(ne, Eu.ravel(), 1)
    le /= np.maximum(ne, 1)
    ebenen = {}
    for t in TEILE:
        for (n, o) in t['planes']:
            n = np.array(n, float); o = float(o); sg = np.sign(n[np.argmax(np.abs(n))])
            ebenen[tuple(np.round(n * sg, 4)) + (round(o * sg, 4),)] = (n, o)
    V0 = V.copy(); V = V.copy(); anz = 0
    for (n, o) in ebenen.values():
        if abs(abs(n[0]) - 1) < 1e-6 and abs(o) < 1e-6: continue     # Symmetrieebene x=0 ist nur Begrenzung
        f = V @ n - o
        kreuz = np.zeros(len(V), bool)                               # nur Punkte an Kanten, die die Ebene kreuzen
        kr = (f[Eu[:, 0]] * f[Eu[:, 1]]) < 0
        kreuz[Eu[kr].ravel()] = True
        m = (np.abs(f) < 0.4 * le) & kreuz
        if not m.any(): continue
        if os.environ.get('KOERPER_EINRAST_KANTE', '1') == '1':
            # genau auf den Schnittpunkt einer kreuzenden Kante schieben: der Punkt bleibt auf der Fläche
            Ek = Eu[kr]; f0 = f[Ek[:, 0]]; f1 = f[Ek[:, 1]]
            P = V[Ek[:, 0]] + (f0 / (f0 - f1))[:, None] * (V[Ek[:, 1]] - V[Ek[:, 0]])
            best = np.full(len(V), np.inf); ziel = np.zeros_like(V)
            for a in (0, 1):
                vi = Ek[:, a]; d = np.linalg.norm(P - V[vi], axis=1)
                o_ = np.argsort(-d)                       # kleinste Verschiebung gewinnt (zuletzt geschrieben)
                vi = vi[o_]; d = d[o_]; Pq = P[o_]
                kl = d < best[vi]
                best[vi[kl]] = np.minimum(best[vi[kl]], d[kl]); ziel[vi[kl]] = Pq[kl]
                # Nachkorrektur: bei mehrfachen Einträgen gilt der letzte = kleinste
            idx = np.where(m & np.isfinite(best))[0]
            V[idx] = ziel[idx]; anz += len(idx)
            continue
        tt = n[None] - (N[m] @ n)[:, None] * N[m]
        tn = tt @ n
        ok = tn > 0.3
        idx = np.where(m)[0][ok]
        V[idx] += -(f[idx] / tn[ok])[:, None] * tt[ok]; anz += len(idx)
    # Verschiebungen zurücknehmen, die ein Dreieck umklappen oder stark kippen würden (z. B. in der Drosselgrube)
    fn0 = np.cross(V0[F[:, 1]] - V0[F[:, 0]], V0[F[:, 2]] - V0[F[:, 0]])
    zur = 0
    for _ in range(5):
        fn1 = np.cross(V[F[:, 1]] - V[F[:, 0]], V[F[:, 2]] - V[F[:, 0]])
        c = np.einsum('ij,ij->i', fn0, fn1) / (np.linalg.norm(fn0, axis=1) * np.linalg.norm(fn1, axis=1) + 1e-30)
        bad = c < float(os.environ.get('KOERPER_EINRAST_COS', '0.97'))
        if not bad.any(): break
        vi = np.unique(F[bad].ravel()); vi = vi[np.any(V[vi] != V0[vi], axis=1)]
        if len(vi) == 0: break
        V[vi] = V0[vi]; zur += len(vi)
    print('teile: %d Punkte auf Schnittebenen eingerastet (%d zurückgenommen)' % (anz, zur))
    return V

def falten_reparieren(V, F, grad=55.0, radius=0.006, runden=4):
    """umgeklappte/gefaltete Dreiecke (Kantenwinkel > 55°) außerhalb der gewollt scharfen Bereiche finden und dort
    rein glätten (Laplace), bis die Falte weg ist (Ellbogen innen, Drosselgrube)"""
    ges = 0
    for r in range(runden):
        fn = np.cross(V[F[:, 1]] - V[F[:, 0]], V[F[:, 2]] - V[F[:, 0]]); fn /= np.linalg.norm(fn, axis=1)[:, None] + 1e-20
        Eu, fe, cnt = kanten(F)
        ef = np.full((len(Eu), 2), -1)
        for kk in range(3):
            e = fe[:, kk]; first = ef[e, 0] < 0
            ef[e[first], 0] = np.where(first)[0]; ef[e[~first], 1] = np.where(~first)[0]
        ok = ef[:, 1] >= 0
        d = np.einsum('ij,ij->i', fn[ef[ok, 0]], fn[ef[ok, 1]])
        kn = np.unique(Eu[ok][d < np.cos(np.radians(grad))].ravel())
        P = V[kn]
        x, y, z = P[:, 0], P[:, 1], P[:, 2]
        scharf = haende_fuesse(P) | ohr_maske(P) | gesicht_maske(P)
        kn = kn[~scharf]
        if len(kn) == 0: break
        ges += len(kn)
        dd, _ = cKDTree(V[kn]).query(V, distance_upper_bound=radius)
        w = np.where(np.isfinite(dd), np.clip(1 - (dd / radius) ** 2, 0, 1), 0.0)
        V = taubin(V, F, w, schritte=6, lam=0.6, mu=0.0)            # reines Laplace (mu=0)
    print('teile: Faltenreparatur %d Punkte' % ges)
    return V

def mls_projektion(V, F, w, fit, runden=1):
    """Punkte mit Gewicht w>0 auf eine lokal angepasste quadratische Höhenfläche (Radius fit) schieben"""
    zone = np.where(w > 0)[0]
    for _ in range(runden):
        N = normalen(V, F)
        A = np.linalg.norm(np.cross(V[F[:, 1]] - V[F[:, 0]], V[F[:, 2]] - V[F[:, 0]]), axis=1) / 6
        Av = np.zeros(len(V)); np.add.at(Av, F.ravel(), np.repeat(A, 3))
        nb = cKDTree(V).query_ball_point(V[zone], fit)
        Vn = V.copy()
        for k, i in enumerate(zone):
            j = np.asarray(nb[k]); n = N[i]
            if len(j) < 8: continue
            j = j[(N[j] @ n) > 0.5]
            if len(j) < 8: continue
            t1 = np.cross(n, [1.0, 0, 0]) if abs(n[0]) < 0.9 else np.cross(n, [0, 1.0, 0]); t1 /= np.linalg.norm(t1)
            t2 = np.cross(n, t1)
            q = V[j] - V[i]; u = q @ t1; v = q @ t2; h = q @ n
            g = Av[j] * np.exp(-(u * u + v * v) / (0.5 * fit) ** 2)
            M = np.stack([np.ones_like(u), u, v, u * u, u * v, v * v], 1) * np.sqrt(g)[:, None]
            c, *_ = np.linalg.lstsq(M, h * np.sqrt(g), rcond=None)
            Vn[i] = V[i] + w[i] * c[0] * n
        V = Vn
    return V

MLS_STELLEN = []
LAPLACE_STELLEN = []

def stellen_glaetten(V, F):
    for (c, r, n) in LAPLACE_STELLEN:
        for sx in ((1, -1) if abs(c[0]) > 1e-6 else (1,)):
            cc = np.array([c[0] * sx, c[1], c[2]])
            w = np.clip(1 - (np.linalg.norm(V - cc, axis=1) / r) ** 2, 0, 1)
            V = taubin(V, F, w, schritte=n, lam=0.5, mu=0.0)
    for (c, r, fit) in MLS_STELLEN:
        for sx in ((1, -1) if abs(c[0]) > 1e-6 else (1,)):
            cc = np.array([c[0] * sx, c[1], c[2]])
            d = np.linalg.norm(V - cc, axis=1)
            w = np.clip(1 - (d / r) ** 2, 0, 1)
            V = mls_projektion(V, F, w, fit, runden=3)
    print('teile: %d Einzelstellen geglättet' % len(MLS_STELLEN))
    return V

def box_neuvernetzen(V, F, lo, hi, ziel, name):
    """Bereich (Quader lo..hi) isotrop neu vernetzen: z. B. Mittellinie Unterbauch, wo von der Hälftenreduktion ein
    Streifen kleiner Dreiecke zwischen großen liegt (sichtbare senkrechte Linie)"""
    try:
        import pymeshlab as ml
    except ImportError:
        return V, F
    lo = np.array(lo); hi = np.array(hi)
    zv = ((V >= lo) & (V <= hi)).all(1)
    sel = zv[F].all(1).astype(float)
    ms = ml.MeshSet(); ms.add_mesh(ml.Mesh(vertex_matrix=V, face_matrix=F.astype(np.int32), f_scalar_array=sel))
    ms.compute_selection_by_condition_per_face(condselect='fq > 0.5')
    ms.meshing_isotropic_explicit_remeshing(iterations=10, adaptive=False, selectedonly=True,
                                            targetlen=ml.PureValue(ziel), featuredeg=60, checksurfdist=True,
                                            maxsurfdist=ml.PureValue(0.0005), splitflag=True, collapseflag=True,
                                            swapflag=True, smoothflag=True, reprojectflag=True)
    m = ms.current_mesh(); n0 = len(F)
    V = m.vertex_matrix().astype(float); F = m.face_matrix().astype(np.int64)
    print('teile: %s neu vernetzt %d -> %d Dreiecke' % (name, n0, len(F)))
    return V, F


def umklapper_weg(V, F, grad=100.0, runden=40):
    """Letzter Durchgang: umgeklappte Dreiecke (Kantenwinkel > grad, z. B. Halsgrube, Mundwinkel) lokal
    entspannen, bis keine mehr da sind; Hände/Füße (Fingerspalten) ausgenommen"""
    V = V.copy()
    E = np.sort(np.r_[F[:, [0, 1]], F[:, [1, 2]], F[:, [2, 0]]], 1); fi = np.tile(np.arange(len(F)), 3)
    o = np.lexsort(E.T[::-1]); E = E[o]; fi = fi[o]; same = (E[1:] == E[:-1]).all(1)
    a = fi[:-1][same]; b = fi[1:][same]
    nb = np.r_[F[:, [0, 1]], F[:, [1, 2]], F[:, [2, 0]], F[:, [1, 0]], F[:, [2, 1]], F[:, [0, 2]]]
    deg = np.bincount(nb[:, 0], minlength=len(V)).astype(float)
    frei = ~haende_fuesse(V)
    for r in range(runden):
        fn = np.cross(V[F[:, 1]] - V[F[:, 0]], V[F[:, 2]] - V[F[:, 0]]); fn /= np.linalg.norm(fn, axis=1)[:, None] + 1e-30
        ang = np.degrees(np.arccos(np.clip((fn[a] * fn[b]).sum(1), -1, 1)))
        m = ang > grad
        idx = np.unique(np.r_[F[a[m]].ravel(), F[b[m]].ravel()]); idx = idx[frei[idx]]
        if r == 0: print('teile: Umklapper %d Kanten' % m.sum())
        if len(idx) == 0: break
        # Nachbarn mitnehmen (1-Ring), sonst wandert der Knick nur
        w = np.zeros(len(V), bool); w[idx] = True
        w2 = w.copy(); np.logical_or.at(w2, nb[:, 1], w[nb[:, 0]]); w2 &= frei
        avg = np.zeros_like(V); np.add.at(avg, nb[:, 0], V[nb[:, 1]]); avg /= deg[:, None]
        V[w2] += 0.5 * (avg[w2] - V[w2])
    print('teile: Umklapper danach %d (nach %d Runden)' % (m.sum(), r))
    if m.sum():
        C = np.round((V[F[a[m]]].mean(1) + V[F[b[m]]].mean(1)) / 2 / 0.01) * 0.01
        u_, c_ = np.unique(C, axis=0, return_counts=True)
        print('teile:   Umklapper-Stellen (1 cm):', '; '.join('%s×%d' % (tuple(np.round(x, 2)), k) for x, k in zip(u_, c_)))
    return V


def knick_glaetten(V, F, grad, radius, runden, wo):
    """Knickkanten der Vereinigung (wo zwei Regionshäute sich schneiden) finden und dort glätten;
    Gesicht, Ohren, Hände und Füße sind ausgenommen (dort sind Knicke gewollt)"""
    for runde in range(runden):
        fn = np.cross(V[F[:, 1]] - V[F[:, 0]], V[F[:, 2]] - V[F[:, 0]]); fn /= np.linalg.norm(fn, axis=1)[:, None] + 1e-20
        Eu, fe, cnt = kanten(F)
        ef = np.full((len(Eu), 2), -1)
        for kk in range(3):
            e = fe[:, kk]; first = ef[e, 0] < 0
            ef[e[first], 0] = np.where(first)[0]
            ef[e[~first], 1] = np.where(~first)[0]
        ok = (ef[:, 1] >= 0)
        dot = np.einsum('ij,ij->i', fn[ef[ok, 0]], fn[ef[ok, 1]])
        kn = Eu[ok][dot < np.cos(np.radians(grad))].ravel()
        P = V[kn]
        geschuetzt = geschuetzt_maske(P)
        kn = np.unique(kn[~geschuetzt])
        if len(kn) == 0: break
        d, _ = cKDTree(V[kn]).query(V, distance_upper_bound=radius)
        wk = np.where(np.isfinite(d), 0.9 * np.clip(1 - (d / radius) ** 2, 0, 1), 0.0)
        V = taubin(V, F, wk, schritte=8)
        print('teile: Knickglättung (%s) Runde %d: %d Knickpunkte' % (wo, runde + 1, len(kn)))
    return V

# ------------------------------------------------------------------ 5) Zerlegen mit gemeinsamen Schnittpunkten
class Netz:
    def __init__(s, V, N):
        s.V = [V]; s.N = [N]; s.n = len(V); s.reg = {}
    def P(s):
        if len(s.V) > 1: s.V = [np.vstack(s.V)]; s.N = [np.vstack(s.N)]
        return s.V[0], s.N[0]
    def neu(s, key, p, nn):
        if key in s.reg: return s.reg[key]
        s.V.append(p[None]); s.N.append(nn[None]); s.reg[key] = s.n; s.n += 1
        return s.n - 1

def schneiden(netz, F, feld, fkey):
    """F (Dreiecke mit globalen Punktnummern) am Feld f=0 teilen. feld(P) -> Werte. Liefert (innen f<0, aussen f>0).
    Schnittpunkte sind global registriert (fkey + Kante), Nachbarteile erhalten exakt dieselben Punkte."""
    V, N = netz.P()
    ids = np.unique(F)
    f = np.zeros(netz.n); f[ids] = feld(V[ids])
    f[ids] = np.where(np.abs(f[ids]) < 1e-12, 1e-12, f[ids])
    inn = f[F] < 0
    k = inn.sum(1)
    innen = [F[k == 3]]; aussen = [F[k == 0]]
    def pkt(a, b):
        lo, hi = (a, b) if a < b else (b, a)
        key = (fkey, lo, hi)
        if key in netz.reg: return netz.reg[key]
        Vv, Nn = netz.V[0], netz.N[0]
        fa, fb = f[lo], f[hi]; t = fa / (fa - fb)
        L = np.linalg.norm(Vv[hi] - Vv[lo])
        if t * L < 5e-5: netz.reg[key] = lo; return lo          # Schnitt fällt (fast) auf eine Ecke: Ecke selbst nehmen
        if (1 - t) * L < 5e-5: netz.reg[key] = hi; return hi    # (sonst entartete Splitter-Dreiecke)
        p = Vv[lo] + t * (Vv[hi] - Vv[lo]); nn = Nn[lo] + t * (Nn[hi] - Nn[lo]); nn = nn / (np.linalg.norm(nn) + 1e-20)
        return netz.neu(key, p, nn)
    gemischt = F[(k == 1) | (k == 2)]
    ti = []; ta = []
    for tri in gemischt:
        fi = f[tri] < 0
        # so drehen, dass die "einzelne" Ecke vorn steht
        if fi.sum() == 1: j = int(np.where(fi)[0][0]); einzeln_innen = True
        else: j = int(np.where(~fi)[0][0]); einzeln_innen = False
        a, b, c = tri[j], tri[(j + 1) % 3], tri[(j + 2) % 3]
        pab = pkt(a, b); pac = pkt(a, c)
        t1 = [a, pab, pac]; q1 = [pab, b, c]; q2 = [pab, c, pac]
        if einzeln_innen: ti.append(t1); ta += [q1, q2]
        else: ta.append(t1); ti += [q1, q2]
    def ok(T_):
        T_ = np.array(T_, np.int64); return T_[(T_[:, 0] != T_[:, 1]) & (T_[:, 1] != T_[:, 2]) & (T_[:, 0] != T_[:, 2])]
    if ti: innen.append(ok(ti))
    if ta: aussen.append(ok(ta))
    netz.P()
    return np.vstack(innen), np.vstack(aussen)

def teile_laden():
    """teile.json; Ebenen auf 4 Stellen gerundet, damit gespiegelte _r-Teile exakt dieselbe Ebene wie ihr Nachbar haben
    (sonst z. B. Becken/Oberschenkel rechts 0,1 mm versetzt -> keine gemeinsamen Randpunkte -> Linie)"""
    T_ = json.load(open(os.path.join(DATEN, 'teile.json')))
    for t in T_:
        t['planes'] = [[[round(float(v), 4) + 0.0 for v in n], round(float(o), 4)] for n, o in t['planes']]
    # 2c: der Hals reichte über der Rumpf-Hals-Ebene seitlich bis über die Schultern und lag dort doppelt mit den
    # Oberarmen (gleiche Dreiecke in zwei Teilen). Er bekommt die Seitenebenen des Rumpfs (Grenze zu den Oberarmen).
    tn = {t['name']: t for t in T_}
    if 'hals' in tn and 'rumpf' in tn:
        for pl in tn['rumpf']['planes']:
            if abs(pl[0][0]) > 0.9 and pl not in tn['hals']['planes']: tn['hals']['planes'].append(pl)
    return T_

def ebene_feld(n, o):
    n = np.array(n, float)
    # kanonische Form, damit beide Seiten denselben Schlüssel und dieselben Werte haben
    sg = 1.0
    for x in n:
        if abs(x) > 1e-12: sg = 1.0 if x > 0 else -1.0; break
    nk = n * sg; ok = o * sg
    key = ('E',) + tuple(np.round(np.r_[nk, ok], 6))
    return (lambda P: (P @ nk - ok) * sg), key

def ohrenschnitt(P2):
    """Ohrenschneiden eines einfachen Polygons (2D, Reihenfolge = Umlaufsinn); liefert Indexdreiecke"""
    idx = list(range(len(P2))); tris = []
    area = 0.5 * np.sum(P2[:, 0] * np.roll(P2[:, 1], -1) - np.roll(P2[:, 0], -1) * P2[:, 1])
    sg = 1.0 if area >= 0 else -1.0
    def cr(o, a, b): return (a[..., 0] - o[..., 0]) * (b[..., 1] - o[..., 1]) - (a[..., 1] - o[..., 1]) * (b[..., 0] - o[..., 0])
    i = 0; fehl = 0
    while len(idx) > 3:
        m = len(idx); i %= m
        ia, ib, ic = idx[(i - 1) % m], idx[i], idx[(i + 1) % m]
        a, b, c = P2[ia], P2[ib], P2[ic]
        ok = sg * cr(a, b, c) > 1e-14
        if ok:
            rest = np.array([j for j in idx if j not in (ia, ib, ic)])
            if len(rest):
                Q = P2[rest]
                inn = (sg * cr(a, b, Q) >= 0) & (sg * cr(b, c, Q) >= 0) & (sg * cr(c, a, Q) >= 0)
                ok = not inn.any()
        if ok:
            tris.append((ia, ib, ic)); idx.pop(i); fehl = 0
        else:
            i += 1; fehl += 1
            if fehl > len(idx):            # kein Ohr mehr gefunden (Selbstüberschneidung): Rest als Fächer
                for k in range(1, len(idx) - 1): tris.append((idx[0], idx[k], idx[k + 1]))
                return tris
    tris.append(tuple(idx))
    return tris

KAPPE_TIEF = 0.0003
KAPPE_EIN = 0.0012

def kappen(V, F, NG=None, mit_index=False):
    """offene Ränder von F schließen; liefert (Kappen-Punkte, Kappen-Normalen, Kappen-Dreiecke lokal)"""
    E = np.vstack([F[:, [0, 1]], F[:, [1, 2]], F[:, [2, 0]]])
    key = np.sort(E, 1)
    u, inv, cnt = np.unique(key, axis=0, return_inverse=True, return_counts=True)
    rand = E[cnt[inv.ravel()] == 1]                # gerichtete Randkanten (a->b im Flächen-Umlauf)
    if len(rand) == 0: return []
    nxt = {}
    for a, b in rand: nxt[a] = b
    loops = []; seen = set()
    for a in list(nxt):
        if a in seen: continue
        lp = [a]; seen.add(a); c = nxt[a]; g = 0
        while c != a and c in nxt and g < 100000:
            if c in seen: break
            lp.append(c); seen.add(c); c = nxt[c]; g += 1
        if len(lp) >= 3: loops.append(lp)
    out = []
    for lp in loops:
        lp = lp[::-1]                               # Kappe läuft gegen den Rand
        P = V[lp]; c = P.mean(0)
        _, _, vt = np.linalg.svd(P - c); ax = vt[:2]
        P2 = (P - c) @ ax.T
        tris = ohrenschnitt(P2)
        T = np.array(tris, np.int64)
        fn = np.cross(P[T[:, 1]] - P[T[:, 0]], P[T[:, 2]] - P[T[:, 0]]).sum(0)
        nn = fn / (np.linalg.norm(fn) + 1e-20)
        # Kappe mit den Hautnormalen ihrer Randpunkte: schaut man durch einen Rasterspalt (Teile haben verschiedene
        # Verschiebungen -> float32-Rundung) auf die Kappe, sieht sie aus wie die Haut daneben -> keine dunkle Linie
        if not mit_index:
            # Kappe am Rand angesetzt (Teil bleibt geschlossen), ihre Fläche aber 1,5 mm ins Teil zurückgesetzt und
            # 2 mm eingezogen; dazwischen ein schräger Ring -> kein Z-Fighting mit der Haut an der gemeinsamen Kante
            r = np.linalg.norm(P - c, axis=1, keepdims=True)
            if NG is not None:      # entlang der eigenen Hautnormale nach innen: bleibt auch an stark gekrümmter Haut innen
                Q = P - NG[lp] * KAPPE_EIN - nn * KAPPE_TIEF
            else:
                Q = c + (P - c) * np.clip(1 - KAPPE_EIN / (r + 1e-12), 0.2, 1) - nn * KAPPE_TIEF
            n_ = len(P); i_ = np.arange(n_); j_ = (i_ + 1) % n_
            R = np.vstack([np.stack([i_, j_, n_ + j_], 1), np.stack([i_, n_ + j_, n_ + i_], 1)])
            PQ = np.vstack([P, Q])
            rn = np.cross(PQ[R[:, 1]] - PQ[R[:, 0]], PQ[R[:, 2]] - PQ[R[:, 0]]).sum(0)
            if rn @ nn < 0: R = R[:, ::-1]
            P = PQ; T = np.vstack([T + n_, R]); lp2 = list(lp) + list(lp)
        # Normalen = Hautnormalen der Randpunkte: durch Rasterspalten (float32) sieht man dann Hautton statt dunkler Linie
        out.append((P, NG[lp2] if (NG is not None and not mit_index) else np.tile(nn, (len(P), 1)), T) + ((lp,) if mit_index else ()))
    return out

# ------------------------------------------------------------------ 6) Kopf-Materialfelder
def srgb2lin(c): c = np.asarray(c, float); return np.where(c <= 0.04045, c / 12.92, ((c + 0.055) / 1.055) ** 2.4)
def glb_schreiben(pfad, knoten, materials):
    """knoten: Liste (name, translation_glb, [ (V_glb, N_glb, F, material_index), ... ])"""
    bin_ = bytearray(); bvs = []; accs = []; meshes = []; nodes = []
    def add(arr, target, comp, typ, minmax=False):
        while len(bin_) % 4: bin_.append(0)
        off = len(bin_); bin_.extend(arr.tobytes())
        bvs.append(dict(buffer=0, byteOffset=off, byteLength=arr.nbytes, target=target))
        a = dict(bufferView=len(bvs) - 1, componentType=comp, count=int(arr.shape[0] if arr.ndim > 1 else arr.size), type=typ)
        if minmax: a['min'] = [float(x) for x in arr.min(0)]; a['max'] = [float(x) for x in arr.max(0)]
        accs.append(a); return len(accs) - 1
    for (name, tr, prims) in knoten:
        ps = []
        for pr_ in prims:
            Vg, Ng, F, mi = pr_[:4]
            if len(F) == 0: continue
            pa = add(Vg.astype(np.float32), 34962, 5126, 'VEC3', True)
            na = add(Ng.astype(np.float32), 34962, 5126, 'VEC3')
            ia = add(F.astype(np.uint32).ravel(), 34963, 5125, 'SCALAR')
            at = dict(POSITION=pa, NORMAL=na)
            if len(pr_) > 4 and pr_[4] is not None:                  # Punktfarben: Uint8 normiert, VEC4, linear
                at['COLOR_0'] = add(np.ascontiguousarray(pr_[4], np.uint8), 34962, 5121, 'VEC4'); accs[-1]['normalized'] = True
            ps.append(dict(attributes=at, indices=ia, material=mi, mode=4))
        meshes.append(dict(name=name, primitives=ps))
        nd = dict(name=name, mesh=len(meshes) - 1)
        if tr is not None and np.any(np.abs(tr) > 0): nd['translation'] = [float(x) for x in tr]
        nodes.append(nd)
    while len(bin_) % 4: bin_.append(0)
    js = dict(asset=dict(version='2.0', generator='sculta-core 0.5.0 + teile.py (nahtlos)'), scene=0,
              scenes=[dict(nodes=list(range(len(nodes))))], nodes=nodes, meshes=meshes, materials=materials,
              accessors=accs, bufferViews=bvs, buffers=[dict(byteLength=len(bin_))])
    jb = json.dumps(js, separators=(',', ':')).encode()
    while len(jb) % 4: jb += b' '
    out = bytearray(b'glTF') + struct.pack('<II', 2, 12 + 8 + len(jb) + 8 + len(bin_))
    out += struct.pack('<I', len(jb)) + b'JSON' + jb + struct.pack('<I', len(bin_)) + b'BIN\x00' + bin_
    open(pfad, 'wb').write(out)

def etiketten(V, TEILE):
    """Teilnummer je Punkt nach den Schnittebenen (wie beim Zerteilen: innen, wo n·P - o < 0)"""
    lab = -np.ones(len(V), np.int64)
    for i, t in enumerate(TEILE):
        if t.get('feld'): continue
        m = np.ones(len(V), bool)
        for (n, o) in t['planes']: m &= (V @ np.array(n, float) - o) <= 1e-9
        lab[(lab < 0) & m] = i
    return lab

def naht_breit(V, F, TEILE, R=0.034, schritte=30):
    """Absatz/Rinne zwischen Regionen mit verschiedener Voxelgröße: Rumpf|Oberarm (vorn Achsel bis Schulterkappe) und
    Becken|Oberschenkel (Hüfte seitlich und hinten). Breit glätten entlang der Trennebene."""
    w = np.zeros(len(V))
    for t in TEILE:
        if t['name'] not in ('oberarm_l', 'oberarm_r', 'oberschenkel_l', 'oberschenkel_r'): continue
        n, o = t['planes'][0]; d = np.abs(V @ np.array(n, float) - o)
        if t['name'].startswith('oberarm'): ok = (V[:, 2] > 1.20) & (np.abs(V[:, 0]) < 0.32)
        else: ok = (V[:, 2] > 0.70) & (V[:, 2] < 1.04)
        w = np.maximum(w, np.where(ok, np.clip(1 - (d / R) ** 2, 0, 1), 0))
    print('teile: breite Nahtglättung an %d Punkten' % int((w > 0).sum()))
    return taubin(V, F, w, schritte=schritte)


# ================================================================== Hauptteil
# ------------------------------------------------------------------ Kiefer: Schnittfläche im Kopf
_G = json.load(open(os.path.join(WERKZEUG, '..', 'gelenke.json')))
KG = np.array(_G['kiefer'])                       # Kiefergelenk (Drehachse x)
MUND = np.array([0.0, -0.335, 1.5885])            # Mundspalte vorn (Lippenfuge)
KIEFER_R0 = 0.075                                 # Abstand von der Gelenkachse, ab dem das Kieferteil beginnt
# Kehlebene: vom Kinn-Hals-Winkel (y -0,262, z 1,520) schräg nach hinten oben zum Zylinder -> die ganze Kinnunterseite
# gehört zum Kiefer, der beim Öffnen stehen bleibende Kehlboden ist kurz (rund 4,5 cm)
KEHLE_A = np.array([0.0, -0.322, 1.484]); KEHLE_B = np.array([0.0, -0.200, 1.5572])

def kiefer_feld(P):
    """< 0 im Unterkiefer: unter der Ebene durch Mundspalte und Kiefergelenk, vor dem hinteren Rand des Kieferasts"""
    d = KG - MUND; n1 = np.array([0.0, -d[2], d[1]]); n1 /= np.linalg.norm(n1)
    f1 = (P - MUND) @ n1
    # hinten: Zylinder um die Gelenkachse (x) -> beim Öffnen gleitet das Kieferteil an dieser Fläche entlang, statt
    # eine Lücke aufzureißen; kleines Teil (Unterlippe, Kinn, vorderer Kieferkörper), Kieferwinkel bleibt am Kopf
    f2 = KIEFER_R0 - np.hypot(P[:, 1] - KG[1], P[:, 2] - KG[2])
    # unter dem Unterkieferrand (Kinn -> Kieferwinkel) beginnt die Kehle: gehört zum Kopf
    a3 = KEHLE_A; t3 = KEHLE_B - KEHLE_A
    n3 = np.array([0.0, t3[2], -t3[1]]); n3 /= np.linalg.norm(n3)                  # zeigt nach unten
    f3 = (P - a3) @ n3
    # nur vor der Gelenkachse (sonst fiele ein Band im Nacken mit ins Kieferteil); diese Fläche berührt das
    # Kieferteil selbst nirgends
    f4 = P[:, 1] - KG[1]
    return np.maximum(np.maximum(np.maximum(f1, f2), f3), f4)


MUND_A, MUND_B = 0.033, 0.042            # |x| bis Mundinneres dunkel / Mundwinkel dunkelrot, außen Wangenhaut

def _kiefer_proj(P, schritte=12, h=1e-5):
    for _ in range(schritte):
        f = kiefer_feld(P)
        g = np.stack([(kiefer_feld(P + e) - kiefer_feld(P - e)) / (2 * h) for e in np.eye(3) * h], 1)
        P = P - (f / ((g * g).sum(1) + 1e-12))[:, None] * g
    return P

def _iso_teilen(V, F, sw, rand):
    """Dreiecke an der Nulllinie von sw teilen; Randkanten werden nie geteilt (Randpunkt auf 0 gezogen)."""
    sw = sw.copy()
    for a_, b_ in rand:
        if sw[a_] * sw[b_] < 0:
            k_ = a_ if abs(sw[a_]) < abs(sw[b_]) else b_; sw[k_] = 0.0
    V = list(V); neu = {}; out = []
    def pkt(u, v):
        k_ = (min(u, v), max(u, v))
        if k_ not in neu:
            t_ = sw[u] / (sw[u] - sw[v]); V.append(V[u] + (V[v] - V[u]) * t_); neu[k_] = len(V) - 1
        return neu[k_]
    for t in F:
        sv = [sw[i] for i in t]; sg = [np.sign(x) for x in sv]
        if not any(sg[i] * sg[(i + 1) % 3] < 0 for i in range(3)): out.append(list(t)); continue
        z = [i for i in range(3) if sg[i] == 0]
        if z:                                   # Linie durch eine Ecke
            i = z[0]; a_, b_, c_ = t[i], t[(i + 1) % 3], t[(i + 2) % 3]; m = pkt(b_, c_)
            out += [[a_, b_, m], [a_, m, c_]]; continue
        for i in range(3):                      # allein stehende Ecke
            if sg[i] != sg[(i + 1) % 3] and sg[i] != sg[(i + 2) % 3]:
                a_, b_, c_ = t[i], t[(i + 1) % 3], t[(i + 2) % 3]; p1 = pkt(a_, b_); p2 = pkt(a_, c_)
                out += [[a_, p1, p2], [p1, b_, c_], [p1, c_, p2]]; break
    return np.array(V), np.array(out, np.int64)

def _kiefer_abwicklung():
    """Kieferfläche (Mundebene vor dem Zylinder, Zylinderbogen, Kehlebene) als abwickelbares Band: (x, s) <-> P"""
    kg = KG[1:]; u1 = (MUND - KG)[1:]; u1 = u1 / np.linalg.norm(u1)
    c1 = kg + KIEFER_R0 * u1; th1 = np.arctan2(u1[1], u1[0])
    a3 = KEHLE_A[1:]; b3 = KEHLE_B[1:]; dr = (b3 - a3) / np.linalg.norm(b3 - a3)
    w = a3 - kg; bq = 2 * w @ dr; cq = w @ w - KIEFER_R0 ** 2
    t = (-bq - np.sqrt(bq * bq - 4 * cq)) / 2                      # vordere Schnittstelle Kreis/Kehllinie
    c3 = a3 + t * dr; th2 = np.arctan2(*(c3 - kg)[::-1])
    dth = (th2 - th1) % (2 * np.pi); s2 = KIEFER_R0 * dth; u3 = -dr
    def vor(P):
        yz = P[:, 1:]
        d = KG - MUND; nE = np.array([0.0, -d[2], d[1]]); nE /= np.linalg.norm(nE)
        a3_ = KEHLE_A; t3 = KEHLE_B - KEHLE_A; n3 = np.array([0.0, t3[2], -t3[1]]); n3 /= np.linalg.norm(n3)
        f1 = (P - MUND) @ nE; f2 = KIEFER_R0 - np.hypot(P[:, 1] - KG[1], P[:, 2] - KG[2]); f3 = (P - a3_) @ n3
        k = np.argmax(np.stack([f1, f2, f3], 1), 1)
        th = np.arctan2(yz[:, 1] - kg[1], yz[:, 0] - kg[0])
        sz = np.where(k == 0, -((yz - c1) @ u1),
             np.where(k == 1, KIEFER_R0 * (((th - th1 + np.pi) % (2 * np.pi)) - np.pi), s2 + (yz - c3) @ u3))
        return np.stack([P[:, 0], sz], 1)
    def rueck(UV):
        x, sz = UV[:, 0], UV[:, 1]
        th = th1 + np.clip(sz, 0, s2) / KIEFER_R0
        yz = np.where((sz < 0)[:, None], c1[None] + (-sz)[:, None] * u1[None],
             np.where((sz > s2)[:, None], c3[None] + (sz - s2)[:, None] * u3[None],
                      kg[None] + KIEFER_R0 * np.stack([np.cos(th), np.sin(th)], 1)))
        return np.stack([x, yz[:, 0], yz[:, 1]], 1)
    return vor, rueck, s2

def _im_polygon(Q, P):
    x, y = P[:, 0][:, None], P[:, 1][:, None]
    x1, y1 = Q[:, 0][None], Q[:, 1][None]; x2, y2 = np.roll(Q[:, 0], -1)[None], np.roll(Q[:, 1], -1)[None]
    kr = ((y1 > y) != (y2 > y)) & (x < (x2 - x1) * (y - y1) / (y2 - y1 + 1e-30) + x1)
    return kr.sum(1) % 2 == 1

def _abstand_segmente(Q, P):
    A = Q[None]; B = np.roll(Q, -1, 0)[None]; Pp = P[:, None]
    ab = B - A; t = np.clip(((Pp - A) * ab).sum(2) / ((ab * ab).sum(2) + 1e-30), 0, 1)
    return np.linalg.norm(Pp - (A + t[..., None] * ab), axis=2).min(1)

def mundkappe(Pk, Ti, oben, h=0.010):
    """Kappe an der Kiefergrenze neu, genau auf der abgewickelten Kieferfläche: Delaunay im (x, s)-Band mit inneren
    Stützpunkten, Teilung an den Knicklinien und an |x| = MUND_A / MUND_B, Gaumen- (oben) bzw. Zungenmulde (unten).
    -> ((V, N), F, Materialien); Rand = innerer Kappenring (Punkte unverändert)"""
    from scipy.spatial import Delaunay
    n = len(Pk) // 2; Q3 = Pk[n:]; Tf = Ti - n
    if os.environ.get('KOERPER_MUND_DUMP'): np.save(os.environ['KOERPER_MUND_DUMP'] + ('_oben' if oben else '_unten') + '_%d.npy' % len(Pk), Pk)
    vor, rueck, s2 = _kiefer_abwicklung()
    UVq = vor(Q3)
    gx = np.arange(UVq[:, 0].min(), UVq[:, 0].max(), h); gy = np.arange(UVq[:, 1].min(), UVq[:, 1].max(), h * 0.866)
    G = np.array([(x + (h / 2 if j % 2 else 0), y) for j, y in enumerate(gy) for x in gx])
    G = G[_im_polygon(UVq, G)]; G = G[_abstand_segmente(UVq, G) > 0.5 * h]
    m = (UVq + np.roll(UVq, -1, 0)) / 2; r = np.linalg.norm(UVq - np.roll(UVq, -1, 0), axis=1) / 2
    if len(G):
        G = G[(np.linalg.norm(G[:, None] - m[None], axis=2) > 1.08 * r[None]).all(1)]
    UV = np.vstack([UVq, G])
    T = Delaunay(UV).simplices
    T = T[_im_polygon(UVq, UV[T].mean(1))]
    # Prüfen: Rand genau der Ring, jede Randkante einmal
    E = np.sort(np.vstack([T[:, [0, 1]], T[:, [1, 2]], T[:, [2, 0]]]), 1)
    u, c = np.unique(E, axis=0, return_counts=True)
    ring = np.sort(np.stack([np.arange(n), (np.arange(n) + 1) % n], 1), 1)
    rset = set(map(tuple, ring)); bset = set(map(tuple, u[c == 1]))
    if rset != bset or (c > 2).any():
        print('teile: Mundkappe fällt auf flache Kappe zurück (%d/%d Randkanten)' % (len(rset & bset), n))
        return None
    # Umlauf wie die alte Kappe
    def richtung(Tx, a_, b_):
        for t in Tx:
            for i in range(3):
                if t[i] == a_ and t[(i + 1) % 3] == b_: return 1
                if t[i] == b_ and t[(i + 1) % 3] == a_: return -1
        return 0
    if richtung(Tf, 0, 1) * richtung(T, 0, 1) < 0: T = T[:, ::-1]
    rand = np.stack([np.arange(n), (np.arange(n) + 1) % n], 1)
    for sw in (lambda W: W[:, 1], lambda W: W[:, 1] - s2, lambda W: np.abs(W[:, 0]) - MUND_A, lambda W: np.abs(W[:, 0]) - MUND_B):
        UV, T = _iso_teilen(UV, T, sw(UV), rand)
    V = np.vstack([Q3, rueck(UV[n:])])
    C = UV[T].mean(1); ax = np.abs(C[:, 0])
    M = np.where((C[:, 1] > s2) | (ax > MUND_B), 'mund_wange', np.where(ax > MUND_A, 'mund_wand', 'mund'))
    d = KG - MUND; nE = np.array([0.0, -d[2], d[1]]); nE /= np.linalg.norm(nE)
    q = (V[:, 0] / 0.024) ** 2 + ((V[:, 1] + 0.282) / 0.026) ** 2
    w = np.clip(1 - q, 0, 1) ** 2; w[:n] = 0
    V = V + nE[None] * (w * (0.006 if oben else -0.004))[:, None]
    fn = np.cross(V[T[:, 1]] - V[T[:, 0]], V[T[:, 2]] - V[T[:, 0]])
    N = np.zeros_like(V)
    for i in range(3): np.add.at(N, T[:, i], fn)
    N /= np.linalg.norm(N, axis=1, keepdims=True) + 1e-20
    return (V, N), T, list(M)


def verfeinern(V, F, lmax_fn, runden=5):
    """Kanten länger als lmax_fn(Mitte) halbieren (rot-grün, bleibt geschlossen). Mittelpunkte auf der Hermite-Kurve
    zwischen den Endpunkten (Tangenten aus den Punktnormalen), nicht auf der Sehne: sonst bleibt die Fläche in
    Sehnenfacetten stehen und das Licht franst an der Schattengrenze aus (Kieferunterkante)"""
    for _ in range(runden):
        Eu, fe, cnt = kanten(F)
        Nv = normalen_raeumlich(V, F, normalen(V, F), 0.004)
        A, B = V[Eu[:, 0]], V[Eu[:, 1]]; D = B - A; na, nb = Nv[Eu[:, 0]], Nv[Eu[:, 1]]
        ta = D - (D * na).sum(1, keepdims=True) * na; tb = D - (D * nb).sum(1, keepdims=True) * nb
        M = (A + B) / 2 + (ta - tb) / 8; L = np.linalg.norm(D, axis=1)
        mk = L > lmax_fn(M)
        if not mk.any(): break
        neu = -np.ones(len(Eu), np.int64); neu[mk] = len(V) + np.arange(mk.sum())
        V = np.vstack([V, M[mk]])
        out = []
        for f_, e_ in zip(F, fe):
            m_ = mk[e_]; k = int(m_.sum())
            if k == 0: out.append(f_); continue
            c = list(f_); m = [neu[e_[j]] for j in range(3)]           # m[j] auf Kante c[j]-c[j+1]
            if k == 3:
                out += [[c[0], m[0], m[2]], [c[1], m[1], m[0]], [c[2], m[2], m[1]], [m[0], m[1], m[2]]]
            elif k == 1:
                j = int(np.argmax(m_)); out += [[c[j], m[j], c[(j + 2) % 3]], [m[j], c[(j + 1) % 3], c[(j + 2) % 3]]]
            else:
                u = int(np.argmin(m_)); a0, a1, a2 = c[u], c[(u + 1) % 3], c[(u + 2) % 3]
                m1, m2 = m[(u + 1) % 3], m[(u + 2) % 3]
                out.append([m1, a2, m2])
                if np.linalg.norm(V[a0] - V[m1]) < np.linalg.norm(V[a1] - V[m2]): out += [[a0, a1, m1], [a0, m1, m2]]
                else: out += [[a0, a1, m2], [a1, m1, m2]]
        F = np.array(out, np.int64)
    return V, F

def kleidung_abstand(P):
    """Abstand je Punkt zu Kleidung und Fell (turm/modelle/ork/kleidung1.glb, haare1.glb, gebaut gegen Körper 2a);
    ohne Dateien: weit weg"""
    Q = []
    for dat in ('kleidung1.glb', 'haare1.glb'):
        pf = os.path.join(WERKZEUG, '..', dat)
        if os.path.exists(pf): Q += _glb_punkte(pf)
    return cKDTree(np.vstack(Q)).query(P)[0] if Q else np.full(len(P), 9.0)

def _glb_punkte(pf):
    js, acc = glb_lesen(pf); Q = []
    for nd in js['nodes']:
        if 'mesh' not in nd: continue
        t = np.array(nd.get('translation', [0, 0, 0]), float)
        for pr in js['meshes'][nd['mesh']]['primitives']:
            G_ = acc(pr['attributes']['POSITION']).astype(float) + t
            Q.append(np.stack([G_[:, 0], -G_[:, 2], G_[:, 1]], 1))           # GLB (Y oben) -> Sculta (Z oben)
    return Q

R_HINTEN = 0.090                                  # Rückwand der Mundhöhle: Zylinder um die Gelenkachse
def mundhoehle(EP, oben, X=0.036):
    """Mundhöhle an der Lippenkante EP (von rechts nach links): obere bzw. untere Schale, vorn an der Lippe angesetzt,
    hinten auf dem Zylinder R_HINTEN um die Gelenkachse; oben zusätzlich die Rückwand (Zylinderstück, deckt den Spalt
    zwischen Kopf- und Kieferschale bis 50° Öffnung). -> (V, F, Farbfaktor je Punkt)"""
    d = KG - MUND; nE = np.array([0.0, -d[2], d[1]]); nE /= np.linalg.norm(nE)
    b = d / np.linalg.norm(d)
    sig = np.array([0, 0.08, 0.18, 0.32, 0.48, 0.64, 0.80, 0.92, 1.0])
    n = len(EP); sK = np.hypot(EP[:, 1] - KG[1], EP[:, 2] - KG[2]) - R_HINTEN
    t = np.clip(EP[:, 0] / X, -1, 1); g = np.clip(1 - t * t, 0, 1) ** 0.6
    sg = 1.0 if oben else -1.0; H0 = 0.010 if oben else 0.016
    R = np.zeros((len(sig), n, 3))
    for k, q in enumerate(sig):
        H = H0 * smooth01((q - 0.08) / 0.24) * (1 - smooth01((q - 0.80) / 0.20))
        rock = -0.005 * t ** 4 * smooth01((q - 0.35) / 0.25)
        B = EP.copy(); B[:, 0] = EP[:, 0] * (1 - 0.30 * smooth01(q / 0.45)) - np.sign(EP[:, 0]) * np.abs(t) ** 4 * np.minimum(sK * q, 0.012) * 1.1
        R[k] = B + b[None] * (sK * q)[:, None] + nE[None] * (sg * (H * g + rock))[:, None]
    R[0] = EP
    V = R.reshape(-1, 3); idx = np.arange(len(V)).reshape(len(sig), n)
    F = []
    for k in range(len(sig) - 1):
        for i in range(n - 1):
            a0, a1, b0, b1 = idx[k, i], idx[k, i + 1], idx[k + 1, i], idx[k + 1, i + 1]
            F += [[a0, b0, a1], [a1, b0, b1]]
    F = np.array(F, np.int64)
    # Ton: nach hinten dunkler, zu den Seiten (Wangeninnenseite) deutlich dunkler, leicht fleckig -> keine glatte Platte
    q_ = np.repeat(sig, n); t_ = np.tile(np.abs(t), len(sig)); xr_ = R.reshape(-1, 3)
    fl_ = 0.5 + 0.5 * np.sin(xr_[:, 0] * 610 + xr_[:, 1] * 270) * np.sin(xr_[:, 2] * 530 - xr_[:, 0] * 190)
    fak = (1 - 0.72 * q_) * (1 - 0.48 * t_ ** 1.5 * smooth01((q_ - 0.04) / 0.22)) * (0.86 + 0.14 * fl_)
    fn = np.cross(V[F[:, 1]] - V[F[:, 0]], V[F[:, 2]] - V[F[:, 0]]).sum(0)
    if fn @ (-nE * sg) < 0: F = F[:, ::-1]                       # Vorderseite zur Höhle
    if oben:                                                     # Rückwand
        th0 = np.arctan2(MUND[2] - KG[2], MUND[1] - KG[1]); W = X * 0.8
        ths = th0 + np.radians(np.linspace(0, 50, 9)); xs = np.linspace(-W, W, 11)
        Wv = np.array([[x, KG[1] + R_HINTEN * np.cos(th), KG[2] + R_HINTEN * np.sin(th)] for th in ths for x in xs])
        wi = np.arange(len(Wv)).reshape(len(ths), len(xs)) + len(V); Fw = []
        for k in range(len(ths) - 1):
            for i in range(len(xs) - 1):
                a0, a1, b0, b1 = wi[k, i], wi[k, i + 1], wi[k + 1, i], wi[k + 1, i + 1]
                Fw += [[a0, b0, a1], [a1, b0, b1]]
        Fw = np.array(Fw, np.int64)
        V2 = np.vstack([V, Wv]); c_ = Wv.mean(0); rad = c_ - KG; rad[0] = 0
        fw = np.cross(V2[Fw[:, 1]] - V2[Fw[:, 0]], V2[Fw[:, 2]] - V2[Fw[:, 0]]).sum(0)
        if fw @ rad < 0: Fw = Fw[:, ::-1]
        V = V2; F = np.vstack([F, Fw]); fak = np.r_[fak, np.full(len(Wv), 0.22)]
    return V, F, fak

def mundwand(EP, innen_ok, X=0.036, von_grad=-45.0, bis_grad=3.0, weg=True, x_ein=0.001, q0=0.12):
    """Seitenwände der Mundhöhle: die Seitenkante der Höhle (von ~6 mm hinter der Lippe bis zur Rückwand) um die
    Gelenkachse gedreht (Winkel von_grad..bis_grad, negativ = über der Mundebene).
    'kiefer_mundwand' (starr am Kiefer, weg=True): liegt in Ruhe über der Mundebene im Oberkiefer und dreht beim Öffnen
    mit nach unten; jede Zeile muss auch auf diesem Weg (solange über der Ebene) innen bleiben.
    'kopf_mundwand' (starr am Kopf, weg=False): liegt in Ruhe unter der Ebene im Unterkiefer und bleibt beim Öffnen stehen.
    Zusammen schließen sie den Spalt zwischen Ober- und Unterschale bis gut 40°. Wo eine Stelle innen_ok verletzt, wird
    die Zeile radial zur Achse hin gestaucht. -> (V, F, Farbfaktor)"""
    d = KG - MUND; b = d / np.linalg.norm(d)
    qs = np.array([q0, 0.18, 0.32, 0.48, 0.64, 0.80, 0.92, 1.0])
    phis = np.radians(np.linspace(von_grad, bis_grad, 15))
    def dreh(P, ph):
        v = P[..., 1:] - KG[1:]; c, s_ = np.cos(ph), np.sin(ph)
        Q = P.copy(); Q[..., 1] = KG[1] + v[..., 0] * c - v[..., 1] * s_; Q[..., 2] = KG[2] + v[..., 0] * s_ + v[..., 1] * c
        return Q
    Vs = []; Fs = []; fs = []
    for i in (0, len(EP) - 1):
        e = EP[i]; sK = np.hypot(e[1] - KG[1], e[2] - KG[2]) - R_HINTEN; t = np.clip(e[0] / X, -1, 1); sx = np.sign(e[0])
        L = []
        for q in qs:
            bx = e[0] * (1 - 0.30 * smooth01(q / 0.45)) - sx * abs(t) ** 4 * min(sK * q, 0.012) * 1.1 - sx * x_ein
            p = np.array([bx, e[1], e[2]]) + b * sK * q; L.append(p)
        L = np.array(L)                                                   # Kante von vorn nach hinten (Rückwand)
        rad = lambda P: np.hypot(P[:, 1] - KG[1], P[:, 2] - KG[2])
        G = np.zeros((len(phis), len(qs), 3))
        for a_, ph in enumerate(phis):
            best = 0.0
            for sc in np.linspace(1.0, 0.0, 41):                        # größte Stauchung, bei der alles innen bleibt
                r0 = rad(L); r1 = R_HINTEN + (r0 - R_HINTEN) * sc
                Lp = L.copy(); f_ = (r1 / r0)[:, None]
                Lp[:, 1:] = KG[1:] + (L[:, 1:] - KG[1:]) * f_
                wege = list(np.arange(ph, 0, np.radians(4))) + [0.0] if (weg and ph < 0) else [ph]
                if all(innen_ok(dreh(Lp, w)) for w in wege): best = sc; break
            if os.environ.get('KOERPER_WAND_LOG'): print('   Wand Seite %+d Winkel %5.1f° Stauchung %.3f' % (sx, np.degrees(ph), best))
            r0 = rad(L); r1 = R_HINTEN + (r0 - R_HINTEN) * max(best, 0.04)
            Lp = L.copy(); Lp[:, 1:] = KG[1:] + (L[:, 1:] - KG[1:]) * (r1 / r0)[:, None]
            G[a_] = dreh(Lp, ph)
        o = sum(len(v_) for v_ in Vs); idx = np.arange(len(phis) * len(qs)).reshape(len(phis), len(qs)) + o
        F1 = []
        for a_ in range(len(phis) - 1):
            for k in range(len(qs) - 1):
                a0, a1, b0, b1 = idx[a_, k], idx[a_, k + 1], idx[a_ + 1, k], idx[a_ + 1, k + 1]
                F1 += [[a0, b0, a1], [a1, b0, b1]]
        F1 = np.array(F1, np.int64); Gf = G.reshape(-1, 3)
        fn1 = np.cross(Gf[F1[:, 1] - o] - Gf[F1[:, 0] - o], Gf[F1[:, 2] - o] - Gf[F1[:, 0] - o]).sum(0)
        if fn1[0] * sx > 0: F1 = F1[:, ::-1]                             # Vorderseite zur Mitte (die Haut-Klasse ist einseitig)
        Fs += F1.tolist()
        Vs.append(Gf)
        fl_ = 0.5 + 0.5 * np.sin(G[..., 0] * 610 + G[..., 1] * 270) * np.sin(G[..., 2] * 530 - G[..., 0] * 190)
        fs.append((0.24 * (0.85 + 0.15 * fl_)).reshape(-1))
    V = np.vstack(Vs); F = np.array(Fs, np.int64)
    A = np.linalg.norm(np.cross(V[F[:, 1]] - V[F[:, 0]], V[F[:, 2]] - V[F[:, 0]]), axis=1)
    return V, F[A > 1e-10], np.concatenate(fs)


def main(roh, ziel):
    js, acc = glb_lesen(roh)
    nodes = {nd['name']: nd for nd in js['nodes']}
    nd = nodes['koerper_roh']
    Vs = []; Fs = []; k = 0
    for pr in js['meshes'][nd['mesh']]['primitives']:
        V = acc(pr['attributes']['POSITION']).astype(float) + np.array(nd.get('translation', [0, 0, 0]))
        I = acc(pr['indices']).reshape(-1, 3).astype(np.int64)
        Vs.append(V); Fs.append(I + k); k += len(V)
    V = g2s(np.vstack(Vs)); F = np.vstack(Fs)
    V, F = verschweissen(V, F)
    V, F = flicken(V, F)
    print('teile: Rohnetz %d Punkte, %d Dreiecke' % (len(V), len(F)))
    TEILE = teile_laden(); namen = [t['name'] for t in TEILE]
    V, F = reduzieren(V, F, ZIEL_DREIECKE)
    Eu, _, cnt = kanten(F)
    print('teile: reduziert auf %d Dreiecke (offene Kanten %d, nicht-mannigfaltig %d)' % (len(F), (cnt == 1).sum(), (cnt > 2).sum()))
    V = knick_glaetten(V, F, 12.0, 0.018, 3, 'grob')
    V, F = loop(V, F)
    zon = json.load(open(os.path.join(DATEN, 'glaettzonen.json'))) if os.path.exists(os.path.join(DATEN, 'glaettzonen.json')) else []
    V = mls_glaetten(V, F, 0.016, 0.009, int(os.environ.get('KOERPER_MLS', '3')))
    V = naht_glaetten(V, F, 0.016, int(os.environ.get('KOERPER_NAHT', '24')))
    V = taubin(V, F, np.full(len(V), 0.15), schritte=int(os.environ.get('KOERPER_TAUBIN', '4')))
    if zon:
        wz = np.clip(zonen_gewicht(V, [(z['c'], z['r'], z['s']) for z in zon if not z.get('spaet')]), 0, 1)
        V = taubin(V, F, wz, schritte=10)
    V = knick_glaetten(V, F, 8.0, 0.012, int(os.environ.get('KOERPER_KNICK', '3')), 'fein')
    V = stellen_glaetten(V, F)
    V = falten_reparieren(V, F)
    V = umklapper_weg(V, F)
    V = naht_breit(V, F, TEILE)
    # Runde 2c: feiner an der Kiefergrenze (Wangen dehnen sich beim Öffnen; ~5 mm bis 4 cm um die Grenze) und an den
    # Narben (schmaler gewölbter Wulst; ~2 mm bis 1 cm um die Narbe)
    fK = kiefer_feld(V); Eu_, _, _ = kanten(F)
    wch = fK[Eu_[:, 0]] * fK[Eu_[:, 1]] < 0
    a_, b_ = Eu_[wch, 0], Eu_[wch, 1]; tt_ = fK[a_] / (fK[a_] - fK[b_])
    naht_pkt = V[a_] + (V[b_] - V[a_]) * tt_[:, None]
    narb_pkt = []
    for (pts, _, _, _) in relief.NARBEN:
        pts = np.array(pts, float)
        for i in range(len(pts) - 1):
            for u in np.linspace(0, 1, 30): narb_pkt.append(pts[i] + (pts[i + 1] - pts[i]) * u)
    tn = cKDTree(naht_pkt); tr_n = cKDTree(np.array(narb_pkt))
    def lmax(P):
        l = np.full(len(P), 9.0); art = os.environ.get('KOERPER_VERF', 'kn')
        # Schwelle ~1,4 x Ziel: geteilte Kanten werden halb so lang -> im Mittel etwa das Ziel
        if 'k' in art: l[tn.query(P)[0] < 0.040] = 0.0072
        if 'n' in art:
            dn = tr_n.query(P)[0]
            l = np.minimum(l, np.where(dn < 0.008, 0.0034, np.where(dn < 0.015, 0.0068, 9.0)))
        return l
    n_vor = len(F); V, F = verfeinern(V, F, lmax)
    print('teile: verfeinert an Kiefergrenze und Narben, %d -> %d Dreiecke' % (n_vor, len(F)))
    ohr = ohr_maske(V)
    def normalen_alle(V):
        N = normalen(V, F)
        N = normalen_raeumlich(V, F, N, float(os.environ.get('KOERPER_NRAD', '0.006')))
        # Kopf feiner (Falten, Lider); Übergang weich über Kinn und Kieferunterkante (z 1,545..1,58), sonst lief an der
        # harten Grenze z = 1,53 eine Zickzack-Schattenkante die Kieferunterseite entlang
        wk = np.where(ohr, 0.0, smooth01((V[:, 2] - 1.545) / 0.035))
        return normalen_raeumlich(V, F, N, float(os.environ.get('KOERPER_NRAD_KOPF', '0.0022')), nur=wk)
    N = normalen_alle(V)
    print('teile: unterteilt %d Dreiecke' % len(F))
    # Relief (Runde 2b): Muskeln, Sehnen, Rippen, Falten, Narben -- relief.py
    lab = etiketten(V, TEILE)
    H = relief.Haut(V, N, lab, namen, _G)
    hrel, ZON = relief.anwenden(H, F)
    hrel = hrel * float(os.environ.get('KOERPER_RELIEF', '1.0'))
    # Runde 2c: wo keine Kleidung liegt (Bauch, Flanken, Unterarme, Waden, Oberschenkel außen) kräftigeres Relief;
    # nach außen höchstens +3,5 mm nur, wo Kleidung (kleidung1.glb, gebaut gegen Körper 2a) näher als ~2-4 cm liegt
    dk = kleidung_abstand(V); frei = smooth01((dk - 0.020) / 0.025)
    glied = np.isin(lab, [i for i, nm in enumerate(namen) if nm in ('rumpf', 'becken', 'oberschenkel_l', 'oberschenkel_r',
                    'unterschenkel_l', 'unterschenkel_r', 'unterarm_l', 'unterarm_r', 'oberarm_l', 'oberarm_r')])
    hrel[glied] *= 1 + 0.8 * frei[glied]
    hrel[glied] = np.clip(hrel[glied], -0.0075, 0.0035 + 0.0030 * frei[glied])
    hrel[~glied] = np.clip(hrel[~glied], -0.0045, 0.0045)
    print('teile: Kleidung/Fell nah an %d von %d Hautpunkten' % (int((frei < 0.5).sum()), len(V)))
    V = V + N * hrel[:, None]
    print('teile: Relief %.1f..%.1f mm an %d Punkten' % (hrel.min() * 1000, hrel.max() * 1000, int((np.abs(hrel) > 1e-5).sum())))
    V = umklapper_weg(V, F)
    spaet = [z for z in zon if z.get('spaet')]
    if spaet:                                   # späte Glättzonen (nach Relief): Zickzack am Nasenboden
        wz = np.clip(zonen_gewicht(V, [(z['c'], z['r'], z['s']) for z in spaet]), 0, 1)
        V = taubin(V, F, wz, schritte=int(spaet[0].get('n', 20)))
    N = normalen_alle(V)
    if os.environ.get('KOERPER_EINRASTEN', '1') == '1':
        V = ebenen_einrasten(V, N, F, [t for t in TEILE if t['planes']])
        N = normalen_alle(V)
    netz = Netz(V, N)
    teile = {}
    for t in TEILE:
        if t.get('feld'): continue
        Ft = F.copy()
        for (n, o) in t['planes']:
            fld, key = ebene_feld(n, o)
            Ft, _ = schneiden(netz, Ft, fld, key)
        teile[t['name']] = Ft
    if 'kopf' in teile:
        teile['kiefer'], teile['kopf'] = schneiden(netz, teile['kopf'], kiefer_feld, ('KIEFER',))
        # kleine Inseln (Lippe am Hauer schneidet die Mundebene) dem umgebenden Teil zuschlagen
        def komponenten(Fx):
            Eu_, fe_, cnt_ = kanten(Fx); par = np.arange(len(Fx))
            def wurzel(i):
                while par[i] != i: par[i] = par[par[i]]; i = par[i]
                return i
            ef = {}
            for fi, ee in enumerate(fe_):
                for e in ee: ef.setdefault(e, []).append(fi)
            for fl in ef.values():
                for fj in fl[1:]:
                    a, b = wurzel(fl[0]), wurzel(fj)
                    if a != b: par[a] = b
            return np.array([wurzel(i) for i in range(len(Fx))])
        for _ in range(2):
            for von, nach in (('kiefer', 'kopf'), ('kopf', 'kiefer')):
                r_ = komponenten(teile[von]); u_, c_ = np.unique(r_, return_counts=True)
                klein = np.isin(r_, u_[c_ < 0.2 * c_.max()])
                if klein.any():
                    print('teile: %d Inseldreiecke %s -> %s' % (int(klein.sum()), von, nach))
                    teile[nach] = np.vstack([teile[nach], teile[von][klein]]); teile[von] = teile[von][~klein]
    # Runde 2c: Haut ist EIN Material, alle Töne als weich verlaufende Punktfarben (COLOR_0 = Ton / Basis, linear)
    ZO = relief.Zonen(V, N, _G, relief.flecken(V, N), ZON, ohr_maske)
    Vg, Ng = netz.P()
    ZO.netz_setzen(Vg, Ng)
    BASIS = relief.basis_farbe(); BASIS_L = srgb2lin(BASIS)
    def punktfarben(P):
        c = srgb2lin(ZO.farbe(P)) / BASIS_L[None]
        return np.c_[np.round(np.clip(c, 0, 1) * 255), np.full(len(P), 255)].astype(np.uint8)
    Cg = punktfarben(Vg)
    mat_def = {'haut': (tuple(BASIS), 0.62), 'mund': ((0.20, 0.050, 0.042), 0.82)}
    materials = []; mi = {}
    for nm, (c, r) in mat_def.items():
        mi[nm] = len(materials)
        materials.append(dict(name=nm, pbrMetallicRoughness=dict(baseColorFactor=[float(x) for x in srgb2lin(c)] + [1.0], metallicFactor=0.0, roughnessFactor=r),
                              doubleSided=(nm == 'mund')))
    # Lippenkante (zwischen den Mundwinkeln) auf dem Kopfrand: dort setzt die Mundhöhle an
    MW = np.array(_G.get('mundwinkel_l', [0.036, -0.3223, 1.591]))
    lippe_E = None
    for (Pk, NN_, Tk_, lp) in kappen(Vg, teile['kopf'], None, mit_index=True):
        lp = np.array(lp)
        if os.environ.get('KOERPER_LIPPE_LOG'): print('  Kopfrand', len(lp), np.median(np.abs(kiefer_feld(Vg[lp]))).round(5), Vg[lp].min(0).round(3), Vg[lp].max(0).round(3))
        if np.median(np.abs(kiefer_feld(Vg[lp]))) > 2e-3: continue
        P_ = Vg[lp]; m_ = (np.abs(P_[:, 0]) <= MW[0] + 1e-4) & (P_[:, 1] < -0.30)
        if not m_.any(): continue
        k0 = int(np.argmin(m_)); m_ = np.roll(m_, -k0); lp = np.roll(lp, -k0)       # Lauf zusammenhängend machen
        idx_ = np.where(m_)[0]; E = lp[idx_[0]:idx_[-1] + 1]
        if Vg[E[0], 0] > Vg[E[-1], 0]: E = E[::-1]
        lippe_E = E
    print('teile: Lippenkante %s Punkte, x %.4f..%.4f' % (None if lippe_E is None else len(lippe_E),
          Vg[lippe_E[0], 0] if lippe_E is not None else 0, Vg[lippe_E[-1], 0] if lippe_E is not None else 0))
    knoten = []; stat = {}
    for t in TEILE:
        name = t['name']; piv = np.round(np.array(t['pivot'], float) * 65536) / 65536
        exakt = lambda W: s2g(W).astype(np.float32).astype(np.float64) - s2g(piv[None])[0]
        Ft = teile[name]
        ids = np.unique(Ft); loc = -np.ones(netz.n, np.int64); loc[ids] = np.arange(len(ids))
        prims = [(exakt(Vg[ids]), s2g(Ng[ids]), loc[Ft], mi['haut'], Cg[ids])]
        for (Pk, NN, Tk) in kappen(Vg, Ft, Ng):
            if name in ('kopf', 'kiefer') and np.median(np.abs(kiefer_feld(Pk[:len(Pk) // 2]))) < 2e-3:
                continue        # Kieferrand bleibt offen: Kopf und Kiefer teilen die Randpunkte (Gewichte: ANIMATION)
            # Ausnahme: Unterarm rechts am Handgelenk. Dort sitzt im Spiel die Schwertfaust (eigenes Sculta-Teil, ihr Rand
            # trifft den Unterarm nicht genau); der kleine ebene Deckel schließt den Spalt dazwischen
            am_hg = name == 'unterarm_r' and np.linalg.norm(Pk.mean(0) - np.array(_G['hand_r'])) < 0.05
            if am_hg or os.environ.get('KOERPER_KAPPEN') == '1':        # Runde 2c: sonst ohne Deckel (weiche Gewichte schließen die Nähte;
                prims.append((exakt(Pk), s2g(NN), Tk, mi['haut'], punktfarben(Pk)))   # lange Deckeldreiecke stachen beim Brüllen durch)
            continue
        # Splitter (zwei Schnitte treffen sich fast in einem Punkt): Dreiecke, deren Ecken in der ausgegebenen
        # float32-Lage auf 1 µm zusammenfallen, weglassen (Fläche null; nach Lage verschweißt bleibt alles geschlossen)
        allV = np.vstack([p_[0].astype(np.float32).astype(np.float64) for p_ in prims])
        _, inv_ = np.unique(np.round(allV / 1e-6).astype(np.int64), axis=0, return_inverse=True); inv_ = inv_.ravel(); o_ = 0; p2 = []
        for (a, b, c, m, cc) in prims:
            f_ = inv_[c + o_]; ok_ = (f_[:, 0] != f_[:, 1]) & (f_[:, 1] != f_[:, 2]) & (f_[:, 0] != f_[:, 2]); o_ += len(a)
            p2.append((a, b, c[ok_], m, cc))
        prims = p2
        gr = {}
        for (a, b, c, m, cc) in prims: gr.setdefault(m, []).append((a, b, c, cc))
        prims = []
        for m, lst in gr.items():
            Vh = []; Nh = []; Fh = []; Ch = []; o = 0
            for (a, b, c, cc) in lst: Vh.append(a); Nh.append(b); Fh.append(c + o); Ch.append(cc); o += len(a)
            prims.append((np.vstack(Vh), np.vstack(Nh), np.vstack(Fh), m, np.vstack(Ch)))
        knoten.append((name, s2g(piv[None])[0], prims))
        stat[name] = sum(len(p[2]) for p in prims)
    if lippe_E is not None:
        EP = Vg[lippe_E]
        piv_ = {t['name']: np.round(np.array(t['pivot'], float) * 65536) / 65536 for t in TEILE}
        hd = cKDTree(Vg[np.unique(np.vstack([teile[k_] for k_ in ('kopf', 'kiefer', 'hals') if k_ in teile]))])
        for nm_, oben_, pv in (('kopf_mund', True, 'kopf'), ('kiefer_mund', False, 'kiefer')):
            Vm, Fm, fak = mundhoehle(EP, oben_)
            nr_ = 9; dd_ = hd.query(Vm[:len(EP) * nr_])[0].reshape(nr_, len(EP))
            dmin = dd_[3:].min()
            ji_ = hd.query(Vm[len(EP):])[1]; Sk_ = hd.data[ji_]
            Nk_ = Ng[np.unique(np.vstack([teile[k_] for k_ in ('kopf', 'kiefer', 'hals') if k_ in teile]))][ji_]
            sd_ = ((Vm[len(EP):] - Sk_) * Nk_).sum(1)
            raus = int((sd_ > 0.0003).sum())
            kor = sd_ > -0.001                                        # zu nah/außen (Lippe am Hauer): 1 mm nach innen
            Vm[len(EP):][kor] -= Nk_[kor] * (sd_[kor] + 0.001)[:, None]
            print('teile: %s Punkte außerhalb der Haut: %d' % (nm_, raus))
            if os.environ.get('KOERPER_LIPPE_LOG'):
                ww_ = np.where((((Vm[len(EP):] - Sk_) * Nk_).sum(1) > 0.0003))[0] + len(EP)
                for w_ in ww_: print('   raus', w_ // len(EP), w_ % len(EP), Vm[w_].round(4))
            if os.environ.get('KOERPER_LIPPE_LOG'): print('  Abstand je Ring mm', (dd_.min(1) * 1000).round(1), 'Spalte', dd_[3:].argmin() % len(EP))
            print('teile: %s %d Dreiecke, kleinster Abstand zur Außenhaut (ab 2. Ring) %.1f mm' % (nm_, len(Fm), dmin * 1000))
            fn_ = np.zeros_like(Vm); tri_ = np.cross(Vm[Fm[:, 1]] - Vm[Fm[:, 0]], Vm[Fm[:, 2]] - Vm[Fm[:, 0]])
            for j_ in range(3): np.add.at(fn_, Fm[:, j_], tri_)
            fn_ /= np.linalg.norm(fn_, axis=1, keepdims=True) + 1e-20
            col = np.c_[np.round(np.clip(fak, 0, 1)[:, None] * 255 * np.ones((1, 3))), np.full(len(Vm), 255)].astype(np.uint8)
            pv_ = piv_[pv]
            knoten.append((nm_, s2g(pv_[None])[0], [(s2g(Vm).astype(np.float32).astype(np.float64) - s2g(pv_[None])[0], s2g(fn_), Fm, mi['mund'], col)]))
            stat[nm_] = len(Fm)
        # Seitenwände (Runde 2c): sonst sah man bei offenem Maul durch die Höhle seitlich ins Freie (Wangen sind einseitig)
        Ih = np.unique(np.vstack([teile[k_] for k_ in ('kopf', 'kiefer', 'hals') if k_ in teile])); NH = Ng[Ih]
        def innen_ok(P, rand=0.003):
            dd, jj = hd.query(P); return bool(((((P - hd.data[jj]) * NH[jj]).sum(1)) < -rand).all())
        for nm_w, pv_w, kw_ in (('kiefer_mundwand', 'kiefer', dict(von_grad=-45.0, bis_grad=3.0, weg=True)),
                                ('kopf_mundwand', 'kopf', dict(von_grad=-3.0, bis_grad=42.0, weg=False, x_ein=0.0025, q0=0.15))):
          Vw, Fw_, fw = mundwand(EP, innen_ok, **kw_)
          fn_ = np.zeros_like(Vw); tri_ = np.cross(Vw[Fw_[:, 1]] - Vw[Fw_[:, 0]], Vw[Fw_[:, 2]] - Vw[Fw_[:, 0]])
          for j_ in range(3): np.add.at(fn_, Fw_[:, j_], tri_)
          fn_ /= np.linalg.norm(fn_, axis=1, keepdims=True) + 1e-20
          col = np.c_[np.round(np.clip(fw, 0, 1)[:, None] * 255 * np.ones((1, 3))), np.full(len(Vw), 255)].astype(np.uint8)
          pv_ = piv_[pv_w]
          knoten.append((nm_w, s2g(pv_[None])[0], [(s2g(Vw).astype(np.float32).astype(np.float64) - s2g(pv_[None])[0], s2g(fn_), Fw_, mi['mund'], col)]))
          stat[nm_w] = len(Fw_)
          rr_ = np.hypot(Vw[:, 1] - KG[1], Vw[:, 2] - KG[2])
          print('teile: %s %d Dreiecke, Radius %.3f..%.3f m, Abstand zur Haut mind. %.1f mm' % (nm_w, len(Fw_), rr_.min(), rr_.max(),
                -max((((Vw - hd.data[hd.query(Vw)[1]]) * NH[hd.query(Vw)[1]]).sum(1)).max(), -1) * 1000))
    gj = json.load(open(os.path.join(DATEN, 'griff.json')))
    G_g, K_g = np.array(gj['griff'], float), np.array(gj['klinge'], float)
    def faust_rot(P, N):
        """Schwertfaust: Rötung nur auf der Handfläche, d. h. auf den Flächen, die zum Griff zeigen"""
        v = P - G_g; v = v - np.outer(v @ K_g, K_g); rr = np.linalg.norm(v, axis=1)
        innen = -(N * v).sum(1) / (rr + 1e-12)
        faust = np.clip((innen - 0.25) / 0.5, 0, 1) * smooth01((0.042 - rr) / 0.012)
        # am Handgelenk wie die offene Hand (gleiche Farbe wie der Unterarm an der gemeinsamen Kante)
        offen = np.clip((-(N @ ZO.hand_dors[-1]) - 0.1) / 0.5, 0, 1)
        ua = ZO.J['hand_r'] - ZO.J['unterarm_r']; ua = ua / np.linalg.norm(ua)
        g = smooth01(((P - ZO.J['hand_r']) @ ua - 0.006) / 0.030)          # entlang des Arms ab der Handgelenksebene
        return offen + (faust - offen) * g
    for nd in js['nodes']:
        if nd['name'] == 'koerper_roh': continue
        prims = []
        for pr in js['meshes'][nd['mesh']]['primitives']:
            m = js['materials'][pr['material']]
            Pp = acc(pr['attributes']['POSITION']).astype(float); Np = acc(pr['attributes']['NORMAL']).astype(float)
            Fp = acc(pr['indices']).reshape(-1, 3).astype(np.int64)
            if m['name'] == 'haut':
                # Hautteile aus Sculta (Schwertfaust): dieselben Punktfarben wie die übrige Haut, mit eigenen Normalen
                Pw = Pp + np.array(nd.get('translation', [0, 0, 0]), float)
                Ps = np.stack([Pw[:, 0], -Pw[:, 2], Pw[:, 1]], 1); Ns = np.stack([Np[:, 0], -Np[:, 2], Np[:, 1]], 1)
                if nd['name'] == 'hand_r_griff' and 'hand_r' in teile and 'unterarm_r' in teile:
                    # Handgelenk der Faust auf die Haut von offener Hand/Unterarm legen (dort gleiche Haltung), weich bis
                    # 2 cm in die Hand; hinter der Handgelenksebene 2 mm unter die Unterarmhaut -> kein Spalt, keine Kante
                    Fh = np.vstack([teile['hand_r'], teile['unterarm_r']]); u_ = np.linspace(0, 1, 5)
                    bc = np.array([(a1, b1, 1 - a1 - b1) for a1 in u_ for b1 in u_ if a1 + b1 <= 1 + 1e-9])
                    Sh = np.einsum('kj,fjd->fkd', bc, Vg[Fh]).reshape(-1, 3); Sn = np.einsum('kj,fjd->fkd', bc, Ng[Fh]).reshape(-1, 3)
                    Sn /= np.linalg.norm(Sn, axis=1, keepdims=True) + 1e-20
                    dq, jq = cKDTree(Sh).query(Ps); Q_ = Sh[jq]; NQ = Sn[jq]
                    ua_ = np.array(_G['hand_r']) - np.array(_G['unterarm_r']); ua_ /= np.linalg.norm(ua_)
                    sa = (Ps - np.array(_G['hand_r'])) @ ua_ - 0.004            # Abstand zur Handgelenksebene, + zur Hand
                    w_ = (1 - smooth01((sa - 0.003) / 0.017)) * (dq < 0.012)
                    tief = 0.002 * smooth01(-sa / 0.004)
                    Ps = Ps + (Q_ - NQ * tief[:, None] - Ps) * w_[:, None]
                    Ns = Ns * (1 - w_[:, None]) + NQ * w_[:, None]; Ns /= np.linalg.norm(Ns, axis=1, keepdims=True) + 1e-20
                    tr_ = np.array(nd.get('translation', [0, 0, 0]), float)
                    Pp = np.stack([Ps[:, 0], Ps[:, 2], -Ps[:, 1]], 1) - tr_; Np = np.stack([Ns[:, 0], Ns[:, 2], -Ns[:, 1]], 1)
                    print('teile: Schwertfaust am Handgelenk angelegt (%d Punkte, größte Verschiebung %.1f mm)' % (int((w_ > 0.01).sum()), (dq * w_).max() * 1000))
                ZO.netz_setzen(Ps, Ns); ZO.hand_rot = faust_rot if nd['name'] == 'hand_r_griff' else None
                Cp = punktfarben(Ps)
                if nd['name'] == 'hand_r_griff' and 'unterarm_r' in teile:
                    # am Handgelenk die Farbe des Unterarms übernehmen (die Faust taucht dort aus der Unterarmhaut auf)
                    iu = np.unique(teile['unterarm_r']); du, ju = cKDTree(Vg[iu]).query(Ps)
                    wu = smooth01((0.014 - du) / 0.012)[:, None]
                    Cp[:, :3] = np.round(Cp[:, :3] * (1 - wu) + Cg[iu][ju, :3] * wu).astype(np.uint8)
                prims.append((Pp, Np, Fp, mi['haut'], Cp))
                ZO.netz_setzen(Vg, Ng); ZO.hand_rot = None
                continue
            if m['name'] not in mi:
                mi[m['name']] = len(materials); materials.append({k2: v for k2, v in m.items() if k2 != 'extras'})
            prims.append((Pp, Np, Fp, mi[m['name']]))
        knoten.append((nd['name'], np.array(nd.get('translation', [0, 0, 0]), float), prims))
        stat[nd['name']] = sum(len(p[2]) for p in prims)
    knoten.sort(key=lambda k_: k_[0])
    glb_schreiben(ziel, knoten, materials)
    for k_ in sorted(stat): print('- %s: F=%d' % (k_, stat[k_]))
    print('teile: gesamt %d Dreiecke, %d Teile' % (sum(stat.values()), len(stat)))


if __name__ == '__main__':
    main(sys.argv[1], sys.argv[2])
