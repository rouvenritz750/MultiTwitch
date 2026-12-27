# Grenzwacht – Haare und Fellkragen des Ork-Spähers (Agent HAAR). Erzeugt haare1.sculta + haare1.glb.
# Aufruf (aus turm/modelle/ork/):  python3 haare_gen.py [haar] [kragen]      (ohne Argument: beides)
# Braucht python3 mit numpy, scipy, scikit-image und pymeshlab; Sculta über SCULTA (Standard: ~/sculta/...).
# Körper: ORK_KOERPER (Standard koerper.glb neben dieser Datei), Schild: ORK_WAFFE (Standard waffe1.glb).
#
# Kopfhaar: spärliches schwarzes Haar auf dem Oberkopf, straff nach hinten zu einem kurzen Zopf gebunden
#   (grobe Schnur), der Rest rasiert mit vereinzelten Stoppeln am Rand; einzelne Borsten an Brauen und Kinn.
#   Der Kopf wird um C radial abgetastet (Karte r(Azimut, Höhe)); Strähnen wachsen auf der Kopfhaut zum Zopfpunkt.
# Fellkragen (rumpf_fell*): zottige, gerichtete Büschel in drei Brauntönen über Schultern und oberem Rücken,
#   abgetastet über einen KD-Baum auf der Haut von hals/rumpf/oberarm. Am Rücken unter dem Schild flach (≤ 10 mm),
#   vorn offen (Kiefer frei), nichts auf dem Hals.
# Alles als Abstandsfeld (Voxel) -> Marching Cubes -> Sculta decimate. Koordinaten wie Sculta: Meter, Z oben, Blick −Y.
import json, math, os, struct, sys
import numpy as np

HIER = os.path.dirname(os.path.abspath(__file__))
KOERPER = os.environ.get('ORK_KOERPER', os.path.join(HIER, 'koerper.glb'))
WAFFE = os.environ.get('ORK_WAFFE', os.path.join(HIER, 'waffe1.glb'))
C = np.array([0.0, -0.14, 1.665])          # Abtastmitte im Schädel
KARTE = os.path.join(HIER, '__pycache__', 'haare_karte.npz')
SCULTA = os.environ.get('SCULTA', '/home/user/sculta/sculta-main/target/release/sculta')
TMP = os.environ.get('HAARE_TMP', os.path.join(HIER, '__pycache__'))
GELENKE = json.load(open(os.path.join(HIER, 'gelenke.json')))


def norm(v):
    n = np.linalg.norm(v); return v / n if n > 1e-12 else v


def lies_glb(pfad, namen, mit_normalen=False):
    b = open(pfad, 'rb').read()
    off = 12; js = None; bo = None
    while off < len(b):
        ln, typ = struct.unpack_from('<II', b, off)
        if typ == 0x4E4F534A: js = json.loads(b[off + 8:off + 8 + ln])
        elif typ == 0x004E4942: bo = off + 8
        off += 8 + ln
    CT = {5126: 'f', 5125: 'I', 5123: 'H', 5121: 'B'}; NC = {'SCALAR': 1, 'VEC3': 3, 'VEC2': 2, 'VEC4': 4}
    def acc(i):
        a = js['accessors'][i]; v = js['bufferViews'][a['bufferView']]; n = NC[a['type']]
        st = bo + v.get('byteOffset', 0) + a.get('byteOffset', 0)
        return np.array(struct.unpack_from('<' + CT[a['componentType']] * (a['count'] * n), b, st)).reshape(-1, n)
    V = []; F = []; nv = 0
    for node in js['nodes']:
        if node.get('name') not in namen or 'mesh' not in node: continue
        t = np.array(node.get('translation', [0, 0, 0]))
        for p in js['meshes'][node['mesh']]['primitives']:
            P = acc(p['attributes']['POSITION']) + t
            I = acc(p['indices']).reshape(-1, 3).astype(int)
            V.append(np.c_[P[:, 0], -P[:, 2], P[:, 1]]); F.append(I + nv); nv += len(P)
    if not V: raise SystemExit('Teile %s fehlen in %s' % (namen, pfad))
    return np.vstack(V), np.vstack(F)


def kenn_koerper():
    return '%d_%d' % (os.path.getsize(KOERPER), int(os.path.getmtime(KOERPER)))


def radialkarte():
    kenn = kenn_koerper()
    if os.path.exists(KARTE):
        k = np.load(KARTE)
        if 'kenn' in k and str(k['kenn']) == kenn: return k
    V, F = lies_glb(KOERPER, ['kopf', 'kiefer', 'hals'])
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
            near[i, j] = t[m].min() if m.any() else 0.05; far[i, j] = t[m].max() if m.any() else 0.05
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



def tab(x, T):
    """lineare Interpolation in Tabelle [(x, y), ...]"""
    if x <= T[0][0]: return T[0][1]
    for (x0, y0), (x1, y1) in zip(T, T[1:]):
        if x <= x1: return y0 + (y1 - y0) * (x - x0) / (x1 - x0)
    return T[-1][1]


def symm(a): a = a % 360; return a if a <= 180 else 360 - a


def symm_arr(a):
    a = a % 360
    return np.minimum(a, 360 - a)


def tab_arr(x, tabelle):
    xs, ys = zip(*tabelle)
    return np.interp(x, xs, ys)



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



def smoothstep(x0, x1, x):
    t = np.clip((x - x0) / (x1 - x0), 0, 1); return t * t * (3 - 2 * t)



def smax(a, b, k):
    hh = np.maximum(k - np.abs(a - b), 0) / k
    return np.maximum(a, b) + hh * hh * k * 0.25



