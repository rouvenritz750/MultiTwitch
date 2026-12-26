import os
import sys
from lib import *
import lib, re

def wams_oben(name='wams', off0=0.008, offa0=0.008, falt=1.0, bausch=1.0, stepp_t=None, stepp_a=None, aermel='aermel', hals=(0.083, 0.075), p='', z0=0.965, aermel_weite=0.005, unter_guertel=True, aermel_kuerzer=0.016, hemd=True, kappe_z=None, saum_ebene=None):
    """Rumpf + Ärmel als glattes SDF-Stück, in Knochenteile geschnitten. Gibt Karten zurück."""
    global rng
    rng = lib.rng
    _start = len(lib.out)
    zs, RB, fr_r, th_r = rumpf_karte(z0, 1.62, 0.006, 80)
    S, TH = np.meshgrid(zs, th_r, indexing='ij')
    rbar = 0.14
    off = np.full(RB.shape, off0)
    off += bausch * 0.009 * smoothstep(1.02, 1.05, S) * (1 - smoothstep(1.06, 1.16, S))   # Bausch über dem Gürtel
    off -= (0.0065 if unter_guertel else 0) * (1 - smoothstep(0.995, 1.022, S))                              # unter dem Gürtel straff
    off += bausch * 0.004 * np.exp(-((S - 1.045) / 0.014) ** 2)                            # Überhang über den Gürtel
    F = np.zeros(RB.shape)
    # Bauschfalten über dem Gürtel (unregelmäßig)
    for k in range(17):
        t0 = 2 * np.pi * (k + rng.uniform(-0.3, 0.3)) / 17
        top = 1.08 + rng.uniform(0, 0.05)
        F += bausch * falt * falte(S, TH, rbar, [(1.026 + 0.007 * np.sin(t0), t0), (top, t0 + rng.uniform(-0.12, 0.12))], rng.uniform(0.006, 0.009), 0.013, 'welle', 0.2)
    # Seitenfalten unter der Achsel (radial von der Achsel nach unten)
    for side in (0.0, np.pi):
        for k in range(3):
            a = side + (k - 1) * 0.22
            F += falt * falte(S, TH, rbar, [(1.33, side + (k - 1) * 0.05), (1.17, a)], 0.005, 0.012, 'welle', 0.35)
    # Zugfalten Brust (von Achsel diagonal zur Mitte)
    for sgn in (1, -1):
        base = 3 * np.pi / 2
        for k in range(2):
            F += falt * falte(S, TH, rbar, [(1.31 - k * 0.04, base + sgn * 0.95), (1.20 - k * 0.04, base + sgn * 0.35)], 0.004, 0.013, 'welle', 0.4)
    # Rücken: Längsfalten von den Schulterblättern
    for k, a in enumerate((np.pi / 2 - 0.45, np.pi / 2 + 0.05, np.pi / 2 + 0.5)):
        F += falt * falte(S, TH, rbar, [(1.36, a), (1.08, a + rng.uniform(-0.08, 0.08))], 0.005, 0.015, 'welle', 0.35)
    if stepp_t is not None: F = F + stepp_t(S, TH)
    R_WAMS_T = RB + off + F
    P_wt = mess.gitter(fr_r, th_r, R_WAMS_T)
    emit("_wt = " + fac(*werk.tube_mesh(P_wt)))

    # Ärmel (links), Achse Schulter-Ellbogen-Handgelenk, theta 0 = oben, 90 = vorn
    A_arm, ss_a, RA, fr_a, th_a = glied_karte(['oberarm_l', 'unterarm_l', 'rumpf'], [SCH, ELL, HG], -0.035, 0.0, 0.005, 56)
    s_e = np.linalg.norm(ELL - SCH); s_w = s_e + np.linalg.norm(HG - ELL)
    A_arm, ss_a, RA, fr_a, th_a = glied_karte(['oberarm_l', 'unterarm_l', 'hand_l'], [SCH, ELL, HG], -0.03, s_w - aermel_kuerzer, 0.005, 56)
    Sa, THa = np.meshgrid(ss_a, th_a, indexing='ij')
    ra = 0.045
    offa = offa0 + aermel_weite * smoothstep(s_e - 0.05, s_w - 0.02, Sa)
    Fa = np.zeros(RA.shape)
    # Ellbogen innen: strahlenförmige Falten
    for k, (da, ln) in enumerate([(-0.5, 0.05), (-0.15, 0.06), (0.2, 0.055), (0.55, 0.045)]):
        c = np.deg2rad(100)
        Fa += falt * falte(Sa, THa, ra, [(s_e - 0.005 + 0.004 * k, c + da * 0.6), (s_e - ln * 0.5, c + da * 1.4), (s_e - ln, c + da * 1.9)], 0.0055, 0.008, 'welle', 0.25)
        Fa += falt * falte(Sa, THa, ra, [(s_e + 0.005, c + da * 0.6), (s_e + ln * 0.6, c + da * 1.5)], 0.0045, 0.008, 'welle', 0.3)
    # Stauchfalten am Handgelenk
    for k in range(3):
        s0 = s_w - 0.025 - 0.028 * k
        tilt = rng.uniform(-0.01, 0.01)
        pts = [(s0 + tilt * np.sin(t), t) for t in np.linspace(0, 2 * np.pi, 13)]
        Fa += falt * falte(Sa, THa, ra, pts, 0.0045 - 0.0008 * k, 0.0075, 'welle', 0.0)
    # Oberarm: zwei Drehfalten aus der Achsel
    for k in range(2):
        Fa += falt * falte(Sa, THa, ra, [(0.04 + 0.03 * k, np.pi + 0.2), (0.12 + 0.03 * k, np.pi + 0.9)], 0.0045, 0.010, 'welle', 0.3)
    if stepp_a is not None: Fa = Fa + stepp_a(Sa, THa, s_e, s_w)
    R_ARM = RA + offa + Fa
    P_al = mess.gitter(fr_a, th_a, R_ARM)
    emit("_al = " + fac(*werk.tube_mesh(P_al)))
    if stepp_a is not None and getattr(stepp_a, 'n', 0):
        nn_ = stepp_a.n; tubes = []
        i_a = np.searchsorted(ss_a, 0.02); i_b = np.searchsorted(ss_a, s_w - aermel_kuerzer - 0.012)
        for k in range(nn_):
            tk = 2 * np.pi * k / nn_
            j = int(np.argmin(np.abs(np.angle(np.exp(1j * (th_a - tk))))))
            pts = []
            for i in range(i_a, i_b, 3):
                pq, d_, u_, v_ = fr_a[i]
                pts.append(pq + (R_ARM[i, j] + 0.0012) * (np.cos(th_a[j]) * u_ + np.sin(th_a[j]) * v_))
            tubes.append("tube(%s, r=0.0008, segs=5)" % pl(pts))
        emit("_naehte_a = [%s]" % ", ".join(tubes))
    if hemd:
        Ah_, ssh, RH, frh, thh = glied_karte(['unterarm_l', 'hand_l'], [SCH, ELL, HG], s_w - aermel_kuerzer - 0.03, s_w - 0.004, 0.003, 48)
        RH = RH + 0.0032 + 0.0012 * np.sin(7 * thh[None, :] + 1.0)
        Vh_, Fh_ = werk.schale(mess.gitter(frh, thh, RH), 0.002)
        emit("unterarm_l_hemd = " + fac(Vh_, Fh_) + " | " + MAT['leinen'] + " | smooth(60)")
        emit("unterarm_r_hemd = unterarm_l_hemd | scale(-1, 1, 1)")
    emit("_ar = _al | scale(-1, 1, 1)")
    # Halsausschnitt (abgeschrägter Zylinder) und Armlochnaht
    emit("_hals_aus = loft([(0, %s), (0.25, %s)]) | rot(%.2f, 0, 0) | move(0, %.4f, %.4f)" % (
        pl([(hals[0] * np.cos(t), hals[1] * np.sin(t)) for t in np.linspace(0, 2 * np.pi, 40, endpoint=False)]),
        pl([((hals[0] + 0.017) * np.cos(t), (hals[1] + 0.015) * np.sin(t)) for t in np.linspace(0, 2 * np.pi, 40, endpoint=False)]),
        -20.0, YC - 0.012, 1.485))
    # Armlochnaht: Ring auf der Ärmelfläche bei s=0.012
    k0 = np.argmin(np.abs(ss_a - 0.012))
    ring = P_al[k0]
    emit("_naht_l = tube(%s, r=0.0016)" % pl(np.vstack([ring, ring[:1]])))
    emit("_naht_r = _naht_l | scale(-1, 1, 1)")
    emit("_w1 = _wt | smooth_add(_al, 0.022, voxel_size=0.0034) | smooth_add(_ar, 0.022, voxel_size=0.0034)")
    emit("_w2 = _w1 | smooth_cut(_hals_aus, 0.008, voxel_size=0.0034)")
    emit("_wams = _w2 | smooth_cut(_naht_l, 0.0015, voxel_size=0.0034) | smooth_cut(_naht_r, 0.0015, voxel_size=0.0034) | " + MAT[name])
    cS, nS = EB['schulter']; cE, nE = EB['ellbogen']
    cSr, nSr = cS * [-1, 1, 1], nS * [-1, 1, 1]
    cEr, nEr = cE * [-1, 1, 1], nE * [-1, 1, 1]
    kap = "" if kappe_z is None else " | bisect(normal=(0,0,1), offset=%.4f)" % kappe_z
    if saum_ebene is not None:
        # unterer Saum folgt dem Gürtel (z - k*(y-YC) > c) und liegt ganz unter dem Gürtel
        c_, k_ = saum_ebene; nn_ = np.hypot(1.0, k_)
        kap += " | bisect(normal=(0,%.5f,%.5f), offset=%.5f)" % (k_ / nn_, -1 / nn_, (-c_ + k_ * YC) / nn_)
    emit("rumpf_%s" % name + " = _wams | %s | %s%s | smooth(60)" % (bis(cS, nS, False), bis(cSr, nSr, False), kap))
    emit("oberarm_l_%s" % aermel + " = _wams | %s | %s | smooth(60)" % (bis(cS, nS, True), bis(cE, nE, False)))
    emit("unterarm_l_%s" % aermel + " = _wams | %s | %s | smooth(60)" % (bis(cS, nS, True), bis(cE, nE, True)))
    emit("oberarm_r_%s" % aermel + " = _wams | %s | %s | smooth(60)" % (bis(cSr, nSr, True), bis(cEr, nEr, False)))
    emit("unterarm_r_%s" % aermel + " = _wams | %s | %s | smooth(60)" % (bis(cSr, nSr, True), bis(cEr, nEr, True)))
    if stepp_a is not None and getattr(stepp_a, 'n', 0):
        nm = MAT.get('naht', MAT[name])
        emit("oberarm_l_%s_naehte = _naehte_a | %s | %s | %s | smooth(40)" % (aermel, bis(cS, nS, True), bis(cE, nE, False), nm))
        emit("unterarm_l_%s_naehte = _naehte_a | %s | %s | %s | smooth(40)" % (aermel, bis(cS, nS, True), bis(cE, nE, True), nm))
        emit("oberarm_r_%s_naehte = oberarm_l_%s_naehte | scale(-1, 1, 1)" % (aermel, aermel))
        emit("unterarm_r_%s_naehte = unterarm_l_%s_naehte | scale(-1, 1, 1)" % (aermel, aermel))


    names = ['_wams', '_naht_l', '_naht_r', '_hals_aus', '_wt', '_al', '_ar', '_w1', '_w2']
    for i in range(_start, len(lib.out)):
        l = lib.out[i]
        for v in names: l = re.sub(r'(?<![A-Za-z0-9_])' + v + r'(?![A-Za-z0-9_])', '_' + p + v[1:], l)
        lib.out[i] = l
    return dict(zs=zs, RB=RB, R=R_WAMS_T, fr=fr_r, th=th_r, P=P_wt, arm=(A_arm, ss_a, RA, R_ARM, fr_a, th_a, P_al), s_e=s_e, s_w=s_w)

