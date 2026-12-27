# Stufe zusammenstellen und verdeckte Flächen finden (Ruhe- und Extremposen, siehe posen.mjs).
import json, os, re, subprocess, tempfile
import numpy as np
from scipy.sparse import coo_matrix
from scipy.sparse.csgraph import dijkstra
from netz import *

HIER = os.path.dirname(os.path.abspath(__file__)); MENSCH = os.path.dirname(HIER); QUELLE = os.environ.get('QUELLE', MENSCH)
NODE = os.environ.get('NODE', 'node')
# andere Figuren als die Menschen: Name der Ausgabedateien und Eingaben ({} = Stufe)
NAME = os.environ.get('NAME', 'mensch'); DATEIEN = os.environ.get('DATEIEN', 'koerper.glb haare{}.glb kleidung{}.glb waffe{}.glb').split()
# gleiche Regel wie verdeckt() in animation/skelett.js: diese Haut wird im Spiel nie gezeichnet
DECKT = {'becken': r'^becken_(wams|gambeson|kette_vorn)$', 'rumpf': r'^rumpf_(wams|gambeson|aketon)$', 'oberarm': r'_aermel$', 'unterarm': r'_aermel$',
         'oberschenkel': r'_hose$', 'unterschenkel': r'_(hose|stiefel)$', 'fuss': r'_(schuh|stiefel)$', 'hand': r'_handschuh$'}


def verdeckt(name, alle):
    m = re.match(r'^([a-z]+)(?:_(l|r))?(_griff)?(_naegel)?$', name)
    if not m or m[1] not in DECKT: return False
    vor = m[1] + ('_' + m[2] if m[2] else '') + (m[3] or '')
    return any(n.startswith(vor + '_') and re.search(DECKT[m[1]], n) and not (m[1] == 'hand' and not m[3] and '_griff' in n) for n in alle)


class Stufe:
    """alle Teile einer Stufe als ein Dreieckshaufen: V[pose][punkt], N, F, ft (Teil je Dreieck), fm (Material je Dreieck)"""
    def __init__(self, nr, ordner=QUELLE):
        dateien = [d.replace('{}', str(nr)) for d in DATEIEN]
        tmp = tempfile.mkdtemp()
        prims = [];
        for d in dateien:
            for p in glb_lesen(os.path.join(ordner, d)): p['datei'] = d; prims.append(p)
        posen = []
        try:
            subprocess.run([NODE, os.path.join(HIER, 'posen.mjs'), tmp + '/p.bin', tmp + '/p.json', *dateien], check=True, capture_output=True, text=True)
            j = json.load(open(tmp + '/p.json')); B = np.fromfile(tmp + '/p.bin', np.float32); K = len(j['posen'])
            nach = {(l['datei'], l['name'], l['prim']): l for l in j['liste']}
            for p in prims:
                l = nach[(p['datei'], p['teil'], p['prim'])]; assert l['n'] == len(p['V'])
                p['P'] = B[l['ab']:l['ab'] + K * l['n'] * 3].reshape(K, l['n'], 3).astype(float)
            posen = j['posen']
        except (subprocess.CalledProcessError, FileNotFoundError, KeyError, AssertionError) as e:
            print('WARNUNG: Posen nicht verfügbar, es wird nur mit der Ruhepose gerechnet:', getattr(e, 'stderr', e))
            for p in prims: p['P'] = np.zeros((0, len(p['V']), 3))
        namen = list(dict.fromkeys(p['teil'] for p in prims))
        weg = [n for n in namen if verdeckt(n, namen)]
        # Waffenhand: links der Bogen (Menschen), rechts das Schwert (Ork); die offene Fassung dieser Hand wird nur ohne Waffe gezeichnet
        h = 'hand_r' if 'hand_r_griff' in namen else 'hand_l'; self.offen = rf'^{h}(_naegel|_handschuh)?$'; self.griff = rf'^{h}_griff'
        self.alle = {p['teil']: p for p in reversed(prims)}
        prims = [p for p in prims if p['teil'] not in weg]
        self.nr = nr; self.posen = posen; self.weg = weg
        self.teile = list(dict.fromkeys(p['teil'] for p in prims)); self.mats = list(dict.fromkeys(p['mat'] for p in prims))
        ti = {t: i for i, t in enumerate(self.teile)}; mi = {m: i for i, m in enumerate(self.mats)}
        o = np.cumsum([0] + [len(p['V']) for p in prims])
        self.V = np.concatenate([p['V'] for p in prims]); self.N = np.concatenate([p['N'] for p in prims])
        self.P = np.concatenate([p['P'] for p in prims], 1)
        self.F = np.concatenate([p['F'] + k for p, k in zip(prims, o)])
        self.ft = np.concatenate([np.full(len(p['F']), ti[p['teil']]) for p in prims]); self.fm = np.concatenate([np.full(len(p['F']), mi[p['mat']]) for p in prims])
        self.gesamt = sum(len(p['F']) for p in prims)
        # Punktfarben (COLOR_0): fc = Materialien, die sie benutzen; C je Punkt, 1 = reine Materialfarbe
        self.fc = {mi[p['mat']] for p in prims if 'C' in p}; self.C = np.concatenate([p.get('C', np.ones((len(p['V']), 3))) for p in prims]) if self.fc else None; self._farbe = {}

    def gesicht(self):
        import regeln
        if NAME in regeln.GESICHT_ORT or 'kopf_augen' not in self.teile: return regeln.GESICHT_ORT.get(NAME, regeln.GESICHT_ORT['mensch'])
        a = self.V[self.F[self.ft == self.teile.index('kopf_augen')]].reshape(-1, 3); return (a[:, 1].min() + a[:, 1].max()) / 2 - 0.035, a[:, 2].max() - 0.074

    def farbe(self, X, m):
        """Punktfarbe des Materials m an den Orten X (nächster Punkt der hohen Fassung, deckungsgleiche Punkte gemittelt → keine Naht); None: einfarbig"""
        if m not in self.fc: return None
        if m not in self._farbe:
            i = np.unique(self.F[self.fm == m]); w, e = verschweissen(self.V[i]); c = np.zeros((len(e), 3)); np.add.at(c, w, self.C[i]); self._farbe[m] = cKDTree(self.V[i][e]), c / np.bincount(w)[:, None]
        t, c = self._farbe[m]; return c[t.query(X)[1]]

    def nummern(self, muster):
        return [i for i, t in enumerate(self.teile) if re.search(muster, t)]

    def maske(self, muster):
        return np.isin(self.ft, self.nummern(muster))


