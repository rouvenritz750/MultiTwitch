"""Grenzwacht – Bauwerkzeug für turm/modelle/bauten (Agent BAUTEN).

Jeder Balken, jedes Brett, jeder Stein ist ein eigener, geschlossener Sculta-Körper in der Gruppe seines Teils
(`| group("stand")`). `baue()` schreibt das .sculta-Skript, lässt es mit `sculta eval --strict --scene` prüfen und
rechnen, fasst die Körper je Teil zu einem Knoten zusammen und legt die Punktfarben (COLOR_0) darauf: Maserung,
abgenutzte Kanten, Hirnholz, Rost, Moos, Schmutz und weiche Schatten in den Fugen.
Sculta: Z oben, Schauseite −Y. Die GLB ist Y oben (X → X, Y → −Z, Z → Y)."""
import json, math, os, struct, subprocess, sys, zlib
import numpy as np

SCULTA = os.environ.get('SCULTA', '/home/user/sculta/sculta-main/target/release/sculta')
HIER = os.path.dirname(os.path.abspath(__file__))

# ---------------------------------------------------------------- Farben (sRGB-Hex → linear)
def lin(h):
    c = np.array([(h >> 16) & 255, (h >> 8) & 255, h & 255]) / 255.0
    return np.where(c <= 0.04045, c / 12.92, ((c + 0.055) / 1.055) ** 2.4)

# Stoff: Name → (Metall, Rauheit, Leuchten)
STOFFE = {'holz': (0, 0.88, None), 'eisen': (0.35, 0.72, None), 'stein': (0, 0.95, None), 'seil': (0, 1.0, None),
          'tuch': (0, 0.95, None), 'glut': (0, 0.9, (1.0, 0.23, 0.04)), 'sack': (0, 1.0, None)}

def _h(i, j, k):
    n = (i * 374761393 + j * 668265263 + k * 1274126177) & 0xffffffff
    n = ((n ^ (n >> 13)) * 1274126177) & 0xffffffff
    return ((n ^ (n >> 16)) & 0xffff) / 65535.0

def rauschen(p, f=(1, 1, 1), saat=0):
    """weiches Wertrauschen 0–1 an den Punkten p (n×3), f = Frequenz je Achse"""
    q = np.asarray(p, float) * np.asarray(f, float) + np.array([saat * 7.13 + 100, saat * 3.71 + 200, saat * 5.37 + 300])
    i = np.floor(q).astype(np.int64); u = q - i; u = u * u * (3 - 2 * u); r = 0
    for a in (0, 1):
        for b in (0, 1):
            for c in (0, 1):
                g = (u[:, 0] if a else 1 - u[:, 0]) * (u[:, 1] if b else 1 - u[:, 1]) * (u[:, 2] if c else 1 - u[:, 2])
                r = r + g * _h(i[:, 0] + a, i[:, 1] + b, i[:, 2] + c)
    return r

