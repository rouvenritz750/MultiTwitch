import os as _os_w
WERKZEUG = _os_w.path.dirname(_os_w.path.abspath(__file__))
DATEN = _os_w.path.join(WERKZEUG, 'daten')
# Ork-Späher: Kopf und Hals als hochaufgelöster Loft aus einem eigenen Abstandsfeld (Agent KÖRPER).
# Eigener Entwurf: Hirnschädel als schräges Ei (flache, fliehende Stirn), schwerer Brauenwulst, vorgeschobener
# Oberkiefer, breite flache Nase, kräftiger Unterkiefer mit breitem Kinn, Jochbeine, tiefe Augenhöhlen mit Lidschalen,
# sehniger Hals schräg nach vorn. Ohren und Hauer sind eigene Bausteine in gen.py (nicht sternförmig).
# Koordinaten: Meter, Z oben, Blick −Y, links = +X (wie gelenke.json).
import numpy as np, json

G = json.load(open(_os_w.path.join(WERKZEUG, '..', 'gelenke.json')))
EYE = np.array(G['auge_l'])            # (0.037, -0.290, 1.649)
RA = 0.0115                            # Augapfel
RE = RA + 0.0013                       # Lidschale
KIEFER = np.array(G['kiefer'])
MUND_Z = 1.5885                        # Mundspalte vorn (Lippenfuge)


def rotm(ax, ay, az):
    ax, ay, az = np.radians([ax, ay, az])
    Rx = np.array([[1, 0, 0], [0, np.cos(ax), -np.sin(ax)], [0, np.sin(ax), np.cos(ax)]])
    Ry = np.array([[np.cos(ay), 0, np.sin(ay)], [0, 1, 0], [-np.sin(ay), 0, np.cos(ay)]])
    Rz = np.array([[np.cos(az), -np.sin(az), 0], [np.sin(az), np.cos(az), 0], [0, 0, 1]])
    return Rz @ Ry @ Rx


def ell(P, c, r, rot=(0, 0, 0), sym=False):
    Q = P.copy()
    if sym: Q[..., 0] = np.abs(Q[..., 0])
    Q = (Q - np.array(c)) @ rotm(*rot)
    k = np.linalg.norm(Q / np.array(r), axis=-1)
    return (k - 1) * min(r)


def kette(P, pts, sym=False):
    # Kapselkette [(x,y,z,r)], Radius linear entlang der Glieder
    Q = P.copy()
    if sym: Q[..., 0] = np.abs(Q[..., 0])
    d = np.full(P.shape[:-1], 1e3)
    for (a, b) in zip(pts[:-1], pts[1:]):
        A = np.array(a[:3]); B = np.array(b[:3]); AB = B - A
        t = np.clip(((Q - A) @ AB) / (AB @ AB), 0, 1)
        C = A + t[..., None] * AB
        rr = a[3] + (b[3] - a[3]) * t
        d = np.minimum(d, np.linalg.norm(Q - C, axis=-1) - rr)
    return d


def smin(a, b, k):
    h = np.clip(0.5 + 0.5 * (b - a) / k, 0, 1)
    return b * (1 - h) + a * h - k * h * (1 - h)


def smax(a, b, k):
    return -smin(-a, -b, k)


# ------------------------------------------------------------------ Formen
def rbox(P, c, b, r, rot=(0, 0, 0), sym=False):
    # abgerundeter Quader: Halbmaße b (ohne Rundung), Rundung r
    Q = P.copy()
    if sym: Q[..., 0] = np.abs(Q[..., 0])
    Q = (Q - np.array(c)) @ rotm(*rot)
    q = np.abs(Q) - np.array(b)
    return np.linalg.norm(np.maximum(q, 0), axis=-1) + np.minimum(q.max(-1), 0) - r


EX, EY, EZ = EYE
BRAUE = [(-0.066, -0.272, 1.672, 0.0110), (-0.040, -0.298, 1.678, 0.0130), (-0.013, -0.305, 1.673, 0.0120),
         (0.013, -0.305, 1.673, 0.0120), (0.040, -0.298, 1.678, 0.0130), (0.066, -0.272, 1.672, 0.0110)]
NASE = [(0, -0.296, 1.662, 0.0105), (0, -0.306, 1.646, 0.0125), (0, -0.316, 1.632, 0.0140)]
KIEFERAST = [(0.058, -0.196, 1.610, 0.0140), (0.064, -0.206, 1.574, 0.0160), (0.062, -0.220, 1.550, 0.0160)]
HALS = [(0, -0.055, 1.430, 0.068), (0, -0.098, 1.500, 0.064), (0, -0.150, 1.580, 0.058)]


