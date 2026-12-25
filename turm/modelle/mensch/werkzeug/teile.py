# Nahtloser Körper: aus dem von Sculta vereinigten Rohnetz `koerper_roh` (alle Regionshäute + Ohren + Lippen,
# Nasenlöcher ausgeschnitten) wird EIN Netz gemacht und erst danach in die Teile zerlegt.
#   1) Rohnetz verschweißen
#   2) dichteabhängige Reduktion: Gesicht, Ohren, Hände und Zehen werden vor der QEM-Reduktion (pyfqmr) räumlich
#      vergrößert (umkehrbare radiale Verzerrung) und danach zurückverzerrt -> dort bleiben mehr Dreiecke
#   3) Loop-Unterteilung des ganzen Netzes (glatt, ×4 Dreiecke), leichte Taubin-Glättung (Knickzonen stärker)
#   4) Normalen am ganzen Netz
#   5) Zerlegen an den Gelenkebenen aus daten/teile.json: jeder Schnittpunkt wird genau EINMAL berechnet und von
#      beiden Nachbarteilen benutzt -> identische Randpunkte und Normalen, keine Naht. Schnittöffnungen bekommen
#      eine (verdeckte) Kappe, jedes Teil bleibt geschlossen.
#   6) Kopf: Lippenrot, Mundspalte und Nasenloch-Inneres als eigene Materialien, entlang glatter Kurven geschnitten
#   7) GLB schreiben: Körperteile + die übrigen Sculta-Teile (Augen, Nägel, Griffhand) unverändert
# Aufruf: teile.py roh.glb ziel.glb
import os, sys, json, struct
import numpy as np
from scipy.spatial import cKDTree
import pyfqmr

WERKZEUG = os.path.dirname(os.path.abspath(__file__))
DATEN = os.path.join(WERKZEUG, 'daten')
ZIEL_DREIECKE = int(os.environ.get("KOERPER_BASIS", "37000"))   # vor der Unterteilung (danach ×4)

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
LUPEN = [((0.0, -0.045, 1.675), 0.130, 1.45),      # ganzer Kopf
         ((0.0, -0.125, 1.625), 0.060, 2.10),      # Gesicht (Augen, Nase, Mund)
         ((0.0, -0.160, 1.600), 0.026, 2.40),      # Mund/Nase noch feiner
         ((0.083, -0.057, 1.655), 0.030, 1.90), ((-0.083, -0.057, 1.655), 0.030, 1.90),   # Ohren
         ((0.034, -0.140, 1.669), 0.016, 1.70), ((-0.034, -0.140, 1.669), 0.016, 1.70),   # Lidränder
         ((0.500, -0.265, 1.085), 0.075, 1.45), ((-0.500, -0.265, 1.085), 0.075, 1.45),   # Hände
         ((0.240, -0.180, 0.018), 0.050, 1.35), ((-0.240, -0.180, 0.018), 0.050, 1.35)]   # Zehen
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

def geschuetzt_maske(P):
    """Bereiche, deren Knicke gewollt sind: Gesicht, Ohren, Hände, Füße, Nabel, Brustwarzen"""
    gesicht = (P[:, 2] > 1.55) & (P[:, 1] < -0.03) & ~((P[:, 2] < 1.585) & (P[:, 1] > -0.125))   # Unterkiefer/Hals frei
    ohr = (np.abs(np.abs(P[:, 0]) - 0.083) < 0.03) & (np.abs(P[:, 1] + 0.057) < 0.035) & (np.abs(P[:, 2] - 1.655) < 0.04)
    return (gesicht | ohr | (P[:, 2] > 1.62) | (np.abs(P[:, 0]) > 0.40) | (P[:, 2] < 0.13) |
            ((np.abs(P[:, 0]) < 0.02) & (np.abs(P[:, 2] - 1.062) < 0.02)) |
            ((np.abs(np.abs(P[:, 0]) - 0.093) < 0.015) & (np.abs(P[:, 2] - 1.30) < 0.015)))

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
    if nur is not None: w = nur.astype(float)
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

