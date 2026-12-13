// Gemeinsame, prozedural erzeugte 3D-Modelle (Low-Poly) für alle Projekte.
// Wird von der Lobby, dem Piraten-Spiel und dem Testraum genutzt.
import * as THREE from 'three';

/* ---------- Hilfen ---------- */

const matCache = new Map();
export function mat(color, opts = {}) {
  const key = color + JSON.stringify(opts);
  if (!matCache.has(key)) {
    matCache.set(key, new THREE.MeshStandardMaterial({ color, flatShading: true, roughness: 0.85, metalness: 0, ...opts }));
  }
  return matCache.get(key);
}

const C = {
  wood: 0x8a5a33, woodDark: 0x5e3b20, woodLight: 0xb07c4a, plank: 0x9b6a3c,
  straw: 0xd9b45a, strawDark: 0xb8913c, stone: 0x9a9a92, stoneDark: 0x6f6f69,
  red: 0xa8322b, black: 0x24211f, sail: 0xf1e6cc, iron: 0x3a3a3e, gold: 0xf2c230,
  leaf: 0x3f9b3a, leafDark: 0x2d7a2c, trunk: 0x9c7348, rum: 0x7a3b16, copper: 0xc27a3e,
  roofRed: 0xb4472f, white: 0xf3efe6,
};
export const COLORS = C;

function mesh(geo, color, opts) {
  const m = new THREE.Mesh(geo, typeof color === 'number' ? mat(color, opts) : color);
  m.castShadow = true; m.receiveShadow = true;
  return m;
}
function box(w, h, d, color, x = 0, y = 0, z = 0) {
  const m = mesh(new THREE.BoxGeometry(w, h, d), color);
  m.position.set(x, y, z); return m;
}
function cyl(rt, rb, h, color, seg = 8, x = 0, y = 0, z = 0) {
  const m = mesh(new THREE.CylinderGeometry(rt, rb, h, seg), color);
  m.position.set(x, y, z); return m;
}
// Satteldach als Prisma (Breite w entlang x, Tiefe d entlang z)
function gableRoof(w, h, d, color, overhang = 0.15) {
  const s = new THREE.Shape();
  s.moveTo(-w / 2 - overhang, 0); s.lineTo(w / 2 + overhang, 0); s.lineTo(0, h); s.closePath();
  const g = new THREE.ExtrudeGeometry(s, { depth: d + overhang * 2, bevelEnabled: false });
  g.translate(0, 0, -(d + overhang * 2) / 2);
  return mesh(g, color);
}

/* ---------- Rauschen ---------- */

