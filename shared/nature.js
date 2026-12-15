// Natur im Einheitsmaßstab (1 Einheit ≈ 2 m): Palmen ~10–14 m, Laubbaum ~9 m, Büsche ~1,5 m, Gras ~0,5 m.
// Statische Teile werden zusammengeführt (bake), damit viele Pflanzen flüssig laufen.
import * as THREE from 'three';
import { mesh, mat, vcMat, rng, tint, bake } from './kit.js';

/* ---------- Palmwedel ---------- */

export function frondGeometry(len, droop, dry = false, width = 0.32) {
  const n = 14, pos = [], cols = [];
  const rib = s => new THREE.Vector3(s * len, len * (0.32 * s - droop * s * s), 0);
  const green = [new THREE.Color(dry ? 0xa07a3c : 0x3f9a34), new THREE.Color(dry ? 0x7d5a2a : 0x2c7a28), new THREE.Color(dry ? 0xc2a060 : 0x6cc04a)];
  for (let i = 0; i < n; i++) {
    const s0 = i / n, s1 = (i + 1) / n, p0 = rib(s0), p1 = rib(s1);
    const wid = len * width * Math.pow(Math.sin(Math.PI * Math.min(1, s0 * 1.1 + 0.05)), 0.7);
    for (const side of [1, -1]) {
      const tip = p0.clone().add(new THREE.Vector3(len * 0.09, -len * 0.08 - wid * 0.25, side * wid));
      for (const p of side > 0 ? [p0, p1, tip] : [p0, tip, p1]) pos.push(p.x, p.y, p.z);
      const c0 = green[1], c1 = (i + (side > 0 ? 0 : 1)) % 2 ? green[0] : green[2];
      for (const c of [c0, c0, c1]) cols.push(c.r, c.g, c.b);
    }
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  geo.setAttribute('color', new THREE.Float32BufferAttribute(cols, 3));
  geo.computeVertexNormals();
  return geo;
}
const leafMat = vcMat({ side: THREE.DoubleSide, roughness: 0.8 });

/* ---------- Kokospalme ---------- */

export function createPalm(seed = 3, height = 5.5) {
  const g = new THREE.Group(), r = rng(seed);
  const lean = height * (0.1 + r() * 0.16), dir = r() * Math.PI * 2;
  const top = new THREE.Vector3(Math.cos(dir) * lean, height, Math.sin(dir) * lean);
  const curve = new THREE.CubicBezierCurve3(new THREE.Vector3(), new THREE.Vector3(0, height * 0.4, 0), new THREE.Vector3(top.x * 0.6, height * 0.75, top.z * 0.6), top);
  const trunk = new THREE.Group(), up = new THREE.Vector3(0, 1, 0), segs = 13;
  for (let i = 0; i < segs; i++) {
    const t0 = i / segs, a = curve.getPoint(t0), b = curve.getPoint((i + 1) / segs);
    const rad = height * (0.045 - t0 * 0.018);
    const s = mesh(new THREE.CylinderGeometry(rad * 0.9, rad * 1.15, a.distanceTo(b) * 1.04, 7), tint(i % 2 ? 0x8d6a45 : 0x7a5a38, r, 0.08));
    s.position.copy(a).lerp(b, 0.5); s.quaternion.setFromUnitVectors(up, b.clone().sub(a).normalize());
    trunk.add(s);
  }
  const root = mesh(new THREE.CylinderGeometry(height * 0.05, height * 0.085, height * 0.06, 8), 0x6b4d30); root.position.y = height * 0.02; trunk.add(root);
  g.add(trunk);
  // Krone
  const crown = new THREE.Group();
  crown.add(mesh(new THREE.IcosahedronGeometry(height * 0.045, 0), 0x6b5a2c));
  const n = 9, L = height * 0.4;
  for (let i = 0; i < n + 2; i++) {
    const dry = i >= n;
    const f = new THREE.Mesh(frondGeometry(L * (0.85 + r() * 0.3), dry ? 1.4 : 0.75 + r() * 0.3, dry), leafMat);
    f.rotation.order = 'YZX'; f.rotation.y = (i / n) * Math.PI * 2 + r() * 0.4; f.rotation.z = dry ? -1.1 : 0.35 - r() * 0.5;
    crown.add(f);
  }
  for (let i = 0; i < 4; i++) {
    const c = mesh(new THREE.SphereGeometry(height * 0.035, 7, 5), i % 2 ? 0x5b3d1f : 0x7a8a2a);
    c.position.set(Math.cos(i * 1.7) * height * 0.04, -height * 0.04, Math.sin(i * 1.7) * height * 0.04); crown.add(c);
  }
  bake(crown); bake(trunk);
  crown.position.copy(top); g.add(crown);
  g.userData.name = 'Kokospalme';
  g.userData.update = t => {
    const w = Math.sin(t * 0.9 + seed) * 0.5 + Math.sin(t * 2.3 + seed) * 0.2;
    crown.rotation.z = w * 0.06; crown.rotation.x = Math.sin(t * 1.3 + seed) * 0.03;
    trunk.rotation.z = w * 0.01;
  };
  return g;
}

/* ---------- Tropischer Laubbaum ---------- */

export function createBroadleafTree(seed = 5, height = 4.5) {
  const g = new THREE.Group(), r = rng(seed), trunk = new THREE.Group(), canopy = new THREE.Group();
  const up = new THREE.Vector3(0, 1, 0);
  const seg = (a, b, ra, rb, col = 0x6b4a2e) => {
    const s = mesh(new THREE.CylinderGeometry(rb, ra, a.distanceTo(b), 7), col);
    s.position.copy(a).lerp(b, 0.5); s.quaternion.setFromUnitVectors(up, b.clone().sub(a).normalize()); trunk.add(s);
  };
  const base = new THREE.Vector3(0, 0, 0), fork = new THREE.Vector3((r() - 0.5) * 0.3, height * 0.42, (r() - 0.5) * 0.3);
  seg(base, fork, height * 0.065, height * 0.045);
  // Wurzeln
  for (let i = 0; i < 4; i++) { const a = i / 4 * Math.PI * 2 + r(); seg(new THREE.Vector3(Math.cos(a) * height * 0.1, 0, Math.sin(a) * height * 0.1), new THREE.Vector3(0, height * 0.12, 0), height * 0.02, height * 0.035); }
  const blobs = [];
  for (let i = 0; i < 3; i++) {
    const a = i / 3 * Math.PI * 2 + r() * 0.8, spread = height * (0.22 + r() * 0.1);
    const end = fork.clone().add(new THREE.Vector3(Math.cos(a) * spread, height * (0.25 + r() * 0.12), Math.sin(a) * spread));
    seg(fork, end, height * 0.04, height * 0.022);
    blobs.push(end);
  }
  blobs.push(fork.clone().add(new THREE.Vector3(0, height * 0.45, 0)));
  const greens = [0x3f8f35, 0x4ea33d, 0x2f7a2c, 0x5db548];
  for (const b of blobs) for (let k = 0; k < 4; k++) {
    const rad = height * (0.14 + r() * 0.08);
    const geo = new THREE.IcosahedronGeometry(rad, 1); const p = geo.attributes.position;
    for (let i = 0; i < p.count; i++) { const n = 1 + (r() - 0.5) * 0.18; p.setXYZ(i, p.getX(i) * n, p.getY(i) * n * 0.75, p.getZ(i) * n); }
    geo.computeVertexNormals();
    const m = mesh(geo, greens[(k + Math.floor(r() * 4)) % 4]);
    m.position.copy(b).add(new THREE.Vector3((r() - 0.5) * height * 0.22, (r() - 0.3) * height * 0.12, (r() - 0.5) * height * 0.22));
    canopy.add(m);
  }
  for (let i = 0; i < 7; i++) {
    const f = mesh(new THREE.SphereGeometry(height * 0.022, 6, 4), i % 2 ? 0xf2a23a : 0xe2c23a);
    const b = blobs[i % blobs.length]; f.position.copy(b).add(new THREE.Vector3((r() - 0.5) * height * 0.3, -height * 0.08, (r() - 0.5) * height * 0.3)); canopy.add(f);
  }
  bake(trunk); bake(canopy);
  g.add(trunk, canopy);
  g.userData.name = 'Mangobaum';
  g.userData.update = t => { canopy.rotation.z = Math.sin(t * 0.8 + seed) * 0.012; canopy.rotation.x = Math.sin(t * 1.1 + seed) * 0.01; };
  return g;
}

/* ---------- Büsche, Farn, Gras, Bananenstaude, Felsen ---------- */

/* ---------- Naturgeometrie: Dreiecke mit Eckfarben (gleiche Technik wie die Pflanzen und Felsen in Piraten 2.x) ---------- */

const h3 = (x, y, z) => { const s = Math.sin(x * 127.1 + y * 311.7 + z * 74.7) * 43758.5453; return s - Math.floor(s); };
function noise3(x, y, z) {
  const xi = Math.floor(x), yi = Math.floor(y), zi = Math.floor(z), xf = x - xi, yf = y - yi, zf = z - zi;
  const u = xf * xf * (3 - 2 * xf), v = yf * yf * (3 - 2 * yf), w = zf * zf * (3 - 2 * zf);
  const L = (a, b, t) => a + (b - a) * t;
  const c = (dx, dy, dz) => h3(xi + dx, yi + dy, zi + dz);
  return L(L(L(c(0, 0, 0), c(1, 0, 0), u), L(c(0, 1, 0), c(1, 1, 0), u), v), L(L(c(0, 0, 1), c(1, 0, 1), u), L(c(0, 1, 1), c(1, 1, 1), u), v), w);
}
const sstep = (a, b, t) => { t = Math.min(1, Math.max(0, (t - a) / (b - a))); return t * t * (3 - 2 * t); };
const C3 = h => new THREE.Color(h);
const V3 = (x, y, z) => new THREE.Vector3(x, y, z);
class Tris {
  constructor() { this.p = []; this.c = []; }
  tri(a, b, c, ca, cb = ca, cc = ca) { for (const [p, q] of [[a, ca], [b, cb], [c, cc]]) { this.p.push(p.x, p.y, p.z); this.c.push(q.r, q.g, q.b); } }
  geo() {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(this.p, 3));
    g.setAttribute('color', new THREE.Float32BufferAttribute(this.c, 3));
    g.computeVertexNormals(); g.computeBoundingSphere();
    return g;
  }
}
const natSolid = vcMat({ roughness: 0.9 }), natLeaf = vcMat({ roughness: 0.85, side: THREE.DoubleSide });
// Varianten je Art werden einmal gebaut und geteilt (bake kopiert die Geometrie ohnehin)
const NCACHE = new Map();
const natCached = (key, make) => { if (!NCACHE.has(key)) NCACHE.set(key, make()); return NCACHE.get(key); };
const natPart = (geo, m, s) => { const o = new THREE.Mesh(geo, m); o.scale.setScalar(s); o.castShadow = o.receiveShadow = true; return o; };

