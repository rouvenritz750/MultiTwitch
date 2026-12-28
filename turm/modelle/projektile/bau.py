#!/usr/bin/env python3
"""Grenzwacht – Geschosse (Pfeile und Bolzen) mit Sculta bauen.

Aufruf (Arbeitsordner egal):   python3 turm/modelle/projektile/bau.py [art …]
Ohne Angabe werden alle Arten gebaut. Das Skript setzt je Art zwei Sculta-Skripte zusammen
  <art>.sculta      Spielfassung (höchstens 400 Dreiecke)
  <art>_nah.sculta  Nahfassung für Großaufnahmen und steckende Pfeile (höchstens 4000 Dreiecke),
exportiert die GLBs, prüft sie (Dreiecke, offene Kanten, Lage, Teile) und schreibt projektile.json.
Sculta-Programm über die Umgebungsvariable SCULTA einstellbar.

Lage: Nocke im Ursprung, Spitze entlang Sculta −Y (GLB +Z), echte Meter. Gebaut wird im eigenen Rahmen entlang +Z
(Nocke bei z = 0) und am Schluss mit rot(90, 0, 0) gelegt – genau wie der Pfeil am Bogen in ../mensch/waffeN.sculta.
"""
import json, math, os, re, struct, subprocess, sys
import numpy as np
sys.dont_write_bytecode = True

HIER = os.path.dirname(os.path.abspath(__file__))
MENSCH = os.path.join(HIER, '..', 'mensch')
SCULTA = os.environ.get('SCULTA', '/home/user/sculta/sculta-main/target/release/sculta')
VORSCHAU = os.environ.get('VORSCHAU')          # Ordner für Sculta-Vorschaubilder (freiwillig)
sys.path.insert(0, MENSCH)
import waffe_schrift as ws                     # eigene Rankenschrift (nur lesen)

GRENZE = {'spiel': 400, 'nah': 4000}

# ------------------------------------------------------------------------------------------------ Materialien
def m(name, farbe, rau=0.6, metall=0.0, leuchten=None, beidseitig=False):
    s = 'mat(m, "%s", color=(%s)' % (name, ', '.join('%g' % f for f in farbe))
    if metall: s += ', metallic=%g' % metall
    s += ', roughness=%g' % rau
    if leuchten: s += ', emissive=(%s)' % ', '.join('%g' % f for f in leuchten)
    if beidseitig: s += ', double_sided=true'
    return s + ')'

# Farben der Menschen-Pfeile = Farben am Bogen (waffe1..3.sculta)
MAT = {
    'mensch1': dict(
        esche=m('esche', (0.80, 0.68, 0.50), 0.55), faser=m('esche_faser', (0.62, 0.49, 0.33), 0.65),
        leim=m('leim_gruenspan', (0.42, 0.47, 0.33), 0.5), horn=m('horn', (0.80, 0.71, 0.55), 0.28),
        faden=m('faden', (0.30, 0.24, 0.17), 0.85), kiel=m('federkiel', (0.86, 0.83, 0.74), 0.4),
        feder_a=m('feder_grau', (0.46, 0.45, 0.42), 0.85, beidseitig=True),
        feder_a2=m('feder_grau_streif', (0.39, 0.38, 0.355), 0.85, beidseitig=True),
        feder_b=m('feder_grau_dunkel', (0.30, 0.29, 0.27), 0.85, beidseitig=True),
        feder_h=m('feder_hahn', (0.78, 0.76, 0.71), 0.8, beidseitig=True),
        feder_h2=m('feder_hahn_streif', (0.68, 0.66, 0.61), 0.8, beidseitig=True),
        eisen=m('eisen_geschmiedet', (0.36, 0.36, 0.37), 0.42, 0.85)),
    'mensch2': dict(
        esche=m('esche', (0.78, 0.65, 0.47), 0.55), faser=m('esche_faser', (0.62, 0.48, 0.32), 0.65),
        leim=m('leim_gruenspan', (0.36, 0.42, 0.28), 0.5), horn=m('horn', (0.80, 0.71, 0.55), 0.28),
        faden=m('faden', (0.12, 0.20, 0.09), 0.85), kiel=m('federkiel', (0.86, 0.83, 0.74), 0.4),
        feder_a=m('feder_gruen', (0.10, 0.165, 0.075), 0.92, beidseitig=True),
        feder_a2=m('feder_gruen_streif', (0.125, 0.20, 0.09), 0.92, beidseitig=True),
        feder_b=m('feder_gruen_dunkel', (0.06, 0.095, 0.045), 0.92, beidseitig=True),
        feder_h=m('feder_gruen_hell', (0.20, 0.25, 0.14), 0.92, beidseitig=True),
        feder_h2=m('feder_gruen_hell_streif', (0.24, 0.29, 0.165), 0.92, beidseitig=True),
        eisen=m('stahl', (0.55, 0.56, 0.58), 0.35, 0.9)),
    'mensch3': dict(
        esche=m('esche', (0.80, 0.68, 0.50), 0.5), faser=m('esche_faser', (0.63, 0.50, 0.34), 0.6),
        anschuh=m('nussbaum_dunkel', (0.13, 0.055, 0.028), 0.38),
        leim=m('leim', (0.72, 0.64, 0.48), 0.5), horn=m('horn', (0.86, 0.80, 0.68), 0.28),
        faden=m('seidenfaden_rot', (0.45, 0.03, 0.03), 0.6), gold=m('goldfaden', (1.0, 0.76, 0.33), 0.25, 1.0),
        messing=m('messing', (0.85, 0.64, 0.30), 0.3, 1.0),
        schrift=m('inschrift_gold', (1.0, 0.78, 0.36), 0.22, 1.0, (0.62, 0.42, 0.12)),
        gravur=m('gravur_dunkel', (0.09, 0.045, 0.015), 0.7),
        kiel=m('federkiel', (0.90, 0.88, 0.80), 0.4),
        feder_a=m('feder_weiss', (0.88, 0.87, 0.83), 0.85, beidseitig=True),
        feder_a2=m('feder_weiss_streif', (0.80, 0.79, 0.75), 0.85, beidseitig=True),
        feder_b=m('feder_weiss_schatten', (0.74, 0.73, 0.69), 0.85, beidseitig=True),
        feder_h=m('feder_weiss_hahn', (0.95, 0.94, 0.91), 0.85, beidseitig=True),
        feder_h2=m('feder_weiss_hahn_streif', (0.88, 0.87, 0.84), 0.85, beidseitig=True),
        eisen=m('stahl_poliert', (0.70, 0.71, 0.73), 0.22, 0.95)),
    'feuer': dict(
        kohle=m('holz_verkohlt', (0.045, 0.034, 0.028), 0.9),
        pech=m('stoff_pech', (0.050, 0.036, 0.026), 0.42), pech2=m('stoff_pech_rand', (0.12, 0.080, 0.050), 0.7),
        schnur=m('schnur_verrusst', (0.17, 0.12, 0.075), 0.85),
        glut=m('glut', (0.60, 0.16, 0.03), 0.8, 0.0, (1.0, 0.34, 0.045)), glut2=m('glut_dunkel', (0.40, 0.085, 0.018), 0.85, 0.0, (0.88, 0.21, 0.022)),
        feder_h=m('feder_rost', (0.42, 0.12, 0.045), 0.85, beidseitig=True),
        feder_h2=m('feder_rost_streif', (0.35, 0.095, 0.036), 0.85, beidseitig=True)),
    'bruch': dict(bruch=m('bruchholz', (0.90, 0.78, 0.58), 0.7), bruch2=m('bruchholz_dunkel', (0.66, 0.50, 0.32), 0.75)),
    'zwerg1': dict(
        holz=m('eiche_dunkel', (0.235, 0.135, 0.070), 0.55), brand=m('brandzeichen', (0.030, 0.014, 0.008), 0.9), eisen=m('eisen_dunkel', (0.20, 0.20, 0.21), 0.45, 0.85),
        stahl=m('stahl_kantig', (0.50, 0.51, 0.54), 0.32, 0.92),
        leder=m('leder_feder', (0.33, 0.165, 0.075), 0.68, beidseitig=True),
        leder2=m('leder_kante', (0.17, 0.080, 0.038), 0.6, beidseitig=True),
        zwirn=m('zwirn', (0.70, 0.60, 0.42), 0.85), wicklung=m('sehnenbund', (0.52, 0.42, 0.27), 0.8)),
    'zwerg3': dict(
        holz=m('mooreiche', (0.050, 0.034, 0.028), 0.42), eisen=m('bronze', (0.62, 0.36, 0.15), 0.32, 1.0),
        stahl=m('stahl_gehaertet', (0.60, 0.63, 0.68), 0.2, 0.95), huelse=m('stahl_geblaeut', (0.085, 0.10, 0.135), 0.35, 0.8),
        leder=m('leder_nachtblau', (0.040, 0.060, 0.115), 0.55, beidseitig=True),
        leder2=m('leder_goldkante', (0.80, 0.56, 0.22), 0.35, 0.9, beidseitig=True),
        zwirn=m('zwirn_gold', (0.90, 0.66, 0.28), 0.4, 0.9), wicklung=m('bronzedraht', (0.72, 0.44, 0.19), 0.32, 1.0),
        rune=m('rune', (0.06, 0.20, 0.28), 0.4, 0.0, (0.13, 0.62, 1.0))),
    'elb1': dict(
        birke=m('birke_hell', (0.90, 0.83, 0.69), 0.42), silber=m('silber', (0.82, 0.86, 0.88), 0.24, 0.95),
        faden=m('faden_laubgruen', (0.13, 0.26, 0.11), 0.6), kiel=m('federkiel', (0.93, 0.92, 0.86), 0.4),
        feder_a=m('feder_schwan', (0.90, 0.91, 0.87), 0.8, beidseitig=True),
        feder_a2=m('feder_schwan_streif', (0.80, 0.83, 0.77), 0.8, beidseitig=True),
        feder_b=m('feder_laubgruen', (0.22, 0.40, 0.20), 0.85, beidseitig=True),
        feder_h=m('feder_laub_hell', (0.36, 0.56, 0.27), 0.85, beidseitig=True),
        feder_h2=m('feder_laub_hell_streif', (0.30, 0.48, 0.225), 0.85, beidseitig=True),
        licht=m('spitze_licht', (0.70, 0.86, 0.83), 0.22, 0.75, (0.07, 0.17, 0.14)),
        licht2=m('spitze_licht_spiel', (0.72, 0.92, 0.86), 0.3, 0.3, (0.34, 0.64, 0.54)),
        ader=m('blattader_licht', (0.65, 1.0, 0.88), 0.4, 0.0, (0.35, 0.90, 0.68))),
}

