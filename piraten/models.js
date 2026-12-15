// Eigene Modelle des Survival-Spiels im Low-Poly-Stil der gemeinsamen Modelle (shared/):
// Spielfigur, Werkzeuge in der Hand, Nachtgegner (Krabbe, Skelettpirat), abbaubare Rohstoffe
// und die kleinen Dorfbauten (Lager, Lagerfeuer, Werkbank, Sammlerhütte, Steinbruch, Schmiede, Mine).
// Maßstab: 1 Einheit ≈ 2 m, Figur ≈ 0,95 hoch, Blickrichtung +x, Eingang der Bauten nach +z.
import * as THREE from 'three';
import {
  mesh, box, cyl, W, rng, tint, fire, smoke, createBarrel, createCrate, createSack, createChest, flagPole, bake,
  figureLegs, finishFigure, collectUpdates, thatchRoof, lantern, rope, beamBetween,
} from '../shared/kit.js';
import { createPalm, createBroadleafTree, createBush, createGrass, createFern, createBanana, createRock } from '../shared/nature.js';
import { COMMON, STYLE } from '../shared/style.js';

const V = (x, y, z) => new THREE.Vector3(x, y, z);
const finish = (g, name) => { g.userData.name = name; bake(g); return collectUpdates(g); };

/* ---------- Spielfigur ---------- */

// Kapitänin/Kapitän des Strandlagers: grüner Rock, Dreispitz mit roter Feder, Stiefel, Bart
export function createPlayer() {
  const g = new THREE.Group(), arms = [];
  const { legs } = figureLegs(g, 0x3b3226, 0x1a120c);
  const coat = 0x2f6b4f, shirt = 0xf0e8d4;
  g.add(box(0.16, 0.3, 0.26, shirt, 0, 0.58, 0));
  g.add(box(0.17, 0.33, 0.27, coat, -0.01, 0.58, 0));
  g.add(box(0.172, 0.26, 0.08, shirt, 0.006, 0.6, 0));
  g.add(box(0.06, 0.24, 0.28, coat, -0.06, 0.34, 0));            // Rockschöße
  g.add(box(0.175, 0.05, 0.28, 0x2b1a0e, 0, 0.45, 0)); g.add(box(0.03, 0.06, 0.07, W.gold, 0.095, 0.45, 0));
  const sash = box(0.178, 0.045, 0.06, 0xa3302a, 0, 0.62, 0.06); sash.rotation.x = 0.8; g.add(sash);
  for (const s of [-1, 1]) {
    const sh = new THREE.Group(); sh.position.set(0, 0.7, s * 0.17); g.add(sh);
    sh.add(box(0.085, 0.28, 0.085, coat, 0, -0.13, 0)); sh.add(box(0.09, 0.05, 0.09, 0xd9c08a, 0, -0.25, 0));
    sh.add(box(0.07, 0.07, 0.07, W.skin, 0, -0.3, 0));
    arms.push(sh);
  }
  const head = new THREE.Group(); head.position.y = 0.82; g.add(head);
  head.add(box(0.16, 0.17, 0.16, W.skin, 0, 0, 0));
  head.add(box(0.03, 0.04, 0.03, 0xcf8f66, 0.09, -0.01, 0));
  head.add(box(0.012, 0.025, 0.025, 0x1a1a1a, 0.081, 0.03, 0.04)); head.add(box(0.012, 0.025, 0.025, 0x1a1a1a, 0.081, 0.03, -0.04));
  head.add(box(0.05, 0.07, 0.15, 0x6b3a1a, 0.06, -0.08, 0));       // Bart
  head.add(box(0.06, 0.12, 0.17, 0x6b3a1a, -0.06, -0.01, 0));      // Haar hinten
  const hat = mesh(new THREE.ConeGeometry(0.19, 0.11, 3), 0x1f1a17); hat.position.y = 0.13; hat.rotation.y = Math.PI / 6; head.add(hat);
  const brim = mesh(new THREE.TorusGeometry(0.155, 0.014, 3, 3), W.gold); brim.rotation.set(Math.PI / 2, 0, Math.PI / 6); brim.position.y = 0.085; head.add(brim);
  const feather = box(0.18, 0.025, 0.04, 0xc23a2a, -0.06, 0.19, 0.07); feather.rotation.set(0.3, 0.4, 0.5); head.add(feather);
  g.userData.name = 'Kapitän';
  g.userData.parts = { legs, arms, head };
  finishFigure(g, { seed: 7 });
  g.userData.auto = false;
  // Hand: hier hängt das ausgerüstete Werkzeug (entlang der Armachse, Hand bei y = -0,3)
  const hand = new THREE.Group(); arms[1].add(hand); g.userData.hand = hand;
  return g;
}

