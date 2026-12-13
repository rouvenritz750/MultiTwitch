// Die Kronmarine – der Gegenspieler ("die Guten"). Schiffe, Festung, Außenposten und Matrosen.
// Gleicher Maßstab wie die Piratenmodelle (1 Einheit ≈ 2 m). Erkennungszeichen: weiße Segel ohne Flicken,
// schwarzer Rumpf mit hellem Geschützband und blauem Barkholz, Kupferbeschlag unter Wasser,
// blaue Flagge mit goldenem Anker, weiß-blaue Uniformen, blaue Schieferdächer.
import * as THREE from 'three';
import { mat, rng, mesh, box, cyl, tint, glow, W, lantern, wavingFlag, collectUpdates, createBarrel, createCannon, createCrate, stoneWall, quoins, tiledRoof, window2, door, bake } from './kit.js';
import { makeHull, squareSail, triSail } from './models-detail.js';
import { figureLegs, finishFigure } from './kit.js';
import { shipMotion, muzzleMark } from './anim.js';
import { musketModel } from './people.js';

export const NAVY = { blue: 0x1f3a72, blue2: 0x2c4f94, white: 0xf3f0e6, sail: 0xfbf9f1, black: 0x1d1c1f, copper: 0xb5703a, stone: 0xd9d3c3, slate: 0x3c5078, gold: 0xe2b23a };

/* ---------- Flagge: blau mit goldenem Anker und weißem Liek ---------- */

let flagTex;
export function navyFlagTexture() {
  if (flagTex) return flagTex;
  const c = document.createElement('canvas'); c.width = 256; c.height = 160;
  const x = c.getContext('2d');
  x.fillStyle = '#1f3a72'; x.fillRect(0, 0, 256, 160);
  x.fillStyle = '#f3f0e6'; x.fillRect(0, 0, 26, 160); x.fillRect(26, 70, 230, 6); x.fillRect(26, 84, 230, 6);
  x.fillStyle = '#1f3a72'; x.beginPath(); x.arc(140, 80, 44, 0, 7); x.fill();
  x.strokeStyle = '#e2b23a'; x.fillStyle = '#e2b23a'; x.lineCap = 'round';
  x.lineWidth = 9; x.beginPath(); x.moveTo(140, 50); x.lineTo(140, 112); x.stroke();          // Schaft
  x.beginPath(); x.moveTo(118, 62); x.lineTo(162, 62); x.stroke();                             // Stock
  x.lineWidth = 6; x.beginPath(); x.arc(140, 42, 9, 0, 7); x.stroke();                          // Ring
  x.lineWidth = 9; x.beginPath(); x.arc(140, 88, 28, 0.25, Math.PI - 0.25); x.stroke();          // Arme
  for (const s of [-1, 1]) { x.beginPath(); x.moveTo(140 + s * 27, 96); x.lineTo(140 + s * 38, 88); x.lineTo(140 + s * 30, 104); x.fill(); }
  flagTex = new THREE.CanvasTexture(c); flagTex.colorSpace = THREE.SRGBColorSpace;
  return flagTex;
}
export const navyFlag = (w = 1.4, h = 0.9) => wavingFlag(w, h, null, navyFlagTexture());
export function navyFlagPole(h = 1.6, fw = 0.7) {
  const g = new THREE.Group();
  g.add(cyl(0.025, 0.035, h, 0xe8e4da, 5, 0, h / 2, 0));
  g.add(mesh(new THREE.SphereGeometry(0.05, 6, 4), NAVY.gold)); g.children.at(-1).position.y = h + 0.03;
  const f = navyFlag(fw, fw * 0.62); f.position.y = h - fw * 0.34; g.add(f);
  return g;
}
// langer Wimpel am Masttopp
function pennant(len = 2.2) {
  const geo = new THREE.BufferGeometry().setFromPoints([new THREE.Vector3(0, 0.09, 0), new THREE.Vector3(0, -0.09, 0), new THREE.Vector3(len, 0, 0)]);
  const base = geo.attributes.position.array.slice();
  const m = new THREE.Mesh(geo, new THREE.MeshStandardMaterial({ color: NAVY.blue2, side: THREE.DoubleSide }));
  m.userData.update = t => { const a = geo.attributes.position.array; a[8] = base[8] + Math.sin(t * 5) * 0.25; a[7] = base[7] - 0.15 + Math.sin(t * 3) * 0.1; geo.attributes.position.needsUpdate = true; };
  return m;
}

/* ---------- Rumpf in Marinefarben ---------- */

