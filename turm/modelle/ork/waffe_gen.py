#!/usr/bin/env python3
# Grenzwacht – Ork-Späher: Waffe (Agent ORK-WAFFE).
# Erzeugt waffe1.sculta (Hochqualität) und waffe1_spiel.sculta (Spielfassung) und baut beide GLBs.
#   python3 turm/modelle/ork/waffe_gen.py            (Programm über SCULTA=…/sculta, Vorgabe: sculta im PATH)
#   python3 turm/modelle/ork/waffe_gen.py --nur-skript
# Teile: schwert (starr an hand_r), rumpf_schild (starr an brust).
# Koordinaten wie im Ork-Vertrag: Meter, Sculta Z oben, Blick −Y, links = +X, Füße auf z = 0.
# Die Lage des Schwerts kommt aus gelenke.json (Formel wie masse() in turm/animation/clips-ork.js):
#   Griffmitte = finger_mittel1_r − 0,024·Handrücken + 0,004·lang,  Klinge = cos22°·hoch + sin22°·lang
# Alle Formen sind eigene Entwürfe; Unregelmäßigkeiten kommen aus einem festen Rauschen (gleiches Ergebnis bei jedem Lauf).
import json, math, os, subprocess, sys, tempfile, shutil

HIER = os.path.dirname(os.path.abspath(__file__))
SCULTA = os.environ.get('SCULTA', 'sculta')
GELENKE = os.environ.get('ORK_GELENKE', os.path.join(HIER, 'gelenke.json'))

# ------------------------------------------------------------------ Hilfen
sin, cos, sqrt, pi = math.sin, math.cos, math.sqrt, math.pi
R2D = 180 / pi


def fr(a):
    return a - math.floor(a)


def _h(i, j, k, s):
    n = (i * 374761393 + j * 668265263 + k * 1440662683 + s * 144665 + 1013904223) & 0xffffffff
    n = ((n ^ (n >> 13)) * 1274126177) & 0xffffffff
    return ((n ^ (n >> 16)) & 0xffff) / 32767.5 - 1.0


def noise(x, y=0.0, z=0.0, s=0):
    """Wertrauschen −1 … 1, weich interpoliert"""
    xi, yi, zi = math.floor(x), math.floor(y), math.floor(z)
    fx, fy, fz = x - xi, y - yi, z - zi
    w = lambda t: t * t * (3 - 2 * t)
    u, v, q = w(fx), w(fy), w(fz)
    a = [[[_h(xi + dx, yi + dy, zi + dz, s) for dz in (0, 1)] for dy in (0, 1)] for dx in (0, 1)]
    l = lambda p, r, t: p + (r - p) * t
    return l(l(l(a[0][0][0], a[1][0][0], u), l(a[0][1][0], a[1][1][0], u), v), l(l(a[0][0][1], a[1][0][1], u), l(a[0][1][1], a[1][1][1], u), v), q)


def fbm(x, y=0.0, z=0.0, s=0, o=3):
    return sum(0.5 ** i * noise(x * 2 ** i, y * 2 ** i, z * 2 ** i, s + 17 * i) for i in range(o)) / (2 - 0.5 ** (o - 1))


def f(v):
    return ('%.5f' % v).rstrip('0').rstrip('.') if abs(v) >= 1e-6 else '0'


def P2(pts):
    return '[' + ', '.join('(%s, %s)' % (f(x), f(y)) for x, y in pts) + ']'


def P3(pts):
    return '[' + ', '.join('(%s, %s, %s)' % (f(x), f(y), f(z)) for x, y, z in pts) + ']'


def ccw(pts):
    a = sum(pts[i][0] * pts[(i + 1) % len(pts)][1] - pts[(i + 1) % len(pts)][0] * pts[i][1] for i in range(len(pts)))
    return pts if a > 0 else pts[::-1]


def loft(stationen):
    return 'loft([' + ', '.join('(%s, %s)' % (f(z), P2(ccw(p))) for z, p in stationen) + '])'


# Vektoren
def add(a, b): return [x + y for x, y in zip(a, b)]
def sub(a, b): return [x - y for x, y in zip(a, b)]
def mul(a, s): return [x * s for x in a]
def dot(a, b): return sum(x * y for x, y in zip(a, b))
def cross(a, b): return [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]]
def norm(a): return mul(a, 1 / math.sqrt(dot(a, a)))


def euler(X, Y, Z):
    """Spalten X, Y, Z (Bilder der lokalen Achsen) -> (a, b, c) für rot(a,0,0) | rot(0,b,0) | rot(0,0,c)"""
    R = [[X[i], Y[i], Z[i]] for i in range(3)]
    b = math.asin(max(-1, min(1, -R[2][0])))
    a = math.atan2(R[2][1], R[2][2])
    c = math.atan2(R[1][0], R[0][0])
    return a * R2D, b * R2D, c * R2D


def lage(a, b, c, t):
    return 'rot(%s, 0, 0) | rot(0, %s, 0) | rot(0, 0, %s) | move(%s, %s, %s)' % (f(a), f(b), f(c), f(t[0]), f(t[1]), f(t[2]))


# ------------------------------------------------------------------ Lage aus gelenke.json
G = {k: v for k, v in json.load(open(GELENKE)).items() if isinstance(v, list) and len(v) == 3}


def schwertlage():
    k = lambda n: G[n + '_r']
    lang = norm(sub(k('finger_mittel2'), G['hand_r']))
    quer = norm(sub(k('finger_klein1'), k('finger_zeige1')))
    R = norm(cross(quer, lang))
    if dot(R, sub(k('daumen2'), k('finger_zeige1'))) > 0: R = mul(R, -1)
    hoch = sub(k('finger_zeige1'), k('finger_klein1')); hoch = norm(sub(hoch, mul(lang, dot(hoch, lang))))
    g = math.radians(22)
    kl = norm(add(mul(hoch, cos(g)), mul(lang, sin(g))))
    griff = add(add(k('finger_mittel1'), mul(R, -0.024)), mul(lang, 0.004))
    q = norm(cross(kl, lang)); vor = norm(cross(q, kl))
    return griff, kl, vor


GRIFF, KLINGE, VOR = schwertlage()
# Abgleich mit der geschlossenen Faust (hand_r_griff in koerper.glb, gemessen): Hohlraum liegt 2 mm zur Handfläche hin
# (−Handrücken) und 1 mm zum Schwertrücken, oval etwa 35 × 30 mm; der Daumen reicht bis 93 mm über die Mitte.
GRIFF_VERSATZ = (-0.001, 0.002)       # (entlang Hauptschneide, entlang Klingenfläche = −Handrücken); gemessen an koerper.glb vom 26.12. 23:52
FLACH = norm(cross(KLINGE, VOR))
GRIFF = add(add(GRIFF, mul(VOR, GRIFF_VERSATZ[0])), mul(FLACH, GRIFF_VERSATZ[1]))
KL_LAENGE = 0.548           # Spitze ab Griffmitte

