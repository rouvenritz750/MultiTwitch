#!/usr/bin/env python3
"""Grenzwacht – Schützenstand, Wehrmauer, Tor und Lagerdeko. Aufruf: python3 bau.py [stand] [mauer] [tor] [deko]
Einheit: 1 = 2 m. Ursprung unten in der Mitte, Schauseite −Y (im Spiel +Z, zur Kamera)."""
import sys, zlib
import numpy as np
from math import sin, cos, pi, radians
from werkzeug import Bau, achsen, baue, block, einzug, loft, F, misch, stufe, rauschen, lin, z

# ================================================================ Schützenstand
def stand():
    b = Bau('stand', 'Grenzwacht – Schützenstand (Agent BAUTEN)\nStandfläche 1,7 × 1,7, Oberkante z = 1,5, Randleiste bis 1,57, Beine bis z = −0,4, Leiter auf der Schauseite −Y.', 11)
    b.teil = 'stand'; n = 8; w = 1.7 / n
    for i in range(n):          # Dielen, laufen von vorn nach hinten
        x = -0.85 + (i + 0.5) * w; o = 1.5 - 0.025 - b.zuf(0, 0.004)
        b.balken('diele', (x, -0.85 + b.zuf(0, 0.012), o), (x + b.zuf(-0.003, 0.003), 0.85 - b.zuf(0, 0.012), o), w - b.zuf(0.009, 0.016), 0.05, fase=0.007, streifen=3, krumm=0.0015, ende=0.005, hinten=False, lagen=[0, .33, .67, 1], farbe=dict(ton='holz', grau=0.42))
        for y in (-0.70, 0.70):
            for dx in (-0.055, 0.055): b.nagel((x + dx + b.zuf(-.008, .008), y + b.zuf(-.012, .012), 1.499), 0.011, (0, 0, 1), h=0.005)
    for y in (-0.70, 0, 0.70):  # Querträger
        b.balken('traeger', (-0.875 - b.zuf(0, .02), y, 1.385), (0.875 + b.zuf(0, .02), y, 1.385), 0.10, 0.13, ringe=2, krumm=0.003, farbe=dict(ton='holz_dunkel', grau=0.2))
    for s in (-1, 1):           # Längsholme auf den Beinen
        b.balken('holm', (s * 0.735, -0.87, 1.265), (s * 0.735, 0.87, 1.265), 0.12, 0.12, ringe=2, farbe=dict(ton='holz_dunkel', grau=0.2))
    fuss = 0.80; kopf = 0.735
    def bein(sx, sy, h): a = (1.21 - h) / 1.61; return np.array([sx * (kopf + (fuss - kopf) * a), sy * (0.70 + (0.79 - 0.70) * a), h])
    for sx in (-1, 1):
        for sy in (-1, 1):
            b.balken('bein', bein(sx, sy, -0.4), bein(sx, sy, 1.21), 0.155, 0.155, oben=(0, -1, 0), fase=0.028, ringe=4, krumm=0.007, ende=0, verj=0.93, farbe=dict(ton='holz_dunkel', grau=0.3))
            for h in (1.13,):               # Eisenbänder
                m = bein(sx, sy, h); R = achsen(bein(sx, sy, 1) - bein(sx, sy, 0), (0, -1, 0)); g = 0.166 if h > 1 else 0.171
                b.dazu('band', loft([(-0.02, block(g, g, 0.03)), (0.02, block(g, g, 0.03))]), 'eisen', R, m)
    def strebe(A, B, oben, ueber=0.055):
        A, B = np.array(A, float), np.array(B, float); e = (B - A) / np.linalg.norm(B - A) * ueber; oben = np.array(oben, float)
        b.balken('strebe', A - e, B + e, 0.088, 0.05, oben=oben, ringe=3, krumm=0.003, ende=0, farbe=dict(ton='holz', grau=0.3))
        for M in (A, B): b.nagel(M + oben * 0.024, 0.015, oben, h=0.012)
    for s in (-1, 1):           # Kreuzstreben an den Seiten und hinten, Kopfbänder vorn
        strebe(bein(s, -1, 0.42) + [s * 0.098, 0, 0], bein(s, 1, 1.02) + [s * 0.098, 0, 0], (s, 0, 0)); strebe(bein(s, 1, 0.42) + [s * 0.048, 0, 0], bein(s, -1, 1.02) + [s * 0.048, 0, 0], (s, 0, 0))
        strebe(bein(s, 1, 0.42) + [0, 0.073 + 0.025 * s, 0], bein(-s, 1, 1.02) + [0, 0.073 + 0.025 * s, 0], (0, 1, 0))
        strebe(bein(s, -1, 0.84) + [0, -0.03, 0], np.array([s * 0.40, -0.735, 1.27]), (0, -1, 0), 0.05)
    b.balken('riegel', bein(-1, 1, 0.33) + [-0.1, 0.02, 0], bein(1, 1, 0.33) + [0.1, 0.02, 0], 0.09, 0.07, ringe=3, ende=0, farbe=dict(ton='holz_dunkel', grau=0.3))
    # flache Randleiste, vorn offen für die Leiter
    def leiste(A, B): b.balken('leiste', A, B, 0.075, 0.066, ringe=2, krumm=0.002, fase=0.01, farbe=dict(ton='holz_dunkel', grau=0.35, abrieb=1.1))
    y = 0.8125; leiste((-0.85, y, 1.535), (0.85, y, 1.535)); leiste((-0.85, -y, 1.535), (-0.235, -y, 1.535)); leiste((0.235, -y, 1.535), (0.85, -y, 1.535))
    for s in (-1, 1): leiste((s * y, -y + 0.04, 1.534), (s * y, y - 0.04, 1.534))
    # Leiter
    def holm(s, h): a = (1.55 - h) / 1.95; return np.array([s * (0.165 + 0.035 * a), -0.905 - 0.42 * a, h])
    for s in (-1, 1): b.balken('leiterholm', holm(s, -0.4), holm(s, 1.55), 0.048, 0.062, oben=(0, -1, 0), ringe=3, ende=0, krumm=0.004, farbe=dict(ton='holz', grau=0.2))
    for i in range(10):
        h = -0.12 + i * 0.172; c = [(0.021 * cos(k * pi / 3), 0.021 * sin(k * pi / 3)) for k in range(6)]; A, B = holm(-1, h) - [0.035, 0, 0], holm(1, h + b.zuf(-.006, .006)) + [0.035, 0, 0]; L = np.linalg.norm(B - A)
        b.dazu('sprosse', loft([(0, c), (L, c)]), 'holz', achsen(B - A), A, farbe=dict(ton='holz', grau=0.1, abrieb=0), glatt=70)
    return b, {}