function navyPaint(bands, { waterline = -0.5, wale = [] } = {}) {
  return (c, x, y) => {
    if (y < waterline) return c.set(Math.floor((x + 30) / 0.6) % 2 ? NAVY.copper : 0xa8652f);
    for (const [y0, y1] of wale) if (y >= y0 && y <= y1) return c.set(NAVY.blue);
    for (const [y0, y1] of bands) if (y >= y0 && y <= y1) return c.set(0xe9dfc1);
    const strake = Math.floor((y + 3) / 0.16);
    c.set(strake % 2 ? NAVY.black : 0x26252a);
  };
}
function addDeck(g, H, x0, x1, y, color = 0xc39a62) {
  const outline = new THREE.Shape(), xs = [];
  for (let x = x0; x <= x1; x += 0.25) xs.push(x);
  xs.forEach((x, i) => i ? outline.lineTo(x, H.halfW(x) * 0.97) : outline.moveTo(x, H.halfW(x) * 0.97));
  [...xs].reverse().forEach(x => outline.lineTo(x, -H.halfW(x) * 0.97));
  const geo = new THREE.ShapeGeometry(outline); geo.rotateX(Math.PI / 2);
  const d = mesh(geo, mat(color, { side: THREE.DoubleSide })); d.position.y = y; g.add(d);
  for (let i = -4; i <= 4; i++) { const z = i * 0.22; g.add(box(x1 - x0 - 0.6, 0.012, 0.012, 0x8a6a42, (x0 + x1) / 2, y + 0.006, z)); }
}
// Stückpforten mit schwarzen Klappen (geschlossen) bzw. offen mit Rohr
function gunRow(g, H, xs, y, open = true) {
  for (const s of [1, -1]) for (const x of xs) {
    const z = s * (H.zAt(x, y) + 0.02);
    g.add(box(0.3, 0.27, 0.05, open ? 0x111014 : NAVY.black, x, y, z));
    if (open) {
      const lid = box(0.34, 0.3, 0.04, NAVY.black, x, y + 0.3, z + s * 0.11); lid.rotation.x = s * -1.0; g.add(lid);
      const gun = cyl(0.065, 0.085, 0.46, 0x202024, 8, x, y, z + s * 0.11); gun.rotation.x = Math.PI / 2; g.add(gun);
      muzzleMark(g, x, y, z + s * 0.36, -s * Math.PI / 2, s);
    }
  }
}
function railing(g, H, x0, x1, dy = 0.3) {
  for (let x = x0; x <= x1; x += 0.4) {
    const y = H.top(x);
    for (const s of [1, -1]) g.add(box(0.05, dy - 0.02, 0.05, NAVY.white, x, y + dy / 2, s * H.zAt(x, y) * 0.97));
  }
  for (const s of [1, -1]) {
    const pts = []; for (let x = x0; x <= x1; x += 0.3) pts.push(new THREE.Vector3(x, H.top(x) + dy, s * H.zAt(x, H.top(x)) * 0.97));
    g.add(mesh(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts), 50, 0.045, 4), NAVY.black));
  }
}
function sternWindows(g, x, ys, half) {
  g.add(box(0.08, ys.length * 0.5 + 0.2, half * 1.8, NAVY.gold, x - 0.02, ys[0] + (ys.length - 1) * 0.25, 0));
  for (const y of ys) for (let i = -2; i <= 2; i++) {
    g.add(box(0.06, 0.32, half * 0.28, glow(0xffd27a, 1.2), x - 0.06, y, i * half * 0.36));
    g.add(box(0.07, 0.36, 0.04, NAVY.white, x - 0.07, y, i * half * 0.36 + half * 0.17));
  }
}
function rigMast(g, H, rigging, { x, baseY, h, w, tiers, phase, r, topPennant = false }) {
  g.add(cyl(0.08, 0.15, h, 0x3a2a1c, 8, x, baseY + h / 2, 0));
  const topY = baseY + h * 0.6;
  g.add(cyl(0.45, 0.4, 0.12, NAVY.black, 10, x, topY, 0));
  let y = baseY + 1.7, ww = w, hh = h * 0.23;
  for (let t = 0; t < tiers; t++) {
    const yard = cyl(0.05, 0.05, ww + 0.4, 0x2b2522, 6, x + 0.12, y + hh, 0); yard.rotation.x = Math.PI / 2; g.add(yard);
    const sail = squareSail(ww, hh * 0.95, 0.5 * (ww / 4), phase + t, r, { color: NAVY.sail, patches: false });
    sail.rotation.y = Math.PI / 2; sail.position.set(x + 0.18, y + hh / 2, 0); g.add(sail);
    y += hh + 0.12; ww *= 0.78; hh *= 0.82;
  }
  const mastTop = new THREE.Vector3(x, topY, 0);
  for (const s of [1, -1]) {
    const feet = [-0.5, 0, 0.5].map(dx => new THREE.Vector3(x + dx, H.top(x + dx) + 0.1, s * H.zAt(x + dx, H.top(x + dx))));
    feet.forEach(f => rigging.push(mastTop.clone().setZ(s * 0.15), f));
    for (let k = 0.15; k < 0.95; k += 0.11) rigging.push(feet[0].clone().lerp(mastTop, k), feet[2].clone().lerp(mastTop, k));
  }
  if (topPennant) { const p = pennant(h * 0.28); p.position.set(x, baseY + h + 0.05, 0); p.rotation.y = Math.PI; g.add(p); }
}
function marinesOnDeck(g, list) { list.forEach(([x, y, z, ry], i) => { const m = createMarine(i + 1, { lite: true }); m.position.set(x, y, z); m.rotation.y = ry; g.add(m); }); }
const sway = (g, a = 1, H, extra) => shipMotion(g, { roll: 0.03 * a, pitch: 0.02 * a, bob: 0.05, fr: 0.8, fp: 0.55, fb: 1.1, bow: H.xB, stern: H.xS, hw: H.halfW(0), extra });