def matkopf(*gruppen):
    d = {}
    for g in gruppen: d.update(MAT[g])
    return '# ---------------- Materialien\n' + ''.join('def %s(m) = %s\n' % kv for kv in d.items())

# ------------------------------------------------------------------------------------------------ gemeinsame Makros
KOPF = '''# ---------------- gemeinsame Makros (Rahmen: Pfeil entlang +Z, Nocke bei z = 0)
def zufall(i) = abs(sin(i * 12.9898 + 4.1) * 437.58) % 1
def lage(m) = m | rot(90, 0, 0) | repair(weld_tol=0.000002) | pivot((0, 0, 0))
# Kantenwinkel fürs ganze Teil (die Vereinigung übernimmt sonst den Winkel des ersten Stücks)
def lagek(m, winkel) = m | rot(90, 0, 0) | repair(weld_tol=0.000002) | smooth(winkel) | pivot((0, 0, 0))
'''

def feder_makros(z0, z1, hoehe, huelle, drall, schraeg=0.06, r0=0.00405, r1=0.0042, sitz=0.00125, woelb=0.0026, zs=0.020, zl=0.182):
    """Federn: Fläche fp(u, v): u = Fußpunkt entlang des Kiels (0 = Nockenseite), v = Höhe 0…1. Die Federäste laufen von
    außen schräg zur Nocke hin (schraeg), die ganze Fahne ist um den Schaft gedreht (drall) und leicht gewölbt."""
    return f'''# ---------------- Federn: Makros
_Z0 = {z0}
_ZL = {z1 - z0:.4f}
_TW = {drall}
def huelle(t) = {huelle}
def rsch(t) = {r0} + {r1 - r0:.5f} * (_Z0 + t * _ZL - {zs}) / {zl}
def ft(u, v) = u - {schraeg} * v * (0.65 + 0.35 * v) * min(1, u / 0.10)
def fpk(t, v, w, ph) = ((rsch(t) + {sitz} + v * ({hoehe} * huelle(t) + 0.0004)) * cos(ph + _TW * t) - ({woelb} * v * v * sin(pi * min(1, max(0, t))) + w) * sin(ph + _TW * t), (rsch(t) + {sitz} + v * ({hoehe} * huelle(t) + 0.0004)) * sin(ph + _TW * t) + ({woelb} * v * v * sin(pi * min(1, max(0, t))) + w) * cos(ph + _TW * t), _Z0 + t * _ZL)
def fp(u, v, w, ph) = fpk(ft(u, v), v, w, ph)
'''

FEDER_NAH = '''# Nahfassung: jede Feder besteht aus schmalen Bündeln von Federästen, die schräg nach hinten laufen, schindelartig
# verkippt sind (gibt die gerippte Oberfläche) und außen feine, unregelmäßige Spalte lassen; innen dunkler, außen heller,
# dazu der Kiel. Alle Stücke sind geschlossen und berühren sich nicht.
def spalt(i, v) = 0.008 + v * (0.008 + 0.030 * zufall(i) + (0.15 if zufall(i + 0.5) > 0.86 else 0))
def bp(i, n, v, s, ph, e) = fp(0.003 + 0.985 * ((i + spalt(i + s, v)) if e < 1 else (i + 1 - spalt(i + s + 40, v))) / n, v * (1 - 0.05 * zufall(3 * i + s)) if v > 0.9 else v, (0.00022 if e < 1 else -0.00022) * (0.35 + v), ph)
def buendel(i, n, ph, s, va, vb) = sheet([[bp(i, n, v, s, ph, 0), bp(i, n, v, s, ph, 1)] for v in [va, vb]], t=_FD)
def kielr(ph) = tube([((rsch(t) + 0.00062) * cos(ph + _TW * t), (rsch(t) + 0.00062) * sin(ph + _TW * t), _Z0 + t * _ZL) for t in [-0.018, 0.2, 0.5, 0.8, 1.018]], r=0.0006, segs=5) | kiel() | smooth(80)
'''

def federn_nah(n, hahn=True, weg=((), (), ()), name='federn'):
    z = []
    for k in range(3):
        a, b = ('feder_h', 'feder_h2') if hahn and k == 0 else ('feder_a', 'feder_a2')
        ph = 'pi / 2 + %d * pi / 3' % (2 * k); s = 7 * k + 1
        da = [i for i in range(n) if i not in weg[k]]; hell = [i for i in da if math.sin(i * 2.4 + 1.7 * k) < 0.35]; streif = [i for i in da if i not in hell]
        z.append(f'_f{k} = [kielr({ph})] + [buendel(i, {n}, {ph}, {s}, 0, 0.446) | feder_b() | smooth(40) for i in {da}] + '
                 f'[buendel(i, {n}, {ph}, {s}, 0.468, 1) | {a}() | smooth(40) for i in {hell}] + '
                 f'[buendel(i, {n}, {ph}, {s}, 0.468, 1) | {b}() | smooth(40) for i in {streif}]\n')
    return ''.join(z) + ('federn = lage(_f0 + _f1 + _f2)\n' if name == 'federn' else '')

def federn_spiel(us, hahn=True, teil=(1, 1, 1), name='federn'):
    """Leichte Fassung: je Feder zwei geschlossene Flächen (innen dunkel, außen hell)."""
    s = '# Spielfassung: je Feder zwei dünne geschlossene Flächen (innen dunkel, außen hell), als loft entlang des Schafts\n' \
        'def fxy(p) = (p[0], p[1])\n' \
        'def fahne(ph, va, vb, us) = loft([(_Z0 + t * _ZL, [fxy(fpk(t, va, -_FD / 2, ph)), fxy(fpk(t, vb, -_FD / 2, ph)), fxy(fpk(t, vb, _FD / 2, ph)), fxy(fpk(t, va, _FD / 2, ph))]) for t in us])\n'
    teile = []
    for k in range(3):
        a = 'feder_h' if hahn and k == 0 else 'feder_a'
        ph = 'pi / 2 + %d * pi / 3' % (2 * k)
        u = '[%s]' % ', '.join('%g' % (x * teil[k]) for x in us)
        teile += [f'fahne({ph}, 0, 0.445, {u}) | feder_b() | smooth(60)', f'fahne({ph}, 0.465, 1, {u}) | {a}() | smooth(60)']
    return s + '_federn = [' + ',\n  '.join(teile) + ']\n' + ('federn = lage(_federn)\n' if name == 'federn' else '')

# ------------------------------------------------------------------------------------------------ Menschen-Pfeile
HUELLE_M = 'min(1, max(0, t) / 0.05 + 0.35) * max(0, 1 - t)**0.5'
def _MF(nah):     # Spielfassung mit 20 % höheren Federn: aus der Spielkamera ist der Pfeil nur 25–50 Pixel lang
    return dict(z0=0.026, z1=0.196, hoehe=0.0130 if nah else 0.0156, huelle=HUELLE_M, drall=0.30)

NOCKE_NAH = '''# Selbstnocke mit Kerbe und Horneinlage
_SN = [(0, 0.0), (0.0035, 0.0), (0.0041, 0.0006), (0.0046, 0.0028), (0.0048, 0.0065), (0.0043, 0.0150), (0.00405, 0.0199), (0, 0.0199)]
_schlitz = [box(0.0033, 0.02, 0.0085, at=(0, 0, 0.0)), cyl(0.00165, 0.02, segs=10, axis=y) | move(0, 0, 0.0042)]
_nocke = revolve(_SN, segs=16) | cut(_schlitz) | esche() | smooth(40)
_horn = box(0.012, 0.0022, 0.0175, at=(0, 0, 0.0088)) | intersect(revolve(_SN, segs=16) | scale(1.012, 1.012, 1)) | cut(_schlitz | scale(1.03, 1.1, 1.0)) | horn() | smooth(30)
'''
# r des Schafts wie am Bogen: 4,05 → 4,2 → 4,7 → 5,0 mm
def schaft_r(z): return float(np.interp(z, [0.02, 0.202, 0.45, 0.68, 0.7118], [0.00405, 0.0042, 0.0047, 0.0050, 0.0050]))

FUGE = 0.00002
def saeule(r, *stuecke, segs=16):
    """Schaft als Säule aus aneinandergesetzten Drehteilen (Fuge 0,04 mm): (stoff, z0, z1) = glatter Abschnitt,
    (stoff, z0, z1, n, dick) = Fadenwicklung mit n Lagen. Nichts durchdringt sich, die Netze bleiben exakt."""
    zeilen = []
    for st in stuecke:
        mat, a, b = st[0], st[1] + FUGE, st[2] - FUGE
        if len(st) == 3:
            zw = [z for z in (0.45, 0.68) if a + 0.03 < z < b - 0.03]
            p = [(0, a)] + [(r(z), z) for z in [a] + zw + [b]] + [(0, b)]; w = 40
        else:
            n, dick = st[3:]; d = (b - a) / n; p = [(0, a)]
            for i in range(n):
                p += [(r(a) + 0.55 * dick, a + d * i), (r(a) + dick, a + d * (i + 0.5))]
            p += [(r(b) + 0.55 * dick, b), (0, b)]; w = 80
        zeilen.append('revolve([%s], segs=%d) | %s() | smooth(%d)' % (', '.join('(%.5f, %.5f)' % q for q in p), segs if len(st) == 3 else min(segs, 10), mat, w))
    return '_saeule = [\n  ' + ',\n  '.join(zeilen) + ']\n'