function hash(x, y, seed) {
  let h = x * 374761393 + y * 668265263 + seed * 144269504;
  h = (h ^ (h >>> 13)) * 1274126177;
  return ((h ^ (h >>> 16)) >>> 0) / 4294967295;
}
function vnoise(x, y, seed) {
  const xi = Math.floor(x), yi = Math.floor(y), xf = x - xi, yf = y - yi;
  const u = xf * xf * (3 - 2 * xf), v = yf * yf * (3 - 2 * yf);
  const a = hash(xi, yi, seed), b = hash(xi + 1, yi, seed), c = hash(xi, yi + 1, seed), d = hash(xi + 1, yi + 1, seed);
  return (a + (b - a) * u) + (c - a) * v * (1 - u) + (d - b) * u * v;
}
export function fbm(x, y, seed = 1, oct = 4) {
  let s = 0, a = 0.5, f = 1;
  for (let i = 0; i < oct; i++) { s += a * (vnoise(x * f, y * f, seed + i * 17) * 2 - 1); a *= 0.5; f *= 2; }
  return s;
}
export function rng(seed) {
  let s = seed >>> 0;
  return () => { s = (s + 0x6D2B79F5) >>> 0; let t = s; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
}

/* ---------- Insel ---------- */

export const ISLAND = {
  radius: 34,          // ungefährer Küstenradius
  plateau: 1.2,        // Höhe der bebaubaren Fläche
  cell: 3,             // Rastergröße eines Bauplatzes
  hill: { x: -15, z: -13, r: 11, h: 10 },   // Totenkopf-Berg
  harbor: { x: 2, z: 30 },                  // Hafen im Süden
};

function smooth(a, b, t) { t = Math.min(1, Math.max(0, (t - a) / (b - a))); return t * t * (3 - 2 * t); }

// "Inselfaktor": 0 an der Küste, ~1 in der Mitte, negativ im Meer
export function islandShape(x, z) {
  const len = Math.hypot(x, z);
  const n = fbm(x * 0.045, z * 0.045, 7, 4);
  // Bucht beim Hafen
  const bay = Math.exp(-((x - ISLAND.harbor.x) ** 2 + (z - ISLAND.harbor.z - 3) ** 2) / 40) * 0.18;
  return 1 - len / ISLAND.radius + n * 0.28 - bay;
}
function hillAmount(x, z) {
  const { x: hx, z: hz, r } = ISLAND.hill;
  const d = Math.hypot(x - hx, z - hz) / r;
  return Math.max(0, 1 - d);
}
export function islandHeight(x, z) {
  const t = islandShape(x, z);
  let h;
  if (t < 0) h = Math.max(-14, t * 22);
  else h = smooth(0, 0.14, t) * ISLAND.plateau;
  const hill = hillAmount(x, z);
  if (hill > 0 && t > 0) {
    const k = hill * hill * (3 - 2 * hill);
    h += k * ISLAND.hill.h * (0.8 + 0.35 * fbm(x * 0.2, z * 0.2, 3, 3)) * smooth(0, 0.2, t);
  }
  return h;
}

// Liste der bebaubaren Rasterfelder
export function buildCells() {
  const cs = ISLAND.cell, cells = [];
  for (let i = -12; i <= 12; i++) for (let j = -12; j <= 12; j++) {
    const x = i * cs, z = j * cs;
    let ok = true;
    for (const [dx, dz] of [[0, 0], [-1.6, -1.6], [1.6, -1.6], [-1.6, 1.6], [1.6, 1.6]]) {
      const px = x + dx, pz = z + dz;
      if (islandShape(px, pz) < 0.2 || hillAmount(px, pz) > 0.02) { ok = false; break; }
    }
    if (Math.hypot(x - ISLAND.harbor.x, z - ISLAND.harbor.z) < 9) ok = false;
    if (ok) cells.push({ i, j, x, z });
  }
  return cells;
}

const SAND = new THREE.Color(0xf0d9a0), SAND_WET = new THREE.Color(0xc9ae74), GRASS = new THREE.Color(0x6fbf4a),
  GRASS2 = new THREE.Color(0x5fac42), ROCK = new THREE.Color(0x8b8478), ROCK2 = new THREE.Color(0x6b655c), SEABED = new THREE.Color(0xd8c08a), DEEP = new THREE.Color(0x157a90);

export function createIslandTerrain({ size = 96, seg = 150 } = {}) {
  const g = new THREE.PlaneGeometry(size, size, seg, seg);
  g.rotateX(-Math.PI / 2);
  const p = g.attributes.position;
  for (let i = 0; i < p.count; i++) p.setY(i, islandHeight(p.getX(i), p.getZ(i)));
  const geo = g.toNonIndexed();
  geo.computeVertexNormals();
  const pos = geo.attributes.position, nrm = geo.attributes.normal;
  const col = new Float32Array(pos.count * 3), c = new THREE.Color();
  for (let f = 0; f < pos.count; f += 3) {
    let y = 0, x = 0, z = 0;
    for (let k = 0; k < 3; k++) { y += pos.getY(f + k); x += pos.getX(f + k); z += pos.getZ(f + k); }
    y /= 3; x /= 3; z /= 3;
    const slope = 1 - nrm.getY(f);
    const n = fbm(x * 0.3, z * 0.3, 11, 2);
    if (y < -0.2) c.copy(SEABED).lerp(DEEP, Math.min(1, -y / 7));
    else if (y < 0.15) c.copy(SAND_WET);
    else if (y < 0.85) c.copy(SAND);
    else if (slope > 0.35 || y > 6.5) c.copy(n > 0 ? ROCK : ROCK2);
    else if (y > 3) c.copy(GRASS2).lerp(ROCK, (y - 3) / 4);
    else c.copy(n > 0.05 ? GRASS : GRASS2);
    for (let k = 0; k < 3; k++) col.set([c.r, c.g, c.b], (f + k) * 3);
  }
  geo.setAttribute('color', new THREE.BufferAttribute(col, 3));
  const m = new THREE.Mesh(geo, new THREE.MeshStandardMaterial({ vertexColors: true, flatShading: true, roughness: 0.95 }));
  m.receiveShadow = true; m.castShadow = true;
  m.name = 'terrain';
  return m;
}

export function createWater({ size = 400, seg = 80, color = 0x2bb3c9 } = {}) {
  const g = new THREE.PlaneGeometry(size, size, seg, seg);
  g.rotateX(-Math.PI / 2);
  const base = g.attributes.position.array.slice();
  const m = new THREE.Mesh(g, new THREE.MeshStandardMaterial({
    color, transparent: true, opacity: 0.78, roughness: 0.25, metalness: 0.1, flatShading: true,
  }));
  m.receiveShadow = true;
  m.position.y = 0.05;
  m.userData.update = (t) => {
    const a = g.attributes.position.array;
    for (let i = 0; i < a.length; i += 3) {
      const x = base[i], z = base[i + 2];
      a[i + 1] = Math.sin(x * 0.18 + t * 1.1) * 0.12 + Math.cos(z * 0.21 + t * 0.9) * 0.12;
    }
    g.attributes.position.needsUpdate = true;
    g.computeVertexNormals();
  };
  return m;
}

// Schaumring an der Küste
function createFoam() {
  const pts = [];
  for (let a = 0; a < Math.PI * 2; a += 0.02) {
    // Küstenlinie per Bisektion suchen
    let lo = 0, hi = 60;
    for (let k = 0; k < 18; k++) { const mid = (lo + hi) / 2; islandHeight(Math.cos(a) * mid, Math.sin(a) * mid) > 0.12 ? lo = mid : hi = mid; }
    pts.push(new THREE.Vector3(Math.cos(a) * hi, 0.18, Math.sin(a) * hi));
  }
  const curve = new THREE.CatmullRomCurve3(pts, true);
  const g = new THREE.TubeGeometry(curve, 400, 0.22, 4, true);
  g.scale(1, 0.2, 1);
  const m = new THREE.Mesh(g, new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.55 }));
  m.userData.update = (t) => { m.material.opacity = 0.35 + Math.sin(t * 1.6) * 0.2; };
  return m;
}

