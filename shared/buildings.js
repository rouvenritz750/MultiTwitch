// Gebäude im Einheitsmaßstab (1 Einheit ≈ 2 m, Tür ≈ 0,95). Grundfläche max. 2,8 × 2,8 (ein Bauplatz),
// Eingang zeigt nach +z. Statische Teile werden zusammengeführt (bake), Animationen bleiben einzeln.
import * as THREE from 'three';
import {
  mesh, box, cyl, mat, glow, rng, tint, W, beamBetween, rope, smoke, lantern, fire, wavingFlag, flagPole, collectUpdates,
  hangingSign, window2, door, plankWall, boardWall, stoneWall, quoins, tiledRoof, thatchRoof,
  createBarrel, createCrate, createSack, createCannon, createPirate, bake,
} from './kit.js';
import { rowboat } from './models-detail.js';

const V = (x, y, z) => new THREE.Vector3(x, y, z);
function finish(g, name) { g.userData.name = name; bake(g); return collectUpdates(g); }
// Vier Wände eines rechteckigen Baus aus einer Wandfunktion (w, side) => Group
function walls4(g, w, d, y, make) {
  const f = make(w, 'front'); f.position.set(0, y, d / 2); g.add(f);
  const b = make(w, 'back'); b.position.set(0, y, -d / 2); b.rotation.y = Math.PI; g.add(b);
  const l = make(d, 'left'); l.position.set(-w / 2, y, 0); l.rotation.y = -Math.PI / 2; g.add(l);
  const rr = make(d, 'right'); rr.position.set(w / 2, y, 0); rr.rotation.y = Math.PI / 2; g.add(rr);
}
function logPile(n, len, rad, r) {
  const g = new THREE.Group();
  let row = 0, k = 0;
  for (let i = 0; i < n; i++) {
    const perRow = 4 - row; if (k >= perRow) { row++; k = 0; }
    const z = -((4 - row) - 1) * rad + k * rad * 2, y = rad + row * rad * 1.7;
    const log = cyl(rad, rad, len, tint(0x6b4a2e, r, 0.15), 7, 0, y, z); log.rotation.z = Math.PI / 2; g.add(log);
    for (const s of [-1, 1]) { const end = cyl(rad * 0.85, rad * 0.85, 0.01, 0xd9b07a, 7, s * len / 2, y, z); end.rotation.z = Math.PI / 2; g.add(end); }
    k++;
  }
  return g;
}

/* ---------- Hafenkontor (Wege-Knotenpunkt) ---------- */

export function createKontor() {
  const g = new THREE.Group(), r = rng(31);
  const w = 2.3, d = 1.7, h1 = 1.1, h2 = 0.85;
  g.add(box(w + 0.3, 0.12, d + 0.3, W.stone2, 0, 0.06, 0));
  walls4(g, w, d, 0.12, len => stoneWall(len, h1, r));
  g.add(box(w - 0.1, h1, d - 0.1, W.stone2, 0, 0.12 + h1 / 2, 0));
  g.add(quoins(w + 0.06, d + 0.06, h1 + 0.1, r));
  g.add(box(w + 0.2, 0.08, d + 0.2, W.dark, 0, 0.12 + h1 + 0.04, 0));
  const up = new THREE.Group(); up.position.y = 0.2 + h1; g.add(up);
  walls4(up, w + 0.1, d + 0.1, 0, len => boardWall(len, h2, r, W.light));
  up.add(box(w, h2, d, W.light, 0, h2 / 2, 0));
  const roof = tiledRoof(d + 0.1, w + 0.1, 0.8, r, { color: 0x8a4a2e, gable: W.light }); roof.rotation.y = Math.PI / 2; roof.position.y = h2; up.add(roof);
  // Ladetor & Lastkran
  g.add(door(0, 0.12, d / 2 + 0.07, 0, { w: 0.8, h: 0.85, arch: true }));
  up.add(box(0.5, 0.6, 0.05, W.dark, 0, 0.32, (d + 0.1) / 2 + 0.03));
  const crane = box(0.08, 0.08, 0.9, W.dark, 0, h2 + 0.05, d / 2 + 0.4); up.add(crane);
  up.add(beamBetween(V(0, 0.4, d / 2 + 0.06), V(0, h2 + 0.03, d / 2 + 0.55), 0.06, W.dark));
  const hoist = new THREE.Group(); hoist.position.set(0, h2 + 0.02, d / 2 + 0.8); up.add(hoist);
  hoist.add(box(0.008, 0.9, 0.008, W.rope, 0, -0.45, 0));
  const load = createCrate(0.3, r); load.position.y = -1.2; hoist.add(load);
  // Ware vor dem Haus
  [[-0.85, 1.15, 0.34], [-0.5, 1.25, 0.3], [-0.68, 1.2, 0.26]].forEach(([x, z, s], i) => { const c = createCrate(s, r); c.position.set(x, i === 2 ? 0.34 : 0, z); g.add(c); });
  for (let i = 0; i < 3; i++) { const s = createSack(r); s.position.set(0.7 + i * 0.22, 0, 1.15 + (i % 2) * 0.12); s.rotation.y = r() * 3; g.add(s); }
  const b = createBarrel(); b.position.set(1.1, 0, 0.6); g.add(b);
  const sign = hangingSign('Kontor', 'anchor', 0.55); sign.position.set(-w / 2 + 0.1, 1.05, d / 2 + 0.05); sign.rotation.y = Math.PI; g.add(sign);
  sign.rotation.y = -Math.PI / 2; sign.position.set(-0.6, 1.05, d / 2 + 0.06);
  g.add(lantern(0.55, 0.95, d / 2 + 0.12, 0.7));
  const fp = flagPole(1.2, 0.55); fp.position.set(w / 2 - 0.2, 0.2 + h1 + h2 + 0.3, 0); g.add(fp);
  g.userData.update = t => { hoist.rotation.x = Math.sin(t * 1.2) * 0.12; hoist.rotation.z = Math.sin(t * 0.9) * 0.08; };
  return finish(g, 'Hafenkontor');
}

