// Welt: Inseln, Bodenhöhe, abbaubare Rohstoffe (Treffer, Umfallen, Nachwachsen) und Tag/Nacht.
import * as THREE from 'three';
import { G } from './ctx.js';
import { createIsland, createSky, addLights, ISLAND, islandShape, islandHeight, rng, fbm } from '../shared/models.js';
import { ISLES, createOuterIsland, outerShape, outerHeight } from '../shared/islands.js';
import { createLighthouse, createDock } from '../shared/buildings.js';
import { createNavyFort, createNavyFrigate, createShipOfLine } from '../shared/navy.js';
import { effectsFor } from '../shared/anim.js';
import { NODES } from './data.js';
import { createNode, WIND, meadowParts } from './models.js';

export const KRON = ISLES.find(d => d.navy);
const HALF = ISLAND.size / 2;

/* ---------- Bodenhöhe (analytisch, wie das Gelände selbst) ---------- */

export function groundAt(x, z) {
  let h = Math.abs(x) < HALF && Math.abs(z) < HALF ? islandHeight(x, z) : -14;
  for (const d of ISLES) {
    if (d.home) continue;
    const lx = x - d.ci * ISLAND.cell, lz = z - d.cj * ISLAND.cell, R = d.r * 1.35;
    if (Math.abs(lx) < R && Math.abs(lz) < R) h = Math.max(h, outerHeight(d, lx, lz));
  }
  // Stege sind begehbar
  for (const info of G.isles || []) {
    const dx = x - info.dock.x, dz = z - info.dock.z, along = dx * info.dir.x + dz * info.dir.z, side = Math.abs(dx * info.dir.z - dz * info.dir.x);
    if (along > -0.5 && along < 6.2 && (side < 0.65 || (along > 5 && side < 1.6))) h = Math.max(h, 0.82);
  }
  return h;
}
// Auf welcher Insel liegt ein Punkt? (-1 = offene See)
export function isleAt(x, z) {
  for (const info of G.isles) if (Math.hypot(x - info.center.x, z - info.center.z) < info.R) return info.def.id;
  return -1;
}

/* ---------- Szene ---------- */

export function buildWorld() {
  const scene = G.scene;
  G.sky = createSky(); scene.add(G.sky);
  G.sun = addLights(scene, { shadowSize: 34 }); scene.add(G.sun.target);
  G.sun.shadow.camera.far = 160;
  G.hemi = scene.children.find(o => o.isHemisphereLight);
  scene.fog = new THREE.Fog(0xcfeefa, 140, 420);

  const home = createIsland({ decor: false });
  scene.add(home);
  const outer = ISLES.filter(d => !d.home).map(d => { const g = createOuterIsland(d, { decor: false }); scene.add(g); return g; });
  G.updaters = [t => home.userData.update(t), ...outer.map(g => t => g.userData.update(t))];

  // Inseln mit Hafen und Steg
  G.isles = ISLES.map((d, k) => {
    if (d.home) return { def: d, center: new THREE.Vector3(0, 0, 0), R: ISLAND.reach, dock: new THREE.Vector3(ISLAND.harbor.x, 0, ISLAND.harbor.z - 4), dir: new THREE.Vector3(0, 0, 1), group: home };
    const g = outer[k - 1], c = g.userData.center, h = g.userData.harbor, dir = h.clone().sub(c).setY(0).normalize();
    return { def: d, center: c, R: d.r * 1.15 + 3, dock: h.clone().addScaledVector(dir, -0.5), dir, group: g };
  });
  // Heimatinsel: Steg, Leuchtturm
  const dock = createDock(); dock.position.set(ISLAND.harbor.x, 0.25, ISLAND.harbor.z - 4); home.add(dock);
  let best = null;
  for (let a = 0; a < Math.PI * 2; a += 0.05) for (let d = ISLAND.reach; d > 10; d -= 0.5) {
    const x = Math.cos(a) * d, z = Math.sin(a) * d;
    if (islandShape(x, z) > 0.06) { if (!best || d > best.d) best = { x, z, d }; break; }
  }
  if (best) { const lh = createLighthouse(); lh.position.set(best.x, islandHeight(best.x, best.z), best.z); home.add(lh); G.updaters.push(t => lh.userData.update(t)); G.lighthouse = lh; }

  // Kronfeste: Festung und Schiffe der Kronmarine (nicht betretbar)
  const kinfo = G.isles[KRON.id];
  const fort = createNavyFort(); fort.position.set(kinfo.center.x, ISLAND.plateau, kinfo.center.z);
  fort.rotation.y = Math.atan2(kinfo.dock.x - fort.position.x, kinfo.dock.z - fort.position.z);
  scene.add(fort); G.updaters.push(t => fort.userData.update?.(t));
  const line = createShipOfLine(), lw = new THREE.Group(); lw.add(line); scene.add(lw);
  lw.position.copy(kinfo.dock).addScaledVector(kinfo.dir, 14).setY(0.1); lw.rotation.y = Math.atan2(-kinfo.dir.z, kinfo.dir.x) + Math.PI / 2;
  G.updaters.push(t => line.userData.update?.(t));
  const frig = createNavyFrigate(), fw = new THREE.Group(); fw.add(frig); scene.add(fw);
  G.updaters.push(t => {
    const a = t * 0.03, R = KRON.r * 1.4 + 10;
    fw.position.set(kinfo.center.x + Math.cos(a) * R, 0.1, kinfo.center.z + Math.sin(a) * R); fw.rotation.y = -a - Math.PI / 2;
    frig.userData.update?.(t);
  });

  spawnNodes();
  paintGround(home, outer);
  plantMeadow();
  G.updaters.push(t => { WIND.value = t; meadowLod(); });
  setupNight();
}