// Blattballen: verformte Icosphäre, Farbe je Ecke über col(Position, Richtung)
function blob(B, ctr, R, sy, seed, col, detail = 1, spiky = 0.35) {
  const g = new THREE.IcosahedronGeometry(1, detail), p = g.attributes.position, d = new THREE.Vector3(), o = seed * 17.3;
  for (let i = 0; i < p.count; i += 3) {
    const tri = [];
    for (let j = 0; j < 3; j++) {
      d.fromBufferAttribute(p, i + j).normalize();
      const n1 = noise3(d.x * 1.8 + o, d.y * 1.8, d.z * 1.8), n2 = noise3(d.x * 4.5 + o, d.y * 4.5 + 3, d.z * 4.5);
      const k = 1 + (n1 - 0.5) * 0.45 + Math.max(0, n2 - 0.62) * spiky * 2;
      const pos = V3(ctr.x + d.x * R * k, ctr.y + d.y * R * k * sy, ctr.z + d.z * R * k);
      tri.push([pos, col(pos, d.clone())]);
    }
    B.tri(tri[0][0], tri[1][0], tri[2][0], tri[0][1], tri[1][1], tri[2][1]);
  }
  g.dispose();
}

const LEAF_PAL = [
  { dark: 0x1d4f26, mid: 0x3a8a34, light: 0x9fd055 },
  { dark: 0x24502a, mid: 0x4a9438, light: 0xbcd85a },
  { dark: 0x173f2a, mid: 0x2f7a3e, light: 0x7cc25a },
];
const FLOWER_PAL = [
  { petal: 0xe8385a, petal2: 0xf27a92, mid: 0xfff0a0 },   // Hibiskusrot
  { petal: 0xf28a2e, petal2: 0xf8b860, mid: 0x7a2a10 },   // Orange
  { petal: 0xf5d03a, petal2: 0xfff090, mid: 0xc8501a },   // Gelb
  { petal: 0xe86ab0, petal2: 0xf8a8d4, mid: 0xfff2a0 },   // Bougainvillea-Rosa
  { petal: 0xf6f2ea, petal2: 0xffffff, mid: 0xf2c230 },   // Frangipani-Weiß
];
// Blatt: spitze Raute, entlang der Mittelrippe gefaltet (2 Dreiecke), zeigt in Richtung dir
function leaf(B, at, dir, L, W, c0, c1) {
  const up = Math.abs(dir.y) > 0.9 ? V3(1, 0, 0) : V3(0, 1, 0);
  const side = new THREE.Vector3().crossVectors(dir, up).normalize().multiplyScalar(W);
  const nrm = new THREE.Vector3().crossVectors(side, dir).normalize();
  const tip = at.clone().addScaledVector(dir, L), mid = at.clone().addScaledVector(dir, L * 0.45).addScaledVector(nrm, -W * 0.35);
  B.tri(at, mid.clone().add(side), tip, c0, c1, c1); B.tri(at, tip, mid.clone().sub(side), c0, c1, c1);
}
// Blüte: fünf Blütenblätter um eine erhabene Mitte, Blickrichtung n
function flower(B, at, n, R, pal) {
  const up = Math.abs(n.y) > 0.9 ? V3(1, 0, 0) : V3(0, 1, 0);
  const u = new THREE.Vector3().crossVectors(n, up).normalize(), v = new THREE.Vector3().crossVectors(n, u);
  const p1 = C3(pal.petal), p2 = C3(pal.petal2), mc = C3(pal.mid);
  const P = (a, r, h) => at.clone().addScaledVector(u, Math.cos(a) * r).addScaledVector(v, Math.sin(a) * r).addScaledVector(n, h);
  for (let i = 0; i < 5; i++) {
    const a = i / 5 * Math.PI * 2;
    B.tri(P(a, R * 0.15, 0.02 * R), P(a - 0.62, R * 0.8, R * 0.12), P(a, R, R * 0.22), p1, p2, p2);
    B.tri(P(a, R * 0.15, 0.02 * R), P(a, R, R * 0.22), P(a + 0.62, R * 0.8, R * 0.12), p1, p2, p2);
  }
  B.tri(P(0, R * 0.28, R * 0.24), P(2.1, R * 0.28, R * 0.24), P(4.2, R * 0.28, R * 0.24), mc);
}