/* ---------- Piratenhütte ---------- */

export function createHut() {
  const g = new THREE.Group(), r = rng(41);
  const w = 1.7, d = 1.45, h = 1.1, base = 0.22;
  for (const x of [-1, 0, 1]) for (const z of [-1, 1]) g.add(box(0.2, base, 0.2, tint(W.stone, r), x * (w / 2), base / 2, z * (d / 2)));
  for (let i = 0; i < 12; i++) g.add(box(0.17, 0.05, d + 0.5, tint(W.pale, r, 0.2), -w / 2 - 0.15 + i * 0.175, base + 0.02, 0.2));
  walls4(g, w, d, base + 0.05, (len, side) => plankWall(len, h, r, side === 'front' ? 0xb07a48 : W.light));
  g.add(box(w - 0.08, h, d - 0.08, W.mid, 0, base + 0.05 + h / 2, 0));
  for (const x of [-1, 1]) for (const z of [-1, 1]) g.add(box(0.11, h + 0.1, 0.11, W.dark, x * w / 2, base + h / 2 + 0.05, z * d / 2));
  const roof = thatchRoof(w, d, 0.95, r); roof.position.y = base + 0.05 + h; g.add(roof);
  g.add(door(-0.35, base + 0.05, d / 2 + 0.04, 0, { w: 0.45, h: 0.85 }));
  g.add(window2(0.4, base + 0.65, d / 2 + 0.04, 0, { r }));
  g.add(window2(w / 2 + 0.04, base + 0.65, 0, Math.PI / 2, { r }));
  // Feuerstelle
  for (let i = 0; i < 8; i++) { const a = i / 8 * Math.PI * 2; g.add(box(0.1, 0.07, 0.1, tint(W.stone, r, 0.25), -0.9 + Math.cos(a) * 0.2, 0.035, 1.12 + Math.sin(a) * 0.2)); }
  for (let i = 0; i < 3; i++) { const l = cyl(0.03, 0.03, 0.3, W.dark, 5, -0.9, 0.05, 1.12); l.rotation.set(Math.PI / 2, i, 0.2); g.add(l); }
  g.add(fire(-0.9, 0.03, 1.12, 0.9));
  // Hängematte zwischen Pfosten
  for (const z of [-0.85, 0.85]) g.add(cyl(0.04, 0.05, 1.0, W.dark, 5, 1.22, 0.5, z));
  const pts = []; for (let i = 0; i <= 8; i++) { const u = i / 8; pts.push(V(1.22, 0.82 - Math.sin(u * Math.PI) * 0.3, -0.85 + u * 1.7)); }
  const ham = new THREE.Group(); g.add(ham);
  const cloth = mesh(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts), 16, 0.09, 5), 0xd8c39a); cloth.scale.set(1, 1, 1); ham.add(cloth);
  for (let i = 0; i < 6; i++) ham.add(box(0.2, 0.012, 0.012, 0xa33a2c, 1.22, 0.82 - Math.sin((i + 1) / 7 * Math.PI) * 0.3 + 0.07, -0.85 + (i + 1) / 7 * 1.7));
  const b = createBarrel(W.mid, 0.8); b.position.set(-1.05, base + 0.03, -0.5); g.add(b);
  g.userData.update = t => { ham.rotation.z = Math.sin(t * 1.1) * 0.03; };
  return finish(g, 'Piratenhütte');
}

/* ---------- Holzfällerlager ---------- */

export function createLumberCamp() {
  const g = new THREE.Group(), r = rng(51);
  // Offener Schuppen hinten
  const sw = 2.4, sd = 1.0, zb = -0.75;
  for (const x of [-1.1, 0, 1.1]) { g.add(box(0.1, 1.35, 0.1, W.dark, x, 0.67, zb - 0.45)); g.add(box(0.1, 1.05, 0.1, W.dark, x, 0.52, zb + 0.45)); }
  const roofP = new THREE.Group(); roofP.position.set(0, 1.25, zb); roofP.rotation.x = 0.3; g.add(roofP);
  for (let i = 0; i < 16; i++) roofP.add(box(0.15, 0.05, sd + 0.35, tint(W.light, r, 0.25), -sw / 2 - 0.05 + i * 0.16, 0, 0));
  roofP.add(box(sw + 0.2, 0.08, 0.08, W.dark, 0, -0.06, 0.55));
  const pile = logPile(9, 2.0, 0.12, r); pile.position.set(0, 0, zb); pile.rotation.y = 0; g.add(pile);
  // Hackklotz & Holzfäller mit Axt
  g.add(cyl(0.2, 0.24, 0.3, 0x6b4a2e, 9, 0.5, 0.15, 0.6)); g.add(cyl(0.19, 0.19, 0.01, 0xd9b07a, 9, 0.5, 0.305, 0.6));
  const split = cyl(0.08, 0.08, 0.25, 0xd9b07a, 5, 0.5, 0.43, 0.6); g.add(split);
  const man = createPirate(3); man.position.set(0.95, 0, 0.6); man.rotation.y = Math.PI; g.add(man);
  const axe = new THREE.Group(); axe.position.set(0.95, 0.7, 0.6); g.add(axe);
  axe.add(box(0.03, 0.03, 0.55, W.pale, -0.0, 0, -0.27));
  axe.add(box(0.03, 0.16, 0.12, W.iron, 0, 0.05, -0.55));
  // Sägebock & Stümpfe & Holzscheite
  for (const x of [-0.9, -0.4]) { const a = box(0.04, 0.5, 0.04, W.dark, x, 0.25, 0.75); a.rotation.x = 0.4; g.add(a); const b2 = a.clone(); b2.rotation.x = -0.4; g.add(b2); }
  const sl = cyl(0.11, 0.11, 0.9, 0x6b4a2e, 7, -0.65, 0.45, 0.75); sl.rotation.z = Math.PI / 2; g.add(sl);
  const saw = box(0.5, 0.12, 0.01, 0xbfc4c8, -0.55, 0.6, 0.75); saw.rotation.z = -0.3; g.add(saw);
  for (const [x, z] of [[-1.15, 1.2], [1.2, 1.2]]) { g.add(cyl(0.16, 0.2, 0.18, 0x6b4a2e, 8, x, 0.09, z)); g.add(cyl(0.15, 0.15, 0.01, 0xd9b07a, 8, x, 0.185, z)); }
  for (let i = 0; i < 6; i++) { const s = box(0.06, 0.06, 0.28, 0xd9b07a, 0.1 + (r() - 0.5) * 0.4, 0.03 + (i % 2) * 0.06, 1.0 + (r() - 0.5) * 0.3); s.rotation.y = r() * 3; g.add(s); }
  g.userData.update = t => { const k = (t * 1.1) % 1; axe.rotation.x = k < 0.7 ? -0.2 - k / 0.7 * 2.0 : -2.2 + (k - 0.7) / 0.3 * 2.0; };
  return finish(g, 'Holzfällerlager');
}

