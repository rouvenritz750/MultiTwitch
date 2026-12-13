// Schiffe des Spielers: Handelsschiffe (Fleute, Kauffahrer) und Kriegsschiffe (Kaperbrigantine, Schwarze Galeone).
// Schaluppe und Galeone kommen aus models-detail.js. Maßstab wie überall: 1 Einheit ≈ 2 m, Bug zeigt nach +x.
import * as THREE from 'three';
import { mat, rng, mesh, box, cyl, W, lantern, wavingFlag, collectUpdates, createBarrel, createCrate, createSack, createCannon, createPirate, bake } from './kit.js';
import { makeHull, squareSail, triSail, plankColor, createGalleon } from './models-detail.js';
import { createSoldier, createHorse, createCatapult } from './people.js';
import { shipMotion, muzzleMark } from './anim.js';

const MERCHANT_RED = 0x9c2f26;

function addDeck(g, H, x0, x1, y, color = 0xb08550) {
  const outline = new THREE.Shape(), xs = [];
  for (let x = x0; x <= x1; x += 0.25) xs.push(x);
  xs.forEach((x, i) => i ? outline.lineTo(x, H.halfW(x) * 0.96) : outline.moveTo(x, H.halfW(x) * 0.96));
  [...xs].reverse().forEach(x => outline.lineTo(x, -H.halfW(x) * 0.96));
  const geo = new THREE.ShapeGeometry(outline); geo.rotateX(Math.PI / 2);
  const d = mesh(geo, mat(color, { side: THREE.DoubleSide })); d.position.y = y; g.add(d);
  for (let i = -4; i <= 4; i++) g.add(box(x1 - x0 - 0.8, 0.012, 0.012, 0x7a5a36, (x0 + x1) / 2, y + 0.006, i * 0.22));
}
function railing(g, H, x0, x1, dy = 0.28, post = W.pale, top = W.dark) {
  for (let x = x0; x <= x1; x += 0.4) {
    const y = H.top(x);
    for (const s of [1, -1]) g.add(box(0.05, dy - 0.02, 0.05, post, x, y + dy / 2, s * H.zAt(x, y) * 0.97));
  }
  for (const s of [1, -1]) {
    const pts = []; for (let x = x0; x <= x1; x += 0.3) pts.push(new THREE.Vector3(x, H.top(x) + dy, s * H.zAt(x, H.top(x)) * 0.97));
    g.add(mesh(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts), 50, 0.045, 4), top));
  }
}
function gunPorts(g, H, xs, y, lid = W.red) {
  for (const s of [1, -1]) for (const x of xs) {
    const z = s * (H.zAt(x, y) + 0.02);
    g.add(box(0.3, 0.27, 0.05, 0x1a120c, x, y, z));
    const l = box(0.34, 0.3, 0.04, lid, x, y + 0.3, z + s * 0.11); l.rotation.x = s * -1.0; g.add(l);
    const gun = cyl(0.065, 0.085, 0.46, W.iron, 8, x, y, z + s * 0.11); gun.rotation.x = Math.PI / 2; g.add(gun);
    muzzleMark(g, x, y, z + s * 0.36, -s * Math.PI / 2, s);
  }
}
// Mast mit Rahsegeln und Wanten
function rigMast(g, H, rig, { x, baseY, h, w, tiers, phase, r, sail = 0xf0e4c6, patches = true }) {
  g.add(cyl(0.07, 0.14, h, W.dark, 8, x, baseY + h / 2, 0));
  const topY = baseY + h * 0.6;
  g.add(cyl(0.4, 0.36, 0.11, W.mid, 10, x, topY, 0));
  let y = baseY + 1.5, ww = w, hh = h * 0.23;
  for (let t = 0; t < tiers; t++) {
    const yard = cyl(0.045, 0.045, ww + 0.4, W.dark, 6, x + 0.12, y + hh, 0); yard.rotation.x = Math.PI / 2; g.add(yard);
    const s = squareSail(ww, hh * 0.95, 0.5 * (ww / 4), phase + t, r, { color: sail, patches });
    s.rotation.y = Math.PI / 2; s.position.set(x + 0.17, y + hh / 2, 0); g.add(s);
    y += hh + 0.11; ww *= 0.78; hh *= 0.82;
  }
  const mastTop = new THREE.Vector3(x, topY, 0);
  for (const s of [1, -1]) {
    const feet = [-0.45, 0, 0.45].map(dx => new THREE.Vector3(x + dx, H.top(x + dx) + 0.1, s * H.zAt(x + dx, H.top(x + dx))));
    feet.forEach(f => rig.push(mastTop.clone().setZ(s * 0.14), f));
    for (let k = 0.15; k < 0.95; k += 0.12) rig.push(feet[0].clone().lerp(mastTop, k), feet[2].clone().lerp(mastTop, k));
  }
  return baseY + h;
}
let tradeTex;
// Handelsflagge: rot mit goldener Münze und gekreuzten Säbeln (Piraten-Handelsgilde)
function tradeFlagTexture() {
  if (tradeTex) return tradeTex;
  const c = document.createElement('canvas'); c.width = 256; c.height = 160;
  const x = c.getContext('2d');
  x.fillStyle = '#9c2f26'; x.fillRect(0, 0, 256, 160);
  x.strokeStyle = '#f1ece0'; x.lineWidth = 10; x.lineCap = 'round';
  x.beginPath(); x.moveTo(70, 130); x.lineTo(186, 30); x.moveTo(70, 30); x.lineTo(186, 130); x.stroke();
  x.fillStyle = '#e8b83a'; x.beginPath(); x.arc(128, 80, 34, 0, 7); x.fill();
  x.strokeStyle = '#a8801e'; x.lineWidth = 5; x.beginPath(); x.arc(128, 80, 26, 0, 7); x.stroke();
  x.fillStyle = '#a8801e'; x.font = 'bold 36px sans-serif'; x.textAlign = 'center'; x.textBaseline = 'middle'; x.fillText('$', 128, 82);
  tradeTex = new THREE.CanvasTexture(c); tradeTex.colorSpace = THREE.SRGBColorSpace;
  return tradeTex;
}
const tradeFlag = (w, h) => wavingFlag(w, h, null, tradeFlagTexture());
const lines = pts => new THREE.LineSegments(new THREE.BufferGeometry().setFromPoints(pts), new THREE.LineBasicMaterial({ color: 0x3b2c1d }));
const cargo = (g, list, r) => list.forEach(([kind, x, y, z]) => {
  const o = kind === 'b' ? createBarrel() : kind === 's' ? createSack(r) : createCrate(0.42, r);
  o.position.set(x, y, z); o.rotation.y = r() * 0.6; g.add(o);
});
const crew = (g, list) => list.forEach(([x, y, z, ry, seed]) => { const p = createPirate(seed, { lite: true }); p.position.set(x, y, z); p.rotation.y = ry; g.add(p); });

