# Teile, die nicht reduziert, sondern aus Maßen der hohen Fassung neu aufgebaut werden: Riemen auf der Haut, Zopf, Platte hinter Schildbrettern.
import numpy as np
from netz import *
from reduktion import proben, rahmen


class Riemen:
    """geschlossener Riemen um den Körper: gleichmäßige Querschnitte aus der hohen Fassung, nach dem Reduzieren über die grobe Haut gelegt.
    (Einzeln reduziert schneiden Riemen und Haut einander, der Riemen verschwindet dann stückweise.)"""
    def __init__(self, V, F, sicht, schnitte, reihen, klar, breit=1.0):
        d, b = proben(V, F, dichte=1.2e6); P = (V[F[d]] * b[:, :, None]).sum(1); m = P.mean(0); a1, a2, n = np.linalg.svd(P - m, full_matrices=False)[2]
        w = np.arctan2((P - m) @ a2, (P - m) @ a1); z = 72; i = ((w / (2 * np.pi) + 0.5) * z).astype(int) % z; C = np.array([P[i == j].mean(0) for j in range(z)])
        for _ in range(2): C = 0.5 * C + 0.25 * (np.roll(C, 1, 0) + np.roll(C, -1, 0))
        l = np.r_[0, np.cumsum(np.linalg.norm(np.roll(C, -1, 0) - C, axis=1))]; s = np.arange(schnitte) / schnitte * l[-1]; X = np.array([np.interp(s, l, np.r_[C[:, k], C[0, k]]) for k in range(3)]).T
        T = einheit(np.roll(X, -1, 0) - np.roll(X, 1, 0)); self.Q, self.o, self.w, sv = [], [], [], []; vorher = n
        for x, t in zip(X, T):
            r = P - x; h = r @ t; k = (abs(h) < 0.004) & ((r * r).sum(1) < 0.06 ** 2); q = r[k] - np.outer(h[k], t); mi = q.mean(0); q = q - mi
            e = np.linalg.svd(q, full_matrices=False)[2][0]; e = einheit(e - t * (e @ t)); e = e if e @ vorher > 0 else -e; vorher = e; o = np.cross(e, t); o = o if o @ (x - m) > 0 else -o
            a, c = q @ e, q @ o; g = np.linspace(np.percentile(a, 0.5), np.percentile(a, 99.5), reihen); br = np.ptp(g) / reihen
            self.Q.append([x + mi + e * y * breit + o * c[abs(a - y) < max(0.003, br * 0.4)].max() for y in g]); self.o.append(o); self.w.append(e); sv.append(sicht[d[k]].mean())
        self.Q, self.o, self.w, sv = np.array(self.Q), np.array(self.o), np.array(self.w), np.array(sv); self.hub = np.zeros(self.Q.shape[:2]); self.klar = klar
        self.o = einheit(self.o + 0.5 * (np.roll(self.o, 1, 0) + np.roll(self.o, -1, 0))); zu = sv < 0.05; self.felder = [i for i in range(schnitte) if not (zu[i] and zu[(i + 1) % schnitte])]   # ganz verdeckte Stücke entfallen
        self.zahl = len(self.felder) * (reihen + 1) * 2

    def legen(self, haut, hoechst=0.03):
        """alle Punkte so weit nach außen heben, dass der Riemen überall mindestens den Abstand klar über der Haut liegt (haut: Strahlen)"""
        n, r = self.hub.shape; HN = einheit(fnormalen(haut.V, haut.F)); u, v = np.meshgrid(np.linspace(0, 1, 9)[:-1], np.linspace(0, 1, 5), indexing='ij'); u, v = u.ravel(), v.ravel(); i, j = np.meshgrid(np.arange(n), np.arange(r - 1), indexing='ij'); i, j = i.ravel(), j.ravel(); i2 = (i + 1) % n
        ecke = [(i, j), (i2, j), (i, j + 1), (i2, j + 1)]; g = np.array([(1 - u) * (1 - v), u * (1 - v), (1 - u) * v, u * v])
        for _ in range(12):
            P = self.Q + self.o[:, None] * self.hub[:, :, None]; X = sum(P[a, b][:, None] * w[None, :, None] for (a, b), w in zip(ecke, g)); O = einheit(sum(self.o[a][:, None] * w[None, :, None] for (a, _), w in zip(ecke, g))); f = X.shape[:2]
            t, d, _, _ = haut.treffer((X + O * 0.03).reshape(-1, 3), -O.reshape(-1, 3), 0.06); gut = (t >= 0) & ((HN[t] * O.reshape(-1, 3)).sum(1) > 0.2); fehlt = np.where(gut, self.klar - (d - 0.03), 0).reshape(f).clip(0)
            if fehlt.max() < 2e-4: break
            for (a, b), w in zip(ecke, g / (g ** 2).sum(0)): neu = np.zeros((n, r)); np.maximum.at(neu, (a, b), (fehlt * w.clip(0, 1)).max(1)); self.hub = np.minimum(self.hub + 0.8 * neu, hoechst)
        return self

    def netz(self, dick=0.005):
        n, r = self.hub.shape; P = self.Q + self.o[:, None] * self.hub[:, :, None]; q = np.linspace(-1, 1, r); O, W = self.o[:, None], self.w[:, None]
        rand = [P[:, k] - self.o * (self.hub[:, k, None] + dick) for k in (0, -1)]; V = np.concatenate([rand[0][:, None], P, rand[1][:, None]], 1); N = np.concatenate([O * 0.3 - W, O + W * (q * 0.55)[None, :, None], O * 0.3 + W], 1); k = r + 2
        F = np.array([d for i in self.felder for j in range(k - 1) for a, b in [(i * k + j, (i + 1) % n * k + j)] for d in ((a, b, a + 1), (b, b + 1, a + 1))]); V, N = V.reshape(-1, 3), einheit(N.reshape(-1, 3))
        return V, F if (fnormalen(V, F) * N[F].sum(1)).sum() > 0 else F[:, ::-1], N

    def mitnehmen(self, X):
        """Verschiebung für aufgesetzte Teile (Schnalle, Riemenende) an den Orten X"""
        i = cKDTree(self.Q.reshape(-1, 3)).query(X)[1]; return np.repeat(self.o, self.hub.shape[1], 0)[i] * self.hub.reshape(-1)[i][:, None]


