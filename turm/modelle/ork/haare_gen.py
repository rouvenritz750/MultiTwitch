# Grenzwacht – Haare und Fellkragen des Ork-Spähers (Agent HAAR). Erzeugt haare1.sculta + haare1.glb.
# Aufruf (aus turm/modelle/ork/):  python3 haare_gen.py [haar] [kragen]      (ohne Argument: beides)
# Braucht python3 mit numpy, scipy, scikit-image und pymeshlab; Sculta über SCULTA (Standard: ~/sculta/...).
# Körper: ORK_KOERPER (Standard koerper.glb neben dieser Datei), Schild: ORK_WAFFE (Standard waffe1.glb).
#
# Kopfhaar: spärliches schwarzes Haar auf dem Oberkopf, straff nach hinten zu einem kurzen Zopf gebunden
#   (grobe Schnur), der Rest rasiert mit vereinzelten Stoppeln am Rand; einzelne Borsten an Brauen und Kinn.
#   Der Kopf wird um C radial abgetastet (Karte r(Azimut, Höhe)); Strähnen wachsen auf der Kopfhaut zum Zopfpunkt.
# Fellkragen (rumpf_fell*): dünnes dunkles Unterfell (Abstandsfeld -> Marching Cubes -> Sculta decimate), dessen Rand
#   10–15 mm hinter den Spitzen liegt; darauf ~1500 dreikantige, spitze Deckhaarbüschel (3–5 mm breit, 15–45 mm lang),
#   dachziegelartig vom Hals nach außen und unten (Poisson-Ansätze, etwa dreifache Deckung, Drehung/Biegung als weiches
#   Feld plus Zufall), dazu ~120 feine Einzelhaare am Umriss. Punktfarben: Ansatz dunkel, Spitze hell, je Büschel ±12 %.
#   Sich schneidende Büschel kommen in verschiedene Teile (rumpf_fell, rumpf_fell_2, …). Vorn offen (Kiefer frei),
#   nichts auf dem Hals, am Schildrand flach und am Rand entlang. Koordinaten wie Sculta: Meter, Z oben, Blick −Y.
import json, math, os, struct, sys
import numpy as np

HIER = os.path.dirname(os.path.abspath(__file__))
KOERPER = os.environ.get('ORK_KOERPER', os.path.join(HIER, 'koerper.glb'))
WAFFE = os.environ.get('ORK_WAFFE', os.path.join(HIER, 'waffe1.glb'))
KLEIDUNG = os.environ.get('ORK_KLEIDUNG', os.path.join(HIER, 'kleidung1.glb'))     # Brustriemen (liegt unter dem Fell)
RIEMEN_ABSTAND = 0.0025                                                             # Fell bleibt so weit vom echten Riemen weg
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
        ziel = int(faces * faktor)
        for _ in range(3):                       # Mindestbudget je Schale und Ersatzstufen können überschießen: nachregeln
            Vr, Tr = _dezimieren_einzeln(name, V, T, ziel)
            if len(Tr) <= faces * faktor * 1.005: break
            ziel = int(ziel * faces * faktor / len(Tr) * 0.97)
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
SCHILD_ABSTAND = 0.0045   # Mindestabstand zum Schild (rechts mehr, dort hebt sich das Schulterblatt)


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


HALS_RHO = [0.0886, 0.1165, 0.1162, 0.1135, 0.1182, 0.1238, 0.1162, 0.0888, 0.084] + [0.07] * 19 + \
           [0.0842, 0.0879, 0.1027, 0.1144, 0.1142, 0.1114, 0.1137, 0.1024, 0.0886]       # phi -180 .. 180 in 10°-Schritten


def kragen_polar(X, Y, Z):
    dy = Y - hals_achse_y(Z)
    return np.sqrt(X * X + dy * dy), np.degrees(np.arctan2(X, -dy))


