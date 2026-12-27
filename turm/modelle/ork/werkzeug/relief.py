"""Ork-Körper, Runde 2b: feines Relief (Muskeln, Sehnen, Rippen, Schlüsselbein, Falten, Narben) und Hautzonen.

Wird von teile.py nach dem Unterteilen aufgerufen (Sculta liefert die Grundform; Details dieser Größe -- 1 bis 4 mm
hoch, 3 bis 30 mm breit -- überstehen die Regions-Voxel und die Reduktion nicht und werden deshalb hier auf die fertige
Haut gelegt).

Merkmale werden grob im Raum angegeben und entlang einer Blickrichtung auf die Haut projiziert (Teil-Filter +
Normalen-Filter); linke Seite (+x) wird gespiegelt, außer bei mitte=True. Koordinaten: Sculta (m, Z oben, Blick -Y).

Hautzonen: glb.js und skelett.js lesen keine Punktfarben, daher Farbe je Dreieck über Materialzonen (haut_*), mehrere
Zwischentöne an den Rändern; alle Namen beginnen mit haut/lippe/mund -> in skelett.js Klasse "haut" (ein Netz).
"""
import numpy as np
from scipy.spatial import cKDTree


def unit(v):
    v = np.asarray(v, float); return v / (np.linalg.norm(v) + 1e-20)


def smooth01(x):
    x = np.clip(x, 0, 1); return x * x * (3 - 2 * x)


MIR = np.array([-1.0, 1, 1])
FRONT = unit((0, -1, 0)); BACK = unit((0, 1, 0))


class Haut:
    def __init__(self, V, N, lab, namen, G):
        self.V, self.N, self.lab, self.namen, self.G = V, N, lab, namen, G
        self.tree = cKDTree(V)
        self._m = {}

    def maske(self, teile):
        k = tuple(teile)
        if k not in self._m:
            ids = [i for i, n in enumerate(self.namen) if any(n == t or n.startswith(t + '_') or n == t.rstrip('_') for t in teile)]
            self._m[k] = np.isin(self.lab, ids)
        return self._m[k]

    def snap(self, p, d, m, rad=0.10):
        idx = np.array(self.tree.query_ball_point(p, rad), dtype=np.int64)
        if len(idx) == 0: return -1
        idx = idx[m[idx] & (self.N[idx] @ d > 0.15)]
        if len(idx) == 0: return -1
        r = self.V[idx] - p; al = r @ d
        perp = np.linalg.norm(r - al[:, None] * d, axis=1)
        return int(idx[np.argmin(perp + 0.25 * np.abs(al))])

    def projiziere(self, p, d, m, rad=0.10):
        """Schnitt der Geraden p + s·d mit der Tangentialebene des passenden Hautpunkts -> (Punkt, Normale) oder None"""
        i = self.snap(p, d, m, rad)
        if i < 0: return None
        v, n = self.V[i], self.N[i]; dn = d @ n
        if abs(dn) < 0.2: return v, n
        s = ((v - p) @ n) / dn
        q = p + d * s
        if np.linalg.norm(q - v) > 0.012: q = v                      # zu weit vom Punkt: lieber den Punkt
        return q, n


def dicht(pts, step):
    pts = [np.asarray(p, float) for p in pts]; out = [pts[0]]
    for a, b in zip(pts[:-1], pts[1:]):
        n = max(1, int(np.ceil(np.linalg.norm(b - a) / step)))
        for i in range(1, n + 1): out.append(a + (b - a) * i / n)
    return np.array(out)


# ------------------------------------------------------------------ Merkmale
class Merkmale:
    def __init__(self):
        self.L = []

    def beule(self, c, t, ra, rb, amp, d, teile, mitte=False):
        self.L.append(dict(typ='beule', c=np.array(c, float), t=unit(t), ra=ra, rb=rb, amp=amp, d=unit(d), teile=teile, mitte=mitte))

    def linie(self, pts, w, amp, d, teile, mitte=False, taper=0.2, zone=None):
        self.L.append(dict(typ='linie', pts=[np.array(p, float) for p in pts], w=w, amp=amp, d=unit(d), teile=teile,
                           mitte=mitte, taper=taper, zone=zone))

    def alle(self):
        out = []
        for f in self.L:
            out.append(f)
            if f['mitte']: continue
            g = dict(f); g['teile'] = tuple(t[:-2] + '_r' if t.endswith('_l') else t for t in f['teile'])
            g['d'] = f['d'] * MIR
            if f['typ'] == 'beule': g['c'] = f['c'] * MIR; g['t'] = f['t'] * MIR
            else: g['pts'] = [p * MIR for p in f['pts']]
            out.append(g)
        return out