def rock(z_top, z_hem, ease0, flare, pleat, nt=120, dz=0.006, hem_wave=0.012, t=0.005, k_low=11, top_tilt=0.007, stepp=0, stepp_tiefe=0.005):
    TRk = mess.tris('becken', 'oberschenkel_l', 'oberschenkel_r', 'rumpf')
    zz = np.arange(z_hem - 0.03, z_top + top_tilt + 1e-9, dz)[::-1]  # oben -> unten
    R, fr, th = mess.schnitt_karte(TRk, A_RUMPF, zz, nt)
    R = mess.fill(R)
    # Hülle je Ring (Stoff spannt zwischen den Beinen)
    for i in range(len(zz)):
        lam = 1 - smoothstep(0.88, 0.98, zz[i])
        H = mess.hull_r(th, R[i])
        R[i] = R[i] + lam * (H - R[i]) * 1.0 + (1 - lam) * 0.5 * (H - R[i])
    R = mess.schliessen(R, 2, 3, 4)
    R2 = mess.gauss1(mess.gauss1(R, 5, 0, False), 2.5, 1, True)
    R = np.maximum(R2, R - 0.002)
    R = mess.gauss1(R, 2, 0, False)
    Z, TH = np.meshgrid(zz, th, indexing='ij')
    u = np.clip((z_top - Z) / (z_top - z_hem), 0, 1.2)
    phase = k_low * TH + 0.9 * np.sin(3 * TH + 1.3) + 0.6 * np.sin(5 * TH + 0.4) + 0.4 * np.sin(2 * TH + 2.0)
    phase2 = 2 * k_low * TH + 1.1 * np.sin(4 * TH + 0.2) + 0.7 * np.sin(7 * TH + 1.9)
    fold = pleat * (u ** 1.3) * np.sin(phase) + 0.0035 * (1 - smoothstep(0, 0.35, u)) * np.sin(phase2)
    # leicht mehr Weite seitlich/hinten
    Rr = R + ease0 + flare * u ** 1.6 * (1 + 0.25 * np.cos(2 * TH)) + fold
    if stepp: Rr = Rr + stepp_tiefe * (np.abs(np.sin(stepp * TH / 2)) ** 0.45 - 1) + stepp_tiefe * (np.abs(np.sin(np.pi * (z_top - Z) / 0.09)) ** 0.5 - 1) * 0.5
    P = mess.gitter(fr, th, Rr)
    # Saum: z_hem(theta) leicht unregelmäßig, Zeilen auf Saumhöhe stauchen
    hem = z_hem + hem_wave * np.sin(2 * th + 0.5) * 0.5 + 0.004 * np.sin(phase[0])
    rows = []
    n_out = 60
    for i in range(n_out):
        f = i / (n_out - 1)
        zt_ = z_top + top_tilt * np.sin(th)
        zrow = zt_ + f * (hem - zt_)   # je Spalte
        # Punkt je Spalte durch Interpolation in z
        row = np.zeros((nt, 3))
        for j in range(nt):
            zc = zrow[j]
            k = np.clip(np.searchsorted(-zz, -zc) - 1, 0, len(zz) - 2)
            w = (zz[k] - zc) / (zz[k] - zz[k + 1])
            row[j] = P[k, j] * (1 - w) + P[k + 1, j] * w
        rows.append(row)
    G = np.array(rows)
    # Außen nach Normale: Gitter läuft s abwärts -> Normale umdrehen
    V, Fc = werk.schale(G, t, aussen_sign=-1.0)
    return V, Fc, G


# =====================================================================
# BEINE
# =====================================================================
BEIN_ACHSE = [HUE + (HUE - KNIE) * 0.12, HUE, KNIE, KNOE, KNOE + (KNOE - KNIE) * 0.1]
S_KNIE = np.linalg.norm(BEIN_ACHSE[1] - BEIN_ACHSE[0]) + np.linalg.norm(KNIE - HUE)

def bein_karte(s0, s1, ds, nt, teile=('oberschenkel_l', 'unterschenkel_l')):
    return glied_karte(list(teile), BEIN_ACHSE, s0, s1, ds, nt, up=(0, -1, 0), sig=1.6)

def s_bei_z(A, z):
    ss = np.linspace(0, A.len, 400); zz = np.array([A.at(s)[0][2] for s in ss])
    return float(np.interp(-z, -zz, ss))

def hose(name='hose', z_unten=0.16, off=0.0035, nt=48):
    A, ss, R, fr, th = bein_karte(0.08, 0, 0.006, nt)
    s_end = s_bei_z(A, z_unten)
    A, ss, R, fr, th = bein_karte(0.075, s_end, 0.006, nt)
    S, TH = np.meshgrid(ss, th, indexing='ij'); rb = 0.06
    F = np.zeros(R.shape)
    # Kniekehle: quer liegende Knitter
    for k in range(4):
        s0 = S_KNIE - 0.03 + 0.017 * k
        F += falte(S, TH, rb, [(s0 + 0.004 * np.sin(k), np.pi - 0.9), (s0, np.pi), (s0 - 0.004, np.pi + 0.9)], 0.0022, 0.005, 'welle', 0.3)
    # vorn am Knie leichte Beule, Oberschenkel zwei lange Zugfalten zum Schritt
    F += 0.0015 * np.exp(-((S - S_KNIE + 0.01) / 0.03) ** 2) * np.exp(-((np.angle(np.exp(1j * TH))) / 0.6) ** 2)
    for k in range(2):
        F += falte(S, TH, rb, [(0.12 + 0.05 * k, np.pi / 2 + 0.2), (0.28 + 0.05 * k, np.pi / 2 - 0.5)], 0.0016, 0.007, 'welle', 0.3)
    P = mess.gitter(fr, th, R + off + F)
    emit("_hose_l = " + fac(*werk.tube_mesh(P)) + " | " + MAT[name])
    cK, nK = EB['knie']; cKr, nKr = cK * [-1, 1, 1], nK * [-1, 1, 1]
    emit("oberschenkel_l_%s = _hose_l | %s | smooth(60)" % (name, bis(cK, nK, False)))
    emit("unterschenkel_l_%s = _hose_l | %s | smooth(60)" % (name, bis(cK, nK, True)))
    emit("_hose_r = _hose_l | scale(-1, 1, 1)")
    emit("oberschenkel_r_%s = _hose_r | %s | smooth(60)" % (name, bis(cKr, nKr, False)))
    emit("unterschenkel_r_%s = _hose_r | %s | smooth(60)" % (name, bis(cKr, nKr, True)))
    return A, ss, R + off + F, fr, th

def gamaschen(z_oben=0.415, z_unten=0.098, nt=56, p=0.046, h=0.0034):
    A, ss, R, fr, th = bein_karte(0.3, 0.9, 0.003, nt)
    s0 = s_bei_z(A, z_oben); s1 = s_bei_z(A, z_unten)
    A, ss, R, fr, th = bein_karte(s0, s1, 0.003, nt, teile=('unterschenkel_l', 'fuss_l'))
    S, TH = np.meshgrid(ss, th, indexing='ij')
    phi = (s1 - S) / p + TH / (2 * np.pi)
    saw = phi - np.floor(phi)
    f = h * (smoothstep(0.0, 0.2, saw) - 0.6 * saw)
    # unten über den Schuh gezogen, oben enger
    off = 0.0075 + 0.001 * smoothstep(s1 - 0.05, s1, S) - 0.001 * smoothstep(s0 + 0.03, s0, S)
    P = mess.gitter(fr, th, R + off + f)
    emit("unterschenkel_l_gamasche = " + fac(*werk.tube_mesh(P)) + " | " + MAT['gamasche'] + " | smooth(50)")
    # Bindeschnur oben: zwei Windungen + Knoten + Enden
    ring = []
    for k in range(int(2.2 * nt)):
        tt = k / nt * 2 * np.pi; sk = s0 + 0.012 + 0.011 * (k / nt)
        i = np.argmin(np.abs(ss - sk)); j = k % nt
        p_, d, u, v = fr[i]
        rr = R[i, j] + off[i, j] + 0.6 * h + 0.0013
        ring.append(p_ + rr * (np.cos(th[j]) * u + np.sin(th[j]) * v))
    ring = np.array(ring)
    emit("_schnur_l = tube(%s, r=0.0021)" % pl(ring[::2]))
    # Knoten außen (theta ~ 270 = außen) und zwei hängende Enden
    j = int(nt * 0.75); i = np.argmin(np.abs(ss - (s0 + 0.03)))
    p_, d, u, v = fr[i]; nn = np.cos(th[j]) * u + np.sin(th[j]) * v
    kp = p_ + (R[i, j] + off[i, j] + 0.006) * nn
    e1 = [kp, kp + 0.02 * d + 0.004 * nn, kp + 0.045 * d + 0.006 * nn + 0.006 * v]
    e2 = [kp, kp + 0.018 * d + 0.004 * nn - 0.008 * u, kp + 0.038 * d + 0.005 * nn - 0.014 * u]
    emit("_knoten_l = sphere(0.0048, segs=12, rings=8) | scale(1.2, 1, 0.9) | move(%s, %s, %s)" % tuple(f4(c) for c in kp))
    emit("unterschenkel_l_gamasche_schnur = [_schnur_l, _knoten_l, tube(%s, r=0.002), tube(%s, r=0.002)] | %s | smooth(50)" % (pl(e1), pl(e2), MAT['gamasche_dunkel']))
    emit("unterschenkel_r_gamasche = unterschenkel_l_gamasche | scale(-1, 1, 1)")
    emit("unterschenkel_r_gamasche_schnur = unterschenkel_l_gamasche_schnur | scale(-1, 1, 1)")

