import os as _os_w
WERKZEUG = _os_w.path.dirname(_os_w.path.abspath(__file__))
DATEN = _os_w.path.join(WERKZEUG, 'daten')
# Nahtausgleich direkt in der GLB (nach sculta eval):
# 1) Randpunkte (Haut) eines "Folge"-Teils werden exakt auf den Hautrand des Nachbarteils gelegt (hals -> rumpf),
#    die zugehörigen Kappenpunkte gehen mit (Teil bleibt dicht).
# 2) An allen Teilgrenzen werden die Normalen deckungsgleicher Hautrandpunkte gemittelt.
# usage: naht.py koerper.glb
import sys, json, struct, numpy as np
from scipy.spatial import cKDTree
path = sys.argv[1]
b = bytearray(open(path, 'rb').read())
l0 = struct.unpack('<I', b[12:16])[0]; js = json.loads(bytes(b[20:20 + l0])); bin0 = 20 + l0 + 8
SKIP = ('naegel', 'augen', 'griff', '_hilfe')
FOLGE = {'hals': ['rumpf']}            # Teil -> Meister-Teile, auf deren Rand es gelegt wird
def view(ai):
    a = js['accessors'][ai]; bv = js['bufferViews'][a['bufferView']]
    off = bin0 + bv.get('byteOffset', 0) + a.get('byteOffset', 0)
    n = {'SCALAR': 1, 'VEC3': 3}[a['type']]
    dt = {5126: np.float32, 5125: np.uint32, 5123: np.uint16}[a['componentType']]
    return np.frombuffer(b, dt, a['count'] * n, off).reshape((-1, n) if n > 1 else (-1,)), off
P = {}
for nd in js['nodes']:
    nm = nd.get('name', '')
    if 'mesh' not in nd or any(s in nm for s in SKIP): continue
    t = np.array(nd.get('translation', [0, 0, 0]), float)
    prims = []
    for pr in js['meshes'][nd['mesh']]['primitives']:
        V, vo = view(pr['attributes']['POSITION']); N, no = view(pr['attributes']['NORMAL']); I, _ = view(pr['indices'])
        prims.append(dict(V=V.astype(float) + t, N=N.astype(float).copy(), F=I.reshape(-1, 3).astype(int), vo=vo, no=no, t=t, n=len(V)))
    # alles in einem Feld je Teil
    k = 0; Vs = []; Ns = []; Fs = []
    for p in prims: p['k'] = k; Vs.append(p['V']); Ns.append(p['N']); Fs.append(p['F'] + k); k += p['n']
    P[nm] = dict(prims=prims, V=np.vstack(Vs), N=np.vstack(Ns), F=np.vstack(Fs))
def rim(part):
    V, N = part['V'], part['N']
    T = cKDTree(V)
    # Kappenpunkte: Normale, die sehr häufig exakt vorkommt (ebene Kappe)
    key = np.round(N / 0.02).astype(int)
    _, inv, cnt = np.unique(key, axis=0, return_inverse=True, return_counts=True)
    cap = cnt[inv.ravel()] >= 12
    # Hautrand: Nicht-Kappenpunkte direkt an einem Kappenpunkt (exakt doppelt ODER < 0,6 mm daneben –
    # bei angenäherten Schnitten liegen Haut- und Kappenrand nicht immer exakt aufeinander)
    skin = np.zeros(len(V), bool)
    if cap.any():
        d, _ = cKDTree(V[cap]).query(V[~cap], distance_upper_bound=0.0006)
        skin[np.where(~cap)[0][np.isfinite(d)]] = True
    # Gemeinsame Punkte von Haut und Kappe (Knick < Glättwinkel -> Normale wurde mit der Kappe gemittelt,
    # das gibt einen hellen Streifen am Teilrand): Normale nur aus den Hautflächen neu bilden.
    F = part['F']
    fn = np.cross(V[F[:, 1]] - V[F[:, 0]], V[F[:, 2]] - V[F[:, 0]])
    fu = fn / (np.linalg.norm(fn, axis=1)[:, None] + 1e-20)
    capkeys = {tuple(k) for k in key[cap]}
    fk = np.round(fu / 0.02).astype(int)
    capface = np.array([tuple(k) in capkeys for k in fk]) & cap[F].any(1)
    inc = np.zeros(len(V), bool); inc[F[capface].ravel()] = True
    ins = np.zeros(len(V), bool); ins[F[~capface].ravel()] = True
    shared = inc & ins & ~cap
    if shared.any():
        VN = np.zeros_like(V)
        for k in range(3): np.add.at(VN, F[~capface, k], fn[~capface])
        VN[shared] /= np.linalg.norm(VN[shared], axis=1)[:, None] + 1e-20
        N[shared] = VN[shared]
        skin |= shared
    part['shared'] = int(shared.sum())
    part['skin'] = np.where(skin)[0]; part['cap'] = np.where(cap)[0]
    part['T'] = T