def merkmale(G):
    """Merkmalsliste aus gelenke.json (G). Linke Seite; Teile: rumpf, becken, hals, kopf, oberarm_l, ..."""
    J = {k: np.array(v, float) for k, v in G.items()}
    M = Merkmale()
    R = ('rumpf',); RB = ('rumpf', 'becken'); RH = ('rumpf', 'hals')
    FS = unit((0.75, -0.66, 0)); S = unit((1, 0, 0)); SB = unit((0.7, 0.7, 0))
    # ---------------- Brust
    M.beule((0.078, -0.19, 1.335), (1, 0, 0.25), 0.072, 0.048, 0.0028, FRONT, R)                  # großer Brustmuskel
    M.linie([(0.012, -0.19, 1.283), (0.050, -0.19, 1.272), (0.095, -0.19, 1.283), (0.135, -0.17, 1.312)], 0.011, -0.0016, FRONT, R, taper=0.3)
    M.linie([(0, -0.19, 1.40), (0, -0.19, 1.25)], 0.009, -0.0014, FRONT, R, mitte=True)              # Brustbein-Furche
    M.linie([(0.018, -0.15, 1.445), (0.065, -0.16, 1.452), (0.120, -0.15, 1.460), (0.168, -0.12, 1.468)],
            0.0085, 0.0022, unit((0, -0.75, 0.66)), RH, taper=0.15)                                   # Schlüsselbein
    M.linie([(0.040, -0.12, 1.470), (0.095, -0.11, 1.478), (0.140, -0.09, 1.482)], 0.011, -0.0018, unit((0, -0.35, 0.94)), RH, taper=0.3)
    # ---------------- Rippenbogen, Bauch
    M.linie([(0.012, -0.19, 1.232), (0.045, -0.185, 1.207), (0.085, -0.17, 1.172), (0.120, -0.15, 1.138), (0.145, -0.12, 1.118)],
            0.011, 0.0014, unit((0.3, -0.95, 0)), R, taper=0.2)
    for (z, rb, a) in [(1.196, 0.022, 0.0021), (1.146, 0.022, 0.0024), (1.092, 0.024, 0.0024)]:
        M.beule((0.030, -0.17, z), (1, 0, 0), 0.023, rb, a, FRONT, R)                                 # gerader Bauchmuskel
    M.beule((0.030, -0.15, 0.975), (0, 0, 1), 0.050, 0.024, 0.0016, FRONT, RB)
    for z in (1.170, 1.119):
        M.linie([(0.006, -0.17, z + 0.002), (0.030, -0.17, z), (0.054, -0.17, z + 0.003)], 0.0055, -0.0010, FRONT, R, taper=0.25)
    M.linie([(0, -0.18, 1.228), (0, -0.16, 1.10), (0, -0.15, 1.045)], 0.0075, -0.0018, FRONT, R, mitte=True, taper=0.12)   # weiße Linie
    M.linie([(0, -0.15, 1.005), (0, -0.14, 0.93)], 0.006, -0.0007, FRONT, RB, mitte=True)
    M.linie([(0.060, -0.18, 1.205), (0.063, -0.16, 1.10), (0.056, -0.15, 1.00), (0.040, -0.14, 0.930)], 0.010, -0.0012, FRONT, RB)
    M.beule((0.132, -0.08, 1.020), (0, 0, 1), 0.052, 0.034, 0.0024, FS, RB)                          # äußerer schräger Bauchmuskel
    M.linie([(0.128, -0.09, 0.978), (0.097, -0.12, 0.937), (0.062, -0.13, 0.897), (0.036, -0.13, 0.872)], 0.010, -0.0017,
            unit((0.45, -0.89, 0)), RB, taper=0.25)                                                   # Leistenfurche
    # ---------------- Seite: Sägemuskel, Rippen
    for i, z in enumerate((1.290, 1.255, 1.220, 1.186)):
        M.beule((0.158, -0.118 + 0.006 * i, z), (0, -0.70, -0.71), 0.021, 0.0085, 0.0017, unit((0.85, -0.52, 0)), R)
    for i, z in enumerate((1.262, 1.226, 1.190)):
        M.linie([(0.150, 0.005, z + 0.030), (0.166, -0.045, z + 0.008), (0.160, -0.090, z - 0.016), (0.140, -0.125, z - 0.036)],
                0.0060, 0.0010, unit((1, -0.15, 0)), R, taper=0.3)
    # ---------------- Rücken
    M.linie([(0.029, 0.08, 0.950), (0.031, 0.04, 1.05), (0.030, 0.02, 1.15), (0.028, 0.04, 1.27)], 0.020, 0.0030, BACK, RB, taper=0.18)
    M.linie([(0, 0.08, 0.94), (0, 0.02, 1.10), (0, 0.04, 1.30)], 0.0075, -0.0020, BACK, RB, mitte=True, taper=0.12)
    for i, z in enumerate(np.arange(1.300, 1.461, 0.0265)):
        a = 0.0022 if i == 6 else 0.0011
        M.beule((0, 0.05, z), (0, 0, 1), 0.0075, 0.0060, a, unit((0, 0.9, 0.42)), RH, mitte=True)  # Dornfortsätze (Rundrücken)
    M.linie([(0.070, 0.05, 1.410), (0.075, 0.05, 1.360), (0.086, 0.04, 1.310), (0.101, 0.03, 1.284)], 0.010, 0.0019, BACK, R, taper=0.2)
    M.linie([(0.076, 0.05, 1.402), (0.130, 0.04, 1.426), (0.180, 0.01, 1.446)], 0.0080, 0.0017, unit((0, 0.85, 0.52)), R, taper=0.2)
    M.beule((0.122, 0.04, 1.355), (1, 0, -0.3), 0.040, 0.030, 0.0017, unit((0.2, 1, 0.1)), R)       # Untergrätenmuskel
    M.linie([(0.166, -0.01, 1.300), (0.140, 0.02, 1.200), (0.110, 0.03, 1.100), (0.070, 0.04, 1.020)], 0.024, 0.0019, SB, R, taper=0.25)
    M.beule((0.150, 0.00, 1.312), (1, 0, -1), 0.026, 0.018, 0.0018, SB, R)                          # großer Rundmuskel
    # ---------------- Hals
    M.beule((0, -0.19, 1.515), (0, 0, 1), 0.010, 0.014, 0.0024, unit((0, -0.86, -0.5)), ('kopf', 'hals'), mitte=True)   # Kehlkopf
    for z in (1.532, 1.507):
        M.linie([(-0.030, -0.19, z), (0, -0.20, z - 0.002), (0.030, -0.19, z)], 0.0040, -0.0008, unit((0, -0.8, -0.6)), ('kopf', 'hals'), mitte=True, taper=0.3)
    # ---------------- Gesicht
    K = ('kopf',)
    for z in (1.694, 1.707):        # Stirnfalten je Seite, Mitte frei (sonst bildeten Falten einen Höcker auf der Stirnmitte)
        M.linie([(0.046, -0.27, z - 0.002), (0.030, -0.276, z + 0.0008), (0.012, -0.28, z + 0.0012)],
                0.0028, -0.0008, unit((0, -0.8, 0.6)), K, taper=0.35)
    M.linie([(0.0072, -0.30, 1.664), (0.0064, -0.30, 1.678)], 0.0025, -0.0005, unit((0, -1, 0.2)), K, taper=0.4)   # Zornesfalten
    M.beule((0.0125, -0.332, 1.6090), (-0.34, 0.94, 0), 0.0070, 0.0046, -0.0034, unit((0, -0.35, -1)), K)        # Nasenloch (weiche Mulde)
    M.linie([(0.031, -0.32, 1.620), (0.039, -0.315, 1.604), (0.044, -0.305, 1.586), (0.045, -0.30, 1.572)], 0.0040, -0.0012,
            unit((0.3, -0.95, 0)), K, taper=0.2)                                                      # Nasolabialfalte
    for dz in (0.006, -0.001, -0.008):
        M.linie([(0.057, -0.282, 1.650 + dz * 0.4), (0.070, -0.268, 1.650 + dz)], 0.0022, -0.0007, unit((0.7, -0.7, 0)), K, taper=0.35)
    M.linie([(0.026, -0.30, 1.635), (0.040, -0.295, 1.631), (0.054, -0.285, 1.636)], 0.0030, -0.0008, unit((0.2, -0.95, -0.1)), K, taper=0.3)
    for z in (1.6605, 1.6555):
        M.linie([(-0.010, -0.31, z), (0.010, -0.31, z)], 0.0020, -0.0006, unit((0, -1, 0.3)), K, mitte=True, taper=0.35)
    # Mundspalte (statt Ausstanzen): Rinne in der Kieferschnittebene, dazu Materialband
    zm = lambda y: 1.5885 + 0.1975 * (y + 0.335)
    M.linie([(-0.029, -0.321, zm(-0.321)), (-0.016, -0.330, zm(-0.330)), (0, -0.334, zm(-0.334)), (0.016, -0.330, zm(-0.330)), (0.029, -0.321, zm(-0.321))],
            0.0032, -0.0026, FRONT, K, mitte=True, taper=0.12, zone='spalte')
    # ---------------- Oberarm
    SJ, EL, WR = J['oberarm_l'], J['unterarm_l'], J['hand_l']
    a1 = unit(EL - SJ); lat1 = unit(np.array([1.0, 0, 0]) - (a1 @ [1, 0, 0]) * a1)
    at = lambda A, B, t: A + (B - A) * t
    OA = ('oberarm_l',); UA = ('unterarm_l',); HA = ('hand_l',)
    M.beule(at(SJ, EL, 0.56) + FRONT * 0.04, a1, 0.075, 0.024, 0.0026, FRONT, OA)                    # Bizeps
    M.beule(at(SJ, EL, 0.42) + BACK * 0.04, a1, 0.075, 0.028, 0.0022, BACK, OA)                      # Trizeps
    M.linie([at(SJ, EL, 0.45) + lat1 * 0.04, at(SJ, EL, 0.85) + lat1 * 0.035], 0.008, -0.0012, lat1, OA, taper=0.3)
    # ---------------- Unterarm, Hand
    a2 = unit(WR - EL)
    Z1, K1, M1 = J['finger_zeige1_l'], J['finger_klein1_l'], J['finger_mittel1_l']
    quer = unit(Z1 - K1); lang = unit(M1 - WR); dors = unit(np.cross(lang, quer))
    if dors[0] < 0: dors = -dors                                     # Handrücken schaut bei hängendem Arm nach außen
    rad = unit(quer - (quer @ a2) * a2); dors2 = unit(dors - (dors @ a2) * a2)
    M.beule(at(EL, WR, 0.24) + unit(rad + dors2) * 0.04, a2, 0.065, 0.022, 0.0030, unit(rad + dors2), UA)   # Oberarmspeichenmuskel
    M.beule(at(EL, WR, 0.30) - unit(dors2 - 0.3 * rad) * 0.04, a2, 0.065, 0.024, 0.0024, -unit(dors2 - 0.3 * rad), UA)  # Beuger
    for o in (-0.0065, 0.0, 0.0065):
        M.linie([at(EL, WR, 0.74) - dors2 * 0.03 + rad * o, at(EL, WR, 0.97) - dors2 * 0.025 + rad * o], 0.0038, 0.0009, -dors2, UA, taper=0.3)
    for k in ('zeige', 'mittel', 'ring', 'klein'):
        p1 = J['finger_%s1_l' % k]
        M.linie([WR + (p1 - WR) * 0.20 + dors * 0.02, WR + (p1 - WR) * 0.88 + dors * 0.012], 0.0035, 0.0009, dors, HA, taper=0.3)  # Strecksehnen
        M.beule(p1 + dors * 0.01, quer, 0.0085, 0.0075, 0.0014, dors, HA)                            # Fingerknöchel
    # ---------------- Oberschenkel
    HP, KN, AN = J['oberschenkel_l'], J['unterschenkel_l'], J['fuss_l']
    a3 = unit(KN - HP); OS = ('oberschenkel_l',); US = ('unterschenkel_l',)
    M.beule(at(HP, KN, 0.55) + unit((0.7, -0.7, 0)) * 0.06, a3, 0.12, 0.036, 0.0028, unit((0.7, -0.7, 0)), OS)      # äußerer Schenkelmuskel
    M.beule(at(HP, KN, 0.82) + unit((-0.6, -0.8, 0)) * 0.05, a3, 0.046, 0.030, 0.0032, unit((-0.6, -0.8, 0)), OS)   # innerer (Tropfen)
    M.beule(at(HP, KN, 0.45) + FRONT * 0.06, a3, 0.12, 0.024, 0.0020, FRONT, OS)                                    # gerader Schenkelmuskel
    M.linie([at(HP, KN, 0.12) + unit((0.4, -0.9, 0)) * 0.07, at(HP, KN, 0.40) + unit((-0.3, -0.95, 0)) * 0.06,
             at(HP, KN, 0.65) + unit((-0.85, -0.5, 0)) * 0.06, at(HP, KN, 0.90) + unit((-0.9, 0.3, 0)) * 0.05], 0.010, -0.0014,
            unit((-0.5, -0.85, 0)), OS, taper=0.2)                                                                 # Schneidermuskel-Rinne
    M.linie([at(HP, KN, 0.32) + unit((1, 0.2, 0)) * 0.07, at(HP, KN, 0.86) + unit((1, 0.2, 0)) * 0.05], 0.010, -0.0014, unit((1, 0.2, 0)), OS, taper=0.25)
    M.beule(at(HP, KN, 0.50) + unit((0.45, 0.9, 0)) * 0.06, a3, 0.11, 0.028, 0.0020, unit((0.45, 0.9, 0)), OS)       # Beuger hinten
    M.beule(at(HP, KN, 0.50) + unit((-0.45, 0.9, 0)) * 0.06, a3, 0.11, 0.028, 0.0020, unit((-0.45, 0.9, 0)), OS)
    M.linie([at(HP, KN, 0.55) + BACK * 0.06, at(HP, KN, 0.92) + BACK * 0.05], 0.008, -0.0014, BACK, OS, taper=0.3)
    M.beule(at(HP, KN, 0.22) + unit((-1, -0.1, 0)) * 0.06, a3, 0.08, 0.034, 0.0013, unit((-1, -0.1, 0)), OS)          # Adduktoren (breit, flach)
    # ---------------- Unterschenkel
    a4 = unit(AN - KN)
    M.linie([at(KN, AN, 0.12) + unit((-0.3, -0.95, 0)) * 0.05, at(KN, AN, 0.85) + unit((-0.3, -0.95, 0)) * 0.035], 0.0070, 0.0012,
            unit((-0.3, -0.95, 0)), US, taper=0.25)                                                                # Schienbeinkante
    M.beule(at(KN, AN, 0.32) + unit((0.4, -0.9, 0)) * 0.05, a4, 0.09, 0.018, 0.0018, unit((0.4, -0.9, 0)), US)
    M.linie([at(KN, AN, 0.70) + BACK * 0.04, at(KN, AN, 0.97) + BACK * 0.035], 0.008, 0.0015, BACK, US, taper=0.25)  # Achillessehne
    for sx in (1, -1):
        dd = unit((0.6 * sx, 0.8, 0))
        M.linie([at(KN, AN, 0.74) + dd * 0.04, at(KN, AN, 0.96) + dd * 0.03], 0.007, -0.0011, dd, US, taper=0.3)
    M.linie([at(KN, AN, 0.22) + BACK * 0.06, at(KN, AN, 0.50) + BACK * 0.05], 0.006, -0.0010, BACK, US, taper=0.3)
    # ---------------- Narben (leicht erhaben, eigene Hautzone)
    for (pts, d, teile, w) in NARBEN:
        M.linie(pts, w, 0.0006, d, teile, mitte=True, taper=0.25, zone='narbe')
    # Rumpf und Glieder kräftiger (grobe Dreiecke, Licht von oben): außer Gesicht, Hals, Hand und Narben
    for f in M.L:
        if f.get('zone') or f['teile'][0] in ('kopf', 'hand_l'): continue
        f['amp'] *= 1.45
    return M.alle()