class Kragen:
    def __init__(s):
        s.haut = HautFlaeche(['hals', 'rumpf', 'oberarm_l', 'oberarm_r'], dichte=0.0015)
        # Halsradius um die Halsachse (z ~1,53) als feste Tabelle: der Körperteil hals deckt vorn/seitlich nicht ab,
        # die Werte sind die bisher genutzten (vorn/seitlich 7 cm, hinten Nackenwulst)
        s.phi_tab = np.arange(-180, 181, 10.0); s.rho_tab = np.array(HALS_RHO)
        print('  Halsradius (z 1,53) vorn/seitlich/hinten: %.3f / %.3f / %.3f' % (s.rho_neck(0), s.rho_neck(90), s.rho_neck(180)))
        try:
            s.schild = HautFlaeche(['rumpf_schild'], dichte=0.002, pfad=WAFFE)
        except SystemExit:
            s.schild = None; print('  (kein Schild gefunden)')
        try:
            s.riemen = HautFlaeche(['rumpf_brustriemen', 'rumpf_brustriemen_ende', 'rumpf_brustriemen_schnalle'], dichte=0.0012, pfad=KLEIDUNG)
            print('  Brustriemen aus %s: %d Punkte' % (os.path.basename(KLEIDUNG), len(s.riemen.P)))
        except (SystemExit, FileNotFoundError, OSError):
            s.riemen = None; print('  (kein Brustriemen gefunden, nur Kontrollpunkte)')

    def riemen_d(s, P, bis=0.03):
        """vorzeichenbehafteter Abstand zum echten Brustriemen (innen < 0); ohne Riemen-GLB: Abstand zur Kontrolllinie minus halbe Breite."""
        P = np.asarray(P, float)
        if s.riemen is None: return riemen_abstand(P) - 0.013
        return s.riemen.naechst(P, bis=bis)[0]

    def rho_neck(s, phi):
        return np.interp(phi, s.phi_tab, s.rho_tab)

    def region_teile(s, P):
        """Ränder der Kragenfläche einzeln (m, > 0 = innen): aussen (unten, Schulterseite) und innen (Hals, Nacken, vorn offen)."""
        X, Y, Z = P[..., 0], P[..., 1], P[..., 2]
        rho, phi = kragen_polar(X, Y, Z); ap = np.abs(phi)
        m_unten = Z - np.interp(ap, [0, 50, 90, 130, 180], [1.428, 1.412, 1.398, 1.415, 1.432])
        m_seite = 0.188 - np.abs(X)
        m_vorn = np.abs(X) - np.interp(ap, [0, 30, 50, 66], [0.104, 0.096, 0.058, -0.02])       # Kiefer/Hauer beim Senken des Kopfs
        m_hals = rho - (s.rho_neck(phi) + np.interp(ap, [0, 110, 140, 165], [0.022, 0.022, 0.016, -0.03]))   # hinten begrenzt der Nacken (m_nacken)
        m_hals = np.maximum(m_hals, 1.48 - Z)                  # nur in Halshöhe: hinten läuft der Kragen unter dem Nacken geschlossen durch
        m_nacken = nacken_oben(ap) - 0.008 - Z
        return np.minimum(m_unten, m_seite), m_vorn, np.minimum(m_hals, m_nacken)

    def region(s, P, rau=0.0045):
        """Grad innerhalb der Kragenfläche (m), P (m,3)."""
        a, v, h = s.region_teile(P)
        return np.minimum(np.minimum(a, v), h) + rau * rauschen3(P, 7, 0.018)

    def ruecken(s, P):
        X, Y, Z = P[..., 0], P[..., 1], P[..., 2]
        return (Y > hals_achse_y(Z) + 0.02) & (Z < 1.515)

    def schnitt_g(s, X, Y, Z, D, saeule=None):
        """Gemeinsamer Schnitt für alle Kragenfelder (> 0 = weg). saeule: wo zwischen Haut und Schild weniger als
        Abstand + saeule Platz ist, fällt die ganze Schicht weg (keine dünnen Reste am Schildrand)."""
        P = np.stack([X, Y, Z], -1)
        rho, phi = kragen_polar(X, Y, Z)
        g = -(D + 0.0025)                                                    # nicht tief in die Haut
        g = np.maximum(g, np.where(Z > 1.455, s.rho_neck(phi) + 0.004 + np.interp(np.abs(phi), [140, 165], [0, -0.02]) - rho, -1))  # Hals frei
        g = np.maximum(g, Z - nacken_oben(np.abs(phi)))
        g = np.maximum(g, np.where(s.ruecken(P) & (Z > 1.10), D - RUECKEN_MAX, -1))
        g = np.maximum(g, np.where(X < 0, -X - 0.190, X - 0.205))          # rechts liegt das Schulterstück darüber
        # rechte Schulter: das Schulterstück sitzt starr am Oberarm und schwenkt beim Senken des Arms ~1 cm nach innen
        g = np.maximum(g, D - np.interp(X, [-0.20, -0.14, -0.118, -0.10], [0.010, 0.011, 0.024, 0.06]))
        # vorn an der rechten Schulter schwenkt die Vorderkante des Schulterstücks beim Brüllen auf den Kragen: dort flach
        wv = smoothstep(-0.07, -0.10, Y)
        g = np.maximum(g, D - (np.interp(X, [-0.20, -0.14, -0.118, -0.10], [0.010, 0.011, 0.024, 0.06]) * (1 - wv)
                               + np.interp(X, [-0.175, -0.15, -0.125], [0.0045, 0.0045, 0.03]) * wv))
        g = np.maximum(g, np.minimum(-0.152 - X, -0.095 - Y))               # darunter liegt es ohnehin verdeckt: dort kein Fell
        ap = np.abs(phi); nahh = rho - s.rho_neck(phi)
        g = np.maximum(g, np.where(ap < 120, D - np.interp(nahh, [0.0, 0.03, 0.055], [0.005, 0.005, 0.05]), -1))   # am Hals flach (Wange, Kiefer)
        g = np.maximum(g, np.where(ap < 45, D - 0.008, -1))                                                       # vorn flach
        g = np.maximum(g, np.where(riemen_abstand(P) < RIEMEN_HALB, np.minimum(RIEMEN_FREI - D, RIEMEN_HALB - riemen_abstand(P) + 0.002), -1))
        if s.riemen is not None:
            g = np.maximum(g, RIEMEN_ABSTAND - s.riemen_d(P.reshape(-1, 3)).reshape(X.shape))
        if s.schild is not None:
            m = (Y > 0.0) & (Z < 1.53)
            if m.any():
                ds = np.full(X.shape, 1.0)
                ds[m] = s.schild.naechst(P[m], bis=0.03)[0]
                # rechts hebt sich das Schulterblatt beim Ausholen (angriff_2) Richtung Schild
                g = np.maximum(g, SCHILD_ABSTAND + 0.007 * smoothstep(-0.05, -0.11, X) - ds)
                if saeule is not None:
                    g = np.maximum(g, SCHILD_ABSTAND + 0.007 * smoothstep(-0.05, -0.11, X) + saeule - (ds + np.maximum(D, 0)))
        return g