def gesicht_glaetten(V, F, fit=0.004, runden=2, lippen=False):
    """Gesicht/Schädel: Schichtstufen des Sculta-Rasters (waagrechte Bänder auf Stirn und Wangen) mit lokaler
    Flächenanpassung entfernen. Lidränder, Lippen, Nasenlöcher/Nasenflügel und Ohren bleiben ausgenommen."""
    x, y, z = V[:, 0], V[:, 1], V[:, 2]
    def ell(c, r):
        return np.sqrt(((np.abs(x) - c[0]) / r[0]) ** 2 + ((y - c[1]) / r[1]) ** 2 + ((z - c[2]) / r[2]) ** 2)
    schutz = np.minimum.reduce([
        ell((0.034, -0.143, 1.669), (0.020, 0.022, 0.013)),          # Augen/Lidränder
        ell((0.0, -0.160, 1.598), (0.030, 0.025, 0.016)),            # Lippen/Mund
        ell((0.010, -0.160, 1.618), (0.020, 0.025, 0.011)),          # Nasenlöcher/Nasenflügel
        ell((0.083, -0.057, 1.655), (0.030, 0.035, 0.042)),          # Ohren
    ])
    w = np.clip((schutz - 1.0) / 0.6, 0, 1) * np.clip((z - 1.53) / 0.02, 0, 1)
    if lippen:   # zweiter, feiner Durchgang nur für Lippen/Kinn/Philtrum; geschützt bleibt nur die Mundspalte selbst
        spalte = ell((0.0, -0.160, 1.5962), (0.024, 0.03, 0.0012))
        nase = ell((0.010, -0.160, 1.618), (0.016, 0.02, 0.008))
        mundzone = ell((0.0, -0.160, 1.592), (0.035, 0.03, 0.030))
        w = np.clip((spalte - 1.0) / 0.8, 0, 1) * np.clip((nase - 1.0) / 0.8, 0, 1) * np.clip((1.0 - mundzone) / 0.3, 0, 1)
    zone = np.where(w > 0)[0]
    print('teile: Gesichtsglättung an %d Punkten (fit %.1f mm)' % (len(zone), fit * 1000))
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

MUND_Z = lambda x: np.full_like(x, 1.5962)
def mundlinie(V):
    """tatsächliche Lippen-Berührungslinie z0(x) im Netz suchen (je 1 mm breitem x-Streifen der hinterste Punkt der
    Mundpartie) und glatt annähern; Rinne und dunkle Mundspalte folgen dieser Linie statt einer festen Höhe"""
    m = (np.abs(V[:, 0]) < 0.019) & (np.abs(V[:, 2] - 1.5962) < 0.004) & (V[:, 1] < -0.145)
    P = V[m]; xs = []; zs = []
    for x0 in np.arange(-0.018, 0.0181, 0.001):
        k = np.abs(P[:, 0] - x0) < 0.0006
        if k.sum() < 3: continue
        q = P[k]; j = np.argmax(q[:, 1])          # am weitesten hinten (größtes y)
        xs.append(x0); zs.append(q[j, 2])
    if len(xs) < 6: return MUND_Z
    xs = np.array(xs); zs = np.array(zs)
    X = np.abs(xs)                                   # symmetrisch: z0 = a + b x^2 + c x^4
    c = np.polyfit(X ** 2, zs, 2)
    print('teile: Mundlinie z0(0)=%.4f, Rand %.4f' % (np.polyval(c, 0), np.polyval(c, 0.019 ** 2)))
    return lambda x: np.polyval(c, np.minimum(x * x, 0.019 ** 2))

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
        scharf = ((np.abs(x) > 0.40) | (z < 0.13) |                                             # Hände, Füße
                  ((np.abs(np.abs(x) - 0.083) < 0.03) & (np.abs(y + 0.057) < 0.035) & (np.abs(z - 1.655) < 0.04)) |   # Ohren
                  ((np.abs(np.abs(x) - 0.034) < 0.022) & (np.abs(z - 1.669) < 0.014) & (y < -0.11)) |              # Lider
                  ((np.abs(x) < 0.026) & (np.abs(z - 1.598) < 0.006) & (y < -0.14)) |                            # Mundspalte
                  ((np.abs(x) < 0.026) & (np.abs(z - 1.618) < 0.008) & (y < -0.14)))                             # Nasenlöcher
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

MLS_STELLEN = [((0.333, -0.060, 1.298), 0.036, 0.016),   # Ellbogen innen: Ende der Bizepssehne an der Gelenkebene
               ((0.346, 0.012, 1.252), 0.030, 0.012),    # Ellbogen hinten (Olekranon) an der Gelenkebene
               ((0.315, -0.006, 1.238), 0.025, 0.012),   # Ellbogen innen unten
               ((0.0, -0.080, 1.483), 0.022, 0.012),     # Drosselgrube (an der Grenze Hals/Rumpf)
               ((0.192, -0.066, 1.425), 0.036, 0.030),   # vordere Achselfalte (Knickkante Schulter -> Achsel), entlang der Falte
               ((0.186, -0.054, 1.400), 0.032, 0.026),
               ((0.183, -0.034, 1.380), 0.022, 0.014),
               ((0.178, -0.014, 1.368), 0.022, 0.012),
               ((0.250, -0.002, 1.460), 0.026, 0.012),   # Schulterwölbung oben-hinten
               ((0.045, -0.112, 1.718), 0.030, 0.016)]   # Stirn über der Braue (Kante auf Brauenhöhe)
