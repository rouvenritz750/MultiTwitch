#!/usr/bin/env python3
"""Grenzwacht – Kerbschrift der Zwerge („Stollenschrift“): eigene, erfundene Zeichen aus geraden Kerben und Rauten.

Benutzung (KLEIDUNG, WAFFE):
    import runen
    flaechen, breite = runen.zeile('stein hält', hoehe=0.012)      # Vielecke in Metern, u nach rechts, v nach oben,
                                                                  # u = 0 … breite, v = −hoehe/2 … +hoehe/2
    flaechen, breite = runen.zeile('<amboss> <berg>', 0.02)       # Wortzeichen in spitzen Klammern
    code = runen.flach(flaechen, dicke)                           # Sculta-Liste in der x-y-Ebene, dicke nach +z
    code = runen.auf_flaeche(flaechen, abb, dicke)                # abb(u, v) → (Punkt, Normale), auch auf gewölbten Flächen
Aufruf:  python3 runen.py tabelle.png                             # Zeichentabelle als Bild (braucht Pillow)
Schreibregeln und Bedeutung: runen.md
"""
import math, sys

# ------------------------------------------------------------------ Zeichen
# Feld: x −1 … 1 (Breite wird unten je Zeichen gestaucht), y −1 … 1. Kerbe = (x0, y0, x1, y1), Stein = (x, y, Größe).
# Mitlaute sind aus zwei Hälften gebaut: oben der Ort im Mund, unten die Art des Lauts.
OBEN = {
    'dach':  [(-0.80, 0.12, 0.0, 0.95), (0.0, 0.95, 0.80, 0.12)],                 # Lippen
    'stufe': [(0.80, 0.88, -0.80, 0.88), (-0.80, 0.88, 0.25, 0.08)],              # Zähne
    'kehle': [(-0.80, 0.95, 0.0, 0.18), (0.0, 0.18, 0.80, 0.95)],                 # Gaumen
    'keil':  [(0.80, 0.95, -0.75, 0.52), (-0.75, 0.52, 0.80, 0.09)],              # Rachen
}
UNTEN = {
    'weich':   ([(-0.75, -0.90, 0.75, -0.90)], [(0.0, -0.40, 0.27)]),                                    # Sohle, ein Stein
    'hart':    ([(-0.75, -0.90, 0.75, -0.90)], [(-0.40, -0.40, 0.25), (0.40, -0.40, 0.25)]),             # Sohle, zwei Steine
    'hauch':   ([(-0.72, -0.12, 0.0, -0.95), (0.0, -0.95, 0.72, -0.12)], [(0.0, -0.30, 0.20)]),          # Trichter, Stein darin
    'scharf':  ([(-0.36, -0.12, 0.0, -0.95), (0.0, -0.95, 0.36, -0.12)], [(-0.80, -0.66, 0.22), (0.80, -0.66, 0.22)]),   # Steine daneben
    'nase':    ([(-0.75, -0.95, 0.0, -0.25), (0.0, -0.25, 0.75, -0.95)], [(0.0, -0.78, 0.24)]),          # zweites Dach, Stein darunter
    'fluss':   ([(0.62, -0.15, -0.70, -0.95)], [(0.45, -0.76, 0.25)]),                                   # eine Schräge, Stein rechts
}
MITLAUTE = {
    'b': ('dach', 'weich'), 'p': ('dach', 'hart'), 'w': ('dach', 'hauch'), 'f': ('dach', 'scharf'), 'm': ('dach', 'nase'),
    'd': ('stufe', 'weich'), 't': ('stufe', 'hart'), 'r': ('stufe', 'hauch'), 'n': ('stufe', 'nase'), 'l': ('stufe', 'fluss'),
    's': ('kehle', 'weich'), 'z': ('kehle', 'hart'), 'sch': ('kehle', 'hauch'), 'j': ('kehle', 'fluss'),
    'g': ('keil', 'weich'), 'k': ('keil', 'hart'), 'ch': ('keil', 'hauch'), 'ng': ('keil', 'nase'), 'h': ('keil', 'fluss'),
}
# Selbstlaute: ein großer Stein mit kleinen Winkeln, halbe Höhe. Umlaute tragen einen kleinen Stein darüber.
_u, _o = [(-0.72, -0.20, 0.0, -0.80), (0.0, -0.80, 0.72, -0.20)], [(-0.72, 0.20, 0.0, 0.80), (0.0, 0.80, 0.72, 0.20)]
SELBSTLAUTE = {
    'a': (_u, [(0, 0.06, 0.34)]), 'e': (_o, [(0, -0.06, 0.34)]), 'i': ([(-0.95, 0, -0.46, 0), (0.46, 0, 0.95, 0)], [(0, 0, 0.34)]),
    'o': (_o + _u, [(0, 0, 0.30)]), 'u': ([(-0.42, 0.56, -0.95, 0), (-0.95, 0, -0.42, -0.56), (0.42, 0.56, 0.95, 0), (0.95, 0, 0.42, -0.56)], [(0, 0, 0.34)]),
}
for _n, _g in (('ä', 'a'), ('ö', 'o'), ('ü', 'u')):
    _k, _s = SELBSTLAUTE[_g]; SELBSTLAUTE[_n] = (_k, _s + [(0, 0.82 if _g == 'a' else 1.02 if _g == 'o' else 0.80, 0.17)])