# Narben: (Punkte, Blickrichtung, Teile, halbe Breite) -- nicht gespiegelt
NARBEN = [
    ([(-0.062, -0.27, 1.642), (-0.051, -0.29, 1.617), (-0.041, -0.30, 1.596)], unit((-0.5, -0.86, 0)), ('kopf',), 0.0026),
    ([(0.108, -0.18, 1.352), (0.052, -0.19, 1.272), (-0.020, -0.18, 1.192)], FRONT, ('rumpf',), 0.0035),
    ([(-0.238, -0.10, 1.392), (-0.262, -0.10, 1.335)], unit((-0.6, -0.8, 0)), ('oberarm_r', 'rumpf'), 0.0030),
    ([(-0.058, 0.05, 1.402), (-0.128, 0.04, 1.332), (-0.168, 0.00, 1.282)], BACK, ('rumpf',), 0.0035),
    ([(0.240, -0.10, 0.700), (0.248, -0.11, 0.650)], unit((0.8, -0.6, 0)), ('oberschenkel_l',), 0.0028),
]


def anwenden(H, F):
    """Relief h je Punkt (Meter, entlang der Normalen) und Zonenfelder (Narbe, Mundspalte)"""
    V, N = H.V, H.N
    h = np.zeros(len(V)); zonen = {'narbe': [], 'spalte': []}
    G = H.G
    for f in merkmale(G):
        m = H.maske(f['teile'])
        if f['typ'] == 'beule':
            pr = H.projiziere(f['c'], f['d'], m)
            if pr is None: continue
            c, n = pr; t = unit(f['t'] - (f['t'] @ n) * n); b = np.cross(n, t)
            Rr = max(f['ra'], f['rb'])
            idx = np.array(H.tree.query_ball_point(c, Rr * 1.02), dtype=np.int64)
            if len(idx) == 0: continue
            idx = idx[m[idx]]
            r = V[idx] - c
            q = (r @ t / f['ra']) ** 2 + (r @ b / f['rb']) ** 2 + (r @ n / Rr) ** 2
            w = np.clip(1 - q, 0, 1) ** 2 * np.clip((N[idx] @ n) / 0.4, 0, 1)
            h[idx] += f['amp'] * w
        else:
            S = dicht(f['pts'], min(0.003, f['w'] * 0.5))
            pr = [H.projiziere(p, f['d'], m) for p in S]
            pr = [x for x in pr if x is not None]
            if len(pr) < 2: continue
            P = np.array([x[0] for x in pr]); Nn = np.array([x[1] for x in pr])
            for _ in range(6 if f.get('zone') else 2):                # Ausreißer der Projektion glätten
                if len(P) >= 5: P2 = P.copy(); P2[1:-1] = (P[:-2] + 2 * P[1:-1] + P[2:]) / 4; P = P2
            sl = np.r_[0, np.cumsum(np.linalg.norm(np.diff(P, axis=0), axis=1))]; s = sl / max(sl[-1], 1e-9)
            cand = set()
            for p in P: cand.update(H.tree.query_ball_point(p, f['w']))
            idx = np.array(sorted(cand), dtype=np.int64)
            if len(idx) == 0: continue
            idx = idx[m[idx]]
            dd, j = cKDTree(P).query(V[idx])
            tp = f['taper']
            tap = smooth01(s[j] / tp) * smooth01((1 - s[j]) / tp) if tp > 0 else 1.0
            prof = np.clip(1 - (dd / f['w']) ** 2, 0, 1) ** 2
            w = prof * tap * np.clip(np.einsum('ij,ij->i', N[idx], Nn[j]) / 0.4, 0, 1)
            h[idx] += f['amp'] * w
            if f.get('zone'):
                zonen[f['zone']].append((P.copy(), f['w']))
    return np.clip(h, -0.0080, 0.0080), zonen