# Schild: Mitte, Flächennormale (nach hinten-oben), Brettrichtung; wird gegen den Körper gesetzt (siehe Bericht)
SCHILD_MITTE = [0.010, 0.100, 1.31]
SCHILD_NEIGUNG = 12        # Grad: Normale gegen die Waagerechte (+ = Oberkante zum Körper)
SCHILD_SKALA = 0.87         # gleichmäßige Verkleinerung des ganzen Schilds (Ø = 0,46 m × Skala)
SCHILD_DREH = 11.0          # Grad: Bretter leicht schräg

# ================================================================== SCHWERT
Z0, ZT, XT = 0.100, KL_LAENGE, -0.0045
ZP = 0.1045                 # Mitte der Parierstange (über dem Daumen)
ZK = -0.0935                # Knaufmitte (unter dem kleinen Finger)


def xe0(u): return 0.0225 + 0.0045 * u


def xe(u):
    b = xe0(u) if u <= 0.74 else XT + (xe0(0.74) - XT) * sqrt(max(0, 1 - ((u - 0.74) / 0.26) ** 1.7))
    return b + (0.0007 * sin(23 * u + 0.4) + 0.0004 * sin(57 * u + 1.3)) * (1 - u)


def xs(u):
    b = -0.0215 if u <= 0.80 else XT + (-0.0215 - XT) * (1 - ((u - 0.80) / 0.20) ** 1.25)
    return b + 0.0004 * sin(17 * u + 0.8) * (1 - u)


def ts(u):
    return (0.0034 - 0.0019 * u ** 1.2) * (1 + 0.06 * sin(31 * u) + 0.04 * sin(73 * u + 2)) * (1 if u < 0.97 else max(0.15, (1 - u) / 0.03))


def ww(u): return xe(u) - xs(u)
def bev(u): return 0.0060 + 0.0012 * sin(13 * u + 0.5)
def zu(u): return Z0 + (ZT - Z0) * u
def fbv(u): return 1 - min(bev(u), 0.30 * ww(u)) / ww(u)


CC = [0.06, 0.24, 0.47, 0.70, 0.88, 1.0]
GG = [0.98, 1.0, 0.95, 0.81, 0.62, 0.42]


def hn(u, c, s):
    """Hammerschläge: Dicke schwankt weich über die Fläche"""
    x = xs(u) + c * fbv(u) * ww(u)
    return 1 + 0.07 * fbm(80 * x, 30 * zu(u), 0, s, 2) * min(1, 4 * (1 - u))


def yfl(u, c, s):
    """Flächenhöhe an Breitenanteil c (0 = Rücken, 1 = Schneidenfase) einer Seite s = ±1"""
    for i in range(len(CC) - 1):
        if c <= CC[i + 1]:
            t = (c - CC[i]) / (CC[i + 1] - CC[i]); g = GG[i] + (GG[i + 1] - GG[i]) * t; break
    else:
        g = GG[-1]
    return g * ts(u) * (hn(u, c, 1 if s > 0 else 7) if c < 0.95 else 1) * (1 if s > 0 else 0.97)


def klingensektion(u):
    w = ww(u); e1 = min(0.0010, 0.06 * w); ye = 0.00022 * min(1, w / 0.01)
    ob = [(xs(u) + c * fbv(u) * w, GG[i] * ts(u) * (hn(u, c, 1) if i < 5 else 1)) for i, c in enumerate(CC)][::-1]
    un = [(xs(u) + c * fbv(u) * w, -GG[i] * ts(u) * (0.97 if i < 5 else 0.95) * (hn(u, c, 7) if i < 5 else 1)) for i, c in enumerate(CC)]
    return [(xe(u), 0), (xe(u) - e1, ye)] + ob + [(xs(u), 0.55 * ts(u)), (xs(u) - min(0.0002, 0.02 * w), -0.05 * ts(u)), (xs(u), -0.6 * ts(u))] + un + [(xe(u) - e1, -ye)]


UB = [0.994 * (i / 26) ** 0.92 for i in range(27)]
UR = [-0.02] + UB[1:26] + [1.02]


def kl(u): return min(max(u, 0), 0.994)


def bx0(u): return xe(u) - bev(u) * (0.55 + 0.16 * sin(29 * u + 1) + 0.10 * sin(71 * u))


def zx(u):
    return xs(u) + ww(u) * (0.22 + 0.07 * sin(19 * u + 0.3) + 0.05 * sin(53 * u + 2.0) + 0.03 * sin(111 * u)) * (1 if u < 0.80 else max(0.25, 1 - (u - 0.80) * 3.5))


# Griff: halbe Dicke (Flächenrichtung) samt Wicklung, an den Hohlraum der Faust angepasst (Breite = 1,15 × Dicke)
GRIFF_PROFIL = [(-0.080, 0.0150), (-0.068, 0.0160), (-0.056, 0.0160), (-0.045, 0.0158), (-0.038, 0.0146), (-0.030, 0.0140), (-0.005, 0.0140),
                (0.006, 0.0146), (0.015, 0.0155), (0.030, 0.0153), (0.040, 0.0155), (0.060, 0.0160), (0.090, 0.0160), (0.1015, 0.0160)]


def griffb(z):
    P = GRIFF_PROFIL
    if z <= P[0][0]: return P[0][1]
    for (z0, b0), (z1, b1) in zip(P, P[1:]):
        if z <= z1: return b0 + (b1 - b0) * (z - z0) / (z1 - z0)
    return P[-1][1]