/* ---------- Fregatte (Standard-Kriegsschiff, ein Geschützdeck) ---------- */

export function createNavyFrigate() {
  const g = new THREE.Group(), r = rng(21);
  const H = makeHull({ L: 13, W: 1.95, D: 1.15, deck: 1.35, bowRise: 0.4, sternRise: 0.45, transom: 0.8, nS: 46, nP: 26,
    color: navyPaint([[0.62, 0.98]], { waterline: -0.5, wale: [[1.16, 1.24], [0.36, 0.44]] }) });
  g.add(H.mesh);
  addDeck(g, H, -6.45, 6.3, 1.12);
  gunRow(g, H, [-3.6, -2.4, -1.2, 0, 1.2, 2.4, 3.6], 0.8, true);
  railing(g, H, -6.2, 5.8);
  // Achterdeck mit Steuerrad, Back
  g.add(box(3.0, 0.1, H.halfW(-5) * 2 - 0.1, 0xc39a62, -5.0, 1.72, 0));
  g.add(box(0.1, 0.6, H.halfW(-3.5) * 2 - 0.15, NAVY.white, -3.5, 1.42, 0));
  g.add(box(1.8, 0.1, H.halfW(4.6) * 2 - 0.1, 0xc39a62, 4.7, 1.55, 0));
  const wheel = new THREE.Group(); wheel.userData.noBake = true; wheel.position.set(-4.3, 2.3, 0); wheel.rotation.y = Math.PI / 2;
  wheel.add(mesh(new THREE.TorusGeometry(0.34, 0.04, 6, 16), W.mid));
  for (let i = 0; i < 8; i++) { const sp = box(0.03, 0.9, 0.03, W.pale); sp.rotation.z = i * Math.PI / 8; wheel.add(sp); }
  g.add(wheel); g.add(box(0.14, 0.55, 0.14, W.dark, -4.35, 1.98, 0));
  sternWindows(g, -6.52, [1.55], H.halfW(-6.4));
  for (const z of [-1, 1]) g.add(lantern(-6.6, 2.5, z * 0.9));
  g.add(box(0.45, 1.9, 0.1, NAVY.black, -6.62, 0, 0));
  // Galionsfigur: goldener Löwe (vereinfacht) und Bugspriet
  const fig = new THREE.Group(); fig.position.set(6.45, 1.05, 0); fig.rotation.z = -0.55;
  fig.add(mesh(new THREE.ConeGeometry(0.17, 0.7, 6), mat(NAVY.gold, { metalness: 0.5, roughness: 0.4 })));
  const head = mesh(new THREE.DodecahedronGeometry(0.17), mat(NAVY.gold, { metalness: 0.5, roughness: 0.4 })); head.position.y = 0.42; fig.add(head);
  g.add(fig);
  const bsp = cyl(0.06, 0.1, 4.4, 0x3a2a1c, 6, 8.0, 2.2, 0); bsp.rotation.z = -Math.PI / 2 + 0.3; g.add(bsp);
  // Masten
  const rigging = [];
  rigMast(g, H, rigging, { x: 3.2, baseY: 1.12, h: 8.6, w: 3.5, tiers: 3, phase: 0, r });
  rigMast(g, H, rigging, { x: -0.2, baseY: 1.12, h: 10.6, w: 4.1, tiers: 3, phase: 3, r, topPennant: true });
  rigMast(g, H, rigging, { x: -4.6, baseY: 1.72, h: 7.0, w: 2.6, tiers: 2, phase: 6, r });
  g.add(triSail([[-4.7, 2.8, 0], [-4.7, 7.6, 0], [-7.0, 2.9, 0]], 0.3, 7, NAVY.sail));
  const boom = cyl(0.04, 0.04, 2.6, 0x3a2a1c, 6, -5.9, 2.8, 0); boom.rotation.z = Math.PI / 2; g.add(boom);
  g.add(triSail([[3.3, 8.6, 0], [9.6, 2.9, 0], [3.6, 1.9, 0]], 0.3, 3, NAVY.sail));
  g.add(triSail([[3.3, 6.4, 0], [7.4, 2.4, 0], [3.5, 1.8, 0]], 0.25, 4, NAVY.sail));
  rigging.push(new THREE.Vector3(3.2, 9.7, 0), new THREE.Vector3(10.0, 2.9, 0), new THREE.Vector3(-0.2, 11.7, 0), new THREE.Vector3(3.2, 9.7, 0),
    new THREE.Vector3(-0.2, 11.7, 0), new THREE.Vector3(-4.6, 8.7, 0), new THREE.Vector3(-4.6, 8.7, 0), new THREE.Vector3(-6.5, 2.2, 0));
  g.add(new THREE.LineSegments(new THREE.BufferGeometry().setFromPoints(rigging), new THREE.LineBasicMaterial({ color: 0x2d2620 })));
  // Heckflagge
  const ens = navyFlag(1.4, 0.88); ens.position.set(-6.7, 3.2, 0); ens.rotation.y = Math.PI; g.add(ens);
  g.add(cyl(0.025, 0.03, 1.6, 0x3a2a1c, 5, -6.55, 2.5, 0));
  // Deck: Kanonen auf dem Achterdeck, Boot, Fässer, Besatzung
  for (const s of [1, -1]) { const c = createCannon(); c.position.set(-5.2, 1.77, s * 0.9); c.rotation.y = s * Math.PI / 2; g.add(c); }
  const boat = new THREE.Group(); boat.position.set(1.4, 1.3, 0);
  boat.add(mesh(new THREE.CylinderGeometry(0.42, 0.3, 2.0, 8, 1, true, 0, Math.PI).rotateZ(Math.PI / 2).rotateX(Math.PI / 2), mat(NAVY.white, { side: THREE.DoubleSide }))); g.add(boat);
  for (const [x, z] of [[2.4, 1.0], [2.65, 0.75]]) { const b = createBarrel(0x5a4632); b.position.set(x, 1.12, z); g.add(b); }
  marinesOnDeck(g, [[-4.0, 1.77, 0.6, Math.PI], [0.6, 1.12, -1.0, 0.4], [4.6, 1.6, 0.2, 0], [-1.6, 1.12, 0.9, 2.2]]);
  g.userData.name = 'Marine-Fregatte';
  g.userData.update = sway(g, 1, H, t => { wheel.rotation.x = Math.sin(t * 0.4) * 0.4; });
  bake(g);
  return collectUpdates(g);
}