/* ---------- Boden und Wiese ---------- */

// Qualitätsstufe der Wiese: am Handy (Touch oder kleiner Bildschirm) weniger Gras und Blumen.
// Überschreiben: ?natur=hoch|niedrig oder localStorage 'piraten-natur'
export const QUALITY = (() => {
  try {
    const q = new URLSearchParams(location.search).get('natur') || localStorage.getItem('piraten-natur');
    if (q === 'hoch' || q === 'niedrig') return q;
  } catch {}
  const touch = !!window.matchMedia?.('(pointer: coarse)')?.matches, small = Math.min(innerWidth, innerHeight) < 600;
  return touch || small ? 'niedrig' : 'hoch';
})();
G.natur = { quality: QUALITY };
const DENS = QUALITY === 'niedrig' ? { grass: 0.4, flower: 0.5, pebble: 0.5, lod: 46 } : { grass: 1, flower: 1, pebble: 1, lod: 64 };

const sstep = (a, b, t) => { t = Math.min(1, Math.max(0, (t - a) / (b - a))); return t * t * (3 - 2 * t); };
const col = h => new THREE.Color(h);
const GC = {
  sand: col(0xefd8a2), sandGold: col(0xf5dd96), sandDark: col(0xd9bd86), sandWet: col(0xc4a670), shore: col(0xb5bb6c),
  g1: col(0x4c9638), g2: col(0x68b446), g3: col(0x86c552), dry: col(0xb3b95e), mount: col(0x8a9a58),
  earth: col(0x9a7a52), earth2: col(0xb39468), rock: col(0x8b8478), rock2: col(0x6b655c), seabed: col(0xd8c08a), deep: col(0x157a90),
  forest: col(0x3e6e2c), litter: col(0x7a6a3a), gravel: col(0x938b7c),
};
const CAMP = new THREE.Vector3(ISLAND.harbor.x, 0, ISLAND.harbor.z - 12), DOCK0 = new THREE.Vector3(ISLAND.harbor.x, 0, ISLAND.harbor.z - 4.5);
const sandLine = (x, z) => 0.8 + fbm(x * 0.09, z * 0.09, 31, 2) * 0.35;
// Trampelerde: Platz ums Startlager und ein Pfad zum Steg (nur Heimatinsel)
function earthAt(x, z) {
  const n = fbm(x * 0.25, z * 0.25, 61, 2);
  const camp = 1 - sstep(2.6, 4.4, Math.hypot(x - CAMP.x, z - CAMP.z) + n * 1.6);
  const t = Math.min(1, Math.max(0, (z - CAMP.z) / (DOCK0.z - CAMP.z)));
  const px = CAMP.x + Math.sin(t * 3.3) * 0.9, pz = CAMP.z + t * (DOCK0.z - CAMP.z);
  const path = 1 - sstep(0.55, 1.15, Math.hypot(x - px, z - pz) + n * 0.5);
  return Math.max(camp, path);
}
function groundColor(out, x, y, z, slope, o) {
  if (y < -0.2) return out.copy(GC.seabed).lerp(GC.deep, Math.min(1, -y / 7));
  const n1 = fbm(x * 0.035, z * 0.035, 41, 3), n2 = fbm(x * 0.13, z * 0.13, 42, 2), n3 = fbm(x * 0.55, z * 0.55, 43, 1);
  const sand = tA.copy(o.sand).lerp(GC.sandDark, Math.max(0, n3) * 0.6).lerp(GC.sandWet, sstep(0.4, 0.05, y));
  const grass = tB.copy(GC.g1).lerp(GC.g2, sstep(-0.35, 0.05, n1)).lerp(GC.g3, sstep(0.1, 0.45, n1) * 0.7);
  grass.lerp(GC.dry, sstep(0.12, 0.42, n2 + n1 * 0.35) * 0.75);
  grass.lerp(GC.mount, sstep(2.5, 7, y) * 0.6);
  if (o.tint) grass.lerp(o.tint, 0.25);
  grass.multiplyScalar(0.96 + n3 * 0.08);
  const sl = sandLine(x, z), t = sstep(sl - 0.06, sl + 0.32, y + n3 * 0.14);
  if (t < 0.5) out.copy(sand).lerp(GC.shore, t * 2); else out.copy(GC.shore).lerp(grass, (t - 0.5) * 2);
  if (o.home) { const e = earthAt(x, z); if (e > 0) out.lerp(e > 0.6 && n3 > 0.1 ? GC.earth2 : GC.earth, e * 0.92); }
  const rk = sstep(0.26, 0.42, slope + n3 * 0.06) * (y > 0.5 ? 1 : 0);
  if (rk > 0) out.lerp(n2 > 0 ? GC.rock : GC.rock2, rk);
  return out;
}
const tA = new THREE.Color(), tB = new THREE.Color();