def schuhe(z_oben=0.122, name='schuh', spitz=0.016, off=0.0055, sohle=-0.006, teile=True, riemen=True):
    TRf = mess.tris('fuss_l')
    ys = np.arange(0.062, -0.215, -0.004)
    xc = []; a_ = []; zt = []
    for y in ys:
        P = mess.scheiben_punkte(TRf, np.array([0, 1.0, 0]), y)
        P = P[P[:, 2] < 0.085] if len(P) else P
        if len(P) < 3: xc.append(np.nan); a_.append(np.nan); zt.append(np.nan); continue
        xc.append((P[:, 0].min() + P[:, 0].max()) / 2); a_.append((P[:, 0].max() - P[:, 0].min()) / 2); zt.append(P[:, 2].max())
    xc, a_, zt = map(np.array, (xc, a_, zt))
    ok = ~np.isnan(a_); i0 = np.argmax(ok); i1 = len(ok) - np.argmax(ok[::-1]) - 1
    ys, xc, a_, zt = ys[i0:i1 + 1], xc[i0:i1 + 1], a_[i0:i1 + 1], zt[i0:i1 + 1]
    # Zehenbereich: Breite/Höhe nur noch monoton fallend (Leisten statt Zehen)
    n = len(ys)
    a_ = np.array([a_[max(0, i - 3):i + 4].max() for i in range(n)])
    zt = np.array([zt[max(0, i - 2):i + 3].max() for i in range(n)])
    h0 = int(n * 0.55)
    for i in range(h0, n):
        a_[i] = a_[i:].max(); zt[i] = zt[i:].max()
    xc = np.array([(xc[max(0, i - 3):i + 4] - a_[max(0, i - 3):i + 4]).min() / 2 + (xc[max(0, i - 3):i + 4] + a_[max(0, i - 3):i + 4]).max() / 2 for i in range(n)])
    g = lambda v, s=1.5: mess.gauss1(v[:, None], s, 0, False)[:, 0]
    xc, a_, zt = g(xc, 3.5), g(a_, 2.5), g(zt, 3.0)
    # Spitze anhängen
    k = int(spitz / 0.004) + 3
    yt = ys[-1] - np.arange(1, k + 1) * 0.004
    u = np.arange(1, k + 1) / k
    ys = np.concatenate([ys, yt]); xc = np.concatenate([xc, xc[-1] - 0.002 * u])
    a_ = np.concatenate([a_, a_[-1] * np.sqrt(np.clip(1 - u ** 2.4, 0, 1)) + 0.002 * (1 - u)])
    zt = np.concatenate([zt, zt[-1] - (zt[-1] - 0.012) * u ** 1.5])
    # Ferse runden
    hk = 5; uh = np.arange(hk, 0, -1) / hk
    ys = np.concatenate([ys[0] + uh * 0.012, ys]); xc = np.concatenate([np.full(hk, xc[0]), xc])
    a_ = np.concatenate([a_[0] * np.sqrt(np.clip(1 - uh ** 2, 0.04, 1)), a_]); zt = np.concatenate([zt[0] - 0.02 * uh ** 2, zt])
    nt = 48; ph = np.linspace(0, 2 * np.pi, nt, endpoint=False)
    rows = []
    for y, x0, a, z1 in zip(ys, xc, a_, zt):
        a = a + off; zb = sohle; zm = (z1 + off + zb) / 2; b = (z1 + off - zb) / 2
        c, s_ = np.cos(ph), np.sin(ph)
        ex = np.where(s_ < 0, 0.30, 0.8)  # unten kastiger
        px = x0 + a * np.sign(c) * np.abs(c) ** ex
        pz = zm + b * np.sign(s_) * np.abs(s_) ** np.where(s_ < 0, 0.30, 0.9)
        rows.append(np.stack([px, np.full(nt, y), pz], 1))
    P = np.array(rows)
    emit("_fuss = " + fac(*werk.tube_mesh(P)))
    # Knöchelröhre
    Ak = mess.Achse([(0.236, 0.004, 0.0), (0.236, 0.004, 0.3)], up=(1, 0, 0))
    zk = np.arange(0.070, z_oben + 0.012, 0.004)
    Rk, frk, thk = mess.schnitt_karte(mess.tris('fuss_l', 'unterschenkel_l'), Ak, zk, 48)
    Rk = mess.fill(Rk); Rk = mess.schliessen(Rk, 1.5, 1.5, 3)
    offk = off + (0.0075 if riemen else 0.0) * smoothstep(0.085, 0.11, zk)[:, None]
    emit("_knoechel = " + fac(*werk.tube_mesh(mess.gitter(frk, thk, Rk + offk))))
    if not teile:
        emit("_schuh = _fuss | smooth_add(_knoechel, 0.018, voxel_size=0.0028) | bisect(normal=(0,0,1), offset=%.4f) | bisect(normal=(0,0,-1), offset=0.006)" % z_oben)
        return
    # Riemen mit Knebel um den Knöchel
    iz = np.argmin(np.abs(zk - 0.094)); p_, d_, u_, v_ = frk[iz]
    rr = Rk[iz] + offk[iz] + 0.0032
    rr = mess.gauss1(rr[None], 2, 1, True)[0]
    ring = p_ + rr[:, None] * (np.cos(thk)[:, None] * u_ + np.sin(thk)[:, None] * v_)
    nrm = np.cos(thk)[:, None] * u_ + np.sin(thk)[:, None] * v_
    ring = ring + np.array([0, 0, 1.0]) * (0.012 * np.clip(-np.sin(thk), 0, 1) ** 2)[:, None]   # vorn über den Spann höher
    emit("fuss_l_%s_riemen = " % name + fac(*werk.band(ring, nrm, 0.011, 0.003, closed=True)) + " | " + MAT['sohle'] + " | smooth(40)")
    jk = 0; kp = ring[jk] + nrm[jk] * 0.004
    emit("fuss_l_%s_knebel = cyl(0.0035, 0.016, segs=12, at=(%s, %s, %s)) | %s | smooth(40)" % (name, f4(kp[0]), f4(kp[1]), f4(kp[2]), MAT['gurt_kante']))
    emit("fuss_r_%s_riemen = fuss_l_%s_riemen | scale(-1, 1, 1)" % (name, name))
    emit("fuss_r_%s_knebel = fuss_l_%s_knebel | scale(-1, 1, 1)" % (name, name))
    emit("_schuh = _fuss | smooth_add(_knoechel, 0.018, voxel_size=0.0028) | bisect(normal=(0,0,1), offset=%.4f) | bisect(normal=(0,0,-1), offset=0.006)" % z_oben)
    emit("fuss_l_%s = _schuh | bisect(normal=(0,0,-1), offset=-0.0045) | %s | smooth(55)" % (name, MAT['schuh']))
    emit("fuss_l_sohle = _schuh | bisect(normal=(0,0,1), offset=0.0075) | %s | smooth(55)" % MAT['sohle'])
    emit("fuss_r_%s = fuss_l_%s | scale(-1, 1, 1)" % (name, name))
    emit("fuss_r_sohle = fuss_l_sohle | scale(-1, 1, 1)")

# =====================================================================
# GÜRTEL mit Schnalle, Zunge, Riemenende
# =====================================================================
def polar_max(punkte_listen, z0, z1, th):
    """größter Radius (um Rumpfachse) je Winkel aus Punktwolken im Höhenband."""
    nt = len(th); r = np.zeros(nt)
    for P in punkte_listen:
        P = P.reshape(-1, 3); P = P[(P[:, 2] >= z0) & (P[:, 2] <= z1)]
        a = np.mod(np.arctan2(P[:, 1] - YC, P[:, 0]), 2 * np.pi); rr = np.hypot(P[:, 0], P[:, 1] - YC)
        j = np.minimum((a / (2 * np.pi) * nt).astype(int), nt - 1)
        np.maximum.at(r, j, rr)
    r = mess.fill(np.where(r > 0, r, np.nan)[None, :])[0]
    return mess.gauss1(r[None, :], 1.5, 1, True)[0]

def guertel(huellen, z_mitte=1.006, w=0.030, h=0.0045, th_schnalle=3 * np.pi / 2 + 0.16, haengen=0.15, rock_G=None, nt=160):
    th = np.linspace(0, 2 * np.pi, nt, endpoint=False)
    zb = z_mitte + 0.007 * np.sin(th)
    r = polar_max(huellen, z_mitte - w / 2 - 0.004, z_mitte + w / 2 + 0.004, th) + h / 2 + 0.0008
    path = np.stack([r * np.cos(th), YC + r * np.sin(th), zb], 1)
    nrm = np.stack([np.cos(th), np.sin(th), np.zeros(nt)], 1)
    emit("becken_guertel = " + fac(*werk.band(path, nrm, w, h, closed=True)) + " | " + MAT['gurt'] + " | smooth(40)")
    # Schnalle
    j = int(round(th_schnalle / (2 * np.pi) * nt)) % nt
    p0 = path[j]; N0 = nrm[j]; T0 = path[(j + 1) % nt] - path[j - 1]; T0 /= np.linalg.norm(T0)
    B0 = np.cross(T0, N0)
    if B0[2] < 0: B0 = -B0
    c = p0 + N0 * (h / 2 + 0.0026)
    hw = w / 2 + 0.006
    dpath = [c + B0 * hw * np.cos(a) - T0 * 0.026 * np.sin(a) for a in np.linspace(0, np.pi, 15)]
    dpath += [c - B0 * hw * (1 - 2 * k / 6) for k in range(1, 7)]
    dpath = [x + N0 * 0.0012 * np.sin(np.pi * i / 20) for i, x in enumerate(dpath)]
    emit("_rahmen = tube(%s, r=0.0024)" % pl(dpath + [dpath[0]]))
    dorn = [c - N0 * 0.0002, c - T0 * 0.014 + N0 * 0.0016, c - T0 * 0.024 + N0 * 0.0005]
    emit("becken_guertel_schnalle = [_rahmen, tube(%s, r=0.0015)] | %s | smooth(45)" % (pl(dorn), MAT['eisen']))
    # Zunge: liegt über dem Gürtel (Richtung abnehmender Winkel), biegt in weitem Bogen nach unten und hängt
    r0 = r[j]; arc0 = th[j] * r0
    ln = 0.030; rc = 0.032
    pts2 = []  # (arc, z)
    for k in range(6): pts2.append((arc0 - ln * k / 5, zb[j]))
    for k in range(1, 9):
        a_ = np.pi / 2 * k / 8
        pts2.append((arc0 - ln - rc * np.sin(a_), zb[j] - rc * (1 - np.cos(a_))))
    a_end, z_end = pts2[-1]
    for k in range(1, 12): pts2.append((a_end - 0.004 * k / 11, z_end - (haengen - rc) * k / 11))
    zpts = []; znrm = []
    for arc, zz in pts2:
        t_ = arc / r0
        if zz > z_mitte - w / 2 - 0.002:
            rr = np.interp(np.mod(t_, 2 * np.pi), th, r, period=2 * np.pi) + h + 0.0012
        else:
            col = rock_G[:, int(np.mod(t_, 2 * np.pi) / (2 * np.pi) * rock_G.shape[1]) % rock_G.shape[1]]
            i = np.argmin(np.abs(col[:, 2] - zz)); rr = max(np.hypot(col[i, 0], col[i, 1] - YC) + h / 2 + 0.0035, 0)
            rb = np.interp(np.mod(t_, 2 * np.pi), th, r, period=2 * np.pi) + h + 0.0012
            bl = smoothstep(z_mitte - w / 2 - 0.002, z_mitte - w / 2 - 0.02, zz)
            rr = rb * (1 - bl) + rr * bl
        zpts.append([rr * np.cos(t_), YC + rr * np.sin(t_), zz]); znrm.append([np.cos(t_), np.sin(t_), 0])
    zpts = np.array(zpts); znrm = np.array(znrm)
    zp = zpts.copy()
    for _ in range(2): zp[1:-1] = 0.25 * zp[:-2] + 0.5 * zp[1:-1] + 0.25 * zp[2:]
    emit("becken_guertel_zunge = " + fac(*werk.band(zp, znrm, w * 0.95, h)) + " | " + MAT['gurt'] + " | smooth(40)")
    # Riemenende (Metall) und Löcher
    e = zp[-1]; Te = zp[-1] - zp[-3]; Te /= np.linalg.norm(Te); Ne = znrm[-1]
    emit("becken_guertel_ende = box(%s, %s, 0.034) | subsurf(levels=1) | %s | move(%s, %s, %s) | %s | smooth(30)" % (
        f4(w * 1.02), f4(0.0058), 'rot(0, 0, %.2f)' % np.degrees(np.arctan2(Ne[1], Ne[0]) + np.pi / 2), f4(e[0] - Te[0] * 0.012), f4(e[1] - Te[1] * 0.012), f4(e[2] - 0.012), MAT['eisen']))
    loecher = [zp[i] + znrm[i] * (h / 2 + 0.0002) for i in range(15, 24, 2)]
    emit("becken_guertel_loecher = [%s] | %s" % (", ".join("sphere(0.0022, segs=10, rings=6) | scale(1, 1, 1) | move(%s, %s, %s)" % tuple(f4(c) for c in p) for p in loecher), MAT['sohle']))
    # Gürtelschlaufe neben der Schnalle
    jj = (j - 11) % nt
    lp = [path[jj] + nrm[jj] * (h * 1.6 + 0.001) + np.array([0, 0, w / 2 + 0.002]) * sgn for sgn in (1,)]
    return path, nrm, r, th


