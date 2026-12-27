#!/usr/bin/env python3
"""Grenzwacht – Punktfarben für die Zwergenwaffen (Agent WAFFE). Wird von waffe_gen.py nach dem Sculta-Export aufgerufen.
Jeder Punkt bekommt COLOR_0 (linear, 0 … 1, wird mit der Materialfarbe malgenommen):
  Farbe des Materials (Maserung, Flecken) × Verschattung in Ecken (Strahlen gegen ein Punktgitter) × Kantenabrieb.
Die Formen selbst bleiben unverändert. Koordinaten hier: GLB-Achsen (x links, y oben, z Schussrichtung bzw. Blick)."""
import json, struct
import numpy as np

CT = {5126: np.float32, 5125: np.uint32, 5123: np.uint16, 5121: np.uint8}
NC = {'SCALAR': 1, 'VEC2': 2, 'VEC3': 3, 'VEC4': 4}


# ------------------------------------------------------------------ weiches Rauschen (fest, ohne Zufallsquelle)
def _h(i, j, k, s):
    n = (i * 374761393 + j * 668265263 + k * 1440662683 + s * 144665 + 1013904223) & 0xffffffff
    n = ((n ^ (n >> 13)) * 1274126177) & 0xffffffff
    return ((n ^ (n >> 16)) & 0xffff) / 32767.5 - 1.0


def rauschen(p, f, s=0, oktaven=1):
    """p: (n, 3), f: Frequenz je Achse (1/m); Ergebnis etwa −1 … 1"""
    out = np.zeros(len(p)); g = 1.0; su = 0.0
    for o in range(oktaven):
        q = p * np.asarray(f, float) * 2 ** o; i = np.floor(q).astype(np.int64); t = q - i; t = t * t * (3 - 2 * t); r = 0
        for a in (0, 1):
            for b in (0, 1):
                for c in (0, 1):
                    w = (t[:, 0] if a else 1 - t[:, 0]) * (t[:, 1] if b else 1 - t[:, 1]) * (t[:, 2] if c else 1 - t[:, 2])
                    r = r + w * _h(i[:, 0] + a, i[:, 1] + b, i[:, 2] + c, s + 17 * o)
        out += g * r; su += g; g *= 0.5
    return out / su


