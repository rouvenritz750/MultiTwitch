import numpy as np
def tris_of(V, F):
    T = []
    for f in F:
        for k in range(1, len(f) - 1): T.append((f[0], f[k], f[k + 1]))
    return np.array(T)
def check(V, F, cell=0.01, maxrep=5):
    V = np.asarray(V, float); T = tris_of(V, F)
    E = set()
    for a, b, c in T:
        for x, y in ((a, b), (b, c), (c, a)): E.add((min(x, y), max(x, y)))
    E = np.array(list(E))
    # Dreiecke in Zellen
    from collections import defaultdict
    cells = defaultdict(list)
    tv = V[T]; mn = np.floor(tv.min(1) / cell).astype(int); mx = np.floor(tv.max(1) / cell).astype(int)
    for i in range(len(T)):
        for x in range(mn[i, 0], mx[i, 0] + 1):
            for y in range(mn[i, 1], mx[i, 1] + 1):
                for z in range(mn[i, 2], mx[i, 2] + 1): cells[(x, y, z)].append(i)
    hits = []
    for (a, b) in E:
        p, q = V[a], V[b]
        c0 = np.floor(np.minimum(p, q) / cell).astype(int); c1 = np.floor(np.maximum(p, q) / cell).astype(int)
        cand = set()
        for x in range(c0[0], c1[0] + 1):
            for y in range(c0[1], c1[1] + 1):
                for z in range(c0[2], c1[2] + 1): cand.update(cells.get((x, y, z), ()))
        if not cand: continue
        cand = np.array([t for t in cand if a not in T[t] and b not in T[t]])
        if len(cand) == 0: continue
        v0 = V[T[cand, 0]]; e1 = V[T[cand, 1]] - v0; e2 = V[T[cand, 2]] - v0
        d = q - p; pv = np.cross(d, e2); det = (e1 * pv).sum(1)
        ok = np.abs(det) > 1e-15; inv = 1 / np.where(ok, det, 1)
        tv_ = p - v0; u = (tv_ * pv).sum(1) * inv; qv = np.cross(tv_, e1); v = (qv * d).sum(1) * inv; t = (e2 * qv).sum(1) * inv
        h = ok & (u > 1e-9) & (v > 1e-9) & (u + v < 1 - 1e-9) & (t > 1e-9) & (t < 1 - 1e-9)
        if h.any():
            hits.append(((p + q) / 2, a, b))
            if len(hits) >= maxrep: break
    return hits
