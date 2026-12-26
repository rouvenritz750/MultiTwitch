# Grenzwacht – Haare/Bärte der drei menschlichen Bogenschützen (Agent HAARE).
# Erzeugt haare1.sculta … haare3.sculta. Aufruf:  python3 haare_gen.py [1 2 3]
# Braucht python3 mit numpy, scipy, scikit-image und pymeshlab (pip install scikit-image pymeshlab).
#
# Idee: Der Kopf aus koerper.glb (Teil kopf) wird um den Punkt C radial abgetastet (Karte r(Azimut, Höhe)).
# Jede Haarsträhne wächst schrittweise von ihrer Wurzel auf der Kopfhaut entlang eines Strömungsfeldes
# (Wirbel am Hinterkopf, Scheitel, Schwerkraft, leichte Unordnung). Solange die Strähne auf dem Kopf liegt,
# hält sie die Soll-Höhe über der Haut; unterhalb der breitesten Stelle fällt sie frei nach unten.
# Daraus werden in Sculta sich verjüngende sweep()-Strähnen; Lagen werden mit remesh / smooth_add zu einer
# geschlossenen, glatten Haarmasse mit Strähnen-Rillen verschmolzen und auf das Dreiecksbudget dezimiert.
# Koordinaten wie in Sculta: Meter, Z oben, Blick −Y, linke Körperseite +X.
import json, math, os, struct, sys
import numpy as np

HIER = os.path.dirname(os.path.abspath(__file__))
C = np.array([0.0, -0.06, 1.68])          # Abtastmitte (im Schädel)
KARTE = os.environ.get('HAARE_KARTE', os.path.join(HIER, '__pycache__', 'haare_karte.npz'))


# ------------------------------------------------------------------ Kopf aus koerper.glb lesen
def lies_glb(pfad, namen):
    b = open(pfad, 'rb').read()
    off = 12; js = None; bo = None
    while off < len(b):
        ln, typ = struct.unpack_from('<II', b, off)
        if typ == 0x4E4F534A: js = json.loads(b[off + 8:off + 8 + ln])
        elif typ == 0x004E4942: bo = off + 8
        off += 8 + ln
    CT = {5126: ('f', 4), 5125: ('I', 4), 5123: ('H', 2), 5121: ('B', 1)}
    NC = {'SCALAR': 1, 'VEC3': 3}
    def acc(i):
        a = js['accessors'][i]; v = js['bufferViews'][a['bufferView']]
        f, _ = CT[a['componentType']]; n = NC[a['type']]
        st = bo + v.get('byteOffset', 0) + a.get('byteOffset', 0)
        return np.array(struct.unpack_from('<' + f * (a['count'] * n), b, st)).reshape(-1, n)
    V = []; F = []; nv = 0
    for node in js['nodes']:
        if node.get('name') not in namen or 'mesh' not in node: continue
        t = np.array(node.get('translation', [0, 0, 0]))
        for p in js['meshes'][node['mesh']]['primitives']:
            P = acc(p['attributes']['POSITION']) + t
            I = acc(p['indices']).reshape(-1, 3).astype(int)
            V.append(np.c_[P[:, 0], -P[:, 2], P[:, 1]]); F.append(I + nv); nv += len(P)
    return np.vstack(V), np.vstack(F)


def radialkarte():
    kenn = os.path.getsize(os.path.join(HIER, 'koerper.glb'))
    if os.path.exists(KARTE):
        k = np.load(KARTE)
        if 'kenn' in k and int(k['kenn']) == kenn: return k
    V, F = lies_glb(os.path.join(HIER, 'koerper.glb'), ['kopf', 'hals'])
    A = V[F[:, 0]]; e1 = V[F[:, 1]] - A; e2 = V[F[:, 2]] - A; t0 = C - A
    q = np.cross(t0, e1); tq = (e2 * q).sum(1)
    AZ = np.arange(0, 360, 2.0); EL = np.arange(-70, 90.1, 2.0)
    near = np.zeros((len(EL), len(AZ))); far = np.zeros_like(near)
    for i, e in enumerate(EL):
        for j, a in enumerate(AZ):
            d = richtung(a, e)
            p = np.cross(d, e2); det = (e1 * p).sum(1)
            ok = np.abs(det) > 1e-14; inv = np.where(ok, 1 / np.where(ok, det, 1), 0)
            u = (t0 * p).sum(1) * inv; v = (q @ d) * inv; t = tq * inv
            m = ok & (u >= -1e-9) & (v >= -1e-9) & (u + v <= 1 + 1e-9) & (t > 0)
            near[i, j] = t[m].min(); far[i, j] = t[m].max()
    os.makedirs(os.path.dirname(KARTE), exist_ok=True)
    np.savez(KARTE, az=AZ, el=EL, near=near, far=far, kenn=kenn)
    return np.load(KARTE)


def richtung(a, e):
    a, e = math.radians(a), math.radians(e)
    return np.array([math.cos(e) * math.sin(a), -math.cos(e) * math.cos(a), math.sin(e)])


def winkel(d):
    d = d / np.linalg.norm(d)
    return math.degrees(math.atan2(d[0], -d[1])) % 360, math.degrees(math.asin(max(-1, min(1, d[2]))))


class Kopf:
    def __init__(s):
        k = radialkarte(); s.az = k['az']; s.el = k['el']; s.near = k['near']; s.far = k['far']

    def r(s, a, e, welche='far'):
        M = s.far if welche == 'far' else s.near
        e = max(s.el[0], min(s.el[-1], e))
        fi = (e - s.el[0]) / 2.0; i0 = min(int(fi), len(s.el) - 2); ti = fi - i0
        fj = (a % 360) / 2.0; j0 = int(fj) % len(s.az); j1 = (j0 + 1) % len(s.az); tj = fj - int(fj)
        return ((1 - ti) * ((1 - tj) * M[i0, j0] + tj * M[i0, j1]) + ti * ((1 - tj) * M[i0 + 1, j0] + tj * M[i0 + 1, j1]))

    def P(s, a, e, welche='far'):
        return C + s.r(a, e, welche) * richtung(a, e)

    def normale(s, a, e, welche='far'):
        h = 1.0
        da = s.P(a + h, e, welche) - s.P(a - h, e, welche)
        de = s.P(a, e + h, welche) - s.P(a, e - h, welche)
        n = np.cross(da, de); n /= np.linalg.norm(n)
        if n @ richtung(a, e) < 0: n = -n
        return n

    def auf(s, a, e, h, welche='far'):
        """Punkt h Meter über der Haut (entlang der Flächennormale)."""
        return s.P(a, e, welche) + h * s.normale(a, e, welche)

    def abstand(s, p, welche='far'):
        """Radialer Abstand des Punktes p über der Haut, umgerechnet auf Normalenabstand."""
        d = p - C; a, e = winkel(d)
        cosw = max(0.35, s.normale(a, e, welche) @ (d / np.linalg.norm(d)))
        return (np.linalg.norm(d) - s.r(a, e, welche)) * cosw, a, e, cosw


KOPF = None


def kopf():
    global KOPF
    if KOPF is None: KOPF = Kopf()
    return KOPF


# ------------------------------------------------------------------ Hilfen
def norm(v):
    n = np.linalg.norm(v); return v / n if n > 1e-12 else v


def rauschen(seed, t, f=1.0):
    """Glattes 1D-Rauschen (Summe von Sinus) in [-1, 1]."""
    r = np.random.default_rng(seed); ph = r.uniform(0, 2 * math.pi, 3); fr = r.uniform(0.7, 1.4, 3) * f
    return (math.sin(fr[0] * t + ph[0]) + 0.5 * math.sin(2.1 * fr[1] * t + ph[1]) + 0.25 * math.sin(4.3 * fr[2] * t + ph[2])) / 1.75


def poisson(maske, abstand_grad, seed, versuche=6000):
    """Wurzelpunkte (a, e) gleichmäßig auf der Kugel innerhalb der Maske."""
    r = np.random.default_rng(seed); pts = []
    for _ in range(versuche):
        a = r.uniform(0, 360); e = math.degrees(math.asin(r.uniform(-1, 1)))
        if not maske(a, e): continue
        d = richtung(a, e)
        if all(math.degrees(math.acos(max(-1, min(1, d @ q[2])))) > abstand_grad for q in pts):
            pts.append((a, e, d))
    return [(a, e) for a, e, _ in pts]


def wachse(a0, e0, feld, laenge, hoehe, ende, ds=0.004, seed=0, welche='far', wurzeltiefe=-0.0015, max_frei=None):
    """Strähne wachsen lassen. feld(p, n, s) -> Wunschrichtung (3D). hoehe(s) Soll-Höhe der Mittellinie
    über der Haut, solange sie anliegt. ende(p, s) -> True beendet. Rückgabe: Punktliste."""
    K = kopf()
    p = K.auf(a0, e0, wurzeltiefe, welche)
    pts = [p]; s = 0.0
    while s < laenge:
        h, a, e, cosw = K.abstand(p, welche)
        n = K.normale(a, e, welche)
        f = norm(feld(p, n, s))
        anliegend = h <= hoehe(s) + 0.002
        if anliegend:
            # tangential halten, aber nach unten fallen lassen, wenn die Fläche überhängt
            ft = f - n * (f @ n)
            if f @ n > 0: ft = f  # will abheben (frei)
            f = norm(ft) if np.linalg.norm(ft) > 1e-6 else f
        q = p + ds * f
        hq, aq, eq, cq = K.abstand(q, welche)
        soll = hoehe(s + ds) if s + ds > 0.012 else wurzeltiefe + (hoehe(0.012) - wurzeltiefe) * (s + ds) / 0.012
        if hq < soll or (anliegend and f @ n <= 0 and hq < soll + 0.004):
            q = C + norm(q - C) * (K.r(aq, eq, welche) + soll / cq)
        elif max_frei is not None and hq > soll + max_frei(s):
            q = C + norm(q - C) * (K.r(aq, eq, welche) + (soll + max_frei(s)) / cq)
        p = q; pts.append(p); s += ds
        if ende(p, s): break
    return pts


# ------------------------------------------------------------------ Sculta-Ausgabe
def fz(x): return ('%.4f' % x).rstrip('0').rstrip('.') if abs(x) > 1e-9 else '0'


def pfad(pts):
    return '[' + ', '.join('(%s, %s, %s)' % (fz(p[0]), fz(p[1]), fz(p[2])) for p in pts) + ']'


def glaetten(pts, n=6):
    P = np.array(pts)
    for _ in range(n):
        Q = P.copy(); Q[1:-1] = 0.25 * P[:-2] + 0.5 * P[1:-1] + 0.25 * P[2:]; P = Q
    return list(P)


def ausduennen(pts, abst=0.006):
    pts = glaetten(pts)
    # gleichmäßig nach Bogenlänge neu abtasten
    P = np.array(pts); L = np.r_[0, np.cumsum(np.linalg.norm(np.diff(P, axis=0), axis=1))]
    n = max(2, int(round(L[-1] / abst)) + 1)
    S = np.linspace(0, L[-1], n)
    pts = [np.array([np.interp(x, L, P[:, k]) for k in range(3)]) for x in S]
    return glaetten(pts, 2)
    out = [pts[0]]
    for p in pts[1:-1]:
        if np.linalg.norm(p - out[-1]) >= abst: out.append(p)
    if np.linalg.norm(pts[-1] - out[-1]) > abst * 0.3: out.append(pts[-1])
    else: out[-1] = pts[-1]
    return out


def strang(pts, r, prof=(1.0, 1.0), wurzel=0.35, spitze=0.12, segs=10, abst=0.006, flach=None):
    """sweep mit sich verjüngendem Querschnitt; prof = (breite, dicke) relativ."""
    pts = ausduennen(pts, abst)
    if len(pts) < 3: return None
    n = len(pts); sc = []
    for i in range(n):
        t = i / (n - 1)
        w = min(1.0, wurzel + (1 - wurzel) * min(1, t / 0.18)) if wurzel < 1 else 1.0
        w *= 1.0 if t < 0.55 else (1 - (1 - spitze) * ((t - 0.55) / 0.45) ** 1.3)
        sc.append(round(w, 3))
    prof2d = 'ellipse2d(%s, %s, segs=%d)' % (fz(r * prof[0]), fz(r * prof[1]), segs) if prof != (1.0, 1.0) else 'circle2d(%s, segs=%d)' % (fz(r), segs)
    return 'sweep(%s, %s, scales=[%s], cap="round")' % (prof2d, pfad(pts), ', '.join(fz(x) for x in sc))