def weich(a, b, x):
    t = np.clip((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t)


# ------------------------------------------------------------------ GLB
class Glb:
    def __init__(self, pfad):
        d = open(pfad, 'rb').read(); n = struct.unpack_from('<I', d, 12)[0]
        self.js = json.loads(d[20:20 + n]); self.bin = bytearray(d[20 + n + 8:])

    def acc(self, i):
        a = self.js['accessors'][i]; v = self.js['bufferViews'][a['bufferView']]; T = CT[a['componentType']]; n = NC[a['type']]
        s = v.get('byteOffset', 0) + a.get('byteOffset', 0)
        return np.frombuffer(bytes(self.bin[s:s + a['count'] * n * np.dtype(T).itemsize]), T).reshape(-1, n) if n > 1 else np.frombuffer(bytes(self.bin[s:s + a['count'] * np.dtype(T).itemsize]), T)

    def stuecke(self):
        """(Teil, Material, primitive, Punkte, Normalen, Dreiecke)"""
        for n in self.js['nodes']:
            if 'mesh' not in n: continue
            t = np.array(n.get('translation', [0, 0, 0]), float)
            for p in self.js['meshes'][n['mesh']]['primitives']:
                P = self.acc(p['attributes']['POSITION']).astype(float) + t; N = self.acc(p['attributes']['NORMAL']).astype(float)
                I = self.acc(p['indices']).reshape(-1, 3).astype(np.int64) if 'indices' in p else np.arange(len(P)).reshape(-1, 3)
                yield n['name'], self.js['materials'][p['material']]['name'], p, P, N, I

    def farbe(self, prim, C):
        while len(self.bin) % 4: self.bin.append(0)
        A = np.full((len(C), 4), 255, np.uint8); A[:, :3] = np.clip(np.round(C * 255), 0, 255)
        self.js['bufferViews'].append({'buffer': 0, 'byteOffset': len(self.bin), 'byteLength': A.size, 'target': 34962})
        self.bin += A.tobytes()
        self.js['accessors'].append({'bufferView': len(self.js['bufferViews']) - 1, 'componentType': 5121, 'normalized': True, 'count': len(A), 'type': 'VEC4'})
        prim['attributes']['COLOR_0'] = len(self.js['accessors']) - 1

    def schreibe(self, pfad):
        while len(self.bin) % 4: self.bin.append(0)
        self.js['buffers'][0]['byteLength'] = len(self.bin)
        j = json.dumps(self.js, separators=(',', ':')).encode(); j += b' ' * (-len(j) % 4)
        open(pfad, 'wb').write(struct.pack('<III', 0x46546C67, 2, 28 + len(j) + len(self.bin)) + struct.pack('<II', len(j), 0x4E4F534A) + j + struct.pack('<II', len(self.bin), 0x004E4942) + bytes(self.bin))


# ------------------------------------------------------------------ Verschattung und Kanten
def abtasten(P, I, d):
    a, b, c = P[I[:, 0]], P[I[:, 1]], P[I[:, 2]]; out = [P]
    l = np.maximum(np.linalg.norm(b - a, axis=1), np.maximum(np.linalg.norm(c - a, axis=1), np.linalg.norm(c - b, axis=1))); n = np.clip(np.ceil(l / d), 1, 160).astype(int)
    for k in np.unique(n):
        w = n == k; u, v = np.meshgrid(np.arange(k + 1), np.arange(k + 1)); g = u + v <= k; u, v = u[g] / k, v[g] / k
        out.append((a[w][:, None] * (1 - u - v)[None, :, None] + b[w][:, None] * u[None, :, None] + c[w][:, None] * v[None, :, None]).reshape(-1, 3))
    return np.vstack(out)


def verschattung(P, N, Q, zelle=0.0016, weite=0.024, strahlen=40):
    """Anteil verdeckter Richtungen 0 … 1 je Punkt P; Q = dichte Punktwolke aller Oberflächen"""
    lo = Q.min(0) - weite - 4 * zelle; dim = np.ceil((Q.max(0) + weite + 4 * zelle - lo) / zelle).astype(int) + 1
    G = np.zeros(dim, bool); q = ((Q - lo) / zelle).astype(int); G[q[:, 0], q[:, 1], q[:, 2]] = True
    k = np.arange(strahlen) + 0.5; z = 1 - k / strahlen; r = np.sqrt(1 - z * z); f = np.pi * (1 + 5 ** 0.5) * k
    z = np.sqrt(np.maximum(z, 0.02)); r = np.sqrt(1 - z * z); D = np.stack([r * np.cos(f), r * np.sin(f), z], 1)              # nach cos gewichtet
    h = np.where(np.abs(N[:, 2:3]) < 0.9, [[0, 0, 1.0]], [[1.0, 0, 0]]); T = np.cross(h, N); T /= np.linalg.norm(T, axis=1, keepdims=True) + 1e-12; B = np.cross(N, T)
    s = np.arange(1.7 * zelle, weite, zelle); occ = np.zeros(len(P))
    for d in D:
        W = T * d[0] + B * d[1] + N * d[2]; frei = np.ones(len(P), bool); o = P + N * 1.2 * zelle
        for l in s:
            i = ((o + W * l - lo) / zelle).astype(int); t = frei & G[i[:, 0], i[:, 1], i[:, 2]]
            occ[t] += 1 - 0.75 * l / weite; frei &= ~t
    return occ / strahlen


def kanten(P, N, I, runden=1):
    """Wölbung je Punkt: > 0 an erhabenen Kanten, < 0 in Kehlen (über deckungsgleiche Punkte hinweg)"""
    _, inv = np.unique(np.round(P * 2e5).astype(np.int64), axis=0, return_inverse=True); inv = inv.ravel(); m = inv.max() + 1
    p = np.zeros((m, 3)); n = np.zeros((m, 3)); p[inv] = P
    fn = np.cross(P[I[:, 1]] - P[I[:, 0]], P[I[:, 2]] - P[I[:, 0]])
    for k in range(3): np.add.at(n, inv[I[:, k]], fn)
    n /= np.linalg.norm(n, axis=1, keepdims=True) + 1e-15
    e = np.vstack([inv[I[:, [0, 1]]], inv[I[:, [1, 2]]], inv[I[:, [2, 0]]]]); e = np.vstack([e, e[:, ::-1]])
    d = p[e[:, 0]] - p[e[:, 1]]; l = np.linalg.norm(d, axis=1) + 1e-9; w = np.einsum('ij,ij->i', n[e[:, 0]], d) / l
    g = 1 / l; a = np.zeros(m); b = np.zeros(m); np.add.at(a, e[:, 0], w * g); np.add.at(b, e[:, 0], g)
    return (a / np.maximum(b, 1e-9))[inv]


def dreiecke(pfad):
    d = {}
    for t, _, _, _, _, I in Glb(pfad).stuecke(): d[t] = d.get(t, 0) + len(I)
    return d


def verbinden(pfad):
    """Knoten „teil__zusatz“ an „teil“ hängen und gleiche Materialien je Teil zu einer Fläche zusammenfassen; schreibt eine neue, schlanke GLB"""
    g = Glb(pfad); js = g.js; teile = {}; dreh = {}; matname = []
    for n in js['nodes']:
        if 'mesh' not in n: continue
        t = n['name'].split('__')[0]; v = np.array(n.get('translation', [0, 0, 0]), float); dreh.setdefault(t, v)
        for p in js['meshes'][n['mesh']]['primitives']:
            P = g.acc(p['attributes']['POSITION']).astype(float) + v - dreh[t]; I = g.acc(p['indices']).astype(np.int64)
            teile.setdefault(t, {}).setdefault(p['material'], []).append((P, g.acc(p['attributes']['NORMAL']).astype(np.float32), I))
    neu = {'asset': js['asset'], 'scene': 0, 'scenes': [{'nodes': list(range(len(teile)))}], 'nodes': [], 'meshes': [], 'materials': js['materials'], 'accessors': [], 'bufferViews': [], 'buffers': [{'byteLength': 0}]}
    g.js = neu; g.bin = bytearray()
    def acc(a, ziel, ct, typ, mm=False):
        while len(g.bin) % 4: g.bin.append(0)
        neu['bufferViews'].append({'buffer': 0, 'byteOffset': len(g.bin), 'byteLength': a.nbytes, 'target': ziel}); g.bin.extend(a.tobytes())
        d = {'bufferView': len(neu['bufferViews']) - 1, 'componentType': ct, 'count': len(a), 'type': typ}
        if mm: d['min'] = [float(x) for x in a.min(0)]; d['max'] = [float(x) for x in a.max(0)]
        neu['accessors'].append(d); return len(neu['accessors']) - 1
    for t, ms in teile.items():
        prim = []
        for m, l in ms.items():
            o = np.cumsum([0] + [len(P) for P, _, _ in l]); I = np.concatenate([i + k for (_, _, i), k in zip(l, o)]).astype(np.uint32)
            prim.append({'attributes': {'POSITION': acc(np.vstack([P for P, _, _ in l]).astype(np.float32), 34962, 5126, 'VEC3', True), 'NORMAL': acc(np.vstack([N for _, N, _ in l]), 34962, 5126, 'VEC3')}, 'indices': acc(I, 34963, 5125, 'SCALAR'), 'material': m})
        neu['meshes'].append({'name': t, 'primitives': prim}); neu['nodes'].append({'name': t, 'mesh': len(neu['meshes']) - 1, 'translation': [float(x) for x in dreh[t]]})
    g.schreibe(pfad)


def einfaerben(pfad, regeln, gruppe, staerke=0.8):
    """regeln(teil, material, P, N, kante) → (n, 3) Faktoren; gruppe(teil) → Name der Gruppe, die sich gegenseitig verschattet"""
    g = Glb(pfad); S = [(*x, ) for x in g.stuecke()]; wolken = {}; netze = {}
    for t, m, p, P, N, I in S: wolken.setdefault(gruppe(t), []).append(abtasten(P, I, 0.0013)); netze.setdefault(t, []).append((P, I))
    wolken = {k: np.vstack(v) for k, v in wolken.items()}
    kante = {}
    for t, l in netze.items():
        o = np.cumsum([0] + [len(P) for P, _ in l]); PP = np.vstack([P for P, _ in l]); II = np.vstack([I + k for (_, I), k in zip(l, o)])
        K = kanten(PP, None, II); kante[t] = [K[a:b] for a, b in zip(o, o[1:])]
    lauf = {}
    for t, m, p, P, N, I in S:
        i = lauf.get(t, 0); lauf[t] = i + 1; C = regeln(t, m, P, N, kante[t][i])
        if C is None: continue
        a = verschattung(P, N, wolken[gruppe(t)]); g.farbe(p, np.clip(C, 0, 1) * (1 - staerke * np.clip(a, 0, 1))[:, None])
    g.schreibe(pfad)