def fasern(a, b, n=5, name='_fasern'):
    """dunkle Holzfasern: flache, spitz auslaufende Spindeln hauchdünn über der Schaftfläche."""
    teile = []
    for i in range(n):
        ph = 2 * math.pi * (i + 0.37 * math.sin(3.1 * i)) / n + 0.5
        l = (b - a) * (0.30 + 0.25 * ((i * 0.618) % 1)); z0 = a + 0.01 + (b - a - l - 0.02) * ((i * 0.41 + 0.13) % 1)
        pts = []
        for k in range(5):
            z = z0 + l * k / 4; w = ph + 0.05 * math.sin(2.3 * k + i); r = schaft_r(z) + 0.00011
            pts.append('(%.5f, %.5f, %.4f)' % (r * math.cos(w), r * math.sin(w), z))
        teile.append('sweep(ellipse2d(%.5f, 0.00006, segs=4), [%s], scales=[0.12, 0.8, 1, 0.65, 0.12], up=(%.4f, %.4f, 0), cap="flat") | faser()' % (0.00030 + 0.0002 * ((i * 0.7) % 1), ', '.join(pts), math.cos(ph), math.sin(ph)))
    return '%s = [%s]\n' % (name, ',\n  '.join(teile))

BODKIN = '''# Bodkin: runde Tülle, vierkantiges, leicht hohl geschliffenes Blatt
def bk(z, h) = (z, [((cos(c * pi / 2) * h - sin(c * pi / 2) * e * h) if e < 1 else (0.46 * h * (cos(c * pi / 2) - sin(c * pi / 2))), (sin(c * pi / 2) * h + cos(c * pi / 2) * e * h) if e < 1 else (0.46 * h * (sin(c * pi / 2) + cos(c * pi / 2)))) for c in range(4) for e in [-0.045, 0.045, 7.0]])
_spitze = loft([bk(0.7443 + 0.052 * k / 12, 0.0064 * (1 - k / 12)**0.78 + 0.00012) for k in [0, 1, 2, 3, 5, 7, 9, 11, 12]]) | eisen() | smooth(25)
'''
TUELLE_NAH = '''_tuelle = revolve([(0, 0.7120), (0.0054, 0.7120), (0.0057, 0.7135), (0.0056, 0.730), (0.0053, 0.738), (0.0050, 0.7440), (0, 0.7440)], segs=16) | eisen() | smooth(70)
_naht = tube([(0.0056, 0, 0.7138), (0.00555, 0, 0.725), (0.0051, 0, 0.738)], r=0.00035, segs=4) | eisen() | smooth(60)
'''
WEIDE = '''# Weidenblatt: flache Klinge mit klarem Mittelgrat (Umriss wie am Bogen)
def bl(z, w, t) = (z, [(w, 0), (0, t), (-w, 0), (0, -t)])
_spitze = loft([bl(0.7443 + 0.058 * (k / 14), 0.0036 + 0.0050 * sin(pi * min(1, (k / 14) / 0.42) / 2) * max(0, 1 - max(0, (k / 14 - 0.42) / 0.58))**1.1 + 0.00010 - 0.0036 * (k / 14)**3, 0.0023 * (1 - (k / 14)**1.4) + 0.00012) for k in STUFEN]) | eisen() | smooth(28)
'''
TUELLE2_NAH = '''_tuelle = revolve([(0, 0.7120), (0.0054, 0.7120), (0.0057, 0.720), (0.0055, 0.730), (0.0047, 0.738), (0.0040, 0.7440), (0, 0.7440)], segs=20) | eisen() | smooth(45)
'''
# Spielfassung: 6-kantiger Schaft (Umkreis so, dass die sichtbare Dicke stimmt)
F6 = 1.07
def dreh(name, pts, mat, segs=6, f=F6, glatt=65):
    return '%s = revolve([%s], segs=%d) | %s() | smooth(%d)\n' % (name, ', '.join('(%.5f, %.5g)' % (r * f, z) for r, z in pts), segs, mat, glatt)
NOCKE_SPIEL = dreh('_nocke', [(0, 0), (0.0040, 0), (0.0048, 0.0065), (0.00405, 0.0199), (0, 0.0199)], 'esche')
# sparsame Fassung ohne Horneinlage (am hellen Eschenholz kaum sichtbar)
NOCKE_SPAR = NOCKE_NAH[:NOCKE_NAH.index('_horn =')].replace('segs=16', 'segs=12').replace('segs=10, axis', 'segs=8, axis')
LEIM_SPIEL = dreh('_leim', [(0, 0.02), (0.00405, 0.02), (0.0042, 0.202), (0, 0.202)], 'leim')
BODKIN_SPIEL = '''def bk(z, h) = (z, [(h, 0), (0, h), (-h, 0), (0, -h)])
_spitze = loft([bk(0.7443, 0.0064), bk(0.770, 0.0042), bk(0.7963, 0.0002)]) | eisen() | flat()
'''
US = (0.0, 0.05, 0.40, 0.78, 1.0)

def pfeil_mensch1(nah):
    s = matkopf('mensch1') + KOPF + feder_makros(**_MF(nah))
    if nah:
        s += NOCKE_NAH + saeule(schaft_r, ('faden', 0.0200, 0.0228, 3, 0.0009), ('leim', 0.0228, 0.1985), ('faden', 0.1985, 0.2020, 4, 0.0009), ('esche', 0.2020, 0.7119)) + fasern(0.21, 0.70)
        s += 'schaft = lagek([_nocke, _horn] + _saeule + _fasern, 50)\n'
        s += BODKIN + TUELLE_NAH + 'spitze = lage([_spitze, _tuelle, _naht])\n'
        s += '_FD = 0.0005\n' + FEDER_NAH + federn_nah(24)
    else:
        s += NOCKE_SPIEL + LEIM_SPIEL + dreh('_schaft', [(0, 0.2022), (0.0042, 0.2022), (0.005, 0.7118), (0, 0.7118)], 'esche')
        s += 'schaft = lage([_nocke, _leim, _schaft])\n'
        s += BODKIN_SPIEL + dreh('_tuelle', [(0, 0.712), (0.0057, 0.712), (0.0050, 0.744), (0, 0.744)], 'eisen') + 'spitze = lagek([_spitze, _tuelle], 62)\n'
        s += '_FD = 0.0008\n' + federn_spiel(US)
    return s

def pfeil_mensch2(nah):
    s = matkopf('mensch2') + KOPF + feder_makros(**_MF(nah))
    if nah:
        s += NOCKE_NAH + saeule(schaft_r, ('faden', 0.0200, 0.0228, 3, 0.0009), ('leim', 0.0228, 0.1985), ('faden', 0.1985, 0.2020, 4, 0.0009), ('esche', 0.2020, 0.7050), ('faden', 0.7050, 0.7119, 5, 0.0008)) + fasern(0.21, 0.69, 3)
        s += 'schaft = lagek([_nocke, _horn] + _saeule + _fasern, 50)\n'
        s += WEIDE.replace('STUFEN', '[0, 1, 2, 3, 4, 5, 6, 7, 8, 9.5, 11, 12.5, 13.5, 14]') + TUELLE2_NAH + 'spitze = lagek([_spitze, _tuelle], 19)\n'
        s += '_FD = 0.0005\n' + FEDER_NAH + federn_nah(24)
    else:
        s += NOCKE_SPIEL + LEIM_SPIEL + dreh('_schaft', [(0, 0.2022), (0.0042, 0.2022), (0.005, 0.7118), (0, 0.7118)], 'esche')
        s += 'schaft = lage([_nocke, _leim, _schaft])\n'
        s += '''def bl(z, w, t) = (z, [(w, 0), (0, t), (-w, 0), (0, -t)])
_spitze = loft([bl(0.7443, 0.0037, 0.0022), bl(0.766, 0.0086, 0.0014), bl(0.784, 0.0056, 0.0008), bl(0.8023, 0.0002, 0.0002)]) | eisen() | flat()
''' + dreh('_tuelle', [(0, 0.712), (0.0057, 0.712), (0.0041, 0.744), (0, 0.744)], 'eisen') + 'spitze = lagek([_spitze, _tuelle], 62)\n'
        s += '_FD = 0.0008\n' + federn_spiel(US)
    return s

class Huelse:
    """Zylindrische Fläche um die Pfeilachse; Zeile läuft entlang z zur Spitze, Zeichen-oben in Umfangsrichtung."""
    def __init__(self, r, z0, phi0): self.r, self.z0, self.phi0 = r, z0, phi0
    def punkt(self, u, v, hoch):
        a = self.phi0 + v / self.r; n = np.array([math.cos(a), math.sin(a), 0.0])
        return n * (self.r + hoch) + np.array([0, 0, self.z0 + u]), n

def zeile(text, r, z0, phi0, h, tief=0.52, flach=0.16):
    """Inschrift in Rankenschrift auf einer Hülse. h = Mittelhöhe in m. Rückgabe: Sculta-Teile, Ende z."""
    st, pk, ende = ws.setze(text, lambda u: h, start=0.0)
    return [dreikant(t) for t in ws.code(Huelse(r, z0, phi0), duenner(st), pk, tief, 4, flach)], z0 + ende

def dreikant(t):
    """Strichquerschnitt als flaches Dreieck (Grat oben) statt Ellipse: spart ein Viertel der Dreiecke."""
    return re.sub(r'ellipse2d\(([\d.]+), ([\d.]+), segs=4\)', lambda m: '[(%s, 0), (0, %.5f), (-%s, 0)]' % (m.group(1), 1.2 * float(m.group(2)), m.group(1)), t)