# ------------------------------------------------------------------ Haaransatz
def tab(x, T):
    """lineare Interpolation in Tabelle [(x, y), ...]"""
    if x <= T[0][0]: return T[0][1]
    for (x0, y0), (x1, y1) in zip(T, T[1:]):
        if x <= x1: return y0 + (y1 - y0) * (x - x0) / (x1 - x0)
    return T[-1][1]


def symm(a): a = a % 360; return a if a <= 180 else 360 - a


# Untergrenze der Kopfhaut-Behaarung (Höhenwinkel e über Azimut a; 0 = Stirnmitte, 90 = Ohr, 180 = Nacken)
ANSATZ = [(0, 45.5), (15, 44.5), (28, 41), (38, 35), (46, 27), (54, 19), (62, 9), (67, 0), (70, -16), (73, -24),
          (80, -25), (100, -26), (118, -26), (132, -30), (148, -42), (165, -50), (180, -52)]


def im_ohr(a, e, rand=0.0):
    sa = symm(a)
    return ((sa - 91) / (15 + rand)) ** 2 + ((e + 13) / (19 + rand)) ** 2 < 1


def buesche(seed, schritt, tiefe, streu=0.3, a0=0.0, a1=360.0):
    """Schnittkontur aus Büscheln: Liste (Mitte, Länge, Halbbreite) in Grad/Metern."""
    rr = np.random.default_rng(seed); B = []; a = a0
    while a < a1:
        w = schritt * rr.uniform(0.7, 1.4)
        B.append((a + w / 2, tiefe * rr.uniform(1 - streu, 1 + streu), w * 0.62))
        a += w
    return B


def kontur(a, B):
    """Zusatzlänge (>=0) der Büschel am Azimut-Array a: runde (parabolische) Spitzen."""
    out = np.zeros_like(a)
    for m, t, hw in B:
        d = ((a - m + 180) % 360 - 180) / hw
        out = np.maximum(out, t * (1 - d * d))
    return out


def schnitt(feld, grenze_fn, weich=0.0006):
    """Haar unterhalb einer Kontur abschneiden (stumpfer, runder Schnitt statt Zacken).
    grenze_fn(a, e, X, Y, Z) -> Wert > 0 bedeutet: Punkt liegt unterhalb des Schnitts (Abstand in m)."""
    kos = kos_karte('near')
    for z0 in range(0, feld.n[2], 40):
        i0 = np.array([0, 0, z0]); i1 = np.array([feld.n[0], feld.n[1], min(feld.n[2], z0 + 40)])
        X, Y, Z = feld.koord(i0, i1)
        d, a, e = feld.hautabstand(X, Y, Z, 'near', kos)
        sl = tuple(slice(i0[q], i1[q]) for q in range(3))
        g = grenze_fn(a, e, X, Y, Z, d)
        feld.F[sl] = smax(feld.F[sl], g, weich).astype(np.float32)


def symm_arr(a):
    a = a % 360
    return np.minimum(a, 360 - a)


def tab_arr(x, tabelle):
    xs, ys = zip(*tabelle)
    return np.interp(x, xs, ys)


def nacken_schnitt(F, seed, unter=-1.0, frei=0.0045, ueber=9.0):
    """Zurückgekämmtes Haar: flach anliegender Saum am Nacken mit kurzen, runden Spitzen (kein Zottel)."""
    B = buesche(seed, 4.0, 2.0, 0.5)
    def g(a, e, X, Y, Z, d):
        sa = symm_arr(a); ec = tab_arr(sa, ANSATZ) - unter - kontur(a, B)
        g1 = (ec - e) * 0.0018
        g2 = np.minimum((ec + ueber - e) * 0.0018, d - frei - np.maximum(e - ec, 0) * 0.0005)   # Zotteln weg, Saum läuft keilförmig aus
        return np.where(sa > 72, np.maximum(g1, g2), -1.0)
    schnitt(F, g, weich=0.0025)


def mit_saum(ende, ueber=2.5):
    """Strähne endet spätestens kurz unter dem Haaransatz (Nacken/Seiten): kein Zackensaum."""
    def f(p, s):
        if ende(p, s): return True
        a, e = winkel(p - C)
        return symm(a) > 70 and e < tab(symm(a), ANSATZ) - ueber
    return f


def behaart(a, e, rand=0.0):
    return e > tab(symm(a), ANSATZ) + rand and not im_ohr(a, e, -rand * 2)


# ------------------------------------------------------------------ Strähnen als eigene geschlossene Netze
def band(pts, breite, dicke, M=8, abst=0.005, wurzel=0.35, spitze=0.08, welche='far', spitz_aus=0.6, dicke_wurzel=None):
    """Flache, sich verjüngende Strähne (Linsenquerschnitt), flach auf der Kopfhaut ausgerichtet.
    Liefert facets(...)-Text (geschlossen, außen orientiert)."""
    K = kopf()
    pts = ausduennen(pts, abst)
    n = len(pts)
    if n < 3: return None
    P = np.array(pts)
    T = np.gradient(P, axis=0); T = T / np.linalg.norm(T, axis=1)[:, None]
    ringe = []
    for i in range(n):
        t = i / (n - 1)
        a, e = winkel(P[i] - C)
        N = K.normale(a, e, welche)
        N = N - T[i] * (N @ T[i]); N = norm(N); B = np.cross(T[i], N)
        f = min(1.0, wurzel + (1 - wurzel) * min(1, t / 0.2))
        if t > spitz_aus: f *= 1 - (1 - spitze) * ((t - spitz_aus) / (1 - spitz_aus)) ** 1.2
        w = breite * f; d = dicke * (0.55 + 0.45 * f)
        ringe.append([P[i] + B * w * math.cos(2 * math.pi * k / M) + N * d * math.sin(2 * math.pi * k / M) for k in range(M)])
    V = [q for r in ringe for q in r]
    s0 = len(V); V.append(P[0] - T[0] * dicke * 0.5)
    s1 = len(V); V.append(P[-1] + T[-1] * dicke * 0.5)
    F = []
    for i in range(n - 1):
        for k in range(M):
            k1 = (k + 1) % M
            F.append((i * M + k, (i + 1) * M + k, (i + 1) * M + k1, i * M + k1))
    for k in range(M):
        k1 = (k + 1) % M
        F.append((s0, k, k1))
        F.append((s1, (n - 1) * M + k1, (n - 1) * M + k))
    # Orientierung prüfen (Volumen > 0), sonst umdrehen
    Vn = np.array(V); vol = 0
    for f in F:
        for j in range(1, len(f) - 1):
            vol += np.dot(Vn[f[0]], np.cross(Vn[f[j]], Vn[f[j + 1]]))
    if vol < 0: F = [tuple(reversed(f)) for f in F]
    return 'facets(points=[%s], faces=[%s])' % (
        ','.join('(%s,%s,%s)' % (fz(q[0]), fz(q[1]), fz(q[2])) for q in V),
        ','.join('[' + ','.join(str(x) for x in f) + ']' for f in F))


# ------------------------------------------------------------------ Abstandsfeld (SDF) + Surface Nets
def karte_arr(M, az, el, a, e):
    e = np.clip(e, el[0], el[-1] - 1e-6)
    fi = (e - el[0]) / 2.0; i0 = np.minimum(fi.astype(int), len(el) - 2); ti = fi - i0
    fj = (a % 360) / 2.0; j0 = fj.astype(int) % len(az); j1 = (j0 + 1) % len(az); tj = fj - np.floor(fj)
    return (1 - ti) * ((1 - tj) * M[i0, j0] + tj * M[i0, j1]) + ti * ((1 - tj) * M[i0 + 1, j0] + tj * M[i0 + 1, j1])


_KOS = {}


def kos_karte(welche):
    """cos(Winkel Normale/Radialrichtung) auf dem Kartenraster."""
    if welche in _KOS: return _KOS[welche]
    K = kopf(); out = np.zeros((len(K.el), len(K.az)))
    for i, e in enumerate(K.el):
        for j, a in enumerate(K.az):
            ee = min(max(e, K.el[0] + 1.1), K.el[-1] - 1.1)
            out[i, j] = max(0.3, K.normale(a, ee, welche) @ richtung(a, ee))
    _KOS[welche] = out
    return out


class Feld:
    def __init__(s, lo, hi, h):
        s.h = h; s.lo = np.array(lo, float)
        s.n = np.ceil((np.array(hi) - s.lo) / h).astype(int) + 1
        s.F = np.full(tuple(s.n), 0.02, np.float32)

    def koord(s, i0, i1):
        ax = [s.lo[k] + s.h * np.arange(i0[k], i1[k]) for k in range(3)]
        return np.meshgrid(*ax, indexing='ij')

    def box(s, bmin, bmax):
        i0 = np.maximum(np.floor((np.array(bmin) - s.lo) / s.h).astype(int), 0)
        i1 = np.minimum(np.ceil((np.array(bmax) - s.lo) / s.h).astype(int) + 1, s.n)
        return i0, i1

    def smin(s, i0, i1, d, k):
        sl = tuple(slice(i0[q], i1[q]) for q in range(3))
        a = s.F[sl]
        if k <= 0: s.F[sl] = np.minimum(a, d); return
        hh = np.maximum(k - np.abs(a - d), 0) / k
        s.F[sl] = np.minimum(a, d) - hh * hh * k * 0.25

    def hautabstand(s, X, Y, Z, welche='near', kos=None):
        K = kopf(); dx, dy, dz = X - C[0], Y - C[1], Z - C[2]
        rr = np.sqrt(dx * dx + dy * dy + dz * dz) + 1e-9
        a = np.degrees(np.arctan2(dx, -dy)) % 360; e = np.degrees(np.arcsin(np.clip(dz / rr, -1, 1)))
        M = K.near if welche == 'near' else K.far
        r = karte_arr(M, K.az, K.el, a, e)
        c = karte_arr(kos, K.az, K.el, a, e) if kos is not None else 1.0
        return (rr - r) * c, a, e


def knick_kappen(pts, max_winkel=55.0, fenster=3):
    """Strähne am ersten scharfen Knick abschneiden (verhindert Knäuel/Klumpen)."""
    P = np.array(pts)
    if len(P) < 2 * fenster + 2: return pts
    for i in range(fenster, len(P) - fenster):
        a = norm(P[i] - P[i - fenster]); b = norm(P[i + fenster] - P[i])
        if math.degrees(math.acos(max(-1, min(1, a @ b)))) > max_winkel:
            return pts[:i + 1]
    return pts


def strang_sdf(feld, pts, breite, dicke, k=0.0016, abst=0.003, wurzel=0.4, spitze=0.15, spitz_aus=0.55,
               welche='far', lift=None):
    """Abstandsfeld einer flachen, sich verjüngenden Strähne (Linsenquerschnitt) einmischen."""
    K = kopf()
    P = np.array(ausduennen(knick_kappen(pts), abst)); n = len(P)
    if n < 3: return
    T = np.gradient(P, axis=0); T /= np.linalg.norm(T, axis=1)[:, None]
    W = np.zeros(n); D = np.zeros(n); NN = np.zeros((n, 3))
    for i in range(n):
        t = i / (n - 1)
        a, e = winkel(P[i] - C)
        N = K.normale(a, e, welche); N = N - T[i] * (N @ T[i]); NN[i] = norm(N)
        f = min(1.0, wurzel + (1 - wurzel) * min(1, t / 0.2))
        if t > spitz_aus: f *= 1 - (1 - spitze) * ((t - spitz_aus) / (1 - spitz_aus)) ** 1.15
        W[i] = breite * f; D[i] = dicke * (0.6 + 0.4 * f)
    m = max(W.max(), D.max()) + k + feld.h * 2
    i0, i1 = feld.box(P.min(0) - m, P.max(0) + m)
    if np.any(i1 <= i0): return
    best = np.full(tuple(i1 - i0), 1.0, np.float32)
    for i in range(n - 1):
        a0, a1 = P[i], P[i + 1]; seg = a1 - a0; L2 = seg @ seg
        mm = max(W[i], W[i + 1], D[i], D[i + 1]) + k + feld.h * 2
        j0, j1 = feld.box(np.minimum(a0, a1) - mm, np.maximum(a0, a1) + mm)
        j0 = np.maximum(j0, i0); j1 = np.minimum(j1, i1)
        if np.any(j1 <= j0): continue
        X, Y, Z = feld.koord(j0, j1)
        q = np.stack([X, Y, Z], -1)
        u = np.clip(((q - a0) @ seg) / L2, 0, 1)
        c = a0 + u[..., None] * seg
        w = W[i] + (W[i + 1] - W[i]) * u; d = D[i] + (D[i + 1] - D[i]) * u
        Nv = NN[i] + (NN[i + 1] - NN[i]) * u[..., None]; Nv /= np.linalg.norm(Nv, axis=-1)[..., None]
        Tv = seg / math.sqrt(L2); Bv = np.cross(Tv, Nv)
        v = q - c
        bb = (v * Bv).sum(-1); nn = (v * Nv).sum(-1); al = v @ Tv
        f = np.sqrt((bb / w) ** 2 + (nn / d) ** 2 + (al / d) ** 2)
        sd = (f - 1) * np.minimum(w, d)
        sl = tuple(slice(j0[t] - i0[t], j1[t] - i0[t]) for t in range(3))
        best[sl] = np.minimum(best[sl], sd)
    feld.smin(i0, i1, best, k)


