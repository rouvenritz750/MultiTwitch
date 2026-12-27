import numpy as np, sys
import os; sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from glb import lade
ORK = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
KOERPER = os.environ.get('KOERPER') or os.path.join(ORK, 'koerper.glb')
T = lade(KOERPER)
def verts(*names):
    return np.vstack([T[n][0] for n in names])

def gauss1(a, sig, axis, wrap):
    if sig <= 0: return a
    k = int(3 * sig) + 1
    x = np.arange(-k, k + 1); w = np.exp(-0.5 * (x / sig) ** 2); w /= w.sum()
    out = np.zeros_like(a)
    n = a.shape[axis]
    for i, wi in zip(x, w):
        if wrap:
            out += wi * np.roll(a, i, axis=axis)
        else:
            idx = np.clip(np.arange(n) - i, 0, n - 1)
            out += wi * np.take(a, idx, axis=axis)
    return out

def fill(R):
    """NaN-Lücken füllen: erst periodisch in theta, dann entlang s."""
    R = R.copy(); ns, nt = R.shape
    for i in range(ns):
        row = R[i]; ok = ~np.isnan(row)
        if ok.sum() >= 3:
            th = np.arange(nt); xs = th[ok]; ys = row[ok]
            xs2 = np.concatenate([xs - nt, xs, xs + nt]); ys2 = np.concatenate([ys, ys, ys])
            R[i] = np.interp(th, xs2, ys2)
        else:
            R[i] = np.nan
    for j in range(nt):
        col = R[:, j]; ok = ~np.isnan(col)
        if ok.sum() >= 2:
            R[:, j] = np.interp(np.arange(ns), np.arange(ns)[ok], col[ok])
    return R

def hull_r(th, r):
    """Radius der konvexen Hülle eines polaren Rings (für Stoff, der über Mulden spannt)."""
    P = np.stack([r * np.cos(th), r * np.sin(th)], 1)
    # monotone chain
    idx = np.lexsort((P[:, 1], P[:, 0])); Q = P[idx]
    def cross(o, a, b): return (a[0]-o[0])*(b[1]-o[1]) - (a[1]-o[1])*(b[0]-o[0])
    lo = []
    for p in Q:
        while len(lo) >= 2 and cross(lo[-2], lo[-1], p) <= 0: lo.pop()
        lo.append(p)
    up = []
    for p in Q[::-1]:
        while len(up) >= 2 and cross(up[-2], up[-1], p) <= 0: up.pop()
        up.append(p)
    H = np.array(lo[:-1] + up[:-1])
    # Schnitt jedes Strahls mit dem Hüllpolygon
    out = np.zeros_like(r)
    n = len(H)
    for k, t in enumerate(th):
        d = np.array([np.cos(t), np.sin(t)]); best = 0
        for i in range(n):
            a = H[i]; b = H[(i + 1) % n]; e = b - a
            den = d[0] * (-e[1]) - d[1] * (-e[0])
            if abs(den) < 1e-12: continue
            # a + u e = s d
            s = (a[0] * (-e[1]) - a[1] * (-e[0])) / den
            u = (d[0] * a[1] - d[1] * a[0]) / (-den) if False else None
            # einfache Prüfung: Lösung u in [0,1]
            M = np.array([[d[0], -e[0]], [d[1], -e[1]]])
            try: sol = np.linalg.solve(M, a)
            except Exception: continue
            if sol[0] > 0 and -1e-9 <= sol[1] <= 1 + 1e-9: best = max(best, sol[0])
        out[k] = best if best > 0 else r[k]
    return out

class Achse:
    """Polylinie als Achse mit paralleltransportierten Rahmen."""
    def __init__(self, pts, up=(0, 0, 1), n=200):
        P = np.array(pts, float)
        seg = np.linalg.norm(np.diff(P, axis=0), axis=1); L = np.concatenate([[0], np.cumsum(seg)])
        self.P, self.L = P, L
        self.len = L[-1]
        up = np.array(up, float)
        self.up0 = up
    def at(self, s):
        """Punkt, Tangente, u, v bei Bogenlänge s (auch außerhalb extrapoliert)."""
        P, L = self.P, self.L
        i = np.clip(np.searchsorted(L, s) - 1, 0, len(L) - 2)
        t = (s - L[i]) / (L[i + 1] - L[i])
        p = P[i] + t * (P[i + 1] - P[i])
        # weiche Tangente: Mischung benachbarter Segmente nahe Knoten
        def segdir(k): d = P[k + 1] - P[k]; return d / np.linalg.norm(d)
        d = segdir(i)
        bl = 0.04
        if i > 0 and s - L[i] < bl:
            w = 0.5 - 0.5 * (s - L[i]) / bl; d = (1 - w) * d + w * segdir(i - 1)
        if i < len(L) - 2 and L[i + 1] - s < bl:
            w = 0.5 - 0.5 * (L[i + 1] - s) / bl; d = (1 - w) * d + w * segdir(i + 1)
        d /= np.linalg.norm(d)
        u = self.up0 - np.dot(self.up0, d) * d; u /= np.linalg.norm(u)
        v = np.cross(d, u)
        return p, d, u, v