# ------------------------------------------------------------------ Hautzonen
def _hash(i):
    x = np.sin(i[..., 0] * 127.1 + i[..., 1] * 311.7 + i[..., 2] * 74.7) * 43758.5453
    return x - np.floor(x)


def rauschen(P, s):
    X = P / s; i0 = np.floor(X); f = X - i0; u = f * f * (3 - 2 * f)
    out = 0
    for dx in (0, 1):
        for dy in (0, 1):
            for dz in (0, 1):
                w = (u[:, 0] if dx else 1 - u[:, 0]) * (u[:, 1] if dy else 1 - u[:, 1]) * (u[:, 2] if dz else 1 - u[:, 2])
                out = out + w * _hash(i0 + np.array([dx, dy, dz]))
    return out


STUFEN_T = 4       # Helligkeit (hell/Bauch ... dunkel/Rücken, Flecken)
STUFEN_R = 2       # Rötung (Handflächen, Lippen, Ohrränder, Knöchel)
HELL = np.array([0.335, 0.330, 0.245]); GRUND = np.array([0.275, 0.280, 0.200]); DUNKEL = np.array([0.205, 0.200, 0.145])
ROT = np.array([1.16, 0.80, 0.74])
LIPPE = (0.285, 0.200, 0.165); SPALTE = (0.090, 0.040, 0.036)
NARBE = (0.420, 0.355, 0.305); NARBE_RAND = (0.320, 0.255, 0.205)