# Grate, die eine quadratische Anpassung nicht wegnimmt: lokal reiner Laplace (Mitte, Radius, Schritte)
LAPLACE_STELLEN = [((0.189, -0.060, 1.412), 0.045, 100), ((0.050, -0.100, 1.716), 0.035, 40),
                   ((0.209, -0.062, 0.516), 0.018, 25),                       # Knubbel außen über dem Knie
                   ((0.0, -0.14, 0.875), 0.030, 12), ((0.0, -0.15, 0.915), 0.030, 12),   # Mittellinie Unterbauch (nach dem
                   ((0.0, -0.155, 0.955), 0.030, 12), ((0.0, -0.158, 0.995), 0.030, 10),  # Neuvernetzen nur noch leicht)
                   ((0.0064, -0.1650, 1.6172), 0.0055, 8)]                    # Rand der Nasenlöcher   # vordere Achselfalte: heller Grat über der Schulter zur Achsel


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

def mitte_glaetten(V, F, breite=0.006, fit=0.005):
    """Naht der Spiegelhälften (x=0): dort entstehen bei der Hälftenreduktion lange Dreiecke -> senkrechte Linie
    auf Brustbein, Kinn, Philtrum. Lokale Flächenanpassung quer über die Mittellinie (Nasenrücken bleibt)."""
    x, y, z = V[:, 0], V[:, 1], V[:, 2]
    w = np.clip(1 - np.abs(x) / breite, 0, 1)
    nase = (z > 1.608) & (z < 1.705) & (y < -0.14)
    spalte = (np.abs(z - 1.5962) < 0.003) & (y < -0.14)
    w[nase | spalte | (z < 0.13)] = 0
    zone = np.where(w > 0)[0]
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
    print('teile: Mittellinie geglättet an %d Punkten' % len(zone))
    return Vn

# Knäuel aus der Vereinigung (sub-mm, umgeklappte Dreiecke): neu vernetzen, dann lokal glätten
KNAEUEL = [((0.0, -0.077, 1.490), 0.011, 0.0013)]       # Drosselgrube


def knaeuel_weg(V, F):
    try:
        import pymeshlab as ml
    except ImportError:
        return V, F
    for (c, r, kl) in KNAEUEL:
        c = np.array(c)
        zv = np.linalg.norm(V - c, axis=1) < r
        sel = zv[F].all(1).astype(float)
        ms = ml.MeshSet(); ms.add_mesh(ml.Mesh(vertex_matrix=V, face_matrix=F.astype(np.int32), f_scalar_array=sel))
        ms.compute_selection_by_condition_per_face(condselect='fq > 0.5')
        ms.meshing_isotropic_explicit_remeshing(iterations=10, adaptive=False, selectedonly=True,
                                                targetlen=ml.PureValue(kl), featuredeg=170, checksurfdist=False,
                                                splitflag=True, collapseflag=True, swapflag=True, smoothflag=True,
                                                reprojectflag=False)
        m = ms.current_mesh(); n0 = len(F)
        V = m.vertex_matrix().astype(float); F = m.face_matrix().astype(np.int64)
        d = np.linalg.norm(V - c, axis=1)
        w = np.clip((r + 0.003 - d) / 0.004, 0, 1)
        V = taubin(V, F, w, schritte=12, lam=0.6, mu=0.0)
        print('teile: Knäuel bei %s neu vernetzt %d -> %d Dreiecke' % (tuple(c), n0, len(F)))
    return V, F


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


def mund_neuvernetzen(V, F, ziel=0.0010):
    """Lippen bis Kinn gleichmaessig neu vernetzen (isotrop, Kantenlaenge ~1 mm): nimmt die langen schmalen
    Dreiecke an der Mundspalte, die als senkrechte Rillen/Kamm sichtbar waren"""
    try:
        import pymeshlab as ml
    except ImportError:
        print('teile: pymeshlab fehlt, Mund nicht neu vernetzt'); return V, F
    c = np.array([0.0, -0.155, 1.592]); r = np.array([0.034, 0.03, 0.024])
    zv = ((((V - c) / r) ** 2).sum(1) < 1) & (V[:, 1] < -0.125)
    sel = zv[F].all(1).astype(float)
    ms = ml.MeshSet(); ms.add_mesh(ml.Mesh(vertex_matrix=V, face_matrix=F.astype(np.int32), f_scalar_array=sel))
    ms.compute_selection_by_condition_per_face(condselect='fq > 0.5')
    ms.meshing_isotropic_explicit_remeshing(iterations=10, adaptive=False, selectedonly=True,
                                            targetlen=ml.PureValue(ziel), featuredeg=60, checksurfdist=True,
                                            maxsurfdist=ml.PureValue(0.0002), splitflag=True, collapseflag=True,
                                            swapflag=True, smoothflag=True, reprojectflag=True)
    m = ms.current_mesh()
    V2 = m.vertex_matrix().astype(float); F2 = m.face_matrix().astype(np.int64)
    print('teile: Mund neu vernetzt %d -> %d Dreiecke' % (len(F), len(F2)))
    return V2, F2