# Die sechs älteren Kerbzeichen der Bolzen bleiben Wortzeichen (Formen aus ../projektile/bau.py)
WORTZEICHEN = {
    'berg':   ([(-0.95, -0.75, -0.30, 0.55), (-0.30, 0.55, 0.05, -0.10), (0.05, -0.10, 0.42, 0.55), (0.42, 0.55, 0.95, -0.75)], [(0.0, -0.72, 0.24)]),
    'funke':  ([(0.0, 0.95, 0.0, 0.50), (0.0, -0.95, 0.0, -0.50), (0.90, 0.0, 0.48, 0.0), (-0.90, 0.0, -0.48, 0.0)], [(0.0, 0.0, 0.34)]),
    'tor':    ([(-0.75, -0.90, -0.75, 0.60), (-0.75, 0.60, 0.0, 0.95), (0.0, 0.95, 0.75, 0.60), (0.75, 0.60, 0.75, -0.90)], [(0.0, 0.18, 0.26), (0.0, -0.62, 0.20)]),
    'amboss': ([(-0.95, 0.70, 0.95, 0.70), (-0.62, 0.70, -0.25, 0.0), (0.62, 0.70, 0.25, 0.0), (-0.25, 0.0, -0.70, -0.80), (0.25, 0.0, 0.70, -0.80)], [(0.0, -0.80, 0.22)]),
    'ader':   ([(-0.85, 0.85, 0.10, 0.45), (0.10, 0.45, -0.40, -0.10), (-0.40, -0.10, 0.55, -0.45), (0.55, -0.45, 0.10, -0.95)], [(0.62, 0.45, 0.24), (-0.62, -0.62, 0.20)]),
    'schild': ([(-0.80, 0.80, 0.80, 0.80), (0.80, 0.80, 0.62, -0.25), (0.62, -0.25, 0.0, -0.95), (0.0, -0.95, -0.62, -0.25), (-0.62, -0.25, -0.80, 0.80)], [(0.0, 0.18, 0.26)]),
}
TRENNER = ([], [(0, 0.42, 0.20), (0, -0.42, 0.20)])
# Breite je Zeichenart (halbe Breite als Anteil der halben Höhe) und Lücke
HB = {'mit': 0.62, 'selbst': 0.44, 'wort': 0.86, 'trenner': 0.20}
LUECKE = 0.34


def zeichen(name):
    """(Kerben, Steine, halbe Breite) eines Zeichens; Wortzeichen mit '<name>'"""
    if name[0] == '<': k, s = WORTZEICHEN[name[1:-1]]; return k, s, HB['wort']
    if name == ' ': return (*TRENNER, HB['trenner'])
    if name in SELBSTLAUTE: return (*SELBSTLAUTE[name], HB['selbst'])
    o, u = MITLAUTE[name]; return OBEN[o] + UNTEN[u][0], UNTEN[u][1], HB['mit']


