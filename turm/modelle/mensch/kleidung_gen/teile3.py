# Teile für Stufe 3 (Ritterlicher Grenzschütze): Kettenhemd, Wappenrock mit Emblem, Brustplatte,
# Schulterstücke, Helm mit Federbusch, Plattenhandschuhe.
from teile import *
import teile
from scipy.spatial import Delaunay


# ---------------------------------------------------------------- Kettenringe als Verschiebung
def ring_hoehe(X, Y, dx=0.0088, dy=0.0050, r0=0.0030, w=0.0010, h=0.0013):
    """Höhenfeld eines 4-in-1-Kettengeflechts: versetzte Ringreihen, leicht schräg liegend."""
    best = np.zeros_like(X)
    for ox, oy in ((0.0, 0.0), (dx / 2, dy)):
        cx = np.round((X - ox) / dx) * dx + ox
        cy = np.round((Y - oy) / (2 * dy)) * (2 * dy) + oy
        du = X - cx; dv = (Y - cy) / 0.82
        rho = np.sqrt(du ** 2 + dv ** 2)
        prof = np.clip(1 - ((rho - r0) / w) ** 2, 0, None)
        tilt = 1 + 0.35 * np.clip(dv / r0, -1, 1)
        best = np.maximum(best, prof * tilt)
    return h * best


def interp_karte(ss_src, th_src, R_src, ss, th):
    """Bilinear: Radiuskarte (ss_src x th_src) auf (ss x th) umrechnen (th periodisch)."""
    Rt = np.array([np.interp(th, np.concatenate([th_src - 2 * np.pi, th_src, th_src + 2 * np.pi]),
                             np.concatenate([R_src[i]] * 3)) for i in range(len(ss_src))])
    return np.array([np.interp(ss, ss_src, Rt[:, j]) for j in range(len(th))]).T


def kettenaermel(W, name='kette', s_end_rel=-0.035, d=0.006, ds=0.0036):
    """Kettenärmel über dem Wams-Ärmel, von der Schulter bis kurz über den Ellbogen."""
    A_arm, ss_a, RA, R_ARM, fr_a, th_a, P_al = W['arm']
    s_e = W['s_e']
    A = mess.Achse([SCH, ELL, HG], up=(0, 0, 1))
    s0, s1 = 0.03, s_e + s_end_rel
    ss = np.arange(s0, s1 + 1e-9, ds)
    rmean = float(np.mean(R_ARM)) + d
    nt = int(round(2 * np.pi * rmean / ds / 2)) * 2
    th = np.linspace(0, 2 * np.pi, nt, endpoint=False)
    Rb = interp_karte(ss_a, th_a, R_ARM, ss, th)
    Rb = mess.schliessen(Rb, 1.5, 1.5, 2)
    fr = [A_arm.at(s) for s in ss]
    S, TH = np.meshgrid(ss, th, indexing='ij')
    # Geflecht hängt leicht durch: am Saum etwas weiter, unregelmäßige Wellen
    u = (S - s0) / (s1 - s0)
    weite = d + 0.004 * u ** 2 + 0.0015 * np.sin(5 * TH + 3 * S / 0.05)
    Rr = Rb + weite
    P = mess.gitter(fr, th, Rr)
    V, F = werk.schale(P, 0.0022, relief=ring_hoehe(TH * rmean, S))
    emit("_ka_l = " + fac(V, F))
    cS, nS = EB['schulter']
    emit("oberarm_l_%s = _ka_l | %s | %s | smooth(70)" % (name, bis(cS, nS, True), MAT['kette']))
    emit("oberarm_r_%s = oberarm_l_%s | scale(-1, 1, 1)" % (name, name))
    # Kettenstück unter der Achsel/auf der Schulter (rumpfseitig, verdeckt den Spalt)



def kettenrock(W, z_top=1.07, z_hem=0.70, d=0.010, ds=0.0037, name='kette', oben_c=1.013):
    """Kettenhemd-Unterteil (Hüfte bis Oberschenkel), nur an den Seiten mit feinem Geflecht,
    vorn/hinten (unter dem Wappenrock) glatt und grob."""
    TRk = mess.tris('becken', 'oberschenkel_l', 'oberschenkel_r', 'rumpf')
    zz = np.arange(z_hem - 0.01, z_top + 1e-9, ds)[::-1]
    R0, fr0, th0 = mess.schnitt_karte(TRk, A_RUMPF, zz, 180)
    R0 = mess.fill(R0)
    for i in range(len(zz)):
        lam = 1 - smoothstep(0.88, 0.98, zz[i])
        H = mess.hull_r(th0, R0[i]); R0[i] = R0[i] + lam * (H - R0[i]) + (1 - lam) * 0.5 * (H - R0[i])
    R0 = mess.schliessen(R0, 2, 3, 4)
    R0 = mess.gauss1(mess.gauss1(R0, 3, 0, False), 2, 1, True)
    # Wams (falls vorhanden) unten berücksichtigen
    out = {}
    for nm, (ta, tb), fein in (('seite_l', (-0.62, 0.62), True), ('seite_r', (np.pi - 0.62, np.pi + 0.62), True),
                               ('vorn', (-np.pi / 2 - 1.05, -np.pi / 2 + 1.05), False), ('hinten', (np.pi / 2 - 1.05, np.pi / 2 + 1.05), False)):
        rm = 0.17
        nt = int((tb - ta) * rm / (ds if fein else 0.012)) + 1
        th = np.linspace(ta, tb, nt)
        zr = zz if fein else zz[::4]
        Rb = interp_karte(zz[::-1], th0, R0[::-1], zr[::-1], th % (2 * np.pi))[::-1]
        Z, TH = np.meshgrid(zr, th, indexing='ij')
        u = np.clip((z_top - Z) / (z_top - z_hem), 0, 1)
        Rr = Rb + d + 0.03 * u ** 1.8 + 0.004 * u * np.sin(7 * TH + 1.0)
        P = np.zeros(Rr.shape + (3,))
        P[..., 0] = Rr * np.cos(TH); P[..., 1] = YC + Rr * np.sin(TH); P[..., 2] = Z
        V, F = werk.platte(P[::-1].copy(), 0.0022, relief=(ring_hoehe(TH * rm, Z)[::-1].copy() if fein else None))
        kk_ = 0.047; nn_ = np.hypot(1.0, kk_)
        cut_ = " | bisect(normal=(0,%.5f,%.5f), offset=%.5f)" % (-kk_ / nn_, 1 / nn_, (oben_c - kk_ * YC) / nn_) if oben_c else ""
        emit("becken_%s_%s = " % (name, nm) + fac(V, F) + cut_ + " | " + MAT['kette'] + " | smooth(70)")
        out[nm] = P
    return out