def dezimieren(name, V, T, faces):
    """Sculta: Netz laden, auf faces Dreiecke reduzieren (QEM), zurücklesen."""
    os.makedirs(TMP, exist_ok=True)
    roh = os.path.join(TMP, name + '_roh.obj'); aus = os.path.join(TMP, name + '_dez.obj')
    obj_schreiben(roh, V, T)
    skr = os.path.join(TMP, name + '_dez.sculta')
    import subprocess
    for f in (faces, int(faces * 0.96), int(faces * 0.92), int(faces * 0.85), int(faces * 1.02), int(faces * 0.78)):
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
        # Ersatz: QEM mit Topologieerhalt (pymeshlab), Sculta prüft nur
        sys.path.insert(0, os.environ.get('HAARE_PYLIB3', HIER))
        import pymeshlab
        for f in (ziel, int(ziel * 1.5), int(ziel * 2.5)):
            ms = pymeshlab.MeshSet(); ms.add_mesh(pymeshlab.Mesh(Vc, Tc))
            ms.meshing_decimation_quadric_edge_collapse(targetfacenum=f, preservetopology=True, preservenormal=True, qualitythr=0.6)
            m = ms.current_mesh(); obj_schreiben(roh, m.vertex_matrix().astype(float), m.face_matrix().astype(int))
            if os.path.exists(aus): os.remove(aus)
            r = subprocess.run([SCULTA, 'eval', '--strict', '--scene', '--out', aus],
                               input='x = load("%s") | repair()\n' % roh, capture_output=True, text=True)
            if 'ERR' not in r.stdout + r.stderr and os.path.exists(aus):
                return obj_lesen(aus)
        if len(idx) > 2000: raise SystemExit('Schale mit %d Dreiecken lässt sich nicht sauber reduzieren (%s)' % (len(idx), name))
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



# ================================================================== Ork: allgemeine Flächen
class KopfFlaeche:
    """Kopfhaut über die Radialkarte: naechst(p) -> (Höhe über Haut, Normale, Fußpunkt)."""
    def naechst(s, p, welche='far'):
        K = kopf(); h, a, e, cosw = K.abstand(p, welche); n = K.normale(a, e, welche)
        return h, n, p - h * n

    def auf(s, a, e, h=0.0):
        return kopf().auf(a, e, h)


class HautFlaeche:
    """Haut eines oder mehrerer Körperteile als dichte Punktwolke mit Normalen (KD-Baum).
    naechst(P) -> vorzeichenbehafteter Abstand (über Haut > 0), Normale, Fußpunkt; P darf (3,) oder (m,3) sein."""
    def __init__(s, teile, dichte=0.0015, pfad=None):
        from scipy.spatial import cKDTree
        V, F = lies_glb(pfad or KOERPER, teile)
        q = np.round(V / 1e-6).astype(np.int64)                       # deckungsgleiche Randpunkte verschweißen
        _, inv = np.unique(q, axis=0, return_inverse=True); inv = inv.ravel()
        Vn = np.zeros((inv.max() + 1, 3)); Vn[inv] = V; V = Vn; F = inv[F]
        A, B, Cc = V[F[:, 0]], V[F[:, 1]], V[F[:, 2]]
        FN = np.cross(B - A, Cc - A)
        VN = np.zeros_like(V)
        for k in range(3): np.add.at(VN, F[:, k], FN)
        VN /= np.linalg.norm(VN, axis=1)[:, None] + 1e-12
        L = np.maximum(np.maximum(np.linalg.norm(B - A, axis=1), np.linalg.norm(Cc - B, axis=1)), np.linalg.norm(A - Cc, axis=1))
        nsub = np.clip(np.ceil(L / dichte).astype(int), 1, 12)
        P = []; N = []
        for m in np.unique(nsub):
            idx = np.nonzero(nsub == m)[0]
            uv = np.array([(i / m, j / m) for i in range(m + 1) for j in range(m + 1 - i)])
            for u, v in uv:
                w = 1 - u - v
                P.append(A[idx] * w + B[idx] * u + Cc[idx] * v)
                n = VN[F[idx, 0]] * w + VN[F[idx, 1]] * u + VN[F[idx, 2]] * v
                N.append(n / (np.linalg.norm(n, axis=1)[:, None] + 1e-12))
        s.P = np.vstack(P); s.N = np.vstack(N); s.baum = cKDTree(s.P); s.V = V; s.F = F

    def naechst(s, p, welche=None, bis=None):
        """bis: Suchradius (schneller); weiter entfernte Punkte bekommen Abstand +bis (gelten als außen)."""
        P = np.atleast_2d(p)
        if bis is None:
            _, i = s.baum.query(P, workers=-1 if len(P) > 1000 else 1)
            q = s.P[i]; n = s.N[i]; h = ((P - q) * n).sum(-1)
        else:
            dd, i = s.baum.query(P, workers=-1, distance_upper_bound=bis)
            ok = np.isfinite(dd); i = np.where(ok, i, 0)
            q = s.P[i]; n = s.N[i]; h = np.where(ok, ((P - q) * n).sum(-1), bis)
        if np.ndim(p) == 1: return float(h[0]), n[0], q[0]
        return h, n, q


def wachse_f(fl, p0, feld, laenge, hoehe, ende, ds=0.0012, wurzeltiefe=-0.0006, max_frei=None, anlauf=0.006):
    """Strähne auf einer Fläche wachsen lassen. feld(p, n, s) -> Wunschrichtung, hoehe(p, s) -> Soll-Höhe der
    Mittellinie über der Haut, ende(p, s) -> True beendet, max_frei(s) -> erlaubtes Abheben über die Soll-Höhe."""
    h0, n0, q0 = fl.naechst(p0)
    p = q0 + n0 * wurzeltiefe; pts = [p]; s = 0.0
    while s < laenge:
        h, n, q = fl.naechst(p)
        f = norm(feld(p, n, s))
        soll = hoehe(p, s)
        anliegend = h <= soll + 0.002
        if anliegend and f @ n <= 0:
            ft = f - n * (f @ n); f = norm(ft) if np.linalg.norm(ft) > 1e-6 else f
        r = p + ds * f
        hr, nr, qr = fl.naechst(r)
        soll = hoehe(r, s + ds)
        if s + ds < anlauf: soll = wurzeltiefe + (soll - wurzeltiefe) * (s + ds) / anlauf
        if hr < soll: r = qr + nr * soll
        elif max_frei is not None and hr > soll + max_frei(s): r = qr + nr * (soll + max_frei(s))
        p = r; pts.append(p); s += ds
        if ende(p, s): break
    return pts