function bushParts(v, flowers) {
  const r = rng(4100 + v * 13 + (flowers ? 500 : 0)), body = new Tris(), leaves = new Tris(), c = new THREE.Color(), S = 0.75;
  const pal = LEAF_PAL[v % 3], dark = C3(pal.dark), mid = C3(pal.mid), light = C3(pal.light);
  const col = (p, d) => { c.copy(dark).lerp(mid, sstep(0, S * 1.1, p.y)).lerp(light, Math.pow(Math.max(0, d.y), 2) * 0.55); c.multiplyScalar(0.9 + noise3(p.x * 3, p.y * 3, p.z * 3) * 0.2); return c.clone(); };
  // Kern plus viele Laubbüschel auf seiner Oberfläche → unruhige, blättrige Silhouette
  const sx = 1.25 + r() * 0.35, core = V3(0, S * 0.36, 0), Rc = S * 0.4;
  const colC = (p, d) => col(p, d).multiplyScalar(0.8);
  blob(body, core, Rc, 0.8, v * 7, colC, 1, 0.3);
  const n = 14 + Math.floor(r() * 4), first = body.p.length;
  for (let i = 0; i < n; i++) {
    const a = i / n * 6.28 * 2.618 + r() * 0.5, el = i < 3 ? 1.1 + r() * 0.4 : -0.15 + r() * 1.1;
    const d = V3(Math.cos(a) * Math.cos(el) * sx, Math.sin(el) * 0.8, Math.sin(a) * Math.cos(el));
    const R = S * (0.15 + r() * 0.08), ctr = core.clone().addScaledVector(d, Rc * 0.95);
    ctr.y = Math.max(ctr.y, R * 0.6);
    const tk = 0.86 + r() * 0.28;
    blob(body, ctr, R, 0.85, v * 7 + i + 1, (p, dd) => col(p, dd).multiplyScalar(tk), 0, 0.3);
  }
  // Zweige am Fuß
  const bark = C3(0x4a3424);
  for (let i = 0; i < 4; i++) {
    const a = i / 4 * 6.28 + r(), b0 = V3(Math.cos(a) * 0.04, 0, Math.sin(a) * 0.04), b1 = V3(Math.cos(a) * S * 0.3, S * 0.3, Math.sin(a) * S * 0.3), s = V3(-Math.sin(a), 0, Math.cos(a)).multiplyScalar(0.022);
    body.tri(b0.clone().add(s), b0.clone().sub(s), b1, bark); body.tri(b0.clone().sub(s), b0.clone().add(s), b1, bark);
  }
  // Blätter: auf jedem zweiten bis dritten Oberflächendreieck sitzt ein Blatt, schräg nach außen und oben
  // (wie Schindeln) – das bricht die glatte Kugelform in Laub auf
  const lc = [[mid, mid.clone().lerp(light, 0.6)], [mid.clone().lerp(light, 0.3), light], [dark.clone().lerp(mid, 0.6), mid.clone().lerp(light, 0.2)]];
  const spots = [], P = body.p, e1 = new THREE.Vector3(), e2 = new THREE.Vector3();
  for (let i = first; i < P.length; i += 9) {
    const a = V3(P[i], P[i + 1], P[i + 2]), b = V3(P[i + 3], P[i + 4], P[i + 5]), c2 = V3(P[i + 6], P[i + 7], P[i + 8]);
    const n = new THREE.Vector3().crossVectors(e1.subVectors(b, a), e2.subVectors(c2, a)).normalize();
    if (n.y < -0.35 || a.y < S * 0.08) continue;
    spots.push([a.add(b).add(c2).multiplyScalar(1 / 3), n]);
  }
  const outer = spots.filter(([at, n]) => { const d = at.clone().sub(core); return d.length() > Rc * 1.12 && d.normalize().dot(n) > 0.35; });
  const pick = () => spots[Math.floor(r() * spots.length)], pickOut = () => outer[Math.floor(r() * outer.length)];
  const nLeaves = flowers ? 60 : 120;
  for (let i = 0; i < nLeaves; i++) {
    const [at, n] = pick(), cc = lc[i % 3];
    const tan = V3(r() - 0.5, 0.9, r() - 0.5).addScaledVector(n, -0.9).normalize();   // entlang der Oberfläche, eher nach oben
    const dir = tan.addScaledVector(n, 0.45 + r() * 0.3).normalize();
    const L = S * (0.12 + r() * 0.07);
    leaf(leaves, at.clone().addScaledVector(n, -L * 0.2), dir, L, L * 0.4, cc[0], cc[1]);
  }
  if (flowers) {
    const fp = FLOWER_PAL[(v + 1) % FLOWER_PAL.length];
    for (let i = 0; i < 17; i++) {   // Blütendolden aus je drei kleinen Blüten
      const [at, n] = pickOut(), d = n.clone().add(V3(0, 0.35, 0)).normalize();
      for (let k = 0; k < 3; k++) {
        const off = V3(r() - 0.5, r() - 0.5, r() - 0.5).multiplyScalar(S * 0.09);
        flower(leaves, at.clone().add(off).addScaledVector(n, S * 0.045), d.clone().add(off.clone().multiplyScalar(3)).normalize(), S * (0.035 + r() * 0.025), fp);
      }
    }
    const bud = C3(fp.petal).multiplyScalar(0.85);
    for (let i = 0; i < 4; i++) {   // Knospen
      const [at, n] = pick();
      blob(leaves, at.clone().addScaledVector(n, S * 0.03), S * 0.02, 1.4, 90 + i, () => bud, 0, 0);
    }
  }
  return { body: body.geo(), leaves: leaves.geo() };
}