# ---------------------------------------------------------------- Brustplatte (Stahl) mit Grat und Rollrand
def brustplatte(W, name='brustplatte', mat_='stahl', z_bot=1.04, d=0.012, t=0.0028, nt=120):
    zs, R, fr, th0 = W['zs'], W['R'], W['fr'], W['th']
    th = np.linspace(0, 2 * np.pi, nt, endpoint=False)
    ztop = 1.43 - 0.12 * np.cos(th) ** 2 + 0.012 * np.sin(th)
    nr = 60; G = np.zeros((nr, nt, 3))
    Rj = np.array([np.interp(th, np.concatenate([th0, th0 + 2 * np.pi]), np.concatenate([R[i], R[i]])) for i in range(len(zs))])
    Rj = mess.schliessen(Rj, 3, 3, 4)
    Rj = mess.gauss1(mess.gauss1(Rj, 3, 0, False), 3, 1, True)
    for j in range(nt):
        zr = np.linspace(ztop[j], z_bot + 0.006 * np.sin(th[j]), nr)
        rr = np.interp(zr, zs, Rj[:, j]) + d
        # Mittelgrat vorn, leichte Taillierung, Bauchwölbung
        dth = np.angle(np.exp(1j * (th[j] - 1.5 * np.pi)))
        rr = rr + 0.006 * np.exp(-(dth / 0.11) ** 2) + 0.006 * np.exp(-((zr - 1.20) / 0.08) ** 2) * np.exp(-(dth / 0.9) ** 2)
        G[:, j, 0] = rr * np.cos(th[j]); G[:, j, 1] = YC + rr * np.sin(th[j]); G[:, j, 2] = zr
    G = np.array([mess.gauss1(G[:, :, k], 1.0, 1, True) for k in range(3)]).transpose(1, 2, 0)
    V, F = werk.schale(G, t, aussen_sign=-1.0)
    emit("rumpf_%s = " % name + fac(V, F) + " | " + MAT[mat_] + " | smooth(40)")
    # Rollränder oben (Hals, Armlöcher) und unten
    rows = []
    for nm, row in (('o', G[0]), ('u', G[-1])):
        c = row.mean(0); nrm = row - c; nrm[:, 2] = 0; nrm /= np.linalg.norm(nrm, axis=1, keepdims=True)
        rows.append(fac(*werk.tube_mesh(np.array([row + nrm * 0.0005 + np.array([0, 0, 0.0005 if nm == 'u' else -0.0005]) + 0.0032 * (np.cos(a) * nrm + np.sin(a) * np.array([0, 0, 1.0])) for a in np.linspace(0, 2 * np.pi, 10, endpoint=False)]).transpose(1, 0, 2))))
    # Nieten für die Riemen
    ps = []
    for j in (int(nt * 0.07), int(nt * 0.43), int(nt * 0.57), int(nt * 0.93)):
        for i in (8, 30):
            p = G[i, j]; c = np.array([0, YC, p[2]]); nn = p - c; nn[2] = 0; nn /= np.linalg.norm(nn); ps.append(p + nn * 0.0006)
    emit("rumpf_%s_rand = [%s] | %s | smooth(50)" % (name, ", ".join(rows), MAT[mat_]))
    emit("rumpf_%s_nieten = [%s] | %s | smooth(40)" % (name, ", ".join("sphere(0.0030, segs=12, rings=7) | scale(1, 1, 0.8) | move(%s, %s, %s)" % tuple(f4(c) for c in p) for p in ps), MAT['messing']))
    return G