def strang_sdf(feld, pts, breite, dicke, k=0.0012, abst=0.0015, wurzel=0.4, spitze=0.15, spitz_aus=0.55,
               fl=None, nfn=None, dicke_spitze=0.6):
    """Abstandsfeld einer flachen, sich verjüngenden Strähne (Linsenquerschnitt, Breite quer zur Hautnormale)."""
    P = np.array(ausduennen(knick_kappen(pts), abst)); n = len(P)
    if n < 3: return
    T = np.gradient(P, axis=0); T /= np.linalg.norm(T, axis=1)[:, None]
    W = np.zeros(n); D = np.zeros(n); NN = np.zeros((n, 3))
    for i in range(n):
        t = i / (n - 1)
        N = nfn(P[i]) if nfn else fl.naechst(P[i])[1]
        N = N - T[i] * (N @ T[i]); NN[i] = norm(N) if np.linalg.norm(N) > 1e-6 else norm(np.cross(T[i], [1, 0, 0]))
        f = min(1.0, wurzel + (1 - wurzel) * min(1, t / 0.2))
        if t > spitz_aus: f *= 1 - (1 - spitze) * ((t - spitz_aus) / (1 - spitz_aus)) ** 1.15
        W[i] = breite * f; D[i] = dicke * (dicke_spitze + (1 - dicke_spitze) * f)
    m = max(W.max(), D.max()) + k + feld.h * 2
    i0, i1 = feld.box(P.min(0) - m, P.max(0) + m)
    if np.any(i1 <= i0): return
    best = np.full(tuple(i1 - i0), 1.0, np.float32)
    for i in range(n - 1):
        a0, a1 = P[i], P[i + 1]; seg = a1 - a0; L2 = seg @ seg
        if L2 < 1e-14: continue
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


def feld_schnitt(feld, g_fn, weich=0.0006, slab=24):
    """Feld schneiden: g_fn(X, Y, Z) > 0 heißt weg (Abstand in m)."""
    for z0 in range(0, feld.n[2], slab):
        i0 = np.array([0, 0, z0]); i1 = np.array([feld.n[0], feld.n[1], min(feld.n[2], z0 + slab)])
        X, Y, Z = feld.koord(i0, i1)
        sl = tuple(slice(i0[q], i1[q]) for q in range(3))
        g = g_fn(X, Y, Z)
        if g is None: continue
        feld.F[sl] = smax(feld.F[sl], g.astype(np.float32), weich).astype(np.float32)


def rauschen3(P, seed, skala=0.02):
    """glattes 3D-Rauschen in [-1, 1] (Summe von Sinuswellen)."""
    r = np.random.default_rng(seed); s = 0
    for k in range(5):
        d = norm(r.normal(size=3)); f = r.uniform(0.7, 1.6) / skala * (1.6 ** (k * 0.5)); ph = r.uniform(0, 6.3)
        s = s + np.sin((P @ d) * f + ph) / (1 + k * 0.6)
    return s / 2.4


# ================================================================== spitze Einzelborsten (direkt als Netz)
def borste(punkte, r0, seiten=4, spitze_r=0.15):
    """Dünnes, sich verjüngendes Haar aus Punkten (Wurzel zuerst); geschlossenes Netz (V, T)."""
    P = np.array(punkte, float); n = len(P)
    T = np.gradient(P, axis=0); T /= np.linalg.norm(T, axis=1)[:, None]
    ref = norm(np.cross(T[0], [0.3, 0.5, 0.8]))
    V = []; Tr = []
    for i in range(n - 1):
        t = i / (n - 1); r = r0 * (1 - (1 - spitze_r) * t ** 1.2)
        u = norm(ref - T[i] * (ref @ T[i])); w = np.cross(T[i], u); ref = u
        for k in range(seiten):
            ph = 2 * math.pi * k / seiten
            V.append(P[i] + r * (math.cos(ph) * u + math.sin(ph) * w))
    V.append(P[-1]); spitze = len(V) - 1
    for i in range(n - 2):
        for k in range(seiten):
            a = i * seiten + k; b = i * seiten + (k + 1) % seiten
            c = a + seiten; d = b + seiten
            Tr += [[a, b, d], [a, d, c]]
    o = (n - 2) * seiten
    for k in range(seiten): Tr.append([o + k, o + (k + 1) % seiten, spitze])
    for k in range(1, seiten - 1): Tr.append([0, k + 1, k])          # Wurzelkappe (nach innen gerichtet)
    return np.array(V), np.array(Tr)


def netze_vereinen(liste):
    Vs, Ts, off = [], [], 0
    for V, T in liste:
        Vs.append(V); Ts.append(T + off); off += len(V)
    return np.vstack(Vs), np.vstack(Ts)


def borsten_auf(fl, wurzeln, seed, laenge, r0, richtung_fn, kruemmung=0.25, einsinken=0.0005, abstand_min=0.0012,
                punkte=5, seiten=4):
    """Borsten an Wurzelpunkten (auf Fläche fl), Richtung richtung_fn(p, n, rr); keine zu nah beieinander."""
    rr = np.random.default_rng(seed); netze = []; spitzen = []
    for p in wurzeln:
        h, n, q = fl.naechst(np.array(p))
        d = norm(richtung_fn(q, n, rr)); L = laenge * rr.uniform(0.7, 1.25)
        seite = norm(np.cross(d, n)) if np.linalg.norm(np.cross(d, n)) > 1e-6 else norm(np.cross(d, [1, 0, 0]))
        k = norm(np.cross(seite, d)) * kruemmung * rr.choice([-1, 1]) * rr.uniform(0.5, 1.0)
        pts = [q - n * einsinken + d * (L * t) + k * L * (t * t) * 0.6 for t in np.linspace(0, 1, punkte)]
        if any(np.linalg.norm(np.array(pts) - s, axis=1).min() < abstand_min for s in spitzen): continue
        spitzen.append(np.array(pts)); netze.append(borste(pts, r0 * rr.uniform(0.8, 1.2), seiten=seiten))
    return netze_vereinen(netze) if netze else (np.zeros((0, 3)), np.zeros((0, 3), int))


# ================================================================== Ausgabe
PIVOT = {'kopf': GELENKE['kopf'], 'kiefer': GELENKE['kiefer'], 'rumpf': GELENKE['brust']}


def material(name, farbe, rauheit=0.6):
    return 'mat("%s", color=(%.3f, %.3f, %.3f), roughness=%.2f)' % (name, farbe[0], farbe[1], farbe[2], rauheit)


def piv(name):
    p = PIVOT['kiefer' if name.startswith('kiefer') else 'rumpf' if name.startswith('rumpf') else 'kopf']
    return 'pivot((%s, %s, %s))' % tuple(fz(x) for x in p)


def fz(x): return ('%.4f' % x).rstrip('0').rstrip('.') if abs(x) > 1e-9 else '0'