/* ---------- Linienschiff (Flaggschiff, zwei Geschützdecks) ---------- */

export function createShipOfLine() {
  const g = new THREE.Group(), r = rng(33);
  const H = makeHull({ L: 16, W: 2.4, D: 1.4, deck: 2.1, bowRise: 0.45, sternRise: 0.75, transom: 0.85, nS: 52, nP: 30,
    color: navyPaint([[0.5, 0.86], [1.32, 1.68]], { waterline: -0.6, wale: [[1.0, 1.1], [1.86, 1.96]] }) });
  g.add(H.mesh);
  addDeck(g, H, -7.9, 7.7, 1.85);
  gunRow(g, H, [-5.4, -4.1, -2.8, -1.5, -0.2, 1.1, 2.4, 3.7, 5.0], 0.68, true);
  gunRow(g, H, [-4.8, -3.5, -2.2, -0.9, 0.4, 1.7, 3.0, 4.3], 1.5, true);
  railing(g, H, -7.7, 7.2, 0.34);
  g.add(box(3.6, 0.1, H.halfW(-6) * 2 - 0.1, 0xc39a62, -6.1, 2.65, 0));
  g.add(box(0.1, 0.8, H.halfW(-4.3) * 2 - 0.15, NAVY.white, -4.3, 2.25, 0));
  g.add(box(2.4, 0.1, H.halfW(5.7) * 2 - 0.1, 0xc39a62, 5.8, 2.3, 0));
  sternWindows(g, -8.02, [1.75, 2.35], H.halfW(-7.9));
  // Heckgalerie
  g.add(box(0.5, 0.06, H.halfW(-7.9) * 1.9, NAVY.white, -8.25, 1.45, 0));
  for (let i = -3; i <= 3; i++) g.add(box(0.04, 0.24, 0.04, NAVY.gold, -8.46, 1.58, i * 0.3));
  for (const z of [-1.2, 0, 1.2]) g.add(lantern(-8.15, 3.5, z));
  g.add(box(0.55, 2.4, 0.12, NAVY.black, -8.1, 0.1, 0));
  const fig = new THREE.Group(); fig.position.set(7.95, 1.6, 0); fig.rotation.z = -0.55;
  fig.add(mesh(new THREE.ConeGeometry(0.22, 0.9, 6), mat(NAVY.gold, { metalness: 0.5, roughness: 0.4 })));
  const head = mesh(new THREE.DodecahedronGeometry(0.22), mat(NAVY.gold, { metalness: 0.5, roughness: 0.4 })); head.position.y = 0.55; fig.add(head);
  g.add(fig);
  const bsp = cyl(0.08, 0.13, 5.4, 0x3a2a1c, 6, 9.9, 3.0, 0); bsp.rotation.z = -Math.PI / 2 + 0.3; g.add(bsp);
  const rigging = [];
  rigMast(g, H, rigging, { x: 4.0, baseY: 1.85, h: 10.5, w: 4.3, tiers: 3, phase: 0, r });
  rigMast(g, H, rigging, { x: -0.3, baseY: 1.85, h: 12.8, w: 5.0, tiers: 3, phase: 3, r, topPennant: true });
  rigMast(g, H, rigging, { x: -5.6, baseY: 2.65, h: 8.8, w: 3.2, tiers: 2, phase: 6, r });
  g.add(triSail([[-5.7, 4.0, 0], [-5.7, 9.8, 0], [-8.6, 4.1, 0]], 0.35, 7, NAVY.sail));
  g.add(triSail([[4.1, 10.8, 0], [12.0, 3.9, 0], [4.4, 2.7, 0]], 0.35, 3, NAVY.sail));
  g.add(triSail([[4.1, 8.0, 0], [9.4, 3.3, 0], [4.3, 2.6, 0]], 0.3, 4, NAVY.sail));
  g.add(new THREE.LineSegments(new THREE.BufferGeometry().setFromPoints(rigging), new THREE.LineBasicMaterial({ color: 0x2d2620 })));
  const ens = navyFlag(1.9, 1.2); ens.position.set(-8.25, 4.6, 0); ens.rotation.y = Math.PI; g.add(ens);
  g.add(cyl(0.03, 0.035, 2.2, 0x3a2a1c, 5, -8.1, 3.6, 0));
  for (const s of [1, -1]) for (const x of [-6.8, -5.4]) { const c = createCannon(); c.position.set(x, 2.7, s * 1.1); c.rotation.y = s * Math.PI / 2; g.add(c); }
  marinesOnDeck(g, [[-5.0, 2.7, 0.4, Math.PI], [-6.6, 2.7, -0.4, Math.PI], [1.2, 1.85, -1.2, 0.3], [5.8, 2.35, 0.3, 0], [-2.0, 1.85, 1.1, 2.4], [2.6, 1.85, 0.9, -1.2]]);
  g.userData.name = 'Linienschiff';
  g.userData.update = sway(g, 0.7, H);
  bake(g);
  return collectUpdates(g);
}

