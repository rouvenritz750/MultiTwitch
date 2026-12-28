#!/usr/bin/env python3
# Grenzwacht – Zwergen-Armbrustschützen: Waffen aller drei Stufen (Agent WAFFE).
# Erzeugt waffe<N>.sculta, baut daraus mit Sculta waffe<N>.glb und setzt die Punktfarben (waffe_farbe.py).
#   python3 turm/modelle/zwerg/waffe_gen.py [1|2|3 …] [--nur-skript] [--messen]      (Programm über SCULTA=…/sculta)
# Teile: armbrust, armbrust_beschlag, armbrust_buegel_l/r, armbrust_nuss, armbrust_abzug, armbrust_runen (ab Stufe 2), pfeil,
#        becken_bolzentasche, Stufe 1 rumpf_spitzhacke, Stufe 2 becken_anhaenger_axt.
# Rahmen der Armbrust: x links, y oben, z Schussrichtung, Ursprung = Nuss (Vertrag 2.6). rot(90, 0, 0) legt ihn in den
# Sculta-Raum (Z oben), in der GLB kommen dieselben Zahlen (x, y, z) wieder heraus.
# Tasche, Hacke und Axt stehen in Körperkoordinaten (Sculta: Z oben, Blick −Y, links +X).
# Alle Formen sind eigene Entwürfe; Unregelmäßigkeiten kommen aus festem Rauschen (jeder Lauf ergibt dasselbe).
import json, math, os, re, struct, subprocess, sys, tempfile, shutil
sys.dont_write_bytecode = True
HIER = os.path.dirname(os.path.abspath(__file__))
sys.path[:0] = [HIER, os.path.join(HIER, '..', 'projektile')]
import runen

SCULTA = os.environ.get('SCULTA', '/home/user/sculta/sculta-main/target/release/sculta')
sin, cos, pi, sqrt = math.sin, math.cos, math.pi, math.sqrt


# ================================================================== Hilfen
def f(v): return ('%.6f' % v).rstrip('0').rstrip('.') if abs(v) >= 5e-7 else '0'
def P2(p): return '[' + ', '.join('(%s, %s)' % (f(x), f(y)) for x, y in p) + ']'
def P3(p): return '[' + ', '.join('(%s, %s, %s)' % (f(x), f(y), f(z)) for x, y, z in p) + ']'
def add(a, b): return tuple(x + y for x, y in zip(a, b))
def sub(a, b): return tuple(x - y for x, y in zip(a, b))
def mul(a, s): return tuple(x * s for x in a)
def dot(a, b): return sum(x * y for x, y in zip(a, b))
def cross(a, b): return (a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0])
def norm(a): return mul(a, 1 / (sqrt(dot(a, a)) or 1))
def misch(a, b, t): return a + (b - a) * t
def fr(a): return a - math.floor(a)
def sgn(v): return 1 if v >= 0 else -1


def ccw(p):
    a = sum(p[i][0] * p[(i + 1) % len(p)][1] - p[(i + 1) % len(p)][0] * p[i][1] for i in range(len(p)))
    return p if a > 0 else p[::-1]


def _h(i, j, k, s):
    n = (i * 374761393 + j * 668265263 + k * 1440662683 + s * 144665 + 1013904223) & 0xffffffff
    n = ((n ^ (n >> 13)) * 1274126177) & 0xffffffff
    return ((n ^ (n >> 16)) & 0xffff) / 32767.5 - 1.0


def noise(x, y=0.0, z=0.0, s=0):
    xi, yi, zi = math.floor(x), math.floor(y), math.floor(z); w = lambda t: t * t * (3 - 2 * t); u, v, q = w(x - xi), w(y - yi), w(z - zi)
    l = lambda p, r, t: p + (r - p) * t; h = lambda a, b, c: _h(xi + a, yi + b, zi + c, s)
    return l(l(l(h(0, 0, 0), h(1, 0, 0), u), l(h(0, 1, 0), h(1, 1, 0), u), v), l(l(h(0, 0, 1), h(1, 0, 1), u), l(h(0, 1, 1), h(1, 1, 1), u), v), q)


def kurve(tab):
    """glatte Kurve durch (x, y)-Stützstellen ohne Überschwinger (PCHIP)"""
    X = [a for a, _ in tab]; Y = [b for _, b in tab]; n = len(X)
    h = [X[i + 1] - X[i] for i in range(n - 1)]; d = [(Y[i + 1] - Y[i]) / h[i] for i in range(n - 1)]
    m = [d[0]] + [0 if d[i - 1] * d[i] <= 0 else (3 * (h[i - 1] + h[i])) / ((2 * h[i] + h[i - 1]) / d[i - 1] + (h[i] + 2 * h[i - 1]) / d[i]) for i in range(1, n - 1)] + [d[-1]]

    def g(x):
        if x <= X[0]: return Y[0]
        if x >= X[-1]: return Y[-1]
        i = max(k for k in range(n - 1) if X[k] <= x); t = (x - X[i]) / h[i]; t2, t3 = t * t, t * t * t
        return (2 * t3 - 3 * t2 + 1) * Y[i] + (t3 - 2 * t2 + t) * h[i] * m[i] + (-2 * t3 + 3 * t2) * Y[i + 1] + (t3 - t2) * h[i] * m[i + 1]
    return g


def rund(p, n, zu=False):
    """Punktfolge durch Catmull-Rom verfeinert (n Schritte je Strecke)"""
    out = []; m = len(p); q = (lambda i: p[i % m]) if zu else (lambda i: p[max(0, min(m - 1, i))])
    for i in range(m if zu else m - 1):
        a, b, c, d = q(i - 1), q(i), q(i + 1), q(i + 2)
        for k in range(n):
            t = k / n; out.append(tuple(0.5 * (2 * b[j] + (c[j] - a[j]) * t + (2 * a[j] - 5 * b[j] + 4 * c[j] - d[j]) * t * t + (3 * b[j] - a[j] - 3 * c[j] + d[j]) * t ** 3) for j in range(len(b))))
    return out if zu else out + [p[-1]]


def gerundet(p, R, n=2):
    """Streckenzug mit ausgerundeten Ecken (Halbmesser höchstens R, n Schritte je Ecke)"""
    out = [p[0]]; n0 = n
    for a, b, c in zip(p, p[1:], p[2:]):
        u, v = sub(a, b), sub(c, b); lu, lv = sqrt(dot(u, u)), sqrt(dot(v, v)); u, v = mul(u, 1 / lu), mul(v, 1 / lv); w = math.acos(max(-1, min(1, dot(u, v))))
        if w > pi - 0.05: out.append(b); continue
        n = n0 if w < 2.2 else 1; d = min(R / math.tan(w / 2), 0.46 * lu, 0.46 * lv); P0, P1 = add(b, mul(u, d)), add(b, mul(v, d))
        out += [add(add(mul(P0, (1 - t) ** 2), mul(b, 2 * t * (1 - t))), mul(P1, t * t)) for t in [k / n for k in range(n + 1)]]
    return out + [p[-1]]


# ------------------------------------------------------------------ Netze (facets)
def netz(P, F):
    v = 0
    for t in F:
        for i in range(1, len(t) - 1): v += dot(P[t[0]], cross(P[t[i]], P[t[i + 1]]))
    if v < 0: F = [t[::-1] for t in F]
    return 'facets(points=[%s], faces=[%s])' % (','.join('(%s,%s,%s)' % (f(x), f(y), f(z)) for x, y, z in P), ','.join('[%s]' % ','.join(map(str, t)) for t in F))


def ringnetz(R, zu=False, kappe='n'):
    """Netz aus gleich langen Punktringen; zu = Ringe im Kreis geschlossen; kappe 'n' = ebene Vielecke, 'f' = Fächer"""
    n = len(R[0]); P = [p for r in R for p in r]; m = len(R); F = []
    for i in range(m if zu else m - 1):
        a, b = i * n, ((i + 1) % m) * n
        F += [[a + k, a + (k + 1) % n, b + (k + 1) % n, b + k] for k in range(n)]
    if not zu:
        for r, vz in ((0, -1), (m - 1, 1)):
            g = [r * n + k for k in range(n)]
            if kappe == 'n': F.append(g if vz > 0 else g[::-1])
            else:
                c = len(P); P = P + [tuple(sum(P[i][j] for i in g) / n for j in range(3))]
                F += [[g[k], g[(k + 1) % n], c] if vz > 0 else [g[(k + 1) % n], g[k], c] for k in range(n)]
    return netz(P, F)


def ziehen(pfad, profil, up=(0, 1, 0), zu=False, kappe='n'):
    """Querschnitt profil(i) → [(a, b), …] entlang pfad; b zeigt nach up, a quer dazu"""
    R = []; m = len(pfad); mit = up is None; vor = (0.31, 0.83, 0.47)                        # up=None: Querschnitt verdrehungsfrei mitführen
    for i, p in enumerate(pfad):
        t = norm(sub(pfad[(i + 1) % m], pfad[i - 1])) if zu else norm(sub(pfad[min(m - 1, i + 1)], pfad[max(0, i - 1)]))
        if mit: up = vor = norm(sub(vor, mul(t, dot(vor, t))))
        u = up(i) if callable(up) else up; a = norm(cross(u, t)); b = norm(cross(t, a))
        R.append([add(p, add(mul(a, x), mul(b, y))) for x, y in profil(i)])
    return ringnetz(R, zu, kappe)


def kreis(r, n, dreh=0.0, rb=None): return [(r * cos(dreh + 2 * pi * k / n), (rb or r) * sin(dreh + 2 * pi * k / n)) for k in range(n)]


def kasten(a, b, c, n=1):
    """Rechteck 2a × 2b mit gebrochenen (n = 1) oder gerundeten Kanten c, gegen den Uhrzeigersinn"""
    out = []
    for sx, sy, w in ((1, -1, -90), (1, 1, 0), (-1, 1, 90), (-1, -1, 180)):
        for k in range(n + 1): q = math.radians(w + 90 * k / max(n, 1)); out.append((sx * (a - c) + c * cos(q), sy * (b - c) + c * sin(q)))
    return out


def platte(umriss, d, fase, abb, unten=0.0004, rand=None):
    """dünnes Blech: Umriss (u, v), Dicke d, oben umlaufend gebrochene Kante; abb(u, v, h) → Punkt"""
    U = ccw(umriss); n = len(U); In = []
    for i in range(n):
        a, b, c = U[i - 1], U[i], U[(i + 1) % n]; e = norm((b[0] - a[0], b[1] - a[1])); g = norm((c[0] - b[0], c[1] - b[1]))
        na, nb = (-e[1], e[0]), (-g[1], g[0]); k = fase / (1 + na[0] * nb[0] + na[1] * nb[1]); In.append((b[0] + (na[0] + nb[0]) * k, b[1] + (na[1] + nb[1]) * k))
    return ringnetz([[abb(u, v, -unten) for u, v in U], [abb(u, v, d - 0.7 * fase) for u, v in U], [abb(u, v, d) for u, v in In]])


def blech(umriss, d, fase, abb, schritt=0.007, beule=0.0002, seed=0, ringe=(0.70, 0.36), unten=0.0004):
    """gehämmertes Blech: Kanten fein geteilt, innen Ringe zur Mitte mit flachen Dellen; Umriss muss von der Mitte aus sichtbar sein"""
    U = []; E = ccw(umriss)
    for a, b in zip(E, E[1:] + E[:1]):
        n = max(1, round(math.hypot(b[0] - a[0], b[1] - a[1]) / schritt)); U += [(misch(a[0], b[0], k / n), misch(a[1], b[1], k / n)) for k in range(n)]
    n = len(U); In = []; mu, mv = (min(u for u, _ in U) + max(u for u, _ in U)) / 2, (min(v for _, v in U) + max(v for _, v in U)) / 2
    for i in range(n):
        a, b, c = U[i - 1], U[i], U[(i + 1) % n]; e = norm((b[0] - a[0], b[1] - a[1])); g = norm((c[0] - b[0], c[1] - b[1]))
        na, nb = (-e[1], e[0]), (-g[1], g[0]); k = fase / max(0.35, 1 + na[0] * nb[0] + na[1] * nb[1]); In.append((b[0] + (na[0] + nb[0]) * k, b[1] + (na[1] + nb[1]) * k))
    h = lambda u, v: d - beule * (0.5 + 0.5 * noise(u * 150, v * 150, seed, 71)) - 0.6 * beule * abs(noise(u * 60, v * 60, seed, 72))
    R = [[abb(u, v, -unten) for u, v in U], [abb(u, v, d - 0.8 * fase) for u, v in U], [abb(u, v, h(u, v)) for u, v in In]]
    for k in ringe: R.append([abb(mu + (u - mu) * k, mv + (v - mv) * k, h(mu + (u - mu) * k, mv + (v - mv) * k)) for u, v in In])
    m = len(R); P = [p for x in R for p in x]; F = [[(i) * n + k, i * n + (k + 1) % n, (i + 1) * n + (k + 1) % n, (i + 1) * n + k] for i in range(m - 1) for k in range(n)]
    F.append(list(range(n))[::-1]); c = len(P); P.append(abb(mu, mv, h(mu, mv))); F += [[(m - 1) * n + k, (m - 1) * n + (k + 1) % n, c] for k in range(n)]
    return netz(P, F)


def linse(rand, n, tief):
    """flache Einlage: Vieleck auf der Oberfläche, darunter eine Spitze ins Material (10 Dreiecke je Kerbe)"""
    c = mul(rand[0], 0)
    for p in rand: c = add(c, mul(p, 1 / len(rand)))
    m = len(rand); return netz(rand + [sub(c, mul(n, tief))], [[0, k, k + 1] for k in range(1, m - 1)] + [[(k + 1) % m, k, m] for k in range(m)])


