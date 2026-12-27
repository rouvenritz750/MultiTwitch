# Grenzwacht – Bauwerkzeug für Felsen, Bäume und Bewuchs (Agent NATUR).
#   ./bau.sh               baut felsen.glb, baeume.glb, buesche.glb        ./bau.sh felsen   nur eine Datei
# Formen kommen aus den .sculta-Skripten (hohe Fassung). Hier wird nur noch zusammengesetzt (Äste und Blätter an ihren Platz),
# reduziert (meshoptimizer), und Punktfarben samt weichen Normalen der hohen Fassung werden auf die leichte übertragen.
import ctypes as C, json, os, struct, subprocess, sys, tempfile
import numpy as np
from scipy.sparse import coo_matrix, diags
from scipy.sparse.csgraph import connected_components
from scipy.spatial import cKDTree

HIER = os.path.dirname(os.path.abspath(__file__))
SCULTA = os.environ.get('SCULTA', '/home/user/sculta/sculta-main/target/release/sculta')
ZIEL = dict(wand_1=1780, wand_2=1780, wand_3=1790, klippe_1=1490, klippe_2=1490, fels_1=345, fels_2=345, fels_3=345, fels_4=300,
            stumpf_1=298, stumpf_2=298)
DATEIEN = dict(
    felsen=['wand_1', 'wand_2', 'wand_3', 'klippe_1', 'klippe_2', 'fels_1', 'fels_2', 'fels_3', 'fels_4', 'geroell_1', 'geroell_2', 'geroell_3'],
    baeume=['nadel_1', 'nadel_2', 'nadel_3', 'nadel_1_fern', 'nadel_2_fern', 'nadel_3_fern', 'stumpf_1', 'stumpf_2'],
    buesche=['busch_1', 'busch_2', 'farn_1', 'farn_2', 'gras_1', 'gras_2', 'gras_3'])
DT = {5126: np.float32, 5125: np.uint32, 5123: np.uint16, 5121: np.uint8}; GR = {'SCALAR': 1, 'VEC2': 2, 'VEC3': 3, 'VEC4': 4}

# ------------------------------------------------------------------ GLB
def lies(pfad):
    """GLB → Liste (Knotenname, V, F, Matrix 4×4, Materialname), Punkte im Knoten"""
    d = open(pfad, 'rb').read(); n = struct.unpack('<I', d[12:16])[0]; j = json.loads(d[20:20 + n]); b = d[28 + n:]
    def acc(i):
        a = j['accessors'][i]; bv = j['bufferViews'][a['bufferView']]; k = GR[a['type']]
        return np.frombuffer(b, DT[a['componentType']], a['count'] * k, bv.get('byteOffset', 0) + a.get('byteOffset', 0)).reshape(a['count'], k)
    netze = {}
    for i, m in enumerate(j['meshes']):
        Vs, Fs, o = [], [], 0
        for p in m['primitives']:
            V = acc(p['attributes']['POSITION']).astype(float); F = acc(p['indices']).reshape(-1, 3).astype(np.int64) if 'indices' in p else np.arange(len(V)).reshape(-1, 3)
            Vs.append(V); Fs.append(F + o); o += len(V)
        netze[i] = (np.concatenate(Vs), np.concatenate(Fs), j['materials'][m['primitives'][0]['material']]['name'])
    def matrix(nd):
        M = np.eye(4); x, y, z, w = nd.get('rotation', [0, 0, 0, 1])
        R = np.array([[1 - 2 * (y * y + z * z), 2 * (x * y - z * w), 2 * (x * z + y * w)], [2 * (x * y + z * w), 1 - 2 * (x * x + z * z), 2 * (y * z - x * w)], [2 * (x * z - y * w), 2 * (y * z + x * w), 1 - 2 * (x * x + y * y)]])
        M[:3, :3] = R * np.array(nd.get('scale', [1, 1, 1]))[None, :]; M[:3, 3] = nd.get('translation', [0, 0, 0]); return M
    aus = []
    for nd in j['nodes']:
        if nd.get('mesh') is not None: V, F, m = netze[nd['mesh']]; aus.append((nd['name'], V, F, matrix(nd), m))
    return aus

