import os as _os_w
WERKZEUG = _os_w.path.dirname(_os_w.path.abspath(__file__))
DATEN = _os_w.path.join(WERKZEUG, 'daten')
import numpy as np, json
FING = json.load(open(DATEN + '/fingers.json'))
MEAS = json.load(open(DATEN + '/meas.json'))

DX = 0.0     # Armachse wie Referenz (Ellbogen/Handgelenk exakt); breitere Männerschulter über Deltamuskel/Schulterhöhe

def unit(v): v = np.asarray(v, float); return v / np.linalg.norm(v)
def euler(R):
    R = np.asarray(R)
    ay = -np.arcsin(np.clip(R[2, 0], -1, 1)); ax = np.arctan2(R[2, 1], R[2, 2]); az = np.arctan2(R[1, 0], R[0, 0])
    return np.degrees([ax, ay, az])
def frame_from(zdir, xhint):
    ez = unit(zdir); ex = np.asarray(xhint, float) - (np.dot(xhint, ez)) * ez; ex = unit(ex); ey = np.cross(ez, ex)
    return np.stack([ex, ey, ez], 1)

class Inp:
    def __init__(s, name, expr, bb, r, op='add', mat=None, only=None):
        s.name, s.expr, s.bb, s.r, s.op, s.mat, s.only = name, expr, (np.array(bb[0]), np.array(bb[1])), r, op, mat, only