export function createBush(seed = 1, size = 0.75, flowers = false) {
  const g = new THREE.Group(), v = seed % 6;
  const parts = natCached('busch' + v + flowers, () => bushParts(v, flowers)), k = size / 0.75;
  for (const geo of [parts.body, parts.leaves]) { const o = natPart(geo, natLeaf, k); o.rotation.y = seed * 2.4; g.add(o); }   // ein Material → ein Draw-Call
  bake(g);
  g.userData.name = flowers ? 'Blütenbusch' : 'Busch';
  return g;
}

export function createFern(seed = 2, size = 0.6) {
  const g = new THREE.Group(), r = rng(seed);
  for (let i = 0; i < 9; i++) {
    const f = new THREE.Mesh(frondGeometry(size * (0.8 + r() * 0.4), 0.9, false, 0.22), leafMat);
    f.rotation.order = 'YZX'; f.rotation.y = i / 9 * Math.PI * 2 + r() * 0.3; f.rotation.z = 0.55 + r() * 0.35;
    g.add(f);
  }
  bake(g);
  g.userData.name = 'Farn';
  return g;
}

// Grasbüschel: schmale, sich verjüngende Halme, die sich nach außen biegen (3 Abschnitte, Fuß dunkel, Spitze hell),
// mehrere Grüntöne, einzelne vergilbte Halme und ein paar Rispen mit Ährchen
function grassGeo(v) {
  const r = rng(6300 + v * 17), B = new Tris(), c = new THREE.Color(), H = 1;
  const greens = [[0x2f6a24, 0x8cc456], [0x3a7a2a, 0xa8d468], [0x24581e, 0x6aae40], [0x4a8a30, 0xc0dc78], [0x6a7a30, 0xd8d088]];
  const blade = (a, d, h, w, lean, base, tipC, bend = 1) => {
    const bx = Math.cos(a) * d, bz = Math.sin(a) * d, la = a + (r() - 0.5) * 0.9;
    const o = V3(Math.cos(la), 0, Math.sin(la)), side = V3(-o.z, 0, o.x).multiplyScalar(w), tw = (r() - 0.5) * 0.8;
    const P = s => V3(bx, h * (s - lean * 0.35 * s * s * bend), bz).addScaledVector(o, h * lean * s * s);
    const S = s => side.clone().multiplyScalar(1 - s * 0.85).applyAxisAngle(V3(0, 1, 0), tw * s);
    const ss = [0, 0.4, 0.75, 1], pts = ss.map(P), cols = ss.map(s => c.copy(base).lerp(tipC, Math.pow(s, 0.8)).clone());
    for (let i = 0; i < 2; i++) {
      const a0 = pts[i].clone().add(S(ss[i])), b0 = pts[i].clone().sub(S(ss[i])), a1 = pts[i + 1].clone().add(S(ss[i + 1])), b1 = pts[i + 1].clone().sub(S(ss[i + 1]));
      B.tri(a0, b0, b1, cols[i], cols[i], cols[i + 1]); B.tri(a0, b1, a1, cols[i], cols[i + 1], cols[i + 1]);
    }
    B.tri(pts[2].clone().add(S(0.75)), pts[2].clone().sub(S(0.75)), pts[3], cols[2], cols[2], cols[3]);
    return pts[3];
  };
  for (let i = 0; i < 19; i++) {
    const g = greens[i % 7 === 6 ? 4 : i % 4], a = r() * 6.28, d = Math.sqrt(r()) * 0.22 * H;
    blade(a, d, H * (0.55 + r() * 0.55) * (1 - d * 1.2), H * (0.035 + r() * 0.02), 0.25 + r() * 0.5 + d * 1.5, C3(g[0]), C3(g[1]));
  }
  // Rispen: dünner Halm mit hängenden Ährchen
  const stem = C3(0x7a8a3a), seed = C3(0xd8c47a), seed2 = C3(0xb89a58);
  for (let k = 0; k < 3; k++) {
    const a = k * 2.1 + r(), top = blade(a, 0.05 * H, H * (1.15 + r() * 0.3), H * 0.014, 0.18 + r() * 0.15, stem, C3(0xa8a050), 0.4);
    for (let j = 0; j < 4; j++) {
      const p = top.clone().add(V3(0, -j * 0.06 * H, 0)), aa = a + j * 1.9, dd = V3(Math.cos(aa), -0.5, Math.sin(aa)).normalize().multiplyScalar(0.09 * H);
      const sd = V3(-Math.sin(aa), 0, Math.cos(aa)).multiplyScalar(0.018 * H);
      B.tri(p.clone().add(sd), p.clone().sub(sd), p.clone().add(dd), seed, seed, seed2);
    }
  }
  return B.geo();
}
export function createGrass(seed = 3, size = 0.3) {
  const g = new THREE.Group(), v = seed % 6;
  const o = natPart(natCached('gras' + v, () => grassGeo(v)), natLeaf, size); o.rotation.y = seed * 1.7; g.add(o);
  bake(g);
  g.userData.name = 'Grasbüschel';
  return g;
}

