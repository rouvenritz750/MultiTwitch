# Erzeugt projekte/rohradapter/rohradapter_v5_d11.stl – Rohradapter mit Stutzen außen genau Ø 11 mm.
# Vorgabe: Außenmaß des Stutzens darf Ø 11 mm nicht überschreiten. Es läuft nur Tropfwasser durch.
#   - Stutzen: außen Ø 11 mm (wie v3), Bohrung Ø 3 mm statt Ø 6 mm → 4 mm Wand statt 2,5 mm
#   - Übergang Schulter → Stutzen: 45°-Kegel + Hohlkehle R 5 mm statt scharfer Kante. Genau an der
#     scharfen Kante ist v3 abgebrochen (Kerbwirkung). Die Hohlkehle liegt komplett im Schulterbereich
#     (bis 70,6 mm Höhe), darüber ist der Stutzen überall Ø 11 mm.
#   - Muffe unverändert: innen Ø 40 × 50 mm, außen Ø 46 mm; Gesamthöhe 124 mm; ohne Stützen druckbar
# Aufruf: python3 druck/tools/rohradapter_v5.py
import math, struct, os
SEG = 180
RS, RB, R = 5.5, 1.5, 5.0          # Stutzen-Radius außen, Bohrungs-Radius, Radius der Hohlkehle
zc = 74 - RS - R + R * math.sqrt(2) # Mittelpunkt der Hohlkehle (tangential an Kegel r+z=74 und Zylinder r=RS)
cr = RS + R
arc = []
a0, a1 = math.radians(225), math.radians(180)   # vom Berührpunkt am Kegel bis zum Berührpunkt am Zylinder
for i in range(13):
    a = a0 + (a1 - a0) * i / 12
    arc.append((cr + R * math.cos(a), zc + R * math.sin(a)))
P = [(20, 0), (23, 0), (23, 51)] + arc + [(RS, 124), (RB, 124), (RB, 70 - RB), (20, 50)]
tris = []
for a in range(len(P)):
    (r1, z1), (r2, z2) = P[a], P[(a + 1) % len(P)]
    for s in range(SEG):
        t1, t2 = 2 * math.pi * s / SEG, 2 * math.pi * (s + 1) / SEG
        p = lambda r, z, t: (r * math.cos(t), r * math.sin(t), z)
        A, B, C, D = p(r1, z1, t1), p(r2, z2, t1), p(r2, z2, t2), p(r1, z1, t2)
        for tri in ((A, C, B), (A, D, C)):
            if len({tri[0], tri[1], tri[2]}) == 3: tris.append(tri)
def normal(a, b, c):
    u = [b[i] - a[i] for i in range(3)]; v = [c[i] - a[i] for i in range(3)]
    n = (u[1]*v[2]-u[2]*v[1], u[2]*v[0]-u[0]*v[2], u[0]*v[1]-u[1]*v[0]); l = math.sqrt(sum(x*x for x in n)) or 1
    return tuple(x / l for x in n)
out = os.path.join(os.path.dirname(__file__), '..', 'projekte', 'rohradapter', 'rohradapter_v5_d11.stl')
with open(out, 'wb') as f:
    f.write(b'Rohradapter v5 D11'.ljust(80, b' ')); f.write(struct.pack('<I', len(tris)))
    for t in tris:
        f.write(struct.pack('<3f', *normal(*t)))
        for v in t: f.write(struct.pack('<3f', *v))
        f.write(b'\0\0')
print(len(tris), 'Dreiecke ->', os.path.normpath(out), 'Kehle bis z =', round(zc, 2), 'Start', [round(x, 2) for x in arc[0]])
