# Erzeugt mensch<N>_spiel.glb (mit Texturkoordinaten) und mensch<N>_fern.glb. Aufruf über bau.sh.
import hashlib, os, re, sys, tempfile, time
import numpy as np
from netz import *
from sicht import Stufe, sichtbarkeit, ausdehnen, MENSCH, HIER
from schale import einwandig, schnittebenen, reissverschluss, glaetten, nachbarn
from reduktion import *
import regeln as R

TMP = os.environ.get('SPIEL_TMP', os.path.join(tempfile.gettempdir(), 'spielfassung'))
OFFEN = r'^hand_l(_naegel|_handschuh)?$'       # offene linke Hand (nur ohne Bogen gezeichnet)


class Schale:
    pass


def merken(S, ohne):
    """Sichtbarkeit ist der langsamste Schritt: Ergebnis im Zwischenordner ablegen (Schlüssel = Inhalt der Eingaben)"""
    h = hashlib.md5(); [h.update(np.ascontiguousarray(a).tobytes()) for a in (S.V, S.F, np.round(S.P, 4), ohne)]; os.makedirs(TMP, exist_ok=True); d = f'{TMP}/sicht_{h.hexdigest()}.npz'
    if os.path.exists(d): z = np.load(d); return z['a'], z['b']
    a, b = sichtbarkeit(S, 100, ohne); np.savez(d, a=a, b=b); return a, b


def schale_bauen(S, fern):
    """sichtbare Haut der Stufe als verschweißtes Netz"""
    nurb = S.maske(R.NUR_BACKEN_FERN if fern else R.NUR_BACKEN); klein = S.maske('|'.join(m for m, _ in R.STIFT) + '|' + R.INSCHRIFT) & ~nurb
    frei, oben = merken(S, nurb | klein); H = Schale(); H.S = S; H.frei = frei; H.nurb = nurb; H.klein = klein
    H.anteil = (0.3 * frei + 0.7 * oben) / 50.0; sicht = frei >= 2; behalt = np.zeros(len(S.F), bool)
    pfeil = S.maske(r'^pfeil')
    for t in range(len(S.teile)):
        k = np.where(S.ft == t)[0]; behalt[k] = not (pfeil[k[0]] or nurb[k[0]] or klein[k[0]] or not sicht[k].any())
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
    for q, rand in ((haut, 0.022), (~haut, 0.008)): s[q] = ausdehnen(V, F[q], si[q], rand)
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
    H.N = punktnormalen(V, F)
    # verdeckte Randstreifen leicht nach innen legen und ihren ausgefransten Rand glätten
    sp = np.zeros(len(V), bool); sp[F[sicht[her]]] = True
    u, fk, z = kanten(F); rk = u[z == 1]; ver = ~sp[rk].any(1); ra = rk[ver]; n = len(V)
    vb = coo_matrix((np.ones(len(ra) * 2), (np.r_[ra[:, 0], ra[:, 1]], np.r_[ra[:, 1], ra[:, 0]])), shape=(n, n)).tocsr(); g = np.asarray(vb.sum(1)).ravel(); zw = g == 2
    X = V.copy()
    for _ in range(60): X[zw] = 0.5 * X[zw] + 0.5 * (vb @ X)[zw] / 2
    dx = X - V; l = np.linalg.norm(dx, axis=1); dx *= (np.minimum(l, 0.006) / np.maximum(l, 1e-9))[:, None]
    dist = cKDTree(V[sp]).query(V)[0]; H.tief = np.where(sp, 0, dist); V = V + dx - H.N * np.minimum(0.0045, 0.5 * H.tief)[:, None]
    # feines Relief vor dem Reduzieren glätten
    fest = np.zeros(n, bool); fest[rk] = True; name = [S.teile[t] for t in range(len(S.teile))]; sig = np.array([R.wert(R.GLATT, x, 0.0015) for x in name])[lab]
    for s in np.unique(sig):
        k = sig == s; q = np.unique(F[k]); m = np.zeros(n, bool); a = np.zeros(n, bool); a[F[~k]] = True; m[q] = True; inv = np.full(n, -1); inv[q] = np.arange(len(q))
        V[q] = glaetten(V[q], inv[F[k]], s, (fest | a)[q])
    H.Vg = V; H.Ng = punktnormalen(V, F); H.sichtbar = sp
    print(f'    Schale: {len(S.F)} → {len(F)} Dreiecke ({len(ebenen)} Schnittringe)')
    return H