// Rasterliste der Rohstoffe für schnelle Nachbarsuche
const BUCK = 4;
function nodeGrid() {
  const m = new Map();
  for (const n of G.nodes) { const k = Math.floor(n.x / BUCK) + ',' + Math.floor(n.z / BUCK); (m.get(k) || m.set(k, []).get(k)).push(n); }
  return (x, z, fn) => { const i0 = Math.floor(x / BUCK), j0 = Math.floor(z / BUCK); for (let i = i0 - 1; i <= i0 + 1; i++) for (let j = j0 - 1; j <= j0 + 1; j++) { const l = m.get(i + ',' + j); if (l) for (const n of l) fn(n); } };
}

// Gelände neu einfärben: Grüntöne mit Rauschen, trockene Stellen, ausgefranster Sandrand, Trampelerde,
// dunkler Waldboden unter Laubbäumen, Kies um Felsen. Pro Fläche eine kleine Helligkeitsstreuung (Low-Poly-Facetten).
function paintGround(home, outer) {
  const near = nodeGrid(), c = new THREE.Color(), shade = new THREE.Color();
  const terrains = [[home.children.find(o => o.name === 'terrain'), new THREE.Vector3(), { sand: GC.sand, home: true }]];
  ISLES.filter(d => !d.home).forEach((d, k) => terrains.push([outer[k].children.find(o => o.name === 'terrain'), outer[k].position, {
    sand: d.bonus?.gold ? GC.sandGold : GC.sand, tint: d.navy ? col(0x7cb85a) : d.bonus?.gold ? col(0x9cc45a) : null,
  }]));
  for (const [mesh, off, o] of terrains) {
    if (!mesh) continue;
    const pos = mesh.geometry.attributes.position, nrm = mesh.geometry.attributes.normal, colA = mesh.geometry.attributes.color, arr = colA.array;
    for (let f = 0; f < pos.count; f += 3) {
      const jit = 0.97 + (Math.sin(f * 12.9898) * 43758.5453 % 1 + 1) % 1 * 0.06, slope = 1 - nrm.getY(f);
      for (let k = 0; k < 3; k++) {
        const i = f + k, x = pos.getX(i) + off.x, y = pos.getY(i), z = pos.getZ(i) + off.z;
        groundColor(c, x, y, z, slope, o);
        if (y > 0.2 && slope < 0.4) near(x, z, n => {
          const d = Math.hypot(x - n.x, z - n.z);
          if (n.type === 'baum' && d < 3.6) { const w = (1 - d / 3.6) ** 1.5; shade.copy(GC.forest).lerp(GC.litter, Math.max(0, fbm(x * 0.8, z * 0.8, 71, 1)) * 0.8); c.lerp(shade, w * 0.6); }
          else if (n.type === 'palme' && d < 1.6) c.multiplyScalar(1 - (1 - d / 1.6) * 0.1);
          else if ((n.type === 'fels' || n.type === 'eisen' || n.type === 'gold') && d < 2.1) c.lerp(GC.gravel, (1 - d / 2.1) * 0.55);
        });
        c.multiplyScalar(jit);
        arr[i * 3] = c.r; arr[i * 3 + 1] = c.g; arr[i * 3 + 2] = c.b;
      }
    }
    colA.needsUpdate = true;
  }
}