/* ---------- Natur ---------- */

export function createPalm(seed = 1) {
  const r = rng(seed);
  const g = new THREE.Group();
  const h = 3.2 + r() * 1.8, lean = (r() - 0.5) * 0.5;
  const segs = 6;
  let top = new THREE.Vector3();
  for (let i = 0; i < segs; i++) {
    const t = i / segs;
    const s = cyl(0.17 - t * 0.05, 0.2 - t * 0.05, h / segs + 0.02, i % 2 ? C.trunk : 0x86613b, 6);
    s.position.set(lean * t * t * 3, h * (t + 0.5 / segs), 0);
    g.add(s);
  }
  top.set(lean * 3, h, 0);
  const leafGeo = new THREE.ConeGeometry(0.45, 2.6, 4, 1);
  leafGeo.translate(0, 1.3, 0);
  leafGeo.scale(1, 1, 0.25);
  const n = 7;
  for (let i = 0; i < n; i++) {
    const l = mesh(leafGeo, i % 2 ? C.leaf : C.leafDark);
    l.position.copy(top);
    l.rotation.order = 'YZX';
    l.rotation.y = (i / n) * Math.PI * 2 + r();
    l.rotation.z = 1.25 + r() * 0.35;
    g.add(l);
  }
  for (let i = 0; i < 3; i++) {
    const nut = mesh(new THREE.IcosahedronGeometry(0.16, 0), 0x6b4a2a);
    nut.position.set(top.x + Math.cos(i * 2.1) * 0.2, top.y - 0.15, Math.sin(i * 2.1) * 0.2);
    g.add(nut);
  }
  g.userData.name = 'Palme';
  return g;
}

export function createRock(seed = 1, s = 1) {
  const r = rng(seed);
  const geo = new THREE.DodecahedronGeometry(s, 0);
  const p = geo.attributes.position;
  for (let i = 0; i < p.count; i++) p.setXYZ(i, p.getX(i) * (0.8 + r() * 0.4), p.getY(i) * (0.6 + r() * 0.3), p.getZ(i) * (0.8 + r() * 0.4));
  geo.computeVertexNormals();
  return mesh(geo, r() > 0.5 ? C.stone : C.stoneDark);
}

export function createBush(seed = 1) {
  const r = rng(seed), g = new THREE.Group();
  for (let i = 0; i < 3; i++) {
    const b = mesh(new THREE.IcosahedronGeometry(0.45 + r() * 0.3, 0), i % 2 ? C.leaf : C.leafDark);
    b.position.set((r() - 0.5) * 0.8, 0.35, (r() - 0.5) * 0.8);
    g.add(b);
  }
  return g;
}

/* ---------- Requisiten ---------- */

export function createBarrel(color = C.wood) {
  const g = new THREE.Group();
  g.add(cyl(0.32, 0.32, 0.8, color, 10, 0, 0.4, 0));
  g.add(cyl(0.36, 0.36, 0.08, C.iron, 10, 0, 0.18, 0));
  g.add(cyl(0.36, 0.36, 0.08, C.iron, 10, 0, 0.62, 0));
  return g;
}

export function createCannon() {
  const g = new THREE.Group();
  g.add(box(0.9, 0.3, 0.7, C.woodDark, 0, 0.3, 0));
  for (const z of [-0.38, 0.38]) for (const x of [-0.3, 0.3]) {
    const w = cyl(0.18, 0.18, 0.08, C.woodDark, 8, x, 0.18, z); w.rotation.x = Math.PI / 2; g.add(w);
  }
  const barrel = cyl(0.12, 0.2, 1.4, C.iron, 10, 0.35, 0.6, 0);
  barrel.rotation.z = Math.PI / 2 - 0.15; g.add(barrel);
  const rim = cyl(0.15, 0.15, 0.1, C.iron, 10, 1.03, 0.7, 0); rim.rotation.z = Math.PI / 2 - 0.15; g.add(rim);
  g.userData.name = 'Kanone';
  return g;
}