def schaedel(P):
    # Hirnschädel: flaches, schräges Ei (Längsachse 15° nach vorn unten) + Hinterhaupt + Schläfenmuskel
    d = ell(P, (0, -0.166, 1.712), (0.080, 0.118, 0.081), (22, 0, 0))
    d = smin(d, ell(P, (0, -0.090, 1.668), (0.058, 0.044, 0.052)), 0.03)
    d = smin(d, ell(P, (0.058, -0.205, 1.664), (0.020, 0.052, 0.036), (0, 0, 8), sym=True), 0.025)
    return d


def gesicht(P):
    d = rbox(P, (0, -0.250, 1.636), (0.040, 0.026, 0.024), 0.026)                         # Mittelgesicht
    d = smin(d, rbox(P, (0, -0.276, 1.588), (0.022, 0.026, 0.012), 0.028, (-8, 0, 0)), 0.022)  # Schnauze (Ober-/Unterkiefer vorn)
    d = smin(d, rbox(P, (0, -0.254, 1.560), (0.034, 0.044, 0.004), 0.026, (-6, 0, 0)), 0.026)
    d = smin(d, ell(P, (0, -0.215, 1.548), (0.044, 0.040, 0.022)), 0.03)                   # Mundboden bis zum Hals  # Unterkiefer, breit
    d = smin(d, kette(P, KIEFERAST, sym=True), 0.022)                                      # Kieferast bis zum Gelenk
    d = smin(d, kette(P, BRAUE), 0.014)                                                    # Brauenwulst
    d = smin(d, ell(P, (0.054, -0.268, 1.630), (0.022, 0.024, 0.014), (0, 0, 28), sym=True), 0.014)   # Jochbein
    d = smin(d, kette(P, [(0.062, -0.250, 1.632, 0.0085), (0.072, -0.206, 1.627, 0.0075)], sym=True), 0.012)  # Jochbogen
    d = smin(d, kette(P, NASE), 0.014)                                                     # Nasenrücken (flach, breit)
    d = smin(d, ell(P, (0, -0.331, 1.620), (0.0225, 0.0100, 0.0110)), 0.008)              # Nasenspitze (breit, flach)
    d = smin(d, ell(P, (0.0265, -0.317, 1.616), (0.0150, 0.0135, 0.0110), (0, 0, -22), sym=True), 0.009)  # Nasenflügel (weit)
    d = smin(d, ell(P, (0, -0.328, 1.598), (0.034, 0.0110, 0.0095), (12, 0, 0)), 0.010)   # Oberlippe
    d = smin(d, ell(P, (0, -0.336, 1.581), (0.034, 0.0125, 0.0100), (-10, 0, 0)), 0.010)  # Unterlippe (vorstehend)
    d = smin(d, ell(P, (0, -0.318, 1.553), (0.030, 0.016, 0.019)), 0.014)                 # breites Kinn
    d = smin(d, ell(P, (0.050, -0.222, 1.585), (0.017, 0.032, 0.028), (0, 0, 10), sym=True), 0.024)   # Kaumuskel
    return d


def augenhoehle(P):
    Q = P.copy(); Q[..., 0] = np.abs(Q[..., 0])
    de = np.linalg.norm(Q - EYE, axis=-1)
    return de


def kopf_sdf(P):
    d = schaedel(P)
    d = smin(d, gesicht(P), 0.026)
    d = smin(d, kette(P, HALS), 0.034)
    # Augenhöhle: Mulde unter dem Brauenwulst, dann die Lidschale über dem Augapfel
    de = augenhoehle(P)
    # tief liegende Augen: Mulde nach oben unter den Brauenwulst verschoben, unten flach in die Wange
    Q = P.copy(); Q[..., 0] = np.abs(Q[..., 0])
    d = smax(d, -ell(Q, EYE + np.array([0.001, -0.004, 0.0035]), (0.0185, 0.0120, 0.0135), (0, 0, 12)), 0.007)
    d = smin(d, de - RE, 0.006)
    return d


# ------------------------------------------------------------------ Loft (Strahlabtastung je Höhe)
def mitte(z):
    # Mittellinie der Querschnitte (Halsachse unten, Schädelmitte oben)
    return float(np.interp(z, [1.40, 1.46, 1.52, 1.56, 1.60, 1.64, 1.70, 1.76, 1.80],
                           [-0.040, -0.072, -0.110, -0.150, -0.190, -0.200, -0.185, -0.175, -0.170]))


def theta(n, a=0.80):
    v = np.linspace(-np.pi, np.pi, n, endpoint=False)
    return -np.pi / 2 + (v - a * np.sin(v))    # dichter nach vorn (Gesicht)


