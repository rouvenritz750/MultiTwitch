# Erzeugt projekte/rohradapter/rohradapter_v3_A_fase.stl:
# gleiche Maße wie rohradapter_v3_A_kantig.stl (Muffe innen Ø40 × 50 mm, außen Ø46; Stutzen außen Ø11,
# innen Ø6, Gesamthöhe 124 mm), aber die waagerechte Decke über der Muffe ist durch 45°-Kegel ersetzt.
# Dadurch druckt das Teil aufrecht (Muffe unten) ganz ohne Stützen – auch innen.
# Aufruf: python3 druck/tools/rohradapter_fase.py
import math, struct, os
SEG = 180
# Querschnitt (Radius, Höhe) gegen den Uhrzeigersinn, als geschlossene Kontur
P = [(20, 0), (23, 0), (23, 51), (5.5, 68.5), (5.5, 124), (3, 124), (3, 67), (20, 50)]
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
out = os.path.join(os.path.dirname(__file__), '..', 'projekte', 'rohradapter', 'rohradapter_v3_A_fase.stl')
with open(out, 'wb') as f:
    f.write(b'Rohradapter v3 A mit 45-Grad-Fase'.ljust(80, b' ')); f.write(struct.pack('<I', len(tris)))
    for t in tris:
        f.write(struct.pack('<3f', *normal(*t)))
        for v in t: f.write(struct.pack('<3f', *v))
        f.write(b'\0\0')
print(len(tris), 'Dreiecke ->', os.path.normpath(out))
