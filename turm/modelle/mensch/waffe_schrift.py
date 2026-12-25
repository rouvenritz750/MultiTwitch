#!/usr/bin/env python3
"""Grenzwacht – Zierschrift „Rankenschrift“ für die Waffen (Agent WAFFE).

Eigenes Schriftsystem: jedes Wort ein durchlaufender Federzug, 14 Mitlautfiguren, 5 Selbstlaute in der Zeile,
Kreuzungen als Flechtband (siehe schrift.md).
Das Skript legt einen Text als Folge geschwungener Federstriche aus, bildet ihn auf eine Fläche ab (Rücken eines
Wurfarms aus der fertigen GLB per Strahlschnitt, Messingband des Köchers oder Fläche der Bodkinspitze analytisch)
und schreibt Sculta-Code (sweep() je Teilstück mit Federbreite) zwischen die Marken
  # >>> INSCHRIFT <name> (erzeugt von waffe_schrift.py) …  # <<< INSCHRIFT <name>
in waffe1/2/3.sculta.

Aufruf (aus turm/modelle/mensch):  python3 waffe_schrift.py 1|2|3
Danach neu exportieren:  sculta eval --strict --scene --out waffeN.glb waffeN.sculta
Der Bogen muss vorher ohne (oder mit alter) Inschrift exportiert sein, weil die Wurfarme aus der GLB gelesen werden.
"""
import json, math, re, struct, sys
import numpy as np

# --------------------------------------------------------------------------------------------- Alphabet
# „Rankenschrift“: jedes Wort ist EIN durchlaufender Federzug auf einer gedachten Grundlinie (y = 0). Mitlaute sind
# Figuren in diesem Zug (Schlaufen nach oben oder unten, Wellen, Zacken), Selbstlaute kleine Bögen und Dellen IN der
# Zeile. Dazu kommen bei einigen Zeichen Querhäkchen. Wo sich der Zug kreuzt, läuft der spätere Strang wie in einem
# Flechtband UNTER dem früheren durch (kleine Lücke). Es gibt keine Zeichen über der Zeile.
# Einheiten: Mittelhöhe 1; Schlaufen reichen bis +1,5 und −1,0. Jedes Zeichen beginnt bei (0, 0) und endet bei
# (Breite, 0); angegeben sind nur die inneren Kontrollpunkte. Häkchen sind eigene kurze Striche.
G = {
    # Mitlaute
    'w': (0.80, [(0.30, 0.35), (0.48, 1.00), (0.32, 1.38), (0.10, 1.20), (0.18, 0.65), (0.50, 0.15)], []),        # Oberschlaufe
    'ch': (0.80, [(0.28, -0.25), (0.42, -0.72), (0.25, -0.92), (0.08, -0.70), (0.25, -0.30), (0.55, -0.05)], []),  # Unterschlaufe
    't': (0.85, [(0.25, 0.75), (0.55, 0.95), (0.65, 0.40)], [[(0.46, 0.38), (0.74, 1.12)]]),                        # Bogen mit Schräghaken
    'n': (0.90, [(0.18, 0.62), (0.36, 0.25), (0.56, 0.75), (0.74, 0.30)], []),                                      # Doppelwelle
    'd': (0.95, [(0.22, -0.35), (0.30, -0.72), (0.10, -0.78), (0.10, -0.45), (0.40, -0.05), (0.62, 0.70), (0.80, 0.25)], []),  # Unterschlaufe + Bogen
    'r': (0.80, [(0.35, 0.80), (0.62, 0.55)], [[(0.52, -0.30), (0.78, 0.32)]]),                                      # schiefer Bogen, Haken unten
    'g': (0.85, [(0.20, 0.70), (0.42, 0.85), (0.45, 0.20), (0.42, -0.70), (0.22, -0.82), (0.18, -0.55), (0.50, -0.15)], []),  # Bogen in Unterschlaufe
    'z': (0.75, [(0.20, 0.75), (0.38, -0.25), (0.58, 0.60)], []),                                                    # Zacke
    's': (0.85, [(0.20, 0.05), (0.28, 0.40), (0.12, 0.45), (0.12, 0.15), (0.35, 0.00), (0.55, 0.05), (0.62, 0.40), (0.46, 0.45), (0.46, 0.15), (0.70, 0.00)], []),  # zwei Ösen
    'l': (0.75, [(0.35, 0.55), (0.45, 1.30), (0.28, 1.50), (0.15, 1.25), (0.30, 0.55), (0.55, 0.05)], [[(0.05, 0.88), (0.58, 1.00)]]),  # hohe Schlaufe, quer gekreuzt
    'm': (1.00, [(0.12, 0.45), (0.26, 0.10), (0.40, 0.50), (0.54, 0.10), (0.68, 0.50), (0.82, 0.10)], [[(0.34, -0.38), (0.62, -0.18)]]),  # Dreifachwelle, Strich darunter
    'k': (0.75, [(0.30, 0.40), (0.42, 0.95), (0.22, 1.10), (0.12, 0.85), (0.35, 0.35), (0.45, -0.40), (0.25, -0.62), (0.12, -0.40), (0.40, -0.02)], []),  # Acht
    'h': (0.80, [(0.20, 0.80), (0.35, 1.35), (0.55, 1.20), (0.55, 0.40)], [[(0.16, 0.45), (0.76, 0.72)]]),          # hoher Bogen, quer gekreuzt
    'b': (0.85, [(0.25, 0.55), (0.32, 1.10), (0.15, 1.20), (0.10, 0.90), (0.35, 0.40), (0.55, -0.30)], []),          # Oberschlaufe in Delle
    # Selbstlaute (klein, in der Zeile)
    'a': (0.32, [(0.16, -0.30)], []),                                     # Delle
    'e': (0.32, [(0.16, 0.34)], []),                                      # Buckel
    'i': (0.34, [(0.10, 0.24), (0.23, -0.14)], []),                       # kleiner Zickzack
    'o': (0.50, [(0.26, -0.04), (0.33, -0.36), (0.14, -0.42), (0.11, -0.16), (0.32, 0.02)], []),  # kleine Unteröse
    'u': (0.48, [(0.11, -0.24), (0.24, 0.00), (0.37, -0.24)], []),        # Doppeldelle
}
MITLAUTE = ['w', 'ch', 't', 'n', 'd', 'r', 'g', 'z', 's', 'l', 'm', 'k', 'h', 'b']
SELBSTLAUTE = ['a', 'e', 'i', 'o', 'u']
ANFANG = [(-0.38, 0.40), (-0.22, 0.06)]                 # Anstrich jedes Wortes
ENDE = [(0.22, 0.10), (0.34, 0.42), (0.22, 0.56)]       # Endschwung (relativ zum Wortende)
BREIT = 1.22                                            # Laufweite (Zeichen etwas gedehnt)
MITTE = 0.25                                            # Mitte des Zeichenbands (zwischen −1,0 und +1,5)


