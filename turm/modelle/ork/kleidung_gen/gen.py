# Ork-Späher: Kleidung (kleidung1.sculta). Aufruf über bau.sh. Sculta Z-oben, Blick -Y, links = +X, Meter.
# Lagen von innen nach außen: Haut – Lendenschurz unten – Schürzen/Streifen – Gürtel (+ Schnalle, Beutel, Anhänger);
# Oberkörper: Haut – Brustriemen – (Fellkragen von HAAR) – Schulterstück. Wickel an Unterarmen und Füßen.
import os, sys, json
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import numpy as np
import mess, werk
from lib import *
import lib
rng = np.random.default_rng(11)
TEILE = os.environ.get('TEILE', 'alle').split(',')
def will(n): return 'alle' in TEILE or n in TEILE
OHNE_DEZ = bool(os.environ.get('OHNE_DEZ'))

# ---------------------------------------------------------------- Materialien (roh, speckig, abgenutzt)
mat('leder', (0.205, 0.130, 0.080), 0.62)              # dunkles, speckiges Leder
mat('leder_alt', (0.300, 0.205, 0.125), 0.78)          # abgewetztes, helleres Leder
mat('leder_flick', (0.255, 0.180, 0.105), 0.82)        # aufgenähter Flicken
mat('leder_rand', (0.150, 0.095, 0.060), 0.70)         # dunkle, schmutzige Ränder
mat('eisen', (0.300, 0.285, 0.265), 0.62, 0.70)        # grob geschmiedet, angelaufen
mat('eisen_rost', (0.235, 0.135, 0.080), 0.92, 0.30)
mat('eisen_alt', (0.215, 0.205, 0.195), 0.74, 0.60)   # Rost
mat('kordel', (0.205, 0.155, 0.100), 0.92)             # Sehnen-/Lederschnur
mat('leinen_schmutzig', (0.390, 0.330, 0.245), 0.96)   # Wickel
mat('leinen_dunkel', (0.285, 0.235, 0.170), 0.96)
mat('knochen', (0.735, 0.675, 0.545), 0.62)

HB = ['becken', 'oberschenkel_l', 'oberschenkel_r']
def zb(th): return 0.965 + 0.014 * np.sin(th)          # Gürtelmitte (vorn tiefer)
GW, GH = 0.046, 0.006                                   # Gürtelbreite, -dicke
LAGE = {}                                              # Werte für lagen.json
# ---- Verwitterung als Punktfarben (glTF COLOR_0, wird mit der Materialfarbe multipliziert): weiche Verläufe statt eigener Flächen
def _vc(achse, stops, mult=True):
    return "vcolor(ramp=[%s], axis=%s%s)" % (", ".join("(%s, (%s, %s, %s, 1))" % (f4(p), f4(c[0]), f4(c[1]), f4(c[2])) for p, c in stops), achse, ", multiply=true" if mult else "")
def flecken(achse, lo, hi, n, ton, staerke, seed, mult=True):
    """weiche, unregelmäßige Flecken entlang einer Achse: zufällige Stärke je Stützstelle (meist schwach, selten kräftig)"""
    r = np.random.default_rng(seed); ps = np.sort(lo + (hi - lo) * (np.arange(n) + r.uniform(0.15, 0.85, n)) / n)
    a = staerke * r.uniform(0, 1, n) ** 2.2
    st = [(lo - 0.01, (1, 1, 1))] + [(p, tuple(1 - k * (1 - np.array(ton)))) for p, k in zip(ps, a)] + [(hi + 0.01, (1, 1, 1))]
    return _vc(achse, st, mult)
def verlauf(achse, punkte, mult=True):
    return _vc(achse, punkte, mult)
ROST, SCHMUTZ, ERDE = (0.86, 0.56, 0.38), (0.70, 0.66, 0.60), (0.58, 0.52, 0.45)
VC = {}
LETZTE = {}

