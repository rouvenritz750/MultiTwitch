// Weitere Inseln rund um die Heimatinsel. Jede Insel liegt auf demselben globalen Bauraster
// (Feld i, j → Welt i·3, j·3) wie die Heimatinsel, damit Wege und Gebäude überall gleich funktionieren.
import * as THREE from 'three';
import { rng, fbm } from './kit.js';
import { ISLAND } from './models.js';
import { createPalm, createBroadleafTree, createBush, createFern, createGrass, createBanana, createRock } from './nature.js';
import { createDock } from './buildings.js';

// Lage, Größe und Eigenschaften der Inseln (Mittelpunkt in Rasterfeldern)
export const ISLES = [
  { id: 0, name: 'Schädelbucht', home: true, ci: 0, cj: 0 },
  { id: 1, name: 'Palmenatoll', ci: 51, cj: 7, r: 30, seed: 11, lvl: 7, cost: { gold: 1500, holz: 600 }, bonus: { holz: 1.3 }, info: 'Dichter Wald: +30 % Holz', strength: 8 },
  { id: 2, name: 'Rumfelsen', ci: -9, cj: 53, r: 31, seed: 23, lvl: 9, cost: { gold: 3000, holz: 1200, rum: 150 }, bonus: { rum: 1.4 }, info: 'Zuckerrohr: +40 % Rum', hill: 0.7, strength: 12 },
  { id: 3, name: 'Goldsand', ci: -53, cj: -14, r: 33, seed: 37, lvl: 11, cost: { gold: 5000, holz: 2000, rum: 300 }, bonus: { gold: 1.3 }, info: 'Reiche Händler: +30 % Gold', strength: 16 },
  { id: 4, name: 'Kronfeste', navy: true, ci: 30, cj: -52, r: 27, seed: 49, info: 'Hauptquartier der Kronmarine', strength: 40 },
];

// Kartenversion: Version 2 hat eine größere Heimatinsel, die anderen Inseln liegen weiter draußen.
// Alte Spielstände verschieben Gebäude und Wege auf den Außeninseln mit ihrer Insel.
export const MAP_VERSION = 2;
const OLD_CENTERS = { 1: [41, 6], 2: [-8, 45], 3: [-45, -12], 4: [27, -47] };
export function moveOldIsleCells(list) {
  for (const o of list || []) for (const d of ISLES) {
    const old = OLD_CENTERS[d.id]; if (!old) continue;
    const R = Math.ceil(d.r * 1.25 / ISLAND.cell) + 1;
    if (Math.abs(o.i - old[0]) <= R && Math.abs(o.j - old[1]) <= R) { o.i += d.ci - old[0]; o.j += d.cj - old[1]; break; }
  }
}

const smooth = (a, b, t) => { t = Math.min(1, Math.max(0, (t - a) / (b - a))); return t * t * (3 - 2 * t); };

export function outerShape(def, lx, lz) {
  const len = Math.hypot(lx, lz);
  return 1 - len / def.r + fbm(lx * 0.05 + def.seed, lz * 0.05, def.seed, 4) * 0.22;
}
export function outerHeight(def, lx, lz) {
  const t = outerShape(def, lx, lz);
  let h = t < 0 ? Math.max(-14, t * 24) : smooth(0, 0.08, t) * ISLAND.plateau;
  if (def.hill && t > 0) {
    const k = Math.max(0, 1 - Math.hypot(lx - def.r * 0.42, lz + def.r * 0.4) / (def.r * 0.26));
    if (k > 0) h += k * k * (3 - 2 * k) * 9 * def.hill * (0.8 + 0.4 * fbm(lx * 0.2, lz * 0.2, def.seed + 3, 3)) * smooth(0, 0.2, t);
  }
  const edge = Math.max(Math.abs(lx), Math.abs(lz)) / (def.r * 1.35);
  if (edge > 0.85) h = THREE.MathUtils.lerp(h, -14, smooth(0.85, 1, edge));
  return h;
}