def spalte_kaemmen(V, F, runden=20, lam=0.5):
    """Sägezahn an der Lippenfuge: senkrechte Rillen auf den Rinnenwänden und der Unterlippenkante (aus der alten
    Fläche). Glättung nur in Zeilenrichtung (x): jede Kante zählt nach ihrem x-Anteil, senkrechte Kanten fast nicht.
    Damit verschwinden senkrechte Zacken, das Querprofil der Rinne (Verlauf in z) bleibt."""
    V = V.copy()
    dz = V[:, 2] - MUND_Z(V[:, 0])
    w = (np.clip((0.0225 - np.abs(V[:, 0])) / 0.003, 0, 1) * np.clip((V[:, 1] + 0.140) / -0.004, 0, 1)
         * np.clip((0.0035 - np.abs(dz + 0.0008)) / 0.0012, 0, 1))
    E = np.r_[F[:, [0, 1]], F[:, [1, 2]], F[:, [2, 0]]]
    E = np.unique(np.sort(E, 1), axis=0)
    zone = w > 0
    E = E[zone[E[:, 0]] | zone[E[:, 1]]]
    for _ in range(runden):
        d = V[E[:, 1]] - V[E[:, 0]]
        ke = (d[:, 0] ** 2 / ((d ** 2).sum(1) + 1e-30)) ** 2
        S = np.zeros_like(V); K = np.zeros(len(V))
        np.add.at(S, E[:, 0], ke[:, None] * d); np.add.at(S, E[:, 1], -ke[:, None] * d)
        np.add.at(K, E[:, 0], ke); np.add.at(K, E[:, 1], ke)
        L = S / np.maximum(K, 1e-12)[:, None]
        Nv = normalen(V, F)[zone]
        Ln = (L[zone] * Nv).sum(1)                       # nur entlang der Normalen: kein Gleiten auf der Fläche,
        V[zone] += (lam * w[zone] * Ln)[:, None] * Nv    # Spaltlage und Rinnenprofil bleiben
    print('teile: Lippenfuge in Zeilenrichtung geglättet an %d Punkten' % zone.sum())
    return V


def spalte_teilen(V, F):
    """Kanten im Mundbereich, die die Spaltlinie kreuzen, genau auf der Linie teilen (beide Nachbardreiecke mit, das Netz
    bleibt geschlossen). Das Spaltfeld |dz| - h hat auf der Linie einen Knick; ohne Punkt dort verfehlt der Schnitt
    Kanten, die das ganze schmale Band überspannen -> Kerben/Zacken in der dunklen Spalte."""
    dz = V[:, 2] - MUND_Z(V[:, 0])
    nah = np.abs(dz) < 1e-7
    V = V.copy(); V[nah, 2] += 2e-7; dz[nah] += 2e-7
    E = np.r_[F[:, [0, 1]], F[:, [1, 2]], F[:, [2, 0]]]
    Es = np.sort(E, 1); Eu, inv = np.unique(Es, axis=0, return_inverse=True); inv = inv.ravel()
    m = 0.5 * (V[Eu[:, 0]] + V[Eu[:, 1]])
    kreuz = ((dz[Eu[:, 0]] * dz[Eu[:, 1]]) < 0) & (np.abs(m[:, 0]) < 0.0180) & (m[:, 1] < -0.135) & (np.abs(m[:, 2] - 1.5962) < 0.004)
    idx = np.full(len(Eu), -1); ke = np.where(kreuz)[0]
    d0 = dz[Eu[ke, 0]]; d1 = dz[Eu[ke, 1]]; t = d0 / (d0 - d1)
    P = V[Eu[ke, 0]] + t[:, None] * (V[Eu[ke, 1]] - V[Eu[ke, 0]])
    idx[ke] = len(V) + np.arange(len(ke)); V = np.vstack([V, P])
    sp = idx[inv].reshape(3, -1).T                 # je Dreieck: neuer Punkt auf Kante (0,1), (1,2), (2,0) oder -1
    neu = []
    for f, e in zip(F, sp):
        k = (e >= 0).sum()
        if k == 0: neu.append(f); continue
        if k == 1:
            i = int(np.argmax(e >= 0)); a, b, c = f[i], f[(i + 1) % 3], f[(i + 2) % 3]; p_ = e[i]
            neu += [(a, p_, c), (p_, b, c)]; continue
        if k == 2:
            # gemeinsamer Punkt a der beiden geteilten Kanten
            i = [j for j in range(3) if e[j] >= 0 and e[(j + 2) % 3] >= 0][0]
            a, b, c = f[i], f[(i + 1) % 3], f[(i + 2) % 3]; p_ = e[i]; q = e[(i + 2) % 3]
            neu += [(a, p_, q), (p_, b, c), (p_, c, q)]; continue
        neu.append(f)
    print('teile: Spaltlinie: %d Kanten geteilt' % len(ke))
    return V, np.array(neu, dtype=np.int64)