# =====================================================================
# UMHANG-ARTIGE STÜCKE: Kragen (Gugel), Umhang – fallender Stoff über einer Hülle
# =====================================================================
YN = -0.028   # Halsachse
def fill_z(R):
    R = R.copy(); nz, nt = R.shape
    for j in range(nt):
        ok = ~np.isnan(R[:, j])
        if ok.sum() >= 2:
            first = np.argmax(ok)
            R[:, j] = np.interp(np.arange(nz), np.arange(nz)[ok], R[ok, j]); R[:first, j] = 0.0
    return mess.fill(R)
def huelle_karte(punktwolken, zz, nt, ax=(0.0, YN)):
    """rho_env(z,theta) um eine senkrechte Achse aus Punktwolken (größter Radius je Fach)."""
    R = np.full((len(zz), nt), np.nan)
    dz = zz[0] - zz[1]
    for P in punktwolken:
        P = P.reshape(-1, 3)
        i = np.round((zz[0] - P[:, 2]) / dz).astype(int)
        ok = (i >= 0) & (i < len(zz)); P = P[ok]; i = i[ok]
        a = np.mod(np.arctan2(P[:, 1] - ax[1], P[:, 0] - ax[0]), 2 * np.pi)
        j = np.minimum((a / (2 * np.pi) * nt).astype(int), nt - 1)
        r = np.hypot(P[:, 0] - ax[0], P[:, 1] - ax[1])
        flat = i * nt + j; buf = np.full(len(zz) * nt, -1.0)
        np.maximum.at(buf, flat, r)
        buf = buf.reshape(len(zz), nt)
        R = np.where(buf > 0, np.fmax(R, buf), R)
    return R

def fall_stoff(env, zz, th, z_start, rho_start, laenge, gap=0.004, k_falten=13, amp=0.010, phase_seed=0.0,
               saum_welle=0.006, nrows=48, ax=(0.0, YN), base_amp=0.0025, kragen_falten=0.0):
    """Stoff, der ab Höhe z_start/Radius rho_start über die Hülle fällt. laenge(theta) = Länge (Bogen)."""
    nz, nt = env.shape
    E = fill_z(env)
    E = np.maximum(E, mess.gauss1(E, 1.0, 1, True))
    E = np.maximum(E, np.maximum(np.roll(E, 1, 1), np.roll(E, -1, 1)))
    zst = np.broadcast_to(np.asarray(z_start, float), (nt,)).copy()
    rst = np.broadcast_to(np.asarray(rho_start, float), (nt,)).copy()
    I0 = np.array([np.argmin(np.abs(zz - z)) for z in zst])
    rho = np.zeros((nz, nt)); M = np.zeros((nz, nt), bool)
    for j in range(nt):
        rho[:I0[j] + 1, j] = rst[j]; cur = rst[j]
        for i in range(I0[j], nz):
            cur = max(cur, E[i, j] + gap); rho[i, j] = cur
        M[I0[j]:, j] = True
    # glätten (weicher Fall), dann wieder außerhalb halten
    for _ in range(5):
        rho = mess.gauss1(mess.gauss1(rho, 4.0, 0, False), 2.0, 1, True)
        rho = np.where(M, np.maximum(rho, E + gap), rho)
        for j in range(nt): rho[:I0[j] + 1, j] = rst[j]
    frei = np.clip(rho - (E + gap), 0, None)
    # Bogenlänge je Spalte ab z_start
    out = np.zeros((nrows, nt, 3))
    ph = k_falten * th + 0.8 * np.sin(3 * th + 1 + phase_seed) + 0.5 * np.sin(5 * th + 2.3 + phase_seed) + 0.35 * np.sin(2 * th + phase_seed)
    frei = mess.gauss1(mess.gauss1(frei, 3, 0, False), 2, 1, True)
    for j in range(nt):
        i0 = I0[j]
        r_ = rho[i0:, j]; z_ = zz[i0:]; e_ = E[i0:, j] + gap
        seg = np.hypot(np.diff(r_), np.diff(z_)); L = np.concatenate([[0], np.cumsum(seg)])
        tt = np.arange(0, L[-1], 0.003)
        cr = np.interp(tt, L, r_); cz = np.interp(tt, L, z_)
        cr0, cz0 = cr.copy(), cz.copy()
        for _ in range(80):
            cr[1:-1] = 0.5 * cr[1:-1] + 0.25 * (cr[:-2] + cr[2:]); cz[1:-1] = 0.5 * cz[1:-1] + 0.25 * (cz[:-2] + cz[2:])
            for _k in range(4):
                inside = cr < np.interp(-cz, -z_, e_) - 1e-4
                if not inside.any(): break
                tr = np.gradient(cr); tz = np.gradient(cz); tl = np.hypot(tr, tz) + 1e-12
                cr = np.where(inside, cr - 0.0008 * tz / tl, cr); cz = np.where(inside, cz + 0.0008 * tr / tl, cz)
        cr[0] = r_[0]; cz[0] = z_[0]
        seg = np.hypot(np.diff(cr), np.diff(cz)); L = np.concatenate([[0], np.cumsum(seg)])
        fz = np.interp(-cz, -z_, frei[i0:, j])
        Lj = laenge(th[j]) + saum_welle * np.sin(ph[j] * 0.5)
        t = np.linspace(0, min(Lj, L[-1]), nrows)
        rr = np.interp(t, L, cr); z2 = np.interp(t, L, cz); fr_ = np.interp(t, L, fz)
        a = amp * np.clip(fr_ / 0.02, 0, 1) ** 0.7 * np.clip(t / 0.08, 0, 1) + base_amp * np.clip(t / 0.05, 0, 1)
        a = a + kragen_falten * np.clip(1 - t / 0.07, 0, 1) * (0.5 + 0.5 * np.sin(2.3 * ph[j] + 1.7))
        dr = np.gradient(rr); dz_ = np.gradient(z2); nl = np.hypot(dr, dz_) + 1e-12
        nr_, nz_ = -dz_ / nl, dr / nl   # Normale in der r-z-Ebene (nach außen)
        fw = a * (0.5 + 0.5 * np.sin(ph[j]))
        rr = rr + fw * nr_; z2 = z2 + fw * nz_
        out[:, j, 0] = ax[0] + rr * np.cos(th[j]); out[:, j, 1] = ax[1] + rr * np.sin(th[j]); out[:, j, 2] = z2
    return out, rho

def hals_radius(zs_, th, extra=0.0):
    """Halsradius (um Halsachse) je Winkel bei Höhe zs_[j]."""
    zk = np.arange(1.62, 1.48, -0.003)
    Ah = mess.Achse([(0, YN, 0), (0, YN, 2)], up=(1, 0, 0))
    Rh, frh, thh = mess.schnitt_karte(mess.tris('hals', 'kopf'), Ah, zk, len(th))
    Rh = mess.fill(Rh); Rh = mess.schliessen(Rh, 2, 2, 3)
    return np.array([np.interp(-zs_[j], -zk, Rh[:, j]) for j in range(len(th))]) + extra

