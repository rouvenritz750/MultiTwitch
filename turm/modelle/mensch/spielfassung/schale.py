# Hohe Fassung → verschweißte, sichtbare Schale: verdeckte Flächen weg, doppelwandige Tücher einwandig, Schnittringe
# benachbarter Teile Punkt für Punkt gleich gemacht.
import re
import numpy as np
from scipy.sparse import coo_matrix, identity, diags
from scipy.spatial import cKDTree
from netz import *
import regeln as R
from sicht import ausdehnen


def nachbarn(f):
    """Paare benachbarter Dreiecke über gemeinsame Kanten"""
    u, fk, z = kanten(f); o = np.argsort(fk.reshape(-1), kind='stable'); k = fk.reshape(-1)[o]; d = np.repeat(np.arange(len(f)), 3)[o]
    p = np.where(k[1:] == k[:-1])[0]
    return d[p], d[p + 1]


def einwandig(V, F, wert):
    """doppelwandiges Tuch: True für die Wand mit der größeren Sichtbarkeit"""
    st = Strahlen(V, F); m = V[F].mean(1); n = einheit(fnormalen(V, F)); w, _ = verschweissen(V); f = w[F]
    p, d, _, _ = st.treffer(m - n * 2e-4, -n, 0.03)
    gut = p >= 0; geg = np.where(gut, p, np.arange(len(F))); gegen = gut & ((n * n[geg]).sum(1) < -0.3)
    s = np.where(gegen, wert - wert[geg], 0.0); s = s / (np.abs(s).max() + 1e-9)
    a, b = nachbarn(f); g = np.clip((n[a] * n[b]).sum(1), 0, 1) ** 4
    A = coo_matrix((np.r_[g, g], (np.r_[a, b], np.r_[b, a])), shape=(len(F),) * 2).tocsr(); gr = np.asarray(A.sum(1)).ravel() + 1e-9
    x = s.copy()
    for i in range(400):
        x = 0.9 * (A @ x) / gr + 0.05 * s - 0.05 * np.where(gegen, x[geg], 0)
        if i % 50 == 49: x /= np.abs(x).max() + 1e-12
    # Saumrundung: Dreiecke ohne Gegenüber behalten, wenn sie eher außen liegen
    return x > 0


def schnittebenen(V, F, ft, teile):
    """Paare von Teilen, die an einer gemeinsamen Ebene geschnitten sind → [(a, b, n, d, Kappen a, Kappen b)]"""
    n = fnormalen(V, F); A = np.linalg.norm(n, axis=1) / 2; n = einheit(n); d = (n * V[F].mean(1)).sum(1); eb = {}
    for t in range(len(teile)):
        if re.search(R.NUR_BACKEN + r'|_inschrift$|_nieten$', teile[t]): continue
        k = np.where(ft == t)[0]; q = np.c_[np.round(n[k] * 60), np.round(d[k] / 0.0015)]
        u, inv = np.unique(q, axis=0, return_inverse=True); inv = inv.reshape(-1); s = np.bincount(inv, A[k])
        for i in np.where(s > 1.5e-4)[0]:
            j = k[inv == i]; w = A[j]; eb.setdefault(t, []).append(((n[j] * w[:, None]).sum(0) / w.sum(), (d[j] * w).sum() / w.sum(), V[F[j]].reshape(-1, 3).min(0), V[F[j]].reshape(-1, 3).max(0)))
    w, _ = verschweissen(V); erg = []; ts = sorted(eb)

    def ring(t, na, da):
        k = np.where(ft == t)[0]; f = w[F[k]]; kappe = np.abs(V[F[k]] @ na - da).max(1) < 0.0012; u, _, z = kanten(f[~kappe]) if (~kappe).any() else (np.zeros((0, 2), int), 0, np.zeros(0, int)); r = u[z == 1]
        p = Vw[r]; an = np.abs(p @ na - da).max(1) < 0.0012; return k[kappe], p[an].mean(1)
    Vw = np.zeros((w.max() + 1, 3)); Vw[w] = V
    for i, a in enumerate(ts):
        for b in ts[i + 1:]:
            for na, da, la, ha in eb[a]:
                for nb, db, lb, hb in eb[b]:
                    if na @ nb < -0.999 and abs(da + db) < 0.0012 and (la < hb + .002).all() and (lb < ha + .002).all() and not any(x[0] == a and x[1] == b and x[2] @ na > 0.999 and abs(x[3] - da) < 0.002 for x in erg):
                        ka, ra = ring(a, na, da); kb, rb = ring(b, na, da)
                        if len(ra) > 7 and len(rb) > 7 and np.median(cKDTree(ra).query(rb)[0]) < 0.012 and np.median(cKDTree(rb).query(ra)[0]) < 0.012: erg.append((a, b, na, da, ka, kb))
    return erg