def surface_nets(F, lo, h):
    """Dualer Konturierer: liefert (Vertices, Dreiecke) der Fläche F = 0 (innen F < 0), außen orientiert."""
    inside = F < 0
    nx, ny, nz = F.shape
    c = np.zeros((nx - 1, ny - 1, nz - 1), np.uint8)
    corners = [(0, 0, 0), (1, 0, 0), (0, 1, 0), (1, 1, 0), (0, 0, 1), (1, 0, 1), (0, 1, 1), (1, 1, 1)]
    for bit, (a, b, d) in enumerate(corners):
        c |= (inside[a:nx - 1 + a, b:ny - 1 + b, d:nz - 1 + d].astype(np.uint8) << bit)
    act = (c != 0) & (c != 255)
    idx = np.full(c.shape, -1, np.int64)
    cells = np.argwhere(act); idx[act] = np.arange(len(cells))
    # Vertex je Zelle: Mittel der Nulldurchgänge auf den 12 Kanten
    acc = np.zeros((len(cells), 3)); cnt = np.zeros(len(cells))
    ci, cj, ck = cells[:, 0], cells[:, 1], cells[:, 2]
    edges = [((0, 0, 0), (1, 0, 0)), ((0, 1, 0), (1, 1, 0)), ((0, 0, 1), (1, 0, 1)), ((0, 1, 1), (1, 1, 1)),
             ((0, 0, 0), (0, 1, 0)), ((1, 0, 0), (1, 1, 0)), ((0, 0, 1), (0, 1, 1)), ((1, 0, 1), (1, 1, 1)),
             ((0, 0, 0), (0, 0, 1)), ((1, 0, 0), (1, 0, 1)), ((0, 1, 0), (0, 1, 1)), ((1, 1, 0), (1, 1, 1))]
    for p0, p1 in edges:
        f0 = F[ci + p0[0], cj + p0[1], ck + p0[2]].astype(float); f1 = F[ci + p1[0], cj + p1[1], ck + p1[2]].astype(float)
        m = (f0 < 0) != (f1 < 0)
        t = np.where(m, f0 / np.where(m, f0 - f1, 1), 0)
        pos = np.array(p0)[None, :] + t[:, None] * (np.array(p1) - np.array(p0))[None, :]
        acc[m] += pos[m]; cnt[m] += 1
    V = lo + h * (cells + acc / cnt[:, None])
    tris = []
    # Kante in Achsrichtung ax zwischen Gitterpunkt g und g+e_ax; die vier Zellen drumherum
    for ax in range(3):
        o1, o2 = [(1, 2), (0, 2), (0, 1)][ax]
        sl0 = [slice(None)] * 3; sl1 = [slice(None)] * 3
        sl0[ax] = slice(0, F.shape[ax] - 1); sl1[ax] = slice(1, F.shape[ax])
        a = inside[tuple(sl0)]; b = inside[tuple(sl1)]
        ch = a != b
        g = np.argwhere(ch)
        g = g[(g[:, o1] >= 1) & (g[:, o2] >= 1) & (g[:, o1] < F.shape[o1] - 1) & (g[:, o2] < F.shape[o2] - 1)]
        if ax < 3: g = g[g[:, ax] < F.shape[ax] - 1]
        def cell(d1, d2):
            q = g.copy(); q[:, o1] -= d1; q[:, o2] -= d2
            return idx[q[:, 0], q[:, 1], q[:, 2]]
        c00, c10, c11, c01 = cell(1, 1), cell(0, 1), cell(0, 0), cell(1, 0)
        flip = a[g[:, 0], g[:, 1], g[:, 2]]  # innen -> außen entlang +ax
        if ax == 1: flip = ~flip
        q1 = np.where(flip[:, None], np.c_[c00, c10, c11], np.c_[c00, c11, c10])
        q2 = np.where(flip[:, None], np.c_[c00, c11, c01], np.c_[c00, c01, c11])
        tris.append(q1); tris.append(q2)
    T = np.vstack(tris)
    T = T[(T >= 0).all(1)]
    return V, T


def obj_schreiben(pfad, V, T):
    with open(pfad, 'w') as o:
        o.write(''.join('v %.7f %.7f %.7f\n' % tuple(v) for v in V))
        o.write(''.join('f %d %d %d\n' % (t[0] + 1, t[1] + 1, t[2] + 1) for t in T))


def obj_lesen(pfad):
    V = []; T = []
    for l in open(pfad):
        if l.startswith('v '): V.append([float(x) for x in l.split()[1:4]])
        elif l.startswith('f '): T.append([int(x.split('/')[0]) - 1 for x in l.split()[1:4]])
    return np.array(V), np.array(T)


# ------------------------------------------------------------------ Bausteine
SCULTA = os.environ.get('SCULTA', '/home/user/sculta/sculta-main/target/release/sculta')
TMP = os.environ.get('HAARE_TMP', os.path.join(HIER, '__pycache__'))


def smoothstep(x0, x1, x):
    t = np.clip((x - x0) / (x1 - x0), 0, 1); return t * t * (3 - 2 * t)


def ansatz_arr(a, e, tabelle=None):
    """Grad über dem Haaransatz (negativ = außerhalb), Ohr ausgespart."""
    tabelle = tabelle or ANSATZ
    sa = np.where(a % 360 <= 180, a % 360, 360 - a % 360)
    m = e - np.interp(sa, [t[0] for t in tabelle], [t[1] for t in tabelle])
    ohr = np.sqrt(((sa - 91) / 15) ** 2 + ((e + 13) / 19) ** 2) - 1   # <0 im Ohr
    return np.minimum(m, ohr * 15)


def smax(a, b, k):
    hh = np.maximum(k - np.abs(a - b), 0) / k
    return np.maximum(a, b) + hh * hh * k * 0.25


def kappe(feld, dicke_fn, k=0.003, tief=0.004, tabelle=None, kr=0.004, region=None, welche='near'):
    """Grundschicht auf der Kopfhaut: Dicke dicke_fn(a, e, m) (m = Grad über Ansatz), am Ansatz auslaufend."""
    kos = kos_karte(welche)
    nz = feld.n[2]
    for z0 in range(0, nz, 40):
        i0 = np.array([0, 0, z0]); i1 = np.array([feld.n[0], feld.n[1], min(nz, z0 + 40)])
        X, Y, Z = feld.koord(i0, i1)
        d, a, e = feld.hautabstand(X, Y, Z, welche, kos)
        m = region(a, e) if region else ansatz_arr(a, e, tabelle)
        t = dicke_fn(a, e, m)
        sd = smax(d - t, -(d + tief), kr)
        feld.smin(i0, i1, sd.astype(np.float32), k)
    feld.kos = kos


def unter_haut_kappen(feld, tief=0.004, welche='near', kr=0.003):
    kos = kos_karte(welche)
    nz = feld.n[2]
    for z0 in range(0, nz, 40):
        i0 = np.array([0, 0, z0]); i1 = np.array([feld.n[0], feld.n[1], min(nz, z0 + 40)])
        X, Y, Z = feld.koord(i0, i1)
        d, a, e = feld.hautabstand(X, Y, Z, welche, kos)
        sl = tuple(slice(i0[q], i1[q]) for q in range(3))
        feld.F[sl] = smax(feld.F[sl], -(d + tief), kr).astype(np.float32)


def dezimieren(name, V, T, faces):
    """Sculta: Netz laden, auf faces Dreiecke reduzieren (QEM), zurücklesen."""
    os.makedirs(TMP, exist_ok=True)
    roh = os.path.join(TMP, name + '_roh.obj'); aus = os.path.join(TMP, name + '_dez.obj')
    obj_schreiben(roh, V, T)
    skr = os.path.join(TMP, name + '_dez.sculta')
    import subprocess
    for f in (faces, int(faces * 1.04), int(faces * 0.96), int(faces * 1.08), int(faces * 0.92), int(faces * 1.2), int(faces * 0.85)):
        if os.path.exists(aus): os.remove(aus)
        open(skr, 'w').write('x = load("%s") | repair() | decimate(faces=%d)\n' % (roh, f))
        r = subprocess.run([SCULTA, 'eval', '--strict', '--scene', '--out', aus], stdin=open(skr), capture_output=True, text=True)
        if 'ERR' not in r.stdout + r.stderr and os.path.exists(aus):
            return obj_lesen(aus)
        print('   (Versuch mit %d Dreiecken: %s)' % (f, (r.stdout + r.stderr).strip()[:160]))
    # Ersatzweg für Teile aus vielen kleinen Schalen: jede Schale einzeln mit Sculta reduzieren
    if '_einzel' not in name:
        return dezimieren_einzeln(name, V, T, faces)
    # letzter Ersatzweg: QEM mit Topologieerhalt (pymeshlab), Sculta prüft/repariert nur
    sys.path.insert(0, os.environ.get('HAARE_PYLIB3', HIER))
    import pymeshlab
    for f in (faces, int(faces * 1.15), int(faces * 1.3)):
        ms = pymeshlab.MeshSet(); ms.add_mesh(pymeshlab.Mesh(V, T))
        ms.meshing_decimation_quadric_edge_collapse(targetfacenum=f, preservetopology=True, preservenormal=True, qualitythr=0.6)
        m = ms.current_mesh(); obj_schreiben(roh, m.vertex_matrix().astype(float), m.face_matrix().astype(int))
        if os.path.exists(aus): os.remove(aus)
        open(skr, 'w').write('x = load("%s") | repair()\n' % roh)
        r = subprocess.run([SCULTA, 'eval', '--strict', '--scene', '--out', aus], stdin=open(skr), capture_output=True, text=True)
        if 'ERR' not in r.stdout + r.stderr and os.path.exists(aus):
            print('   (pymeshlab-Weg: %d Dreiecke)' % f)
            return obj_lesen(aus)
        print('   (pymeshlab %d: %s)' % (f, (r.stdout + r.stderr).strip()[:160]))
    raise SystemExit('Dezimieren fehlgeschlagen: ' + name)


def dezimieren_einzeln(name, V, T, faces):
    import subprocess
    for faktor in (1.0, 1.6, 2.5, 4.0):
        Vr, Tr = _dezimieren_einzeln(name, V, T, int(faces * faktor))
        roh = os.path.join(TMP, name + '_einzel_pruef.obj'); obj_schreiben(roh, Vr, Tr)
        r = subprocess.run([SCULTA, 'eval', '--strict', '--scene', '--out', os.path.join(TMP, name + '_einzel_pruef.glb')],
                           input='x = facets_pruef\n'.replace('facets_pruef', 'load("%s")' % roh), capture_output=True, text=True)
        if 'ERR' not in r.stdout + r.stderr:
            return Vr, Tr
        print('   (Schalen überschneiden sich nach Reduktion, Budget x%.1f: %s)' % (faktor, (r.stdout + r.stderr).strip()[:100]))
    raise SystemExit('Dezimieren fehlgeschlagen: ' + name)


