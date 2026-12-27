# Vergleicht Spiel- und Fernfassung mit der hohen Fassung über Sehstrahlen aus vielen Richtungen (Ruhepose):
# Umriss, Löcher (grob deutlich tiefer als hoch) und vertauschte Teile. Aufruf: python3 pruefen.py <N> [spiel|fern] [ausführlich]
import os, sys
import numpy as np
from netz import *
from sicht import Stufe, QUELLE, MENSCH, NAME
import re


def haufen(prims, offen=False):
    p = [q for q in prims if not re.match(OFFEN, q['teil'])]; o = np.cumsum([0] + [len(q['V']) for q in p]); namen = list(dict.fromkeys(q['teil'] for q in p))
    return np.concatenate([q['V'] for q in p]), np.concatenate([q['F'] + k for q, k in zip(p, o)]), np.concatenate([np.full(len(q['F']), namen.index(q['teil'])) for q in p]), namen


def farbpruefung(S, k, H, G, prims, treffer):
    """Punktfarben: Unterschied zur hohen Fassung auf gleichem Material und größter Farbsprung an deckungsgleichen Punkten (auch über Teile hinweg)"""
    p = [q for q in prims if not re.match(OFFEN, q['teil'])]; C = np.concatenate([q.get('C', np.ones((len(q['V']), 3))) for q in p]); nr = {m[0]: i for i, m in enumerate(S.mats) if i in S.fc}; gm = np.concatenate([np.full(len(q['F']), nr.get(q['mat'][0], -1)) for q in p]); hF, hm = S.F[k], S.fm[k]; d = []
    for hp, hu, hv, gp, gu, gv in treffer:
        i = np.where(np.isin(hm[hp], list(S.fc)) & (hm[hp] == gm[gp]))[0]; f = lambda X, F, u, v: np.sqrt((X[F] * np.c_[1 - u - v, u, v][:, :, None]).sum(1).clip(0)); d.append(np.abs(f(S.C, hF[hp[i]], hu[i], hv[i]) - f(C, G.F[gp[i]], gu[i], gv[i])).max(1))
    d = np.concatenate(d); m = np.concatenate([np.full(len(q['V']), nr.get(q['mat'][0], -1)) for q in p]); w, _ = verschweissen(np.c_[G.V, m]); o = np.argsort(w); s = np.r_[0, np.where(np.diff(w[o]))[0] + 1]
    print(f'     Punktfarben: Abweichung im Mittel {d.mean():.3f}, 95 % unter {np.percentile(d, 95):.3f} (0…1, wie gesehen); größter Sprung an gemeinsamen Punkten {(np.maximum.reduceat(C[o], s) - np.minimum.reduceat(C[o], s)).max():.4f}')


def pruefe(nr, art='spiel', lang=False, raster=0.004):
    global OFFEN
    S = Stufe(nr); OFFEN = S.offen; k = ~np.isin(S.ft, S.nummern(OFFEN)); hV, hF, ht, hn = S.V, S.F[k], S.ft[k], S.teile
    prims = glb_lesen(f'{os.environ.get("ZIELORDNER", MENSCH)}/{NAME}{nr}_{art}.glb'); gV, gF, gt, gn = haufen(prims); farb = []
    H, G = Strahlen(hV, hF), Strahlen(gV, gF); W = [(0, 0, 1), (0, 0, -1), (1, 0, 0), (-1, 0, 0), (.7, .3, .7), (-.7, .3, .7), (.7, .3, -.7), (-.7, .3, -.7), (.3, .7, .7), (-.4, .8, -.3), (0, 1, .01), (.5, -.2, .8)]
    um = loch = zuviel = ges = 0; orte = []; wechsel = {}; tief = []
    for w in W:
        r = einheit(np.array(w, float)); a = einheit(np.cross([0, 1, 0], r)); b = np.cross(r, a); x, y = np.meshgrid(np.arange(-1.1, 1.1, raster), np.arange(-1.2, 1.3, raster))
        O = np.array([0, 0.9, 0]) + r * 4 + x.reshape(-1, 1) * a + y.reshape(-1, 1) * b; D = np.broadcast_to(-r, O.shape); hp, hd, hu, hv = H.treffer(O, D); gp, gd, gu, gv = G.treffer(O, D)
        h, g = hp >= 0, gp >= 0; ges += h.sum(); um += (h & ~g).sum(); zuviel += (g & ~h).sum(); bei = h & g; d = gd - hd; tief.append(d[bei & (np.abs(d) < 0.03)]); l = bei & (d > 0.02) & (d < 1); loch += l.sum()
        q = np.where(bei & (np.abs(d) < 0.01))[0]; farb.append([x[q] for x in (hp, hu, hv, gp, gu, gv)])
        ln = np.array(hn + ['–'])[ht[hp[bei]]]; lg = np.array(gn)[gt[gp[bei]]]; u, z = np.unique(np.char.add(np.char.add(ln.astype(str), ' → '), lg.astype(str)), return_counts=True)
        for q, c in zip(u, z):
            if len(set(q.split(' → '))) > 1: wechsel[q] = wechsel.get(q, 0) + c
        orte.append(np.c_[(O + D * hd[:, None])[l], np.where(l)[0][:, None] * 0, ht[hp[l]], gt[gp[l]]])
    t = np.concatenate(tief); print(f'  Prüfung {art} {nr}: Umriss fehlt {um / ges:.2%}, zu viel {zuviel / ges:.2%}, Löcher >2 cm {loch / ges:.2%}, Tiefe Mittel {t.mean() * 1000:+.2f} mm, Streuung {t.std() * 1000:.2f} mm')
    if S.fc: farbpruefung(S, k, H, G, prims, farb)
    if lang:
        for q, c in sorted(wechsel.items(), key=lambda x: -x[1])[:25]: print(f'     {c / ges:.2%} {q}')
        o = np.concatenate(orte)
        if len(o):
            c = np.round(o[:, :3] / 0.03).astype(int); u, i, z = np.unique(np.c_[c, o[:, 4:]], axis=0, return_index=True, return_counts=True)
            for j in np.argsort(-z)[:14]: print('     Loch', z[j], o[i[j], :3].round(3), hn[int(u[j, 3])], '→', gn[int(u[j, 4])])
    return um / ges, loch / ges


if __name__ == '__main__':
    pruefe(int(sys.argv[1]), sys.argv[2] if len(sys.argv) > 2 else 'spiel', len(sys.argv) > 3)