/* ---------- Fleute: bauchiges Frachtschiff mit hohem, schmalem Heck ---------- */

export function createFluyt() {
  const g = new THREE.Group(), r = rng(14);
  const H = makeHull({ L: 11, W: 2.05, D: 1.25, deck: 1.2, bowRise: 0.35, sternRise: 1.0, transom: 0.42, nS: 44, nP: 24,
    color: plankColor(2, { wales: [[0.55, 0.64, 0x2b1a0e], [1.05, 1.14, 0x3c6f6a]], below: -0.6, base: [0x6b4a2a, 0x7a5532, 0x5e4026] }) });
  g.add(H.mesh);
  addDeck(g, H, -5.45, 5.3, 1.0);
  railing(g, H, -4.2, 5.0);
  // hohes Achterschiff mit Kajüte
  const aft = new THREE.Group(); aft.position.set(-4.4, 1.0, 0); g.add(aft);
  aft.add(box(1.9, 0.95, H.halfW(-4.4) * 1.8, 0x7a5532, 0, 0.47, 0));
  aft.add(box(2.0, 0.08, H.halfW(-4.4) * 1.9, W.dark, 0, 0.98, 0));
  for (const z of [-0.45, 0.45]) aft.add(box(0.05, 0.3, 0.28, mat(0xffc35a, { emissive: 0xffa030, emissiveIntensity: 0.8 }), 0.96, 0.55, z));
  aft.add(box(0.06, 0.7, 0.45, W.dark, 0.96, 0.35, 0));
  g.add(box(0.07, 0.42, H.halfW(-5.4) * 1.6, 0x3c6f6a, -5.5, 1.75, 0));
  g.add(lantern(-5.6, 2.55, 0, 0.9));
  g.add(box(0.4, 1.7, 0.08, W.dark, -5.55, 0, 0));
  // Laderaumluken, Ladebaum, Fracht
  for (const x of [1.6, -0.9]) { g.add(box(1.0, 0.14, 0.95, W.mid, x, 1.07, 0)); for (let i = 0; i < 4; i++) g.add(box(0.04, 0.15, 0.95, W.dark, x - 0.38 + i * 0.25, 1.08, 0)); }
  cargo(g, [['c', 2.6, 1.0, 0.7], ['c', 2.6, 1.42, 0.7], ['c', 3.0, 1.0, 0.55], ['b', 0.3, 1.0, -0.9], ['b', 0.0, 1.0, -0.95], ['s', 0.4, 1.0, 0.85], ['s', 0.1, 1.0, 0.9], ['c', -2.2, 1.0, -0.7]], r);
  const boom = cyl(0.035, 0.035, 2.6, W.dark, 6, 1.2, 2.0, 0.4); boom.rotation.z = Math.PI / 2 - 0.45; g.add(boom);
  // Takelage: Fock und Groß mit Rahsegeln, Besan mit Lateinersegel
  const rig = [];
  const fTop = rigMast(g, H, rig, { x: 3.1, baseY: 1.0, h: 7.2, w: 3.0, tiers: 2, phase: 0, r });
  const mTop = rigMast(g, H, rig, { x: 0.3, baseY: 1.0, h: 8.6, w: 3.4, tiers: 3, phase: 2, r });
  g.add(cyl(0.06, 0.1, 5.2, W.dark, 8, -3.6, 2.0 + 2.6, 0));
  g.add(triSail([[-3.5, 2.6, 0], [-3.5, 6.6, 0], [-5.9, 2.8, 0]], 0.3, 5));
  const bsp = cyl(0.05, 0.09, 3.4, W.dark, 6, 6.3, 1.8, 0); bsp.rotation.z = -Math.PI / 2 + 0.3; g.add(bsp);
  g.add(triSail([[3.2, 7.4, 0], [7.6, 2.3, 0], [3.4, 1.6, 0]], 0.28, 3));
  rig.push(new THREE.Vector3(3.1, fTop, 0), new THREE.Vector3(7.9, 2.4, 0), new THREE.Vector3(0.3, mTop, 0), new THREE.Vector3(3.1, fTop - 0.6, 0),
    new THREE.Vector3(0.3, mTop - 0.8, 0), new THREE.Vector3(-3.6, 7.2, 0));
  g.add(lines(rig));
  const f = tradeFlag(1.1, 0.7); f.position.set(0.3, mTop + 0.05, 0); f.rotation.y = Math.PI; g.add(f);
  const ens = tradeFlag(0.9, 0.56); ens.position.set(-5.7, 2.9, 0); ens.rotation.y = Math.PI; g.add(ens);
  g.add(cyl(0.02, 0.025, 1.0, W.dark, 5, -5.55, 2.4, 0));
  crew(g, [[-3.8, 1.98, 0, Math.PI, 3], [1.9, 1.0, -0.5, 0.4, 5], [-1.6, 1.0, 0.6, 2.0, 2]]);
  g.userData.name = 'Fleute';
  g.userData.update = shipMotion(g, { roll: 0.04, pitch: 0.025, bob: 0.06, fr: 0.8, fp: 0.6, fb: 1.1, bow: H.xB, stern: H.xS, hw: H.halfW(0) });
  bake(g);
  return collectUpdates(g);
}