# ================================================================ Wehrmauer
VORN, HINTEN, GANG = -0.30, 0.26, 0.49        # Innenseite (Kamera), Außenseite, Höhe des Wehrgangs
def klipp(ring, x, s):
    """Umriss an der Senkrechten x abschneiden, behalten wird die Seite s"""
    aus = []
    for i in range(len(ring)):
        p, q = ring[i], ring[(i + 1) % len(ring)]; a, c = (p[0] - x) * s, (q[0] - x) * s
        if a >= 0: aus.append(p)
        if a * c < 0: aus.append(p + (q - p) * a / (a - c))
    return np.array(aus)

def mauer():
    b = Bau('mauer', 'Grenzwacht – Wehrmauer (Agent BAUTEN): Bruchstein mit Wehrgang aus Bohlen und Zinnen nach außen (+Y).\nmauer_1/mauer_2 je 2,0 breit, Enden bei x = ±1 deckungsgleich; mauer_pfosten 0,30 breit (Torpfeiler, darf 1,35 hoch sein).', 21)
    VOR, HIN = np.array([[1, 0, 0], [0, 0, -1], [0, 1, 0]], float), np.array([[-1, 0, 0], [0, 0, 1], [0, 1, 0]], float)     # Spalten: lokal x, y, z
    def flach(x0, x1, z0, z1, fuge, k, wackel, key, ecke=None):
        r = np.random.default_rng(zlib.crc32(key.encode())); e = min(r.uniform(0.018, 0.034), (z1 - z0) * 0.25)
        um = block(x1 - x0 - fuge, z1 - z0 - fuge, e); d = r.uniform(-wackel, wackel, um.shape); um = um + d
        return um + [(x0 + x1) / 2, (z0 + z1) / 2]
    def stein(kurz, x0, x1, z0, z1, ringe, seite, key, y, wackel=0.012, fuge=0.014, **k):
        """Stein in der Wandebene; liegt er über x = ±1, entstehen zwei deckungsgleiche Hälften"""
        um = flach(x0, x1, z0, z1, fuge, 8, wackel, key); R = VOR if seite < 0 else HIN; hinten = min(h for h, _ in ringe)
        for x in ((0, -2) if x1 > 1 else (0,)):
            pr = []
            for h, e in ringe:
                q = einzug(um, e) + [x, 0]
                if x1 > 1: q = klipp(q, 1 if x == 0 else -1, -1 if x == 0 else 1)
                if seite > 0: q = (q * [-1, 1])[::-1]
                pr.append((h, q))
            b.fest(key); Rk = R
            if x1 <= 1 and k.get('innen', True):          # jeder Stein liegt etwas anders in der Wand, Randsteine genau eben
                a, c = b.rng.normal(0, 0.03, 2); Rk = R @ np.array([[1, 0, c], [0, 1, a], [-c, -a, 1.0]]); Rk = np.linalg.qr(Rk)[0]; Rk = Rk * np.sign((Rk * R).sum(0))
                m0 = R @ np.array([(x0 + x1) / 2 * (1 if seite < 0 else -1), (z0 + z1) / 2, 0]) + [0, y, 0]; ty = m0 - Rk @ np.array([(x0 + x1) / 2 * (1 if seite < 0 else -1), (z0 + z1) / 2, 0])
            else: ty = np.array([0, y, 0.0])
            mm = dict(weg=lambda C, y=y, s=seite, h=hinten: np.abs(C[:, 1] - (y + s * h)) < 0.012) if k.get('innen', True) else {}
            b.dazu(kurz, loft(pr), 'stein', Rk, ty, glatt=52, deckel=x1 > 1, **mm)
    lagen_vorn = {1: [(-0.3, .165, [-.80, -.42, .02, .44, .86]), (.165, .325, [-.88, -.56, -.20, .22, .52, .80]), (.325, .445, [-.74, -.30, .06, .50, .90])],
                  2: [(-0.3, .165, [-.80, -.30, .10, .56, .86]), (.165, .325, [-.88, -.50, -.06, .24, .80]), (.325, .445, [-.74, -.46, -.02, .30, .62, .90])]}
    lagen_hint = {1: [(-0.3, .24, [-.70, -.1, .42, .84]), (.24, .49, [-.86, -.40, .18, .74])], 2: [(-0.3, .24, [-.70, -.22, .30, .84]), (.24, .49, [-.86, -.24, .30, .74])]}
    for nr in (1, 2):
        T = b.teil = f'mauer_{nr}'
        # Kern aus Mörtel und kleinem Bruch
        kern = [(VORN + 0.004, -0.3), (HINTEN - 0.004, -0.3), (HINTEN - 0.004, 0.56), (0.05, 0.56), (0.05, GANG - 0.05), (VORN + 0.004, GANG - 0.05)]
        b.fest('kern').dazu('kern', loft([(0, kern), (1, kern), (2, kern)]), 'stein', achsen((1, 0, 0)), (-1, 0, 0), farbe=dict(moertel=1, moos=0.3), glatt=20, deckel=True, weg=lambda C: C[:, 2] < -0.299)
        for seite, lagen, y in ((-1, lagen_vorn[nr], VORN), (1, lagen_hint[nr], HINTEN)):
            for l, (z0, z1, fu) in enumerate(lagen):
                rand = fu[-1], fu[0] + 2; stellen = [(a, c, f'{T}{seite}{l}{i}') for i, (a, c) in enumerate(zip(fu, fu[1:]))] + [(*rand, f'rand{seite}{l}')]
                for x0, x1, key in stellen:
                    r = np.random.default_rng(zlib.crc32((key + 'v').encode())); v = r.uniform(0.0, 0.020)
                    stein('stein', x0, x1, z0, z1, [(-0.05, 0.003), (v, 0), (v + 0.014, 0.013)] if seite < 0 else [(-0.05, 0), (v + 0.012, 0.012)], seite, key, y, wackel=0.011 if z1 - z0 > 0.13 else 0.007)
        # Brüstung: durchgehende Steine, von beiden Seiten sichtbar
        d = HINTEN - 0.04
        def durch(x0, x1, z0, z1, key, wackel=0.007):
            r = np.random.default_rng(zlib.crc32((key + 'v').encode())); a, c = r.uniform(-0.006, 0.012, 2)
            stein('bruestung', x0, x1, z0, z1, [(-a, 0.006), (d - 0.013 + c, 0), (d + c, 0.013)], -1, key, HINTEN, wackel=wackel, fuge=0.010, innen=False)
        u = 0.03 if nr == 1 else -0.03
        durch(-0.25, 0.25, 0.475, 0.665, T + 'sohle'); durch(0.77, 1.23, 0.475, 0.665, 'randsohle')
        for s in (-1, 1):
            x0, x1 = (-0.77, -0.25) if s < 0 else (0.25, 0.77); m = (x0 + x1) / 2 + s * u
            durch(x0, x1, 0.475, 0.675, f'{T}unten{s}')
            if (s > 0) == (nr == 1): durch(x0 + 0.005, m, 0.675, 0.865, f'{T}o1{s}'); durch(m, x1 - 0.005, 0.675, 0.865, f'{T}o2{s}')
            else: durch(x0 + 0.008, x1 - 0.008, 0.675, 0.865, f'{T}o{s}')
            # Abdeckplatte mit flachem Grat
            b.fest(f'{T}platte{s}'); q = np.array([(0.012, 0), (d + 0.03, 0), (d + 0.045, 0.02), (d + 0.04, 0.045), (d * 0.5 + 0.02, 0.083), (-0.02, 0.045), (-0.025, 0.02), (-0.01, 0)]) - [0.01, 0]
            L = x1 - x0 + 0.05; j = lambda a: q + b.rng.uniform(-a, a, q.shape) * [1, 0.6]; mi = q.mean(0); s1, s2 = j(.005), j(.005)
            b.dazu('platte', loft([(0, mi + (s1 - mi) * 0.92), (0.016, s1), (L - 0.016, s2), (L, mi + (s2 - mi) * 0.92)]), 'stein', achsen((1, 0, 0)), (x0 - 0.025, 0.04, 0.862), glatt=48)
        # Wehrgang: drei Bohlen, Querschnitt an den Enden gleich, damit die nächste Mauer fugenlos anschließt
        for i in range(3):
            w = 0.122; y = VORN - 0.035 + (i + 0.5) * w; hd = 0.021; f = 0.006; hb = w / 2 - 0.004
            q = np.array([(-hb, -hd), (hb, -hd), (hb, hd - f), (hb - f, hd), (0.012, hd), (-hb + f, hd), (-hb, hd - f)]); pr = []
            for a in (0, 0.66, 1.33, 2.0): r = b.fest(f'{T}bohle{i}{a}').rng; pr.append((a, q + (r.uniform(-0.0018, 0.0018, q.shape) if 0 < a < 2 else 0)))
            b.fest(f'bohle{i}').dazu('bohle', loft(pr), 'holz', achsen((1, 0, 0)), (-1, y, GANG - hd), masse=(w, 0.042), farbe=dict(ton='holz', grau=0.45), glatt=60, deckel=True)
    # Torpfeiler
    b.teil = 'mauer_pfosten'; h = [-0.3, 0.17, 0.42, 0.65, 0.88, 1.10]
    for i in range(5):          # abwechselnd ein durchgehender Quader und zwei geteilte
        b.fest(f'pfeiler{i}'); H = h[i + 1] - h[i] - 0.007; g = b.zuf(-.06, .06)
        for y0, y1 in [(-.355, .315)] if i % 2 == 0 else [(-.348, g - .004), (g + .004, .308)]:
            um = np.clip(block(0.292, y1 - y0, 0.022, b.rng, 0.007), [-0.149, -9], [0.149, 9])
            b.dazu('quader', loft([(0, einzug(um, .012)), (.012, um), (H - .012, um), (H, einzug(um, .012))]), 'stein', None, (0, (y0 + y1) / 2, h[i]), glatt=50)
    b.dazu('fuge', loft([(0, block(0.28, 0.64, 0.02)), (1.39, block(0.28, 0.64, 0.02))]), 'stein', None, (0, -0.02, -0.295), farbe=dict(moertel=1), weg=lambda C: (C[:, 2] < -.294) | (C[:, 2] > 1.09))
    um = block(0.36, 0.75, 0.025, b.fest('haube').rng, 0.004); mi = lambda q: um * q
    b.dazu('haube', loft([(0, einzug(um, .012)), (.012, um), (.062, um), (.074, einzug(um, .014)), (.235, mi([.24, .60])), (.25, mi([.12, .52]))]), 'stein', None, (0, -0.02, 1.10), glatt=42)
    b.umfeld = {'mauer_1': [(2, 0, 0), (-2, 0, 0)], 'mauer_2': [(2, 0, 0), (-2, 0, 0)]}
    def naht(aus):
        """Normalen und Farben an x = ±1 über beide Mauern und beide Enden angleichen"""
        topf = {}
        for t in ('mauer_1', 'mauer_2'):
            for st, (P, N, C) in aus[t].items():
                for i in np.nonzero((np.abs(np.abs(P[:, 0]) - 1) < 1e-4) & (np.abs(N[:, 0]) < 0.8))[0]: topf.setdefault((st, round(P[i, 1], 3), round(P[i, 2], 3)), []).append((N, C, i))
        einsam = 0
        for l in topf.values():
            while l:
                n0 = l[0][0][l[0][2]].copy(); g = [e for e in l if e[0][e[2]] @ n0 > 0.55]; l[:] = [e for e in l if e[0][e[2]] @ n0 <= 0.55]
                n = sum(e[0][e[2]] for e in g); n /= np.linalg.norm(n); c = sum(e[1][e[2]] for e in g) / len(g); einsam += len(g) < 4
                for N, C, i in g: N[i] = n; C[i] = c
        for t in ('mauer_1', 'mauer_2'):        # 3 mm Überlappung je Ende: keine Lücken aus Rundungsfehlern beim Zeichnen
            for P, N, C in aus[t].values(): P[np.abs(np.abs(P[:, 0]) - 1) < 1e-4, 0] *= 1.0015
        print(f'  Naht: {len(topf)} Randpunkte angeglichen, {einsam} ohne Gegenstück')
    return b, dict(naht=naht)