def schwert_hq():
    L = []
    L.append('# ---------------------------------------------------------------- Klinge (Rahmen: Griffmitte = Ursprung, +Z Klinge, +X Hauptschneide)')
    L.append('_kl = ' + loft([(zu(u), klingensektion(u)) for u in UB]))
    L.append('# frisch geschliffener Streifen an der Hauptschneide, Zunder (Schmiedehaut) am ungeschliffenen Rücken')
    L.append('_band = ' + loft([(zu(u), [(bx0(kl(u)), -0.012), (0.04, -0.012), (0.04, 0.012), (bx0(kl(u)), 0.012)]) for u in UR]))
    L.append('_zone = ' + loft([(zu(u), [(-0.04, -0.012), (zx(kl(u)), -0.012), (zx(kl(u)), 0.012), (-0.04, 0.012)]) for u in UR]))
    # Flugrost-Flecken: Stellen, an denen Wasser stand
    fl = [(0.005, 0.30, 0.0070, 1), (0.015, 0.75, 0.0055, 2), (0.27, 0.12, 0.0050, 4), (0.45, 0.06, 0.0040, 5)]
    L.append('_rostfl = [' + ', '.join('sphere(1, segs=9, rings=5) | scale(%s, %s, %s) | deform("noise", amount=%s, scale=%s, octaves=2, seed=%d) | move(%s, 0, %s)' % (
        f(r * (1 + 0.3 * sin(k * 1.3))), f(r * 0.9), f(r * (1.4 + 0.4 * sin(k * 2.7))), f(r * 0.35), f(1.5 / r), k, f(xs(u) + c * ww(u)), f(zu(u))) for u, c, r, k in fl) + ']')
    # Rostnarben (kleine Gruben), gehäuft an der Parierstange und am Rücken
    nb = []
    for sd in (1, -1):
        for k in range(4):
            kk = k + (0 if sd > 0 else 40)
            u = 0.01 + 0.70 * fr(kk * 0.618 + 0.13 * sd) ** 1.7; c = 0.05 + 0.55 * fr(kk * 0.379 + 0.2 * sd)
            a, b = 0.0011 + 0.0017 * fr(kk * 0.733), 0.0009 + 0.0015 * fr(kk * 0.411 + 0.3)
            nb.append('sphere(1, segs=6, rings=3) | scale(%s, 0.001, %s) | move(%s, %s, %s)' % (f(a), f(b), f(xs(u) + c * ww(u)), f(sd * (yfl(u, c, sd) + 0.001 - 0.00026)), f(zu(u))))
    L.append('_narben = [' + ', '.join(nb) + '] | rost()')

    # Scharten: Ausbrüche in der Hauptschneide (frisch = blank, alt = Rost), Dellen im Rücken
    def scharte(u, d, w):
        p = [(0.004, 0.62 * w), (-0.2 * d, 0.5 * w), (-0.7 * d, 0.22 * w), (-d, -0.1 * w), (-0.35 * d, -0.5 * w), (0.004, -0.66 * w)]
        return 'extrude2d(%s, -0.01, 0.01) | rot(90, 0, 0) | rot(0, %s, 0) | move(%s, 0, %s)' % (P2(ccw(p)), f(-6 * sin(u * 40)), f(xe(u)), f(zu(u)))

    def rueck(u, d, w):
        p = [(-0.004, -0.6 * w), (0.5 * d, -0.4 * w), (d, 0.0), (0.4 * d, 0.5 * w), (-0.004, 0.6 * w)]
        return 'extrude2d(%s, -0.01, 0.01) | rot(90, 0, 0) | move(%s, 0, %s)' % (P2(ccw(p)), f(xs(u)), f(zu(u)))
    frisch = [(0.21, 0.0032, 0.0062), (0.29, 0.0013, 0.0030), (0.372, 0.0042, 0.0072), (0.52, 0.0022, 0.0048), (0.61, 0.0029, 0.0046), (0.78, 0.0019, 0.0040), (0.835, 0.0012, 0.0030)]
    alt = [(0.12, 0.0018, 0.0042), (0.455, 0.0015, 0.0036), (0.685, 0.0012, 0.0030)]
    L.append('_scharten_f = [' + ', '.join(scharte(*a) for a in frisch) + '] | blank()')
    L.append('_scharten_a = [' + ', '.join(scharte(*a) for a in alt) + '] | rost()')
    L.append('_scharten_r = [' + ', '.join(rueck(*a) for a in [(0.33, 0.0011, 0.006), (0.57, 0.0009, 0.005)]) + '] | rost()')
    # grobe Kerben: Strichliste auf einer Klingenseite nahe der Parierstange (vier Striche, ein Querstrich)
    kb = []
    for z, x0, x1, a in [(0.126, -0.012, 0.010, 4), (0.1325, -0.0125, 0.0095, -3), (0.1390, -0.0115, 0.0105, 2), (0.1455, -0.012, 0.009, -5), (0.1355, -0.0145, 0.0125, 58)]:
        u = (z - Z0) / (ZT - Z0)
        kb.append('box(%s, 0.0012, 0.0012) | rot(45, 0, 0) | rot(0, %s, 0) | move(%s, %s, %s)' % (f(x1 - x0), f(a), f((x0 + x1) / 2), f(yfl(u, 0.35, 1) + 0.00085 - 0.0006), f(z)))
    L.append('_kerben = [' + ', '.join(kb) + '] | kerbe()')
    L.append('_klinge = union([_kl | cut(_zone) | cut(_band) | cut(_rostfl) | eisen(), _kl | intersect(_zone) | cut(_rostfl) | zunder(), _kl | intersect(_band) | blank(), _kl | intersect(_rostfl) | cut(_band) | flugrost()])')
    L.append('_klinge2 = _klinge | cut(_narben) | cut(_scharten_f) | cut(_scharten_a) | cut(_scharten_r) | cut(_kerben)')

    # ------------------------------------------------ Parierstange: grob geschmiedeter Vierkant, Enden breit geschlagen
    L.append('# ---------------------------------------------------------------- Parierstange (entlang X, leicht zur Klinge gebogen)')
    st = []
    ss = [-0.0545, -0.0536, -0.0515, -0.048] + [-0.042 + 0.084 * i / 9 for i in range(10)] + [0.048, 0.0515, 0.0545, 0.0553]
    for s in ss:
        a = abs(s) / 0.055
        zc = ZP + 0.0042 * a ** 2 * (1 if s > 0 else 0.75) + 0.0004 * noise(s * 90, 3)
        hz = 0.0074 * (1 + 0.28 * a ** 3); hy = 0.0100 * (1 - 0.36 * a ** 2.5)
        e = 1.0
        lim = 0.0553 if s > 0 else 0.0545
        if abs(s) > lim - 0.0055: e = sqrt(max(0.06, 1 - ((abs(s) - (lim - 0.0055)) / 0.0058) ** 2))
        pts = []
        for j in range(10):
            ph = 2 * pi * j / 10
            c, sn = cos(ph), sin(ph)
            sc = lambda v: math.copysign(abs(v) ** 0.45, v)
            rr = 1 + 0.035 * noise(s * 120, j * 0.7, 5)
            pts.append((-(zc + hz * e * sc(c) * rr), hy * e * sc(sn) * rr))
        st.append((s, pts))
    L.append('_parier = ' + loft(st) + ' | rot(0, 90, 0)')
    L.append('_parier_rost = [sphere(1, segs=9, rings=5) | scale(0.006, 0.012, 0.0045) | deform("noise", amount=0.0012, scale=200, octaves=2, seed=23) | move(0.049, 0.006, %s)]' % f(ZP + 0.006))
    L.append('_parierstange = union([_parier | cut(_parier_rost) | zunder(), _parier | intersect(_parier_rost) | flugrost()])')

    # ------------------------------------------------ Griff: ovaler Holzkern, schräg gewickelter Lederstreifen
    L.append('# ---------------------------------------------------------------- Griff mit Lederwicklung')
    gz0, gz1, pitch = -0.0800, 0.1015, 0.0125
    st = []
    N = 21                       # der Griff liegt fast ganz in der Faust: grobe Teilung genügt
    for i in range(N):
        z = gz0 + (gz1 - gz0) * i / (N - 1)
        bo = griffb(z); a, b = 1.15 * bo - 0.0018, bo - 0.0018      # 9 Punkte je Ring: Ecken etwas weiter außen, damit die Kanten die Faust erreichen
        rand = max(0, min(1, (z - gz0 - 0.0045) / 0.004, (0.0885 - z) / 0.004))
        pts = []
        for j in range(9):
            th = 2 * pi * j / 9
            t = fr((z - gz0) / pitch - th / (2 * pi))
            saw = t ** 0.55 if t < 0.88 else (1 - t) / 0.12 * 0.93
            h = 0.0004 + (0.0018 * saw + 0.00025 * noise(z * 400, j, 9)) * rand
            pts.append(((a + h) * cos(th), (b + h) * sin(th)))
        st.append((z, pts))
    L.append('_griff = ' + loft(st) + ' | leder()')
    bund = []
    for z in (0.0952, 0.0921, -0.0775):
        bo = griffb(z) - 0.0014 + 0.0003
        bund.append('torus(1, 0.1, segs=10, rings=4) | scale(%s, %s, 0.0145) | move(0, 0, %s)' % (f(1.15 * bo / 0.9 + 0.0002), f(bo / 0.9 + 0.0002), f(z)))
    L.append('_bund = [' + ', '.join(bund) + '] | union() | schnur()')
    # ------------------------------------------------ Knauf: grob geschlagener Klumpen, Angelende vernietet
    L.append('# ---------------------------------------------------------------- Knauf')
    L.append('_knauf0 = icosphere(1, subdiv=2) | scale(0.0215, 0.0175, 0.0165) | deform("noise", amount=0.0016, scale=55, octaves=2, seed=31) | move(0, 0, %s)' % f(ZK))
    L.append('_niet = sphere(0.0056, segs=10, rings=5) | scale(1, 0.9, 0.55) | move(0.0004, 0, %s)' % f(ZK - 0.016))
    L.append('_knauf = union([_knauf0 | zunder(), _niet | eisen()])')
    a, b, c = euler(VOR, FLACH, KLINGE)
    L.append('_schwert_lokal = union([_klinge2, _parierstange, _griff, _bund, _knauf])')
    L.append('# Lage: Griffmitte %s, Klinge %s, Hauptschneide %s (aus gelenke.json)' % (P3([GRIFF]), P3([KLINGE]), P3([VOR])))
    L.append('schwert = _schwert_lokal | %s | smooth(40) | pivot((%s, %s, %s))' % (lage(a, b, c, GRIFF), f(G['hand_r'][0]), f(G['hand_r'][1]), f(G['hand_r'][2])))
    return L