// Wiese: Grasbüschel, Blumen, Steinchen und Farne als InstancedMesh, in Kacheln (Sichtweite, Frustum-Culling)
const CH = 32, chunks = [];
function plantMeadow() {
  const P = meadowParts(), near = nodeGrid(), r = rng(9090), m = new THREE.Matrix4(), q = new THREE.Quaternion(), e = new THREE.Euler(), sc = new THREE.Vector3(), p = new THREE.Vector3();
  const tiles = new Map();
  const tile = (x, z) => { const k = Math.floor(x / CH) + ',' + Math.floor(z / CH); if (!tiles.has(k)) tiles.set(k, { cx: (Math.floor(x / CH) + 0.5) * CH, cz: (Math.floor(z / CH) + 0.5) * CH, grass: [], flower: [], pebble: [], fern: [] }); return tiles.get(k); };
  const put = (list, x, y, z, rotY, s, sy, color, isl, tiltX = 0, tiltZ = 0) => {
    p.set(x, y, z); q.setFromEuler(e.set(tiltX, rotY, tiltZ)); sc.set(s, sy, s);
    list.push({ x, z, isl, m: new THREE.Matrix4().compose(p, q, sc), c: color });
  };
  const FLOWER = [0xf5d03a, 0xf6f2e8, 0xe86ab0, 0xe8553a, 0xa67ce0, 0x7ab0f0].map(h => new THREE.Color(h));
  const lands = [{ isl: 0, cx: 0, cz: 0, R: ISLAND.reach, h: islandHeight, home: true, n: 10000 }];
  ISLES.filter(d => !d.home && !d.navy).forEach(d => lands.push({ isl: d.id, cx: d.ci * ISLAND.cell, cz: d.cj * ISLAND.cell, R: d.r * 1.25, h: (x, z) => outerHeight(d, x - d.ci * ISLAND.cell, z - d.cj * ISLAND.cell), n: Math.round(1300 * (d.r / 30) ** 2) }));
  for (const L of lands) {
    const want = Math.round(L.n * DENS.grass);
    let made = 0;
    const dock = G.isles[L.isl].dock;
    for (let k = 0; k < want * 3 && made < want; k++) {
      const x = L.cx + (r() * 2 - 1) * L.R, z = L.cz + (r() * 2 - 1) * L.R, y = L.h(x, z);
      if (y < 0.6 || y > 7.5) continue;
      const slope = Math.max(Math.abs(L.h(x + 0.4, z) - y), Math.abs(L.h(x, z + 0.4) - y)) / 0.4;
      if (slope > 0.55) continue;
      const n3 = fbm(x * 0.55, z * 0.55, 43, 1), sl = sandLine(x, z);
      if (y < sl + 0.12 - n3 * 0.14) continue;
      const n1 = fbm(x * 0.035, z * 0.035, 41, 3), n2 = fbm(x * 0.13, z * 0.13, 42, 2), clump = fbm(x * 0.4, z * 0.4, 44, 2);
      if (r() > 0.3 + 0.7 * sstep(-0.25, 0.25, clump + n1 * 0.4)) continue;
      if (L.home && earthAt(x, z) > 0.3) continue;
      if (Math.hypot(x - dock.x, z - dock.z) < 3) continue;
      let blocked = false;
      near(x, z, n => { if (n.def.r && Math.hypot(x - n.x, z - n.z) < n.def.r * 0.8) blocked = true; });
      if (blocked) continue;
      made++;
      const dry = sstep(0.12, 0.42, n2 + n1 * 0.35), shore = 1 - sstep(sl, sl + 0.5, y);
      const c = new THREE.Color(0.8 + r() * 0.12, 0.95 + r() * 0.1, 0.72 + r() * 0.1).lerp(new THREE.Color(1.2, 1.08, 0.55), dry * 0.8).lerp(new THREE.Color(1.1, 1.05, 0.7), shore * 0.5);
      const s = (0.8 + r() * 0.5) * (1 - shore * 0.35), T = tile(x, z);
      put(T.grass, x, y - 0.03, z, r() * 6.28, s, s * (0.75 + r() * 0.6) * (1 - dry * 0.2), c, L.isl, (r() - 0.5) * 0.25, (r() - 0.5) * 0.25);
      // Blumen wachsen in Gruppen einer Farbe
      const fz = fbm(x * 0.07, z * 0.07, 51, 2);
      if (fz > 0.12 && shore < 0.3 && r() < 0.55 * DENS.flower) {
        const fc = FLOWER[Math.floor(Math.abs(fbm(x * 0.03, z * 0.03, 52, 1) * 997)) % FLOWER.length];
        put(T.flower, x + (r() - 0.5) * 0.4, y - 0.02, z + (r() - 0.5) * 0.4, r() * 6.28, 0.85 + r() * 0.5, 0.85 + r() * 0.5, fc, L.isl);
      }
    }
    // Steinchen: am Strand und rund um Felsen
    const peb = Math.round((L.home ? 420 : 120) * DENS.pebble);
    for (let k = 0, made2 = 0; k < peb * 6 && made2 < peb; k++) {
      const x = L.cx + (r() * 2 - 1) * L.R, z = L.cz + (r() * 2 - 1) * L.R, y = L.h(x, z);
      if (y < 0.12 || y > 8) continue;
      let rock = false; near(x, z, n => { if ((n.type === 'fels' || n.type === 'eisen' || n.type === 'gold') && Math.hypot(x - n.x, z - n.z) < 2.6) rock = true; });
      const beach = y < sandLine(x, z) + 0.05;
      if (!rock && !(beach && r() < 0.5)) continue;
      made2++;
      const g = 0.62 + r() * 0.3, c = beach ? new THREE.Color(g * 1.08, g * 1.02, g * 0.9) : new THREE.Color(g, g * 0.98, g * 0.94);
      const s = 0.5 + r() * 1.1;
      put(tile(x, z).pebble, x, y - 0.03, z, r() * 6.28, s, s * (0.7 + r() * 0.5), c, L.isl, r() * 0.3, r() * 0.3);
    }
  }
  // Farne im Schatten der Laubbäume
  for (const n of G.nodes) if (n.type === 'baum') for (let i = 0; i < 3; i++) {
    const a = r() * 6.28, d = 1 + r() * 1.8, x = n.x + Math.cos(a) * d, z = n.z + Math.sin(a) * d, s = 0.8 + r() * 0.6;
    put(tile(x, z).fern, x, groundAt(x, z) - 0.03, z, r() * 6.28, s, s, null, n.isl);
  }
  const mk = (list, geo, mat) => {
    if (!list.length) return null;
    const im = new THREE.InstancedMesh(geo, mat, list.length);
    list.forEach((o, i) => { im.setMatrixAt(i, o.m); if (o.c) im.setColorAt(i, o.c); });
    im.instanceMatrix.needsUpdate = true; if (im.instanceColor) im.instanceColor.needsUpdate = true;
    im.computeBoundingSphere(); im.receiveShadow = true; im.castShadow = false; im.userData.list = list;
    im.raycast = () => {};
    G.scene.add(im); return im;
  };
  for (const T of tiles.values()) {
    const ms = [mk(T.grass, P.tuft, P.grassMat), mk(T.flower, P.flower, P.flowerMat), mk(T.pebble, P.pebble, P.stoneMat), mk(T.fern, P.fern, P.fernMat)].filter(Boolean);
    if (ms.length) chunks.push({ x: T.cx, z: T.cz, ms });
  }
}
// Kacheln außerhalb der Sichtweite ausblenden
let lodT = 0;
const camP = new THREE.Vector3();
function meadowLod() {
  if (++lodT % 15 || !G.camera) return;
  camP.copy(G.camera.position);
  const lim = DENS.lod + CH * 0.7;
  for (const c of chunks) { const v = Math.hypot(c.x - camP.x, c.z - camP.z) < lim; for (const m of c.ms) m.visible = v; }
}
// Gras unter Gebäuden ausblenden (nach jedem Bauen/Abreißen)
const ZERO = new THREE.Matrix4().makeScale(0, 0, 0);
function refreshMeadow() {
  for (const c of chunks) for (const im of c.ms) {
    let dirty = false;
    im.userData.list.forEach((o, i) => {
      const hide = o.isl === 0 && G.blockedAt?.(o.x, o.z, 0);
      if (hide !== !!o.hidden) { o.hidden = hide; im.setMatrixAt(i, hide ? ZERO : o.m); dirty = true; }
    });
    if (dirty) im.instanceMatrix.needsUpdate = true;
  }
}