/* ---------- Kauffahrer: großes, leicht bewaffnetes Handelsschiff ---------- */

export function createMerchantman() {
  const g = new THREE.Group(), r = rng(31);
  const H = makeHull({ L: 14.5, W: 2.45, D: 1.45, deck: 1.5, bowRise: 0.5, sternRise: 0.9, transom: 0.8, nS: 52, nP: 28,
    color: plankColor(4, { wales: [[0.62, 0.72, 0x2b1a0e], [1.22, 1.32, 0x3c6f6a], [1.62, 1.7, 0xd9a93a]], below: -0.65, base: [0x684426, 0x76502c, 0x5c3c22] }) });
  g.add(H.mesh);
  addDeck(g, H, -7.1, 7.0, 1.3);
  railing(g, H, -6.9, 6.6, 0.3);
  gunPorts(g, H, [-3.4, -1.2, 1.0, 3.2], 0.95, 0x3c6f6a);
  // Achterkastell mit Galerie und Heckfenstern
  g.add(box(3.4, 0.1, H.halfW(-5.6) * 2 - 0.1, W.light, -5.6, 2.15, 0));
  g.add(box(0.1, 0.85, H.halfW(-3.9) * 2 - 0.15, W.mid, -3.9, 1.72, 0));
  for (const z of [-0.7, 0.7]) g.add(box(0.06, 0.32, 0.3, mat(0xffc35a, { emissive: 0xffa030, emissiveIntensity: 0.8 }), -3.84, 1.7, z));
  g.add(box(0.08, 0.5, H.halfW(-7.2) * 1.7, W.gold, -7.28, 1.9, 0));
  for (let i = -2; i <= 2; i++) g.add(box(0.06, 0.34, 0.3, mat(0xffc35a, { emissive: 0xffa030, emissiveIntensity: 0.8 }), -7.33, 1.9, i * 0.42));
  for (const z of [-1.1, 1.1]) g.add(lantern(-7.4, 2.95, z));
  g.add(box(0.5, 2.2, 0.1, W.dark, -7.35, 0.1, 0));
  g.add(box(2.0, 0.1, H.halfW(5.8) * 2 - 0.1, W.light, 6.0, 1.95, 0));
  // Fracht auf dem Hauptdeck
  const stack = [];
  for (let i = 0; i < 3; i++) for (let k = 0; k < 2; k++) stack.push(['c', -1.8 + i * 0.5, 1.3 + k * 0.42, 0.75 - k * 0.05]);
  for (let i = 0; i < 3; i++) stack.push(['c', -1.6 + i * 0.5, 1.3, -0.75]);
  cargo(g, [...stack, ['b', 1.8, 1.3, 0.9], ['b', 2.1, 1.3, 0.7], ['b', 1.95, 1.75, 0.8], ['s', 2.4, 1.3, -0.9], ['s', 2.0, 1.3, -1.0], ['s', 2.2, 1.55, -0.95]], r);
  g.add(box(1.2, 0.16, 1.0, W.mid, 0.4, 1.38, 0));
  const rig = [];
  const fTop = rigMast(g, H, rig, { x: 4.0, baseY: 1.3, h: 9.2, w: 4.0, tiers: 3, phase: 0, r });
  const mTop = rigMast(g, H, rig, { x: -0.6, baseY: 1.3, h: 11.0, w: 4.6, tiers: 3, phase: 3, r });
  const zTop = rigMast(g, H, rig, { x: -4.9, baseY: 2.15, h: 7.2, w: 2.8, tiers: 2, phase: 6, r });
  g.add(triSail([[-5.0, 3.4, 0], [-5.0, 8.2, 0], [-7.6, 3.5, 0]], 0.3, 7));
  const bsp = cyl(0.07, 0.11, 4.6, W.dark, 6, 8.4, 2.6, 0); bsp.rotation.z = -Math.PI / 2 + 0.3; g.add(bsp);
  g.add(triSail([[4.1, 9.6, 0], [10.3, 3.3, 0], [4.4, 2.2, 0]], 0.3, 3));
  g.add(triSail([[4.1, 7.2, 0], [8.4, 2.8, 0], [4.3, 2.1, 0]], 0.25, 4));
  rig.push(new THREE.Vector3(4.0, fTop, 0), new THREE.Vector3(10.6, 3.3, 0), new THREE.Vector3(-0.6, mTop, 0), new THREE.Vector3(4.0, fTop - 0.5, 0),
    new THREE.Vector3(-0.6, mTop - 0.6, 0), new THREE.Vector3(-4.9, zTop, 0), new THREE.Vector3(-4.9, zTop, 0), new THREE.Vector3(-7.3, 2.6, 0));
  g.add(lines(rig));
  const f = tradeFlag(1.5, 0.95); f.position.set(-0.6, mTop + 0.05, 0); f.rotation.y = Math.PI; g.add(f);
  const ens = tradeFlag(1.2, 0.75); ens.position.set(-7.5, 3.4, 0); ens.rotation.y = Math.PI; g.add(ens);
  g.add(cyl(0.025, 0.03, 1.4, W.dark, 5, -7.35, 2.8, 0));
  for (const s of [1, -1]) { const c = createCannon(); c.position.set(-6.2, 2.2, s * 0.95); c.rotation.y = s * Math.PI / 2; g.add(c); }
  crew(g, [[-5.2, 2.2, 0.3, Math.PI, 1], [0.9, 1.3, -1.0, 0.5, 4], [5.8, 2.0, 0.2, 0, 6], [-2.6, 1.3, 1.1, 2.4, 7]]);
  g.userData.name = 'Kauffahrer';
  g.userData.update = shipMotion(g, { roll: 0.03, pitch: 0.02, bob: 0.06, fr: 0.7, fp: 0.5, fb: 1.0, bow: H.xB, stern: H.xS, hw: H.halfW(0) });
  bake(g);
  return collectUpdates(g);
}