def zerlege(text):
    """Text → Liste von Wörtern, jedes eine Liste von Zeichen."""
    t = text.lower().replace('ä', 'e').replace('ö', 'o').replace('ü', 'u').replace('ck', 'k')
    t = t.replace('c', 'k').replace('kh', 'ch').replace('f', 'b').replace('v', 'w').replace('p', 'b').replace('j', 'i').replace('y', 'i')
    woerter = []
    for w in t.split():
        z, i = [], 0
        while i < len(w):
            if w[i:i + 2] == 'ch' or w[i:i + 2] == 'kh': z.append('ch'); i += 2; continue
            if w[i] in G: z.append(w[i])
            i += 1
        woerter.append(z)
    return woerter


def catmull(pts, n):
    P = np.array(pts, float)
    P = np.vstack([2 * P[0] - P[1], P, 2 * P[-1] - P[-2]])
    out = []
    seg = len(P) - 3
    for k in range(n):
        t = k / (n - 1) * seg
        i = min(int(t), seg - 1); u = t - i
        p0, p1, p2, p3 = P[i:i + 4]
        out.append(0.5 * ((2 * p1) + (-p0 + p2) * u + (2 * p0 - 5 * p1 + 4 * p2 - p3) * u * u + (-p0 + 3 * p1 - 3 * p2 + p3) * u ** 3))
    return np.array(out)


def gleich(pts, n):
    """Kurve dicht abtasten und in n gleich lange Stücke teilen (gleichmäßige Stützpunkte für sweep)."""
    D = catmull(pts, 40 * len(pts))
    s = np.concatenate([[0], np.cumsum(np.linalg.norm(np.diff(D, axis=0), axis=1))])
    t = np.linspace(0, s[-1], n)
    return np.stack([np.interp(t, s, D[:, 0]), np.interp(t, s, D[:, 1])], 1)