/* ---------- Rum-Brennerei ---------- */

export function createDistillery() {
  const g = new THREE.Group(), r = rng(61);
  const w = 1.6, d = 1.5, h = 1.15, cx = -0.5, cz = -0.45;
  const house = new THREE.Group(); house.position.set(cx, 0, cz); g.add(house);
  walls4(house, w, d, 0, len => stoneWall(len, h, r));
  house.add(box(w - 0.1, h, d - 0.1, W.stone2, 0, h / 2, 0));
  house.add(quoins(w + 0.06, d + 0.06, h, r));
  const roof = tiledRoof(w, d, 0.85, r, { color: 0x9a4a30 }); roof.position.y = h; house.add(roof);
  house.add(door(-0.25, 0, d / 2 + 0.07, 0, { w: 0.45, h: 0.85, arch: true }));
  house.add(window2(0.35, 0.6, d / 2 + 0.07, 0, { r, shutterColor: 0x7a3b2a }));
  house.add(window2(w / 2 + 0.07, 0.6, 0, Math.PI / 2, { r, shutterColor: 0x7a3b2a }));
  for (let i = 0; i < 8; i++) house.add(box(0.36, 0.18, 0.36, tint(W.stone, r, 0.2), -0.45, h + 0.4 + i * 0.18, -0.35));
  const sm = smoke(8, 1.8); sm.position.set(cx - 0.45, h + 1.95, cz - 0.35); g.add(sm);
  // Kupferkessel auf Ziegelofen
  const copper = mat(W.copper, { metalness: 0.6, roughness: 0.35 });
  const sx = 0.75, sz = 0.35;
  g.add(box(0.7, 0.35, 0.7, 0x9a4a30, sx, 0.175, sz));
  g.add(box(0.22, 0.16, 0.02, 0x1a0f08, sx, 0.13, sz + 0.355));
  g.add(fire(sx, 0.06, sz + 0.3, 0.45));
  const pot = mesh(new THREE.LatheGeometry([V(0, 0, 0), V(0.3, 0.02, 0), V(0.34, 0.2, 0), V(0.3, 0.42, 0), V(0.12, 0.56, 0), V(0.06, 0.7, 0)].map(v => new THREE.Vector2(v.x, v.y)), 14), copper);
  pot.position.set(sx, 0.35, sz); g.add(pot);
  const neck = new THREE.CatmullRomCurve3([V(sx, 1.05, sz), V(sx + 0.1, 1.2, sz), V(sx + 0.45, 1.05, sz + 0.2), V(sx + 0.55, 0.7, sz + 0.5)]);
  g.add(mesh(new THREE.TubeGeometry(neck, 12, 0.035, 6), copper));
  const tub = createBarrel(W.mid, 1.1); tub.position.set(sx + 0.55, 0, sz + 0.65); g.add(tub);
  const coil = mesh(new THREE.TorusGeometry(0.12, 0.02, 4, 14), copper); coil.rotation.x = Math.PI / 2; coil.position.set(sx + 0.55, 0.55, sz + 0.65); g.add(coil);
  // Fassregal
  for (const x of [0.25, 0.95]) g.add(box(0.06, 0.06, 0.9, W.dark, x, 0.08, -0.85));
  for (let i = 0; i < 2; i++) { const b = createBarrel(W.rum, 0.85); b.rotation.z = Math.PI / 2; b.position.set(0.97, 0.26, -1.15 + i * 0.42); g.add(b); }
  const top = createBarrel(W.rum, 0.85); top.rotation.z = Math.PI / 2; top.position.set(0.97, 0.58, -0.94); g.add(top);
  // Zuckerrohr-Bündel
  for (let i = 0; i < 9; i++) { const c = cyl(0.02, 0.02, 0.8, i % 3 ? 0xb8c25a : 0x8fa93a, 5, -1.05 + (i % 3) * 0.05, 0.4, 0.85 + Math.floor(i / 3) * 0.05); c.rotation.z = 0.15; g.add(c); }
  g.add(box(0.2, 0.04, 0.2, W.rope, -1.0, 0.4, 0.9));
  // Flaschenkiste
  const cr = createCrate(0.32, r); cr.position.set(-0.3, 0, 0.95); g.add(cr);
  for (let i = 0; i < 4; i++) { g.add(cyl(0.035, 0.04, 0.14, 0x3d6b3a, 6, -0.38 + (i % 2) * 0.15, 0.39, 0.88 + Math.floor(i / 2) * 0.14)); }
  return finish(g, 'Rum-Brennerei');
}