def ton(ti, ri):
    t = ti / (STUFEN_T - 1)
    c = HELL + (GRUND - HELL) * np.clip(t * 2, 0, 1) if t < 0.5 else GRUND + (DUNKEL - GRUND) * np.clip(t * 2 - 1, 0, 1)
    r = ri / (STUFEN_R - 1)
    return tuple(float(x) for x in np.clip(c * (1 + (ROT - 1) * r * 0.85), 0, 1))


def basis_farbe():
    """hellste Farbe je Kanal (sRGB) aller Hauttöne: Materialfarbe; Punktfarbe = Ton / Basis (linear) <= 1"""
    alle = [HELL, GRUND, DUNKEL, HELL * ROT, np.array(LIPPE), np.array(NARBE), np.array(NARBE_RAND)]
    return np.max(np.array(alle), 0)


def palette():
    P = {}
    for ti in range(STUFEN_T):
        for ri in range(STUFEN_R): P['haut_t%d_r%d' % (ti, ri)] = (ton(ti, ri), 0.62 - 0.04 * ri)
    P['lippe'] = (LIPPE, 0.5); P['mund_spalte'] = (SPALTE, 0.6)
    P['haut_narbe'] = (NARBE, 0.45); P['haut_narbe_rand'] = (NARBE_RAND, 0.55)
    return P