# ================================================================ Tor
BR = 0.206; TIEF = -0.05
def tor_h(i): x = abs(i - 4.5) / 4.5; return 0.95 - 0.075 * x ** 2 - (0 if i in (4, 5) else [0.004, .011, 0, .008, 0, 0, .006, 0, .012, .003][i])
def zacken(b, mitte, hub, n):
    b.fall, b.neig = int(b.zuf(0, 2)), b.zuf(-1.1, 1.1)
    """Bruchkante: schräg verlaufend, ungleiche Splitter, einzelne lange Späne"""
    q = [mitte + hub * ((1 if (j + b.fall) % 2 else -0.75) * b.zuf(0.15, 1.0) ** 1.3 + b.neig * (j / n - 0.5)) for j in range(n + 1)]; k = int(b.zuf(0, n + 0.99)); q[k] += hub * b.zuf(0.3, 0.8) * (1 if q[k] > mitte else -0.5)
    return np.array(q)

def torbrett(b, i, von=None, bis=None, n=5):
    """Brett i; von/bis = Bruchkante (Höhen über dem Boden, n+1 Werte) oder None"""
    b.fest(f'torbrett{i}'); x = -1.03 + (i + 0.5) * BR; h = tor_h(i); br = BR - (0.0 if i in (0, 9) else 0.004)
    A, B = (x, 0, TIEF), (x, 0, h); d = 0.05 + 0.004 * (i % 3); f = dict(ton='holz', grau=0.18)
    if von is None and bis is None: b.balken('brett', A, B, br, d, oben=(0, -1, 0), fase=0.008, streifen=3, krumm=0.0015, ende=0.007, hinten=False, lagen=[0, .3, .65, 1], farbe=f)
    else: b.splitter('brett', A, B, br, d, oben=(0, -1, 0), unten=None if von is None else von - TIEF, spitze=None if bis is None else bis - TIEF, n=n, mitten=(0.1, 0.45) if von is not None else (0.5, 0.92), farbe=f)