/* ---------- Taverne ---------- */

export function createTavern() {
  const g = new THREE.Group(), r = rng(11);
  const w = 2.3, d = 1.75, h1 = 1.05, h2 = 0.9, zc = -0.2;
  const body = new THREE.Group(); body.position.z = zc; g.add(body);
  body.add(box(w + 0.25, 0.12, d + 0.25, W.stone2, 0, 0.06, 0));
  walls4(body, w, d, 0.12, len => stoneWall(len, h1, r));
  body.add(box(w - 0.1, h1, d - 0.1, W.stone2, 0, 0.12 + h1 / 2, 0));
  body.add(quoins(w + 0.06, d + 0.06, h1 + 0.1, r));
  const up = new THREE.Group(); up.position.y = 0.12 + h1; up.rotation.z = 0.015; body.add(up);
  const UW = w + 0.25, UD = d + 0.25;
  up.add(box(UW + 0.06, 0.08, UD + 0.06, W.dark, 0, 0.04, 0));
  up.add(box(UW, h2, UD, W.plaster, 0, 0.08 + h2 / 2, 0));
  const bm = (a, b) => up.add(beamBetween(a, b, 0.06, W.dark));
  for (const s of [1, -1]) {
    const z = s * (UD / 2 + 0.015);
    for (let i = 0; i <= 4; i++) { const x = -UW / 2 + i * UW / 4; bm(V(x, 0.08, z), V(x, 0.08 + h2, z)); }
    bm(V(-UW / 2, 0.08 + h2, z), V(UW / 2, 0.08 + h2, z));
    bm(V(-UW / 2, 0.08, z), V(-UW / 4, 0.08 + h2, z)); bm(V(UW / 2, 0.08, z), V(UW / 4, 0.08 + h2, z));
    const x = s * (UW / 2 + 0.015);
    for (let i = 0; i <= 3; i++) { const zz = -UD / 2 + i * UD / 3; bm(V(x, 0.08, zz), V(x, 0.08 + h2, zz)); }
    bm(V(x, 0.08 + h2, -UD / 2), V(x, 0.08 + h2, UD / 2));
  }
  const roof = tiledRoof(UD, UW, 0.95, r, { color: W.roof }); roof.rotation.y = Math.PI / 2; roof.position.y = 0.08 + h2; up.add(roof);
  for (const x of [-0.6, 0, 0.6]) up.add(window2(x, 0.52, UD / 2 + 0.04, 0, { w: 0.3, h: 0.36, r }));
  up.add(window2(UW / 2 + 0.04, 0.52, 0, Math.PI / 2, { w: 0.3, h: 0.36, r }));
  // Gaube
  const dorm = new THREE.Group(); dorm.position.set(0.35, 0.08 + h2 + 0.22, UD / 4 + 0.05); up.add(dorm);
  dorm.add(box(0.5, 0.45, 0.5, W.plaster, 0, 0.2, 0));
  const dr = tiledRoof(0.5, 0.5, 0.3, r, { color: W.roof, over: 0.08, rowH: 0.12, tiles: 4 }); dr.rotation.y = Math.PI / 2; dr.position.y = 0.42; dorm.add(dr);
  dorm.add(window2(0, 0.22, 0.26, 0, { w: 0.22, h: 0.26, r, shutters: false }));
  // Erdgeschoss vorne
  body.add(door(0, 0.12, d / 2 + 0.07, 0, { w: 0.55, h: 0.75, arch: true }));
  for (let i = 0; i < 9; i++) { const a = Math.PI * i / 8; body.add(box(0.09, 0.12, 0.08, tint(W.stone3, r), Math.cos(a) * 0.34, 0.87 + Math.sin(a) * 0.34, d / 2 + 0.08)); }
  for (const x of [-0.75, 0.75]) body.add(window2(x, 0.62, d / 2 + 0.07, 0, { w: 0.4, h: 0.4, r }));
  body.add(window2(-w / 2 - 0.07, 0.62, 0, -Math.PI / 2, { w: 0.4, h: 0.4, r }));
  body.add(lantern(0.4, 0.95, d / 2 + 0.16, 0.65));
  // Schornstein mit Rauch
  for (let i = 0; i < 14; i++) body.add(box(0.34, 0.17, 0.34, tint(W.stone, r, 0.2), -0.75, 0.2 + i * 0.17, -0.55));
  body.add(box(0.42, 0.07, 0.42, W.stone2, -0.75, 2.6, -0.55));
  const sm = smoke(9, 2.0); sm.position.set(-0.75, 2.7, zc - 0.55); g.add(sm);
  // Wirtshausschild
  const sign = hangingSign('Zum Rumfass', 'mug', 0.6); sign.position.set(w / 2 - 0.05, 1.45, d / 2 + zc + 0.05); g.add(sign);
  // Außenbereich: Fässer, Tisch, Bank, Gast
  [[-0.95, 1.0], [-0.72, 1.15]].forEach(([x, z]) => { const b = createBarrel(); b.position.set(x, 0, z); g.add(b); });
  const b3 = createBarrel(); b3.position.set(-0.84, 0.47, 1.07); g.add(b3);
  g.add(box(0.7, 0.05, 0.35, W.mid, 0.65, 0.42, 1.12));
  for (const x of [0.38, 0.92]) g.add(box(0.05, 0.4, 0.3, W.dark, x, 0.2, 1.12));
  g.add(box(0.7, 0.04, 0.16, W.mid, 0.65, 0.24, 1.42));
  for (const x of [0.55, 0.78]) { g.add(cyl(0.04, 0.035, 0.09, W.pale, 7, x, 0.49, 1.1)); g.add(cyl(0.032, 0.032, 0.01, 0xfff6e0, 7, x, 0.54, 1.1)); }
  const guest = createPirate(5); guest.position.set(1.15, 0, 1.25); guest.rotation.y = -2.4; g.add(guest);
  return finish(g, 'Taverne');
}