/* ---------- Kaperbrigantine: schnelles, leichtes Kriegsschiff ---------- */

export function createBrigantine() {
  const g = new THREE.Group(), r = rng(18);
  const H = makeHull({ L: 9.2, W: 1.4, D: 0.95, deck: 1.0, bowRise: 0.35, sternRise: 0.35, transom: 0.75, nS: 40, nP: 22,
    color: plankColor(3, { wales: [[0.5, 0.6, MERCHANT_RED], [0.92, 1.0, 0x1d1a18]], below: -0.4, belowColor: 0x2b2b2b, base: [0x2e2a28, 0x3a3430, 0x26221f] }) });
  g.add(H.mesh);
  addDeck(g, H, -4.5, 4.4, 0.82, 0xa47a48);
  railing(g, H, -4.4, 4.1, 0.25, 0x3a3430, MERCHANT_RED);
  gunPorts(g, H, [-2.2, -0.9, 0.4, 1.7], 0.62);
  // Achterdeck, Steuerrad
  g.add(box(1.8, 0.08, H.halfW(-3.6) * 2 - 0.1, W.light, -3.6, 1.2, 0));
  const wheel = mesh(new THREE.TorusGeometry(0.26, 0.035, 5, 14), W.mid); wheel.position.set(-3.1, 1.6, 0); wheel.rotation.y = Math.PI / 2; g.add(wheel);
  g.add(lantern(-4.7, 1.9, 0, 0.8));
  g.add(box(0.36, 1.3, 0.08, W.dark, -4.65, -0.05, 0));
  // Fockmast rahgetakelt, Großmast mit Gaffelsegel und Toppsegel
  const rig = [];
  const fTop = rigMast(g, H, rig, { x: 2.0, baseY: 0.82, h: 7.4, w: 2.9, tiers: 3, phase: 0, r, patches: false });
  g.add(cyl(0.07, 0.12, 8.2, W.dark, 8, -1.0, 0.82 + 4.1, 0));
  g.add(triSail([[-1.1, 1.6, 0], [-1.1, 6.9, 0], [-4.5, 1.8, 0]], 0.35, 4));
  const boom = cyl(0.04, 0.04, 3.6, W.dark, 6, -2.8, 1.6, 0); boom.rotation.z = Math.PI / 2; g.add(boom);
  const ts = squareSail(1.8, 1.1, 0.25, 6, r, { patches: false }); ts.rotation.y = Math.PI / 2; ts.position.set(-0.9, 7.5, 0); g.add(ts);
  const yd = cyl(0.03, 0.03, 2.1, W.dark, 6, -0.95, 8.05, 0); yd.rotation.x = Math.PI / 2; g.add(yd);
  const bsp = cyl(0.05, 0.08, 3.0, W.dark, 6, 5.4, 1.5, 0); bsp.rotation.z = -Math.PI / 2 + 0.28; g.add(bsp);
  g.add(triSail([[2.1, 7.0, 0], [6.6, 1.95, 0], [2.3, 1.3, 0]], 0.28, 2));
  rig.push(new THREE.Vector3(2.0, fTop, 0), new THREE.Vector3(6.9, 2.0, 0), new THREE.Vector3(-1.0, 9.0, 0), new THREE.Vector3(2.0, fTop - 0.4, 0),
    new THREE.Vector3(-1.0, 9.0, 0), new THREE.Vector3(-4.6, 1.3, 0));
  g.add(lines(rig));
  const f = wavingFlag(1.0, 0.62); f.position.set(-1.0, 9.05, 0); f.rotation.y = Math.PI; g.add(f);
  for (const s of [1, -1]) { const c = createCannon(); c.scale.setScalar(0.85); c.position.set(3.4, 0.82, s * 0.5); c.rotation.y = s * Math.PI / 2 + s * 0.4; g.add(c); }
  crew(g, [[-3.3, 1.2, 0.2, Math.PI, 2], [0.6, 0.82, 0.5, 0.2, 9], [3.0, 0.82, -0.3, 0, 4]]);
  g.userData.name = 'Kaperbrigantine';
  g.userData.update = shipMotion(g, { roll: 0.045, pitch: 0.03, bob: 0.05, fr: 1.0, fp: 0.7, fb: 1.3, bow: H.xB, stern: H.xS, hw: H.halfW(0) });
  bake(g);
  return collectUpdates(g);
}