def einlage(polys, abb, hoch=0.0003, tief=0.0010):
    """Zeichen als Einlage auf einer Fläche: abb(u, v) → (Punkt, Normale)"""
    out = []
    for p in polys: q = [abb(*x) for x in p]; n = norm(add(add(q[0][1], q[len(q) // 2][1]), q[1][1])); out.append(linse([add(a, mul(b, hoch)) for a, b in q], n, tief))
    return out


def flanke(s, zm, ym, b):
    """Schreibfläche auf der Säule: links liest man von der Spitze zum Kolben, rechts umgekehrt"""
    def abb(u, v): z = zm - s * (u - b / 2); return saeule_rand(z, ym + v, s, 0.6 * _RAU[0])
    return abb


def faden(s, P, w=0.00045, hoch=0.0003, tief=0.0009):
    """eingelegter Draht auf der Flanke entlang P = [(z, y), …], an den Enden spitz"""
    R = []
    for i, (z, y) in enumerate(P):
        a, b = P[max(0, i - 1)], P[min(len(P) - 1, i + 1)]; l = math.hypot(b[0] - a[0], b[1] - a[1]); nz, ny = -(b[1] - a[1]) / l, (b[0] - a[0]) / l; k = 0.15 if i in (0, len(P) - 1) else 1.0; q = []
        for o, h in ((w * k, hoch), (-w * k, hoch), (0, -tief * k)): p, n = saeule_rand(z + nz * o, y + ny * o, s, 0.6 * _RAU[0]); q.append(add(p, mul(n, h)))
        R.append(q)
    return ringnetz(R)


def nagel(p, n, r, h, eck=7, dreh=0.3):
    """flach gewölbter Nagelkopf auf Punkt p mit Richtung n"""
    n = norm(n); a = norm(cross(n, (0.3, 0.9, 0.2) if abs(n[1]) < 0.9 else (1, 0, 0))); b = cross(n, a)
    ring = lambda rr, hh: [add(add(p, mul(n, hh)), add(mul(a, x), mul(b, y))) for x, y in kreis(rr, eck, dreh)]
    return ringnetz([ring(r, -0.0004), ring(r, 0.25 * h), ring(0.55 * r, h)])


def teile_zeilen(name, stuecke, drehpunkt, welt='', winkel=38):
    """jedes Stück wird ein eigener Sculta-Körper; waffe_farbe.verbinden() hängt „name__k“ nach dem Export an „name“.
    So bleiben eng aneinanderliegende Schnüre, Nägel und Bänder saubere Netze ohne tausende Schnittkanten."""
    return ['%s%s = %s%s | smooth(%g) | pivot((%s))' % (name, '__%d' % k if k else '', x, ' | ' + welt if welt else '', 100 if re.search(r'(schnur|sehnemat)\(\)$', x) else winkel, ', '.join(map(f, drehpunkt))) for k, x in enumerate(stuecke)]


WELT = 'rot(90, 0, 0)'                         # Armbrust-Rahmen → Sculta
SEITE = 'rot(0, -90, 0)'                       # Umriss (z, y) → quer nach x gezogen


# ================================================================== Punkte aus dem Vertrag 2.6 (alle Stufen gleich)
KERBE = (0.290, 0.0, 0.150)
BUEGEL_Y, BUEGEL_Z = -0.026, 0.255
NUSS_Y, NUSS_Z, NUSS_R, NUSS_B = -0.014, 0.004, 0.0175, 0.0146     # Achse (y, z), Halbmesser, halbe Breite
ABZUG0, ABZUG1 = (-0.030, -0.030), (-0.065, -0.160)                # (y, z) Drehpunkt und Ende
KOLBEN_Z = -0.300
RA = 0.4530                                                        # Halbmesser des Bügelbogens in Ruhe
STEIG_Y, STEIG_B, STEIG_V = -0.025, 0.0725, 0.350                  # Ebene, halbe Innenbreite, Innenkante vorn
VORN = 0.2478                                                      # Stirn der Säule, hier liegt der Bügel an
LOCH_Z, LOCH_Y = 0.2150, -0.0300                                   # Querloch für die Bindung

# ================================================================== Säule
def eckig(tab, e=0.0012):
    """Kurve mit klaren Knicken: gerade Stücke, jeder Knick nur auf ±e ausgerundet (mit dem Beitel gestochene Fasen)"""
    K = [tab[0]]
    for (x0, y0), (x1, y1), (x2, y2) in zip(tab, tab[1:], tab[2:]):
        K += [(x1 - e, y1 - (y1 - y0) / (x1 - x0) * e), (x1 + e, y1 + (y2 - y1) / (x2 - x1) * e)]
    K.append(tab[-1])

    def g(x):
        if x <= K[0][0]: return K[0][1]
        for (x0, y0), (x1, y1) in zip(K, K[1:]):
            if x <= x1: return y0 + (y1 - y0) * (x - x0) / (x1 - x0)
        return K[-1][1]
    return g


KNICK = (-0.262, -0.218, -0.0760, -0.0520, 0.1845, 0.1985)                                       # Stellen mit gestochenen Kanten (dort liegen Ringe)
# Kolben je Stufe: die Mitte am Ende bleibt bei y −0,030 (Vertrag), nach oben und unten lädt er mit jeder Stufe weiter aus
KOLBEN = {1: dict(o=0.0005, o2=0.0005, u=-0.0605, u2=-0.0600, b=0.0218, b2=0.0212), 2: dict(o=0.0090, o2=0.0036, u=-0.0690, u2=-0.0630, b=0.0232, b2=0.0212), 3: dict(o=0.0165, o2=0.0062, u=-0.0765, u2=-0.0655, b=0.0242, b2=0.0212)}


def form(nr):
    global oben, _u2, _b2, buegel_h, buegel_d, BPFAD, STUFE
    STUFE = nr; k = KOLBEN[nr]
    oben = kurve([(-0.300, k['o']), (-0.262, k['o2']), (-0.215, -0.0010), (-0.12, -0.0060), (-0.06, -0.0085), (0.262, -0.0085)])
    _u2 = eckig([(-0.300, k['u']), (-0.262, k['u2']), (-0.218, -0.0492), (-0.20, -0.0470)]); _b2 = eckig([(-0.300, k['b']), (-0.262, k['b2']), (-0.218, 0.0180), (-0.20, 0.0174)])
    buegel_h, buegel_d, BPFAD = buegel_form(nr)


_u1 = kurve([(-0.218, -0.0492), (-0.16, -0.0440), (-0.115, -0.0432), (-0.076, -0.0452)]); _u3 = eckig([(-0.09, -0.0445), (-0.0760, -0.0452), (-0.0520, -0.0556), (0.10, -0.0552), (0.1845, -0.0545), (0.262, -0.0520)])
unten = lambda z: _u2(z) if z < -0.2165 else _u3(z) if z > -0.0775 else _u1(z)
_b1 = kurve([(-0.218, 0.0180), (-0.17, 0.0168), (-0.12, 0.0165), (-0.076, 0.0172)]); _b3 = eckig([(-0.09, 0.0170), (-0.0760, 0.0172), (-0.0520, 0.0223), (0.1845, 0.0223), (0.1985, 0.0164), (0.206, 0.0156), (0.262, 0.0154)])
breit = lambda z: _b2(z) if z < -0.2165 else _b3(z) if z > -0.0775 else _b1(z)
r_ob = kurve([(-0.300, 0.0065), (-0.225, 0.0075), (-0.12, 0.0095), (-0.075, 0.0080), (-0.052, 0.0035), (0.262, 0.0030)])
r_un = kurve([(-0.300, 0.0085), (-0.225, 0.0090), (-0.12, 0.0105), (0.176, 0.0095), (0.20, 0.0060), (0.262, 0.0050)])
fase = kurve([(-0.300, 1.0), (-0.226, 1.0), (-0.200, 0.0), (0.262, 0.0)])                          # 1 = gerade Fase statt Rundung (Kolben)
dach = kurve([(-0.300, 0.0), (-0.075, 0.0), (-0.052, 0.43), (0.262, 0.43)])                       # Neigung der Oberseite nach außen
rille = kurve([(-0.300, 0.0), (0.024, 0.0), (0.030, 0.0016), (0.262, 0.0018)])                    # Bolzenrille


def saeule_quer(z, plus=0.0):
    """Querschnitt der Säule bei z gegen den Uhrzeigersinn (x, y), beginnend unten Mitte; 38 Punkte"""
    b, o, u, ro, ru, k, g, fa = breit(z) + plus, oben(z) + plus, unten(z) - plus, r_ob(z), r_un(z), dach(z), rille(z), fase(z)
    top = lambda x: o - k * max(0, x - 0.0085)
    def ecke(p, q, m, r, a0):                                                                       # Rundung von p nach q, bei fa = 1 gerade
        e = []
        for i in range(5):
            w = a0 + pi / 8 * i; rx, ry = m[0] + r * cos(w), m[1] + r * sin(w); t = (0.0, 0.06, 0.5, 0.94, 1.0)[i]; e.append((misch(rx, misch(p[0], q[0], t), fa), misch(ry, misch(p[1], q[1], t), fa)))
        return e
    h = [(0, u), (0.5 * (b - ru), u)] + ecke((b - ru, u), (b, u + ru), (b - ru, u + ru), ru, -pi / 2)
    y1 = top(b - ro); s0, s1 = u + ru, y1 - ro
    h += [(b, misch(s0, s1, t)) for t in (1 / 6, 1 / 3, 1 / 2, 2 / 3, 5 / 6)]
    h += ecke((b, y1 - ro), (b - ro, y1), (b - ro, y1 - ro), ro, 0.0)
    h += [(0.0088 if b - ro > 0.0092 else 0.8 * (b - ro), top(0.0088)), (0.0050, o), (0.0, o - g)]
    return h + [(-x, y) for x, y in h[-2:0:-1]]


def saeule_rand(z, y, seite, plus=0.0):
    """Punkt und Normale auf der Säulenflanke (für Zeichen, Nägel, Maserung)"""
    q = saeule_quer(z, plus); q = [(abs(x), v) for x, v in q[1:19]]
    for (x0, y0), (x1, y1) in zip(q, q[1:]):
        if min(y0, y1) <= y <= max(y0, y1) and y0 != y1:
            t = (y - y0) / (y1 - y0); x = x0 + (x1 - x0) * t; n = norm((y1 - y0, -(x1 - x0), 0)); return (seite * x, y, z), (seite * n[0], n[1], 0)
    return (seite * breit(z), y, z), (seite, 0, 0)


def saeule(st):
    L = []; grob = st['rau']
    zs = {-0.2968, -0.2950, 0.2620, 0.2612, 0.2560, 0.2060} | {round(k + v, 5) for k in KNICK for v in (-0.0013, 0.0013)}
    for i in range(32):
        z = round(-0.285 + 0.0170 * i, 5)
        if min(abs(z - q) for q in zs) > 0.0050: zs.add(z)
    zs = sorted(zs)
    R = []
    for z in zs:
        q = saeule_quer(z); my = (oben(z) + unten(z)) / 2; k = 0.93 if z == zs[0] else 1.0
        w = []
        for i, (x, y) in enumerate(q):
            d = grob * (noise(x * 90, y * 90, z * 22, 3) * 0.7 + noise(x * 210, y * 210, z * 40, 5) * 0.3); l = math.hypot(x, y - my) or 1
            if abs(x) < 0.012 and y > my and z > -0.05: d *= 0.2
            w.append((x * (1 + d / l) * (0.985 if z in (zs[0], zs[-1]) else 1), my + (y - my) * (1 + d / l) * (0.985 if z in (zs[0], zs[-1]) else 1), z))
        R.append(w)
    L.append('_s0 = %s | holz()' % ringnetz(R))
    L.append('_topf = cyl(%s, %s, segs=40) | rot(0, 90, 0) | move(0, %s, %s) | innen()' % (f(NUSS_R + 0.0006), f(2 * NUSS_B + 0.0010), f(NUSS_Y), f(NUSS_Z)))
    schlitz = [(-0.172, -0.075), (-0.172, -0.0385), (-0.150, -0.0365), (-0.060, -0.0225), (0.004, -0.0225), (0.004, -0.0365), (-0.030, -0.0382), (-0.046, -0.0425), (-0.062, -0.0482), (-0.068, -0.075)]
    L.append('_schlitz = extrude2d(%s, -0.0056, 0.0056) | %s | innen()' % (P2(ccw(schlitz)), SEITE))
    loch = [(z, y) for z, y in [(LOCH_Z + a, LOCH_Y + b) for a, b in kasten(0.0052, 0.0135, 0.0040, 2)]]
    L.append('_loch = extrude2d(%s, -0.03, 0.03) | %s | innen()' % (P2(ccw(loch)), SEITE))
    L.append('_sattel = box(0.06, 0.06, 0.03) | move(0, %s, %s) | holz()' % (f(BUEGEL_Y - buegel_h(0) - 0.0012 + 0.030), f(VORN + 0.015)))       # Bügelsitz: unten bleibt eine Lippe stehen
    if st['nr'] == 3: L.append('_huelse = box(0.06, 0.03, 0.05) | move(0, %s, %s) | holz()' % (f(-0.0121 + 0.015), f(0.2310 + 0.025)))        # Platz für die dicke Hülse des Runenbolzens
    if st['nr'] == 1: L += kerbschnitt(st)
    L.append('_s1 = _s0 | cut(_topf) | cut(_schlitz) | cut(_loch) | cut(_sattel)' + {1: ' | cut(_schnitt)', 2: '', 3: ' | cut(_huelse)'}[st['nr']])
    return L


def kerbschnitt(st):
    """Kerbschnitt am Kolben: Zickzack aus dreieckigen Spänen zwischen zwei geraden Rillen (mit dem Messer gestochen)"""
    T = []; n = 5; z0, z1 = -0.2880, -0.2340; w = (z1 - z0) / n; g = 0.0011
    for s in (1, -1):
        mitte = lambda z: misch(unten(z) + r_un(z), oben(z) - r_ob(z), 0.5); x = lambda z: s * breit(z)
        def span(D, tief):                                                                      # D = drei Ecken (z, y) auf der Flanke
            c = (sum(p[0] for p in D) / 3, sum(p[1] for p in D) / 3); k = 1 + 0.0010 / tief
            T.append(netz([(x(c[0]) - s * tief, c[1], c[0])] + [(x(p[0]) + s * 0.0010, c[1] + (p[1] - c[1]) * k, c[0] + (p[0] - c[0]) * k) for p in D], [[0, 1, 2], [0, 2, 3], [0, 3, 1], [1, 3, 2]]))
        for i in range(n):
            a = z0 + w * i; h = 0.0070 + 0.0014 * (1 - i / n)
            span([(a + g, mitte(a) - h), (a + w - g, mitte(a) - h), (a + w / 2, mitte(a) + h - 0.0022)], 0.0013)
            if i < n - 1: span([(a + w / 2 + g, mitte(a) + h), (a + 1.5 * w - g, mitte(a) + h), (a + w, mitte(a) - h + 0.0022)], 0.0013)
        for vz in (-1, 1):
            P = [(z0 - 0.0015, 0.3), (z0 + 0.004, 1), (z1 - 0.004, 1), (z1 + 0.0015, 0.3)]; R = []
            for z, k in P: y = mitte(z) + vz * (0.0098 + 0.0014 * (z1 - z) / (z1 - z0)); R.append([(x(z) - s * 0.0009 * k, y, z), (x(z) + s * 0.0008, y - 0.0014, z), (x(z) + s * 0.0008, y + 0.0014, z)])
            T.append(ringnetz(R))
    return ['_schnitt = [%s] | schnittholz()' % ',\n  '.join(T)]


def band(z0, z1, d=0.0012):
    """Eisenband um die Säule"""
    e = 0.0006; q = [saeule_quer(z0, -0.0004), saeule_quer(z0 + e, d), saeule_quer(z1 - e, d), saeule_quer(z1, -0.0004)]; z = [z0, z0 + e, z1 - e, z1]
    return '%s | zier()' % ringnetz([[(*q[i][k], z[i]) for i in range(4)] for k in range(len(q[0]))], zu=True)


def weichstufe(t): t = min(1, max(0, t)); return t * t * (3 - 2 * t)


def fasern(n, seed, laenge=(0.045, 0.115)):
    """feine dunkle Holzporen: flache Spindeln hauchdünn über den Flanken, der Oberfläche folgend; jede in ihrer eigenen Bahn"""
    out = []; bahnen = 13; felder = 4
    plan = []
    for i in range(n):                                                                           # Griff und Kolben
        k = (i * 23 + seed) % (2 * bahnen * felder); s = 1 if k % 2 else -1; k //= 2; bahn, feld = k % bahnen, k // bahnen
        a, b, c, d = [fr(0.5 + 0.5 * _h(i, k, seed, 77)) for k in range(4)]; l = misch(laenge[0], laenge[1], a)
        if feld < 2: plan.append((s, bahn, -0.288 + 0.117 * feld + (0.115 - l) * b, l, c, d))
    for s in (1, -1):                                                                            # Vorderteil: über und unter Schlossblech und Zeichen, dazwischen frei
        for z0, B in ((-0.048, (0, 1, 11, 12)), (0.0060, (0, 1, 11, 12)), (0.0500, (3, 5, 6, 8, 9)), (0.0900, (0, 1, 11, 12)), (0.1350, (0, 2, 11)), (0.1500, (4, 6, 7, 9))):
            for bahn in B:
                a, b, c, d = [fr(0.5 + 0.5 * _h(int(z0 * 1e4) + 700, bahn + 20 * (s + 1), seed, 91 + k)) for k in range(4)]; frei = {0.0500: 0.040, 0.1500: 0.028, 0.0900: 0.044, 0.1350: 0.044}.get(z0, 0.050); l = frei * misch(0.62, 0.98, a)
                if a + 0.6 * b < 0.42: continue
                plan.append((s, bahn, z0 + (frei - l) * b, l, c, d))
    for i, (s, bahn, z0, l, c, d) in enumerate(plan[::2] if STUFE == 3 else plan):
        w = 0.00017 + 0.00018 * d; m = max(3, round(l / 0.024)); Pk = []; Fl = []                   # dreikantige Spindel: außen flach, die dritte Kante liegt im Holz
        for k in range(m + 1):
            z = z0 + l * k / m; uu, oo = unten(z) + 0.55 * r_un(z), oben(z) - 0.7 * r_ob(z) - 0.002 - 0.0022 * weichstufe((z + 0.075) / 0.023); y = misch(uu, oo, (bahn + 0.5 + 0.5 * (c - 0.5)) / bahnen) + 0.0005 * sin(9 * k / m + i); e = w * (0.15 + 0.85 * sin(pi * k / m)); g = st_rau(s, y, z)
            for dy, h in ((0, 0.00006),) if k in (0, m) else ((e, 0.00014), (-e, 0.00014), (0, -0.00040)):
                p, nn = saeule_rand(z, y + dy, s); Pk.append(add(p, mul(nn, g + h)))
        ring = lambda k: [0] * 3 if k == 0 else [3 * m - 2] * 3 if k == m else [3 * k - 2, 3 * k - 1, 3 * k]
        for k in range(m):
            A, B = ring(k), ring(k + 1)
            for q in range(3):
                t = [A[q], B[q], B[(q + 1) % 3], A[(q + 1) % 3]]; t = [x for n_, x in enumerate(t) if x != t[n_ - 1]]; Fl.append(t if s > 0 else t[::-1])
        for t in [t for t in Fl if len(t) == 4]: Fl.remove(t); Fl += [t[:3], [t[0], t[2], t[3]]]
        out.append(netz(Pk, Fl))
    return ['_fasern = [%s] | pore()' % ',\n  '.join(out)]


_RAU = [0.0]
def saeule_um(z, a, s, plus=0.0):
    """Punkt und Normale auf dem Umfang der Säule: a = 0 unten Mitte … 1 oben Mitte"""
    q = saeule_quer(z, plus)[:20]; L = [0.0]
    for (x0, y0), (x1, y1) in zip(q, q[1:]): L.append(L[-1] + math.hypot(x1 - x0, y1 - y0))
    w = a * L[-1]; i = max(k for k in range(len(q) - 1) if L[k] <= w); t = (w - L[i]) / (L[i + 1] - L[i]); (x0, y0), (x1, y1) = q[i], q[i + 1]; n = norm((y1 - y0, -(x1 - x0), 0))
    return (s * misch(x0, x1, t), misch(y0, y1, t), z), (s * n[0], n[1], 0)


def spiegel(seed):
    """helle Spiegel und Jahrringstreifen der Mooreiche: schmale Spindeln rundum, auch auf der Oberseite; frei bleiben Beschläge und Schrift"""
    out = []; k = 0
    for s in (1, -1):
        for z0, z1, B in ((-0.206, -0.083, (0.21, 0.28, 0.36, 0.44, 0.52, 0.60, 0.68, 0.76, 0.84, 0.92)), (-0.078, -0.020, (0.62, 0.70, 0.78, 0.86, 0.94)), (0.026, 0.168, (0.17, 0.24, 0.80, 0.87, 0.94)), (-0.276, -0.222, (0.07, 0.20, 0.34, 0.65, 0.80, 0.93))):
            for a0 in B:
                k += 1; a, b, c, d = [fr(0.5 + 0.5 * _h(k, i, seed, 57)) for i in range(4)]; l = (z1 - z0) * misch(0.50, 0.96, a); za = z0 + (z1 - z0 - l) * b; m = max(3, round(l / 0.028)); w = 0.0030 + 0.0045 * d; Pk = []; Fl = []
                for i in range(m + 1):
                    z = za + l * i / m; e = w * (0.15 + 0.85 * sin(pi * i / m)); u = a0 + 0.018 * (c - 0.5) + 0.010 * sin(5 * i / m + k)
                    for da, h in ((0, 0.00006),) if i in (0, m) else ((e, 0.00012), (-e, 0.00012), (0, -0.00022)): p, nn = saeule_um(z, u + da, s); Pk.append(add(p, mul(nn, st_rau(s, p[1], z) + h)))
                ring = lambda i: [0] * 3 if i == 0 else [3 * m - 2] * 3 if i == m else [3 * i - 2, 3 * i - 1, 3 * i]
                for i in range(m):
                    A, B_ = ring(i), ring(i + 1)
                    for q in range(3):
                        t = [A[q], B_[q], B_[(q + 1) % 3], A[(q + 1) % 3]]; t = [x for n_, x in enumerate(t) if x != t[n_ - 1]]; t = t if s > 0 else t[::-1]; Fl += [t] if len(t) == 3 else [t[:3], [t[0], t[2], t[3]]]
                out.append(netz(Pk, Fl))
    return ['_spiegel = [%s] | spiegel()' % ',\n  '.join(out)]


def st_rau(s, y, z):
    x = s * breit(z); return _RAU[0] * (noise(x * 90, y * 90, z * 22, 3) * 0.7 + noise(x * 210, y * 210, z * 40, 5) * 0.3)


# ================================================================== Nuss und Abzug
def nuss(st):
    b = NUSS_B; r = NUSS_R; L = []
    L.append('_n0 = revolve([(0, %s), (%s, %s), (%s, %s), (%s, %s), (%s, %s), (0, %s)], segs=44) | rot(0, 90, 0) | move(0, %s, %s) | nussmat()' % (f(-b), f(r - 0.0011), f(-b), f(r), f(-b + 0.0011), f(r), f(b - 0.0011), f(r - 0.0011), f(b), f(b), f(NUSS_Y), f(NUSS_Z)))
    sitz = [(-0.03, -0.0118), (-0.0155, -0.0086), (-0.0060, -0.0040), (0.0, -0.0034)] + [(0.0034 * sin(a), -0.0034 * cos(a)) for a in (pi / 6, pi / 3, pi / 2)] + [(0.0030, 0.0020), (0.0018, 0.0040), (0.0018, 0.03), (-0.03, 0.03)]
    L.append('_n1 = extrude2d(%s, -0.03, 0.03) | %s | nussmat()' % (P2(ccw(sitz)), SEITE))
    L.append('_n2 = extrude2d(%s, -0.04, 0.04) | nussmat()' % P2([(-0.0084, -0.0079), (-0.0060, -0.0094), (0.0060, -0.0094), (0.0084, -0.0079), (0.0084, 0.03), (-0.0084, 0.03)]))     # Rinne für den Bolzen zwischen den Fingern
    L.append('_n3 = extrude2d(%s, -0.0062, 0.0062) | %s | innen()' % (P2(ccw([(-0.0075, -0.040), (-0.0075, -0.0278), (-0.0010, -0.0255), (0.0005, -0.040)])), SEITE))                   # Rast für den Abzug
    L.append('armbrust_nuss = _n0 | cut(_n1) | cut(_n2) | cut(_n3) | %s | smooth(32) | pivot((0, %s, %s))' % (WELT, f(-NUSS_Z), f(NUSS_Y)))
    return L


HEBEL = kurve([(-0.160, -0.0650), (-0.154, -0.0652), (-0.140, -0.0634), (-0.115, -0.0565), (-0.085, -0.0478), (-0.060, -0.0402), (-0.030, -0.0300), (-0.004, -0.0275)])


def oval(a, b, n=14, e=0.78):
    """rundes Profil 2a × 2b (e = 1 Ellipse, kleiner = fülliger)"""
    return [(a * sgn(cos(w)) * abs(cos(w)) ** e, b * sgn(sin(w)) * abs(sin(w)) ** e) for w in [2 * pi * (k + 0.5) / n for k in range(n)]]


def abzug(st):
    b = kurve([(-0.160, 0.0042), (-0.150, 0.0052), (-0.120, 0.0042), (-0.045, 0.0039), (-0.004, 0.0040)]); h = kurve([(-0.160, 0.0024), (-0.150, 0.0026), (-0.120, 0.0029), (-0.045, 0.0044), (-0.030, 0.0060), (-0.018, 0.0045), (-0.004, 0.0028)])
    zs = [-0.1600, -0.1597, -0.1588, -0.1572, -0.1545, -0.150, -0.145, -0.139, -0.133, -0.126, -0.119, -0.112, -0.105, -0.097, -0.089, -0.080, -0.071, -0.062, -0.052, -0.043, -0.036, -0.030, -0.024, -0.017, -0.010, -0.004]
    def q(i):
        z = zs[i]; t = min(1, (z + 0.1600) / 0.0055); k = max(0.16, sqrt(max(0, 1 - (1 - t) ** 2))); e = 1 + st['hammer'] * 60 * noise(z * 90, 3, 1, 61); return oval(b(z) * k * e, h(z) * k * e, 14, 0.80)
    return ['armbrust_abzug = %s | abzugmat() | %s | smooth(50) | pivot((0, %s, %s))' % (ziehen([(0, HEBEL(z), z) for z in zs], q), WELT, f(-ABZUG0[1]), f(ABZUG0[0]))]


# ================================================================== Bügel
BUEGEL_VOR = {1: None, 2: kurve([(0, 0), (0.045, 0.0004), (0.13, 0.0065), (0.215, 0.0030), (0.262, -0.0010), (0.290, 0)]), 3: kurve([(0, 0), (0.045, 0.0008), (0.13, 0.0120), (0.215, 0.0060), (0.262, -0.0010), (0.290, 0)])}
SPITZE = {1: [(0.2965, 0.1457), (0.3035, 0.1383)],                                                # über die Kerbe hinaus (x, z), Stufe 2 nach vorn geschwungen, Stufe 3 Widderhorn;
          2: [(0.3030, 0.1484), (0.3170, 0.1535), (0.3300, 0.1655), (0.3380, 0.1830), (0.3390, 0.2020), (0.3330, 0.2200), (0.3225, 0.2335)],      # groß genug für 80 Bildpunkte Figurenhöhe
          3: [(0.3015, 0.1478), (0.3243, 0.1499), (0.3428, 0.1638), (0.3497, 0.1853), (0.3437, 0.2057), (0.3285, 0.2176), (0.3108, 0.2176), (0.2975, 0.2072), (0.2929, 0.1916), (0.2976, 0.1774), (0.3084, 0.1696), (0.3203, 0.1702), (0.3286, 0.1775), (0.3308, 0.1874)]}


def bz(x): return BUEGEL_Z - RA + sqrt(RA * RA - x * x) + (BUEGEL_VOR[STUFE](x) if BUEGEL_VOR[STUFE] else 0)
def by(x): return BUEGEL_Y * (1 - min(1, abs(x) / KERBE[0]) ** 1.15)


def buegel_form(nr):
    """halbe Höhe und halbe Dicke über |x| bis zur Kerbe, dazu die Mittellinie als Punkte (x, y, z, h, d) bis ans Ende der Spitze"""
    g = {1: ([(0, 0.0140), (0.045, 0.0138), (0.15, 0.0112), (0.25, 0.0083), (0.278, 0.0074), (0.2855, 0.0056), (0.290, 0.0043)], [(0, 0.0066), (0.05, 0.0064), (0.20, 0.0046), (0.28, 0.0035), (0.29, 0.0032)]),
         2: ([(0, 0.0152), (0.045, 0.0154), (0.080, 0.0165), (0.16, 0.0132), (0.25, 0.0094), (0.278, 0.0080), (0.2855, 0.0058), (0.290, 0.0044)], [(0, 0.0066), (0.05, 0.0068), (0.20, 0.0050), (0.28, 0.0038), (0.29, 0.0034)]),
         3: ([(0, 0.0140), (0.013, 0.0141), (0.030, 0.0154), (0.045, 0.0166), (0.085, 0.0192), (0.16, 0.0156), (0.25, 0.0104), (0.278, 0.0085), (0.2855, 0.0060), (0.290, 0.0045)], [(0, 0.0068), (0.05, 0.0070), (0.20, 0.0053), (0.28, 0.0040), (0.29, 0.0035)])}[nr]
    h, d = kurve(g[0]), kurve(g[1]); xs = [0, 0.012, 0.026, 0.038] + [0.050 + 0.0122 * i for i in range(19)] + [0.2745, 0.2785, 0.2820, 0.2850, 0.2875, 0.290]
    global STUFE; STUFE = nr; P = [(x, by(x), bz(x), h(x), d(x)) for x in xs]
    # Spitze: nach der Kerbe schwillt der Bügel wieder an und läuft rund aus
    sp = rund([(xs[-2], bz(xs[-2])), (0.290, bz(0.290))] + SPITZE[nr], {1: 3, 2: 3, 3: 3}[nr])[{1: 3, 2: 3, 3: 3}[nr] + 1:]; L = [0.0]; a = (0.290, bz(0.290))
    for p in sp: L.append(L[-1] + math.hypot(p[0] - a[0], p[1] - a[1])); a = p
    T = L[-1]
    if nr == 1: hh, dd = kurve([(0, 0.0043), (0.0045, 0.0058), (0.0085, 0.0068), (0.0115, 0.0063), (T, 0.0050)]), kurve([(0, 0.0032), (0.0085, 0.0034), (T, 0.0028)])
    elif nr == 2: hh, dd = kurve([(0, 0.0044), (0.005, 0.0068), (0.017, 0.0112), (0.048, 0.0086), (T, 0.0019)]), kurve([(0, 0.0034), (0.005, 0.0050), (0.017, 0.0086), (0.048, 0.0068), (T, 0.0017)])
    else: hh, dd = kurve([(0, 0.0045), (0.005, 0.0074), (0.022, 0.0118), (0.070, 0.0112), (0.130, 0.0072), (T, 0.0034)]), kurve([(0, 0.0035), (0.005, 0.0052), (0.024, 0.0092), (0.070, 0.0090), (0.130, 0.0058), (T, 0.0028)])
    for (x, z), l in zip(sp, L[1:]):
        P.append((x, by(x), z, hh(l), dd(l)))
    # runde Kappe am Ende
    (x0, _, z0, _, _), (x1, y1, z1, h1, d1) = P[-2], P[-1]; w = math.hypot(x1 - x0, z1 - z0); u = ((x1 - x0) / w, (z1 - z0) / w); rk = 0.7 * (h1 + d1)
    for t in (0.35, 0.62, 0.83, 0.96, 1.0): k = max(0.10, sqrt(1 - t * t)); P.append((x1 + u[0] * rk * t, y1, z1 + u[1] * rk * t, h1 * k, d1 * k))
    return h, d, P


def buegel_flaeche(x, v, seite=1, plus=0.0):
    """Punkt auf der Vorderseite des Bügels (x ≥ 0 bis zur Kerbe); v = Höhe in m über der Mittellinie"""
    al = math.atan2(bz(x - 0.001) - bz(x + 0.001), 0.002); h = buegel_h(x); d = buegel_d(x) * profil_d(v / h) + plus; return (seite * (x + sin(al) * d), by(x) + v, bz(x) + cos(al) * d), (seite * sin(al), 0, cos(al))


def profil_d(v): return 1.10 * (1 - min(1, abs(v)) ** 3.4) ** 0.55                              # Vorderseite: flach gewölbt, Kanten rund


def buegel(st):
    L = []; rau = st['hammer']; bis = 99 if st['nr'] == 1 else 0.0140                       # so weit steckt der Bügel hinter der Kerbe in der Tülle
    v = [-1.0, -0.985, -0.90, -0.66, -0.24, 0.24, 0.66, 0.90, 0.985]                               # Stützstellen über die Höhe, vorn gewölbt, hinten flacher
    q = [(profil_d(b), b) for b in v] + [(-0.94 * profil_d(b), b) for b in [1.0, 0.985, 0.90, 0.66, 0.24, -0.24, -0.66, -0.90, -0.985]]
    q = [(0.0, -1.0)] + q[1:9] + [(0.0, 1.0)] + q[10:]
    for s, vz in (('l', 1), ('r', -1)):
        R = []; S = []; lk = 0.0; i0 = None
        for i, (x, y, z, h, d) in enumerate(BPFAD):
            a0, a1 = BPFAD[max(0, i - 1)], BPFAD[min(len(BPFAD) - 1, i + 1)]; tx, tz = a1[0] - a0[0], a1[2] - a0[2]; w = math.hypot(tx, tz); nx, nz = (-tz / w, tx / w) if i else (0.0, 1.0)
            if x > 0.2901 or lk: lk += math.hypot(x - BPFAD[i - 1][0], z - BPFAD[i - 1][2])
            t = min(1, lk / 0.006); am = rau * min(1, max(0, (x - 0.03) / 0.03)) * min(1, max(0, (0.285 - x) / 0.02)) * (0 if lk else 1); ring = []
            for a, b in q:
                w2 = math.atan2(b, a); ra, rb = cos(w2), sin(w2); a2, b2 = misch(a, ra, t), misch(b, rb, t)       # hinter der Kerbe wird das Profil oval
                aa = a2 * (d + am * noise(x * 62, b * 1.6 + 5, a * 1.5 + vz * 3, 11)); ring.append((vz * (x + nx * aa), y + b2 * (h + am * 0.7 * noise(x * 75, a * 2, vz * 3, 9)), z + nz * aa))
            if lk > 0.0034 and st['nr'] > 1: m = (vz * x, y, z); ring = [add(m, mul(sub(p, m), 0.88)) for p in ring]          # in der Tülle etwas schlanker, damit nichts durchsticht
            if lk < bis: R.append(ring)
            if lk > 0.0034 and st['nr'] > 1: i0 = i0 or i; S.append([(vz * (x + nx * d * a), y + h * b, z + nz * d * a) for a, b in kreis(1, 12)])
        t = [(ringnetz(R), 'buegelmat')]
        if S:                                                                                      # Spitze aus Bronze oder Gold mit Wulst am Ansatz
            t.append((ringnetz(S), 'zier')); x, y, z, h, d = BPFAD[i0]; a0, a1 = BPFAD[i0 - 1], BPFAD[i0 + 1]; tt = norm((a1[0] - a0[0], 0, a1[2] - a0[2])); nn = (-tt[2], 0, tt[0]); W = []
            for o, k in ((-0.0004, -0.0003), (-0.0002, 0.0013), (0.0014, 0.0021), (0.0032, 0.0014), (0.0042, -0.0002)):
                W.append([(vz * (x + tt[0] * o + nn[0] * a), y + b, z + tt[2] * o + nn[2] * a) for a, b in [((d + k) * cos(w), (h + k) * sin(w)) for w in [2 * pi * j / 14 for j in range(14)]]])
            t.append((ringnetz(W), 'zier'))
        # Sehnenöhr: zwei Windungen um die Kerbe und ein Knoten auf der Sehnenseite
        al = math.asin(KERBE[0] / RA); tx = (vz * cos(al), 0, -sin(al)); nn = (vz * sin(al), 0, cos(al)); c = (vz * KERBE[0], 0, KERBE[2])
        dd, hh = buegel_d(0.29), buegel_h(0.29); r = 0.0014
        for o in (-0.00145, 0.00145):
            m = add(c, mul(tx, o)); pf = [add(m, add(mul(nn, (dd + r * 0.8) * cos(a) * 1.10), (0, (hh + r * 0.8) * sin(a) * 1.02, 0))) for a in [2 * pi * k / 16 for k in range(16)]]
            t.append((ziehen(pf, lambda i: kreis(r, 6), up=tx, zu=True), 'sehnemat'))
        k = add(c, mul(nn, -(dd + 0.0022)))
        t.append(('sphere(1, segs=10, rings=6) | scale(0.0030, 0.0034, 0.0030) | move(%s, %s, %s)' % tuple(map(f, k)), 'sehnemat'))
        L += teile_zeilen('armbrust_buegel_' + s, ['%s | %s()' % x for x in t], (0, -BUEGEL_Z, BUEGEL_Y), WELT)
    return L


# ================================================================== Beschlag: Steigbügel, Bindung, Schlossbleche, Kolbenblech, Bolzenauflage
def steigbuegel(st):
    X = STEIG_B + 0.0055; Z = STEIG_V + 0.0055; e = 0.0140; ax, az = 0.0400, 0.0345; z0 = 0.2662
    halb = [(0, z0), (0.013, z0), (0.026, z0)] + [(X - ax + ax * sin(w), z0 + az - az * cos(w)) for w in [pi / 2 * k / 10 for k in range(11)]] + [(X, 0.311), (X, 0.3225), (X, 0.333)]
    halb += [(X - e + e * cos(a), Z - e + e * sin(a)) for a in [pi / 2 * k / 8 for k in range(9)]] + [(0.052, Z), (0.039, Z), (0.026, Z), (0.013, Z), (0, Z)]
    pf = halb + [(-x, z) for x, z in halb[-2:0:-1]]; w0 = {1: 0.0, 2: 0.0, 3: 0.0}[st['nr']]
    def prof(i):
        x, z = pf[i]; t = weichstufe((z - 0.270) / 0.030); u = weichstufe((z - (Z - 0.0135)) / 0.0135)           # Steg → Seiten → Tritt
        a = misch(0.0040, 0.0055, t); b = misch(0.0050, 0.0090, u)
        a *= 1 + st['hammer'] * 45 * min(0, noise(x * 60, z * 60, 1, 21)); b *= 1 + st['hammer'] * 60 * noise(x * 70, z * 70, 5, 22); return oval(a, b, 14, misch(0.92, 0.80, u))
    T = ['%s | %s()' % (ziehen([(x, STEIG_Y, z) for x, z in pf], prof, zu=True), 'steigmat')]
    if st['nr'] > 1:                                                                               # Zierringe an den Schultern und am Tritt
        for vz in (1, -1):
            for i, d in ((12, 0.0012), (15, 0.0012)) if st['nr'] == 2 else ((11, 0.0018), (15, 0.0014)):
                x, z = halb[i]; a0, a1 = halb[i - 1], halb[i + 1]; t = norm((a1[0] - a0[0], 0, a1[1] - a0[1])); nn = (-t[2], 0, t[0]); W = []
                for o, k in ((-0.0030, -0.0003), (-0.0020, d * 0.7), (0, d), (0.0020, d * 0.7), (0.0030, -0.0003)):
                    W.append([(vz * (x + t[0] * o + nn[0] * a), STEIG_Y + b, z + t[2] * o + nn[2] * a) for a, b in oval(0.0055 + k, 0.0050 + k, 12, 0.92)])
                T.append('%s | %s()' % (ringnetz(W), 'zier' if st['nr'] == 2 else 'buegelmat'))
    return T


def bindung(st, r=0.0017, n=7):
    """Bügelbund: Schnurlagen aus dem Querloch über Bügel und Steg, dahinter auf jeder Seite quer zusammengezogen"""
    T = []; ab = 0.0036; r2 = 0.0014
    slot = [(c, y) for c in (0, 1) for y in range(n)]                                    # Spalte (0 = innen), Reihe von oben
    xc = [breit(0.225) + 2 * r2 + 0.0002 + r, breit(0.225) + 2 * r2 + 0.0002 + 3 * r + 0.0001]
    for s in (1, -1):
        ob = sorted([q for q in slot if q[1] <= 2 or (q[1] == 3 and q[0] == 0)], key=lambda q: (q[0], -q[1])); un = sorted([q for q in slot if q not in ob], key=lambda q: (q[0], q[1]))
        for j in range(n):
            xj = 0.0190 + 0.00355 * j; h = buegel_h(xj); zb = bz(xj); d = buegel_d(xj) * 1.04; y0 = by(xj)
            def tasche(q):                                                                # Weg im Loch und im Bogen heraus an die Flanke
                c, y = q; yy = LOCH_Y + (3 - y) * ab; R = 0.0023 if c == 0 else 0.0023 + 2 * r + 0.0001; m = (xc[0] - 0.0023, LOCH_Z + 0.0017 + 0.0023)
                return [(s * (m[0] + R * sin(w)), yy, m[1] - R * cos(w)) for w in (0, pi / 4, pi / 2)]
            steg = 0.2662 + 0.0040 + r + 0.0002 if xj < 0.042 else 0.2680 + 0.0040 + r
            u0, u1 = ob[j], un[j]; yo, yu = y0 + h + r * 0.95, y0 - h - r * 0.95
            eck = [(s * xc[u0[0]], LOCH_Y + (3 - u0[1]) * ab, 0.2220), (s * xc[u0[0]], LOCH_Y + (3 - u0[1]) * ab, 0.2350), (s * xj, yo, zb - d - 0.0004), (s * xj, yo, zb + d - 0.0004), (s * xj, STEIG_Y + 0.0046, steg), (s * xj, STEIG_Y - 0.0046, steg)]
            eck += [(s * xj, yu, zb + d - 0.0004), (s * xj, yu, zb - d - 0.0004), (s * xc[u1[0]], LOCH_Y + (3 - u1[1]) * ab, 0.2350), (s * xc[u1[0]], LOCH_Y + (3 - u1[1]) * ab, 0.2220)]
            ab_ = 0 if st['nr'] == 1 else 1; p = [(s * 0.0090, *tasche(u0)[0][1:])] + tasche(u0)[ab_:] + gerundet(eck, 0.0042, 1)[1:-1] + tasche(u1)[::-1][:3 - ab_] + [(s * 0.0090, *tasche(u1)[0][1:])]
            T.append(ziehen(p, lambda i: kreis(r * (1 + 0.05 * noise(j * 3.1, i * 1.7, s)), 5, 1.9 * j + s), up=None))
        # Querbund
        ax, ay = (xc[1] - xc[0]) / 2 + r + r2, 3 * ab + r + r2; mx = (xc[0] + xc[1]) / 2
        for k in range(4):
            z = 0.2243 + 0.00285 * k; q = [(a, b) for a, b in kasten(ax, ay, 0.0042, 2)]
            T.append(ziehen([(s * (mx + a), LOCH_Y + b, z + 0.0004 * sin(3 * i + k)) for i, (a, b) in enumerate(q)], lambda i: kreis(r2, 5, 1.1 * k), up=(0, 0, 1), zu=True))
        # eingestecktes Ende der Querschnur
        T.append(ziehen([(s * (mx + ax - 0.0004), LOCH_Y - 0.006, 0.2332), (s * (mx + ax + 0.0012), LOCH_Y - 0.010, 0.2352), (s * (mx + ax + 0.0016), LOCH_Y - 0.0150, 0.2358), (s * (mx + ax + 0.0004), LOCH_Y - 0.0205, 0.2345)], lambda i: kreis(r2 * (1, 1, 1.05, 1.25)[i], 5), up=(0, 0, 1)))
    return ['%s | schnur()' % t for t in T]


BLECH = {1: [(-0.0405, -0.0305), (-0.0290, -0.0445), (0.0310, -0.0445), (0.0470, -0.0305), (0.0310, -0.0165), (-0.0290, -0.0165)],
         2: [(-0.0450, -0.0305), (-0.0350, -0.0385), (-0.0220, -0.0452), (0.0270, -0.0452), (0.0390, -0.0385), (0.0490, -0.0305), (0.0390, -0.0225), (0.0270, -0.0165), (-0.0220, -0.0165), (-0.0350, -0.0225)],
         3: [(-0.0460, -0.0305), (-0.0375, -0.0375), (-0.0375, -0.0452), (0.0355, -0.0452), (0.0355, -0.0375), (0.0490, -0.0305), (0.0355, -0.0235), (0.0355, -0.0165), (-0.0375, -0.0165), (-0.0375, -0.0235)]}


def schlossblech(st):
    T = []; nr = st['nr']; U = BLECH[nr]; ecken = {1: [(-0.0265, -0.0410), (0.0285, -0.0410), (0.0285, -0.0200), (-0.0265, -0.0200)], 2: [(-0.0390, -0.0305), (0.0425, -0.0305)], 3: [(-0.0345, -0.0422), (0.0325, -0.0422), (0.0325, -0.0195), (-0.0345, -0.0195)]}[nr]
    for s in (1, -1):
        abb = lambda u, v, h, s=s: (s * (0.0224 + h), v, u)
        T.append('%s | zier()' % blech(U, 0.0014, 0.0006, abb, 0.0070, {1: 0.00034, 2: 0.00022, 3: 0.00010}[nr], 3 + s))
        if nr == 1: Z = [runen.stein(z, -0.0305, g, 1.5) for z, g in ((-0.0140, 0.0034), (0.0225, 0.0034), (0.0320, 0.0022))]
        elif nr == 2: Z = [runen.stein(z, -0.0305, g, 1.4) for z, g in ((-0.0170, 0.0040), (-0.0060, 0.0028), (0.0180, 0.0044), (0.0305, 0.0030))]
        else:
            Z = []
            for name, zm in (('<berg>', -0.0140), ('<schild>', 0.0215)): p, b = runen.zeile(name, 0.0150, staerke=0.20); Z += [[(zm - s * (u - b / 2), -0.0305 + v) for u, v in q] for q in p]
        T += ['%s | gravur()' % x for x in einlage(Z, lambda z, y, s=s: ((s * 0.0237, y, z), (s, 0, 0)), 0.00025, 0.0005)]
        for z, y in ecken: T.append('%s | eisen()' % nagel((s * 0.0236, y, z), (s, 0, 0), 0.0021, 0.0010, 9, 0.5 * z * 1000))
        T.append('%s | eisen()' % nagel((s * 0.0236, NUSS_Y, NUSS_Z), (s, 0, 0), 0.0040, 0.0015, 14)); T.append('%s | eisen()' % nagel((s * 0.0236, *ABZUG0), (s, 0, 0), 0.0030, 0.0012, 12))
    return T


def kolbenblech(st):
    """Kolbenkappe: Stufe 1 schmales Blech, danach übergreifend mit Wulst; die Stirn ist gehämmert"""
    nr = st['nr']; z0 = {1: -0.2940, 2: -0.2860, 3: -0.2800}[nr]; d = {1: 0.0008, 2: 0.0013, 3: 0.0015}[nr]
    reihe = [(z0, -0.0004), (z0 - 0.0004, d)] + ([] if nr == 1 else [(z0 - 0.0010, d + 0.0009), (z0 - 0.0022, d + 0.0011), (z0 - 0.0034, d + 0.0008), (z0 - 0.0040, d)]) + ([(-0.2920, d)] if nr == 3 else []) + [(-0.2978, d), (-0.2992, d - 0.0008), (-0.3000, -0.0022)]
    R = [[(x, y, z) for x, y in saeule_quer(max(-0.300, z), p)] for z, p in reihe]; n = len(R[0]); q = saeule_quer(-0.300, -0.0022)
    for k in (0.62, 0.28): R.append([(x * k, -0.030 + (y + 0.030) * k, -0.3000 + 0.0003 * noise(x * k * 120, y * k * 120, 0, 73)) for x, y in q])
    P = [p for x in R for p in x]; m = len(R); F = [[i * n + k, i * n + (k + 1) % n, (i + 1) * n + (k + 1) % n, (i + 1) * n + k] for i in range(m - 1) for k in range(n)] + [list(range(n))[::-1]]; c = len(P); P.append((0, -0.030, -0.3000)); F += [[(m - 1) * n + k, (m - 1) * n + (k + 1) % n, c] for k in range(n)]
    return ['%s | zier()' % netz(P, F)] + ['%s | eisen()' % nagel((0, y, -0.2999), (0, 0, -1), 0.0030, 0.0005, 10) for y in ((-0.012, -0.048) if nr == 1 else (-0.006, -0.054))]


def klammern(st):
    """Bügeleisen (Stufe 3): zwei breite Klammern um Bügel und Steg, Wangen an der Säule, ein Keil durch das Querloch"""
    T = []; xm = 0.0312; hb = 0.0082
    zr, zf = bz(xm) - buegel_d(xm) * 1.12 - 0.0016, 0.2662 + 0.0040 + 0.0015; yo, yu = by(xm) + buegel_h(xm) + 0.0016, by(xm) - buegel_h(xm) - 0.0016; mz, my, az, ay = (zr + zf) / 2, (yo + yu) / 2, (zf - zr) / 2, (yo - yu) / 2
    pf = [(mz + a, my + b) for a, b in kasten(az, ay, 0.0045, 3)]; pf = [p for i, p in enumerate(pf) if math.hypot(p[0] - pf[i - 1][0], p[1] - pf[i - 1][1]) > 1e-5]
    for s in (1, -1):
        for o, b, d in ((0, hb, 0.0015), (0.0066, 0.0013, 0.0027), (-0.0066, 0.0013, 0.0027)):       # Band und zwei Randwülste
            T.append('%s | %s()' % (ziehen([(s * (xm + o), y, z) for z, y in pf], lambda i: oval(b, d, 6, 0.8) if o else kasten(b, d, 0.0006, 1), up=lambda i: norm((0, (pf[i][1] - my) / ay, (pf[i][0] - mz) / az)), zu=True), 'zier'))
        ab = lambda z, y, h, s=s: (s * (breit(z) + h), y, z)
        T.append('%s | zier()' % blech([(0.2010, -0.0300), (0.2080, -0.0440), (0.2455, -0.0440), (0.2455, -0.0150), (0.2080, -0.0150)], 0.0030, 0.0008, ab, 0.0075, 0.0001, 9 + s))
        T.append('%s | zier()' % ringnetz([[(s * x, y + my, z) for z, y in [(0.2422 + a, b) for a, b in kasten(0.0045, 0.0125, 0.0015, 2)]] for x in (0.0175, xm - hb + 0.0010)]))
        T.append('%s | gravur()' % linse([(s * (breit(z) + 0.0031), y, z) for z, y in runen.stein(0.2290, -0.0295, 0.0072, 0.55)], (s, 0, 0), 0.0005))
    T.append('%s | eisen()' % ringnetz([[(x, LOCH_Y + b * k, LOCH_Z + a * k) for a, b in kasten(0.0036, 0.0088, 0.0014, 2)] for x, k in ((-0.0238, 0.75), (-0.0230, 1), (0.0230, 1), (0.0238, 0.75))]))
    return T


def auflage(st):
    """Bolzenauflage vorn: Klotz mit runder Rinne; der Bolzen liegt hier und auf der Nuss auf. Stufe 3 weiter hinten, vor ihr beginnt die dicke Hülse"""
    b, r, za, ze = (0.0132, 0.0076, 0.2215, 0.2475) if st['nr'] < 3 else (0.0136, 0.0079, 0.1990, 0.2230)
    o = -0.0045; q = [(-b, -0.0118), (b, -0.0118), (b, o - 0.0012), (b - 0.0012, o)]; w0 = math.asin(-o / r); q += [(r * cos(a), -r * sin(a)) for a in [w0 + (pi - 2 * w0) * k / 10 for k in range(11)]] + [(-b + 0.0012, o), (-b, o - 0.0012)]
    R = [[(x * k, y + e, z) for x, y in q] for z, k, e in ((za, 0.97, -0.0006), (za + 0.001, 1, 0), (ze - 0.001, 1, 0), (ze, 0.97, -0.0006))]
    return ['%s | auflagemat()' % ringnetz(R)] + ['%s | eisen()' % nagel((s * (b - 0.0024), o, z), (0, 1, 0), 0.0011, 0.0004, 6) for s in (1, -1) for z in (za + 0.0045, ze - 0.0045)]


# ================================================================== Bolzen (Form aus ../projektile/bau.py, hier als ein Teil)
RUNE_BOLZEN = r'\1, color=(0.06, 0.20, 0.28), roughness=0.4, emissive=(0.13, 0.62, 1.0))'


def bolzen(stufe):
    import bau
    if not hasattr(bau, '_federn_wie_im_flug'): bau._federn_wie_im_flug = bau.lederfedern; bau.lederfedern = lambda stufe, nah, r, z0, z1, h: bau._federn_wie_im_flug(stufe, nah, r, z0 + (0.0037 if stufe == 3 else 0), z1, h - (0.0010 if stufe == 3 else 0))
    t = bau.bolzen_zwerg3(True) if stufe == 3 else bau.bolzen_zwerg1(True)
    t = t.replace('cut(box(0.0042, 0.03, 0.0064, at=(0, 0, 0)))', 'cut(box(0.03, 0.0046, 0.0064, at=(0, 0, 0)))')              # Kerbe waagerecht: hier liegt die Sehne
    t = re.sub(r'(def rune\(m\) = mat\(m, "rune"), .*\)', RUNE_BOLZEN, t)                                        # Runen des Bolzens im gleichen Eisblau wie an der Armbrust
    teile = [n for n in ('schaft', 'federn', 'spitze', 'runen') if re.search(r'^%s = ' % n, t, re.M)]
    for n in teile: t = re.sub(r'^%s = ' % n, '_b_%s = ' % n, t, flags=re.M)
    L = ['# ---------------------------------------------------------------- Bolzen (Nahfassung aus ../projektile/bau.py)', t.strip()]
    L.append('pfeil = [%s] | pivot((0, 0, 0))' % ', '.join('_b_' + n + (' | rot(0, 5, 0)' if n == 'federn' and stufe == 3 else '') for n in teile if n != 'runen'))        # Federn 5° gedreht: sie stehen schräg, so liegen beide unteren gleich hoch
    if 'runen' in teile: L.append('pfeil_runen = _b_runen | pivot((0, 0, 0))')
    return L


# ================================================================== Gürtel, an dem Tasche und Axt hängen (Körperkoordinaten, Sculta-Achsen)
# Mitte des Gürtels Stufe 1 (42 × 5 mm) um die Achse x 0, y −0,035, abgelesen aus kleidung_gen/lagen.json: Winkel° → Halbmesser, Höhe
GURT = [(8, 0.1984, 0.6980), (12, 0.1974, 0.6985), (16, 0.1970, 0.6990), (20, 0.1956, 0.6994), (24, 0.1932, 0.6999), (28, 0.1912, 0.7003), (32, 0.1906, 0.7007), (36, 0.1900, 0.7011), (90, 0.1590, 0.7040),
        (140, 0.1888, 0.7015), (144, 0.1888, 0.7011), (148, 0.1909, 0.7007), (152, 0.1931, 0.7003), (156, 0.1944, 0.6999), (160, 0.1955, 0.6994), (164, 0.1975, 0.6990), (168, 0.2002, 0.6985), (172, 0.2024, 0.6980)]
# So weit liegt der Gürtel weiter außen als in Stufe 1. STUFE 2 UND 3 VORLÄUFIG: nur diese Zahl ändern, dann rücken Tasche und Axt samt Schlaufen mit.
AUFTRAG = {1: 0.0, 2: 0.014, 3: 0.014}
G_HALB = 0.0025 + 0.0012 + 0.0007                                                              # Gürtelmitte bis Mitte des Schlaufenleders: halber Gürtel, halbes Leder, Luft


def gurt(winkel, auftrag=0.0):
    """Gürtelmitte, Richtung nach vorn und Außenseite an einem Winkel"""
    def p(w):
        i = max(k for k in range(len(GURT) - 1) if GURT[k][0] <= w); (a, ra, za), (b, rb, zb) = GURT[i], GURT[i + 1]; t = (w - a) / (b - a); q = math.radians(w); R = misch(ra, rb, t) + auftrag; return (R * cos(q), -0.035 + R * sin(q), misch(za, zb, t))
    a, b = p(winkel - 5), p(winkel + 5); T = norm((b[0] - a[0], b[1] - a[1], 0)); T = T if T[1] < 0 else mul(T, -1); N = (T[1], -T[0], 0); c = p(winkel); return c, T, N if dot(N, (c[0], c[1] + 0.035, 0)) > 0 else mul(N, -1)


def schlaufe(anfang, winkel, auftrag, breit, profil, up0):
    """Lederschlaufe: anfang = Punkte am Teil von unten nach oben, dann außen hoch, über den Gürtel und innen wieder hinab"""
    c, T, N = gurt(winkel, auftrag); g = lambda n, z: add(c, add(mul(N, n), (0, 0, z))); h = G_HALB
    pf = rund(list(anfang) + [g(h, -0.012), g(h, 0.013), g(h * 0.86, 0.0215), g(0, 0.0258), g(-h * 0.86, 0.0215), g(-h, 0.013), g(-h, -0.020)], 2); T = T if dot(T, up0) > 0 else mul(T, -1); m = 2 * len(anfang)
    return ziehen(pf, lambda i: profil, up=lambda i: norm(add(mul(up0, max(0, 1 - i / m)), mul(T, min(1, i / m)))))


# ================================================================== Bolzentasche
# winkel = Stelle am Gürtel, abstand = Gürtelmitte bis Taschenmitte (oben), neigung = unten nach außen (liegt am Schoß an, Platz für den Oberschenkel), kipp = oben nach hinten
TASCHE = dict(winkel=156.0, abstand=0.0360, hoch=0.667, neigung=8.0, kipp=2.0, tief=0.262)


def tasche_rahmen(nr=None):
    c, T, N = gurt(TASCHE['winkel'], AUFTRAG[nr or STUFE]); tan = lambda g: math.tan(math.radians(g)); A = norm(add((0, 0, 1), add(mul(N, -tan(TASCHE['neigung'])), mul(T, -tan(TASCHE['kipp']))))); O = norm(sub(N, mul(A, dot(N, A)))); V = cross(A, O)
    M = add(c, mul(N, TASCHE['abstand'])); return (M[0], M[1], TASCHE['hoch']), A, O, V if V[1] < 0 else mul(V, -1)


def tasche(st):
    M, A, O, V = tasche_rahmen(); T = TASCHE['tief']; stufe = st['nr']; n = {1: 34, 2: 32, 3: 32}[stufe]; L = []
    hv = kurve([(-T, 0.0640), (-0.16, 0.0600), (-0.05, 0.0520), (0.0, 0.0500), (0.01, 0.0500)]); ho = kurve([(-T, 0.0330), (-0.16, 0.0320), (-0.05, 0.0285), (0.0, 0.0275), (0.01, 0.0275)])
    def pt(a, w, p=0.0):                                                                      # a = Winkel (0 = außen, 90° = vorn), w = Höhe, p = Auftrag
        c, s = cos(a), sin(a); e = 0.62; o = ho(w) * sgn(c) * abs(c) ** e; v = hv(w) * sgn(s) * abs(s) ** e
        if c < 0: o *= 0.80                                                                   # Rückseite liegt flacher an der Hüfte
        nn = norm((c / ho(w), s / hv(w), 0)); beule = 0.0013 * noise(4 + 2.2 * cos(a), w * 22, 2.2 * sin(a), 31) + 0.0008 * noise(9 + 4 * cos(a), w * 60, 4 * sin(a), 32)
        o += nn[0] * (p + beule); v += nn[1] * (p + beule); return add(M, add(add(mul(O, o), mul(V, v)), mul(A, w)))
    W = [2 * pi * k / n for k in range(n)]
    aussen = [(-T, -0.0070), (-T + 0.0012, -0.0025), (-T + 0.0045, 0.0)] + [(-T + 0.0045 + (T - 0.0045) * t, 0.0) for t in (0.09, 0.17, 0.26, 0.35, 0.44, 0.53, 0.62, 0.71, 0.80, 0.89, 0.96)] + [(0.0004, -0.0006), (0.0008, -0.0016), (0.0, -0.0028), (-0.012, -0.0030), (-0.045, -0.0032)]
    X = []; X.append('%s | leder()' % ringnetz([[pt(a, w, p) for a in W] for w, p in aussen]))
    def band(w0, w1, d, mat, fase=0.0007):
        q = [(w0, -0.0004), (w0, d - fase), (w0 + fase, d), (w1 - fase, d), (w1, d - fase), (w1, -0.0004)] if w1 - w0 > 0.006 else [(w0, -0.0004), (w0 + 0.3 * (w1 - w0), d), (w1 - 0.3 * (w1 - w0), d), (w1, -0.0004)]
        return '%s | %s()' % (ringnetz([[pt(a, w, p) for w, p in q] for a in W], zu=True), mat)
    bm = 'leder2' if stufe == 1 else 'zier'
    X += [band(-0.0285, 0.0012, 0.0020, bm), band(-T + 0.004, -T + 0.040, 0.0020, bm)]
    if stufe > 1: X += [band(z, z + 0.0042, 0.0034, bm, 0.0014) for z in ((-0.0290, -0.0030, -T + 0.0365) if stufe == 2 else (-0.0290, -0.0030, -T + 0.0365, -T + 0.0035))]
    na = []
    for k in range(10):
        a = 2 * pi * (k + 0.5) / 10
        if cos(a) < -0.2: continue
        for w in (-0.0140, -T + 0.022): p, q = pt(a, w, 0.0020), pt(a, w, 0.0060); na.append(nagel(p, sub(q, p), 0.0032, 0.0014, 7))
    X += [x + ' | eisen()' for x in na]
    if stufe == 3:                                                                              # goldene Rippen über den Seitennähten
        for a in (pi / 2, -pi / 2): X.append('%s | zier()' % ziehen([pt(a, z, 0.0004) for z in [-T + 0.036 + (T - 0.062) * k / 9 for k in range(10)]], lambda i: oval(0.0048, 0.0018, 8, 0.8), up=mul(V, sgn(sin(a)))))
    sti = []
    for a in (pi / 2 - 0.42, -pi / 2 + 0.42) if stufe < 3 else ():                                                 # Zwirn neben den Seitennähten
        z = -0.034
        while z > -T + 0.048: p = [pt(a, z, 0.0004), pt(a, z - 0.0066, 0.0004)]; sti.append(ziehen(p, lambda i: kasten(0.0006, 0.0006, 0.0, 0), up=O)); z -= 0.0105
    if sti: X.append('[%s] | zwirn()' % ', '.join(sti))
    polys, b = runen.zeile(st['taschenzeichen'], {1: 0.038, 2: 0.046, 3: 0.052}[stufe], staerke=0.19)
    def abb(u, v):
        q = -(u - b / 2); a = sgn(q) * math.asin(min(1, (abs(q) / hv(-0.135)) ** (1 / 0.62))); p0 = pt(a, -0.135 + v, 0.0); return p0, norm(sub(pt(a, -0.135 + v, 0.004), p0))
    ZT = []
    if stufe == 1: X.append('[%s] | brand()' % ', '.join(runen.auf_flaeche(polys, abb, 0.0009, 0.0008)))
    else:
        (X if stufe == 2 else ZT).extend('%s | %s()' % (x, 'rune') for x in einlage(polys, abb, 0.0007, 0.0012))
        h = 0.040 if stufe == 2 else 0.046; g = 0.0011; eck = [(b / 2, h), (b / 2 + 0.036, 0.0), (b / 2, -h), (b / 2 - 0.036, 0.0)]          # Rautenrahmen um das Zeichen
        for (u0, v0), (u1, v1) in zip(eck, eck[1:] + eck[:1]):
            m = 4; R = []; l = math.hypot(u1 - u0, v1 - v0); nu, nv = -(v1 - v0) / l * g, (u1 - u0) / l * g
            for k in range(m + 1):
                u, v = misch(u0, u1, k / m), misch(v0, v1, k / m); q = []
                for o, hh in ((1, 0.0007), (-1, 0.0007), (0, -0.0012)): p, nn = abb(u + nu * o, v + nv * o); q.append(add(p, mul(nn, hh)))
                R.append(q)
            X.append('%s | zier()' % ringnetz(R))
    # Schlaufen über den Gürtel
    sl = []
    for v0 in (-0.026, 0.026):
        ip = lambda o, w: add(M, add(add(mul(O, o), mul(V, v0)), mul(A, w)))
        c0 = gurt(TASCHE['winkel'], AUFTRAG[stufe])[0]; w0 = TASCHE['winkel'] + math.degrees(v0 / math.hypot(c0[0], c0[1] + 0.035))
        sl.append(schlaufe([ip(-0.0205, -0.024), ip(-0.0226, -0.002)], w0, AUFTRAG[stufe], 0.0110, kasten(0.0012, 0.0110, 0.0006) if stufe == 1 else kasten(0.0012, 0.0110, 0, 0), V))
    X += [x + ' | leder2()' for x in sl]
    # Bolzen in der Tasche: Spitzen oben, nur der sichtbare Teil
    bo = []; bl = []
    plaetze = [(-0.0290, 0.0085, 0.086), (0.0015, 0.0100, 0.094), (0.0300, 0.0075, 0.083), (-0.0150, -0.0090, 0.091), (0.0155, -0.0085, 0.088)]
    for i, (v, o, sp) in enumerate(plaetze):                                                    # Bolzen lehnen am äußeren Rand: Platz für die Hand zwischen Spitzen und Hemd
        d = norm(add(A, add(mul(V, 0.05 * noise(i * 3.7, 1) + v * 1.2), mul(O, 0.05 * noise(i * 5.1, 2) + o * 0.8 + 0.105)))); sp_p = add(M, add(add(mul(V, v), mul(O, o + 0.0135)), mul(A, sp)))
        a1 = norm(cross(d, V)); a2 = cross(d, a1); at = lambda l, x, y, sp_p=sp_p, d=d, a1=a1, a2=a2: add(sp_p, add(mul(d, l), add(mul(a1, x), mul(a2, y)))); dr = i * 1.1
        ring = lambda l, r, k=8: [at(l, *q) for q in kreis(r, k, dr)]
        bo.append((ringnetz([ring(-0.180, 0.0072), ring(-0.0955, 0.0074)]), 'bolzenholz'))
        bo.append((ringnetz([ring(-0.0950, 0.0092, 9), ring(-0.0900, 0.0085, 9), ring(-0.0740, 0.0080, 9), ring(-0.0722, 0.0091, 9), ring(-0.0620, 0.0074, 9)]), 'tuelle'))
        vk = lambda l, h: [at(l, x, y) for c in range(4) for s in (-1, 1) for x, y in [(cos(dr + c * pi / 2) * h * 0.9 - s * sin(dr + c * pi / 2) * h * 0.1, sin(dr + c * pi / 2) * h * 0.9 + s * cos(dr + c * pi / 2) * h * 0.1)]]
        bl.append(ringnetz([vk(-0.0619, 0.0078), vk(-0.0565, 0.0118), vk(-0.0520, 0.0128), vk(-0.0260, 0.0066), vk(-0.0040, 0.00115), vk(0, 0.0003)]))
    X += ['%s | %s()' % x for x in bo] + [x + ' | stahl()' for x in bl]
    L += teile_zeilen('becken_bolzentasche', X, G['becken'])
    if ZT: L += teile_zeilen('becken_bolzentasche_runen', ZT, G['becken'])
    return ['# ---------------------------------------------------------------- Bolzentasche'] + L


# ================================================================== Spitzhacke auf dem Rücken (Stufe 1)
HACKE = dict(mitte=(-0.0128, 0.1452, 0.800), dreh=23.0, neig=2.0)                              # Mitte des Stiels, Drehung in der Rückenebene, Neigung


def hacke_abb():
    a, b = math.radians(HACKE['dreh']), math.radians(HACKE['neig']); X = (cos(a), 0, -sin(a)); Z = (sin(a), 0, cos(a)); Y = (0, 1, 0)
    r = lambda v: (v[0], v[1] * cos(b) - v[2] * sin(b), v[1] * sin(b) + v[2] * cos(b)); X, Y, Z = r(X), r(Y), r(Z)
    return lambda x, y, z: add(HACKE['mitte'], add(mul(X, x), add(mul(Y, y), mul(Z, z))))


KOPF_Z = 0.232                                                                                  # Höhe des Eisens über der Stielmitte


def spitzhacke(st):
    q = hacke_abb(); L = []
    hx = kurve([(-0.300, 0.0165), (-0.286, 0.0172), (-0.262, 0.0140), (-0.10, 0.0128), (0.10, 0.0138), (0.205, 0.0150), (0.262, 0.0158)]); hy = kurve([(-0.300, 0.0125), (-0.286, 0.0130), (-0.262, 0.0108), (-0.10, 0.0100), (0.10, 0.0106), (0.205, 0.0113), (0.262, 0.0118)])
    zs = [-0.3000, -0.2985, -0.2940, -0.286, -0.274, -0.262] + [-0.24 + 0.040 * i for i in range(11)] + [0.206, 0.258, 0.262]
    R = []
    for z in sorted(set(round(z, 4) for z in zs)):
        k = 0.72 if z in (-0.3000, 0.262) else 0.90 if z == -0.2985 else 1.0
        R.append([q(k * hx(z) * x * (1 + 0.03 * noise(z * 40, i, 0, 41)), k * hy(z) * y * (1 + 0.03 * noise(z * 40, i, 3, 42)), z) for i, (x, y) in enumerate(kreis(1, 12))])
    X_ = ['%s | stielholz()' % ringnetz(R)]
    # Eisen: links (−x) Spitze, rechts (+x) schmale Schneide, in der Mitte das Auge
    X = [-0.215, -0.2135, -0.205, -0.185, -0.155, -0.120, -0.085, -0.055, -0.036, -0.0275, -0.0255, 0.0255, 0.0275, 0.036, 0.055, 0.085, 0.115, 0.142, 0.162, 0.174, 0.1765]
    hz = kurve([(-0.215, 0.0012), (-0.205, 0.0032), (-0.12, 0.0108), (-0.036, 0.0165), (0, 0.0170), (0.036, 0.0165), (0.10, 0.0120), (0.155, 0.0055), (0.174, 0.0016), (0.1765, 0.0006)])
    hy2 = kurve([(-0.215, 0.0012), (-0.205, 0.0032), (-0.12, 0.0100), (-0.036, 0.0140), (0, 0.0140), (0.036, 0.0140), (0.10, 0.0128), (0.155, 0.0175), (0.174, 0.0205), (0.1765, 0.0203)])
    R = []
    for x in X:
        m = abs(x) <= 0.0276; a, b = (hy2(x), hz(x)) if not m else ((0.0215, 0.0225) if abs(x) < 0.0276 and abs(x) < 0.026 else (0.0200, 0.0210)); z0 = KOPF_Z - 1.05 * x * x + (0.0 if x < 0 else 0.10 * x * x)
        R.append([q(x + (0.0 if m else 0.0008 * noise(i, x * 50, 0, 51)), y * (1 + 0.04 * noise(x * 60, i * 1.3, 0, 52)), z0 + v * (1 + 0.04 * noise(x * 60, i * 1.3, 4, 53))) for i, (y, v) in enumerate(kasten(a, b, 0.24 * min(a, b), 1))])
    X_.append('%s | eisen()' % ringnetz(R))
    X_.append('%s | eisen()' % netz([q(*p) for p in [(-0.0100, -0.0016, 0.250), (0.0100, -0.0016, 0.250), (0.0100, 0.0016, 0.250), (-0.0100, 0.0016, 0.250), (-0.0100, -0.0024, 0.2645), (0.0100, -0.0024, 0.2645), (0.0100, 0.0024, 0.2645), (-0.0100, 0.0024, 0.2645)]], [[3, 2, 1, 0], [4, 5, 6, 7], [0, 1, 5, 4], [1, 2, 6, 5], [2, 3, 7, 6], [3, 0, 4, 7]]))
    # Lederwicklung am Griff
    n, gang, z0 = 9, 0.0114, -0.256
    wq = [(z0 + gang * k / n, 2 * pi * k / n) for k in range(8 * n + 1)]
    X_.append('%s | leder2()' % ziehen([q((hx(z) + 0.0013) * cos(a), (hy(z) + 0.0013) * sin(a), z) for z, a in wq], lambda i: [(-0.0053, -0.0012), (0.0053, -0.0012), (0.0046, 0.0012), (-0.0046, 0.0012)],
             up=lambda i: norm(sub(q(cos(wq[i][1]) / hx(wq[i][0]), sin(wq[i][1]) / hy(wq[i][0]), 0), q(0, 0, 0)))))
    L += teile_zeilen('rumpf_spitzhacke', X_, G['brust'], winkel=36)
    return ['# ---------------------------------------------------------------- Spitzhacke'] + L


# ================================================================== Stufen
def mat(kurz, name, farbe, rau, metall=0.0, leuchten=None):
    return 'def %s(m) = mat(m, "%s", color=(%s)%s, roughness=%s%s)' % (kurz, name, ', '.join('%g' % c for c in farbe), ', metallic=%g' % metall if metall else '', '%g' % rau, ', emissive=(%s)' % ', '.join('%g' % c for c in leuchten) if leuchten else '')


STUFEN = {
    1: dict(nr=1, titel='Bergmann-Schütze', rau=0.00028, hammer=0.00042, taschenzeichen='<berg>', mats=[
        mat('holz', 'holz_esche', (0.70, 0.535, 0.350), 0.60), mat('innen', 'holz_innen', (0.16, 0.10, 0.060), 0.85), mat('pore', 'holz_pore', (0.21, 0.130, 0.072), 0.75), mat('schnittholz', 'holz_schnitt', (0.40, 0.275, 0.160), 0.75), mat('brand', 'brandzeichen', (0.030, 0.014, 0.008), 0.9),
        mat('eisen', 'eisen_geschmiedet', (0.56, 0.545, 0.53), 0.50, 0.72), mat('gravur', 'gravur_dunkel', (0.055, 0.050, 0.048), 0.8, 0.3), mat('buegelmat', 'eisen_buegel', (0.52, 0.51, 0.505), 0.46, 0.78), mat('abzugmat', 'eisen_abzug', (0.52, 0.505, 0.49), 0.42, 0.80), mat('steigmat', 'eisen_steigbuegel', (0.56, 0.545, 0.53), 0.46, 0.74), mat('zier', 'eisen_geschmiedet', (0.56, 0.545, 0.53), 0.50, 0.72),
        mat('nussmat', 'geweih', (0.86, 0.77, 0.59), 0.42), mat('auflagemat', 'horn', (0.70, 0.60, 0.43), 0.36), mat('schnur', 'schnur_hanf', (0.66, 0.53, 0.34), 0.9), mat('sehnemat', 'sehne_hanf', (0.72, 0.64, 0.46), 0.75),
        mat('leder', 'leder_tasche', (0.50, 0.300, 0.165), 0.68), mat('leder2', 'leder_dunkel', (0.215, 0.115, 0.064), 0.64), mat('zwirn', 'zwirn', (0.70, 0.60, 0.42), 0.85), mat('bolzenholz', 'eiche_dunkel', (0.235, 0.135, 0.070), 0.55),
        mat('stahl', 'stahl_kantig', (0.50, 0.51, 0.54), 0.32, 0.92), mat('tuelle', 'eisen_dunkel', (0.20, 0.20, 0.21), 0.45, 0.85), mat('stielholz', 'holz_stiel', (0.62, 0.45, 0.28), 0.6)]),
    2: dict(nr=2, titel='Klingenwacht', rau=0.00016, hammer=0.00016, taschenzeichen='<schild>', mats=[
        mat('holz', 'holz_nussbaum', (0.300, 0.202, 0.128), 0.40), mat('innen', 'holz_innen', (0.085, 0.048, 0.030), 0.85), mat('pore', 'holz_pore', (0.070, 0.044, 0.028), 0.65),
        mat('eisen', 'stahl_dunkel', (0.46, 0.47, 0.49), 0.38, 0.88), mat('gravur', 'gravur_dunkel', (0.060, 0.038, 0.024), 0.8, 0.3), mat('buegelmat', 'buegel_stahl', (0.74, 0.76, 0.79), 0.27, 0.93), mat('abzugmat', 'stahl_abzug', (0.70, 0.71, 0.74), 0.30, 0.92),
        mat('steigmat', 'stahl_steigbuegel', (0.70, 0.71, 0.74), 0.32, 0.92), mat('zier', 'bronze', (0.82, 0.565, 0.300), 0.32, 0.96), mat('rune', 'bronze_einlage', (1.0, 0.77, 0.46), 0.36, 0.80),
        mat('nussmat', 'geweih', (0.90, 0.82, 0.66), 0.36), mat('auflagemat', 'horn', (0.16, 0.115, 0.085), 0.30), mat('schnur', 'schnur_rot', (0.38, 0.060, 0.055), 0.72), mat('sehnemat', 'sehne_hanf', (0.74, 0.66, 0.50), 0.7),
        mat('leder', 'leder_tasche', (0.360, 0.125, 0.090), 0.56), mat('leder2', 'leder_dunkel', (0.130, 0.072, 0.050), 0.60), mat('zwirn', 'zwirn', (0.74, 0.62, 0.42), 0.8), mat('bolzenholz', 'eiche_dunkel', (0.235, 0.135, 0.070), 0.55),
        mat('stahl', 'stahl_poliert', (0.78, 0.79, 0.81), 0.22, 0.95), mat('schliff', 'stahl_schliff', (0.93, 0.94, 0.95), 0.28, 0.75), mat('tuelle', 'eisen_dunkel', (0.20, 0.20, 0.21), 0.45, 0.85), mat('stielholz', 'holz_stiel', (0.290, 0.200, 0.130), 0.5)]),
    3: dict(nr=3, titel='Runenmeister', rau=0.00010, hammer=0.00008, taschenzeichen='<funke>', mats=[
        mat('holz', 'holz_mooreiche', (0.280, 0.231, 0.200), 0.42), mat('innen', 'holz_innen', (0.045, 0.036, 0.030), 0.8), mat('pore', 'holz_pore', (0.055, 0.042, 0.034), 0.65), mat('spiegel', 'holz_spiegel', (0.385, 0.320, 0.265), 0.45),
        mat('eisen', 'stahl_geblaeut', (0.24, 0.30, 0.42), 0.28, 0.92), mat('gravur', 'gravur_dunkel', (0.045, 0.030, 0.016), 0.8, 0.3), mat('buegelmat', 'buegel_geblaeut', (0.165, 0.230, 0.370), 0.24, 0.92), mat('abzugmat', 'gold_abzug', (1.0, 0.76, 0.33), 0.26, 1.0),
        mat('steigmat', 'gold_steigbuegel', (1.0, 0.76, 0.33), 0.27, 1.0), mat('zier', 'gold', (1.0, 0.76, 0.33), 0.24, 1.0), mat('rune', 'rune', (0.06, 0.20, 0.28), 0.4, 0.0, (0.13, 0.62, 1.0)),
        mat('nussmat', 'geweih', (0.93, 0.88, 0.76), 0.30), mat('auflagemat', 'horn', (0.88, 0.82, 0.68), 0.30), mat('schnur', 'schnur_dunkel', (0.10, 0.10, 0.12), 0.7), mat('sehnemat', 'sehne_hell', (0.80, 0.80, 0.76), 0.6),
        mat('leder', 'leder_tasche', (0.120, 0.130, 0.165), 0.46), mat('leder2', 'leder_dunkel', (0.060, 0.062, 0.076), 0.50), mat('zwirn', 'zwirn', (0.9, 0.7, 0.34), 0.5), mat('bolzenholz', 'eiche_dunkel', (0.10, 0.080, 0.068), 0.45),
        mat('stahl', 'stahl_klinge', (0.60, 0.66, 0.76), 0.20, 0.95), mat('tuelle', 'stahl_geblaeut', (0.24, 0.30, 0.42), 0.28, 0.92), mat('stielholz', 'holz_stiel', (0.12, 0.10, 0.09), 0.5)]),
}

G = json.load(open(os.path.join(HIER, 'gelenke.json')))


def brandzeichen(st):
    """eingebranntes Meisterzeichen auf beiden Flanken, 0,6 mm tief eingeschlagen"""
    out = []
    for s in (1, -1):
        polys, b = runen.zeile('<amboss> <berg>', 0.0200, staerke=0.20); zm, ym = 0.120, -0.0305
        for p in polys:
            q = [(zm - s * (u - b / 2), ym + v) for u, v in p]                                 # links liest man von der Spitze zum Kolben, rechts umgekehrt
            out.append('extrude2d(%s, %s, %s) | %s | brand()' % (P2(ccw(q)), f(-0.0234 if s > 0 else 0.0218), f(-0.0218 if s > 0 else 0.0234), SEITE))
    return out


def block(text, hoehe, breite, staerke):
    """Zeile auf feste Breite: erst kleiner, dann gesperrt"""
    p, b = runen.zeile(text, hoehe, staerke=staerke)
    if b > breite: hoehe *= breite / b; return (*runen.zeile(text, hoehe, staerke=staerke), hoehe)
    n = len(runen.laute(text)) - 1; return (*runen.zeile(text, hoehe, staerke=staerke, sperren=min(0.55, (breite - b) / (n * hoehe / 2))), hoehe)


def schmuck(st):
    """Stufe 2 und 3: eingelegte Schrift und Drähte auf der Säule; Schrift → armbrust_runen, Drähte → armbrust_beschlag"""
    nr = st['nr']; Z = []; D = []; B = {1: [], -1: []}
    if nr == 1: return Z, D, B
    for s in (1, -1):
        zeilen = {(2, 1): [('stein hält', 0.0150)], (2, -1): [('stahl trifft', 0.0150)], (3, 1): [('kein tor fällt', 0.0118), ('solange wir stehen', 0.0118)], (3, -1): [('was der berg', 0.0118), ('schmiedet bricht nicht', 0.0118)]}[(nr, s)]
        satz = [block(t, h, 0.0990 if nr == 2 else 0.1040, 0.19 if nr == 2 else 0.21) for t, h in zeilen]; y = -0.0305 + (sum(h for _, _, h in satz) + 0.0030 * (len(satz) - 1)) / 2
        for p, b, h in satz: Z += einlage(p, flanke(s, 0.1110, y - h / 2, b)); y -= h + 0.0030
        yo, yu, za, ze = -0.0188 if nr == 2 else -0.0168, -0.0422 if nr == 2 else -0.0442, 0.0530, 0.1690
        def reihe(a, b, n): return [(misch(a[0], b[0], k / n), misch(a[1], b[1], k / n)) for k in range(n)]
        for y in (yo, yu): D.append(faden(s, reihe((za + 0.004, y), (ze - 0.004, y), 5) + [(ze - 0.004, y)], 0.00050 if nr == 2 else 0.00060))
        for z, vz in ((za, 1), (ze, -1)): D.append(faden(s, [(z + vz * 0.0032, yo), (z, misch(yo, yu, 0.5)), (z + vz * 0.0032, yu)], 0.00050))
        # Kolben: Raute mit Wortzeichen, vom Griff her zwei Drähte
        p, b = runen.zeile({2: '<schild>', 3: '<amboss>'}[nr], 0.0210 if nr == 2 else 0.0240, staerke=0.19); Z += einlage(p, flanke(s, -0.2500 if nr == 2 else -0.2480, -0.0300, b))
        for y0, y1 in ((-0.0135, -0.0085), (-0.0420, -0.0500)): D.append(faden(s, [(-0.2700, y1), (-0.2560, misch(y0, y1, 0.75)), (-0.2400, misch(y0, y1, 0.35)), (-0.2260, y0)], 0.00050))
        if nr == 3:                                                                                # Bügel: Zeile auf der Vorderseite jedes Arms, von links nach rechts lesbar
            p, b = runen.zeile('<funke> glut und erz <ader>', 0.0165, staerke=0.20)
            B[s] = einlage(p, lambda u, v: buegel_flaeche(0.1390 + s * (b / 2 - u) * -1 if s < 0 else 0.1390 + (u - b / 2), v * (0.72 + 0.28 * min(1, max(0, (0.24 - (0.1390 + (u - b / 2) * s)) / 0.12))), s), 0.0004, 0.0008)
    return Z, D, B


def axt(st):
    """Bartaxt links am Gürtel (Stufe 2): Blatt nach hinten außen, Stiel hängt nach unten"""
    M, A, Bl = axt_rahmen(); C = cross(A, Bl); q = lambda u, t, w: add(M, add(add(mul(Bl, u), mul(C, t)), mul(A, w))); X = []
    # Stiel: oval, leicht geschwungen, unten verdickt
    hu = kurve([(-0.360, 0.0170), (-0.345, 0.0176), (-0.315, 0.0138), (-0.15, 0.0128), (0.0, 0.0140), (0.030, 0.0138)]); ht = kurve([(-0.360, 0.0120), (-0.345, 0.0124), (-0.315, 0.0102), (-0.15, 0.0096), (0.030, 0.0104)]); sw = kurve([(-0.360, 0.0120), (-0.30, 0.0045), (-0.17, -0.0030), (-0.05, 0.0), (0.030, 0.0)])
    zs = [-0.3560, -0.354, -0.348, -0.338, -0.326] + [-0.312 + 0.0420 * i for i in range(8)] + [0.0290, 0.0300]
    X.append('%s | stielholz()' % ringnetz([[q(sw(z) + hu(z) * a * k, ht(z) * b * k, z) for a, b in kreis(1, 14)] for z in zs for k in [0.8 if z in (zs[0], zs[-1]) else 1.0]]))
    # Blatt: Ringe vom Nacken (−) zur Schneide (+), unten der Bart
    ob = kurve([(-0.034, 0.0150), (-0.020, 0.0190), (0.018, 0.0190), (0.034, 0.0160), (0.070, 0.0230), (0.098, 0.0400), (0.106, 0.0440)]); un = kurve([(-0.034, -0.0150), (-0.020, -0.0200), (0.018, -0.0210), (0.032, -0.0230), (0.050, -0.0440), (0.075, -0.0690), (0.098, -0.0800), (0.106, -0.0810)]); di = kurve([(-0.034, 0.0100), (-0.020, 0.0150), (0.012, 0.0150), (0.026, 0.0085), (0.050, 0.0050), (0.081, 0.0034), (0.0955, 0.0026)])
    V = [-1, -0.95, -0.84, -0.70, -0.54, -0.36, -0.18, 0, 0.18, 0.36, 0.54, 0.70, 0.84, 0.95, 1]; FA = 0.0955                          # ab FA beginnt der Schliff
    def ring(u, dicke):
        o, n_ = ob(u), un(u); k = max(0, (u - 0.03) / 0.076); R = []
        for s in (1, -1):
            for v in (V if s > 0 else V[::-1]):
                rd = 0.30 + 0.70 * (1 - abs(v) ** 6) if u < FA else 1.0; t = dicke * rd * (1 + (0.05 * noise(u * 130, v * 4, s * 3, 81) if u < 0.09 else 0)); R.append(q(u - k * 0.0135 * (v * 1.05) ** 2 * (1 if v > 0 else 0.85), s * t, misch(n_, o, (v + 1) / 2)))
        return R
    us = [-0.0345, -0.0320, -0.025, -0.012, 0.006, 0.018, 0.026, 0.034, 0.044, 0.056, 0.068, 0.081, FA - 0.0002]
    X.append('%s | stahl()' % ringnetz([ring(u, di(u)) for u in us]))
    X.append('%s | schliff()' % ringnetz([ring(u, d) for u, d in ((FA - 0.0004, 0.00242), (FA, 0.00242), (0.1056, 0.00036), (0.1062, 0.00008))]))
    # Bronze: Zwinge oben und unten, Einlage auf dem Blatt, Knauf
    for z0, z1, d in ((0.0205, 0.0262, 0.0014), (-0.0330, -0.0215, 0.0016), (-0.3560, -0.3400, 0.0015)):
        X.append('%s | zier()' % ringnetz([[q(sw(z) + (hu(z) + e) * a, (ht(z) + e) * b, z) for z, e in ((z0, -0.0004), (z0 + 0.0008, d), (z1 - 0.0008, d), (z1, -0.0004))] for a, b in kreis(1, 16)], zu=True))
    X.append('%s | zier()' % ringnetz([[q(sw(-0.356) + 0.0168 * k * a, 0.0118 * k * b, z) for a, b in kreis(1, 16)] for z, k in ((-0.3552, 1.0), (-0.3575, 1.06), (-0.3605, 0.92), (-0.3625, 0.55))]))
    for s in (1, -1):
        p, b = runen.zeile('<amboss>', 0.0300, staerke=0.19); flaeche = lambda u, v: (q(0.0690 + u - b / 2 if s > 0 else 0.0690 - u + b / 2, s * (di(0.0690 + (u - b / 2) * s) * 1.0), -0.0170 + v), mul(C, s)); X += ['%s | rune()' % x for x in einlage(p, flaeche, 0.0005, 0.0012)]
    # Lederwicklung am Griff und Halteschlaufe
    n, gang, z0 = 9, 0.0118, -0.300; wq = [(z0 + gang * k / n, 2 * pi * k / n) for k in range(6 * n + 1)]
    X.append('%s | leder2()' % ziehen([q(sw(z) + (hu(z) + 0.0013) * cos(a), (ht(z) + 0.0013) * sin(a), z) for z, a in wq], lambda i: [(-0.0055, -0.0012), (0.0055, -0.0012), (0.0048, 0.0012), (-0.0048, 0.0012)], up=lambda i: norm(sub(q(cos(wq[i][1]) / hu(wq[i][0]), sin(wq[i][1]) / ht(wq[i][0]), 0), q(0, 0, 0)))))
    zl = -0.0480; pf = [q(sw(zl) + (hu(zl) + 0.0022) * a, (ht(zl) + 0.0022) * b, zl) for a, b in kreis(1, 16)]; X.append('%s | leder2()' % ziehen(pf, lambda i: kasten(0.0100, 0.0014, 0.0006, 1), up=lambda i: norm(sub(pf[i], q(sw(zl), 0, zl))), zu=True))
    # Lasche von der Halteschlaufe über den Gürtel
    _, Vb, nb = gurt(AXT['winkel'], AUFTRAG[2]); Vb = norm(sub(Vb, mul(A, dot(Vb, A)))); nb = norm(sub(nb, mul(A, dot(nb, A)))); g = lambda t, w: add(q(sw(zl), 0, w), mul(nb, -t))
    X.append('%s | leder2()' % schlaufe([g(0.0158, zl - 0.008), g(0.0172, zl + 0.008)], AXT['winkel'], AUFTRAG[2], 0.0110, kasten(0.0012, 0.0110, 0, 0), Vb))
    return ['# ---------------------------------------------------------------- Axt'] + teile_zeilen('becken_anhaenger_axt', X, G['becken'], winkel=36)


# winkel = Stelle am Gürtel, abstand = Gürtelmitte bis Stielmitte, neigung = unten nach außen, kipp = unten nach hinten, blatt = Schneide vom Gürtel weg nach außen gedreht. Auftrag der Kleidung: AUFTRAG[2] oben
AXT = dict(winkel=20.0, abstand=0.0306, neigung=6.0, kipp=5.7, blatt=22.0)


def axt_rahmen():
    c, T, N = gurt(AXT['winkel'], AUFTRAG[2]); tan = lambda g: math.tan(math.radians(g)); b = math.radians(AXT['blatt']); A = norm(add((0, 0, 1), add(mul(N, -tan(AXT['neigung'])), mul(T, tan(AXT['kipp']))))); Bl = add(mul(T, -cos(b)), mul(N, sin(b)))
    return add(c, mul(N, AXT['abstand'])), A, norm(sub(Bl, mul(A, dot(Bl, A))))


def skript(nr):
    st = STUFEN[nr]; _RAU[0] = st['rau']; form(nr)
    L = ['# Grenzwacht – Zwerg Stufe %d (%s): Waffe – Agent WAFFE. ERZEUGT von waffe_gen.py, nicht von Hand ändern.' % (nr, st['titel']),
         '# Armbrust im eigenen Rahmen (GLB: x links, y oben, z Schussrichtung, Ursprung = Nuss), Tasche und Hacke am Körper.',
         '# Punktfarben (Maserung, Verschattung, Kantenabrieb) setzt waffe_farbe.py nach dem Export in die GLB.', '']
    L += bolzen(nr) + ['# ---------------------------------------------------------------- Materialien'] + st['mats']
    L += ['# ---------------------------------------------------------------- Säule'] + saeule(st)
    L += (['_brand = [%s]' % ',\n  '.join(brandzeichen(st))] if nr == 1 else []) + fasern({1: 46, 2: 40, 3: 12}[nr], 5)
    L.append('armbrust = _s1' + (' | cut(_brand)' if nr == 1 else '') + ' | %s | smooth(34) | pivot((0, 0, 0))' % WELT)
    L.append('armbrust__pore = _fasern | %s | pivot((0, 0, 0))' % WELT)                              # wird nach dem Export mit armbrust zu einem Teil verbunden
    if nr == 3: L += spiegel(7) + ['armbrust__spiegel = _spiegel | %s | pivot((0, 0, 0))' % WELT]
    L += ['# ---------------------------------------------------------------- Nuss, Abzug, Bügel'] + nuss(st) + abzug(st) + buegel(st)
    L += ['# ---------------------------------------------------------------- Beschlag']
    Z, D, BR = schmuck(st)
    B = steigbuegel(st) + [band(0.1720, 0.1810), band(-0.2165, -0.2075)] + (klammern(st) if nr == 3 else bindung(st)) + schlossblech(st) + kolbenblech(st) + auflage(st) + ['%s | zier()' % x for x in D]
    L += teile_zeilen('armbrust_beschlag', B, (0, 0, 0), WELT)
    if Z: L += ['# ---------------------------------------------------------------- Inschrift'] + teile_zeilen('armbrust_runen', ['%s | rune()' % x for x in Z], (0, 0, 0), WELT)
    for n, v in (('l', 1), ('r', -1)):
        if BR[v]: L += teile_zeilen('armbrust_buegel_%s_runen' % n, ['%s | rune()' % x for x in BR[v]], (0, -BUEGEL_Z, BUEGEL_Y), WELT)
    L += tasche(st)
    if nr == 1: L += spitzhacke(st)
    if nr == 2: L += axt(st)
    return '\n'.join(L) + '\n'


# ================================================================== Punktfarben
def regeln_fuer(nr):
    import numpy as np
    from waffe_farbe import rauschen as rn, weich
    def holz(P, K, pith=(-0.05, -0.115), rot=1.0):
        r = np.hypot(P[:, 0] - pith[0], P[:, 1] - pith[1]) + 0.0035 * rn(P, (9, 9, 3.2), 1) + 0.0010 * rn(P, (40, 40, 9), 2)
        ph = r / 0.0062; ph -= np.floor(ph); ring = weich(0.45, 0.92, ph) * weich(1.0, 0.94, ph)
        t = 0.67 - 0.25 * ring + 0.20 * rn(P, (230, 230, 8), 3) + 0.08 * rn(P, (520, 520, 24), 4) + 0.09 * rn(P, (22, 22, 7), 6, 2)
        return t + 0.75 * np.clip(K - 0.05, 0, 0.35)
    ton = lambda t, k=(0.98, 1.03, 1.10): np.clip(t, 0.02, 1)[:, None] ** np.array(k)
    def eisen(P, K, grund=0.44, rost=0.5):                                                       # geschmiedet: Schlagflächen, Zunder, blank geriebene Kanten, Rost in den Kehlen
        schlag = rn(P, (105, 105, 105), 11); t = grund + 0.08 + 0.24 * schlag + 0.12 * rn(P, (240, 240, 240), 12) + 2.1 * np.clip(K - 0.03, 0, 0.35) - 0.7 * np.clip(-K, 0, 0.4)
        t = t * (1 - 0.42 * weich(0.10, 0.45, rn(P, (38, 38, 38), 17, 2)))                       # dunkle Zunderflecken
        c = np.repeat(np.clip(t, 0.05, 1)[:, None], 3, 1); m = (weich(0.12, 0.55, rn(P, (55, 55, 55), 13, 3)) * rost)[:, None] * np.clip(1 - 3 * np.clip(K, 0, 0.3), 0, 1)[:, None]
        return c * (1 - m) + m * np.array([0.42, 0.245, 0.145]) * (0.8 + 0.4 * t[:, None])
    def blank(P, K, grund=0.80, tiefe=1.0):                                                      # polierter Stahl: leichte Schlagflächen, Schliff, dunkel angelaufene Kehlen
        t = grund + tiefe * (0.09 * rn(P, (85, 85, 85), 31) + 0.07 * rn(P, (300, 300, 300), 32)) + 1.0 * np.clip(K - 0.03, 0, 0.3) - 1.1 * np.clip(-K, 0, 0.4)
        t = t * (1 - 0.26 * weich(0.15, 0.5, rn(P, (30, 30, 30), 33, 2))); return np.clip(t, 0.06, 1)[:, None] * np.array([1.0, 0.995, 0.985])
    def bronze(P, K):                                                                            # Bronze: dunkelbraune Patina in Vertiefungen und Flecken, Kanten hell
        t = np.clip(0.76 + 0.10 * rn(P, (120, 120, 120), 34) + 0.07 * rn(P, (330, 330, 330), 35) + 1.1 * np.clip(K - 0.02, 0, 0.3) - 1.0 * np.clip(-K, 0, 0.4), 0.1, 1); m = (0.55 * weich(0.05, 0.55, rn(P, (48, 48, 48), 36, 2)) * np.clip(1 - 3.5 * np.clip(K, 0, 0.3), 0, 1))[:, None]
        return t[:, None] * (1 - m) + m * np.array([0.40, 0.42, 0.44])
    def gold(P, K):
        t = np.clip(0.86 + 0.06 * rn(P, (130, 130, 130), 37) + 0.05 * rn(P, (330, 330, 330), 38) + 0.6 * np.clip(K, 0, 0.3) - 1.2 * np.clip(-K, 0, 0.4), 0.1, 1); return t[:, None] ** np.array([0.9, 1.05, 1.35])
    def blau(P, K):                                                                              # gebläuter Stahl: Anlassfarben wandern leicht von Blau nach Violett, Kanten hell gerieben
        t = np.clip(0.66 + 0.12 * rn(P, (60, 60, 60), 39, 2) + 0.05 * rn(P, (280, 280, 280), 40) + 1.6 * np.clip(K - 0.03, 0, 0.3) - 0.8 * np.clip(-K, 0, 0.4), 0.1, 1); v = (0.5 + 0.5 * rn(P, (22, 22, 22), 41, 2))[:, None]
        return np.clip(t[:, None] * (1 - v * np.array([-0.35, 0.22, 0.02])), 0, 1)
    def leder(P, S, K, N, hell=0.74):                                                            # Leder: dunkle, blank gegriffene Ränder, helle Scheuerstellen, Kratzer und Falten
        M, A, O, V = [np.array(x) for x in tasche_rahmen(nr)]; d = S - M; w, v = d @ A, d @ V; T = TASCHE['tief']
        t = hell + 0.12 * rn(P, (32, 32, 32), 26, 3) + 0.08 * rn(P, (240, 240, 240), 27) + 0.9 * np.clip(K, 0, 0.3) - 0.8 * np.clip(-K, 0, 0.3)
        t = t * (1 - 0.42 * weich(-0.070, -0.026, w)) * (1 - 0.48 * weich(-T + 0.085, -T + 0.038, w)) * (1 - 0.30 * weich(0.034, 0.054, np.abs(v)))
        falte = np.abs(rn(np.c_[v, w, v * 0], (26, 95, 1), 28)); t = t * (1 - 0.32 * weich(0.12, 0.0, falte))
        scheuer = weich(0.22, 0.60, rn(np.c_[v, w, v * 0], (46, 18, 1), 29, 2)) * weich(0.0, 0.6, N @ np.array([O[0], O[2], -O[1]])); return ton(t + 0.42 * scheuer * (0.6 + 0.4 * rn(P, (300, 300, 60), 44)), (0.95, 1.05, 1.12))
    qh = hacke_abb(); q0 = qh(0, 0, 0); ax = np.array(sub(qh(1, 0, 0), q0)); az = np.array(sub(qh(0, 0, 1), q0))

    def regeln(teil, m, P, N, K):
        S = np.c_[P[:, 0], -P[:, 2], P[:, 1]]                                                    # Körperteile in Sculta-Achsen
        if m in ('holz_esche', 'holz_nussbaum', 'holz_mooreiche'):
            t = holz(P, K); z, y = P[:, 2], P[:, 1]
            if nr == 2: t = 0.70 + 1.75 * (t - 0.58) + 0.12 * rn(P, (26, 26, 5), 45, 2)
            if nr == 3:                                                                          # Mooreiche: dunkler Grund, Jahrringe und Streifen heller
                x = P[:, 0]; r_ = np.hypot(x + 0.05, y + 0.115) + 0.0040 * rn(P, (9, 9, 3.2), 1) + 0.0012 * rn(P, (40, 40, 9), 2); ph = r_ / 0.0075; ph -= np.floor(ph)
                t = 0.36 + 0.26 * weich(0.30, 0.55, ph) * weich(1.0, 0.80, ph) + 0.17 * rn(P, (210, 210, 7), 3) + 0.10 * rn(P, (420, 420, 16), 4) + 0.08 * rn(P, (22, 22, 6), 6, 2) + 0.55 * np.clip(K - 0.05, 0, 0.35)
            t = t * (1 - 0.24 * weich(-0.200, -0.165, z) * weich(-0.055, -0.085, z)) * (1 - 0.18 * weich(0.175, 0.215, z)) * (1 - 0.12 * weich(-0.27, -0.295, z))       # Handschweiß, Schmutz an der Bindung und am Kolben
            t = t * (1 - 0.16 * weich(0.010, 0.0, np.abs(P[:, 0])) * weich(-0.02, 0.02, z) * (y > -0.02))                                                                  # Bolzenrille
            fl = np.hypot(z - 0.120, (y + 0.0305) * 1.15) if nr == 1 else z * 0 + 1; t = t * (1 - 0.34 * weich(0.030, 0.012, fl) * (np.abs(N[:, 0]) > 0.6))                                              # Sengrand um das Zeichen
            return ton(t)
        if m == 'holz_spiegel': return ton(0.80 + 0.20 * rn(P, (300, 300, 30), 47))
        if m == 'holz_stiel':
            d = S - np.array(q0); u = np.c_[d @ ax, S[:, 1], d @ az]; t = holz(np.c_[u[:, 0], u[:, 1], u[:, 2]], K, (0.03, -0.07)); return ton(t * (1 - 0.22 * weich(-0.12, -0.25, u[:, 2])) * (1 - 0.35 * weich(0.18, 0.215, u[:, 2])))
        if m == 'holz_schnitt': return ton(0.86 + 0.10 * rn(P, (300, 300, 60), 9) + 0.5 * np.clip(K, -0.3, 0.3))
        if m == 'holz_innen': return np.full((len(P), 3), 0.75)
        if m in ('stahl_dunkel',): return blank(P, K, 0.72)
        if m in ('buegel_stahl', 'stahl_abzug', 'stahl_steigbuegel', 'stahl_poliert') and nr == 2:
            c = blank(P, K, 0.80 if m != 'stahl_poliert' else 0.74, 1.0)
            if m == 'buegel_stahl': c = c * (1 - 0.30 * weich(0.062, 0.040, np.abs(P[:, 0])))[:, None]
            if teil == 'becken_anhaenger_axt': c = c * (0.62 + 0.10 * rn(P, (90, 90, 90), 46))[:, None]                 # Blatt dunkler geschmiedet, die Schneide (stahl_schliff) blank
            return c
        if m == 'stahl_schliff': return np.clip(0.95 + 0.05 * rn(P, (400, 400, 400), 48), 0, 1)[:, None] * np.ones(3)
        if m in ('bronze', 'bronze_einlage'): return bronze(P, K) if m == 'bronze' else np.full((len(P), 3), 0.96)
        if m in ('gold', 'gold_abzug', 'gold_steigbuegel'): return gold(P, K)
        if m in ('stahl_geblaeut', 'buegel_geblaeut', 'stahl_steigbuegel'): return blau(P, K)
        if m == 'gravur_dunkel': return np.full((len(P), 3), 0.9)
        if m == 'rune': return np.full((len(P), 3), 1.0)
        if m in ('eisen_geschmiedet', 'eisen_abzug', 'eisen_steigbuegel'):
            c = eisen(P, K, 0.46 if teil != 'armbrust_abzug' else 0.60, 0.55 if teil != 'armbrust_abzug' else 0.15)
            if teil == 'rumpf_spitzhacke': x = (S - np.array(q0)) @ ax; b = np.maximum(weich(-0.165, -0.205, x), weich(0.135, 0.165, x))[:, None]; c = c * (1 - b) + b * (0.86 + 0.10 * rn(P, (300, 300, 300), 15))[:, None]
            if m == 'eisen_steigbuegel': b = (weich(0.349, 0.3525, P[:, 2]) * weich(0.075, 0.045, np.abs(P[:, 0])) * weich(0.0, -0.6, N[:, 2]))[:, None]; c = c * (1 - b) + b * (0.80 + 0.12 * rn(P, (200, 200, 200), 16))[:, None]     # blank getretene Innenseite
            return c
        if m == 'eisen_buegel': return eisen(P, K, 0.42, 0.42) * (1 - 0.25 * weich(0.060, 0.040, np.abs(P[:, 0])))[:, None]
        if m == 'geweih': t = 0.88 + 0.10 * rn(P, (320, 320, 90), 21) + 0.4 * np.clip(K, 0, 0.3) - 0.18 * weich(0.2, 0.7, rn(P, (180, 180, 180), 22)); return ton(t, (0.9, 1.15, 1.5))
        if m == 'horn': return ton(0.80 + 0.22 * rn(P, (300, 300, 30), 23) + 0.4 * np.clip(K, 0, 0.3), (0.9, 1.1, 1.3))
        if m in ('schnur_hanf', 'schnur_rot', 'sehne_hanf', 'sehne_hell'): return ton(0.80 + 0.13 * rn(P, (420, 420, 420), 24) + 0.10 * rn(P, (60, 60, 60), 25), (0.95, 1.05, 1.2))
        if m == 'leder_tasche': return leder(P, S, K, N)
        if m == 'leder_dunkel': return ton(0.68 + 0.17 * rn(P, (60, 60, 60), 28, 2) + 0.08 * rn(P, (260, 260, 260), 30) + 1.4 * np.clip(K, 0, 0.3) - 0.6 * np.clip(-K, 0, 0.3), (0.95, 1.05, 1.15))
        if m in ('eiche_dunkel', 'stahl_kantig'): return np.full((len(P), 3), 0.94)
        return np.full((len(P), 3), 0.97)
    return regeln


def messen(pfad, nr=1):
    """Punkte aus Vertrag 2.6 an der fertigen GLB nachmessen (mm, GLB-Achsen)"""
    import numpy as np
    from waffe_farbe import Glb
    T = {}; dreh = {n['name']: n.get('translation') for n in Glb(pfad).js['nodes']}
    for t, m, _, P, N, I in Glb(pfad).stuecke(): T.setdefault(t, []).append((m, P, I))
    def schnitt(teil, ac, w, stoff=''):                                                      # Schnittpunkte aller Kanten mit der Ebene Achse = w
        out = []
        for m, P, I in T[teil]:
            if stoff and not re.search(stoff, m): continue
            for a, b in ((0, 1), (1, 2), (2, 0)):
                A, B = P[I[:, a]], P[I[:, b]]; k = (A[:, ac] - w) * (B[:, ac] - w) <= 0; k &= np.abs(A[:, ac] - B[:, ac]) > 1e-9; t = ((w - A[k][:, ac]) / (B[k][:, ac] - A[k][:, ac]))[:, None]; out.append(A[k] + (B[k] - A[k]) * t)
        return np.vstack(out)
    mitte = lambda q: (q.min(0) + q.max(0)) / 2
    Z = []
    def zeile(name, ist, soll): Z.append((name, soll, [round(float(v) * 1000, 1) if v is not None else None for v in ist], max(abs(float(i) * 1000 - s) for i, s in zip(ist, soll) if s is not None)))
    buegel = r'buegel|stahl_b|blau'
    q = np.vstack([P for _, P, _ in T['pfeil']]); zeile('Bolzenende (z)', (None, None, q[:, 2].min()), (None, None, 0)); zeile('Nuss, Achse', dreh['armbrust_nuss'], (0, -14, 4))
    n = schnitt('armbrust_nuss', 0, 0.0115); v = n[(n[:, 1] > -0.0005) & (n[:, 1] < 0.0025)]; zeile('Sehne liegt an den Fingern (z)', (None, None, v[:, 2].min() - 0.003), (None, None, 0))
    for s, vz in (('l', 1), ('r', -1)): q = mitte(schnitt('armbrust_buegel_' + s, 0, vz * 0.290, buegel)); zeile('Sehnenkerbe ' + s, (vz * 0.290, q[1], q[2]), (vz * 290, 0, 150))
    q = mitte(schnitt('armbrust_buegel_l', 0, 0.0005, buegel)); zeile('Bügelmitte', (0, q[1], q[2]), (0, -26, 255))
    q = np.vstack([P for _, P, _ in T['armbrust_beschlag'] + T['armbrust']]); e = q[q[:, 2] < q[:, 2].min() + 0.0012]; zeile('Kolbenende', ((e[:, 0].min() + e[:, 0].max()) / 2, (e[:, 1].min() + e[:, 1].max()) / 2, q[:, 2].min()), (0, -30, -300))
    q = schnitt('armbrust', 2, -0.120, 'holz'); print('Griff bei z −120: x %.1f … %.1f, unten y %.1f, oben y %.1f' % (q[:, 0].min() * 1000, q[:, 0].max() * 1000, q[:, 1].min() * 1000, q[:, 1].max() * 1000)); zeile('rechte Hand, Unterseite Griff (y)', (None, q[:, 1].min(), None), (None, -45, None))
    zeile('Abzug, Drehpunkt', dreh['armbrust_abzug'], (0, -30, -30)); q = np.vstack([P for _, P, _ in T['armbrust_abzug']]); e = q[q[:, 2] < q[:, 2].min() + 0.0004]; zeile('Abzug, Ende', (0, (e[:, 1].min() + e[:, 1].max()) / 2, q[:, 2].min()), (0, -65, -160))
    q = schnitt('armbrust', 2, 0.110, 'holz'); zeile('linke Hand, Unterseite (y)', (None, q[:, 1].min(), None), (None, -55, None)); print('Stütze bei z 110: Breite %.1f, Höhe %.1f' % ((q[:, 0].max() - q[:, 0].min()) * 1000, (q[:, 1].max() - q[:, 1].min()) * 1000))
    q = schnitt('armbrust_beschlag', 0, 0.0005, 'eisen|stahl|messing|bronze|gold'); q = q[q[:, 2] > 0.30]; zeile('Steigbügel, Innenkante vorn', (0, (q[:, 1].min() + q[:, 1].max()) / 2, q[:, 2].min()), (0, -25, 350)); print('vorderster Punkt z %.1f' % (q[:, 2].max() * 1000))
    for z in (0.302, 0.320, 0.338): q = schnitt('armbrust_beschlag', 2, z); print('Steigbügel bei z %d: innen breit %.1f' % (z * 1000, 1000 * (q[q[:, 0] > 0][:, 0].min() - q[q[:, 0] < 0][:, 0].max())), end='; ')
    b = np.vstack([P for t in T if t.startswith('armbrust') and 'buegel' not in t for _, P, _ in T[t]]); b = b[(b[:, 2] > -0.02) & (b[:, 2] < 0.2215)]; print('\nbreiteste Stelle z −20 … 221 (vor der Bindung): x ±%.1f' % (np.abs(b[:, 0]).max() * 1000))
    for n, so, i, d in Z: print('%-34s Soll %-24s Ist %-26s Abweichung %.1f mm %s' % (n, tuple(so), tuple(i), d, 'ok' if d <= 2 else 'PRÜFEN'))


GRUPPE = lambda t: 'armbrust' if t.startswith('armbrust') else t.split('_runen')[0]


def bauen(nr):
    name = 'waffe%d' % nr; pfad = os.path.join(HIER, name + '.sculta'); text = skript(nr)
    open(pfad, 'w').write(text)
    if '--nur-skript' in sys.argv: return
    tmp = tempfile.mkdtemp(); out = os.path.join(tmp, name + '.glb')
    r = subprocess.run([SCULTA, 'eval', '--strict', '--scene', '--out', out, pfad], capture_output=True, text=True)
    print('\n'.join(l[:400] for l in (r.stdout + r.stderr).splitlines() if 'ERR' in l or 'WT=' in l and 'WT=ok' not in l))
    if r.returncode or not os.path.exists(out): sys.exit('Fehler beim Bau von ' + name)
    import waffe_farbe
    waffe_farbe.verbinden(out); waffe_farbe.einfaerben(out, regeln_fuer(nr), GRUPPE)
    d = waffe_farbe.dreiecke(out); print('%s: %d Dreiecke' % (name, sum(d.values())), d)
    shutil.move(out, os.path.join(HIER, name + '.glb')); shutil.rmtree(tmp)          # fertiges GLB erst am Schluss ersetzen


if __name__ == '__main__':
    for nr in [int(a) for a in sys.argv[1:] if a in ('1', '2', '3')] or sorted(STUFEN):
        if '--messen' not in sys.argv: bauen(nr)
        else: print('Stufe %d' % nr); messen(os.path.join(HIER, 'waffe%d.glb' % nr), nr)