def duenner(striche, schritt=0.0007):
    """Stützpunkte der Striche ausdünnen (Nahfassung kommt mit weniger aus als die Waffe)."""
    out = []
    for P, w in striche:
        n = max(4, int(np.linalg.norm(np.diff(P, axis=0), axis=1).sum() / schritt))
        if n < len(P):
            i = np.unique(np.round(np.linspace(0, len(P) - 1, n)).astype(int)); P, w = P[i], w[i]
        out.append((P, w))
    return out

def bodkin_inschrift():
    """„wacht“ auf der Schlifffläche: unverändert aus waffe3.sculta übernommen (sonst wechselt die Schrift beim Abschuss)."""
    t = open(os.path.join(MENSCH, 'waffe3.sculta')).read()
    t = re.search(r'^_ins_p = \[\n.*?^\]\n', t, re.S | re.M).group(0)
    return dreikant(t)

def pfeil_mensch3(nah):
    # Der Schaft bleibt wie am Bogen helle Esche; das vordere Stück ist mit dunklem Nussbaum angeschuht.
    s = matkopf('mensch3') + KOPF + feder_makros(**_MF(nah))
    ZA, ZM = 0.618, 0.676       # Beginn Anschuhung, Beginn Messinghülse
    if nah:
        s += NOCKE_SPAR + saeule(schaft_r, ('faden', 0.0200, 0.0228, 3, 0.0009), ('leim', 0.0228, 0.1985), ('faden', 0.1985, 0.2015, 3, 0.0009),
                                ('gold', 0.2015, 0.2027, 1, 0.0010), ('faden', 0.2027, 0.2047, 2, 0.0009), ('esche', 0.2047, ZA - 0.0024),
                                ('faden', ZA - 0.0024, ZA, 2, 0.0007), ('gold', ZA, ZA + 0.0014, 1, 0.0008), ('faden', ZA + 0.0014, ZA + 0.0038, 2, 0.0007),
                                ('anschuh', ZA + 0.0038, ZM - 0.00001)) + fasern(0.215, ZA - 0.01, 2)
        s += '''# Messinghülse mit Wulsträndern, darauf „treu“ in Rankenschrift
_huelse = revolve([(0, 0.6760), (0.0056, 0.6760), (0.0062, 0.6768), (0.0062, 0.6782), (0.00555, 0.6792), (0.00555, 0.7088), (0.0062, 0.7098), (0.0062, 0.7112), (0.0056, 0.7118), (0, 0.7118)], segs=14) | messing() | smooth(50)
'''
        t, ende = zeile('treu', 0.00562, 0.6803, math.pi / 4, 0.0043)
        print('   Hülsenschrift endet bei z = %.4f (Rand 0,7088)' % ende)
        s += '_ins_h = [\n' + ''.join('  ' + x + ',\n' for x in t) + ']\n'
        s += 'schaft = lagek([_nocke, _huelse] + _saeule + _fasern, 50)\n'
        s += BODKIN + TUELLE_NAH + 'spitze = lage([_spitze, _tuelle, _naht])\n'
        s += '# Inschriften in eigenem Teil: „wacht“ auf der Spitze wie am Bogen, „treu“ auf der Hülse\n' + bodkin_inschrift() + 'inschrift = lage([_ins_p | schrift(), _ins_h | gravur()])\n'
        s += '_FD = 0.0005\n' + FEDER_NAH + federn_nah(19)
    else:
        s += NOCKE_SPIEL + LEIM_SPIEL.replace('0.202)', '0.1983)') + dreh('_bund1', [(0, 0.1985), (0.0051, 0.1985), (0.0051, 0.2046), (0, 0.2046)], 'faden')
        s += dreh('_schaft', [(0, 0.2048), (0.0042, 0.2048), (0.0049, ZA - 0.0026), (0, ZA - 0.0026)], 'esche') + dreh('_bund2', [(0, ZA - 0.0024), (0.0058, ZA - 0.0024), (0.0058, ZA + 0.0036), (0, ZA + 0.0036)], 'faden')
        s += dreh('_anschuh', [(0, ZA + 0.0038), (0.0050, ZA + 0.0038), (0.0050, ZM - 0.0002), (0, ZM - 0.0002)], 'anschuh')
        s += dreh('_huelse', [(0, ZM), (0.0059, ZM), (0.0059, 0.7118), (0, 0.7118)], 'messing')
        s += 'schaft = lage([_nocke, _leim, _bund1, _schaft, _bund2, _anschuh, _huelse])\n'
        s += BODKIN_SPIEL + dreh('_tuelle', [(0, 0.712), (0.0057, 0.712), (0.0050, 0.744), (0, 0.744)], 'eisen') + 'spitze = lagek([_spitze, _tuelle], 62)\n'
        s += '_FD = 0.0008\n' + federn_spiel((0.0, 0.05, 0.55, 1.0))
    return s

# ------------------------------------------------------------------------------------------------ Feuerpfeil
def pfeil_feuer(nah):
    s = matkopf('mensch1', 'feuer') + KOPF + feder_makros(**_MF(nah))
    ZW0, ZW1 = 0.612, 0.706
    s += f'''# ---------------- Brandwicklung (z {ZW0} … {ZW1}): bauchiger Umriss
def rw(z) = 0.0056 + 0.0092 * max(0, sin(pi * (z - {ZW0}) / {ZW1 - ZW0:.3f}))**0.75
'''
    if nah:
        s += NOCKE_SPAR + saeule(schaft_r, ('faden', 0.0200, 0.0228, 3, 0.0009), ('leim', 0.0228, 0.1985), ('faden', 0.1985, 0.2020, 3, 0.0009), ('esche', 0.2020, 0.5400), ('kohle', 0.5400, ZW0 - 0.006),
                                ('schnur', ZW0 - 0.006, ZW0 + 0.001, 3, 0.0020), ('kohle', ZW0 + 0.001, ZW1 - 0.001), ('schnur', ZW1 - 0.001, 0.7119, 2, 0.0020)) + fasern(0.21, 0.53, 1)
        s += f'''# Stoffstreifen: flache Bahn, schräg um den Bauch gewickelt, Lagen lassen Spalte zur Glut
def wick(a, dr, w0, richt) = ((rw({ZW0} + {ZW1 - ZW0:.3f} * a) + dr) * cos(w0 + richt * a), (rw({ZW0} + {ZW1 - ZW0:.3f} * a) + dr) * sin(w0 + richt * a), {ZW0} + {ZW1 - ZW0:.3f} * a)
_streifen = sweep(ellipse2d(0.0012, 0.0066, segs=6), [wick(0.06 + 0.88 * k / 42, 0.0004 + 0.0003 * sin(2.1 * k), 0, 2 * pi * 5.75) for k in range(43)], scales=[0.55 + 0.45 * min(1, k / 5, (42 - k) / 5) + 0.05 * sin(1.7 * k) for k in range(43)], up=(0, 0, 1)) | pech() | smooth(60)
# Schnur kreuzweise darüber, Enden laufen in die Bünde
_schnur = [tube([wick(0.004 + 0.992 * k / 14, 0.0004 + 0.0030 * min(1, k / 2, (14 - k) / 2), 1.0 + s, 2 * pi * 1.15) for k in range(15)], r=0.0007, segs=4) | schnur() | smooth(80) for s in [0, pi]]
'''
        s += f'''def gl(a) = (rw({ZW0} + {ZW1 - ZW0:.3f} * a) - 0.0012, {ZW0} + {ZW1 - ZW0:.3f} * a)
def gk(aa) = revolve([(0, gl(aa[0])[1] + 0.00002)] + [(gl(a)[0], gl(a)[1] + (0.00002 if a == aa[0] else 0)) for a in aa] + [(0, gl(aa[len(aa) - 1])[1])], segs=12)
glut = lagek([gk([0.08, 0.16, 0.28]) | glut2(), gk([0.28, 0.42, 0.58, 0.72]) | glut(), gk([0.72, 0.84, 0.92]) | glut2()], 60)
schaft = lagek([_nocke, _streifen] + _saeule + _schnur + _fasern, 82)
'''
        s += BODKIN + TUELLE_NAH + 'spitze = lage([_spitze, _tuelle, _naht])\n'
        s += '_FD = 0.0005\n' + FEDER_NAH + federn_nah(15)
    else:
        s += NOCKE_SPIEL + dreh('_leim', [(0, 0.02), (0.00405, 0.02), (0.0049, 0.6118), (0, 0.6118)], 'esche')
        s += dreh('_wickel', [(0, 0.612), (0.0060, 0.612), (0.0125, 0.632), (0.0125, 0.686), (0.0056, 0.706), (0, 0.706)], 'pech')
        s += '''schaft = lage([_nocke, _leim, _wickel])
# Glut: drei schmale Reifen, die aus der Wicklung leuchten
glut = lage([revolve([(0, z), (0.0149, z), (0.0149, z + 0.006), (0, z + 0.006)], segs=6) | glut() | flat() for z in [0.640, 0.656, 0.672]])
'''
        s += BODKIN_SPIEL + dreh('_tuelle', [(0, 0.7062), (0.0054, 0.7062), (0.0050, 0.744), (0, 0.744)], 'eisen') + 'spitze = lagek([_spitze, _tuelle], 62)\n'
        s += '_FD = 0.0008\n' + federn_spiel((0.0, 0.05, 0.55, 1.0))
    return s