def schreiben(datei, kopfzeilen, teile, glatt=80):
    """teile: Liste (name, V, T, materialtext). Schreibt <datei>.sculta und exportiert <datei>.glb (strict)."""
    import subprocess
    pfad = os.path.join(HIER, datei + '.sculta')
    with open(pfad, 'w') as o:
        for z in kopfzeilen: o.write('# ' + z + '\n')
        for name, V, T, m in teile:
            o.write('%s = %s | %s | smooth(%d) | %s\n' % (name, facets_text(V, T), m, glatt, piv(name)))
    print('geschrieben', pfad, sum(len(t[2]) for t in teile), 'Dreiecke')
    glb = os.path.join(HIER, datei + '.glb'); tmp = os.path.join(TMP, datei + '_neu.glb')
    r = subprocess.run([SCULTA, 'eval', '--strict', '--scene', '--out', tmp], stdin=open(pfad), capture_output=True, text=True)
    if 'ERR' in r.stdout + r.stderr or not os.path.exists(tmp): raise SystemExit('Export fehlgeschlagen: ' + (r.stdout + r.stderr)[-600:])
    os.replace(tmp, glb)
    print('exportiert', glb)


# ================================================================== Kopfhaar
ZOPF_PSI = 50.0        # Zopfpunkt: Winkel in der Mittelebene (0 = hinten waagrecht, 90 = Scheitel)
ZOPF_LAENGE = 0.066    # kurzer Zopf ab Bund (m)


def psi_lat(d):
    d = d / np.linalg.norm(d, axis=-1, keepdims=True) if np.ndim(d) > 1 else d / np.linalg.norm(d)
    return np.degrees(np.arctan2(d[..., 2], d[..., 1])), np.degrees(np.arcsin(np.clip(d[..., 0], -1, 1)))


def im_haarfeld(d, seed=5):
    """Grad innerhalb des behaarten Feldes (Oberkopf bis oberer Hinterkopf, schmal, ausgefranster Rand)."""
    psi, lat = psi_lat(d)
    w = np.interp(psi, [10, 22, 40, 70, 100, 124, 138], [10, 19, 26, 29, 28, 22, 10])
    rnd = 2.2 * np.sin(psi * 0.31 + seed) + 1.4 * np.sin(lat * 0.47 + 2 * seed) + 0.9 * np.sin(psi * 0.83 + lat * 0.6 + seed)
    return np.minimum(np.minimum(w - np.abs(lat), 138 - psi), psi - 12) + rnd


def zopf_rahmen():
    K = kopf(); d = np.array([0, math.cos(math.radians(ZOPF_PSI)), math.sin(math.radians(ZOPF_PSI))])
    a, e = winkel(d); n = K.normale(a, e); Ts = K.auf(a, e, 0.0)
    Tc = Ts + n * 0.0045
    D0 = norm(n + np.array([0, 0.55, -0.15]))
    u = norm(np.cross(D0, [1, 0, 0])); w = np.cross(D0, u)
    return Ts, Tc, D0, u, w


def zopf_achse(t, Tc, D0):
    """Zopfachse: zuerst nach hinten-oben, dann leicht hängend."""
    return Tc + D0 * t + np.array([0, 0.15, -1.0]) * (t * t) * 4.6