// Werkzeugmodelle für die Hand. kind: Gegenstands-Schlüssel aus data.js
const HEAD = { stein: 0x8f8a80, eisen: 0xb8bcc2 };
export function handTool(kind) {
  const g = new THREE.Group();
  const handle = (len = 0.5) => g.add(box(0.03, len, 0.03, W.pale, 0.02, -0.3 - len / 2 + 0.05, 0));
  const mat = kind.startsWith('eisen') ? HEAD.eisen : HEAD.stein;
  if (kind === 'steinaxt' || kind === 'eisenaxt') {
    handle(); g.add(box(0.05, 0.13, 0.16, mat, 0.02, -0.68, 0.06));
    if (kind === 'steinaxt') g.add(box(0.06, 0.05, 0.06, W.rope, 0.02, -0.66, 0));
  } else if (kind === 'steinhacke' || kind === 'eisenhacke') {
    handle(); const h = box(0.04, 0.05, 0.34, mat, 0.02, -0.68, 0); g.add(h);
    for (const s of [-1, 1]) { const tip = mesh(new THREE.ConeGeometry(0.025, 0.08, 4), mat); tip.rotation.x = s * Math.PI / 2; tip.position.set(0.02, -0.68, s * 0.2); g.add(tip); }
  } else if (kind === 'speer') {
    g.add(box(0.025, 0.95, 0.025, W.pale, 0.02, -0.5, 0));
    const tip = mesh(new THREE.ConeGeometry(0.035, 0.14, 4), HEAD.stein); tip.rotation.x = Math.PI; tip.position.set(0.02, -1.03, 0); g.add(tip);
  } else if (kind === 'saebel') {
    g.add(box(0.05, 0.04, 0.12, W.gold, 0.02, -0.34, 0));
    const blade = box(0.015, 0.46, 0.05, 0xd8dde2, 0.02, -0.6, 0.01); blade.rotation.x = 0.08; g.add(blade);
  } else if (kind === 'angel') {
    const rod = cyl(0.01, 0.016, 1.3, W.dark, 5, 0.02, -0.9, 0); g.add(rod);
  } else if (kind === 'fackel') {
    g.add(cyl(0.025, 0.035, 0.5, W.dark, 5, 0.02, -0.52, 0));
    const f = fire(0.02, -0.8, 0, 0.6); f.rotation.x = Math.PI; g.add(f);
  }
  g.traverse(o => { if (o.isMesh) o.castShadow = true; });
  return g;
}

/* ---------- Nachtgegner ---------- */