def umklapper_weg(V, F, grad=100.0, runden=40):
    """Letzter Durchgang: umgeklappte Dreiecke (Kantenwinkel > grad, z. B. Halsgrube, Mundwinkel) lokal
    entspannen, bis keine mehr da sind; Hände/Füße (Fingerspalten) ausgenommen"""
    V = V.copy()
    E = np.sort(np.r_[F[:, [0, 1]], F[:, [1, 2]], F[:, [2, 0]]], 1); fi = np.tile(np.arange(len(F)), 3)
    o = np.lexsort(E.T[::-1]); E = E[o]; fi = fi[o]; same = (E[1:] == E[:-1]).all(1)
    a = fi[:-1][same]; b = fi[1:][same]
    nb = np.r_[F[:, [0, 1]], F[:, [1, 2]], F[:, [2, 0]], F[:, [1, 0]], F[:, [2, 1]], F[:, [0, 2]]]
    deg = np.bincount(nb[:, 0], minlength=len(V)).astype(float)
    frei = ~((np.abs(V[:, 0]) > 0.40) | (V[:, 2] < 0.13))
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
    return V


def mund_einrasten(V, F):
    """Punkte an der Mundspalte genau auf die Spaltlinie z0 bzw. die Bandränder z0 ± Halbhöhe schieben (in z, nur vorn
    am Mund): Rinne und dunkles Band laufen dann entlang vorhandener Kantenzüge statt im Zickzack durch Dreiecke"""
    Eu, _, _ = kanten(F)
    L = np.linalg.norm(V[Eu[:, 0]] - V[Eu[:, 1]], axis=1)
    le = np.zeros(len(V)); ne = np.zeros(len(V))
    np.add.at(le, Eu.ravel(), np.repeat(L, 2)); np.add.at(ne, Eu.ravel(), 1); le /= np.maximum(ne, 1)
    x = V[:, 0]; z = V[:, 2]
    vorn = (V[:, 1] < -0.140) & (np.abs(x) < 0.0170)
    V = V.copy(); anz = 0
    for (zl, k) in ((1.5962, 0.45), (1.5962 + 0.0011, 0.3), (1.5962 - 0.0011, 0.3)):
        h = 0.0011 if zl != 1.5962 else 0.0
        ziel = np.where(zl > 1.5962, 1.5962 + h * np.sqrt(np.clip(1 - (x / 0.02) ** 2, 0, 1)),
                        np.where(zl < 1.5962, 1.5962 - h * np.sqrt(np.clip(1 - (x / 0.02) ** 2, 0, 1)), 1.5962))
        m = vorn & (np.abs(z - ziel) < k * le)
        if zl == 1.5962: fest = m.copy()
        else: m &= ~fest
        V[m, 2] = ziel[m]; anz += m.sum()
    print('teile: %d Punkte an der Mundspalte eingerastet' % anz)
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
        gesicht = (P[:, 2] > 1.55) & (P[:, 1] < -0.03)
        ohr = (np.abs(np.abs(P[:, 0]) - 0.083) < 0.03) & (np.abs(P[:, 1] + 0.057) < 0.035) & (np.abs(P[:, 2] - 1.655) < 0.04)
        geschuetzt = (gesicht | ohr | (P[:, 2] > 1.62) | (np.abs(P[:, 0]) > 0.40) | (P[:, 2] < 0.13) |
                      ((np.abs(P[:, 0]) < 0.02) & (np.abs(P[:, 2] - 1.062) < 0.02)) |                       # Nabel
                      ((np.abs(np.abs(P[:, 0]) - 0.093) < 0.015) & (np.abs(P[:, 2] - 1.30) < 0.015)))       # Brustwarzen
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
        if t * L < 2e-6: netz.reg[key] = lo; return lo          # Schnitt fällt auf eine Ecke: Ecke selbst nehmen
        if (1 - t) * L < 2e-6: netz.reg[key] = hi; return hi    # (sonst entartete Splitter-Dreiecke)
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
LIPPE = None
def lippen_polygon():
    import re
    txt = open(os.path.join(WERKZEUG, '..', 'koerper.sculta')).read()
    m = re.search(r'^_lippenform = extrude2d\(\[(.*?)\]', txt, re.M)
    pts = np.array([[float(a), float(b)] for a, b in re.findall(r'\(([-0-9.]+), ([-0-9.]+)\)', m.group(1))])
    return pts