def haar():
    print('Kopfhaar …')
    K = kopf(); fl = KopfFlaeche(); rr = np.random.default_rng(11)
    Ts, Tc, D0, u, w = zopf_rahmen()
    F = Feld((-0.07, -0.25, 1.60), (0.07, 0.07, 1.80), 0.0007)
    # --- Strähnen von der Kopfhaut zum Bund
    wurzeln = poisson(lambda a, e: im_haarfeld(richtung(a, e)) > 0.5, 2.5, 21, versuche=14000)
    print('  %d Wurzeln' % len(wurzeln))
    def zum_bund(p, n, s, st):
        v = Tc - p; v = v - n * (v @ n)
        quer = np.cross(n, norm(v))
        return norm(v) + quer * (0.18 * rauschen(st, s * 60) + 0.06)
    def hoehe_fn(h0):
        def hoehe(p, s):
            dd = np.linalg.norm(p - Tc)
            return h0 + 0.0035 * float(smoothstep(0.03, 0.004, dd))
        return hoehe
    FH = Feld((-0.07, -0.25, 1.60), (0.07, 0.07, 1.80), 0.0007)
    n_str = 0
    for i, (a, e) in enumerate(wurzeln):
        d = richtung(a, e); m = float(im_haarfeld(d))
        if m < 3.5 and rr.uniform() < 0.45: continue                  # am Rand ausgedünnt
        st = 100 + i
        hell = rr.uniform() < 0.24
        h0 = rr.uniform(0.0005, 0.0015) + (0.0005 if hell else 0.0)
        pts = wachse_f(fl, K.auf(a, e, 0.0), lambda p, n, s, st=st: zum_bund(p, n, s, st), 0.16,
                       hoehe_fn(h0), lambda p, s: np.linalg.norm(p - Tc) < 0.004, ds=0.0010, wurzeltiefe=-0.0004,
                       max_frei=lambda s: 0.0012)
        if len(pts) < 4: continue
        b = rr.uniform(0.0012, 0.0020)
        strang_sdf(FH if hell else F, pts, b, 0.0010, k=0.0003, abst=0.0012, wurzel=0.3, spitze=0.75, spitz_aus=0.85, fl=fl)
        n_str += 1
    print('  %d Strähnen' % n_str)
    # --- lose Haare (vom Muster abweichend, leicht abstehend)
    lose = [wurzeln[j] for j in rr.choice(len(wurzeln), 9, replace=False)]
    for j, (a, e) in enumerate(lose):
        st = 900 + j
        pts = wachse_f(fl, K.auf(a, e, 0.0), lambda p, n, s, st=st: zum_bund(p, n, s, st) + np.cross(n, [0, 0, 1]) * 0.6 * rauschen(st, s * 30),
                       rr.uniform(0.03, 0.07), lambda p, s: 0.0016 + s * 0.05, lambda p, s: np.linalg.norm(p - Tc) < 0.006,
                       ds=0.0010, wurzeltiefe=-0.0004, max_frei=lambda s: 0.002 + s * 0.06)
        strang_sdf(F, pts, 0.0008, 0.0005, k=0.0002, abst=0.0012, wurzel=0.7, spitze=0.3, spitz_aus=0.6, fl=fl)
    # --- Bund und Zopf
    strang_sdf(F, [Tc - D0 * 0.004 + D0 * 0.001 * k for k in range(12)], 0.0052, 0.0052, k=0.0015, abst=0.001,
               wurzel=0.8, spitze=0.9, spitz_aus=0.9, nfn=lambda p: u)
    R = lambda t: float(np.interp(t, [0, 0.016, 0.026, 0.045, ZOPF_LAENGE], [0.0042, 0.0040, 0.0060, 0.0068, 0.0082]))
    for j in range(30):
        ph = rr.uniform(0, 2 * math.pi); rad = math.sqrt(rr.uniform(0.05, 1.0)); dreh = rr.uniform(-1.2, 1.2)
        L = ZOPF_LAENGE * rr.uniform(0.72, 1.06)
        pts = []
        for t in np.linspace(0.0, L, 40):
            p2 = ph + dreh * t / ZOPF_LAENGE
            o = (math.cos(p2) * u + math.sin(p2) * w) * R(t) * rad * (1 + 0.15 * rauschen(j + 50, t * 80))
            pts.append(zopf_achse(t, Tc, D0) + o)
        strang_sdf(F, pts, 0.0016, 0.0013, k=0.0006, abst=0.0012, wurzel=1.0, spitze=0.22, spitz_aus=0.6,
                   nfn=lambda p: norm(np.cross(D0, [1, 0, 0])))
    for j in range(3):                                                  # einzelne abstehende Haare am Zopfende
        ph = rr.uniform(0, 2 * math.pi); t0 = ZOPF_LAENGE * rr.uniform(0.5, 0.8)
        o = math.cos(ph) * u + math.sin(ph) * w
        p0 = zopf_achse(t0, Tc, D0) + o * R(t0) * 0.6
        dv = norm(o * 0.8 + D0 * 0.6)
        pts = [p0 + dv * s + np.array([0, 0, -1]) * s * s * 3 for s in np.linspace(0, 0.022, 14)]
        strang_sdf(F, pts, 0.0007, 0.0005, k=0.0002, abst=0.001, wurzel=0.8, spitze=0.3, spitz_aus=0.5, nfn=lambda p: u)
    F.blur = FH.blur = 0.6
    V, T = masse(F, 'haar', 5000, min_dreiecke=400)
    VH, TH = masse(FH, 'haar_h', 1800, min_dreiecke=60)
    # --- Schnur um den Zopf (3 Windungen, eng, mit hängendem Ende)
    FC = Feld(tuple(Tc - 0.03), tuple(Tc + 0.04), 0.0005)
    pts = []
    for th in np.linspace(0, 3.2 * 2 * math.pi, 170):
        t = 0.004 + 0.0080 * th / (3.2 * 2 * math.pi)
        rc = R(t) + 0.0008
        pts.append(zopf_achse(t, Tc, D0) + (math.cos(th) * u + math.sin(th) * w) * rc)
    strang_sdf(FC, pts, 0.0012, 0.0012, k=0.0006, abst=0.0006, wurzel=1.0, spitze=1.0, spitz_aus=0.99,
               nfn=lambda p: D0)
    p_end = pts[-1]; d_end = norm(pts[-1] - pts[-2])
    haeng = [p_end + d_end * s * 0.4 + np.array([0, 0.25, -1.0]) * s + np.array([0.3, 0, 0]) * s * s * 8 for s in np.linspace(0, 0.017, 16)]
    strang_sdf(FC, haeng, 0.0011, 0.0011, k=0.0006, abst=0.0007, wurzel=1.0, spitze=0.55, spitz_aus=0.7, nfn=lambda p: u)
    VC, TC = masse(FC, 'schnur', 700)
    # --- Stoppeln am Rand der rasierten Fläche
    stoppel_w = []
    for (a, e) in poisson(lambda a, e: -6.0 < im_haarfeld(richtung(a, e)) < -0.5, 2.3, 31, versuche=9000):
        if rr.uniform() < 0.7: stoppel_w.append(K.auf(a, e, 0.0))
    VS, TS = borsten_auf(fl, stoppel_w, 41, 0.0018, 0.00024,
                         lambda q, n, r: n * 0.8 + norm((Tc - q) - n * ((Tc - q) @ n)) * 0.6 + r.normal(size=3) * 0.15,
                         kruemmung=0.0, einsinken=0.0004, punkte=3, seiten=3)
    print('  Stoppeln: %d Dreiecke' % len(TS))
    return [('kopf_haar', V, T, material('haar_schwarz', (0.022, 0.020, 0.019), 0.5)),
            ('kopf_haar_hell', VH, TH, material('haar_schwarzgrau', (0.062, 0.057, 0.052), 0.5)),
            ('kopf_haar_schnur', VC, TC, material('schnur_hanf', (0.19, 0.145, 0.09), 0.92)),
            ('kopf_haar_stoppeln', VS, TS, material('haar_stoppeln', (0.03, 0.028, 0.026), 0.6))]


# ================================================================== Borsten an Brauen und Kinn
def borsten():
    print('Borsten …')
    rr = np.random.default_rng(61)
    hk = HautFlaeche(['kopf'], dichte=0.001)
    V = hk.V
    # Brauenwulst: je x die am weitesten vorstehende Stelle über dem Auge
    az = GELENKE['auge_l']; wurzeln = []
    for sx in (1, -1):
        linie = []
        for x0 in np.linspace(0.010, 0.064, 12):
            m = (np.abs(V[:, 0] - sx * x0) < 0.003) & (V[:, 2] > az[2] + 0.006) & (V[:, 2] < az[2] + 0.050) & (V[:, 1] < az[1] + 0.03)
            if m.sum() < 3: continue
            P = V[m]; linie.append(P[np.argmin(P[:, 1])])
        linie = np.array(linie)
        for _ in range(13):
            t = rr.uniform(0.1, 1.0); i = min(len(linie) - 2, int(t * (len(linie) - 1))); f = t * (len(linie) - 1) - i
            p = linie[i] * (1 - f) + linie[i + 1] * f + np.array([0, 0, rr.uniform(-0.0035, 0.004)])
            wurzeln.append((p, sx))
    VB, TB = borsten_auf(hk, [p for p, _ in wurzeln], 71, 0.0062, 0.00034,
                         lambda q, n, r: n * 0.55 + np.array([math.copysign(0.85, q[0]), 0.1, 0.45]) + r.normal(size=3) * 0.25,
                         kruemmung=0.3, einsinken=0.0006, abstand_min=0.0010)
    # Kinn: Spitze des Unterkiefers, Borsten nach unten-vorn
    hj = HautFlaeche(['kiefer'], dichte=0.001)
    W = hj.V; m = (np.abs(W[:, 0]) < 0.022)
    kinn = W[m][np.argmin(W[m][:, 1] + 0.6 * (W[m][:, 2] - 1.55))]
    kw = []
    for _ in range(40):
        p = kinn + np.array([rr.uniform(-0.016, 0.016), rr.uniform(0.0, 0.014), rr.uniform(-0.012, 0.006)])
        h, n, q = hj.naechst(p)
        if n[1] < -0.15 or n[2] < -0.4: kw.append(q)
        if len(kw) >= 11: break
    VK, TK = borsten_auf(hj, kw, 81, 0.0075, 0.00036,
                         lambda q, n, r: n * 0.5 + np.array([0, -0.25, -0.85]) + r.normal(size=3) * 0.25,
                         kruemmung=0.35, einsinken=0.0006, abstand_min=0.0012)
    print('  Brauen %d, Kinn %d Dreiecke' % (len(TB), len(TK)))
    return [('kopf_brauen', VB, TB, material('borsten', (0.035, 0.031, 0.028), 0.6)),
            ('kiefer_borsten', VK, TK, material('borsten', (0.035, 0.031, 0.028), 0.6))]