def _dezimieren_einzeln(name, V, T, faces):
    """Viele getrennte Schalen (feine Strähnen): jede Schale mit anteiligem Budget einzeln reduzieren, dann zusammensetzen."""
    import scipy.sparse as sp, scipy.sparse.csgraph as cg, subprocess
    from concurrent.futures import ThreadPoolExecutor
    n = len(V)
    A = sp.coo_matrix((np.ones(len(T) * 3), (np.r_[T[:, 0], T[:, 1], T[:, 2]], np.r_[T[:, 1], T[:, 2], T[:, 0]])), shape=(n, n))
    k, lab = cg.connected_components(A, directed=False); fl = lab[T[:, 0]]
    teile = [np.nonzero(fl == c)[0] for c in range(k)]; teile = [t for t in teile if len(t)]
    gesamt = sum(len(t) for t in teile)
    def eins(args):
        j, idx = args
        Tc = T[idx]; used = np.unique(Tc); mp = -np.ones(n, int); mp[used] = np.arange(len(used))
        Vc, Tc = V[used], mp[Tc]
        ziel = max(28, int(round(faces * len(idx) / gesamt)))
        roh = os.path.join(TMP, '%s_e%d.obj' % (name, j)); aus = os.path.join(TMP, '%s_e%d_dez.obj' % (name, j))
        obj_schreiben(roh, Vc, Tc)
        for f in (ziel, int(ziel * 1.3), int(ziel * 1.7), int(ziel * 2.5), int(ziel * 3.5)):
            if os.path.exists(aus): os.remove(aus)
            r = subprocess.run([SCULTA, 'eval', '--strict', '--scene', '--out', aus],
                               input='x = load("%s") | repair() | decimate(faces=%d)\n' % (roh, f), capture_output=True, text=True)
            if 'ERR' not in r.stdout + r.stderr and os.path.exists(aus):
                return obj_lesen(aus)
        return None
    with ThreadPoolExecutor(8) as ex:
        res = list(ex.map(eins, enumerate(teile)))
    Vs, Ts, off, weg = [], [], 0, 0
    for r in res:
        if r is None: weg += 1; continue
        Vs.append(r[0]); Ts.append(r[1] + off); off += len(r[0])
    print('   (einzeln reduziert: %d Schalen, %d verworfen)' % (len(teile), weg))
    return np.vstack(Vs), np.vstack(Ts)


def facets_text(V, T):
    return 'facets(points=[%s], faces=[%s])' % (
        ','.join('(%.6f,%.6f,%.6f)' % tuple(v) for v in V).replace('-0.000000', '0.000000'),
        ','.join('[%d,%d,%d]' % tuple(t) for t in T))


def groesste_komponente(V, T, name='', min_dreiecke=None):
    """nur die größte zusammenhängende Schale behalten (Hohlräume/Splitter weg)."""
    import scipy.sparse as sp, scipy.sparse.csgraph as cg
    n = len(V)
    A = sp.coo_matrix((np.ones(len(T) * 3), (np.r_[T[:, 0], T[:, 1], T[:, 2]], np.r_[T[:, 1], T[:, 2], T[:, 0]])), shape=(n, n))
    k, lab = cg.connected_components(A, directed=False)
    fl = lab[T[:, 0]]; cnt = np.bincount(fl, minlength=k)
    big = np.argmax(cnt)
    rest = sorted(cnt[cnt > 0])[::-1][1:6]
    if k > 1: print('  %s: %d Schalen, verworfen (größte Reste): %s' % (name, k, list(rest)))
    if min_dreiecke is None:
        T = T[fl == big]
    else:
        keep = []
        for c in np.nonzero(cnt >= min_dreiecke)[0]:
            Tc = T[fl == c]
            vol = np.einsum('ij,ij->i', V[Tc[:, 0]], np.cross(V[Tc[:, 1]], V[Tc[:, 2]])).sum()
            if vol > 0: keep.append(c)
        T = T[np.isin(fl, keep)]
    used = np.unique(T); mp = -np.ones(n, int); mp[used] = np.arange(len(used))
    return V[used], mp[T]


def verankert(V, T, traeger, name, grenze=0.0012, nur_haut=False):
    """Nur Schalen behalten, die am Trägerfeld (Grundbart) oder direkt auf der Haut anliegen: keine frei schwebenden Splitter."""
    import scipy.sparse as sp, scipy.sparse.csgraph as cg, scipy.ndimage as nd
    n = len(V)
    A = sp.coo_matrix((np.ones(len(T) * 3), (np.r_[T[:, 0], T[:, 1], T[:, 2]], np.r_[T[:, 1], T[:, 2], T[:, 0]])), shape=(n, n))
    k, lab = cg.connected_components(A, directed=False)
    sd = nd.map_coordinates(traeger.F, ((V - traeger.lo) / traeger.h).T, order=1, mode='nearest')
    dh, _, _ = traeger.hautabstand(V[:, 0], V[:, 1], V[:, 2], 'far')
    nah = dh if nur_haut else np.minimum(sd, dh)
    mini = np.full(k, 9.0); np.minimum.at(mini, lab, nah)
    ok = mini < grenze
    fl = lab[T[:, 0]]; T = T[ok[fl]]
    print('  %s: %d von %d Schalen frei schwebend entfernt' % (name, int((~ok).sum()), k))
    used = np.unique(T); mp = -np.ones(n, int); mp[used] = np.arange(len(used))
    return V[used], mp[T]


def masse(feld, name, faces, min_dreiecke=None, anker=None, nur_haut=False):
    """Marching Cubes (scikit-image, manifold) auf dem Abstandsfeld, dann Sculta-decimate."""
    sys.path.insert(0, os.environ.get('HAARE_PYLIB', HIER))
    from skimage.measure import marching_cubes
    import scipy.ndimage as nd
    G = nd.gaussian_filter(feld.F, getattr(feld, 'blur', 0.8)).astype(np.float32); G[G == 0] = 1e-7
    G[0, :, :] = G[-1, :, :] = G[:, 0, :] = G[:, -1, :] = G[:, :, 0] = G[:, :, -1] = 0.01
    V, T, _, _ = marching_cubes(G, 0, spacing=(feld.h,) * 3)
    T = T[(T[:, 0] != T[:, 1]) & (T[:, 1] != T[:, 2]) & (T[:, 0] != T[:, 2])]
    V = V + feld.lo
    # gleiche Punkte verschweißen, entartete Dreiecke weg
    q = np.round(V / (feld.h * 1e-4)).astype(np.int64)
    _, inv = np.unique(q, axis=0, return_inverse=True); inv = inv.ravel()
    Vn = np.zeros((inv.max() + 1, 3)); Vn[inv] = V; V = Vn; T = inv[T]
    T = T[(T[:, 0] != T[:, 1]) & (T[:, 1] != T[:, 2]) & (T[:, 0] != T[:, 2])]
    V, T = groesste_komponente(V, T, name, min_dreiecke)
    if anker is not None: V, T = verankert(V, T, anker, name, nur_haut=nur_haut)
    print('  %s: Rohnetz %d Dreiecke -> %d' % (name, len(T), faces))
    if len(T) > 190000:
        # Vor-Reduktion mit QEM unter Erhalt der Topologie (pymeshlab), Feinarbeit macht Sculta decimate
        sys.path.insert(0, os.environ.get('HAARE_PYLIB3', HIER))
        import pymeshlab
        ms = pymeshlab.MeshSet(); ms.add_mesh(pymeshlab.Mesh(V, T))
        ms.meshing_decimation_quadric_edge_collapse(targetfacenum=195000, preservetopology=True, preservenormal=True,
                                                    qualitythr=0.5)
        m = ms.current_mesh(); V = m.vertex_matrix().astype(float); T = m.face_matrix().astype(int)
    return dezimieren(name, V, T, faces)


# ------------------------------------------------------------------ Strömungsfelder
def feld_wirbel(Wa, We, seed, unordnung=0.45, pony=None, welle=0.0, fall=32.0, schwer=3.0):
    """weg vom Wirbel (Wa, We) mit Drehsinn am Wirbel, Schwerkraft unterhalb fall°, Pony nach vorn/seitlich."""
    W = norm(richtung(Wa, We)); rr = np.random.default_rng(seed)
    seit = rr.uniform(*pony[1]) if pony else 0.0
    ph = rr.uniform(0, 6.3); wl = rr.uniform(0.022, 0.032)
    def f(p, n, s):
        d = norm(p - C)
        t = d * (d @ W) - W
        ang = math.degrees(math.acos(max(-1, min(1, d @ W))))
        t = norm(t) if np.linalg.norm(t) > 1e-6 else norm(np.cross(n, [1, 0, 0]))
        v = t + np.cross(d, t) * 0.9 * math.exp(-ang / 18)
        a, e = winkel(d)
        if pony and symm(a) < pony[0] and e > 12:
            v = v + np.array([-seit, -0.7, 0]) * (1 - symm(a) / pony[0])
        wg = min(2.0, max(0, (fall - e) / 30)) + s * schwer
        v = norm(v) + np.array([0, 0, -1.0]) * wg
        quer = np.cross(n, norm(v))
        v = v + unordnung * quer * rauschen(seed, s * 55) + welle * quer * math.sin(2 * math.pi * s / wl + ph)
        return v
    return f


def feld_zurueck(seed, unordnung=0.12, richtung_v=(0, 1.0, -0.25), welle=0.0, fall=20.0, schwer=2.0, seitwaerts=0.0):
    """nach hinten gekämmt (konstantes Feld, tangential), unten Schwerkraft."""
    rr = np.random.default_rng(seed); ph = rr.uniform(0, 6.3); wl = rr.uniform(0.03, 0.045)
    R = np.array(richtung_v, float)
    def f(p, n, s):
        d = norm(p - C); a, e = winkel(d)
        sx = math.copysign(1, p[0]) if abs(p[0]) > 0.004 else 0
        v = R + np.array([sx * seitwaerts * max(0, math.cos(math.radians(e))), 0, 0])
        v = v - n * (v @ n)                       # tangentialer Anteil (am Hinterkopf klein -> Schwerkraft übernimmt)
        wg = min(2.0, max(0, (fall - e) / 30)) + s * schwer
        g = np.array([0, 0, -1.0]); g = g - n * (g @ n)
        v = v + g * (wg + 0.3)
        quer = np.cross(n, norm(v))
        return v + unordnung * quer * rauschen(seed, s * 50) + welle * quer * math.sin(2 * math.pi * s / wl + ph)
    return f


def ende_z(tabelle, seed, streu=0.008, maxlen=None, min_len=0.016):
    rr = np.random.default_rng(seed); dz = rr.uniform(-streu, streu)
    def e(p, s):
        a, _ = winkel(p - C)
        return p[2] < tab(symm(a), tabelle) + dz and s > min_len
    return e


# ------------------------------------------------------------------ Augenbrauen
def brauen(seed, dicke=1.0, dichte=1.0, bogen=None, hoch=1.0):
    """Augenbrauen: flaches Polster entlang des Brauenbogens + viele feine Härchenbüschel, beide Seiten."""
    K = kopf()
    F = Feld((-0.075, -0.19, 1.675), (0.075, -0.11, 1.715), 0.00035)
    rr = np.random.default_rng(seed)
    bogen = bogen or [(0.011, 1.6900), (0.021, 1.6950), (0.033, 1.6985), (0.045, 1.6990), (0.055, 1.6965), (0.064, 1.6920)]
    hoehe_b = [(0, 0.0050 * hoch), (0.3, 0.0044 * hoch), (0.7, 0.0030 * hoch), (1, 0.0012 * hoch)]
    bx = lambda t: tab(t, [(j / 5, b[0]) for j, b in enumerate(bogen)])
    bz = lambda t: tab(t, [(j / 5, b[1]) for j, b in enumerate(bogen)])
    for sx in (1, -1):
        # Polster (Grundmasse): Kette flacher Stücke entlang des Bogens
        pts = []
        for t in np.linspace(0, 1, 14):
            a, e = winkel(np.array([sx * bx(t), -0.15, bz(t) - 0.0005]) - C); pts.append(K.auf(a, e, 0.0002))
        strang_sdf(F, pts, 0.0021 * hoch, 0.00045 * dicke, k=0.0008, abst=0.0012, wurzel=0.75, spitze=0.45, spitz_aus=0.6)
    n = int(70 * dichte)
    for i in range(n):
        t = (i + rr.uniform(0, 1)) / n
        hb = tab(t, hoehe_b)
        z = bz(t) + rr.uniform(-0.5, 0.45) * hb
        x = bx(t)
        for sx in (1, -1):
            a, e = winkel(np.array([sx * x, -0.15, z]) - C)
            # Wuchsrichtung: innen steil nach oben/außen, Mitte nach außen, außen nach außen/unten
            ang = tab(t, [(0, 72), (0.22, 35), (0.55, 10), (1, -15)]) + rr.uniform(-10, 10)
            dvec = np.array([sx * math.cos(math.radians(ang)), 0, math.sin(math.radians(ang))])
            L = tab(t, [(0, 0.0055), (0.4, 0.0080), (1, 0.0065)]) * rr.uniform(0.8, 1.2)
            pts = wachse(a, e, lambda p, n, s, dv=dvec: dv, L, lambda s: 0.00055 * dicke, lambda p, s: False,
                         ds=0.0008, wurzeltiefe=-0.0002)
            strang_sdf(F, pts, 0.00085 * dicke, 0.00045 * dicke, k=0.0006, abst=0.001,
                       wurzel=0.7, spitze=0.3, spitz_aus=0.45)
    return F