def frei_schieben(teile, K=None, frei=0.0018):
    """Nach dem Reduzieren: Kragenpunkte, die dem echten Brustriemen oder dem Schild näher als frei kommen, entlang deren Normale
    nach außen schieben (QEM verschiebt Punkte an dünnen Stellen um einige mm)."""
    K = K or Kragen(); aus = []
    for n, V, T, m in teile:
        from scipy.spatial import cKDTree
        import scipy.sparse as sp, scipy.sparse.csgraph as cg
        # kleine Einzelbüschel, die Riemen oder Schild berühren, ganz weglassen
        nv = len(V); A = sp.coo_matrix((np.ones(len(T) * 3), (np.r_[T[:, 0], T[:, 1], T[:, 2]], np.r_[T[:, 1], T[:, 2], T[:, 0]])), shape=(nv, nv))
        _, lab = cg.connected_components(A, directed=False); cnt = np.bincount(lab)
        weg = set()
        for fl, f in ((K.riemen, frei), (K.schild, 0.004)):
            if fl is None: continue
            d = fl.naechst(V, bis=0.02)[0]
            if fl is K.schild: f = 0.004 + 0.006 * smoothstep(-0.05, -0.11, V[:, 0])
            weg |= {int(c) for c in np.unique(lab[d < f]) if cnt[c] < 150}
        if weg:
            T = T[~np.isin(lab[T[:, 0]], list(weg))]
            used = np.unique(T); mp = -np.ones(nv, int); mp[used] = np.arange(len(used)); V, T = V[used], mp[T]
            print('  %s: %d kleine Büschel am Riemen/Schild entfernt' % (n, len(weg)))
        V = V.copy(); bewegt = 0; r = 0.006
        for fl, f in ((K.riemen, frei), (K.schild, 0.004)):
            if fl is None: continue
            for _ in range(4):
                d, nn, _q = fl.naechst(V, bis=0.02)
                fa = (0.004 + 0.006 * smoothstep(-0.05, -0.11, V[:, 0])) if fl is K.schild else np.full(len(V), f)
                k = np.nonzero(d < fa)[0]
                if not len(k): break
                # weiches Verschiebungsfeld: Nachbarn im Radius r gehen abgeschwächt mit (keine Falten)
                dv = np.zeros_like(V); w = np.zeros(len(V))
                baum = cKDTree(V)
                for i in k:
                    vec = nn[i] * (fa[i] - d[i] + 0.0004)
                    nb = baum.query_ball_point(V[i], r)
                    dist = np.linalg.norm(V[nb] - V[i], axis=1); g = (1 - dist / r) ** 2
                    upd = g > w[nb]; idx = np.array(nb)[upd]
                    dv[idx] = vec * g[upd][:, None]; w[idx] = g[upd]
                V += dv; bewegt += len(k)
        if bewegt: print('  %s: %d Punkte von Riemen/Schild weggeschoben' % (n, bewegt))
        aus.append((n, V, T, m))
    return aus


UNTERFELL_VERSION = 'v8'


def unterfell(K):
    """dunkles, dünnes Unterfell unter den Büscheln (Abstandsfeld). Der Rand liegt 10–15 mm hinter den Büschelspitzen
    (außen), am Hals und vorn knapp hinter der ersten Büschelreihe; Ergebnis in __pycache__/unterfell.npz gemerkt."""
    haut = K.haut; h = 0.0012
    FD = Feld(*KRAGEN_BOX, h)
    D = np.zeros(FD.F.shape, np.float32)
    for z0 in range(0, FD.n[2], 16):
        i0 = np.array([0, 0, z0]); i1 = np.array([FD.n[0], FD.n[1], min(FD.n[2], z0 + 16)])
        X, Y, Z = FD.koord(i0, i1)
        P = np.stack([X, Y, Z], -1).reshape(-1, 3)
        D[:, :, z0:i1[2]] = haut.naechst(P, bis=0.025)[0].reshape(X.shape)
    for z0 in range(0, FD.n[2], 16):
        i0 = np.array([0, 0, z0]); i1 = np.array([FD.n[0], FD.n[1], min(FD.n[2], z0 + 16)])
        X, Y, Z = FD.koord(i0, i1); P = np.stack([X, Y, Z], -1)
        d = D[:, :, z0:i1[2]]
        rho, phi = kragen_polar(X, Y, Z)
        rid = 0.5 + 0.5 * np.cos(np.radians(phi) / np.radians(3.2) * 2 * np.pi + 2.4 * rauschen3(P, 11, 0.022))
        m_a, m_v, m_i = K.region_teile(P)
        m = np.minimum(np.minimum(m_a - UNTERFELL_ZURUECK, m_v - 0.0065), m_i - 0.006) + 0.003 * rauschen3(P, 14, 0.012)
        dicke = 0.0027 * (0.86 + 0.14 * rid) * (0.92 + 0.16 * rauschen3(P, 12, 0.012))
        t = np.where(m > 0, np.maximum(dicke * smoothstep(0.0, 0.006, m), 0.0024), -0.004)   # stumpfer Rand (keine Schneide)
        sd = smax(d - t, -(d + 0.002), 0.001)
        FD.smin(i0, i1, sd.astype(np.float32), 0.001)
        sl = tuple(slice(i0[q], i1[q]) for q in range(3))
        FD.F[sl] = smax(FD.F[sl], K.schnitt_g(X, Y, Z, D[sl], saeule=0.003).astype(np.float32), 0.0008).astype(np.float32)
    FD.blur = 0.9
    VD, TD = masse(FD, 'fell_d', UNTERFELL_BUDGET, min_dreiecke=300)
    np.savez(os.path.join(TMP, 'unterfell.npz'), V=VD, T=TD, kenn=kenn_koerper() + UNTERFELL_VERSION)
    return VD, TD


UNTERFELL_ZURUECK = 0.012       # Unterfell-Rand hinter dem alten Kragenrand (die Büschel stehen darüber hinaus)
UNTERFELL_BUDGET = 2400
KRAGEN_BUDGET = 26000
BUESCHEL_FARBE = (0.28, 0.21, 0.13)            # Materialfarbe der Büschel = hellste Spitze; Punktfarben dunkeln ab
UNTERFELL_FARBE = (0.170, 0.118, 0.074)
BUESCHEL_ABSTAND = float(os.environ.get('BUESCHEL_ABSTAND', 0.0045))   # Ansatzabstand (Poisson), ergibt etwa dreifache Deckung
HAAR_ANZAHL = 130                               # feine Einzelhaare am Umriss
MAX_TEILE = 16


