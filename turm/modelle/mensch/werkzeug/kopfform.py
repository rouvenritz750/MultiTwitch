import os as _os_w
WERKZEUG = _os_w.path.dirname(_os_w.path.abspath(__file__))
DATEN = _os_w.path.join(WERKZEUG, 'daten')
# Kopfhaut als hochaufgelöster Loft aus eigener Formel:
#   r(θ,z) = Grundform (Fourier, Gesicht ausgespart) + Gesichtszonen (Füllung, Nasenrücken, Mund, Nasenflügel)
#          + Augenhöhle (Mulde) ⊕ Lidschale über dem Augapfel (weiches Maximum) + männliche Züge (Brauenwulst,
#          Kinn, Kiefer). Maße der Zonen aus der Vermessung der Referenz (Amplituden je Höhe).
import numpy as np, json, sys
sys.path.insert(0, WERKZEUG)
D = DATEN + '/'
MEAS = json.load(open(D + 'meas.json'))
ZA = np.array(json.load(open(D + 'zone_amp.json')))
P = json.load(open(D + 'kopf_params.json')) if __import__('os').path.exists(D + 'kopf_params.json') else {}
def p(k, v): return P.get(k, v)

def rsym(c, t):
    r = c[0] + 0 * t
    for k in range(1, len(c)):
        r = r + c[k] * (np.cos(k * t) if k % 2 == 0 else np.sin(k * t))
    return r
rows = []
for s in MEAS['neck']:
    if 1.499 < s['z'] < 1.545:
        rows.append((s['z'], s['cy'], [v * 1.025 for v in s['coef']] + [0.0] * (11 - len(s['coef']))))
for s in MEAS['head']:
    if s['z'] >= 1.565: rows.append((s['z'], s['cy'], list(s['coef'])))
rows.sort()
Z = np.array([r[0] for r in rows]); CY = np.array([r[1] for r in rows]); C = np.array([r[2] for r in rows])
def interp(z):
    i = int(np.clip(np.searchsorted(Z, z) - 1, 0, len(Z) - 2))
    t = (z - Z[i]) / (Z[i + 1] - Z[i])
    i0, i1, i2, i3 = max(i - 1, 0), i, i + 1, min(i + 2, len(Z) - 1)
    def cr(A):
        p0, p1, p2, p3 = A[i0], A[i1], A[i2], A[i3]
        return 0.5 * ((2 * p1) + (-p0 + p2) * t + (2 * p0 - 5 * p1 + 4 * p2 - p3) * t * t + (-p0 + 3 * p1 - 3 * p2 + p3) * t ** 3)
    return cr(CY), cr(C)
def g(u):
    u = np.clip(np.abs(u), 0, 1); return (1 - u * u) ** 2
def g4(u):
    u = np.clip(np.abs(u), 0, 1); return (1 - u ** 4) ** 2
def wn(z):
    return float(np.interp(z, [1.612, 1.620, 1.632, 1.645, 1.665, 1.69], [0.0075, 0.0095, 0.0100, 0.0082, 0.0068, 0.0065]))
def amp(z, j):
    return float(np.interp(z, ZA[:, 0], ZA[:, j], left=0, right=0))
def smax(a, b, k):
    h = np.clip(0.5 + 0.5 * (b - a) / k, 0, 1)
    return a * (1 - h) + b * h + k * h * (1 - h)
EYE = np.array([0.0335, -0.1365, 1.6695]); RE = 0.0124 + p('lid', 0.0012)

# ---- Gesichtsformen als Abstandsfelder (eigene Modellierung, Lage/Größe nach Vermessung)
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
def capsule_chain(P, pts):
    # pts: [(x,y,z,r)], Radius linear entlang der Kette
    d = np.full(P.shape[:-1], 1e3)
    for (a, b) in zip(pts[:-1], pts[1:]):
        A = np.array(a[:3]); B = np.array(b[:3]); AB = B - A
        t = np.clip(((P - A) @ AB) / (AB @ AB), 0, 1)
        Cp = A + t[..., None] * AB
        rr = a[3] + (b[3] - a[3]) * t
        d = np.minimum(d, np.linalg.norm(P - Cp, axis=-1) - rr)
    return d
def smin(a, b, k):
    h = np.clip(0.5 + 0.5 * (b - a) / k, 0, 1)
    return b * (1 - h) + a * h - k * h * (1 - h)