# ------------------------------------------------------------------ Ausgabe
PIVOT = 'pivot((0, -0.017, 1.636))'


def material(name, farbe, rauheit=0.55):
    return 'mat("%s", color=(%.3f, %.3f, %.3f), roughness=%.2f)' % (name, farbe[0], farbe[1], farbe[2], rauheit)


def schreiben(stufe, kopfzeilen, teile):
    """teile: Liste (name, V, T, materialtext)"""
    pfad = os.path.join(HIER, 'haare%d.sculta' % stufe)
    with open(pfad, 'w') as o:
        for z in kopfzeilen: o.write('# ' + z + '\n')
        for name, V, T, m in teile:
            o.write('%s = %s | %s | smooth(80) | %s\n' % (name, facets_text(V, T), m, PIVOT))
    print('geschrieben', pfad, sum(len(t[2]) for t in teile), 'Dreiecke')
    # GLB gleich mit exportieren (sculta eval --strict --scene)
    import subprocess
    glb = os.path.join(HIER, 'haare%d.glb' % stufe)
    r = subprocess.run([SCULTA, 'eval', '--strict', '--scene', '--out', glb], stdin=open(pfad), capture_output=True, text=True)
    if 'ERR' in r.stdout + r.stderr: raise SystemExit('Export fehlgeschlagen: ' + (r.stdout + r.stderr)[-500:])
    print('exportiert', glb)


def hinters_ohr(f, stark=1.6, ab=62):
    """Strömungsfeld so abwandeln, dass das Haar über/hinter dem Ohr nach hinten gestrichen wird."""
    def g(p, n, s):
        v = norm(f(p, n, s)); aa, ee = winkel(p - C); sa = symm(aa)
        w = max(0, 1 - abs(sa - 88) / 26) * max(0, 1 - abs(ee + 5) / 28) * (1 if sa > ab else 0.0)
        return v + np.array([0, stark * w, 0.3 * w])
    return g


GROSS = ((-0.13, -0.205, 1.53), (0.13, 0.085, 1.83))


def flaum(F, seed, feld_fn, tabelle, n_grad=1.8, amin=0, amax=75):
    """kurze, feine Härchen genau am Haaransatz (Stirn/Schläfen): weicher, ausgedünnter Rand."""
    rr = np.random.default_rng(seed)
    for i, (a, e) in enumerate(poisson(lambda a, e: amin <= symm(a) <= amax and -1.2 < e - tab(symm(a), tabelle) < 2.5
                                       and not im_ohr(a, e, 4), n_grad, seed, versuche=8000)):
        pts = wachse(a, e, feld_fn(a, e), 0.024 * rr.uniform(0.6, 1.2), lambda s: 0.0014, lambda p, s: False, ds=0.0015,
                     wurzeltiefe=-0.0004, max_frei=lambda s: 0.001)
        strang_sdf(F, pts, 0.0022, 0.0012, k=0.0006, abst=0.0015, wurzel=0.5, spitze=0.35, spitz_aus=0.55)
BART_BOX = ((-0.105, -0.215, 1.49), (0.105, -0.01, 1.71))
# Bartgrenzen (Höhenwinkel über Azimut, a = 0 Kinnmitte … ~76 Koteletten vor dem Ohr)
BART_OBEN = [(0, -29.5), (12, -29.5), (20, -30.0), (30, -28.5), (42, -25), (54, -18), (64, -12), (72, -6), (80, -3)]
BART_UNTEN = [(0, -68), (30, -66), (50, -62), (62, -56), (72, -48), (78, -40)]
MUND = (0.0, -37.8, 12.3, 4.0)     # Mitte a, e, Halbachsen a, e der Lippen (aussparen)


def bart_region(a, e, oben=None, unten=None, amax=79, mund=MUND, mund_rand=0.0):
    """Grad innerhalb der Bartfläche (vektorisiert)."""
    oben = oben or BART_OBEN; unten = unten or BART_UNTEN
    sa = np.where(a % 360 <= 180, a % 360, 360 - a % 360)
    eo = np.interp(sa, [t[0] for t in oben], [t[1] for t in oben])
    eu = np.interp(sa, [t[0] for t in unten], [t[1] for t in unten])
    m = np.minimum(np.minimum(eo - e, e - eu), amax - sa)
    mu = (np.sqrt(((sa - mund[0]) / mund[2]) ** 2 + ((e - mund[1]) / mund[3]) ** 2) - 1) * mund[3] - mund_rand
    return np.minimum(m, mu)


def im_bart(a, e, rand=0.0, **kw):
    return float(bart_region(np.array([a]), np.array([e]), **kw)[0]) > rand


# ================================================================== Stufe 1: Bauernschütze (~25 J.)
def stufe1():
    teile = []
    FB = brauen(5, dicke=0.65, hoch=0.7)
    VB, TB = masse(FB, 'b1', 900, min_dreiecke=150)
    F = Feld(*GROSS, 0.0013)
    kappe(F, lambda a, e, m: -0.004 + (0.0030 * smoothstep(-20, 40, e) + 0.0060) * smoothstep(0, 7, m), k=0.002)
    ENDE = [(0, 1.742), (25, 1.734), (42, 1.708), (58, 1.680), (72, 1.672), (85, 1.690), (100, 1.665), (115, 1.625),
            (140, 1.598), (180, 1.570)]
    frei = lambda s: 0.004 + s * 0.05
    ENDE_S = [(x, z - 0.012) for x, z in ENDE]  # Strähnen länger wachsen lassen, Schnitt formt die Kante
    # Grundlage: breite Strähnen dicht an der Kopfhaut
    for i, (a, e) in enumerate(poisson(lambda a, e: behaart(a, e, 1.5), 7.5, 1)):
        f = hinters_ohr(feld_wirbel(170, 62, i, 0.3, pony=(55, (-0.1, 0.5)), welle=0.25), 1.2, ab=78)
        pts = wachse(a, e, f, 0.18, lambda s: 0.0034, ende_z(ENDE_S, i, 0.006), max_frei=frei)
        strang_sdf(F, pts, 0.0060, 0.0030, k=0.0022, wurzel=0.5, spitze=0.45)
    # Deckschicht: viele schmale Strähnenbänder (Rillen dazwischen), Länge ±30 %, runde Spitzen
    rr = np.random.default_rng(11); deckpfade = []
    for i, (a, e) in enumerate(poisson(lambda a, e: behaart(a, e, 0.5), 4.6, 2, versuche=12000)):
        vorn = max(0, 1 - symm(a) / 50) * (1 if e > 20 else 0)
        f = hinters_ohr(feld_wirbel(170, 62, 1000 + i, 0.45, pony=(55, (0.2, 0.8)), welle=0.35 + 0.3 * vorn), 1.2, ab=78)
        pts = wachse(a, e, f, 0.18 * rr.uniform(0.75, 1.0), lambda s: 0.0068, ende_z(ENDE_S, 1000 + i, 0.008),
                     max_frei=frei)
        strang_sdf(F, pts, 0.0042 * (1 + 0.35 * vorn), 0.0024, k=0.0006, wurzel=0.35, spitze=0.6, spitz_aus=0.72)
        deckpfade.append((pts, 0.0024))
    unter_haut_kappen(F)
    # Stumpfer Schnitt in unregelmäßigen, rund auslaufenden Büscheln (Pony, Seiten, Nacken)
    B = buesche(21, 9.0, 0.012, 0.45)
    sg = lambda a, e, X, Y, Z, d: np.where((symm_arr(a) > 58) & (symm_arr(a) < 108),
                                           tab_arr(symm_arr(a), ENDE) + 0.005 - kontur(a, B) - Z,
                                           np.minimum(tab_arr(symm_arr(a), ENDE) + 0.005 - kontur(a, B) - Z, d - 0.0026))
    schnitt(F, sg, weich=0.0025)
    V, T = masse(F, 'h1', 9000)
    FH = haar_deck(deckpfade, 101, anteil=0.5, traeger=F)
    schnitt(FH, lambda a, e, X, Y, Z, d: tab_arr(symm_arr(a), ENDE) + 0.005 - kontur(a, B) - Z, weich=0.0015)
    unter_haut_kappen(FH)
    VH, TH = masse(FH, 'h1d', 4500, min_dreiecke=80)
    teile.append(('kopf_haar_hell', VH, TH, material('haar_hell', (0.39, 0.29, 0.14), 0.6)))
    teile.append(('kopf_haar', V, T, material('haar', (0.34, 0.25, 0.12), 0.58)))
    teile.append(('kopf_brauen', VB, TB, material('braue', (0.30, 0.215, 0.105), 0.65)))
    schreiben(1, ['Grenzwacht – Mensch Stufe 1 (Bauernschütze, ~25 J.): Haare + Brauen. Agent HAARE.',
                  'Erzeugt mit haare_gen.py: Strähnen wachsen auf der Kopfhaut von koerper.glb (Wirbel am Hinterkopf,',
                  'zerzauster Pony, hinter die Ohren gestrichen), Abstandsfeld mit weichen Vereinigungen (smooth-min),',
                  'Marching Cubes, Reduktion mit Sculta decimate. Mittellanges dunkelblondes Haar, kein Bart.'], teile)


_LIPPE = None
MUNDWINKEL = 10.8   # |Azimut| der Mundwinkel (Grad), aus koerper.glb Runde 25


def lippe_tabelle():
    """Oberkante des Lippenrots (Höhenwinkel um C) über |Azimut|, gemessen an koerper.glb (Teil kopf, Material lippen).
    Der Schnurrbart endet knapp darüber, Lippen und Mundspalte bleiben frei."""
    global _LIPPE, MUNDWINKEL
    if _LIPPE is not None: return _LIPPE
    b = open(os.path.join(HIER, 'koerper.glb'), 'rb').read()
    off = 12; js = None; bo = None
    while off < len(b):
        ln, typ = struct.unpack_from('<II', b, off)
        if typ == 0x4E4F534A: js = json.loads(b[off + 8:off + 8 + ln])
        elif typ == 0x004E4942: bo = off + 8
        off += 8 + ln
    CT = {5126: 'f', 5125: 'I', 5123: 'H', 5121: 'B'}; NC = {'SCALAR': 1, 'VEC3': 3}
    def acc(i):
        a = js['accessors'][i]; v = js['bufferViews'][a['bufferView']]; n = NC[a['type']]
        st = bo + v.get('byteOffset', 0) + a.get('byteOffset', 0)
        return np.array(struct.unpack_from('<' + CT[a['componentType']] * (a['count'] * n), b, st)).reshape(-1, n)
    mats = [m.get('name') for m in js['materials']]
    P = []; W = []
    for node in js['nodes']:
        if node.get('name') != 'kopf' or 'mesh' not in node: continue
        t = np.array(node.get('translation', [0, 0, 0]))
        for p in js['meshes'][node['mesh']]['primitives']:
            name = mats[p['material']]
            if name not in ('lippen', 'mundspalte'): continue
            Q = acc(p['attributes']['POSITION'])[np.unique(acc(p['indices']).ravel().astype(int))] + t
            (P if name == 'lippen' else W).append(np.c_[Q[:, 0], -Q[:, 2], Q[:, 1]])
    if not P:
        _LIPPE = ([0, 6, 8, 10, MUNDWINKEL], [-33.7, -34.3, -34.8, -36.6, -38.0]); return _LIPPE
    def ae(V):
        d = V - C; r = np.linalg.norm(d, axis=1)
        return np.abs((np.degrees(np.arctan2(d[:, 0], -d[:, 1])) + 180) % 360 - 180), np.degrees(np.arcsin(d[:, 2] / r))
    la, le = ae(np.vstack(P))
    if W:
        wa, we = ae(np.vstack(W)); MUNDWINKEL = float(np.percentile(wa, 99.5)) + 0.3
    A, E = [], []
    for a0 in np.arange(0, MUNDWINKEL + 0.01, 0.5):
        m = np.abs(la - a0) < 0.75
        if m.any(): A.append(a0); E.append(float(le[m].max()))
    A.append(MUNDWINKEL + 0.5); E.append(min(E) - 1.5)
    _LIPPE = (A, E)
    print('  Lippenkante: Mundwinkel %.1f°, Oberkante Mitte %.1f°' % (MUNDWINKEL, E[0]))
    return _LIPPE