for nm in P: rim(P[nm])
def gruppen(part):
    q = np.round(part['V'] / 1e-7).astype(np.int64)
    _, inv = np.unique(q, axis=0, return_inverse=True); part['grp'] = inv.ravel()
for nm in P: gruppen(P[nm])
def abgleich(part, V0):
    """Deckungsgleiche Punkte (Normalen-Splits) zusammen halten: bewegte Kopie gibt die Lage für alle vor."""
    V = part['V']; mv = np.where(np.any(V != V0, axis=1))[0]
    if len(mv) == 0: return
    tgt = {}
    for i in mv: tgt.setdefault(part['grp'][i], V[i].copy())
    sel = np.isin(part['grp'], np.array(list(tgt.keys())))
    for i in np.where(sel)[0]: V[i] = tgt[part['grp'][i]]
print('naht: Kappen-Mischnormalen ersetzt:', {nm: P[nm]['shared'] for nm in P if P[nm]['shared']})
# 0) Unteren Hals (aus dem Kopfnetz) weich auf den Hals des Körpernetzes ziehen: unten deckungsgleich mit dem Rumpf,
#    nach oben (zum Kopf) auslaufend.
def lade(nm):
    for nd in js['nodes']:
        if nd.get('name') == nm and 'mesh' in nd:
            t = np.array(nd.get('translation', [0, 0, 0]), float); Vs = []; Fs = []; k = 0
            for pr in js['meshes'][nd['mesh']]['primitives']:
                V, _ = view(pr['attributes']['POSITION']); I, _ = view(pr['indices'])
                Vs.append(V.astype(float) + t); Fs.append(I.reshape(-1, 3).astype(int) + k); k += len(V)
            return np.vstack(Vs), np.vstack(Fs)
    return None
def naechster(Q, V, F):
    """nächster Punkt auf dem Dreiecksnetz (V, F) für alle Punkte Q (über Kandidaten-Dreiecke der nächsten Ecken)"""
    vf = [[] for _ in range(len(V))]
    for fi, f in enumerate(F):
        for v in f: vf[v].append(fi)
    _, nv = cKDTree(V).query(Q, k=6)
    out = np.empty_like(Q)
    for qi, q in enumerate(Q):
        best = (1e9, q)
        for fi in {fi for v in nv[qi] for fi in vf[v]}:
            a, b_, c = V[F[fi]]
            ab, ac, ap = b_ - a, c - a, q - a
            d1, d2 = ab @ ap, ac @ ap
            if d1 <= 0 and d2 <= 0: x = a
            else:
                bp = q - b_; d3, d4 = ab @ bp, ac @ bp
                if d3 >= 0 and d4 <= d3: x = b_
                else:
                    cp = q - c; d5, d6 = ab @ cp, ac @ cp
                    if d6 >= 0 and d5 <= d6: x = c
                    else:
                        vc = d1 * d4 - d3 * d2; vb = d5 * d2 - d1 * d6; va = d3 * d6 - d5 * d4
                        if vc <= 0 and d1 >= 0 and d3 <= 0: x = a + ab * (d1 / (d1 - d3))
                        elif vb <= 0 and d2 >= 0 and d6 <= 0: x = a + ac * (d2 / (d2 - d6))
                        elif va <= 0 and (d4 - d3) >= 0 and (d5 - d6) >= 0: x = b_ + (c - b_) * ((d4 - d3) / ((d4 - d3) + (d5 - d6)))
                        else:
                            den = 1 / (va + vb + vc); x = a + ab * (vb * den) + ac * (vc * den)
            dd = np.linalg.norm(q - x)
            if dd < best[0]: best = (dd, x)
        out[qi] = best[1]
    return out
