# Erzeugt mensch<N>_spiel.glb und mensch<N>_fern.glb. Aufruf über bau.sh.
import hashlib, os, re, sys, tempfile, time
import numpy as np
from netz import *
from sicht import Stufe, sichtbarkeit, ausdehnen, MENSCH, HIER, NAME
from schale import einwandig, schnittebenen, reissverschluss, glaetten, nachbarn
from reduktion import *
from ersatz import *
from messpunkte import messpunkte
import regeln as R

TMP = os.environ.get('SPIEL_TMP', os.path.join(tempfile.gettempdir(), 'spielfassung'))


class Schale:
    pass


def merken(S, ohne):
    """Sichtbarkeit ist der langsamste Schritt: Ergebnis im Zwischenordner ablegen (Schlüssel = Inhalt der Eingaben)"""
    h = hashlib.md5(); [h.update(np.ascontiguousarray(a).tobytes()) for a in (S.V, S.F, np.round(S.P, 4), ohne)]; h.update(b'maul' * ('maul' in S.posen)); os.makedirs(TMP, exist_ok=True); d = f'{TMP}/sicht_{h.hexdigest()}.npz'
    if os.path.exists(d): z = np.load(d); return z['a'], z['b']
    a, b = sichtbarkeit(S, 100, ohne); np.savez(d, a=a, b=b); return a, b