export function createBanana(seed = 4, height = 1.6) {
  const g = new THREE.Group(), r = rng(seed), leaves = new THREE.Group();
  const stem = mesh(new THREE.CylinderGeometry(height * 0.06, height * 0.09, height * 0.6, 7), 0x7f9a3a); stem.position.y = height * 0.3; g.add(stem);
  for (let i = 0; i < 7; i++) {
    const L = height * (0.6 + r() * 0.25), geo = new THREE.PlaneGeometry(L, L * 0.32, 6, 2);
    geo.translate(L / 2, 0, 0);
    const p = geo.attributes.position;
    for (let k = 0; k < p.count; k++) { const u = p.getX(k) / L; p.setY(k, p.getY(k) * Math.sin(Math.PI * Math.min(1, u * 1.05 + 0.05))); p.setZ(k, -u * u * L * 0.5 + Math.abs(p.getY(k)) * 0.3); }
    geo.rotateX(-Math.PI / 2); geo.computeVertexNormals();
    const leaf = mesh(geo, mat(i % 2 ? 0x4aa83a : 0x3a9030, { side: THREE.DoubleSide }));
    leaf.position.y = height * 0.55; leaf.rotation.order = 'YZX'; leaf.rotation.y = i / 7 * Math.PI * 2 + r(); leaf.rotation.z = 0.9 + r() * 0.4;
    leaves.add(leaf);
  }
  for (let i = 0; i < 5; i++) { const b = mesh(new THREE.CapsuleGeometry(height * 0.02, height * 0.08, 2, 5), 0xd8d040); b.position.set(height * 0.07, height * (0.42 - i * 0.03), (i - 2) * height * 0.025); b.rotation.z = 0.4; g.add(b); }
  bake(g); bake(leaves); g.add(leaves);
  g.userData.name = 'Bananenstaude';
  g.userData.update = t => { leaves.rotation.y = Math.sin(t * 0.7 + seed) * 0.05; };
  return g;
}

