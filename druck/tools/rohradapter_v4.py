# Erzeugt projekte/rohradapter/rohradapter_v4_verstaerkt.stl – Verstärkte Version des Rohradapters.
# Grund: Beim v3 ist der dünne Stutzen (außen Ø 11, innen Ø 6 → nur 2,5 mm Wand) an der Kante zur Schulter
# abgebrochen. Es läuft nur Tropfwasser durch, deshalb:
#   - Stutzen außen Ø 14 mm, innen Ø 4 mm → 5 mm Wand (doppelt so stark, ca. 3× so biegefest)
#   - kein scharfer Übergang: Schulter als 45°-Kegel, dazu ein Verstärkungs-Kragen am Fuß des Stutzens
#     (Ø 17 → Ø 14 mm über 20 mm), damit die Kraft nicht an einer Kante hängt
#   - Muffe unverändert: innen Ø 40 × 50 mm, außen Ø 46 mm; Gesamthöhe unverändert 124 mm
#   - aufrecht (Muffe unten) komplett ohne Stützen druckbar
# Aufruf: python3 druck/tools/rohradapter_v4.py
import math, struct, os
SEG = 180
P = [  # (Radius, Höhe) – Querschnitt, geschlossene Kontur
    (20, 0), (23, 0),          # Boden der Muffe (Ring)
    (23, 51),                  # Muffe außen
    (8.5, 65.5),               # 45°-Schulter außen
    (7, 85.5),                 # Verstärkungs-Kragen läuft in den Stutzen aus
    (7, 124), (2, 124),        # Stutzen außen, Stirnfläche
    (2, 68),                   # Bohrung Ø 4
    (20, 50),                  # 45°-Decke innen (stützenfrei)
]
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
out = os.path.join(os.path.dirname(__file__), '..', 'projekte', 'rohradapter', 'rohradapter_v4_verstaerkt.stl')
with open(out, 'wb') as f:
    f.write(b'Rohradapter v4 verstaerkt'.ljust(80, b' ')); f.write(struct.pack('<I', len(tris)))
    for t in tris:
        f.write(struct.pack('<3f', *normal(*t)))
        for v in t: f.write(struct.pack('<3f', *v))
        f.write(b'\0\0')
print(len(tris), 'Dreiecke ->', os.path.normpath(out))