def lippe_oben(sa):
    A, E = lippe_tabelle()
    return np.interp(sa, A, E)


def schnurr_region(a, e):
    """Grad innerhalb der Schnurrbartfläche: von unter der Nase bis knapp über das Lippenrot."""
    sa = symm_arr(a)
    oben = np.interp(sa, [0, 5.5, 8, 11, 14], [-32.5, -32.5, -31.2, -30.2, -30.0])
    unten = np.where(sa < MUNDWINKEL, lippe_oben(sa) - 0.4, -36.0)   # unter dem Lippenrot schneidet lippen_frei
    return np.minimum(np.minimum(oben - e, e - unten), 13.5 - sa)


def ende_lippe(p, s):
    """Strähne endet, sobald sie das Lippenrot erreicht (Spitze knapp darüber)."""
    a, e = winkel(p - C); sa = symm(a)
    return sa < MUNDWINKEL and e < float(lippe_oben(sa)) + 0.2


LIPPEN_BUESCHE = buesche(77, 0.9, 1.0, streu=0.35, a0=-12.0, a1=12.0)


def lippen_frei(FF):
    """Nichts vor Lippen und Mundspalte: Fenster vom Lippenrot bis unter die Unterlippe räumen.
    Hautnah reicht der Bart bis an das Lippenrot (keine Haut sichtbar), nach außen endet er etwas höher in feinen,
    runden Büschelspitzen: weiche, schräg auslaufende Haarkante statt einer glatten Schnittfläche."""
    lippe_tabelle()
    def g(a, e, X, Y, Z, d):
        sa = symm_arr(a)
        schraeg = np.clip((d - 0.0006) / 0.0035, 0, 1) * (1.15 - 0.95 * kontur(a, LIPPEN_BUESCHE))
        grenze = lippe_oben(sa) + 0.05 + schraeg
        return np.where((sa < MUNDWINKEL) & (e > -39.2), (grenze - e) * 0.0018, -1.0)
    schnitt(FF, g, weich=0.0003)


def bart(seed, dicke_wange, dicke_kinn, laenge, laenge_kinn, schnurr_dicke, schnurr_laenge, h=0.0011,
         abst_grad=3.6, unordnung=0.15, haengen=0.0, oben=None, unten=None, k_str=0.0008, breite=0.0028, kappe_anteil=0.6, spitze=0.3, sammeln=None):
    """Bart (Wangen, Kiefer, Kinn, Hals) + Schnurrbart als ein Feld (zusammenhängend über die Mundwinkel)."""
    K = kopf()
    F = Feld(*BART_BOX, h)
    reg = lambda a, e: bart_region(a, e, oben, unten)
    def dicke(a, e, m):
        sa = np.where(a % 360 <= 180, a % 360, 360 - a % 360)
        kinn = np.clip(1 - sa / 45, 0, 1) * np.clip((-36 - e) / 10, 0, 1)
        t = (dicke_wange + (dicke_kinn - dicke_wange) * kinn) * kappe_anteil
        # am Mund (Lippenrand) schneller auf volle Dicke als an den Außenkanten
        aussen = bart_region(a, e, oben, unten, mund=(0, -90, 1, 1))
        am_mund = aussen > m + 0.5          # die Mundöffnung begrenzt hier, nicht der Außenrand
        rampe = np.where(am_mund, smoothstep(-0.8, 2.5, m), smoothstep(2.5, 12.0, m))
        return -0.003 + (t + 0.003) * rampe
    kappe(F, dicke, k=0.0015, tief=0.003, kr=0.002, region=reg, welche='far')
    rr = np.random.default_rng(seed)
    wurzeln = poisson(lambda a, e: im_bart(a, e, 4.5, oben=oben, unten=unten), abst_grad, seed, versuche=9000)
    for i, (a, e) in enumerate(wurzeln):
        sa = symm(a); sx = 1 if (a % 360) < 180 else -1
        kinn = max(0, 1 - sa / 45) * min(1, max(0, (-36 - e) / 10))
        L = (laenge + (laenge_kinn - laenge) * kinn) * rr.uniform(0.75, 1.15)
        th = dicke_wange + (dicke_kinn - dicke_wange) * kinn
        ph = rr.uniform(0, 6.3)
        def f(p, n, s, sx=sx, kinn=kinn, ph=ph, i=i):
            v = np.array([sx * 0.12, -0.25 * kinn, -1.0])          # nach unten, am Kinn leicht nach vorn
            v = v - n * (v @ n) * (1 - haengen * min(1, s / 0.01))
            return norm(v) + unordnung * np.cross(n, norm(v)) * rauschen(seed * 1000 + i, s * 120)
        pts = wachse(a, e, f, L, lambda s, th=th: th * 0.55, lambda p, s: False, ds=0.0015, welche='far',
                     wurzeltiefe=-0.0008, max_frei=lambda s: 0.002 + s * (0.18 if haengen else 0.1))
        strang_sdf(F, pts, breite, th * 0.42, k=k_str, abst=0.0018, wurzel=0.5, spitze=spitze, spitz_aus=0.5, welche='far')
        if sammeln is not None: sammeln.append((pts, th))
    if haengen:
        # Kinnmasse: breite, weich verschmolzene Büschel, die unter dem Kinn gerundet auslaufen
        for j, xa in enumerate(np.linspace(-22, 22, 9)):
            a = xa % 360; e = -47 + 4 * abs(xa) / 22
            sx = 1 if xa > 0 else -1
            dv = np.array([0.15 * xa / 22, -0.35, -1.0])
            pts = wachse(a, e, lambda p, n, s, dv=dv: dv, laenge_kinn * (1.0 - 0.35 * abs(xa) / 22), lambda s: dicke_kinn * 0.5,
                         lambda p, s: False, ds=0.0015, welche='far', wurzeltiefe=-0.0008, max_frei=lambda s: 0.004 + s * 0.4)
            strang_sdf(F, pts, 0.0085, dicke_kinn * 0.45, k=0.004, abst=0.002, wurzel=0.8, spitze=0.45, spitz_aus=0.45,
                       welche='far')
    # Schnurrbart: Polster über der Oberlippe + Härchen von der Mitte nach außen-unten, Spitzen über die Mundwinkel
    lippe_tabelle()
    def sb_dicke(a, e, m):
        th = schnurr_dicke * 0.55 * (1 - 0.35 * np.clip(symm_arr(a) / 12, 0, 1))
        return -0.003 + (th + 0.003) * smoothstep(-0.3, 0.5, m)
    kappe(F, sb_dicke, k=0.0012, tief=0.003, kr=0.002, region=schnurr_region, welche='far')
    for sx in (1, -1):
        pp = []
        for t in np.linspace(0, 1, 12):
            a = (sx * (0.5 + 17 * t)) % 360; e = -31.8 - 3.5 * t * t
            pp.append(K.auf(a, e, schnurr_dicke * 0.25, 'far'))
        strang_sdf(F, pp, 0.0036, schnurr_dicke * 0.32, k=0.0015, abst=0.0015, wurzel=0.8, spitze=0.4, spitz_aus=0.6,
                   welche='far')
    for i in range(34):
        t = (i + rr.uniform(0, 1)) / 34
        for sx in (1, -1):
            a = (sx * (0.25 + 15.5 * t)) % 360; e = -31.0 - 1.4 * rr.uniform(0, 1) + 0.6 * t
            ang = 86 - 52 * t + rr.uniform(-6, 6)                # Winkel unter der Waagerechten (Mitte fast senkrecht)
            dv = np.array([sx * math.cos(math.radians(ang)), -0.15, -math.sin(math.radians(ang))])
            pts = wachse(a, e, lambda p, n, s, dv=dv: dv, schnurr_laenge * (0.8 + 0.5 * t) * rr.uniform(0.85, 1.1),
                         lambda s: schnurr_dicke * 0.4, ende_lippe, ds=0.001, welche='far', wurzeltiefe=-0.0006,
                         max_frei=lambda s: 0.0015 + s * 0.2)
            strang_sdf(F, pts, 0.0024, schnurr_dicke * 0.32, k=0.0016, abst=0.0012, wurzel=0.6, spitze=0.35,
                       spitz_aus=0.5, welche='far')
    for sx in (1, -1):
        for j in range(7):
            a = (sx * (13.5 + 3.0 * j / 6 + rr.uniform(-0.8, 0.8))) % 360; e = -33.0 - 1.0 * j
            dv = np.array([sx * 0.05, -0.05, -1.0])
            pts = wachse(a, e, lambda p, n, s, dv=dv: dv, 0.007 + 0.004 * (1 - j / 6), lambda s: schnurr_dicke * 0.45,
                         lambda p, s: False, ds=0.001, welche='far', wurzeltiefe=-0.0006, max_frei=lambda s: 0.002)
            strang_sdf(F, pts, 0.0028, schnurr_dicke * 0.4, k=0.0016, abst=0.0012, wurzel=0.7, spitze=0.4,
                       spitz_aus=0.5, welche='far')
    unter_haut_kappen(F, tief=0.003, welche='far', kr=0.002)
    lippen_frei(F)
    return F