/* ---------- Wachturm ---------- */

export function createWatchtower() {
  const g = new THREE.Group(), r = rng(71);
  const H = 3.1, B = 0.75, T = 0.5;
  const corners = [[-1, -1], [1, -1], [1, 1], [-1, 1]];
  for (const [x, z] of corners) {
    g.add(box(0.3, 0.2, 0.3, tint(W.stone, r), x * B, 0.1, z * B));
    g.add(beamBetween(V(x * B, 0.15, z * B), V(x * T, H, z * T), 0.12, W.dark));
  }
  for (let i = 0; i < 4; i++) {
    const [x0, z0] = corners[i], [x1, z1] = corners[(i + 1) % 4];
    for (const [ya, yb] of [[0.3, 1.5], [1.5, 2.7]]) {
      const ka = (ya / H), kb = (yb / H), sa = B + (T - B) * ka, sb = B + (T - B) * kb;
      g.add(beamBetween(V(x0 * sa, ya, z0 * sa), V(x1 * sb, yb, z1 * sb), 0.05, W.mid));
      g.add(beamBetween(V(x1 * sa, ya, z1 * sa), V(x0 * sb, yb, z0 * sb), 0.05, W.mid));
      g.add(beamBetween(V(x0 * sb, yb, z0 * sb), V(x1 * sb, yb, z1 * sb), 0.06, W.dark));
    }
  }
  // Plattform mit Brüstung
  const P = 0.85;
  for (let i = 0; i < 10; i++) g.add(box(0.17, 0.05, P * 2, tint(W.pale, r, 0.2), -P + 0.085 + i * 0.17, H, 0));
  for (const s of [-1, 1]) {
    g.add(box(P * 2, 0.06, 0.06, W.dark, 0, H + 0.45, s * P)); g.add(box(0.06, 0.06, P * 2, W.dark, s * P, H + 0.45, 0));
    for (let i = 0; i <= 6; i++) { g.add(box(0.04, 0.42, 0.04, W.mid, -P + i * P / 3, H + 0.22, s * P)); g.add(box(0.04, 0.42, 0.04, W.mid, s * P, H + 0.22, -P + i * P / 3)); }
  }
  for (const [x, z] of corners) g.add(box(0.08, 1.05, 0.08, W.dark, x * P, H + 0.52, z * P));
  const roof = mesh(new THREE.ConeGeometry(1.35, 0.85, 4), W.straw); roof.rotation.y = Math.PI / 4; roof.position.y = H + 1.45; g.add(roof);
  const roof2 = mesh(new THREE.ConeGeometry(1.2, 0.7, 4), W.straw2); roof2.rotation.y = Math.PI / 4; roof2.position.y = H + 1.55; g.add(roof2);
  for (let i = 0; i < 24; i++) { const a = i / 24 * Math.PI * 2; const c = mesh(new THREE.ConeGeometry(0.05, 0.2, 4), tint(W.straw, r, 0.2)); c.rotation.z = Math.PI; const rr = 1.28 / Math.max(Math.abs(Math.cos(a)), Math.abs(Math.sin(a))) * 0.72; c.position.set(Math.cos(a) * rr, H + 0.98, Math.sin(a) * rr); g.add(c); }
  const fp = flagPole(0.9, 0.55); fp.position.y = H + 1.85; g.add(fp);
  // Leiter
  for (const x of [-0.18, 0.18]) g.add(beamBetween(V(x, 0, B + 0.25), V(x, H + 0.05, P - 0.05), 0.05, W.dark));
  for (let k = 0.05; k < 1; k += 0.08) { const y = k * H, z = B + 0.25 + (P - 0.05 - B - 0.25) * k; g.add(box(0.38, 0.03, 0.03, W.pale, 0, y, z)); }
  // Glocke & Ausguck
  const bell = new THREE.Group(); bell.position.set(-0.45, H + 0.95, -0.45); g.add(bell);
  bell.add(box(0.02, 0.1, 0.02, W.iron, 0, -0.05, 0));
  const bb = mesh(new THREE.CylinderGeometry(0.05, 0.11, 0.16, 8, 1, true), mat(W.gold, { metalness: 0.6, roughness: 0.35, side: THREE.DoubleSide })); bb.position.y = -0.17; bell.add(bb);
  const look = createPirate(2); look.position.set(0.25, H + 0.03, 0.3); look.rotation.y = -0.6; g.add(look);
  const glass = cyl(0.025, 0.035, 0.3, W.gold, 6, 0.25, H + 0.75, 0.52); glass.rotation.x = 1.3; g.add(glass);
  g.add(lantern(0.6, H + 0.9, 0.6, 0.6));
  g.userData.update = t => { bell.rotation.z = Math.sin(t * 2.2) * 0.15; };
  return finish(g, 'Wachturm');
}

/* ---------- Kanonen-Fort ---------- */