def reissverschluss(V, F, lab, a, b, n, d, tol=0.004):
    """Randzüge der Teile a und b in der Ebene n·x=d Punkt für Punkt angleichen: fehlende Punkte des Nachbarn in die eigenen
    Randkanten einfügen. → F (geteilte Dreiecke hinten angehängt), lab, Herkunft der neuen Dreiecke, gemeinsamer Anteil"""
    F = [[int(x) for x in f] for f in F]; lab = [int(x) for x in lab]; vo = []; m = len(F); auf = {}

    def eben(p):
        if p not in auf: auf[p] = abs(V[p] @ n - d) < 0.0012
        return auf[p]

    def rand(t):
        e = {}
        for i, f in enumerate(F):
            if lab[i] == t:
                for x, y in ((f[0], f[1]), (f[1], f[2]), (f[2], f[0])):
                    if x != y and eben(x) and eben(y): e.setdefault((min(x, y), max(x, y)), []).append(i)
        return {k: v[0] for k, v in e.items() if len(v) == 1}
    for von, nach in ((a, b), (b, a)):
        ra, rb = rand(von), rand(nach); dabei = {p for k in rb for p in k}; pa = [p for p in sorted({p for k in ra for p in k}) if p not in dabei]
        if not ra or not rb: break
        eb = list(rb); E0 = V[[k[0] for k in eb]]; l = V[[k[1] for k in eb]] - E0; L = np.maximum((l * l).sum(1), 1e-18); einf = {}; ersetz = {}; frei = dabei - {p for k in ra for p in k}
        for p in pa:                                          # fast deckungsgleiche Punkte zusammenlegen
            q = min(frei, key=lambda q: ((V[q] - V[p]) ** 2).sum(), default=None)
            if q is not None and np.linalg.norm(V[q] - V[p]) < 0.0007: ersetz[q] = p; frei.discard(q)
        for p in pa:
            if p in ersetz.values(): continue
            t = np.clip(((V[p] - E0) * l).sum(1) / L, 0, 1); r = np.linalg.norm(E0 + l * t[:, None] - V[p], axis=1); i = int(r.argmin())
            if r[i] < tol: einf.setdefault(eb[i], []).append((t[i], p))
        for (u, v), z in einf.items():
            i = rb[(u, v)]; f = F[i]; j = next(j for j in range(3) if {f[j], f[(j + 1) % 3]} == {u, v}); s, e, o = f[j], f[(j + 1) % 3], f[(j + 2) % 3]
            z = [p for _, p in sorted(z)]; kette = [s] + (z if s == u else z[::-1]) + [e]; F[i] = [kette[0], kette[1], o]
            for x, y in zip(kette[1:-1], kette[2:]): F.append([x, y, o]); lab.append(lab[i]); vo.append(i if i < m else vo[i - m])
            # weitere Randkanten desselben Dreiecks liegen jetzt evtl. im letzten Stück
            for k2 in list(rb):
                if rb[k2] == i and k2 != (u, v) and not set(k2) <= set(F[i]): rb[k2] = next((q for q in range(len(F) - 1, m - 1, -1) if set(k2) <= set(F[q])), i)
        if ersetz: F = [[ersetz.get(p, p) for p in f] if lab[i] == nach else f for i, f in enumerate(F)]
    ra, rb = rand(a), rand(b)
    return np.array(F), np.array(lab), np.array(vo, int), len(set(ra) & set(rb)) / max(1, len(ra))


def glaetten(V, F, sigma, fest, runden=None):
    """Taubin-Glättung mit Reichweite sigma (Meter, je Punkt); feste Punkte bleiben"""
    u, _, _ = kanten(F); l = np.linalg.norm(V[u[:, 0]] - V[u[:, 1]], axis=1).mean() if len(u) else 1
    n = len(V); A = coo_matrix((np.ones(len(u) * 2), (np.r_[u[:, 0], u[:, 1]], np.r_[u[:, 1], u[:, 0]])), shape=(n, n)).tocsr(); g = np.maximum(np.asarray(A.sum(1)).ravel(), 1)
    r = int(np.clip(2 * (sigma / max(l, 1e-6)) ** 2, 1, 120)) if runden is None else runden
    fr = (~fest)[:, None]
    for _ in range(r):
        for f in (0.55, -0.57): V = V + f * fr * ((A @ V) / g[:, None] - V)
    return V