/* ---------- Kutter (schnelles Patrouillenboot) ---------- */

export function createNavyCutter() {
  const g = new THREE.Group(), r = rng(12);
  const H = makeHull({ L: 6.6, W: 1.15, D: 0.72, deck: 0.78, bowRise: 0.3, sternRise: 0.22, transom: 0.8, nS: 32, nP: 18,
    color: navyPaint([[0.42, 0.6]], { waterline: -0.32, wale: [[0.7, 0.78]] }) });
  g.add(H.mesh);
  addDeck(g, H, -3.25, 3.2, 0.62);
  railing(g, H, -3.1, 3.0, 0.22);
  g.add(cyl(0.06, 0.1, 6.6, 0x3a2a1c, 8, 0.5, 0.62 + 3.3, 0));
  g.add(triSail([[0.4, 1.25, 0], [0.4, 5.9, 0], [-3.0, 1.4, 0]], 0.35, 2, NAVY.sail));
  const boom = cyl(0.04, 0.04, 3.6, 0x3a2a1c, 6, -1.25, 1.25, 0); boom.rotation.z = Math.PI / 2; g.add(boom);
  const ts = squareSail(1.7, 1.0, 0.25, 5, r, { color: NAVY.sail, patches: false }); ts.rotation.y = Math.PI / 2; ts.position.set(0.6, 5.6, 0); g.add(ts);
  const yard = cyl(0.03, 0.03, 2.0, 0x2b2522, 6, 0.55, 6.1, 0); yard.rotation.x = Math.PI / 2; g.add(yard);
  const bsp = cyl(0.04, 0.07, 2.4, 0x3a2a1c, 6, 4.1, 1.1, 0); bsp.rotation.z = -Math.PI / 2 + 0.25; g.add(bsp);
  g.add(triSail([[0.65, 5.7, 0], [5.2, 1.35, 0], [0.8, 1.05, 0]], 0.3, 6, NAVY.sail));
  const p = pennant(1.6); p.position.set(0.5, 7.0, 0); p.rotation.y = Math.PI; g.add(p);
  const ens = navyFlag(0.8, 0.5); ens.position.set(-3.35, 1.7, 0); ens.rotation.y = Math.PI; g.add(ens);
  g.add(cyl(0.02, 0.025, 1.0, 0x3a2a1c, 5, -3.3, 1.2, 0));
  g.add(new THREE.LineSegments(new THREE.BufferGeometry().setFromPoints([
    new THREE.Vector3(0.5, 5.9, 0), new THREE.Vector3(0.3, H.top(0.3), 1.1), new THREE.Vector3(0.5, 5.9, 0), new THREE.Vector3(0.3, H.top(0.3), -1.1),
    new THREE.Vector3(0.5, 6.7, 0), new THREE.Vector3(-3.3, 1.0, 0)]), new THREE.LineBasicMaterial({ color: 0x2d2620 })));
  for (const s of [1, -1]) { const c = createCannon(); c.scale.setScalar(0.8); c.position.set(-0.8, 0.62, s * 0.55); c.rotation.y = s * Math.PI / 2; g.add(c); }
  g.add(box(0.35, 1.0, 0.06, NAVY.black, -3.35, 0.1, 0));
  marinesOnDeck(g, [[-2.6, 0.62, 0, Math.PI], [1.6, 0.62, 0.3, 0.3]]);
  g.userData.name = 'Marine-Kutter';
  g.userData.update = shipMotion(g, { roll: 0.04, pitch: 0.03, bob: 0.05, fr: 1.0, fp: 0.7, fb: 1.3, bow: H.xB, stern: H.xS, hw: H.halfW(0) });
  bake(g);
  return collectUpdates(g);
}