def straehne_netz(P, NR, W, TH):
    """Geschlossene Strähne/Büschel: dreikantiger Querschnitt (Breite quer, Mittelgrat oben), letzte Station = Spitze."""
    n = len(P)
    T = np.gradient(P, axis=0); T /= np.linalg.norm(T, axis=1, keepdims=True) + 1e-12
    nr = NR.mean(0) if len(NR) > 2 else NR[0]
    N = np.zeros_like(P); N[0] = NR[min(1, n - 1)] * 0.5 + nr * 0.5
    for i in range(n):
        v = (N[i - 1] if i else N[0]) * 0.8 + NR[i] * 0.2 if i else N[0]
        v = v - (v @ T[i]) * T[i]; N[i] = v / (np.linalg.norm(v) + 1e-12)
    S = np.cross(T, N)
    V = []
    for i in range(n - 1):
        c = P[i]; V += [c + S[i] * W[i] / 2 - N[i] * TH[i] / 3, c - S[i] * W[i] / 2 - N[i] * TH[i] / 3, c + N[i] * TH[i] * 2 / 3]
    V.append(P[-1]); V = np.array(V); tip = len(V) - 1
    F = [(0, 2, 1)]
    for i in range(n - 2):
        a, b = 3 * i, 3 * (i + 1)
        for j in range(3):
            j1 = (j + 1) % 3
            F += [(a + j, a + j1, b + j1), (a + j, b + j1, b + j)]
    a = 3 * (n - 2)
    for j in range(3): F.append((a + j, a + (j + 1) % 3, tip))
    return V, np.array(F)


def drehe(v, n, a):
    """v um die Achse n (Einheitsvektor) um a (rad) drehen."""
    c, s_ = np.cos(a), np.sin(a)
    return v * c + np.cross(n, v) * s_ + n * (n @ v) * (1 - c)


def fluss(p, n):
    """Wuchsrichtung des Fells (Tangente): vom Hals nach außen und unten, weich verrauscht."""
    rad = norm(np.array([p[0], p[1] - hals_achse_y(p[2]), 0.0]))
    w = np.array([rauschen3(p[None], 41 + k, 0.05)[0] for k in range(3)])
    v = rad + np.array([0.0, 0.0, -0.9]) + 0.35 * w
    v = v - n * (v @ n)
    return norm(v)


def bahn(haut, q0, Lmax, dreh, kruemm, ds=0.0015, seit=0.0, vz=1.0):
    """Fußpunkte entlang der Haut in Wuchsrichtung (gedreht, gebogen). Rückgabe Punkte, Normalen, Bogenlänge.
    seit: Anteil seitlicher Richtung (am Schildrand läuft das Fell am Rand entlang statt darauf zu), vz: Seite."""
    h, n, q = haut.naechst(q0); p = q0 - h * n
    pts = [p]; nrm = [n]; d = None; s = 0.0
    while s < Lmax - 1e-9:
        f = fluss(p, n)
        if seit > 0:
            sv = np.array([vz, 0.0, -0.15]); sv = norm(sv - n * (sv @ n)); f = norm(f * (1 - seit) + sv * seit)
        f = drehe(f, n, dreh + kruemm * s / Lmax)
        d = f if d is None else d * 0.6 + f * 0.4
        d = norm(d - n * (d @ n))
        r = p + d * ds
        h, n2, q = haut.naechst(r); r = r - h * n2
        pts.append(r); nrm.append(n2); p, n = r, n2; s += ds
    pts = np.array(pts); bog = np.r_[0, np.cumsum(np.linalg.norm(np.diff(pts, axis=0), axis=1))]
    return pts, np.array(nrm), bog


def entlang(bog, A, s):
    return np.array([np.interp(s, bog, A[:, c]) for c in range(A.shape[1])]).T


