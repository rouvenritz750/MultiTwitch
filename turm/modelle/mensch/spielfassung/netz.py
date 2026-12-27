# Grundbausteine der Spielfassung: GLB lesen und schreiben, Punkte verschweißen, Strahlen, Zusammenhang, Normalen.
import json, struct
import numpy as np
from scipy.sparse import coo_matrix
from scipy.sparse.csgraph import connected_components
from scipy.spatial import cKDTree

DT = {5126: np.float32, 5125: np.uint32, 5123: np.uint16, 5121: np.uint8}
GR = {'SCALAR': 1, 'VEC2': 2, 'VEC3': 3, 'VEC4': 4}


def glb_lesen(pfad):
    """GLB → Liste je Primitive: dict(teil, mat, V, N, F, C?) in der Reihenfolge, in der auch turm/glb.js liest.
    C: lineare Punktfarben aus COLOR_0 (n×3, malgenommen mit der Materialfarbe), fehlt bei einfarbigen Primitives"""
    d = open(pfad, 'rb').read()
    n = struct.unpack('<I', d[12:16])[0]
    j = json.loads(d[20:20 + n]); b = d[28 + n:]

    def acc(i):
        a = j['accessors'][i]; bv = j['bufferViews'][a['bufferView']]; k = GR[a['type']]
        return np.frombuffer(b, DT[a['componentType']], a['count'] * k, bv.get('byteOffset', 0) + a.get('byteOffset', 0)).reshape(a['count'], k)
    aus = []
    for nd in j['nodes']:
        if nd.get('mesh') is None: continue
        t = np.array(nd.get('translation', [0, 0, 0]), float)
        for i, p in enumerate(q for q in j['meshes'][nd['mesh']]['primitives'] if q.get('mode', 4) == 4):
            m = j['materials'][p['material']]; pb = m.get('pbrMetallicRoughness', {})
            mat = (m.get('name', ''), tuple(pb.get('baseColorFactor', [1, 1, 1, 1])[:3]), pb.get('metallicFactor', 0.0), pb.get('roughnessFactor', 0.5), tuple(m.get('emissiveFactor', [0, 0, 0])))
            V = acc(p['attributes']['POSITION']).astype(float) + t
            F = acc(p['indices']).reshape(-1, 3).astype(np.int64) if 'indices' in p else np.arange(len(V)).reshape(-1, 3)
            N = acc(p['attributes']['NORMAL']).astype(float) if 'NORMAL' in p['attributes'] else punktnormalen(V, F)
            aus.append(dict(teil=nd['name'], prim=i, mat=mat, V=V, N=N, F=F))
            if 'COLOR_0' in p['attributes']: c = acc(p['attributes']['COLOR_0'])[:, :3]; aus[-1]['C'] = c / {'u1': 255.0, 'u2': 65535.0}.get(c.dtype.str[1:], 1.0)
    return aus


def glb_schreiben(pfad, prims, extras=None):
    """prims: Liste dict(teil, mat, V, N, F, UV?, C?) → GLB, das turm/glb.js unverändert liest."""
    buf = bytearray(); bv = []; ac = []; mats = []; mi = {}; nodes = []; meshes = []; idx = {}

    def add(a, typ, target, norm=False):
        while len(buf) % 4: buf.append(0)
        ct = {np.dtype('float32'): 5126, np.dtype('uint16'): 5123, np.dtype('uint32'): 5125, np.dtype('uint8'): 5121}[a.dtype]
        bv.append(dict(buffer=0, byteOffset=len(buf), byteLength=a.nbytes, target=target)); buf.extend(a.tobytes())
        e = dict(bufferView=len(bv) - 1, componentType=ct, count=len(a) if typ != 'SCALAR' else a.size, type=typ)
        if norm: e['normalized'] = True
        ac.append(e); return len(ac) - 1
    for p in prims:
        if not len(p['F']): continue
        if p['mat'] not in mi:
            mi[p['mat']] = len(mats); n, f, m, r, e = p['mat']
            q = dict(name=n, pbrMetallicRoughness=dict(baseColorFactor=[round(float(x), 5) for x in f] + [1.0], metallicFactor=round(float(m), 3), roughnessFactor=round(float(r), 3)))
            if any(e): q['emissiveFactor'] = [round(float(x), 5) for x in e]
            if re_doppelt(n): q['doubleSided'] = True
            mats.append(q)
        V = p['V'].astype(np.float32); at = {'POSITION': add(V, 'VEC3', 34962)}
        ac[-1]['min'] = [float(x) for x in V.min(0)]; ac[-1]['max'] = [float(x) for x in V.max(0)]
        at['NORMAL'] = add(p['N'].astype(np.float32), 'VEC3', 34962)
        if p.get('UV') is not None: at['TEXCOORD_0'] = add(np.round(np.clip(p['UV'], 0, 1) * 65535).astype(np.uint16), 'VEC2', 34962, True)
        if p.get('C') is not None: at['COLOR_0'] = add(np.c_[np.round(np.clip(p['C'], 0, 1) * 255), np.full(len(V), 255)].astype(np.uint8), 'VEC4', 34962, True)
        F = p['F'].astype(np.uint16 if len(V) < 65536 else np.uint32).reshape(-1)
        pr = dict(attributes=at, indices=add(F, 'SCALAR', 34963), material=mi[p['mat']])
        if p['teil'] not in idx:
            idx[p['teil']] = len(meshes); meshes.append(dict(name=p['teil'], primitives=[])); nodes.append(dict(name=p['teil'], mesh=len(meshes) - 1))
        meshes[idx[p['teil']]]['primitives'].append(pr)
    while len(buf) % 4: buf.append(0)
    j = dict(asset=dict(version='2.0', generator='Grenzwacht spielfassung'), scene=0, scenes=[dict(nodes=list(range(len(nodes))))], nodes=nodes, meshes=meshes, materials=mats, accessors=ac, bufferViews=bv, buffers=[dict(byteLength=len(buf))])
    if extras: j['extras'] = extras
    js = json.dumps(j, separators=(',', ':'), ensure_ascii=False).encode()
    js += b' ' * (-len(js) % 4)
    with open(pfad, 'wb') as f:
        f.write(struct.pack('<III', 0x46546C67, 2, 28 + len(js) + len(buf)) + struct.pack('<II', len(js), 0x4E4F534A) + js + struct.pack('<II', len(buf), 0x004E4942) + bytes(buf))


