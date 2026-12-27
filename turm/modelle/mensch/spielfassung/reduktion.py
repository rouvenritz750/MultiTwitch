# Reduzieren, Lage und Normalen an die hohe Fassung anpassen, Kleinteile ersetzen.
import re
import numpy as np
from scipy.sparse import coo_matrix, diags, identity
from scipy.sparse.linalg import splu
from scipy.spatial import cKDTree
from netz import *
import regeln as R


def meshopt(V, F, attr, ziel, sperre=None, fehler=1e9, kleinteile_weg=True):
    """V in Metern, attr in Metern (n×k). Punkte an gleicher Stelle mit verschiedenen Nummern gelten als Naht und wandern gemeinsam."""
    import ctypes as C
    from meshoptimizer._loader import lib
    # nur benutzte Punkte übergeben: ein unbenutzter Doppelgänger (offene Hand auf Griffhand) würde seinen Partner als Naht festhalten
    be, inv = np.unique(F, return_inverse=True); V, attr, F = V[be], attr[be], inv.reshape(-1, 3); sperre = None if sperre is None else sperre[be]
    E = float((V.max(0) - V.min(0)).max()); f = lib.meshopt_simplifyWithAttributes; z = C.c_void_p; g = C.c_size_t
    f.argtypes = [z, z, g, z, g, g, z, g, z, g, z, g, C.c_float, C.c_uint, z]; f.restype = g
    I = np.ascontiguousarray(F.reshape(-1), np.uint32); P = np.ascontiguousarray(V / E, np.float32); A = np.ascontiguousarray(attr / E, np.float32); W = np.ones(A.shape[1], np.float32)
    aus = np.zeros(F.size, np.uint32); fe = np.zeros(1, np.float32); L = None if sperre is None else np.ascontiguousarray(sperre, np.uint8)
    n = f(aus.ctypes.data, I.ctypes.data, I.size, P.ctypes.data, len(P), 12, A.ctypes.data, A.shape[1] * 4, W.ctypes.data, len(W), None if L is None else L.ctypes.data, int(ziel) * 3, fehler / E, 1 << 3 if kleinteile_weg else 0, fe.ctypes.data)
    return be[aus[:n].reshape(-1, 3).astype(np.int64)], float(fe[0]) * E


def proben(V, F, n_je=None, dichte=2.5e5):
    """gleichmäßig verteilte Punkte auf den Dreiecken: Dreieck, baryzentrische Gewichte"""
    A = np.linalg.norm(fnormalen(V, F), axis=1) / 2; z = np.clip(np.ceil(A * dichte), 3, 400).astype(int)
    d = np.repeat(np.arange(len(F)), z); k = np.arange(len(d)) - np.repeat(np.cumsum(z) - z, z)
    a = (k + 0.5) / z[d]; b = (k * 0.6180339887498949 + 0.37) % 1.0; s = np.sqrt(a)
    return d, np.stack([1 - s, s * (1 - b), s * b], 1)


class Naechster:
    """nächster Punkt auf einem groben Netz, nur gleiches Teil und ähnliche Richtung"""
    def __init__(self, V, F, teil, dichte=2.5e5, wn=0.012):
        self.d, self.b = proben(V, F, dichte=dichte); self.wn = wn
        p = (V[F[self.d]] * self.b[:, :, None]).sum(1); n = einheit(fnormalen(V, F))[self.d]
        self.t = cKDTree(np.c_[p, n * wn, teil[self.d] * 5.0])

    def __call__(self, P, N, teil):
        r, i = self.t.query(np.c_[P, N * self.wn, teil * 5.0], workers=2)
        return self.d[i], self.b[i], r