def feld_polygon(pts, z0, ymax):
    A = pts; B = np.roll(pts, -1, 0)
    def f(P):
        q = np.c_[P[:, 0], P[:, 2] - z0]
        # Abstand zu den Kanten
        AB = B - A
        t = np.clip(((q[:, None, :] - A[None]) * AB[None]).sum(2) / (AB ** 2).sum(1)[None], 0, 1)
        C = A[None] + t[:, :, None] * AB[None]
        d = np.sqrt(((q[:, None, :] - C) ** 2).sum(2)).min(1)
        # innen? (gerade/ungerade)
        x, y = q[:, 0][:, None], q[:, 1][:, None]
        cond = ((A[None, :, 1] > y) != (B[None, :, 1] > y))
        xs = A[None, :, 0] + (y - A[None, :, 1]) * (B[None, :, 0] - A[None, :, 0]) / (B[None, :, 1] - A[None, :, 1] + 1e-30)
        inside = (cond & (x < xs)).sum(1) % 2 == 1
        s = np.where(inside, -d, d)
        return np.where(P[:, 1] < ymax, s, np.abs(s) + 0.01)
    return f
def rot_zyx(ax, ay, az):
    ax, ay, az = np.radians([ax, ay, az])
    Rx = np.array([[1, 0, 0], [0, np.cos(ax), -np.sin(ax)], [0, np.sin(ax), np.cos(ax)]])
    Ry = np.array([[np.cos(ay), 0, np.sin(ay)], [0, 1, 0], [-np.sin(ay), 0, np.cos(ay)]])
    Rz = np.array([[np.cos(az), -np.sin(az), 0], [np.sin(az), np.cos(az), 0], [0, 0, 1]])
    return Rz @ Ry @ Rx
def feld_nasenloch(rad, c, rot, skal):
    R = rot_zyx(*rot); rad = np.array(rad); c = np.array(c); skal = np.array(skal)
    cm = c * np.array([-1, 1, 1]); Rm = np.diag([-1, 1, 1]) @ R @ np.diag([-1, 1, 1])
    def f(P):
        out = []
        for (cc, RR) in ((c, R), (cm, Rm)):
            q = ((P - cc) / skal) @ RR
            out.append(np.sqrt(((q / rad) ** 2).sum(1)) - 1.0)
        return np.minimum(out[0], out[1]) * rad.min()
    return f

# ------------------------------------------------------------------ 7) GLB schreiben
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
        for (Vg, Ng, F, mi) in prims:
            if len(F) == 0: continue
            pa = add(Vg.astype(np.float32), 34962, 5126, 'VEC3', True)
            na = add(Ng.astype(np.float32), 34962, 5126, 'VEC3')
            ia = add(F.astype(np.uint32).ravel(), 34963, 5125, 'SCALAR')
            ps.append(dict(attributes=dict(POSITION=pa, NORMAL=na), indices=ia, material=mi, mode=4))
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