def schwert_spiel():
    L = ['# ---------------------------------------------------------------- Schwert, Spielfassung']
    us = [0, 0.15, 0.32, 0.5, 0.66, 0.78, 0.87, 0.94, 0.994]
    def sek(u):
        w = ww(u); t = ts(u)
        return [(xe(u), 0), (xs(u) + 0.62 * w, 0.8 * t), (xs(u) + 0.15 * w, t), (xs(u), 0), (xs(u) + 0.15 * w, -t), (xs(u) + 0.62 * w, -0.8 * t)]
    L.append('_kl = ' + loft([(zu(u), sek(u)) for u in us]) + ' | eisen()')
    L.append('_band = ' + loft([(zu(u), [(bx0(kl(u)), -0.012), (0.04, -0.012), (0.04, 0.012), (bx0(kl(u)), 0.012)]) for u in [-0.02, 0.15, 0.32, 0.5, 0.66, 0.78, 0.87, 0.94, 1.02]]))
    L.append('_zone = ' + loft([(zu(u), [(-0.04, -0.012), (zx(kl(u)), -0.012), (zx(kl(u)), 0.012), (-0.04, 0.012)]) for u in [-0.02, 0.15, 0.32, 0.5, 0.66, 0.78, 0.87, 0.94, 1.02]]))
    L.append('_klinge = union([_kl | cut(_band) | cut(_zone), _kl | intersect(_zone) | zunder(), _kl | intersect(_band) | blank()])')
    st = []
    for s in [-0.0545, -0.050, 0.0, 0.050, 0.0553]:
        a = abs(s) / 0.055; e = 0.4 if abs(s) > 0.054 else 1
        zc = ZP + 0.0042 * a ** 2; hz = 0.0074 * (1 + 0.28 * a ** 3) * e; hy = 0.0100 * (1 - 0.36 * a ** 2.5) * e
        st.append((s, [(-(zc + hz), -hy), (-(zc + hz), hy), (-(zc - hz), hy), (-(zc - hz), -hy)]))
    L.append('_parier = ' + loft(st) + ' | rot(0, 90, 0) | zunder()')
    L.append('_griff = loft([(%s, %s), (%s, %s), (%s, %s), (%s, %s)]) | leder()' % tuple(x for z in (-0.080, -0.04, 0.03, 0.1015) for x in (f(z), P2(ccw([(1.15 * (griffb(z) - 0.0011) * cos(2 * pi * j / 8), (griffb(z) - 0.0011) * sin(2 * pi * j / 8)) for j in range(8)])))))
    L.append('_knauf = icosphere(1, subdiv=1) | scale(0.0215, 0.0175, 0.0165) | move(0, 0, %s) | zunder()' % f(ZK))
    a, b, c = euler(VOR, FLACH, KLINGE)
    L.append('schwert = union([_klinge, _parier, _griff, _knauf]) | %s | smooth(40) | pivot((%s, %s, %s))' % (lage(a, b, c, GRIFF), f(G['hand_r'][0]), f(G['hand_r'][1]), f(G['hand_r'][2])))
    return L