def FEAT(w, f, to_world):
    P = lambda p: '(%s, %s, %s)' % (f(p[0]), f(p[1]), f(p[2]))
    INP = []
    ONLY = [None]
    def add(name, expr, bb, r, op='add', mat=None):
        INP.append(Inp(name, expr, bb, r, op, mat, ONLY[0]))
    def ell_bb(c, rad): c = np.array(c); m = max(rad); return (c - m, c + m)
    def E(name, rad, c, r, op='add', rot=(0, 0, 0), mat=None, segs=28):
        a, b, g = np.radians(rot)
        Rx = np.array([[1, 0, 0], [0, np.cos(a), -np.sin(a)], [0, np.sin(a), np.cos(a)]])
        Ry = np.array([[np.cos(b), 0, np.sin(b)], [0, 1, 0], [-np.sin(b), 0, np.cos(b)]])
        Rz = np.array([[np.cos(g), -np.sin(g), 0], [np.sin(g), np.cos(g), 0], [0, 0, 1]])
        Rm = Rz @ Ry @ Rx; half = np.sqrt(((Rm * np.array(rad)[None, :]) ** 2).sum(1)); cc = np.array(c, float)
        bbx = (cc - half, cc + half)
        if rot == (0, 0, 0):
            ex = 'sphere(1, segs=%d, rings=%d) | scale(%s, %s, %s) | move(%s, %s, %s)' % (segs, segs // 2 + 2, f(rad[0]), f(rad[1]), f(rad[2]), f(c[0]), f(c[1]), f(c[2]))
        else:
            ex = 'sphere(1, segs=%d, rings=%d) | scale(%s, %s, %s) | rot(%s, %s, %s) | move(%s, %s, %s)' % (segs, segs // 2 + 2, f(rad[0]), f(rad[1]), f(rad[2]), f(rot[0]), f(rot[1]), f(rot[2]), f(c[0]), f(c[1]), f(c[2]))
        add(name, ex, bbx, r, op, mat)
    def EL(name, limb, rad, cl, r, op='add'):
        R = LIMBR[limb]; c = to_world(limb, cl)
        E(name, rad, c, r, op, rot=tuple(euler(R)))
    def T(name, pts, rad, r, op='add', mat=None):
        pts = [np.array(p) for p in pts]
        ex = 'tube([%s], r=%s)' % (', '.join(P(p) for p in pts), f(rad))
        A = np.array(pts); add(name, ex, (A.min(0) - rad, A.max(0) + rad), r, op, mat)
    def EF(name, rad, c, zdir, xhint, r, op='add', mat=None, segs=24):
        R = frame_from(zdir, xhint); E(name, rad, c, r, op, rot=tuple(euler(R)), mat=mat, segs=segs)

    LIMBR = {}
    for k in ['oberarm', 'unterarm', 'oberschenkel', 'unterschenkel']:
        LIMBR[k] = np.array(MEAS[k]['R'])
    TH = np.linspace(0, 2 * np.pi, 72, endpoint=False)
    def rsym(c, t):
        r = c[0] + 0 * t
        for k in range(1, len(c)):
            r = r + c[k] * (np.cos(k * t) if k % 2 == 0 else np.sin(k * t))
        return r
    def rfull(c, t):
        r = c[0] + 0 * t; j = 1; k = 1
        while j < len(c):
            r = r + c[j] * np.cos(k * t) + c[j + 1] * np.sin(k * t); j += 2; k += 1
        return r
    def sym_bb(key, z0, z1, scale=1.0):
        pts = []
        for s in MEAS[key]:
            if s['z'] < z0 - 1e-9 or s['z'] > z1 + 1e-9: continue
            r = rsym(s['coef'], TH) * scale
            pts += list(np.stack([r * np.cos(TH), s['cy'] + r * np.sin(TH), np.full_like(TH, s['z'])], 1))
        A = np.array(pts); return (A.min(0), A.max(0))
    def limb_bb(k, scale, zlo, zhi):
        m = MEAS[k]; R = np.array(m['R']); d = np.array(m['distal']); pts = []
        secs = m['secs']
        for s, zz in [(secs[0], zlo)] + [(s, s['z']) for s in secs] + [(secs[-1], zhi)]:
            r = rfull(s['coef'], TH) * scale * 1.05
            loc = np.stack([s['cx'] + r * np.cos(TH), s['cy'] + r * np.sin(TH), np.full_like(TH, zz)], 1)
            pts += list(d + loc @ R.T)
        A = np.array(pts); return (A.min(0), A.max(0))

    # ------------------------------------------------ Grundformen (globale Reihenfolge = Verschmelzungsreihenfolge)
    add('_rumpf', '_rumpf', sym_bb('torso', 0.83, 1.53), 0.0)
    # Hals = oberer Teil der Kopfhaut-Formel (sie beginnt bei z 1.50); fast scharf vereinigt, damit der Hals
    # an der Kopfgrenze exakt der Kopfhaut folgt (kein Aufblähen durch die Rundung)
    add('_schaedel', '_schaedel', sym_bb('head', 1.55, 1.80), 0.0015)
    INP[-1].bb[0][2] = 1.50
    add('_oberarm', '_oberarm', limb_bb('oberarm', 1.06, -0.035, 0.27), 0.008)
    add('_unterarm', '_unterarm', limb_bb('unterarm', 1.03, -0.012, 0.30), 0.006)
    add('_oberschenkel', '_oberschenkel', limb_bb('oberschenkel', 1.0, -0.05, 0.52), 0.010)
    add('_unterschenkel', '_unterschenkel', limb_bb('unterschenkel', 1.0, -0.005, 0.47), 0.006)

    # ------------------------------------------------ Schulter, Brust, Hals
    EL('_deltamuskel', 'oberarm', (0.041, 0.044, 0.062), (0.016, 0.000, 0.172), 0.022)
    T('_schluesselbein', [(0.018, -0.094, 1.452), (0.075, -0.090, 1.462), (0.135, -0.074, 1.468), (0.180, -0.042, 1.472)], 0.0070, 0.010)
    E('_brustmuskel', (0.066, 0.011, 0.048), (0.078, -0.124, 1.345), 0.020, rot=(0, -6, 12))
    E('_brustwarze', (0.0055, 0.0028, 0.0055), (0.093, -0.1575, 1.300), 0.004)
    E('_adamsapfel', (0.010, 0.010, 0.013), (0.0, -0.069, 1.528), 0.010)
    T('_kopfnicker', [(0.040, -0.042, 1.548), (0.029, -0.062, 1.510), (0.016, -0.078, 1.472)], 0.0075, 0.008)
    T('_gesaessfalte', [(0, 0.118, 0.985), (0, 0.100, 0.900), (0, 0.072, 0.845)], 0.013, 0.008, op='cut')
    E('_bauchnabel', (0.0065, 0.008, 0.008), (0.0, -0.160, 1.062), 0.004, op='cut')
    # ------------------------------------------------ Arm und Bein
    E('_ellbogen', (0.014, 0.011, 0.018), (0.338, 0.008, 1.262), 0.008)
    E('_kniescheibe', (0.022, 0.010, 0.025), (0.170, -0.078, 0.490), 0.008)
    E('_knoechel_innen', (0.012, 0.012, 0.016), (0.213, 0.003, 0.088), 0.008)
    E('_knoechel_aussen', (0.012, 0.012, 0.016), (0.262, 0.012, 0.078), 0.008)

    # ------------------------------------------------ Kopf (Gesicht): weiche Formen im Kopf-Raster
    ONLY[0] = ('kopf', 'hals')
    ONLY[0] = None
    KF = 7900
    EARS = ['']
    # NAHTLOS: Sculta liefert das vereinigte Rohnetz (koerper_roh); teile.py reduziert es als EIN Netz
    # (dichteabhängig), glättet und zerteilt es an den Gelenkebenen -> identische Ränder aller Nachbarteile
    NAHTLOS = True
    TEILE = []
    GRIFF = [False]
    # ------------------------------------------------ Kopf: feine Einzelteile (eigenes feines Raster, exakt vereinigt)
    FINE = []
    # Ohr (lokal: u = außen, v = hinten, w = oben), Mitte (0.085, -0.057, 1.657), hinten 20° abstehend, 12° nach hinten geneigt
    w('# --- Ohr, fein (eigenes Raster ~0.7 mm), lokal: x = außen, y = hinten, z = oben')
    w('_ohr0 = ell(0.0034, 0.0190, 0.0305, 0, 0, 0)')
    w('  | smooth_add(ell(0.0080, 0.0120, 0.0190, -0.0085, -0.0060, -0.0030), 0.004, voxel_size=0.0003)')
    w('  | smooth_add(tube(nurbs([(0.001, -0.0100, 0.0040), (0.0025, -0.0095, 0.0200), (0.0042, 0.0000, 0.0300), (0.0042, 0.0140, 0.0250), (0.0042, 0.0185, 0.0080), (0.0038, 0.0160, -0.0080), (0.0020, 0.0100, -0.0190)], segs=40), r=0.0026), 0.0018, voxel_size=0.0003)')
    w('  | smooth_add(tube(nurbs([(0.0016, 0.0095, -0.0130), (0.0024, 0.0095, 0.0020), (0.0022, 0.0060, 0.0150), (0.0018, -0.0030, 0.0205)], segs=24), r=0.0020), 0.0018, voxel_size=0.0003)')
    w('  | smooth_add(ell(0.0034, 0.0078, 0.0085, 0.0002, 0.0030, -0.0230), 0.006, voxel_size=0.0003)')
    w('  | smooth_add(ell(0.0028, 0.0035, 0.0048, 0.0020, -0.0140, -0.0065), 0.0015, voxel_size=0.0003)')
    w('  | smooth_cut(ell(0.0072, 0.0085, 0.0108, 0.0042, -0.0020, -0.0060), 0.0022, voxel_size=0.0003)')
    w('  | smooth_cut(tube(nurbs([(0.0045, -0.0060, 0.0170), (0.0045, 0.0005, 0.0245), (0.0045, 0.0105, 0.0205), (0.0045, 0.0140, 0.0075), (0.0040, 0.0120, -0.0040)], segs=32), r=0.0016), 0.0012, voxel_size=0.0003)')
    w('  | smooth_cut(ell(0.0050, 0.0045, 0.0035, 0.0010, -0.0045, -0.0070), 0.0015, voxel_size=0.0003)')
    w('  | smooth_add(ell(0.0024, 0.0032, 0.0044, 0.0030, -0.0118, -0.0062), 0.0028, voxel_size=0.0003)')
    w('  | smooth_add(ell(0.0022, 0.0044, 0.0028, 0.0030, 0.0035, -0.0150), 0.0028, voxel_size=0.0003)')
    w('_ohr = _ohr0 | decimate(faces=1700) | scale(1, 0.97, 0.95) | rot(-12, 0, -11) | move(0.0825, -0.057, 1.6545) | haut()')
    w('_ohr_r = _ohr | scale(-1, 1, 1)')
    FINE += ['add(_ohr)', 'add(_ohr_r)']
    # Nasenlöcher (exakt ausgestanzt, von unten)
    w('_nasenloch = ellr(0.0016, 0.0045, 0.0015, 0.0064, -0.1650, 1.6180, -30, 0, 28)')
    w('_nasenloch_r = _nasenloch | scale(-1, 1, 1)')
    # Nasenlöcher: kleine Mulde in der Haut (weich) + dunkle Fläche aus der Haut selbst (statt zackigem Schnitt)
    # Mundspalte (exakt, flache Linse zwischen den Lippen)
    w('_mundspalte = ellipse2d(0.0200, 0.0007, segs=64) | extrude2d(0, 0.040) | rot(90, 0, 0) | move(0, -0.145, 1.5962)')
    # Mundspalte nicht mehr in die Kopfhaut schneiden (nach Reduktion zackig) – dunkler Streifen aus der Haut selbst
    # Lidspalten: Linse (zwei Kreisbögen, spitze Lidwinkel), von vorn bis zur Augapfelmitte ausgestanzt
    a_, h1, h2 = 0.0150, 0.0058, 0.0046
    R1 = (a_ * a_ + h1 * h1) / (2 * h1); R2 = (a_ * a_ + h2 * h2) / (2 * h2)
    w('# --- Lidspalten (exakt ausgestanzt; Lidränder ~1,5 mm dick über dem Augapfel)')
    w('_lidspalte = circle2d(%s, at=(0, %s), segs=96) | intersect2d(circle2d(%s, at=(0, %s), segs=96)) | fillet2d(0.0008)'
      % (f(R1), f(h1 - R1), f(R2), f(R2 - h2)))
    w('  | extrude2d(0, 0.032) | rot(90, 0, 0) | rot(0, -7, 0) | rot(0, 0, 10) | intersect(sphere(0.0193, segs=48, rings=24)) | move(0.0335, -0.1375, 1.6695)')
    w('_lidspalte_r = _lidspalte | scale(-1, 1, 1)')
    FINE += ['cut(_lidspalte)', 'cut(_lidspalte_r)']
    # Ober-/Unterlid: Kugelkappen um den Augapfel (Lidrand ~1,3 mm dick), decken Iris oben leicht ab
    w('_oberlid = sphere(0.0137, segs=48, rings=24) | intersect(bx(-0.017, -0.0185, 0.0040, 0.017, 0.002, 0.016)) | rot(0, 0, 10) | move(0.034, -0.1365, 1.6695)')
    w('_unterlid = sphere(0.0134, segs=48, rings=24) | intersect(bx(-0.017, -0.0185, -0.016, 0.017, 0.002, -0.0046)) | rot(0, 0, 10) | move(0.034, -0.1365, 1.6695)')
    w('_oberlid_r = _oberlid | scale(-1, 1, 1)')
    w('_unterlid_r = _unterlid | scale(-1, 1, 1)')
    FINE += ['add(_oberlid)', 'add(_oberlid_r)', 'add(_unterlid)', 'add(_unterlid_r)']
    ONLY[0] = None
    # ------------------------------------------------ Hand
    wrist = np.array([0.466, -0.190, 1.147])
    dors = unit([0.816, -0.115, 0.572])
    alen = unit([0.365, -0.663, -0.654])
    wid = unit(np.cross(dors, alen))
    E('_handgelenk', (0.0165, 0.0098, 0.017), wrist + alen * 0.012, 0.012, rot=tuple(euler(np.stack([wid, dors, alen], 1))))
    EF('_handflaeche', (0.038, 0.0112, 0.046), wrist + alen * 0.052 - dors * 0.003, alen, wid, 0.012)
    EF('_daumenballen', (0.0165, 0.0135, 0.028), np.array([0.452, -0.232, 1.118]), (0.0, -1.0, -0.15), (0.6, 0, 0.8), 0.010)
    EF('_kleinfingerballen', (0.0095, 0.011, 0.028), np.array([0.494, -0.204, 1.101]), alen, wid, 0.010)
    hand_finger = []
    FINGP = {}
    for k, scl in [('index', 1.0), ('middle', 1.0), ('ring', 1.0), ('pinky', 0.93)]:
        d = FING[k]; cl = np.array(d['cl']); Lf = d['L']
        def at(s):
            return np.array([np.interp(s, cl[:, 0], cl[:, i]) for i in (1, 2, 3)])
        p0 = at(0.0); p1 = at(0.40 * Lf); p2 = at(0.68 * Lf); tip = np.array(d['tip'])
        dirn = unit(p2 - p0)
        rb = 0.0090 * scl
        p3 = tip - unit(tip - p2) * (0.0072 * scl - (0.002 if k == 'index' else 0.0))
        pm = p0 - dirn * 0.016
        T('_finger_' + k, [pm, p0, p1], rb, 0.004)
        T('_finger2_' + k, [p1, p2], rb * 0.94, 0.003)
        T('_finger3_' + k, [p2, p3], rb * 0.86, 0.003)
        E('_kuppe_' + k, (rb * 0.88, rb * 0.84, rb * 0.88), p3, 0.002)
        E('_knoechel_' + k, (0.0085, 0.008, 0.0085), p0 + dors * 0.004, 0.006)
        FINGP[k] = p0 + (p1 - p0) * 0.25
        hand_finger.append((k, p3, unit(p3 - p2), rb * 0.86, p2, (rb * 0.88, rb * 0.84, rb * 0.88)))
    th = [np.array(v) for v in [(0.458, -0.236, 1.124), (0.4355, -0.2757, 1.1155), (0.4288, -0.2945, 1.108), (0.4262, -0.3070, 1.1020)]]
    T('_daumen1', [th[0], th[1]], 0.0116, 0.006)
    # Schwimmhaut Daumen/Zeigefinger (Referenz: breiter Hautsteg)
    _ip = FINGP['index']
    T('_daumenhaut', [th[0] * 0.5 + _ip * 0.5, th[1] * 0.45 + _ip * 0.55], 0.0062, 0.014)
    T('_daumen2', [th[1], th[2]], 0.0094, 0.004)
    T('_daumen3', [th[2], th[3]], 0.0083, 0.003)
    E('_daumenkuppe', (0.0083, 0.0083, 0.0083), th[3], 0.002)
    hand_finger.append(('thumb', th[3], unit(th[3] - th[2]), 0.0083, th[2], (0.0083, 0.0083, 0.0083)))

    # ------------------------------------------------ Fuß
    ank = np.array([0.237, 0.001, 0.078])
    E('_ferse', (0.031, 0.037, 0.035), (0.240, 0.019, 0.039), 0.018)
    E('_fusswurzel', (0.034, 0.055, 0.031), (0.236, -0.040, 0.043), 0.022)
    E('_mittelfuss', (0.043, 0.055, 0.0165), (0.236, -0.106, 0.025), 0.02, rot=(9, 0, 0))
    E('_fussballen', (0.046, 0.020, 0.0140), (0.236, -0.141, 0.0160), 0.012)
    E('_fussgewoelbe', (0.022, 0.06, 0.012), (0.195, -0.060, 0.004), 0.012, op='cut')
    toes = [(0.2045, -0.2080, 0.0104, 0.036), (0.2270, -0.2075, 0.0084, 0.038), (0.2450, -0.1995, 0.0078, 0.034), (0.2605, -0.1895, 0.0072, 0.031), (0.2735, -0.1765, 0.0066, 0.028)]
    foot_toes = []
    # Zehen eng nebeneinander (ca. 1 mm Spalt an der Kuppe) statt breiter Lücken zwischen 1./2. und 2./3. Zehe
    _rr = [r * (1.04 if i == 0 else 0.97) for i, (_, _, r, _) in enumerate(toes)]
    _kb = [rr * (1.14 if i == 0 else 1.05) for i, rr in enumerate(_rr)]
    _zx = [toes[0][0] - 0.001]
    for i in range(1, len(toes)): _zx.append(_zx[-1] + _kb[i - 1] + _kb[i] + 0.0010)
    for i, (x, y, r, l) in enumerate(toes):
        # Zehen flach nach vorn, leicht nach unten gekrümmt, Kuppe auf dem Boden; Zwischenräume durch schmalere Glieder
        rr = _rr[i]
        x = _zx[i]
        base = np.array([x + (0.0015 if i else 0.0015), y + l * (1.1 if i else 1.35), (0.017 if i else 0.022)])
        mid = np.array([x + (0.0005 if i else 0.0005), y + l * 0.50, rr * (1.18 if i == 0 else 1.30)])
        tipc = np.array([x, y + rr * 0.95, rr * 0.98])
        T('_zeh%d' % i, [base, mid, tipc], rr, 0.003)
        E('_zehkuppe%d' % i, (rr * (1.14 if i == 0 else 1.05), rr * 1.0, rr * (0.80 if i == 0 else 0.88)), tipc, 0.002)
        # Zehen-Unterseite in den Ballen auslaufen lassen (kein Steg/Spalt darunter), Zwischenräume oben bleiben offen
        sole = np.array([x + (0.002 if i else 0.0), (base[1] + mid[1]) / 2 + 0.004, rr * 0.55])
        E('_zehsohle%d' % i, (rr * 0.78, l * 0.55, rr * 0.62), sole - np.array([0, 0.003, 0]), 0.0035)
        foot_toes.append((i, tipc, unit(tipc - mid), rr, base, mid))
        if i:
            # Steg zur Nachbarzehe unten am Zehengrund: kein Fenster zwischen den Zehen, oben bleibt die Rinne
            pb, pm, pr = foot_toes[i - 1][4], foot_toes[i - 1][5], foot_toes[i - 1][3]
            c = (pb + pm + base + mid) / 4
            E('_zehsteg%d' % i, ((abs(mid[0] - pm[0]) / 2 + 0.002), abs(base[1] - mid[1]) * 0.45, min(rr, pr) * 0.55),
              (c[0], c[1], min(rr, pr) * 0.75), 0.004)

    # männlich breitere Schultern: Arm-/Handbausteine (Weltkoordinaten der Referenz) um DX nach außen
    ARM = ('_ellbogen', '_handgelenk', '_handflaeche', '_daumen', '_kleinfingerballen', '_finger', '_kuppe_', '_knoechel_index',
           '_knoechel_middle', '_knoechel_ring', '_knoechel_pinky')
    HS = 1.00   # Hand um 5 % kleiner (Länge/Breite laut Vergleich zu groß), um das Handgelenk skaliert
    W0 = np.array([0.466, -0.190, 1.147])
    for I in INP:
        if I.name.startswith(ARM):
            if I.name != '_ellbogen':
                I.expr = I.expr + ' | move(%s, %s, %s) | scale(%s, %s, %s) | move(%s, %s, %s)' % (
                    f(-W0[0]), f(-W0[1]), f(-W0[2]), f(HS), f(HS), f(HS), f(W0[0] + DX), f(W0[1]), f(W0[2]))
                I.bb = (W0 + (I.bb[0] - W0) * HS + np.array([DX, 0, 0]), W0 + (I.bb[1] - W0) * HS + np.array([DX, 0, 0]))
            else:
                I.expr = I.expr + ' | move(%s, 0, 0)' % f(DX)
                I.bb = (I.bb[0] + np.array([DX, 0, 0]), I.bb[1] + np.array([DX, 0, 0]))
    E('_schulterhoehe', (0.044, 0.038, 0.020), (0.198, -0.012, 1.444), 0.024)
    E('_trapez', (0.060, 0.034, 0.026), (0.150, 0.012, 1.471), 0.020)
    # ------------------------------------------------ Ausgabe der Bausteine
    w('# ======================================================= Anatomie-Bausteine (linke Seite; _r = gespiegelt)')
    for I in INP:
        if I.expr == I.name: continue
        w('%s = %s' % (I.name, I.expr))
    MIR = []
    for I in list(INP):
        if (I.bb[0][0] + I.bb[1][0]) / 2 > 0.004:
            lo = I.bb[0].copy(); hi = I.bb[1].copy(); lo[0], hi[0] = -I.bb[1][0], -I.bb[0][0]
            J = Inp(I.name + '_r', I.name + ' | scale(-1, 1, 1)', (lo, hi), I.r, I.op, I.mat, I.only)
            MIR.append(J)
            w('%s = %s | scale(-1, 1, 1)' % (J.name, I.name))
    # global order: each mirrored copy right after its original
    NEW = []
    for I in INP:
        NEW.append(I)
        for J in MIR:
            if J.name == I.name + '_r': NEW.append(J)
    INP[:] = NEW
    w()

    import os
    PB = DATEN + '/probe_bb.json'
    if os.path.exists(PB):
        pb = json.load(open(PB))
        for I in INP:
            if I.name in pb: I.bb = (np.array(pb[I.name][0]), np.array(pb[I.name][1]))
    # probe script (all inputs as named parts) for exact bounding boxes
    PROBE = ['P%s = %s' % (I.name, I.name) for I in INP]
    open(DATEN + '/probe_tail.txt', 'w').write('\n'.join(PROBE) + '\n')
    # ------------------------------------------------ Regionen / Teile
    # Halbräume: keep n·p <= d  (bisect-Konvention)
    def plane_through(p0, n):  # keep side opposite to n
        n = unit(n); return (n, float(np.dot(n, p0)))
    def flip(pl): return (-pl[0], -pl[1])
    sh_n = unit([0.9968, 0, 0.0797]); SH = plane_through([0.168 + DX, 0, 1.50], sh_n)     # keep rumpf side
    el = np.array([0.338 + DX, -0.014, 1.260]); wr = np.array([0.466 + DX, -0.190, 1.147]); sj = np.array([0.181 + DX, -0.016, 1.449])
    el_n = unit(unit(el - sj) + unit(wr - el)); EL_ = plane_through(el, el_n)              # keep oberarm side
    WR = plane_through(wr + unit(wr - el) * 0.004, unit(wr - el))                         # keep unterarm side
    hp = np.array([0.119, -0.013, 0.935]); kn = np.array([0.171, -0.035, 0.483]); an = np.array([0.237, 0.001, 0.078])
    GR = plane_through([0.03, 0, 0.83], unit([0.728, 0, -0.686]))                          # keep becken side
    kn_n = unit(unit(kn - hp) + unit(an - kn)); KN = plane_through(kn, kn_n)              # keep oberschenkel side
    AN = plane_through([0.237, 0.0, 0.092], unit([0.10, 0.0, -1.0]))                       # keep unterschenkel side
    WA = ((np.array([0, 0, 1.0])), 1.08)                                                     # keep becken side (z<=1.08)
    HR = plane_through([0, -0.075, 1.458], unit([0, 0.07, -0.135]) * -1)                   # n up-front: keep rumpf side? see below
    # hals/rumpf: rumpf is below the plane through notch & C7
    nHR = unit([0, -0.04, 0.11]); HR = (nHR, float(np.dot(nHR, [0, -0.060, 1.490])))    # keep rumpf (below)
    nKH = unit([0, -0.030, 0.18]); KH = (nKH, float(np.dot(nKH, [0, -0.150, 1.546])))     # keep hals (below)
    MID = None

    parts = [
        # name, bbox(min,max), margin, planes(keep), mirror_center, pivot
        ('kopf', ((0.0, -0.185, 1.515), (0.10, 0.050, 1.805)), 0.022, [flip(KH), MID], True, (0, -0.017, 1.636)),
        ('hals', ((0.0, -0.16, 1.43), (0.13, 0.10, 1.70)), 0.018, [KH, flip(HR), MID], True, (0, -0.007, 1.519)),
        ('rumpf', ((0.0, -0.18, 1.07), (0.23 + DX, 0.13, 1.54)), 0.045, [HR, flip(WA), SH, MID], True, (0, -0.016, 1.084)),
        ('becken', ((0.0, -0.17, 0.78), (0.21, 0.13, 1.09)), 0.045, [WA, GR, MID], True, (0, -0.016, 0.961)),
        ('oberarm_l', ((0.155 + DX, -0.09, 1.20), (0.375 + DX, 0.075, 1.53)), 0.035, [flip(SH), EL_], False, tuple(sj)),
        ('unterarm_l', ((0.30 + DX, -0.215, 1.13), (0.49 + DX, 0.045, 1.30)), 0.025, [flip(EL_), WR], False, tuple(el)),
        ('hand_l', ((0.40 + DX, -0.36, 0.995), (0.55 + DX, -0.13, 1.21)), 0.006, [flip(WR)], False, tuple(wr)),
        ('oberschenkel_l', ((-0.03, -0.15, 0.44), (0.27, 0.12, 1.03)), 0.04, [flip(GR), KN], False, tuple(hp)),
        ('unterschenkel_l', ((0.11, -0.16, 0.0), (0.30, 0.09, 0.54)), 0.03, [flip(KN), AN], False, tuple(kn)),
        ('fuss_l', ((0.175, -0.225, -0.002), (0.30, 0.065, 0.26)), 0.012, [flip(AN)], False, tuple(an)),
    ]
    import os as _os
    ONLYP = _os.environ.get('PARTS')
    if ONLYP:
        parts = [p for p in parts if p[0] in ONLYP.split(',')]
    SKIN = {}
    RJ = DATEN + '/region_ratio.json'
    RR = json.load(open(RJ)) if os.path.exists(RJ) else {}
    FJ = DATEN + '/region_faces.json'
    RF = json.load(open(FJ)) if os.path.exists(FJ) else {}
    TARGET0 = {'kopf': 14000, 'hals': 2400, 'rumpf': 6400, 'becken': 3800, 'oberarm_l': 2200, 'unterarm_l': 1800, 'hand_l': 4600,
               'oberschenkel_l': 2800, 'unterschenkel_l': 2200, 'fuss_l': 2800}
    XP = (np.array([-1.0, 0, 0]), 0.0)          # keep x >= 0
    ISO = {'unterarm_l': [(np.array([-1.0, 0, 0]), -0.25)], 'hand_l': [(np.array([-1.0, 0, 0]), -0.33)],
           'oberschenkel_l': [XP, (np.array([1.0, 0, 0]), 0.30)], 'unterschenkel_l': [XP], 'fuss_l': [XP]}
    ISO_T = {'oberschenkel_l': [XP], 'unterschenkel_l': [XP], 'fuss_l': [XP]}
    # Übergang zwischen zwei Regionshäuten NICHT an der Gelenkebene, sondern dort, wo beide Häute schlicht sind
    # (s > 0: Übergang ins Kind-Teil verschoben, die Elternhaut deckt das Gelenk; s < 0 umgekehrt)
    def jkey(n, d): return (round(float(n[0]), 3), round(float(n[1]), 3), round(float(n[2]), 3), round(float(d), 4))
    JOFF = {}
    for (pl, s) in [(SH, -0.010), (GR, 0.035), (KN, -0.04), (AN, -0.12), (KH, 0.016)]:
        JOFF[jkey(pl[0], pl[1])] = s
        JOFF[jkey(pl[0] * np.array([-1, 1, 1]), pl[1])] = s
    KPRE = {'kopf': 40000, 'hals': 6000, 'rumpf': 20000, 'becken': 13000, 'oberarm_l': 10000, 'unterarm_l': 6500,
            'hand_l': 8000, 'oberschenkel_l': 9000, 'unterschenkel_l': 6500, 'fuss_l': 9000}
    TOTF = int(json.load(open(DATEN + '/totf.json'))) if os.path.exists(DATEN + '/totf.json') else 20000
    w('# ======================================================= Regionen → Teile')
    w('# Jede Region: Bausteine auf Kasten (Teil + Rand) beschnitten, der Reihe nach glatt verschmolzen;')
    w('# voxel_size=0.0005 heißt: feinstes Raster, das die Region erlaubt (Sculta: max. 96 Zellen je Achse).')
    for (name, bb, mg, planes, mirror_c, piv) in parts:
        lo = np.array(bb[0]) - mg; hi = np.array(bb[1]) + mg
        if mirror_c: lo[0] = -hi[0]
        sel = [I for I in INP if np.all(I.bb[1] > lo + 0.006) and np.all(I.bb[0] < hi - 0.006) and (I.only is None or name in I.only)]
        # first must be an 'add'
        base = [I for I in sel if I.op == 'add'][0]
        w('# --- %s (%d Bausteine)' % (name, len(sel)))
        w('_k_%s = bx(%s, %s, %s, %s, %s, %s)' % (name, f(lo[0]), f(lo[1]), f(lo[2]), f(hi[0]), f(hi[1]), f(hi[2])))
        clip = '_k_' + name
        def piece(I):
            inside = np.all(I.bb[0] >= lo) and np.all(I.bb[1] <= hi)
            ex = I.name if inside else '%s | intersect(%s)' % (I.name, clip)
            if I.mat: ex = '%s(%s)' % (I.mat, ex) if False else ex + ' | ' + I.mat + '()'
            return ex
        SLICES = {}   # Versuch Höhenscheiben (Runde 13): Vereinigung nur näherungsweise -> Netz kaputt, aus
        if name in SLICES:
            # in Höhenscheiben rechnen: ein Glätt-Raster hat höchstens 96 Zellen je Achse, über die ganze Schienbeinhöhe
            # wären das ~6 mm (Ring am Übergang zur feineren Fußhaut); Scheiben überlappen 3 cm, Schnitt in der Mitte
            zs = [lo[2]] + SLICES[name] + [hi[2]]
            subs = []
            for si in range(len(zs) - 1):
                slo = np.array([lo[0], lo[1], max(lo[2], zs[si] - 0.03)]); shi = np.array([hi[0], hi[1], min(hi[2], zs[si + 1] + 0.03)])
                sn = '%s_s%d' % (name, si)
                w('_k_%s = bx(%s, %s, %s, %s, %s, %s)' % (sn, f(slo[0]), f(slo[1]), f(slo[2]), f(shi[0]), f(shi[1]), f(shi[2])))
                def pc(I, slo=slo, shi=shi, sn=sn):
                    inside = np.all(I.bb[0] >= slo) and np.all(I.bb[1] <= shi)
                    return I.name if inside else '%s | intersect(_k_%s)' % (I.name, sn)
                ov = [I for I in sel if np.all(I.bb[1] > slo) and np.all(I.bb[0] < shi)]
                b0 = [I for I in ov if I.op == 'add' and I.mat is None][0]
                w('_h_%s = %s | haut()' % (sn, pc(b0)))
                for I in ov:
                    if I is b0: continue
                    op = 'smooth_add' if I.op == 'add' else 'smooth_cut'
                    if I.op == 'add' and I.mat is None:
                        w('  | %s(%s | haut(), %s, voxel_size=0.0005)' % (op, pc(I), f(max(I.r, 0.0015))))
                    else:
                        w('  | %s(%s, %s, voxel_size=0.0005)' % (op, pc(I), f(max(I.r, 0.0015))))
                cutp = ''
                if si > 0: cutp += ' | bisect(normal=(0, 0, -1), offset=%s)' % f(-(zs[si] - EPS))
                if si < len(zs) - 2: cutp += ' | bisect(normal=(0, 0, 1), offset=%s)' % f(zs[si + 1] + EPS)
                subs.append('(_h_%s%s)' % (sn, cutp))
            w('_h_%s = %s' % (name, ' | add('.join(subs) + ')' * (len(subs) - 1)))
            sel = []
        elif name == 'kopf':
            sel = []
            w('_h_kopf = _kopfhaut | haut()')
        else:
            w('_h_%s = %s | haut()' % (name, piece(base)))
        for I in sel:
            if I is base: continue
            op = 'smooth_add' if I.op == 'add' else 'smooth_cut'
            if I.op == 'add' and I.mat is None:
                w('  | %s(%s | haut(), %s, voxel_size=0.0005)' % (op, piece(I), f(max(I.r, 0.0015))))
            else:
                w('  | %s(%s, %s, voxel_size=0.0005)' % (op, piece(I), f(max(I.r, 0.0015))))
        def mir(pl): return (pl[0] * np.array([-1, 1, 1]), pl[1])
        pl2 = [p for p in planes if p is not None]
        if mirror_c:
            pl2 = pl2 + [mir(p) for p in pl2 if abs(p[0][0]) > 1e-6]
        cuts = ''.join(' | bisect(normal=(%s, %s, %s), offset=%s)' % (f(n[0]), f(n[1]), f(n[2]), f(d)) for (n, d) in pl2)
        if name == 'kopf':
            NJ = DATEN + '/nudge.json'
            nud = json.load(open(NJ)) if os.path.exists(NJ) else {}
            def nudge(o):
                op, tool = o.split('(', 1); tool = tool[:-1]
                k = nud.get(tool, 0)
                if k: tool = '%s | move(%s, %s, %s)' % (tool, f(0.00007 * k), f(-0.00005 * k), f(0.00003 * k))
                return '%s(%s)' % (op, tool)
            fine = ''.join(' | ' + nudge(o) for o in FINE)
        else:
            fine = ''
        SKIN[name] = (cuts, mirror_c, piv)
        # erst die ganze Regionshaut auf das Budget reduzieren, DANN an den Gelenkebenen schneiden: so liegen die
        # Schnittränder beider Nachbarteile exakt auf ihrer (fast identischen) Haut – keine Fugen durch Vereinfachung
        # Gebiet des Teils = Gelenkebenen um EPS nach außen verschoben (Überlappung mit dem Nachbarn) + Trennebenen
        EPS = 0.0031
        def tofs(n, d):
            k = jkey(n, d)
            if k in JOFF: return JOFF[k]
            k2 = jkey(-np.array(n), -d)
            if k2 in JOFF: return -JOFF[k2]
            return 0.0
        # Kopf/Hals: Übergang der Häute auf einer schrägen Ebene (vorn knapp unter dem Kinn, hinten unter dem Hinterhaupt)
        _a = np.array([0, -0.15, 1.566]); _b = np.array([0, 0.08, 1.665]); _t = _b - _a
        nC = unit([0, -_t[2], _t[1]]); dC = float(np.dot(nC, _a))     # Kopf: n·p >= dC
        def _isKH(n, d): return jkey(n, d) in (jkey(KH[0], KH[1]), jkey(-KH[0], -KH[1]))
        TILT = False
        pl3 = [(n, d) for (n, d) in pl2 if not (TILT and _isKH(n, d))]
        terr = ''.join(' | bisect(normal=(%s, %s, %s), offset=%s)' % (f(n[0]), f(n[1]), f(n[2]), f(d + tofs(n, d) + EPS)) for (n, d) in pl3)
        if TILT and name == 'kopf': terr += ' | bisect(normal=(%s, %s, %s), offset=%s)' % (f(-nC[0]), f(-nC[1]), f(-nC[2]), f(-dC + EPS))
        if TILT and name == 'hals': terr += ' | bisect(normal=(%s, %s, %s), offset=%s)' % (f(nC[0]), f(nC[1]), f(nC[2]), f(dC + EPS))
        iso = ''.join(' | bisect(normal=(%s, %s, %s), offset=%s)' % (f(n[0]), f(n[1]), f(n[2]), f(d)) for (n, d) in ISO.get(name, []))
        isot = ''.join(' | bisect(normal=(%s, %s, %s), offset=%s)' % (f(n[0]), f(n[1]), f(n[2]), f(d)) for (n, d) in ISO_T.get(name, []))
        SKIN[name] = (cuts + iso, mirror_c, piv, pl2)
        if name == 'kopf':
            # Ohren erst NACH der Kopf-Reduktion dazu (sonst gehen Helix/Anthelix/Tragus verloren)
            ears = ''.join(' | ' + nudge(o) for o in FINE if o.startswith('add(_ohr'))
            rest = ''.join(' | ' + nudge(o) for o in FINE if not o.startswith('add(_ohr'))
            w('_c_kopf = _h_kopf%s | decimate(faces=%d)%s' % (rest, KPRE[name], terr))
            EARS[0] = ears
        else:
            w('_c_%s = _h_%s%s | decimate(faces=%d)%s%s' % (name, name, fine, KPRE[name], terr, isot))
    w()
    # ------------------------------------------------ EIN Gesamtnetz → glätten → erst dann in Teile schneiden
    w('# ======================================================= Gesamtkörper: alle Regionsstücke vereinigt, EINMAL reduziert und')
    w('# geglättet (Unterteilungsfläche), danach an den Gelenkebenen in Teile geschnitten: Nachbarteile haben so')
    w('# deckungsgleiche Schnittränder (gleiches Netz, gleiche Ebene) – keine Nähte.')
    if not ONLYP:
        seq = []
        for (name, bb, mg, planes, mirror_c, piv) in parts:
            seq.append('_c_%s' % name)
            if name.endswith('_l'): seq.append('(_c_%s | scale(-1, 1, 1))' % name)
        HEAD_SEP = False
        if HEAD_SEP: seq = [s for s in seq if s != '_c_kopf']
        # Gelenk-Übergänge: dünne Scheiben beider Nachbarhäute an der Übergangsstelle, in feinem Raster glatt vereinigt
        # (Hohlkehle statt Stufe), dann mit dem Gesamtnetz vereinigt
        JW = 0.014
        JL = [('hals', 'kopf', KH), ('rumpf', 'hals', HR), ('becken', 'rumpf', WA), ('rumpf', 'oberarm_l', SH),
              ('oberarm_l', 'unterarm_l', EL_), ('unterarm_l', 'hand_l', WR), ('becken', 'oberschenkel_l', GR),
              ('oberschenkel_l', 'unterschenkel_l', KN), ('unterschenkel_l', 'fuss_l', AN)]
        jk = []
        for (pa, ch, (n, d)) in JL:
            b = d + JOFF.get(jkey(n, d), 0.0)
            nm = '_j_%s_%s' % (pa, ch)
            BP = lambda nn, dd: ' | bisect(normal=(%s, %s, %s), offset=%s)' % (f(nn[0]), f(nn[1]), f(nn[2]), f(dd))
            if False: w('%s = _c_%s%s%s | smooth_add(_c_%s%s%s, 0.004, voxel_size=0.0005) | decimate(faces=%d)' % (
                nm, pa, BP(-n, -(b - JW)), BP(n, b + EPS - 0.0008), ch, BP(n, b + JW), BP(-n, -(b - EPS + 0.0008)), 2600 if ch != 'kopf' else 3200))
            if ch == 'kopf': continue
            jk.append(nm)
            if ch.endswith('_l'): jk.append('(%s | scale(-1, 1, 1))' % nm)
        USE_J = False   # Versuch mit geglätteten Gelenkscheiben: erzeugt Wülste -> aus
        if USE_J: seq += jk
        w('_koerper = %s%s' % (seq[0], ''.join(' | add(%s)' % s for s in seq[1:])))
        # Kopf getrennt reduziert (sonst verbraucht das Rauschen der Körperhaut das Budget), danach dazu vereinigt
        if not NAHTLOS: w('_glatt = _koerper | decimate(faces=%d)%s | subsurf(levels=1)' % (TOTF, ' | add(_c_kopf)' if HEAD_SEP else ''))
        # Kopf+Hals: eigene, feinere Reduktion aus DEMSELBEN vereinigten Netz (Gesichtsdetail bleibt; Abweichung nur
        # an der Grenze hals/rumpf, dort beide Netze aus derselben Quelle)
        w('_lippenform = extrude2d([(-0.02350, 0.00040), (-0.02233, 0.00243), (-0.02115, 0.00343), (-0.01997, 0.00420), (-0.01880, 0.00484), (-0.01763, 0.00539), (-0.01645, 0.00587), (-0.01528, 0.00630), (-0.01410, 0.00668), (-0.01292, 0.00702), (-0.01175, 0.00734), (-0.01057, 0.00768), (-0.00940, 0.00807), (-0.00822, 0.00853), (-0.00705, 0.00897), (-0.00587, 0.00927), (-0.00470, 0.00933), (-0.00353, 0.00911), (-0.00235, 0.00866), (-0.00117, 0.00816), (0.00000, 0.00788), (0.00118, 0.00816), (0.00235, 0.00866), (0.00353, 0.00911), (0.00470, 0.00933), (0.00588, 0.00927), (0.00705, 0.00897), (0.00823, 0.00853), (0.00940, 0.00807), (0.01058, 0.00768), (0.01175, 0.00734), (0.01292, 0.00702), (0.01410, 0.00668), (0.01528, 0.00630), (0.01645, 0.00587), (0.01763, 0.00539), (0.01880, 0.00484), (0.01997, 0.00420), (0.02115, 0.00343), (0.02233, 0.00243), (0.02350, 0.00040), (0.02233, -0.00083), (0.02115, -0.00235), (0.01997, -0.00346), (0.01880, -0.00439), (0.01763, -0.00520), (0.01645, -0.00592), (0.01528, -0.00657), (0.01410, -0.00714), (0.01292, -0.00766), (0.01175, -0.00812), (0.01058, -0.00853), (0.00940, -0.00889), (0.00823, -0.00920), (0.00705, -0.00947), (0.00588, -0.00969), (0.00470, -0.00988), (0.00353, -0.01002), (0.00235, -0.01012), (0.00118, -0.01018), (0.00000, -0.01020), (-0.00117, -0.01018), (-0.00235, -0.01012), (-0.00353, -0.01002), (-0.00470, -0.00988), (-0.00587, -0.00969), (-0.00705, -0.00947), (-0.00822, -0.00920), (-0.00940, -0.00889), (-0.01057, -0.00853), (-0.01175, -0.00812), (-0.01292, -0.00766), (-0.01410, -0.00714), (-0.01528, -0.00657), (-0.01645, -0.00592), (-0.01763, -0.00520), (-0.01880, -0.00439), (-0.01997, -0.00346), (-0.02115, -0.00235), (-0.02233, -0.00083)], 0.0, 0.045) | rot(90, 0, 0) | move(0, -0.140, 1.5962)')
        # Lippen und Nasenlöcher NACH der Reduktion: feines Lippenvolumen aus der Kopf-Grundform dazu, flache Nasenloch-Mulden
        # heraus; das anschließende subsurf glättet die Übergänge
        w(('_lippenvol = _kopfhaut | intersect(_lippenform | move(0, 0.130, -1.602) | scale(0.97, 1.0, 0.94) | move(0, -0.130, 1.602))%s') % (' | decimate(faces=2400)' if NAHTLOS else ' | decimate(faces=1600)'))
        if NAHTLOS:
            w('koerper_roh = _koerper%s | add(_lippenvol) | cut(_nasenloch) | cut(_nasenloch_r) | repair()' % EARS[0])
        else:
            w('_glatt_k = _koerper | intersect(bx(-0.20, -0.30, 1.36, 0.20, 0.25, 1.90)) | decimate(faces=%d)%s | add(_lippenvol) | cut(_nasenloch) | cut(_nasenloch_r) | subsurf(levels=1)' % (KF, EARS[0]))
        def mirpl(n, d): return (np.array(n) * np.array([-1, 1, 1]), d)
        import re as _re
        def _pl(txt): return [([float(x) for x in m.group(1).split(',')], float(m.group(2))) for m in _re.finditer(r'bisect\(normal=\(([^)]*)\), offset=([-0-9.e]+)\)', txt)]
        for (name, bb, mg, planes, mirror_c, piv) in parts:
            cuts2, mc, pv, pl2_ = SKIN[name]
            TEILE.append(dict(name=name, planes=_pl(cuts2), pivot=[float(x) for x in piv]))
            if name.endswith('_l'):
                _pr = [mirpl(n, d) for (n, d) in pl2_] + [mirpl(n, d) for (n, d) in ISO.get(name, [])]
                TEILE.append(dict(name=name[:-2] + '_r', planes=[([float(x) for x in n], float(d)) for (n, d) in _pr], pivot=[-float(piv[0]), float(piv[1]), float(piv[2])]))
            if NAHTLOS: continue
            w('_s_%s = %s%s' % (name, '_glatt_k' if name in ('kopf', 'hals') else '_glatt', cuts2))
            if name == 'hals':
                # Hilfsteil: derselbe Hals aus dem Körpernetz (_glatt) – naht.py zieht den unteren Hals darauf,
                # damit der Rand exakt zum Rumpf passt, und entfernt das Hilfsteil danach aus der GLB
                w('hals_hilfe = _glatt%s | smooth(40)' % cuts2)
            if name.endswith('_l'):
                pr = [mirpl(n, d) for (n, d) in pl2_] + [mirpl(n, d) for (n, d) in ISO.get(name, [])]
                w('_s_%s_r = _glatt%s' % (name[:-2], ''.join(' | bisect(normal=(%s, %s, %s), offset=%s)' % (f(n[0]), f(n[1]), f(n[2]), f(d)) for (n, d) in pr)))
    w()
    w('# ======================================================= Augen, Nägel (eigene Teile, bewegen sich mit kopf/hand/fuss)')
    w('def augapfel(x) = sphere(0.0124, segs=32, rings=18) | mat("auge_weiss", color=(0.92, 0.90, 0.86), roughness=0.12) | move(x, -0.1365, 1.6695)')
    w('def iris(x) = sphere(0.01250, segs=48, rings=40) | bisect(normal=(0, 1, 0), offset=-0.011073) | mat("iris", color=(0.30, 0.22, 0.13), roughness=0.2) | move(x, -0.1365, 1.6695)')
    w('def pupille(x) = sphere(0.01256, segs=48, rings=80) | bisect(normal=(0, 1, 0), offset=-0.012329) | mat("pupille", color=(0.02, 0.02, 0.02), roughness=0.05) | move(x, -0.1365, 1.6695)')
    w('kopf_augen = [augapfel(0.034), iris(0.034), pupille(0.034), augapfel(-0.034), iris(-0.034), pupille(-0.034)] | smooth(60) | pivot((0, -0.017, 1.636))')
    nails = []
    for (k, p3, dirn, r, p2, kr) in hand_finger:
        # gewölbte Nagelschale wie bei den Zehen: Endglied (Röhre + Kuppe) um 0,6 mm aufgeweitet, auf die Nagelfläche beschnitten
        o = 0.0006
        Rn = np.stack([unit(np.cross(dors, dirn)), dors - np.dot(dors, dirn) * dirn, dirn], 1); Rn[:, 1] = unit(Rn[:, 1])
        e = euler(Rn)
        c = p3 + Rn[:, 1] * r * 0.95 - dirn * 0.0040
        nails.append('((sphere(1, segs=40, rings=24) | scale(%s, %s, %s) | move(%s, %s, %s)) | add(tube([%s, %s], r=%s))) | intersect(sphere(1, segs=32, rings=18) | scale(%s, %s, %s) | rot(%s, %s, %s) | move(%s, %s, %s))' % (
            f(kr[0] + o), f(kr[1] + o), f(kr[2] + o), f(p3[0]), f(p3[1]), f(p3[2]), P(p2), P(p3), f(r + o),
            f(r * 0.82), f(r * 0.55), f(r * 1.25), f(e[0]), f(e[1]), f(e[2]), f(c[0]), f(c[1]), f(c[2])))
    w('hand_l_naegel = [%s] | move(%s, %s, %s) | scale(%s, %s, %s) | move(%s, %s, %s) | nagel() | smooth(60) | pivot(%s)' % (
        ', '.join(nails), f(-W0[0]), f(-W0[1]), f(-W0[2]), f(HS), f(HS), f(HS), f(W0[0] + DX), f(W0[1]), f(W0[2]), P(wr)))
    tn = []
    for (i, tipc, dirn, r, tb, tm) in foot_toes:
        # gewölbte Nagelschale: Zehenglied (Röhre + Kuppe) um 0,8 mm aufgeweitet, auf die Nagelfläche beschnitten
        o = 0.0008
        kx, ky, kz = r * (1.14 if i == 0 else 1.05) + o, r * 1.0 + o, r * (0.80 if i == 0 else 0.88) + o
        c = tipc + np.array([0, 0, r * 0.95]) - dirn * 0.0040
        az = np.degrees(np.arctan2(dirn[0], -dirn[1]))
        tn.append('((sphere(1, segs=48, rings=28) | scale(%s, %s, %s) | move(%s, %s, %s)) | add(tube([%s, %s, %s], r=%s))) | intersect(sphere(1, segs=32, rings=18) | scale(%s, %s, %s) | rot(0, 0, %s) | move(%s, %s, %s))' % (
            f(kx), f(ky), f(kz), f(tipc[0]), f(tipc[1]), f(tipc[2]), P(tb), P(tm), P(tipc), f(r + o),
            f(r * 0.78), f(r * 0.85), f(r * 0.55), f(az), f(c[0]), f(c[1]), f(c[2])))
    w('fuss_l_naegel = [%s] | nagel() | smooth(60) | pivot(%s)' % (', '.join(tn), P(an)))
    # ------------------------------------------------ Griffhand links (Faust um den Bogengriff, Wunsch WAFFE)
    if not ONLYP or 'hand_l' in ONLYP:
        Gg = np.array([0.467, -0.280, 1.110]); ug = unit([0, -0.174, 0.985]); e1 = np.array([1.0, 0, 0]); e2 = unit(np.cross(ug, e1))
        if e2[1] < 0: e2 = -e2
        def gp(s1, s2, h): return Gg + s1 * e1 + s2 * e2 + h * ug
        def rot2(a): return np.array([np.cos(np.radians(a)), np.sin(np.radians(a))])
        W0g = np.array([0.466, -0.190, 1.147])
        L = []
        L.append('_unterarm | intersect(bx(0.40, -0.26, 1.08, 0.53, -0.14, 1.22)) | haut()')
        L.append('smooth_add(_handgelenk | haut(), 0.012, voxel_size=0.0005)')
        grip_fingers = []
        # Fingerketten per Suche so gelegt, dass jeder Punkt >= 1,8 mm außerhalb des Griff-Querschnitts bleibt
        for (k, h, Ls, rf, bends, sM, a0) in [('index', 0.0355, (0.044, 0.026, 0.020), 0.0082, (80, 25), -0.0225, 195.0),
                                      ('middle', 0.0122, (0.047, 0.028, 0.021), 0.0082, (85, 25), -0.0225, 195.0),
                                      ('ring', -0.0110, (0.044, 0.027, 0.020), 0.0078, (85, 25), -0.0225, 195.0),
                                      ('pinky', -0.0325, (0.036, 0.022, 0.018), 0.0070, (70, 25), -0.0175, 205.0)]:
            s = np.array([0.028, sM]); ang = a0
            pts2 = [s.copy()]
            for i, Lk in enumerate(Ls):
                s = s + Lk * rot2(ang); pts2.append(s.copy())
                if i < 2: ang -= bends[i]
            P3 = [gp(p[0], p[1], h) for p in pts2]
            M = P3[0]
            # Mittelhandknochen vom Handgelenk zum Grundgelenk
            base = W0g + unit(M - W0g) * 0.020 + ug * (h * 0.35) + e1 * 0.004
            Mo = M + e1 * 0.004
            L.append('smooth_add(tube(nurbs([%s], segs=8), r=%s) | haut(), 0.006, voxel_size=0.0005)' % (
                ', '.join('(%s, %s, %s)' % (f(q[0]), f(q[1]), f(q[2])) for q in [base, (base + Mo) / 2 + e1 * 0.002, Mo]), f(rf * 1.10)))
            for i in range(3):
                rr = rf * (1.0, 0.92, 0.82)[i]
                L.append('smooth_add(tube(nurbs([(%s, %s, %s), (%s, %s, %s)], segs=4), r=%s) | haut(), 0.0025, voxel_size=0.0005)' % (
                    f(P3[i][0]), f(P3[i][1]), f(P3[i][2]), f(P3[i + 1][0]), f(P3[i + 1][1]), f(P3[i + 1][2]), f(rr)))
            # Knöchel (Grundgelenk, Handrücken-Seite nach außen)
            out = unit(M - (Gg + h * ug)); kn = M + out * 0.004
            L.append('smooth_add(sphere(%s, segs=20, rings=12) | move(%s, %s, %s) | haut(), 0.004, voxel_size=0.0005)' % (f(rf * 1.05), f(kn[0]), f(kn[1]), f(kn[2])))
            L.append('smooth_add(sphere(%s, segs=16, rings=10) | move(%s, %s, %s) | haut(), 0.002, voxel_size=0.0005)' % (f(rf * 0.82), f(P3[3][0]), f(P3[3][1]), f(P3[3][2])))
            grip_fingers.append((k, P3))
        # Daumen quer vor dem Griff
        th3 = [np.array(v) for v in [(0.476, -0.222, 1.150), (0.501, -0.284, 1.153), (0.486, -0.320, 1.150), (0.462, -0.331, 1.146)]]
        for i, rr in enumerate([0.0115, 0.0098, 0.0086]):
            L.append('smooth_add(tube(nurbs([(%s, %s, %s), (%s, %s, %s)], segs=4), r=%s) | haut(), %s, voxel_size=0.0005)' % (
                f(th3[i][0]), f(th3[i][1]), f(th3[i][2]), f(th3[i + 1][0]), f(th3[i + 1][1]), f(th3[i + 1][2]), f(rr), f(0.006 if i == 0 else 0.003)))
        L.append('smooth_add(sphere(0.0086, segs=16, rings=10) | move(0.462, -0.331, 1.146) | haut(), 0.002, voxel_size=0.0005)')
        # Handballen/Handfläche als flaches Polster zwischen Handgelenk und Fingerwurzeln
        pc = W0g * 0.62 + gp(0.030, -0.006, 0.0) * 0.38 + e1 * 0.008
        R = np.stack([ug, unit(gp(0.030, -0.006, 0.0) - W0g), e1], 1); R[:, 1] = unit(R[:, 1] - np.dot(R[:, 1], ug) * ug); R[:, 2] = unit(np.cross(R[:, 0], R[:, 1]))
        ea = euler(R)
        L.append('smooth_add(sphere(1, segs=32, rings=18) | scale(0.034, 0.036, 0.0120) | rot(%s, %s, %s) | move(%s, %s, %s) | haut(), 0.012, voxel_size=0.0005)' % (
            f(ea[0]), f(ea[1]), f(ea[2]), f(pc[0]), f(pc[1]), f(pc[2])))
        w('# --- Griffhand (eigene Region, Faust um den Bogengriff G=(0.467,-0.280,1.110), u 10 Grad nach vorn)')
        w('_h_griff = ' + L[0])
        for l in L[1:]: w('  | ' + l)
        nWR = -WR[0]; dWR = -WR[1]
        w('_s_griff = _h_griff | decimate(faces=1900) | subsurf(levels=1) | bisect(normal=(%s, %s, %s), offset=%s)' % (f(nWR[0]), f(nWR[1]), f(nWR[2]), f(dWR)))
        GRIFF[0] = True
    w()
    w('# ======================================================= Teile (Dreiecksbudget per decimate)')
    TARGET = {'kopf': 5800, 'hals': 520, 'rumpf': 1900, 'becken': 1060, 'oberarm_l': 560, 'unterarm_l': 470, 'hand_l': 1850,
              'oberschenkel_l': 750, 'unterschenkel_l': 600, 'fuss_l': 1050}
    CF = DATEN + '/counts.json'
    counts = json.load(open(CF)) if os.path.exists(CF) else {}
    RATIO = {k: min(1.0, max(0.01, TARGET[k] / counts[k])) if k in counts else 0.2 for k in TARGET}
    json.dump(RATIO, open(DATEN + '/ratio_used.json', 'w'))
    if NAHTLOS: json.dump(TEILE, open(DATEN + '/teile.json', 'w'), indent=1)
    if not NAHTLOS and any(pp[0] == 'kopf' for pp in parts):
        w('# Lippenrot: Hautstück im Lippenumriss, 0,3 mm nach außen versetzt, eigenes Material')
        # Lippen aus der Gesichtshaut selbst geschnitten (bündiger Rand, keine aufgelegte Schale mit Kante)
        w('_lippen = _s_kopf | intersect(_lippenform) | cut(_mundspalte) | lippe()')
        w('_nasenloecher = _s_kopf | intersect([_nasenloch | move(-0.0062, 0.166, -1.6188) | scale(1.35, 1.25, 1.6) | move(0.0062, -0.166, 1.6188), _nasenloch_r | move(0.0062, 0.166, -1.6188) | scale(1.35, 1.25, 1.6) | move(-0.0062, -0.166, 1.6188)]) | mat("nasenloch", color=(0.22, 0.10, 0.09), roughness=0.7)')
        w('_mundlinie = _s_kopf | intersect(_lippenform) | intersect(_mundspalte) | mat("mundspalte", color=(0.30, 0.12, 0.11), roughness=0.6)')
    for (name, bb, mg, planes, mirror_c, piv) in parts:
        if NAHTLOS: break
        if name == 'kopf':
            w('kopf = [_s_kopf | cut(_lippenform) | cut(_nasenloch | move(-0.0062, 0.166, -1.6188) | scale(1.35, 1.25, 1.6) | move(0.0062, -0.166, 1.6188)) | cut(_nasenloch_r | move(0.0062, 0.166, -1.6188) | scale(1.35, 1.25, 1.6) | move(-0.0062, -0.166, 1.6188)), _lippen, _mundlinie, _nasenloecher] | smooth(50) | pivot(%s)' % P(piv))
            continue
        w('%s = _s_%s | smooth(%d) | pivot(%s)' % (name, name, 50 if name in ('kopf', 'hand_l', 'fuss_l') else 40, P(piv)))
    if GRIFF[0]: w('hand_l_griff = _s_griff | smooth(50) | pivot(%s)' % P(wr))
    for (name, bb, mg, planes, mirror_c, piv) in parts:
        if ONLYP or NAHTLOS: break
        if name.endswith('_l'):
            rn = name[:-2] + '_r'
            w('%s = _s_%s | smooth(%d) | pivot((%s, %s, %s))' % (rn, rn, 50 if name in ('hand_l', 'fuss_l') else 40, f(-piv[0]), f(piv[1]), f(piv[2])))
    if ONLYP: return
    w('hand_r_naegel = hand_l_naegel | scale(-1, 1, 1) | pivot((%s, %s, %s))' % (f(-wr[0]), f(wr[1]), f(wr[2])))
    w('fuss_r_naegel = fuss_l_naegel | scale(-1, 1, 1) | pivot((%s, %s, %s))' % (f(-an[0]), f(an[1]), f(an[2])))