def schale_bauen(S, fern):
    """sichtbare Haut der Stufe als verschweißtes Netz"""
    nurb = S.maske(R.ENTFAELLT_FERN if fern else R.ENTFAELLT); klein = S.maske('|'.join(m for m, _ in R.STIFT) + '|' + R.INSCHRIFT) & ~nurb
    for mu, *_ in R.ZOTTELN + R.RIEMEN: klein |= S.maske(mu) & ~nurb
    frei, oben = merken(S, nurb | klein); H = Schale(); H.S = S; H.frei = frei; H.nurb = nurb; H.klein = klein
    H.anteil = (0.3 * frei + 0.7 * oben) / 50.0; sicht = (frei >= 2) | (S.maske(R.GANZ) if R.GANZ else False); behalt = np.zeros(len(S.F), bool)
    pfeil = S.maske(r'^pfeil')
    for t in range(len(S.teile)):
        k = np.where(S.ft == t)[0]; behalt[k] = not (pfeil[k[0]] or nurb[k[0]] or klein[k[0]] or not sicht[k].any())
    H.zopf = [abstehend(S.V, S.F, np.where(S.maske(mu) & ~nurb)[0], cKDTree(S.V[np.unique(S.F[S.maske(unter)])]), ab) for mu, unter, ab, *_ in R.ZOPF]
    for k in H.zopf: behalt[k] = False
    for unter, tuch, y in R.UNTERTUCH:
        k = np.where(S.maske(unter) & (S.V[S.F].mean(1)[:, 1] > y))[0]; d = np.where(S.maske(tuch))[0]
        if len(k) and len(d):
            st = Strahlen(S.V, S.F[d]); m = S.V[S.F[k]].mean(1); r = np.tile([0., 0, -1], (len(k), 1)); zu = np.ones(len(k), bool)
            for x in (-0.06, 0, 0.06): t = st.treffer(m + [x, 0, 0.01], r); zu &= (t[0] >= 0) & (t[1] < 0.15)
            behalt[k[zu]] = False; print(f'    unter dem Tuch entfernt: {zu.sum()} Dreiecke')
    # 1. Schnittringe benachbarter Teile angleichen, Schnittkappen weg
    ebenen = schnittebenen(S.V, S.F, S.ft, S.teile)
    for e in ebenen: behalt[e[4]] = False; behalt[e[5]] = False
    gut3 = lambda F: (F[:, 0] != F[:, 1]) & (F[:, 1] != F[:, 2]) & (F[:, 2] != F[:, 0])
    her = np.where(behalt)[0]; w, erste = verschweissen(S.V); V = S.V[erste]; F = w[S.F[her]]; lab = S.ft[her]; ok = gut3(F); F, lab, her = F[ok], lab[ok], her[ok]
    for a, b, n, d, _, _ in ebenen:
        idx = np.where((lab == a) | (lab == b))[0]
        if len(np.intersect1d(F[lab == a], F[lab == b])) > 30: continue          # Körper: Randpunkte sind schon gleich
        if not (lab[idx] == a).any() or not (lab[idx] == b).any(): continue
        F2, l2, vo, gut = reissverschluss(V, F[idx], lab[idx], a, b, n, d); m = len(idx)
        F[idx] = F2[:m]; her = np.r_[her, her[idx][vo]]; lab = np.r_[lab, l2[m:]]; F = np.vstack([F, F2[m:]])
        print(f'    Schnitt {S.teile[a]} | {S.teile[b]}: {gut:.0%} der Randkanten gemeinsam')
    ok = gut3(F); F, lab, her = F[ok], lab[ok], her[ok]
    # 2. verdeckte Flächen weg; der Sicherheitsrand läuft über die Schnittringe hinweg weiter
    si = sicht[her]; s = si.copy(); haut = np.isin(lab, S.nummern(r'^(kopf|hals|hand_._griff|hand_.)$'))
    for q, rand in zip((haut, ~haut), R.RAND[fern]): s[q] = ausdehnen(V, F[q], si[q], rand)
    A = np.linalg.norm(fnormalen(V, F), axis=1) / 2
    for t, n in enumerate(S.teile):
        k = np.where(lab == t)[0]
        if len(k) and re.search(R.EINWANDIG, n):
            w1 = einwandig(V, F[k], H.anteil[her[k]]); print(f'    einwandig {n}: {A[k[w1]].sum() / A[k].sum():.0%} der Fläche'); s[k] &= w1
        k = k[s[k]]
        if len(k): st = stuecke(F[k], len(V)); s[k] = (np.bincount(st, A[k] * (H.anteil[her[k]] > 0.004)) > 1.2e-5)[st]
        # kleine Löcher in der Schale wieder schließen (Faltentiefen, die nur zufällig kein Strahl trifft)
        k = np.where((lab == t) & ~s)[0]
        if len(k): st = stuecke(F[k], len(V)); s[k] = (np.bincount(st, A[k]) < 8e-4)[st]
    F, lab, her = F[s], lab[s], her[s]
    F, V, rep, _ = kompakt(F, V, erste)
    H.V, H.F, H.teil, H.her, H.rep = V, F, lab, her, rep; H.mat = S.fm[her]; H.P = S.P[:, rep]
    H.N = punktnormalen(V, F); flecken(H, fern)
    # verdeckte Randstreifen leicht nach innen legen und ihren ausgefransten Rand glätten
    sp = np.zeros(len(V), bool); sp[F[sicht[her]]] = True      # (R.GANZ gilt hier als sichtbar)
    u, fk, z = kanten(F); rk = u[z == 1]; ver = ~sp[rk].any(1); ra = rk[ver]; n = len(V)
    vb = coo_matrix((np.ones(len(ra) * 2), (np.r_[ra[:, 0], ra[:, 1]], np.r_[ra[:, 1], ra[:, 0]])), shape=(n, n)).tocsr(); g = np.asarray(vb.sum(1)).ravel(); zw = g == 2
    X = V.copy()
    for _ in range(60): X[zw] = 0.5 * X[zw] + 0.5 * (vb @ X)[zw] / 2
    dx = X - V; l = np.linalg.norm(dx, axis=1); dx *= (np.minimum(l, 0.006) / np.maximum(l, 1e-9))[:, None]
    dist = cKDTree(V[sp]).query(V)[0]; H.tief = np.where(sp, 0, dist); V = V + dx - H.N * np.minimum(0.0045, 0.5 * H.tief)[:, None]
    # feines Relief vor dem Reduzieren glätten
    fest = np.zeros(n, bool); fest[rk] = True; name = [S.teile[t] for t in range(len(S.teile))]; sig = np.array([R.wert(R.GLATT, x, 0.0015) for x in name])[lab]
    for s in np.unique(sig):
        if s == 0: continue
        k = sig == s; q = np.unique(F[k]); m = np.zeros(n, bool); a = np.zeros(n, bool); a[F[~k]] = True; m[q] = True; inv = np.full(n, -1); inv[q] = np.arange(len(q))
        V[q] = glaetten(V[q], inv[F[k]], s, (fest | a)[q])
    H.Vg = V; H.Ng = punktnormalen(V, F); H.sichtbar = sp
    print(f'    Schale: {len(S.F)} → {len(F)} Dreiecke ({len(ebenen)} Schnittringe)')
    return H