# ================================================================== SCHILD
# Rahmen: Mitte = Ursprung, Vorderseite +Z, Bretter laufen entlang Y, Ø 0,46 m im Modell (eingebaut × SCHILD_SKALA = Ø 0,40 m)
RS = 0.23
KANTEN = [-0.23, -0.142, -0.046, 0.044, 0.137, 0.23]
DICKE = [0.0140, 0.0152, 0.0136, 0.0148, 0.0142]
VERSATZ = [0.0004, -0.0006, 0.0008, -0.0003, 0.0005]
KIPP = [0.010, -0.014, 0.007, -0.009, 0.012]          # Neigung je Brett (z-Änderung über die Brettbreite, Anteil)
HOLZ = ['holz_a', 'holz_b', 'holz_c', 'holz_b', 'holz_a']
HOLZ_REDUKTION = None    # kein Ausdünnen mehr: es verschob die Materialgrenzen zu großen eckigen Flecken
RANDZONE = False         # dunkler verwitterter Holzrand (kostet ~700 Dreiecke, sprengt das Budget)


def brett_z(i, x, y, vorn):
    """Oberfläche von Brett i (Vorderseite vorn=True) mit Maserwellen"""
    xm = (KANTEN[i] + KANTEN[i + 1]) / 2
    z0 = VERSATZ[i] + KIPP[i] * (x - xm)
    if vorn:
        return z0 + DICKE[i] / 2 + 0.00055 * fbm(x * 55 + i * 3.1, y * 7, 0, 40 + i, 2) + 0.00025 * sin(y * 61 + i)
    return z0 - DICKE[i] / 2 + 0.0003 * fbm(x * 40 + i, y * 5, 0, 60 + i, 2)


SITZ_R = 0.0815      # Buckelsitz: Bretter vorn unter dem Buckel auf eine gemeinsame Höhe gehobelt (Buckel liegt ohne Spalt auf)
ZSITZ = None


def brett_vorn(i, x, y):
    global ZSITZ
    if ZSITZ is None:
        ZSITZ = max(brett_z(k, xx, yy, True) for k in range(5) for xx in [KANTEN[k] + (KANTEN[k + 1] - KANTEN[k]) * t / 20 for t in range(21)]
                    for yy in [-SITZ_R + 2 * SITZ_R * t / 40 for t in range(41)] if xx * xx + yy * yy <= SITZ_R ** 2)
    return ZSITZ if x * x + y * y <= SITZ_R ** 2 + 1e-9 else brett_z(i, x, y, True)