NASE = [(0, -0.1598, 1.690, 0.0050), (0, -0.1579, 1.675, 0.0049), (0, -0.1600, 1.662, 0.0052),
        (0, -0.1669, 1.648, 0.0056), (0, -0.1738, 1.636, 0.0062)]
FEAT = [
    # (Feld, Rundung k)
    (lambda P: capsule_chain(P, NASE), 0.009),
    (lambda P: ell(P, (0, -0.1733, 1.6305), (0.0082, 0.0080, 0.0074), (-15, 0, 0)), 0.005),     # Nasenspitze
    (lambda P: ell(P, (0.0118, -0.1595, 1.6248), (0.0060, 0.0078, 0.0058), (0, 0, -20), True), 0.009),  # Nasenflügel
    (lambda P: ell(P, (0, -0.1685, 1.6205), (0.0040, 0.0070, 0.0042), (-10, 0, 0)), 0.004),     # Steg
    (lambda P: ell(P, (0, -0.1592, 1.6130), (0.0070, 0.0068, 0.0078)), 0.006),                  # Philtrum-Mulde
    (lambda P: ell(P, (0.0046, -0.1604, 1.6128), (0.0026, 0.0046, 0.0074), (0, 0, -8), True), 0.0045),  # Philtrum-Säulen
    (lambda P: ell(P, (0, -0.1640, 1.6040), (0.0215, 0.0108, 0.0054), (18, 0, 0)), 0.007),                 # Oberlippe
    (lambda P: ell(P, (0, -0.1612, 1.5890), (0.0200, 0.0110, 0.0072), (-12, 0, 0)), 0.0085),                 # Unterlippe
    (lambda P: ell(P, (0, -0.1545, 1.5745), (0.0170, 0.0100, 0.0115)), 0.006),                  # Kinn (männlich +2 mm)
    (lambda P: ell(P, (0, -0.1240, 1.6020), (0.0330, 0.0370, 0.0270)), 0.010),                  # Mundpartie (Zahnbogen)
]
BASE = {}
def base_r(z, TH):
    # Grundform, entlang z mit Gauß (σ 3,5 mm) geglättet – nimmt das Rauschen der Einzelquerschnitte heraus
    key = (round(z, 6), len(TH))
    if key in BASE: return BASE[key]
    sig = p('bsig', 0.0035)
    zz = z + np.linspace(-2.5, 2.5, 11) * sig
    zz = np.clip(zz, Z[0], 1.795)
    wgt = np.exp(-0.5 * ((zz - z) / sig) ** 2); wgt /= wgt.sum()
    cy = 0; rb = 0
    for zi, wi in zip(zz, wgt):
        c_, cc = interp(zi); cy += wi * c_; rb = rb + wi * rsym(cc, TH)
    BASE[key] = (cy, rb)
    return cy, rb