def abstehend(V, F, k, baum, ab):
    """Dreiecke aus k, die weiter als ab von der Fläche darunter abstehen (Zopf)"""
    d = np.zeros(len(V)); q = np.unique(F[k]); d[q] = baum.query(V[q])[0]; return k[(d[F[k]] > ab).all(1)]


def strang(V, F, abschnitte, seiten):
    """dünner Zopf: Schlauch mit wenigen Seiten entlang der Hauptachse, am freien Ende in Spitzen aufgefächert → V, F, N"""
    d, b = proben(V, F, dichte=3e6); P = (V[F[d]] * b[:, :, None]).sum(1); m = P.mean(0); a = np.linalg.svd(P - m, full_matrices=False)[2][0]; h = (P - m) @ a; q = np.unique(F); dick = lambda u: np.ptp(P[u] - np.outer(h[u], a), axis=0).max()
    lo, hi = np.percentile(h, (1, 99)); L = hi - lo
    if dick(h < lo + 0.15 * L) < dick(h > hi - 0.15 * L): a, h, lo, hi = -a, -h, -hi, -lo                   # Ansatz ist dicker als das Ende
    e1, e2 = rahmen(a); R, N = [], []
    for x in np.linspace(lo, lo + 0.72 * L, abschnitte + 1):
        u = P[abs(h - x) < 0.06 * L]; c = u.mean(0); c = c + a * (x - (c - m) @ a); r = max(0.003, 0.85 * np.percentile(np.linalg.norm(u - c - np.outer((u - c) @ a, a), axis=1), 85))
        w = 2 * np.pi * np.arange(seiten) / seiten; n = np.cos(w)[:, None] * e1 + np.sin(w)[:, None] * e2; R.append(c + n * r); N.append(n)
    k = np.arange(seiten); f = []; o = abschnitte * seiten
    for i in range(abschnitte): f += [t for j in k for A, B in [(i * seiten + j, i * seiten + (j + 1) % seiten)] for t in ((A, B, A + seiten), (B, B + seiten, A + seiten))]
    # je Seite eine eigene Spitze; sie laufen leicht auseinander
    u = P[h > hi - 0.12 * L]; c = u.mean(0); c = c + a * (hi - (c - m) @ a); V2 = [np.vstack(R)]; N2 = [np.vstack(N)]; z = len(V2[0])
    for j in k: s = R[-1][j] - R[-1].mean(0); s2 = R[-1][(j + 1) % seiten] - R[-1].mean(0); V2.append((c + (s + s2) * 0.75 - a * L * (0.09 * (j % 2)))[None]); N2.append(einheit(N[-1][j] + N[-1][(j + 1) % seiten])[None]); f.append((o + j, o + (j + 1) % seiten, z + j))
    V2, N2, f = np.vstack(V2), np.vstack(N2), np.array(f); return V2, f if (fnormalen(V2, f) * N2[f].sum(1)).sum() > 0 else f[:, ::-1], N2


def platte(V, F, seiten, rand=0.95, dick=0.0012):
    """runde Scheibe (beide Seiten) mitten zwischen Vorder- und Rückseite eines Schildes: durch Fugen der vergröberten Bretter sieht man dunkles Holz statt der Landschaft"""
    d, b = proben(V, F, dichte=1e5); P = (V[F[d]] * b[:, :, None]).sum(1); m = P.mean(0); a1, a2, n = np.linalg.svd(P - m, full_matrices=False)[2]; x, y = (P - m) @ a1, (P - m) @ a2; m = m + a1 * (x.max() + x.min()) / 2 + a2 * (y.max() + y.min()) / 2
    r = np.percentile(np.hypot((P - m) @ a1, (P - m) @ a2), 99.5); st = Strahlen(V, F); G = [m]
    for f in (0.55, rand): w = 2 * np.pi * np.arange(seiten) / seiten; G += list(m + r * f * (np.cos(w)[:, None] * a1 + np.sin(w)[:, None] * a2))
    G = np.array(G); t = []
    for s in (1, -1): i, e, _, _ = st.treffer(G + n * s * 0.15, np.broadcast_to(-n * s, G.shape), 0.3); t.append(np.where(i >= 0, s * (0.15 - e), np.nan))
    h = np.nanmean(t, 0); h[0] = np.nanmedian(h[1:seiten + 1]); G = G + n * np.where(np.isfinite(h), h, np.nanmedian(h))[:, None]; k = np.arange(seiten); j = (k + 1) % seiten
    f = np.vstack([np.c_[0 * k, 1 + k, 1 + j], np.c_[1 + k, 1 + seiten + k, 1 + seiten + j], np.c_[1 + k, 1 + seiten + j, 1 + j]]); f = f if fnormalen(G, f).sum(0) @ n > 0 else f[:, ::-1]; z = len(G)
    return np.vstack([G + n * dick, G - n * dick]), np.vstack([f, f[:, ::-1] + z]), np.vstack([np.tile(n, (z, 1)), np.tile(-n, (z, 1))])