/* ---------- Rohstoff-Knoten ---------- */

// Wo welche Rohstoffe liegen: [Art, Anzahl, Inselfaktor min/max, Höhe min/max]
const HOME_PLAN = [
  ['palme', 64, 0.03, 0.32, 0.3, 3.5], ['palme', 12, 0.2, 1, 1, 6], ['baum', 16, 0.16, 1, 0.9, 5],
  ['banane', 18, 0.12, 1, 0.9, 4], ['busch', 40, 0.08, 1, 0.9, 6], ['beeren', 22, 0.1, 1, 0.9, 5],
  ['gras', 50, 0.06, 1, 0.9, 6], ['kiesel', 34, 0.0, 0.14, 0.05, 1.4], ['wrack', 7, 0.0, 0.08, 0.05, 0.9],
  ['fels', 22, 0.1, 1, 1.0, 99], ['eisen', 9, 0.15, 1, 3.2, 99], ['fisch', 10, -0.25, -0.05, -3, -0.5],
];
const ISLE_PLAN = {
  1: [['palme', 40, 0.02, 0.4, 0.3, 4], ['banane', 16, 0.1, 1, 0.5, 4], ['beeren', 14, 0.1, 1, 0.5, 4], ['busch', 12, 0.08, 1, 0.5, 4], ['gras', 16, 0.06, 1, 0.5, 4], ['wrack', 6, 0, 0.1, 0.05, 1], ['kiesel', 10, 0, 0.14, 0.05, 1.4], ['fisch', 8, -0.25, -0.05, -3, -0.5], ['truhe', 2, 0.15, 1, 0.5, 4]],
  2: [['zucker', 28, 0.06, 1, 0.5, 4], ['palme', 14, 0.02, 0.3, 0.3, 3], ['fels', 14, 0.1, 1, 1, 99], ['eisen', 12, 0.2, 1, 2.5, 99], ['gras', 10, 0.06, 1, 0.5, 4], ['fisch', 6, -0.25, -0.05, -3, -0.5], ['truhe', 2, 0.15, 1, 0.5, 4]],
  3: [['gold', 10, 0.12, 1, 0.5, 99], ['palme', 22, 0.02, 0.4, 0.3, 4], ['fels', 10, 0.1, 1, 0.5, 99], ['beeren', 10, 0.1, 1, 0.5, 4], ['kiesel', 10, 0, 0.14, 0.05, 1.4], ['fisch', 6, -0.25, -0.05, -3, -0.5], ['truhe', 3, 0.15, 1, 0.5, 4]],
};
const START_CLEAR = new THREE.Vector3(ISLAND.harbor.x, 0, ISLAND.harbor.z - 12);

