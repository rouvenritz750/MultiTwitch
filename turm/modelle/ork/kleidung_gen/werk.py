import numpy as np
def tube_mesh(P, cap0=True, cap1=True):
    """P[s,theta,3] -> geschlossene Röhre (Vertices, Faces) mit Fächer-Deckeln."""
    ns, nt, _ = P.shape
    V = list(P.reshape(-1, 3)); F = []
    idx = lambda i, j: i * nt + (j % nt)
    for i in range(ns - 1):
        for j in range(nt):
            F.append((idx(i, j), idx(i, j + 1), idx(i + 1, j + 1), idx(i + 1, j)))
    if cap0:
        c = len(V); V.append(P[0].mean(0))
        for j in range(nt): F.append((c, idx(0, j + 1), idx(0, j)))
    if cap1:
        c = len(V); V.append(P[-1].mean(0))
        for j in range(nt): F.append((c, idx(ns - 1, j), idx(ns - 1, j + 1)))
    return np.array(V), F

def fmt(V, F, nd=4):
    pts = ",".join("(%s,%s,%s)" % tuple(("%.*f" % (nd, c)).rstrip('0').rstrip('.') if abs(c) > 1e-9 else "0" for c in p) for p in V)
    fs = ",".join("[" + ",".join(str(int(i)) for i in f) + "]" for f in F)
    return "facets(points=[%s], faces=[%s])" % (pts, fs)

def normals_grid(P, wrap=True):
    """Flächennormalen je Gitterpunkt (nach außen, wenn Gitter s-aufwärts, theta gegen Uhrzeigersinn)."""
    dS = np.gradient(P, axis=0)
    if wrap:
        dT = (np.roll(P, -1, axis=1) - np.roll(P, 1, axis=1)) / 2
    else:
        dT = np.gradient(P, axis=1)
    N = np.cross(dT, dS)
    N /= np.linalg.norm(N, axis=2, keepdims=True) + 1e-12
    return N

def schale(P, t, saum0=True, saum1=True, wrap=True, rollr=None, aussen_sign=1.0, relief=None):
    """Dünne Stoffschale: P = Außenfläche [s,theta]. Innenfläche = P - t*n. Ränder als runde Säume.
    Gibt (V, F) zurück, geschlossen und wasserdicht."""
    ns, nt, _ = P.shape
    N = normals_grid(P, wrap) * aussen_sign
    Pin = P - t * N
    Pout = P if relief is None else P + relief[..., None] * N
    rows = []  # Liste von Ringen (nt,3), umlaufend: außen s=0..ns-1, Saum1, innen ns-1..0, Saum0
    rows += [Pout[i] for i in range(ns)]
    def saum(i, sgn):
        # Halbkreis vom Außen- zum Innenring, nach außen (Achsrichtung) gewölbt
        a = P[i]; b = Pin[i]; m = (a + b) / 2
        ax = P[i] - P[i - 1] if sgn > 0 else P[i] - P[i + 1]
        ax /= np.linalg.norm(ax, axis=1, keepdims=True) + 1e-12
        out = []
        for k in range(1, 4):
            ang = np.pi * k / 4
            out.append(m + (a - m) * np.cos(ang) + ax * (t / 2) * np.sin(ang))
        return out
    rows += saum(ns - 1, +1)
    rows += [Pin[i] for i in range(ns - 1, -1, -1)]
    rows += saum(0, -1)[::-1]
    R = np.array(rows)  # (nr, nt, 3), geschlossen in beiden Richtungen (bei wrap)
    nr = len(R)
    V = R.reshape(-1, 3); F = []
    if wrap:
        for i in range(nr):
            i2 = (i + 1) % nr
            for j in range(nt):
                j2 = (j + 1) % nt
                F.append((i * nt + j, i * nt + j2, i2 * nt + j2, i2 * nt + j))
    else:
        raise NotImplementedError
    return V, F