// Riesenkrabbe: kriecht seitwärts, kneift mit den Scheren
export function createCrab(seed = 1) {
  const r = rng(seed), g = new THREE.Group(), body = new THREE.Group(); g.add(body);
  const shell = tint(0xd2552e, r, 0.1), dark = 0x8a2f1a;
  const geo = new THREE.IcosahedronGeometry(0.28, 1); geo.scale(1, 0.45, 1.25);
  const sh = mesh(geo, shell); sh.position.y = 0.2; body.add(sh);
  const top = mesh(new THREE.IcosahedronGeometry(0.16, 0), 0xe8794a); top.scale.set(1, 0.4, 1.3); top.position.y = 0.3; body.add(top);
  for (const s of [-1, 1]) {
    const stalk = cyl(0.012, 0.012, 0.14, dark, 4, 0.2, 0.3, s * 0.07); body.add(stalk);
    const eye = mesh(new THREE.SphereGeometry(0.03, 5, 4), 0x111111); eye.position.set(0.2, 0.38, s * 0.07); body.add(eye);
  }
  const legs = [], claws = [];
  for (const s of [-1, 1]) for (let i = 0; i < 3; i++) {
    const leg = new THREE.Group(); leg.position.set(-0.12 + i * 0.1, 0.18, s * 0.28); body.add(leg);
    const a = box(0.04, 0.04, 0.22, dark, 0, 0, s * 0.1); a.rotation.x = s * -0.5; leg.add(a);
    const b = box(0.035, 0.18, 0.035, shell, 0, -0.1, s * 0.2); leg.add(b);
    leg.userData.s = s; leg.userData.i = i; legs.push(leg);
  }
  for (const s of [-1, 1]) {
    const c = new THREE.Group(); c.position.set(0.25, 0.22, s * 0.2); body.add(c);
    c.add(box(0.16, 0.06, 0.06, shell, 0.08, 0, 0));
    const pin = mesh(new THREE.IcosahedronGeometry(0.08, 0), shell); pin.scale.set(1.3, 0.8, 0.9); pin.position.set(0.22, 0.02, 0); c.add(pin);
    const jaw = box(0.12, 0.03, 0.04, dark, 0.3, -0.03, 0); c.add(jaw);
    c.userData.jaw = jaw; claws.push(c);
  }
  g.traverse(o => { if (o.isMesh) o.castShadow = true; });
  let snap = -9, dead = null;
  g.userData.walk = t => { legs.forEach(l => { l.rotation.z = Math.sin(t * 14 + l.userData.i * 2 + (l.userData.s > 0 ? 0 : Math.PI)) * 0.4; }); body.position.y = Math.abs(Math.sin(t * 14)) * 0.02; };
  g.userData.idle = t => { legs.forEach(l => { l.rotation.z *= 0.9; }); claws.forEach((c, i) => { c.rotation.y = Math.sin(t * 2 + i) * 0.1; }); };
  g.userData.attack = () => { snap = performance.now() / 1000; return true; };
  g.userData.hit = () => { body.rotation.x = 0.3; };
  g.userData.die = () => { dead = performance.now() / 1000; };
  g.userData.update = t => {
    const k = t - snap;
    claws.forEach((c, i) => { const up = k < 0.4 ? Math.sin(k / 0.4 * Math.PI) : 0; c.rotation.z = up * 0.8; c.userData.jaw.rotation.z = -up * 0.6 + Math.sin(t * 6 + i) * 0.05; });
    body.rotation.x *= 0.85;
    if (dead) { const d = Math.min(1, (t - dead) / 0.6); body.rotation.x = d * Math.PI; body.position.y = Math.sin(d * Math.PI) * 0.3 + d * 0.15; }
  };
  g.userData.name = 'Riesenkrabbe';
  return g;
}

// Skelettpirat: Knochen, zerschlissenes Kopftuch, rostiger Säbel; kommt nur nachts aus dem Sand
export function createSkeleton(seed = 1) {
  const r = rng(seed), g = new THREE.Group(), arms = [];
  const bone = tint(0xe8e0c8, r, 0.08), dark = 0x2a2420, rag = [0x5a2a2a, 0x3a4a5a, 0x4a4030][seed % 3];
  const { legs } = figureLegs(g, bone, 0x3a2e24);
  g.add(box(0.06, 0.3, 0.06, bone, -0.03, 0.58, 0));            // Wirbelsäule
  for (let i = 0; i < 4; i++) g.add(box(0.13, 0.025, 0.24 - i * 0.02, bone, 0.02, 0.66 - i * 0.06, 0)); // Rippen
  g.add(box(0.12, 0.08, 0.22, bone, 0, 0.44, 0));               // Becken
  g.add(box(0.14, 0.1, 0.28, rag, -0.005, 0.4, 0));              // Lumpen
  for (const s of [-1, 1]) {
    const sh = new THREE.Group(); sh.position.set(0, 0.7, s * 0.15); g.add(sh);
    sh.add(box(0.045, 0.28, 0.045, bone, 0, -0.13, 0)); sh.add(box(0.06, 0.05, 0.06, bone, 0, -0.3, 0));
    arms.push(sh);
  }
  const head = new THREE.Group(); head.position.y = 0.84; g.add(head);
  head.add(box(0.17, 0.16, 0.16, bone, 0, 0, 0));
  head.add(box(0.1, 0.05, 0.12, bone, 0.04, -0.1, 0));           // Kiefer
  for (const s of [-1, 1]) head.add(box(0.02, 0.045, 0.045, dark, 0.083, 0.02, s * 0.04));
  head.add(box(0.02, 0.03, 0.02, dark, 0.083, -0.03, 0));
  head.add(box(0.175, 0.05, 0.17, rag, -0.005, 0.07, 0)); head.add(box(0.04, 0.04, 0.1, rag, -0.1, 0.04, 0.05));
  // rostiger Säbel
  arms[1].add(box(0.02, 0.36, 0.045, 0x8a6a4a, 0.03, -0.5, 0)); arms[1].add(box(0.05, 0.03, 0.09, 0x5a4a3a, 0.03, -0.33, 0));
  arms[1].rotation.z = 0.3; arms[1].userData.hold = true;
  // glühende Augen
  for (const s of [-1, 1]) { const e = mesh(new THREE.SphereGeometry(0.014, 4, 3), new THREE.MeshBasicMaterial({ color: 0x7affc8 })); e.position.set(0.09, 0.02, s * 0.04); e.userData.noBake = true; head.add(e); }
  g.userData.name = 'Skelettpirat';
  g.userData.parts = { legs, arms, head };
  finishFigure(g, { seed, weapon: 'sword' });
  g.userData.auto = false;
  return g;
}