export function createFort() {
  const g = new THREE.Group(), r = rng(81);
  const S = 2.5, h = 0.85;
  g.add(box(S + 0.3, 0.1, S + 0.3, W.stone2, 0, 0.05, 0));
  g.add(box(S - 0.3, 0.06, S - 0.3, 0xa58d63, 0, 0.12, 0));
  // Mauern
  for (const s of [-1, 1]) {
    const wb = stoneWall(S, h, r, { d: 0.26 }); wb.position.set(0, 0.1, s * S / 2); if (s < 0) wb.rotation.y = Math.PI; g.add(wb);
    const ws = stoneWall(S, h, r, { d: 0.26 }); ws.position.set(s * S / 2, 0.1, 0); ws.rotation.y = s * Math.PI / 2; g.add(ws);
    for (let i = 0; i < 6; i++) {
      const t = -S / 2 + 0.3 + i * (S - 0.6) / 5;
      if (!(s > 0 && Math.abs(t) < 0.35)) g.add(box(0.2, 0.2, 0.3, tint(W.stone3, r, 0.15), t, 0.1 + h + 0.1, s * S / 2));
      g.add(box(0.3, 0.2, 0.2, tint(W.stone3, r, 0.15), s * S / 2, 0.1 + h + 0.1, t));
    }
  }
  // Tor
  g.add(box(0.7, 0.75, 0.3, 0x1a120c, 0, 0.47, S / 2 + 0.02));
  const ga = mesh(new THREE.CylinderGeometry(0.35, 0.35, 0.32, 10, 1, false, -Math.PI / 2, Math.PI), 0x1a120c); ga.rotation.x = Math.PI / 2; ga.position.set(0, 0.85, S / 2 + 0.02); g.add(ga);
  for (const s of [-1, 1]) { const dd = box(0.33, 0.75, 0.05, W.mid, 0, 0.47, 0); const p = new THREE.Group(); p.position.set(s * 0.35, 0, S / 2 + 0.17); dd.position.x = -s * 0.165; p.add(dd); p.rotation.y = s * 1.2; g.add(p); }
  for (let i = -2; i <= 2; i++) g.add(box(0.025, 0.5, 0.025, W.iron, i * 0.12, 1.0, S / 2 + 0.18));
  // Ecktürme
  for (const [x, z] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) {
    const tw = new THREE.Group(); tw.position.set(x * S / 2, 0, z * S / 2); g.add(tw);
    tw.add(cyl(0.42, 0.5, 1.45, W.stone, 12, 0, 0.72, 0));
    for (let y = 0.2; y < 1.4; y += 0.22) { const ring = mesh(new THREE.TorusGeometry(0.47 - y * 0.05, 0.015, 3, 16), W.stone2); ring.rotation.x = Math.PI / 2; ring.position.y = y; tw.add(ring); }
    tw.add(cyl(0.52, 0.48, 0.12, W.stone3, 12, 0, 1.5, 0));
    const cap = mesh(new THREE.ConeGeometry(0.55, 0.75, 12), W.roof); cap.position.y = 1.93; tw.add(cap);
    tw.add(box(0.08, 0.2, 0.04, 0x1a120c, x * 0.3, 1.05, z * 0.32));
  }
  // Bergfried
  const keep = new THREE.Group(); keep.position.set(0, 0.1, -0.35); g.add(keep);
  keep.add(stoneWall(1.1, 1.2, r)); keep.children.at(-1).position.z = 0.45;
  keep.add(box(1.1, 1.2, 0.9, W.stone, 0, 0.6, 0));
  const kr = tiledRoof(1.1, 0.9, 0.6, r, { color: W.roof, rowH: 0.14, tiles: 6, gable: W.stone }); kr.position.y = 1.2; keep.add(kr);
  keep.add(window2(0, 0.75, 0.51, 0, { w: 0.25, h: 0.3, r, shutters: false }));
  const fp = flagPole(1.3, 0.75); fp.position.set(0, 1.75, 0); keep.add(fp);
  // Kanonen auf den Wällen
  for (const [x, z, ry] of [[-0.6, 0.85, -Math.PI / 2], [0.7, 0.85, -Math.PI / 2], [0.85, -0.6, 0]]) { const c = createCannon(); c.position.set(x, 0.12, z); c.rotation.y = ry; c.scale.setScalar(1.1); g.add(c); }
  for (let i = 0; i < 6; i++) { const b = mesh(new THREE.SphereGeometry(0.06, 6, 4), W.iron); b.position.set(-0.9 + (i % 3) * 0.12, 0.18 + Math.floor(i / 3) * 0.09, -0.85 + (i > 2 ? 0.06 : 0)); g.add(b); }
  const guard = createPirate(6); guard.position.set(0.3, 0.12, 0.55); guard.rotation.y = 0.4; g.add(guard);
  return finish(g, 'Kanonen-Fort');
}

/* ---------- Fischerhütte ---------- */

