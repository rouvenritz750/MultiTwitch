# animation/skelett.js misst Bogen, Köcher, Federbusch und Zipfel an den Punkten der Geometrie (Sehnenrille ±6 mm, Biegestellen
# ±3 cm …). In der reduzierten Fassung liegt in diesen Fenstern oft kein Punkt mehr: die Sehne fehlt (NaN) oder sitzt schief.
# Darum kommen die Randpunkte dieser Fenster aus der hohen Fassung als Dreiecke ohne Fläche (i,i,i) mit: messbar, aber nie gezeichnet.
# Ob es passt, prüft messen.mjs. Ändern sich die Fenster in skelett.js, müssen sie hier mitgezogen werden.
import json, os, re
import numpy as np
from netz import einheit
from sicht import QUELLE


def rand(X, achsen):
    """Punkte mit kleinstem und größtem Wert je Achse"""
    return [X[i] for a in achsen for i in ((X @ a).argmin(), (X @ a).argmax())] if len(X) else []


def brusthoehe():
    g = json.load(open(os.path.join(QUELLE, 'gelenke.json'))); return g['brust'][2] if 'brust' in g else g['rumpf'][2] + 0.36 * (g['hals'][2] - g['rumpf'][2])


def messpunkte(S, verschieben=()):
    E = np.eye(3); aus = {}
    def teil(n, filter=None):
        if n not in S.teile: return np.zeros((0, 3))
        return S.V[np.unique(S.F[S.ft == S.teile.index(n)])]
    b, o, u = teil('bogen'), teil('bogen_oben'), teil('bogen_unten')
    if len(b) and len(o) and len(u):
        so, su = o[o[:, 1].argmax()], u[u[:, 1].argmin()]; g = (b.min(0) + b.max(0)) / 2; hoch = einheit(so - su); vorn = einheit(np.cross(E[0], hoch)); ho, hu = (o - g) @ hoch, -(u - g) @ hoch
        recurve = ho.max() < 0.8; kante = 0.014 if recurve else 0.043
        aus['bogen'] = rand(b, E); fuer = lambda X, h, m, w: rand(X[abs(h - m) < w * 0.98], [vorn])
        aus['bogen_oben'] = [so, o[ho.argmax()]] + fuer(o, ho, ho.max() - kante, 0.006); aus['bogen_unten'] = [su, u[hu.argmax()]] + fuer(u, hu, hu.max() - kante, 0.006)
        for h in ([0.10, 0.18, 0.26, 0.34, 0.42] if recurve else [0.12, 0.26, 0.40, 0.54, 0.68]): aus['bogen_oben'] += fuer(o, ho, h, 0.03)
    k = teil('rumpf_koecher')
    if len(k): y = k[:, 1]; aus['rumpf_koecher'] = rand(k[y > y.max() - 0.05], E) + rand(k[y < y.min() + 0.04], E)
    for n, a, w, stellen in (('kopf_helm_busch', 2, 0.012, [0.12, 0.42, 0.7, 0.97]), ('rumpf_gugel_zipfel', 1, 0.02, [0.14, 0.42, 0.7, 0.98])):
        k = teil(n)
        if not len(k): continue
        x = k[:, a]; aus[n] = rand(k, [E[a]])
        for t in stellen: aus[n] += rand(k[abs(x - (x.max() - (x.max() - x.min()) * t)) < w * 0.98], E)
    k = teil('rumpf_umhang')
    if len(k):                                   # Gitter der Umhangknochen: je Reihe beide Ränder und ein Punkt je Spalte
        oben = brusthoehe() + 0.03; unten = k[:, 1].min(); h = k[k[:, 2] < 0.02]; aus['rumpf_umhang'] = [k[k[:, 1].argmin()]]
        for i in range(6):
            r = h[abs(h[:, 1] - (oben + (unten - oben) * i / 5)) < 0.0295]; a, b2 = r[:, 0].min() + 0.02, r[:, 0].max() - 0.02; aus['rumpf_umhang'] += rand(r, [E[0]])
            for j in range(5):
                nah = r[abs(r[:, 0] - r[abs(r[:, 0] - (a + (b2 - a) * j / 4)).argmin(), 0]) < 0.02]; d = abs(nah[:, 0] - (a + (b2 - a) * j / 4)); q = nah[d < d.min() + 0.004]
                aus['rumpf_umhang'].append(q[abs(q[:, 2] - nah[:, 2].mean()).argmin()])
    p = []
    for n, X in aus.items():
        X = np.unique(np.array(X), axis=0); i = np.arange(len(X)); m = S.mats[S.fm[S.ft == S.teile.index(n)][0]]
        p.append(dict(teil=n, mat=m, V=X, N=np.tile([0., 0, 1], (len(X), 1)), F=np.c_[i, i, i]))
    for m in S.mats:                              # Sehnenbrücke des Reiterbogens: mittlere Höhe und vorderster Punkt, nach Material gemessen
        if 'sehnenbruecke' in m[0] and 'bogen_oben' in aus:
            X = S.V[np.unique(S.F[(S.ft == S.teile.index('bogen_oben')) & (S.fm == S.mats.index(m))])]; h = (X - g) @ hoch; X = np.array([X[((X - g) @ vorn).argmin()], X[abs(h - h.mean()).argmin()], X[h.argmin()], X[h.argmax()]]); i = np.arange(4)
            p.append(dict(teil='bogen_oben', mat=m, V=X, N=np.tile([0., 0, 1], (4, 1)), F=np.c_[i, i, i]))
    for q in p:
        for muster, d in verschieben:
            if re.search(muster, q['teil']): q['V'] = q['V'] + d
    return p