/* ---------- Abbaubare Rohstoffe ---------- */

function berryBush(seed) {
  const g = createBush(seed, 0.75), r = rng(seed + 5);
  for (let i = 0; i < 12; i++) {
    const a = r() * Math.PI * 2, el = r() * 1.1;
    const b = mesh(new THREE.SphereGeometry(0.05, 5, 4), i % 3 ? 0xc23a4a : 0x6a3a8a);
    b.position.set(Math.cos(a) * Math.cos(el) * 0.42, 0.35 + Math.sin(el) * 0.35, Math.sin(a) * Math.cos(el) * 0.42); g.add(b);
  }
  bake(g); return g;
}
function sugarCane(seed) {
  const g = new THREE.Group(), r = rng(seed);
  for (let i = 0; i < 7; i++) {
    const h = 1.2 + r() * 0.8, a = r() * 6.28, d = r() * 0.3, x = Math.cos(a) * d, z = Math.sin(a) * d;
    for (let s = 0; s < 4; s++) { const seg = cyl(0.035, 0.04, h / 4 - 0.02, s % 2 ? 0x8fbf3a : 0x7aa832, 5, x, h / 8 + s * h / 4, z); g.add(seg); g.add(cyl(0.045, 0.045, 0.025, 0x5f7a2a, 5, x, s * h / 4 + 0.01, z)); }
    const leaf = box(0.02, 0.5, 0.08, 0x5fae42, x + 0.1, h - 0.1, z); leaf.rotation.z = -0.7; leaf.rotation.y = a; g.add(leaf);
  }
  bake(g); return g;
}
function oreRock(seed, color, size) {
  const g = createRock(seed, size), r = rng(seed + 9);
  const ore = new THREE.MeshStandardMaterial({ color, flatShading: true, roughness: 0.4, metalness: 0.5, emissive: color, emissiveIntensity: color === 0xf2c230 ? 0.25 : 0.05 });
  for (let i = 0; i < 7; i++) {
    const a = r() * Math.PI * 2, el = 0.2 + r() * 0.9;
    const c = mesh(new THREE.OctahedronGeometry(size * (0.12 + r() * 0.08)), ore);
    c.position.set(Math.cos(a) * Math.cos(el) * size * 0.72, size * 0.3 + Math.sin(el) * size * 0.45, Math.sin(a) * Math.cos(el) * size * 0.72);
    c.rotation.set(r() * 3, r() * 3, 0); g.add(c);
  }
  return g;
}
function driftwood(seed) {
  const g = new THREE.Group(), r = rng(seed);
  for (let i = 0; i < 3; i++) { const p = box(0.9 + r() * 0.5, 0.06, 0.16, tint(0x9a8a74, r, 0.2), (r() - 0.5) * 0.4, 0.05 + i * 0.05, (r() - 0.5) * 0.5); p.rotation.y = r() * 3; p.rotation.z = (r() - 0.5) * 0.2; g.add(p); }
  const c = createCrate(0.34, r); c.position.set(0.3, 0, 0.2); c.rotation.set(0.1, 0.6, 0.15); g.add(c);
  g.add(rope([V(-0.3, 0.12, -0.1), V(0, 0.05, 0.1), V(0.25, 0.2, 0.2)], 0.012));
  bake(g); return g;
}
function fishSwarm(seed) {
  const g = new THREE.Group(), r = rng(seed), fish = [];
  const ringMat = new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.35, depthWrite: false });
  const ring = new THREE.Mesh(new THREE.RingGeometry(0.75, 0.85, 20).rotateX(-Math.PI / 2), ringMat); ring.position.y = 0.2; g.add(ring);
  const fm = new THREE.MeshStandardMaterial({ color: 0x1d4a5a, transparent: true, opacity: 0.75, flatShading: true });
  for (let i = 0; i < 5; i++) { const f = new THREE.Mesh(new THREE.ConeGeometry(0.06, 0.28, 4).rotateZ(-Math.PI / 2), fm); g.add(f); fish.push({ f, a: r() * 6.28, d: 0.25 + r() * 0.45, s: 0.8 + r() * 0.6 }); }
  g.userData.update = t => {
    fish.forEach(o => { const a = o.a + t * o.s; o.f.position.set(Math.cos(a) * o.d, 0.05 + Math.sin(t * 3 + o.a) * 0.03, Math.sin(a) * o.d); o.f.rotation.y = -a - Math.PI / 2; });
    const k = (t * 0.5 + seed * 0.1) % 1; ring.scale.setScalar(0.6 + k * 0.8); ringMat.opacity = 0.4 * (1 - k);
  };
  return g;
}
function buriedChest(seed) {
  const g = new THREE.Group(), c = createChest(seed); c.scale.setScalar(0.8); c.position.y = -0.12; c.rotation.z = 0.15; g.add(c);
  const mound = mesh(new THREE.IcosahedronGeometry(0.5, 1), 0xd9bf86); mound.scale.set(1.2, 0.25, 1); g.add(mound);
  const cross = box(0.5, 0.02, 0.07, 0xa3302a, 0.6, 0.02, 0.4); cross.rotation.y = 0.8; g.add(cross);
  const cross2 = box(0.5, 0.02, 0.07, 0xa3302a, 0.6, 0.02, 0.4); cross2.rotation.y = -0.8; g.add(cross2);
  return g;
}
// Modell eines Rohstoff-Knotens (seed sorgt für Abwechslung)
export function createNode(type, seed, r = Math.random) {
  switch (type) {
    case 'palme': return createPalm(1000 + seed, 4.4 + r() * 1.8);
    case 'baum': return createBroadleafTree(2000 + seed, 3.6 + r() * 1.3);
    case 'banane': return createBanana(3000 + seed, 1.3 + r() * 0.5);
    case 'busch': return createBush(4000 + seed, 0.6 + r() * 0.35);
    case 'beeren': return berryBush(5000 + seed);
    case 'gras': { const g = createGrass(6000 + seed, 0.55); const f = createFern(6500 + seed, 0.45); f.position.x = 0.15; g.add(f); return g; }
    case 'kiesel': { const g = new THREE.Group(); for (let i = 0; i < 3; i++) { const k = createRock(7000 + seed * 3 + i, 0.14 + r() * 0.08); k.position.set((r() - 0.5) * 0.5, -0.03, (r() - 0.5) * 0.5); g.add(k); } return g; }
    case 'fels': return createRock(8000 + seed, 0.8 + r() * 0.5);
    case 'eisen': return oreRock(9000 + seed, 0xb5652d, 0.85);
    case 'gold': return oreRock(9500 + seed, 0xf2c230, 0.85);
    case 'zucker': return sugarCane(10000 + seed);
    case 'wrack': return driftwood(11000 + seed);
    case 'fisch': return fishSwarm(seed);
    case 'truhe': return buriedChest(seed);
  }
  return new THREE.Group();
}