function spawnNodes() {
  G.nodes = [];
  const place = (isl, plan, shape, height, cx, cz, R, seed) => {
    const r = rng(seed);
    plan.forEach(([type, n, t0, t1, h0, h1]) => {
      let made = 0;
      for (let k = 0; k < n * 40 && made < n; k++) {
        const a = r() * Math.PI * 2, d = Math.sqrt(r()) * R, lx = Math.cos(a) * d, lz = Math.sin(a) * d;
        const t = shape(lx, lz), h = height(lx, lz), x = cx + lx, z = cz + lz;
        if (t < t0 || t > t1 || h < h0 || h > h1) continue;
        if (isl === 0 && Math.hypot(x - START_CLEAR.x, z - START_CLEAR.z) < 7 && type !== 'fisch') continue;
        if (Math.hypot(x - G.isles[isl].dock.x, z - G.isles[isl].dock.z) < 5) continue;
        if (G.nodes.some(o => Math.hypot(o.x - x, o.z - z) < (NODES[type].r + NODES[o.type].r + 0.9))) continue;
        addNode(type, isl, x, z, G.nodes.length, r);
        made++;
      }
    });
  };
  place(0, HOME_PLAN, islandShape, islandHeight, 0, 0, ISLAND.reach, 4242);
  for (const d of ISLES) if (ISLE_PLAN[d.id]) {
    const cx = d.ci * ISLAND.cell, cz = d.cj * ISLAND.cell;
    place(d.id, ISLE_PLAN[d.id], (x, z) => outerShape(d, x, z), (x, z) => outerHeight(d, x, z), cx, cz, d.r * 1.2, d.seed * 131);
  }
}
function addNode(type, isl, x, z, idx, r) {
  const def = NODES[type];
  const wrap = new THREE.Group(), model = createNode(type, idx, r);
  model.rotation.y = r() * Math.PI * 2;
  wrap.add(model);
  const y = def.water ? 0.08 : groundAt(x, z) - 0.05;
  wrap.position.set(x, y, z);
  G.scene.add(wrap);
  const node = { id: isl + ':' + idx, type, def, isl, x, z, y, wrap, model, hp: def.hp, alive: true, anim: null, shake: 0 };
  wrap.traverse(o => { o.userData.node = node; });
  G.nodes.push(node);
  return node;
}
// Truhen erscheinen erst mit dem Skill „Schatzkarte“; Knoten unter Gebäuden bleiben weg
export function nodeAvailable(n) { return !n.blocked && (!n.def.skill || G.has(n.def.skill)); }
export function refreshNodes() {
  refreshMeadow();
  for (const n of G.nodes) {
    const resp = G.state.nodes[n.id];
    n.blocked = G.blockedAt(n.x, n.z, n.isl);
    const live = nodeAvailable(n) && !(resp && resp > G.state.time);
    if (live !== n.alive) setAlive(n, live, false);
  }
}
function setAlive(n, live, grow = true) {
  n.alive = live; n.hp = n.def.hp;
  n.wrap.visible = live;
  n.wrap.rotation.set(0, 0, 0);
  n.wrap.position.y = n.y;
  n.wrap.scale.setScalar(1);
  n.anim = live && grow ? { kind: 'grow', t: 0 } : null;
  if (n.anim) n.wrap.scale.setScalar(0.01);
  if (live) delete G.state.nodes[n.id];
}