def leiste(b, key, A, B, b1=0.105, d=0.05, links=None, rechts=None, oben=(0, -1, 0), ton='holz_dunkel', n=3, ringe=3):
    b.fest(key); f = dict(ton=ton, grau=0.15)
    if links is None and rechts is None: b.balken('leiste', A, B, b1, d, oben=oben, fase=0.01, ringe=ringe, krumm=0.002, farbe=f)
    else: b.splitter('leiste', A, B, b1, d, oben=oben, unten=links, spitze=rechts, n=n, mitten=(0.12,) if links is not None and rechts is None else (0.88,) if links is None else (0.3, 0.7), farbe=f)

def eisenband(b, x0, x1, h, y, br=0.034, d=0.010, naegel=4, R=None, richtung=-1, innen=True):
    M = np.array([(x0 + x1) / 2, y, h]); R = np.eye(3) if R is None else R; L = x1 - x0
    um = np.array([(-L / 2, -br / 2), (L / 2, -br / 2), (L / 2, br / 2), (-L / 2, br / 2)]); Q = np.array([[1, 0, 0], [0, 0, -1], [0, 1, 0]], float) if richtung < 0 else np.array([[-1, 0, 0], [0, 0, 1], [0, 1, 0]], float)
    b.fest(f'band{h}{x0:.1f}{richtung}').dazu('band', loft([(0, um), (d, einzug(um, 0.003))]), 'eisen', R @ Q, M, glatt=30)
    for i in range(naegel): b.nagel(M + R @ np.array([-L / 2 + L * (i + 0.5) / naegel, richtung * d, 0]), 0.013, R @ np.array([0, richtung, 0.0]), h=0.009)

def buegel(b, x, h, y=-0.10):
    """Eiserner Haken, in dem der Riegel liegt (offen nach oben)"""
    q = [(0.028, -0.062), (-0.096, -0.062), (-0.096, 0.03), (-0.082, 0.045), (-0.080, -0.047), (0.014, -0.047), (0.014, 0.075), (0.028, 0.075)]     # (y, z)
    b.dazu('buegel', f'extrude2d([{",".join(f"({z(a)},{z(c)})" for a, c in q[::-1])}], 0, 0.036)', 'eisen', achsen((1, 0, 0)), (x - 0.018, y, h), glatt=30)