MITTE = {}
_CY = None
def mitten(z0=1.43, z1=1.83):
    """Querschnittsmitte je Höhe = Flächenschwerpunkt des Schnitts (y), über z geglättet, auf 1-mm-Raster: der
    Strahlursprung liegt so immer im Schnitt (sonst falten sich die kleinen Schnitte am Scheitel)"""
    global _CY
    xs = np.arange(0.0, 0.16, 0.002); ys = np.arange(-0.40, 0.06, 0.002)
    X, Y = np.meshgrid(xs, ys, indexing='ij')
    zs = np.arange(z0, z1, 0.001); cy = []
    for z in zs:
        Pq = np.stack([X, Y, np.full_like(X, z)], -1); ins = kopf_sdf(Pq) < 0
        cy.append(Y[ins].mean() if ins.any() else mitte(z))
    cy = np.array(cy); out = cy.copy()
    for i, z in enumerate(zs):
        wg = np.exp(-0.5 * ((zs - z) / 0.006) ** 2); wg /= wg.sum(); out[i] = wg @ cy
    _CY = (zs, out)


def mitte_y(z):
    if _CY is None: return mitte(z)
    return float(np.interp(z, _CY[0], _CY[1]))


def section(z, TH):
    cy = mitte_y(z)
    T = np.arange(0.004, 0.20, 0.0003)
    dx, dy = np.cos(TH), np.sin(TH)
    Pts = np.stack([dx[None, :] * T[:, None], cy + dy[None, :] * T[:, None], np.full((len(T), len(TH)), z)], -1)
    Fv = kopf_sdf(Pts)
    inside = Fv < 0
    has = inside.any(0)
    idx = len(T) - 1 - np.argmax(inside[::-1], axis=0)
    i1 = np.minimum(idx + 1, len(T) - 1)
    f0 = Fv[idx, np.arange(len(TH))]; f1 = Fv[i1, np.arange(len(TH))]
    tt = T[idx] + (T[i1] - T[idx]) * np.clip(f0 / np.where(f0 - f1 == 0, -1e-9, f0 - f1), 0, 1)
    tt = np.where(has, tt, 0.004)
    return cy, tt


def zlist(z0=1.43, ztop=None):
    zs = list(np.arange(z0, 1.54, 0.004)) + list(np.arange(1.54, 1.70, 0.0015)) + list(np.arange(1.70, 1.80, 0.003))
    return sorted(set(round(z, 5) for z in zs))


def scheitel():
    # höchster Punkt des Feldes
    zs = np.arange(1.78, 1.83, 0.0002)
    for z in zs[::-1]:
        P = np.array([[0, mitte(z), z]])
        ys = np.linspace(-0.30, -0.05, 400)
        Q = np.stack([np.zeros_like(ys), ys, np.full_like(ys, z)], 1)
        if (kopf_sdf(Q) < 0).any(): return z
    return 1.80


def loft_text(name, n=240, z0=1.43):
    TH = theta(n)
    zt = scheitel()
    zs = [z for z in zlist(z0) if z < zt - 0.0025]
    mitten(z0, zt + 0.01)
    # Schnitte nachverdichten, wo der Radius zwischen zwei Nachbarschnitten springt (fast waagrechte Flächen: Kinn-
    # und Kieferunterseite, Hinterhaupt, Brauenwulst) -> sonst Treppenstufen, die später zu Falten werden
    S = {z: section(z, TH) for z in zs}
    for _ in range(6):
        Z = sorted(S); neu = []
        for za, zb in zip(Z[:-1], Z[1:]):
            if zb - za > 0.0005 and np.abs(S[zb][1] - S[za][1]).max() > 0.0025: neu.append(round((za + zb) / 2, 6))
        if not neu: break
        for z in neu: S[z] = section(z, TH)
    secs = [(z, S[z][0], S[z][1]) for z in sorted(S)]
    # leicht entlang z glätten (Abtastrauschen)
    R = np.array([s[2] for s in secs]); Z = np.array([s[0] for s in secs]); Rs = R.copy()
    for i, z in enumerate(Z):
        w = np.exp(-0.5 * ((Z - z) / 0.0009) ** 2); w /= w.sum(); Rs[i] = w @ R
    out = ['%s = loft([' % name]
    for (z, cy, _), r in zip(secs, Rs):
        x = r * np.cos(TH); y = cy + r * np.sin(TH)
        out.append('  (%.5f, [%s]),' % (z, ', '.join('(%.5f, %.5f)' % (a, b) for a, b in zip(x, y))))
    # Scheitel: kleine Kappen
    z1, cy1, r1 = secs[-1][0], secs[-1][1], Rs[-1]
    for h, k in [(0.0012, 0.75), (0.0020, 0.45), (0.0024, 0.15)]:
        x = r1 * k * np.cos(TH); y = cy1 + r1 * k * np.sin(TH)
        out.append('  (%.5f, [%s]),' % (z1 + h, ', '.join('(%.5f, %.5f)' % (a, b) for a, b in zip(x, y))))
    out.append('])')
    return '\n'.join(out)


if __name__ == '__main__':
    print('Scheitel', scheitel())