# ------------------------------------------------------------------------------------------------ Bruchstücke
def splitter(z0, r, n, lmin, lmax, richtung, saat, stufen, eck=1):
    """Bruchfläche: n Tortenstücke des Schafts, jedes läuft in einen verschieden langen Span aus."""
    rnd = np.random.default_rng(saat); w = np.cumsum(np.r_[0, rnd.uniform(0.6, 1.4, n)]); w = w / w[-1] * 2 * math.pi
    lang = rnd.uniform(lmin, lmax, n) * np.where(np.arange(n) % 2, 1.0, 0.45); lang *= lmax / lang.max()
    teile = []
    for i in range(n):
        a, b = w[i] + 0.02, w[i + 1] - 0.02; l = lang[i]; z1 = z0 + richtung * 0.00004
        rand = [(r * math.cos(a + (b - a) * k / eck), r * math.sin(a + (b - a) * k / eck)) for k in range(eck + 1)]
        mi = (a + b) / 2; kern = (0.0004 * math.cos(mi), 0.0004 * math.sin(mi)); poly = [kern] + rand
        ra = r * rnd.uniform(0.75, 1.12); ziel = (ra * math.cos(mi + rnd.uniform(-.2, .2)), ra * math.sin(mi + rnd.uniform(-.2, .2)))
        sec = []
        for k in range(stufen + 1):
            t = k / stufen; f = t ** 1.25 * 0.95
            p = [(x + (ziel[0] - x) * f, y + (ziel[1] - y) * f) for x, y in poly]
            sec.append((z1 + richtung * l * t, p))
        if richtung < 0: sec.reverse()
        teile.append('loft([%s]) | %s() | smooth(30)' % (', '.join('(%.5f, [%s])' % (z, ', '.join('(%.5f, %.5f)' % q for q in p)) for z, p in sec), 'bruch' if i % 3 else 'bruch2'))
    return teile

ZB, ZV = 0.400, 0.490      # Ende des glatten Schafts hinten, Beginn vorn; dazwischen greifen die Späne ineinander
def pfeil_bruch(nah):
    """Zerbrochener Pfeil: Teile „hinten“ (Nocke im Ursprung) und „vorn“ (Eisenspitze an ihrer echten Stelle im Pfeil)."""
    s = matkopf('mensch1', 'bruch') + KOPF + feder_makros(**_MF(nah))
    if nah:
        s += NOCKE_NAH + saeule(schaft_r, ('faden', 0.0200, 0.0228, 3, 0.0009), ('leim', 0.0228, 0.1985), ('faden', 0.1985, 0.2020, 4, 0.0009), ('esche', 0.2020, ZB)) + fasern(0.21, ZB, 2)
        s += '_sp_h = [\n  ' + ',\n  '.join(splitter(ZB, schaft_r(ZB), 8, 0.025, 0.078, 1, 5, 3, 2)) + ']\n'
        s += '_FD = 0.0005\n' + FEDER_NAH + federn_nah(22, weg=((3, 4, 11), (7, 8, 9, 10, 15), (1, 14)), name='')
        s += 'hinten = lagek([_nocke, _horn] + _saeule + _fasern + _sp_h + _f0 + _f1 + _f2, 50)\n'
        s += saeule(schaft_r, ('esche', ZV, 0.7119)).replace('_saeule', '_schaft_v') + fasern(ZV, 0.70, 2, '_fasern_v')
        s += '_sp_v = [\n  ' + ',\n  '.join(splitter(ZV, schaft_r(ZV), 7, 0.025, 0.070, -1, 11, 3, 2)) + ']\n'
        s += BODKIN + TUELLE_NAH + 'vorn = lage([_spitze, _tuelle, _naht] + _schaft_v + _fasern_v + _sp_v)\n'
    else:
        s += NOCKE_SPIEL + LEIM_SPIEL + dreh('_schaft', [(0, 0.2022), (0.0042, 0.2022), (0.0046, ZB), (0, ZB)], 'esche')
        s += '_sp_h = [\n  ' + ',\n  '.join(splitter(ZB, 0.0046 * F6, 4, 0.025, 0.078, 1, 5, 1, 1)) + ']\n'
        s += '_FD = 0.0008\n' + federn_spiel((0.0, 0.05, 0.55, 1.0), teil=(1, 0.62, 1), name='')
        s += 'hinten = lage([_nocke, _leim, _schaft] + _sp_h + _federn)\n'
        s += dreh('_schaft_v', [(0, ZV), (0.0048, ZV), (0.005, 0.7118), (0, 0.7118)], 'esche')
        s += '_sp_v = [\n  ' + ',\n  '.join(splitter(ZV, 0.0048 * F6, 4, 0.025, 0.070, -1, 11, 1, 1)) + ']\n'
        s += BODKIN_SPIEL + dreh('_tuelle', [(0, 0.712), (0.0057, 0.712), (0.0050, 0.744), (0, 0.744)], 'eisen') + 'vorn = lage([_spitze, _tuelle, _schaft_v] + _sp_v)\n'
    return s

# ------------------------------------------------------------------------------------------------ Zwergenbolzen
# Vierkant-Spitze: (z, halbe Diagonale)-Folge als Rautenquerschnitt mit gefasten Kanten
QUAD = '''def vk(z, h, f) = (z, [(cos(c * pi / 2) * h * (1 - f) - s * sin(c * pi / 2) * h * f, sin(c * pi / 2) * h * (1 - f) + s * cos(c * pi / 2) * h * f) for c in range(4) for s in [-1, 1]])
def vq(z, h) = (z, [(cos(c * pi / 2) * h, sin(c * pi / 2) * h) for c in range(4)])
'''
LEDER = '''# Lederfeder: Platte (Umriss in (Abstand von der Achse, z)), leicht schräg gestellt, dann um die Achse verteilt
def platte(pts, d, zm) = extrude2d(pts, -d / 2, d / 2) | rot(90, 0, 0) | move(0, 0, -zm) | rot(SCHRAEG, 0, 0) | move(0, 0, zm)
'''

def lederfedern(stufe, nah, r, z0, z1, h):
    zm = (z0 + z1) / 2; L = z1 - z0; kerben = 3 if stufe == 1 else 2
    if stufe == 1:   # kräftiges Trapez, hinten senkrecht
        aussen = [(r + h, z0 + 0.012), (r + h, z0 + L * 0.42), (r + 0.55 * h, z0 + L * 0.80)]
        poly = [(r - 0.0012, z0), (r + 0.62 * h, z0)] + aussen + [(r - 0.0012, z1)]
    else:            # nach hinten geschwungene Schwinge
        poly = [(r - 0.0012, z0 + 0.010), (r + 0.55 * h, z0 + 0.002), (r + h, z0), (r + h, z0 + L * 0.30), (r + 0.58 * h, z0 + L * 0.66), (r + 0.25 * h, z0 + L * 0.90), (r - 0.0012, z1)]
    if not nah and stufe == 3: del poly[4]
    d = 0.0016
    s = LEDER.replace('SCHRAEG', '2.2')
    pt = lambda P: '[' + ', '.join('(%.5f, %.5f)' % p for p in P) + ']'
    # rand: Außenkante als schmaler, etwas dickerer Streifen; versetzt() = Gehrungsversatz nach innen
    a, b = np.array(poly[-2]), np.array(poly[-1]); a0, b0 = np.array(poly[1]), np.array(poly[0]); x0 = r + 0.0005
    A = [tuple(a0 + (b0 - a0) * (a0[0] - x0) / (a0[0] - b0[0]))] + poly[1:-1] + [tuple(a + (b - a) * (a[0] - x0) / (a[0] - b[0]))]
    def versetzt(P, e):
        P = [np.array(p) for p in P]; t = [(q - p) / np.linalg.norm(q - p) for p, q in zip(P, P[1:])]; nn = [np.array([-d[1], d[0]]) for d in t]; out = []
        for i, p in enumerate(P):
            if i in (0, len(P) - 1):     # Endpunkte auf der Linie x = x0 am Schaft entlang verschieben
                d, k = (t[0], nn[0]) if i == 0 else (t[-1], nn[-1]); q = p + k * e; q = q + d * (p[0] - q[0]) / d[0]
            else: q = p + (nn[i - 1] + nn[i]) * e / (1 + nn[i - 1] @ nn[i])
            out.append((float(q[0]), float(q[1])))
        return out
    I = versetzt(A, 0.0022)
    kern = [poly[0]] + versetzt(A, 0.00222) + [poly[-1]]
    k0, k1 = kern[1], kern[-2]; kern[0] = (r - 0.0012, k0[1]); kern[-1] = (r - 0.0012, k1[1])
    if nah:
        s += '_kern = platte(%s, %g, %g) | leder() | flat()\n' % (pt(kern), d, zm)
        s += '_rand = platte(%s, %g, %g) | leder2() | flat()\n' % (pt(A + I[::-1]), d + 0.0007, zm)
        # Steppnaht entlang der Kante, beidseitig
        N = versetzt(A, 0.0042); sticht = []
        ss = np.r_[0, np.cumsum([math.dist(a, b) for a, b in zip(N, N[1:])])]
        n = int(ss[-1] / 0.0115)
        for k in range(n):
            q = [((np.interp((k + e) / n * ss[-1], ss, [p[0] for p in N])), np.interp((k + e) / n * ss[-1], ss, [p[1] for p in N])) for e in (0.22, 0.78)]
            if min(q[0][0], q[1][0]) < r + 0.0012: continue
            sticht.append(q)
        s += '_stiche = [tube([(p[0], sy * %.5f, p[1] - %g), (p[2], sy * %.5f, p[3] - %g)], r=0.00042, segs=3) | rot(2.2, 0, 0) | move(0, 0, %g) | zwirn() | smooth(80) for sy in [-1, 1] for p in [%s]]\n' % (
            d / 2 + 0.0004, zm, d / 2 + 0.0004, zm, zm, ', '.join('(%.5f, %.5f, %.5f, %.5f)' % (*q[0], *q[1]) for q in sticht))
        s += 'federn = lage([[_kern, _rand] + _stiche | rot(0, 0, 90 + 120 * k) for k in range(3)])\n'
    else:
        s += '_kern = platte(%s, %g, %g) | leder() | flat()\n' % (pt(kern), d, zm)
        s += '_rand = platte(%s, %g, %g) | leder2() | flat()\n' % (pt(A + I[::-1]), d + 0.0004, zm)
        s += 'federn = lage([[_kern, _rand] | rot(0, 0, 90 + 120 * k) for k in range(3)])\n'
    return s