/* ---------- Dorfbauten ---------- */

// Dorflager: Plane auf Pfosten, Kisten, Fässer, Säcke und die Piratenflagge
export function createStockpile() {
  const g = new THREE.Group(), r = rng(31), S = STYLE[0];
  for (const [x, z] of [[-1, -0.8], [1, -0.8], [-1, 0.8], [1, 0.8]]) g.add(cyl(0.05, 0.06, 1.5, S.pole, 6, x, 0.75, z));
  const tarp = box(2.3, 0.04, 1.9, S.canvas, 0, 1.52, 0); tarp.rotation.z = 0.08; g.add(tarp);
  for (let i = 0; i < 3; i++) g.add(box(2.32, 0.045, 0.12, S.patches[i], 0, 1.53, -0.6 + i * 0.6));
  const items = [[-0.6, -0.4, 'crate'], [-0.25, -0.45, 'crate'], [-0.45, -0.1, 'crate2'], [0.5, -0.4, 'barrel'], [0.75, -0.1, 'barrel'], [0.4, 0.3, 'sack'], [0.15, 0.4, 'sack'], [-0.6, 0.45, 'logs']];
  for (const [x, z, k] of items) {
    let o;
    if (k === 'crate') o = createCrate(0.38, r); else if (k === 'crate2') { o = createCrate(0.3, r); o.position.y = 0.38; }
    else if (k === 'barrel') o = createBarrel(COMMON.wood, 0.9); else if (k === 'sack') o = createSack(r);
    else { o = new THREE.Group(); for (let i = 0; i < 5; i++) { const l = cyl(0.07, 0.07, 0.8, tint(0x6b4a2e, r, 0.15), 6, 0, 0.07 + (i > 2 ? 0.12 : 0), (i % 3 - 1) * 0.15 + (i > 2 ? 0.07 : 0)); l.rotation.z = Math.PI / 2; o.add(l); } }
    o.position.x = x; o.position.z = z; g.add(o);
  }
  const f = flagPole(2.4, 0.8); f.position.set(1.15, 0, 0.95); g.add(f);
  g.add(lantern(-1, 1.25, 0.8, 0.6));
  return finish(g, 'Dorflager');
}