def feinteilen(V, F, l, tief, teile, laenge):
    """zu lange Kanten der genannten Teile halbieren; angrenzende Dreiecke jeden Teils gehen mit, es bleibt fugenlos"""
    for _ in range(400):
        k = np.where(np.isin(l // 1000, teile))[0]
        if not len(k): break
        e = np.sort(np.vstack([F[k][:, [0, 1]], F[k][:, [1, 2]], F[k][:, [2, 0]]]), 1); d = np.linalg.norm(V[e[:, 0]] - V[e[:, 1]], axis=1); i = d.argmax()
        if d[i] <= laenge: break
        a, b = e[i]; neu = len(V); V = np.vstack([V, (V[a] + V[b]) / 2]); tief = np.r_[tief, max(tief[a], tief[b])]
        q = np.where((F == a).any(1) & (F == b).any(1))[0]; f1 = F[q].copy(); f2 = F[q].copy(); f1[f1 == b] = neu; f2[f2 == a] = neu; F[q] = f1; F = np.vstack([F, f2]); l = np.r_[l, l[q]]
    return V, F, l, tief


def verbund(S, teil):
    """Hautteile, die beim Reduzieren als eine Fläche gelten (R.VERBUND), auf eine gemeinsame Nummer legen; ohne Regel unverändert"""
    t = S.nummern(R.VERBUND) if R.VERBUND else []
    return np.where(np.isin(teil, t), t[0], teil) if t else teil


def flecken(H, fern):
    """kleine Materialflecken (Rost, Scharten, Maserung) bekommen das Material ringsum: jede Farbgrenze kostet beim Reduzieren viele Dreiecke"""
    for muster, *g in R.FLECK:
        k = np.where(np.isin(H.teil, H.S.nummern(muster)))[0]
        if not len(k): continue
        holz = np.array([bool(re.search(g[2], m[0])) for m in H.S.mats]) if len(g) > 2 else np.ones(len(H.S.mats), bool)
        a, b = nachbarn(H.F[k]); A = np.linalg.norm(fnormalen(H.V, H.F[k]), axis=1) / 2; m = H.mat[k].copy(); vor = m.copy()
        for _ in range(8 if len(g) > 2 else 4):
            g0 = m[a] == m[b]; _, st = connected_components(coo_matrix((np.ones(g0.sum()), (a[g0], b[g0])), shape=(len(k),) * 2), directed=False); fl = np.bincount(st, A); x, y = np.r_[a[~g0], b[~g0]], np.r_[b[~g0], a[~g0]]
            q = (fl[st[x]] < g[fern] * 1e-4) & (fl[st[y]] > fl[st[x]]) & holz[m[x]] & holz[m[y]]
            if not q.any(): break
            z = coo_matrix((np.ones(q.sum()), (st[x[q]], m[y[q]])), shape=(len(fl), len(H.S.mats))).tocsr(); neu = np.asarray(z.argmax(1)).ravel(); hat = np.asarray(z.sum(1)).ravel() > 0; m = np.where(hat[st], neu[st], m)
        H.mat[k] = m; print(f'    Flecken {muster}: {(m != vor).sum()} Dreiecke umgefärbt')


def farben(S, X, mat):
    """Punktfarbe je Ort und Material (1, wo das Material keine hat)"""
    c = np.ones((len(X), 3))
    for m in S.fc:
        k = mat == m
        if k.any(): c[k] = S.farbe(X[k], m)
    return c


def reduzieren(H, ziel, fern, mehr=0, nach=None, versuch=0):
    S = H.S; n = len(H.V); name = S.teile; nt = len(name); A = np.linalg.norm(fnormalen(H.V, H.F), axis=1); ant = H.anteil[H.her]
    # Punkte je (Punkt, Teil, Material) vervielfachen: Teil- und Materialgrenzen werden zu Nähten, die gemeinsam wandern
    vt = verbund(S, H.teil); u, erst, inv = np.unique(np.c_[H.F.reshape(-1), np.repeat(vt * 1000 + H.mat, 3)], axis=0, return_index=True, return_inverse=True); q = u[:, 0]; qt = H.teil[erst // 3]; F = inv.reshape(-1, 3)
    # Wichtigkeit: Teilname × Sichtbarkeit (weich über die Fläche) × Gesichtslage
    v = np.zeros(n); g = np.zeros(n)
    for i in range(3): np.add.at(v, H.F[:, i], ant * A); np.add.at(g, H.F[:, i], A)
    v /= np.maximum(g, 1e-20); teilant = np.bincount(H.teil, ant * A, nt) / np.maximum(np.bincount(H.teil, A, nt), 1e-20)
    hell = lambda x: np.clip(R.DUNKEL[fern] + 2.2 * x, 0, 1.0)
    p = H.V[q]; gy, gz = S.gesicht(); ge = np.isin(qt, S.nummern(r'^kopf$')) * np.exp(-((p[:, 0] / 0.062) ** 4 + ((p[:, 1] - gy) / 0.075) ** 4)) * np.clip((p[:, 2] - gz) / 0.03, 0, 1)
    imp = np.array([R.wert((R.WICHTIG_FERN if fern else []) + R.WICHTIG, x, 1.0) for x in name])[qt] * hell(v[q]) * (1 + (R.GESICHT[fern] - 1) * ge); mi = 0.12; imp = np.maximum(imp, mi) / mi
    if nach is not None: imp = imp * nach[q]
    wn = np.array([R.wert(R.NORMAL, x, R.NORMAL_STD) for x in name])[qt]; wp = (R.GELENK * hell(teilant) / mi)[qt]
    lage = [P[q] for P in H.P]
    if 'maul' in S.posen:                        # Lippen und Mundwände liegen im geschlossenen Mund aufeinander: jedes Teil bekommt seine eigene Lage im offenen
        for t in S.nummern(r'^(kopf|kiefer)(_mund(wand)?)?$'): i = np.unique(S.F[S.ft == t]); k = qt == t; j = i[cKDTree(S.V[i]).query(H.V[q[k]])[1]]; [np.put_along_axis(a, np.where(k)[0][:, None], P[j], 0) for a, P in zip(lage, S.P)]
    attr = np.hstack([(H.Vg[q] - H.V.mean(0)) * np.sqrt(np.maximum(imp * imp - 1, 0))[:, None], H.Ng[q] * (wn * imp)[:, None]] + [(a - P.mean(0)) * wp[:, None] for a, P in zip(lage, H.P)])
    if S.fc:                                     # Punktfarben lenken leicht mit, gerechnet mit der hellen, sichtbaren Farbe (Wurzel = etwa Helligkeitsempfinden)
        fa = np.sqrt(farben(S, H.V[q], u[:, 1] % 1000)); attr = np.hstack([attr, fa * (R.FARBE * imp)[:, None]])
    offen = np.isin(H.teil, S.nummern(S.offen)); teile = []; offen_oder = offen; ziel0 = ziel
    for muster, z, *ganz in (R.EIGEN_FERN if fern else R.EIGEN):
        k = np.isin(H.teil, S.nummern(muster))
        if k.any(): f0, _ = meshopt(lage[S.posen.index(ganz[0])], F[k], np.hstack([H.Vg[q] - H.V.mean(0)] + ([fa * R.FARBE] if S.fc else [])), z, kleinteile_weg=False) if ganz else meshopt(H.Vg[q], F[k], attr, z); teile.append(f0); ziel -= len(f0); offen_oder = offen_oder | k
    f1, e1 = meshopt(H.Vg[q], F[~offen_oder], attr, ziel - mehr); teile.append(f1)
    if offen.any():
        gr = np.isin(H.teil, S.nummern(S.griff)); z = int(np.isin(u[f1[:, 0], 1] // 1000, S.nummern(S.griff)).sum())
        f2, _ = meshopt(H.Vg[q], F[offen], attr, z); teile.append(f2)
    f = np.vstack(teile); l = u[f[:, 0], 1]
    if R.VERBUND:                                # Teilname je Dreieck der gemeinsamen Haut: der des nächsten Dreiecks der hohen Fassung
        k, h = (np.where(np.isin(x, S.nummern(R.VERBUND)))[0] for x in (l // 1000, H.teil)); p, r = H.Vg[q[f[k]]], H.Vg[H.F[h]]; nn = lambda x: einheit(np.cross(x[:, 1] - x[:, 0], x[:, 2] - x[:, 0])) * 0.02
        l[k] = H.teil[h[cKDTree(np.c_[r.mean(1), nn(r)]).query(np.c_[p.mean(1), nn(p)])[1]]] * 1000 + l[k] % 1000
    f, _, ecke = (lambda r: (r[0], None, r[1]))(kompakt(q[f]))
    V = H.Vg[ecke]; tief = H.tief[ecke]
    z0 = len(f)
    for muster, *laenge in R.GLEICHMAESSIG:
        V, f, l, tief = feinteilen(V, f, l, tief, S.nummern(muster), laenge[fern])
    if abs(len(f) - z0 - mehr) > 15 and versuch < 6: return reduzieren(H, ziel0, fern, len(f) - z0 if not versuch else (mehr + len(f) - z0) // 2, nach, versuch + 1)
    return V, f, l // 1000, l % 1000, tief


def stab(S, t, abschnitte):
    """Wurfarm als vierkantiger Stab entlang der Bogenachse → [(Material, V, F, N)] je Seitenfläche"""
    k = np.where(S.ft == t)[0]; X = S.V[np.unique(S.F[k])]; o, u = (S.V[np.unique(S.F[S.maske(f'^{n}$')])] for n in ('bogen_oben', 'bogen_unten'))
    hoch = einheit(o[o[:, 1].argmax()] - u[u[:, 1].argmin()]); quer = np.array([1.0, 0, 0]); vorn = einheit(np.cross(quer, hoch)); h = X @ hoch; aus = []; ringe = []
    for a in np.linspace(h.min() + 0.004, h.max() - 0.004, abschnitte + 1):
        w = 0.004
        while (abs(h - a) < w).sum() < 12: w *= 1.4
        Y = X[abs(h - a) < w]; v, x = Y @ vorn, Y @ quer; v, x = (v - v.mean()) * 0.86 + v.mean(), (x - x.mean()) * 0.86 + x.mean(); ringe.append([hoch * a + vorn * vv + quer * xx for vv, xx in ((v.min(), x.min()), (v.min(), x.max()), (v.max(), x.max()), (v.max(), x.min()))])
    ringe = np.array(ringe); FN = einheit(fnormalen(S.V, S.F[k])); baum = cKDTree(np.c_[S.V[S.F[k]].mean(1), FN * 0.02])
    def flaeche(P, aussen):
        n = einheit(np.cross(P[1] - P[0], P[2] - P[0])); f = np.array([[0, 1, 2], [0, 2, 3]])
        if n @ aussen < 0: n = -n; f = f[:, ::-1]
        _, i = baum.query(np.c_[P.mean(0)[None], n[None] * 0.02], k=min(40, len(k))); m = np.bincount(S.fm[k][i[0]]).argmax(); aus.append((int(m), P, f, np.tile(n, (4, 1))))
    for i in range(abschnitte):
        for j in range(4): P = np.array([ringe[i][j], ringe[i][(j + 1) % 4], ringe[i + 1][(j + 1) % 4], ringe[i + 1][j]]); flaeche(P, P.mean(0) - (ringe[i].mean(0) + ringe[i + 1].mean(0)) / 2)
    flaeche(ringe[0], -hoch); flaeche(ringe[-1], hoch)
    return aus


def nachbessern(H, ziel, fern):
    """meshoptimizer mittelt den Fehler über die Fläche und opfert dabei Enden (Stiefelschaft wird zum Kegel). Darum die wirkliche
    Abweichung messen, zu grobe Stellen wichtiger machen und neu reduzieren."""
    tol = R.TOLERANZ[fern]; nach = np.ones(len(H.V)); HP = H.Vg[H.F].mean(1); HN = einheit(fnormalen(H.Vg, H.F)); s = H.anteil[H.her] > 0.03; bestes = None
    A = np.linalg.norm(fnormalen(H.Vg, H.F), axis=1) * np.clip(H.anteil[H.her], 0, 0.5); gy, gz = H.S.gesicht(); ge = np.isin(H.teil, H.S.nummern(r'^kopf$')) & (abs(HP[:, 0]) < 0.062) & (abs(HP[:, 1] - gy) < 0.075) & (HP[:, 2] > gz + 0.015)
    fein = np.array([R.wert(R.TOL_FEIN, x, 1.0) for x in H.S.teile])[H.teil] * np.where(ge, R.TOL_GESICHT[fern], 1.0)
    u, _, _ = kanten(H.F); n = len(H.V); E = coo_matrix((np.ones(len(u) * 2), (np.r_[u[:, 0], u[:, 1]], np.r_[u[:, 1], u[:, 0]])), shape=(n, n)).tocsr(); g1 = np.maximum(np.asarray(E.sum(1)).ravel(), 1)
    for i in range(R.RUNDEN):
        M = reduzieren(H, ziel, fern, 0, nach); r = np.zeros(len(H.F)); d, g, _ = Naechster(M[0], M[1], verbund(H.S, M[2]), wn=0.004)(HP[s], HN[s], verbund(H.S, H.teil[s])); r[s] = np.minimum(np.linalg.norm((M[0][M[1][d]] * g[:, :, None]).sum(1) - HP[s], axis=1), 0.08); r /= fein
        note = (A * np.clip(r / tol - 0.5, 0, 3) ** 2).sum(); print(f'    Durchgang {i + 1}: {len(M[1])} Dreiecke, {(A * (r > tol)).sum() / A.sum():.2%} der Fläche über {tol * 1000:.0f} mm, größte Abweichung {(r * fein).max() * 1000:.0f} mm')
        if bestes is None or note < bestes[0]: bestes = (note, M)
        if os.environ.get('TABELLE') and i == R.RUNDEN - 1:
            z, g0 = np.bincount(H.teil, A * (r > tol)), np.bincount(H.teil, A); print('    zu grob (Anteil am Teil): ' + ' · '.join(f'{H.S.teile[j]} {z[j] / g0[j]:.0%}' for j in np.argsort(-z)[:25] if z[j]))
        b = np.zeros(len(H.V)); np.maximum.at(b, H.F, np.repeat(np.clip(r / tol, 0, 4)[:, None], 3, 1))
        for _ in range(12): b = np.maximum(b * 0.98, (E @ b) / g1)
        nach = np.minimum(nach * np.clip(b, 0.9, 3), 5 if fern else 12)
    return bestes[1]


def bauen(nr, fern=False):
    t0 = time.time(); S = Stufe(nr); print(f'  Stufe {nr} {"fern" if fern else "spiel"}: hoch {S.gesamt} Dreiecke')
    H = schale_bauen(S, fern); print(f'    [{time.time() - t0:.0f} s]')
    # Kleinteile
    extra = []
    w = {}
    for t, n in enumerate(S.teile):
        k = np.where(S.ft == t)[0]
        if not H.klein[k[0]] or H.nurb[k[0]] or n.startswith('pfeil') or any(re.search(z[0], n) for z in R.ZOTTELN + R.RIEMEN): continue
        m = S.fm[k[0]]; si = H.frei[k] >= 2
        if re.search(R.INSCHRIFT, n):
            basis = n.replace('_inschrift', ''); kb = S.ft == S.teile.index(basis); st = zeichenfelder(S.V, S.F[k], si, Strahlen(S.V, S.F[kb]))
        else: st = stifte(S.V, S.F[k], si, next(z for mu, z in R.STIFT if re.search(mu, n)))
        for v, f, nn in st: extra.append((t, m, v, f, nn))
    for mu, *z in R.ZOTTELN:
        k = np.where(S.maske(mu))[0]
        if len(k): i, f = np.unique(S.F[k], return_inverse=True); extra += [(S.ft[k[0]], S.fm[k[0]], *x) for x in zotteln(S.V[i], f.reshape(-1, 3), S.C[i].mean(1), H.frei[k] >= 2, z[fern], not fern)]
    for (_, _, _, *z), k in zip(R.ZOPF, H.zopf):
        if len(k): extra.append((S.ft[k[0]], S.fm[k[0]], *strang(S.V, S.F[k], *z[fern])))
    for mu, mat, *z in R.PLATTE:
        k = np.where(S.maske(mu))[0]; m = [i for i, x in enumerate(S.mats) if x[0] == mat]
        if len(k) and m: extra.append((S.ft[k[0]], m[0], *platte(S.V, S.F[k], z[fern])))
    riemen = []
    for mu, *z in R.RIEMEN:
        k = np.where(S.maske(mu))[0]
        if len(k): riemen.append((k, Riemen(S.V, S.F[k], H.frei[k] >= 2, *z[fern]), mu))
    if fern:
        for n, mat, z, vor in R.BAENDER_FERN:
            for seite in (-1, 1):
                k = np.where(S.maske(f'^{n}$') & np.array([m[0] == mat for m in S.mats])[S.fm] & (H.frei >= 2) & (S.V[S.F].mean(1)[:, 0] * seite > 0))[0]
                if len(k): extra.append((S.teile.index(n), S.fm[k[0]], *band(S.V, S.F[k], z, vor)))
        for n, z in R.STAB_FERN:
            if n in S.teile: extra += [(S.teile.index(n), m, *x) for m, *x in stab(S, S.teile.index(n), z)]
    pfeil = pfeil_holen(nr, fern) + messpunkte(S, R.VERSCHIEBEN if fern else []); ne = sum(len(e[3]) for e in extra) + sum(x[1].zahl for x in riemen) + sum(len(p['F']) for p in pfeil)
    V, F, ft, fm, tief = nachbessern(H, R.ZIEL['fern' if fern else 'spiel'] - ne, fern)
    # Anpassung an die hohe Schale
    hp, hn, hw, ht = H.V, H.N, None, None; A = np.linalg.norm(fnormalen(H.V, H.F), axis=1) / 2
    HP = H.V[H.F].mean(1); HN = einheit(fnormalen(H.V, H.F)); sicht = 1 - np.clip(H.tief[H.F].mean(1) / 0.004, 0, 0.98); HW = A * sicht
    rand = np.zeros(len(V)); u, _, z = kanten(F); rand[u[z == 1]] = 0.02
    if R.FEST:                                   # Mundhöhle und Mundspalt: im geschlossenen Mund entscheiden Millimeter, ob ein Punkt am Kiefer oder am Kopf hängt
        a, b = (F[np.isin(ft, S.nummern(x))] for x in (r'^kopf$', r'^kiefer$')); rand[np.intersect1d(a, b)] = 1; rand[F[np.isin(ft, S.nummern(R.FEST))]] = 1
    fv, hv = verbund(S, ft), verbund(S, H.teil); V = anpassen(V, F, fv, HP, HN, HW, hv, fest=rand, grenze=R.GRENZE[fern])
    if R.DREHEN:
        k = np.isin(ft, S.nummern(R.DREHEN)); h = np.isin(H.teil, S.nummern(R.DREHEN)); F[k], z = kanten_drehen(V, F[k], fv[k] * 1000 + fm[k], HP[h], HN[h], hv[h] * 1000 + H.mat[h]); print(f'    {z} Kanten gedreht')
    for mu, *h in R.AUFLIEGEND:
        k = F[np.isin(ft, S.nummern(mu))]; q = np.unique(k)
        if h[fern] and len(q): n = punktnormalen(V, k)[q]; n[:, 1] = np.maximum(n[:, 1], 0); V[q] += n * h[fern]   # nie nach unten: der Umhangsaum wird vermessen
    for mu, d in R.VERSCHIEBEN if fern else (): V[np.unique(F[np.isin(ft, S.nummern(mu))])] += d
    for k, rm, mu in riemen:               # Riemen über die fertige Haut legen, Schnalle und Ende gehen mit
        haut = np.isin(ft, S.nummern(R.HAUT_DARUNTER)); rm.legen(Strahlen(V, F[haut])); q = np.unique(F[np.isin(ft, S.nummern(mu[:-1] + '_'))]); V[q] += rm.mitnehmen(V[q])
        extra.append((S.ft[k[0]], S.fm[k[0]], *rm.netz())); print(f'    Riemen {S.teile[S.ft[k[0]]]}: {rm.zahl} Dreiecke, angehoben im Mittel {rm.hub.mean() * 1000:.1f} mm, höchstens {rm.hub.max() * 1000:.1f} mm')
    g, N = normalen(V, F, fv, HP, HN, HW, hv, np.array([R.wert(R.KANTE, x, 75) for x in S.teile])[ft])
    print(f'    angepasst [{time.time() - t0:.0f} s]')
    if os.environ.get('TABELLE'):
        z = np.bincount(ft, minlength=len(S.teile)); print('    ' + ' · '.join(f'{S.teile[i]} {z[i]}' for i in np.argsort(-z) if z[i]))
    M = dict(V=V, F=F, ft=ft, fm=fm, g=g, N=N, extra=extra, pfeil=pfeil, S=S, H=H)
    if S.fc:
        # eine Farbe je Ort und Material, über alle Teile gemeinsam ausgeglichen: am Schnitt zweier Teile kann keine Naht entstehen
        u, inv = np.unique(np.c_[F.reshape(-1), np.repeat(fm, 3)], axis=0, return_inverse=True); cf = inv.reshape(-1, 3); hc = farben(S, H.V[H.F].reshape(-1, 3), np.repeat(H.mat, 3)).reshape(-1, 3, 3).mean(1)
        M['c'] = cf; M['C'] = farbverlauf(V, F, fv * 1000 + fm, cf, farben(S, V[u[:, 0]], u[:, 1]), HP, HN, HW, hv * 1000 + H.mat, hc)
    return M


def tuchmaterial(teil, mat):
    return (mat[0] + '_umhang', *mat[1:]) if re.search(R.EINWANDIG, teil) and not re_doppelt(mat[0].lower()) else mat


def reliefmaterial(S, t, mat):
    """Rauheit aus der Streuung der hohen Normalen, Farbe dunkler (Schatten zwischen den Ringen): sonst glänzt die Kette wie Blech"""
    if not re.search(R.RELIEF, S.teile[t]): return mat
    k = S.ft == t; F = S.F[k]; w, erste = verschweissen(S.V[np.unique(F)]); inv = np.full(len(S.V), -1); inv[np.unique(F)] = w; V = S.V[np.unique(F)][erste]; f = inv[F]
    n = punktnormalen(V, f); g = punktnormalen(glaetten(V, f, 0.011, np.zeros(len(V), bool)), f); streu = 1 - np.clip((n * g).sum(1), 0, 1).mean()
    r = min(0.85, (mat[3] ** 4 + 2 * streu) ** 0.25); print(f'    Relief {S.teile[t]}: Rauheit {mat[3]:.2f} → {r:.2f}')
    return (mat[0], tuple(x * R.RELIEF_FARBE for x in mat[1]), mat[2], round(r, 3), *mat[4:])


def pfeil_holen(nr, fern):
    if NAME != 'mensch': return []
    d = os.path.join(MENSCH, R.PFEIL.format(nr)); p = glb_lesen(d)
    for q in p: q['teil'] = 'pfeil'
    if not fern: return p
    # Fernfassung: alle Stücke zusammen auf wenige Dreiecke, Materialgrenzen bleiben
    o = np.cumsum([0] + [len(q['V']) for q in p]); V = np.concatenate([q['V'] for q in p]); m = np.concatenate([np.full(len(q['V']), i) for i, q in enumerate(p)]); F = np.concatenate([q['F'] + k for q, k in zip(p, o)])
    w, _ = verschweissen(V); u, e, inv = np.unique(np.c_[w, m], axis=0, return_index=True, return_inverse=True); f, _ = meshopt(V[e], inv.reshape(-1)[F], np.zeros((len(e), 1)), R.PFEIL_FERN); aus = []
    for i, q in enumerate(p):
        k = f[m[e][f[:, 0]] == i]
        if len(k): g, v, _ = kompakt(k, V[e]); n = np.repeat(einheit(fnormalen(v, g)), 3, 0); aus.append(dict(teil='pfeil', mat=q['mat'], V=v[g].reshape(-1, 3), N=n, F=np.arange(g.size).reshape(-1, 3)))
        if len(k) and 'C' in q: aus[-1]['C'] = q['C'][cKDTree(q['V']).query(aus[-1]['V'])[1]]
    return aus


def prims_bauen(M):
    S = M['S']; aus = []; _, er, gn = np.unique(np.round(M['N'] * 2000), axis=0, return_index=True, return_inverse=True); gn = er[gn.reshape(-1)]
    for t in range(len(S.teile)):
        for m in range(len(S.mats)):
            k = (M['ft'] == t) & (M['fm'] == m)
            if k.any():
                e = np.c_[M['F'][k].reshape(-1), gn[M['g'][k].reshape(-1)]]; u, erst, inv = np.unique(e, axis=0, return_index=True, return_inverse=True)
                aus.append(dict(teil=S.teile[t], mat=reliefmaterial(S, t, tuchmaterial(S.teile[t], S.mats[m])), V=M['V'][u[:, 0]], N=M['N'][u[:, 1]], F=inv.reshape(-1, 3)))
                if m in S.fc: aus[-1]['C'] = M['C'][M['c'][k].reshape(-1)[erst]]
        for m in sorted({e[1] for e in M['extra'] if e[0] == t}):
            ex = [e for e in M['extra'] if e[:2] == (t, m)]
            o = np.cumsum([0] + [len(e[2]) for e in ex]); aus.append(dict(teil=S.teile[t], mat=S.mats[ex[0][1]], V=np.vstack([e[2] for e in ex]), N=np.vstack([e[4] for e in ex]), F=np.vstack([e[3] + k for e, k in zip(ex, o)])))
            if m in S.fc: aus[-1]['C'] = S.farbe(aus[-1]['V'], m)
    for n in R.MERKER:
        if n not in {q['teil'] for q in aus} and n in S.alle:
            q = S.alle[n]; m = q['V'][q['F']].mean((0, 1)); v = m + np.array([[0, 0, 0], [2e-4, 0, 0], [0, 2e-4, 0]]); aus.append(dict(teil=n, mat=q['mat'], V=v, N=np.tile([0., 0, 1], (3, 1)), F=np.array([[0, 1, 2]])))
    return aus + M['pfeil']


if __name__ == '__main__':
    ziel = os.environ.get('ZIELORDNER', MENSCH)
    for nr in [int(x) for x in sys.argv[1:]] or [1, 2, 3]:
        for fern in {'spiel': [False], 'fern': [True]}.get(os.environ.get('NUR'), [False, True]):
            M = bauen(nr, fern); p = prims_bauen(M); d = f'{ziel}/{NAME}{nr}_{"fern" if fern else "spiel"}.glb'; glb_schreiben(d, p)
            z = sum(len(q['F']) for q in p); o = sum(len(q['F']) for q in p if re.match(M['S'].offen, q['teil'])); print(f'  → {d}: {z - o} Dreiecke gezeichnet (+{o} offene Hand), {os.path.getsize(d) / 1024:.0f} KB')