/* ---------- Felsen ---------- */

const ROCK_PAL = [
  { base: 0x9a948a, dark: 0x6d675f, fresh: 0xbab4a6 },   // heller Küstengranit
  { base: 0x6e6b66, dark: 0x4a4744, fresh: 0x8f8b84 },   // dunkler Basalt
  { base: 0x8f8a7a, dark: 0x625c50, fresh: 0xb2ab98 },   // warmer, gelblicher Granit
  { base: 0x858a8c, dark: 0x5a5e60, fresh: 0xa8adb0 },   // kühler, grauer Stein
];
// Ein Felsbrocken: verformte Icosphäre, an zufälligen Kluftebenen abgeschnitten → flache Bruchflächen,
// Schichtung, frische (helle) Bruchkanten, Moos und Flechten oben
function rockPiece(B, seed, at, size, pal, { moss = 0.5, cuts = 5, detail = 2, squash = 0.7 } = {}) {
  const r = rng(seed), g = new THREE.IcosahedronGeometry(1, detail), p = g.attributes.position, o = seed * 3.7;
  const sx = 0.9 + r() * 0.4, sz = 0.85 + r() * 0.35, sy = squash * (0.85 + r() * 0.3);
  const planes = [];
  for (let i = 0; i < cuts; i++) {
    const a = r() * 6.28, el = i === 0 ? 1.2 + r() * 0.3 : (r() - 0.3) * 1.1;
    planes.push({ n: V3(Math.cos(a) * Math.cos(el), Math.sin(el), Math.sin(a) * Math.cos(el)), d: 0.6 + r() * 0.2 });
  }
  const base = C3(pal.base), dark = C3(pal.dark), fresh = C3(pal.fresh), mossC = C3(0x5d8a34), mossL = C3(0x86a84a), lichen = C3(0xa8ab84);
  const pos = [], d = new THREE.Vector3();
  for (let i = 0; i < p.count; i++) {
    d.fromBufferAttribute(p, i).normalize();
    const k = 1 + (noise3(d.x * 1.6 + o, d.y * 1.6, d.z * 1.6) - 0.5) * 0.35 + (noise3(d.x * 4 + o, d.y * 4, d.z * 4) - 0.5) * 0.08;
    const q = V3(d.x * k * sx, d.y * k, d.z * k * sz);
    for (const pl of planes) { const t = q.dot(pl.n); if (t > pl.d) q.addScaledVector(pl.n, -(t - pl.d)); }
    q.y *= sy; if (q.y < -0.18) q.y = -0.18 - (q.y + 0.18) * 0.15;
    pos.push(q.multiplyScalar(size).add(at));
  }
  const c = new THREE.Color(), e1 = new THREE.Vector3(), e2 = new THREE.Vector3(), fn = new THREE.Vector3(), ctr = new THREE.Vector3();
  for (let i = 0; i < pos.length; i += 3) {
    const a = pos[i], b = pos[i + 1], cc = pos[i + 2];
    fn.crossVectors(e1.subVectors(b, a), e2.subVectors(cc, a)).normalize();
    ctr.copy(a).add(b).add(cc).multiplyScalar(1 / 3);
    const lc = ctr.clone().sub(at).divideScalar(size);
    const nz = noise3(ctr.x * 1.3 / size + o, ctr.y * 1.3 / size, ctr.z * 1.3 / size);
    c.copy(base).lerp(dark, sstep(0.2, -0.6, fn.y) * 0.8);
    c.lerp(dark, Math.max(0, Math.sin(lc.y * 9 + nz * 3)) * 0.18);
    const nn = fn.clone(); nn.y /= sy;
    if (planes.some(pl => Math.abs(nn.normalize().dot(pl.n)) > 0.985)) c.lerp(fresh, 0.55);
    c.multiplyScalar(0.92 + h3(ctr.x, ctr.y, ctr.z) * 0.16);
    if (fn.y > 0.45 && moss > 0) {
      const m = sstep(0.45, 0.85, fn.y) * sstep(0.35, 0.6, nz + moss * 0.35);
      if (m > 0) c.lerp(nz > 0.6 ? mossL : (nz > 0.45 ? mossC : lichen), Math.min(0.9, m * 1.2));
    }
    B.tri(a, b, cc, c.clone());
  }
  g.dispose();
}
// Felsgruppe: Hauptbrocken, ein bis zwei Nachbarn und Splitter am Fuß
function rockGeo(v) {
  const r = rng(8500 + v * 19), B = new Tris(), pal = ROCK_PAL[v % 4];
  rockPiece(B, 8500 + v * 19, V3(0, 0.12, 0), 1, pal, { moss: 0.3 + (v % 3) * 0.25, cuts: 7 + (v % 3), squash: 0.8 + r() * 0.35 });
  const n = 1 + Math.floor(r() * 2);
  for (let i = 0; i < n; i++) {
    const a = r() * 6.28, d = 0.9 + r() * 0.35, s = 0.3 + r() * 0.22;
    rockPiece(B, 8600 + v * 19 + i, V3(Math.cos(a) * d, s * 0.1, Math.sin(a) * d), s, pal, { moss: 0.3, cuts: 5, detail: 1 });
  }
  for (let i = 0; i < 3; i++) {
    const a = r() * 6.28, d = 0.85 + r() * 0.6;
    rockPiece(B, 8700 + v * 19 + i, V3(Math.cos(a) * d, 0, Math.sin(a) * d), 0.08 + r() * 0.07, pal, { moss: 0, cuts: 2, detail: 0, squash: 0.6 });
  }
  return B.geo();
}
export function createRock(seed = 1, s = 0.6) {
  const g = new THREE.Group(), v = seed % 8;
  const o = natPart(natCached('fels' + v, () => rockGeo(v)), natSolid, s * 0.85); o.rotation.y = seed * 2.1; g.add(o);
  bake(g);
  g.userData.name = 'Felsen';
  return g;
}