// Treffer auf einen Knoten. Gibt die Beute zurück, wenn er abgebaut ist (sonst null)
export function hitNode(n, dmg, from) {
  if (!n.alive) return null;
  n.hp -= dmg;
  n.shake = 1;
  const fx = effectsFor(n.wrap), p = new THREE.Vector3(n.x, n.y + (n.def.fall ? 1.2 : 0.4), n.z);
  if (fx) {
    if (n.def.water) fx.splash(p.setY(0.2), 0.35);
    else fx.dirt(p, n.def.fall ? 0.45 : 0.35, { color: n.def.chips });
  }
  if (n.hp > 0) return null;
  // abgebaut
  const drops = {};
  for (const [k, [a, b]] of Object.entries(n.def.drops)) { const v = a + Math.floor(Math.random() * (b - a + 1)); if (v > 0) drops[k] = v; }
  const grow = G.has('s4') ? 0.5 : 1;
  G.state.nodes[n.id] = G.state.time + n.def.respawn * grow * (0.8 + Math.random() * 0.4);
  if (n.def.fall) {
    const dx = n.x - (from?.x ?? n.x - 1), dz = n.z - (from?.z ?? n.z);
    n.anim = { kind: 'fall', t: 0, ax: dz, az: -dx };
  } else n.anim = { kind: 'break', t: 0 };
  n.alive = false;
  return drops;
}
export function updateNodes(dt, t) {
  for (const n of G.nodes) {
    if (!n.alive && !n.anim) {
      // nachwachsen
      const resp = G.state.nodes[n.id];
      if (nodeAvailable(n) && (!resp || resp <= G.state.time) && (n.def.water || Math.hypot(G.player.pos.x - n.x, G.player.pos.z - n.z) > 3)) setAlive(n, true);
      continue;
    }
    if (n.shake > 0) {
      n.shake = Math.max(0, n.shake - dt * 3.5);
      const s = n.shake, w = Math.sin(t * 40) * s;
      n.model.rotation.z = w * (n.def.fall ? 0.05 : 0.08); n.model.rotation.x = w * 0.04;
      n.model.scale.set(1 + s * 0.06, 1 - s * 0.08, 1 + s * 0.06);
    }
    if (!n.anim) continue;
    const a = n.anim; a.t += dt;
    if (a.kind === 'grow') {
      const k = Math.min(1, a.t / 1.2), e = 1 - (1 - k) ** 3 + Math.sin(k * Math.PI) * 0.1;
      n.wrap.scale.setScalar(Math.max(0.01, e));
      if (k >= 1) { n.wrap.scale.setScalar(1); n.anim = null; }
    } else if (a.kind === 'fall') {
      // Baum kippt vom Spieler weg, schlägt auf, versinkt
      const k = Math.min(1, a.t / 1.1), ang = (k * k) * 1.45;
      const len = Math.hypot(a.ax, a.az) || 1;
      n.wrap.setRotationFromAxisAngle(new THREE.Vector3(a.ax / len, 0, a.az / len), ang);
      if (a.t > 1.1 && !a.thud) { a.thud = true; effectsFor(n.wrap)?.puff(new THREE.Vector3(n.x - a.az / len * 2.5, n.y + 0.3, n.z + a.ax / len * 2.5), 1.4, { n: 5, color: 0xc9b48a, life: 1.6 }); G.sound?.('thud'); }
      if (a.t > 1.6) { const s = Math.max(0.01, 1 - (a.t - 1.6) / 0.6); n.wrap.scale.setScalar(s); }
      if (a.t > 2.2) { n.wrap.visible = false; n.anim = null; }
    } else if (a.kind === 'break') {
      const k = Math.min(1, a.t / 0.35);
      n.wrap.scale.set(1 + k * 0.25, Math.max(0.01, 1 - k), 1 + k * 0.25);
      if (k >= 1) { n.wrap.visible = false; n.anim = null; }
    }
  }
}