/* ---------- Matrose / Seesoldat ---------- */

export function createMarine(seed = 1, { lite = false } = {}) {
  const g = new THREE.Group();
  const arms = [];
  const { legs } = figureLegs(g, NAVY.white, 0x141416);
  const coat = seed % 3 === 0 ? 0xa3302a : NAVY.blue;   // jeder dritte: Seesoldat im roten Rock
  g.add(box(0.17, 0.32, 0.27, coat, 0, 0.58, 0));
  g.add(box(0.06, 0.2, 0.28, coat, -0.04, 0.36, 0));   // Rockschöße
  for (const s of [-1, 1]) { const b = box(0.175, 0.04, 0.05, NAVY.white, 0, 0.6, 0); b.rotation.x = s * 0.75; g.add(b); }
  for (let i = 0; i < 3; i++) g.add(box(0.02, 0.02, 0.02, NAVY.gold, 0.09, 0.5 + i * 0.08, 0));
  for (const s of [-1, 1]) {
    const sh = new THREE.Group(); sh.position.set(0, 0.7, s * 0.17); g.add(sh);
    sh.add(box(0.08, 0.28, 0.08, coat, 0, -0.13, 0)); sh.add(box(0.085, 0.04, 0.085, NAVY.white, 0, -0.25, 0)); sh.add(box(0.07, 0.07, 0.07, W.skin, 0, -0.3, 0));
    arms.push(sh);
  }
  const head = new THREE.Group(); head.position.y = 0.82; g.add(head);
  head.add(box(0.16, 0.17, 0.16, W.skin, 0, 0, 0));
  head.add(box(0.03, 0.04, 0.03, 0xcf8f66, 0.09, -0.01, 0));
  head.add(box(0.04, 0.1, 0.17, 0xeeeeee, -0.07, -0.02, 0)); // gepuderte Perücke / Zopf
  // Zweispitz
  const hat = mesh(new THREE.CylinderGeometry(0.22, 0.22, 0.06, 3, 1), 0x141416); hat.scale.set(0.45, 1, 1); hat.position.y = 0.12; head.add(hat);
  head.add(box(0.03, 0.05, 0.05, NAVY.gold, 0.02, 0.15, 0.08));
  g.userData.name = seed % 3 === 0 ? 'Seesoldat' : 'Matrose der Kronmarine';
  g.userData.parts = { legs, arms, head };
  let opts = { seed, lite };
  if (seed % 2 === 0) {
    // Muskete mit Bajonett, geschultert links
    const musket = musketModel(); musket.add(box(0.2, 0.012, 0.012, 0xd8dde2, 0.82, 0.03, 0));
    musket.position.set(0.02, 0.32, -0.24); musket.rotation.set(0, 0, Math.PI / 2 - 0.08); g.add(musket);
    arms[0].rotation.z = 0.15; arms[0].userData.hold = true;
    opts = { ...opts, weapon: 'bayonet', gun: musket, muzzle: musket.children.find(o => o.userData.gun) };
  } else {
    // Entermesser
    arms[1].add(box(0.02, 0.34, 0.045, 0xd8dde2, 0.03, -0.5, 0)); arms[1].add(box(0.05, 0.03, 0.09, NAVY.gold, 0.03, -0.33, 0));
    arms[1].rotation.z = 0.3; arms[1].userData.hold = true;
    opts = { ...opts, weapon: 'sword' };
  }
  return finishFigure(g, opts);
}

/* ---------- Marine-Festung (Hauptquartier, ~4 × 4 Bauplätze) ---------- */