export function createFisherHut() {
  const g = new THREE.Group(), r = rng(21);
  const DW = 2.3, DD = 1.7, DY = 0.5;
  for (const x of [-1.05, 0, 1.05]) for (const z of [-0.75, 0.75]) { const p = cyl(0.06, 0.08, DY + 0.1, tint(W.dark, r), 6, x, DY / 2, z); p.rotation.z = (r() - 0.5) * 0.08; g.add(p); }
  for (let i = 0; i < 14; i++) g.add(box(0.15, 0.05, DD + (r() - 0.5) * 0.12, tint(W.pale, r, 0.2), -DW / 2 + 0.08 + i * 0.165, DY, (r() - 0.5) * 0.04));
  const HW = 1.6, HD = 1.2, H = 1.0, base = DY + 0.03;
  const house = new THREE.Group(); house.position.set(-0.25, 0, -0.15); g.add(house);
  walls4(house, HW, HD, base, len => plankWall(len, H, r, 0x8a6a48));
  house.add(box(HW - 0.08, H, HD - 0.08, W.mid, 0, base + H / 2, 0));
  for (const x of [-1, 1]) for (const z of [-1, 1]) house.add(box(0.1, H + 0.05, 0.1, W.dark, x * HW / 2, base + H / 2, z * HD / 2));
  house.add(door(-0.35, base, HD / 2 + 0.04, 0, { w: 0.42, h: 0.82, color: 0x3c6f6a }));
  house.add(window2(0.35, base + 0.55, HD / 2 + 0.04, 0, { w: 0.32, h: 0.32, r }));
  const roof = thatchRoof(HW, HD, 0.85, r); roof.position.y = base + H; house.add(roof);
  for (let i = 0; i < 6; i++) { const s = box(0.24, 0.13, 0.24, tint(W.stone, r, 0.25), HW / 2 - 0.3 + (r() - 0.5) * 0.03, base + H + 0.5 + i * 0.13, -0.3); s.rotation.y = r() * 0.3; house.add(s); }
  const sm = smoke(7, 1.6); sm.position.set(-0.25 + HW / 2 - 0.3, base + H + 1.35, -0.45); g.add(sm);
  // Netz
  const netTex = (() => { const c = document.createElement('canvas'); c.width = c.height = 64; const x = c.getContext('2d'); x.strokeStyle = '#d9c9a0'; x.lineWidth = 2;
    for (let i = 0; i <= 64; i += 8) { x.beginPath(); x.moveTo(i, 0); x.lineTo(i, 64); x.moveTo(0, i); x.lineTo(64, i); x.stroke(); }
    const t = new THREE.CanvasTexture(c); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.repeat.set(3, 2); return t; })();
  const ng = new THREE.PlaneGeometry(1.1, 0.7, 8, 5); const np = ng.attributes.position;
  for (let i = 0; i < np.count; i++) np.setZ(i, Math.sin((np.getX(i) + 0.55) * 2.5) * 0.08 + (0.35 - np.getY(i)) * 0.15);
  const net = new THREE.Mesh(ng, new THREE.MeshStandardMaterial({ map: netTex, transparent: true, side: THREE.DoubleSide, alphaTest: 0.3 }));
  net.position.set(-0.25 - HW / 2 - 0.06, base + 0.5, -0.15); net.rotation.y = -Math.PI / 2; g.add(net);
  // Fische an der Leine
  const fishes = [];
  g.add(box(0.03, 0.9, 0.03, W.dark, 0.9, base + 0.45, 0.75)); g.add(box(0.03, 0.03, 0.7, W.dark, 0.9, base + 0.9, 0.42));
  for (let i = 0; i < 3; i++) {
    const f = new THREE.Group(); f.position.set(0.9, base + 0.88, 0.2 + i * 0.2);
    f.add(box(0.008, 0.12, 0.008, W.rope, 0, -0.06, 0));
    const body = mesh(new THREE.ConeGeometry(0.045, 0.24, 5), 0x8fa3ad); body.position.y = -0.24; f.add(body);
    const tail = mesh(new THREE.ConeGeometry(0.05, 0.07, 3), 0x6d7f88); tail.position.y = -0.38; tail.rotation.z = Math.PI; f.add(tail);
    g.add(f); fishes.push(f);
  }
  // Boot kieloben auf Böcken, Reusen, Fass, Laterne
  const boat = rowboat(r); boat.scale.setScalar(0.5); boat.rotation.z = Math.PI; boat.position.set(0.15, 0.42, 1.15); g.add(boat);
  for (const x of [-0.35, 0.65]) { const a = box(0.03, 0.3, 0.03, W.dark, x, 0.13, 1.15); a.rotation.x = 0.4; g.add(a); const b = a.clone(); b.rotation.x = -0.4; g.add(b); }
  for (let i = 0; i < 2; i++) { const pot = mesh(new THREE.CylinderGeometry(0.13, 0.16, 0.24, 8, 1, true), mat(W.pale, { side: THREE.DoubleSide })); pot.position.set(-1.1 + i * 0.3, 0.12, 1.15); g.add(pot); }
  const b = createBarrel(W.mid, 0.75); b.position.set(0.85, base, -0.6); g.add(b);
  g.add(lantern(-0.25 + HW / 2 + 0.08, base + 0.85, -0.15 + HD / 2 + 0.06, 0.55));
  g.userData.update = t => fishes.forEach((f, i) => { f.rotation.x = Math.sin(t * 1.8 + i) * 0.12; f.rotation.y = Math.sin(t * 0.9 + i * 2) * 0.5; });
  return finish(g, 'Fischerhütte');
}

/* ---------- Leuchtturm ---------- */