def anpassen(V, F, teil, HP, HN, Hw, Ht, runden=3, haften=0.05, steif=0.12, fest=None, grenze=0.008):
    """Punkte V so verschieben, dass die flachen Dreiecke im Mittel auf der hohen Fläche liegen (kleinste Quadrate)"""
    n = len(V); u, _, _ = kanten(F); V0 = V.copy()
    L = coo_matrix((np.ones(len(u) * 2), (np.r_[u[:, 0], u[:, 1]], np.r_[u[:, 1], u[:, 0]])), shape=(n, n)).tocsr(); g = np.maximum(np.asarray(L.sum(1)).ravel(), 1); L = identity(n) - diags(1 / g) @ L
    for _ in range(runden):
        d, b, r = Naechster(V, F, teil)(HP, HN, Ht); k = r < 0.03
        A = coo_matrix((b[k].reshape(-1), (np.repeat(np.arange(k.sum()), 3), F[d[k]].reshape(-1))), shape=(k.sum(), n)).tocsr(); W = diags(Hw[k])
        AA = (A.T @ W @ A).tocsc(); m = AA.diagonal().sum() / n
        H = diags(np.full(n, haften * m) + (0 if fest is None else fest * 1e4 * m))
        M = AA + H + steif * m * (L.T @ L)
        V = splu(M.tocsc()).solve(A.T @ (W @ HP[k]) + H @ V0 + steif * m * (L.T @ (L @ V0)))
    # begrenzen; Punkte an umgeklappten oder stark verdrehten Dreiecken zurücknehmen
    n0 = einheit(fnormalen(V0, F)); d = V - V0; l = np.linalg.norm(d, axis=1); d *= (np.minimum(l, grenze) / np.maximum(l, 1e-9))[:, None]; f = np.ones(n)
    for _ in range(12):
        s = (einheit(fnormalen(V0 + d * f[:, None], F)) * n0).sum(1) < 0.8
        if not s.any(): break
        f[np.unique(F[s])] *= 0.5
    return V0 + d * f[:, None]


def kanten_drehen(V, F, art, HP, HN, Ha, runden=6):
    """Dreiecke, die quer zur hohen Fläche stehen (Falten nach dem Zusammenziehen, als heller Strich zu sehen): die Kante zum Nachbarn
    andersherum legen, wo beide neuen Dreiecke besser zur hohen Fassung passen. art: nur Nachbarn gleicher Art"""
    F = F.copy(); baum = {a: (cKDTree(HP[Ha == a]), HN[Ha == a]) for a in np.unique(art)}; z = 0
    def guete(f, a):
        p = V[f]; n = np.cross(p[1] - p[0], p[2] - p[0]); l = np.linalg.norm(n); t, h = baum[a]; m = p.mean(0); _, i = t.query(np.vstack([m, 0.7 * p[:, None].mean(1) + 0.3 * m]), k=4); h = einheit(h[i.reshape(-1)].sum(0))
        lang = np.linalg.norm(p - np.roll(p, 1, 0), axis=1).max(); return -1 if l < 1e-12 or l / lang < 1.5e-3 else n @ h / l
    for _ in range(runden):
        g = np.array([guete(f, a) for f, a in zip(F, art)]); u, fk, zk = kanten(F); da = {tuple(k) for k in u}; zu = [[] for _ in u]; [zu[k].append(i) for i, r in enumerate(fk) for k in r]; frei = np.ones(len(F), bool); n0 = z
        for i in np.argsort(g):
            if g[i] > 0.6: break
            best = None
            for k in fk[i]:
                if len(zu[k]) != 2 or not frei[zu[k]].all(): continue
                j = zu[k][0] if zu[k][1] == i else zu[k][1]; a, b = u[k]; c = F[i].sum() - a - b; d = F[j].sum() - a - b
                if art[i] != art[j] or c == d or (min(c, d), max(c, d)) in da: continue
                if F[i][(np.where(F[i] == a)[0][0] + 1) % 3] != b: a, b = b, a       # Umlauf in i: a → b → c
                f1, f2 = np.array([c, a, d]), np.array([d, b, c]); w = min(guete(f1, art[i]), guete(f2, art[i]))
                if w > min(g[i], g[j]) + 0.15 and (best is None or w > best[0]): best = (w, j, f1, f2, (min(c, d), max(c, d)))
            if best: _, j, F[i], F[j], k = best; frei[[i, j]] = False; da.add(k); z += 1
        if z == n0: break
    return F, z