def stufe(x, a, b):
    t = np.clip((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t)

def misch(a, b, t): return a + (b - a) * np.asarray(t)[:, None]

# ---------------------------------------------------------------- Lage: Drehung als Sculta-Winkel (R = Rz·Ry·Rx)
def winkel(R):
    ry = math.asin(max(-1, min(1, -R[2, 0])))
    if abs(R[2, 0]) < 0.999999: return tuple(math.degrees(a) for a in (math.atan2(R[2, 1], R[2, 2]), ry, math.atan2(R[1, 0], R[0, 0])))
    return tuple(math.degrees(a) for a in (math.atan2(-R[1, 2], R[1, 1]), ry, 0.0))

def achsen(w, oben=(0, 0, 1)):
    """Drehmatrix: lokale Z-Achse = Faserrichtung w, lokale Y-Achse möglichst nach `oben`"""
    w = np.array(w, float); w /= np.linalg.norm(w); v = np.array(oben, float); v -= w * (v @ w)
    v /= np.linalg.norm(v); return np.stack([np.cross(v, w), v, w], 1)

def z(x): 
    s = f'{x:.4f}'.rstrip('0').rstrip('.'); return '0' if s in ('-0', '') else s

class Bau:
    """Sammelt die Körper einer Datei."""
    def __init__(self, datei, kopf, saat=1):
        self.datei, self.kopf, self.koerper, self.rng, self.umfeld = datei, kopf, [], np.random.default_rng(saat), {}
        self.teil = None; self.R = np.eye(3); self.t = np.zeros(3)     # gemeinsame Lage aller folgenden Körper
    def zuf(self, a=0.0, b=1.0): return float(self.rng.uniform(a, b))
    def fest(self, schluessel):
        """Zufall an einen Namen binden: gleicher Name = gleiche Form und Farbe, auch in anderen Teilen"""
        self.rng = np.random.default_rng(zlib.crc32(schluessel.encode())); return self

    def dazu(self, kurz, form, stoff, R=None, t=(0, 0, 0), farbe=None, glatt=40, **mehr):
        R = np.eye(3) if R is None else R
        R2, t2 = self.R @ R, self.R @ np.asarray(t, float) + self.t
        w = winkel(R2); ex = form
        if any(abs(a) > 1e-6 for a in w): ex += f' | rot({z(w[0])}, {z(w[1])}, {z(w[2])})'
        if np.abs(t2).max() > 1e-9: ex += f' | move({z(t2[0])}, {z(t2[1])}, {z(t2[2])})'
        name = f'{self.teil}__{sum(k["teil"] == self.teil for k in self.koerper) + 1:03d}_{kurz}'
        self.koerper.append(dict(teil=self.teil, name=name, form=ex, stoff=stoff, R=R2, t=t2, farbe=farbe or {}, glatt=glatt, saat=int(self.zuf(1, 900)), ton=self.zuf(), **mehr))
        return self.koerper[-1]

    # ---- Holz: gehobelter/gehauener Balken von A nach B, Breite b (lokal x), Dicke d (lokal y, zeigt nach `oben`)
    def balken(self, kurz, A, B, b, d, oben=(0, 0, 1), fase=0.012, streifen=1, streifen_u=1, ringe=3, krumm=0.004, ende=0.006, lagen=None, verj=1.0, hinten=True, **k):
        A, B = np.array(A, float), np.array(B, float); L = np.linalg.norm(B - A); R = achsen(B - A, oben)
        r = self.rng; f = min(fase, b * 0.3, d * 0.3); hb, hd = b / 2, d / 2
        if fase == 0: pr = [(-hb, -hd), (hb, -hd), (hb, hd), (-hb, hd)]
        else: pr = ([(-hb, -hd + f), (-hb + f, -hd)] if hinten else [(-hb, -hd)]) + [(-hb + f + (b - 2 * f) * i / streifen_u, -hd) for i in range(1, streifen_u)] + ([(hb - f, -hd), (hb, -hd + f)] if hinten else [(hb, -hd)]) + [(hb, hd - f), (hb - f, hd)] \
            + [(hb - f - (b - 2 * f) * i / streifen, hd) for i in range(1, streifen)] + [(-hb + f, hd), (-hb, hd - f)]
        pr = np.array(pr); lg = lagen or [i / (ringe - 1) for i in range(ringe)]; prof = []
        ab = r.normal(0, krumm * 0.35, (len(pr), 2)); ab[np.abs(pr[:, 1]) > hd - 1e-6, 1] *= 0.4
        for i, a in enumerate(lg):
            m = r.normal(0, krumm, 2) if 0 < i < len(lg) - 1 else np.zeros(2); s = 1 + (verj - 1) * a
            prof.append((a * L, pr * s + ab * (0.5 + r.uniform(0, 1, (len(pr), 1))) + m))
        if ende:  # abgerundetes Hirnholz: Endring etwas eingezogen
            n0, n1 = prof[0][1], prof[-1][1]
            prof = [(0, n0 * (1 - ende / np.array([hb, hd]))), (ende, n0)] + prof[1:-1] + [(L - ende, n1), (L, n1 * (1 - ende / np.array([hb, hd])))]
        return self.dazu(kurz, loft(prof), 'holz', R, A, laenge=L, masse=(b, d), **k)

    # ---- Holz mit zersplittertem Ende: Ringe mit eigener Höhe je Faser, je Stelle quer eine Zacke
    def splitter(self, kurz, A, B, b, d, oben=(0, 0, 1), unten=None, spitze=None, n=6, mitten=(0.5,), **k):
        """unten/spitze: None = glatt gesägt, sonst Höhen (n+1 Werte, lokal längs) der Bruchkante"""
        A, B = np.array(A, float), np.array(B, float); L = np.linalg.norm(B - A); R = achsen(B - A, oben); m = n + 1
        u = np.linspace(-b / 2, b / 2, m); u[1:-1] += np.random.default_rng(int(b * 1e4) + n + int(L * 1e3)).uniform(-0.36, 0.36, m - 2) * b / n
        lo = np.zeros(m) if unten is None else np.asarray(unten, float); hi = np.full(m, L) if spitze is None else np.asarray(spitze, float)
        vor, rueck = self.rng.uniform(-0.022, 0.016, m) * (unten is not None), self.rng.uniform(-0.016, 0.022, m) * (spitze is not None)
        P, F, br = [], [], []
        zeilen = [(lo, lo + vor)]
        for a in mitten: zeilen.append((lo * 0 + max(lo.max() if unten is not None else 0, 0) * (1 - a) + a * (hi.min() if spitze is not None else L),) * 2)
        zeilen.append((hi, hi + rueck))
        for zv, zr in zeilen:
            P += [(u[j], -d / 2, zv[j]) for j in range(m)] + [(u[j], d / 2, zr[j]) for j in range(m)]
        for r in range(len(zeilen) - 1):
            a, c = r * 2 * m, (r + 1) * 2 * m
            for j in range(n):
                F += [(a + j, a + j + 1, c + j + 1), (a + j, c + j + 1, c + j)]
                F += [(a + m + j + 1, a + m + j, c + m + j), (a + m + j + 1, c + m + j, c + m + j + 1)]
            F += [(a + n, a + m + n, c + m + n), (a + n, c + m + n, c + n), (a + m, a, c), (a + m, c, c + m)]
        e = (len(zeilen) - 1) * 2 * m
        for j in range(n):
            F += [(j + 1, j, m + j), (j + 1, m + j, m + j + 1), (e + j, e + j + 1, e + m + j + 1), (e + j, e + m + j + 1, e + m + j)]
        form = 'facets(points=[' + ','.join('(' + ','.join(z(v) for v in p) + ')' for p in P) + '], faces=[' + ','.join('[%d,%d,%d]' % f for f in F) + '])'
        return self.dazu(kurz, form, 'holz', R, A, laenge=L, masse=(b, d), bruch=(unten is not None, spitze is not None, lo, hi, u), **k)

    # ---- Stein: Umriss (CCW, lokal x/y), Körper längs lokal z; ringe = [(z, Einzug)]
    def stein(self, kurz, umriss, ringe, R, t, stoff='stein', schief=0.0, **k):
        um = np.array(umriss, float); c = um.mean(0); prof = []
        for h, e in ringe: prof.append((h, einzug(um, e)))
        return self.dazu(kurz, loft(prof), stoff, R, t, **k)

    def quader(self, kurz, M, s, fase, stoff, R=None, **k):
        return self.dazu(kurz, f'box({z(s[0])}, {z(s[1])}, {z(s[2])})' + (f' | bevel(all, {z(fase)})' if fase else ''), stoff, R, M, **k)

    def nagel(self, M, r, richtung=(0, -1, 0), h=0.007, **k):
        P = [(r, 0, -.003), (0, r, -.003), (-r, 0, -.003), (0, -r, -.003), (0, 0, h)]
        form = 'facets(points=[' + ','.join('(' + ','.join(z(v) for v in p) + ')' for p in P) + '], faces=[[0,1,4],[1,2,4],[2,3,4],[3,0,4],[0,3,2],[0,2,1]])'
        R, t = achsen(richtung, (0.3, 0.2, 1) if abs(richtung[2]) < 0.9 else (0, 1, 0)), np.asarray(M, float); R2, t2 = self.R @ R, self.R @ t + self.t
        return self.dazu('nagel', form, 'eisen', R, t, glatt=70, weg=lambda C: (C - t2) @ R2[:, 2] < -0.0029, **k)

def loft(prof): return 'loft([' + ', '.join('(' + z(h) + ',[' + ','.join(f'({z(x)},{z(y)})' for x, y in p) + '])' for h, p in prof) + '])'

def einzug(um, e):
    """Umriss um e nach innen versetzen (Kanten parallel, Ecken auf Gehrung begrenzt)"""
    um = np.array(um, float); n = len(um); a = []
    if abs(e) < 1e-9: return um
    for i in range(n):
        p, q, r = um[i - 1], um[i], um[(i + 1) % n]; d1, d2 = q - p, r - q
        n1 = np.array([-d1[1], d1[0]]) / np.linalg.norm(d1); n2 = np.array([-d2[1], d2[0]]) / np.linalg.norm(d2); s = n1 + n2
        a.append(q + s * e / max(0.55, 1 + n1 @ n2))
    return np.array(a)

def block(b, h, ecke=0.02, rng=None, wackel=0.0, mitte=None):
    """Rechteck b×h (Mitte 0) mit gebrochenen Ecken, 8 Punkte CCW, leicht unregelmäßig"""
    x, y, e = b / 2, h / 2, ecke
    p = np.array([(-x, -y + e), (-x + e, -y), (x - e, -y), (x, -y + e), (x, y - e), (x - e, y), (-x + e, y), (-x, y - e)])
    if rng is not None and wackel: p = p + rng.uniform(-wackel, wackel, p.shape)
    return p if mitte is None else p + np.array(mitte)

# ---------------------------------------------------------------- GLB lesen
def lies(fn):
    b = open(fn, 'rb').read(); n = struct.unpack('<I', b[12:16])[0]; j = json.loads(b[20:20 + n]); o = 20 + n + 8
    T = {5126: np.float32, 5125: np.uint32, 5123: np.uint16, 5121: np.uint8}; G = {'SCALAR': 1, 'VEC2': 2, 'VEC3': 3, 'VEC4': 4}
    def acc(i):
        a = j['accessors'][i]; v = j['bufferViews'][a['bufferView']]; s = o + v.get('byteOffset', 0) + a.get('byteOffset', 0)
        return np.frombuffer(b, T[a['componentType']], a['count'] * G[a['type']], s).reshape(a['count'], -1)
    def matrix(nd):
        if 'matrix' in nd: return np.array(nd['matrix']).reshape(4, 4).T
        M = np.eye(4); q = nd.get('rotation', [0, 0, 0, 1]); x, y, zz, w = q
        M[:3, :3] = np.array([[1 - 2 * (y * y + zz * zz), 2 * (x * y - zz * w), 2 * (x * zz + y * w)], [2 * (x * y + zz * w), 1 - 2 * (x * x + zz * zz), 2 * (y * zz - x * w)], [2 * (x * zz - y * w), 2 * (y * zz + x * w), 1 - 2 * (x * x + y * y)]]) * np.array(nd.get('scale', [1, 1, 1]))
        M[:3, 3] = nd.get('translation', [0, 0, 0]); return M
    aus = {}
    def lauf(i, M):
        nd = j['nodes'][i]; M = M @ matrix(nd)
        if 'mesh' in nd:
            l = []
            for p in j['meshes'][nd['mesh']]['primitives']:
                pos = acc(p['attributes']['POSITION']).astype(float) @ M[:3, :3].T + M[:3, 3]; nor = acc(p['attributes']['NORMAL']).astype(float) @ np.linalg.inv(M[:3, :3])
                l.append((pos, nor / np.maximum(np.linalg.norm(nor, axis=1, keepdims=True), 1e-9), acc(p['indices']).reshape(-1, 3).astype(int), p.get('material')))
            aus[nd['name']] = l
        for c in nd.get('children', []): lauf(c, M)
    for r in j['scenes'][j.get('scene', 0)]['nodes']: lauf(r, np.eye(4))
    return aus, j

NACH_SCULTA = np.array([[1, 0, 0], [0, 0, -1], [0, 1, 0]], float)      # GLB (Y oben) → Sculta (Z oben)

# ---------------------------------------------------------------- weiche Schatten (Verdeckung) durch Strahlen
def verdeckung(P, N, tri, boden=True, weit=0.45, n=40, saat=3):
    r = np.random.default_rng(saat); u1, u2 = (np.arange(n) + 0.5) / n, (np.arange(n) * 0.61803398875) % 1
    s = np.stack([np.sqrt(u1) * np.cos(2 * np.pi * u2), np.sqrt(u1) * np.sin(2 * np.pi * u2), np.sqrt(1 - u1)], 1)
    a = np.where(np.abs(N[:, 2:3]) < 0.9, [[0, 0, 1.0]], [[1.0, 0, 0]]); T = np.cross(a, N); T /= np.linalg.norm(T, axis=1, keepdims=True); B = np.cross(N, T)
    A, e1, e2 = tri[:, 0], tri[:, 1] - tri[:, 0], tri[:, 2] - tri[:, 0]; aus = np.zeros(len(P)); O = P + N * 0.004
    mitte = tri.mean(1); rad = np.linalg.norm(tri - mitte[:, None], axis=2).max(1)
    for i in range(len(P)):
        nah = np.linalg.norm(mitte - O[i], axis=1) < rad + weit; a_, f1, f2 = A[nah], e1[nah], e2[nah]
        D = s[:, 0:1] * T[i] + s[:, 1:2] * B[i] + s[:, 2:3] * N[i]
        h = np.cross(D[:, None], f2[None]); det = (h * f1[None]).sum(2); ok = np.abs(det) > 1e-12; inv = 1 / np.where(ok, det, 1)
        q0 = O[i] - a_; u = (h * q0[None]).sum(2) * inv; q = np.cross(q0, f1); v = (D @ q.T) * inv; t = (f2 * q).sum(1)[None] * inv
        t = np.where(ok & (u >= 0) & (v >= 0) & (u + v <= 1) & (t > 1e-4), t, 9).min(1) if len(a_) else np.full(n, 9.0)
        if boden: tb = np.where(D[:, 2] < -1e-6, -O[i, 2] / np.minimum(D[:, 2], -1e-6), 9); t = np.minimum(t, np.where(tb > 0, tb, 0 if O[i, 2] < 0 else 9))
        aus[i] = np.clip(t / weit, 0, 1).mean()
    return aus

# ---------------------------------------------------------------- Farbe je Körper
F = {k: lin(v) for k, v in dict(holz=0x8a6c4a, holz_grau=0x8f8674, holz_dunkel=0x5c4630, holz_frisch=0xc4a273, kohle=0x1e1a18, asche=0x8b867f, eisen=0x4b4a4a, rost=0x74452a,
     stein=0x8a8780, stein2=0x75736f, stein3=0x9c968a, moertel=0x5a564f, moos=0x5d6a34, erde=0x5b4a36, seil=0xa68f63, sack=0xa08a63, tuch=0x24406e, zeichen=0xe4d9b8, stern=0xd9a63c).items()}

def faerbe(k, P, N, C):
    """P/N Welt (Sculta), C Dreiecksmitten: Farbe je Ecke, linear"""
    st, f, s = k['stoff'], k['farbe'], k['saat']; p = (P - k['t']) @ k['R']; n = N @ k['R']; ton = k['ton']
    def boden(c, bis=0.16, staerke=0.55): return misch(c, F['erde'] * 0.8, staerke * (1 - stufe(P[:, 2], 0.0, bis)) * (0.6 + 0.4 * rauschen(P, (9, 9, 9), 5)))
    if st == 'holz':
        g = 0.62 * rauschen(p, (26, 26, 1.7), s) + 0.38 * rauschen(p, (61, 61, 3.1), s + 40)
        c = np.tile(misch(F[f.get('ton', 'holz')][None], F['holz_grau'][None], np.array([f.get('grau', 0.25) + 0.3 * (ton - 0.5)])), (len(P), 1))
        c *= (0.80 + 0.36 * ((ton * 7.7) % 1)) * (0.62 + 0.72 * g)[:, None]
        c = misch(c, c.mean(1, keepdims=True) * np.array([1.12, 1.0, 0.84]) * 1.25, 0.35 * stufe(N[:, 2], 0.5, 0.95))        # oben ausgeblichen
        hirn = stufe(np.abs(n[:, 2]), 0.6, 0.9); c *= (1 - 0.34 * hirn)[:, None]
        kante = stufe(np.minimum(np.abs(n[:, 0]), np.abs(n[:, 1])), 0.22, 0.6) * (1 - hirn); c = misch(c, c * 1.35 + 0.012, kante * f.get('abrieb', 0.8))
        if 'bruch' in k:
            un, ob, lo, hi, u = k['bruch']; br = np.zeros(len(P))
            if un: br = np.maximum(br, 1 - stufe(p[:, 2] - np.interp(p[:, 0], u, lo), -0.01, 0.055))
            if ob: br = np.maximum(br, 1 - stufe(np.interp(p[:, 0], u, hi) - p[:, 2], -0.01, 0.055))
            c = misch(c, F['holz_frisch'][None] * (0.35 + 0.75 * rauschen(p, (70, 40, 9), s + 9))[:, None], br * 0.85)
        if 'kohle' in f:  # verkohlt ab lokaler Länge f['kohle']
            a, b = f['kohle']; q = stufe(p[:, 2], a, b); c = misch(c, F['kohle'][None] * (0.7 + 0.8 * g)[:, None], q)
        c = boden(c)
    elif st == 'stein':
        w = (ton * 5.3) % 1; c = misch(F['stein'][None], (F['stein2'] if w < 0.5 else F['stein3'])[None], np.array([abs(w - 0.5) * 2 * 0.9]))
        c = np.tile(c, (len(P), 1)) * (0.86 + 0.26 * ton) * (0.74 + 0.5 * rauschen(P, (11, 11, 11), 3) + 0.10 * rauschen(P, (31, 31, 31), 4))[:, None]
        c = c * (1 + 0.20 * stufe(N[:, 2], 0.4, 0.95))[:, None]
        if f.get('moertel'): c = np.tile(F['moertel'], (len(P), 1)) * (0.8 + 0.4 * rauschen(P, (9, 9, 9), 8))[:, None]
        m = stufe(rauschen(P, (3.1, 3.1, 3.1), 11) * 0.65 + rauschen(P, (9, 9, 9), 12) * 0.35 + 0.16 * stufe(N[:, 2], 0.2, 0.9) + 0.18 * (1 - stufe(P[:, 2], 0.0, 0.22)), 0.60, 0.80)
        c = misch(c, F['moos'][None] * (0.7 + 0.6 * rauschen(P, (23, 23, 23), 13))[:, None], m * f.get('moos', 0.6)); c = boden(c, 0.12, 0.45)
        if 'russ' in f: c = misch(c, F['kohle'][None], f['russ'](P, N))
    elif st == 'eisen':
        r = rauschen(P, (13, 13, 13), 21) * 0.6 + rauschen(P, (37, 37, 37), 22) * 0.4
        c = misch(F['eisen'][None] * (0.8 + 0.5 * r)[:, None], F['rost'][None] * (0.65 + 0.6 * r)[:, None], stufe(r + 0.25 * (ton - 0.5), 0.42, 0.72) * f.get('rost', 0.75))
    elif st == 'seil': c = F['seil'][None] * (0.6 + 0.6 * rauschen(p, (40, 40, 40), s))[:, None]
    elif st == 'sack': c = F['sack'][None] * (0.65 + 0.5 * rauschen(P, (12, 12, 12), s))[:, None] * (0.85 + 0.3 * ton)
    elif st == 'glut': c = np.tile(np.array([0.35, 0.05, 0.01]), (len(P), 1)) * (0.4 + 1.2 * rauschen(P, (19, 19, 19), s))[:, None]
    else: c = np.tile(F['tuch'], (len(P), 1))
    if 'fn' in f: c = f['fn'](c, P, N, C, p, n)
    return c

def stoffname(k, richtungen):
    """Holz trägt die Faserrichtung im Materialnamen (GLB-Achsen in Hundertsteln, z. B. holz_100_0_0), stoff.js legt danach die feine
    Maserung. Ähnliche Richtungen werden zusammengelegt. Ohne Richtung (Radfelgen) heißt der Stoff nur holz."""
    if k['stoff'] != 'holz' or k.get('faser', 1) is None: return k['stoff']
    a = NACH_SCULTA.T @ (k['R'] @ np.asarray(k['faser'], float) if 'faser' in k else k['R'][:, 2]); a = a / np.linalg.norm(a) * (1 if a[np.abs(a).argmax()] > 0 else -1)
    for b in richtungen:
        if a @ b > 0.988: return 'holz_%d_%d_%d' % tuple(np.round(b * 100))
    richtungen.append(a); return 'holz_%d_%d_%d' % tuple(np.round(a * 100))

# ---------------------------------------------------------------- Zusammenbau
def baue(bau, naht=None, weit=0.45, tiefe=0.75, boden=True, schreibe_nach=None):
    pfad = os.path.join(HIER, bau.datei); text = ''.join('# ' + l + '\n' for l in bau.kopf.strip().split('\n')) + '# Erzeugt von bau.py. Je Körper eine Zeile, Gruppe = Teilname; Punktfarben setzt werkzeug.py nach dem Rechnen.\n'
    letzt = None
    for k in bau.koerper:
        if k['teil'] != letzt: letzt = k['teil']; text += f'\n# ---------- {letzt} ----------\n'
        me, ra, le = STOFFE[k['stoff']]
        text += f'{k["name"]} = {k["form"]} | mat("{k["stoff"]}", color=(0.5,0.5,0.5), metallic={me}, roughness={ra}' + (f', emissive={le}' if le else '') + f') | smooth({k["glatt"]}) | group("{k["teil"]}")\n'
    open(pfad + '.sculta', 'w').write(text)
    roh = os.environ.get('ROH', '/tmp') + f'/{bau.datei}_roh.glb'
    r = subprocess.run([SCULTA, 'eval', '--strict', '--scene', '--out', roh, pfad + '.sculta'], capture_output=True, text=True)
    fehler = [l for l in (r.stdout + r.stderr).split('\n') if l.startswith(('ERR', 'WARN'))]
    if r.returncode or fehler: print('\n'.join(fehler)[:3000]); 
    if r.returncode: sys.exit(f'{bau.datei}: Sculta-Fehler {r.returncode}')
    teile, j = lies(roh); je = {}
    for k in bau.koerper:
        for pos, nor, idx, _ in teile[k['name']]:
            pos, nor = pos @ NACH_SCULTA.T, nor @ NACH_SCULTA.T
            if k.get('deckel'):      # Mauerenden bei x = ±1 bleiben offen: dort schließt die nächste Mauer, der Pfeiler oder Fels an
                idx = idx[~((np.abs(np.abs(pos[idx][:, :, 0]) - 1) < 1e-4).all(1) & (np.abs(nor[idx][:, :, 0]) >= 0.8).all(1))]
            if 'weg' in k: idx = idx[~k['weg'](pos[idx].mean(1))]                # nie sichtbare Flächen
            je.setdefault(k['teil'], []).append((k, pos[idx], nor[idx]))
    aus, bericht, richtungen = {}, [], [np.array(a, float) for a in ((1, 0, 0), (0, 1, 0), (0, 0, 1))]
    for teil, l in je.items():
        tri = np.concatenate([p for _, p, _ in l]); umf = [tri]
        for dx in bau.umfeld.get(teil, []): umf.append(tri + np.array(dx))
        umf = np.concatenate(umf); P = tri.reshape(-1, 3); N = np.concatenate([n for _, _, n in l]).reshape(-1, 3)
        q, inv = np.unique(np.round(np.concatenate([P, N], 1), 4), axis=0, return_inverse=True); inv = inv.ravel()
        ao = verdeckung(q[:, :3], q[:, 3:] / np.linalg.norm(q[:, 3:], axis=1, keepdims=True), umf, boden, weit)[inv]
        o, prim = 0, {}
        for k, p, n in l:
            m = len(p) * 3; pp, nn = p.reshape(-1, 3), n.reshape(-1, 3); c = faerbe(k, pp, nn, np.repeat(p.mean(1), 3, 0))
            if k['stoff'] != 'glut': c = c * (1 - tiefe * (1 - ao[o:o + m]) ** 1.15)[:, None]
            o += m; prim.setdefault(stoffname(k, richtungen), []).append((pp, nn, np.clip(c, 0, 1)))
        aus[teil] = {s: tuple(np.concatenate([x[i] for x in v]) for i in range(3)) for s, v in prim.items()}
        lo, hi = P.min(0), P.max(0); bericht.append((teil, len(tri), lo, hi))
    if naht: naht(aus)
    n = schreibe(schreibe_nach or pfad + '.glb', aus, bau)
    print(f'{bau.datei}.glb  {n / 1024:.0f} KB')
    for t, d, lo, hi in bericht: print(f'  {t:16s} {d:5d} Dreiecke  x {lo[0]:.3f}..{hi[0]:.3f}  y {lo[1]:.3f}..{hi[1]:.3f}  z {lo[2]:.3f}..{hi[2]:.3f}')
    return aus, bericht

def schreibe(fn, aus, bau):
    bin_, views, accs, mats, meshes, nodes = bytearray(), [], [], [], [], []
    def add(a, ziel, ct, typ, norm=False):
        while len(bin_) % 4: bin_.append(0)
        views.append(dict(buffer=0, byteOffset=len(bin_), byteLength=a.nbytes, target=ziel)); bin_.extend(a.tobytes())
        accs.append(dict(bufferView=len(views) - 1, componentType=ct, count=len(a), type=typ)); 
        if norm: accs[-1]['normalized'] = True
        return len(accs) - 1
    basis = {}
    for st in {s for t in aus.values() for s in t}: basis[st] = np.maximum(np.max([t[st][2].max(0) for t in aus.values() if st in t], 0), 0.02)
    mi = {}
    for st, b in sorted(basis.items()):
        me, ra, le = STOFFE[st.split('_')[0]]; mi[st] = len(mats); mats.append(dict(name=st, pbrMetallicRoughness=dict(baseColorFactor=[*(round(float(v), 5) for v in b), 1], metallicFactor=me, roughnessFactor=ra)))
        if le: mats[-1]['emissiveFactor'] = list(le)
    for teil, pr in aus.items():
        prims = []
        for st, (P, N, C) in sorted(pr.items()):
            c = np.clip(np.round(C / basis[st] * 255), 0, 255).astype(np.uint8); P = P @ NACH_SCULTA; N = N @ NACH_SCULTA
            key = np.concatenate([np.round(P * 1e5), np.round(N * 200), np.round(c / 3)], 1).astype(np.int64)
            _, erst, inv = np.unique(key, axis=0, return_index=True, return_inverse=True); inv = inv.ravel()
            v4 = np.concatenate([c[erst], np.full((len(erst), 1), 255, np.uint8)], 1); p32 = P[erst].astype(np.float32)
            a = dict(POSITION=add(p32, 34962, 5126, 'VEC3')); accs[-1].update(min=[float(x) for x in p32.min(0)], max=[float(x) for x in p32.max(0)])
            a['NORMAL'] = add(N[erst].astype(np.float32), 34962, 5126, 'VEC3'); a['COLOR_0'] = add(np.ascontiguousarray(v4), 34962, 5121, 'VEC4', True)
            ix = inv.astype(np.uint16 if len(erst) < 65535 else np.uint32); prims.append(dict(attributes=a, indices=add(ix, 34963, 5123 if ix.dtype == np.uint16 else 5125, 'SCALAR'), material=mi[st], mode=4))
        meshes.append(dict(name=teil, primitives=prims)); nodes.append(dict(name=teil, mesh=len(meshes) - 1))
    while len(bin_) % 4: bin_.append(0)
    j = dict(asset=dict(version='2.0', generator='Sculta + turm/modelle/bauten/bau.py'), scene=0, scenes=[dict(nodes=list(range(len(nodes))))], nodes=nodes, meshes=meshes, materials=mats, accessors=accs, bufferViews=views, buffers=[dict(byteLength=len(bin_))])
    js = json.dumps(j, separators=(',', ':')).encode(); js += b' ' * (-len(js) % 4)
    d = struct.pack('<III', 0x46546C67, 2, 12 + 8 + len(js) + 8 + len(bin_)) + struct.pack('<II', len(js), 0x4E4F534A) + js + struct.pack('<II', len(bin_), 0x004E4942) + bytes(bin_)
    open(fn + '.neu', 'wb').write(d); os.replace(fn + '.neu', fn); return len(d)
