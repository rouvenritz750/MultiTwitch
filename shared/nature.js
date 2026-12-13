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
  const lean = height * (0.15 + r() * 0.22), dir = r() * Math.PI * 2;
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
  const n = 9, L = height * 0.48;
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

export function createBush(seed = 1, size = 0.75, flowers = false) {
  const g = new THREE.Group(), r = rng(seed);
  const greens = [0x3f9a34, 0x2f7f2c, 0x55b043];
  const n = 5 + Math.floor(r() * 3);
  for (let i = 0; i < n; i++) {
    const a = r() * Math.PI * 2, d = r() * size * 0.5, rad = size * (0.3 + r() * 0.25);
    const geo = new THREE.IcosahedronGeometry(rad, 1); const p = geo.attributes.position;
    for (let k = 0; k < p.count; k++) { const s = 1 + (r() - 0.5) * 0.25; p.setXYZ(k, p.getX(k) * s, p.getY(k) * s * 0.8, p.getZ(k) * s); }
    geo.computeVertexNormals();
    const b = mesh(geo, greens[i % 3]); b.position.set(Math.cos(a) * d, rad * 0.75 + r() * size * 0.15, Math.sin(a) * d); g.add(b);
  }
  if (flowers) {
    const cols = [0xe23a5a, 0xf28a2e, 0xf5d03a, 0xe86ab0];
    const fc = cols[seed % 4];
    for (let i = 0; i < 14; i++) {
      const a = r() * Math.PI * 2, el = r() * 1.2;
      const f = mesh(new THREE.OctahedronGeometry(size * 0.07), fc);
      f.position.set(Math.cos(a) * Math.cos(el) * size * 0.55, size * 0.45 + Math.sin(el) * size * 0.45, Math.sin(a) * Math.cos(el) * size * 0.55); g.add(f);
      const dot = mesh(new THREE.SphereGeometry(size * 0.025, 4, 3), 0xfff2a0); dot.position.copy(f.position).multiplyScalar(1.04); g.add(dot);
    }
  }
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

export function createGrass(seed = 3, size = 0.3) {
  const g = new THREE.Group(), r = rng(seed);
  for (let i = 0; i < 9; i++) {
    const b = mesh(new THREE.ConeGeometry(size * 0.06, size * (0.7 + r() * 0.6), 3), tint(i % 2 ? 0x5fae42 : 0x7cc24e, r, 0.15));
    const a = r() * Math.PI * 2, d = r() * size * 0.35;
    b.position.set(Math.cos(a) * d, size * 0.4, Math.sin(a) * d); b.rotation.set((r() - 0.5) * 0.6, 0, (r() - 0.5) * 0.6); g.add(b);
  }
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

export function createRock(seed = 1, s = 0.6) {
  const g = new THREE.Group(), r = rng(seed);
  const n = 1 + Math.floor(r() * 3);
  for (let i = 0; i < n; i++) {
    const geo = new THREE.DodecahedronGeometry(s * (i ? 0.5 + r() * 0.3 : 1), 0); const p = geo.attributes.position;
    for (let k = 0; k < p.count; k++) p.setXYZ(k, p.getX(k) * (0.8 + r() * 0.4), p.getY(k) * (0.55 + r() * 0.3), p.getZ(k) * (0.8 + r() * 0.4));
    geo.computeVertexNormals();
    const m = mesh(geo, tint(r() > 0.5 ? 0x9a948a : 0x7a756d, r, 0.12));
    m.position.set(i ? (r() - 0.5) * s * 1.8 : 0, s * 0.3, i ? (r() - 0.5) * s * 1.8 : 0); m.rotation.y = r() * 6;
    g.add(m);
  }
  if (r() > 0.5) { const moss = mesh(new THREE.IcosahedronGeometry(s * 0.35, 0), 0x5f9a3a); moss.scale.y = 0.3; moss.position.set(0, s * 0.75, 0); g.add(moss); }
  bake(g);
  g.userData.name = 'Felsen';
  return g;
}