export function createCampfire() {
  const g = new THREE.Group(), r = rng(41);
  g.add(cyl(0.55, 0.6, 0.02, 0x4a3b2a, 12, 0, 0.01, 0));
  for (let i = 0; i < 11; i++) { const a = i / 11 * Math.PI * 2, s = mesh(new THREE.DodecahedronGeometry(0.11, 0), tint(W.stone, r, 0.3)); s.position.set(Math.cos(a) * 0.42, 0.06, Math.sin(a) * 0.42); s.scale.y = 0.7; s.rotation.set(r() * 3, r() * 3, 0); g.add(s); }
  for (let i = 0; i < 5; i++) { const l = cyl(0.04, 0.05, 0.5, 0x3a2a1c, 5, 0, 0.1, 0); l.rotation.set(Math.PI / 2 - 0.4, i * 1.25, 0); g.add(l); }
  g.add(fire(0, 0.08, 0, 1.3));
  const sm = smoke(7, 2.4, 0.08); sm.position.y = 0.7; g.add(sm);
  // Spieß mit Fisch
  for (const s of [-1, 1]) { g.add(cyl(0.02, 0.02, 0.7, W.dark, 4, 0.55 * s, 0.35, 0)); }
  const spit = cyl(0.015, 0.015, 1.3, W.pale, 4, 0, 0.66, 0); spit.rotation.z = Math.PI / 2; g.add(spit);
  const fish = mesh(new THREE.ConeGeometry(0.07, 0.32, 5), 0xc9884a); fish.rotation.z = Math.PI / 2; fish.position.set(0.15, 0.62, 0); g.add(fish);
  const log = cyl(0.09, 0.1, 0.8, 0x9a8a74, 6, 0, 0.09, 0.95); log.rotation.z = Math.PI / 2; g.add(log);
  return finish(g, 'Lagerfeuer');
}

export function createWorkbench() {
  const g = new THREE.Group(), r = rng(51);
  g.add(box(1.4, 0.08, 0.7, COMMON.woodLight, 0, 0.62, 0));
  for (const [x, z] of [[-0.6, -0.28], [0.6, -0.28], [-0.6, 0.28], [0.6, 0.28]]) g.add(box(0.08, 0.6, 0.08, COMMON.beam, x, 0.3, z));
  g.add(box(1.3, 0.05, 0.05, COMMON.beam, 0, 0.18, 0.28)); g.add(box(1.3, 0.05, 0.05, COMMON.beam, 0, 0.18, -0.28));
  g.add(box(0.06, 0.06, 0.26, W.iron, 0.4, 0.69, 0.05)); { const hd = box(0.03, 0.22, 0.03, W.pale, 0.4, 0.68, -0.08); hd.rotation.x = 1.5; g.add(hd); }
  const saw = box(0.5, 0.12, 0.012, 0xbfc4c8, -0.25, 0.67, -0.15); saw.rotation.x = -Math.PI / 2; g.add(saw);
  g.add(box(0.3, 0.06, 0.12, COMMON.wood, -0.3, 0.69, 0.15));
  const vise = box(0.12, 0.14, 0.12, W.iron, 0.62, 0.72, 0.25); g.add(vise);
  const stump = cyl(0.25, 0.28, 0.4, 0x7a5a38, 8, 1.05, 0.2, 0.55); g.add(stump); g.add(cyl(0.24, 0.24, 0.01, 0xd9b07a, 8, 1.05, 0.405, 0.55));
  const axe = box(0.03, 0.5, 0.03, W.pale, 1.05, 0.6, 0.55); axe.rotation.z = 0.3; g.add(axe);
  for (let i = 0; i < 4; i++) { const p = box(0.9, 0.04, 0.16, tint(COMMON.woodLight, r, 0.15), -0.1, 0.03 + i * 0.045, -0.75); p.rotation.y = 0.1; g.add(p); }
  return finish(g, 'Werkbank');
}