def schreibe(pfad, teile):
    """teile: (Name, V, N, F, C linear, Materialname, Rauheit) → GLB für turm/glb.js. Punktfarbe Uint8 = C / Materialfarbe"""
    buf = bytearray(); bv, ac, mats, nodes, meshes = [], [], [], [], []
    def add(a, typ, ziel, norm=False):
        while len(buf) % 4: buf.append(0)
        ct = {'f4': 5126, 'u2': 5123, 'u1': 5121}[a.dtype.str[1:]]; bv.append(dict(buffer=0, byteOffset=len(buf), byteLength=a.nbytes, target=ziel)); buf.extend(a.tobytes())
        ac.append(dict(bufferView=len(bv) - 1, componentType=ct, count=a.size if typ == 'SCALAR' else len(a), type=typ, **({'normalized': True} if norm else {}))); return len(ac) - 1
    for name, V, N, F, Cf, mat, rau in teile:
        f = np.maximum(np.ceil(Cf.max(0) * 100) / 100, 0.01); V = V.astype(np.float32)
        mats.append(dict(name=mat, doubleSided=mat in ('nadel', 'laub', 'halm'), pbrMetallicRoughness=dict(baseColorFactor=[round(float(x), 4) for x in f] + [1.0], metallicFactor=0.0, roughnessFactor=rau)))
        at = dict(POSITION=add(V, 'VEC3', 34962)); ac[-1]['min'] = [float(x) for x in V.min(0)]; ac[-1]['max'] = [float(x) for x in V.max(0)]
        at['NORMAL'] = add(N.astype(np.float32), 'VEC3', 34962)
        at['COLOR_0'] = add(np.c_[np.round(np.clip(Cf / f, 0, 1) * 255), np.full(len(V), 255)].astype(np.uint8), 'VEC4', 34962, True)
        meshes.append(dict(name=name, primitives=[dict(attributes=at, indices=add(F.astype(np.uint16).reshape(-1), 'SCALAR', 34963), material=len(mats) - 1)])); nodes.append(dict(name=name, mesh=len(meshes) - 1))
    while len(buf) % 4: buf.append(0)
    j = dict(asset=dict(version='2.0', generator='Sculta + Grenzwacht natur/bau.py'), scene=0, scenes=[dict(nodes=list(range(len(nodes))))], nodes=nodes, meshes=meshes, materials=mats, accessors=ac, bufferViews=bv, buffers=[dict(byteLength=len(buf))])
    js = json.dumps(j, separators=(',', ':')).encode(); js += b' ' * (-len(js) % 4)
    with open(pfad + '.neu', 'wb') as f: f.write(struct.pack('<III', 0x46546C67, 2, 28 + len(js) + len(buf)) + struct.pack('<II', len(js), 0x4E4F534A) + js + struct.pack('<II', len(buf), 0x004E4942) + bytes(buf))
    os.replace(pfad + '.neu', pfad)

# ------------------------------------------------------------------ Netz
def einheit(a): return a / np.maximum(np.linalg.norm(a, axis=-1, keepdims=True), 1e-12)
def fn(V, F): return np.cross(V[F[:, 1]] - V[F[:, 0]], V[F[:, 2]] - V[F[:, 0]])
def schweisse(V, F, tol=1e-5):
    if tol > 1e-4:   # nahe Punkte zu einem Mittelpunkt zusammenziehen
        p = cKDTree(V).query_pairs(tol, output_type='ndarray'); _, inv = connected_components(coo_matrix((np.ones(len(p)), (p[:, 0], p[:, 1])), shape=(len(V),) * 2), directed=False)
    else: _, inv = np.unique(np.round(V / tol).astype(np.int64), axis=0, return_inverse=True)
    inv = inv.reshape(-1); n = inv.max() + 1; z = np.bincount(inv, minlength=n); W = np.stack([np.bincount(inv, V[:, k], n) / z for k in range(3)], 1); F = inv[F]
    F = F[(F[:, 0] != F[:, 1]) & (F[:, 1] != F[:, 2]) & (F[:, 0] != F[:, 2])]; return putze(W, F)
def putze(V, F, *mehr):
    u, inv = np.unique(F, return_inverse=True); return (V[u], inv.reshape(-1, 3), *[m[u] for m in mehr])
def pn(V, F):
    n = fn(V, F); N = np.zeros_like(V)
    for k in range(3): np.add.at(N, F[:, k], n)
    return einheit(N)