RIEGEL = 0.47
def tor():
    b = Bau('tor', 'Grenzwacht – zweiflügliges Tor (Agent BAUTEN): 2,06 breit, 0,95 hoch, Riegel und Leisten innen (−Y), Eisenbänder und Nägel außen (+Y).\ntor_heil und tor_beschaedigt haben gleiche Außenmaße; truemmer_1..6 liegen an ihrer Stelle im heilen Tor.', 31)
    def aussen(nr_l=True, nr_r=True, x=((-1.0, -0.06), (0.06, 1.0))):
        for (x0, x1), an in zip(x, (nr_l, nr_r)):
            if an:
                for h in (0.19, 0.71): eisenband(b, x0, x1, h, 0.027, naegel=5, richtung=1)
    # ---- heil
    b.teil = 'tor_heil'
    for i in range(10): torbrett(b, i)
    for s in (-1, 1):
        for h in (0.19, 0.71):
            A, B = (-1.012, -0.052, h), (-0.022, -0.052, h)
            if s > 0: A, B = (0.022, -0.052, h), (1.012, -0.052, h)
            leiste(b, f'leiste{s}{h}', A, B); eisenband(b, A[0] + 0.02 if s < 0 else B[0] - 0.62, A[0] + 0.62 if s < 0 else B[0] - 0.02, h, -0.077, naegel=4)
        leiste(b, f'strebe{s}', (s * 0.97, -0.049, 0.255), (s * 0.10, -0.049, 0.65), 0.085, 0.042)
        for x in (0.62, 0.22): buegel(b, s * x, RIEGEL)
    leiste(b, 'riegel', (-0.78, -0.132, RIEGEL), (0.78, -0.132, RIEGEL), 0.088, 0.075, ton='holz')
    aussen()
    # ---- beschädigt: Bretter gebrochen, Riegel gerissen und durchgebogen, ein Band hängt
    b.teil = 'tor_beschaedigt'
    br = {2: [(None, zacken(b.fest('b2'), 0.60, .07, 7))], 3: [(None, zacken(b.fest('b3'), 0.33, .06, 7)), (zacken(b.fest('b3o'), 0.60, .06, 7), None)],
          7: [(None, zacken(b.fest('b7'), 0.53, .08, 7))], 6: [(None, zacken(b.fest('b6'), 0.80, .05, 7))]}
    for i in range(10):
        for v, c in br.get(i, [(None, None)]): torbrett(b, i, v, c, n=7)
    q = b.fest('l1'); leiste(b, 'leiste-10.71', (-1.012, -0.052, .71), (-0.022, -0.052, .71), rechts=zacken(q, 0.40, .05, 3)); leiste(b, 'leiste-10.71', (-1.012, -0.052, .755), (-0.022, -0.056, .69), links=zacken(q, 0.70, .05, 3))
    leiste(b, 'leiste-10.19', (-1.012, -0.052, .19), (-0.022, -0.052, .19)); leiste(b, 'leiste10.19', (0.022, -0.052, .19), (1.012, -0.052, .19)); leiste(b, 'leiste10.71', (0.022, -0.052, .71), (1.012, -0.052, .71), links=zacken(q, 0.13, .05, 3))
    leiste(b, 'strebe-1', (-0.97, -0.049, .255), (-0.10, -0.049, .65), .085, .042, rechts=zacken(q, 0.42, .05, 3)); leiste(b, 'strebe1', (0.97, -0.049, .255), (0.10, -0.049, .65), .085, .042)
    for s, h in ((-1, .19), (1, .19), (1, .71)): eisenband(b, -0.992 if s < 0 else 0.392, -0.392 if s < 0 else 0.992, h, -0.077, naegel=4)
    w = radians(-17); eisenband(b, -0.995, -0.40, 0.625, -0.080, naegel=3, R=np.array([[cos(w), 0, -sin(w)], [0, 1, 0], [sin(w), 0, cos(w)]]))
    for x in (-0.62, 0.22, 0.62): buegel(b, x, RIEGEL)
    leiste(b, 'riegel', (-0.78, -0.132, RIEGEL + .004), (0.78, -0.132, RIEGEL - .11), .088, .075, ton='holz', rechts=zacken(q, 0.80, .07, 4), n=4); leiste(b, 'riegel', (-0.78, -0.132, RIEGEL - .10), (0.78, -0.132, RIEGEL + .002), .088, .075, ton='holz', links=zacken(q, 0.86, .07, 4), n=4)
    aussen(x=((-1.0, -0.62), (0.06, 1.0)))
    # ---- Trümmer
    bl, br_ = [zacken(b.fest(f't{i}'), 0.50 - 0.05 * i, .055, 4) for i in range(3)], [zacken(b.fest(f't{i}'), 0.36 + 0.06 * (i - 7), .055, 4) for i in range(7, 10)]
    zl, zr = zacken(b.fest('tl'), .62, .03, 3), zacken(b.fest('tr'), .37, .03, 3); zq = zacken(b.fest('tq'), .80, .06, 4); zs = zacken(b.fest('ts'), .62, .04, 2)
    def stueck(nr, bretter, l=()):
        b.teil = f'truemmer_{nr}'
        for i, v, c in bretter: torbrett(b, i, v, c, n=4)
    stueck(1, [(i, bl[i], None) for i in range(3)]); leiste(b, 'leiste-10.71', (-1.012, -0.052, .71), (-0.022, -0.052, .71), rechts=zl); eisenband(b, -0.992, -0.42, .71, -0.077, naegel=3)
    stueck(2, [(i, None, bl[i]) for i in range(3)]); leiste(b, 'leiste-10.19', (-1.012, -0.052, .19), (-0.022, -0.052, .19), rechts=zl); eisenband(b, -0.992, -0.42, .19, -0.077, naegel=3)
    leiste(b, 'strebe-1', (-0.97, -0.049, .255), (-0.10, -0.049, .65), .085, .042, rechts=zs, n=2); buegel(b, -0.62, RIEGEL)
    stueck(3, [(3, None, None), (4, None, None)])
    for h in (.19, .71): leiste(b, f'leiste-1{h}', (-1.012, -0.052, h), (-0.022, -0.052, h), links=zl)
    leiste(b, 'strebe-1', (-0.97, -0.049, .255), (-0.10, -0.049, .65), .085, .042, links=zs, n=2)
    leiste(b, 'riegel', (-0.78, -0.132, RIEGEL), (0.78, -0.132, RIEGEL), .088, .075, ton='holz', rechts=zq, n=4); buegel(b, -0.22, RIEGEL)
    stueck(4, [(5, None, None), (6, None, None)])
    for h in (.19, .71): leiste(b, f'leiste1{h}', (0.022, -0.052, h), (1.012, -0.052, h), rechts=zr)
    leiste(b, 'strebe1', (0.97, -0.049, .255), (0.10, -0.049, .65), .085, .042, links=zs, n=2)
    leiste(b, 'riegel', (-0.78, -0.132, RIEGEL), (0.78, -0.132, RIEGEL), .088, .075, ton='holz', links=zq, n=4); buegel(b, 0.22, RIEGEL)
    stueck(5, [(i, br_[i - 7], None) for i in (7, 8, 9)]); leiste(b, 'leiste10.71', (0.022, -0.052, .71), (1.012, -0.052, .71), links=zr); eisenband(b, 0.42, 0.992, .71, -0.077, naegel=3)
    stueck(6, [(i, None, br_[i - 7]) for i in (7, 8, 9)]); leiste(b, 'leiste10.19', (0.022, -0.052, .19), (1.012, -0.052, .19), links=zr); eisenband(b, 0.42, 0.992, .19, -0.077, naegel=3)
    leiste(b, 'strebe1', (0.97, -0.049, .255), (0.10, -0.049, .65), .085, .042, rechts=zs, n=2); buegel(b, 0.62, RIEGEL)
    return b, {}

# ================================================================ Lagerdeko
def ring_prof(r0, r1, z0, z1): return f'revolve([({z(r0)},{z(z0)}),({z(r1)},{z(z0)}),({z(r1)},{z(z1)}),({z(r0)},{z(z1)})], segs=%d, closed=true)'