# ---------------------------------------------------------------- Wappenrock (Vorder- und Rückenbahn) mit Emblem
def wappenrock(wolken, name='wappenrock', mat_='wappen', breite=0.165, z_saum=0.56, nt=90, t=0.0035):
    zz = np.arange(1.60, 0.40, -0.004)
    th = np.linspace(0, 2 * np.pi, 360, endpoint=False)
    env = huelle_karte(wolken, zz, 360)
    E = fill_z(env)
    E = np.maximum(E, np.maximum(np.roll(E, 2, 1), np.roll(E, -2, 1)))
    teile_out = {}
    for nm, tc in (('vorn', 1.5 * np.pi), ('hinten', 0.5 * np.pi)):
        # Bahn: in x-Richtung begrenzt (|x| < breite), oben am Halsausschnitt, fällt senkrecht mit leichten Falten
        xs = np.linspace(-breite, breite, nt)
        z0 = 1.455 if nm == 'vorn' else 1.50
        rows = []
        zr = np.arange(z0, z_saum - 1e-9, -0.006)
        sgn = -1 if nm == 'vorn' else 1
        Y = np.zeros((len(zr), nt))
        for i, z in enumerate(zr):
            iz = np.argmin(np.abs(zz - z))
            # y der Hülle an x: Strahl in Richtung sgn*y
            ang = np.arctan2(sgn * 1.0, xs / 0.2)
            yy = []
            for x in xs:
                # größtes |y| aller Hüllenpunkte mit |x_p - x| < 8 mm
                r_ = E[iz]; px = r_ * np.cos(th); py = YC + r_ * np.sin(th)
                m = (np.abs(px - x) < 0.008) & (np.sign(py - YC) == sgn)
                yy.append(np.max(sgn * (py[m] - YC)) if m.any() else 0.05)
            Y[i] = np.array(yy)
        # fällt: kumulatives Maximum nach unten (Stoff hängt von der Brust/Gesäß), weich
        Y = Y + 0.011
        # Stufen der Hülle (Rollrand der Brustplatte) schon zwei Reihen darüber überbrücken
        for _ in range(2): Y = np.maximum(Y, np.vstack([Y[1:], Y[-1:]]))
        Yc = np.maximum.accumulate(Y, axis=0)
        frei = Yc - Y
        Yc = mess.gauss1(mess.gauss1(Yc, 3, 0, False), 1.5, 1, False)
        Yc = np.maximum(Yc, Y)
        Z, X = np.meshgrid(zr, xs, indexing='ij')
        u = np.clip((z0 - 0.06 - Z) / 0.5, 0, 1)
        # Falten nur dort, wo der Stoff frei hängt (unterhalb Gürtel)
        fz = smoothstep(1.03, 0.95, Z)
        falt = fz * (0.008 * np.sin(X / 0.034 * np.pi + 0.7 * np.sin(Z * 9)) + 0.004 * np.sin(X / 0.017 * np.pi + 1.3))
        Yc = Yc + np.clip(falt, -0.003, None) * (0.3 + 0.7 * u)
        # Halsausschnitt: oben in der Mitte rund ausgeschnitten
        P = np.zeros((len(zr), nt, 3))
        P[..., 0] = X * (1 + 0.04 * u) ; P[..., 1] = YC + sgn * Yc; P[..., 2] = Z
        # Saum leicht unregelmäßig
        P[-1, :, 2] += 0.004 * np.sin(xs / 0.05)
        if nm == 'vorn':
            hals = 0.058
            cut = np.zeros_like(xs)
            for j in range(nt):
                zt = z0 - cut[j]
                P[:, j, 2] = zt + (P[:, j, 2] - z0) * (zt - P[-1, j, 2]) / (z0 - P[-1, j, 2]) if cut[j] > 0 else P[:, j, 2]
        # Außenseite: platte erwartet Normale nach außen
        PP = P if nm == 'hinten' else P[:, ::-1].copy()
        V, F = werk.platte(PP, t)
        emit("rumpf_%s_%s = " % (name, nm) + fac(V, F) + " | " + MAT[mat_] + " | smooth(60)")
        # Borte: goldgelbe Kante rundum
        rand = np.concatenate([P[::-1, 0], P[-1, 1:], P[1:, -1][::-1][::-1]]) if False else None
        teile_out[nm] = P
    return teile_out