def federbreite(P, t, spitz=0.06):
    """Breitfeder (35°) mit spitz auslaufenden Enden."""
    d = np.gradient(P, axis=0); ang = np.arctan2(d[:, 1], d[:, 0])
    ende = np.clip(np.minimum(t, 1 - t) / spitz, 0, 1) ** 0.7
    return (0.12 + 0.88 * ende) * (0.42 + 0.78 * np.abs(np.sin(ang - math.radians(35))))


def glaette(P, rmin, runden=200):
    """Enge Haarnadeln aufweiten: Punkte mit Krümmungsradius < rmin schrittweise zum Nachbarmittel ziehen."""
    P = P.copy()
    for _ in range(runden):
        R = kruemmungsradius(P)
        m = R < rmin; m[0] = m[-1] = False
        if not m.any(): break
        i = np.nonzero(m)[0]
        for k in (i, np.clip(i - 1, 1, len(P) - 2), np.clip(i + 1, 1, len(P) - 2)):
            P[k] = 0.5 * P[k] + 0.25 * (P[k - 1] + P[k + 1])
    return P


def kruemmungsradius(P):
    """Krümmungsradius je Punkt (aus drei Nachbarpunkten), damit enge Bögen den Strich nicht überschlagen."""
    R = np.full(len(P), 1e3)
    a, b, c = P[:-2], P[1:-1], P[2:]
    ab = np.linalg.norm(b - a, axis=1); bc = np.linalg.norm(c - b, axis=1); ca = np.linalg.norm(a - c, axis=1)
    cr = np.abs((b - a)[:, 0] * (c - a)[:, 1] - (b - a)[:, 1] * (c - a)[:, 0])
    R[1:-1] = ab * bc * ca / np.maximum(2 * cr, 1e-12)
    return np.minimum(R, np.minimum(np.r_[R[1:], 1e3], np.r_[1e3, R[:-1]]))


def flechten(straenge, luft):
    """Kreuzungen finden; der spätere Strang (bzw. das Häkchen) bekommt an der Kreuzung eine Lücke.
    straenge: [(P N×2, Breite N)], Rückgabe: Liste von Teilstücken [(P, Breite)]."""
    weg = [np.zeros(len(P), bool) for P, _ in straenge]
    for a in range(len(straenge)):
        Pa, wa = straenge[a]
        for b in range(a, len(straenge)):
            Pb, wb = straenge[b]
            A0, A1 = Pa[:-1], Pa[1:]; B0, B1 = Pb[:-1], Pb[1:]
            r = A1 - A0; s = B1 - B0
            den = r[:, None, 0] * s[None, :, 1] - r[:, None, 1] * s[None, :, 0]
            q = B0[None, :, :] - A0[:, None, :]
            with np.errstate(divide='ignore', invalid='ignore'):
                t = (q[..., 0] * s[None, :, 1] - q[..., 1] * s[None, :, 0]) / den
                u = (q[..., 0] * r[:, None, 1] - q[..., 1] * r[:, None, 0]) / den
            hit = (t >= 0) & (t < 1) & (u >= 0) & (u < 1) & (np.abs(den) > 1e-12)
            if a == b:
                ii, jj = np.nonzero(hit); keep = jj > ii + 3; ii, jj = ii[keep], jj[keep]
            else:
                ii, jj = np.nonzero(hit)
            for i, j in zip(ii, jj):
                X = A0[i] + t[i, j] * r[i]
                # unten liegt: bei Selbstkreuzung das spätere Stück, sonst der spätere Strang
                Pu, wu = straenge[b]
                halb = wa[i] / 2 + wu[j] / 2 + luft
                dd = np.linalg.norm(Pu - X, axis=1)
                lo = j
                while lo > 0 and dd[lo - 1] < halb: lo -= 1
                hi = j + 1
                while hi < len(Pu) - 1 and dd[hi] < halb: hi += 1
                weg[b][lo:hi + 1] = True
    # dichte Annäherungen ohne echte Kreuzung (Schlaufenhälse) ebenfalls trennen
    for a in range(len(straenge)):
        Pa, wa = straenge[a]
        sa = np.r_[0, np.cumsum(np.linalg.norm(np.diff(Pa, axis=0), axis=1))]
        for b in range(a, len(straenge)):
            Pb, wb = straenge[b]
            sb = np.r_[0, np.cumsum(np.linalg.norm(np.diff(Pb, axis=0), axis=1))]
            D = np.linalg.norm(Pa[:, None] - Pb[None], axis=2)
            grenze = (wa[:, None] + wb[None]) / 2 + luft * 0.6
            nah = D < grenze
            if a == b:
                nah &= (sb[None] - sa[:, None]) > 1.6 * (wa[:, None] + wb[None]) + 0.02
            ii, jj = np.nonzero(nah)
            for j in np.unique(jj):
                weg[b][j] = True
    out = []
    for (P, w), m in zip(straenge, weg):
        i = 0
        while i < len(P):
            if m[i]: i += 1; continue
            j = i
            while j < len(P) and not m[j]: j += 1
            if j - i >= 4: out.append((P[i:j], w[i:j], i == 0, j == len(P)))
            i = j
    return out