# ================================================================== Fellkragen
KRAGEN_BOX = ((-0.226, -0.205, 1.365), (0.226, 0.088, 1.585))
RUECKEN_MAX = 0.0095      # Rücken zwischen z 1,11 und 1,515: höchstens so weit über der Haut (Schild!)
SCHILD_ABSTAND = 0.007    # Mindestabstand zum Schild


# Brustriemen von KLEIDUNG (wuensche.md / kleidung_gen/gen.py): über die rechte Schulter, unter dem Fell.
# Wo das Fell ihn kreuzt, liegt es mindestens 9,5 mm über der Haut; am Rücken (Schildringe) kein Fell auf dem Riemen.
RIEMEN = np.array([(-0.025, 0.051, 1.417), (-0.047, 0.050, 1.428), (-0.078, 0.046, 1.452), (-0.112, 0.020, 1.492),
                   (-0.128, -0.035, 1.508), (-0.126, -0.100, 1.476), (-0.098, -0.150, 1.420), (-0.040, -0.182, 1.352)])
RIEMEN_HALB = 0.013 + 0.005      # halbe Riemenbreite + Rand
RIEMEN_FREI = 0.0095             # Fell über dem Riemen erst ab dieser Höhe über der Haut


def riemen_abstand(P):
    P = np.asarray(P, float); best = np.full(P.shape[:-1], 9.0)
    for a, b in zip(RIEMEN[:-1], RIEMEN[1:]):
        ab = b - a; t = np.clip(((P - a) @ ab) / (ab @ ab), 0, 1)
        best = np.minimum(best, np.linalg.norm(P - (a + t[..., None] * ab), axis=-1))
    return best


def hals_achse_y(z):
    return -0.06 - 0.5 * (z - 1.45)


def nacken_oben(ap):
    """Oberkante des Kragens hinten (Hinterkopf kommt beim Zurückneigen herunter), ap = |phi| in Grad."""
    return np.interp(ap, [0, 100, 140, 180], [1.57, 1.57, 1.535, 1.522])


def kragen_polar(X, Y, Z):
    dy = Y - hals_achse_y(Z)
    return np.sqrt(X * X + dy * dy), np.degrees(np.arctan2(X, -dy))


class Kragen:
    def __init__(s):
        s.haut = HautFlaeche(['hals', 'rumpf', 'oberarm_l', 'oberarm_r'], dichte=0.0015)
        P = s.haut.P; hals = HautFlaeche(['hals'], dichte=0.0015).P
        m = (hals[:, 2] > 1.515) & (hals[:, 2] < 1.545)
        rho, phi = kragen_polar(hals[m, 0], hals[m, 1], hals[m, 2])
        s.phi_tab = np.arange(-180, 181, 10.0); s.rho_tab = np.zeros(len(s.phi_tab))
        for i, f in enumerate(s.phi_tab):
            k = np.abs(((phi - f) + 180) % 360 - 180) < 8
            s.rho_tab[i] = np.median(rho[k]) if k.sum() > 3 else 0.07
        print('  Halsradius (z 1,53) vorn/seitlich/hinten: %.3f / %.3f / %.3f' % (s.rho_neck(0), s.rho_neck(90), s.rho_neck(180)))
        try:
            s.schild = HautFlaeche(['rumpf_schild'], dichte=0.002, pfad=WAFFE)
        except SystemExit:
            s.schild = None; print('  (kein Schild gefunden)')

    def rho_neck(s, phi):
        return np.interp(phi, s.phi_tab, s.rho_tab)

    def region(s, P, rau=0.0045):
        """Grad innerhalb der Kragenfläche (m), P (m,3)."""
        X, Y, Z = P[..., 0], P[..., 1], P[..., 2]
        rho, phi = kragen_polar(X, Y, Z); ap = np.abs(phi)
        m_unten = Z - np.interp(ap, [0, 50, 90, 130, 180], [1.428, 1.412, 1.398, 1.415, 1.432])
        m_seite = 0.188 - np.abs(X)
        m_vorn = np.abs(X) - np.interp(ap, [0, 30, 50, 66], [0.088, 0.082, 0.05, -0.02])
        m_hals = rho - (s.rho_neck(phi) + 0.009)
        m_nacken = nacken_oben(ap) - 0.008 - Z
        m = np.minimum(np.minimum(np.minimum(m_unten, m_seite), np.minimum(m_vorn, m_hals)), m_nacken)
        return m + rau * rauschen3(P, 7, 0.018)

    def ruecken(s, P):
        X, Y, Z = P[..., 0], P[..., 1], P[..., 2]
        return (Y > hals_achse_y(Z) + 0.02) & (Z < 1.515)

    def schnitt_g(s, X, Y, Z, D):
        """Gemeinsamer Schnitt für alle Kragenfelder (> 0 = weg)."""
        P = np.stack([X, Y, Z], -1)
        rho, phi = kragen_polar(X, Y, Z)
        g = -(D + 0.0025)                                                    # nicht tief in die Haut
        g = np.maximum(g, np.where(Z > 1.455, s.rho_neck(phi) + 0.004 - rho, -1))  # Hals frei
        g = np.maximum(g, Z - nacken_oben(np.abs(phi)))
        g = np.maximum(g, np.where(s.ruecken(P) & (Z > 1.10), D - RUECKEN_MAX, -1))
        g = np.maximum(g, np.where(X < 0, -X - 0.190, X - 0.205))          # rechts liegt das Schulterstück darüber
        g = np.maximum(g, np.where(X < -0.15, D - 0.019, -1))               # rechte Schulter außen: höchstens 19 mm hoch
        g = np.maximum(g, np.where(riemen_abstand(P) < RIEMEN_HALB, np.minimum(RIEMEN_FREI - D, RIEMEN_HALB - riemen_abstand(P) + 0.002), -1))
        if s.schild is not None:
            m = (Y > 0.0) & (Z < 1.53)
            if m.any():
                ds = np.full(X.shape, 1.0)
                ds[m] = s.schild.naechst(P[m], bis=0.03)[0]
                g = np.maximum(g, SCHILD_ABSTAND - ds)
        return g