export function createChest() {
  const g = new THREE.Group();
  g.add(box(1.2, 0.6, 0.75, C.woodDark, 0, 0.3, 0));
  const lid = mesh(new THREE.CylinderGeometry(0.375, 0.375, 1.2, 10, 1, false, 0, Math.PI), C.wood);
  lid.rotation.z = Math.PI / 2; lid.rotation.y = Math.PI / 2; lid.position.y = 0.6;
  // offener Deckel
  const lidPivot = new THREE.Group(); lidPivot.position.set(0, 0.6, -0.375);
  lid.position.set(0, 0, 0.375); lidPivot.add(lid); lidPivot.rotation.x = -1.1; g.add(lidPivot);
  for (const x of [-0.45, 0.45]) g.add(box(0.08, 0.62, 0.78, C.gold, x, 0.31, 0));
  g.add(box(0.18, 0.2, 0.05, C.gold, 0, 0.45, 0.39));
  const gold = mat(C.gold, { metalness: 0.7, roughness: 0.3 });
  for (let i = 0; i < 18; i++) {
    const c = new THREE.Mesh(new THREE.CylinderGeometry(0.09, 0.09, 0.03, 8), gold);
    c.position.set((Math.random() - 0.5) * 1, 0.62 + Math.random() * 0.12, (Math.random() - 0.5) * 0.55);
    c.rotation.set(Math.random(), Math.random(), Math.random());
    g.add(c);
  }
  g.userData.name = 'Schatztruhe';
  return g;
}

function flag(color = C.black, w = 0.9, h = 0.6) {
  const geo = new THREE.PlaneGeometry(w, h, 6, 1);
  geo.translate(w / 2, 0, 0);
  const p = geo.attributes.position;
  for (let i = 0; i < p.count; i++) p.setZ(i, Math.sin(p.getX(i) * 4) * 0.08);
  const m = mesh(geo, mat(color, { side: THREE.DoubleSide }));
  // Totenkopf
  const skull = new THREE.Mesh(new THREE.CircleGeometry(h * 0.18, 8), mat(C.white, { side: THREE.DoubleSide }));
  skull.position.set(w * 0.45, 0.03, 0.06); m.add(skull);
  const bones = new THREE.Mesh(new THREE.PlaneGeometry(h * 0.6, h * 0.07), mat(C.white, { side: THREE.DoubleSide }));
  bones.position.set(w * 0.45, -h * 0.17, 0.06); bones.rotation.z = 0.6; m.add(bones);
  const bones2 = bones.clone(); bones2.rotation.z = -0.6; m.add(bones2);
  return m;
}

/* ---------- Gebäude (Grundfläche ca. 3x3) ---------- */

export function createHut() {
  const g = new THREE.Group();
  g.add(box(2, 0.2, 2, C.woodDark, 0, 0.1, 0));
  g.add(box(1.7, 1.2, 1.7, C.woodLight, 0, 0.8, 0));
  for (const [x, z] of [[-0.85, -0.85], [0.85, -0.85], [-0.85, 0.85], [0.85, 0.85]]) g.add(box(0.18, 1.3, 0.18, C.woodDark, x, 0.85, z));
  const roof = mesh(new THREE.ConeGeometry(1.75, 1.3, 4), C.straw);
  roof.position.y = 2.05; roof.rotation.y = Math.PI / 4; g.add(roof);
  const tip = mesh(new THREE.ConeGeometry(0.35, 0.4, 4), C.strawDark); tip.position.y = 2.7; tip.rotation.y = Math.PI / 4; g.add(tip);
  g.add(box(0.5, 0.8, 0.05, C.woodDark, 0, 0.6, 0.86));
  g.add(box(0.35, 0.3, 0.05, 0x3a2a1a, 0.55, 1.0, 0.86));
  g.userData.name = 'Piratenhütte';
  return g;
}

export function createTavern() {
  const g = new THREE.Group();
  g.add(box(2.8, 0.25, 2.4, C.stoneDark, 0, 0.125, 0));
  g.add(box(2.6, 1.3, 2.2, C.stone, 0, 0.9, 0));
  g.add(box(2.7, 1.1, 2.3, C.woodLight, 0, 2.1, 0));
  for (const x of [-1.3, 0, 1.3]) g.add(box(0.12, 1.1, 2.32, C.woodDark, x, 2.1, 0));
  const roof = gableRoof(2.7, 1.2, 2.3, C.roofRed); roof.position.y = 2.65; g.add(roof);
  g.add(box(0.3, 1, 0.3, C.stoneDark, 0.8, 3.5, -0.4));
  g.add(box(0.7, 1, 0.06, C.woodDark, 0, 0.75, 1.11));
  for (const x of [-0.8, 0.8]) g.add(box(0.45, 0.4, 0.06, 0xffc861, x, 1.0, 1.11));
  for (const x of [-0.8, 0.8]) g.add(box(0.45, 0.4, 0.06, 0xffc861, x, 2.15, 1.16));
  // Schild
  g.add(box(0.06, 0.06, 0.7, C.iron, 1.35, 1.9, 1.3));
  const sign = box(0.06, 0.45, 0.6, C.wood, 1.35, 1.6, 1.55); g.add(sign);
  const mug = cyl(0.1, 0.1, 0.2, C.gold, 8, 1.4, 1.6, 1.55); g.add(mug);
  for (const [x, z] of [[-1.25, 1.35], [-0.85, 1.45]]) { const b = createBarrel(); b.position.set(x, 0.25, z); b.scale.setScalar(0.8); g.add(b); }
  g.userData.name = 'Taverne';
  return g;
}