def reduzieren(H, ziel, fern):
    S = H.S; n = len(H.V); name = S.teile; nt = len(name); A = np.linalg.norm(fnormalen(H.V, H.F), axis=1); ant = H.anteil[H.her]
    # Punkte je (Punkt, Teil, Material) vervielfachen: Teil- und Materialgrenzen werden zu Nähten, die gemeinsam wandern
    u, inv = np.unique(np.c_[H.F.reshape(-1), np.repeat(H.teil * 1000 + H.mat, 3)], axis=0, return_inverse=True); q = u[:, 0]; qt = u[:, 1] // 1000; F = inv.reshape(-1, 3)
    # Wichtigkeit: Teilname × Sichtbarkeit (weich über die Fläche) × Gesichtslage
    v = np.zeros(n); g = np.zeros(n)
    for i in range(3): np.add.at(v, H.F[:, i], ant * A); np.add.at(g, H.F[:, i], A)
    v /= np.maximum(g, 1e-20); teilant = np.bincount(H.teil, ant * A, nt) / np.maximum(np.bincount(H.teil, A, nt), 1e-20)
    hell = lambda x: np.clip(R.DUNKEL + 2.2 * x, R.DUNKEL, 1.0)
    p = H.V[q]; ge = np.isin(qt, S.nummern(r'^kopf$')) * np.exp(-((p[:, 0] / 0.062) ** 4 + ((p[:, 1] - 1.635) / 0.075) ** 4)) * np.clip((p[:, 2] - 0.075) / 0.03, 0, 1)
    imp = np.array([R.wert(R.WICHTIG, x, 1.0) for x in name])[qt] * hell(v[q]) * (1 + (R.GESICHT[fern] - 1) * ge); mi = 0.12; imp = np.maximum(imp, mi) / mi
    wn = np.array([R.wert(R.NORMAL, x, R.NORMAL_STD) for x in name])[qt]; wp = (R.GELENK * hell(teilant) / mi)[qt]
    attr = np.hstack([(H.Vg[q] - H.V.mean(0)) * np.sqrt(np.maximum(imp * imp - 1, 0))[:, None], H.Ng[q] * (wn * imp)[:, None]] + [(P[q] - P.mean(0)) * wp[:, None] for P in H.P])
    offen = np.isin(H.teil, S.nummern(OFFEN)); teile = []
    f1, e1 = meshopt(H.Vg[q], F[~offen], attr, ziel); teile.append(f1)
    if offen.any():
        gr = np.isin(H.teil, S.nummern(r'^hand_l_griff')); z = int(np.isin(u[f1[:, 0], 1] // 1000, S.nummern(r'^hand_l_griff')).sum())
        f2, _ = meshopt(H.Vg[q], F[offen], attr, z); teile.append(f2)
    f = np.vstack(teile); l = u[f[:, 0], 1]
    f, _, ecke = (lambda r: (r[0], None, r[1]))(kompakt(q[f]))
    print(f'    reduziert auf {len(f1)} + {len(f) - len(f1)} (offene Hand), Fehler {e1 * 1000 * mi:.2f} mm')
    return H.Vg[ecke], f, l // 1000, l % 1000, H.tief[ecke], ecke


def bauen(nr, fern=False):
    t0 = time.time(); S = Stufe(nr); print(f'  Stufe {nr} {"fern" if fern else "spiel"}: hoch {S.gesamt} Dreiecke')
    H = schale_bauen(S, fern); print(f'    [{time.time() - t0:.0f} s]')
    # Kleinteile
    extra = []
    w = {}
    for t, n in enumerate(S.teile):
        k = np.where(S.ft == t)[0]
        if not H.klein[k[0]] or H.nurb[k[0]] or n.startswith('pfeil'): continue
        m = S.fm[k[0]]; si = H.frei[k] >= 2
        if re.search(R.INSCHRIFT, n):
            basis = n.replace('_inschrift', ''); kb = S.ft == S.teile.index(basis); st = zeichenfelder(S.V, S.F[k], si, Strahlen(S.V, S.F[kb]))
        else: st = stifte(S.V, S.F[k], si, next(z for mu, z in R.STIFT if re.search(mu, n)))
        for v, f, nn in st: extra.append((t, m, v, f, nn))
    pfeil = pfeil_holen(nr, fern); ne = sum(len(e[3]) for e in extra) + sum(len(p['F']) for p in pfeil)
    V, F, ft, fm, tief, ecke = reduzieren(H, R.ZIEL['fern' if fern else 'spiel'] - ne, fern)
    # Anpassung an die hohe Schale
    hp, hn, hw, ht = H.V, H.N, None, None; A = np.linalg.norm(fnormalen(H.V, H.F), axis=1) / 2
    HP = H.V[H.F].mean(1); HN = einheit(fnormalen(H.V, H.F)); sicht = 1 - np.clip(H.tief[H.F].mean(1) / 0.004, 0, 0.98); HW = A * sicht
    rand = np.zeros(len(V)); u, _, z = kanten(F); rand[u[z == 1]] = 0.02
    V = anpassen(V, F, ft, HP, HN, HW, H.teil, fest=rand)
    g, N = normalen(V, F, ft, HP, HN, HW, H.teil, np.array([R.wert(R.KANTE, x, 75) for x in S.teile])[ft])
    print(f'    angepasst [{time.time() - t0:.0f} s]')
    if os.environ.get('TABELLE'):
        z = np.bincount(ft, minlength=len(S.teile)); print('    ' + ' · '.join(f'{S.teile[i]} {z[i]}' for i in np.argsort(-z) if z[i]))
    M = dict(V=V, F=F, ft=ft, fm=fm, g=g, N=N, extra=extra, pfeil=pfeil, S=S, H=H)
    return M


def tuchmaterial(teil, mat):
    return (mat[0] + '_umhang', *mat[1:]) if re.search(R.EINWANDIG, teil) and not re_doppelt(mat[0].lower()) else mat


def pfeil_holen(nr, fern):
    d = os.path.join(MENSCH, R.PFEIL.format(nr)); p = glb_lesen(d)
    for q in p: q['teil'] = 'pfeil'
    if not fern: return p
    # Fernfassung: alle Stücke zusammen auf wenige Dreiecke, Materialgrenzen bleiben
    o = np.cumsum([0] + [len(q['V']) for q in p]); V = np.concatenate([q['V'] for q in p]); m = np.concatenate([np.full(len(q['V']), i) for i, q in enumerate(p)]); F = np.concatenate([q['F'] + k for q, k in zip(p, o)])
    w, _ = verschweissen(V); u, e, inv = np.unique(np.c_[w, m], axis=0, return_index=True, return_inverse=True); f, _ = meshopt(V[e], inv.reshape(-1)[F], np.zeros((len(e), 1)), R.PFEIL_FERN); aus = []
    for i, q in enumerate(p):
        k = f[m[e][f[:, 0]] == i]
        if len(k): g, v, _ = kompakt(k, V[e]); n = np.repeat(einheit(fnormalen(v, g)), 3, 0); aus.append(dict(teil='pfeil', mat=q['mat'], V=v[g].reshape(-1, 3), N=n, F=np.arange(g.size).reshape(-1, 3)))
    return aus


def prims_ohne_textur(M):
    S = M['S']; aus = []; _, er, gn = np.unique(np.round(M['N'] * 2000), axis=0, return_index=True, return_inverse=True); gn = er[gn.reshape(-1)]
    for t in range(len(S.teile)):
        for m in range(len(S.mats)):
            k = (M['ft'] == t) & (M['fm'] == m)
            if k.any():
                e = np.c_[M['F'][k].reshape(-1), gn[M['g'][k].reshape(-1)]]; u, inv = np.unique(e, axis=0, return_inverse=True)
                aus.append(dict(teil=S.teile[t], mat=tuchmaterial(S.teile[t], S.mats[m]), V=M['V'][u[:, 0]], N=M['N'][u[:, 1]], F=inv.reshape(-1, 3)))
        ex = [e for e in M['extra'] if e[0] == t]
        if ex:
            o = np.cumsum([0] + [len(e[2]) for e in ex]); aus.append(dict(teil=S.teile[t], mat=S.mats[ex[0][1]], V=np.vstack([e[2] for e in ex]), N=np.vstack([e[4] for e in ex]), F=np.vstack([e[3] + k for e, k in zip(ex, o)])))
    for n in R.MERKER:
        if n not in {q['teil'] for q in aus} and n in S.alle:
            q = S.alle[n]; m = q['V'][q['F']].mean((0, 1)); v = m + np.array([[0, 0, 0], [2e-4, 0, 0], [0, 2e-4, 0]]); aus.append(dict(teil=n, mat=q['mat'], V=v, N=np.tile([0., 0, 1], (3, 1)), F=np.array([[0, 1, 2]])))
    return aus + M['pfeil']


if __name__ == '__main__':
    ziel = os.environ.get('ZIELORDNER', MENSCH)
    for nr in [int(x) for x in sys.argv[1:]] or [1, 2, 3]:
        for fern in {'spiel': [False], 'fern': [True]}.get(os.environ.get('NUR'), [False, True]):
            M = bauen(nr, fern); p = prims_ohne_textur(M); d = f'{ziel}/mensch{nr}_{"fern" if fern else "spiel"}.glb'; glb_schreiben(d, p)
            z = sum(len(q['F']) for q in p); o = sum(len(q['F']) for q in p if re.match(OFFEN, q['teil'])); print(f'  → {d}: {z - o} Dreiecke gezeichnet (+{o} offene Hand), {os.path.getsize(d) / 1024:.0f} KB')