// Sammlerhütte: offener Unterstand mit Reetdach, Körbe voller Beeren und Bananen, kleiner Zaun
export function createGatherer() {
  const g = new THREE.Group(), r = rng(61), S = STYLE[1];
  for (const [x, z] of [[-0.8, -0.6], [0.8, -0.6], [-0.8, 0.6], [0.8, 0.6]]) g.add(cyl(0.05, 0.06, 1.2, S.beam, 6, x, 0.6, z));
  const roof = thatchRoof(1.8, 1.4, 0.7, r); roof.position.y = 1.2; g.add(roof);
  g.add(box(1.6, 0.06, 0.5, COMMON.wood, 0, 0.45, -0.35));
  for (const [x, c] of [[-0.5, 0xc23a4a], [0, 0xe8c53a], [0.5, 0x6fbf4a]]) {
    g.add(cyl(0.17, 0.13, 0.16, 0xb38d3e, 9, x, 0.56, -0.35));
    for (let i = 0; i < 5; i++) { const f = mesh(new THREE.SphereGeometry(0.05, 5, 4), c); f.position.set(x + (r() - 0.5) * 0.18, 0.66, -0.35 + (r() - 0.5) * 0.16); g.add(f); }
  }
  for (let i = 0; i < 7; i++) g.add(box(0.05, 0.4, 0.05, COMMON.beam, -1.2 + i * 0.4, 0.2, 1.05));
  g.add(box(2.5, 0.04, 0.04, COMMON.beam, 0, 0.3, 1.05));
  const b = createBush(77, 0.5); b.position.set(-1.1, 0, 0.6); g.add(b);
  const s = createSack(r); s.position.set(0.5, 0, 0.3); g.add(s);
  return finish(g, 'Sammlerhütte');
}

// Steinbruch: Steinblöcke, Holzgerüst mit Flaschenzug
export function createQuarry() {
  const g = new THREE.Group(), r = rng(71);
  for (let i = 0; i < 7; i++) { const b = box(0.4 + r() * 0.2, 0.3, 0.35, tint(W.stone3, r, 0.2), -0.6 + (i % 4) * 0.42, 0.15 + Math.floor(i / 4) * 0.3, -0.4 + (i > 3 ? 0.1 : 0)); b.rotation.y = (r() - 0.5) * 0.3; g.add(b); }
  const rock = createRock(73, 0.8); rock.position.set(0.6, 0, 0.5); g.add(rock);
  const top = V(0.2, 2.1, 0.1);
  for (const [x, z] of [[-0.6, -0.5], [0.9, -0.4], [0.3, 0.9]]) g.add(beamBetween(V(x, 0, z), top, 0.08, COMMON.beam));
  g.add(cyl(0.08, 0.08, 0.1, W.iron, 8, top.x, top.y - 0.15, top.z));
  g.add(rope([top.clone().add(V(0, -0.15, 0)), V(0.25, 1.1, 0.15), V(0.3, 0.8, 0.2)], 0.015));
  g.add(box(0.3, 0.25, 0.3, W.stone, 0.3, 0.65, 0.2));
  const pick = box(0.03, 0.5, 0.03, W.pale, -0.9, 0.25, 0.5); pick.rotation.z = 0.5; g.add(pick);
  return finish(g, 'Steinbruch');
}