def re_doppelt(n):
    import re
    return bool(re.search(r'haar|bart|braue|feder|umhang|wappen(?!_)|borte', n) and 'federkiel' not in n)


# ------------------------------------------------------------------ Netzrechnung
def verschweissen(V, eps=2e-5):
    """gleiche Punkte zusammenlegen → (neue Nummer je Punkt, Vertreter je neuem Punkt)"""
    _, erste, inv = np.unique(np.round(V / eps).astype(np.int64), axis=0, return_index=True, return_inverse=True)
    return inv.reshape(-1), erste


def fnormalen(V, F):
    n = np.cross(V[F[:, 1]] - V[F[:, 0]], V[F[:, 2]] - V[F[:, 0]])
    return n  # Länge = doppelte Fläche


def einheit(n):
    return n / np.maximum(np.linalg.norm(n, axis=-1, keepdims=True), 1e-20)


def punktnormalen(V, F):
    a = fnormalen(V, F); n = np.zeros_like(V, dtype=float)
    for i in range(3): np.add.at(n, F[:, i], a)
    return einheit(n)


def kanten(F):
    """eindeutige ungerichtete Kanten, je Dreieck die drei Kantennummern, Zahl der Dreiecke je Kante"""
    e = np.sort(np.concatenate([F[:, [0, 1]], F[:, [1, 2]], F[:, [2, 0]]]), axis=1)
    u, inv, z = np.unique(e, axis=0, return_inverse=True, return_counts=True)
    return u, inv.reshape(3, -1).T, z


def stuecke(F, n):
    """Zusammenhangskomponente je Dreieck"""
    g = coo_matrix((np.ones(len(F) * 2), (np.r_[F[:, 0], F[:, 1]], np.r_[F[:, 1], F[:, 2]])), shape=(n, n))
    _, l = connected_components(g, directed=False)
    _, l = np.unique(l[F[:, 0]], return_inverse=True)
    return l.reshape(-1)


def kompakt(F, *felder):
    u, inv = np.unique(F, return_inverse=True)
    return (inv.reshape(F.shape),) + tuple(None if a is None else a[u] for a in felder) + (u,)


# ------------------------------------------------------------------ Strahlen (Embree)
class Strahlen:
    def __init__(self, V, F):
        from embreex import rtcore_scene as rs
        from embreex.mesh_construction import TriangleMesh
        self.s = rs.EmbreeScene(); self.F = F; self.V = V
        TriangleMesh(self.s, V[F].astype(np.float32))

    def treffer(self, O, D, weit=1e6):
        """erster Treffer: (Dreieck oder −1, Entfernung, u, v)"""
        O = O.astype(np.float32); D = D.astype(np.float32)
        r = self.s.run(O, D, dists=np.full(len(O), weit, np.float32), query='INTERSECT', output=True)
        return r['primID'], r['tfar'], r['u'], r['v']

    def frei(self, O, D, weit=1e6):
        return self.s.run(O.astype(np.float32), D.astype(np.float32), dists=np.full(len(O), weit, np.float32), query='OCCLUDED') < 0


def kugelrichtungen(n):
    i = np.arange(n) + 0.5; z = 1 - 2 * i / n; a = np.pi * (1 + 5 ** 0.5) * i; r = np.sqrt(1 - z * z)
    return np.stack([r * np.cos(a), z, r * np.sin(a)], 1)