def platte(P, t, relief=None):
    """Offenes Stoffstück (nicht umlaufend): P[s,u] Außenfläche -> geschlossener dünner Körper."""
    ns, nu, _ = P.shape
    N = normals_grid(P, wrap=False)
    Pin = P - t * N
    Pout = P if relief is None else P + relief[..., None] * N
    V = np.concatenate([Pout.reshape(-1, 3), Pin.reshape(-1, 3)])
    o = ns * nu; F = []
    id_ = lambda i, j: i * nu + j
    for i in range(ns - 1):
        for j in range(nu - 1):
            F.append((id_(i, j), id_(i, j + 1), id_(i + 1, j + 1), id_(i + 1, j)))
            F.append((o + id_(i, j), o + id_(i + 1, j), o + id_(i + 1, j + 1), o + id_(i, j + 1)))
    for i in range(ns - 1):
        for j in (0, nu - 1):
            a, b = id_(i, j), id_(i + 1, j)
            if j == 0: F.append((a, b, o + b, o + a))
            else: F.append((a, o + a, o + b, b))
    for j in range(nu - 1):
        for i in (0, ns - 1):
            a, b = id_(i, j), id_(i, j + 1)
            if i == 0: F.append((a, o + a, o + b, b))
            else: F.append((a, b, o + b, o + a))
    return V, F

def band(path, nrm, w, h, closed=False, prof=8):
    """Riemen entlang path (n,3) mit Flächennormale nrm (n,3): abgerundeter Rechteckquerschnitt."""
    path = np.asarray(path, float); nrm = np.asarray(nrm, float)
    n = len(path)
    if closed:
        T = np.roll(path, -1, 0) - np.roll(path, 1, 0)
    else:
        T = np.gradient(path, axis=0)
    T /= np.linalg.norm(T, axis=1, keepdims=True)
    Nn = nrm - (nrm * T).sum(1, keepdims=True) * T; Nn /= np.linalg.norm(Nn, axis=1, keepdims=True)
    B = np.cross(T, Nn)
    # Profil: abgerundetes Rechteck (Superellipse)
    ang = np.linspace(0, 2 * np.pi, prof * 2, endpoint=False)
    ex = 0.25
    cx = np.sign(np.cos(ang)) * np.abs(np.cos(ang)) ** ex * w / 2
    cy = np.sign(np.sin(ang)) * np.abs(np.sin(ang)) ** ex * h / 2
    P = path[:, None, :] + cx[None, :, None] * B[:, None, :] + cy[None, :, None] * Nn[:, None, :]
    nt = P.shape[1]
    V = list(P.reshape(-1, 3)); F = []
    idx = lambda i, j: i * nt + (j % nt)
    rng = range(n) if closed else range(n - 1)
    for i in rng:
        i2 = (i + 1) % n
        for j in range(nt):
            F.append((idx(i, j), idx(i2, j), idx(i2, j + 1), idx(i, j + 1)))
    if not closed:
        c = len(V); V.append(path[0])
        for j in range(nt): F.append((c, idx(0, j), idx(0, j + 1)))
        c = len(V); V.append(path[-1])
        for j in range(nt): F.append((c, idx(n - 1, j + 1), idx(n - 1, j)))
    return np.array(V), F

def strahlen(TR, O, D):
    """Möller-Trumbore: für jeden Strahl (O,D) größtes t>0 eines Treffers (sonst nan)."""
    v0 = TR[:, 0]; e1 = TR[:, 1] - v0; e2 = TR[:, 2] - v0
    out = np.full(len(O), np.nan)
    for k in range(len(O)):
        o, d = O[k], D[k]
        p = np.cross(d, e2); det = (e1 * p).sum(1)
        ok = np.abs(det) > 1e-12
        inv = np.where(ok, 1 / np.where(ok, det, 1), 0)
        tv = o - v0; u = (tv * p).sum(1) * inv
        q = np.cross(tv, e1); v = (q * d).sum(1) * inv
        t = (e2 * q).sum(1) * inv
        hit = ok & (u >= 0) & (v >= 0) & (u + v <= 1) & (t > 0)
        if hit.any(): out[k] = t[hit].max()
    return out

def mesh_tris(V, F):
    V = np.asarray(V); out = []
    for f in F:
        for k in range(1, len(f) - 1): out.append((V[f[0]], V[f[k]], V[f[k + 1]]))
    return np.array(out)