/* ---------- Schwarze Galeone: Flaggschiff mit schwarzen Segeln ---------- */

export function createWarGalleon() {
  const inner = createGalleon({ sail: 0x2e2a2a, patches: false, wales: [[0.42, 0.56, 0xb8322a], [1.02, 1.12, 0xd9a93a], [1.45, 1.55, 0xb8322a]],
    base: [0x2a2422, 0x342c28, 0x221d1b], lid: 0xd9a93a, name: 'Schwarze Galeone' });
  // etwas größer als die normale Galeone; das Schaukeln bleibt beim inneren Modell
  const g = new THREE.Group(); inner.scale.setScalar(1.2); g.add(inner);
  g.userData.name = 'Schwarze Galeone';
  g.userData.update = t => inner.userData.update(t);
  return g;
}

/* ---------- Truppenschiff: breiter Rumpf, Soldaten an Deck, Landungsboote ---------- */

// Truppen an Deck: Reihen als Deckfiguren (ein Mesh je Figur), Offizier und Fahnenträger voll animiert
const troops = (g, list, lite = true) => list.forEach(([k, x, y, z, ry, seed]) => { const s = createSoldier(k, seed, { lite }); s.position.set(x, y, z); s.rotation.y = ry; s.userData.auto = false; g.add(s); });