def eckengruppen(V, F, winkel):
    """Ecken eines Punktes zu Glättungsgruppen zusammenfassen (winkel je Dreieck in Grad) → Gruppennummer je Ecke (m×3), Punkt je Gruppe"""
    n = einheit(fnormalen(V, F)); m = len(F); u, fk, z = kanten(F); c = np.cos(np.radians(winkel))
    # Ecken als Knoten, verbunden über gemeinsame, nicht scharfe Kanten
    o = np.argsort(fk.reshape(-1), kind='stable'); k = fk.reshape(-1)[o]; d = np.repeat(np.arange(m), 3)[o]; p = np.where(k[1:] == k[:-1])[0]
    a, b, e = d[p], d[p + 1], u[k[p]]; g = (n[a] * n[b]).sum(1) > np.maximum(c[a], c[b]); a, b, e = a[g], b[g], e[g]; I, J = [], []
    for s in (0, 1):
        ea = a * 3 + (F[a] == e[:, s, None]).argmax(1); eb = b * 3 + (F[b] == e[:, s, None]).argmax(1); I.append(ea); J.append(eb)
    G = coo_matrix((np.ones(len(a) * 2), (np.concatenate(I), np.concatenate(J))), shape=(m * 3, m * 3)); _, l = connected_components(G, directed=False)
    punkt = np.zeros(l.max() + 1, int); punkt[l] = F.reshape(-1); return l.reshape(m, 3), punkt


def normalen(V, F, teil, HP, HN, Hw, Ht, winkel, glatt=0.08):
    """je Glättungsgruppe die Normale, deren Verlauf über die flachen Dreiecke der hohen Fassung am nächsten kommt"""
    g, punkt = eckengruppen(V, F, winkel); n = len(punkt); f = fnormalen(V, F); n0 = np.zeros((n, 3))
    for i in range(3): np.add.at(n0, g[:, i], f)
    n0 = einheit(n0); d, b, r = Naechster(V, F, teil)(HP, HN, Ht); k = (r < 0.03) & ((einheit(f)[d] * HN).sum(1) > 0.1)
    A = coo_matrix((b[k].reshape(-1), (np.repeat(np.arange(k.sum()), 3), g[d[k]].reshape(-1))), shape=(k.sum(), n)).tocsr(); W = diags(Hw[k]); AA = (A.T @ W @ A).tocsc(); m = AA.diagonal().sum() / n
    N = einheit(splu((AA + glatt * m * identity(n)).tocsc()).solve(A.T @ (W @ HN[k]) + glatt * m * n0))
    N = np.where(((N * n0).sum(1) < 0.5)[:, None], n0, N)
    # Ecken, deren Normale quer zu ihrem Dreieck steht, zeigen einen dunklen Schlitz: sie bekommen eine eigene Normale
    fn = einheit(f); i, j = np.where((N[g] * fn[:, None]).sum(2) < 0.4)
    if len(i): neu = einheit(einheit(n0[g[i, j]] + 1e-9) * 0.8 + fn[i]); punkt = np.r_[punkt, F[i, j]]; g = g.copy(); g[i, j] = n + np.arange(len(i)); N = np.vstack([N, neu])
    # deckungsgleiche Gruppen mit ähnlicher Richtung vereinen (gleiche Schwelle wie naehteGlaetten in skelett.js)
    for _ in range(2):
        o = np.argsort(punkt, kind='stable'); start = np.searchsorted(punkt[o], np.arange(len(V) + 1)); M = N.copy()
        for q in np.where(np.diff(start) > 1)[0]:
            i = o[start[q]:start[q + 1]]; c = N[i] @ N[i].T > 0.58; M[i] = einheit(c @ N[i])
        N = M
    return g, N


def farbverlauf(V, F, art, c, c0, HP, HN, Hw, Ha, HC, haften=0.15):
    """Punktfarben, deren Verlauf über die flachen Dreiecke der hohen Fassung am nächsten kommt (kleinste Quadrate).
    c: Farbnummer je Ecke, c0: Farbe der hohen Fassung an diesem Ort, art: Teil und Material je Dreieck"""
    n = len(c0); d, b, r = Naechster(V, F, art)(HP, HN, Ha); k = r < 0.03
    A = coo_matrix((b[k].reshape(-1), (np.repeat(np.arange(k.sum()), 3), c[d[k]].reshape(-1))), shape=(k.sum(), n)).tocsr(); W = diags(Hw[k]); AA = (A.T @ W @ A).tocsc(); m = haften * AA.diagonal().sum() / n
    return np.clip(splu((AA + m * identity(n)).tocsc()).solve(A.T @ (W @ HC[k]) + m * c0), HC.min(0), HC.max(0))