def bolzen_zwerg1(nah):
    s = matkopf('zwerg1') + KOPF + QUAD
    # Länge 0,360 m; Schaft achtkantig gehobelt, 14 mm, vorn 15 mm; Eisenkappe hinten, Eisenring vorn
    if nah:
        s += '''_kappe = revolve([(0, 0), (0.0058, 0), (0.0076, 0.0014), (0.0079, 0.0040), (0.0079, 0.0110), (0.0074, 0.0124), (0, 0.0124)], segs=16) | cut(box(0.0042, 0.03, 0.0064, at=(0, 0, 0))) | eisen() | smooth(40)
'''
        s += saeule(lambda z: 0.0070 + 0.0005 * z / 0.28, ('wicklung', 0.0125, 0.0190, 4, 0.0008), ('holz', 0.0190, 0.1235), ('wicklung', 0.1235, 0.1315, 5, 0.0008), ('holz', 0.1315, 0.2848), segs=8).replace('segs=8) | wicklung', 'segs=10) | wicklung').replace('holz() | smooth(40)', 'holz() | flat()')
        brand = [p for i, nm in enumerate(('amboss', 'berg')) for p in zeichen(nm, 0.0, 0.176 + 0.0085 * i, 0.0030, 0.0006)]
        s += '# eingebranntes Meisterzeichen „Amboss, Berg“ auf einer Schaftfläche\n_brand = [' + ',\n  '.join('extrude2d([%s], 0, 0.00012) | rot(90, 0, 0) | move(0, -0.00676, 0) | rot(0, 0, 22.5) | brand()' % ', '.join('(%.5f, %.5f)' % (0.75 * q[0], q[1]) for q in p) for p in brand) + ']\n'
        s += 'schaft = lagek([_kappe] + _saeule + _brand, 44)\n'
        s += '''# Spitze: Tülle mit zwei Reifen, Schulter, vierkantige Pyramide mit gebrochenen Kanten
_tuelle = revolve([(0, 0.2650), (0.0084, 0.2650), (0.0092, 0.2660), (0.0092, 0.2692), (0.0084, 0.2702), (0.0082, 0.2850), (0.0090, 0.2860), (0.0090, 0.2888), (0.0080, 0.2898), (0.0074, 0.2980), (0, 0.2980)], segs=16) | cut(cyl(0.00772, 0.0398, segs=8, z0=0.2450)) | eisen() | smooth(45)
_niet = [sphere(0.0016, segs=10, rings=7, at=(cos(a) * 0.0082, sin(a) * 0.0082, 0.2775)) | stahl() | smooth(80) for a in [0.4, 0.4 + pi]]
_blatt = loft([vk(0.2981, 0.0078, 0.10), vk(0.3035, 0.0118, 0.10), vk(0.3080, 0.0128, 0.10), vk(0.3340, 0.0066, 0.10), vk(0.3560, 0.00115, 0.10), vk(0.3600, 0.0003, 0.10)]) | stahl() | flat()
spitze = lagek([_tuelle, _blatt] + _niet, 30)
'''
    else:
        s += dreh('_kappe', [(0, 0), (0.0079, 0), (0.0079, 0.0124), (0, 0.0124)], 'eisen', 6, 1.05, 40)
        s += dreh('_schaft', [(0, 0.0126), (0.0071, 0.0126), (0.0075, 0.2648), (0, 0.2648)], 'holz', 6, 1.05, 40)
        s += 'schaft = lage([_kappe, _schaft])\n'
        s += dreh('_tuelle', [(0, 0.2650), (0.0089, 0.2650), (0.0089, 0.2890), (0.0074, 0.2980), (0, 0.2980)], 'eisen', 6, 1.05, 40)
        s += '_blatt = loft([vq(0.2981, 0.0078), vq(0.3080, 0.0128), vq(0.3340, 0.0066), vq(0.3600, 0.0003)]) | stahl() | flat()\nspitze = lage([_tuelle, _blatt])\n'
    return s + lederfedern(1, nah, 0.0071, 0.024, 0.118, 0.0135)

# Eigene Kerbzeichen der Zwerge: Bilder aus geschlossenen, kantigen Umrissen und Punkten (kein Runenalphabet).
# Striche als (x0, y0, x1, y1) in einem Feld von −1…1; Rauten als (x, y, Größe).
ZEICHEN = {
    'berg':   ([(-0.95, -0.75, -0.30, 0.55), (-0.30, 0.55, 0.05, -0.10), (0.05, -0.10, 0.42, 0.55), (0.42, 0.55, 0.95, -0.75)], [(0.0, -0.72, 0.24)]),
    'funke':  ([(0.0, 0.95, 0.0, 0.50), (0.0, -0.95, 0.0, -0.50), (0.90, 0.0, 0.48, 0.0), (-0.90, 0.0, -0.48, 0.0)], [(0.0, 0.0, 0.34)]),
    'tor':    ([(-0.75, -0.90, -0.75, 0.60), (-0.75, 0.60, 0.0, 0.95), (0.0, 0.95, 0.75, 0.60), (0.75, 0.60, 0.75, -0.90)], [(0.0, 0.18, 0.26), (0.0, -0.62, 0.20)]),
    'amboss': ([(-0.95, 0.70, 0.95, 0.70), (-0.62, 0.70, -0.25, 0.0), (0.62, 0.70, 0.25, 0.0), (-0.25, 0.0, -0.70, -0.80), (0.25, 0.0, 0.70, -0.80)], [(0.0, -0.80, 0.22)]),
    'ader':   ([(-0.85, 0.85, 0.10, 0.45), (0.10, 0.45, -0.40, -0.10), (-0.40, -0.10, 0.55, -0.45), (0.55, -0.45, 0.10, -0.95)], [(0.62, 0.45, 0.24), (-0.62, -0.62, 0.20)]),
    'schild': ([(-0.80, 0.80, 0.80, 0.80), (0.80, 0.80, 0.62, -0.25), (0.62, -0.25, 0.0, -0.95), (0.0, -0.95, -0.62, -0.25), (-0.62, -0.25, -0.80, 0.80)], [(0.0, 0.18, 0.26)]),
}

def zeichen(name, mx, mz, gr, breite=0.00085):
    """ein Kerbzeichen als 2D-Umrisse (x quer, z entlang der Achse); Zeichen-oben zeigt zur Spitze."""
    st, rauten = ZEICHEN[name]; out = []
    for x0, y0, x1, y1 in st:
        l = math.hypot(x1 - x0, y1 - y0); tx, ty = (x1 - x0) / l, (y1 - y0) / l; b = breite / 2 / gr; k = 0.06
        x0, y0, x1, y1 = x0 + tx * k, y0 + ty * k, x1 - tx * k, y1 - ty * k
        out.append([(x0 + ty * b, y0 - tx * b), (x1 + ty * b, y1 - tx * b), (x1 - ty * b, y1 + tx * b), (x0 - ty * b, y0 + tx * b)])
    for x, y, g in rauten: out.append([(x, y - g), (x + g, y), (x, y + g), (x - g, y)])
    return [[(mx + x * gr, mz + y * gr) for x, y in p] for p in out]