export function createWatchtower() {
  const g = new THREE.Group();
  for (const [x, z] of [[-0.6, -0.6], [0.6, -0.6], [-0.6, 0.6], [0.6, 0.6]]) {
    const p = box(0.2, 4, 0.2, C.woodDark, x * 0.9, 2, z * 0.9); p.rotation.set(z * 0.05, 0, -x * 0.05); g.add(p);
  }
  for (const y of [1.2, 2.6]) {
    g.add(box(1.3, 0.1, 0.1, C.wood, 0, y, 0.55)); g.add(box(1.3, 0.1, 0.1, C.wood, 0, y, -0.55));
    g.add(box(0.1, 0.1, 1.3, C.wood, 0.55, y, 0)); g.add(box(0.1, 0.1, 1.3, C.wood, -0.55, y, 0));
  }
  g.add(box(1.8, 0.15, 1.8, C.plank, 0, 4, 0));
  for (const s of [-1, 1]) { g.add(box(1.8, 0.5, 0.08, C.wood, 0, 4.3, s * 0.88)); g.add(box(0.08, 0.5, 1.8, C.wood, s * 0.88, 4.3, 0)); }
  for (const [x, z] of [[-0.85, -0.85], [0.85, -0.85], [-0.85, 0.85], [0.85, 0.85]]) g.add(box(0.1, 1.2, 0.1, C.woodDark, x, 4.6, z));
  const roof = mesh(new THREE.ConeGeometry(1.5, 0.9, 4), C.straw); roof.position.y = 5.6; roof.rotation.y = Math.PI / 4; g.add(roof);
  const pole = cyl(0.03, 0.03, 1.2, C.woodDark, 5, 0, 6.4, 0); g.add(pole);
  const f = flag(C.black, 0.7, 0.45); f.position.set(0.02, 6.75, 0); g.add(f);
  // Leiter
  for (let y = 0.3; y < 4; y += 0.4) g.add(box(0.5, 0.06, 0.06, C.wood, 0, y, 0.75));
  g.userData.name = 'Wachturm';
  return g;
}

export function createDistillery() {
  const g = new THREE.Group();
  g.add(box(2.6, 0.2, 2.4, C.stoneDark, 0, 0.1, 0));
  g.add(box(1.6, 1.4, 2, C.wood, -0.45, 0.9, 0));
  const roof = gableRoof(1.6, 0.8, 2, C.strawDark); roof.position.set(-0.45, 1.6, 0); g.add(roof);
  const still = cyl(0.5, 0.6, 1.0, mat(C.copper, { metalness: 0.6, roughness: 0.35 }), 12, 0.75, 0.7, 0.2); g.add(still);
  const dome = mesh(new THREE.SphereGeometry(0.5, 12, 6, 0, Math.PI * 2, 0, Math.PI / 2), mat(C.copper, { metalness: 0.6, roughness: 0.35 }));
  dome.position.set(0.75, 1.2, 0.2); g.add(dome);
  const pipe = cyl(0.06, 0.06, 1.0, C.copper, 6, 0.75, 1.9, 0.2); g.add(pipe);
  const pipe2 = cyl(0.06, 0.06, 0.8, C.copper, 6, 0.5, 2.35, 0.2); pipe2.rotation.z = Math.PI / 2; g.add(pipe2);
  g.add(box(0.35, 1.6, 0.35, C.stoneDark, -1.0, 2.0, -0.6));
  for (const [x, z] of [[0.9, -0.8], [0.5, -0.9], [0.95, 1.0]]) { const b = createBarrel(C.rum); b.position.set(x, 0.2, z); b.scale.setScalar(0.7); g.add(b); }
  g.userData.name = 'Rum-Brennerei';
  return g;
}

export function createLumberCamp() {
  const g = new THREE.Group();
  g.add(box(1.3, 1.0, 1.1, C.woodLight, -0.6, 0.5, -0.5));
  const roof = gableRoof(1.3, 0.6, 1.1, C.straw); roof.position.set(-0.6, 1.0, -0.5); g.add(roof);
  // Holzstapel
  for (let row = 0; row < 3; row++) for (let i = 0; i < 4 - row; i++) {
    const log = cyl(0.17, 0.17, 1.3, i % 2 ? C.wood : C.woodLight, 7, 0.65, 0.17 + row * 0.3, -0.75 + i * 0.36 + row * 0.18);
    log.rotation.z = Math.PI / 2; log.position.x = 0.6; g.add(log);
  }
  const stump = cyl(0.3, 0.35, 0.4, C.woodDark, 8, -0.4, 0.2, 0.75); g.add(stump);
  const axe = box(0.06, 0.6, 0.06, C.woodDark, -0.4, 0.6, 0.75); axe.rotation.z = 0.4; g.add(axe);
  g.add(box(0.25, 0.18, 0.04, C.iron, -0.5, 0.85, 0.75));
  g.userData.name = 'Holzfällerlager';
  return g;
}

