# Ork-Späher, Kleidung: gemeinsame Werkzeuge (Ausgabe, Materialien, Hautproben, Hüllen, Riemen)
import os, sys, json, numpy as np
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import mess, werk
from scipy.spatial import cKDTree

out = []
def emit(s): out.append(s)
def fac(V, F, nd=4): return werk.fmt(V, F, nd)
def f4(x): return ("%.4f" % float(x)).rstrip('0').rstrip('.') if abs(float(x)) > 5e-5 else "0"
def pl(pts): return "[" + ",".join("(" + ",".join(f4(c) for c in p) + ")" for p in pts) + "]"
def smoothstep(a, b, x):
    t = np.clip((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t)
def norm(v): v = np.asarray(v, float); return v / (np.linalg.norm(v, axis=-1, keepdims=True) + 1e-15)

G = {k: np.array(v, float) for k, v in json.load(open(os.path.join(mess.ORK, 'gelenke.json'))).items()}
YC = -0.024                                   # Rumpfachse (x = 0, y = YC)

MAT = {}
def mat(name, col, rough=0.85, metal=0.0):
    MAT[name] = 'mat("%s", color=(%.3f,%.3f,%.3f), roughness=%.2f, metallic=%.2f)' % (name, col[0], col[1], col[2], rough, metal)
    return MAT[name]

# ---------------------------------------------------------------- Innenflächen der Körperteile (Schnittkappen, Überlappungen)
_DIRS = norm(np.array([[0.31, 0.62, 0.72], [-0.71, 0.13, -0.69], [0.58, -0.77, 0.27]]))
class Netz:
    """geschlossenes Netz für Innen-Tests (Strahl-Parität, Mehrheit aus drei Richtungen)"""
    def __init__(s, V, F):
        s.A = V[F[:, 0]]; s.e1 = V[F[:, 1]] - s.A; s.e2 = V[F[:, 2]] - s.A; s.lo = V.min(0); s.hi = V.max(0)
    def _n(s, p, d):
        pv = np.cross(d, s.e2); det = np.einsum('ij,ij->i', s.e1, pv)
        ok = np.abs(det) > 1e-16; inv = np.where(ok, 1 / np.where(ok, det, 1), 0)
        tv = p - s.A; u = np.einsum('ij,ij->i', tv, pv) * inv
        qv = np.cross(tv, s.e1); v = (qv @ d) * inv; t = np.einsum('ij,ij->i', s.e2, qv) * inv
        return int((ok & (u >= 0) & (v >= 0) & (u + v <= 1) & (t > 1e-9)).sum())
    def innen(s, Q):
        out = np.zeros(len(Q), bool)
        for i in np.nonzero(np.all((Q > s.lo - 1e-4) & (Q < s.hi + 1e-4), axis=1))[0]:
            out[i] = sum(s._n(Q[i], d) % 2 for d in _DIRS) >= 2
        return out
_HAUTTEILE = [n for n in mess.T if not any(t in n for t in ('naegel', 'augen', 'hauer')) and n != 'hand_r']
_NETZE = {}; _AUSSEN = {}
def aussen(name):
    """Maske der Dreiecke von name, die sichtbare Haut sind (nicht in einem anderen Teil liegen)."""
    if name in _AUSSEN: return _AUSSEN[name]
    V, F = mess.T[name]; A = V[F]; c = A.mean(1); fn = norm(np.cross(A[:, 1] - A[:, 0], A[:, 2] - A[:, 0]))
    q = c + fn * 0.0006; inn = np.zeros(len(F), bool)
    for m in _HAUTTEILE:
        if m == name: continue
        if m not in _NETZE: _NETZE[m] = Netz(*mess.T[m])
        N = _NETZE[m]; box = np.all((q > N.lo - 1e-3) & (q < N.hi + 1e-3), 1) & ~inn
        if box.any(): idx = np.nonzero(box)[0]; inn[idx[N.innen(q[idx])]] = True
    _AUSSEN[name] = ~inn
    return _AUSSEN[name]
def innen_koerper(Q, names=None):
    """Maske: Punkte innerhalb eines Körperteils (sichtbare Haut zählt, Innenflächen egal)"""
    m = np.zeros(len(Q), bool)
    for n in (names or _HAUTTEILE):
        if n not in _NETZE: _NETZE[n] = Netz(*mess.T[n])
        N = _NETZE[n]; box = np.all((Q > N.lo - 1e-3) & (Q < N.hi + 1e-3), 1) & ~m
        if box.any(): idx = np.nonzero(box)[0]; m[idx[N.innen(Q[idx])]] = True
    return m
def haut_tris(*names):
    return np.vstack([mess.T[n][0][mess.T[n][1][aussen(n)]] for n in names])

# ---------------------------------------------------------------- Hautproben (Punkte + Flächennormalen)
def proben(names, h=0.0022, seed=3):
    TR = haut_tris(*names)
    A = TR[:, 1] - TR[:, 0]; B = TR[:, 2] - TR[:, 0]
    N = np.cross(A, B); ar = np.linalg.norm(N, axis=1) / 2
    ok = ar > 1e-12; TR, A, B, N, ar = TR[ok], A[ok], B[ok], N[ok], ar[ok]
    N = N / (2 * ar[:, None])
    n = np.maximum(1, np.ceil(ar / (h * h))).astype(int)
    idx = np.repeat(np.arange(len(TR)), n)
    rg = np.random.default_rng(seed); u = rg.random(len(idx)); v = rg.random(len(idx))
    m = u + v > 1; u[m] = 1 - u[m]; v[m] = 1 - v[m]
    P = TR[idx, 0] + u[:, None] * A[idx] + v[:, None] * B[idx]
    P = np.vstack([P, TR.reshape(-1, 3)]); Nn = np.vstack([N[idx], np.repeat(N, 3, 0)])
    return P, Nn

class Haut:
    def __init__(self, names, h=0.0022):
        self.P, self.N = proben(names, h)
        self.kd = cKDTree(self.P)
    def abstand(self, Q):
        return self.kd.query(Q)[0]
    def heben(self, p, n, T=None, w=0.0, l=0.004, tief=0.04, hoch=0.06):
        """Größte Erhebung der Haut entlang n im Fußabdruck um p (Breite w quer zu T, Länge l entlang T)."""
        r = max(np.hypot(w / 2 + 0.004, l), tief, hoch) + 0.01
        ids = self.kd.query_ball_point(p, r)
        if not ids: return None
        q = self.P[ids] - p
        a = q @ n
        m = (a > -tief) & (a < hoch)
        if T is not None:
            B = np.cross(T, n)
            m &= (np.abs(q @ T) < l) & (np.abs(q @ B) < w / 2 + 0.003)
        else:
            m &= np.linalg.norm(q - a[:, None] * n, axis=1) < max(l, w / 2)
        return a[m].max() if m.any() else None

# ---------------------------------------------------------------- Polare Hüllen um die Rumpfachse
A_RUMPF = mess.Achse([(0, YC, 0.0), (0, YC, 2.0)], up=(1, 0, 0))
def polar_karte(names, zs, nt, extra=()):
    """r(z, th) um (0, YC): Körperquerschnitt (größter Radius) und zusätzliche Punktwolken (frühere Lagen)."""
    R, fr, th = mess.schnitt_karte(mess.tris(*names), A_RUMPF, zs, nt)
    R = np.nan_to_num(R, nan=0.0)
    dz = abs(zs[1] - zs[0]) if len(zs) > 1 else 0.01
    for W in extra:
        W = np.asarray(W).reshape(-1, 3)
        r = np.hypot(W[:, 0], W[:, 1] - YC); t = np.mod(np.arctan2(W[:, 1] - YC, W[:, 0]), 2 * np.pi)
        j = np.minimum((t / (2 * np.pi) * nt).astype(int), nt - 1)
        for i, z in enumerate(zs):
            m = np.abs(W[:, 2] - z) < dz * 0.75
            if m.any(): np.maximum.at(R[i], j[m], r[m])
    return R, th

def obere_huelle(x, y):
    """Kleinste konkave Funktion über den Punkten (x aufsteigend) – Stoff überbrückt Mulden."""
    P = list(zip(x, y)); H = []
    for p in P:
        while len(H) >= 2 and (H[-1][0] - H[-2][0]) * (p[1] - H[-2][1]) - (H[-1][1] - H[-2][1]) * (p[0] - H[-2][0]) >= 0: H.pop()
        H.append(p)
    hx = np.array([h[0] for h in H]); hy = np.array([h[1] for h in H])
    return np.interp(x, hx, hy)

# ---------------------------------------------------------------- Netze
def platte_aussen(P, t, innen_pkt, relief=None):
    """platte() mit Außenseite weg von innen_pkt (Normale je nach Gitterlauf gedreht)."""
    N = werk.normals_grid(P, wrap=False)
    c = P.reshape(-1, 3).mean(0)
    s = np.sign(((P - innen_pkt) * N).sum(-1).mean())
    if s < 0: P = P[:, ::-1].copy(); relief = None if relief is None else relief[:, ::-1].copy()
    return werk.platte(P, t, relief)

def riemen(path, nrm, w, h, closed=False, prof=8, ex=0.25):
    """Riemen mit veränderlicher Breite w (Skalar oder je Punkt), abgerundeter Rechteckquerschnitt."""
    path = np.asarray(path, float); nrm = np.asarray(nrm, float); n = len(path)
    w = np.broadcast_to(np.asarray(w, float), (n,)); h = np.broadcast_to(np.asarray(h, float), (n,))
    T = (np.roll(path, -1, 0) - np.roll(path, 1, 0)) if closed else np.gradient(path, axis=0)
    T = norm(T)
    Nn = norm(nrm - (nrm * T).sum(1, keepdims=True) * T); B = np.cross(T, Nn)
    ang = np.linspace(0, 2 * np.pi, prof * 2, endpoint=False)
    cx = np.sign(np.cos(ang)) * np.abs(np.cos(ang)) ** ex / 2; cy = np.sign(np.sin(ang)) * np.abs(np.sin(ang)) ** ex / 2
    P = path[:, None, :] + (cx[None, :] * w[:, None])[..., None] * B[:, None, :] + (cy[None, :] * h[:, None])[..., None] * Nn[:, None, :]
    nt = P.shape[1]; V = list(P.reshape(-1, 3)); F = []
    idx = lambda i, j: i * nt + (j % nt)
    for i in (range(n) if closed else range(n - 1)):
        i2 = (i + 1) % n
        for j in range(nt): F.append((idx(i, j), idx(i2, j), idx(i2, j + 1), idx(i, j + 1)))
    if not closed:
        c = len(V); V.append(path[0])
        for j in range(nt): F.append((c, idx(0, j), idx(0, j + 1)))
        c = len(V); V.append(path[-1])
        for j in range(nt): F.append((c, idx(n - 1, j + 1), idx(n - 1, j)))
    return np.array(V), F

def kurve(pts, n_pro_m=160, closed=False):
    """Catmull-Rom durch pts, gleichmäßig neu abgetastet (etwa n_pro_m Punkte je Meter)."""
    P = np.asarray(pts, float)
    if closed: Q = np.vstack([P[-1:], P, P[:2]])
    else: Q = np.vstack([2 * P[0] - P[1], P, 2 * P[-1] - P[-2]])
    dense = []
    for i in range(1, len(Q) - 2):
        p0, p1, p2, p3 = Q[i - 1], Q[i], Q[i + 1], Q[i + 2]
        for t in np.linspace(0, 1, 30, endpoint=False):
            t2, t3 = t * t, t * t * t
            dense.append(0.5 * ((2 * p1) + (-p0 + p2) * t + (2 * p0 - 5 * p1 + 4 * p2 - p3) * t2 + (-p0 + 3 * p1 - 3 * p2 + p3) * t3))
    if not closed: dense.append(P[-1])
    D = np.array(dense)
    seg = np.linalg.norm(np.diff(np.vstack([D, D[:1]]) if closed else D, axis=0), axis=1)
    L = np.concatenate([[0], np.cumsum(seg)]); tot = L[-1]
    m = max(8, int(tot * n_pro_m))
    s = np.linspace(0, tot, m, endpoint=not closed)
    DD = np.vstack([D, D[:1]]) if closed else D
    return np.stack([np.interp(s, L, DD[:, k]) for k in range(3)], 1)

def glaetten(P, k=2, closed=False, fest=None):
    Q = P.copy()
    for _ in range(k):
        if closed: R = (np.roll(Q, 1, 0) + 2 * Q + np.roll(Q, -1, 0)) / 4
        else: R = Q.copy(); R[1:-1] = (Q[:-2] + 2 * Q[1:-1] + Q[2:]) / 4
        if fest is not None: R[fest] = Q[fest]
        Q = R
    return Q