/* ---------- Tag und Nacht ---------- */

export const DAY_LEN = 480;           // Sekunden für einen ganzen Tag
const DAY_END = 0.68, NIGHT_START = 0.74, NIGHT_END = 0.95; // Anteile des Tages
export const dayPhase = () => (G.state.time % DAY_LEN) / DAY_LEN;
export const dayNumber = () => Math.floor(G.state.time / DAY_LEN) + 1;
// Helligkeit 0 (Nacht) … 1 (Tag)
export function daylight(p = dayPhase()) {
  const s = x => x * x * (3 - 2 * x);
  if (p < DAY_END) return 1;
  if (p < NIGHT_START) return 1 - s((p - DAY_END) / (NIGHT_START - DAY_END));
  if (p < NIGHT_END) return 0;
  return s((p - NIGHT_END) / (1 - NIGHT_END));
}
export const isNight = () => daylight() < 0.35;
// Uhrzeit: Tag 7–20 Uhr, Nacht 20–7 Uhr
export function clockText(p = dayPhase()) {
  const h = p < DAY_END ? 7 + p / DAY_END * 13 : 20 + (p - DAY_END) / (1 - DAY_END) * 11;
  const hh = Math.floor(h) % 24, mm = Math.floor((h % 1) * 60 / 10) * 10;
  return `${String(hh).padStart(2, '0')}:${String(mm).padStart(2, '0')}`;
}

const C = (h) => new THREE.Color(h);
const SKY = {
  day: [C(0x3d9be0), C(0xcfeefa)], dusk: [C(0x34457e), C(0xf2a46a)], night: [C(0x081226), C(0x1b2b4c)],
};
const lights = [];
function setupNight() {
  // feste Anzahl Punktlichter (kein Neu-Kompilieren der Shader): Fackel, Feuer, Lager …
  for (let i = 0; i < 6; i++) { const l = new THREE.PointLight(0xffa24a, 0, 13, 1.6); G.scene.add(l); lights.push(l); }
}
const top = new THREE.Color(), bot = new THREE.Color(), tmp = new THREE.Color();
let lightT = 0;
export function updateDayNight(dt, focus) {
  const p = dayPhase(), L = daylight(p);
  // Sonne zieht von Osten nach Westen, nachts scheint der Mond von Süden
  const sunA = Math.min(1, p / NIGHT_START) * Math.PI;
  const night = 1 - L;
  const sx = Math.cos(sunA) * 60, sy = Math.max(12, Math.sin(sunA) * 70);
  G.sun.position.set(focus.x + (sx * L + (-20) * night), sy * L + 50 * night, focus.z + 25);
  G.sun.target.position.set(focus.x, 0, focus.z);
  const dusk = Math.max(0, 1 - Math.abs(p - (DAY_END + NIGHT_START) / 2) / 0.06) * (p < 0.9 ? 1 : 0);
  G.sun.color.set(0xfff1d6).lerp(tmp.set(0xff9a5a), dusk * 0.7).lerp(tmp.set(0x8aa8ff), night);
  G.sun.intensity = 2.4 * L + 0.45 * night;
  G.hemi.intensity = 1.4 * L + 0.32 * night;
  G.hemi.color.set(0xdff4ff).lerp(tmp.set(0x5a6aa8), night);
  top.copy(SKY.day[0]).lerp(SKY.dusk[0], dusk).lerp(SKY.night[0], night);
  bot.copy(SKY.day[1]).lerp(SKY.dusk[1], dusk).lerp(SKY.night[1], night);
  G.sky.material.uniforms.top.value.copy(top); G.sky.material.uniforms.bottom.value.copy(bot);
  G.scene.fog.color.copy(bot);
  G.renderer.toneMappingExposure = 1 - night * 0.15;
  // Punktlichter den nächsten Lichtquellen zuweisen
  if ((lightT += dt) > 0.3 || night < 0.05) {
    lightT = 0;
    const src = night > 0.05 ? G.lightSources().sort((a, b) => a.p.distanceToSquared(focus) - b.p.distanceToSquared(focus)).slice(0, lights.length) : [];
    lights.forEach((l, i) => { const s = src[i]; if (s) { l.position.copy(s.p); l.userData.k = s.k; l.distance = s.d || 13; } else l.userData.k = 0; });
  }
  const flick = 0.9 + Math.sin(performance.now() / 90) * 0.06 + Math.sin(performance.now() / 37) * 0.04;
  lights.forEach(l => { l.intensity = (l.userData.k || 0) * night * 9 * flick; });
  return { L, night, dusk };
}