def dorsal_von(P, Nn):
    sx = np.sign(P[:, 0]) + (P[:, 0] == 0)
    return np.clip(0.45 + 0.35 * Nn[:, 1] + 0.40 * Nn[:, 2] + 0.25 * Nn[:, 0] * sx, 0, 1)


def flecken(V, N, anzahl=40, seed=7):
    """Fleckenmitten (feste Zufallsfolge) über die ganze Haut: mehr auf Rücken, Schultern, Schädel, Außenseiten"""
    rng = np.random.default_rng(seed)
    wgt = (0.25 + dorsal_von(V, N)) ** 2 * np.where(V[:, 2] > 1.55, 0.25, 1.0) * np.where((np.abs(V[:, 0]) > 0.5) | (V[:, 2] < 0.13) | (V[:, 2] > 1.50), 0, 1.0); wgt /= wgt.sum()
    zi = rng.choice(len(V), anzahl, replace=False, p=wgt)
    zc = V[zi]; zr = rng.uniform(0.022, 0.048, len(zi)) * np.where(zc[:, 2] > 1.55, 0.45, 1.0)
    return zc, zr


class Zonen:
    """Hautzonen als stetige Felder des Ortes: die Haut wird entlang ihrer Stufengrenzen geschnitten (glatte Ränder statt
    Dreieckszacken), danach bekommt jedes Dreieck die Zone seines Schwerpunkts."""
    def __init__(self, Vref, Nref, G, FL, linien, ohr_fn):
        self.tree = cKDTree(Vref); self.Nref = Nref; self.ohr_fn = ohr_fn; self.hand_rot = None
        # großräumige Normalen (4 cm gemittelt) für hell/dunkel: Muskelrelief soll keine Zonenringe erzeugen
        tr0 = cKDTree(Vref); Ns = np.zeros_like(Nref)
        for i0 in range(0, len(Vref), 4000):
            nb = tr0.query_ball_point(Vref[i0:i0 + 4000], 0.04)
            Ns[i0:i0 + 4000] = np.array([Nref[b].sum(0) for b in nb])
        self.Vref = Vref; self.Nglatt = Ns / (np.linalg.norm(Ns, axis=1, keepdims=True) + 1e-20); self.tree0 = tr0
        self.J = {k: np.array(v, float) for k, v in G.items()}
        self.FL = FL; self.fltree = cKDTree(FL[0])
        self.lin = {}
        for k, v in linien.items():
            L = []
            for (P, w) in v:
                k_ = min(4, len(P) - 1)
                T = np.roll(P, -k_, 0) - np.roll(P, k_, 0); T[:k_] = P[min(2 * k_, len(P) - 1)] - P[0]; T[-k_:] = P[-1] - P[max(len(P) - 1 - 2 * k_, 0)]
                T /= np.linalg.norm(T, axis=1, keepdims=True) + 1e-20
                Nn = self.normalen(P); B = np.cross(T, Nn); B /= np.linalg.norm(B, axis=1, keepdims=True) + 1e-20
                L.append((cKDTree(P), P, B, w))
            self.lin[k] = L
        self.hand_dors = {}
        for s_, kk in ((1, '_l'), (-1, '_r')):
            J = self.J; Z1, K1, M1, WR = J['finger_zeige1' + kk], J['finger_klein1' + kk], J['finger_mittel1' + kk], J['hand' + kk]
            d = np.cross(M1 - WR, Z1 - K1); d /= np.linalg.norm(d)
            self.hand_dors[s_] = d if d[0] * s_ > 0 else -d

    def normalen(self, P):
        return self.Nref[self.tree.query(P)[1]]

    def netz_setzen(self, Vn, Nn):
        """Normalen für Felder aus dem aktuellen Schnittnetz (exakte Punkte, Schnittpunkte mit gemittelter Normale):
        sonst springt das Feld an Voronoi-Grenzen und Schnitt und Zuordnung passen nicht zusammen"""
        self.tree = cKDTree(Vn); self.Nref = Nn

    def tr(self, P):
        """(t, r): Dunkelheit 0..1 und Rötung 0..1"""
        Nc = self.normalen(P); J = self.J; n = len(P)
        sx = np.sign(P[:, 0]) + (P[:, 0] == 0)
        dorsal = dorsal_von(P, self.Nglatt[self.tree0.query(P)[1]])
        fbm = rauschen(P, 0.11)
        zc, zr = self.FL
        d, j = self.fltree.query(P, k=4, distance_upper_bound=0.06)
        fl = np.zeros(n)
        for k in range(4):
            ok = np.isfinite(d[:, k]); jj = np.minimum(j[:, k], len(zc) - 1)
            fl[ok] = np.maximum(fl[ok], smooth01(1.15 - d[ok, k] / (zr[jj[ok]] * (0.78 + 0.45 * rauschen(P[ok] + jj[ok, None] * 0.37, 0.02)))))
        t = 0.18 + 0.48 * dorsal + 0.16 * (fbm - 0.5) + 0.55 * fl
        r = np.zeros(n)
        # Hände, Füße und Kopf mit weichem Übergang (harte Schwellen gaben über die Dreiecke gezackte Farbkanten)
        wh = smooth01((np.abs(P[:, 0]) - 0.485) / 0.03) * smooth01((P[:, 2] - 0.12) / 0.02)
        wf = smooth01((0.14 - P[:, 2]) / 0.025); whf = np.maximum(wh, wf)
        hand = wh > 0.5; fuss = wf > 0.5
        t = t + (0.58 + 0.25 * (fbm - 0.5) - t) * whf
        wk = smooth01((P[:, 2] - 1.515) / 0.040)                      # Gesicht ruhig: nur Scheitel dunkler, Kehle heller
        tk = (0.36 + 0.22 * smooth01((P[:, 2] - 1.69) / 0.06) + 0.12 * (fbm - 0.5) - 0.10 * smooth01((1.575 - P[:, 2]) / 0.03))
        t = t + (tk - t) * wk
        for s_, kk in ((1, '_l'), (-1, '_r')):
            hs = (wh > 0) & (sx == s_)
            if self.hand_rot is not None: pr_ = self.hand_rot(P[hs], Nc[hs])                         # z. B. Schwertfaust
            else: pr_ = np.clip((-(Nc[hs] @ self.hand_dors[s_]) - 0.1) / 0.5, 0, 1)                   # Handflächen
            ua = J['hand' + kk] - J['unterarm' + kk]; ua = ua / np.linalg.norm(ua)                # nur jenseits des Handgelenks
            pr_ = pr_ * smooth01(((P[hs] - J['hand' + kk]) @ ua + 0.002) / 0.020)
            r[hs] = np.maximum(r[hs], pr_ * wh[hs])
            for kn in ('unterarm', 'unterschenkel'):                                                  # Ellbogen, Knie
                dd = np.linalg.norm(P - J[kn + kk], axis=1); r = np.maximum(r, smooth01(1.25 - dd / 0.045))
        so = wf * smooth01((-Nc[:, 2] - 0.2) / 0.2); r = np.maximum(r, so); t = t + 0.25 * so          # Fußsohlen
        ohr = self.ohr_fn(P); r = np.maximum(r, ohr * smooth01((np.abs(P[:, 0]) - 0.094) / 0.008))   # Ohrränder
        nase = np.linalg.norm((P - np.array([0, -0.336, 1.621])) * np.array([1, 1.4, 1.4]), axis=1)
        return np.clip(t, 0, 1), np.clip(r, 0, 1)

    def farbe(self, P):
        """weich verlaufende Hautfarbe (sRGB) je Punkt: Ton, Flecken, Rötung, Lippen, Narbensaum"""
        t, r = self.tr(P)
        tt = t[:, None]
        c = np.where(tt < 0.5, HELL + (GRUND - HELL) * (tt / 0.5), GRUND + (DUNKEL - GRUND) * ((tt - 0.5) / 0.5))
        c = c * (1 + (ROT - 1) * r[:, None])
        lw = smooth01(-self.lippe(P) / 0.45)
        c = c + (np.array(LIPPE) - c) * lw[:, None]
        sn = self.abstand(P, 'narbe')                     # Abstand zur Narbenlinie in Narbenbreiten
        wr = smooth01((1.9 - sn) / 0.9); wc = smooth01((0.85 - sn) / 0.5)
        c = c + (np.array(NARBE_RAND) - c) * wr[:, None]
        c = c + (np.array(NARBE) - c) * wc[:, None]
        return c

    def lippe(self, P):
        q = np.full(len(P), 9.0)
        for (c, rr) in (((0, -0.328, 1.5935), (0.031, 0.0085, 0.0060)), ((0, -0.332, 1.5810), (0.031, 0.0100, 0.0085))):
            q = np.minimum(q, np.sum(((P - np.array(c)) / (np.array(rr) * 1.08)) ** 2, axis=1))
        return q - 1

    def abstand(self, P, zone):
        d = np.full(len(P), 9.0)
        for (tr_, _, _, w) in self.lin.get(zone, []): d = np.minimum(d, tr_.query(P)[0] / w)
        return d

    def seitlich(self, P, zone, off, sg):
        """vorzeichenbehafteter Querabstand zur Linie (linear über ein Dreieck, anders als der Betrag): sg*s - off*w;
        weiter als 3 w von der Linie +1 (die Grenze dort erzeugt nur einen harmlosen Zusatzschnitt)"""
        out = np.ones(len(P))
        for (tr_, Q, B, w) in self.lin.get(zone, []):
            d, j = tr_.query(P)
            s = np.einsum('ij,ij->i', P - Q[j], B[j])
            v = np.where(d < np.where(P[:, 2] > 1.53, 0.010, 0.020), sg * s - off * w, 1.0)
            out = np.minimum(out, v)
        return out

    def schnitte(self):
        """(Feld, Schlüssel, Teile) der Stufengrenzen. Hell/dunkel und Rötung nur an Teilen mit großen Dreiecken
        (Rumpf, Glieder); Kopf, Hände und Füße haben 2-4 mm kleine Dreiecke, dort reicht die Zone je Dreieck."""
        grob = lambda n: n in ('kopf', 'kiefer', 'hals', 'rumpf', 'becken') or n.startswith(('oberarm', 'unterarm', 'oberschenkel', 'unterschenkel'))
        mund = lambda n: n in ('kopf', 'kiefer')
        alle = lambda n: True
        out = []
        for k in range(STUFEN_T - 1):
            tau = (k + 0.5) / (STUFEN_T - 1); out.append((lambda P, tau=tau: self.tr(P)[0] - tau, ('ZT', k), grob))
        for k in range(STUFEN_R - 1):
            tau = (k + 0.5) / (STUFEN_R - 1); out.append((lambda P, tau=tau: self.tr(P)[1] - tau, ('ZR', k), grob))
        out.append((self.lippe, ('ZL',), mund))
        for sg in (1, -1):                       # Mundspalte: nur Rille, kein dunkles Band (Band franste aus)
            for off in (0.55, 1.05):
                out.append((lambda P, sg=sg, off=off: self.seitlich(P, 'narbe', off, sg), ('ZN', sg, off), alle))
        return out

    def material_netz(self, Vg, Ft):
        """Zone je Dreieck aus dem Mittel der Feldwerte an seinen Ecken (passt genau zu den linearen Schnitten)"""
        ids = np.unique(Ft); P = Vg[ids]; loc = -np.ones(len(Vg), np.int64); loc[ids] = np.arange(len(ids))
        Fl = loc[Ft]; mw = lambda a: a[Fl].mean(1)
        t, r = self.tr(P); t = mw(t); r = mw(r)
        ti = np.clip(np.round(t * (STUFEN_T - 1)), 0, STUFEN_T - 1).astype(int)
        ri = np.clip(np.round(r * (STUFEN_R - 1)), 0, STUFEN_R - 1).astype(int)
        mat = np.array(['haut_t%d_r%d' % (a, b) for a, b in zip(ti, ri)], dtype=object)
        mat[mw(self.lippe(P)) < 0] = 'lippe'
        band = lambda z, off: (mw(self.seitlich(P, z, off, 1)) < 0) & (mw(self.seitlich(P, z, off, -1)) < 0) & (mw(self.abstand(P, z)) < 1.1)
        mat[band('narbe', 1.05)] = 'haut_narbe_rand'
        mat[band('narbe', 0.55)] = 'haut_narbe'
        return mat

    def material(self, Pc):
        t, r = self.tr(Pc)
        ti = np.clip(np.round(t * (STUFEN_T - 1)), 0, STUFEN_T - 1).astype(int)
        ri = np.clip(np.round(r * (STUFEN_R - 1)), 0, STUFEN_R - 1).astype(int)
        mat = np.array(['haut_t%d_r%d' % (a, b) for a, b in zip(ti, ri)], dtype=object)
        mat[self.lippe(Pc) < 0] = 'lippe'
        mat[self.band(Pc, 'spalte', 0.60)] = 'mund_spalte'
        mat[self.band(Pc, 'narbe', 1.05)] = 'haut_narbe_rand'
        mat[self.band(Pc, 'narbe', 0.55)] = 'haut_narbe'
        return mat

    def band(self, P, zone, off):
        """innerhalb |s| < off*w (gleiche Größe wie die Schnitte) und nicht hinter den Linienenden"""
        m = np.zeros(len(P), bool)
        for (tr_, Q, B, w) in self.lin.get(zone, []):
            d, j = tr_.query(P)
            s = np.einsum('ij,ij->i', P - Q[j], B[j])
            T0 = Q[1] - Q[0]; T1 = Q[-1] - Q[-2]
            hinter = ((j == 0) & ((P - Q[0]) @ T0 < 0)) | ((j == len(Q) - 1) & ((P - Q[-1]) @ T1 > 0))
            m |= (np.abs(s) < off * w) & (d < 3 * w) & ~hinter
        return m