def sichtbarkeit(S, n_richt=100, ohne=None):
    """Zahl der freien Blickrichtungen je Dreieck (alle Posen zusammen; von oben und waagerecht getrennt gezählt).
    ohne: Dreiecke, die nichts verdecken (Kleinteile, deren Geometrie entfällt)"""
    R = kugelrichtungen(n_richt); frei = np.zeros(len(S.F), int); oben = np.zeros(len(S.F), int)
    ohne = np.zeros(len(S.F), bool) if ohne is None else ohne; offen = S.maske(S.offen); griff = S.maske(S.griff); waffe = S.maske(r'^(bogen|pfeil|schwert)'); pfeil = S.maske(r'^pfeil')
    beid = np.array([re_doppelt(m[0].lower()) for m in S.mats])[S.fm]
    lagen = [S.V, *S.P]
    for nl, V in enumerate(lagen):            # jede Pose bekommt ihren eigenen Satz Richtungen
        # Fassung 1: mit Waffe und Griffhand · Fassung 2: offene Hand, ohne Bogen (nur für die offene Hand selbst gerechnet)
        for umfeld, ziel in ((~offen & ~pfeil, ~offen & ~pfeil), (~griff & ~waffe, offen), (pfeil, pfeil)):
            if not ziel.any(): continue
            iu = np.where(umfeld & ~ohne)[0]; st = Strahlen(V, S.F[iu]); iz = np.where(ziel)[0]; T = V[S.F[iz]]
            m = T.mean(1); n = einheit(np.cross(T[:, 1] - T[:, 0], T[:, 2] - T[:, 0]))
            for r in R[nl::len(lagen)]:
                c = n @ r
                for vz, zul in ((1, np.ones(len(iz), bool)), (-1, beid[iz])):
                    a = np.where((c * vz > 0.08) & zul)[0]
                    if not len(a): continue
                    f = st.frei(m[a] + n[a] * (4e-4 * vz), np.broadcast_to(r, (len(a), 3)))
                    frei[iz[a]] += f
                    if r[1] > -0.35: oben[iz[a]] += f
    if 'maul' in S.posen:
        # offener Mund: durch die kleine Öffnung trifft kaum eine der Richtungen oben. Darum hier dicht von vorn; was nur so zu sehen ist, zählt wenig
        V = S.P[S.posen.index('maul')]; iz = np.where(S.maske('^(kopf|kiefer)') & (frei < 2))[0]; st = Strahlen(V, S.F[~ohne & ~offen]); T = V[S.F[iz]]; n = einheit(np.cross(T[:, 1] - T[:, 0], T[:, 2] - T[:, 0])); z = np.zeros(len(iz), int)
        for r in kugelrichtungen(6 * n_richt):
            if r[2] > 0.5: a = np.where(n @ r > 0.05)[0]; z[a] += st.frei(T.mean(1)[a] + n[a] * 4e-4, np.broadcast_to(r, (len(a), 3)))
        k = z >= 2; frei[iz[k]] = oben[iz[k]] = np.clip(z[k], 2, 12)
    return frei, oben


def ausdehnen(V, F, sichtbar, rand):
    """sichtbare Dreiecke um rand (Meter, über die Fläche gemessen) erweitern, nicht über scharfe Kanten"""
    w, erste = verschweissen(V); f = w[F]; m = V[F].mean(1); n = einheit(fnormalen(V, F))
    u, fk, z = kanten(f); o = np.argsort(fk.reshape(-1), kind='stable'); k = fk.reshape(-1)[o]; d = np.repeat(np.arange(len(F)), 3)[o]
    p = np.where(k[1:] == k[:-1])[0]; a, b = d[p], d[p + 1]
    gut = (n[a] * n[b]).sum(1) > 0.35; a, b = a[gut], b[gut]
    g = coo_matrix((np.linalg.norm(m[a] - m[b], axis=1) + 1e-9, (a, b)), shape=(len(F), len(F))).tocsr()
    if not sichtbar.any(): return sichtbar
    e = dijkstra(g, directed=False, indices=np.where(sichtbar)[0], min_only=True, limit=rand)
    return sichtbar | np.isfinite(e)