# ================================================================ Lendenschurz unten (zwischen den Beinen)
def lendenschurz_unten():
    haut = Haut(HB, 0.002)
    C = np.array([0.0, YC, 0.93])
    phis = np.linspace(-0.30, np.pi + 0.62, 150)
    def breite(p): return 0.155 - 0.095 * smoothstep(0.35, 1.35, p) + 0.065 * smoothstep(1.85, 2.75, p)
    nx = 11
    q = haut.P - C
    qphi = np.arctan2(-q[:, 2], -q[:, 1]); qr = np.hypot(q[:, 1], q[:, 2])
    rows = []; ok_rows = []
    for p in phis:
        w = breite(p); xs = np.linspace(-w / 2, w / 2, nx)
        msl = np.abs(np.angle(np.exp(1j * (qphi - p)))) < 0.012
        mid = msl & (np.abs(haut.P[:, 0]) < 0.010)
        if not mid.any(): rows.append(None); continue
        r0 = qr[mid].max()
        rr = []
        for x in xs:
            m = msl & (np.abs(haut.P[:, 0] - x) < 0.008) & (qr < r0 + 0.03)
            rr.append(qr[m].max() if m.any() else r0 - 0.02)
        rr = obere_huelle(xs, np.array(rr))
        d = np.array([0, -np.cos(p), -np.sin(p)])
        rows.append(C[None] + (rr + 0.003 + 0.0042)[:, None] * d[None] + xs[:, None] * np.array([1.0, 0, 0])[None])
    P = np.array([r for r in rows if r is not None])
    # oben vorn/hinten unter dem Gürtel enden
    zt_v = zb(1.5 * np.pi) + 0.011; zt_h = zb(0.5 * np.pi) + 0.009
    keep = [i for i in range(len(P)) if (P[i, nx // 2, 2] <= zt_v or P[i, nx // 2, 1] > YC + 0.05) and (P[i, nx // 2, 2] <= zt_h or P[i, nx // 2, 1] < YC)]
    P = P[keep[0]:keep[-1] + 1]
    # glätten entlang der Bahn (nur nach außen)
    for _ in range(3):
        Q = P.copy(); Q[1:-1] = (P[:-2] + 2 * P[1:-1] + P[2:]) / 4
        dP = Q - P; dirs = norm(P - C)
        P = P + dirs * np.maximum(0, (dP * dirs).sum(-1, keepdims=True))
    V, F = platte_aussen(P, 0.0042, C)
    emit("becken_lendenschurz_unten = " + fac(V, F) + " | " + MAT['leder'] + " | decimate(faces=1500) | smooth(60)")
    return P

# ================================================================ Schürzen vorn und hinten
def schuerze(nm, wolken, sgn, breite_o, breite_u, z_saum, risse, seed, gurt, spalten=(-1.0, 1.0), teil=None, mat=None):
    """Schurz, oben über den Gürtel geschlagen (Rolle über der Oberkante), dann vor dem Gürtel und am Körper herabhängend.
    gurt = (r, th) Mittellinie des Gürtels; spalten = Ausschnitt in u (-1..1) für geteilte Schurze."""
    rg = np.random.default_rng(seed)
    T_ = 0.0045                                                 # Lederstärke
    rgu, thg = gurt
    zf = np.arange(1.02, z_saum - 0.06, -0.004)
    R, th = polar_karte(HB, zf, 360, extra=wolken)
    # Gürtel je x auf dieser Seite: Mitte (y), Oberkante (z)
    seite = (sgn * np.sin(thg)) > 0.15
    bx = rgu[seite] * np.cos(thg[seite]); o = np.argsort(bx)
    bx = bx[o]; by = (sgn * rgu[seite] * np.sin(thg[seite]))[o]; bz = zb(thg[seite])[o] + GW / 2
    nc = max(8, int(round(44 * (spalten[1] - spalten[0]) / 2))); nr = 64; nroll = 6
    u = np.linspace(spalten[0], spalten[1], nc)
    zh = z_saum + 0.012 * np.sin(u * 3.1 + seed) + 0.006 * np.sin(u * 9.3 + 2 * seed)
    for (uc, tief, w) in risse: zh = zh + tief * np.clip(1 - np.abs(u - uc) / w, 0, 1) ** 1.6
    zh = zh + 0.020 * np.clip(1 - (u + 1) / 0.16, 0, 1) ** 1.5 + 0.015 * np.clip(1 - (1 - u) / 0.16, 0, 1) ** 1.5   # Ecken hochgezogen
    RHO = GH / 2 + 0.0026 + T_                                   # Außenradius der Rolle um die Gürtelkante
    Y = np.zeros((nr, nc)); Z = np.zeros((nr, nc)); X = np.zeros((nr, nc))
    Yr = np.zeros((nroll, nc)); Zr = np.zeros((nroll, nc)); Xr = np.zeros((nroll, nc))
    al = np.radians(np.linspace(118, 0, nroll))
    for j in range(nc):
        x0 = 0.5 * breite_o * u[j]
        ybc = np.interp(x0, bx, by); zt = np.interp(x0, bx, bz)
        Yr[:, j] = ybc + RHO * np.cos(al); Zr[:, j] = zt - GH / 2 + RHO * np.sin(al); Xr[:, j] = x0
        zr = np.linspace(zt - GH / 2 - 0.004, zh[j], nr)
        if sgn < 0: xb = 0.5 * (breite_o + (breite_u - breite_o) * smoothstep(zt - 0.03, zt - 0.15, zr)) * u[j]   # vorn über dem Gürtel gerafft, unten breiter
        else: xb = 0.5 * (breite_o + (breite_u - breite_o) * np.clip((zt - zr) / (zt - z_saum), 0, 1)) * u[j]
        if j in (0, nc - 1):                                    # Rand ausgefranst
            xb = xb * (1 + 0.012 * np.sin(zr * 140 + seed))
            if abs(u[j]) < 0.5: xb = xb + np.sign(u[j]) * 0.004 * np.sin(zr * 90 + seed)
        yy = []
        for zi, x in zip(zr, xb):
            i = np.argmin(np.abs(zf - zi)); r_ = R[i]
            px = r_ * np.cos(th); py = YC + r_ * np.sin(th)
            m = (np.abs(px - x) < 0.010) & (np.sign(py - YC) == sgn) & (r_ > 0)
            yy.append(np.max(sgn * (py[m] - YC)) if m.any() else 0.06)
        ecke = (0.011 if sgn < 0 else 0.0) * smoothstep(0.45, 1.0, abs(u[j])) * smoothstep(zt - 0.005, zt - 0.045, zr)   # vorn: Seiten stehen ab (Platz fürs Bein)
        Y[:, j] = np.maximum(np.array(yy) + 0.0065 + ecke, ybc + GH / 2 + 0.0025 + T_)
        Z[:, j] = zr; X[:, j] = xb
        Y[0, j] = max(Y[0, j], ybc + RHO)
    Yc = np.maximum.accumulate(Y, axis=0)
    Yc = mess.gauss1(mess.gauss1(Yc, 2.5, 0, False), 1.2, 1, False)
    Yc = np.maximum(Yc, Y)
    fr = smoothstep(0.90, 0.72, Z)
    Yc = Yc + fr * (0.004 * np.sin(X / 0.05 * np.pi + 0.8 + seed) + 0.0015 * np.sin(X / 0.021 * np.pi + seed)).clip(-0.0015, None)
    X = np.vstack([Xr, X]); Z = np.vstack([Zr, Z]); Yc = np.vstack([Yr, Yc])
    P = np.stack([X, YC + sgn * Yc, Z], -1)
    V, F = platte_aussen(P, T_, np.array([0, YC, 0.85]))
    name = teil or "becken_lendenschurz_%s" % nm
    LETZTE[name] = V
    emit(name + " = " + fac(V, F) + " | " + MAT[mat or ('leder_alt' if sgn < 0 else 'leder')] + " | decimate(faces=%d) | smooth(60)" % int(2900 * (spalten[1] - spalten[0]) / 2 + 200))
    return P

def flicken_vorn(P):
    """aufgenähter Flicken auf der Vorderschürze mit groben Stichen"""
    nr, nc, _ = P.shape
    i0, i1, j0, j1 = int(nr * 0.30), int(nr * 0.55), int(nc * 0.18), int(nc * 0.42)
    S = P[i0:i1 + 1, j0:j1 + 1].copy()
    N = werk.normals_grid(P, wrap=False)[i0:i1 + 1, j0:j1 + 1]
    if (N[..., 1].mean()) > 0: N = -N
    # leicht schief, Ecken gerundet: Gitter auf eine verzerrte Ellipse beschneiden ist aufwendig -> Ränder einziehen
    a, b = S.shape[:2]
    uu, vv = np.meshgrid(np.linspace(-1, 1, a), np.linspace(-1, 1, b), indexing='ij')
    k = (np.abs(uu) ** 6 + np.abs(vv) ** 6) ** (1 / 6)
    c = S.reshape(-1, 3).mean(0)
    S = S + N * 0.0062
    V, F = platte_aussen(S, 0.0024, c - np.array([0, -0.2, 0]))
    emit("becken_lendenschurz_vorn_flicken = " + fac(V, F) + " | " + MAT['leder_flick'] + " | smooth(50)")
    # Stiche entlang des Rands
    ring = [S[0, j] for j in range(b)] + [S[i, -1] for i in range(1, a)] + [S[-1, j] for j in range(b - 2, -1, -1)] + [S[i, 0] for i in range(a - 2, 0, -1)]
    nring = [N[0, j] for j in range(b)] + [N[i, -1] for i in range(1, a)] + [N[-1, j] for j in range(b - 2, -1, -1)] + [N[i, 0] for i in range(a - 2, 0, -1)]
    ring = np.array(ring); nring = np.array(nring); cc = ring.mean(0)
    st = []
    for k_ in range(0, len(ring), 3):
        p = ring[k_]; n = nring[k_]; inw = norm(cc - p)
        a_ = p + inw * 0.004 + n * 0.0011; m_ = p - inw * 0.0012 + n * 0.0011; b_ = p - inw * 0.0045 - n * 0.0051
        st.append("tube(%s, r=0.0009, segs=6)" % pl([a_, m_, b_]))
    emit("becken_lendenschurz_vorn_stiche = [%s] | %s | smooth(40)" % (", ".join(st), MAT['kordel']))

def streifen(seite, wolken):
    sg = 1 if seite == 'l' else -1
    zf = np.arange(1.0, 0.70, -0.004)
    R, th = polar_karte(HB, zf, 360, extra=wolken)
    parts = []; alle_v = []
    mitten = [-0.18, 0.04, 0.26]; laengen = [0.175, 0.215, 0.160] if seite == 'l' else [0.190, 0.165, 0.205]
    for k, (tc, L) in enumerate(zip(mitten, laengen)):
        tcw = tc if sg > 0 else np.pi - tc
        dth = 0.090
        tt = np.linspace(tcw - dth, tcw + dth, 7)
        z0 = zb(tcw) + 0.012; z1 = z0 - L
        nr = 30; Pk = np.zeros((nr, len(tt), 3))
        rows_r = []
        for i in range(nr):
            z = z0 + (z1 - z0) * i / (nr - 1)
            iz = np.argmin(np.abs(zf - z))
            rr = np.interp(np.mod(tt, 2 * np.pi), np.concatenate([th, th + 2 * np.pi]), np.concatenate([R[iz], R[iz]]))
            rows_r.append(rr)
        Rr = np.array(rows_r) + 0.005 + 0.0045
        Rr = np.maximum.accumulate(Rr, axis=0)
        Rr = np.maximum(mess.gauss1(Rr, 1.5, 0, False), Rr)
        Rr = np.max(Rr, axis=1, keepdims=True) * np.ones_like(Rr) * 0.35 + Rr * 0.65   # quer fast eben (steifes Leder)
        Rr = np.maximum(Rr, np.array(rows_r) + 0.0095)
        for i in range(nr):
            z = z0 + (z1 - z0) * i / (nr - 1)
            # Ende schräg/zerfranst
            zz = np.full(len(tt), z)
            if i == nr - 1: zz = zz + np.array([0.006, 0.001, 0.004, -0.003, 0.002, 0.008, 0.003]) * (1 if k % 2 else -1) ** np.arange(7)
            Pk[i] = np.stack([Rr[i] * np.cos(tt), YC + Rr[i] * np.sin(tt), zz], 1)
        V, F = platte_aussen(Pk, 0.0035, np.array([0, YC, z0]))
        parts.append(fac(V, F)); alle_v.append(V)
    emit("becken_lendenschurz_streifen_%s = [%s] | %s | decimate(faces=800) | smooth(55)" % (seite, ", ".join(parts), MAT['leder']))
    return np.vstack(alle_v)

# ================================================================ Gürtel, Schnalle, Zunge, Beutel, Anhänger
def guertel(wolken):
    nt = 180
    th = np.linspace(0, 2 * np.pi, nt, endpoint=False)
    zs = np.arange(1.03, 0.90, -0.004)
    R, thk = polar_karte(HB + ['rumpf'], zs, nt, extra=wolken)
    r = np.zeros(nt)
    for j in range(nt):
        m = np.abs(zs - zb(th[j])) < GW / 2 + 0.004
        r[j] = R[m, j].max()
    from scipy.ndimage import maximum_filter1d
    r = maximum_filter1d(r, 9, mode='wrap')
    r = np.maximum(r, mess.gauss1(r[None], 2.0, 1, True)[0]) + GH / 2 + 0.0022
    path = np.stack([r * np.cos(th), YC + r * np.sin(th), zb(th)], 1)
    nrm = np.stack([np.cos(th), np.sin(th), np.zeros(nt)], 1)
    V, F = riemen(path[::3], nrm[::3], GW, GH, closed=True, prof=6)
    emit("becken_schurzguertel = " + fac(V, F) + " | " + MAT['leder'] + " | smooth(45)")
    LAGE['guertel'] = dict(z_mitte_vorn=float(zb(1.5 * np.pi)), breite=GW)
    # Schnalle links vorn an der Hüfte, zwischen Vorderschurz und Seitenstreifen
    tb = 2 * np.pi - 0.36
    j = int(round(tb / (2 * np.pi) * nt)) % nt
    p0, n0 = path[j], nrm[j]
    T0 = norm(path[(j + 1) % nt] - path[j - 1]); B0 = np.array([0, 0, 1.0])
    c = p0 + n0 * (GH / 2 + 0.0047)
    hw, hl = GW / 2 + 0.008, 0.024
    ecken = [c + B0 * hw - T0 * hl, c + B0 * hw + T0 * hl, c - B0 * hw + T0 * hl, c - B0 * hw - T0 * hl]
    rahmen = []
    for a, b in zip(ecken, ecken[1:] + ecken[:1]):
        for t in np.linspace(0, 1, 5, endpoint=False): rahmen.append(a + (b - a) * t + n0 * 0.0008 * np.sin(7 * t))
    rahmen = glaetten(np.array(rahmen), 1, closed=True)
    dorn = [c + T0 * hl - n0 * 0.0005, c + n0 * 0.0042, c - T0 * (hl - 0.004) + n0 * 0.0022]
    emit("becken_schurzguertel_schnalle = [tube(%s, r=0.0042, segs=8), tube(%s, r=0.0022, segs=6)] | %s | smooth(40)" % (
        pl(np.vstack([rahmen, rahmen[:1]])), pl(dorn), MAT['eisen']))
    # Zunge: durch die Schnalle, kurzes Stück über dem Gürtel, dann nach unten hängend, schräg abgeschnitten
    pts = []; nr_ = []
    for k in range(6, 16):
        jj = (j + k) % nt
        pts.append(path[jj] + nrm[jj] * (GH + 0.0012 + 0.0016 * smoothstep(12, 15, k))); nr_.append(nrm[jj])
    V, F = riemen(np.array(pts), np.array(nr_), GW - 0.006, GH * 0.85)
    emit("becken_schurzguertel_zunge = " + fac(V, F) + " | " + MAT['leder'] + " | smooth(45)")
    return r, th

def beutel(rg_, thg):
    tb = 0.56
    j = np.argmin(np.abs(np.angle(np.exp(1j * (thg - tb)))))
    n = np.array([np.cos(tb), np.sin(tb), 0]); t = np.array([-np.sin(tb), np.cos(tb), 0])
    ztop = zb(tb) - GW / 2 + 0.006
    zs = np.arange(ztop, ztop - 0.11, -0.004)
    R, th = polar_karte(HB, zs, 360)
    jj = int(round(tb / (2 * np.pi) * 360)) % 360
    rmax = max(R[:, (jj - 8) % 360:(jj + 8) % 360 + 1].max() if jj + 8 < 360 else R[:, jj - 8:].max(), rg_[j] - GH / 2)
    d = 0.021
    c = np.array([0, YC, 0]) + n * (rmax + d + 0.010); c[2] = ztop - 0.050
    deg = np.degrees(tb) + 90
    emit("becken_beutel = sphere(1, segs=40, rings=26) | deform(\"taper\", axis=z, factor=0.35) | scale(0.034, %s, 0.050) | deform(\"noise\", amount=0.0014, scale=22, octaves=2, seed=5) | decimate(faces=800) | rot(0, 0, %s) | move(%s, %s, %s) | %s | smooth(89)" % (
        f4(d), f4(deg), f4(c[0]), f4(c[1]), f4(c[2]), MAT['leder_alt']))
    # Klappe und Schnur
    top = c + np.array([0, 0, 0.040]); cl = []
    for a in np.linspace(-1, 1, 9):
        cl.append(top + t * 0.030 * a + n * (d * 0.95 * np.sqrt(max(0, 1 - a * a)) + 0.004) - np.array([0, 0, 0.012 * (1 - a * a)]))
    emit("becken_beutel_schnur = tube(%s, r=0.0022, segs=6) | %s | smooth(40)" % (pl(cl), MAT['kordel']))
    # Lasche: vom Beutelhals außen über den Gürtel, oben umgeschlagen und vernietet
    rgu = max(rg_[(j + k) % len(rg_)] for k in range(-6, 7)) + GH / 2 + 0.0022
    pts = [c + np.array([0, 0, 0.0475]), c - n * (d * 0.5) + np.array([0, 0, 0.049])]
    for zz in np.linspace(zb(tb) - GW / 2 - 0.004, zb(tb) + GW / 2 + 0.002, 6): pts.append(np.array([0, YC, 0]) + n * rgu + np.array([0, 0, zz]))
    pts = kurve(np.array(pts), 300)
    T_ = norm(np.gradient(pts, axis=0)); nrm = norm(np.cross(T_, t))
    nrm = nrm * np.sign((nrm @ (n + np.array([0, 0, 1.0]))))[:, None]
    V, F = riemen(pts, nrm, 0.018, 0.0028, prof=5)
    kopf = np.array([0, YC, 0]) + n * (rgu + 0.0016) + np.array([0, 0, zb(tb) + GW / 2 - 0.006])
    emit("becken_beutel_lasche = [%s, sphere(0.0034, segs=8, rings=4) | scale(1, 1, 0.6) | rot(90, 0, %s) | move(%s, %s, %s)] | %s | smooth(45)" % (
        fac(V, F), f4(np.degrees(tb) - 90), f4(kopf[0]), f4(kopf[1]), f4(kopf[2]), MAT['leder']))

def anhaenger(rg_, thg):
    defs = [(np.pi - 0.38, 0.055, 'knochen'), (np.pi - 0.49, 0.075, 'zahn'), (np.pi - 0.60, 0.050, 'wirbel')]   # rechts hinten an der Hüfte
    for k, (tb, L, art) in enumerate(defs):
        j = np.argmin(np.abs(np.angle(np.exp(1j * (thg - tb)))))
        n = np.array([np.cos(tb), np.sin(tb), 0])
        z0 = zb(tb) - GW / 2 - 0.0035                          # hängt unter der Gürtelunterkante
        zs = np.arange(z0, z0 - L - 0.06, -0.004)
        R, th = polar_karte(HB, zs, 360, extra=[])
        jj = int(round(np.mod(tb, 2 * np.pi) / (2 * np.pi) * 360)) % 360
        rmax = max(R[:, [(jj + d) % 360 for d in range(-6, 7)]].max(), rg_[j] + GH / 2)
        a = np.array([0, YC, 0]) + n * (rg_[j] + GH / 2 + 0.0025); a[2] = z0               # 2 mm Luft: Gesäß wölbt sich beim Laufen unter dem Gürtel vor
        b = np.array([0, YC, 0]) + n * (rmax + 0.016); b[2] = z0 - L
        schnur = "tube(%s, r=0.0013, segs=6)" % pl([a, (a + b) / 2 + n * 0.006, b])
        x, y, z = b
        if art == 'knochen':
            ding = "[cyl(0.0040, 0.034, segs=8, at=(%s,%s,%s)), sphere(0.0068, segs=8, rings=5) | scale(1.25, 0.8, 0.9) | move(%s,%s,%s), sphere(0.0062, segs=8, rings=5) | scale(1.25, 0.8, 0.9) | move(%s,%s,%s)]" % (
                f4(x), f4(y), f4(z - 0.024), f4(x), f4(y), f4(z - 0.007), f4(x + 0.0005), f4(y), f4(z - 0.042))
        elif art == 'zahn':
            ding = "cone(0.0075, 0.0012, 0.046, segs=10) | rot(180, 0, 0) | deform(\"bend\", axis=z, angle=25) | move(%s, %s, %s)" % (f4(x), f4(y), f4(z - 0.002))
        else:
            ding = "torus(0.0085, 0.0042, segs=12, rings=6) | scale(1, 1, 1.5) | rot(90, 0, %s) | move(%s, %s, %s)" % (f4(np.degrees(tb) + 90), f4(x), f4(y), f4(z - 0.012))
        emit("becken_anhaenger_%d = %s | %s | smooth(40)" % (k + 1, ding, MAT['knochen']))
        emit("becken_anhaenger_%d_schnur = %s | %s | smooth(40)" % (k + 1, schnur, MAT['kordel']))

# ================================================================ Schildringe (aus waffe1.sculta gelesen)
def schildringe():
    import re
    def Rx(a): a = np.radians(a); c, s = np.cos(a), np.sin(a); return np.array([[1, 0, 0], [0, c, -s], [0, s, c]])
    def Ry(a): a = np.radians(a); c, s = np.cos(a), np.sin(a); return np.array([[c, 0, s], [0, 1, 0], [-s, 0, c]])
    def Rz(a): a = np.radians(a); c, s = np.cos(a), np.sin(a); return np.array([[c, -s, 0], [s, c, 0], [0, 0, 1]])
    zahl = r'(-?[\d.]+)'
    try:
        txt = open(os.path.join(mess.ORK, 'waffe1.sculta')).read()
        rl = re.search(r'_ringe = \[(.*?)\] \|', txt).group(1)
        tori = re.findall(r'torus\(%s, %s[^)]*\) \| rot\(0, 90, 0\) \| move\(%s, %s, %s\)' % ((zahl,) * 5), rl)
        m = re.search(r'rumpf_schild = _schild_lokal \| scale\(%s\) \| rot\(%s, 0, 0\) \| rot\(0, %s, 0\) \| rot\(0, 0, %s\) \| move\(%s, %s, %s\)' % ((zahl,) * 7), txt)
        sk, a, b, c, tx, ty, tz = map(float, m.groups())
        R = Rz(c) @ Ry(b) @ Rx(a); Tm = np.array([tx, ty, tz])
        ringe = []
        for t in tori:
            Rr, rr, x, y, z = map(float, t)
            ringe.append(dict(c=R @ (sk * np.array([x, y, z])) + Tm, achse=R @ np.array([1.0, 0, 0]), hoch=R @ np.array([0, 1.0, 0]),
                              aus=R @ np.array([0, 0, 1.0]), R=sk * Rr, r=sk * rr))
        ringe.sort(key=lambda q: q['c'][0])          # [rechts (x klein), links]
        if len(ringe) == 2: return ringe
    except Exception as e:
        sys.stderr.write('Schildringe nicht gelesen (%s), nehme feste Werte\n' % e)
    ax = norm(np.array([-0.982, -0.04, 0.187])); ho = np.array([0.191, -0.204, 0.96]); au = np.array([0, 0.978, 0.208])
    return [dict(c=np.array([-0.0253, 0.0514, 1.4172]), achse=ax, hoch=ho, aus=au, R=0.01305, r=0.00244),
            dict(c=np.array([0.0861, 0.0555, 1.3978]), achse=ax, hoch=ho, aus=au, R=0.01305, r=0.00244)]

# ================================================================ Brustriemen (rechte Schulter – Brust – linke Flanke – Rücken durch beide Ringe)
def brustriemen():
    ringe = schildringe(); R1, R2 = ringe[0], ringe[1]
    ax = norm(R1['achse'] if R1['achse'][0] < 0 else -R1['achse'])          # Laufrichtung zwischen den Ringen: nach -x
    haut = Haut(['rumpf', 'hals', 'becken'], 0.0018)
    W0, WR, H0, HR, GAP = 0.026, 0.012, 0.0036, 0.0028, 0.0026
    RV = 0.0040                                               # Versatz in den Ringen zur Haut hin (Lasche des Schilds)
    loch = R1['R'] - R1['r']
    LAGE['schildringe'] = dict(loch_radius=float(loch), riemen_an_ringen=[WR, HR], spiel=float(loch - np.hypot(WR / 2, HR / 2)))
    def strahl(o, d):
        o = np.asarray(o, float); d = norm(np.asarray(d, float))
        q = haut.P - o; t = q @ d; r = np.linalg.norm(q - t[:, None] * d, axis=1)
        for tol in (0.004, 0.007, 0.011):                        # Haut nur grob abgetastet: Suchradius notfalls erweitern
            m = (r < tol) & (t > 0)
            if m.any(): return o + d * t[m].max()
        raise ValueError('Brustriemen: Strahl ohne Haut bei %s' % o)
    # Schulter: Bahn wie mit HAAR abgestimmt (RIEMEN in haare_gen.py), je Probe senkrecht auf die Haut gelegt
    RM = np.array([(-0.078, 0.046, 1.452), (-0.112, 0.020, 1.492), (-0.128, -0.035, 1.508),
                   (-0.126, -0.100, 1.476), (-0.098, -0.150, 1.420), (-0.040, -0.182, 1.352)])
    S = []
    for a_, b_ in zip(RM[:-1], RM[1:]):
        for u in ([0, 0.5] if np.linalg.norm(b_ - a_) > 0.05 else [0]):
            p = a_ + (b_ - a_) * u
            for rad in (0.022, 0.032, 0.045):                   # Bahn liegt vorn an der Schulter tiefer: Umkreis notfalls erweitern
                ids = haut.kd.query_ball_point(p, rad); nn = haut.N[ids]
                nn = nn[nn[:, 2] > -0.4]                        # Schulterhaut zeigt nie steil nach unten (Splitter-Dreieck im Körper)
                if len(nn) > 20: break
            d = norm(np.median(nn[(nn @ norm(nn.mean(0))) > 0.3], axis=0))
            S.append((p - d * 0.05, d))
    S.append((RM[-1] - np.array([0, -1, 0]) * 0.05, (0, -1, 0.1)))
    S = S + [
         ((0.035, -0.050, 1.290), (0, -1, 0)), ((0.105, -0.050, 1.240), (0.1, -1, 0)), ((0.100, -0.050, 1.205), (0.7, -0.7, 0)),
         ((0.090, -0.030, 1.192), (1, 0, 0)), ((0.090, -0.010, 1.212), (0.7, 0.7, 0)), ((0.110, -0.020, 1.268), (0.5, 1, 0)),
         ((0.130, -0.020, 1.322), (0.3, 1, 0)), ((0.122, -0.020, 1.374), (0.1, 1, 0))]
    r1 = R1['c'] - RV * R1['aus']; r2 = R2['c'] - RV * R2['aus']
    K = np.array([r1, r1 + ax * 0.016] + [strahl(o, d) for o, d in S] + [r2 - ax * 0.016, r2])
    P = kurve(K, 260, closed=True)
    n = len(P)
    # Ringzonen: Abstand zur Ringachse-Strecke
    def ringnaehe(Q):
        a = R2['c']; b = R1['c']; ab = b - a; t = np.clip(((Q - a) @ ab) / (ab @ ab), 0, 1)
        return np.linalg.norm(Q - (a + t[:, None] * ab), axis=1)
    dr = ringnaehe(P)
    fest = smoothstep(0.022, 0.008, dr)                         # 1: auf der Ringachse
    wid = WR + (W0 - WR) * smoothstep(0.024, 0.060, dr)
    hh = HR + (H0 - HR) * smoothstep(0.024, 0.060, dr)
    # Hautnormale je Station
    T = norm(np.roll(P, -1, 0) - np.roll(P, 1, 0))
    N = np.zeros_like(P)
    for i in range(n):
        ids = haut.kd.query_ball_point(P[i], 0.018)
        nn = haut.N[ids].mean(0) if ids else norm(P[i] - np.array([0, YC, P[i, 2]]))
        N[i] = norm(nn - (nn @ T[i]) * T[i])
    for _ in range(6): N = norm(np.roll(N, 1, 0) + 2 * N + np.roll(N, -1, 0)); N = norm(N - (N * T).sum(1, keepdims=True) * T)
    # an den Ringen: Breite entlang "hoch", Normale = "aus"
    Nr = norm(R1['aus'] - (R1['aus'] @ ax) * ax)
    N = norm(N * (1 - fest[:, None]) + Nr[None] * fest[:, None]); N = norm(N - (N * T).sum(1, keepdims=True) * T)
    # Abheben: Innenfläche GAP über der höchsten Haut im Fußabdruck
    off = np.zeros(n)
    for i in range(n):
        e = haut.heben(P[i], N[i], T[i], wid[i] + 0.008, 0.007)
        off[i] = (e if e is not None else 0) + GAP + hh[i] / 2
    off = np.maximum(off, mess.gauss1(off[None], 3, 1, True)[0])
    for _ in range(2): off = np.maximum(off, mess.gauss1(off[None], 2, 1, True)[0])
    Q = P + N * off[:, None]
    # auf der Ringachse festhalten (Mitte des Rings), Übergang weich
    a = R2['c'] - RV * R2['aus']; b = R1['c'] - RV * R1['aus']; ab = b - a
    t = np.clip(((Q - a) @ ab) / (ab @ ab), -0.25, 1.25)
    L = a + t[:, None] * ab
    Q = Q * (1 - fest[:, None]) + L * fest[:, None]
    for _ in range(4):                                          # glätten, ohne die Ringstrecke zu verschieben
        Qs = (np.roll(Q, 1, 0) + 2 * Q + np.roll(Q, -1, 0)) / 4
        k = (1 - fest)[:, None]; Q = Q * (1 - k) + Qs * k
    # nachprüfen: nirgends näher als GAP an der Haut (sonst nach außen schieben)
    for _ in range(3):
        T = norm(np.roll(Q, -1, 0) - np.roll(Q, 1, 0)); N = norm(N - (N * T).sum(1, keepdims=True) * T)
        add = np.zeros(n)
        for i in range(n):
            e = haut.heben(Q[i], N[i], T[i], wid[i] + 0.006, 0.006, tief=0.03, hoch=0.03)
            if e is not None: add[i] = max(0, e + GAP + hh[i] / 2)
        add = np.maximum(add, mess.gauss1(add[None], 2, 1, True)[0])
        Q = Q + N * (add * (1 - fest))[:, None]                 # in den Ringen bleibt der Riemen auf der Ringstrecke (sonst an der Schildlasche)
    for it in range(5):                                         # Strahltest der fertigen Riemenpunkte, betroffene Stationen anheben
        V, F = riemen(Q, N, wid, hh, closed=True, prof=5)
        nring = len(V) // n
        m = innen_koerper(V[:n * nring] - 0.0003 * 0, ['rumpf', 'hals', 'becken', 'oberarm_l', 'oberarm_r']).reshape(n, nring).any(1)
        if not m.any(): break
        add = np.minimum(1, mess.gauss1(m[None].astype(float), 1.5, 1, True)[0] * 3)
        T = norm(np.roll(Q, -1, 0) - np.roll(Q, 1, 0)); Nq = norm(N - (N * T).sum(1, keepdims=True) * T)
        Q = Q + Nq * (0.0007 * add * (1 - fest))[:, None]
    LAGE['brustriemen'] = dict(breite=W0, dicke=H0, abstand_innen=GAP, bahn=[[round(float(c), 4) for c in q] for q in Q[::6]])
    V, F = riemen(Q, N, wid, hh, closed=True, prof=5)
    LETZTE['riemen'] = (V, F, Q)
    emit("rumpf_brustriemen = " + fac(V, F) + " | " + MAT['leder'] + " | decimate(faces=2600) | smooth(50)")
    # Schnalle vorn auf der Brust (links unten), mit überstehendem Ende
    ib = int(np.argmin(np.linalg.norm(Q - np.array([0.085, -0.19, 1.255]), axis=1)))
    p0, n0, t0 = Q[ib], N[ib], T[ib]; b0 = np.cross(t0, n0)
    c = p0 + n0 * (hh[ib] / 2 + 0.0034)
    hw, hl = wid[ib] / 2 + 0.006, 0.019
    ecken = [c + b0 * hw - t0 * hl, c + b0 * hw + t0 * hl, c - b0 * hw + t0 * hl, c - b0 * hw - t0 * hl]
    rahmen = []
    for e0, e1 in zip(ecken, ecken[1:] + ecken[:1]):
        for tt in np.linspace(0, 1, 5, endpoint=False): rahmen.append(e0 + (e1 - e0) * tt + n0 * 0.0006 * np.sin(5 * tt))
    rahmen = glaetten(np.array(rahmen), 1, closed=True)
    dorn = [c - t0 * hl + n0 * 0.0002, c + n0 * 0.0036, c + t0 * (hl - 0.004) + n0 * 0.0020]
    emit("rumpf_brustriemen_schnalle = [tube(%s, r=0.0036, segs=8), tube(%s, r=0.0019, segs=6)] | %s | smooth(40)" % (
        pl(np.vstack([rahmen, rahmen[:1]])), pl(dorn), MAT['eisen']))
    # Riemenende: liegt von der Schnalle aus 9 cm auf dem Riemen (Richtung Schulter), Ende schräg abgerissen
    pts = []; nrm = []
    for k in range(7, 30):
        j = (ib - k) % n
        pts.append(Q[j] + N[j] * (hh[j] + 0.0010)); nrm.append(N[j])
    V, F = riemen(np.array(pts), np.array(nrm), wid[ib] - 0.003, H0 * 0.85, prof=6)
    emit("rumpf_brustriemen_ende = " + fac(V, F) + " | " + MAT['leder_alt'] + " | smooth(50)")
    # grob vernähte Flickstelle hinten unter dem linken Arm (Querstiche)
    st = []
    for k in range(5):
        j = int(np.argmin(np.linalg.norm(Q - np.array([0.165, -0.02, 1.196]), axis=1))) + k * 2
        j %= n; b_ = np.cross(T[j], N[j]); top = Q[j] + N[j] * (hh[j] / 2 + 0.0004)
        st.append("tube(%s, r=0.0008, segs=6)" % pl([top - b_ * wid[j] * 0.42, top + N[j] * 0.0007, top + b_ * wid[j] * 0.42]))
    emit("rumpf_brustriemen_stiche = [%s] | %s | smooth(40)" % (", ".join(st), MAT['kordel']))
    return Q, N, wid, hh

# ================================================================ Schulterstück rechts (genietetes Eisen, Lederfutter, Flickblech)
# Name: oberarm_r_eisen* -> Gelenkkette 'arm' (folgt der Haut darunter; starr 'schulterstueck' sticht in Bewegung durch Arm und Rumpf)
SCHULTER_NAME = os.environ.get('SCHULTER_NAME', 'oberarm_r_eisen')
def schulterstueck():
    SCH, ELL = G['oberarm_r'], G['unterarm_r']
    C = SCH + np.array([0.004, 0.006, -0.010])                   # Kugelmitte knapp unter dem Schultergelenk
    haut = Haut(['oberarm_r', 'rumpf', 'hals'], 0.0018)
    def richtung(phi, beta):                                      # phi: in der Frontalebene vom Scheitel (0) nach außen/unten (+)
        phi = np.radians(phi); beta = np.radians(beta)
        return np.stack([-np.sin(phi) * np.cos(beta), np.sin(beta) * np.ones_like(phi), np.cos(phi) * np.cos(beta)], -1)
    q = haut.P - C
    def r_haut(D):
        out = np.zeros(D.shape[:-1])
        for idx in np.ndindex(out.shape):
            d = D[idx]; t = q @ d; rr = np.linalg.norm(q - t[:, None] * d, axis=1)
            m = (rr < 0.006) & (t > 0) & (t < 0.17)
            out[idx] = t[m].max() if m.any() else 0.06
        return out
    teile_ = []; grids = []
    rg = np.random.default_rng(7)
    # Kappe und zwei Folgen: (phi0, phi1, beta-Spanne, Zeilen, Abstand innen)
    lagen = [(-30, 86, 66, 24, 0.0150), (78, 100, 60, 7, 0.0), (93, 113, 55, 7, 0.0)]
    nb = 30
    r_unten = None
    for k, (p0, p1, bmax, nr_, gap) in enumerate(lagen):
        PH, BE = np.meshgrid(np.linspace(p0, p1, nr_), np.linspace(-bmax, bmax, nb), indexing='ij')
        if k == 0:                                                # vordere innere Ecke zurücknehmen (Hals und Fell beim Brüllen)
            BE = np.where(BE < 0, BE * (1 - 0.30 * smoothstep(15, -20, PH)), BE)
        D = richtung(PH, BE)
        R = r_haut(D)
        # Hülle: Mulden überbrücken, glatt
        for _ in range(3): R = np.maximum(R, mess.gauss1(mess.gauss1(R, 1.5, 0, False), 1.5, 1, False))
        R = mess.gauss1(mess.gauss1(R, 1.0, 0, False), 1.0, 1, False)
        if k == 0:
            innen = smoothstep(10, -25, PH)                       # am Hals mehr Luft (Fellkragen darunter)
            R = R + gap + 0.010 * innen + 0.004 * np.cos(np.radians(BE) * 1.3) ** 2
            xa = np.abs((C + R[..., None] * D)[..., 0])
            # Wunsch HAAR (+5 mm innen) geprüft: mit Kette 'arm' verschlechtert er die Lage (Brüllen: Nieten 4 mm im Fell), ohne ihn und mit
            # zurückgenommener Vorderecke keine Berührung in allen Clips -> Standard 0 (HUB=0.005 baut die Variante)
            R = R + float(os.environ.get("HUB", "0.0")) * smoothstep(0.215, 0.185, xa)
        else:
            # jede Folge liegt 3 mm außerhalb der Unterkante der vorigen und mindestens 14 mm über der Haut
            R = np.maximum(R + 0.014, np.interp(BE[0], r_unten[0], r_unten[1])[None, :] + 0.0030 + 0.0026)
            R = R + 0.002 * (PH - p0) / (p1 - p0)
        P = C + R[..., None] * D
        if k == 0: r_unten = (BE[-1], R[-1] if True else None)
        else: r_unten = (BE[-1], R[-1])
        nr2, nc_ = P.shape[:2]
        uu = np.linspace(-1, 1, nc_)[None, :] * np.ones((nr2, 1)); vv = np.linspace(0, 1, nr2)[:, None] * np.ones((1, nc_))
        rel = 0.0026 * np.exp(-(uu / 0.09) ** 2) * (k == 0) * smoothstep(0.05, 0.25, vv)
        for _ in range(5 if k == 0 else 2):
            cu, cv, rad, tief = rg.uniform(-0.8, 0.8), rg.uniform(0.15, 0.85), rg.uniform(0.12, 0.24), rg.uniform(0.0008, 0.0015)
            rel = rel - tief * np.exp(-(((uu - cu) / rad) ** 2 + ((vv - cv) / (rad * 1.4)) ** 2))
        rel = rel + 0.0010 * (np.exp(-((1 - np.abs(uu)) / 0.06) ** 2) + np.exp(-(vv / 0.08) ** 2) + np.exp(-((1 - vv) / 0.08) ** 2))
        V, F = platte_aussen(P, 0.0026, C, relief=rel)
        teile_.append(fac(V, F)); grids.append((P, rel))
    emit("_schulter_eisen = [%s]" % ", ".join(teile_))
    emit("%s = _schulter_eisen | %s | decimate(faces=2600) | smooth(40)" % (SCHULTER_NAME, MAT['eisen']))
    # Nieten: obere Kante der Kappe und je Folge eine Reihe
    nieten = []
    for k, (P, rel) in enumerate(grids):
        Nn = werk.normals_grid(P, wrap=False)
        if ((P[P.shape[0] // 2, P.shape[1] // 2] - SCH) @ Nn[P.shape[0] // 2, P.shape[1] // 2]) < 0: Nn = -Nn
        reihe = 2 if k == 0 else 3
        for j in np.linspace(3, P.shape[1] - 4, 8 if k == 0 else 6).astype(int):
            q = P[reihe, j] + Nn[reihe, j] * (rel[reihe, j] + 0.0002)
            nieten.append("sphere(0.0042, segs=8, rings=4) | scale(1, 1, 0.55) | %s | move(%s, %s, %s)" % (
                "rot(%s, %s, 0)" % (f4(np.degrees(np.arctan2(-Nn[reihe, j][1], Nn[reihe, j][2]))), f4(np.degrees(np.arcsin(np.clip(Nn[reihe, j][0], -1, 1))))), f4(q[0]), f4(q[1]), f4(q[2])))
    emit("%s_nieten = [%s] | %s | smooth(40)" % (SCHULTER_NAME, ", ".join(nieten), MAT['eisen']))
    # Lederfutter: schaut unten und an den Seiten 5 mm unter dem Eisen hervor
    P0 = grids[-1][0]
    nr_, nc_ = P0.shape[:2]
    Nn = werk.normals_grid(P0, wrap=False)
    if ((P0[nr_ // 2, nc_ // 2] - SCH) @ Nn[nr_ // 2, nc_ // 2]) < 0: Nn = -Nn
    L = P0[nr_ - 5:, :].copy() - Nn[nr_ - 5:, :] * 0.0040
    ext = (L[-1] - L[-2]); L = np.vstack([L, (L[-1] + ext * 1.6)[None]])
    V, F = platte_aussen(L, 0.0028, SCH)
    emit("%s_leder = %s | %s | smooth(50)" % (SCHULTER_NAME, fac(V, F), MAT['leder_rand']))
    # Flickblech vorn auf der Kappe, mit vier Nieten
    P, rel = grids[0]; nr_, nc_ = P.shape[:2]
    Nn = werk.normals_grid(P, wrap=False)
    if ((P[nr_ // 2, nc_ // 2] - SCH) @ Nn[nr_ // 2, nc_ // 2]) < 0: Nn = -Nn
    a0, a1, b0, b1 = int(nr_ * 0.38), int(nr_ * 0.72), int(nc_ * 0.14), int(nc_ * 0.36)
    S = P[a0:a1 + 1, b0:b1 + 1] + Nn[a0:a1 + 1, b0:b1 + 1] * (rel[a0:a1 + 1, b0:b1 + 1].max() + 0.0006)[..., None] * 0
    S = P[a0:a1 + 1, b0:b1 + 1] + Nn[a0:a1 + 1, b0:b1 + 1] * (np.maximum(rel[a0:a1 + 1, b0:b1 + 1], 0) + 0.0030)[..., None]
    V, F = platte_aussen(S, 0.0018, SCH)
    emit("%s_flicken = %s | %s | smooth(40)" % (SCHULTER_NAME, fac(V, F), MAT['eisen_alt']))
    nf = []
    for (a, b) in [(1, 1), (1, -2), (-2, 1), (-2, -2)]:
        q = S[a, b]; n_ = Nn[a0:a1 + 1, b0:b1 + 1][a, b]; q = q + n_ * 0.0002
        nf.append("sphere(0.0034, segs=8, rings=4) | scale(1, 1, 0.55) | rot(%s, %s, 0) | move(%s, %s, %s)" % (
            f4(np.degrees(np.arctan2(-n_[1], n_[2]))), f4(np.degrees(np.arcsin(np.clip(n_[0], -1, 1)))), f4(q[0]), f4(q[1]), f4(q[2])))
    emit("%s_flicken_nieten = [%s] | %s | smooth(40)" % (SCHULTER_NAME, ", ".join(nf), MAT['eisen']))
    LAGE['schulterstueck'] = dict(name=SCHULTER_NAME, innen_abstand_kappe=lagen[0][4], innenkante_x=float(min(abs(g[0][..., 0]).min() for g in grids)))

# ================================================================ Wickel (Unterarme, Füße): Schale über der Haut mit spiraligen Lagen
_NACHBARN = {'unterarm_l': ['oberarm_l'], 'unterarm_r': ['oberarm_r'], 'fuss_l': [], 'fuss_r': []}
def wickel_schale(names, achse_pts, s0, s1, nt, gap, t, pitch, h, seed, extra=(), ds=0.003, up=(0, 0, 1), boden=None, gap_fn=None):
    """Röhrenförmiger Wickel um eine Achse: Innenfläche gap über der Haut (Mulden überbrückt), außen spiralige Stoffbahnen.
    Gibt (P_aussen, relief, V, F, achse, ss, th) zurück."""
    rg_ = np.random.default_rng(seed)
    A = mess.Achse(achse_pts, up=up)
    ss = np.arange(s0, s1 + 1e-9, ds)
    R, fr, th = mess.schnitt_karte(haut_tris(*names), A, ss, nt)
    for W in extra:                                  # frühere Lagen (Punktwolken) mitnehmen
        W = np.asarray(W).reshape(-1, 3)
        for k, (p, d, u, v) in enumerate(fr):
            q = W - p; a = q @ d; m = np.abs(a) < ds * 0.75
            if not m.any(): continue
            x = q[m] @ u; y = q[m] @ v; r = np.hypot(x, y); tt = np.mod(np.arctan2(y, x), 2 * np.pi)
            j = np.minimum((tt / (2 * np.pi) * nt).astype(int), nt - 1)
            Rk = np.nan_to_num(R[k], nan=0); np.maximum.at(Rk, j, r); R[k] = Rk
    R = mess.fill(R)
    # sicherer Rand: alle Hautproben im Abschnitt (±ds) und Winkelfach (±1) mitnehmen
    hp, _ = proben(names, 0.0015)
    ns_, nt_ = R.shape
    for k, (p, d, u, v) in enumerate(fr):
        q = hp - p; a = q @ d; m = np.abs(a) < ds * 1.0
        if not m.any(): continue
        x = q[m] @ u; y = q[m] @ v; r = np.hypot(x, y); tt = np.mod(np.arctan2(y, x), 2 * np.pi)
        j = np.minimum((tt / (2 * np.pi) * nt_).astype(int), nt_ - 1)
        for dj in (-1, 0, 1): np.maximum.at(R[k], (j + dj) % nt_, r)
    # konvexe Hülle je Querschnitt (Stoff spannt über Sehnen und Mulden)
    for k in range(len(ss)): R[k] = np.maximum(R[k], mess.hull_r(th, R[k]))
    R = mess.schliessen(R, 1.5, 1.5, 2)
    gg = gap if gap_fn is None else gap_fn(ss[:, None], th[None, :])
    Rin = R + gg
    # nachbessern: Innenfläche darf nirgends in der Haut liegen (Strahltest), sonst dort anheben
    pruef_namen = list(names) + [n for n in _NACHBARN.get(names[0], [])]
    for it in range(5):
        Pin = mess.gitter(fr, th, Rin - 0.0003)
        m = innen_koerper(Pin.reshape(-1, 3), pruef_namen).reshape(Rin.shape)
        if not m.any(): break
        add = mess.gauss1(mess.gauss1(m.astype(float), 1.0, 0, False), 1.0, 1, True)
        Rin = Rin + 0.0008 * np.minimum(1, add * 3)
    # Spiralbahnen: Sägezahn (jede Bahn liegt mit ihrer Vorderkante über der nächsten)
    S, TH = np.meshgrid(ss, th, indexing='ij')
    f = np.mod((S - s0) / pitch - TH / (2 * np.pi), 1.0)
    rel = h * f * (1 - smoothstep(0.93, 1.0, f)) + 0.0004 * np.sin(TH * 7 + S * 90 + seed)
    for _ in range(14):                              # Knubbel/Falten
        cs, ct, w_, a_ = rg_.uniform(s0, s1), rg_.uniform(0, 2 * np.pi), rg_.uniform(0.008, 0.02), rg_.uniform(-0.0008, 0.0011)
        dth = np.angle(np.exp(1j * (TH - ct)))
        rel = rel + a_ * np.exp(-((S - cs) / w_) ** 2 - (dth / (w_ * 30)) ** 2)
    rel = np.maximum(rel, 0) * smoothstep(0, 0.006, S - s0) * smoothstep(0, 0.006, s1 - S) + 0.0002
    Pout = mess.gitter(fr, th, Rin + t)
    if boden is not None:                            # nie unter die Sohlenhöhe
        Pin = mess.gitter(fr, th, Rin)
        low = Pin[..., 2] - boden
        if (low < 0).any(): sys.stderr.write('Wickel unter Boden: %.4f\n' % low.min())
    V, F = werk.schale(Pout, t, wrap=True, relief=rel)
    return Pout, rel, V, F, A, ss, th, fr

def unterarm_wickel(seite, s0, s1, seed):
    sg = 1 if seite == 'l' else -1
    U, H = G['unterarm_' + seite], G['hand_' + seite]
    pts = [U, H + (H - U) * 0.06]
    Pout, rel, V, F, A, ss, th, fr = wickel_schale(['unterarm_' + seite, 'hand_' + seite], pts, s0, s1, 40, 0.0016, 0.0017, 0.030, 0.0027, seed, ds=0.0025)
    emit("unterarm_%s_wickel = %s | %s | decimate(faces=2400) | smooth(38)" % (seite, fac(V, F), MAT['leinen_schmutzig' if seite == 'l' else 'leinen_dunkel']))
    # Schnur: zwei enge Windungen nahe dem Handgelenk und eine am oberen Ende, auf der Außenfläche
    N = werk.normals_grid(Pout, wrap=True)
    def schnur_ring(s_mitte, wind, steig):
        pts_ = []
        for a in np.linspace(0, 2 * np.pi * wind, int(40 * wind)):
            s_ = s_mitte + steig * a / (2 * np.pi)
            i = np.clip(np.searchsorted(ss, s_), 1, len(ss) - 2); j = int(np.mod(a, 2 * np.pi) / (2 * np.pi) * len(th)) % len(th)
            p, d, u, v = A.at(s_)
            # Radius der Außenfläche + Relief an dieser Stelle, plus Schnurradius
            q = Pout[i, j] + N[i, j] * (rel[max(0, i - 2):i + 3].max() + 0.0013)
            r_ = np.linalg.norm((q - p) - ((q - p) @ d) * d)
            pts_.append(p + r_ * (np.cos(a) * u + np.sin(a) * v))
        return kurve(glaetten(np.array(pts_), 2), 90)
    k1 = schnur_ring(s1 - 0.020, 2.0, 0.006); k2 = schnur_ring(s0 + 0.014, 1.0, 0.005)
    emit("unterarm_%s_wickel_schnur = [tube(%s, r=0.0012, segs=6), tube(%s, r=0.0012, segs=6)] | %s | smooth(50)" % (seite, pl(k1), pl(k2), MAT['kordel']))
    # loses Bahnende am oberen Rand (liegt außen auf, hängt 3 cm herab)
    j0 = int(len(th) * (0.62 if seite == 'l' else 0.38)); i0 = int(np.searchsorted(ss, s0 + 0.026))
    bahn = []; nrm = []
    for k in range(9):
        i = min(i0 + k, len(ss) - 1)
        bahn.append(Pout[i, j0] + N[i, j0] * (rel[i, j0] + 0.0011 + 0.0006 * k)); nrm.append(N[i, j0])
    V, F = riemen(np.array(bahn), np.array(nrm), 0.020, 0.0014, prof=5)
    emit("unterarm_%s_wickel_ende = %s | %s | smooth(55)" % (seite, fac(V, F), MAT['leinen_dunkel' if seite == 'l' else 'leinen_schmutzig']))

def fuss_lappen(seite, seed):
    sg = 1 if seite == 'l' else -1
    xf = G['fuss_' + seite][0]
    namen = ['fuss_' + seite, 'unterschenkel_' + seite]
    # 1) Mittelfuß: Röhre um die Fußlängsachse (unter dem Gewölbe hindurch, Sohle bleibt über 4 mm)
    a0 = np.array([xf - sg * 0.001, -0.124, 0.028]); a1 = np.array([xf, -0.024, 0.045])
    def gap_mf(S, TH):
        unten = np.clip(-np.cos(TH), 0, 1) ** 2 if False else 0
        return 0.0011 + 0 * S
    Pm, relm, V, F, Am, ssm, thm, frm = wickel_schale(namen, [a0, a1], 0.006, 0.090, 36, 0.0010, 0.0016, 0.024, 0.0020, seed, ds=0.003, up=(0, 0, 1))
    # Boden prüfen: Innenfläche über z = 0.0045, sonst Röhre unten anheben ist nicht möglich -> melden
    zmin = (Pm[..., 2] - 0.0016 - relm.min()).min()
    LAGE.setdefault('fuss', {})['mittelfuss_unterkante_' + seite] = float(Pm[..., 2].min() - 0.0016)
    emit("fuss_%s_lappen = %s | %s | decimate(faces=1500) | smooth(40)" % (seite, fac(V, F), MAT['leinen_dunkel' if seite == 'l' else 'leinen_schmutzig']))
    # 2) Knöchel und Ferse: Röhre um die Unterschenkelachse, waagerechte Schnitte, über dem Mittelfußwickel
    k0 = np.array([xf, -0.016, 0.052]); k1 = np.array([xf, 0.003, 0.100]); k2 = np.array([xf - sg * 0.004, 0.006, 0.175])
    Pk, relk, V, F, Ak, ssk, thk, frk = wickel_schale(namen, [k0, k1, k2], 0.0, 0.118, 40, 0.0013, 0.0018, 0.026, 0.0022, seed + 1,
                                                      extra=[Pm + werk.normals_grid(Pm, True) * relm[..., None]], ds=0.003, up=(0, -1, 0.3))
    emit("fuss_%s_lappen_knoechel = %s | %s | decimate(faces=1500) | smooth(40)" % (seite, fac(V, F), MAT['leinen_schmutzig' if seite == 'l' else 'leinen_dunkel']))
    # 3) Schnürung: über den Rist gekreuzt (zwischen den Fußseiten) und zweimal um den Knöchel
    Nm = werk.normals_grid(Pm, True); nt_ = len(thm)
    def auf_mf(i, j, extra=0.0013):
        return Pm[i, j % nt_] + Nm[i, j % nt_] * (relm[max(0, i - 2):i + 3, j % nt_].max() + extra)
    # Winkel: up=(±1,0,0) -> theta=0 zeigt zur Außenseite; Oberseite liegt bei theta = 90° oder 270°
    top = int(np.argmax(Pm[len(ssm) // 2, :, 2]))
    iend = int(np.searchsorted(ssm, 0.050)); rows = np.linspace(2, iend, 5).astype(int); off = int(nt_ * 0.16)
    ctrl = [Pm[i, (top + (off if k % 2 == 0 else -off)) % nt_] for k, i in enumerate(rows)]
    from scipy.spatial import cKDTree
    relmx = np.maximum.reduce([np.roll(relm, k, 1) for k in (-2, -1, 0, 1, 2)])
    flaeche = (Pm + Nm * (relmx[..., None] + 0.0021)).reshape(-1, 3); kdm = cKDTree(Pm.reshape(-1, 3))
    zig = kurve(np.array(ctrl), 400)
    for _ in range(2):
        zig = flaeche[kdm.query(zig)[1]]
        zig = kurve(glaetten(zig, 3), 300)
    zig = flaeche[kdm.query(zig)[1]]; zig = kurve(glaetten(zig, 2), 90)
    Nk = werk.normals_grid(Pk, True); ntk = len(thk)
    ring = []
    for a in np.linspace(0, 4 * np.pi, 80):
        s_ = 0.030 + 0.020 * a / (4 * np.pi)
        i = int(np.clip(np.searchsorted(ssk, s_), 2, len(ssk) - 3)); j = int(np.mod(a, 2 * np.pi) / (2 * np.pi) * ntk) % ntk
        ring.append(Pk[i, j] + Nk[i, j] * (relk[i - 2:i + 3, [(j + q) % ntk for q in (-2, -1, 0, 1, 2)]].max() + 0.0021))
    ring = kurve(glaetten(np.array(ring), 2), 110)
    emit("fuss_%s_lappen_schnur = [tube(%s, r=0.0012, segs=6), tube(%s, r=0.0012, segs=6)] | %s | smooth(50)" % (seite, pl(zig), pl(ring), MAT['kordel']))

# ================================================================ Aufbau
if will('becken'):
    PU = lendenschurz_unten()
    SL = streifen('l', [PU]); SR = streifen('r', [PU])
    RG, THG = guertel([PU, SL, SR])
    PV = schuerze('vorn', [PU], -1, 0.150, 0.210, 0.610, [(-0.55, 0.045, 0.10), (0.10, 0.030, 0.07), (0.62, 0.052, 0.09)], 1, (RG, THG))
    flicken_vorn(PV)
    # Hinterschurz in zwei Bahnen gerissen; jede folgt ihrem Bein wie die Haut darunter (Kette 'bein' über den Namen oberschenkel_*)
    PHL = schuerze('hinten', [PU], 1, 0.245, 0.240, 0.625, [(0.45, 0.034, 0.08)], 2, (RG, THG), (0.13, 1.0), 'oberschenkel_l_schurz', 'leder_alt')
    PHR = schuerze('hinten', [PU], 1, 0.245, 0.240, 0.625, [(-0.30, 0.040, 0.09)], 3, (RG, THG), (-1.0, -0.13), 'oberschenkel_r_schurz', 'leder_alt')
    beutel(RG, THG)
    anhaenger(RG, THG)
if will('arme'):
    unterarm_wickel('l', 0.135, 0.352, 21)
    unterarm_wickel('r', 0.105, 0.355, 22)
if will('fuesse'):
    fuss_lappen('l', 31)
    fuss_lappen('r', 33)
if will('oben'):
    BR = brustriemen()
    schulterstueck()

if will('oben') and 'alle' in TEILE and not os.environ.get('NUR_PYTHON'):
    json.dump(LAGE, open(os.path.join(os.path.dirname(os.path.abspath(__file__)), 'lagen.json'), 'w'), indent=1)
def _m(ton, k): return tuple(1 - k * (1 - np.array(ton)))
W1 = (1, 1, 1)
S_ = SCHULTER_NAME
VC.update({
    # Eisen: Rost sammelt sich an den unteren Folgen, dazu weiche Flecken
    S_: [verlauf('z', [(1.345, _m(ROST, 0.65)), (1.37, _m(ROST, 0.22)), (1.41, W1), (1.53, W1)], False),
         flecken('x', -0.37, -0.14, 8, ROST, 0.42, 11), flecken('y', -0.19, 0.05, 7, ROST, 0.32, 12)],
    S_ + '_flicken': [flecken('x', -0.28, -0.21, 4, ROST, 0.5, 14, False)],
    S_ + '_nieten': [verlauf('z', [(1.37, _m(ROST, 0.6)), (1.42, _m(ROST, 0.2)), (1.52, W1)], False)],
    S_ + '_flicken_nieten': [flecken('x', -0.28, -0.21, 3, ROST, 0.8, 16, False)],
    'becken_schurzguertel_schnalle': [verlauf('z', [(0.92, _m(ROST, 0.8)), (0.96, _m(ROST, 0.3)), (1.0, _m(ROST, 0.5))], False)],
    'rumpf_brustriemen_schnalle': [verlauf('z', [(1.23, _m(ROST, 0.8)), (1.26, _m(ROST, 0.25)), (1.29, _m(ROST, 0.55))], False)],
    # Leder: Saum und untere Enden schmutzig, dazu fleckige Abnutzung
    'becken_lendenschurz_vorn': [verlauf('z', [(0.59, SCHMUTZ), (0.65, _m(SCHMUTZ, 0.6)), (0.75, _m(SCHMUTZ, 0.12)), (0.99, W1)], False),
                                 flecken('x', -0.11, 0.11, 6, SCHMUTZ, 0.4, 21), flecken('z', 0.60, 0.98, 5, SCHMUTZ, 0.3, 22)],
    'oberschenkel_l_schurz': [verlauf('z', [(0.60, SCHMUTZ), (0.67, _m(SCHMUTZ, 0.55)), (0.78, _m(SCHMUTZ, 0.1)), (1.01, W1)], False),
                              flecken('x', 0.01, 0.13, 4, SCHMUTZ, 0.4, 23), flecken('z', 0.61, 1.0, 5, SCHMUTZ, 0.3, 24)],
    'oberschenkel_r_schurz': [verlauf('z', [(0.61, SCHMUTZ), (0.68, _m(SCHMUTZ, 0.55)), (0.79, _m(SCHMUTZ, 0.1)), (1.01, W1)], False),
                              flecken('x', -0.13, -0.01, 4, SCHMUTZ, 0.4, 25), flecken('z', 0.62, 1.0, 5, SCHMUTZ, 0.3, 26)],
    'becken_lendenschurz_unten': [verlauf('z', [(0.77, _m(ERDE, 0.55)), (0.84, _m(ERDE, 0.15)), (0.95, W1)], False)],
    'becken_lendenschurz_streifen_l': [verlauf('z', [(0.75, SCHMUTZ), (0.83, _m(SCHMUTZ, 0.4)), (0.92, W1)], False), flecken('y', -0.09, 0.05, 4, SCHMUTZ, 0.35, 27)],
    'becken_lendenschurz_streifen_r': [verlauf('z', [(0.76, SCHMUTZ), (0.84, _m(SCHMUTZ, 0.4)), (0.92, W1)], False), flecken('y', -0.09, 0.05, 4, SCHMUTZ, 0.35, 28)],
    'becken_lendenschurz_vorn_flicken': [flecken('z', 0.78, 0.89, 3, SCHMUTZ, 0.45, 29, False)],
    'becken_schurzguertel': [flecken('x', -0.19, 0.19, 9, SCHMUTZ, 0.4, 31, False)],
    'becken_beutel': [verlauf('z', [(0.855, _m(ERDE, 0.75)), (0.90, _m(ERDE, 0.3)), (0.95, W1)], False)],
    'rumpf_brustriemen': [flecken('z', 1.17, 1.52, 8, SCHMUTZ, 0.35, 41, False), flecken('x', -0.15, 0.18, 5, SCHMUTZ, 0.25, 42)],
    # Wickel: an der Hand (vorn, -y) schmutziger; Fußlappen unten erdig
    'unterarm_l_wickel': [verlauf('y', [(-0.37, _m(SCHMUTZ, 0.8)), (-0.30, _m(SCHMUTZ, 0.35)), (-0.22, _m(SCHMUTZ, 0.1)), (-0.14, W1)], False), flecken('z', 0.94, 1.14, 5, SCHMUTZ, 0.35, 51)],
    'unterarm_r_wickel': [verlauf('y', [(-0.37, _m(SCHMUTZ, 0.8)), (-0.30, _m(SCHMUTZ, 0.35)), (-0.22, _m(SCHMUTZ, 0.1)), (-0.12, W1)], False), flecken('z', 0.94, 1.16, 5, SCHMUTZ, 0.35, 52)],
})
for sd, sx in (('l', 1), ('r', -1)):
    for t_ in ('', '_knoechel'):
        VC['fuss_%s_lappen%s' % (sd, t_)] = [verlauf('z', [(0.0, ERDE), (0.035, _m(ERDE, 0.7)), (0.08, _m(ERDE, 0.3)), (0.17, W1)], False),
                                            flecken('x', 0.20 * sx if sx > 0 else -0.32, 0.32 if sx > 0 else -0.20, 4, ERDE, 0.35, 60 + len(t_) + (sx > 0))]
for k_ in (1, 2, 3):
    VC['becken_anhaenger_%d' % k_] = [verlauf('z', [(0.84, _m(SCHMUTZ, 0.6)), (0.87, _m(SCHMUTZ, 0.2)), (0.90, W1)], False)]
out[:] = [(z + ' | ' + ' | '.join(VC[z.split(' = ')[0]])) if (' = ' in z and z.split(' = ')[0] in VC) else z for z in out]
if OHNE_DEZ:
    import re as _re
    out[:] = [_re.sub(r' \| decimate\(faces=\d+\)', '', z) for z in out]
if os.environ.get('NUR_PYTHON'): print('\n'.join(out))