def kragen():
    print('Fellkragen …')
    K = Kragen(); haut = K.haut; rr = np.random.default_rng(91)
    h = 0.0012
    FB = Feld(*KRAGEN_BOX, h); FD = Feld(*KRAGEN_BOX, h); FH = Feld(*KRAGEN_BOX, h)
    # Abstand zur Haut auf dem Raster
    D = np.zeros(FB.F.shape, np.float32)
    for z0 in range(0, FB.n[2], 16):
        i0 = np.array([0, 0, z0]); i1 = np.array([FB.n[0], FB.n[1], min(FB.n[2], z0 + 16)])
        X, Y, Z = FB.koord(i0, i1)
        P = np.stack([X, Y, Z], -1).reshape(-1, 3)
        D[:, :, z0:i1[2]] = haut.naechst(P, bis=0.025)[0].reshape(X.shape)
    # Unterfell (dunkel, am Rand auslaufend): Schultern dicker, am Rücken unter dem Schild flach, am Hals dünn
    for z0 in range(0, FB.n[2], 16):
        i0 = np.array([0, 0, z0]); i1 = np.array([FB.n[0], FB.n[1], min(FB.n[2], z0 + 16)])
        X, Y, Z = FB.koord(i0, i1); P = np.stack([X, Y, Z], -1)
        d = D[:, :, z0:i1[2]]
        rho, phi = kragen_polar(X, Y, Z)
        # Strich: Rillen entlang der Wuchsrichtung (vom Hals weg), Abstand etwa 3,2° um die Halsachse, verrauscht
        rid = 0.5 + 0.5 * np.cos(np.radians(phi) / np.radians(3.2) * 2 * np.pi + 2.4 * rauschen3(P, 11, 0.022))
        rid = rid ** 1.5
        m = K.region(P, rau=0.0025) + 0.007 * (rid - 0.45)                 # Rand in Zotteln ausgefranst
        nah = 1 - smoothstep(0.015, 0.045, rho - K.rho_neck(phi))
        dicke = np.where(K.ruecken(P), 0.0035, 0.0068 - 0.0026 * nah)
        dicke = dicke * (0.52 + 0.48 * rid) * (0.85 + 0.3 * rauschen3(P, 12, 0.012))
        t = np.where(m > 0, np.maximum(dicke * smoothstep(0.0, 0.010, m), 0.0018), -0.004)   # stumpfer Rand (keine Schneide)
        sd = smax(d - t, -(d + 0.002), 0.001)
        FD.smin(i0, i1, sd.astype(np.float32), 0.001)
    # Büschel
    S = haut.P
    kand = np.nonzero((K.region(S) > 0.0005) & (riemen_abstand(S) > RIEMEN_HALB + 0.003))[0]
    rr.shuffle(kand)
    from scipy.spatial import cKDTree
    abst = 0.0105; gewaehlt = []
    baum = None; neu_seit = []
    for j in kand:
        p = S[j]
        if neu_seit and np.min(np.linalg.norm(np.array(neu_seit) - p, axis=1)) < abst: continue
        if baum is not None and baum.query(p)[0] < abst: continue
        gewaehlt.append(p); neu_seit.append(p)
        if len(neu_seit) >= 150: baum = cKDTree(np.array(gewaehlt)); neu_seit = []
    wurzeln = gewaehlt
    print('  %d Büschel' % len(wurzeln))
    def richtung_fn(st, schwer):
        def f(p, n, s):
            rad = norm(np.array([p[0], p[1] - hals_achse_y(p[2]), 0.0]))
            v = rad * 1.0 + np.array([0, 0, -1.0]) * (0.8 + schwer * s * 30)
            vt = v - n * (v @ n) * (1 if s < 0.012 else 0.6); quer = np.cross(n, norm(vt))
            return norm(vt) + quer * 0.5 * rauschen(st, s * 40)
        return f
    def vor_riemen(pp, s):
        return riemen_abstand(pp) < RIEMEN_HALB + 0.004 and haut.naechst(pp)[0] < RIEMEN_FREI + 0.003
    zahl = [0, 0, 0]
    for i, p in enumerate(wurzeln):
        hh, n, q = haut.naechst(p)
        rho, phi = kragen_polar(p[0], p[1], p[2])
        ruecken = bool(K.ruecken(p[None])[0]); nah = rho - float(K.rho_neck(phi)) < 0.035
        if ruecken:
            L, lift, nsub, b, dk, sp = rr.uniform(0.018, 0.028), 0.05, rr.integers(2, 4), 0.0032, 0.0018, 0.0042
        elif nah:
            L, lift, nsub, b, dk, sp = rr.uniform(0.022, 0.034), rr.uniform(0.07, 0.12), rr.integers(2, 4), 0.0030, 0.0022, 0.0040
        else:
            L, lift, nsub, b, dk, sp = rr.uniform(0.036, 0.064), rr.uniform(0.20, 0.36), rr.integers(3, 5), 0.0031, 0.0028, 0.0055
        r = rr.uniform(); ziel = FB if r < 0.66 else FD
        zahl[0 if ziel is FB else 1] += 1
        seite = norm(np.cross(n, [0, 0, 1])) if abs(n[2]) < 0.9 else np.array([1.0, 0, 0])
        # Leitlinie des Büschels, die Strähnen laufen von gespreizten Wurzeln zur gemeinsamen Spitze
        lead = wachse_f(haut, q, richtung_fn(1000 + i * 7, 0.0 if ruecken else 0.6), L, lambda pp, s, lift=lift: 0.0018 + s * lift,
                        vor_riemen, ds=0.0016, wurzeltiefe=-0.0008, max_frei=lambda s: 0.002 + s * 0.2)
        if len(lead) < 5: continue
        lead = np.array(lead); nl = len(lead)
        for k in range(nsub):
            st = 1000 + i * 7 + k
            u = (k - (nsub - 1) / 2) / max(1, (nsub - 1) / 2) * sp * rr.uniform(0.7, 1.1) + rr.uniform(-0.0008, 0.0008)
            off0 = seite * u + np.cross(n, seite) * rr.uniform(-0.0016, 0.0016)
            ende = int(nl * rr.uniform(0.72, 1.0)) if k != nsub // 2 else nl          # manche Strähnen enden früher: ausgefranste Spitze
            pts = []
            for j in range(max(5, ende)):
                w = (1 - j / (nl - 1)) ** 0.85
                pp = lead[j] + off0 * w + seite * 0.0012 * rauschen(st, j * 0.35) * (1 - w)
                hh2, n2, _ = haut.naechst(pp)
                if hh2 < 0.0010 and j > 1: pp = pp + n2 * (0.0010 - hh2)
                pts.append(pp)
            bk = b * rr.uniform(0.8, 1.2); dkk = dk * rr.uniform(0.85, 1.15)
            strang_sdf(ziel, pts, bk, dkk, k=0.0010, abst=0.0016, wurzel=0.85, spitze=0.06, spitz_aus=0.35, fl=haut,
                       dicke_spitze=0.5)
            if k == 0 and not ruecken and rr.uniform() < 0.45 and len(pts) > 8:      # helle Grannen obenauf
                j0 = len(pts) // 3; P2 = [pp + haut.naechst(pp)[1] * dkk * 0.75 for pp in pts[j0:]]
                strang_sdf(FH, P2, bk * 0.38, dkk * 0.5, k=0.0003, abst=0.0016, wurzel=0.6, spitze=0.08, spitz_aus=0.4, fl=haut)
                zahl[2] += 1
    print('  Büschel (mittel/dunkel) und Grannen: %s' % zahl)
    # gemeinsamer Schnitt
    for FF in (FB, FD, FH):
        for z0 in range(0, FF.n[2], 16):
            i0 = np.array([0, 0, z0]); i1 = np.array([FF.n[0], FF.n[1], min(FF.n[2], z0 + 16)])
            X, Y, Z = FF.koord(i0, i1)
            sl = tuple(slice(i0[q], i1[q]) for q in range(3))
            FF.F[sl] = smax(FF.F[sl], K.schnitt_g(X, Y, Z, D[sl]).astype(np.float32), 0.0008).astype(np.float32)
    FB.blur = FH.blur = 0.7; FD.blur = 0.9
    VB, TB = masse(FB, 'fell', 5000, min_dreiecke=150)
    VD, TD = masse(FD, 'fell_d', 4600, min_dreiecke=300)
    VH, TH = masse(FH, 'fell_h', 2200, min_dreiecke=60)
    return [('rumpf_fell', VB, TB, material('fell_haar_mittel', (0.150, 0.100, 0.062), 0.85)),
            ('rumpf_fell_dunkel', VD, TD, material('fell_haar_dunkel', (0.085, 0.058, 0.038), 0.85)),
            ('rumpf_fell_hell', VH, TH, material('fell_haar_hell', (0.255, 0.185, 0.118), 0.85))]