def gugel(W, extra_wolken=(), name='gugel', nt=110):
    A_arm, ss_a, RA, R_ARM, fr_a, th_a, P_al = W['arm']
    P_ar = P_al * np.array([-1, 1, 1])
    zz = np.arange(1.62, 1.05, -0.004)
    th = np.linspace(0, 2 * np.pi, nt, endpoint=False)
    Pw = W['P'].reshape(-1, 3); Pw = Pw[Pw[:, 2] < 1.50]
    wolken = [Pw, P_al, P_ar] + list(extra_wolken)
    env = huelle_karte(wolken, zz, nt)
    # Kragen beginnt als Halsröhre (hinten höher), fällt dann über die Schultern
    zst = 1.566 + 0.022 * np.sin(th) - 0.004 * np.cos(2 * th)
    rst = np.maximum(hals_radius(zst, th, 0.0), 0.048) + 0.019
    rst = mess.gauss1(rst[None], 2, 1, True)[0]
    laenge = lambda t: 0.41 + 0.04 * np.sin(t) - 0.02 * np.cos(2 * t)
    G, rho = fall_stoff(env, zz, th, zst, rst, laenge, gap=0.0075, amp=0.016, phase_seed=0.7, nrows=56, kragen_falten=0.0025)
    V, F = werk.schale(G, 0.0035, aussen_sign=-1.0)
    emit("rumpf_%s = " % name + fac(V, F) + " | " + MAT['gugel'] + " | smooth(65)")
    # Rollsaum an der Halskante
    top = G[0].copy()
    for _ in range(4): top = 0.25 * np.roll(top, 1, 0) + 0.5 * top + 0.25 * np.roll(top, -1, 0)
    nr_ = top - np.array([0, YN, 0]); nr_[:, 2] = 0; nr_ /= np.linalg.norm(nr_, axis=1, keepdims=True)
    emit("hals_%s_saum = " % name + fac(*werk.band(top + nr_ * 0.0005 + np.array([0, 0, 0.0005]), nr_, 0.0085, 0.0062, closed=True)) + " | " + MAT['gugel'] + " | smooth(60)")
    # zurückgeschlagene Kapuze: weicher Beutel auf dem Rücken (SDF), Öffnung nach oben, Querfalten
    jb = nt // 4
    def ruecken(z):
        i = int(np.clip((zz[0] - z) / 0.004, 0, len(zz) - 1)); return YN + rho[i, jb]
    zc = 1.45; yb = ruecken(zc)
    emit("_kb1 = sphere(1, segs=40, rings=24) | scale(0.12, 0.009, 0.10) | rot(-6, 0, 0) | move(0, %s, %s)" % (f4(yb + 0.016), f4(zc)))
    emit("_kb2 = sphere(1, segs=32, rings=20) | scale(0.07, 0.011, 0.06) | rot(-10, 0, 0) | move(0, %s, %s)" % (f4(ruecken(1.37) + 0.018), f4(1.37)))
    emit("_kb3 = sphere(1, segs=32, rings=20) | scale(0.10, 0.026, 0.035) | move(0, %s, %s)" % (f4(ruecken(1.535) + 0.022), f4(1.53)))
    emit("_kaus = sphere(1, segs=40, rings=24) | scale(0.075, 0.022, 0.03) | rot(-55, 0, 0) | move(0, %s, %s)" % (f4(ruecken(1.53) + 0.038), f4(1.548)))
    falt = []
    for k, (z, w) in enumerate(((1.495, 0.07), (1.465, 0.09), (1.435, 0.095), (1.405, 0.08), (1.38, 0.06))):
        yy = ruecken(z) + 0.027 - 0.003 * k
        falt.append("tube(%s, r=0.0040)" % pl([(-w, yy - 0.025, z + 0.012), (-w * 0.4, yy - 0.002, z - 0.004), (w * 0.2, yy, z + 0.002 * k), (w, yy - 0.028, z + 0.01)]))
    emit("_kfalt = [%s]" % ", ".join(falt))
    emit("rumpf_%s_kapuze = _kb1 | smooth_add(_kb2, 0.03, voxel_size=0.003) | smooth_add(_kb3, 0.025, voxel_size=0.003) | smooth_cut(_kaus, 0.012, voxel_size=0.003) | smooth_add(_kfalt, 0.008, voxel_size=0.003) | decimate(ratio=0.35) | %s | smooth(60)" % (name, MAT['gugel']))
    # Zipfel (Liripipe) weich gebogen, verjüngt
    tip = np.array([0.0, ruecken(1.33) + 0.02, 1.33])
    zp = bezier_pts([tip + np.array([0, -0.01, 0.03]), tip + np.array([0.004, 0.006, -0.05]), tip + np.array([0.022, 0.012, -0.13]), tip + np.array([-0.012, 0.016, -0.2]), tip + np.array([0.008, 0.02, -0.27])], 28)
    rads = 0.0065 + 0.0105 * (1 - np.linspace(0, 1, len(zp))) ** 1.4
    rows = []
    for i, p in enumerate(zp):
        d = zp[min(i + 1, len(zp) - 1)] - zp[max(i - 1, 0)]; d /= np.linalg.norm(d)
        uvec = np.cross(d, [1, 0, 0]); uvec /= np.linalg.norm(uvec); vvec = np.cross(d, uvec)
        ang = np.linspace(0, 2 * np.pi, 16, endpoint=False)
        rows.append(p + rads[i] * (np.cos(ang)[:, None] * uvec + np.sin(ang)[:, None] * vvec * 0.75))
    emit("rumpf_%s_zipfel = " % name + fac(*werk.tube_mesh(np.array(rows))) + " | " + MAT['gugel'] + " | smooth(60)")
    return G, rho, env, zz, th

def bezier_pts(ctrl, n):
    ctrl = np.array(ctrl, float); out = []
    for t in np.linspace(0, 1, n):
        P = ctrl.copy()
        while len(P) > 1: P = (1 - t) * P[:-1] + t * P[1:]
        out.append(P[0])
    return np.array(out)

# =====================================================================
# KÖCHERGURT (linke Hüfte - Brust - rechte Schulter - Rücken)
# =====================================================================
def grid_tris(G, wrap=True):
    ns, nt, _ = G.shape; T = []
    for i in range(ns - 1):
        for j in range(nt if wrap else nt - 1):
            j2 = (j + 1) % nt
            T.append((G[i, j], G[i, j2], G[i + 1, j2])); T.append((G[i, j], G[i + 1, j2], G[i + 1, j]))
    return np.array(T)