def glatt(F, V):
    n = len(V); k = np.concatenate([F[:, [0, 1]], F[:, [1, 2]], F[:, [2, 0]]]); l = np.linalg.norm(V[k[:, 0]] - V[k[:, 1]], axis=1); k = k[l < 3 * np.median(l)]   # ohne lange Kanten der Schnittflächen
    k = np.concatenate([k, k[:, ::-1]]); A = coo_matrix((np.ones(len(k)), (k[:, 0], k[:, 1])), shape=(n, n)).tocsr(); A.data[:] = 1
    return diags(1 / np.maximum(np.asarray(A.sum(1)).ravel(), 1)) @ A
def reduziere(V, F, attr, ziel):
    from meshoptimizer._loader import lib
    E = float((V.max(0) - V.min(0)).max()); f = lib.meshopt_simplifyWithAttributes; z = C.c_void_p; g = C.c_size_t
    f.argtypes = [z, z, g, z, g, g, z, g, z, g, z, g, C.c_float, C.c_uint, z]; f.restype = g
    I = np.ascontiguousarray(F.reshape(-1), np.uint32); P = np.ascontiguousarray(V / E, np.float32); A = np.ascontiguousarray(attr / E, np.float32); W = np.ones(A.shape[1], np.float32)
    aus = np.zeros(F.size, np.uint32); fe = np.zeros(1, np.float32)
    n = f(aus.ctypes.data, I.ctypes.data, I.size, P.ctypes.data, len(P), 12, A.ctypes.data, A.shape[1] * 4, W.ctypes.data, len(W), None, int(ziel) * 3, 1e9, 0, fe.ctypes.data)
    return aus[:n].reshape(-1, 3).astype(np.int64)

# ------------------------------------------------------------------ Rauschen, Verschattung
def zufall(i, s): v = np.sin(i[..., 0] * 127.1 + i[..., 1] * 311.7 + i[..., 2] * 74.7 + s * 19.19) * 43758.5453; return v - np.floor(v)
def wert(P, s):
    i = np.floor(P); f = P - i; f = f * f * (3 - 2 * f); r = 0
    for a in range(8):
        e = np.array([a & 1, a >> 1 & 1, a >> 2 & 1]); r = r + zufall(i + e, s) * np.prod(np.where(e, f, 1 - f), -1)
    return r