def fass(b, r, H, offen, segs=14, innen=0.05):
    """Fass aus Dauben (ein Drehkörper, Daubentöne als Punktfarben) mit drei Eisenreifen"""
    bauch = lambda t: r * (1 + 0.17 * (1 - (2 * t - 1) ** 2)); ts = [0, .16, .34, .5, .66, .84, 1]
    p = [(0.0, 0.0)] + [(bauch(t) - (0.006 if t in (0, 1) else 0), t * H) for t in ts] + [(r * 0.90, H), (r * 0.90, H - innen), (0.0, H - innen)]
    def dauben(c, P, N, C, q, n):
        a = np.floor((np.arctan2(C[:, 1] - b_t[1], C[:, 0] - b_t[0]) / (2 * pi) + 1) * segs).astype(int) % segs; tief = stufe(np.hypot(P[:, 0] - b_t[0], P[:, 1] - b_t[1]), 0.0, r * 0.85)
        c = c * (0.74 + 0.5 * ((a * 0.6180339) % 1))[:, None]; innen_ = (np.abs(N[:, 2]) > 0.9) & (P[:, 2] > H * 0.4) & (np.hypot(C[:, 0] - b_t[0], C[:, 1] - b_t[1]) < r * 0.88)
        return np.where((innen_ & offen)[:, None], c * 0.25, c)
    b_t = np.array(b.t[:2]); b.dazu('dauben', 'revolve([' + ','.join(f'({z(x)},{z(y)})' for x, y in p) + f'], segs={segs})', 'holz', farbe=dict(ton='holz', grau=0.1, abrieb=0.3, fn=dauben), glatt=42)
    for t, br in ((.09, .030), (.36, .026), (.64, .026), (.91, .030)) if not offen else ((.10, .028), (.60, .024), (.90, .028)):
        r0, r1 = bauch(t - br / 2 / H), bauch(t + br / 2 / H); h = t * H
        b.dazu('reif', f'revolve([({z(r0 - .012)},{z(h - br / 2)}),({z(r0 + .006)},{z(h - br / 2)}),({z(r1 + .006)},{z(h + br / 2)}),({z(r1 - .012)},{z(h + br / 2)}),({z(r0 - .012)},{z(h - br / 2)})], segs={segs})', 'eisen', glatt=40,
               weg=lambda C, r0=min(r0, r1), x=b.t[0], y=b.t[1]: np.hypot(C[:, 0] - x, C[:, 1] - y) < r0 - 0.002)

def tuchnetz():
    """Fahne mit Turm und Stern als ein Netz: die Umrisse des Zeichens sind Kanten des Netzes"""
    from scipy.spatial import Delaunay
    turm = [(-.085, -.62), (-.075, -.57), (-.058, -.55), (-.050, -.40), (-.072, -.385), (-.072, -.325), (-.040, -.325), (-.040, -.350), (-.016, -.350), (-.016, -.325)]; turm = np.array(turm + [(-x, y) for x, y in turm[::-1]])
    tuer = np.array([(-.020, -.62), (-.020, -.56), (0, -.535), (.020, -.56), (.020, -.62)]); fen = np.array([(-.010, -.475), (-.010, -.435), (.010, -.435), (.010, -.475)])
    stern = np.array([((.062 if k % 2 == 0 else .024) * sin(k * pi / 5), -.215 + (.062 if k % 2 == 0 else .024) * cos(k * pi / 5)) for k in range(10)])
    def dicht(p, zu=True, w=.030):          # lange Kanten unterteilen, damit das Netz ihnen folgt
        p = np.array(p); q = np.roll(p, -1, 0); return np.concatenate([a + (c - a) * np.arange(n)[:, None] / n for a, c in zip(p, q) for n in [max(1, int(np.ceil(np.linalg.norm(c - a) / w)))]])
    B, H = 0.23, 0.92; rand = [(-B, -H * t) for t in np.linspace(0, 1, 10)] + [(-B * .66, -H * .945), (-B * .33, -H * .89), (0, -H * .835), (B * .33, -H * .89), (B * .66, -H * .945)] + [(B, -H * t) for t in np.linspace(1, 0, 10)] + [(B * x, 0) for x in (.66, .33, 0, -.33, -.66)]
    rand = np.array(rand); saum = np.array([(x * .90, y) for x, y in rand])
    zeichen = np.unique(np.round(np.concatenate([dicht(turm), dicht(tuer), dicht(fen), dicht(stern)]), 5), axis=0); g = [(x, y) for y in np.linspace(-.05, -.80, 11) for x in np.linspace(-.17, .17, 5)]
    g = np.array([p for p in g if np.linalg.norm(zeichen - p, axis=1).min() > .034 and np.linalg.norm(rand - p, axis=1).min() > .035])
    P = np.concatenate([rand, zeichen, g]); D = Delaunay(P).simplices
    def drin(poly, q):
        x, y = q; i = False
        for (x0, y0), (x1, y1) in zip(poly, np.roll(poly, -1, 0)):
            if (y0 > y) != (y1 > y) and x < (x1 - x0) * (y - y0) / (y1 - y0) + x0: i = not i
        return i
    D = [t for t in D if drin(rand, P[t].mean(0))]; D = np.array([t if np.cross(np.append(P[t[1]] - P[t[0]], 0), np.append(P[t[2]] - P[t[0]], 0))[2] > 0 else t[::-1] for t in D])
    return P, D, len(rand), lambda q: 'tuer' if drin(tuer, q) or drin(fen, q) else 'turm' if drin(turm, q) else 'stern' if drin(stern, q) else 'tuch'