def schild_hq():
    L = ['# ---------------------------------------------------------------- Schild: fünf ungleiche Bretter']
    namen = []
    for i in range(5):
        x0, x1 = KANTEN[i] + 0.0008, KANTEN[i + 1] - 0.0008
        xs_ = [x0, x0 + 0.0014] + [x0 + 0.0014 + (x1 - x0 - 0.0028) * k / 3 for k in range(1, 3)] + [x1 - 0.0014, x1]
        st = []
        for x in xs_:
            rand = x in (x0, x1)
            c = sqrt(max(0, (RS + 0.004) ** 2 - x * x))
            c = max(c, 0.03)
            ny = 4
            ys = [-c + 2 * c * k / ny for k in range(ny + 1)]
            # zusätzliche Stützpunkte genau am Rand des Buckelsitzes (dort endet die eingeebnete Fläche)
            yb = sqrt(SITZ_R ** 2 - x * x) if abs(x) < SITZ_R - 0.002 else 0.03
            yb = min(yb, 0.97 * c / 2)
            ys = sorted(ys + [-yb, yb])
            vorn = [(-(brett_vorn(i, x, y) - (0.0009 if rand else 0)), y) for y in ys]
            hinten = [(-(brett_z(i, x, y, False) + (0.0007 if rand else 0)), y) for y in (ys[-1], ys[len(ys) // 2], ys[0])]
            st.append((x, vorn + hinten))
        L.append('_brett%d = %s | rot(0, 90, 0) | %s()' % (i, loft(st), HOLZ[i]))
        namen.append('_brett%d' % i)
    L.append('_scheibe = cyl(%s, 0.08, segs=36)' % f(RS - 0.0141))      # Bretter enden knapp vor dem Eisenrand (keine Durchdringung)
    L.append('_bretter = union([' + ', '.join(n + ' | intersect(_scheibe)' for n in namen) + '])')
    # Maserung: je Brett eine dunkle Jahresring-Linie und ein heller Streifen, zwei Äste, dunkler verwitterter Rand
    hell, dunkel = [], []
    for i in range(5):
        x0, x1 = KANTEN[i], KANTEN[i + 1]; w = x1 - x0
        for pos, hw, ziel in ([(0.27 + 0.10 * sin(i * 1.7), 0.0034 + 0.0010 * fr(i * 0.37), dunkel)] if i % 2 else []) + [(0.64 + 0.10 * sin(i * 2.3 + 1), 0.0060 + 0.0030 * fr(i * 0.61), hell)]:
            st = []
            for j in range(7):
                y = -0.25 + 0.5 * j / 6
                xc = x0 + w * pos + 0.006 * sin(y * 7 + i + pos * 9) + 0.0025 * sin(y * 19 + 2 * i)
                h = hw * (1 + 0.5 * sin(y * 11 + pos * 13))
                st.append((y, [(xc - h, -0.03), (xc + h, -0.03), (xc + h, 0.004), (xc - h, 0.004)]))   # nur die Vorderseite (Rückseite bleibt ungeschnitten)
            ziel.append(loft(st) + ' | rot(-90, 0, 0)')
    L.append('_maser_d = union([' + ', '.join(dunkel) + '])')
    L.append('_maser_h = union([' + ', '.join(hell) + '])')
    L.append('_aeste = [sphere(1, segs=8, rings=4) | scale(0.0085, 0.013, 0.016) | move(-0.098, -0.128, 0.010), sphere(1, segs=8, rings=4) | scale(0.006, 0.010, 0.016) | move(0.091, 0.158, 0.010)]')
    innen = [((RS - 0.030 - 0.011 * (0.5 + 0.5 * fbm(k * 0.6, 0, 0, 70, 3))) * cos(2 * pi * k / 30), (RS - 0.030 - 0.011 * (0.5 + 0.5 * fbm(k * 0.6, 0, 0, 70, 3))) * sin(2 * pi * k / 30)) for k in range(30)]
    aussen = [((RS + 0.02) * cos(2 * pi * k / 12), (RS + 0.02) * sin(2 * pi * k / 12)) for k in range(12)]
    if RANDZONE:
        L.append('_randzone = extrude2d(%s, -0.04, 0.04, holes=[%s])' % (P2(ccw(aussen)), P2(ccw(innen)[::-1])))
    if RANDZONE:
        L.append('_holz = union([_bretter | cut(_maser_d) | cut(_maser_h) | cut(_aeste) | cut(_randzone), _bretter | intersect(_maser_h) | cut(_aeste) | cut(_randzone) | holz_c(), _bretter | intersect(_maser_d) | cut(_maser_h) | cut(_aeste) | cut(_randzone) | holz_maser(), _bretter | intersect(_aeste) | cut(_randzone) | holz_ast(), _bretter | intersect(_randzone) | holz_dunkel()])')
    else:
        L.append('_holz = union([_bretter | cut(_maser_d) | cut(_maser_h) | cut(_aeste), _bretter | intersect(_maser_h) | cut(_aeste) | holz_c(), _bretter | intersect(_maser_d) | cut(_maser_h) | cut(_aeste) | holz_maser(), _bretter | intersect(_aeste) | holz_ast()])')
    # Hiebspuren (frisches helles Holz in V-Kerben), zwei Pfeillöcher, Kerbzeichen (dunkel)
    hiebe = [(-0.10, 0.075, 0.090, 35, 0.0036), (0.065, -0.115, 0.072, -22, 0.0030), (0.118, 0.098, 0.052, 72, 0.0024), (0.150, -0.140, 0.060, 48, 0.0032)]
    hs = []
    for x, y, l, w, d in hiebe:
        i = max(k for k in range(5) if KANTEN[k] <= x)
        zf = brett_z(i, x, y, True)
        hs.append('box(%s, 0.0046, 0.0046) | rot(45, 0, 0) | scale(1, 1, %s) | rot(0, 0, %s) | move(%s, %s, %s)' % (f(l), f(d / 0.00325), f(w), f(x), f(y), f(zf)))
    L.append('_hiebe = [' + ', '.join(hs) + '] | holz_frisch()')
    loch = []
    for x, y in [(-0.060, 0.150), (0.088, 0.040)]:
        loch.append('cyl(0.0042, 0.06, segs=7) | move(%s, %s, 0)' % (f(x), f(y)))
        loch.append('cone(0.0085, 0.0040, 0.004, segs=8) | move(%s, %s, %s)' % (f(x), f(y), f(brett_z(max(k for k in range(5) if KANTEN[k] <= x), x, y, False) - 0.0002)))
    L.append('_loecher = [' + ', '.join(loch) + '] | holz_frisch()')
    kz = []
    for (x, y, l, w) in [(-0.181, -0.004, 0.066, 62), (-0.158, -0.012, 0.072, 64), (-0.135, -0.020, 0.066, 66), (-0.157, -0.027, 0.076, -12)]:   # links neben dem Buckel, frei
        i = max(k for k in range(5) if KANTEN[k] <= x)
        kz.append('box(%s, 0.0034, 0.0034) | rot(45, 0, 0) | rot(0, 0, %s) | move(%s, %s, %s)' % (f(l), f(w), f(x), f(y), f(brett_z(i, x, y, True) + 0.0007)))
    L.append('_zeichen = [' + ', '.join(kz) + '] | kerbe()')
    L.append('_vorne = _holz | cut(_hiebe) | cut(_loecher) | cut(_zeichen)' + (' | decimate(ratio=%s)' % HOLZ_REDUKTION if HOLZ_REDUKTION else ''))
    # Querleisten hinten (genagelt), Handgriff hinter dem Buckel
    L.append('# ---------------------------------------------------------------- Rückseite: Querleisten, Handgriff, Ringe und Tragriemen')
    lz = min(brett_z(i, x, y, False) for i in range(5) for x in (KANTEN[i] + 0.002, KANTEN[i + 1] - 0.002) for y in (-0.1, 0.1))
    L.append('_leisten = [box(0.37, 0.042, 0.016) | rot(0, 0, 1.2) | move(0, 0.095, %s), box(0.36, 0.040, 0.016) | rot(0, 0, -0.8) | move(0.004, -0.098, %s)] | holz_c()' % (f(lz - 0.0081), f(lz - 0.0081)))
    L.append('_handgriff = box(0.15, 0.030, 0.020) | move(0, 0, %s) | holz_b()' % f(lz - 0.0101))
    # Nägel durch Bretter und Leisten (Köpfe vorn)
    ng = []
    for yy in (0.095, -0.098):
        for i in range(5):
            x = (KANTEN[i] + KANTEN[i + 1]) / 2 + 0.012 * sin(i * 2.3 + yy * 40)
            if abs(x) > 0.17: continue
            y = yy + 0.008 * sin(i * 1.7)
            ng.append('cone(0.0050, 0.0017, 0.0036, segs=4) | rot(0, 0, %s) | move(%s, %s, %s)' % (f(17 * i + 40 * yy), f(x), f(y), f(max(brett_z(i, x + dx, y + dy, True) for dx in (-0.005, 0, 0.005) for dy in (-0.005, 0, 0.005)) + 0.0018 + 0.00005)))
    L.append('_naegel = [' + ', '.join(ng) + '] | zunder()')
    # Rand: geschmiedetes Band um die Kante, mit Nieten, einer Überlappung und Hiebscharten
    L.append('# ---------------------------------------------------------------- Eisenrand und Buckel')
    zmax = max(brett_z(i, x, y, True) for i in range(5) for x in (KANTEN[i] + 0.001, KANTEN[i + 1] - 0.001) for y in (-0.2, 0, 0.2))
    zmin = min(brett_z(i, x, y, False) for i in range(5) for x in (KANTEN[i] + 0.001, KANTEN[i + 1] - 0.001) for y in (-0.2, 0, 0.2))
    h1, h0 = zmax + 0.0024, zmin - 0.0024
    prof = [(RS - 0.0125, h0 + 0.0005), (RS - 0.009, h0), (RS + 0.0022, h0 + 0.0006), (RS + 0.0044, (h0 + h1) / 2 - 0.0025), (RS + 0.0044, (h0 + h1) / 2 + 0.0025), (RS + 0.0022, h1 - 0.0006), (RS - 0.009, h1), (RS - 0.0125, h1 - 0.0005)]
    kreis = [(RS * cos(2 * pi * k / 32), RS * sin(2 * pi * k / 32), 0) for k in range(32)]
    L.append('_rand0 = sweep(%s, %s, closed=true, up=(0, 0, 1)) | deform("noise", amount=0.0004, scale=35, octaves=2, seed=51)' % (P2(ccw([(r - RS, z) for r, z in prof])), P3(kreis)))
    L.append('_rand_rost = [sphere(1, segs=7, rings=4) | scale(0.020, 0.016, 0.03) | deform("noise", amount=0.005, scale=60, octaves=2, seed=52) | move(0.150, 0.172, 0), sphere(1, segs=7, rings=4) | scale(0.016, 0.018, 0.03) | deform("noise", amount=0.004, scale=60, octaves=2, seed=54) | move(-0.020, -0.229, 0)]')
    L.append('_randscharten = [box(0.012, 0.012, 0.04) | rot(0, 0, 45) | move(%s, %s, 0), box(0.009, 0.009, 0.04) | rot(0, 0, 45) | move(%s, %s, 0)] | blank()' % (
        f((RS + 0.0068) * cos(math.radians(-41))), f((RS + 0.0068) * sin(math.radians(-41))), f((RS + 0.0060) * cos(math.radians(128))), f((RS + 0.0060) * sin(math.radians(128)))))
    nr = []
    for k in range(9):
        ang = 2 * pi * k / 9 + 0.12 * sin(k * 1.9)
        r = RS - 0.0062
        nr.append('cone(0.0044, 0.0015, 0.0032, segs=4) | rot(0, 0, %s) | move(%s, %s, %s)' % (f(23 * k), f(r * cos(ang)), f(r * sin(ang)), f(h1 + 0.0010)))
    L.append('_randnieten = [' + ', '.join(nr) + '] | zunder()')
    ua = math.radians(203)
    L.append('_lasche = box(0.030, 0.016, %s) | rot(0, 0, %s) | move(%s, %s, %s) | zunder()' % (f(h1 - h0 + 0.002), f(math.degrees(ua) + 90), f((RS - 0.004) * cos(ua)), f((RS - 0.004) * sin(ua)), f((h0 + h1) / 2)))
    L.append('_rand = union([_rand0 | cut(_rand_rost) | cut(_randscharten) | zunder(), _rand0 | intersect(_rand_rost) | cut(_randscharten) | flugrost(), _randnieten, _lasche])')
    # Buckel: geschmiedete Schale mit Flansch und vier Nieten, eine Beule
    brett_vorn(2, 0, 0); zb = ZSITZ + 0.0001 + 0.002          # Flanschunterseite (zb − 0,002) liegt 0,1 mm über dem Buckelsitz
    bp = [(0.0, zb - 0.002), (0.076, zb - 0.002), (0.077, zb + 0.0012), (0.074, zb + 0.0026), (0.052, zb + 0.0030), (0.0505, zb + 0.010), (0.0475, zb + 0.022), (0.041, zb + 0.033), (0.030, zb + 0.041), (0.016, zb + 0.0455), (0.0, zb + 0.0468)]
    L.append('_buckel0 = revolve(%s, segs=20) | deform("noise", amount=0.0008, scale=40, octaves=2, seed=61)' % P2(bp))
    L.append('_beule = sphere(0.014, segs=9, rings=5) | move(0.026, 0.020, %s) | eisen_alt()' % f(zb + 0.0505))
    L.append('_buckel_rost = [sphere(1, segs=10, rings=5) | scale(0.014, 0.011, 0.02) | deform("noise", amount=0.003, scale=70, octaves=2, seed=62) | move(-0.030, -0.045, %s)]' % f(zb + 0.008))
    bn = ['cone(0.0052, 0.0018, 0.0036, segs=6) | rot(0, 0, %s) | move(%s, %s, %s)' % (f(a * 30), f(0.064 * cos(a)), f(0.064 * sin(a)), f(zb + 0.0040)) for a in (0.4, 0.4 + pi / 2 + 0.08, 0.4 + pi - 0.05, 0.4 + 1.5 * pi + 0.04)]
    L.append('_buckel = union([_buckel0 | cut(_beule) | eisen_alt(), union([' + ', '.join(bn) + ']) | zunder()])')
    # Ringe und Tragriemen (hinten oben); der Brustriemen der Kleidung läuft durch die Ringe
    ry = 0.118
    L.append('_ringe = [torus(0.015, 0.0028, segs=10, rings=4) | rot(0, 90, 0) | move(%s, %s, %s), torus(0.015, 0.0028, segs=10, rings=4) | rot(0, 90, 0) | move(%s, %s, %s)] | zunder()' % (
        f(-0.065), f(0.124), f(lz - 0.0200), f(0.065), f(0.122), f(lz - 0.0200)))
    L.append('_oesen = [box(0.022, 0.030, 0.0035) | move(%s, %s, %s), box(0.022, 0.030, 0.0035) | move(%s, %s, %s)] | leder()' % (
        f(-0.065), f(0.108), f(lz - 0.0180), f(0.065), f(0.106), f(lz - 0.0180)))
    # Tragriemen: Lederschlaufe zwischen den beiden Ringen (durch sie läuft der Brustriemen der Kleidung)
    pfad = []
    for k in range(13):
        t = k / 12; x = -0.071 + 0.142 * t
        pfad.append((x, 0.111 - 0.026 * sin(pi * t) + 0.002 * sin(9 * t), lz - 0.0330 - 0.010 * sin(pi * t)))
    L.append('_riemen = sweep(%s, %s, up=(0, 0, 1)) | leder()' % (P2(ccw([(-0.012, -0.0016), (0.012, -0.0016), (0.012, 0.0016), (-0.012, 0.0016)])), P3(pfad)))
    L.append('_schild_lokal = union([_vorne, _leisten, _handgriff, _naegel, _rand, _buckel, _ringe, _oesen, _riemen])')
    return L, lz


def schildbasis():
    a = math.radians(SCHILD_NEIGUNG); d = math.radians(SCHILD_DREH)
    n = [0, cos(a), sin(a)]                       # Vorderseite zeigt nach hinten-oben
    up = [0, -sin(a), cos(a)]
    x0 = cross(up, n)                             # lokale X
    yv = add(mul(up, cos(d)), mul(x0, -sin(d))); xv = cross(yv, n)
    return xv, yv, n


def schild_lage_text():
    X, Y, Z = schildbasis()
    a, b, c = euler(X, Y, Z)
    return lage(a, b, c, SCHILD_MITTE)


def schild_spiel():
    """leichte Fassung: fünf Bretter als flache Platten (ohne Schnitte), Rand, Buckel, Querleisten"""
    L = ['# ---------------------------------------------------------------- Schild, Spielfassung']
    t = 0.0145
    rb = (RS - 0.0125) * cos(pi / 20) - 0.001          # innerhalb des 20-eckigen Rands (keine Durchdringung)
    zb = max(VERSATZ[i] + DICKE[i] / 2 for i in (1, 2, 3)) + 0.0001
    bretter = []
    for i in range(5):
        x0, x1 = max(KANTEN[i] + 0.0009, -rb + 0.001), min(KANTEN[i + 1] - 0.0009, rb - 0.001)
        n = 4
        rechts = [(x1 - (x1 - x0) * k / n, sqrt(max(0, rb * rb - (x1 - (x1 - x0) * k / n) ** 2))) for k in range(n + 1)]
        links = [(x, -y) for x, y in rechts[::-1]]
        z0 = VERSATZ[i]
        bretter.append('extrude2d(%s, %s, %s) | %s()' % (P2(ccw(rechts + links)), f(z0 - DICKE[i] / 2), f(z0 + DICKE[i] / 2), HOLZ[i]))
    L.append('_bretter = [' + ', '.join(bretter) + ']')
    prof = [(-0.0125, -t / 2 - 0.0025), (0.0044, -t / 2 - 0.0025), (0.0044, t / 2 + 0.0025), (-0.0125, t / 2 + 0.0025)]
    kreis = [(RS * cos(2 * pi * k / 20), RS * sin(2 * pi * k / 20), 0) for k in range(20)]
    L.append('_rand = sweep(%s, %s, closed=true, up=(0, 0, 1)) | zunder()' % (P2(ccw(prof)), P3(kreis)))
    L.append('_buckel = revolve([(0, %s), (0.076, %s), (0.074, %s), (0.05, %s), (0.042, %s), (0.022, %s), (0, %s)], segs=12) | eisen_alt()' % (f(zb), f(zb), f(zb + 0.003), f(zb + 0.004), f(zb + 0.030), f(zb + 0.042), f(zb + 0.045)))
    L.append('_leisten = [box(0.37, 0.042, 0.016) | move(0, 0.095, %s), box(0.36, 0.040, 0.016) | move(0.004, -0.098, %s)] | holz_c()' % (f(-t / 2 - 0.0095), f(-t / 2 - 0.0095)))
    L.append('_schild_lokal = union(_bretter + [_rand, _buckel, _leisten])')
    return L


MATERIAL = '''# ---------------------------------------------------------------- Materialien
def eisen(m) = mat(m, "eisen_geschmiedet", color=(0.44, 0.43, 0.415), metallic=0.42, roughness=0.62)
def zunder(m) = mat(m, "eisen_zunder", color=(0.16, 0.15, 0.145), metallic=0.35, roughness=0.68)
def blank(m) = mat(m, "eisen_blank", color=(0.70, 0.70, 0.69), metallic=0.6, roughness=0.36)
def rost(m) = mat(m, "rost", color=(0.22, 0.095, 0.045), metallic=0.05, roughness=0.95)
def flugrost(m) = mat(m, "flugrost", color=(0.28, 0.155, 0.085), metallic=0.2, roughness=0.88)
def eisen_alt(m) = mat(m, "eisen_alt", color=(0.36, 0.345, 0.33), metallic=0.45, roughness=0.62)
def kerbe(m) = mat(m, "kerbe_schmutz", color=(0.075, 0.06, 0.05), roughness=0.95)
def leder(m) = mat(m, "leder_wicklung", color=(0.22, 0.13, 0.075), roughness=0.72)
def schnur(m) = mat(m, "leder_schnur", color=(0.13, 0.08, 0.05), roughness=0.85)
def holz_a(m) = mat(m, "holz_brett_a", color=(0.37, 0.28, 0.19), roughness=0.86)
def holz_b(m) = mat(m, "holz_brett_b", color=(0.29, 0.215, 0.145), roughness=0.88)
def holz_c(m) = mat(m, "holz_brett_c", color=(0.43, 0.335, 0.225), roughness=0.84)
def holz_frisch(m) = mat(m, "holz_frisch", color=(0.45, 0.35, 0.235), roughness=0.85)
def holz_maser(m) = mat(m, "holz_maser", color=(0.20, 0.145, 0.095), roughness=0.88)
def holz_ast(m) = mat(m, "holz_ast", color=(0.15, 0.095, 0.055), roughness=0.8)
def holz_dunkel(m) = mat(m, "holz_verwittert", color=(0.19, 0.15, 0.115), roughness=0.92)
'''


def kopf(titel):
    return [
        '# Grenzwacht – Ork-Späher: Waffe (%s) – Agent ORK-WAFFE. ERZEUGT von waffe_gen.py, nicht von Hand ändern.' % titel,
        '# Teile: schwert (grob geschmiedetes Kurzschwert, starr an hand_r), rumpf_schild (Rundschild auf dem Rücken, starr an brust).',
        '# Koordinaten: Meter, Sculta Z oben, Figur schaut nach −Y, linke Körperseite = +X (Ork-Vertrag).',
        '# Schwert: Griffmitte %s, Klingenrichtung %s, Spitze %.3f m ab Griffmitte.' % (P3([GRIFF]), P3([KLINGE]), KL_LAENGE),
        '# Schild: Ø %.2f m, Mitte %s, Oberkante %.0f° zum Körper geneigt, 15 mm vor dem Rücken (frei in allen Ork-Clips).' % (0.46 * SCHILD_SKALA, P3([SCHILD_MITTE]), SCHILD_NEIGUNG),
        '']


def skript(hq):
    L = kopf('Hochqualität' if hq else 'Spielfassung') + [MATERIAL]
    L += schwert_hq() if hq else schwert_spiel()
    if hq:
        sl, _ = schild_hq(); L += sl
    else:
        L += schild_spiel()
    L.append('rumpf_schild = _schild_lokal | scale(%s) | %s | smooth(40) | pivot((%s, %s, %s))' % (f(SCHILD_SKALA), schild_lage_text(), f(G['brust'][0]), f(G['brust'][1]), f(G['brust'][2])))
    return '\n'.join(L) + '\n'


def bauen(name, text, ziel):
    pfad = os.path.join(HIER, name + '.sculta')
    open(pfad, 'w').write(text)
    if '--nur-skript' in sys.argv: return
    tmp = tempfile.mkdtemp()
    out = os.path.join(tmp, name + '.glb')
    r = subprocess.run([SCULTA, 'eval', '--strict', '--scene', '--out', out, pfad], capture_output=True, text=True)
    print('\n'.join(l for l in (r.stdout + r.stderr).splitlines() if l.startswith('- ') or 'ERR' in l or 'rror' in l))
    if r.returncode != 0 or not os.path.exists(out): sys.exit('Fehler beim Bau von ' + name)
    shutil.move(out, os.path.join(HIER, ziel))         # fertiges GLB erst am Schluss ersetzen


if __name__ == '__main__':
    bauen('waffe1', skript(True), 'waffe1.glb')
    bauen('waffe1_spiel', skript(False), 'waffe1_spiel.glb')
    # Werte für den Bericht / die Animation (Sculta- und three.js-Koordinaten)
    t = lambda v: [v[0], v[2], -v[1]]
    print(json.dumps({'griff_sculta': [round(x, 4) for x in GRIFF], 'klinge_sculta': [round(x, 4) for x in KLINGE],
                      'griff_three': [round(x, 4) for x in t(GRIFF)], 'klinge_three': [round(x, 4) for x in t(KLINGE)],
                      'klingenlaenge': KL_LAENGE}))