def bolzen_zwerg3(nah):
    s = matkopf('zwerg3') + KOPF + QUAD
    # Länge 0,380 m; Mooreiche, Bronzekappe und -ringe, vierkantige geblaeute Hülse mit leuchtenden Kerbzeichen, geschliffene Spitze
    HW = 0.0098                         # halbe Schlüsselweite der Hülse
    if nah:
        s += '''_kappe = revolve([(0, 0), (0.0060, 0), (0.0078, 0.0014), (0.0082, 0.0040), (0.0082, 0.0120), (0.0074, 0.0136), (0, 0.0136)], segs=16) | cut(box(0.0042, 0.03, 0.0064, at=(0, 0, 0))) | eisen() | smooth(40)
def reif(z) = revolve([(0, z), (0.0080, z), (0.0089, z + 0.0012), (0.0089, z + 0.0034), (0.0080, z + 0.0046), (0, z + 0.0046)], segs=16) | eisen() | smooth(40)
'''
        s += saeule(lambda z: 0.0072 + 0.0005 * z / 0.23, ('wicklung', 0.0137, 0.0190, 4, 0.0008), ('holz', 0.0190, 0.1360), ('wicklung', 0.1360, 0.1440, 5, 0.0008), ('holz', 0.1487, 0.2239), ('holz', 0.2287, 0.2338), segs=8).replace('segs=8) | wicklung', 'segs=10) | wicklung').replace('holz() | smooth(40)', 'holz() | flat()')
        s += 'schaft = lagek([_kappe, reif(0.1441), reif(0.2240)] + _saeule, 44)\n'
        s += f'''# Hülse: Vierkant mit gebrochenen Kanten, Bronzekragen an beiden Enden; dahinter die Spitze mit Hohlschliff
_huelse = loft([vk(0.2340, 0.0118, 0.16), vk(0.2360, 0.0148, 0.12), vk(0.3040, 0.0148, 0.12), vk(0.3062, 0.0118, 0.16)]) | rot(0, 0, 45) | huelse() | flat()
_kragen = [loft([vk(z, 0.0150, 0.14), vk(z + 0.0010, 0.0162, 0.13), vk(z + 0.0032, 0.0162, 0.13), vk(z + 0.0042, 0.0150, 0.14)]) | rot(0, 0, 45) | eisen() | flat() for z in [0.2372, 0.2986]]
_blatt = loft([vk(0.3063, 0.0084, 0.10), vk(0.3110, 0.0120, 0.09), vk(0.3180, 0.0146, 0.08), vk(0.3330, 0.0102, 0.08), vk(0.3520, 0.0056, 0.08), vk(0.3740, 0.0014, 0.09), vk(0.3800, 0.0003, 0.10)]) | rot(0, 0, 45) | stahl() | flat()
spitze = lage([_huelse, _blatt] + _kragen)
'''
        # drei Zeichen je Seite zwischen den Kragen, dazu eine Leuchtlinie auf dem Schaft
        folge = [('berg', 'funke', 'tor'), ('amboss', 'ader', 'schild'), ('tor', 'funke', 'berg'), ('schild', 'ader', 'amboss')]
        teile = []
        flach = 0.0148 * (1 - 0.12) / math.sqrt(2) + 0.0148 * 0.12 / math.sqrt(2)     # Abstand der Seitenfläche von der Achse
        for seite, namen in enumerate(folge):
            for i, nm in enumerate(namen):
                for p in zeichen(nm, 0.0, 0.2515 + 0.0187 * i, 0.0066):
                    teile.append('extrude2d([%s], 0, 0.0005) | rot(90, 0, 0) | move(0, %.5f, 0) | rot(0, 0, %d)' % (', '.join('(%.5f, %.5f)' % q for q in p), -flach + 0.0001, 90 * seite))
        s += '_runen = [\n  ' + ',\n  '.join(teile) + ']\n'
        s += '''_linie = [loft([(z, [(0.0011, -0.0002), (0, 0.0004), (-0.0011, -0.0002)]) for z in [0.1500, 0.2220]]) | move(0, 0.00705, 0) | rot(0, 0, 22.5 + 45 * k) for k in [0, 2, 4, 6]]
runen = lage((_runen + _linie) | rune() | flat())
'''
    else:
        s += dreh('_kappe', [(0, 0), (0.0082, 0), (0.0080, 0.0136), (0, 0.0136)], 'eisen', 6, 1.05, 40)
        s += dreh('_schaft', [(0, 0.0138), (0.0072, 0.0138), (0.0077, 0.2338), (0, 0.2338)], 'holz', 6, 1.05, 40)
        s += 'schaft = lage([_kappe, _schaft])\n'
        s += '''_huelse = loft([vq(0.2340, 0.0148), vq(0.3062, 0.0148)]) | rot(0, 0, 45) | huelse() | flat()
_blatt = loft([vq(0.3063, 0.0090), vq(0.3180, 0.0146), vq(0.3330, 0.0102), vq(0.3800, 0.0003)]) | rot(0, 0, 45) | stahl() | flat()
spitze = lage([_huelse, _blatt])
# je Seite ein breites Leuchtfeld statt der einzelnen Zeichen (aus der Ferne sonst nicht zu sehen)
runen = lage([[extrude2d([(0.0044, z - 0.0290), (0.0062, z), (0.0044, z + 0.0290), (-0.0044, z + 0.0290), (-0.0062, z), (-0.0044, z - 0.0290)], 0, 0.0006) for z in [0.2700]] | rot(90, 0, 0) | move(0, -0.0104, 0) | rot(0, 0, 90 * k) for k in range(4)] | rune() | flat())
'''
    return s + lederfedern(3, nah, 0.0073, 0.018, 0.132, 0.0145)

# ------------------------------------------------------------------------------------------------ Elbenpfeil
def elb_r(z): return float(np.interp(z, [0.0143, 0.25, 0.42, 0.52, 0.66, 0.79], [0.0031, 0.0034, 0.0038, 0.0039, 0.0037, 0.0033]))

ELB_BLATT = [(0.8180, 0.0021, 0.0021), (0.8225, 0.0031, 0.0021), (0.8290, 0.0055, 0.0020), (0.8350, 0.0068, 0.0019), (0.8410, 0.0069, 0.0018),
             (0.8500, 0.0059, 0.0016), (0.8620, 0.0041, 0.0013), (0.8740, 0.0024, 0.0009), (0.8850, 0.0010, 0.0005), (0.8900, 0.0002, 0.0002)]

def blattadern():
    """Mittelader und drei Paar Seitenadern, die der Klingenfläche folgen (Dreiecksquerschnitt, 0,2 mm erhaben)."""
    Z, W, T = map(list, zip(*ELB_BLATT)); w = lambda z: np.interp(z, Z, W); t = lambda z: np.interp(z, Z, T)
    def y(x, z): return float(np.interp(abs(x) / w(z), [0, 1.0], [t(z), 0]))
    def ader(pts, sy):       # pts: (x, z, halbe Breite)
        sec = []
        for x, z, b in pts:
            p = [(x + b, sy * (y(x + b, z) + 0.00003)), (x, sy * (y(x, z) + 0.00024)), (x - b, sy * (y(x - b, z) + 0.00003))]
            sec.append('(%.4f, [%s])' % (z, ', '.join('(%.5f, %.5f)' % q for q in (p if sy > 0 else p[::-1]))))
        return 'loft([%s])' % ', '.join(sec)
    out = []
    for sy in (-1, 1):
        out.append(ader([(0, z, b) for z, b in ((0.8215, 0.00012), (0.8290, 0.00034), (0.8410, 0.00034), (0.8500, 0.00030), (0.8620, 0.00024), (0.8790, 0.00008))], sy))
        for z0, l in ((0.8275, 0.0120), (0.8360, 0.0135), (0.8450, 0.0125)):
            for sx in (-1, 1): out.append(ader([(sx * 0.00055, z0, 0.00016), (sx * 0.30 * w(z0 + l * 0.45), z0 + l * 0.45, 0.00022), (sx * 0.62 * w(z0 + l), z0 + l, 0.00005)], sy))
    return '[' + ',\n  '.join(out) + ']'

def pfeil_elb1(nah):
    s = matkopf('elb1') + KOPF
    s += feder_makros(z0=0.020, z1=0.250, hoehe=0.0108, huelle='min(1, max(0, t) / 0.10 + 0.12) * max(0, 1 - t)**0.75', drall=0.55,
                      schraeg=0.055, r0=0.0031, r1=0.0034, woelb=0.0020, zs=0.016, zl=0.24)
    if nah:
        s += '''# Nocke aus Silber, schlank gekelcht
_SN = [(0, 0.0), (0.0030, 0.0), (0.0038, 0.0010), (0.0040, 0.0050), (0.0034, 0.0110), (0.0036, 0.0128), (0.0031, 0.0142), (0, 0.0142)]
_nocke = revolve(_SN, segs=16) | cut([box(0.0030, 0.02, 0.0080, at=(0, 0, 0.0)), cyl(0.0015, 0.02, segs=10, axis=y) | move(0, 0, 0.0040)]) | silber() | smooth(40)
# Schaft: in der Mitte am dicksten (3,1 – 3,9 – 3,3 mm)
# Ranke aus Silberdraht mit Blättchen hinter der Spitze
def rk(k) = (cos(0.9 + k * 0.62), sin(0.9 + k * 0.62), 0.700 + 0.0043 * k)
_ranke = tube([((0.00412 - 0.000014 * k) * cos(0.9 + k * 0.62), (0.00412 - 0.000014 * k) * sin(0.9 + k * 0.62), 0.700 + 0.0043 * k) for k in range(20)], r=0.00045, segs=4) | silber() | smooth(80)
_blaetter = [loft([(0, [(0.0003, 0), (0, 0.0003), (-0.0003, 0), (0, -0.0002)]), (0.0038, [(0.0014, -0.0002), (0, 0.0005), (-0.0014, -0.0002), (0, -0.0003)]), (0.0085, [(0.0002, 0), (0, 0.0002), (-0.0002, 0), (0, -0.0002)])]) | silber() | smooth(50) | rot(0, 20 * w, 0) | move(0, 0.0043, 0) | rot(0, 0, (0.9 + k * 0.62) * 180 / pi - 90 + 10 * w) | move(0, 0, 0.7005 + 0.0043 * k) for (k, w) in [(2, 1), (6, -1), (10, 1), (14, -1), (18, 1)]]
'''
        s += saeule(elb_r, ('faden', 0.0143, 0.0157, 2, 0.0008), ('birke', 0.0157, 0.2535), ('faden', 0.2535, 0.2590, 5, 0.0008), ('silber', 0.2590, 0.2606, 1, 0.0010),
                    ('birke', 0.2606, 0.42), ('birke', 0.42, 0.66), ('birke', 0.66, 0.7899), segs=14)
        s += 'schaft = lagek([_nocke, _ranke] + _saeule + _blaetter, 82)\n'
        s += '''# Spitze: langer schlanker Hals, schmales Blatt mit Mittelgrat; leuchtet schwach
_hals = revolve([(0, 0.7900), (0.0037, 0.7900), (0.0041, 0.7912), (0.0041, 0.7930), (0.0035, 0.7945), (0.0030, 0.8060), (0.0024, 0.8178), (0, 0.8178)], segs=16) | silber() | smooth(50)
def eb(z, w, t) = (z, [(w, 0), (0, t), (-w, 0), (0, -t)])
_blatt = loft([BLATT]) | licht() | smooth(28)
spitze = lagek([_hals, _blatt], 24)
# Blattadern: Mittelader und drei Paar Seitenadern auf beiden Seiten, schwach leuchtend
_adern = ADERN
runen = lage(_adern | ader() | smooth(60))
'''.replace('ADERN', blattadern()).replace('BLATT', ', '.join('eb(%g, %g, %g)' % q for q in ELB_BLATT))
        s += '_FD = 0.00045\n' + FEDER_NAH + federn_nah(22)
    else:
        s += dreh('_nocke', [(0, 0), (0.0039, 0), (0.0033, 0.0142), (0, 0.0142)], 'silber')
        s += dreh('_schaft', [(0, 0.0144), (0.0031, 0.0144), (0.0039, 0.50), (0.0033, 0.7898), (0, 0.7898)], 'birke')
        s += 'schaft = lage([_nocke, _schaft])\n'
        s += dreh('_hals', [(0, 0.79), (0.0040, 0.79), (0.0026, 0.8178), (0, 0.8178)], 'silber')
        s += '''def eb(z, w, t) = (z, [(w, 0), (0, t), (-w, 0), (0, -t)])
_blatt = loft([eb(0.8180, 0.0022, 0.0021), eb(0.8380, 0.0070, 0.0018), eb(0.8620, 0.0041, 0.0012), eb(0.8900, 0.0002, 0.0002)]) | licht2() | flat()
spitze = lagek([_hals, _blatt], 62)
'''
        s += '_FD = 0.0008\n' + federn_spiel((0.0, 0.09, 0.35, 0.70, 1.0))
    return s