def radial_karte(V, achse, s_arr, nt, s_band=None):
    """r(s,theta): größter Abstand der Körperpunkte V von der Achse je Fach."""
    # Projektion auf Achse: nächster Punkt je Vertex (stückweise)
    ns = len(s_arr)
    ds = s_arr[1] - s_arr[0]
    R = np.full((ns, nt), np.nan)
    # Achsrahmen je Stützstelle
    frames = [achse.at(s) for s in s_arr]
    Pp = np.array([f[0] for f in frames]); D = np.array([f[1] for f in frames])
    U = np.array([f[2] for f in frames]); W = np.array([f[3] for f in frames])
    # Zuordnung: für jeden Vertex die Stützstelle, deren Ebene ihm am nächsten liegt
    best = np.full(len(V), 1e9); bi = np.zeros(len(V), int)
    for k in range(ns):
        dist = np.abs(((V - Pp[k]) * D[k]).sum(1))
        m = dist < best; best[m] = dist[m]; bi[m] = k
    ok = best < ds * 0.75
    if s_band is not None: pass
    for k in range(ns):
        sel = ok & (bi == k)
        if not sel.any(): continue
        q = V[sel] - Pp[k]
        x = (q * U[k]).sum(1); y = (q * W[k]).sum(1)
        th = np.mod(np.arctan2(y, x), 2 * np.pi); r = np.hypot(x, y)
        j = np.minimum((th / (2 * np.pi) * nt).astype(int), nt - 1)
        for jj, rr in zip(j, r):
            if np.isnan(R[k, jj]) or rr > R[k, jj]: R[k, jj] = rr
    return R, (Pp, D, U, W)

def schliessen(R, sig_s, sig_t, n=3):
    for _ in range(n):
        G = gauss1(gauss1(R, sig_t, 1, True), sig_s, 0, False)
        R = np.maximum(R, G)
    return gauss1(gauss1(R, 0.8, 1, True), 0.8, 0, False)

def tris(*names):
    out = []
    for n in names:
        V, F = T[n]; out.append(V[F])
    return np.vstack(out)  # (m,3,3)

def schnitt_karte(TR, achse, s_arr, nt, th0=0.0):
    """Exakte Querschnitte: Ebene je s schneidet die Dreiecke; je Winkel größter Radius."""
    ns = len(s_arr)
    R = np.full((ns, nt), np.nan)
    th = th0 + np.arange(nt) / nt * 2 * np.pi
    dirs = np.stack([np.cos(th), np.sin(th)], 1)
    frames = []
    for k, s in enumerate(s_arr):
        p, d, u, v = achse.at(s); frames.append((p, d, u, v))
        dist = ((TR - p) * d).sum(2)  # (m,3)
        mn = dist.min(1); mx = dist.max(1)
        sel = (mn < 0) & (mx > 0)
        if not sel.any(): continue
        Tt = TR[sel]; dd = dist[sel]
        segs = []
        for a, b in ((0, 1), (1, 2), (2, 0)):
            da, db = dd[:, a], dd[:, b]
            cr = (da < 0) != (db < 0)
            t = np.where(cr, da / np.where(cr, da - db, 1), 0)
            X = Tt[:, a] + t[:, None] * (Tt[:, b] - Tt[:, a])
            segs.append((cr, X))
        pts = []
        # jedes Dreieck hat genau 2 Kreuzungen
        crs = np.stack([c for c, _ in segs], 1); Xs = np.stack([x for _, x in segs], 1)
        idx = np.argsort(~crs, axis=1, kind='stable')[:, :2]
        A = np.take_along_axis(Xs, idx[:, :, None].repeat(3, 2), 1)
        a3 = A[:, 0] - p; b3 = A[:, 1] - p
        a2 = np.stack([(a3 * u).sum(1), (a3 * v).sum(1)], 1)
        b2 = np.stack([(b3 * u).sum(1), (b3 * v).sum(1)], 1)
        e = b2 - a2
        # Strahl s*dir = a + w e  ->  löse für alle Strahlen x Segmente
        dx = dirs[:, None, 0]; dy = dirs[:, None, 1]
        den = dx * (-e[None, :, 1]) - dy * (-e[None, :, 0])
        den = np.where(np.abs(den) < 1e-14, 1e-14, den)
        ax = a2[None, :, 0]; ay = a2[None, :, 1]
        ss = (ax * (-e[None, :, 1]) - ay * (-e[None, :, 0])) / den
        ww = (dx * ay - dy * ax) / den
        ok = (ss > 0) & (ww >= 0) & (ww <= 1)
        r = np.where(ok, ss, -1).max(1)
        R[k] = np.where(r > 0, r, np.nan)
    return R, frames, th

def gitter(achse_frames, th, Rr):
    """Punkte P[s,theta] aus Rahmen und Radien."""
    ns, nt = Rr.shape
    P = np.zeros((ns, nt, 3))
    c, s_ = np.cos(th), np.sin(th)
    for k, (p, d, u, v) in enumerate(achse_frames):
        P[k] = p + Rr[k][:, None] * (c[:, None] * u + s_[:, None] * v)
    return P

def scheiben_punkte(TR, n, d):
    """Schnittpunkte der Dreiecke mit Ebene n·p = d."""
    dist = (TR * n).sum(2) - d
    sel = (dist.min(1) < 0) & (dist.max(1) > 0)
    Tt = TR[sel]; dd = dist[sel]; pts = []
    for a, b in ((0, 1), (1, 2), (2, 0)):
        da, db = dd[:, a], dd[:, b]; cr = (da < 0) != (db < 0)
        t = da[cr] / (da[cr] - db[cr])
        pts.append(Tt[cr, a] + t[:, None] * (Tt[cr, b] - Tt[cr, a]))
    return np.vstack(pts) if pts else np.zeros((0, 3))
