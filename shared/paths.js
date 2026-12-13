// Wege-Kacheln für das 3×3-Raster. Die Maske gibt an, zu welchen Nachbarn verbunden wird:
// 1 = Nord (−z), 2 = Ost (+x), 4 = Süd (+z), 8 = West (−x).
import * as THREE from 'three';
import { box, mesh, rng, tint, W, bake } from './kit.js';

export const PATH_TYPES = {
  dirt:  { name: 'Trampelpfad',    bonus: 0.15, speed: 1.6, lvl: 1, cost: { gold: 5 },             info: '−15 % Transportzeit' },
  plank: { name: 'Holzbohlenweg',  bonus: 0.30, speed: 2.4, lvl: 2, cost: { gold: 5, holz: 6 },    info: '−30 % Transportzeit' },
  stone: { name: 'Pflasterstraße', bonus: 0.45, speed: 3.4, lvl: 3, cost: { gold: 25 },            info: '−45 % Transportzeit' },
};
export const PATH_ORDER = ['dirt', 'plank', 'stone'];

const DIRS = [[1, 0, -1], [2, 1, 0], [4, 0, 1], [8, -1, 0]]; // bit, dx, dz
const PW = 1.2, HALF = 1.5;

// Rechtecke der Kachel: Mitte + Arme
function rects(mask) {
  const h = PW / 2, list = [{ x0: -h, x1: h, z0: -h, z1: h, dir: null }];
  for (const [bit, dx, dz] of DIRS) if (mask & bit) {
    if (dx) list.push({ x0: dx > 0 ? h : -HALF, x1: dx > 0 ? HALF : -h, z0: -h, z1: h, dir: 'x' });
    else list.push({ x0: -h, x1: h, z0: dz > 0 ? h : -HALF, z1: dz > 0 ? HALF : -h, dir: 'z' });
  }
  return list;
}
// offene Kanten der Mitte (für Bordsteine/Randbalken)
function edges(mask) {
  const h = PW / 2, e = [];
  for (const [bit, dx, dz] of DIRS) if (!(mask & bit)) e.push(dx ? { x: dx * h, z: 0, along: 'z', len: PW } : { x: 0, z: dz * h, along: 'x', len: PW });
  for (const [bit, dx, dz] of DIRS) if (mask & bit) {
    const len = HALF - h, mid = h + len / 2;
    if (dx) for (const s of [-1, 1]) e.push({ x: dx * mid, z: s * h, along: 'x', len });
    else for (const s of [-1, 1]) e.push({ x: s * h, z: dz * mid, along: 'z', len });
  }
  return e;
}

function dirt(g, mask, r) {
  for (const q of rects(mask)) {
    g.add(box(q.x1 - q.x0 + 0.12, 0.04, q.z1 - q.z0 + 0.12, tint(0xa98a5c, r, 0.06), (q.x0 + q.x1) / 2, 0.02, (q.z0 + q.z1) / 2));
    // Fahrspuren
    if (q.dir) for (const s of [-0.25, 0.25]) {
      const rut = q.dir === 'x' ? box(q.x1 - q.x0, 0.01, 0.1, 0x8a6e46, (q.x0 + q.x1) / 2, 0.045, s) : box(0.1, 0.01, q.z1 - q.z0, 0x8a6e46, s, 0.045, (q.z0 + q.z1) / 2);
      g.add(rut);
    }
  }
  for (const s of [-0.25, 0.25]) { g.add(box(0.1, 0.01, 0.6, 0x8a6e46, s, 0.045, 0)); }
  // ausgefranster Rand & Kiesel
  for (const e of edges(mask)) for (let t = -e.len / 2; t < e.len / 2; t += 0.22) {
    const x = e.x + (e.along === 'x' ? t : 0), z = e.z + (e.along === 'z' ? t : 0);
    const tuft = mesh(new THREE.ConeGeometry(0.05, 0.12 + r() * 0.1, 3), tint(0x6fae45, r, 0.2)); tuft.position.set(x + (r() - 0.5) * 0.1, 0.06, z + (r() - 0.5) * 0.1); g.add(tuft);
  }
  for (let i = 0; i < 10; i++) { const p = mesh(new THREE.DodecahedronGeometry(0.03 + r() * 0.03, 0), tint(0x8f8a80, r, 0.2)); p.position.set((r() - 0.5) * PW, 0.05, (r() - 0.5) * PW); g.add(p); }
}