# ------------------------------------------------------------------------------------------------ Arten
# spur = Farbe der Flugspur (sRGB) und Stärke 0…1; einstecken = sinnvolle Eindringtiefe in m
ARTEN = {
    'pfeil_mensch1': dict(bau=pfeil_mensch1, bogen='waffe1', spur=('#d8d2c4', 0.35), einstecken=0.09),
    'pfeil_mensch2': dict(bau=pfeil_mensch2, bogen='waffe2', spur=('#cfe0b8', 0.45), einstecken=0.09),
    'pfeil_mensch3': dict(bau=pfeil_mensch3, bogen='waffe3', spur=('#ffd98a', 0.60), einstecken=0.085),
    'pfeil_feuer': dict(bau=pfeil_feuer, bogen='waffe1', spur=('#ff8a2a', 1.0), einstecken=0.07, flamme=0.659),
    'pfeil_bruch': dict(bau=pfeil_bruch, spur=None, einstecken=0),
    'bolzen_zwerg1': dict(bau=bolzen_zwerg1, spur=('#c9b48c', 0.40), einstecken=0.10),
    'bolzen_zwerg3': dict(bau=bolzen_zwerg3, spur=('#6ad8ff', 0.80), einstecken=0.08),
    'pfeil_elb1': dict(bau=pfeil_elb1, spur=('#cdf5e4', 0.70), einstecken=0.09),
}

# ------------------------------------------------------------------------------------------------ Prüfen
def lies(fn):
    d = open(fn, 'rb').read(); l = struct.unpack('<I', d[12:16])[0]; j = json.loads(d[20:20 + l]); b = d[28 + l:]
    def acc(i):
        a = j['accessors'][i]; v = j['bufferViews'][a['bufferView']]
        dt, n = {5126: '<f4', 5125: '<u4', 5123: '<u2'}[a['componentType']], {'SCALAR': 1, 'VEC3': 3, 'VEC2': 2, 'VEC4': 4}[a['type']]
        return np.frombuffer(b, dt, a['count'] * n, v.get('byteOffset', 0) + a.get('byteOffset', 0)).reshape(-1, n)
    out = {}
    for nd in j['nodes']:
        if 'mesh' not in nd: continue
        t = np.array(nd.get('translation', [0, 0, 0]))
        out[nd['name']] = [(acc(p['attributes']['POSITION']).astype(float) + t, acc(p['indices']).reshape(-1, 3).astype(int),
                            j['materials'][p['material']]['name'], acc(p['attributes']['NORMAL'])) for p in j['meshes'][nd['mesh']]['primitives']]
    return out

DICHTE = [(r'eisen|stahl|silber|spitze_licht', 7800), (r'messing|bronze|gold(?!kante)|inschrift', 8500), (r'horn', 1300), (r'leder', 950),
          (r'feder(?!kiel)', 90), (r'pech|glut', 900), (r'faden|zwirn|bund|schnur', 800), (r'', 680)]
def dichte(name): return next(d for m_, d in DICHTE if re.search(m_, name))

def pruefe(fn):
    teile = lies(fn); tri = 0; offen = 0; masse = 0; mom = 0; lo = np.full(3, 9.0); hi = -lo; info = {}
    for name, prims in teile.items():
        P = np.vstack([p[0] for p in prims]); n0 = 0; I = []
        for V, F, mat, N in prims:
            I.append(F + n0); n0 += len(V); tri += len(F)
            a, b, c = V[F[:, 0]], V[F[:, 1]], V[F[:, 2]]
            vol = (a * np.cross(b, c)).sum(1) / 6; d = dichte(mat)
            masse += d * vol.sum(); mom += d * (vol * (a + b + c)[:, 2] / 4).sum()
            # Normalen dürfen nicht gegen die Fläche zeigen
            fl = np.cross(b - a, c - a); L = np.linalg.norm(fl, axis=1); ok = L > 1e-14
            schlecht = ((fl[ok] / L[ok][:, None] * N[F[ok, 0]]).sum(1) < 0.05).sum()
            if schlecht: info['normalen'] = info.get('normalen', 0) + int(schlecht)
        I = np.vstack(I); info[name] = len(I); lo = np.minimum(lo, P.min(0)); hi = np.maximum(hi, P.max(0))
        key = np.round(P * 1e6).astype(np.int64); _, inv = np.unique(key, axis=0, return_inverse=True); inv = inv.reshape(-1)
        J = inv[I]; J = J[(J[:, 0] != J[:, 1]) & (J[:, 1] != J[:, 2]) & (J[:, 2] != J[:, 0])]
        zahl = {}
        for a, b in np.vstack([J[:, [0, 1]], J[:, [1, 2]], J[:, [2, 0]]]):
            zahl[(a, b)] = zahl.get((a, b), 0) + 1
        offen += sum(abs(n - zahl.get((b, a), 0)) for (a, b), n in zahl.items())
    return dict(tri=tri, offen=offen, lo=lo, hi=hi, masse=masse, schwer=mom / masse, info=info, teile=teile)

def baue(art, nah):
    name = art + ('_nah' if nah else ''); A = ARTEN[art]
    kopf = '# Grenzwacht – Geschoss „%s“ (%s). Erzeugt von bau.py, nicht von Hand ändern.\n' % (art, 'Nahfassung' if nah else 'Spielfassung') + \
           '# Meter, Nocke im Ursprung, Spitze entlang Sculta −Y (GLB +Z).\n'
    datei = os.path.join(HIER, name + '.sculta'); glb = os.path.join(HIER, name + '.glb')
    open(datei, 'w').write(kopf + A['bau'](nah))
    cmd = [SCULTA, 'eval', '--strict', '--scene', '--out', glb]
    if VORSCHAU: cmd += ['--render', os.path.join(VORSCHAU, 'sculta_%s.png' % name)]
    r = subprocess.run(cmd, stdin=open(datei), capture_output=True, text=True)
    if r.returncode: print(r.stdout[-1500:], r.stderr[-1500:]); raise SystemExit('Fehler bei ' + name)
    p = pruefe(glb); g = GRENZE['nah' if nah else 'spiel']
    if os.environ.get('MEHR'): print({(t, m_): len(F) for t, P in p['teile'].items() for V, F, m_, N in P})
    print('%-24s %5d Dreiecke%s  offene Kanten %d  z %.4f…%.4f  %s' % (name, p['tri'], '' if p['tri'] <= g else '  !!! ÜBER %d' % g, p['offen'], p['lo'][2], p['hi'][2], p['info']))
    return p

def spitzenlaenge(p):
    if 'spitze' not in p['teile']: return 0.0843
    z = np.vstack([V for V, F, mat, N in p['teile']['spitze']])[:, 2]
    return float(z.max() - z.min())

if __name__ == '__main__':
    wahl = sys.argv[1:] or list(ARTEN)
    jd = os.path.join(HIER, 'projektile.json')
    alt = json.load(open(jd)) if os.path.exists(jd) else {'arten': {}}
    arten = {k: v for k, v in alt['arten'].items() if k in ARTEN}
    for art in wahl:
        A = ARTEN[art]; k = baue(art, False); n = baue(art, True)
        schaft = np.vstack([V for V, F, mat, N in n['teile'].get('schaft', []) + [q for q in n['teile'].get('vorn', []) if 'esche' in q[2]] if not re.search('pech|schnur|huelse|messing', mat)])
        e = dict(datei=art + '.glb', nah=art + '_nah.glb', laenge=round(float(n['hi'][2]), 4), schwerpunkt=round(float(n['schwer']), 3),
                 masse=round(float(n['masse']), 4), durchmesser=round(2 * float(np.hypot(schaft[:, 0], schaft[:, 1]).max()), 4),
                 spannweite=round(2 * float(max(np.hypot(V[:, 0], V[:, 1]).max() for P in n['teile'].values() for V, *_ in P)), 4),
                 spitzenlaenge=round(spitzenlaenge(n), 4), einstecktiefe=A['einstecken'],
                 spur=dict(farbe=A['spur'][0], staerke=A['spur'][1]) if A['spur'] else None, dreiecke=[k['tri'], n['tri']], teile=list(n['teile']))
        if 'flamme' in A: e['flamme'] = [0, 0, A['flamme']]
        if 'bogen' in A:
            # Lage gegen den Pfeil am Bogen: Teil „pfeil“ der Waffe, beide mit Drehpunkt an der Nocke
            W = np.vstack([V for V, *_ in lies(os.path.join(MENSCH, A['bogen'] + '.glb'))['pfeil']])
            e['bogen'] = dict(waffe=A['bogen'], teil='pfeil', versatz=[round(float(x), 5) + 0.0 for x in (0, 0, W[:, 2].min() - n['lo'][2])],
                              laengenunterschied=round(float(W[:, 2].max() - n['hi'][2]), 5))
        arten[art] = e
    json.dump({'hinweis': 'Erzeugt von bau.py. Meter, GLB-Achsen: Nocke im Ursprung, Spitze +Z, Leitfeder +Y. versatz = Verschiebung, um die das '
                          'Geschoss gegenüber dem Teil „pfeil“ am Bogen zu verschieben ist, damit beide deckungsgleich liegen.',
               'arten': {a: arten[a] for a in ARTEN if a in arten}}, open(jd, 'w'), ensure_ascii=False, indent=1)