def deko():
    b = Bau('deko', 'Grenzwacht – Lagerdeko (Agent BAUTEN): Wachfeuer, Banner mit eigenem Zeichen (Turm und Stern), Karren, Fässer.\nbanner_stange und banner_tuch haben denselben Ursprung (Fuß der Stange).', 41)
    # ---- Wachfeuer (Flammen macht das Spiel)
    b.teil = 'wachfeuer'; russ = lambda P, N: 0.8 * (1 - stufe(np.hypot(P[:, 0], P[:, 1]), 0.20, 0.31)) + 0.25 * rauschen(P, (9, 9, 9), 3)
    for i in range(9):
        a = i * 2 * pi / 9 + b.zuf(-.08, .08); r = 0.30 + b.zuf(-.015, .015); g, h = b.zuf(.15, .19), b.zuf(.085, .13); um = block(g, 0.13 + b.zuf(-.015, .02), 0.04, b.rng, 0.01)
        c, s = cos(a), sin(a); R = np.array([[-s, -c, 0], [c, -s, 0], [0, 0, 1.0]])
        b.stein('stein', um, [(-0.04, 0.004), (h * 0.62, 0), (h, 0.032)], R, (r * c, r * s, 0), glatt=60, farbe=dict(russ=russ, moos=0.3), weg=lambda C: C[:, 2] < -0.0399)
    k = 10; b.dazu('asche', f'cone(0.27, 0.05, 0.06, segs={k}, z0=0)', 'stein', None, (0, 0, -0.012), farbe=dict(fn=lambda c, P, N, C, p, n: misch(F['asche'][None] * (0.5 + 0.6 * rauschen(P, (17, 17, 17), 4))[:, None], F['kohle'][None], 0.75 * stufe(rauschen(P, (12, 12, 12), 9), .35, .6))), glatt=60, weg=lambda C: C[:, 2] < -0.0119)
    for i in range(5):          # Scheite, zur Mitte aneinandergelehnt, innen verkohlt
        a = i * pi / 2.5 + b.zuf(-.2, .2); r0 = 0.215; A = np.array([r0 * cos(a), r0 * sin(a), 0.035]); B = np.array([-0.035 * cos(a), -0.035 * sin(a), 0.25 + b.zuf(-.03, .05)]); d = np.linalg.norm(B - A)
        b.balken('scheit', A, B, 0.052 + b.zuf(0, .014), 0.048, fase=0.014, ringe=4, krumm=0.006, ende=0, lagen=[0, .3, .62, 1], farbe=dict(ton='holz', grau=0.1, kohle=(d * .18, d * .6)))
    for i in range(9):
        a, r = i * 2.4 + .4, 0.05 + 0.017 * i; b.dazu('glut', f'icosphere({z(b.zuf(.022, .034))}, subdiv=0) | scale(1, 0.8, 0.55)', 'glut', achsen((b.zuf(-1, 1), b.zuf(-1, 1), 1.0), (0, 1, 0)), (r * cos(a), r * sin(a), 0.068 - r * 0.24), glatt=20)
    # ---- Banner
    b.teil = 'banner_stange'
    c6 = lambda r: [(r * cos(k * pi / 3), r * sin(k * pi / 3)) for k in range(6)]
    b.dazu('stange', loft([(0, c6(.031)), (.7, c6(.029)), (1.4, c6(.027)), (2.09, c6(.024))]), 'holz', None, (0, 0, -0.3), farbe=dict(ton='holz_dunkel', grau=.2, abrieb=0), glatt=60)
    b.dazu('querholz', loft([(0, c6(.016)), (.56, c6(.016))]), 'holz', achsen((1, 0, 0)), (-0.28, -0.036, 1.70), farbe=dict(ton='holz_dunkel', abrieb=0), glatt=60)
    b.dazu('spitze', loft([(0, c6(.026)), (.05, c6(.022)), (.075, np.array(c6(.040)) * [1, .45]), (.20, np.array(c6(.004)) * [1, .5])]), 'eisen', None, (0, 0, 1.775), farbe=dict(rost=.35), glatt=35)
    b.dazu('wicklung', loft([(0, c6(.040)), (.07, c6(.038))]), 'seil', None, (0, 0, 1.655), glatt=60)
    for a, g in ((0.6, .20), (2.7, .17), (4.6, .19)):
        b.stein('stein', block(g, .14, .04, b.rng, .01), [(-0.04, .004), (.055, 0), (.09, .035)], np.array([[-sin(a), -cos(a), 0], [cos(a), -sin(a), 0], [0, 0, 1.0]]), (.105 * cos(a), .105 * sin(a), 0), glatt=60)
    b.teil = 'banner_tuch'; P, D, R_, art = tuchnetz(); m = len(P); t = 0.0035
    falte = lambda x, y: 0.016 * np.sin(x * 15 + y * 2.2) * np.clip(-y * 1.6, 0, 1) + 0.010 * np.sin(y * 7) * np.clip(-y, 0, 1); yy = falte(P[:, 0], P[:, 1])
    pts = [(x, -t + w, y) for (x, y), w in zip(P, yy)] + [(x, t + w, y) for (x, y), w in zip(P, yy)]; fl = [tuple(q) for q in D] + [tuple(q[::-1] + m) for q in D]
    for i in range(R_): j = (i + 1) % R_; fl += [(i, i + m, j + m), (i, j + m, j)]
    def tuch(c, Pw, N, C, p, n):
        aus = np.empty_like(Pw); mm = p.reshape(-1, 3, 3).mean(1)
        for i, q in enumerate(mm):
            a = art((q[0], q[2])); aus[3 * i:3 * i + 3] = {'tuch': F['tuch'], 'turm': F['zeichen'], 'stern': F['stern'], 'tuer': F['tuch'] * .8}[a]
        g = 0.72 + 0.5 * rauschen(p, (8, 8, 5), 2); u = stufe(-p[:, 2], .55, .95); return misch(aus * g[:, None], F['erde'][None] * .9, .4 * u * rauschen(p, (12, 12, 12), 7))
    b.dazu('tuch', 'facets(points=[' + ','.join('(' + ','.join(z(v) for v in p) + ')' for p in pts) + '], faces=[' + ','.join('[%d,%d,%d]' % f for f in fl) + '])', 'tuch', None, (0, -0.040, 1.685), farbe=dict(fn=tuch), glatt=60)
    # ---- Karren, abgestellt auf der Deichsel (Räder Achse Y, Deichsel nach −X)
    b.teil = 'karren'; r = 0.31; neig = radians(-9); Rk = np.array([[cos(neig), 0, sin(neig)], [0, 1, 0], [-sin(neig), 0, cos(neig)]])
    H1, H2 = dict(ton='holz', grau=.25), dict(ton='holz_dunkel', grau=.2)
    for s in (-1, 1):
        Rr = achsen((0, 1, 0)); M = (0.0, s * 0.345, r)
        b.dazu('felge', f'revolve([({z(r - .058)},-0.022),({z(r - .008)},-0.024),({z(r - .008)},0.024),({z(r - .058)},0.022),({z(r - .058)},-0.022)], segs=21)', 'holz', Rr, M, farbe=dict(ton='holz', grau=.2, abrieb=0), glatt=40, faser=None)
        b.dazu('reif', f'revolve([({z(r - .012)},-0.021),({z(r)},-0.021),({z(r)},0.021),({z(r - .012)},0.021),({z(r - .012)},-0.021)], segs=21)', 'eisen', Rr, M, glatt=40, weg=lambda C, M=M: np.hypot(C[:, 0] - M[0], C[:, 2] - M[2]) < r - .011)
        b.dazu('nabe', 'revolve([(0,-0.062),(0.026,-0.062),(0.034,-0.045),(0.046,-0.02),(0.046,0.02),(0.034,0.045),(0.026,0.062),(0,0.062)], segs=10)', 'holz', Rr, M, farbe=H2, glatt=50)
        for i in range(8):
            a = i * pi / 4 + .2 * s; e = np.array([cos(a), 0, sin(a)]); b.balken('speiche', np.array(M) + e * .036, np.array(M) + e * (r - .05), .030, .024, oben=(0, 1, 0), fase=0, ringe=2, ende=0, krumm=0, verj=.8, farbe=H1)
    b.dazu('achse', loft([(0, c6(.021)), (.86, c6(.021))]), 'eisen', achsen((0, 1, 0)), (0, -.43, r), glatt=60)
    b.R, b.t = Rk, np.array([0, 0, r]) ; bo = .062         # Kasten geneigt um die Achse
    for s in (-1, 1): b.balken('baum', (-1.06, s * .165, .03), (.56, s * .235, .03), .052, .058, ringe=3, krumm=.004, farbe=H2)
    b.balken('griff', (-1.0, -.215, .03), (-1.0, .215, .03), .034, .034, ringe=2, ende=0, farbe=H1)
    for i in range(5): w = .108; y = (i - 2) * w; b.balken('boden', (-.56, y, bo + .012), (.60, y, bo + .012), w - .008, .026, fase=.005, streifen=2, ringe=2, hinten=False, krumm=.0015, farbe=H1)
    for s in (-1, 1):
        for i, h in enumerate((.115, .222)): b.balken('bord', (-.565, s * .262, bo + h - .012), (.605, s * .262, bo + h - .012 + b.zuf(-.004, .004)), .094, .022, oben=(0, s, 0), fase=.005, ringe=3, krumm=.002, farbe=H1)
        for x in (-.50, .02, .54): b.balken('runge', (x, s * .284, bo - .03), (x, s * .284, bo + .285), .042, .026, oben=(0, s, 0), ringe=2, ende=0, farbe=H2)
    for x, o in ((-.572, -1), (.612, 1)):
        for h in (.115, .222): b.balken('stirn', (x, -.25, bo + h - .012), (x, .25, bo + h - .012), .094, .022, oben=(o, 0, 0), fase=.005, ringe=2, ende=0, farbe=H1)
    for (x, y, g, d) in ((.33, -.08, 1.12, 15), (.08, .07, 1.0, -40), (.42, .12, .92, 75)):       # Säcke
        a = radians(d); R = np.array([[cos(a), -sin(a), 0], [sin(a), cos(a), 0], [0, 0, 1.0]]); b.dazu('sack', f'sphere(1, segs=10, rings=7) | scale({z(.17 * g)}, {z(.115 * g)}, {z(.095 * g)}) | deform("noise", amount=0.012, scale=9, octaves=2, seed={int(x * 90)})', 'sack', R, (x, y, bo + .10 * g + .085), glatt=80)
    b.quader('kiste', (-.33, .0, bo + .135), (.30, .34, .21), .008, 'holz', farbe=dict(ton='holz_dunkel', grau=.1), faser=(0, 1, 0))
    for x in (-.44, -.22): b.quader('kistenband', (x, 0, bo + .135), (.035, .352, .222), 0, 'eisen')
    b.R, b.t = np.eye(3), np.zeros(3)
    b.balken('stuetze', (-.52, 0, 0), (-.47, 0, .30), .04, .04, oben=(0, 1, 0), ringe=2, farbe=H2)
    # ---- Fässer: 1 geschlossen, 2 kleiner und offen mit Pfeilen
    b.teil = 'fass_1'; fass(b, .165, .50, False, innen=.022)
    b.teil = 'fass_2'; fass(b, .135, .34, True, segs=12, innen=.03)
    for i in range(8):
        a, q = i * 2.4 + .3, .018 + .0095 * i; d = np.array([q * cos(a) * .55, q * sin(a) * .55, 1.0]); A = np.array([q * cos(a), q * sin(a), .30]); L = b.zuf(.24, .30); e = A + d / np.linalg.norm(d) * L; R = achsen(d, (cos(a * 3), sin(a * 3), 0))
        b.dazu('schaft', loft([(0, [(.005 * cos(k * 2 * pi / 3), .005 * sin(k * 2 * pi / 3)) for k in range(3)]), (L, [(.005 * cos(k * 2 * pi / 3), .005 * sin(k * 2 * pi / 3)) for k in range(3)])]), 'holz', R, A, farbe=dict(ton='holz_frisch', abrieb=0, grau=0), glatt=70)
        v = lambda g: [(rr * cos(w), rr * sin(w)) for k in range(3) for rr, w in ((g, k * 2 * pi / 3), (.0045, k * 2 * pi / 3 + pi / 3))]
        b.dazu('feder', loft([(0, v(.012)), (.075, v(.021))]), 'tuch', R, A + d / np.linalg.norm(d) * (L - .095), farbe=dict(fn=lambda c, P, N, C, p, n, i=i: np.tile([lin(0xcfc6b2), lin(0x8d8576), lin(0x9c3b2c)][i % 3], (len(P), 1)) * (.7 + .4 * rauschen(P, (50, 50, 50), i))[:, None]), glatt=20)
    return b, {}

if __name__ == '__main__':
    for n in sys.argv[1:] or ['stand', 'mauer', 'tor', 'deko']: b, k = globals()[n](); baue(b, **k)