function plank(g, mask, r) {
  const y = 0.1;
  for (const q of rects(mask)) {
    const alongX = q.dir === 'x';
    const len = alongX ? q.x1 - q.x0 : q.z1 - q.z0;
    const n = Math.max(1, Math.round(len / 0.17));
    for (let i = 0; i < n; i++) {
      const t = (alongX ? q.x0 : q.z0) + (i + 0.5) * len / n;
      const b = alongX ? box(0.15, 0.05, PW + 0.1 + (r() - 0.5) * 0.06, tint(W.pale, r, 0.25), t, y, (r() - 0.5) * 0.02)
        : box(PW + 0.1 + (r() - 0.5) * 0.06, 0.05, 0.15, tint(W.pale, r, 0.25), (r() - 0.5) * 0.02, y, t);
      if (!q.dir) { b.position.x = (q.x0 + q.x1) / 2; }
      g.add(b);
    }
  }
  // Randbalken & Pfosten
  for (const e of edges(mask)) {
    g.add(e.along === 'x' ? box(e.len, 0.08, 0.08, W.dark, e.x, y - 0.06, e.z) : box(0.08, 0.08, e.len, W.dark, e.x, y - 0.06, e.z));
    g.add(box(0.09, 0.12, 0.09, W.dark, e.x, 0.04, e.z));
  }
  for (const e of edges(mask)) if (r() > 0.6) {
    const n = mesh(new THREE.ConeGeometry(0.04, 0.1, 3), 0x6fae45); n.position.set(e.x * 1.1, 0.05, e.z * 1.1); g.add(n);
  }
}

function stone(g, mask, r) {
  const S = 0.17;
  g.add(box(0.01, 0.01, 0.01, 0x777777)); // Platzhalter, damit die Gruppe nie leer ist
  for (const q of rects(mask)) {
    g.add(box(q.x1 - q.x0, 0.05, q.z1 - q.z0, 0x6a655d, (q.x0 + q.x1) / 2, 0.025, (q.z0 + q.z1) / 2));
    for (let x = q.x0 + S / 2; x < q.x1 - 0.02; x += S) for (let z = q.z0 + S / 2; z < q.z1 - 0.02; z += S) {
      const off = (Math.round((q.dir === 'x' ? x : z) / S) % 2) * S * 0.5;
      const xx = q.dir === 'x' ? x : x, zz = q.dir === 'x' ? z + (off ? 0 : 0) : z;
      const c = box(S - 0.03 + (r() - 0.5) * 0.02, 0.05, S - 0.03 + (r() - 0.5) * 0.02, tint(r() > 0.5 ? 0xa8a296 : 0x938d82, r, 0.12), xx, 0.06 + r() * 0.01, zz);
      c.rotation.y = (r() - 0.5) * 0.15; g.add(c);
    }
  }
  for (const e of edges(mask)) {
    const n = Math.max(1, Math.round(e.len / 0.3));
    for (let i = 0; i < n; i++) {
      const t = -e.len / 2 + (i + 0.5) * e.len / n;
      g.add(e.along === 'x' ? box(e.len / n - 0.02, 0.1, 0.1, tint(0xc2bcae, r, 0.1), e.x + t, 0.07, e.z) : box(0.1, 0.1, e.len / n - 0.02, tint(0xc2bcae, r, 0.1), e.x, 0.07, e.z + t));
    }
  }
}

export function createPathTile(type = 'dirt', mask = 0, seed = 1) {
  const g = new THREE.Group(), r = rng(seed * 31 + mask);
  ({ dirt, plank, stone })[type](g, mask, r);
  g.traverse(o => { if (o.isMesh) o.castShadow = false; });
  bake(g);
  g.traverse(o => { if (o.isMesh) o.castShadow = false; });
  g.userData.name = PATH_TYPES[type].name;
  return g;
}

// Musterstück für den Testraum: Kreuzung auf Rasen
export function createPathSample(type) {
  const g = new THREE.Group();
  g.add(box(3, 0.08, 3, 0x6fbf4a, 0, -0.04, 0));
  const t = createPathTile(type, 15, 3); g.add(t);
  g.userData.name = PATH_TYPES[type].name;
  return g;
}