function walls4(g, w, d, y, make) {
  const f = make(w); f.position.set(0, y, d / 2); g.add(f);
  const b = make(w); b.position.set(0, y, -d / 2); b.rotation.y = Math.PI; g.add(b);
  const l = make(d); l.position.set(-w / 2, y, 0); l.rotation.y = -Math.PI / 2; g.add(l);
  const rr = make(d); rr.position.set(w / 2, y, 0); rr.rotation.y = Math.PI / 2; g.add(rr);
}
function bastion(r, H, R = 1.3) {
  const g = new THREE.Group();
  const geo = new THREE.CylinderGeometry(R * 0.92, R, H, 5); geo.rotateY(Math.PI / 5);
  g.add(mesh(geo, NAVY.stone)); g.children[0].position.y = H / 2;
  g.add(cyl(R * 0.97, R * 0.97, 0.14, 0xc7c0ae, 5, 0, H + 0.07, 0)); g.children.at(-1).rotation.y = Math.PI / 5;
  for (let i = 0; i < 10; i++) { const a = i / 10 * Math.PI * 2; const m = box(0.26, 0.24, 0.18, 0xe6e0d1, Math.cos(a) * R * 0.86, H + 0.26, Math.sin(a) * R * 0.86); m.rotation.y = -a; g.add(m); }
  return g;
}
export function createNavyFort() {
  const g = new THREE.Group(), r = rng(57);
  const S = 9, h = 2.0;
  g.add(box(S + 1.2, 0.14, S + 1.2, 0xb9b2a0, 0, 0.07, 0));
  g.add(box(S - 0.4, 0.05, S - 0.4, 0xcdbf94, 0, 0.15, 0));
  for (const [x, z, ry, len] of [[0, -S / 2, Math.PI, S], [-S / 2, 0, -Math.PI / 2, S], [S / 2, 0, Math.PI / 2, S], [-S / 4 - 0.45, S / 2, 0, S / 2 - 0.9], [S / 4 + 0.45, S / 2, 0, S / 2 - 0.9]]) {
    const w = stoneWall(len, h, r, { color: NAVY.stone, d: 0.45 }); w.position.set(x, 0.14, z); w.rotation.y = ry; g.add(w);
    const grp = new THREE.Group(); grp.position.copy(w.position); grp.rotation.y = ry; g.add(grp);
    const n = Math.floor(len / 0.45);
    for (let i = 0; i < n; i++) grp.add(box(0.28, 0.28, 0.16, 0xe6e0d1, -len / 2 + 0.22 + i * len / n, h + 0.28, 0.14));
    grp.add(box(len, 0.1, 0.6, 0xb9b2a0, 0, h + 0.08, -0.5));
  }
  // Tor mit blauem Torflügel und Wappen
  for (const s of [-1, 1]) g.add(box(0.9, 2.8, 0.9, NAVY.stone, s * 1.35, 1.54, S / 2));
  g.add(box(3.6, 0.5, 0.95, 0xe6e0d1, 0, 2.95, S / 2));
  g.add(box(1.8, 1.7, 0.2, NAVY.blue, 0, 1.0, S / 2 + 0.05));
  g.add(box(0.5, 0.36, 0.05, NAVY.gold, 0, 2.95, S / 2 + 0.5));
  // Bastionen an den Ecken mit Kanonen
  for (const [x, z] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) {
    const b = bastion(r, h + 0.5); b.position.set(x * S / 2, 0.14, z * S / 2); g.add(b);
    const c = createCannon(); c.position.set(x * S / 2 + x * 0.3, h + 0.64, z * S / 2 + z * 0.3); c.rotation.y = Math.atan2(-z, x); g.add(c);
  }
  // Kommandantur (zweistöckig, blaues Schieferdach)
  const hq = new THREE.Group(); hq.position.set(0, 0.17, -1.8); g.add(hq);
  const KW = 4.2, KD = 2.4, KH = 2.8;
  walls4(hq, KW, KD, 0, len => stoneWall(len, KH, r, { color: 0xeee8da }));
  hq.add(box(KW - 0.1, KH, KD - 0.1, 0xd6cfbf, 0, KH / 2, 0));
  hq.add(quoins(KW + 0.06, KD + 0.06, KH, r, 0xc7c0ae));
  const roof = tiledRoof(KD + 0.05, KW + 0.05, 1.2, r, { color: NAVY.slate, tiles: 12, gable: 0xeee8da }); roof.rotation.y = Math.PI / 2; roof.position.y = KH; hq.add(roof);
  hq.add(door(0, 0, KD / 2 + 0.07, 0, { w: 0.6, h: 1.0, arch: true, color: NAVY.blue }));
  for (const x of [-1.5, -0.8, 0.8, 1.5]) hq.add(window2(x, 0.8, KD / 2 + 0.07, 0, { w: 0.3, h: 0.46, r, shutterColor: NAVY.blue }));
  for (const x of [-1.5, -0.8, 0, 0.8, 1.5]) hq.add(window2(x, 2.0, KD / 2 + 0.07, 0, { w: 0.3, h: 0.46, r, shutterColor: NAVY.blue }));
  hq.add(box(KW + 0.1, 0.08, 0.2, 0xc7c0ae, 0, 1.45, KD / 2 + 0.1));
  const fp = navyFlagPole(2.6, 1.3); fp.position.set(0, KH + 1.2, 0); hq.add(fp);
  // Leuchtfeuer-/Signalturm
  const tw = new THREE.Group(); tw.position.set(S / 2 - 1.5, 0.15, -S / 2 + 1.5); g.add(tw);
  tw.add(cyl(0.7, 0.85, 4.2, 0xeee8da, 12, 0, 2.1, 0));
  for (const y of [1.2, 2.6]) { const band = cyl(0.8 - y * 0.03, 0.8 - y * 0.03, 0.3, NAVY.blue, 12, 0, y, 0); tw.add(band); }
  tw.add(cyl(0.85, 0.8, 0.14, 0xc7c0ae, 12, 0, 4.25, 0));
  const cap = mesh(new THREE.ConeGeometry(0.8, 1.1, 12), NAVY.slate); cap.position.y = 4.9; tw.add(cap);
  tw.add(window2(0, 2.9, 0.72, 0, { w: 0.22, h: 0.34, r, shutters: false }));
  // Kasernen links
  const bar = new THREE.Group(); bar.position.set(-S / 2 + 1.4, 0.17, 1.2); g.add(bar);
  walls4(bar, 1.8, 3.4, 0, len => stoneWall(len, 1.2, r, { color: 0xeee8da }));
  bar.add(box(1.75, 1.2, 3.35, 0xd6cfbf, 0, 0.6, 0));
  const br = tiledRoof(1.8, 3.4, 0.7, r, { color: NAVY.slate, tiles: 10, gable: 0xeee8da }); br.position.y = 1.2; bar.add(br);
  for (const z of [-1, 0, 1]) bar.add(window2(0.97, 0.65, z, Math.PI / 2, { w: 0.26, h: 0.32, r, shutterColor: NAVY.blue }));
  // Pulvermagazin, Kugelpyramide, Kisten, Exerzierplatz mit Soldaten
  for (let i = 0; i < 14; i++) { const lay = i < 9 ? 0 : 1, k = lay ? i - 9 : i; const b = mesh(new THREE.SphereGeometry(0.1, 6, 4), W.iron); b.position.set(2.4 + (k % 3) * 0.2 + lay * 0.1, 0.27 + lay * 0.16, 1.2 + Math.floor(k / 3) * 0.2 + lay * 0.1); g.add(b); }
  for (const [x, z] of [[3.0, 2.6], [3.35, 2.4], [3.1, 2.95]]) { const c = createCrate(0.4, r); c.position.set(x, 0.17, z); g.add(c); }
  for (let i = 0; i < 6; i++) { const m = createMarine(i + 1, { lite: true }); m.position.set(-0.8 + (i % 3) * 0.5, 0.17, 1.4 + Math.floor(i / 3) * 0.6); m.rotation.y = Math.PI / 2; g.add(m); }
  for (const [x, z, ry] of [[S / 2 - 0.5, 1.2, 0], [-S / 2 + 0.5, -2.4, Math.PI], [1.6, -S / 2 + 0.5, Math.PI / 2]]) { const m = createMarine(2, { lite: true }); m.position.set(x, h + 0.14, z); m.rotation.y = ry; g.add(m); }
  g.add(lantern(-1.35, 2.2, S / 2 + 0.55, 0.7)); g.add(lantern(1.35, 2.2, S / 2 + 0.55, 0.7));
  g.userData.name = 'Marine-Festung';
  bake(g);
  return collectUpdates(g);
}

