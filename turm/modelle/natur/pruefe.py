# Prüft felsen.glb, baeume.glb, buesche.glb: Namen, Dreieckszahlen, Löcher, schwebende Stücke, Normalen, Dateigröße.   PYTHONPATH wie in bau.sh
import os, sys
import numpy as np
from scipy.sparse import coo_matrix
from scipy.sparse.csgraph import connected_components
from bau import DATEIEN, HIER, lies, schweisse, fn
HOECHST = dict(wand=1800, klippe=1500, fels=350, geroell=100, nadel=1200, fern=250, stumpf=300, busch=300, farn=24, gras=24); schlecht = 0; groesse = 0
for d, namen in DATEIEN.items():
    p = os.path.join(HIER, d + '.glb'); groesse += os.path.getsize(p); teile = {k[0]: k for k in lies(p)}
    for n in namen:
        if n not in teile: print('FEHLT', n); schlecht += 1; continue
        _, V, F, M, mat = teile[n]; grenze = HOECHST['fern' if n.endswith('_fern') else n.split('_')[0]]; m = []
        if len(F) > grenze: m.append(f'{len(F)} > {grenze} Dreiecke')
        if not np.isfinite(V).all(): m.append('NaN')
        if (np.linalg.norm(fn(V, F), axis=1) < 1e-9).any(): m.append(f'{(np.linalg.norm(fn(V, F), axis=1) < 1e-9).sum()} entartete Dreiecke')
        W, G = schweisse(V, F)
        if n.split('_')[0] in ('wand', 'klippe', 'fels', 'stumpf', 'geroell'):
            k = np.sort(np.concatenate([G[:, [0, 1]], G[:, [1, 2]], G[:, [2, 0]]]), 1); u, z = np.unique(k, axis=0, return_counts=True); rand = u[z == 1]
            offen = (W[rand][:, :, 1].max(1) > -0.05).sum() if len(rand) else 0
            if offen: m.append(f'{offen} offene Kanten über dem Boden')
            if (z == 3).any(): m.append(f'{(z == 3).sum()} Kanten mit drei Flächen')
        _, c = connected_components(coo_matrix((np.ones(len(G) * 2), (np.r_[G[:, 0], G[:, 1]], np.r_[G[:, 1], G[:, 2]])), shape=(len(W),) * 2), directed=False)
        if n.split('_')[0] in ('wand', 'klippe', 'fels', 'stumpf', 'geroell'):
            s = [i for i in range(c.max() + 1) if W[c == i][:, 1].min() > 0]
            if s: m.append(f'{len(s)} schwebende Stücke ({[int((c == i).sum()) for i in s]} Punkte)')
        schlecht += len(m); print(f'{n:13s} {len(F):5d}/{grenze:<5d}', '; '.join(m) or 'in Ordnung')
print(f'zusammen {groesse / 1024:.0f} KB (höchstens 2048)', 'FEHLER' if schlecht else 'alles in Ordnung'); sys.exit(1 if schlecht else 0)