export function createFort() {
  const g = new THREE.Group();
  const wall = (w, d, x, z) => g.add(box(w, 1.2, d, C.stone, x, 0.6, z));
  wall(2.8, 0.4, 0, -1.2); wall(2.8, 0.4, 0, 1.2); wall(0.4, 2.0, -1.2, 0); wall(0.4, 2.0, 1.2, 0);
  for (const [x, z] of [[-1.2, -1.2], [1.2, -1.2], [-1.2, 1.2], [1.2, 1.2]]) {
    g.add(cyl(0.45, 0.5, 1.8, C.stoneDark, 8, x, 0.9, z));
    const cap = mesh(new THREE.ConeGeometry(0.55, 0.6, 8), C.roofRed); cap.position.set(x, 2.1, z); g.add(cap);
  }
  // Zinnen
  for (let i = -1; i <= 1; i++) { g.add(box(0.3, 0.3, 0.42, C.stone, i * 0.7, 1.35, 1.2)); g.add(box(0.3, 0.3, 0.42, C.stone, i * 0.7, 1.35, -1.2)); }
  g.add(box(2.0, 0.15, 2.0, C.plank, 0, 0.6, 0));
  const c1 = createCannon(); c1.position.set(0, 0.68, 0.5); c1.rotation.y = -Math.PI / 2; c1.scale.setScalar(0.8); g.add(c1);
  const c2 = createCannon(); c2.position.set(0.4, 0.68, -0.4); c2.rotation.y = 0.3; c2.scale.setScalar(0.8); g.add(c2);
  const pole = cyl(0.04, 0.04, 2.2, C.woodDark, 5, -0.5, 1.7, -0.3); g.add(pole);
  const f = flag(C.black, 0.9, 0.55); f.position.set(-0.48, 2.5, -0.3); g.add(f);
  g.userData.name = 'Kanonen-Fort';
  return g;
}

export function createDock() {
  const g = new THREE.Group();
  for (let i = 0; i < 9; i++) g.add(box(2.2, 0.12, 0.42, i % 2 ? C.plank : C.woodLight, 0, 0.9, i * 0.48));
  for (let i = 0; i < 5; i++) for (const x of [-1, 1]) g.add(cyl(0.12, 0.12, 2.6, C.woodDark, 6, x, -0.3, i * 1.0));
  // T-Kopf
  g.add(box(5, 0.12, 1.2, C.plank, 0, 0.9, 4.6));
  for (const x of [-2.3, 2.3]) g.add(cyl(0.12, 0.12, 2.6, C.woodDark, 6, x, -0.3, 4.6));
  for (const x of [-1.6, 1.6]) g.add(cyl(0.1, 0.12, 0.4, C.woodDark, 6, x, 1.1, 5.0));
  const b1 = createBarrel(); b1.position.set(-1.9, 0.96, 4.4); g.add(b1);
  const b2 = createBarrel(C.rum); b2.position.set(-1.4, 0.96, 4.3); b2.scale.setScalar(0.9); g.add(b2);
  const crate = box(0.6, 0.6, 0.6, C.woodLight, 1.9, 1.26, 4.3); g.add(crate);
  g.userData.name = 'Hafensteg';
  return g;
}

export function createLighthouse() {
  const g = new THREE.Group();
  g.add(cyl(1.1, 1.3, 0.6, C.stoneDark, 10, 0, 0.3, 0));
  for (let i = 0; i < 5; i++) g.add(cyl(0.95 - i * 0.1, 1.0 - i * 0.1, 1.0, i % 2 ? C.red : C.white, 10, 0, 1.1 + i, 0));
  g.add(cyl(0.75, 0.75, 0.12, C.iron, 10, 0, 5.6, 0));
  const lamp = cyl(0.4, 0.4, 0.7, mat(0xfff2a8, { emissive: 0xffd24a, emissiveIntensity: 1.2 }), 8, 0, 6.0, 0); g.add(lamp);
  const cap = mesh(new THREE.ConeGeometry(0.6, 0.6, 10), C.red); cap.position.y = 6.65; g.add(cap);
  g.userData.name = 'Leuchtturm';
  return g;
}

/* ---------- Piratenschiff ---------- */