/* ---------- Außenposten (besetzte Insel, ~2 × 2 Bauplätze) ---------- */

export function createNavyOutpost() {
  const g = new THREE.Group(), r = rng(64);
  g.add(box(5.0, 0.12, 5.0, 0xb9b2a0, 0, 0.06, 0));
  // niedrige Erdschanze mit Steinkrone
  for (const [x, z, ry] of [[0, -2.3, 0], [-2.3, 0, Math.PI / 2], [2.3, 0, Math.PI / 2]]) {
    const w = stoneWall(4.6, 0.9, r, { color: NAVY.stone, d: 0.4 }); w.position.set(x, 0.12, z); w.rotation.y = ry; g.add(w);
  }
  for (const s of [-1, 1]) { const w = stoneWall(1.5, 0.9, r, { color: NAVY.stone, d: 0.4 }); w.position.set(s * 1.55, 0.12, 2.3); g.add(w); }
  // Blockhaus
  const bh = new THREE.Group(); bh.position.set(0, 0.12, -0.5); g.add(bh);
  walls4(bh, 2.2, 1.8, 0, len => stoneWall(len, 1.6, r, { color: 0xeee8da }));
  bh.add(box(2.15, 1.6, 1.75, 0xd6cfbf, 0, 0.8, 0));
  const roof = tiledRoof(1.8, 2.2, 0.8, r, { color: NAVY.slate, tiles: 8, gable: 0xeee8da }); roof.rotation.y = Math.PI / 2; roof.position.y = 1.6; bh.add(roof);
  bh.add(door(0, 0, 0.97, 0, { w: 0.5, h: 0.9, color: NAVY.blue }));
  for (const x of [-0.7, 0.7]) bh.add(window2(x, 0.95, 0.97, 0, { w: 0.24, h: 0.3, r, shutterColor: NAVY.blue }));
  const fp = navyFlagPole(2.2, 1.0); fp.position.set(-1.6, 0.12, -1.6); g.add(fp);
  for (const [x, z, ry] of [[1.5, 1.6, -Math.PI / 2], [-1.5, 1.6, -Math.PI / 2]]) { const c = createCannon(); c.position.set(x, 0.12, z); c.rotation.y = ry; g.add(c); }
  for (const [x, z, ry] of [[0.6, 1.4, -Math.PI / 2], [1.6, -1.4, 0]]) { const m = createMarine(x > 1 ? 3 : 2, { lite: true }); m.position.set(x, 0.12, z); m.rotation.y = ry; g.add(m); }
  const b = createBarrel(0x5a4632); b.position.set(-1.2, 0.12, 0.9); g.add(b);
  g.add(lantern(0.45, 1.25, 0.6, 0.6));
  g.userData.name = 'Marine-Außenposten';
  bake(g);
  return collectUpdates(g);
}