// Hafen: Küstenpunkt in Richtung Heimatinsel
function harborOf(def, cx, cz) {
  const a = Math.atan2(-cz, -cx);
  let lo = 0, hi = def.r * 1.4;
  for (let k = 0; k < 18; k++) { const m = (lo + hi) / 2; outerShape(def, Math.cos(a) * m, Math.sin(a) * m) > 0.05 ? lo = m : hi = m; }
  return { lx: Math.cos(a) * hi, lz: Math.sin(a) * hi, a };
}

export function createOuterIsland(def, { decor = true } = {}) {
  const cs = ISLAND.cell, cx = def.ci * cs, cz = def.cj * cs;
  const g = new THREE.Group(); g.position.set(cx, 0, cz);
  const size = def.r * 2.7, seg = Math.round(size * 1.3);
  const geo0 = new THREE.PlaneGeometry(size, size, seg, seg); geo0.rotateX(-Math.PI / 2);
  const p = geo0.attributes.position;
  for (let i = 0; i < p.count; i++) p.setY(i, outerHeight(def, p.getX(i), p.getZ(i)));
  const geo = geo0.toNonIndexed(); geo.computeVertexNormals();
  const pos = geo.attributes.position, nrm = geo.attributes.normal, col = new Float32Array(pos.count * 3), c = new THREE.Color();
  const pal = def.navy ? { g1: 0x7cb85a, g2: 0x6aa64c } : def.bonus?.gold ? { g1: 0x8cc35a, g2: 0x7cb34c } : { g1: 0x6fbf4a, g2: 0x5fac42 };
  for (let f = 0; f < pos.count; f += 3) {
    let y = 0, x = 0, z = 0;
    for (let k = 0; k < 3; k++) { y += pos.getY(f + k); x += pos.getX(f + k); z += pos.getZ(f + k); }
    y /= 3; x /= 3; z /= 3;
    const slope = 1 - nrm.getY(f), n = fbm(x * 0.3, z * 0.3, def.seed, 2);
    if (y < -0.2) c.set(0xd8c08a).lerp(new THREE.Color(0x157a90), Math.min(1, -y / 7));
    else if (y < 0.15) c.set(0xc9ae74);
    else if (y < 0.85) c.set(def.bonus?.gold ? 0xf5dd96 : 0xf0d9a0);
    else if (slope > 0.35 || y > 5) c.set(n > 0 ? 0x8b8478 : 0x6b655c);
    else c.set(n > 0.05 ? pal.g1 : pal.g2);
    for (let k = 0; k < 3; k++) col.set([c.r, c.g, c.b], (f + k) * 3);
  }
  geo.setAttribute('color', new THREE.BufferAttribute(col, 3));
  const terrain = new THREE.Mesh(geo, new THREE.MeshStandardMaterial({ vertexColors: true, flatShading: true, roughness: 0.95 }));
  terrain.receiveShadow = true; terrain.castShadow = true; terrain.name = 'terrain'; terrain.userData.isl = def.id;
  g.add(terrain);

  // Schaumring
  const pts = [];
  for (let a = 0; a < Math.PI * 2; a += 0.03) {
    let lo = 0, hi = def.r * 1.4;
    for (let k = 0; k < 16; k++) { const m = (lo + hi) / 2; outerHeight(def, Math.cos(a) * m, Math.sin(a) * m) > 0.12 ? lo = m : hi = m; }
    pts.push(new THREE.Vector3(Math.cos(a) * hi, 0.18, Math.sin(a) * hi));
  }
  const fg = new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts, true), 240, 0.22, 4, true); fg.scale(1, 0.2, 1);
  const foam = new THREE.Mesh(fg, new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.5 }));
  foam.userData.update = t => { foam.material.opacity = 0.35 + Math.sin(t * 1.6 + def.seed) * 0.2; };
  g.add(foam);

  // Bauplätze (globale Rasterindizes)
  const harbor = harborOf(def, cx, cz);
  const cells = [];
  const R = Math.ceil(def.r * 1.25 / cs) + 1;
  for (let di = -R; di <= R; di++) for (let dj = -R; dj <= R; dj++) {
    const lx = di * cs, lz = dj * cs;
    let ok = true;
    for (const [dx, dz] of [[0, 0], [-1.6, -1.6], [1.6, -1.6], [-1.6, 1.6], [1.6, 1.6]]) {
      const h = outerHeight(def, lx + dx, lz + dz);
      if (outerShape(def, lx + dx, lz + dz) < 0.1 || Math.abs(h - ISLAND.plateau) > 0.05) { ok = false; break; }
    }
    if (Math.hypot(lx - harbor.lx, lz - harbor.lz) < 5.5) ok = false;
    if (ok) cells.push({ i: def.ci + di, j: def.cj + dj, x: cx + lx, z: cz + lz, isl: def.id });
  }

  // Steg am Hafen
  const dock = createDock();
  dock.position.set(harbor.lx - Math.cos(harbor.a) * 0.5, 0.25, harbor.lz - Math.sin(harbor.a) * 0.5);
  dock.rotation.y = -harbor.a - Math.PI / 2 + Math.PI;
  g.add(dock);

  if (decor) {
    const r = rng(def.seed * 7 + 1);
    const near = (lx, lz, m = 2.1) => cells.some(cc => Math.abs(cc.x - cx - lx) < m && Math.abs(cc.z - cz - lz) < m);
    const spot = (minT, maxT, maxH = 99) => {
      for (let k = 0; k < 50; k++) {
        const a = r() * Math.PI * 2, d = r() * def.r * 1.1, x = Math.cos(a) * d, z = Math.sin(a) * d;
        const t = outerShape(def, x, z), h = outerHeight(def, x, z);
        if (t < minT || t > maxT || h > maxH || h < 0.2 || near(x, z) || Math.hypot(x - harbor.lx, z - harbor.lz) < 5) continue;
        return { x, z, h };
      }
      return null;
    };
    const put = (o, s, sink = 0.05) => { if (!s) return; o.position.set(s.x, s.h - sink, s.z); o.rotation.y = r() * 6.28; g.add(o); };
    const k = def.r / 24, wood = def.bonus?.holz ? 1.8 : 1;
    for (let i = 0; i < 26 * k * wood; i++) put(createPalm(def.seed * 10 + i, 4.4 + r() * 1.8), spot(0.02, 0.3, 3));
    for (let i = 0; i < 6 * k * wood; i++) put(createBroadleafTree(def.seed * 10 + 50 + i, 3.6 + r() * 1.3), spot(0.18, 1, 5));
    for (let i = 0; i < 8 * k; i++) put(createBanana(def.seed + 400 + i, 1.3 + r() * 0.5), spot(0.12, 1, 4));
    for (let i = 0; i < 24 * k; i++) put(createBush(def.seed + 500 + i, 0.6 + r() * 0.5, r() > 0.6), spot(0.08, 1, 6));
    for (let i = 0; i < 14 * k; i++) put(createFern(def.seed + 600 + i, 0.5 + r() * 0.3), spot(0.12, 1, 7));
    for (let i = 0; i < 40 * k; i++) put(createGrass(def.seed + 700 + i, 0.25 + r() * 0.2), spot(0.06, 1, 7), 0.02);
    for (let i = 0; i < 10 * k; i++) put(createRock(def.seed + 800 + i, 0.4 + r() * 0.8), spot(0.0, 0.14, 2), 0.15);
    if (def.hill) for (let i = 0; i < 10; i++) put(createRock(def.seed + 900 + i, 0.7 + r() * 1.2), spot(0.4, 1, 99), 0.2);
  }
  const updaters = [];
  g.traverse(o => o !== g && o.userData.update && updaters.push(o.userData.update));
  g.userData.update = t => updaters.forEach(u => u(t));
  g.userData.name = def.name;
  g.userData.cells = cells;
  g.userData.center = new THREE.Vector3(cx, 0, cz);
  g.userData.harbor = new THREE.Vector3(cx + harbor.lx, 0, cz + harbor.lz);
  return g;
}