export function createShip() {
  const g = new THREE.Group();
  // Rumpf: Grundriss mit spitzem Bug, vertikal extrudiert, unten verjüngt
  const s = new THREE.Shape();
  s.moveTo(-3.2, -1.1); s.lineTo(1.6, -1.1); s.quadraticCurveTo(3.4, -0.7, 4.2, 0); s.quadraticCurveTo(3.4, 0.7, 1.6, 1.1);
  s.lineTo(-3.2, 1.1); s.closePath();
  const hullGeo = new THREE.ExtrudeGeometry(s, { depth: 1.6, bevelEnabled: false, curveSegments: 6 });
  hullGeo.rotateX(-Math.PI / 2); // Extrusion zeigt jetzt nach +y; Grundriss liegt in x/z
  const p = hullGeo.attributes.position;
  for (let i = 0; i < p.count; i++) {
    const y = p.getY(i);
    const k = 0.45 + 0.55 * (y / 1.6);
    p.setZ(i, p.getZ(i) * k);
    if (p.getX(i) > 0) p.setX(i, p.getX(i) * (0.8 + 0.2 * (y / 1.6)));
  }
  hullGeo.computeVertexNormals();
  const hull = mesh(hullGeo, C.woodDark); hull.position.y = -0.6; g.add(hull);
  // Farbstreifen
  const stripe = hull.clone(); stripe.material = mat(C.gold); stripe.scale.set(1.01, 0.08, 1.02); stripe.position.y = 0.55; g.add(stripe);
  const keel = hull.clone(); keel.material = mat(C.red); keel.scale.set(0.99, 0.35, 0.98); keel.position.y = -0.62; g.add(keel);
  // Deck
  const deckGeo = new THREE.ShapeGeometry(s); deckGeo.rotateX(-Math.PI / 2);
  const deck = mesh(deckGeo, C.plank); deck.position.y = 0.95; deck.scale.set(0.98, 1, 0.96); g.add(deck);
  // Achterkastell
  g.add(box(1.6, 0.9, 2.1, C.wood, -2.4, 1.4, 0));
  g.add(box(1.7, 0.12, 2.2, C.plank, -2.4, 1.86, 0));
  for (const z of [-0.6, 0, 0.6]) g.add(box(0.05, 0.3, 0.3, 0xffc861, -3.22, 1.4, z));
  g.add(box(0.12, 0.45, 2.2, C.woodDark, -3.2, 2.1, 0));
  // Reling
  for (const z of [-1, 1]) g.add(box(4.6, 0.25, 0.1, C.woodDark, 0, 1.12, z * 1.02));
  // Masten & Segel
  const sailMat = mat(C.sail, { side: THREE.DoubleSide });
  const mastData = [[1.6, 4.4, 1.7], [-0.6, 5.4, 2.1], [-2.4, 3.6, 1.4]];
  for (const [x, h, w] of mastData) {
    g.add(cyl(0.09, 0.12, h, C.woodDark, 6, x, 1 + h / 2, 0));
    for (const [y, sc] of [[0.42, 1], [0.75, 0.75]]) {
      const yy = 1 + h * y;
      const yard = cyl(0.05, 0.05, w * 2 * sc + 0.3, C.woodDark, 5, x + 0.1, yy + h * 0.15 * sc, 0); yard.rotation.x = Math.PI / 2; g.add(yard);
      const sg = new THREE.PlaneGeometry(w * 2 * sc, h * 0.3 * sc, 6, 4);
      const sp = sg.attributes.position;
      for (let i = 0; i < sp.count; i++) { const u = sp.getX(i) / (w * sc); sp.setZ(i, (1 - u * u) * 0.45 * sc); }
      sg.computeVertexNormals();
      const sail = new THREE.Mesh(sg, sailMat); sail.castShadow = true;
      sail.rotation.y = Math.PI / 2; sail.position.set(x + 0.15, yy, 0);
      g.add(sail);
    }
  }
  const crow = cyl(0.35, 0.3, 0.3, C.wood, 8, -0.6, 1 + 5.4 * 0.88, 0); g.add(crow);
  const f = flag(C.black, 1.0, 0.65); f.position.set(-0.6, 1 + 5.4 + 0.2, 0); f.rotation.y = Math.PI; g.add(f);
  // Bugspriet
  const bs = cyl(0.06, 0.08, 2.4, C.woodDark, 6, 4.6, 1.4, 0); bs.rotation.z = -Math.PI / 2 + 0.35; g.add(bs);
  const jib = new THREE.Mesh(new THREE.BufferGeometry().setFromPoints([
    new THREE.Vector3(1.7, 4.6, 0), new THREE.Vector3(5.6, 1.85, 0), new THREE.Vector3(1.8, 1.3, 0)]), sailMat);
  jib.geometry.computeVertexNormals(); g.add(jib);
  // Kanonen an den Seiten
  for (const side of [-1, 1]) for (const x of [-1.2, 0, 1.2]) {
    const c = cyl(0.09, 0.11, 0.5, C.iron, 8, x, 0.6, side * 1.0); c.rotation.x = Math.PI / 2; g.add(c);
    g.add(box(0.32, 0.28, 0.04, C.black, x, 0.6, side * 0.99));
  }
  g.userData.name = 'Piratenschiff';
  g.userData.update = (t) => { g.rotation.z = Math.sin(t * 0.9) * 0.03; g.rotation.x = Math.sin(t * 0.7) * 0.02; };
  return g;
}

/* ---------- Komplette Insel-Szene ---------- */