def laute(text):
    """Text → Liste der Zeichen (nach dem Laut geschrieben)"""
    t = text.lower().strip(); out = []; i = 0
    ersatz = [('sch', ['sch']), ('ch', ['ch']), ('ck', ['k']), ('ng', ['ng']), ('qu', ['k', 'w']), ('ph', ['f']), ('ß', ['s']), ('v', ['f']), ('c', ['k']), ('x', ['k', 's']), ('y', ['ü'])]
    while i < len(t):
        if t[i] == '<': j = t.index('>', i); out.append(t[i:j + 1]); i = j + 1; continue
        for a, b in ersatz:
            if t.startswith(a, i): out += b; i += len(a); break
        else:
            c = t[i]
            if c == ' ':
                if out and out[-1][0] != '<' and not t.startswith('<', i + 1): out.append(' ')
            elif c in MITLAUTE or c in SELBSTLAUTE:
                if not (c in MITLAUTE and out and out[-1] == c): out.append(c)         # Doppelte Mitlaute werden einmal gekerbt
            i += 1
    return out


def kerbe(x0, y0, x1, y1, b, zurueck=0.0):
    """eine Kerbe als Sechseck mit Meißelspitzen, b = halbe Breite"""
    l = math.hypot(x1 - x0, y1 - y0); tx, ty = (x1 - x0) / l, (y1 - y0) / l
    x0, y0, x1, y1 = x0 + tx * zurueck, y0 + ty * zurueck, x1 - tx * zurueck, y1 - ty * zurueck
    s = min(1.5 * b, 0.3 * l); nx, ny = -ty * b, tx * b
    return [(x0, y0), (x0 + tx * s - nx, y0 + ty * s - ny), (x1 - tx * s - nx, y1 - ty * s - ny), (x1, y1), (x1 - tx * s + nx, y1 - ty * s + ny), (x0 + tx * s + nx, y0 + ty * s + ny)]


def stein(x, y, g, stauch): return [(x, y - g), (x + g * stauch, y), (x, y + g), (x - g * stauch, y)]


def zeile(text, hoehe, staerke=0.17, sperren=0.0, stein_breite=0.80):
    """Text → (Vielecke gegen den Uhrzeigersinn, Breite). staerke = Kerbenbreite als Anteil der halben Höhe"""
    h = hoehe / 2; x = 0.0; out = []; L = laute(text) if isinstance(text, str) else text
    for i, n in enumerate(L):
        k, s, hb = zeichen(n); mx = x + hb * h
        for x0, y0, x1, y1 in k: out.append([(mx + u, v) for u, v in kerbe(x0 * hb * h, y0 * h, x1 * hb * h, y1 * h, staerke / 2 * h, 0.012 * h)])
        for sx, sy, g in s: out.append([(mx + u, v) for u, v in stein(sx * hb * h, sy * h, g * h, stein_breite)])
        x += 2 * hb * h + (LUECKE + sperren) * h * (i < len(L) - 1)
    return out, x


# ------------------------------------------------------------------ Sculta-Ausgabe
def _f(v): return ('%.6f' % v).rstrip('0').rstrip('.') if abs(v) >= 5e-7 else '0'


def flach(polys, dicke, tief=0.0):
    """Sculta-Ausdrücke (Liste) in der x-y-Ebene, von z = −tief bis dicke"""
    return ['extrude2d([%s], %s, %s)' % (', '.join('(%s, %s)' % (_f(x), _f(y)) for x, y in p), _f(-tief), _f(dicke)) for p in polys]


def auf_flaeche(polys, abb, dicke, tief=0.00005):
    """Sculta-Ausdrücke (Liste): jedes Vieleck liegt als dünnes Plättchen auf der Fläche abb(u, v) → (Punkt, Normale).
    Kerben werden als Streifen aus zwei Rändern mit je vier Punkten gelegt, folgen also auch einer Wölbung."""
    out = []; m = (dicke - tief) / 2; t = dicke + tief
    for p in polys:
        if len(p) == 6:
            a, b = p[0], p[3]; e = 0.16
            q = lambda s, r: (s[0] + (r[0] - s[0]) * e, s[1] + (r[1] - s[1]) * e)
            ra = [q(a, p[1]), p[1], p[2], q(b, p[2])]; rb = [q(a, p[5]), p[5], p[4], q(b, p[4])]
        else: ra, rb = [p[0], p[1]], [p[3], p[2]]
        g = []
        for r in (ra, rb):
            z = []
            for u, v in r:
                P, N = abb(u, v); z.append('(%s)' % ', '.join(_f(P[i] + N[i] * m) for i in range(3)))
            g.append('[' + ', '.join(z) + ']')
        out.append('sheet([%s], t=%s)' % (', '.join(g), _f(t)))
    return out