def kragen_bueschel(K, budget, seed=91, nur=None, unterfell_netz=None):
    """Deckhaar aus vielen dreikantigen, spitz zulaufenden Büscheln, dachziegelartig vom Hals nach außen und unten.
    Rückgabe: Liste (V, F, Farben je Punkt (RGB-Faktor), Info) und Liste der Spitzen-Daten für die Einzelhaare."""
    haut = K.haut; rr = np.random.default_rng(seed)
    S = haut.P
    m_a, m_v, m_i = K.region_teile(S)
    ok = (m_a > 0.016) & (m_v > 0.004) & (m_i > 0.0015)
    ok &= (riemen_abstand(S) > RIEMEN_HALB + 0.002) & (K.riemen_d(S) > 0.0045)
    ok &= S[:, 0] > -0.145                                                   # unter dem Schulterstück verdeckt
    if K.schild is not None:                                                 # kein Platz zwischen Haut und Schild
        hinten = (S[:, 1] > 0.0) & (S[:, 2] < 1.53)
        ds = np.full(len(S), 1.0); ds[hinten] = K.schild.naechst(S[hinten], bis=0.04)[0]
        ok &= ds > SCHILD_ABSTAND + 0.007 * smoothstep(-0.05, -0.11, S[:, 0]) + 0.002
    if nur is not None: ok &= nur(S)
    kand = np.nonzero(ok)[0]; rr.shuffle(kand)
    from scipy.spatial import cKDTree
    # Ansatzabstand nach Büschellänge: kurze Büschel (am Hals) dichter, damit die Deckung überall etwa gleich ist
    rho_k, phi_k = kragen_polar(S[kand, 0], S[kand, 1], S[kand, 2])
    L_k = np.interp(rho_k - K.rho_neck(phi_k), [0, 0.015, 0.04, 0.07], [0.016, 0.021, 0.033, 0.040])
    r_k = np.sqrt(L_k / 0.033) * np.interp(m_i[kand], [0.0015, 0.010], [0.75, 1.0])   # erste Reihen am Hals dichter
    abst = BUESCHEL_ABSTAND
    for runde in range(3):
        gewaehlt = []; radius = []; baum = None; neu = []; neu_r = []
        for j, rk in zip(kand, r_k * abst):
            p = S[j]
            if neu and np.any(np.linalg.norm(np.array(neu) - p, axis=1) < np.minimum(rk, np.array(neu_r))): continue
            if baum is not None:
                idx = baum.query_ball_point(p, rk)
                if idx: continue
            gewaehlt.append(p); radius.append(rk); neu.append(p); neu_r.append(rk)
            if len(neu) >= 200: baum = cKDTree(np.array(gewaehlt)); neu = []; neu_r = []
        geschaetzt = len(gewaehlt) * 12.6
        if geschaetzt <= budget * 1.02 or runde == 2: break
        abst *= np.sqrt(geschaetzt / budget) * 1.01
        print('  (Ansatzabstand für das Budget auf %.2f mm erhöht)' % (abst * 1000))
    print('  %d Büschelansätze (Abstand %.1f mm bei 33 mm Länge)' % (len(gewaehlt), abst * 1000))

    # Oberseite des Unterfells (Höhe über der Haut): die Büschel liegen darauf und tauchen nicht hinein
    uf_baum = None
    if unterfell_netz is not None:
        Vu, Tu = unterfell_netz
        A, B, Cc = Vu[Tu[:, 0]], Vu[Tu[:, 1]], Vu[Tu[:, 2]]
        Lmax = np.maximum(np.maximum(np.linalg.norm(B - A, axis=1), np.linalg.norm(Cc - B, axis=1)), np.linalg.norm(A - Cc, axis=1))
        nsub = np.clip(np.ceil(Lmax / 0.0012).astype(int), 1, 16); Pu = []
        for m in np.unique(nsub):
            idx = np.nonzero(nsub == m)[0]
            for u in range(m + 1):
                for v in range(m + 1 - u):
                    w = 1 - u / m - v / m; Pu.append(A[idx] * w + B[idx] * (u / m) + Cc[idx] * (v / m))
        Pu = np.vstack(Pu); uf_h, uf_n, _q = haut.naechst(Pu, bis=0.02)
        uf_baum = cKDTree(Pu - uf_h[:, None] * uf_n)                        # über die Fußpunkte auf der Haut suchen
    def uf_hoehe(F):
        if uf_baum is None: return np.zeros(len(F))
        out = np.zeros(len(F))
        for k, nb in enumerate(uf_baum.query_ball_point(F, 0.0018)):
            if nb: out[k] = max(0.0, float(uf_h[nb].max()))
        return out

    def pruefe(V, tip_grenze):
        d = haut.naechst(V)[0]
        g = K.schnitt_g(V[:, 0], V[:, 1], V[:, 2], d)
        if not (g[:3] < 0).all() or not (g[3:] + 0.0004 < 0).all(): return False
        unten = np.r_[[3 * i + k for i in range(1, (len(V) - 1) // 3) for k in (0, 1)], len(V) - 1]
        if (d[unten] < 0.0002).any(): return False
        a, v, i = K.region_teile(V[3:])
        if (v < -0.001).any() or (i < -0.001).any(): return False
        return a[-1] > tip_grenze

    def ton(p):
        """weicher Farbton über den Kragen: neutral, rötlich, gräulich (2–3 Brauntöne)."""
        wB = smoothstep(-0.2, 0.6, float(rauschen3(p[None], 46, 0.05)[0]))
        wC = 0.7 * smoothstep(-0.1, 0.7, float(rauschen3(p[None], 47, 0.04)[0]))
        c = np.array([1.0, 1.0, 1.0]) * (1 - wB) + np.array([1.0, 0.84, 0.68]) * 0.95 * wB
        return c * (1 - wC) + np.array([0.80, 0.79, 0.78]) * 0.85 * wC

    aus = []; spitzen = []; dreiecke = 0; verworfen = 0
    for i, p in enumerate(gewaehlt):
        rho, phi = kragen_polar(p[0], p[1], p[2]); ap = abs(phi)
        nahh = rho - float(K.rho_neck(phi)); rue = bool(K.ruecken(p[None])[0])
        L = float(np.interp(nahh, [0, 0.015, 0.04, 0.07], [0.016, 0.021, 0.033, 0.040])) * rr.uniform(0.8, 1.25)
        tan_a = float(np.interp(nahh, [0, 0.03, 0.06], [0.11, 0.15, 0.21])) * (0.9 + 0.1 * float(rauschen3(p[None], 45, 0.06)[0])) * rr.uniform(0.95, 1.05)
        if rue: L *= 0.9; tan_a *= 0.6
        if ap < 45: tan_a *= 0.75
        W0 = rr.uniform(0.0032, 0.0050) * (0.85 + 0.15 * min(1.0, L / 0.035))
        # Drehung und Biegung: weiches Feld (benachbarte Büschel laufen ähnlich, wie bei echtem Pelz) plus eigener Anteil
        dreh = np.radians(10 * float(rauschen3(p[None], 48, 0.03)[0]) + rr.uniform(-6, 6))
        kruemm = np.radians(14 * float(rauschen3(p[None], 49, 0.035)[0]) + rr.uniform(-10, 10))
        _ra, _rv, _ri = K.region_teile(p[None])                              # am Hals und vorn: Ansatz dicht an der Haut
        h0 = float(np.interp(min(float(_ri[0]), float(_rv[0]) - 0.0025), [0.0015, 0.009], [-0.0009, 0.0016]))
        roll = np.radians(rr.uniform(-12, 12)); lift = rr.uniform(0.01, 0.05)
        grenze = -0.004 - 0.004 * (0.5 + 0.5 * float(rauschen3(p[None], 44, 0.02)[0]))   # Umriss 4–8 mm vor dem alten Rand
        # am Schildrand (Rücken): flach anliegend und am Rand entlang, damit das Fell über dem Schild geschlossen bleibt
        ds_r = float(K.schild.naechst(p[None], bis=0.04)[0][0]) if (K.schild is not None and p[1] > 0 and p[2] < 1.53) else 1.0
        flach = float(smoothstep(0.022, 0.012, ds_r)) if rue else 0.0
        if flach > 0:
            tan_a *= 1 - 0.85 * flach; h0 = h0 * (1 - flach) + 0.0008 * flach; L *= 1 - 0.3 * flach
        vz = float(np.sign(p[0])) if abs(p[0]) > 0.012 else float(rr.choice([-1.0, 1.0]))
        pts, nrm, bog = bahn(haut, p, L, dreh, kruemm, seit=0.85 * flach, vz=vz)
        zufall = rr.uniform(0.92, 1.0); fertig = None
        for sl, sa in ((1, 1), (1, 0.65), (0.85, 0.65), (0.72, 0.5), (0.6, 0.4), (0.5, 0.35), (0.42, 0.3)):
            Lk = min(L * sl * (zufall if sl < 1 else 1.0), bog[-1])
            if Lk < 0.010: break
            t = np.array([0, 0.36, 0.7, 1.0]) if Lk >= 0.030 else np.array([0, 0.5, 1.0])
            sk = t * Lk
            foot = entlang(bog, pts, sk); nn = entlang(bog, nrm, sk); nn /= np.linalg.norm(nn, axis=1, keepdims=True)
            W = W0 * np.minimum(1.0, 0.35 + 2.2 * t) * (1 - t) ** 0.5; TH = np.maximum(W * (0.32 - 0.07 * flach), 0.0003)   # schmaler Ansatz, spitz
            hh = h0 + tan_a * sa * sk + lift * Lk * t ** 3
            hh[1:] = np.maximum(hh[1:], TH[1:] / 3 + 0.0004)                  # Ansatz darf in der Haut stecken, der Rest nicht
            hh[1:] = np.maximum(hh[1:], uf_hoehe(foot[1:]) + TH[1:] / 3 + 0.0003)   # über dem Unterfell
            C = foot + nn * hh[:, None]
            Tg = np.gradient(C, axis=0); Tg /= np.linalg.norm(Tg, axis=1, keepdims=True)
            NR = np.array([drehe(nn[k], Tg[k], roll) for k in range(len(t))])
            V, F = straehne_netz(C, NR, W, TH)
            if pruefe(V, grenze): fertig = (V, F, t, C, Tg, W, Lk, hh); break
        if fertig is None: verworfen += 1; continue
        V, F, t, C, Tg, W, Lk, hh = fertig
        basis = 0.88 * rr.uniform(0.88, 1.12) * ton(p)            # je Büschel ±12 % Helligkeit
        f = 0.30 + 0.70 * t ** 1.3
        col = np.r_[np.repeat(f[:-1], 3), f[-1:]][:, None] * basis[None, :]
        aus.append((V, F, np.clip(col, 0, 1), 'b'))
        spitzen.append((p, C, Tg, hh, Lk, basis, float(K.region_teile(C[-1:])[0][0]), float(_ri[0])))
        dreiecke += len(F)
        if dreiecke > budget: print('  Budget erreicht nach %d Ansätzen' % (i + 1)); break
    print('  %d Büschel, %d Dreiecke (%d verworfen)' % (len(aus), dreiecke, verworfen))
    return aus, spitzen


def feine_haare(K, spitzen, anzahl, seed=93):
    """Einzelhaare am Umriss: kommen unter einem Randbüschel hervor und stehen 6–16 mm über, Farbe wie die Umgebung."""
    haut = K.haut; rr = np.random.default_rng(seed)
    rand = [s for s in spitzen if s[6] < 0.006]                            # Außenrand
    rr.shuffle(rand); gew = []; aus = []
    for (p, C, Tg, hh, Lk, basis, m, mi) in rand:
        if len(aus) >= anzahl: break
        if gew and np.min(np.linalg.norm(np.array(gew) - C[-1], axis=1)) < 0.005: continue
        n0 = haut.naechst(C[-1])[1]
        start = C[len(C) // 2] - n0 * 0.0004
        d0 = drehe(norm(C[-1] - C[len(C) // 2]), n0, np.radians(rr.uniform(-25, 25)))
        L = np.linalg.norm(C[-1] - start) + rr.uniform(0.006, 0.016)
        k = 5; t = np.linspace(0, 1, k)
        P = []; NR = []
        for tt in t:
            q = start + d0 * L * tt
            h, n, _ = haut.naechst(q); q = q - h * n
            hoehe = hh[len(hh) // 2] - 0.0004 + (rr.uniform(0.0005, 0.0025) + 0.0) * tt ** 2 + max(0.0, h) * 0.0
            P.append(q + n * max(hoehe, 0.0012)); NR.append(n)
        P = np.array(P); NR = np.array(NR)
        W = 0.00055 * (1 - 0.6 * t); TH = 0.00040 * (1 - 0.6 * t)
        V, F = straehne_netz(P, NR, W, TH)
        d = haut.naechst(V)[0]
        if (K.schnitt_g(V[:, 0], V[:, 1], V[:, 2], d) + 0.0004 >= 0).any() or (d < 0.0002).any(): continue
        a, v, i = K.region_teile(V)
        if (v < 0).any() or (i < 0).any() or a[-1] < -0.012: continue
        f = 0.55 + 0.38 * t
        col = np.r_[np.repeat(f[:-1], 3), f[-1:]][:, None] * basis[None, :]
        aus.append((V, F, np.clip(col, 0, 1), 'h')); gew.append(C[-1])
    print('  %d feine Einzelhaare am Umriss' % len(aus))
    return aus


def schalen_konflikte(netze, eps=0.02, block=4000):
    """Paare von Schalen, deren Dreiecke sich schneiden oder fast berühren (exakter Kanten-Dreieck-Test, mit Toleranz)."""
    from scipy.spatial import cKDTree
    lo = np.array([V.min(0) for V, F, c, k in netze]) - 0.0002; hi = np.array([V.max(0) for V, F, c, k in netze]) + 0.0002
    mid = (lo + hi) / 2; r = np.linalg.norm(hi - lo, axis=1) / 2
    pr = cKDTree(mid).query_pairs(2 * r.max(), output_type='ndarray')
    if not len(pr): return []
    i, j = pr[:, 0], pr[:, 1]
    k = np.all((lo[i] <= hi[j]) & (lo[j] <= hi[i]), axis=1); i, j = i[k], j[k]
    TR = [V[F] for V, F, c, k in netze]
    def seg_tri(P0, P1, A, B, C):
        d = P1 - P0; e1 = B - A; e2 = C - A
        h = np.cross(d, e2); det = (e1 * h).sum(-1)
        par = np.abs(det) < 1e-20; f = 1.0 / np.where(par, 1.0, det)
        s = P0 - A; u = f * (s * h).sum(-1)
        q = np.cross(s, e1); v = f * (d * q).sum(-1); t = f * (e2 * q).sum(-1)
        return ~par & (u >= -eps) & (v >= -eps) & (u + v <= 1 + eps) & (t >= -eps) & (t <= 1 + eps)
    konf = []
    for b0 in range(0, len(i), block):
        ii, jj = i[b0:b0 + block], j[b0:b0 + block]
        A = []; B = []; wer = []
        for x, (a, b) in enumerate(zip(ii, jj)):
            ta, tb = TR[a], TR[b]
            A.append(np.repeat(ta, len(tb), axis=0)); B.append(np.tile(tb, (len(ta), 1, 1))); wer.append(np.full(len(ta) * len(tb), x))
        A = np.concatenate(A); B = np.concatenate(B); wer = np.concatenate(wer)
        k = np.all((A.min(1) <= B.max(1) + 1e-4) & (B.min(1) <= A.max(1) + 1e-4), axis=1)
        A, B, wer = A[k], B[k], wer[k]
        hit = np.zeros(len(A), bool)
        for e in range(3):
            hit |= seg_tri(A[:, e], A[:, (e + 1) % 3], B[:, 0], B[:, 1], B[:, 2])
            hit |= seg_tri(B[:, e], B[:, (e + 1) % 3], A[:, 0], A[:, 1], A[:, 2])
        for x in np.unique(wer[hit]): konf.append((int(ii[x]), int(jj[x])))
    return konf


def schalen_teile(netze, max_teile=MAX_TEILE):
    """Schalen, die sich schneiden, kommen in verschiedene Teile (Sculta lässt in einem Teil keine überlappenden Schalen zu)."""
    konf = schalen_konflikte(netze)
    nachbarn = [set() for _ in netze]
    for a, b in konf: nachbarn[a].add(b); nachbarn[b].add(a)
    farbe = -np.ones(len(netze), int)
    for i in sorted(range(len(netze)), key=lambda i: -len(nachbarn[i])):
        belegt = {farbe[j] for j in nachbarn[i]}
        c = 0
        while c in belegt: c += 1
        farbe[i] = c
    weg = farbe >= max_teile
    print('  %d Überschneidungen, Schalen auf %d Teile verteilt (%d ohne Platz weggelassen)' % (len(konf), min(farbe.max() + 1, max_teile), weg.sum()))
    return farbe


def kragen():
    print('Fellkragen …')
    K = Kragen()
    cache = os.path.join(TMP, 'unterfell.npz')
    if os.environ.get('UNTERFELL_NEU') != '1' and os.path.exists(cache) and str(np.load(cache)['kenn']) == kenn_koerper() + UNTERFELL_VERSION:
        z = np.load(cache); VD, TD = z['V'], z['T']; print('  Unterfell aus dem Zwischenspeicher')
    else:
        VD, TD = unterfell(K)
    teile = frei_schieben([('rumpf_fell_dunkel', VD, TD, material('fell_unterfell', UNTERFELL_FARBE, 0.88))], K)
    n0, VD, TD, m0 = teile[0]
    probe = os.environ.get('KRAGEN_PROBE')
    nur = (lambda S: S[:, 0] > 0.05) if probe == 'links' else None
    bue, spitzen = kragen_bueschel(K, KRAGEN_BUDGET - len(TD) - HAAR_ANZAHL * 16 - 200, nur=nur, unterfell_netz=(VD, TD))
    haare = feine_haare(K, spitzen, HAAR_ANZAHL if probe is None else HAAR_ANZAHL // 3)
    netze = bue + haare
    farbe = schalen_teile(netze)
    mat = material('fell_haar', BUESCHEL_FARBE, 0.8)
    aus = [(n0, VD, TD, m0)]; PUNKTFARBEN.clear()
    hv = K.haut.naechst(VD, bis=0.02)[0]                                    # Kämme heller, Rillen dunkler
    PUNKTFARBEN[n0] = np.clip(((0.55 + 0.45 * np.clip(hv / 0.004, 0, 1)) * (0.9 + 0.1 * rauschen3(VD, 31, 0.03)))[:, None] * np.ones(3), 0, 1)
    for c in range(min(farbe.max() + 1, MAX_TEILE)):
        Vs, Ts, Cs, off = [], [], [], 0
        for i in np.nonzero(farbe == c)[0]:
            V, T, col, _k = netze[i]
            Vs.append(V); Ts.append(T + off); Cs.append(col); off += len(V)
        name = 'rumpf_fell' if c == 0 else 'rumpf_fell_%d' % (c + 1)
        aus.append((name, np.vstack(Vs), np.vstack(Ts), mat))
        PUNKTFARBEN[name] = np.vstack(Cs)
    np.savez(os.path.join(TMP, 'punktfarben_kragen.npz'), **PUNKTFARBEN)
    print('  Kragen gesamt: %d Dreiecke' % sum(len(t[2]) for t in aus))
    return aus


PUNKTFARBEN = {}


def punktfarben_setzen(glb, farben, teile):
    """COLOR_0 (linear, FLOAT VEC3) in die GLB schreiben: je Teil über den nächsten Eingabepunkt (Sculta-Koordinaten)."""
    import json, struct
    from scipy.spatial import cKDTree
    b = open(glb, 'rb').read()
    ln = struct.unpack_from('<I', b, 12)[0]; js = json.loads(b[20:20 + ln])
    off = 20 + ln; ln2 = struct.unpack_from('<I', b, off)[0]; binb = bytearray(b[off + 8: off + 8 + ln2])
    eingabe = {n: V for n, V, T, m in teile}
    for node in js['nodes']:
        n = node.get('name')
        if 'mesh' not in node or n not in farben: continue
        tr = np.array(node.get('translation', [0, 0, 0]))
        baum = cKDTree(np.c_[eingabe[n][:, 0], eingabe[n][:, 2], -eingabe[n][:, 1]])   # Sculta -> GLB
        for prim in js['meshes'][node['mesh']]['primitives']:
            acc = js['accessors'][prim['attributes']['POSITION']]; bv = js['bufferViews'][acc['bufferView']]
            st = bv.get('byteOffset', 0) + acc.get('byteOffset', 0)
            P = np.frombuffer(bytes(binb[st: st + acc['count'] * 12]), np.float32).reshape(-1, 3).astype(float) + tr
            d, j = baum.query(P)
            if d.max() > 1e-4: print('  Warnung: Punktfarben %s, Abstand bis %.2g' % (n, d.max()))
            C = np.asarray(farben[n], np.float32)[j]
            while len(binb) % 4: binb.append(0)
            js['bufferViews'].append({'buffer': 0, 'byteOffset': len(binb), 'byteLength': C.nbytes})
            binb += C.tobytes()
            js['accessors'].append({'bufferView': len(js['bufferViews']) - 1, 'componentType': 5126, 'count': len(C), 'type': 'VEC3',
                                    'min': C.min(0).tolist(), 'max': C.max(0).tolist()})
            prim['attributes']['COLOR_0'] = len(js['accessors']) - 1
    while len(binb) % 4: binb.append(0)
    js['buffers'][0]['byteLength'] = len(binb)
    jb = json.dumps(js, separators=(',', ':')).encode()
    while len(jb) % 4: jb += b' '
    aus = struct.pack('<III', 0x46546C67, 2, 12 + 8 + len(jb) + 8 + len(binb)) + struct.pack('<II', len(jb), 0x4E4F534A) + jb \
          + struct.pack('<II', len(binb), 0x004E4942) + bytes(binb)
    tmp = glb + '.tmp'; open(tmp, 'wb').write(aus); os.replace(tmp, glb)


# ================================================================== Farben (werden beim Schreiben gesetzt, ohne Neuberechnung)
FARBEN = {
    'kopf_haar': material('haar_schwarz', (0.022, 0.020, 0.019), 0.5),
    'kopf_haar_hell': material('haar_schwarzgrau', (0.060, 0.055, 0.050), 0.5),
    'kopf_haar_schnur': material('schnur_hanf', (0.19, 0.145, 0.09), 0.92),
    'kopf_haar_stoppeln': material('haar_stoppeln', (0.03, 0.028, 0.026), 0.6),
    'kopf_brauen': material('borsten', (0.035, 0.031, 0.028), 0.6),
    'kiefer_borsten': material('borsten', (0.035, 0.031, 0.028), 0.6),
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
    if wahl[0] == 'neu_reduzieren':              # z. B. neu_reduzieren kragen rumpf_fell fell 5000 (aus __pycache__/<roh>_roh.obj)
        _, gruppe, teil, roh, f = wahl
        V, T = obj_lesen(os.path.join(TMP, roh + '_roh.obj')); V, T = dezimieren(roh, V, T, int(f))
        zwischen_speichern(gruppe, [(n, V, T, m) if n == teil else (n, V0, T0, m) for n, V0, T0, m in zwischen_laden(gruppe)])
        wahl = []
    elif wahl[0] == 'schreiben':
        wahl = []
    elif wahl[0] == 'frei_schieben':             # Kragen nachträglich von Riemen/Schild lösen (ohne Neubau)
        zwischen_speichern('kragen', frei_schieben(zwischen_laden('kragen'))); wahl = []
    for w in wahl:
        teile = globals()[w]()
        zwischen_speichern(w, teile)
    alle = zwischen_laden('haar') + zwischen_laden('borsten') + zwischen_laden('kragen')
    alle = [(n, V, T, FARBEN.get(n, m)) for n, V, T, m in alle]
    schreiben('haare1', ['Grenzwacht – Ork-Späher: Kopfhaar (spärlich, schwarz, kurzer Zopf mit Schnur, Stoppeln),',
                         'Borsten an Brauen und Kinn, Fellkragen (rumpf_fell*: Unterfell, Deckhaarbüschel, Einzelhaare). Agent HAAR. Erzeugt mit haare_gen.py.',
                         'Punktfarben (COLOR_0, dunkler Ansatz -> helle Spitze) setzt haare_gen.py nach dem Export in die GLB.',
                         'Körper: ' + os.path.basename(KOERPER) + ' (' + kenn_koerper() + ')'], alle)
    pf = os.path.join(TMP, 'punktfarben_kragen.npz')
    if os.path.exists(pf):
        z = np.load(pf); punktfarben_setzen(os.path.join(HIER, 'haare1.glb'), {k: z[k] for k in z.files}, alle)
        print('Punktfarben gesetzt:', ', '.join(z.files))