# ================================================================== Farben (werden beim Schreiben gesetzt, ohne Neuberechnung)
FARBEN = {
    'kopf_haar': material('haar_schwarz', (0.022, 0.020, 0.019), 0.5),
    'kopf_haar_hell': material('haar_schwarzgrau', (0.060, 0.055, 0.050), 0.5),
    'kopf_haar_schnur': material('schnur_hanf', (0.19, 0.145, 0.09), 0.92),
    'kopf_haar_stoppeln': material('haar_stoppeln', (0.03, 0.028, 0.026), 0.6),
    'kopf_brauen': material('borsten', (0.035, 0.031, 0.028), 0.6),
    'kiefer_borsten': material('borsten', (0.035, 0.031, 0.028), 0.6),
    'rumpf_fell': material('fell_haar_mittel', (0.20, 0.135, 0.082), 0.85),
    'rumpf_fell_dunkel': material('fell_haar_dunkel', (0.105, 0.072, 0.047), 0.88),
    'rumpf_fell_hell': material('fell_haar_hell', (0.33, 0.245, 0.16), 0.82),
}


# ================================================================== Hauptprogramm
def zwischen_speichern(name, teile):
    os.makedirs(TMP, exist_ok=True)
    np.savez(os.path.join(TMP, 'teil_%s.npz' % name), **{'%d_%s' % (i, k): v for i, t in enumerate(teile) for k, v in zip(('n', 'V', 'T', 'm'), (np.array(t[0]), t[1], t[2], np.array(t[3])))})


def zwischen_laden(name):
    p = os.path.join(TMP, 'teil_%s.npz' % name)
    if not os.path.exists(p): return []
    z = np.load(p); n = len(z.files) // 4
    return [(str(z['%d_n' % i]), z['%d_V' % i], z['%d_T' % i], str(z['%d_m' % i])) for i in range(n)]


if __name__ == '__main__':
    wahl = sys.argv[1:] or ['haar', 'borsten', 'kragen']
    for w in wahl:
        teile = globals()[w]()
        zwischen_speichern(w, teile)
    alle = zwischen_laden('haar') + zwischen_laden('borsten') + zwischen_laden('kragen')
    alle = [(n, V, T, FARBEN.get(n, m)) for n, V, T, m in alle]
    schreiben('haare1', ['Grenzwacht – Ork-Späher: Kopfhaar (spärlich, schwarz, kurzer Zopf mit Schnur, Stoppeln),',
                         'Borsten an Brauen und Kinn, zottiger Fellkragen (rumpf_fell*). Agent HAAR. Erzeugt mit haare_gen.py.',
                         'Körper: ' + os.path.basename(KOERPER) + ' (' + kenn_koerper() + ')'], alle)