# ================================================================== Hauptteil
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
    ROH = os.environ.get('KOERPER_ROH', '0') == '1'   # 1: Rohnetz direkt (ohne Reduktion/Unterteilung)
    if not ROH: V, F = reduzieren(V, F, ZIEL_DREIECKE)
    Eu, _, cnt = kanten(F)
    print('teile: reduziert auf %d Dreiecke (offene Kanten %d, nicht-mannigfaltig %d)' % (len(F), (cnt == 1).sum(), (cnt > 2).sum()))
    if not ROH:
        V = knick_glaetten(V, F, 12.0, 0.018, 3, 'grob')
        V, F = loop(V, F)
    # Taubin: überall sehr leicht, in Knickzonen (Halsansatz, Schulterkuppe vorn, Mund/Nase) stärker
    zon = json.load(open(os.path.join(DATEN, 'glaettzonen.json'))) if os.path.exists(os.path.join(DATEN, 'glaettzonen.json')) else []
    V = mls_glaetten(V, F, 0.016, 0.009, int(os.environ.get('KOERPER_MLS', '3')))
    V = gesicht_glaetten(V, F, float(os.environ.get('KOERPER_GFIT', '0.009')), int(os.environ.get('KOERPER_GRUNDEN', '3')))
    V = naht_glaetten(V, F, 0.016, int(os.environ.get('KOERPER_NAHT', '24')))
    V = taubin(V, F, np.full(len(V), 0.15), schritte=int(os.environ.get('KOERPER_TAUBIN', '4')))
    wz = np.clip(zonen_gewicht(V, [(z['c'], z['r'], z['s']) for z in zon]), 0, 1)
    V = taubin(V, F, wz, schritte=10)
    V = knick_glaetten(V, F, 8.0, 0.012, int(os.environ.get('KOERPER_KNICK', '3')), 'fein')
    if os.environ.get('KOERPER_KNAEUEL', '1') == '1': V, F = knaeuel_weg(V, F)
    if os.environ.get('KOERPER_MITTE_NETZ', '1') == '1':
        V, F = box_neuvernetzen(V, F, (-0.035, -0.30, 0.86), (0.035, -0.06, 1.06), 0.006, 'Mittellinie Unterbauch')
    V = mitte_glaetten(V, F)
    V = stellen_glaetten(V, F)
    V = falten_reparieren(V, F)
    if os.environ.get('KOERPER_MUNDNETZ', '1') == '1': V, F = mund_neuvernetzen(V, F, float(os.environ.get('KOERPER_MUNDKANTE', '0.0007')))
    if os.environ.get('KOERPER_MUNDRASTEN', '0') == '1': V = mund_einrasten(V, F)
    # Mundspalte als weiche Rinne (geschlossener Mund): Punkte entlang der Lippenlinie leicht nach innen
    N0 = normalen(V, F)
    N0 = normalen_raeumlich(V, F, N0, 0.004, nur=(np.abs(V[:, 0]) < 0.03) & (V[:, 1] < -0.13) & (np.abs(V[:, 2] - 1.596) < 0.015))   # glatte Schieberichtung für die Rinne (sonst Sägezahn an der Lippenfuge)
    global MUND_Z
    if os.environ.get('KOERPER_MUNDLINIE', '0') == '1': MUND_Z = mundlinie(V)
    x = V[:, 0]; dz = V[:, 2] - MUND_Z(V[:, 0])
    vorn = np.clip((-0.135 - V[:, 1]) / 0.01, 0, 1)
    quer = np.clip(1 - (x / 0.0215) ** 2, 0, 1) ** 1.5
    tief = 0.0010 * np.exp(-(dz / 0.0014) ** 2) * quer * vorn
    V = V - N0 * tief[:, None]
    V = gesicht_glaetten(V, F, 0.0030, 4, lippen=True)
    if os.environ.get('KOERPER_KAMM', '1') == '1': V = spalte_kaemmen(V, F)
    if os.environ.get('KOERPER_UMKLAPPER', '1') == '1': V = umklapper_weg(V, F)   # nach der Rinne: nimmt die Zacken an der Mundspalte
    if os.environ.get('KOERPER_SPALTE_TEILEN', '1') == '1': V, F = spalte_teilen(V, F)
    N = normalen(V, F)
    N = normalen_raeumlich(V, F, N, float(os.environ.get('KOERPER_NRAD', '0.006')))
    # Kopf (ohne Ohren): mit kleinem Radius, nimmt die Facetten, Formen (Lider, Nase, Lippen) bleiben
    ohr = (np.abs(np.abs(V[:, 0]) - 0.083) < 0.03) & (np.abs(V[:, 1] + 0.057) < 0.035) & (np.abs(V[:, 2] - 1.655) < 0.04)
    N = normalen_raeumlich(V, F, N, float(os.environ.get('KOERPER_NRAD_KOPF', '0.0022')), nur=(V[:, 2] > 1.53) & ~ohr)
    print('teile: unterteilt %d Dreiecke' % len(F))
    if os.environ.get('KOERPER_DUMP'): np.savez(os.environ['KOERPER_DUMP'] + '_vor.npz', V=V, F=F)
    if os.environ.get('KOERPER_EINRASTEN', '1') == '1':
        V = ebenen_einrasten(V, N, F, teile_laden())
        # Normalen nach dem Einrasten neu (sonst passen sie an der Schnittlinie nicht mehr zur Fläche)
        N = normalen(V, F)
        N = normalen_raeumlich(V, F, N, float(os.environ.get('KOERPER_NRAD', '0.006')))
        N = normalen_raeumlich(V, F, N, float(os.environ.get('KOERPER_NRAD_KOPF', '0.0022')), nur=(V[:, 2] > 1.53) & ~ohr)
        # Mittellinie Unterbauch (Nabel bis Schritt): Schattierung über 12 mm mitteln, die Form bleibt
        N = normalen_raeumlich(V, F, N, 0.012, nur=(np.abs(V[:, 0]) < 0.015) & (V[:, 1] < -0.05) & (V[:, 2] > 0.86) & (V[:, 2] < 1.04))
    if os.environ.get('KOERPER_DUMP'): np.savez(os.environ['KOERPER_DUMP'] + '_nach.npz', V=V, F=F)
    netz = Netz(V, N)
    TEILE = teile_laden()
    teile = {}
    for t in TEILE:
        Ft = F.copy()
        for (n, o) in t['planes']:
            fld, key = ebene_feld(n, o)
            Ft, _ = schneiden(netz, Ft, fld, key)
        teile[t['name']] = Ft
    # Kopf-Materialien
    mats_kopf = {}
    if 'kopf' in teile:
        Fk = teile['kopf']
        pts = lippen_polygon().copy()
        # Lippenrot auf die geformte Lippenkante: seitlich und unten (Unterlippe, Mundwinkel) etwas enger
        pts[:, 0] *= 0.80; pts[:, 1] *= np.where(pts[:, 1] < 0, 0.42, 0.95)
        lip, rest = schneiden(netz, Fk, feld_polygon(pts, 1.5962, -0.125), ('L',))
        # schmale, zu den Mundwinkeln auslaufende Spalte (Linse statt Balken)
        def _spalte(P):
            u = np.clip(1 - (P[:, 0] / 0.0172) ** 2, 0, 1)   # Spalte muss innerhalb des Lippenpolygons bleiben (sonst T-Stöße)
            return np.abs(P[:, 2] - MUND_Z(P[:, 0])) - 0.00065 * u ** 0.7 + 0.00003   # stetig (sonst offene Kanten am Mundwinkel)
        mund, lip = schneiden(netz, lip, _spalte, ('M',))
        _fn = feld_nasenloch((0.0016, 0.0045, 0.0015), (0.0064, -0.1625, 1.6188), (-30, 0, 28), (1.00, 0.70, 1.30))
        nase, rest = schneiden(netz, rest, lambda P: np.maximum(_fn(P), P[:, 2] - 1.6200), ('N',))   # keine Inseln außen am Nasenflügel
        mats_kopf = dict(haut=rest, lippen=lip, mundspalte=mund, nasenloch=nase)
    Vg, Ng = netz.P()
    # Materialien
    mat_def = {'haut': ((0.80, 0.58, 0.46), 0.55), 'lippen': ((0.76, 0.52, 0.46), 0.45),
               'mundspalte': ((0.36, 0.16, 0.14), 0.6), 'nasenloch': ((0.22, 0.10, 0.09), 0.7)}
    materials = []; mi = {}
    for nm, (c, r) in mat_def.items():
        mi[nm] = len(materials)
        materials.append(dict(name=nm, pbrMetallicRoughness=dict(baseColorFactor=[float(x) for x in srgb2lin(c)] + [1.0], metallicFactor=0.0, roughnessFactor=r)))
    knoten = []
    stat = {}
    for t in TEILE:
        name = t['name']; piv = np.round(np.array(t['pivot'], float) * 65536) / 65536   # Pivot auf 2^-16 m (15 µm)
        # Ortspunkte exakt: Weltpunkt erst auf float32 runden, dann den (in float32 exakten) Pivot abziehen ->
        # Ortspunkt + Pivot ergibt im Renderer bit-genau denselben Weltpunkt in beiden Nachbarteilen: keine Rasterspalte
        exakt = lambda W: s2g(W).astype(np.float32).astype(np.float64) - s2g(piv[None])[0]
        Ft = teile[name]
        gruppen0 = mats_kopf if name == 'kopf' else {'haut': Ft}
        ids = np.unique(np.vstack(list(gruppen0.values()))); loc = -np.ones(netz.n, np.int64); loc[ids] = np.arange(len(ids))
        Vl = Vg[ids]; Nl = Ng[ids]
        gruppen = mats_kopf if name == 'kopf' else {'haut': Ft}
        prims = []
        for mn, Fm in gruppen.items():
            prims.append((exakt(Vl), s2g(Nl), loc[Fm], mi[mn]))
        # Kappen (eigene Punkte, flache Normale)
        for (P, NN, T) in (kappen(Vg, Ft, Ng) if os.environ.get('KOERPER_KAPPEN', '1') == '1' else []):
            prims.append((exakt(P), s2g(NN), T, mi['haut']))
        # Kappen in das Haut-Primitiv einsortieren (weniger Primitive)
        haut = [p for p in prims if p[3] == mi['haut']]
        andere = [p for p in prims if p[3] != mi['haut']]
        Vh = []; Nh = []; Fh = []; o = 0
        for (a, b, c, _) in haut: Vh.append(a); Nh.append(b); Fh.append(c + o); o += len(a)
        prims = [(np.vstack(Vh), np.vstack(Nh), np.vstack(Fh), mi['haut'])] + andere
        knoten.append((name, s2g(piv[None])[0], prims))
        stat[name] = sum(len(p[2]) for p in prims)
    # übrige Sculta-Teile unverändert übernehmen
    for nd in js['nodes']:
        if nd['name'] == 'koerper_roh': continue
        prims = []
        for pr in js['meshes'][nd['mesh']]['primitives']:
            m = js['materials'][pr['material']]
            if m['name'] not in mi:
                mi[m['name']] = len(materials); materials.append({k2: v for k2, v in m.items() if k2 != 'extras'})
            prims.append((acc(pr['attributes']['POSITION']).astype(float), acc(pr['attributes']['NORMAL']).astype(float),
                          acc(pr['indices']).reshape(-1, 3).astype(np.int64), mi[m['name']]))
        knoten.append((nd['name'], np.array(nd.get('translation', [0, 0, 0]), float), prims))
        stat[nd['name']] = sum(len(p[2]) for p in prims)
    knoten.sort(key=lambda k_: k_[0])
    glb_schreiben(ziel, knoten, materials)
    for k_ in sorted(stat): print('- %s: F=%d' % (k_, stat[k_]))
    print('teile: gesamt %d Dreiecke, %d Teile' % (sum(stat.values()), len(stat)))

if __name__ == '__main__':
    main(sys.argv[1], sys.argv[2])