hilfe = lade('hals_hilfe')
if hilfe is not None and 'hals' in P and 'rumpf' in P:
    H = P['hals']; V0h = H['V'].copy()
    # Höhe entlang der Halsachse: 0 an der Rumpfebene, 1 an der Kopfebene (GLB: y oben, z = -Sculta-y)
    def ebene(Pg, n, o):  # Sculta-Ebene n·p = o, Pg in GLB-Koordinaten
        Ps = np.c_[Pg[:, 0], -Pg[:, 2], Pg[:, 1]]
        return Ps @ np.array(n) - o
    du = ebene(H['V'], (0, -0.3417, 0.9398), 1.4208)      # >= 0 oberhalb der Rumpfebene
    do = -ebene(H['V'], (0, -0.1644, 0.9864), 1.5496)     # >= 0 unterhalb der Kopfebene
    t = np.clip(du / np.maximum(du + do, 1e-9), 0, 1)
    w = np.clip(1 - t / 0.55, 0, 1); w = w * w * (3 - 2 * w)
    sel = np.where(w > 0)[0]
    C = naechster(H['V'][sel], *hilfe)
    H['V'][sel] += (C - H['V'][sel]) * w[sel][:, None]
    abgleich(H, V0h)
    H['T'] = cKDTree(H['V'])
    print('naht: Hals unten auf das Körpernetz gezogen: %d Punkte, max %.2f mm' % (len(sel), np.abs(C - V0h[sel]).max() * 1000))
moved = 0
def snap(S, M, maxd, setnormal=True, fall=0.0):
    """Hautrandpunkte von S exakt auf den Hautrand (Kantenzug) von M legen; Kappenpunkte gehen mit."""
    global moved
    disp = []
    capset = set(S['cap'].tolist())
    V0snap = S['V'].copy()
    ms = M['skin']; Mset = np.zeros(len(M['V']), bool); Mset[ms] = True
    F = M['F']; E = np.vstack([F[:, [0, 1]], F[:, [1, 2]], F[:, [2, 0]]])
    E = E[Mset[E[:, 0]] & Mset[E[:, 1]]]
    if len(E) == 0: return
    A = M['V'][E[:, 0]].copy(); B = M['V'][E[:, 1]].copy()
    mid = cKDTree((A + B) / 2)
    for i in S['skin']:
        p = S['V'][i].copy()
        dd, cand = mid.query(p, k=min(8, len(E)))
        best = None
        for c in np.atleast_1d(cand):
            ab = B[c] - A[c]; tt = np.clip((p - A[c]) @ ab / max(ab @ ab, 1e-18), 0, 1); q = A[c] + tt * ab
            d = np.linalg.norm(q - p)
            if best is None or d < best[0]: best = (d, q, c, tt)
        if best is None or best[0] > maxd or best[0] < 1e-9: continue
        d, q, c, tt = best
        nq = M['N'][E[c, 0]] * (1 - tt) + M['N'][E[c, 1]] * tt; nq /= np.linalg.norm(nq)
        if nq @ S['N'][i] < 0.5: continue
        twins = set(S['T'].query_ball_point(p, 1e-7))
        for j in S['T'].query_ball_point(p, 0.0006):
            if j in twins or j in capset: S['V'][j] = q
        if setnormal: S['N'][i] = nq
        disp.append((p, q - p))
        moved += 1
    # Verschiebung weich ins Innere auslaufen lassen (sonst entstehen am Rand umgeklappte Splitter-Dreiecke)
    if disp and fall > 0:
        P0 = np.array([d[0] for d in disp]); D0 = np.array([d[1] for d in disp])
        fixed = np.zeros(len(S['V']), bool); fixed[S['skin']] = True; fixed[S['cap']] = True
        dd, k = cKDTree(P0).query(S['V'], k=4, distance_upper_bound=fall)
        for v in np.where(~fixed & np.isfinite(dd[:, 0]))[0]:
            ok = np.isfinite(dd[v]); w = (1 - dd[v][ok] / fall) ** 2
            S['V'][v] += (D0[k[v][ok]] * w[:, None]).sum(0) / max(len(w), 1)
    abgleich(S, V0snap)
    S['T'] = cKDTree(S['V'])
for sl, masters in FOLGE.items():
    if sl not in P: continue
    for mn in masters:
        if mn not in P: continue
        snap(P[sl], P[mn], 0.0040, fall=0.012)
        # Rückweg: Meister-Randpunkte auf den (jetzt angeglichenen) Folge-Rand -> keine T-Stoß-Ritzen
        snap(P[mn], P[sl], 0.0010, setnormal=False)