export function createLighthouse() {
  const g = new THREE.Group(), r = rng(91);
  for (let i = 0; i < 10; i++) { const a = i / 10 * Math.PI * 2; const s = mesh(new THREE.DodecahedronGeometry(0.3 + r() * 0.2, 0), tint(0x8b8478, r, 0.2)); s.position.set(Math.cos(a) * 0.95, 0.1, Math.sin(a) * 0.95); g.add(s); }
  g.add(cyl(0.85, 0.95, 0.35, W.stone2, 12, 0, 0.17, 0));
  const H = 4.2;
  for (let i = 0; i < 6; i++) {
    const y0 = 0.35 + i * H / 6, ra = 0.7 - i * 0.055, rb = 0.7 - (i + 1) * 0.055;
    g.add(cyl(rb, ra, H / 6, i % 2 ? W.red : 0xf3efe6, 14, 0, y0 + H / 12, 0));
  }
  for (const y of [1.3, 2.4, 3.4]) g.add(window2(0, y, 0.62 - (y / H) * 0.3, 0, { w: 0.16, h: 0.24, shutters: false, lit: y > 3 }));
  g.add(door(0, 0.35, 0.72, 0, { w: 0.36, h: 0.7, arch: true }));
  const top = 0.35 + H;
  g.add(cyl(0.6, 0.45, 0.12, W.stone2, 14, 0, top + 0.06, 0));
  for (let i = 0; i < 16; i++) { const a = i / 16 * Math.PI * 2; g.add(box(0.03, 0.3, 0.03, W.iron, Math.cos(a) * 0.56, top + 0.27, Math.sin(a) * 0.56)); }
  const ring = mesh(new THREE.TorusGeometry(0.56, 0.02, 4, 24), W.iron); ring.rotation.x = Math.PI / 2; ring.position.y = top + 0.42; g.add(ring);
  const lampRoom = mesh(new THREE.CylinderGeometry(0.34, 0.34, 0.5, 8, 1, true), new THREE.MeshStandardMaterial({ color: 0xbfe8ff, transparent: true, opacity: 0.35, side: THREE.DoubleSide })); lampRoom.position.y = top + 0.37; g.add(lampRoom);
  for (let i = 0; i < 8; i++) { const a = i / 8 * Math.PI * 2; g.add(box(0.03, 0.5, 0.03, W.iron, Math.cos(a) * 0.34, top + 0.37, Math.sin(a) * 0.34)); }
  const lamp = mesh(new THREE.SphereGeometry(0.16, 10, 8), glow(0xfff2a8, 2.5)); lamp.position.y = top + 0.37; g.add(lamp);
  const cap = mesh(new THREE.ConeGeometry(0.42, 0.45, 14), W.red); cap.position.y = top + 0.85; g.add(cap);
  g.add(mesh(new THREE.SphereGeometry(0.06, 6, 4), W.gold)); g.children.at(-1).position.y = top + 1.1;
  const beam = new THREE.Group(); beam.position.y = top + 0.37; beam.userData.noBounds = true; g.add(beam);
  const coneGeo = new THREE.ConeGeometry(0.9, 6, 16, 1, true); coneGeo.translate(0, -3, 0); coneGeo.rotateZ(Math.PI / 2);
  const cone = new THREE.Mesh(coneGeo, new THREE.MeshBasicMaterial({ color: 0xfff2b0, transparent: true, opacity: 0.18, depthWrite: false, side: THREE.DoubleSide, blending: THREE.AdditiveBlending }));
  beam.add(cone);
  // Wärterhaus
  const hut = new THREE.Group(); hut.position.set(-0.95, 0, 0.6); hut.rotation.y = 0.5; g.add(hut);
  walls4(hut, 0.8, 0.7, 0, len => plankWall(len, 0.7, r, 0xe9e2d0));
  hut.add(box(0.75, 0.7, 0.65, 0xe9e2d0, 0, 0.35, 0));
  const hr = tiledRoof(0.8, 0.7, 0.4, r, { color: W.red, rowH: 0.12, tiles: 5, over: 0.1, gable: 0xe9e2d0 }); hr.position.y = 0.7; hut.add(hr);
  g.userData.update = t => { beam.rotation.y = t * 0.8; lamp.material.emissiveIntensity = 2.2 + Math.sin(t * 3) * 0.3; };
  return finish(g, 'Leuchtturm');
}

/* ---------- Hafensteg ---------- */

export function createDock() {
  const g = new THREE.Group(), r = rng(101);
  const L = 5.2, Wd = 1.1, Y = 0.55;
  for (let i = 0; i < Math.round(L / 0.2); i++) g.add(box(Wd + (r() - 0.5) * 0.1, 0.06, 0.18, tint(W.pale, r, 0.25), (r() - 0.5) * 0.04, Y, i * 0.2));
  for (const s of [-1, 1]) g.add(box(0.06, 0.08, L, W.dark, s * Wd / 2, Y - 0.06, L / 2 - 0.1));
  for (let i = 0; i <= 5; i++) for (const s of [-1, 1]) { const p = cyl(0.07, 0.08, 2.2, W.dark, 6, s * (Wd / 2 + 0.05), Y - 0.9, i * L / 5); g.add(p); g.add(cyl(0.075, 0.075, 0.05, W.rope, 6, s * (Wd / 2 + 0.05), Y + 0.15, i * L / 5)); }
  // Querkopf
  for (let i = 0; i < 14; i++) g.add(box(0.2, 0.06, 1.2, tint(W.pale, r, 0.25), -1.3 + i * 0.2, Y, L + 0.5));
  for (const x of [-1.3, 0, 1.3]) for (const z of [L, L + 1.0]) g.add(cyl(0.07, 0.08, 2.2, W.dark, 6, x, Y - 0.9, z));
  for (const x of [-1.1, 1.1]) { g.add(cyl(0.07, 0.09, 0.3, W.iron, 8, x, Y + 0.15, L + 0.95)); g.add(cyl(0.1, 0.1, 0.04, W.iron, 8, x, Y + 0.3, L + 0.95)); }
  const coil = mesh(new THREE.TorusGeometry(0.14, 0.04, 4, 12), W.rope); coil.rotation.x = Math.PI / 2; coil.position.set(-0.8, Y + 0.05, L + 0.8); g.add(coil);
  // Seil zwischen Pfosten
  for (const s of [-1, 1]) for (let i = 0; i < 5; i++) {
    const a = V(s * (Wd / 2 + 0.05), Y + 0.15, i * L / 5), b = V(s * (Wd / 2 + 0.05), Y + 0.15, (i + 1) * L / 5);
    g.add(rope([a, a.clone().lerp(b, 0.5).add(V(0, -0.12, 0)), b], 0.015));
  }
  const b1 = createBarrel(); b1.position.set(-1.05, Y + 0.03, L + 0.4); g.add(b1);
  const b2 = createBarrel(W.rum, 0.9); b2.position.set(-0.7, Y + 0.03, L + 0.25); g.add(b2);
  const c = createCrate(0.36, r); c.position.set(1.0, Y + 0.03, L + 0.3); g.add(c);
  const c2 = createCrate(0.28, r); c2.position.set(1.0, Y + 0.39, L + 0.3); c2.rotation.y = 0.3; g.add(c2);
  g.add(cyl(0.03, 0.04, 1.2, W.dark, 5, 0.45, Y + 0.6, L + 0.95)); g.add(lantern(0.45, Y + 1.25, L + 0.95, 0.6));
  return finish(g, 'Hafensteg');
}