def section(z, TH):
    cy, rb = base_r(z, TH)
    phi = (TH + np.pi / 2 + np.pi) % (2 * np.pi) - np.pi
    s = rb * phi
    r0 = rb + amp(z, 1) * p('fill', 0.6) * g(s / 0.045)
    # männlicher Brauenwulst und Jochbein als flache Erhebungen
    r0 = r0 + p('brow', 0.0024) * g(np.hypot(np.maximum(np.abs(s) - 0.030, 0) / 0.030, (z - 1.7030) / 0.0130))
    r0 = r0 + p('cheek', 0.0020) * g(np.hypot((np.abs(s) - 0.055) / 0.034, (z - 1.6450) / 0.022))
    jw = g((z - 1.582) / 0.030) * g((np.abs(phi) - np.radians(62)) / np.radians(40))
    r0 = r0 * (1 + p('jaw', 0.030) * jw)
    se = np.abs(s) - rb * np.arctan2(EYE[0], -(EYE[1] - cy))
    r0 = r0 - p('sock', 0.0040) * g(np.hypot(se / 0.020, (z - 1.6745) / 0.0125))
    # Lidbereich: Gesicht rund um die Lidspalte unter die Lidschale absenken, damit die Lider aus der Schale entstehen
    r0 = r0 - p('sock2', 0.0060) * g(np.hypot(se / 0.0175, (z - 1.6700) / 0.0105))
    # Oberlidfalte: flache Rinne im Bogen ~4 mm über dem Lidrand
    zc = 1.6695 + 0.0098 - 0.0060 * (se / 0.016) ** 2
    r0 = r0 - p('crease', 0.0010) * g(np.hypot(se / 0.017, (z - zc) / 0.0022))
    # Strahl-Abtastung des Feldes
    T = np.arange(0.02, 0.14, 0.00025)
    dx, dy = np.cos(TH), np.sin(TH)
    Pts = np.stack([dx[None, :] * T[:, None], cy + dy[None, :] * T[:, None], np.full((len(T), len(TH)), z)], -1)
    Fv = T[:, None] - r0[None, :]
    if 1.56 < z < 1.73 and True:
        front = np.abs(phi) < np.radians(75)
        Pf = Pts[:, front]
        Ff = Fv[:, front]
        for fn, k in FEAT:
            Ff = smin(Ff, fn(Pf), k)
        # Lidschale
        de = np.linalg.norm(np.stack([np.abs(Pf[..., 0]) - EYE[0], Pf[..., 1] - EYE[1], Pf[..., 2] - EYE[2]], -1), axis=-1) - RE
        Ff = smin(Ff, de, p('lidk', 0.0025))
        Fv[:, front] = Ff
    inside = Fv < 0
    idx = len(T) - 1 - np.argmax(inside[::-1], axis=0)
    i1 = np.minimum(idx + 1, len(T) - 1)
    f0 = Fv[idx, np.arange(len(TH))]; f1 = Fv[i1, np.arange(len(TH))]
    tt = T[idx] + (T[i1] - T[idx]) * np.clip(f0 / np.where(f0 - f1 == 0, -1e-9, f0 - f1), 0, 1)
    return cy, tt

def theta(n, a=0.85):
    v = np.linspace(-np.pi, np.pi, n, endpoint=False)
    return -np.pi / 2 + (v - a * np.sin(v))

def zlist():
    zs = list(np.arange(1.500, 1.5745, 0.004)) + list(np.arange(1.575, 1.7145, 0.00125)) + list(np.arange(1.715, 1.7925, 0.004)) + [1.795]
    zs = sorted(set(round(z, 5) for z in zs))
    return zs
RC = 0.0986   # Scheitelkugel (Radius aus Steigung bei z 1.795)
def grid(n=260, sig=None):
    TH = theta(n)
    zs = np.array(zlist())
    CYs = []; R = []
    for z in zs:
        cy, r = section(z, TH); CYs.append(cy); R.append(r)
    R = np.array(R); CYs = np.array(CYs)
    sig = p('zsig', 0.0008) if sig is None else sig
    Rs = R.copy()
    for i, z in enumerate(zs):
        wgt = np.exp(-0.5 * ((zs - z) / sig) ** 2); wgt /= wgt.sum()
        Rs[i] = wgt @ R
    # Scheitel: Kugelkappe ab 1.795
    r0 = Rs[-1]; h0 = 1.800 - zs[-1]; k0 = np.sqrt(2 * RC * h0 - h0 * h0)
    extra = []
    for h in [0.004, 0.003, 0.002, 0.0012, 0.0005, 0.00012]:
        extra.append((1.800 - h, CYs[-1], r0 * np.sqrt(2 * RC * h - h * h) / k0))
    out = [(z, cy, r) for z, cy, r in zip(zs, CYs, Rs)] + extra
    return TH, out

def loft_text(name, n=260):
    TH, secs = grid(n)
    out = ['%s = loft([' % name]
    for z, cy, r in secs:
        x = r * np.cos(TH); y = cy + r * np.sin(TH)
        out.append('  (%.5f, [%s]),' % (z, ', '.join('(%.5f, %.5f)' % (a, b) for a, b in zip(x, y))))
    out.append('])')
    return '\n'.join(out)

if __name__ == '__main__':
    TH = np.array([-np.pi / 2])
    for z in np.arange(1.58, 1.71, 0.005):
        cy, r = section(z, TH); print('%.3f y_front %.4f' % (z, cy - r[0]))
    # eye ray
    cy, _ = interp(EYE[2]); th = np.arctan2(EYE[1] - cy, EYE[0])
    print('eye: base/face r along eye ray', section(EYE[2], np.array([th]))[1], 'eyeball front dist', np.hypot(EYE[0], EYE[1] - cy) + 0.0124)