// Schmiede: gemauerte Esse mit Schornstein, Amboss, Wassertrog, Vordach
export function createForge() {
  const g = new THREE.Group(), r = rng(81), S = STYLE[1];
  g.add(box(1.0, 0.8, 0.9, W.stone2, -0.4, 0.4, -0.3));
  g.add(box(0.8, 0.12, 0.7, W.stone3, -0.4, 0.86, -0.3));
  const coals = mesh(new THREE.BoxGeometry(0.5, 0.06, 0.4), new THREE.MeshStandardMaterial({ color: 0xff5a1a, emissive: 0xff4a10, emissiveIntensity: 1.6 })); coals.position.set(-0.4, 0.93, -0.25); g.add(coals);
  g.add(box(0.5, 1.6, 0.5, W.stone, -0.55, 1.7, -0.55));
  const sm = smoke(7, 2.2, 0.1); sm.position.set(-0.55, 2.55, -0.55); g.add(sm);
  g.add(fire(-0.4, 0.93, -0.2, 0.8));
  // Amboss
  g.add(cyl(0.16, 0.2, 0.4, 0x6b4a2e, 7, 0.6, 0.2, 0.2));
  g.add(box(0.42, 0.12, 0.18, W.iron, 0.6, 0.46, 0.2));
  const horn = mesh(new THREE.ConeGeometry(0.07, 0.2, 5), W.iron); horn.rotation.z = -Math.PI / 2; horn.position.set(0.9, 0.48, 0.2); g.add(horn);
  { const hm = box(0.03, 0.22, 0.03, W.pale, 0.55, 0.6, 0.15); hm.rotation.z = 1.2; g.add(hm); }
  // Wassertrog
  g.add(box(0.7, 0.3, 0.35, COMMON.wood, 0.6, 0.15, -0.6));
  const water = box(0.62, 0.02, 0.27, 0x2b8aa0, 0.6, 0.29, -0.6); g.add(water);
  // Vordach
  for (const [x, z] of [[1.0, 0.8], [-1.0, 0.8]]) g.add(cyl(0.05, 0.06, 1.5, S.beam, 6, x, 0.75, z));
  const roof = box(2.2, 0.06, 1.0, S.roof, 0, 1.5, 0.45); roof.rotation.x = 0.25; g.add(roof);
  const bars = createCrate(0.3, r); bars.position.set(-1.0, 0, 0.4); g.add(bars);
  return finish(g, 'Schmiede');
}

// Erzmine: Stolleneingang im Felshügel mit Balkenrahmen, Lore auf Schienen
export function createMine() {
  const g = new THREE.Group(), r = rng(91);
  const hill = mesh(new THREE.IcosahedronGeometry(1.5, 1), W.stone2); hill.scale.set(1.1, 0.75, 1); hill.position.set(0, 0.2, -0.5); g.add(hill);
  const hill2 = createRock(93, 0.9); hill2.position.set(0.9, 0, -0.9); g.add(hill2);
  g.add(box(0.9, 1.0, 0.1, 0x151210, 0, 0.5, 0.55));
  for (const x of [-0.5, 0.5]) g.add(box(0.12, 1.15, 0.12, COMMON.beam, x, 0.57, 0.62));
  g.add(box(1.25, 0.14, 0.16, COMMON.beam, 0, 1.15, 0.62));
  g.add(lantern(0.5, 1.0, 0.75, 0.5));
  for (const x of [-0.2, 0.2]) g.add(box(0.04, 0.03, 1.6, W.iron, x, 0.02, 1.2));
  for (let i = 0; i < 6; i++) g.add(box(0.6, 0.03, 0.1, COMMON.wood, 0, 0.01, 0.55 + i * 0.27));
  const cart = new THREE.Group(); cart.position.set(0, 0.1, 1.4); g.add(cart);
  cart.add(box(0.45, 0.25, 0.6, W.iron, 0, 0.2, 0));
  for (let i = 0; i < 5; i++) { const o = mesh(new THREE.OctahedronGeometry(0.08), i % 2 ? 0xb5652d : W.stone); o.position.set((r() - 0.5) * 0.3, 0.35, (r() - 0.5) * 0.4); cart.add(o); }
  for (const [x, z] of [[-0.2, -0.2], [0.2, -0.2], [-0.2, 0.2], [0.2, 0.2]]) { const w = cyl(0.07, 0.07, 0.04, 0x2a2a2a, 8, x * 1.2, 0.05, z); w.rotation.x = Math.PI / 2; w.rotation.z = Math.PI / 2; cart.add(w); }
  return finish(g, 'Erzmine');
}

// Eigene Dorfmodelle (die übrigen kommen aus shared/catalog.js)
export const VILLAGE_MODELS = {
  lager: createStockpile, feuer: createCampfire, werkbank: createWorkbench, sammler: createGatherer,
  steinbruch: createQuarry, schmiede: createForge, mine: createMine,
};