export function createTroopship() {
  const g = new THREE.Group(), r = rng(52);
  const H = makeHull({ L: 11.5, W: 2.3, D: 1.2, deck: 1.15, bowRise: 0.4, sternRise: 0.7, transom: 0.7, nS: 44, nP: 24,
    color: plankColor(5, { wales: [[0.55, 0.65, 0x2b1a0e], [1.0, 1.1, MERCHANT_RED]], below: -0.55, base: [0x5e4026, 0x6b4a2a, 0x54391f] }) });
  g.add(H.mesh);
  addDeck(g, H, -5.6, 5.5, 0.95);
  railing(g, H, -5.4, 5.2, 0.3, W.pale, MERCHANT_RED);
  gunPorts(g, H, [-2.0, 0.4, 2.6], 0.7);
  // Achterdeck mit Kajüte
  g.add(box(2.2, 0.85, H.halfW(-4.4) * 1.8, 0x6b4a2a, -4.4, 1.38, 0));
  g.add(box(2.3, 0.08, H.halfW(-4.4) * 1.9, W.dark, -4.4, 1.83, 0));
  g.add(lantern(-5.7, 2.5, 0, 0.9));
  g.add(box(0.4, 1.6, 0.08, W.dark, -5.7, 0, 0));
  // Landungsboote an Davits
  for (const s of [1, -1]) {
    const b = new THREE.Group(); b.position.set(0.8, 1.55, s * (H.halfW(0.8) + 0.35)); g.add(b);
    b.add(box(1.8, 0.28, 0.55, 0x7a5532, 0, 0, 0)); b.add(box(1.6, 0.05, 0.45, W.dark, 0, 0.15, 0));
    for (const x of [-0.7, 0.7]) { g.add(cyl(0.03, 0.03, 0.9, W.dark, 5, 0.8 + x, 1.6, s * (H.halfW(0.8) + 0.05))); }
  }
  // Truppen an Deck in Reihen, Offizier auf dem Achterdeck
  const rows = [];
  for (let i = 0; i < 4; i++) for (const z of [-0.55, 0, 0.55]) rows.push([i % 2 ? 'musketier' : 'entermann', -2.4 + i * 0.75, 0.95, z, 0, i * 3 + z * 10 + 20]);
  troops(g, rows);
  troops(g, [['offizier', -4.0, 1.87, 0, 0, 7], ['fahnentraeger', 2.6, 0.95, 0.4, 0, 8]], false);
  // Takelage: zwei rahgetakelte Masten
  const rig = [];
  const fTop = rigMast(g, H, rig, { x: 2.0, baseY: 0.95, h: 7.4, w: 3.1, tiers: 2, phase: 1, r });
  const mTop = rigMast(g, H, rig, { x: -1.0, baseY: 0.95, h: 8.4, w: 3.4, tiers: 3, phase: 3, r });
  const bsp = cyl(0.05, 0.09, 3.2, W.dark, 6, 6.4, 1.7, 0); bsp.rotation.z = -Math.PI / 2 + 0.3; g.add(bsp);
  g.add(triSail([[2.1, 7.2, 0], [7.6, 2.2, 0], [2.3, 1.6, 0]], 0.28, 6));
  rig.push(new THREE.Vector3(2.0, fTop, 0), new THREE.Vector3(7.8, 2.3, 0), new THREE.Vector3(-1.0, mTop, 0), new THREE.Vector3(2.0, fTop - 0.5, 0),
    new THREE.Vector3(-1.0, mTop, 0), new THREE.Vector3(-5.6, 2.0, 0));
  g.add(lines(rig));
  const f = wavingFlag(1.1, 0.68); f.position.set(-1.0, mTop + 0.05, 0); f.rotation.y = Math.PI; g.add(f);
  g.userData.name = 'Truppenschiff';
  g.userData.update = shipMotion(g, { roll: 0.04, pitch: 0.025, bob: 0.06, fr: 0.85, fp: 0.6, fb: 1.1, bow: H.xB, stern: H.xS, hw: H.halfW(0) });
  bake(g);
  return collectUpdates(g);
}