def koechergurt(flaechen, p_huefte=(0.15, 1.02), p_schulter=(-0.155, 1.47), w=0.036, h=0.0042, n=170, name='koechergurt', mat_='gurt', oesen=None):
    TR = np.vstack(flaechen)
    k = (p_schulter[1] - p_huefte[1]) / (p_schulter[0] - p_huefte[0])
    C = np.array([0.0, YC, p_huefte[1] + k * (0 - p_huefte[0])])
    # Ebene: z = C.z + k x  -> Normale
    nP = np.array([-k, 0, 1.0]); nP /= np.linalg.norm(nP)
    e1 = np.array([1.0, 0, k]); e1 /= np.linalg.norm(e1); e2 = np.cross(nP, e1)
    ang = np.linspace(0, 2 * np.pi, n, endpoint=False)
    D = np.cos(ang)[:, None] * e1 + np.sin(ang)[:, None] * e2
    t = werk.strahlen(TR, np.repeat(C[None], n, 0), D)
    t = mess.fill(t[None, :])[0]
    t = mess.gauss1(np.maximum(t[None, :], mess.gauss1(t[None, :], 2, 1, True)), 1.0, 1, True)[0]
    # Breite berücksichtigen: auch Strahlen am linken/rechten Bandrand
    for sh in (-w / 2, w / 2):
        t2 = werk.strahlen(TR, np.repeat((C + sh * nP)[None], n, 0), D)
        t2 = mess.fill(t2[None])[0]; t = np.maximum(t, t2)
    t = mess.gauss1(np.maximum(t[None, :], mess.gauss1(t[None, :], 2, 1, True)), 1.0, 1, True)[0]
    path = C + (t + h / 2 + 0.0035)[:, None] * D
    if oesen is None:
        emit("rumpf_%s = " % name + fac(*werk.band(path, D, w, h, closed=True)) + " | " + MAT[mat_] + " | smooth(40)")
        return path, D
    T_, B_ = np.array(oesen[0]), np.array(oesen[1])
    i_top = int(np.argmax(path[:, 2])); i_bot = int(np.argmin(path[:, 2]))
    def bogen(i, j, d):
        out = [i]
        while out[-1] != j: out.append((out[-1] + d) % n)
        return out
    a1 = bogen(i_top, i_bot, 1); a2 = bogen(i_top, i_bot, -1)
    vorn = a1 if path[a1[len(a1) // 2], 1] < path[a2[len(a2) // 2], 1] else a2
    d = 1 if vorn is a1 else -1
    # ein Stück über die Schulter nach hinten bzw. um die Hüfte herum
    pre = bogen((i_top - 6 * d) % n, i_top, d)[:-1]
    post = bogen(i_bot, (i_bot + 9 * d) % n, d)[1:]
    idx = pre + vorn + post
    P = path[idx]; N = D[idx]
    def verbinde(a, b, na, k=16):
        pts = []; nrs = []
        for u in np.linspace(0, 1, k)[1:-1]:
            p = a + (b - a) * u; c = np.array([0, YC, p[2]]); dr = p - c; dr[2] = 0; dr /= np.linalg.norm(dr)
            tt = werk.strahlen(TR, c[None], dr[None])[0]
            rr = np.linalg.norm((p - c)[:2])
            if not np.isnan(tt) and rr < tt + h / 2 + 0.003: p = c + dr * (tt + h / 2 + 0.003) + np.array([0, 0, p[2] - c[2]]) * 0
            pts.append(p); nrs.append(dr)
        return pts, nrs
    p1, n1 = verbinde(T_, P[0], None); p2, n2 = verbinde(P[-1], B_, None)
    def rad(p):
        dr = p - np.array([0, YC, p[2]]); dr[2] = 0; return dr / np.linalg.norm(dr)
    path2 = np.array([T_] + p1 + list(P) + p2 + [B_]); nr2 = np.array([rad(T_)] + n1 + list(N) + n2 + [rad(B_)])
    for _ in range(12):
        path2[1:-1] = 0.25 * path2[:-2] + 0.5 * path2[1:-1] + 0.25 * path2[2:]
        nr2[1:-1] = 0.25 * nr2[:-2] + 0.5 * nr2[1:-1] + 0.25 * nr2[2:]
    dT = np.linalg.norm(path2 - T_, axis=1); dB = np.linalg.norm(path2 - B_, axis=1)
    i0 = int(np.argmax(dT > 0.05)); i1 = len(path2) - 1 - int(np.argmax(dB[::-1] > 0.05))
    emit("rumpf_%s = " % name + fac(*werk.band(path2[i0:i1 + 1], nr2[i0:i1 + 1], w, h)) + " | " + MAT[mat_] + " | smooth(40)")
    # schmale Riemenzungen, flach auf der Köcherseite liegend, bis zur Öse; rundes Ende
    from glb import lade as _lade
    try:
        Vq = _lade(os.path.join(mess.MENSCH, 'waffe%d.glb' % lib.STUFE))['rumpf_koecher'][0]
        cq = Vq.mean(0); _, _, vtq = np.linalg.svd(Vq - cq, full_matrices=False); aq = vtq[0]
    except Exception:
        cq = None
    zs_ = []
    for a_, ring_, nn_ in ((path2[i0], T_, nr2[i0]), (path2[i1], B_, nr2[i1])):
        if cq is not None:
            pr = cq + aq * ((ring_ - cq) @ aq); nq = ring_ - pr; nq /= np.linalg.norm(nq)
        else:
            nq = nn_
        ende = ring_ - nq * 0.002
        pts_ = []
        for u_ in np.linspace(0, 1, 14):
            p_ = a_ + (ende - a_) * u_
            if cq is not None:
                t_ = (p_ - cq) @ aq; pa_ = cq + aq * t_; rv_ = p_ - pa_; rr_ = np.linalg.norm(rv_); rv_ /= rr_
                X_ = Vq - cq; tq_ = X_ @ aq; Rv_ = X_ - np.outer(tq_, aq); Rr_ = np.linalg.norm(Rv_, axis=1)
                m_ = (np.abs(tq_ - t_) < 0.02) & ((Rv_ @ rv_) > 0.97 * Rr_)
                if m_.any():
                    rmin_ = Rr_[m_].max() + 0.0032
                    if rr_ < rmin_: p_ = pa_ + rv_ * rmin_
            pts_.append(p_)
        pts_ = np.array(pts_)
        nrm_ = np.array([nn_ * (1 - u_) + nq * u_ for u_ in np.linspace(0, 1, 14)])
        for _ in range(2): pts_[1:-1] = 0.25 * pts_[:-2] + 0.5 * pts_[1:-1] + 0.25 * pts_[2:]
        nrm_ /= np.linalg.norm(nrm_, axis=1, keepdims=True)
        zs_.append(fac(*werk.band(pts_, nrm_, 0.013, 0.0028)))
        al_ = -np.degrees(np.arcsin(np.clip(nq[1], -1, 1))); be_ = np.degrees(np.arctan2(nq[0], nq[2]))
        zs_.append("cyl(0.0068, 0.0028, segs=24) | rot(%.2f, %.2f, 0) | move(%s, %s, %s)" % (al_, be_, f4(ende[0]), f4(ende[1]), f4(ende[2])))
    emit("rumpf_%s_zunge = [%s] | %s | smooth(40)" % (name, ", ".join(zs_), MAT[mat_]))
    return path2, nr2

def tasche(guertel, th_t=3 * np.pi / 2 - 0.55, name='tasche'):
    path, nrm, r, th = guertel
    j = int(round(th_t / (2 * np.pi) * len(th))) % len(th)
    p = path[j]; nn = nrm[j]
    rotz = np.degrees(np.arctan2(nn[1], nn[0])) - 90  # lokale -y (vorn) = Normale
    c = p + nn * 0.024 - np.array([0, 0, 0.075])
    T = "rot(4, 0, %.2f) | move(%s, %s, %s)" % (rotz + 90, f4(c[0]), f4(c[1]), f4(c[2]))
    # lokal: x = quer, y = Normale nach außen (+y), z = oben  -> rot z um (Normalenwinkel - 90)
    T = "rot(0, 0, %.2f) | move(%s, %s, %s)" % (np.degrees(np.arctan2(nn[1], nn[0])) - 90, f4(c[0]), f4(c[1]), f4(c[2]))
    emit("_tk = box(0.115, 0.034, 0.12) | subsurf(levels=3) | scale(1, 1, 1)")
    emit("_tk2 = box(0.112, 0.012, 0.07, at=(0, 0.016, 0.03)) | subsurf(levels=3)")
    emit("becken_%s = [_tk, _tk2] | %s | %s | smooth(50)" % (name, T, MAT['gurt']))
    emit("becken_%s_naht = torus(0.0, 0.001) | scale(1,1,1)" % name if False else "_dummy_t = box(0.01,0.01,0.01)")
    emit("becken_%s_knebel = [cyl(0.0042, 0.018, segs=12, axis=x, at=(0, 0.024, 0.006)), tube([(-0.0, 0.019, 0.034), (0, 0.023, 0.02), (0, 0.024, 0.008)], r=0.0016)] | %s | %s | smooth(40)" % (name, T, MAT['gurt_kante']))
    # zwei Schlaufen über den Gürtel
    emit("becken_%s_schlaufen = [box(0.016, 0.006, 0.06, at=(-0.035, -0.001, 0.085)) | subsurf(levels=2), box(0.016, 0.006, 0.06, at=(0.035, -0.001, 0.085)) | subsurf(levels=2)] | %s | %s | smooth(40)" % (name, T, MAT['gurt_kante']))

def armschutz(W, name='armschutz', th0=np.deg2rad(205), th1=np.deg2rad(515), mat_='schuh', seiten=('l',), extra_off=0.0):
    A_arm, ss_a, RA, R_ARM, fr_a, th_a, P_al = W['arm']
    s_e, s_w = W['s_e'], W['s_w']
    s0, s1 = s_e + 0.06, s_w - 0.035
    i0, i1 = np.argmin(np.abs(ss_a - s0)), np.argmin(np.abs(ss_a - s1))
    nt = len(th_a); thf = np.linspace(th0, th1, 30)
    rows = []
    for i in range(i0, i1 + 1):
        p, d, u, v = fr_a[i]
        Rw_ = R_ARM[max(0, i - 4):i + 5].max(0)
        Rw_ = np.maximum(Rw_, np.maximum(np.roll(Rw_, 1), np.roll(Rw_, -1)))
        rr = np.interp(thf, np.concatenate([th_a, th_a + 2 * np.pi]), np.concatenate([Rw_, Rw_]))
        rr = mess.gauss1(rr[None], 2, 1, False)[0] + 0.0035 + extra_off
        rr = np.maximum(rr, np.max(R_ARM[max(0, i - 2):i + 3]) * 0 + rr)
        rows.append(p + rr[:, None] * (np.cos(thf)[:, None] * u + np.sin(thf)[:, None] * v))
    P = np.array(rows)
    V, F = werk.platte(P, 0.0035)
    emit("unterarm_l_%s = " % name + fac(V, F) + " | " + MAT[mat_] + " | smooth(50)")
    # X-Schnürung über die offene Seite (Ösen nahe beider Kanten)
    ta = th1 - np.deg2rad(7); tb = th0 + 2 * np.pi + np.deg2rad(7)
    Rext = np.concatenate([R_ARM, R_ARM], 1); thx = np.concatenate([th_a, th_a + 2 * np.pi])
    def punkt(sv, tv, extra):
        i = np.argmin(np.abs(ss_a - sv)); p, d, u, v = fr_a[i]
        rr = np.interp(tv, thx, Rext[i]) + extra
        return p + rr * (np.cos(tv) * u + np.sin(tv) * v)
    s_rows = np.linspace(s0 + 0.012, s1 - 0.012, 5)
    segs = []; oesen = []
    for k in range(len(s_rows) - 1):
        for (sa, ta_), (sb, tb_) in (((s_rows[k], ta), (s_rows[k + 1], tb)), ((s_rows[k], tb), (s_rows[k + 1], ta))):
            pts = [punkt(sa + (sb - sa) * u_, ta_ + (tb_ - ta_) * u_, 0.0058 + 0.0012 * np.sin(np.pi * u_)) for u_ in np.linspace(0, 1, 9)]
            segs.append("tube(%s, r=0.0013)" % pl(pts))
    for sv in s_rows:
        for tv in (ta, tb): oesen.append(punkt(sv, tv, 0.0055))
    emit("unterarm_l_%s_schnur = [%s] | %s | smooth(40)" % (name, ", ".join(segs), MAT['gurt_kante']))
    emit("unterarm_l_%s_oesen = [%s] | %s | smooth(40)" % (name, ", ".join("sphere(0.0024, segs=10, rings=6) | move(%s, %s, %s)" % tuple(f4(c) for c in p) for p in oesen), MAT['eisen']))

# =====================================================================
# STUFE 2/3 – Bausteine
# =====================================================================
def stepp_rumpf(n=22, tiefe=0.0045, quer=0.0):
    def f(S, TH):
        v = tiefe * (np.abs(np.sin(n * TH / 2)) ** 0.45 - 1)
        if quer: v = v + quer * (np.abs(np.sin(np.pi * S / 0.11)) ** 0.45 - 1)
        return v + tiefe * 0.6
    return f

def stepp_arm(n=10, tiefe=0.0035):
    def f(S, TH, s_e, s_w):
        return tiefe * (np.abs(np.sin(n * TH / 2)) ** 0.45 - 1) + tiefe * 0.6
    f.n = n
    return f

def knopfleiste(W, z0=1.08, z1=1.47, n=9, r=0.0042, name='gambeson', mat_='gurt_kante', extra=0.0):
    """Knöpfe vorn in der Mitte auf der Rumpfhülle."""
    zs, R, th = W['zs'], W['R'], W['th']
    j = int(round(0.75 * len(th))) % len(th)
    pts = []
    for z in np.linspace(z0, z1, n):
        i = np.argmin(np.abs(zs - z)); rr = R[i, j] + r * 0.4 + extra
        pts.append((rr * np.cos(th[j]), YC + rr * np.sin(th[j]), z))
    emit("rumpf_%s_knoepfe = [%s] | %s | smooth(40)" % (name, ", ".join("sphere(%s, segs=12, rings=8) | scale(1, 0.6, 1) | move(%s, %s, %s)" % (f4(r), f4(p[0]), f4(p[1]), f4(p[2])) for p in pts), MAT[mat_]))
    # Mittelkante (Überlappung der Vorderteile) als flacher Wulst
    path = []; nr_ = []
    for z in np.linspace(0.99, 1.49, 40):
        i = np.argmin(np.abs(zs - z)); rr = R[i, j] + 0.0012 + extra
        path.append((rr * np.cos(th[j]) + 0.004, YC + rr * np.sin(th[j]), z)); nr_.append((np.cos(th[j]), np.sin(th[j]), 0))
    emit("rumpf_%s_leiste = " % name + fac(*werk.band(np.array(path), np.array(nr_), 0.012, 0.0028)) + " | " + MAT[MAT_HAUPT[name]] + " | smooth(40)")

MAT_HAUPT = {}

def stehkragen(name, mat_, h0=1.505, h1=1.565, dicke=0.016, nt=80, stepp=8):
    zk = np.arange(1.60, 1.49, -0.003)
    Ah = mess.Achse([(0, YN, 0), (0, YN, 2)], up=(1, 0, 0))
    Rh, frh, thh = mess.schnitt_karte(mess.tris('hals', 'kopf', 'rumpf'), Ah, zk, nt)
    Rh = mess.fill(Rh); Rh = mess.schliessen(Rh, 2, 2, 3)
    ztop = h1 + 0.012 * np.sin(thh)
    nr = 16; G = np.zeros((nr, nt, 3))
    for j in range(nt):
        zr = np.linspace(ztop[j], h0 - 0.01, nr)
        rb = np.interp(-zr, -zk, Rh[:, j])
        rb = np.maximum.accumulate(rb[::-1])[::-1] * 0 + rb
        rr = np.maximum(rb, 0.05) + 0.006 + 0.006 + 0.0025 + 0.003 * (np.abs(np.sin(stepp * thh[j] / 2)) ** 0.5)
        G[:, j, 0] = rr * np.cos(thh[j]); G[:, j, 1] = YN + rr * np.sin(thh[j]); G[:, j, 2] = zr
    Rg = np.hypot(G[..., 0], G[..., 1] - YN)
    Rs = np.maximum(mess.gauss1(mess.gauss1(Rg, 2, 0, False), 2, 1, True), Rg)
    G[..., 0] *= Rs / Rg; G[..., 1] = YN + (G[..., 1] - YN) * Rs / Rg
    # vorn offen: kleiner Spalt
    V, F = werk.schale(G, 0.006, aussen_sign=-1.0)
    emit("hals_%s = " % name + fac(V, F) + " | " + MAT[mat_] + " | smooth(60)")

def kuerass(W, name='lederbrust', mat_='leder', z_bot=1.075, d=0.006, t=0.0045, nt=96, nieten=True):
    """Lederbrustschutz: Schale über der Rumpfhülle mit Armlöchern/Hals, Säume und Nieten."""
    zs, R, fr, th0 = W['zs'], W['R'], W['fr'], W['th']
    th = np.linspace(0, 2 * np.pi, nt, endpoint=False)
    # Oberkante: vorn/hinten hoch, an den Achseln tief (Armloch)
    ztop = 1.425 - 0.115 * np.cos(th) ** 2 + 0.01 * np.sin(th)
    nr = 44; G = np.zeros((nr, nt, 3))
    Rj = np.array([np.interp(th, np.concatenate([th0, th0 + 2 * np.pi]), np.concatenate([R[i], R[i]])) for i in range(len(zs))])
    Rj = mess.schliessen(Rj, 2, 2, 3)
    for j in range(nt):
        zr = np.linspace(ztop[j], z_bot + 0.004 * np.sin(th[j]), nr)
        rr = np.interp(zr, zs, Rj[:, j]) + d
        G[:, j, 0] = rr * np.cos(th[j]); G[:, j, 1] = YC + rr * np.sin(th[j]); G[:, j, 2] = zr
    G = np.array([mess.gauss1(G[:, :, k], 1.0, 1, True) for k in range(3)]).transpose(1, 2, 0)
    V, F = werk.schale(G, t, aussen_sign=-1.0)
    emit("rumpf_%s = " % name + fac(V, F) + " | " + MAT[mat_] + " | smooth(55)")
    # Randwulst (Saum) oben und unten
    for nm, row in (('saum_o', G[1]), ('saum_u', G[-2])):
        c = row.mean(0); nrm = row - c; nrm[:, 2] = 0; nrm /= np.linalg.norm(nrm, axis=1, keepdims=True)
        emit("_%s_%s = " % (name, nm) + fac(*werk.band(row + nrm * 0.0012, nrm, 0.009, 0.0035, closed=True)))
    emit("rumpf_%s_saum = [_%s_saum_o, _%s_saum_u] | %s | smooth(40)" % (name, name, name, MAT[mat_ + '_dunkel']))
    if nieten:
        ps = []
        for row_i, step in ((4, 6), (nr - 5, 6)):
            for j in range(0, nt, step):
                p = G[row_i, j]; c = np.array([0, YC, p[2]]); nn = p - c; nn[2] = 0; nn /= np.linalg.norm(nn)
                ps.append(p + nn * 0.0004)
        emit("rumpf_%s_nieten = [%s] | %s | smooth(40)" % (name, ", ".join("sphere(0.0028, segs=10, rings=6) | move(%s, %s, %s)" % tuple(f4(c) for c in p) for p in ps), MAT['eisen']))
    return G

def schulterriemen(G_k, name, mat_, x=0.115, w=0.03, h=0.004, flaechen=None):
    """Riemen über die Schultern (vorn - hinten) in der Ebene x=const."""
    for sgn, side in ((1, 'l'), (-1, 'r')):
        C = np.array([sgn * x, YC, 1.30])
        ang = np.linspace(-0.15 * np.pi, 1.15 * np.pi, 50)   # von vorn (-y) über oben nach hinten
        D = np.stack([np.zeros_like(ang), -np.cos(ang), np.sin(ang)], 1)
        t = werk.strahlen(flaechen, np.repeat(C[None], len(ang), 0), D)
        t = mess.fill(t[None])[0]
        t = mess.gauss1(np.maximum(t[None], mess.gauss1(t[None], 2, 1, False)), 1, 1, False)[0]
        path = C + (t + h / 2 + 0.001)[:, None] * D
        emit("rumpf_%s_riemen_%s = " % (name, side) + fac(*werk.band(path, D, w, h)) + " | " + MAT[mat_] + " | smooth(40)")

def handschuh(name='handschuh', mat_='handschuh', d=0.0052, stulpe=True, W=None, final=True):
    varianten = [('l', 'hand_l', 'hand_l_%s' % name), ('r', 'hand_r', 'hand_r_%s' % name)]
    if 'hand_l_griff' in mess.T: varianten.append(('lg', 'hand_l_griff', 'hand_l_griff_%s' % name))
    for side, quelle, teil in varianten:
        V, F = mess.T[quelle]
        V = np.asarray(V, float); F = np.asarray(F)
        key = np.round(V / 2e-5).astype(np.int64)
        _, idx, inv = np.unique(key, axis=0, return_index=True, return_inverse=True); inv = inv.ravel()
        V = V[idx]; F = inv[F]
        F = F[(F[:, 0] != F[:, 1]) & (F[:, 1] != F[:, 2]) & (F[:, 0] != F[:, 2])]
        n = np.zeros_like(V)
        fn = np.cross(V[F[:, 1]] - V[F[:, 0]], V[F[:, 2]] - V[F[:, 0]])
        for k in range(3): np.add.at(n, F[:, k], fn)
        n /= np.linalg.norm(n, axis=1, keepdims=True) + 1e-12
        V2 = V + n * d
        # Laplace-Glättung (Nachbarmittel), damit das Leder nicht klumpig wird
        nb = [[] for _ in range(len(V2))]
        for f in F:
            for k in range(3): nb[f[k]] += [f[(k + 1) % 3], f[(k + 2) % 3]]
        nb = [np.unique(x) if len(x) else np.array([i]) for i, x in enumerate(nb)]
        for _ in range(4):
            M = np.array([V2[x].mean(0) for x in nb]); V2 = V2 + 0.6 * (M - V2)
        V2 = V2 + n * 0.0008
        if side == 'lg': V2 = V2 - n * 0.0012
        ar = np.linalg.norm(np.cross(V2[F[:, 1]] - V2[F[:, 0]], V2[F[:, 2]] - V2[F[:, 0]]), axis=1)
        V2 = np.round(V2, 5)
        ar = np.linalg.norm(np.cross(V2[F[:, 1]] - V2[F[:, 0]], V2[F[:, 2]] - V2[F[:, 0]]), axis=1)
        F = F[ar > 1e-11]
        cH, nH = EB['handgelenk']
        if side == 'r': cH, nH = cH * [-1, 1, 1], nH * [-1, 1, 1]
        dd_ = 0.0 if side != 'lg' else -0.0012
        emit("_hs_%s = %s | remesh(voxel_size=0.0018) | decimate(ratio=0.09) | %s" % (side, werk.fmt(V2, F.tolist(), nd=5), bis(cH, nH, True, ueber=0.012)))
        aus = ""
        if side == 'lg':
            try:
                from glb import lade as _lade
                Vb = _lade(os.path.join(mess.MENSCH, 'waffe%d.glb' % lib.STUFE))['bogen'][0]
                c_ = Vb.mean(0); X_ = Vb - c_; _, _, vt_ = np.linalg.svd(X_, full_matrices=False); a_ = vt_[0]
                if a_[2] < 0: a_ = -a_
                ex = np.array([1.0, 0, 0]); ex = ex - a_ * (ex @ a_); ex /= np.linalg.norm(ex); ey = np.cross(a_, ex)
                rx = np.abs(X_ @ ex).max(); ry = np.abs(X_ @ ey).max(); hh = (X_ @ a_).max() - (X_ @ a_).min()
                ang = np.degrees(np.arctan2(-a_[1], a_[2]))
                aus = " | cut(cyl(1, %s, segs=48) | scale(%s, %s, 1) | rot(%.2f, 0, 0) | move(%s, %s, %s))" % (
                    f4(hh + 0.02), f4(rx + 0.0007), f4(ry + 0.0007), ang, f4(c_[0]), f4(c_[1]), f4(c_[2]))
            except Exception as e_:
                sys.stderr.write("Bogen nicht gefunden: %s\n" % e_)
        if side == 'lg': lib.BOGEN_CUT = aus
        emit("%s = _hs_%s%s | %s | smooth(60)" % (teil if final else '_hsf_' + side, side, aus, MAT[mat_]))
    if stulpe and W is not None:
        A_arm, ss_a, RA, R_ARM, fr_a, th_a, P_al = W['arm']
        s_w = W['s_w']
        Aw = mess.Achse([SCH, ELL, HG, HG + (HG - ELL) * 0.3], up=(0, 0, 1))
        ss = np.arange(s_w - 0.032, s_w + 0.004, 0.003)
        Rw, frw, thw = mess.schnitt_karte(mess.tris('unterarm_l', 'hand_l'), Aw, ss, 48)
        Rw = mess.fill(Rw); Rw = mess.schliessen(Rw, 2, 2, 3)
        Rw = np.maximum.accumulate(Rw[::-1], axis=0)[::-1] * 0 + Rw
        S = ss[:, None]
        u = (S - ss[0]) / (ss[-1] - ss[0])
        Rr = Rw + 0.008 + 0.010 * (1 - u) ** 1.5
        Rr = mess.gauss1(Rr, 1.5, 0, False)
        # Stulpe liegt überall außen auf dem Ärmel (Ärmelfläche samt Steppnähten + Stulpendicke + Luft),
        # hinter dem Ärmelende verjüngt sie sich weich zur Handgelenkweite
        Pq = P_al.reshape(-1, 3); dth_ = 2 * np.pi / len(thw) * 1.5
        need = np.zeros_like(Rr); hat = np.zeros(len(ss), bool)
        for i, (p_, d_, u_, v_) in enumerate(frw):
            q = Pq - p_; m = np.abs(q @ d_) < 0.004
            if not m.any(): continue
            hat[i] = True; qu = q[m] @ u_; qv = q[m] @ v_
            a_ = np.arctan2(qv, qu); r_ = np.hypot(qu, qv)
            for j, t_ in enumerate(thw):
                mm = np.abs(np.angle(np.exp(1j * (a_ - t_)))) < dth_
                if mm.any(): need[i, j] = r_[mm].max()
        delta = np.where(hat[:, None], np.maximum(0, need + 0.0035 + 0.003 - Rr), 0)
        il = int(np.max(np.nonzero(hat)[0])) if hat.any() else -1
        for i in range(il + 1, len(ss)):
            w_ = 1 - smoothstep(ss[il], ss[-1], ss[i])
            delta[i] = np.maximum(delta[i], delta[il] * w_)
        delta = mess.gauss1(delta, 1.0, 1, True)
        Rr = Rr + delta
        Rr = np.maximum(Rr, np.where(hat[:, None], need + 0.0035 + 0.0025, 0))
        G = mess.gitter(frw, thw, Rr)
        V, F = werk.schale(G, 0.0035)
        emit("hand_l_%s_stulpe = %s | %s | smooth(55)" % (name, fac(V, F), MAT[mat_]))
        emit("hand_r_%s_stulpe = hand_l_%s_stulpe | scale(-1, 1, 1)" % (name, name))

def stiefel(name='stiefel', z_schaft=0.44, off=0.007):
    schuhe(z_oben=0.16, off=0.0062, teile=False, riemen=False)
    # die Schuhteile werden unten umbenannt; Schaft vom Knöchel bis unters Knie
    A, ss, R, fr, th = bein_karte(0.3, 0.95, 0.004, 56)
    s0 = s_bei_z(A, z_schaft); s1 = s_bei_z(A, 0.075)
    A, ss, R, fr, th = bein_karte(s0, s1, 0.004, 56, teile=('unterschenkel_l', 'fuss_l'))
    S, TH = np.meshgrid(ss, th, indexing='ij')
    u = (S - s0) / (s1 - s0)
    # Stauchfalten am Knöchel (unten), Stulpe oben weiter
    # unregelmäßige Stauchfalten nur über dem Knöchel: einzelne, schräge, nicht umlaufende Wülste
    ring = np.zeros_like(S)
    rg = np.random.default_rng(11)
    for k in range(7):
        sc = s1 - 0.035 - 0.022 * k + rg.uniform(-0.006, 0.006)
        tc = rg.uniform(0, 2 * np.pi); wid = rg.uniform(0.9, 1.8)
        tilt = rg.uniform(-0.012, 0.012)
        dth = np.angle(np.exp(1j * (TH - tc)))
        ring += rg.uniform(0.0016, 0.0030) * np.exp(-((S - sc - tilt * np.sin(TH)) / 0.0055) ** 2) * np.exp(-(dth / wid) ** 4)
    ring *= smoothstep(0.45, 0.7, u) * (1 - smoothstep(0.93, 1.0, u))
    Rr = R + off + 0.004 + 0.012 * (1 - smoothstep(0.0, 0.12, u)) + ring
    P = mess.gitter(fr, th, Rr)
    emit("_schaft_l = " + fac(*werk.tube_mesh(P)))
    emit("_stiefel = _schuh | smooth_add(_schaft_l, 0.02, voxel_size=0.003)")
    cK, nK = EB['knoechel']
    emit("fuss_l_%s = _stiefel | bisect(normal=(0,0,-1), offset=-0.0045) | %s | %s | smooth(55)" % (name, bis(cK, nK, True), MAT[name]))
    # Schaft reicht 3 mm über die Knöchelebene und ist um die Beinachse 0,6 % weiter (0,2–0,4 mm außen): die nach oben
    # zeigende Schnittkappe des Fußteils liegt verdeckt darunter (keine helle Linie über dem Rist)
    emit("unterschenkel_l_%s = _stiefel | bisect(normal=(%.4f,%.4f,%.4f), offset=%.5f) | move(-0.237, 0.002, 0) | scale(1.006, 1.006, 1) | move(0.237, -0.002, 0) | %s | smooth(55)" % (
        name, nK[0], nK[1], nK[2], float(np.dot(nK, cK)) + 0.003, MAT[name]))
    emit("fuss_l_%s_sohle = _stiefel | bisect(normal=(0,0,1), offset=0.0075) | %s | smooth(55)" % (name, MAT['sohle']))
    for t in ('fuss_l_%s', 'unterschenkel_l_%s', 'fuss_l_%s_sohle'):
        a = t % name; emit("%s = %s | scale(-1, 1, 1)" % (a.replace('_l_', '_r_', 1), a))
    # umgeschlagene Stulpe oben: Wulst
    i = 3; p_, d, u_, v_ = fr[i]
    ring = p_ + (Rr[i] + 0.004)[:, None] * (np.cos(th)[:, None] * u_ + np.sin(th)[:, None] * v_)
    nrm = np.cos(th)[:, None] * u_ + np.sin(th)[:, None] * v_
    emit("unterschenkel_l_%s_rand = " % name + fac(*werk.band(ring - d * 0.012, nrm, 0.028, 0.004, closed=True)) + " | " + MAT[name] + " | smooth(40)")
    emit("unterschenkel_r_%s_rand = unterschenkel_l_%s_rand | scale(-1, 1, 1)" % (name, name))
    return A, ss, Rr, fr, th

def umhang(wolken, name='umhang', mat_='umhang', z_start=1.548, rho0=0.088, laenge_m=1.1, span_top=1.78 * np.pi, span_bot=0.62 * np.pi,
           k=6, amp=0.026, nt=180, nrows=124, gap=0.011, t=0.006, spange=True):
    zz = np.arange(1.62, 0.25, -0.005)
    th = np.linspace(0, 2 * np.pi, nt, endpoint=False)
    env = huelle_karte(wolken, zz, nt)
    # Wollstoff überbrückt Mulden: Hülle je Zeile konvex (in theta) und in z geglättet/maximiert
    env = fill_z(env)
    env = np.array([mess.hull_r(th, np.nan_to_num(env[i], nan=0.05)) for i in range(len(zz))])
    env = np.maximum(env, mess.gauss1(env, 6, 0, False))
    env = np.maximum(env, np.maximum.accumulate(env, axis=0) * 0.97)
    lfun = lambda tt: laenge_m + 0.03 * np.sin(2 * tt)
    G, rho = fall_stoff(env, zz, th, z_start, rho0, lfun, gap=gap, k_falten=k, amp=amp, phase_seed=1.3, saum_welle=0.008, nrows=nrows, base_amp=0.003)
    # Sektor je Zeile (vorn offen, unten nach hinten zurückgeschlagen)
    nu = 92; P = np.zeros((nrows, nu, 3))
    for a in range(nrows):
        v = a / (nrows - 1)
        span = span_top + (span_bot - span_top) * smoothstep(0.0, 0.45, v)
        for b in range(nu):
            tt = np.pi / 2 + (b / (nu - 1) - 0.5) * span
            x = np.mod(tt, 2 * np.pi) / (2 * np.pi) * nt
            j0 = int(np.floor(x)) % nt; j1 = (j0 + 1) % nt; w = x - np.floor(x)
            P[a, b] = G[a, j0] * (1 - w) + G[a, j1] * w
    # Schulterbereich glätten (Laplace), ohne nach innen zu sinken
    i_s = int(nrows * 0.4)
    for _ in range(3):
        Q = P.copy()
        Q[1:i_s, 1:-1] = (P[:i_s - 1, 1:-1] + P[2:i_s + 1, 1:-1] + P[1:i_s, :-2] + P[1:i_s, 2:]) / 4
        c_ = np.array([0, YN, 0])
        r0_ = np.hypot(P[..., 0] - c_[0], P[..., 1] - c_[1]); r1_ = np.hypot(Q[..., 0] - c_[0], Q[..., 1] - c_[1])
        sc_ = np.maximum(r0_, r1_) / np.maximum(r1_, 1e-9)
        Q[..., 0] *= sc_; Q[..., 1] = YN + (Q[..., 1] - YN) * sc_
        P = Q
    # Ränder glätten (keine Zacken an Vorderkanten und Saum)
    for _ in range(3):
        P[1:-1, [0, -1]] = 0.25 * P[:-2, [0, -1]] + 0.5 * P[1:-1, [0, -1]] + 0.25 * P[2:, [0, -1]]
        P[-1, 1:-1] = 0.25 * P[-1, :-2] + 0.5 * P[-1, 1:-1] + 0.25 * P[-1, 2:]
    V, F = werk.platte(P, t)
    emit("rumpf_%s = " % name + fac(V, F) + " | " + MAT[mat_] + " | smooth(70)")
    # Saumwulst rundum (Vorderkanten + unterer Saum), leicht dunkler
    N = werk.normals_grid(P, wrap=False)
    rand = np.concatenate([P[2:, 0], P[-1, 1:-1], P[::-1, -1][:-2]])
    rn = np.concatenate([N[2:, 0], N[-1, 1:-1], N[::-1, -1][:-2]])
    rn = rn / np.linalg.norm(rn, axis=1, keepdims=True)
    inn = np.zeros_like(rand)
    k1 = nrows - 2
    inn[:k1] = P[2:, 1] - P[2:, 0]; inn[k1:k1 + nu - 2] = P[-2, 1:-1] - P[-1, 1:-1]; inn[k1 + nu - 2:] = (P[::-1, -2] - P[::-1, -1])[:-2]
    inn /= np.linalg.norm(inn, axis=1, keepdims=True) + 1e-12
    rand = rand + inn * 0.004 - rn * (t / 2)
    for _ in range(3): rand[1:-1] = 0.25 * rand[:-2] + 0.5 * rand[1:-1] + 0.25 * rand[2:]
    ring = np.array([rand + 0.0045 * (np.cos(a_) * rn + np.sin(a_) * inn) for a_ in np.linspace(0, 2 * np.pi, 8, endpoint=False)]).transpose(1, 0, 2)
    st = [ring[:k1 - 1], ring[k1 + 1:k1 + nu - 4], ring[k1 + nu - 2:]]
    emit("rumpf_%s_saum = [%s] | %s | smooth(60)" % (name, ", ".join(fac(*werk.tube_mesh(r_)) for r_ in st), MAT[mat_]))
    if spange:
        a, b = P[4, 0], P[4, -1]
        c = (a + b) / 2; nn = c - np.array([0, YN, c[2]]); nn[2] = 0; nn /= np.linalg.norm(nn)
        c = c + nn * 0.006 - np.array([0, 0, 0.005])
        emit("rumpf_%s_spange = [cyl(0.016, 0.004, segs=32, axis=y) | bevel(outer_rim, 0.0015) | rot(0, 0, %.1f) | move(%s, %s, %s), sphere(0.006, segs=16, rings=8) | scale(1, 0.6, 1) | move(%s, %s, %s)] | %s | smooth(40)" % (
            name, np.degrees(np.arctan2(nn[1], nn[0])) - 90, f4(c[0]), f4(c[1]), f4(c[2]), f4(c[0] + nn[0] * 0.003), f4(c[1] + nn[1] * 0.003), f4(c[2]), MAT['messing']))
    return P

def koecher_oesen(stufe):
    """Anschlagpunkte des Köchergurts aus waffe<N>.sculta (Köcher-Transform + Maße) berechnen."""
    import re as _re
    try:
        src = open(os.path.join(mess.MENSCH, 'waffe%d.sculta' % stufe)).read()
    except Exception:
        return None
    m = _re.search(r'rumpf_koecher = .*?rot\(0, ([-\d.]+), 0\) \| rot\(([-\d.]+), 0, 0\) \| move\(([-\d.]+), ([-\d.]+), ([-\d.]+)\)', src)
    q = _re.search(r'_QX = ([\d.]+)', src)
    if not (m and q): return None
    QX = float(q.group(1))
    if stufe == 1:
        loc = [(-QX - 0.004, 0, 0.49), (QX + 0.004, 0, 0.09)]
    elif stufe == 2:
        loc = [(-QX * 0.995 - 0.015, 0.004, 0.44), (QX * 0.93 + 0.015, 0.004, 0.12)]
    else:
        QY = float(_re.search(r'_QY = ([\d.]+)', src).group(1))
        loc = [(-QX * 0.55, -QY * 1.0 - 0.002, 0.40), (QX * 0.55, -QY * 1.0 - 0.002, 0.16)]
    ay, ax_ = np.deg2rad(float(m.group(1))), np.deg2rad(float(m.group(2)))
    mv = np.array([float(m.group(3)), float(m.group(4)), float(m.group(5))])
    out = []
    for p in loc:
        x, y, z = p; x, z = x * np.cos(ay) + z * np.sin(ay), -x * np.sin(ay) + z * np.cos(ay)
        y, z = y * np.cos(ax_) - z * np.sin(ax_), y * np.sin(ax_) + z * np.cos(ax_)
        out.append(np.array([x, y, z]) + mv)
    out.sort(key=lambda p: -p[2])
    return out