# 3) Umgeklappte Splitter-Dreiecke am verschobenen Rand entwirren: innere Punkte umgeklappter Hautdreiecke
#    (Flächennormale gegen die Punktnormalen) schrittweise zum Mittel ihrer Nachbarn ziehen.
entwirrt = 0
for nm in FOLGE:
    if nm not in P: continue
    p = P[nm]; V = p['V']; F = p['F']; N = p['N']; n = len(V)
    fixed = np.zeros(n, bool); fixed[p['skin']] = True; fixed[p['cap']] = True
    capf = (np.einsum('ij,ij->i', N[F[:, 0]], N[F[:, 1]]) > 0.9999) & (np.einsum('ij,ij->i', N[F[:, 0]], N[F[:, 2]]) > 0.9999)
    Fs = F[~capf]
    Eu = np.unique(np.sort(np.vstack([Fs[:, [0, 1]], Fs[:, [1, 2]], Fs[:, [2, 0]]]), 1), axis=0)
    deg = np.bincount(Eu.ravel(), minlength=n).astype(float)
    for it in range(60):
        fn = np.cross(V[Fs[:, 1]] - V[Fs[:, 0]], V[Fs[:, 2]] - V[Fs[:, 0]])
        vn = N[Fs[:, 0]] + N[Fs[:, 1]] + N[Fs[:, 2]]
        bad = np.einsum('ij,ij->i', fn, vn) < 0
        if not bad.any(): break
        mv = np.zeros(n, bool); mv[Fs[bad].ravel()] = True
        mv[Eu[mv[Eu[:, 0]], 1]] = True; mv[Eu[mv[Eu[:, 1]], 0]] = True
        mv &= ~fixed
        S = np.zeros_like(V); np.add.at(S, Eu[:, 0], V[Eu[:, 1]]); np.add.at(S, Eu[:, 1], V[Eu[:, 0]])
        V0u = V.copy()
        V[mv] += 0.5 * (S[mv] / np.maximum(deg[mv], 1)[:, None] - V[mv])
        abgleich(p, V0u)
        entwirrt += int(mv.sum())
    print('naht: %s – umgeklappte Dreiecke übrig: %d (nach %d Schritten)' % (nm, int(bad.sum()), it))
# Normalen deckungsgleicher Hautrandpunkte über alle Teile mitteln
names = list(P); allp = []; own = []
for gi, nm in enumerate(names):
    for i in P[nm]['skin']: allp.append(P[nm]['V'][i]); own.append((gi, i))
allp = np.array(allp); T = cKDTree(allp)
avg = 0
for grp in T.query_ball_point(allp, 1e-6):
    if len(grp) < 2: continue
    gs = {own[g][0] for g in grp}
    if len(gs) < 2: continue
    ns = np.array([P[names[own[g][0]]]['N'][own[g][1]] for g in grp])
    ref = ns[0]; m = ns[(ns @ ref) > 0.6].sum(0); m /= np.linalg.norm(m)
    for g in grp:
        gi, i = own[g]; n0 = P[names[gi]]['N'][i]
        if n0 @ m > 0.6: P[names[gi]]['N'][i] = m
    avg += 1
# zurückschreiben
for nm, part in P.items():
    for p in part['prims']:
        k, n = p['k'], p['n']
        Vw = (part['V'][k:k + n] - p['t']).astype(np.float32); Nw = part['N'][k:k + n].astype(np.float32)
        b[p['vo']:p['vo'] + Vw.nbytes] = Vw.tobytes(); b[p['no']:p['no'] + Nw.nbytes] = Nw.tobytes()
# Accessor-min/max der Positionen nachführen
for nd in js['nodes']:
    nm = nd.get('name', '')
    if nm not in P: continue
    for pr in js['meshes'][nd['mesh']]['primitives']:
        ai = pr['attributes']['POSITION']; V, _ = view(ai)
        js['accessors'][ai]['min'] = [float(x) for x in V.min(0)]; js['accessors'][ai]['max'] = [float(x) for x in V.max(0)]
# Hilfsteile aus der Szene nehmen (Daten bleiben ungenutzt im Puffer)
hid = [i for i, nd in enumerate(js['nodes']) if nd.get('name', '').endswith('_hilfe')]
if hid:
    neu = {}; k = 0
    for i in range(len(js['nodes'])):
        if i not in hid: neu[i] = k; k += 1
    for sc in js.get('scenes', []): sc['nodes'] = [neu[i] for i in sc['nodes'] if i in neu]
    for nd in js['nodes']:
        if 'children' in nd: nd['children'] = [neu[i] for i in nd['children'] if i in neu]
    js['nodes'] = [nd for i, nd in enumerate(js['nodes']) if i in neu]
    # Mesh des Hilfsteils leeren (Puffer bleibt, wird aber nicht mehr referenziert)
jb = json.dumps(js, separators=(',', ':')).encode()
jb += b' ' * ((4 - len(jb) % 4) % 4)
if len(jb) != l0:
    rest = bytes(b[20 + l0:])
    out = bytearray(b[:12]) + struct.pack('<I', len(jb)) + b[16:20] + jb + rest
    struct.pack_into('<I', out, 8, len(out)); b = out
else:
    b[20:20 + l0] = jb
open(path, 'wb').write(b)
print('naht: verschoben %d Randpunkte, Normalen gemittelt an %d Stellen' % (moved, avg))