def wolke(P, skala, s, okt=4): return sum(wert(P * skala * 2 ** o + o * 7.3, s + o) * 0.5 ** o for o in range(okt)) / sum(0.5 ** o for o in range(okt))
def stufe(x, a, b): t = np.clip((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t)
def verschattung(V, F, P, N, n=72, weit=1.3, boden=0.0):
    """Anteil des freien Himmels je Punkt (Strahlen in die obere Halbkugel der Normalen), mit Boden bei y = boden"""
    from embreex import rtcore_scene as rs; from embreex.mesh_construction import TriangleMesh
    sz = rs.EmbreeScene(); TriangleMesh(sz, V[F].astype(np.float32)); i = np.arange(n); z = np.sqrt(1 - (i + 0.5) / n); w = i * 2.39996; r = np.sqrt(1 - z * z)
    h = np.where(np.abs(N[:, :1]) > 0.8, [[0, 0, 1.0]], [[1.0, 0, 0]]); T = einheit(np.cross(h, N)); B = np.cross(N, T); frei = np.zeros(len(P)); O = (P + N * 0.012).astype(np.float32)
    for k in range(n):
        D = (T * np.cos(w[k]) * r[k] + B * np.sin(w[k]) * r[k] + N * z[k]).astype(np.float32); t = sz.run(O, D, distance=True, query='DISTANCE') if False else sz.run(O, D, query='DISTANCE')
        t = np.where(np.isfinite(t), t, 1e9); u = np.where(D[:, 1] < -1e-3, np.maximum(O[:, 1] - boden, 0) / np.maximum(-D[:, 1], 1e-3), 1e9); frei += np.clip(np.minimum(t, u) / weit, 0, 1) ** 0.6
    return frei / n
def lin(h): c = np.array([int(h[i:i + 2], 16) / 255 for i in (0, 2, 4)]); return np.where(c <= 0.04045, c / 12.92, ((c + 0.055) / 1.055) ** 2.4)
def misch(a, b, t): return a + (b - a) * np.asarray(t)[:, None]

# ------------------------------------------------------------------ Farben
def farbe_fels(P, N, ao, hohl, s, moos=1.0):
    """Bänder nach Höhe (gleich für alle Wände, damit überlappende Bausteine zusammenpassen), Flechten, Moos, dunkle Risse"""
    y = P[:, 1] + 0.10 * P[:, 0] * 0 + 0.35 * (wolke(P, 0.7, 5) - 0.5); band = wert(np.c_[y * 1.7, y * 0, y * 0], 3) * 0.6 + wert(np.c_[y * 5.3, y * 0, y * 0], 9) * 0.4
    c = misch(lin('6f6e6b')[None], lin('9b978d'), stufe(band, 0.25, 0.8)); c = c * (0.62 + 0.38 * stufe(np.abs(band - 0.5), 0.015, 0.07))[:, None]; c = misch(c, lin('5a5b5d'), stufe(wolke(P, 0.9, 40 + s), 0.45, 0.7) * 0.7)
    c = misch(c, lin('80694f'), stufe(wolke(P * [1, 0.45, 1], 1.6, 60 + s), 0.58, 0.75) * 0.5)                          # Rostfahnen
    c = c * (0.84 + 0.32 * wolke(P, 5.0, 11 + s, 3))[:, None]
    c = misch(c, lin('b9b7a4'), stufe(wolke(P, 3.1, 80 + s, 3), 0.60, 0.70) * 0.55 * stufe(ao, 0.45, 0.8))               # helle Flechten
    c = c * (1 + 0.45 * np.clip(-hohl, 0, 1) - 0.55 * np.clip(hohl, 0, 1))[:, None]                                        # abgewetzte Kanten, dunkle Kehlen
    m = stufe(N[:, 1] + 0.55 * (wolke(P, 1.8, 90 + s) - 0.5) + 0.15 * np.clip(hohl, 0, 1), 0.52, 0.80) * moos
    gruen = misch(misch(lin('4d5630')[None], lin('6b6a38'), stufe(wolke(P, 2.7, 33), 0.35, 0.7)), lin('3c4428'), stufe(wolke(P, 7, 21, 2), 0.5, 0.8) * 0.6); c = c + (gruen - c) * (0.92 * m)[:, None]
    fuss = 1 - stufe(P[:, 1], -0.05, 0.5 + 0.35 * wolke(P, 1.2, 71)); c = misch(c, lin('4f4c38'), fuss * 0.55)             # feuchter, erdiger Fuß
    return c * 0.92 * (0.20 + 0.80 * stufe(ao, 0.05, 0.85))[:, None]
def farbe_stumpf(P, N, ao, hohl, s, oben):
    w = np.arctan2(P[:, 2], P[:, 0]); r = np.hypot(P[:, 0], P[:, 2]); rinne = wert(np.c_[w * 7, P[:, 1] * 2.2, r * 0], s)
    c = misch(lin('3f352b')[None], lin('6d5f4e'), stufe(rinne, 0.3, 0.8)); c = misch(c, lin('8b8674'), stufe(wolke(P, 6, s + 5, 3), 0.56, 0.7) * 0.6)
    c = misch(c, lin('545e30'), stufe(wolke(P, 3.2, s + 8) + 0.35 * N[:, 1] + 0.12 * (P[:, 2] < 0), 0.62, 0.85) * 0.9)
    ring = 0.5 + 0.5 * np.sin(r * 95 + 3 * wolke(P, 6, s + 2)); h = misch(lin('a98a5f')[None], lin('8a6a45'), ring * 0.7); h = misch(h, lin('6a5a48'), stufe(wolke(P, 5, s + 3), 0.45, 0.7) * 0.6)
    c = c + (h - c) * oben[:, None]; c = c * (1 + 0.3 * np.clip(-hohl, 0, 1) - 0.4 * np.clip(hohl, 0, 1))[:, None]
    return c * (0.35 + 0.65 * stufe(ao, 0.05, 0.85))[:, None]

# ------------------------------------------------------------------ Teile
def massiv(name, V, F, s):
    """Fels oder Stumpf: verschweißen, färben, reduzieren, Farbe und Normalen aus der hohen Fassung übertragen"""
    V, F = schweisse(V, F); n = fn(V, F); y0 = V[:, 1].min(); F = F[~((V[F][:, :, 1].max(1) < y0 + 2e-3) & (einheit(n)[:, 1] < -0.9))]; V, F = putze(V, F)   # Unterseite im Boden entfällt
    _, c = connected_components(coo_matrix((np.ones(len(F) * 2), (np.r_[F[:, 0], F[:, 1]], np.r_[F[:, 1], F[:, 2]])), shape=(len(V),) * 2), directed=False)
    F = F[c[F[:, 0]] == np.bincount(c).argmax()]; V, F = putze(V, F)                         # eingeschlossene Hohlräume und lose Splitter weg
    G = glatt(F, V)
    for _ in range(3): V = V + 0.5 * (G @ V - V); V = V - 0.52 * (G @ V - V)                 # Treppen des Rasters glätten, ohne zu schrumpfen
    N = pn(V, F)
    for _ in range(3): N = einheit(N + G @ N)
    W = V.copy()
    for _ in range(12 if name[:4] in ('fels', 'stum') else 20): W = G @ W
    kl = np.median(np.linalg.norm(V[F[:, 0]] - V[F[:, 1]], axis=1)); hohl = np.clip((N * (W - V)).sum(1) / (kl * 0.55), -1, 1)
    ao = verschattung(V, F, V, N, weit=1.3 if name[0] in 'wk' else 0.6)
    if name.startswith('stumpf'):
        oben = stufe(N[:, 1], 0.55, 0.8) * stufe(V[:, 1], 0.33, 0.38) if name == 'stumpf_1' else stufe(V[:, 1], 0.55, 0.72) * stufe(0.24 - np.hypot(V[:, 0], V[:, 2]) + 0.25 * np.clip(N[:, 1], 0, 1), 0.03, 0.09)
        K = farbe_stumpf(V, N, ao, hohl, s, oben)
    else: K = farbe_fels(V, N, ao, hohl, s)
    e = float((V.max(0) - V.min(0)).max()); F2 = reduziere(V, F, np.c_[N * 0.019 * e, K * 0.16 * e], ZIEL[name]); F2 = saeubern(V, F2); u, F2 = np.unique(F2, return_inverse=True); F2 = F2.reshape(-1, 3)
    P, F2, Q = kanten_teilen(V[u], F2, KANTE)
    # Umkreis je Punkt = halbe mittlere Kantenlänge; Mittel über die hohe Fassung auf derselben Seite der Bruchkante
    k = np.concatenate([F2[:, [0, 1]], F2[:, [1, 2]], F2[:, [2, 0]]]); l = np.linalg.norm(P[k[:, 0]] - P[k[:, 1]], axis=1); R = np.bincount(k[:, 0], l, len(P)) / np.maximum(np.bincount(k[:, 0], minlength=len(P)), 1) * 0.55
    d, i = cKDTree(V).query(P, 160, workers=2); g = np.exp(-(d / np.maximum(R[:, None], 1e-4) * 1.4) ** 2); g = g * np.clip((N[i] * Q[:, None]).sum(2), 0.01, 1) ** 4
    K2 = (K[i] * g[:, :, None]).sum(1) / g.sum(1)[:, None]; N2 = einheit((N[i] * g[:, :, None]).sum(1)); N2 = einheit(0.5 * N2 + Q)
    return P, N2, F2, K2

KANTE = 27.0
def saeubern(V, F):
    """beim Reduzieren zusammengefallene Stellen: flächenlose Dreiecke und aufeinanderliegende Gegenstücke entfernen"""
    while True:
        F = F[np.linalg.norm(fn(V, F), axis=1) > 1e-8]; s = np.sort(F, 1); _, i, z = np.unique(s, axis=0, return_inverse=True, return_counts=True); i = i.reshape(-1); k = z[i] == 1; n = k.sum() == len(F); F = F[k]
        if n: return F
def kanten_teilen(P, F, winkel):
    """Punkte an Bruchkanten verdoppeln: je Punkt eine Gruppe von Dreiecken, die ohne scharfe Kante zusammenhängen → (P, F, Gruppennormale)"""
    f = fn(P, F); n = einheit(f); c = np.cos(np.radians(winkel)); m = len(F); kan = {}
    for t in range(m):
        for a in range(3): p, q = F[t, a], F[t, (a + 1) % 3]; kan.setdefault((min(p, q), max(p, q)), []).append(t)
    ei, ej = [], []                                                                        # Ecken (3t+k) benachbarter Dreiecke verbinden
    for (p, q), ts in kan.items():
        if len(ts) == 2 and n[ts[0]] @ n[ts[1]] > c:
            for r in (p, q): ei.append(3 * ts[0] + int(np.argmax(F[ts[0]] == r))); ej.append(3 * ts[1] + int(np.argmax(F[ts[1]] == r)))
    _, g = connected_components(coo_matrix((np.ones(len(ei)), (ei, ej)), shape=(3 * m,) * 2), directed=False); g = g.reshape(-1); z = g.max() + 1
    Pn = np.zeros((z, 3)); Pn[g] = P[F.reshape(-1)]; Q = np.zeros((z, 3))
    for k in range(3): np.add.at(Q, g.reshape(-1, 3)[:, k], f)
    return Pn, g.reshape(-1, 3), einheit(Q)

def einwandig(V, F):
    """dünnes Blatt aus Sculta (Vorder-, Rückseite, Rand) → nur die obere Fläche; zusammengezogene Zwickel werden ein Punkt"""
    W, G = schweisse(V, F); p = cKDTree(W).query(W, 2)[1][:, 1]                            # p: Gegenpunkt auf der anderen Blattseite
    rand = ((p[G][:, :, None] == G[:, None, :]).any(2)).any(1); G = G[~rand]              # Randflächen verbinden beide Seiten
    k = np.concatenate([G[:, :2], G[:, 1:]]); _, c = connected_components(coo_matrix((np.ones(len(k)), (k[:, 0], k[:, 1])), shape=(len(W),) * 2), directed=False)
    c = c[G[:, 0]]; f = fn(W, G); oben = max(np.unique(c), key=lambda x: (f[c == x] @ [0.0, 1.0, 0.3]).sum()); assert len(np.unique(c)) == 2, 'Blatt nicht zweiseitig'
    return schweisse(*putze(W, G[c == oben]), tol=0.013)

def pflanze(name, stuecke, s):
    Vs, Ns, Fs, Ks, o = [], [], [], [], 0; r = np.random.default_rng(s); H = max((M @ np.r_[V.mean(0), 1])[1] for _, V, F, M, m in stuecke); 
    for nr, (kn, V, F, M, mat) in enumerate(stuecke):
        ist = kn != name; fern = '_kranz_' in kn; kern = kn.endswith('_kern')
        if kern: V, F = schweisse(V, F); F = F[np.abs(einheit(fn(V, F))[:, 1]) < 0.9]; V, F = putze(V, F)     # Kern ohne Deckel
        elif ist: V, F = einwandig(V, F)
        else: V, F = schweisse(V, F)
        if name[:4] in ('farn', 'gras') and not ist: continue
        L = V.copy(); V = V @ M[:3, :3].T + M[:3, 3]; N = pn(V, F); z = r.random(3)
        if name.startswith('nadel') and not ist:                                          # Stamm
            K = misch(misch(lin('4a4039')[None], lin('6a6157'), wolke(V, 4, s)), lin('4a5a35'), stufe(V[:, 1] / H, 0.75, 0.95)); F = F[np.abs(einheit(fn(V, F))[:, 1]) < 0.9]
        elif kern: K = np.repeat(lin('222e1b')[None], len(V), 0) * (0.8 + 1.4 * stufe(V[:, 1] / H, 0.55, 1.0))[:, None]; N = einheit(N + [[0, 0.4, 0]])
        elif name.startswith('nadel'):
            rad = np.hypot(V[:, 0], V[:, 2]); rq = rad.max(); t = rad / rq; t = np.where(t > 0.75, t, t * 0.55) if fern else t; hoch = V[:, 1] / H
            K = misch(misch(lin('1c2718')[None], lin('3f5230'), stufe(t, 0.1, 0.75)), lin('6a7a45'), stufe(t, 0.7, 1.0) * (0.35 + 0.35 * z[0] * (not fern) + 0.17 * fern))
            K = misch(K, lin('5d5a34'), np.full(len(V), 0.35 * (z[1] > 0.8) * (not fern))); K = K * (0.80 + 0.35 * hoch + 0.16 * (z[2] - 0.5) * (not fern))[:, None] * (1.6 if fern else 1)
            aus = einheit(np.c_[V[:, 0], V[:, 0] * 0, V[:, 2]]); N = einheit(0.45 * N * np.sign(N[:, 1:2] + 1e-9) + 0.55 * aus + [[0, 0.55, 0]])
        elif name.startswith('busch'):
            m = np.array([0, 0.12, 0]); t = stufe(np.linalg.norm((V - m) / [0.55, 0.45, 0.5], axis=1), 0.5, 1.05); a, b, c = ('2a331a', '5b6a33', '8b8f4c') if name == 'busch_1' else ('2c3320', '56613a', '7f7a4a')
            K = misch(misch(lin(a)[None], lin(b), t), lin(c), stufe(t, 0.75, 1) * z[0] * 0.8) * (0.85 + 0.3 * z[1]); N = einheit(0.5 * N * (np.sign(N[:, 1:2] + 1e-9) if ist else 1) + 0.7 * einheit(V - m) + [[0, 0.3, 0]])
            if not ist: K = K * 0.55
        elif name.startswith('farn'):
            t = np.abs(L[:, 2]); K = misch(lin('35401f')[None], lin('6d7b38'), stufe(t, 0.0, 0.8)); K = misch(K, lin('8a7a40'), t * 0.5 * (z[0] > 0.6)); N = einheit(0.5 * N * np.sign(N[:, 1:2] + 1e-9) + [[0, 0.8, 0]])
        else:
            t = L[:, 1]; a, b = [('4c5029', '9a9455'), ('565631', 'b0a066'), ('46502a', '838a48')][int(name[-1]) - 1]; K = misch(lin(a)[None], lin(b), stufe(t, 0.0, 0.9)) * (0.85 + 0.3 * z[0]); N = einheit(0.25 * N * np.sign(N[:, 1:2] + 1e-9) + [[0, 1, 0]])
        V, F, N, K = putze(V, F, N, K); Vs.append(V); Ns.append(N); Ks.append(K); Fs.append(F + o); o += len(V)
    return np.concatenate(Vs), np.concatenate(Ns), np.concatenate(Fs), np.concatenate(Ks)

def baue(datei, tmp):
    hoch = os.path.join(tmp, datei + '.glb'); r = subprocess.run([SCULTA, 'eval', '--strict', '--scene', '--out', hoch, os.path.join(HIER, datei + '.sculta')], capture_output=True, text=True)
    if r.returncode: sys.exit(datei + ': ' + (r.stdout + r.stderr)[:600])
    alle = lies(hoch); namen = DATEIEN[datei]; gehoert = {k[0]: max((t for t in namen if k[0] == t or k[0].startswith(t + '_ast') or k[0].startswith(t + '_blatt') or k[0].startswith(t + '_kranz')), key=len, default=None) for k in alle}; teile = []
    for nr, t in enumerate(namen):
        st = [k for k in alle if gehoert[k[0]] == t]; assert st, 'fehlt: ' + t
        if t[:5] in ('nadel', 'busch') or t[:4] in ('farn', 'gras'): V, N, F, K = pflanze(t, st, nr + 7); mat, rau = st[-1][4], 0.95
        elif t.startswith('geroell'):
            V, F = schweisse(st[0][1] @ st[0][3][:3, :3].T + st[0][3][:3, 3], st[0][2]); N = pn(V, F); K = 1.45 * farbe_fels(V + [0, 0.35, 0], N, 0.45 + 0.5 * stufe(V[:, 1], -0.02, 0.12), -0.3 * np.ones(len(V)), nr, 0.35); mat, rau = 'fels', 0.95
        else: V, N, F, K = massiv(t, st[0][1] @ st[0][3][:3, :3].T + st[0][3][:3, 3], st[0][2], nr); mat, rau = st[0][4], 0.95
        teile.append((t, V, N, F, K, mat, rau)); a, b = V.min(0), V.max(0)
        print(f'{t:13s} {b[0]-a[0]:5.2f} breit {b[1]:5.2f} hoch {b[2]-a[2]:5.2f} tief  unter Boden {-a[1]:4.2f}  {len(F):5d} Dreiecke {len(V):5d} Punkte  Farbe {K.mean(0).round(3)}')
    ziel = os.path.join(os.environ.get('ZIELORDNER', HIER), datei + '.glb'); schreibe(ziel, teile); print(ziel, os.path.getsize(ziel) // 1024, 'KB')

if __name__ == '__main__':
    with tempfile.TemporaryDirectory() as tmp:
        for d in (sys.argv[1:] or DATEIEN): baue(d, tmp)
