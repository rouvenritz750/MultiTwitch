import numpy as np
def linien_abstand(S, TH, rbar, pts):
    """Abstand (m) jedes Kartenpunkts (S,TH) zu einer Polylinie pts=[(s,theta),...] im Kartenmaß."""
    X = S; Y = TH * rbar
    best = np.full(S.shape, 1e9); along = np.zeros(S.shape)
    P = [(s, t * rbar) for s, t in pts]
    L = 0
    for sh in (-2 * np.pi * rbar, 0, 2 * np.pi * rbar):
        acc = 0
        for (x0, y0), (x1, y1) in zip(P[:-1], P[1:]):
            y0s, y1s = y0 + sh, y1 + sh
            dx, dy = x1 - x0, y1s - y0s; l2 = dx * dx + dy * dy + 1e-12
            u = np.clip(((X - x0) * dx + (Y - y0s) * dy) / l2, 0, 1)
            d = np.hypot(X - (x0 + u * dx), Y - (y0s + u * dy))
            m = d < best; best[m] = d[m]; along[m] = (acc + u * np.sqrt(l2))[m]
            acc += np.sqrt(l2)
        L = acc
    return best, along / max(L, 1e-9)

def falte(S, TH, rbar, pts, h, w, profil='grat', ende=0.25):
    """Faltenrelief: 'grat' = weicher Wulst, 'rinne' = Kerbe, 'welle' = Wulst mit Kerben daneben.
    Ausblenden an beiden Enden (Anteil 'ende')."""
    d, a = linien_abstand(S, TH, rbar, pts)
    x = d / w
    if profil == 'welle':
        f = (1 - 2 * x * x) * np.exp(-x * x)
    else:
        f = np.exp(-x * x)
    taper = np.clip(np.minimum(a, 1 - a) / ende, 0, 1) if ende > 0 else 1
    taper = taper * taper * (3 - 2 * taper)
    sgn = -1 if profil == 'rinne' else 1
    return sgn * h * f * taper