def emblem(P, name='wappenrock', z_mitte=1.11, mat_turm='weiss', mat_stern='gold', hoehe=0.0018):
    """Emblem (weißer Turm unter goldenem Stern) auf die Vorderbahn projiziert (Bahn P[z, x])."""
    nr, nt, _ = P.shape
    zr = P[:, nt // 2, 2]; xs = P[0, :, 0]
    N = werk.normals_grid(P, wrap=False)
    # Normale nach außen (−y)
    if N[nr // 2, nt // 2, 1] > 0: N = -N
    def auf(px, pz):
        i = np.interp(-pz, -zr, np.arange(nr)); j = np.interp(px, xs, np.arange(nt))
        i0 = np.clip(np.floor(i).astype(int), 0, nr - 2); j0 = np.clip(np.floor(j).astype(int), 0, nt - 2)
        a = i - i0; b = j - j0
        def bl(Q):
            return (Q[i0, j0] * ((1 - a) * (1 - b))[:, None] + Q[i0 + 1, j0] * (a * (1 - b))[:, None] +
                    Q[i0, j0 + 1] * ((1 - a) * b)[:, None] + Q[i0 + 1, j0 + 1] * (a * b)[:, None])
        n = bl(N); n /= np.linalg.norm(n, axis=1, keepdims=True)
        return bl(P), n
    def inside(pts, poly):
        x, y = pts[:, 0], pts[:, 1]; c = np.zeros(len(pts), bool)
        for k in range(len(poly)):
            x1, y1 = poly[k]; x2, y2 = poly[(k + 1) % len(poly)]
            m = ((y1 > y) != (y2 > y)) & (x < (x2 - x1) * (y - y1) / (y2 - y1 + 1e-15) + x1)
            c ^= m
        return c
    def flaeche(poly, holes=(), step=0.0025, extra=0.0):
        poly = np.array(poly)
        bnd = []
        for k in range(len(poly)):
            a_, b_ = poly[k], poly[(k + 1) % len(poly)]
            n_ = max(1, int(np.linalg.norm(b_ - a_) / 0.0015))
            bnd += [a_ + (b_ - a_) * q for q in np.arange(n_) / n_]
        bnd = np.array(bnd)
        lo, hi = poly.min(0), poly.max(0)
        gx, gy = np.meshgrid(np.arange(lo[0], hi[0], step), np.arange(lo[1], hi[1], step))
        g = np.stack([gx.ravel(), gy.ravel()], 1)
        g = g[inside(g, poly)]
        # Abstand zum Rand halten
        if len(g):
            dmin = np.min(np.linalg.norm(g[:, None] - bnd[None], axis=2), 1); g = g[dmin > step * 0.5]
        pts = np.vstack([bnd, g])
        tri = Delaunay(pts).simplices
        cen = pts[tri].mean(1)
        tri = tri[inside(cen, poly)]
        # Orientierung einheitlich (gegen den Uhrzeigersinn in (x, z))
        a2 = pts[tri[:, 1]] - pts[tri[:, 0]]; b2 = pts[tri[:, 2]] - pts[tri[:, 0]]
        cr = a2[:, 0] * b2[:, 1] - a2[:, 1] * b2[:, 0]
        tri[cr < 0] = tri[cr < 0][:, ::-1]
        tri = tri[np.abs(cr) > 1e-9]
        used = np.unique(tri); remap = -np.ones(len(pts), int); remap[used] = np.arange(len(used))
        pts = pts[used]; tri = remap[tri]
        S, n = auf(pts[:, 0], pts[:, 1])
        V = S + n * (0.0012 + extra)
        return V, tri
    def solid(V, tri, h):
        # dünner Körper: oben = V + n*h, unten = V, Rand verbunden
        nv = len(V)
        # Normale aus Fläche schätzen
        n = np.zeros_like(V)
        fn = np.cross(V[tri[:, 1]] - V[tri[:, 0]], V[tri[:, 2]] - V[tri[:, 0]])
        for k in range(3): np.add.at(n, tri[:, k], fn)
        n /= np.linalg.norm(n, axis=1, keepdims=True) + 1e-12
        if n[:, 1].mean() > 0: n = -n; tri = tri[:, ::-1]
        top = V + n * h
        Vall = np.vstack([top, V])
        F = [list(t) for t in tri] + [[t[0] + nv, t[2] + nv, t[1] + nv] for t in tri]
        # Randkanten
        from collections import Counter
        ec = Counter()
        for t in tri:
            for k in range(3): ec[tuple(sorted((t[k], t[(k + 1) % 3])))] += 1
        for t in tri:
            for k in range(3):
                a_, b_ = t[k], t[(k + 1) % 3]
                if ec[tuple(sorted((a_, b_)))] == 1:
                    F.append([b_, a_, a_ + nv, b_ + nv])
        return Vall, F
    cx, cz = 0.0, z_mitte
    # Turm: Schaft mit Zinnen, leicht konisch, Tor
    w0, w1, h0 = 0.032, 0.026, 0.092
    zb = cz - 0.075
    zt = zb + h0
    zinnen = []
    nz = 4; bw = 2 * (w1 + 0.006) / (2 * nz - 1)
    xl = -(w1 + 0.006)
    turm = [(cx - w0, zb), (cx + w0, zb), (cx + w1, zt - 0.012), (cx + w1 + 0.006, zt - 0.008)]
    for k in range(nz):
        xr = cx + w1 + 0.006 - k * 2 * bw
        turm += [(xr, zt + 0.010), (xr - bw, zt + 0.010)]
        if k < nz - 1: turm += [(xr - bw, zt), (xr - 2 * bw, zt)]
    turm += [(cx - w1 - 0.006, zt - 0.008), (cx - w1, zt - 0.012)]
    turm = turm[:4] + turm[4:]
    V, tri = flaeche(turm)
    emit("rumpf_%s_turm = " % name + fac(*solid(V, tri, hoehe)) + " | " + MAT[mat_turm] + " | smooth(30)")
    # Tor (dunkel) und Fenster
    tor = [(cx - 0.011, zb + 0.0005), (cx + 0.011, zb + 0.0005), (cx + 0.011, zb + 0.026)] + \
          [(cx + 0.011 * np.cos(a), zb + 0.026 + 0.011 * np.sin(a)) for a in np.linspace(0.3, np.pi - 0.3, 7)] + [(cx - 0.011, zb + 0.026)]
    V, tri = flaeche(tor, step=0.002, extra=hoehe)
    fen = [(cx - 0.004, zt - 0.03), (cx + 0.004, zt - 0.03), (cx + 0.004, zt - 0.017), (cx, zt - 0.013), (cx - 0.004, zt - 0.017)]
    V2, tri2 = flaeche(fen, step=0.0015, extra=hoehe)
    Va, Fa = solid(V, tri, 0.0006); Vb, Fb = solid(V2, tri2, 0.0006)
    Fb = [[i + len(Va) for i in f] for f in Fb]
    emit("rumpf_%s_tor = " % name + fac(np.vstack([Va, Vb]), Fa + Fb) + " | " + MAT['wappen_dunkel'] + " | smooth(30)")
    # Stern: fünfzackig über dem Turm
    sz = zt + 0.040; ra, ri = 0.026, 0.011
    stern = [(cx + (ra if k % 2 == 0 else ri) * np.sin(k * np.pi / 5), sz + (ra if k % 2 == 0 else ri) * np.cos(k * np.pi / 5)) for k in range(10)]
    V, tri = flaeche(stern, step=0.002)
    emit("rumpf_%s_stern = " % name + fac(*solid(V, tri, hoehe)) + " | " + MAT[mat_stern] + " | smooth(30)")


def borte(P, name, seite, mat_='gold', w=0.012, h=0.0016, t=0.0035):
    """Zierborte am Saum und an den Seitenkanten einer Bahn P[z, x]."""
    nr, nt, _ = P.shape
    N = werk.normals_grid(P, wrap=False)
    if seite == 'vorn' and N[nr // 2, nt // 2, 1] > 0: N = -N
    if seite == 'hinten' and N[nr // 2, nt // 2, 1] < 0: N = -N
    i_b = int(nr * 0.42)
    stuecke = []
    oben = P[0, 1:-1] + np.array([0, 0, -(w / 2 + 0.001)]) + N[0, 1:-1] * (h / 2 + 0.0004)
    stuecke.append(fac(*werk.band(oben, N[0, 1:-1], w, h)))
    off = w / 2 + 0.001
    lift = h / 2 + 0.0004
    # linke Kante, rechte Kante (senkrecht), Saum (waagrecht)
    for path, nrm, inn in ((P[i_b:, 0], N[i_b:, 0], np.array([1.0, 0, 0])), (P[i_b:, -1], N[i_b:, -1], np.array([-1.0, 0, 0])),
                           (P[-1, :], N[-1, :], np.array([0, 0, 1.0]))):
        pth = path + inn * off + nrm * lift
        if inn[2] == 0:
            pth = pth[:-1]
            pth[-1, 2] = P[-1, 0, 2] + 0.001
        else:
            pth = pth[1:-1].copy(); pth[0, 0] = P[-1, 0, 0]; pth[-1, 0] = P[-1, -1, 0]
            pth[0] += np.array([0.001, 0, 0]); pth[-1] -= np.array([0.001, 0, 0])
        for _ in range(2):
            pth[1:-1] = 0.25 * pth[:-2] + 0.5 * pth[1:-1] + 0.25 * pth[2:]
        stuecke.append(fac(*werk.band(pth[::2], nrm[:len(pth)][::2], w, h)))
    emit("rumpf_%s_borte_%s = [%s] | %s | smooth(40)" % (name, seite, ", ".join(stuecke), MAT[mat_]))


# ---------------------------------------------------------------- Schulterstücke (Spaulder aus 4 Folgen)
def schulterstuecke(W, name='schulter', mat_='stahl', n_lamellen=4):
    A_arm, ss_a, RA, R_ARM, fr_a, th_a, P_al = W['arm']
    A = mess.Achse([SCH + (SCH - ELL) * 0.35, SCH, ELL], up=(0, 0, 1))
    teile_ = []; grids = []
    # Kugelkappe über dem Schultergelenk + Folgen den Oberarm hinunter
    base = 0.024
    ss = np.arange(0.0, 0.235, 0.004)
    Rb, frb, thb = mess.schnitt_karte(mess.tris('oberarm_l', 'rumpf'), A, ss, 72)
    Rb = mess.fill(Rb); Rb = mess.schliessen(Rb, 2, 2, 3)
    # nur obere Hälfte (Winkel um "oben")
    for k in range(n_lamellen + 1):
        if k == 0:
            s0, s1 = 0.035, 0.115
        else:
            s0 = 0.105 + (k - 1) * 0.026; s1 = s0 + 0.034
        i0, i1 = np.searchsorted(ss, s0), min(np.searchsorted(ss, s1), len(ss) - 1)
        span = np.deg2rad(105 - 4 * k)
        thf = np.linspace(-span, span, 40)
        rows = []
        for i in range(i0, i1 + 1):
            p, d, u, v = frb[i]
            thx = np.concatenate([thb - 2 * np.pi, thb]); Rw_ = np.nan_to_num(Rb[max(0, i - 4):i + 5], nan=0.02).max(0)
            rr = np.interp(thf, thx, np.concatenate([Rw_, Rw_]))
            rr = mess.gauss1(rr[None], 3, 1, False)[0] + base + 0.006 * k + 0.004 * np.sin(np.pi * (i - i0) / max(1, i1 - i0))
            rows.append(p + rr[:, None] * (np.cos(thf)[:, None] * u + np.sin(thf)[:, None] * v))
        P = np.array(rows)
        if k == 0:
            # Kappe nach innen zum Hals hin schließen: obere Reihen leicht anheben
            pass
        V, F = werk.platte(P, 0.0025)
        teile_.append(fac(V, F)); grids.append(P)
    emit("_sch_l = [%s]" % ", ".join(teile_))
    emit("oberarm_l_%s = _sch_l | %s | smooth(45)" % (name, MAT[mat_]))
    emit("oberarm_r_%s = oberarm_l_%s | scale(-1, 1, 1)" % (name, name))
    pts = np.vstack([g.reshape(-1, 3) for g in grids])
    return np.vstack([pts, pts * [-1, 1, 1]])


# ---------------------------------------------------------------- Helm (Kesselhelm/Beckenhaube) mit Federbusch
def helm(name='helm', mat_='stahl', d=0.018, t=0.0028):
    TRk = mess.tris('kopf')
    V0 = mess.verts('kopf')
    top = V0[np.argmax(V0[:, 2])]
    zc = 1.70
    Ah = mess.Achse([(0, YN - 0.005, 1.5), (0, YN - 0.005, 1.95)], up=(1, 0, 0))
    zr = np.arange(1.585, top[2] + 0.002, 0.004)
    nt = 96
    R, fr, th = mess.schnitt_karte(TRk, Ah, zr - 1.5, nt)
    R = mess.fill(R)
    # Hülle je Ring, nach oben glatt zur Spitze, Ohren überdeckt
    R = np.array([mess.hull_r(th, R[i]) for i in range(len(zr))])
    R = np.maximum.accumulate(R[::-1], axis=0)[::-1] * 0 + R
    R = mess.gauss1(mess.gauss1(R, 3, 0, False), 4, 1, True)
    # Profil: Glocke mit leichter Spitze, nach unten leicht ausgestellt; Gesicht vorn offen (bis Augenbraue)
    ztop = top[2] + d + 0.022
    rows = []
    nrr = 40
    for i in range(nrr):
        f = i / (nrr - 1)
        # Polarwinkel von Spitze (0) bis Rand (pi/2+)
        z = ztop - (ztop - 1.615) * f ** 1.0
        Rz = np.array([np.interp(z, zr, R[:, j]) for j in range(nt)]) if z < zr[-1] else np.full(nt, 0.0)
        # Glockenform: Hüllkreis + Offset, oben konisch zur Spitze
        rg = Rz + d
        kegel = (ztop - z) * 2.4
        r = np.minimum(rg, kegel) if z > zr[-1] - 0.03 else rg
        r = np.where(f < 0.02, 0.0005 + 0.0 * r, r)
        rows.append(np.stack([r * np.cos(th), (YN - 0.005) + r * np.sin(th), np.full(nt, z)], 1))
    G = np.array(rows)
    # weiche Glocke: in z glätten
    for k in range(2):
        G[1:-1] = 0.25 * G[:-2] + 0.5 * G[1:-1] + 0.25 * G[2:]
    # Gesichtsausschnitt: Rand vorn höher (Augenbrauenhöhe)
    zrand = 1.615 + 0.10 * np.exp(-((np.angle(np.exp(1j * (th - 1.5 * np.pi)))) / 0.75) ** 2) - 0.02 * np.exp(-((np.angle(np.exp(1j * (th - 0.5 * np.pi)))) / 1.0) ** 2)
    for j in range(nt):
        zc_ = G[:, j, 2]
        mask = zc_ < zrand[j]
        if mask.any():
            # Zeilen unterhalb des Randes auf Randhöhe hochziehen (abfallend)
            iz = np.argmax(mask)
            zcut = zrand[j]
            # Neu parametrisieren: Reihen 0..nrr-1 zwischen Spitze und zcut
            prof_z = G[:iz + 1, j, 2]; prof_r = np.hypot(G[:iz + 1, j, 0], G[:iz + 1, j, 1] - (YN - 0.005))
            # Radius bei zcut interpolieren
            r_cut = np.interp(-zcut, -prof_z, prof_r)
            zs_new = np.linspace(G[0, j, 2], zcut, nrr)
            rs_new = np.interp(-zs_new, -np.append(prof_z[:-1], zcut), np.append(prof_r[:-1], r_cut))
            G[:, j, 0] = rs_new * np.cos(th[j]); G[:, j, 1] = (YN - 0.005) + rs_new * np.sin(th[j]); G[:, j, 2] = zs_new
    G[0] = G[0].mean(0)
    G = np.array([mess.gauss1(G[:, :, k], 1.2, 1, True) for k in range(3)]).transpose(1, 2, 0)
    G[0] = G[0].mean(0)
    # Spitze als kleiner Kreis statt Punkt (vermeidet entartete Dreiecke)
    G = G[1:]
    V, F = werk.schale(G, t, saum0=False, aussen_sign=-1.0)
    # Spitze schließen
    emit("_helm_schale = " + fac(V, F))
    emit("kopf_%s = _helm_schale | %s | smooth(50)" % (name, MAT[mat_]))
    # Rollrand und Nietenband unten
    row = G[-1]; c = row.mean(0); nrm = row - c; nrm[:, 2] = 0; nrm /= np.linalg.norm(nrm, axis=1, keepdims=True)
    ring = np.array([row + nrm * 0.0008 + 0.003 * (np.cos(a) * nrm + np.sin(a) * np.array([0, 0, 1.0])) for a in np.linspace(0, 2 * np.pi, 10, endpoint=False)]).transpose(1, 0, 2)
    emit("kopf_%s_rand = " % name + fac(*werk.tube_mesh(ring)) + " | " + MAT[mat_] + " | smooth(50)")
    ib = int(len(G) * 0.86)
    band = G[ib]; nrmb = band - band.mean(0); nrmb[:, 2] = 0; nrmb /= np.linalg.norm(nrmb, axis=1, keepdims=True)
    emit("kopf_%s_band = " % name + fac(*werk.band(band + nrmb * 0.0012, nrmb, 0.016, 0.0024, closed=True)) + " | " + MAT['messing'] + " | smooth(40)")
    ps = [band[j] + nrmb[j] * 0.0028 for j in range(0, nt, 8)]
    emit("kopf_%s_nieten = [%s] | %s | smooth(40)" % (name, ", ".join("sphere(0.0024, segs=10, rings=6) | move(%s, %s, %s)" % tuple(f4(c) for c in p) for p in ps), MAT['messing']))
    # Grat (Kamm) von vorn über den Scheitel nach hinten
    jf, jb = int(nt * 0.75), int(nt * 0.25)
    kamm = np.concatenate([G[ib:0:-1, jf], G[1:ib, jb]])
    kn = np.concatenate([werk.normals_grid(G, True)[ib:0:-1, jf], werk.normals_grid(G, True)[1:ib, jb]])
    emit("kopf_%s_kamm = " % name + fac(*werk.band(kamm + kn * 0.001, kn, 0.008, 0.004)) + " | " + MAT[mat_] + " | smooth(40)")
    # Federbusch: Tülle oben, rote Federn als gebogene, abgeflachte Röhren nach hinten fallend
    spitze = G[0].mean(0)
    emit("kopf_%s_tuelle = cyl(0.007, 0.022, segs=20) | move(%s, %s, %s) | %s | smooth(40)" % (name, f4(spitze[0]), f4(spitze[1] + 0.004), f4(spitze[2] + 0.004), MAT['messing']))
    federn = []
    rr_ = np.random.default_rng(7)
    for k in range(56):
        a = rr_.uniform(-0.55, 0.55)
        base = spitze + np.array([rr_.uniform(-0.003, 0.003), 0.004 + rr_.uniform(-0.003, 0.003), 0.020])
        L = rr_.uniform(0.75, 1.15)
        h_ = rr_.uniform(0.05, 0.085)
        ctrl = [base, base + np.array([np.sin(a) * 0.012, 0.006, h_ * 0.8]), base + np.array([np.sin(a) * 0.04, 0.05 * L, h_]),
                base + np.array([np.sin(a) * 0.07, 0.10 * L, h_ * 0.4]), base + np.array([np.sin(a) * 0.085 + rr_.uniform(-0.01, 0.01), 0.13 * L, -0.06 * L - 0.02])]
        pts = bezier_pts([np.array(c) for c in ctrl], 12)
        rad = 0.0016 * (1 - 0.75 * np.linspace(0, 1, len(pts))) + 0.0004
        rows = []
        for i, p in enumerate(pts):
            dd = pts[min(i + 1, len(pts) - 1)] - pts[max(i - 1, 0)]; dd /= np.linalg.norm(dd)
            side = np.cross(dd, [0, 0, 1.0]); side /= np.linalg.norm(side) + 1e-9
            up = np.cross(side, dd)
            ang = np.linspace(0, 2 * np.pi, 5, endpoint=False)
            rows.append(p + rad[i] * (np.cos(ang)[:, None] * side * 1.6 + np.sin(ang)[:, None] * up))
        federn.append(fac(*werk.tube_mesh(np.array(rows))))
    emit("kopf_%s_busch = [%s] | %s | smooth(60)" % (name, ", ".join(federn), MAT['feder']))
    return G


# ---------------------------------------------------------------- Plattenhandschuhe
def plattenhandschuh(W, name='panzerhandschuh', mat_='stahl'):
    handschuh('handschuh', 'leder_dunkel', W=None, stulpe=False, final=False)
    A_arm, ss_a, RA, R_ARM, fr_a, th_a, P_al = W['arm']
    s_w = W['s_w']
    # Stulpe: ausgestellter Stahlkegel über dem Handgelenk
    Aw = mess.Achse([SCH, ELL, HG, HG + (HG - ELL) * 0.3], up=(0, 0, 1))
    ss = np.arange(s_w - 0.085, s_w + 0.006, 0.004)
    Rw, frw, thw = mess.schnitt_karte(mess.tris('unterarm_l', 'hand_l'), Aw, ss, 56)
    Rw = mess.fill(Rw); Rw = mess.schliessen(Rw, 2, 2, 3)
    u = (ss - ss[0]) / (ss[-1] - ss[0])
    Rsl = np.interp(ss, ss_a, R_ARM.max(1))
    Rr = np.maximum(Rw.max(1), Rsl)[:, None] * np.ones_like(Rw) * 0.35 + Rw * 0.65
    Rr = Rr + 0.008 + 0.011 * (1 - u[:, None]) ** 1.6 + 0.002 * (np.abs(np.sin(thw[None] * 1.0)))
    Rr = mess.gauss1(Rr, 1.5, 0, False)
    Gs = mess.gitter(frw, thw, Rr)
    V, F = werk.schale(Gs, 0.0025)
    emit("hand_l_%s_stulpe = %s | %s | smooth(45)" % (name, fac(V, F), MAT[mat_]))
    emit("hand_r_%s_stulpe = hand_l_%s_stulpe | scale(-1, 1, 1)" % (name, name))
    rand = Gs[0]; c = rand.mean(0); nn = rand - c; nn /= np.linalg.norm(nn, axis=1, keepdims=True)
    dd = Gs[1].mean(0) - Gs[0].mean(0); dd /= np.linalg.norm(dd)
    ring = np.array([rand + 0.0028 * (np.cos(a) * nn - np.sin(a) * dd) for a in np.linspace(0, 2 * np.pi, 10, endpoint=False)]).transpose(1, 0, 2)
    emit("hand_l_%s_rand = %s | %s | smooth(45)" % (name, fac(*werk.tube_mesh(ring)), MAT[mat_]))
    emit("hand_r_%s_rand = hand_l_%s_rand | scale(-1, 1, 1)" % (name, name))
    # Handrücken-Folgen: Platten auf dem Handrücken (Oberseite der Hand)
    for side, hn, teil_ in [('l', 'hand_l', 'hand_l'), ('r', 'hand_r', 'hand_r')] + ([('l', 'hand_l_griff', 'hand_l_griff')] if 'hand_l_griff' in mess.T else []):
        Vh = mess.verts(hn)
        Th = mess.tris(hn)
        sx = np.array([1, 1, 1]) if side == 'l' else np.array([-1, 1, 1])
        dirv = (HG - ELL) * sx / np.linalg.norm(HG - ELL)
        # Handrücken: Hand-Achse von HG bis Knöchel; Rücken-Normale ~ Daumen-Seite ermitteln über PCA
        Vo = mess.verts('hand_' + side)
        C = Vo.mean(0)
        X = Vo - C; _, _, vt = np.linalg.svd(X, full_matrices=False)
        ax = vt[0] if np.dot(vt[0], dirv) > 0 else -vt[0]
        nrm = vt[2]
        # Rücken = Seite mit Normale nach oben/außen (z-Anteil positiv)
        if nrm[2] < 0: nrm = -nrm
        quer = np.cross(nrm, ax)
        proj = X @ ax
        teile_ = []
        for k in range(4):
            a0 = proj.min() + 0.002 + k * 0.013
            a1 = a0 + 0.017
            rows = []
            for a in np.linspace(a0, a1, 6):
                row = []
                for b in np.linspace(-0.027, 0.027, 14):
                    O = C + ax * a + quer * b + nrm * 0.08
                    tt = werk.strahlen(Th, O[None], (-nrm)[None])
                    # nächster Treffer (von außen): 0.08 - größte Tiefe -> wir nehmen den kleinsten t
                    v0 = Th[:, 0]; e1 = Th[:, 1] - v0; e2 = Th[:, 2] - v0
                    p_ = np.cross(-nrm, e2); det = (e1 * p_).sum(1); ok = np.abs(det) > 1e-12
                    inv = np.where(ok, 1 / np.where(ok, det, 1), 0); tv = O - v0
                    uu = (tv * p_).sum(1) * inv; q = np.cross(tv, e1); vv = (q * -nrm).sum(1) * inv; t_ = (e2 * q).sum(1) * inv
                    hit = ok & (uu >= 0) & (vv >= 0) & (uu + vv <= 1) & (t_ > 0)
                    tmin = t_[hit].min() if hit.any() else np.nan
                    row.append(tmin)
                rows.append(row)
            T = np.array(rows)
            if np.isnan(T).all(): continue
            T = np.where(np.isnan(T), np.nanmax(T), T)
            # Plattenwölbung: einfach Hüllfläche + Abstand
            Tm = np.minimum.accumulate(T, axis=1) * 0 + T
            Tm = mess.gauss1(mess.gauss1(Tm, 1.0, 0, False), 2.0, 1, False)
            Tm = np.minimum(Tm, T)
            P = np.zeros(T.shape + (3,))
            for i, a in enumerate(np.linspace(a0, a1, 6)):
                for j, b in enumerate(np.linspace(-0.027, 0.027, 14)):
                    P[i, j] = C + ax * a + quer * b + nrm * (0.08 - Tm[i, j] + 0.006 + 0.0015 * k)
            V, F = werk.platte(P, 0.0014)
            teile_.append(fac(V, F))
            # umgebördelter Rand an der Unterkante (zum Handgelenk) und den Seiten
            Nn = werk.normals_grid(P, wrap=False)
            for kante, nk in ((P[0, 1:-1], Nn[0, 1:-1]),):
                teile_.append(fac(*werk.tube_mesh(np.array([kante - nk * 0.0007 + 0.0011 * (np.cos(a_) * nk + np.sin(a_) * np.cross(nk, np.gradient(kante, axis=0) / (np.linalg.norm(np.gradient(kante, axis=0), axis=1, keepdims=True) + 1e-12))) for a_ in np.linspace(0, 2 * np.pi, 8, endpoint=False)]).transpose(1, 0, 2))))
        if teile_:
            emit("_pl_%s = [%s] | %s | smooth(45)" % (teil_, ", ".join(teile_), MAT[mat_]))

    # Lederstulpe unter dem Stahl (keine Haut zwischen Platte und Handschuh)
    ss2 = np.arange(s_w - 0.055, s_w + 0.008, 0.003)
    Rl, frl, thl = mess.schnitt_karte(mess.tris('unterarm_l', 'hand_l'), Aw, ss2, 48)
    Rl = mess.fill(Rl); Rl = mess.schliessen(Rl, 2, 2, 3) + 0.0045
    Vl, Fl = werk.schale(mess.gitter(frl, thl, Rl), 0.002)
    emit("_ls_l = " + fac(Vl, Fl) + " | " + MAT['leder_dunkel'] + " | smooth(60)")
    hsf = {'hand_l': '_hsf_l', 'hand_r': '_hsf_r', 'hand_l_griff': '_hsf_lg'}
    for teil_, src in hsf.items():
        pl_ = "_pl_" + teil_ + (getattr(lib, 'BOGEN_CUT', '') if teil_ == 'hand_l_griff' else '')
        extra = ", _ls_l" if teil_ != 'hand_r' else ", _ls_l | scale(-1, 1, 1)"
        if teil_ == 'hand_l_griff': extra = ", _ls_l" + getattr(lib, 'BOGEN_CUT', '')
        emit("%s_handschuh = [%s, %s%s] | smooth(60)" % (teil_, src, pl_, extra))