# ------------------------------------------------------------------ Kleinteile


def rahmen(n):
    h = np.array([0, 1.0, 0]) if abs(n[1]) < 0.9 else np.array([1.0, 0, 0]); a = einheit(np.cross(h, n)); return a, np.cross(n, a)


def stifte(V, F, sichtbar, seiten):
    """Nieten/Knöpfe: je Stück eine Pyramide mit Grundkreis etwas größer als das Original → V, F, N, Stück"""
    w, _ = verschweissen(V); st = stuecke(w[F], w.max() + 1); aus = []
    for s in range(st.max() + 1):
        k = st == s; v = sichtbar[k]
        if v.sum() < 0.12 * k.sum(): continue
        f = fnormalen(V, F[k]); n = einheit((f[v]).sum(0)); X = V[np.unique(F[k])]; a, b = rahmen(n); m = X.mean(0); r = np.percentile(np.linalg.norm((X - m) - np.outer((X - m) @ n, n), axis=1), 95)
        h = (X @ n); w0 = 2 * np.pi * (np.arange(seiten) + 0.5) / seiten; rr = r * (1.12 if seiten > 4 else 1.25)
        ring = m + rr * (np.cos(w0)[:, None] * a + np.sin(w0)[:, None] * b); ring += np.outer(np.percentile(h, 35) - ring @ n, n); sp = m + n * (h.max() - m @ n)
        rn = einheit(einheit(ring - m - np.outer((ring - m) @ n, n)) * 0.75 + n)
        aus.append((np.vstack([ring, sp]), np.array([[i, (i + 1) % seiten, seiten] for i in range(seiten)]), np.vstack([rn, n])))
    return aus


def zotteln(V, F, C, sichtbar, anzahl, zinken):
    """Fell aus vielen Büscheln: benachbarte Büschel zu breiten Zotteln zusammenfassen (Ansatz, Mitte mit Grat, Spitzen).
    C = Helligkeit je Punkt (Ansatz dunkel, Spitze hell: daran wird die Wuchsrichtung erkannt) → V, F, N je Zottel"""
    from scipy.cluster.vq import kmeans2
    w, _ = verschweissen(V); st = stuecke(w[F], w.max() + 1); fn = fnormalen(V, F); B = []
    for i in np.split(np.argsort(st, kind='stable'), np.cumsum(np.bincount(st))[:-1]):
        if sichtbar[i].mean() < 0.12: continue
        q = np.unique(F[i]); X = V[q]; c = C[q]; m = X.mean(0); a = np.linalg.svd(X - m, full_matrices=False)[2][0]; t = (X - m) @ a
        if np.polyfit(t, c, 1)[0] < 0: a, t = -a, -t
        if np.ptp(t) > 0.008: B.append(np.r_[m + a * t.min(), m, m + a * t.max(), einheit(fn[i][sichtbar[i]].sum(0))])
    B = np.array(B); W, M, S, n = B[:, :3], B[:, 3:6], B[:, 6:9], B[:, 9:]
    _, g = kmeans2(np.hstack([W, M, S * 0.6]), anzahl, minit='++', seed=7, iter=60); aus = []
    for j in range(anzahl):
        k = g == j
        if not k.any(): continue
        w0, m0, s0 = W[k].mean(0), M[k].mean(0), S[k].mean(0); a = einheit(s0 - w0); o = einheit(n[k].sum(0)); o = einheit(o - a * (o @ a)); b = np.cross(o, a)
        halb = max(0.007, 1.75 * ((M[k] - m0) @ b).std()); lang = lambda P, x: np.percentile((P[k] - m0) @ a, x); h = lambda P: np.percentile((P[k] - m0) @ o, 70)
        ab, bis, hoch = lang(W, 12) - 0.004, lang(S, 88), h(M)
        pkt = lambda l, q, z: m0 + a * l + b * q * halb + o * z
        if zinken:                                # Ansatz links/Grat/rechts, Mitte links/Grat/rechts, zwei Spitzen
            P = np.array([pkt(ab, -.8, h(W) - .003), pkt(ab, 0, h(W) + .001), pkt(ab, .8, h(W) - .003), pkt(0, -1.05, hoch - .003), pkt(0, 0, hoch + .003), pkt(0, 1.05, hoch - .003),
                          pkt(bis, -.62, h(S)), pkt(bis * 0.8, .6, h(S))]); f = [[0, 1, 4], [0, 4, 3], [1, 2, 5], [1, 5, 4], [3, 4, 6], [4, 5, 7]]; u = [-.5, 0, .5, -.6, 0, .6, -.3, .3]
        else: P = np.array([pkt(ab, -1.1, h(W)), pkt(ab, 1.1, h(W)), pkt(bis, 0, h(S) + .003)]); f = [[0, 1, 2]]; u = [-.4, .4, 0]
        f = np.array(f); f = f if (np.cross(P[f[0][1]] - P[f[0][0]], P[f[0][2]] - P[f[0][0]]) @ o) > 0 else f[:, ::-1]
        aus.append((P, f, einheit(o + b * np.array(u)[:, None] + a * 0.15)))
    return aus