def setze(text, groesse, start=0.0, wort=0.55, dichte=0.045):
    """Legt den Text aus: groesse(u) → Mittelhöhe in m an der Stelle u (Schreibrichtung).
    Ergebnis: Striche [(N×2 Punkte (u, v) in m, Federbreite je Punkt in m)], Punkte (leer), Endposition."""
    striche = []
    u = start
    for wort_z in zerlege(text):
        s = groesse(u)
        u += 0.40 * s
        dichte_w = max(dichte, 0.00055 / s)   # höchstens ein Stützpunkt je 0,55 mm
        x = 0.0; ctl = list(ANFANG) + [(0.0, 0.0)]; haken = []
        for c in wort_z:
            w, pts, hk = G[c]
            ctl += [(x + px, py) for px, py in pts] + [(x + w, 0.0)]
            haken += [[(x + px, py) for px, py in h] for h in hk]
            x += w
        ctl += [(x + px, py) for px, py in ENDE]
        ctl = [(px * BREIT, py) for px, py in ctl]; haken = [[(px * BREIT, py) for px, py in h] for h in haken]; x *= BREIT
        L = sum(math.dist(a, b) for a, b in zip(ctl, ctl[1:]))
        P = glaette(gleich(ctl, max(12, int(L / dichte_w))), 0.075)
        t = np.linspace(0, 1, len(P))
        straenge = [(P, 0.15 * federbreite(P, t, 0.03))]
        for h in haken:
            Ph = gleich(h, max(6, int(math.dist(*h) / dichte_w)))
            th = np.linspace(0, 1, len(Ph))
            straenge.append((Ph, 0.12 * federbreite(Ph, th, 0.25)))
        straenge = [(Pq, np.minimum(wq, 1.1 * kruemmungsradius(Pq))) for Pq, wq in straenge]
        for Pq, wq, a0, a1 in flechten(straenge, 0.05):
            # an Lücken spitz zulaufen lassen (Strich taucht unter)
            n = len(Pq); tt = np.arange(n)
            zu = np.ones(n)
            k = min(4, n // 2)
            if not a0: zu[:k] = np.minimum(zu[:k], 0.45 + 0.55 * tt[:k] / k)
            if not a1: zu[-k:] = np.minimum(zu[-k:], 0.45 + 0.55 * (n - 1 - tt[-k:]) / k)
            striche.append((np.stack([u + Pq[:, 0] * s, (Pq[:, 1] - MITTE) * s], 1), wq * zu * s))
        u += (x + 0.45 + wort) * s
    return striche, [], u


# --------------------------------------------------------------------------------------------- GLB lesen
def lade(fn):
    d = open(fn, 'rb').read()
    l = struct.unpack('<I', d[12:16])[0]; j = json.loads(d[20:20 + l])
    bo = 20 + l; bl = struct.unpack('<I', d[bo:bo + 4])[0]; b = d[bo + 8:bo + 8 + bl]
    out = {}
    for nd in j['nodes']:
        if 'mesh' not in nd: continue
        tr = np.array(nd.get('translation', [0, 0, 0]))
        P, I = [], []
        for p in j['meshes'][nd['mesh']]['primitives']:
            a = j['accessors'][p['attributes']['POSITION']]; bv = j['bufferViews'][a['bufferView']]
            v = np.frombuffer(b, '<f4', a['count'] * 3, bv.get('byteOffset', 0) + a.get('byteOffset', 0)).reshape(-1, 3) + tr
            ia = j['accessors'][p['indices']]; ibv = j['bufferViews'][ia['bufferView']]
            dt = {5125: '<u4', 5123: '<u2'}[ia['componentType']]
            idx = np.frombuffer(b, dt, ia['count'], ibv.get('byteOffset', 0) + ia.get('byteOffset', 0)).astype(int)
            I.append(idx.reshape(-1, 3) + sum(len(x) for x in P)); P.append(v)
        v = np.vstack(P)
        out[nd['name']] = (np.stack([v[:, 0], -v[:, 2], v[:, 1]], 1), np.vstack(I))   # GLB Y-oben → Sculta Z-oben
    return out


def strahl(V, F, o, d):
    """Erster Schnitt des Strahls o + t d mit dem Netz: (Punkt, Flächennormale zum Strahlursprung hin)."""
    A, B, C = V[F[:, 0]], V[F[:, 1]], V[F[:, 2]]
    e1, e2 = B - A, C - A
    p = np.cross(d, e2); det = (e1 * p).sum(1)
    ok = np.abs(det) > 1e-14
    inv = np.where(ok, 1 / np.where(ok, det, 1), 0)
    tv = o - A; uu = (tv * p).sum(1) * inv
    q = np.cross(tv, e1); vv = (q @ d) * inv; t = (e2 * q).sum(1) * inv
    hit = ok & (uu >= 0) & (vv >= 0) & (uu + vv <= 1) & (t > 0)
    if not hit.any(): return None, None
    k = np.where(hit, t, np.inf).argmin()
    n = np.cross(e1[k], e2[k]); n /= np.linalg.norm(n)
    if n @ d > 0: n = -n
    return o + t[k] * d, n


# --------------------------------------------------------------------------------------------- Flächen
def schnitt_x(V, F, z):
    """x-Ausdehnung des Netzschnitts mit der Ebene Z = z."""
    E = np.concatenate([F[:, [0, 1]], F[:, [1, 2]], F[:, [2, 0]]])
    a, b = V[E[:, 0]], V[E[:, 1]]
    m = (a[:, 2] - z) * (b[:, 2] - z) < 0
    a, b = a[m], b[m]; t = (z - a[:, 2]) / (b[:, 2] - a[:, 2])
    x = a[:, 0] + t * (b[:, 0] - a[:, 0])
    return x.min(), x.max()


class Wurfarm:
    """Rücken (−Y-Seite) eines Wurfarms in Weltkoordinaten. u = Bogenlänge entlang des Rückens ab z0 (aufwärts),
    v = quer; Zeichen-oben zeigt nach −X (Leserichtung von unten nach oben, Blick von vorn)."""
    def __init__(self, V, F, z0, z1):
        self.V, self.F = V, F
        zs = np.linspace(z0, z1, 120)
        xc, br, yb = [], [], []
        for z in zs:
            x0, x1 = schnitt_x(V, F, z)
            xc.append((x0 + x1) / 2); br.append(x1 - x0)
            p, _ = strahl(V, F, np.array([(x0 + x1) / 2, -2.0, z]), np.array([0, 1.0, 0]))
            yb.append(p[1])
        self.zs, self.xc, self.br = zs, np.array(xc), np.array(br)
        yb = np.array(yb)
        self.ss = np.concatenate([[0], np.cumsum(np.hypot(np.diff(zs), np.diff(yb)))])

    def z(self, u): return np.interp(u, self.ss, self.zs)
    def breite(self, u): return float(np.interp(self.z(u), self.zs, self.br))
    def laenge(self): return self.ss[-1]

    def punkt(self, u, v, hoch):
        z = self.z(u); x = np.interp(z, self.zs, self.xc) - v
        p, n = strahl(self.V, self.F, np.array([x, -2.0, z]), np.array([0, 1.0, 0]))
        return p + n * hoch, n


class Band:
    """Elliptisches Messingband des Köchers (Köcher-Eigenrahmen), außen; u = Bogenlänge um die Achse ab th0
    (Leserichtung von außen gesehen links → rechts), v = entlang der Köcherachse (z)."""
    def __init__(self, a, b, z, th0):
        self.a, self.b, self.zm = a, b, z
        th = np.linspace(th0, th0 + math.pi, 400)
        pts = np.stack([a * np.cos(th), b * np.sin(th)], 1)
        self.th = th; self.ss = np.concatenate([[0], np.cumsum(np.linalg.norm(np.diff(pts, axis=0), axis=1))])

    def punkt(self, u, v, hoch):
        t = np.interp(u, self.ss, self.th)
        n = np.array([math.cos(t) / self.a, math.sin(t) / self.b, 0]); n /= np.linalg.norm(n)
        return np.array([self.a * math.cos(t), self.b * math.sin(t), self.zm + v]) + n * hoch, n


class Bodkin:
    """Eine der vier hohl geschliffenen Flächen der Bodkinspitze (Pfeil-Eigenrahmen, z zur Spitze)."""
    def __init__(self, z0, l, h0, V=None, F=None):
        self.z0, self.l, self.h0, self.V, self.F = z0, l, h0, V, F
        self.n = np.array([1, 1, 0]) / math.sqrt(2); self.e = np.array([1, -1, 0]) / math.sqrt(2)

    def h(self, z): return self.h0 * max(0.0, 1 - (z - self.z0) / self.l) ** 0.78 + 0.00012
    def breite(self, u): return 2 * 0.7071 * self.h(u)

    def punkt(self, u, v, hoch):
        h = self.h(u)
        f = 0.6505 * h + 0.0566 * h * min(1.0, abs(v) / (0.7071 * h))
        p = self.n * f + self.e * v + np.array([0, 0, u])
        if self.V is not None:   # genau auf die exportierte Fläche legen
            q, nn = strahl(self.V, self.F, p + self.n * 0.004, -self.n)
            if q is not None: return q + nn * hoch, nn
        return p + self.n * hoch, self.n


# --------------------------------------------------------------------------------------------- Sculta-Code
def code(flaeche, striche, punkte, tief, prof_segs=4, flach=0.35):
    """tief = Anteil der Strichhöhe über der Fläche (0 = bündig eingelassen)."""
    teile = []
    f3 = lambda p: '(%.5f, %.5f, %.5f)' % tuple(p)
    for P, fb in striche:
        w0 = float(fb.max())
        pts, ns = [], []
        for (u, v) in P:
            p, n = flaeche.punkt(u, v, 0.0)
            pts.append(p); ns.append(n)
        nm = np.mean(ns, 0); nm /= np.linalg.norm(nm)
        dh = flach * w0
        pts = [p + nm * (dh * (2 * tief - 1)) for p in pts]
        sc = ', '.join('%.3f' % (x / w0) for x in fb)
        teile.append('sweep(ellipse2d(%.5f, %.5f, segs=%d), [%s], scales=[%s], up=%s, cap="flat")'
                     % (w0 / 2, dh, prof_segs, ', '.join(f3(p) for p in pts), sc, f3(nm)))
    for (u, v, r) in punkte:
        p, n = flaeche.punkt(u, v, 0.0)
        teile.append('sphere(%.5f, segs=8, rings=5) | move%s' % (r, f3(p + n * r * (tief - 0.5))))
    return teile


def einsetzen(datei, name, zeilen):
    s = open(datei).read()
    a = '# >>> INSCHRIFT %s (erzeugt von waffe_schrift.py, nicht von Hand ändern)\n' % name
    b = '# <<< INSCHRIFT %s\n' % name
    block = a + ''.join(zeilen) + b
    if a in s:
        i = s.index(a); j = s.index(b) + len(b); s = s[:i] + block + s[j:]
    else:
        s = s.rstrip('\n') + '\n\n' + block
    open(datei, 'w').write(s)


def liste(var, teile):
    return '%s = [\n%s]\n' % (var, ''.join('  ' + t + ',\n' for t in teile))


def arm_inschrift(glb, teil, text, z0, z1, ufrac0, k, tief, flach=0.30):
    V, F = lade(glb)[teil]
    arm = Wurfarm(V, F, z0, z1)
    gr = lambda u: k * arm.breite(min(u, arm.laenge()))
    st, pk, ende = setze(text, gr, start=ufrac0)
    if ende > arm.laenge(): print('WARNUNG: Text zu lang für', teil, ende, arm.laenge())
    return code(arm, st, pk, tief, 4, flach), ende


if __name__ == '__main__':
    stufe = sys.argv[1]
    D = 'waffe%s.sculta' % stufe; GLB = 'waffe%s.glb' % stufe
    if stufe == '1':
        # schlicht eingebrannt, wenige Zeichen direkt über der Griffwicklung
        t, e = arm_inschrift(GLB, 'bogen_oben', 'wacht', 1.180, 1.40, 0.004, 0.28, 0.45, 0.04)
        einsetzen(D, 'bogen_oben', [liste('_ins_o', t), 'bogen_oben_inschrift = _ins_o | brand() | pivot((_GX, _GY - 0.05 * _SK, _GZ + 0.05 * _CK))\n'])
        print('Zeichenlänge %.3f m, %d Teile' % (e - 0.004, len(t)))
    elif stufe == '2':
        t, e = arm_inschrift(GLB, 'bogen_oben', 'wacht an der grenze', 1.175, 1.62, 0.006, 0.31, 0.35)
        einsetzen(D, 'bogen_oben', [liste('_ins_o', t), 'bogen_oben_inschrift = _ins_o | einlage() | repair(weld_tol=0.00002) | pivot((_GX, _GY - 0.05 * _SK, _GZ + 0.05 * _CK))\n'])
        print('oben %.3f m, %d Teile' % (e, len(t)))
    elif stufe == '3':
        t, e = arm_inschrift(GLB, 'bogen_oben', 'wacht an der grenze', 1.290, 1.80, 0.004, 0.31, 0.35)
        einsetzen(D, 'bogen_oben', [liste('_ins_o', t), 'bogen_oben_inschrift = _ins_o | goldschrift() | repair(weld_tol=0.00002) | pivot((_GX, _GY - 0.05 * _SK, _GZ + 0.05 * _CK))\n'])
        print('oben %.3f m, %d Teile' % (e, len(t)))
        # zum Griff hin ausgerichtet: Startversatz so lange anpassen, bis der Text 1 cm vor dem Armende (z 1,0) endet
        V_, F_ = lade(GLB)['bogen_unten']; L = Wurfarm(V_, F_, 0.40, 0.935).laenge()
        u0 = 0.2
        for _ in range(4):
            t2, e2 = arm_inschrift(GLB, 'bogen_unten', 'treu bis zum end', 0.40, 0.935, u0, 0.31, 0.35)
            u0 -= e2 - (L - 0.006)
        einsetzen(D, 'bogen_unten', [liste('_ins_u', t2), 'bogen_unten_inschrift = _ins_u | goldschrift() | repair(weld_tol=0.00002) | pivot((_GX, _GY + 0.05 * _SK, _GZ - 0.05 * _CK))\n'])
        print('unten %.3f..%.3f m, %d Teile' % (u0, e2, len(t2)))
        # Köcher: oberes Messingband (z = 0,40, Höhe 16 mm), Außenseite zwischen den Nieten
        zb = 0.40; a = 0.051 * (0.93 + 0.07 * zb / 0.561) + 0.0016; b = 0.042 * (0.93 + 0.07 * zb / 0.561) + 0.0016
        band = Band(a, b, zb, math.pi * 0.56)
        st, pk, e3 = setze('grenzwacht', lambda u: 0.0040, start=0.002)
        einsetzen(D, 'koecher', [liste('_ins_k', code(band, st, pk, 0.35, 4)),
                                 'rumpf_koecher_inschrift = _ins_k | goldschrift() | rot(0, -18.73, 0) | rot(3.02, 0, 0) | move(0.03, 0.208, 0.99) | repair(weld_tol=0.00002) | pivot((0, -0.016, 1.084))\n'])
        print('Köcher %.3f m' % e3)
        # Pfeilspitze: eine Fläche des Bodkins, „wacht“, Größe folgt der Flächenbreite
        Vp, Fp = lade(GLB)['pfeil']
        bod = Bodkin(0.7443, 0.052, 0.0064, np.stack([Vp[:, 0], Vp[:, 2], -Vp[:, 1]], 1), Fp)   # Welt → Pfeilrahmen
        st, pk, e4 = setze('wacht', lambda u: 0.26 * bod.breite(u + 0.004), start=0.7462)
        einsetzen(D, 'pfeil', [liste('_ins_p', code(bod, st, pk, 0.60, 4)),
                               'pfeil_inschrift = _ins_p | goldschrift() | rot(90, 0, 0) | repair(weld_tol=0.00002) | pivot((0, 0, 0))\n'])
        print('Spitze bis z %.4f' % e4)