/* ---------- Pferdetransporter: großer, flacher Dreimaster mit Pferdeständen und Rampe ---------- */

export function createHorseTransport() {
  const g = new THREE.Group(), r = rng(61);
  const H = makeHull({ L: 15, W: 2.7, D: 1.4, deck: 1.4, bowRise: 0.45, sternRise: 0.8, transom: 0.9, nS: 52, nP: 28,
    color: plankColor(6, { wales: [[0.6, 0.7, 0x2b1a0e], [1.2, 1.3, 0x3c6f6a]], below: -0.65, base: [0x6b4a2a, 0x76502c, 0x5c3c22] }) });
  g.add(H.mesh);
  addDeck(g, H, -7.3, 7.1, 1.2);
  railing(g, H, -7.0, 6.8, 0.32);
  // Pferdestände mit Trennwänden und Stroh
  for (let i = 0; i < 4; i++) {
    const x = -3.4 + i * 1.5;
    g.add(box(1.35, 0.03, 1.9, W.straw, x, 1.22, 0));
    for (const z of [-1.0, 1.0]) g.add(box(1.35, 0.45, 0.06, W.mid, x, 1.45, z));
    g.add(box(0.06, 0.45, 1.9, W.mid, x - 0.7, 1.45, 0));
    const h = createHorse([0x6b4426, 0x2a1d14, 0x8a6a48, 0xd8cdb4][i], { lite: true }); h.scale.setScalar(0.8); h.position.set(x, 1.2, i % 2 ? 0.45 : -0.45); h.rotation.y = i % 2 ? 0.1 : -0.1; g.add(h);
  }
  // Seitenrampe (hochgeklappt) und Ladebaum
  g.add(box(1.6, 0.08, 1.2, W.light, 2.7, 1.9, H.halfW(2.7) + 0.05)); g.children.at(-1).rotation.x = -1.3;
  const boom = cyl(0.04, 0.04, 3.2, W.dark, 6, 3.4, 2.6, -0.6); boom.rotation.z = Math.PI / 2 - 0.5; g.add(boom);
  // Heuballen und Wasserfässer vorne, Katapult als Deckslast
  for (const [x, z] of [[4.6, 0.6], [4.6, -0.6], [5.2, 0]]) { const hb = cyl(0.25, 0.25, 0.45, W.straw, 10, x, 1.45, z); hb.rotation.x = Math.PI / 2; g.add(hb); }
  cargo(g, [['b', 3.6, 1.2, 0.9], ['b', 3.6, 1.2, -0.9]], r);
  const kat = createCatapult(); kat.userData.update = null; kat.scale.setScalar(0.7); kat.position.set(-5.4, 1.2, 0); g.add(kat);
  g.add(lantern(-7.5, 2.6, 0, 0.9));
  g.add(box(0.5, 2.0, 0.1, W.dark, -7.45, 0, 0));
  // drei Masten
  const rig = [];
  const fTop = rigMast(g, H, rig, { x: 4.2, baseY: 1.2, h: 8.2, w: 3.4, tiers: 2, phase: 0, r });
  const mTop = rigMast(g, H, rig, { x: 0.0, baseY: 1.2, h: 9.6, w: 3.9, tiers: 3, phase: 2, r });
  g.add(cyl(0.07, 0.11, 6.4, W.dark, 8, -4.4, 1.2 + 3.2, 0));
  g.add(triSail([[-4.3, 2.0, 0], [-4.3, 7.0, 0], [-7.0, 2.2, 0]], 0.3, 5));
  const bsp = cyl(0.05, 0.09, 3.6, W.dark, 6, 8.3, 2.0, 0); bsp.rotation.z = -Math.PI / 2 + 0.3; g.add(bsp);
  g.add(triSail([[4.3, 8.6, 0], [9.6, 2.6, 0], [4.5, 1.9, 0]], 0.28, 3));
  rig.push(new THREE.Vector3(4.2, fTop, 0), new THREE.Vector3(9.9, 2.7, 0), new THREE.Vector3(0, mTop, 0), new THREE.Vector3(4.2, fTop - 0.6, 0),
    new THREE.Vector3(0, mTop - 0.8, 0), new THREE.Vector3(-4.4, 7.6, 0));
  g.add(lines(rig));
  const f = wavingFlag(1.2, 0.72); f.position.set(0, mTop + 0.05, 0); f.rotation.y = Math.PI; g.add(f);
  crew(g, [[-6.2, 1.2, 0.5, Math.PI, 3]]);
  troops(g, [['entermann', 2.0, 1.2, 0.8, 1.2, 31]]);
  g.userData.name = 'Pferdetransporter';
  g.userData.update = shipMotion(g, { roll: 0.035, pitch: 0.02, bob: 0.06, fr: 0.7, fp: 0.5, fb: 0.9, bow: H.xB, stern: H.xS, hw: H.halfW(0) });
  bake(g);
  return collectUpdates(g);
}