def bart_deck(seed, dicke_wange, dicke_kinn, laenge, laenge_kinn, schnurr_dicke, schnurr_laenge, oben=None, unten=None,
              h=0.0008, abst=2.2, rand=2.5, haengen=0.0, anteil_spitzen=0.5, lage=1.0, traeger=None, tiefe=0.0001):
    """Gerichtete Bartsträhnen obenauf (mittlerer Ton) + helle Spitzen (dritter Ton).
    Wangen schräg nach unten zum Kinn, Kinn nach unten, Schnurrbart nach außen-unten.
    Am Rand (Wangenlinie/Hals) dünnen die Büschel aus und laufen als feine Einzelbüschel auf der Haut aus."""
    K = kopf(); FD = Feld(*BART_BOX, h); FS = Feld(*BART_BOX, h); FD.blur = FS.blur = 0.6
    rr = np.random.default_rng(seed)
    for i, (a, e) in enumerate(poisson(lambda a, e: im_bart(a, e, -rand, oben=oben, unten=unten), abst, seed, versuche=20000)):
        m = float(bart_region(np.array([a]), np.array([e]), oben, unten)[0])
        dichte = smoothstep(-rand, 2.0, m)
        if rr.uniform() > 0.08 + 0.92 * dichte ** 1.5: continue
        sa = symm(a); sx = 1 if (a % 360) < 180 else -1
        kinn = max(0, 1 - sa / 45) * min(1, max(0, (-36 - e) / 10))
        th = dicke_wange + (dicke_kinn - dicke_wange) * kinn
        hoch = th * lage * smoothstep(-1.0, 6.0, m) + 0.0004
        L = max(0.007, 1.8 * (laenge + (laenge_kinn - laenge) * kinn) * rr.uniform(0.7, 1.15) * (0.4 + 0.6 * dichte))
        ph = rr.uniform(0, 6.3); schraeg = 0.45 * (1 - kinn) * min(1, sa / 30)
        def f(p, n, s, sx=sx, kinn=kinn, i=i, schraeg=schraeg):
            v = np.array([-sx * schraeg, -0.3 * kinn - 0.1, -1.0])
            v = v - n * (v @ n) * (1 - haengen * min(1, s / 0.012))
            return norm(v) + 0.18 * np.cross(n, norm(v)) * rauschen(seed * 977 + i, s * 140)
        pts = wachse(a, e, f, L, lambda s, hh=hoch: hh, lambda p, s: False, ds=0.0012, welche='far', wurzeltiefe=-0.0004,
                     max_frei=lambda s: 0.0015 + s * (0.08 if haengen else 0.06))
        if len(pts) < 3: continue
        if traeger is not None:
            NN = [K.normale(*K.abstand(p, 'far')[1:3], 'far') for p in pts]
            pts = list(auf_flaeche(traeger, pts, NN, tiefe=tiefe))
        b = (0.0010 + 0.0005 * dichte) * rr.uniform(0.8, 1.2); d = (0.0006 + 0.0003 * dichte) * rr.uniform(0.8, 1.2)
        strang_sdf(FD, pts, b, d, k=0.0002, abst=0.0010, wurzel=0.3, spitze=0.06, spitz_aus=0.45, welche='far')
        if rr.uniform() < anteil_spitzen and len(pts) > 5:
            j0 = int(len(pts) * 0.5); P2 = []
            for p in pts[j0:]:
                hh, aa, ee, c = K.abstand(p, 'far'); n = K.normale(aa, ee, 'far'); P2.append(p + n * d * 0.55)
            strang_sdf(FS, P2, b * 0.75, d * 0.7, k=0.0002, abst=0.001, wurzel=0.3, spitze=0.06, spitz_aus=0.4, welche='far')
    # Schnurrbart: Härchen von der Oberlippenmitte nach außen-unten, obenauf
    n_sb = 110 if not haengen else 170
    for i in range(n_sb):
        t = (i + rr.uniform(0, 1)) / n_sb
        for sx in (1, -1):
            a = (sx * (0.15 + 15.9 * t)) % 360; e = -31.0 - 1.6 * rr.uniform(0, 1) + 0.5 * t
            ang = 86 - 52 * t + rr.uniform(-7, 7)
            dv = np.array([sx * math.cos(math.radians(ang)), -0.2, -math.sin(math.radians(ang))])
            pts = wachse(a, e, lambda p, n, s, dv=dv: dv, 1.3 * schnurr_laenge * (0.75 + 0.5 * t) * rr.uniform(0.85, 1.1),
                         lambda s: schnurr_dicke * 0.6, ende_lippe, ds=0.0009, welche='far', wurzeltiefe=-0.0004,
                         max_frei=lambda s: 0.0015 + s * 0.2)
            if len(pts) < 3: continue
            if traeger is not None:
                NN = [K.normale(*K.abstand(p, 'far')[1:3], 'far') for p in pts]
                pts = list(auf_flaeche(traeger, pts, NN, tiefe=tiefe))
            strang_sdf(FD, pts, 0.0012, 0.0007, k=0.0002, abst=0.001, wurzel=0.3, spitze=0.06, spitz_aus=0.45, welche='far')
            if rr.uniform() < anteil_spitzen and len(pts) > 4:
                P2 = []
                for p in pts[len(pts) // 2:]:
                    hh, aa, ee, c = K.abstand(p, 'far'); n = K.normale(aa, ee, 'far'); P2.append(p + n * 0.0006)
                strang_sdf(FS, P2, 0.0010, 0.0006, k=0.0002, abst=0.001, wurzel=0.3, spitze=0.06, spitz_aus=0.4, welche='far')
    for FF in (FD, FS):
        schnitt(FF, lambda a, e, X, Y, Z, d: np.where(((symm_arr(a) - 91) / 21) ** 2 + ((e + 11) / 27) ** 2 < 1, 0.01, -1.0))
        # nur innerhalb Bartmaske + Randzone, nichts unter der Kinnkante frei schwebend
        schnitt(FF, lambda a, e, X, Y, Z, d: np.where(d < 0.004, -bart_region(a, e, oben, unten) - rand - 0.5, -1.0) * 0.0018)
        unter_haut_kappen(FF, tief=0.002, welche='far', kr=0.002)
        lippen_frei(FF)
    return FD, FS


def auf_flaeche(traeger, P, N, tiefe=0.0003, schritte=3):
    """Punkte P entlang ihrer Normalen N auf die tatsächliche Oberfläche des Trägerfelds legen (leicht eingebettet)."""
    import scipy.ndimage as nd
    P = np.array(P, float); N = np.array(N, float)
    for _ in range(schritte):
        idx = ((P - traeger.lo) / traeger.h).T
        sd = nd.map_coordinates(traeger.F, idx, order=1, mode='nearest')
        nah = np.abs(sd) < 0.0035
        P = P - N * (np.where(nah, sd, 0.0) + np.where(nah, tiefe, 0.0))[:, None]
    return P


def haar_deck(pfade, seed, anteil=0.45, breite=0.0016, dicke=0.0008, h=0.0008, wurzel_frei=0.25, traeger=None):
    """Hellere feine Strähnen auf den Deckhaar-Strähnen: zeigt Kämm-/Wuchsrichtung, v. a. an Ansatz und Scheitel.
    pfade: Liste (pts, dicke_des_trägerstrangs)."""
    K = kopf(); FH = Feld(*GROSS, h); FH.blur = 0.6
    rr = np.random.default_rng(seed)
    for pts, td in pfade:
        if rr.uniform() > anteil or len(pts) < 5: continue
        j0 = int(len(pts) * rr.uniform(0.0, wurzel_frei)); P2 = []; N2 = []
        for p in pts[j0:]:
            hh, aa, ee, c = K.abstand(p); n = K.normale(aa, ee); P2.append(p + n * (td * 0.5 + 0.0004)); N2.append(n)
        if traeger is not None and len(P2) > 2:
            P2 = list(auf_flaeche(traeger, P2, N2, tiefe=dicke * 0.15))
        strang_sdf(FH, P2, breite * rr.uniform(0.75, 1.1), dicke, k=0.0002, abst=0.0014, wurzel=0.15, spitze=0.08,
                   spitz_aus=0.45)
    return FH


ANSATZ2 = [(0, 46.5), (15, 45.5), (28, 42), (38, 37.5), (46, 31), (54, 21), (62, 9), (67, 0), (70, -16), (73, -22),
           (80, -24), (100, -25), (118, -27), (132, -33), (148, -46), (165, -55), (180, -57)]


# ================================================================== Stufe 2: Grenzwächter (~30 J.)
def stufe2():
    global ANSATZ
    teile = []
    FB = brauen(7, dicke=0.65, hoch=0.72)
    VB, TB = masse(FB, 'b2', 880, min_dreiecke=150)
    FT = bart(21, 0.0021, 0.0050, 0.007, 0.013, 0.0036, 0.011)
    VT, TT = masse(FT, 't2', 3200, min_dreiecke=200, anker=FT, nur_haut=True)
    FD, FS = bart_deck(22, 0.0021, 0.0050, 0.007, 0.013, 0.0036, 0.011, traeger=FT)
    VD, TD = masse(FD, 't2d', 2600, min_dreiecke=60, anker=FT)
    VS, TS = masse(FS, 't2s', 1600, min_dreiecke=40, anker=FT)
    alt = ANSATZ; ANSATZ = ANSATZ2
    F = Feld(*GROSS, 0.0013)
    kappe(F, lambda a, e, m: -0.004 + (0.0012 * smoothstep(-20, 45, e) + 0.0010 * smoothstep(-50, -25, e) + 0.0038) * smoothstep(-0.5, 3.0, m),
          k=0.002, tabelle=ANSATZ2)
    ENDE = [(0, 1.62), (60, 1.62), (85, 1.70), (100, 1.67), (125, 1.625), (150, 1.600), (180, 1.590)]
    frei = lambda s: 0.0015 + s * 0.012
    for i, (a, e) in enumerate(poisson(lambda a, e: behaart(a, e, 1.0), 7.0, 3)):
        f = hinters_ohr(feld_zurueck(i, 0.10, (0, 1.0, -0.35), welle=0.12, fall=10, seitwaerts=0.25), 2.0, ab=76)
        L = tab(e, [(-50, 0.02), (-20, 0.03), (10, 0.05), (40, 0.075)]) * (1.15 if symm(a) < 60 else 1.0)
        pts = wachse(a, e, f, L, lambda s: 0.0030, mit_saum(ende_z(ENDE, i, 0.006)), max_frei=frei)
        strang_sdf(F, pts, 0.0068, 0.0032, k=0.0025, wurzel=0.45, spitze=0.55, spitz_aus=0.7)
    deckpfade = []
    for i, (a, e) in enumerate(poisson(lambda a, e: behaart(a, e, 1.0), 4.4, 4, versuche=12000)):
        f = hinters_ohr(feld_zurueck(500 + i, 0.18, (0, 1.0, -0.35), welle=0.2, fall=10, seitwaerts=0.25), 2.0, ab=76)
        L = tab(e, [(-50, 0.02), (-20, 0.03), (10, 0.05), (40, 0.075)]) * (1.15 if symm(a) < 60 else 1.0)
        pts = wachse(a, e, f, L * np.random.default_rng(i).uniform(0.8, 1.1), lambda s: 0.0056,
                     mit_saum(ende_z(ENDE, 500 + i, 0.010)), max_frei=frei)
        strang_sdf(F, pts, 0.0036, 0.0024, k=0.0005, wurzel=0.25, spitze=0.45, spitz_aus=0.65)
        deckpfade.append((pts, 0.0024))
    flaum(F, 8, lambda a, e: feld_zurueck(900, 0.1, (0, 1.0, -0.35), fall=10, seitwaerts=0.25), ANSATZ2)
    nacken_schnitt(F, 77, unter=-3.0, frei=0.0024, ueber=12.0)
    schnitt(F, lambda a, e, X, Y, Z, d: np.where((symm_arr(a) > 58) & (symm_arr(a) < 118) & (e < 24), d - 0.0030, -1.0), weich=0.0015)
    schnitt(F, lambda a, e, X, Y, Z, d: np.where(((symm_arr(a) - 93) / 15) ** 2 + ((e + 11) / 25) ** 2 < 1, d - 0.0022, -1.0), weich=0.0015)
    F.blur = 1.3
    unter_haut_kappen(F)
    FH = haar_deck(deckpfade, 102, anteil=0.55, traeger=F)
    nacken_schnitt(FH, 77, unter=-3.0, frei=0.0024, ueber=12.0)
    unter_haut_kappen(FH)
    ANSATZ = alt
    V, T = masse(F, 'h2', 6400)
    VH, TH = masse(FH, 'h2d', 2200, min_dreiecke=80)
    braun = (0.19, 0.115, 0.06)
    teile.append(('kopf_haar', V, T, material('haar', braun, 0.55)))
    teile.append(('kopf_brauen', VB, TB, material('braue', (0.13, 0.08, 0.045), 0.65)))
    teile.append(('kopf_haar_hell', VH, TH, material('haar_hell', (0.225, 0.137, 0.072), 0.6)))
    teile.append(('kopf_bart', VT, TT, material('bart', (0.115, 0.068, 0.037), 0.6)))
    teile.append(('kopf_bart_mitte', VD, TD, material('bart_mitte', (0.135, 0.080, 0.044), 0.62)))
    teile.append(('kopf_bart_spitzen', VS, TS, material('bart_spitzen', (0.16, 0.096, 0.053), 0.64)))
    schreiben(2, ['Grenzwacht – Mensch Stufe 2 (Grenzwächter, ~30 J.): Haare, Brauen, kurzer gepflegter Bart mit',
                  'Schnurrbart (ein Teil kopf_bart). Agent HAARE. Erzeugt mit haare_gen.py (siehe dort): Strähnen auf der',
                  'Kopfhaut von koerper.glb, nach hinten gekämmt, Abstandsfeld + Marching Cubes + Sculta decimate.'], teile)


def helm_karte():
    """Innenfläche des Helms aus kleidung3.glb (Agent KLEIDUNG) als Radialkarte um C; NaN = kein Helm."""
    pfad = os.path.join(HIER, 'kleidung3.glb')
    if not os.path.exists(pfad): return None
    cache = os.path.join(TMP, 'helm_karte.npz'); kenn = os.path.getsize(pfad)
    if os.path.exists(cache):
        k = np.load(cache)
        if int(k['kenn']) == kenn: return k['near']
    V, Fc = lies_glb(pfad, ['kopf_helm', 'kopf_helm_rand'])
    A = V[Fc[:, 0]]; e1 = V[Fc[:, 1]] - A; e2 = V[Fc[:, 2]] - A; t0 = C - A
    q = np.cross(t0, e1); tq = (e2 * q).sum(1)
    K = kopf(); near = np.full((len(K.el), len(K.az)), np.nan)
    for i, e in enumerate(K.el):
        if e < -40: continue
        for j, a in enumerate(K.az):
            d = richtung(a, e)
            p = np.cross(d, e2); det = (e1 * p).sum(1)
            ok = np.abs(det) > 1e-14; inv = np.where(ok, 1 / np.where(ok, det, 1), 0)
            u = (t0 * p).sum(1) * inv; v = (q @ d) * inv; t = tq * inv
            m = ok & (u >= -1e-9) & (v >= -1e-9) & (u + v <= 1 + 1e-9) & (t > 0)
            if m.any(): near[i, j] = t[m].min()
    os.makedirs(TMP, exist_ok=True); np.savez(cache, near=near, kenn=kenn)
    return near


def unter_helm(feld, spiel=0.0025, max_hoehe=0.0055):
    """Haar bleibt innerhalb der Helmschale (Spiel) bzw. ohne Helmdatei höchstens max_hoehe über der Kopfhaut (oben)."""
    H = helm_karte(); K = kopf(); kos = kos_karte('near')
    nz = feld.n[2]
    for z0 in range(0, nz, 40):
        i0 = np.array([0, 0, z0]); i1 = np.array([feld.n[0], feld.n[1], min(nz, z0 + 40)])
        X, Y, Z = feld.koord(i0, i1)
        d, a, e = feld.hautabstand(X, Y, Z, 'near', kos)
        sl = tuple(slice(i0[q], i1[q]) for q in range(3))
        if H is not None:
            rh = karte_arr(np.nan_to_num(H, nan=9.0), K.az, K.el, a, e)
            rr = np.sqrt((X - C[0]) ** 2 + (Y - C[1]) ** 2 + (Z - C[2]) ** 2)
            grenze = np.where(rh < 1.0, np.minimum(rr - (rh - spiel), d - 0.0016), -1.0)
        else:
            grenze = np.where(e > 15, d - max_hoehe, -1.0)
        feld.F[sl] = np.maximum(feld.F[sl], grenze).astype(np.float32)


ANSATZ3 = [(0, 48.5), (12, 47.5), (24, 45), (34, 42.5), (42, 38), (50, 26), (58, 13), (65, 1), (70, -15), (73, -21),
           (80, -23), (100, -24), (118, -26), (132, -32), (148, -45), (165, -54), (180, -56)]


# ================================================================== Stufe 3: Hauptmann (~40 J.)
def stufe3():
    global ANSATZ
    teile = []
    FB = brauen(9, dicke=0.7, dichte=1.0, hoch=0.75)
    VB, TB = masse(FB, 'b3', 900, min_dreiecke=150)
    FT = bart(31, 0.0055, 0.0105, 0.013, 0.022, 0.0040, 0.016, h=0.0013, abst_grad=4.0, unordnung=0.2, haengen=1.0,
              breite=0.0045, k_str=0.0014, kappe_anteil=0.7, spitze=0.4, sammeln=(bartpfade := []))
    # Bartunterkante: stumpf, weich ausdünnend, kurze runde Spitzen (keine Zapfen)
    zs = FT.koord(np.array([0, 0, 0]), FT.n)[2]; zmin = zs[FT.F < 0].min()
    BB = buesche(33, 5.0, 0.004, 0.5, a0=-70, a1=70)
    schnitt(FT, lambda a, e, X, Y, Z, d: np.where(symm_arr(a) < 70, zmin + 0.007 - kontur(a, BB) - Z, -1.0), weich=0.0012)
    BU = buesche(34, 2.2, 0.7, 0.5)
    schnitt(FT, lambda a, e, X, Y, Z, d: np.where(symm_arr(a) < 80, (tab_arr(symm_arr(a), BART_UNTEN) - 0.6 - kontur(a, BU) - e) * 0.0018,
                                                  -1.0), weich=0.0030)
    # Koteletten: nichts darf vor dem Ohr abstehen
    schnitt(FT, lambda a, e, X, Y, Z, d: np.where((symm_arr(a) > 62) & (e > -40), d - 0.0055, -1.0), weich=0.0015)
    schnitt(FT, lambda a, e, X, Y, Z, d: np.where(((symm_arr(a) - 91) / 19) ** 2 + ((e + 11) / 24) ** 2 < 1, d - 0.0022, -1.0), weich=0.0015)
    FT.blur = 1.2
    VT, TT = masse(FT, 't3', 3000, min_dreiecke=200, anker=FT, nur_haut=True)
    FD, FS = bart_deck(32, 0.0055, 0.0105, 0.013, 0.022, 0.0052, 0.016, haengen=1.0, abst=2.0, traeger=FT, tiefe=-0.0003)
    for FF in (FD, FS):
        schnitt(FF, lambda a, e, X, Y, Z, d: np.where(symm_arr(a) < 70, zmin + 0.007 - kontur(a, BB) - Z, -1.0), weich=0.0012)
        schnitt(FF, lambda a, e, X, Y, Z, d: np.where(symm_arr(a) < 80, (tab_arr(symm_arr(a), BART_UNTEN) - 0.6 - kontur(a, BU) - e) * 0.0018,
                                                      -1.0), weich=0.0020)
    VD, TD = masse(FD, 't3d', 4400, min_dreiecke=60, anker=FT)
    VS, TS = masse(FS, 't3s', 1500, min_dreiecke=40, anker=FT)
    alt = ANSATZ; ANSATZ = ANSATZ3
    F = Feld(*GROSS, 0.0013)
    # unter dem Helm: oben flach anliegend (dünn), Seiten kurz, im Nacken etwas länger
    kappe(F, lambda a, e, m: -0.004 + (0.0066 + 0.0010 * smoothstep(-40, -10, -e)) * smoothstep(0, 5, m), k=0.0015,
          tabelle=ANSATZ3)
    ENDE = [(0, 1.62), (60, 1.62), (85, 1.70), (100, 1.67), (125, 1.625), (150, 1.595), (180, 1.585)]
    frei = lambda s: 0.0012 + s * 0.01
    gruen = []
    for i, (a, e) in enumerate(poisson(lambda a, e: behaart(a, e, 1.5), 6.5, 5)):
        f = hinters_ohr(feld_zurueck(i, 0.12, (0, 1.0, -0.45), welle=0.10, fall=15, seitwaerts=0.2), 2.0, ab=76)
        L = tab(e, [(-50, 0.022), (-20, 0.030), (10, 0.045), (40, 0.06)])
        pts = wachse(a, e, f, L * np.random.default_rng(i).uniform(0.8, 1.1), lambda s: 0.0034,
                     mit_saum(ende_z(ENDE, i, 0.006)), max_frei=frei)
        strang_sdf(F, pts, 0.0058, 0.0024, k=0.0010, wurzel=0.3, spitze=0.5, spitz_aus=0.7)
        gruen.append((a, e, pts))
    flaum(F, 9, lambda a, e: feld_zurueck(901, 0.1, (0, 1.0, -0.45), fall=15, seitwaerts=0.2), ANSATZ3)
    nacken_schnitt(F, 78, unter=-3.0, frei=0.0028, ueber=16.0)
    schnitt(F, lambda a, e, X, Y, Z, d: np.where((symm_arr(a) > 58) & (symm_arr(a) < 118) & (e < 18), d - 0.0040, -1.0), weich=0.0015)
    # Ohr komplett frei halten (Ellipse um das Ohr, etwas größer), nur hauchdünne Kappe darf bleiben
    schnitt(F, lambda a, e, X, Y, Z, d: np.where(((symm_arr(a) - 91) / 21) ** 2 + ((e + 11) / 26) ** 2 < 1, d - 0.0022, -1.0), weich=0.0015)
    F.blur = 1.3
    unter_haut_kappen(F)
    unter_helm(F)
    FH = haar_deck([(p, 0.0024) for a_, e_, p in gruen], 103, anteil=0.4, breite=0.0018, traeger=F)
    nacken_schnitt(FH, 78, unter=-3.0, frei=0.0028, ueber=16.0)
    schnitt(FH, lambda a, e, X, Y, Z, d: np.where(((symm_arr(a) - 91) / 21) ** 2 + ((e + 11) / 26) ** 2 < 1, d - 0.0022, -1.0))
    unter_haut_kappen(FH)
    unter_helm(FH)
    ANSATZ = alt
    VH, TH = masse(FH, 'h3d', 2000, min_dreiecke=80)
    V, T = masse(F, 'h3', 4600)
    # graue Strähnen: an Schläfen/Seiten und im Bart, dünn auf der Oberfläche
    FG = Feld(*GROSS, 0.0009); FG.blur = 0.0
    rr = np.random.default_rng(77)
    for a, e, pts in gruen:
        sa = symm(a)
        p_grau = 0.5 if 40 < sa < 120 and e < 25 else 0.25
        if rr.uniform() < p_grau and len(pts) > 4:
            K = kopf(); P2 = []
            for p in pts:
                h, aa, ee, c = K.abstand(p); n = K.normale(aa, ee)
                P2.append(p + n * 0.0030)
            strang_sdf(FG, P2, 0.0019, 0.0011, k=0.0003, abst=0.002, wurzel=0.4, spitze=0.45)
    unter_helm(FG)
    VG, TG = masse(FG, 'g3', 1000, min_dreiecke=1200)
    # angegrauter Bart: ~30 % der Bartsträhnen als feine graue Härchen obenauf
    FG2 = Feld(*BART_BOX, 0.0008); FG2.blur = 0.0; K = kopf()
    for pts, th in bartpfade:
        if rr.uniform() < 0.3 and len(pts) > 3:
            P2 = []
            for p in pts:
                h, aa, ee, c = K.abstand(p, 'far'); n = K.normale(aa, ee, 'far')
                P2.append(p + n * th * 0.42)
            strang_sdf(FG2, P2, 0.0018, 0.0010, k=0.0003, abst=0.0015, wurzel=0.5, spitze=0.45, welche='far')
    VG2, TG2 = masse(FG2, 'g3b', 700, min_dreiecke=150)
    teile.append(('kopf_bart_grau', VG2, TG2, material('bart_grau', (0.25, 0.235, 0.22), 0.5)))
    dunkel = (0.10, 0.062, 0.035)
    teile.append(('kopf_haar', V, T, material('haar', dunkel, 0.55)))
    teile.append(('kopf_haar_grau', VG, TG, material('haar_grau', (0.25, 0.235, 0.22), 0.5)))
    teile.append(('kopf_brauen', VB, TB, material('braue', (0.085, 0.055, 0.032), 0.65)))
    teile.append(('kopf_bart', VT, TT, material('bart', (0.075, 0.047, 0.028), 0.6)))
    teile.append(('kopf_haar_hell', VH, TH, material('haar_hell', (0.125, 0.078, 0.044), 0.58)))
    teile.append(('kopf_bart_mitte', VD, TD, material('bart_mitte', (0.108, 0.069, 0.041), 0.6)))
    teile.append(('kopf_bart_spitzen', VS, TS, material('bart_spitzen', (0.135, 0.088, 0.053), 0.62)))
    schreiben(3, ['Grenzwacht – Mensch Stufe 3 (Hauptmann, ~40 J.): kurzes dunkelbraunes Haar (oben flach für den Helm),',
                  'graue Strähnen (kopf_haar_grau), Brauen, gepflegter Vollbart mit Schnurrbart (kopf_bart). Agent HAARE.',
                  'Erzeugt mit haare_gen.py (siehe dort).'], teile)


if __name__ == '__main__':
    for a in (sys.argv[1:] or ['1', '2', '3']):
        globals()['stufe' + a]()