export function createIsland({ withWater = true, waterSize = 1600, decor = true } = {}) {
  const g = new THREE.Group();
  g.add(createIslandTerrain());
  if (withWater) {
    const w = createWater({ size: waterSize, seg: 120 }); g.add(w); g.add(createFoam());
    const floor = new THREE.Mesh(new THREE.PlaneGeometry(waterSize, waterSize).rotateX(-Math.PI / 2), new THREE.MeshStandardMaterial({ color: DEEP, roughness: 1 }));
    floor.position.y = -14.02; g.add(floor);
  }
  const updaters = [];
  g.traverse(o => o.userData.update && updaters.push(o.userData.update));
  if (decor) {
    const r = rng(42);
    const cells = buildCells();
    const nearCell = (x, z) => cells.some(c => Math.abs(c.x - x) < 2 && Math.abs(c.z - z) < 2);
    let placed = 0;
    for (let k = 0; k < 900 && placed < 70; k++) {
      const a = r() * Math.PI * 2, d = r() * 38;
      const x = Math.cos(a) * d, z = Math.sin(a) * d;
      const t = islandShape(x, z), h = islandHeight(x, z);
      if (t < 0.025 || nearCell(x, z) || Math.hypot(x - ISLAND.harbor.x, z - ISLAND.harbor.z) < 6) continue;
      let o;
      if (h > 4) o = createRock(k, 0.5 + r());
      else if (t < 0.17) o = r() > 0.3 ? createPalm(k) : createRock(k, 0.3 + r() * 0.4);
      else o = r() > 0.5 ? createPalm(k) : createBush(k);
      o.position.set(x, h - 0.05, z); o.rotation.y = r() * 6.28;
      g.add(o); placed++;
    }
    // Hafen
    const dock = createDock();
    const hx = ISLAND.harbor.x, hz = ISLAND.harbor.z - 4;
    dock.position.set(hx, 0.25, hz); g.add(dock);
    // Schatz am Fuß des Berges
    const chest = createChest(); chest.rotation.y = 0.6;
    const cx = ISLAND.hill.x + 6, cz = ISLAND.hill.z + 5;
    chest.position.set(cx, islandHeight(cx, cz), cz); g.add(chest);
    // Leuchtturm auf einer Landspitze
    let best = null;
    for (let a = 0; a < Math.PI * 2; a += 0.05) {
      for (let d = 40; d > 10; d -= 0.5) {
        const x = Math.cos(a) * d, z = Math.sin(a) * d;
        if (islandShape(x, z) > 0.06) { if (!best || d > best.d) best = { x, z, d }; break; }
      }
    }
    if (best) { const lh = createLighthouse(); lh.position.set(best.x, islandHeight(best.x, best.z), best.z); g.add(lh); }
  }
  g.userData.update = (t) => updaters.forEach(u => u(t));
  g.userData.name = 'Pirateninsel';
  return g;
}

/* ---------- Himmel & Licht ---------- */

export function createSky(top = 0x3d9be0, bottom = 0xcfeefa) {
  const geo = new THREE.SphereGeometry(900, 24, 12);
  const m = new THREE.ShaderMaterial({
    side: THREE.BackSide, depthWrite: false,
    uniforms: { top: { value: new THREE.Color(top) }, bottom: { value: new THREE.Color(bottom) } },
    vertexShader: 'varying vec3 vP; void main(){ vP = normalize(position); gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.0); }',
    fragmentShader: 'uniform vec3 top; uniform vec3 bottom; varying vec3 vP; void main(){ float h = clamp(vP.y*1.6+0.05,0.0,1.0); gl_FragColor = vec4(mix(bottom, top, h),1.0); }',
  });
  const s = new THREE.Mesh(geo, m); s.renderOrder = -1;
  return s;
}

export function addLights(scene, { shadowSize = 60 } = {}) {
  scene.add(new THREE.HemisphereLight(0xdff4ff, 0x8a6f4a, 1.4));
  const sun = new THREE.DirectionalLight(0xfff1d6, 2.4);
  sun.position.set(40, 60, 25);
  sun.castShadow = true;
  sun.shadow.mapSize.set(2048, 2048);
  const c = sun.shadow.camera; c.left = -shadowSize; c.right = shadowSize; c.top = shadowSize; c.bottom = -shadowSize; c.far = 200;
  sun.shadow.bias = -0.0005; sun.shadow.normalBias = 0.03;
  scene.add(sun);
  return sun;
}

/* ---------- Katalog für Spiel & Testraum ---------- */

export const CATALOG = [
  { id: 'hut', name: 'Piratenhütte', make: createHut },
  { id: 'lumber', name: 'Holzfällerlager', make: createLumberCamp },
  { id: 'distillery', name: 'Rum-Brennerei', make: createDistillery },
  { id: 'tavern', name: 'Taverne', make: createTavern },
  { id: 'tower', name: 'Wachturm', make: createWatchtower },
  { id: 'fort', name: 'Kanonen-Fort', make: createFort },
  { id: 'palm', name: 'Palme', make: () => createPalm(7) },
  { id: 'chest', name: 'Schatztruhe', make: createChest },
  { id: 'cannon', name: 'Kanone', make: createCannon },
  { id: 'dock', name: 'Hafensteg', make: createDock },
  { id: 'lighthouse', name: 'Leuchtturm', make: createLighthouse },
  { id: 'ship', name: 'Piratenschiff', make: createShip },
];