# ------------------------------------------------------------------ Tabelle als Bild
def tabelle(pfad):
    from PIL import Image, ImageDraw, ImageFont
    B, H = 1400, 1010; im = Image.new('RGB', (B * 2, H * 2), (34, 36, 42)); d = ImageDraw.Draw(im)
    try: schrift = lambda g: ImageFont.truetype('DejaVuSans.ttf', g * 2)
    except OSError: schrift = lambda g: ImageFont.load_default()
    F1, F2, F3 = schrift(15), schrift(21), schrift(12)
    def setz(text, x, y, h, farbe=(106, 216, 255)):
        P, b = zeile(text, h)
        for p in P: d.polygon([((x + u) * 2, (y - v) * 2) for u, v in p], fill=farbe)
        return b
    def wort(x, y, t, f=F1, c=(236, 230, 216), an='lt'): d.text((x * 2, y * 2), t, font=f, fill=c, anchor=an)
    wort(24, 14, 'Stollenschrift – Kerbschrift der Zwerge', F2)
    spalten = [('weich', 'weich'), ('hart', 'hart'), ('hauch', 'Hauch'), ('scharf', 'scharf'), ('nase', 'Nase'), ('fluss', 'Fluss')]
    reihen = [('dach', 'Dach (Lippen)'), ('stufe', 'Stufe (Zähne)'), ('kehle', 'Kehle (Gaumen)'), ('keil', 'Keil (Rachen)')]
    for j, (u, t) in enumerate(spalten): wort(215 + 108 * j, 54, t, F1, (170, 176, 186), 'mt')
    for i, (o, t) in enumerate(reihen):
        y = 122 + 104 * i; wort(24, y - 8, t, F1, (170, 176, 186))
        for j, (u, _) in enumerate(spalten):
            n = next((k for k, v in MITLAUTE.items() if v == (o, u)), None)
            if n: setz([n], 215 + 108 * j - 0.62 * 33, y, 66, (240, 226, 196)); wort(215 + 108 * j + 40, y + 16, n, F2)
    wort(850, 54, 'Selbstlaute', F1, (170, 176, 186))
    for i, n in enumerate('aeiouäöü'): x, y = 870 + 118 * (i % 4 if i < 5 else i - 5), 122 + 104 * (i // 5 if i < 5 else 1); x = 870 + (100 * i if i < 5 else 100 * (i - 5)); setz([n], x, y, 66, (240, 226, 196)); wort(x + 44, y + 16, n, F2)
    wort(850, 268, 'Wortzeichen', F1, (170, 176, 186))
    for i, n in enumerate(WORTZEICHEN): x, y = 862 + 172 * (i % 3), 330 + 104 * (i // 3); setz(['<%s>' % n], x, y, 66, (240, 226, 196)); wort(x + 70, y + 12, n, F1)
    y = 545
    for t, was in TEXTE:
        wort(24, y - 8, was, F3, (170, 176, 186)); b = setz(t, 330, y, 40); wort(330, y + 27, t.replace('<', '‹').replace('>', '›'), F3); y += 76
    im.resize((B, H), Image.LANCZOS).save(pfad)


TEXTE = [('<amboss> <berg>', 'Stufe 1, Brandzeichen'), ('stein hält', 'Stufe 2, Säule links'), ('stahl trifft', 'Stufe 2, Säule rechts'),
         ('kein tor fällt solange wir stehen', 'Stufe 3, Säule links'), ('was der berg schmiedet bricht nicht', 'Stufe 3, Säule rechts'), ('<funke> glut und erz <ader>', 'Stufe 3, Bügel')]

if __name__ == '__main__':
    tabelle(sys.argv[1] if len(sys.argv) > 1 else 'runen.png')