def band(V, F, abschnitte, vor):
    """flacher Streifen über die sichtbaren Dreiecke eines Auges oder einer Braue (blickt nach +z) → V, F, N"""
    X = V[np.unique(F)]; g = np.linspace(X[:, 0].min(), X[:, 0].max(), abschnitte + 1); b = (g[1] - g[0]) * 0.55; p = []
    for x in g: Y = X[abs(X[:, 0] - x) < b]; p += [[x, Y[:, 1].min(), Y[:, 2].max() + vor], [x, Y[:, 1].max(), Y[:, 2].max() + vor]]
    return np.array(p), np.array([d for i in range(abschnitte) for d in ([2 * i, 2 * i + 2, 2 * i + 3], [2 * i, 2 * i + 3, 2 * i + 1])]), np.tile(einheit(np.array([0, 0.1, 1.0])), (len(p), 1))


def zeichenfelder(V, F, sichtbar, unter, versatz=0.0006):
    """Inschrift: je Zeichen ein kleines Feld aus 2×1 Vierecken, das auf der Fläche darunter liegt (unter = Strahlen der Grundfläche)"""
    w, _ = verschweissen(V); st = stuecke(w[F], w.max() + 1); aus = []
    for s in range(st.max() + 1):
        k = st == s; v = sichtbar[k]
        if v.sum() < 0.1 * k.sum(): continue
        f = fnormalen(V, F[k]); n = einheit(f[v].sum(0)); X = V[F[k][v]].reshape(-1, 3); m = X.mean(0); Y = X - m; Y = Y - np.outer(Y @ n, n)
        _, _, vt = np.linalg.svd(Y, full_matrices=False); a = vt[0]; b = np.cross(n, a); pa, pb = Y @ a, Y @ b
        # Querrichtung (stärkere Wölbung) dreifach, Längsrichtung doppelt
        if np.abs(X @ n - X.mean(0) @ n) @ np.abs(pa) > np.abs(X @ n - X.mean(0) @ n) @ np.abs(pb): a, b, pa, pb = b, -a, pb, -pa
        A = [pa.min(), pa.max()]; B = [pb.min(), (pb.min() + pb.max()) / 2, pb.max()]; G = np.array([m + x * a + y * b for x in A for y in B]); o = G + n * 0.006
        p, d, _, _ = unter.treffer(o, np.broadcast_to(-n, o.shape), 0.02); G = np.where((p >= 0)[:, None], o - n * np.where(p >= 0, d, 0)[:, None], G) + n * versatz
        q = np.array([[0, 3, 1], [1, 3, 4], [1, 4, 2], [2, 4, 5]])
        if fnormalen(G, q).sum(0) @ n < 0: q = q[:, ::-1]
        aus.append((G, q, einheit(n + 0.35 * (G - G.mean(0)) / 0.01 * 0.1)))
    return aus
