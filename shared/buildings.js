// Gebäude im Einheitsmaßstab (1 Einheit ≈ 2 m, Tür ≈ 0,95). Ein Bauplatz ≈ 2,8 × 2,8; das Kontor belegt 2 × 2,
// das Fort 3 × 3 Plätze. Größenordnung: Hütte < Fischer/Holzfäller < Brennerei < Taverne < Kontor < Fort.
// Eingang zeigt nach +z. Statische Teile werden zusammengeführt (bake), Animationen bleiben einzeln.
import * as THREE from 'three';
import {
  mesh, box, cyl, mat, glow, rng, tint, W, beamBetween, rope, smoke, lantern, fire, wavingFlag, flagPole, collectUpdates,
  hangingSign, window2, door, plankWall, boardWall, stoneWall, quoins, tiledRoof, thatchRoof,
  createBarrel, createCrate, createSack, createCannon, createPirate, bake,
} from './kit.js';
import { rowboat } from './models-detail.js';
import { STYLE, COMMON } from './style.js';
import { effectsFor, seagulls } from './anim.js';
import { createSoldier as createSoldierLite, createHorse, createCatapult, createMortar, createRocketCart } from './people.js';
import * as Style from './style.js';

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

// Fachwerk-Gefache auf einem verputzten Obergeschoss (UW × UD, Höhe h ab y0): Ständer, Rähm, Riegel, Streben
function halfTimber(g, UW, UD, h, y0, color, { nx = 4, nz = 3, rail = true, out = 0.012 } = {}) {
  const bm = (a, b) => g.add(beamBetween(a, b, 0.055, color));
  for (const s of [1, -1]) {
    const z = s * (UD / 2 + out);
    for (let i = 0; i <= nx; i++) { const x = -UW / 2 + i * UW / nx; bm(V(x, y0, z), V(x, y0 + h, z)); }
    bm(V(-UW / 2, y0 + h, z), V(UW / 2, y0 + h, z));
    if (rail) bm(V(-UW / 2, y0 + h / 2, z), V(UW / 2, y0 + h / 2, z));
    bm(V(-UW / 2, y0, z), V(-UW / 2 + UW / nx, y0 + h / 2, z)); bm(V(UW / 2, y0, z), V(UW / 2 - UW / nx, y0 + h / 2, z));
    const x = s * (UW / 2 + out);
    for (let i = 0; i <= nz; i++) { const zz = -UD / 2 + i * UD / nz; bm(V(x, y0, zz), V(x, y0 + h, zz)); }
    bm(V(x, y0 + h, -UD / 2), V(x, y0 + h, UD / 2));
    if (rail) bm(V(x, y0 + h / 2, -UD / 2), V(x, y0 + h / 2, UD / 2));
  }
}

/* ---------- Hafenkontor (Wege-Knotenpunkt) ---------- */

export function createKontor() {
  // Großes Lagerhaus am Hafen, belegt im Spiel 2 × 2 Bauplätze (≈ 5,6 × 5,6). Stil der Stufe 2: Steinsockel, Fachwerk, Terrakotta
  const g = new THREE.Group(), r = rng(31), S = STYLE[2];
  const w = 4.2, d = 2.7, h1 = 1.25, h2 = 1.05, z0 = -0.6;
  const hall = new THREE.Group(); hall.position.z = z0; g.add(hall);
  hall.add(box(w + 0.35, 0.14, d + 0.35, W.stone2, 0, 0.07, 0));
  walls4(hall, w, d, 0.14, len => stoneWall(len, h1, r, { color: S.stone }));
  hall.add(box(w - 0.1, h1, d - 0.1, W.stone2, 0, 0.14 + h1 / 2, 0));
  hall.add(quoins(w + 0.06, d + 0.06, h1 + 0.1, r));
  hall.add(box(w + 0.22, 0.09, d + 0.22, S.beam, 0, 0.14 + h1 + 0.045, 0));
  const up = new THREE.Group(); up.position.y = 0.23 + h1; hall.add(up);
  const UW = w + 0.1, UD = d + 0.1;
  up.add(box(UW, h2, UD, S.wall, 0, h2 / 2, 0));
  halfTimber(up, UW, UD, h2, 0, S.beam, { nx: 4, nz: 2, rail: false });
  const roof = tiledRoof(UD, UW, 1.15, r, { color: S.roof, gable: S.gable, tiles: 14 }); roof.rotation.y = Math.PI / 2; roof.position.y = h2; up.add(roof);
  // Dachgauben und Schornstein
  for (const x of [-1.2, 1.2]) {
    const dm = new THREE.Group(); dm.position.set(x, h2 + 0.25, d / 4 + 0.1); up.add(dm);
    dm.add(box(0.55, 0.5, 0.55, S.wall, 0, 0.22, 0));
    for (const sx of [-1, 1]) dm.add(box(0.06, 0.5, 0.06, S.beam, sx * 0.27, 0.22, 0.27));
    const dr = tiledRoof(0.55, 0.55, 0.32, r, { color: S.roof, over: 0.08, rowH: 0.12, tiles: 4, gable: S.gable }); dr.rotation.y = Math.PI / 2; dr.position.y = 0.47; dm.add(dr);
    dm.add(window2(0, 0.24, 0.29, 0, { w: 0.24, h: 0.28, r, shutters: false }));
  }
  for (let i = 0; i < 8; i++) hall.add(box(0.36, 0.18, 0.36, tint(S.stone, r, 0.2), w / 2 - 0.55, 0.3 + h1 + h2 + i * 0.18, -d / 4));
  // Zwei Ladetore unten, Fensterreihe oben, Luke mit Lastkran in der Mitte
  for (const x of [-1.15, 1.15]) hall.add(door(x, 0.14, d / 2 + 0.07, 0, { w: 0.85, h: 0.95, arch: true, color: S.door }));
  for (const x of [-1.15, 1.15]) for (let i = 0; i < 9; i++) { const a = Math.PI * i / 8; hall.add(box(0.1, 0.13, 0.09, tint(W.stone3, r), x + Math.cos(a) * 0.5, 1.09 + Math.sin(a) * 0.5, d / 2 + 0.08)); }
  const sh = { r, shutterColor: S.shutter };
  hall.add(window2(0, 0.75, d / 2 + 0.07, 0, { w: 0.38, h: 0.42, ...sh }));
  for (const x of [-1.6, -0.75, 0.75, 1.6]) up.add(window2(x, 0.55, UD / 2 + 0.04, 0, { w: 0.32, h: 0.38, ...sh }));
  for (const z of [-0.6, 0.6]) { hall.add(window2(-w / 2 - 0.07, 0.75, z, -Math.PI / 2, { w: 0.36, h: 0.4, ...sh })); up.add(window2(UW / 2 + 0.04, 0.55, z, Math.PI / 2, { w: 0.32, h: 0.38, ...sh })); }
  up.add(box(0.6, 0.75, 0.05, S.door, 0, 0.42, UD / 2 + 0.04));
  up.add(box(0.1, 0.1, 1.0, S.beam, 0, h2 + 0.05, d / 2 + 0.45));
  up.add(beamBetween(V(0, 0.45, d / 2 + 0.06), V(0, h2 + 0.03, d / 2 + 0.6), 0.07, S.beam));
  const hoist = new THREE.Group(); hoist.position.set(0, h2 + 0.02, d / 2 + 0.88); up.add(hoist);
  hoist.add(box(0.01, 1.2, 0.01, COMMON.rope, 0, -0.6, 0));
  const load = createCrate(0.36, r); load.position.y = -1.56; hoist.add(load);
  // Hof mit Waren
  const yard = d / 2 + z0;
  [[-2.0, 0.75, 0.4], [-1.55, 0.85, 0.36], [-1.8, 0.8, 0.3], [-2.2, 1.3, 0.38]].forEach(([x, z, sz], i) => { const c = createCrate(sz, r); c.position.set(x, i === 2 ? 0.4 : 0, yard + z); c.rotation.y = r() * 0.4; g.add(c); });
  for (let i = 0; i < 5; i++) { const sk = createSack(r); sk.position.set(1.4 + (i % 3) * 0.24, i > 2 ? 0.3 : 0, yard + 0.8 + (i % 2) * 0.15); sk.rotation.y = r() * 3; g.add(sk); }
  for (const [x, z, y] of [[2.2, 0.5, 0], [2.0, 0.95, 0], [2.42, 0.92, 0], [2.2, 0.75, 0.47]]) { const b = createBarrel(COMMON.wood); b.position.set(x, y, yard + z); g.add(b); }
  g.add(box(0.9, 0.06, 0.5, COMMON.wood, 0.1, 0.5, yard + 1.5)); for (const x of [-0.25, 0.45]) g.add(box(0.06, 0.48, 0.42, COMMON.beam, x, 0.24, yard + 1.5));
  const clerk = createPirate(3); clerk.position.set(0.1, 0, yard + 1.95); clerk.rotation.y = Math.PI / 2; g.add(clerk);
  const sign = hangingSign('Kontor', 'anchor', 0.7); sign.position.set(-0.4, 1.35, yard + 0.06); sign.rotation.y = -Math.PI / 2; g.add(sign);
  g.add(lantern(0.45, 1.2, yard + 0.12, 0.7));
  const fp = flagPole(1.6, 0.75); fp.position.set(-w / 2 + 0.3, 0.23 + h1 + h2 + 0.5, z0); g.add(fp);
  g.userData.update = t => { hoist.rotation.x = Math.sin(t * 1.2) * 0.1; hoist.rotation.z = Math.sin(t * 0.9) * 0.07; };
  return finish(g, 'Hafenkontor');
}

/* ---------- Zelt (Stufe 0: erste Behausung einer Siedlung) ---------- */

// Gitterfläche aus einer Parameterfunktion (u, v, off) => Vector3, beidseitig sichtbar
function sheet(fn, u0, u1, v0, v1, nu, nv, color, off = 0) {
  const pos = [], idx = [];
  for (let j = 0; j <= nv; j++) for (let i = 0; i <= nu; i++) {
    const p = fn(u0 + (u1 - u0) * i / nu, v0 + (v1 - v0) * j / nv, off); pos.push(p.x, p.y, p.z);
  }
  for (let j = 0; j < nv; j++) for (let i = 0; i < nu; i++) {
    const a = j * (nu + 1) + i, b = a + 1, c = a + nu + 1, d = c + 1;
    idx.push(a, c, b, b, c, d);
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); geo.setIndex(idx); geo.computeVertexNormals();
  return mesh(geo, mat(color, { side: THREE.DoubleSide }));
}
function rod(a, b, rad, color, seg = 6) {
  const d = b.clone().sub(a), o = cyl(rad, rad * 1.1, d.length(), color, seg);
  o.position.copy(a).addScaledVector(d, 0.5);
  o.quaternion.setFromUnitVectors(V(0, 1, 0), d.normalize());
  return o;
}

// Gemeinsame Merkmale aller Wohnhäuser (Zelt → Hütte → Bürgerhaus → Kapitänshaus):
// roter Wimpel an kurzer Stange mit Goldknauf, Laterne neben der Tür, Steinschornstein mit Rauch
function familyPennant(h = 0.36) {
  const g = new THREE.Group();
  g.add(cyl(0.022, 0.028, h, COMMON.beam, 5, 0, h / 2, 0));
  g.add(mesh(new THREE.SphereGeometry(0.035, 6, 4), COMMON.gold)); g.children.at(-1).position.y = h + 0.02;
  const f = wavingFlag(0.26, 0.13, COMMON.pirateRed); f.position.set(0.02, h - 0.08, 0); g.add(f);
  return g;
}
function familyLantern(x, y, z, ry = 0) {
  const g = new THREE.Group(); g.position.set(x, y, z); g.rotation.y = ry;
  g.add(box(0.03, 0.03, 0.16, COMMON.iron, 0, 0.12, 0.06));
  g.add(lantern(0, 0, 0.13, 0.42));
  return g;
}
function familyChimney(x, z, y0, y1, color, r, s = 0.24) {
  const g = new THREE.Group();
  for (let y = y0, i = 0; y < y1; y += 0.15, i++) g.add(box(s + (i % 2) * 0.02, 0.15, s + ((i + 1) % 2) * 0.02, tint(color, r, 0.18), x, y + 0.075, z));
  g.add(box(s + 0.08, 0.05, s + 0.08, tint(color, r, 0.1), x, y1 + 0.025, z));
  const sm = smoke(6, 1.6, 0.11); sm.position.set(x, y1 + 0.1, z); g.add(sm);
  return g;
}

export function createTent() {
  const g = new THREE.Group(), r = rng(17);
  const L = 1.6, hw = 0.84, H = 1.3, z0 = -0.36, zf = z0 + L / 2, zb = z0 - L / 2, y0 = 0.03;
  const S = STYLE[0], CANVAS = S.canvas, SEAM = S.canvasShade, LINING = 0x2e241a;
  const nl = Math.hypot(H, hw), nx = H / nl, ny = hw / nl;
  // Dachbahn: u längs (hinten → vorne), v vom First zum Boden; zwischen den Stangen hängt das Tuch durch
  const roofFn = s => (u, v, off) => {
    const sag = -0.075 * Math.sin(Math.PI * u) * Math.sin(Math.PI * Math.min(1, v * 1.15));
    const wr = 0.012 * Math.sin(u * 21 + v * 9 + s * 2) * v + (v > 0.97 ? 0.02 * Math.cos(u * Math.PI * 4) : 0);
    const d = sag + wr + off;
    return V(s * (v * hw + nx * d), H + 0.035 - v * (H + 0.035 - y0) + ny * d - 0.025 * Math.sin(Math.PI * u) * (1 - v), zb + u * L);
  };
  for (const s of [-1, 1]) {
    const f = roofFn(s);
    g.add(sheet(f, 0, 1, 0, 1, 8, 5, CANVAS));
    g.add(sheet(f, 0, 1, 0, 1, 6, 3, LINING, -0.025));
    // Nähte quer über die Bahn
    for (const u of [0.34, 0.68]) g.add(sheet(f, u - 0.008, u + 0.008, 0, 1, 1, 5, SEAM, 0.008));
    g.add(sheet(f, 0, 1, 0.985, 1, 8, 1, SEAM, 0.006));
  }
  // Flicken aus anderem Segeltuch, mit dunklerem Saum
  const patch = (s, u0, u1, v0, v1, c) => {
    const f = roofFn(s);
    g.add(sheet(f, u0 - 0.015, u1 + 0.015, v0 - 0.03, v1 + 0.03, 3, 2, new THREE.Color(c).multiplyScalar(0.78).getHex(), 0.009));
    g.add(sheet(f, u0, u1, v0, v1, 3, 2, c, 0.013));
  };
  // Immer dieselben vier Flicken der Lager-Palette (Rost, Ocker, Graublau, Oliv)
  patch(1, 0.12, 0.3, 0.35, 0.6, S.patches[0]);
  patch(1, 0.72, 0.86, 0.62, 0.82, S.patches[2]);
  patch(-1, 0.48, 0.64, 0.25, 0.48, S.patches[1]);
  patch(-1, 0.1, 0.22, 0.66, 0.86, S.patches[3]);
  // Giebel: hinten geschlossen, vorne links Tuchklappe, rechts offen
  const gable = (z, x1, dz, c) => (a, b, off) => V(x1 * b * a * (hw + 0.005), H + 0.02 - a * (H + 0.02 - y0), z + dz * (0.035 * Math.sin(Math.PI * a) * Math.sin(Math.PI * b) + off));
  g.add(sheet(gable(zb, 1, -1), 0, 1, 0, 1, 4, 4, CANVAS));
  g.add(sheet(gable(zb, -1, -1), 0, 1, 0, 1, 4, 4, CANVAS));
  g.add(sheet(gable(zb + 0.03, 1, 1), 0, 1, 0, 1, 2, 2, LINING));
  g.add(sheet(gable(zb + 0.03, -1, 1), 0, 1, 0, 1, 2, 2, LINING));
  const flapFn = (a, b, off) => V(0.05 - b * a * (hw + 0.05), H + 0.02 - a * (H + 0.02 - y0), zf + 0.02 + 0.03 * Math.sin(Math.PI * a) * Math.sin(Math.PI * b) + off);
  g.add(sheet(flapFn, 0, 1, 0, 1, 4, 4, CANVAS));
  g.add(sheet(flapFn, 0.97, 1, 0, 1, 1, 4, SEAM, 0.004));
  for (let i = 0; i < 4; i++) g.add(box(0.035, 0.012, 0.012, COMMON.beam, 0.045, H - 0.2 - i * 0.22, zf + 0.03));
  // Aufgerollte rechte Klappe, festgebunden
  const ra = V(0.07, H - 0.04, zf + 0.04), rb = V(hw - 0.04, y0 + 0.12, zf + 0.04);
  g.add(rod(ra, rb, 0.05, SEAM, 7));
  for (const t of [0.3, 0.72]) {
    const p = ra.clone().lerp(rb, t), tie = mesh(new THREE.TorusGeometry(0.056, 0.012, 4, 8), W.rope);
    tie.position.copy(p); tie.lookAt(rb.clone().add(V(0, 0, 0)).sub(ra).add(p)); g.add(tie);
  }
  g.add(rope([ra.clone().lerp(rb, 0.72).add(V(0.02, -0.04, 0.05)), ra.clone().lerp(rb, 0.72).add(V(0.05, -0.15, 0.07)), ra.clone().lerp(rb, 0.72).add(V(0.03, -0.25, 0.06))], 0.008));
  // Innenraum: Bodenplane, Schlafrolle, Decke, Laterne am Firstbalken
  g.add(box(hw * 1.7, 0.02, L - 0.08, 0x4a3b2a, 0, 0.012, z0));
  const bed = cyl(0.09, 0.09, 0.5, S.patches[0], 8, 0.32, 0.11, zb + 0.32); bed.rotation.z = Math.PI / 2; g.add(bed);
  for (const x of [0.16, 0.48]) { const b = mesh(new THREE.TorusGeometry(0.092, 0.012, 4, 8), W.rope); b.position.set(x, 0.11, zb + 0.32); b.rotation.y = Math.PI / 2; g.add(b); }
  g.add(box(0.46, 0.04, 0.95, S.accent, 0.3, 0.035, z0 + 0.2));
  for (let i = 0; i < 3; i++) g.add(box(0.465, 0.042, 0.04, CANVAS, 0.3, 0.036, z0 - 0.1 + i * 0.3));
  g.add(box(0.2, 0.07, 0.14, 0xd9cfb6, 0.32, 0.07, zb + 0.55));
  g.add(lantern(0.02, H - 0.2, z0 + 0.25, 0.45));
  g.add(cyl(0.004, 0.004, 0.12, W.iron, 3, 0.02, H - 0.08, z0 + 0.25));
  // Stangen, Firstbalken, Wimpel
  for (const z of [zb - 0.02, zf + 0.06]) g.add(cyl(0.032, 0.04, H + (z > 0 ? 0.32 : 0.1), S.pole, 6, 0, (H + (z > 0 ? 0.32 : 0.1)) / 2, z));
  const ridge = cyl(0.03, 0.03, L + 0.22, COMMON.beam, 6, 0, H, z0 + 0.02); ridge.rotation.x = Math.PI / 2; g.add(ridge);
  // Roter Wimpel: Erkennungszeichen aller Wohnhäuser vom Zelt bis zum Kapitänshaus
  const pen = wavingFlag(0.26, 0.13, S.accent); pen.position.set(0.035, H + 0.24, zf + 0.06); g.add(pen);
  g.add(mesh(new THREE.SphereGeometry(0.035, 6, 4), COMMON.gold)); g.children.at(-1).position.set(0, H + 0.33, zf + 0.06);
  // Abspannleinen mit Heringen
  const peg = (x, z, ry = 0) => { const p = box(0.03, 0.12, 0.03, W.pale, x, 0.04, z); p.rotation.set(0.35 * Math.cos(ry), ry, 0.35 * Math.sin(ry)); g.add(p); return V(x, 0.08, z); };
  for (const [z, dz] of [[zf + 0.06, 0.46], [zb - 0.02, -0.22]]) {
    const top = V(0, H + 0.01, z), p = peg(0, z + dz);
    g.add(rope([top, top.clone().lerp(p, 0.5).add(V(0, -0.03, 0)), p], 0.009));
  }
  for (const s of [-1, 1]) for (const u of [0.18, 0.82]) {
    const a = roofFn(s)(u, 0.55, 0.01), p = peg(s * (hw + 0.45), a.z, s * 0.5);
    g.add(rope([a, a.clone().lerp(p, 0.5).add(V(0, -0.02, 0)), p], 0.008));
    g.add(mesh(new THREE.SphereGeometry(0.02, 5, 3), SEAM)); g.children.at(-1).position.copy(a);
  }
  for (const s of [-1, 1]) for (const u of [0, 0.5, 1]) { const p = roofFn(s)(u, 1, 0); g.add(box(0.025, 0.08, 0.025, W.pale, p.x + s * 0.04, 0.03, p.z)); }
  // Feuerstelle mit Steinring, Dreibein und Kessel
  const fx = 0.62, fz = 0.95;
  g.add(cyl(0.3, 0.32, 0.01, 0x5c4a36, 10, fx, 0.005, fz));
  for (let i = 0; i < 9; i++) { const a = i / 9 * Math.PI * 2, st = mesh(new THREE.DodecahedronGeometry(0.055, 0), tint(W.stone, r, 0.3)); st.position.set(fx + Math.cos(a) * 0.19, 0.035, fz + Math.sin(a) * 0.19); st.rotation.set(r() * 3, r() * 3, 0); st.scale.y = 0.7; g.add(st); }
  for (let i = 0; i < 4; i++) { const l = cyl(0.022, 0.025, 0.24, 0x3a2a1c, 5, fx, 0.04, fz); l.rotation.set(Math.PI / 2, i * 0.8, 0.25); g.add(l); }
  g.add(fire(fx, 0.03, fz, 0.7));
  const sm = smoke(6, 1.6, 0.055); sm.position.set(fx, 0.5, fz); g.add(sm);
  const apex = V(fx, 0.62, fz);
  for (let i = 0; i < 3; i++) { const a = i / 3 * Math.PI * 2 + 0.4; g.add(rod(V(fx + Math.cos(a) * 0.26, 0, fz + Math.sin(a) * 0.26), apex.clone().add(V(Math.cos(a) * 0.03, 0.06, Math.sin(a) * 0.03)), 0.014, W.dark, 4)); }
  const pot = new THREE.Group(); pot.position.copy(apex); pot.userData.noBake = true; g.add(pot);
  pot.add(cyl(0.004, 0.004, 0.16, W.iron, 3, 0, -0.08, 0));
  pot.add(cyl(0.075, 0.06, 0.1, W.iron, 8, 0, -0.21, 0));
  // Treibholz-Bank, Seekiste, Fass, Kiste
  const log = cyl(0.075, 0.085, 0.78, 0x9a8a74, 7, 0.68, 0.075, 1.3); log.rotation.set(0.05, 0, Math.PI / 2 + 0.03); g.add(log);
  const knot = cyl(0.03, 0.04, 0.14, 0x9a8a74, 5, 0.42, 0.13, 1.32); knot.rotation.set(0.4, 0, -0.6); g.add(knot);
  for (const x of [0.3, 1.06]) { const e = cyl(0.07, 0.07, 0.01, 0xc2ad8a, 7, x, 0.075, 1.3); e.rotation.z = Math.PI / 2; g.add(e); }
  const chest = new THREE.Group(); chest.position.set(-0.72, 0, 0.78); chest.rotation.y = 0.3; g.add(chest);
  chest.add(box(0.48, 0.24, 0.3, COMMON.wood, 0, 0.12, 0));
  const lid = mesh(new THREE.CylinderGeometry(0.15, 0.15, 0.48, 8, 1, false, 0, Math.PI), S.accent); lid.rotation.z = Math.PI / 2; lid.scale.set(0.6, 1, 1); lid.position.y = 0.24; chest.add(lid);
  for (const x of [-0.17, 0.17]) { chest.add(box(0.035, 0.25, 0.31, W.iron, x, 0.125, 0)); const bnd = mesh(new THREE.CylinderGeometry(0.155, 0.155, 0.035, 8, 1, false, 0, Math.PI), W.iron); bnd.rotation.z = Math.PI / 2; bnd.scale.set(0.6, 1, 1); bnd.position.set(x, 0.24, 0); chest.add(bnd); }
  chest.add(box(0.06, 0.08, 0.02, COMMON.gold, 0, 0.2, 0.155));
  for (const x of [-1, 1]) chest.add(box(0.02, 0.04, 0.08, W.iron, x * 0.25, 0.16, 0));
  const bar = createBarrel(COMMON.wood, 0.85); bar.position.set(-1.05, 0, 0.32); g.add(bar);
  const cr = createCrate(0.34, r); cr.position.set(1.02, 0, -1.08); cr.rotation.y = 0.35; g.add(cr);
  const sk = createSack(r); sk.position.set(0.98, 0, -0.68); sk.rotation.y = 1; sk.scale.setScalar(0.85); g.add(sk);
  // Ein Pirat wärmt sich am Feuer
  const p = createPirate(6); p.position.set(1.12, 0, 0.62); p.rotation.y = Math.atan2(-(fz - 0.62), fx - 1.12); g.add(p);
  g.userData.update = t => { pot.rotation.z = Math.sin(t * 1.3) * 0.05; };
  return finish(g, 'Zelt');
}

/* ---------- Piratenhütte ---------- */

export function createHut() {
  const g = new THREE.Group(), r = rng(41), S = STYLE[1];
  const w = 1.7, d = 1.45, h = 1.1, base = 0.22, top = base + 0.05 + h;
  for (const x of [-1, 0, 1]) for (const z of [-1, 1]) g.add(box(0.2, base, 0.2, tint(S.stone, r), x * (w / 2), base / 2, z * (d / 2)));
  for (let i = 0; i < 12; i++) g.add(box(0.17, 0.05, d + 0.5, tint(COMMON.woodLight, r, 0.2), -w / 2 - 0.15 + i * 0.175, base + 0.02, 0.2));
  walls4(g, w, d, base + 0.05, (len, side) => plankWall(len, h, r, side === 'front' ? S.wallAlt : S.wall));
  g.add(box(w - 0.08, h, d - 0.08, COMMON.wood, 0, base + 0.05 + h / 2, 0));
  for (const x of [-1, 1]) for (const z of [-1, 1]) g.add(box(0.11, h + 0.1, 0.11, S.beam, x * w / 2, base + h / 2 + 0.05, z * d / 2));
  g.add(box(w + 0.1, 0.08, 0.1, S.beam, 0, top - 0.04, d / 2 + 0.03));
  const roof = thatchRoof(w, d, 0.95, r); roof.position.y = top; g.add(roof);
  g.add(door(-0.35, base + 0.05, d / 2 + 0.04, 0, { w: 0.45, h: 0.85, color: S.door }));
  g.add(window2(0.4, base + 0.65, d / 2 + 0.04, 0, { r, shutterColor: S.shutter }));
  g.add(window2(w / 2 + 0.04, base + 0.65, 0, Math.PI / 2, { r, shutterColor: S.shutter }));
  g.add(familyLantern(0.02, base + 0.82, d / 2 + 0.04));
  // Steinschornstein hinten rechts, Wimpel auf dem vorderen Giebel
  g.add(familyChimney(0.5, -0.38, top + 0.2, top + 0.88, S.stone, r, 0.22));
  const pen = familyPennant(0.36); pen.position.set(0, top + 0.97, d / 2 + 0.16); g.add(pen);
  // Feuerstelle
  for (let i = 0; i < 8; i++) { const a = i / 8 * Math.PI * 2; g.add(box(0.1, 0.07, 0.1, tint(S.stone, r, 0.25), -0.9 + Math.cos(a) * 0.2, 0.035, 1.12 + Math.sin(a) * 0.2)); }
  for (let i = 0; i < 3; i++) { const l = cyl(0.03, 0.03, 0.3, S.beam, 5, -0.9, 0.05, 1.12); l.rotation.set(Math.PI / 2, i, 0.2); g.add(l); }
  g.add(fire(-0.9, 0.03, 1.12, 0.9));
  // Hängematte aus Segeltuch (wie das Zelt) zwischen Pfosten
  for (const z of [-0.85, 0.85]) g.add(cyl(0.04, 0.05, 1.0, S.beam, 5, 1.22, 0.5, z));
  const pts = []; for (let i = 0; i <= 8; i++) { const u = i / 8; pts.push(V(0, 0.82 - Math.sin(u * Math.PI) * 0.3, -0.85 + u * 1.7)); }
  const ham = new THREE.Group(); ham.position.x = 1.22; ham.userData.noBake = true; g.add(ham);
  ham.add(mesh(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts), 16, 0.09, 5), COMMON.canvas));
  for (let i = 0; i < 6; i++) ham.add(box(0.2, 0.012, 0.012, COMMON.pirateRed, 0, 0.82 - Math.sin((i + 1) / 7 * Math.PI) * 0.3 + 0.07, -0.85 + (i + 1) / 7 * 1.7));
  const b = createBarrel(COMMON.wood, 0.8); b.position.set(-1.05, base + 0.03, -0.5); g.add(b);
  g.userData.update = t => { ham.rotation.z = Math.sin(t * 1.1) * 0.03; };
  return finish(g, 'Piratenhütte');
}

/* ---------- Holzfällerlager ---------- */

export function createLumberCamp() {
  const g = new THREE.Group(), r = rng(51), S = STYLE[1];
  // Offener Schuppen hinten: Bretter-Rückwand und Reet-Pultdach wie die Piratenhütte
  const sw = 2.4, sd = 1.0, zb = -0.75;
  for (const x of [-1.1, 0, 1.1]) { g.add(box(0.1, 1.35, 0.1, S.beam, x, 0.67, zb - 0.45)); g.add(box(0.1, 1.05, 0.1, S.beam, x, 0.52, zb + 0.45)); }
  const back = plankWall(sw, 1.26, r, S.wall); back.position.set(0, 0, zb - 0.5); g.add(back);
  const roofP = new THREE.Group(); roofP.position.set(0, 1.25, zb); roofP.rotation.x = 0.3; g.add(roofP);
  for (let l = 0; l < 3; l++) roofP.add(box(sw + 0.4 - l * 0.08, 0.1, sd + 0.5 - l * 0.16, l % 2 ? S.roof2 : S.roof, 0, 0.02 + l * 0.08, -l * 0.08));
  roofP.add(box(sw + 0.3, 0.14, 0.16, S.roof2, 0, 0.24, -sd / 2 - 0.12));
  for (let x = -sw / 2 - 0.14; x <= sw / 2 + 0.14; x += 0.12) { const c = mesh(new THREE.ConeGeometry(0.06, 0.18 + r() * 0.12, 4), tint(S.roof, r, 0.15)); c.rotation.x = Math.PI - 0.3; c.position.set(x, -0.06, sd / 2 + 0.22); roofP.add(c); }
  roofP.add(box(sw + 0.2, 0.08, 0.08, S.beam, 0, -0.06, 0.55));
  const pile = logPile(9, 2.0, 0.12, r); pile.position.set(0, 0, zb); pile.rotation.y = 0; g.add(pile);
  // Hackklotz & Holzfäller mit Axt
  g.add(cyl(0.2, 0.24, 0.3, 0x6b4a2e, 9, 0.5, 0.15, 0.6)); g.add(cyl(0.19, 0.19, 0.01, 0xd9b07a, 9, 0.5, 0.305, 0.6));
  const split = cyl(0.08, 0.08, 0.25, 0xd9b07a, 5, 0.5, 0.43, 0.6); g.add(split);
  const man = createPirate(3, { work: 'chop' }); man.position.set(1.12, 0, 0.6); man.rotation.y = Math.PI; g.add(man);
  // Sägebock & Stümpfe & Holzscheite
  for (const x of [-0.9, -0.4]) { const a = box(0.04, 0.5, 0.04, W.dark, x, 0.25, 0.75); a.rotation.x = 0.4; g.add(a); const b2 = a.clone(); b2.rotation.x = -0.4; g.add(b2); }
  const sl = cyl(0.11, 0.11, 0.9, 0x6b4a2e, 7, -0.65, 0.45, 0.75); sl.rotation.z = Math.PI / 2; g.add(sl);
  const saw = box(0.5, 0.12, 0.01, 0xbfc4c8, -0.55, 0.6, 0.75); saw.rotation.z = -0.3; g.add(saw);
  for (const [x, z] of [[-1.15, 1.2], [1.2, 1.2]]) { g.add(cyl(0.16, 0.2, 0.18, 0x6b4a2e, 8, x, 0.09, z)); g.add(cyl(0.15, 0.15, 0.01, 0xd9b07a, 8, x, 0.185, z)); }
  for (let i = 0; i < 6; i++) { const s = box(0.06, 0.06, 0.28, 0xd9b07a, 0.1 + (r() - 0.5) * 0.4, 0.03 + (i % 2) * 0.06, 1.0 + (r() - 0.5) * 0.3); s.rotation.y = r() * 3; g.add(s); }
  // Späne fliegen, wenn die Axt den Klotz trifft
  let lastHit = 0;
  g.userData.update = t => {
    const k = (t + man.userData.phase) * 0.75 % 1;
    if (k > 0.72 && k < 0.8 && t - lastHit > 0.5) { lastHit = t; const fx = effectsFor(g); if (fx) { g.updateMatrixWorld(true); const p = new THREE.Vector3(0.5, 0.45, 0.6).applyMatrix4(g.matrixWorld); for (let i = 0; i < 3; i++) fx.spawn('chunk', p, { v: [(Math.random() - 0.5) * 2, 1.5 + Math.random() * 1.5, (Math.random() - 0.5) * 2], g: 9, life: 0.6, s0: 0.04, s1: 0.03, spin: 8, color: 0xd9b07a, op: 1, pow: 0.3 }); } }
  };
  return finish(g, 'Holzfällerlager');
}

/* ---------- Rum-Brennerei ---------- */

export function createDistillery() {
  // Stil der Stufe 1: Bruchsteinsockel, Bretterwände, Reetdach, rote Fensterläden
  const g = new THREE.Group(), r = rng(61), S = STYLE[1];
  const w = 1.6, d = 1.5, h = 1.15, cx = -0.5, cz = -0.45, ps = 0.32;
  const house = new THREE.Group(); house.position.set(cx, 0, cz); g.add(house);
  walls4(house, w, d, 0, len => stoneWall(len, ps, r, { color: S.stone }));
  walls4(house, w, d, ps, (len, side) => plankWall(len, h - ps, r, side === 'front' ? S.wallAlt : S.wall));
  house.add(box(w - 0.1, h, d - 0.1, W.mid, 0, h / 2, 0));
  for (const x of [-1, 1]) for (const z of [-1, 1]) house.add(box(0.11, h - ps + 0.08, 0.11, S.beam, x * w / 2, ps + (h - ps) / 2 + 0.02, z * d / 2));
  const roof = thatchRoof(w, d, 0.9, r); roof.position.y = h; house.add(roof);
  house.add(door(-0.25, 0, d / 2 + 0.07, 0, { w: 0.45, h: 0.85, color: S.door }));
  house.add(window2(0.35, 0.68, d / 2 + 0.05, 0, { r, w: 0.34, h: 0.36, shutterColor: S.shutter }));
  house.add(window2(w / 2 + 0.05, 0.68, 0, Math.PI / 2, { r, w: 0.34, h: 0.36, shutterColor: S.shutter }));
  for (let i = 0; i < 9; i++) house.add(box(0.36, 0.18, 0.36, tint(S.stone, r, 0.2), -0.45, h + 0.4 + i * 0.18, -0.35));
  const sm = smoke(8, 1.8); sm.position.set(cx - 0.45, h + 2.13, cz - 0.35); g.add(sm);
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
  for (const x of [0.25, 0.95]) g.add(box(0.06, 0.06, 0.9, COMMON.beam, x, 0.08, -0.85));
  for (let i = 0; i < 2; i++) { const b = createBarrel(W.rum, 0.85); b.rotation.z = Math.PI / 2; b.position.set(0.97, 0.26, -1.15 + i * 0.42); g.add(b); }
  const top = createBarrel(W.rum, 0.85); top.rotation.z = Math.PI / 2; top.position.set(0.97, 0.58, -0.94); g.add(top);
  // Zuckerrohr-Bündel
  for (let i = 0; i < 9; i++) { const c = cyl(0.02, 0.02, 0.8, i % 3 ? 0xb8c25a : 0x8fa93a, 5, -1.05 + (i % 3) * 0.05, 0.4, 0.85 + Math.floor(i / 3) * 0.05); c.rotation.z = 0.15; g.add(c); }
  g.add(box(0.2, 0.04, 0.2, COMMON.rope, -1.0, 0.4, 0.9));
  // Flaschenkiste
  const cr = createCrate(0.32, r); cr.position.set(-0.3, 0, 0.95); g.add(cr);
  for (let i = 0; i < 4; i++) { g.add(cyl(0.035, 0.04, 0.14, 0x3d6b3a, 6, -0.38 + (i % 2) * 0.15, 0.39, 0.88 + Math.floor(i / 2) * 0.14)); }
  return finish(g, 'Rum-Brennerei');
}

/* ---------- Taverne ---------- */

export function createTavern() {
  // Stil der Stufe 2 wie das Bürgerhaus: Steinsockel, Fachwerk mit hellem Putz, Terrakotta, blaue Läden
  const g = new THREE.Group(), r = rng(11), S = STYLE[2];
  const w = 2.3, d = 1.75, h1 = 1.05, h2 = 0.9, zc = -0.2;
  const body = new THREE.Group(); body.position.z = zc; g.add(body);
  body.add(box(w + 0.25, 0.12, d + 0.25, W.stone2, 0, 0.06, 0));
  walls4(body, w, d, 0.12, len => stoneWall(len, h1, r, { color: S.stone }));
  body.add(box(w - 0.1, h1, d - 0.1, W.stone2, 0, 0.12 + h1 / 2, 0));
  body.add(quoins(w + 0.06, d + 0.06, h1 + 0.1, r));
  const up = new THREE.Group(); up.position.y = 0.12 + h1; up.rotation.z = 0.015; body.add(up);
  const UW = w + 0.25, UD = d + 0.25;
  up.add(box(UW + 0.06, 0.08, UD + 0.06, S.beam, 0, 0.04, 0));
  up.add(box(UW, h2, UD, S.wall, 0, 0.08 + h2 / 2, 0));
  const bm = (a, b) => up.add(beamBetween(a, b, 0.06, S.beam));
  for (const s of [1, -1]) {
    const z = s * (UD / 2 + 0.015);
    for (let i = 0; i <= 4; i++) { const x = -UW / 2 + i * UW / 4; bm(V(x, 0.08, z), V(x, 0.08 + h2, z)); }
    bm(V(-UW / 2, 0.08 + h2, z), V(UW / 2, 0.08 + h2, z));
    bm(V(-UW / 2, 0.08, z), V(-UW / 4, 0.08 + h2, z)); bm(V(UW / 2, 0.08, z), V(UW / 4, 0.08 + h2, z));
    const x = s * (UW / 2 + 0.015);
    for (let i = 0; i <= 3; i++) { const zz = -UD / 2 + i * UD / 3; bm(V(x, 0.08, zz), V(x, 0.08 + h2, zz)); }
    bm(V(x, 0.08 + h2, -UD / 2), V(x, 0.08 + h2, UD / 2));
  }
  const roof = tiledRoof(UD, UW, 0.95, r, { color: S.roof, gable: S.gable, tiles: 10 }); roof.rotation.y = Math.PI / 2; roof.position.y = 0.08 + h2; up.add(roof);
  for (const x of [-0.6, 0, 0.6]) up.add(window2(x, 0.52, UD / 2 + 0.04, 0, { w: 0.3, h: 0.36, r, shutterColor: S.shutter }));
  up.add(window2(UW / 2 + 0.04, 0.52, 0, Math.PI / 2, { w: 0.3, h: 0.36, r, shutterColor: S.shutter }));
  // Gaube
  const dorm = new THREE.Group(); dorm.position.set(0.35, 0.08 + h2 + 0.22, UD / 4 + 0.05); up.add(dorm);
  dorm.add(box(0.5, 0.45, 0.5, S.wall, 0, 0.2, 0));
  for (const sx of [-1, 1]) dorm.add(box(0.05, 0.45, 0.05, S.beam, sx * 0.25, 0.2, 0.25));
  const dr = tiledRoof(0.5, 0.5, 0.3, r, { color: S.roof, over: 0.08, rowH: 0.12, tiles: 4, gable: S.gable }); dr.rotation.y = Math.PI / 2; dr.position.y = 0.42; dorm.add(dr);
  dorm.add(window2(0, 0.22, 0.26, 0, { w: 0.22, h: 0.26, r, shutters: false }));
  // Erdgeschoss vorne
  body.add(door(0, 0.12, d / 2 + 0.07, 0, { w: 0.55, h: 0.75, arch: true, color: S.door }));
  for (let i = 0; i < 9; i++) { const a = Math.PI * i / 8; body.add(box(0.09, 0.12, 0.08, tint(W.stone3, r), Math.cos(a) * 0.34, 0.87 + Math.sin(a) * 0.34, d / 2 + 0.08)); }
  for (const x of [-0.75, 0.75]) body.add(window2(x, 0.62, d / 2 + 0.07, 0, { w: 0.4, h: 0.4, r, shutterColor: S.shutter }));
  body.add(window2(-w / 2 - 0.07, 0.62, 0, -Math.PI / 2, { w: 0.4, h: 0.4, r, shutterColor: S.shutter }));
  body.add(lantern(0.4, 0.95, d / 2 + 0.16, 0.65));
  // Schornstein mit Rauch
  for (let i = 0; i < 14; i++) body.add(box(0.34, 0.17, 0.34, tint(S.stone, r, 0.2), -0.75, 0.2 + i * 0.17, -0.55));
  body.add(box(0.42, 0.07, 0.42, W.stone2, -0.75, 2.6, -0.55));
  const sm = smoke(9, 2.0); sm.position.set(-0.75, 2.7, zc - 0.55); g.add(sm);
  // Wirtshausschild
  const sign = hangingSign('Zum Rumfass', 'mug', 0.6); sign.position.set(w / 2 - 0.05, 1.45, d / 2 + zc + 0.05); g.add(sign);
  // Außenbereich: Fässer, Tisch, Bank, Gast
  [[-0.95, 1.0], [-0.72, 1.15]].forEach(([x, z]) => { const b = createBarrel(COMMON.wood); b.position.set(x, 0, z); g.add(b); });
  const b3 = createBarrel(COMMON.wood); b3.position.set(-0.84, 0.47, 1.07); g.add(b3);
  g.add(box(0.7, 0.05, 0.35, COMMON.wood, 0.65, 0.42, 1.12));
  for (const x of [0.38, 0.92]) g.add(box(0.05, 0.4, 0.3, COMMON.beam, x, 0.2, 1.12));
  g.add(box(0.7, 0.04, 0.16, COMMON.wood, 0.65, 0.24, 1.42));
  for (const x of [0.55, 0.78]) { g.add(cyl(0.04, 0.035, 0.09, W.pale, 7, x, 0.49, 1.1)); g.add(cyl(0.032, 0.032, 0.01, 0xfff6e0, 7, x, 0.54, 1.1)); }
  const guest = createPirate(5, { work: 'drink' }); guest.position.set(1.15, 0, 1.25); guest.rotation.y = -2.4; g.add(guest);
  return finish(g, 'Taverne');
}

/* ---------- Wachturm ---------- */

export function createWatchtower() {
  // Stufe 1 (Piratenlager): Reetdach und rohe Bretter wie die Piratenhütte, rote Akzente
  const g = new THREE.Group(), r = rng(71), S = Style.STYLE[1], C = Style.COMMON;
  const H = 3.1, B = 0.75, T = 0.5;
  const corners = [[-1, -1], [1, -1], [1, 1], [-1, 1]];
  for (const [x, z] of corners) {
    g.add(box(0.3, 0.2, 0.3, tint(S.stone, r), x * B, 0.1, z * B));
    g.add(beamBetween(V(x * B, 0.15, z * B), V(x * T, H, z * T), 0.12, S.beam));
  }
  for (let i = 0; i < 4; i++) {
    const [x0, z0] = corners[i], [x1, z1] = corners[(i + 1) % 4];
    for (const [ya, yb] of [[0.3, 1.5], [1.5, 2.7]]) {
      const ka = (ya / H), kb = (yb / H), sa = B + (T - B) * ka, sb = B + (T - B) * kb;
      g.add(beamBetween(V(x0 * sa, ya, z0 * sa), V(x1 * sb, yb, z1 * sb), 0.05, C.wood));
      g.add(beamBetween(V(x1 * sa, ya, z1 * sa), V(x0 * sb, yb, z0 * sb), 0.05, C.wood));
      g.add(beamBetween(V(x0 * sb, yb, z0 * sb), V(x1 * sb, yb, z1 * sb), 0.06, S.beam));
    }
  }
  // Plattform mit Bretterbrüstung (gleiche Bretter wie die Hüttenwände)
  const P = 0.85;
  for (let i = 0; i < 10; i++) g.add(box(0.17, 0.05, P * 2, tint(S.wall, r, 0.2), -P + 0.085 + i * 0.17, H, 0));
  g.add(box(P * 2 + 0.1, 0.07, P * 2 + 0.1, S.beam, 0, H - 0.05, 0));
  for (let k = 0; k < 4; k++) {
    const side = plankWall(P * 2, 0.42, r, k === 0 ? S.wallAlt : S.wall, 0.14);
    const a = k * Math.PI / 2; side.position.set(Math.sin(a) * P, H + 0.02, Math.cos(a) * P); side.rotation.y = a; g.add(side);
  }
  for (const s of [-1, 1]) { g.add(box(P * 2 + 0.08, 0.06, 0.08, S.beam, 0, H + 0.47, s * P)); g.add(box(0.08, 0.06, P * 2 + 0.08, S.beam, s * P, H + 0.47, 0)); }
  for (const [x, z] of corners) g.add(box(0.09, 1.05, 0.09, S.beam, x * P, H + 0.52, z * P));
  // Reetdach (Farben der Stufe 1)
  const roof = mesh(new THREE.ConeGeometry(1.35, 0.85, 4), S.roof); roof.rotation.y = Math.PI / 4; roof.position.y = H + 1.45; g.add(roof);
  const roof2 = mesh(new THREE.ConeGeometry(1.2, 0.7, 4), S.roof2); roof2.rotation.y = Math.PI / 4; roof2.position.y = H + 1.55; g.add(roof2);
  const roof3 = mesh(new THREE.ConeGeometry(0.62, 0.42, 4), S.roof); roof3.rotation.y = Math.PI / 4; roof3.position.y = H + 1.78; g.add(roof3);
  for (let i = 0; i < 24; i++) { const a = i / 24 * Math.PI * 2; const c = mesh(new THREE.ConeGeometry(0.05, 0.2, 4), tint(S.roof, r, 0.2)); c.rotation.z = Math.PI; const rr = 1.28 / Math.max(Math.abs(Math.cos(a)), Math.abs(Math.sin(a))) * 0.72; c.position.set(Math.cos(a) * rr, H + 0.98, Math.sin(a) * rr); g.add(c); }
  // rote Wimpelschnur unter der Traufe, wie die roten Läden der Hütte
  for (let i = 0; i < 4; i++) {
    const a = i * Math.PI / 2, o = P + 0.06;
    const line = box(P * 2, 0.015, 0.015, C.rope, Math.sin(a) * o, H + 0.96, Math.cos(a) * o); line.rotation.y = a; g.add(line);
    for (let k = 0; k < 5; k++) { const u = -P + 0.2 + k * 0.35; const f = mesh(new THREE.ConeGeometry(0.07, 0.18, 3), k % 2 ? C.canvas : S.shutter); f.rotation.x = Math.PI; f.position.set(Math.sin(a) * o + Math.cos(a) * u, H + 0.87, Math.cos(a) * o - Math.sin(a) * u); g.add(f); }
  }
  const fp = flagPole(0.9, 0.55); fp.position.y = H + 1.85; g.add(fp);
  // Leiter
  for (const x of [-0.18, 0.18]) g.add(beamBetween(V(x, 0, B + 0.25), V(x, H + 0.05, P - 0.05), 0.05, S.beam));
  for (let k = 0.05; k < 1; k += 0.08) { const y = k * H, z = B + 0.25 + (P - 0.05 - B - 0.25) * k; g.add(box(0.38, 0.03, 0.03, C.woodLight, 0, y, z)); }
  // Glocke & Ausguck
  const bell = new THREE.Group(); bell.position.set(-0.45, H + 0.95, -0.45); g.add(bell);
  bell.add(box(0.02, 0.1, 0.02, C.iron, 0, -0.05, 0));
  const bb = mesh(new THREE.CylinderGeometry(0.05, 0.11, 0.16, 8, 1, true), mat(C.gold, { metalness: 0.6, roughness: 0.35, side: THREE.DoubleSide })); bb.position.y = -0.17; bell.add(bb);
  const look = createPirate(2); look.position.set(0.25, H + 0.03, 0.3); look.rotation.y = -0.6; g.add(look);
  const glass = cyl(0.025, 0.035, 0.3, C.gold, 6, 0.25, H + 0.75, 0.52); glass.rotation.x = 1.3; g.add(glass);
  g.add(lantern(0.6, H + 0.9, 0.6, 0.6));
  g.userData.update = t => { bell.rotation.z = Math.sin(t * 2.2) * 0.15; };
  return finish(g, 'Wachturm');
}

/* ---------- Kanonen-Fort ---------- */

export function createFort() {
  // Festung, belegt im Spiel 3 × 3 Bauplätze (≈ 8,4 × 8,4): Mauern mit Wehrgang, vier Rundtürme, Torhaus, Bergfried
  // Stufe 3 (Hafenstadt): heller Kalkstein, kupfergrüne Dächer, Goldbeschläge wie das Kapitänshaus
  const g = new THREE.Group(), r = rng(81), St = Style.STYLE[3], C = Style.COMMON;
  const S = 6.8, h = 1.7, T = 0.4, GW = 1.3;
  g.add(box(S + 0.8, 0.12, S + 0.8, C.stoneBase, 0, 0.06, 0));
  g.add(box(S - 0.4, 0.05, S - 0.4, 0xa58d63, 0, 0.13, 0));
  // Pflasterweg vom Tor zum Bergfried
  for (let i = 0; i < 16; i++) g.add(box(0.5 + r() * 0.2, 0.05, 0.24, tint(St.quoin, r, 0.2), (r() - 0.5) * 0.3, 0.15, S / 2 - 0.2 - i * 0.2));
  const wall = (len, x, z, ry) => {
    const w = stoneWall(len, h, r, { d: T, color: St.stone }); w.position.set(x, 0.12, z); w.rotation.y = ry; g.add(w);
    const wg = new THREE.Group(); wg.position.copy(w.position); wg.rotation.y = ry; g.add(wg);
    // Innenseite verputzt statt nacktem Kern, Mauerkrone und Gesims aus Werkstein
    wg.add(box(len, h, 0.02, St.quoin, 0, h / 2, -T / 2 - 0.01));
    wg.add(box(len + 0.04, 0.06, T + 0.1, St.quoin, 0, h + 0.03, 0.02));
    wg.add(box(len, 0.08, 0.06, St.quoin, 0, 0.16, T / 2 + 0.04));
    // Zinnen außen, Wehrgang innen
    const n = Math.floor(len / 0.42);
    for (let i = 0; i < n; i++) wg.add(box(0.26, 0.28, 0.16, tint(St.stone, r, 0.12), -len / 2 + 0.21 + i * len / n, h + 0.2, T / 2 - 0.06));
    wg.add(box(len, 0.1, 0.55, C.wood, 0, h + 0.07, -T / 2 - 0.27));
  };
  wall(S, 0, -S / 2, Math.PI);
  wall(S, -S / 2, 0, -Math.PI / 2);
  wall(S, S / 2, 0, Math.PI / 2);
  const seg = (S - GW) / 2 - 0.5;
  wall(seg, -(GW / 2 + 0.5 + seg / 2), S / 2, 0);
  wall(seg, GW / 2 + 0.5 + seg / 2, S / 2, 0);
  // Torhaus: zwei Pfeiler, Bogen, Fallgitter, Brücke darüber
  for (const s of [-1, 1]) {
    for (let i = 0; i < 12; i++) g.add(box(0.95, 0.2, 0.95, tint(i % 2 ? St.stone : St.quoin, r, 0.08), s * (GW / 2 + 0.47), 0.22 + i * 0.2, S / 2));
    g.add(box(1.05, 0.12, 1.05, St.quoin, s * (GW / 2 + 0.47), 2.62, S / 2));
    g.add(box(1.07, 0.03, 1.07, St.trim, s * (GW / 2 + 0.47), 2.55, S / 2));
    for (const [dx, dz] of [[-0.35, -0.35], [0.35, -0.35], [-0.35, 0.35], [0.35, 0.35]]) g.add(box(0.22, 0.26, 0.22, St.quoin, s * (GW / 2 + 0.47) + dx, 2.81, S / 2 + dz));
  }
  g.add(box(GW, 0.45, 0.95, St.stone, 0, 1.95, S / 2));
  g.add(box(GW + 0.02, 0.05, 0.97, St.quoin, 0, 2.2, S / 2));
  // Goldenes Wappenschild über dem Tor
  g.add(box(0.34, 0.3, 0.04, St.trim, 0, 1.97, S / 2 + 0.49)); g.add(box(0.22, 0.18, 0.02, St.roof, 0, 1.98, S / 2 + 0.52));
  const arch = mesh(new THREE.CylinderGeometry(GW / 2, GW / 2, 0.97, 12, 1, false, -Math.PI / 2, Math.PI), 0x1a120c); arch.rotation.x = Math.PI / 2; arch.position.set(0, 1.22, S / 2 + 0.01); g.add(arch);
  g.add(box(GW, 1.1, 0.97, 0x1a120c, 0, 0.67, S / 2 + 0.01));
  for (let i = -3; i <= 3; i++) g.add(box(0.035, 0.75, 0.035, C.iron, i * 0.17, 1.45, S / 2 + 0.5));
  g.add(box(GW, 0.035, 0.035, C.iron, 0, 1.2, S / 2 + 0.5));
  for (const s of [-1, 1]) { const dd = box(GW / 2 - 0.04, 1.05, 0.07, St.door, 0, 0.66, 0); const pv = new THREE.Group(); pv.position.set(s * GW / 2, 0, S / 2 - 0.5); dd.position.x = -s * (GW / 4); pv.add(dd); pv.rotation.y = -s * 1.3; g.add(pv); }
  const fpG = flagPole(1.1, 0.6); fpG.position.set(0, 2.17, S / 2); g.add(fpG);
  // Ecktürme mit kupfergrünen Hauben und Goldknauf
  for (const [x, z] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) {
    const tw = new THREE.Group(); tw.position.set(x * S / 2, 0, z * S / 2); g.add(tw);
    tw.add(cyl(0.85, 0.98, 2.6, St.stone, 14, 0, 1.3, 0));
    for (let y = 0.35; y < 2.5; y += 0.3) { const ring = mesh(new THREE.TorusGeometry(0.95 - y * 0.05, 0.02, 3, 20), St.quoin); ring.rotation.x = Math.PI / 2; ring.position.y = y; tw.add(ring); }
    tw.add(cyl(1.0, 0.92, 0.16, St.quoin, 14, 0, 2.66, 0));
    for (let i = 0; i < 10; i++) { const a = i / 10 * Math.PI * 2; tw.add(box(0.24, 0.26, 0.2, St.quoin, Math.cos(a) * 0.9, 2.87, Math.sin(a) * 0.9)); tw.children.at(-1).rotation.y = -a; }
    const cap = mesh(new THREE.ConeGeometry(0.95, 1.3, 14), St.roof); cap.position.y = 3.62; tw.add(cap);
    tw.add(cyl(0.96, 0.96, 0.04, St.trim, 14, 0, 2.98, 0));
    tw.add(mesh(new THREE.SphereGeometry(0.07, 8, 6), St.trim)); tw.children.at(-1).position.y = 4.3;
    tw.add(box(0.12, 0.34, 0.05, 0x1a120c, x * 0.62, 1.7, z * 0.66)); tw.children.at(-1).rotation.y = Math.atan2(x, z);
  }
  // Bergfried: Kalkstein mit Eckquadern, Gesims, kupfergrünes Dach, goldene Traufleiste
  const keep = new THREE.Group(); keep.position.set(0, 0.13, -1.5); g.add(keep);
  const KW = 2.6, KD = 2.0, KH = 2.5;
  walls4(keep, KW, KD, 0, len => stoneWall(len, KH, r, { color: St.wall }));
  keep.add(box(KW - 0.1, KH, KD - 0.1, St.stone, 0, KH / 2, 0));
  keep.add(quoins(KW + 0.06, KD + 0.06, KH, r, St.quoin));
  keep.add(box(KW + 0.14, 0.08, KD + 0.14, St.quoin, 0, KH * 0.5, 0));
  keep.add(box(KW + 0.12, 0.04, KD + 0.12, St.trim, 0, KH - 0.03, 0));
  const kr = tiledRoof(KD + 0.05, KW + 0.05, 1.1, r, { color: St.roof, tiles: 10, gable: St.gable }); kr.rotation.y = Math.PI / 2; kr.position.y = KH; keep.add(kr);
  keep.add(door(0, 0, KD / 2 + 0.07, 0, { w: 0.55, h: 0.9, arch: true, color: St.door }));
  for (const x of [-0.8, 0.8]) keep.add(window2(x, 0.7, KD / 2 + 0.07, 0, { w: 0.26, h: 0.38, r, shutterColor: St.shutter }));
  for (const x of [-0.8, 0, 0.8]) keep.add(window2(x, 1.8, KD / 2 + 0.07, 0, { w: 0.26, h: 0.36, r, shutterColor: St.shutter }));
  for (const s of [-1, 1]) keep.add(window2(s * (KW / 2 + 0.07), 1.8, 0, s * Math.PI / 2, { w: 0.26, h: 0.36, r, shutterColor: St.shutter }));
  const fp = flagPole(1.6, 0.9); fp.position.set(0, KH + 1.05, 0); keep.add(fp);
  // Kaserne an der linken Mauer, im selben Kalkstein mit Kupferdach
  const bar = new THREE.Group(); bar.position.set(-S / 2 + 1.05, 0.13, 0.9); g.add(bar);
  walls4(bar, 1.3, 2.2, 0, len => stoneWall(len, 0.95, r, { color: St.wall }));
  bar.add(box(1.25, 0.95, 2.15, St.stone, 0, 0.47, 0));
  bar.add(quoins(1.36, 2.26, 0.95, r, St.quoin));
  bar.add(door(0.73, 0, 0, Math.PI / 2, { w: 0.45, h: 0.8, color: St.door }));
  bar.add(window2(0.73, 0.55, 0.65, Math.PI / 2, { w: 0.28, h: 0.28, r, shutterColor: St.shutter })); bar.add(window2(0.73, 0.55, -0.65, Math.PI / 2, { w: 0.28, h: 0.28, r, shutterColor: St.shutter }));
  const brf = tiledRoof(1.3, 2.2, 0.55, r, { color: St.roof, tiles: 8, gable: St.gable }); brf.position.y = 0.95; bar.add(brf);
  // Kanonen auf dem Wehrgang, Kugeln, Pulverfässer, Wachen
  const yW = h + 0.12;
  for (const x of [-2.3, 2.3]) { const c = createCannon(); c.position.set(x, yW, S / 2 - 0.5); c.rotation.y = -Math.PI / 2; g.add(c); }
  for (const z of [-1.6, 1.6]) { const c = createCannon(); c.position.set(S / 2 - 0.5, yW, z); g.add(c); const c2 = createCannon(); c2.position.set(-S / 2 + 0.5, yW, z - 1.4); c2.rotation.y = Math.PI; g.add(c2); }
  for (const x of [-1.2, 1.2]) { const c = createCannon(); c.position.set(x, yW, -S / 2 + 0.5); c.rotation.y = Math.PI / 2; g.add(c); }
  for (let i = 0; i < 10; i++) { const lay = i < 6 ? 0 : 1, k = lay ? i - 6 : i; const b = mesh(new THREE.SphereGeometry(0.1, 6, 4), C.iron); b.position.set(1.6 + (k % 3) * 0.2 + lay * 0.1, 0.25 + lay * 0.16, 1.4 + Math.floor(k / 3) * 0.2 + lay * 0.1); g.add(b); }
  for (const [x, z, y] of [[2.6, 2.3, 0.13], [2.95, 2.2, 0.13], [2.78, 2.55, 0.13], [2.78, 2.35, 0.6]]) { const b = createBarrel(0x4a3424); b.position.set(x, y, z); g.add(b); }
  [[0.7, 2.2, 0.3], [-0.6, 1.6, -2.8], [1.8, -0.6, 1.2]].forEach(([x, z, ry], i) => { const p = createPirate(6 + i, { lite: i > 0 }); p.position.set(x, 0.13, z); p.rotation.y = ry; g.add(p); });
  const lookout = createPirate(9); lookout.position.set(S / 2 - 0.55, yW, -0.3); lookout.rotation.y = 0; g.add(lookout);
  g.add(lantern(-GW / 2 - 0.47, 1.6, S / 2 + 0.52, 0.7)); g.add(lantern(GW / 2 + 0.47, 1.6, S / 2 + 0.52, 0.7));
  return finish(g, 'Kanonen-Fort');
}

/* ---------- Fischerhütte ---------- */

export function createFisherHut() {
  const g = new THREE.Group(), r = rng(21), S = STYLE[1];
  const DW = 2.3, DD = 1.7, DY = 0.5;
  for (const x of [-1.05, 0, 1.05]) for (const z of [-0.75, 0.75]) { const p = cyl(0.06, 0.08, DY + 0.1, tint(S.beam, r), 6, x, DY / 2, z); p.rotation.z = (r() - 0.5) * 0.08; g.add(p); }
  for (let i = 0; i < 14; i++) g.add(box(0.15, 0.05, DD + (r() - 0.5) * 0.12, tint(COMMON.woodLight, r, 0.2), -DW / 2 + 0.08 + i * 0.165, DY, (r() - 0.5) * 0.04));
  const HW = 1.6, HD = 1.2, H = 1.0, base = DY + 0.03;
  const house = new THREE.Group(); house.position.set(-0.25, 0, -0.15); g.add(house);
  walls4(house, HW, HD, base, (len, side) => plankWall(len, H, r, side === 'front' ? S.wallAlt : S.wall));
  house.add(box(HW - 0.08, H, HD - 0.08, W.mid, 0, base + H / 2, 0));
  for (const x of [-1, 1]) for (const z of [-1, 1]) house.add(box(0.1, H + 0.05, 0.1, S.beam, x * HW / 2, base + H / 2, z * HD / 2));
  house.add(door(-0.35, base, HD / 2 + 0.04, 0, { w: 0.42, h: 0.82, color: S.door }));
  house.add(window2(0.35, base + 0.55, HD / 2 + 0.04, 0, { w: 0.32, h: 0.32, r, shutterColor: S.shutter }));
  house.add(window2(HW / 2 + 0.04, base + 0.55, -0.1, Math.PI / 2, { w: 0.28, h: 0.3, r, shutterColor: S.shutter }));
  const roof = thatchRoof(HW, HD, 0.85, r); roof.position.y = base + H; house.add(roof);
  for (let i = 0; i < 6; i++) { const s = box(0.24, 0.13, 0.24, tint(S.stone, r, 0.25), HW / 2 - 0.3 + (r() - 0.5) * 0.03, base + H + 0.5 + i * 0.13, -0.3); s.rotation.y = r() * 0.3; house.add(s); }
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
  // ≈ 16 m hoher Leuchtturm auf Felsen mit Wärterhaus. Stil der Stufe 3: Kalkstein, Kupfergrün, Gold
  const g = new THREE.Group(), r = rng(91), S = STYLE[3];
  for (let i = 0; i < 12; i++) { const a = i / 12 * Math.PI * 2; const s = mesh(new THREE.DodecahedronGeometry(0.35 + r() * 0.25, 0), tint(0x8b8478, r, 0.2)); s.position.set(Math.cos(a) * 1.25, 0.12, Math.sin(a) * 1.25); g.add(s); }
  g.add(cyl(1.1, 1.22, 0.4, S.quoin, 14, 0, 0.2, 0));
  const H = 7.0, R0 = 0.95, R1 = 0.58, N = 8;
  const rad = y => R0 + (R1 - R0) * Math.min(1, Math.max(0, (y - 0.4) / H));
  for (let i = 0; i < N; i++) {
    const y0 = 0.4 + i * H / N;
    g.add(cyl(rad(y0 + H / N), rad(y0), H / N, i % 2 ? S.roof : S.wall, 16, 0, y0 + H / N / 2, 0));
  }
  for (const y of [2.0, 3.6, 5.2, 6.6]) g.add(window2(0, y, rad(y) + 0.02, 0, { w: 0.2, h: 0.3, shutters: false, lit: y > 5 }));
  g.add(window2(0, 4.4, -rad(4.4) - 0.02, Math.PI, { w: 0.2, h: 0.3, shutters: false, lit: false }));
  g.add(door(0, 0.4, rad(0.4) + 0.03, 0, { w: 0.45, h: 0.92, arch: true, color: S.door }));
  const top = 0.4 + H;
  g.add(cyl(0.85, 0.6, 0.16, S.quoin, 16, 0, top + 0.08, 0));
  g.add(cyl(0.86, 0.86, 0.04, S.trim, 16, 0, top + 0.17, 0));
  for (let i = 0; i < 20; i++) { const a = i / 20 * Math.PI * 2; g.add(box(0.035, 0.38, 0.035, W.iron, Math.cos(a) * 0.8, top + 0.35, Math.sin(a) * 0.8)); }
  const ring = mesh(new THREE.TorusGeometry(0.8, 0.025, 4, 28), W.iron); ring.rotation.x = Math.PI / 2; ring.position.y = top + 0.53; g.add(ring);
  const lampRoom = mesh(new THREE.CylinderGeometry(0.45, 0.45, 0.7, 8, 1, true), new THREE.MeshStandardMaterial({ color: 0xbfe8ff, transparent: true, opacity: 0.35, side: THREE.DoubleSide })); lampRoom.position.y = top + 0.51; g.add(lampRoom);
  for (let i = 0; i < 8; i++) { const a = i / 8 * Math.PI * 2; g.add(box(0.04, 0.7, 0.04, W.iron, Math.cos(a) * 0.45, top + 0.51, Math.sin(a) * 0.45)); }
  const lamp = mesh(new THREE.SphereGeometry(0.22, 10, 8), glow(0xfff2a8, 2.5)); lamp.position.y = top + 0.51; g.add(lamp);
  const cap = mesh(new THREE.ConeGeometry(0.56, 0.6, 16), S.roof); cap.position.y = top + 1.16; g.add(cap);
  g.add(mesh(new THREE.SphereGeometry(0.08, 6, 4), S.trim)); g.children.at(-1).position.y = top + 1.5;
  const beam = new THREE.Group(); beam.position.y = top + 0.51; beam.userData.noBounds = true; g.add(beam);
  const coneGeo = new THREE.ConeGeometry(1.2, 9, 16, 1, true); coneGeo.translate(0, -4.5, 0); coneGeo.rotateZ(Math.PI / 2);
  const cone = new THREE.Mesh(coneGeo, new THREE.MeshBasicMaterial({ color: 0xfff2b0, transparent: true, opacity: 0.18, depthWrite: false, side: THREE.DoubleSide, blending: THREE.AdditiveBlending }));
  beam.add(cone);
  // Wärterhaus
  const hut = new THREE.Group(); hut.position.set(-1.55, 0, 0.9); hut.rotation.y = 0.5; g.add(hut);
  walls4(hut, 1.3, 1.1, 0, len => stoneWall(len, 0.95, r, { color: S.wall }));
  hut.add(box(1.2, 0.95, 1.0, S.stone, 0, 0.47, 0));
  hut.add(quoins(1.36, 1.16, 0.95, r, S.quoin));
  hut.add(door(0.2, 0, 0.62, 0, { w: 0.42, h: 0.82, color: S.door }));
  hut.add(window2(-0.32, 0.55, 0.62, 0, { w: 0.26, h: 0.32, r, shutterColor: S.shutter }));
  const hr = tiledRoof(1.3, 1.1, 0.55, r, { color: S.roof, rowH: 0.13, tiles: 6, over: 0.12, gable: S.gable }); hr.position.y = 0.95; hut.add(hr);
  const gulls = seagulls(3, 3.2, top + 1.6, 91); g.add(gulls);
  g.userData.update = t => { beam.rotation.y = t * 0.8; lamp.material.emissiveIntensity = 2.2 + Math.sin(t * 3) * 0.3; gulls.userData.update(t); };
  return finish(g, 'Leuchtturm');
}

/* ---------- Hafensteg ---------- */

export function createDock() {
  // Gemeinsames Hafenholz aller Stufen (COMMON): Bohlen, dunkle Pfähle, Tauwerk, Eisenpoller
  const g = new THREE.Group(), r = rng(101), C = COMMON;
  const L = 5.2, Wd = 1.1, Y = 0.55;
  for (let i = 0; i < Math.round(L / 0.2); i++) g.add(box(Wd + (r() - 0.5) * 0.1, 0.06, 0.18, tint(C.woodLight, r, 0.22), (r() - 0.5) * 0.04, Y, i * 0.2));
  for (const s of [-1, 1]) g.add(box(0.06, 0.08, L, C.beam, s * Wd / 2, Y - 0.06, L / 2 - 0.1));
  for (let i = 0; i <= 5; i++) for (const s of [-1, 1]) { const p = cyl(0.07, 0.08, 2.2, C.beam, 6, s * (Wd / 2 + 0.05), Y - 0.9, i * L / 5); g.add(p); g.add(cyl(0.075, 0.075, 0.05, C.rope, 6, s * (Wd / 2 + 0.05), Y + 0.15, i * L / 5)); }
  // Querkopf
  for (let i = 0; i < 14; i++) g.add(box(0.2, 0.06, 1.2, tint(C.woodLight, r, 0.22), -1.3 + i * 0.2, Y, L + 0.5));
  for (const x of [-1.3, 0, 1.3]) for (const z of [L, L + 1.0]) g.add(cyl(0.07, 0.08, 2.2, C.beam, 6, x, Y - 0.9, z));
  for (const x of [-1.1, 1.1]) { g.add(cyl(0.07, 0.09, 0.3, C.iron, 8, x, Y + 0.15, L + 0.95)); g.add(cyl(0.1, 0.1, 0.04, C.iron, 8, x, Y + 0.3, L + 0.95)); }
  const coil = mesh(new THREE.TorusGeometry(0.14, 0.04, 4, 12), C.rope); coil.rotation.x = Math.PI / 2; coil.position.set(-0.8, Y + 0.05, L + 0.8); g.add(coil);
  // Seil zwischen Pfosten
  for (const s of [-1, 1]) for (let i = 0; i < 5; i++) {
    const a = V(s * (Wd / 2 + 0.05), Y + 0.15, i * L / 5), b = V(s * (Wd / 2 + 0.05), Y + 0.15, (i + 1) * L / 5);
    g.add(rope([a, a.clone().lerp(b, 0.5).add(V(0, -0.12, 0)), b], 0.015));
  }
  const b1 = createBarrel(C.wood); b1.position.set(-1.05, Y + 0.03, L + 0.4); g.add(b1);
  const b2 = createBarrel(W.rum, 0.9); b2.position.set(-0.7, Y + 0.03, L + 0.25); g.add(b2);
  const c = createCrate(0.36, r); c.position.set(1.0, Y + 0.03, L + 0.3); g.add(c);
  const c2 = createCrate(0.28, r); c2.position.set(1.0, Y + 0.39, L + 0.3); c2.rotation.y = 0.3; g.add(c2);
  g.add(cyl(0.03, 0.04, 1.2, C.beam, 5, 0.45, Y + 0.6, L + 0.95)); g.add(lantern(0.45, Y + 1.25, L + 0.95, 0.6));
  for (let i = 0; i < 3; i++) g.add(box(0.075, 0.07, 0.075, i % 2 ? C.pirateBlack : C.pirateRed, 0.45, Y + 0.3 + i * 0.08, L + 0.95));
  return finish(g, 'Hafensteg');
}

/* ---------- Werft (2 × 2 Bauplätze): Helling mit Schiff im Bau, Kran, Werkstatt ---------- */

export function createShipyard() {
  const g = new THREE.Group(), r = rng(121), S = STYLE[2];
  // Boden: festgestampfter Sand mit Bohlen
  g.add(box(5.4, 0.08, 5.4, 0xc9ae74, 0, 0.04, 0));
  // Helling: geneigte Bohlenbahn zur Vorderseite (+z)
  const slip = new THREE.Group(); slip.position.set(0.4, 0.08, 0.3); slip.rotation.x = 0.05; g.add(slip);
  for (let i = 0; i < 22; i++) slip.add(box(2.0, 0.06, 0.2, tint(COMMON.woodLight, r, 0.2), 0, 0.03, -2.3 + i * 0.22));
  for (const x of [-0.5, 0.5]) slip.add(box(0.12, 0.12, 4.9, COMMON.beam, x, 0.1, 0));
  // Schiffsrumpf im Bau: Kiel, Steven, Spanten, erste Planken
  const hull = new THREE.Group(); hull.position.set(0, 0.55, 0); hull.rotation.y = Math.PI / 2; slip.add(hull);
  const L = 4.2, hw = x => 0.85 * Math.sqrt(Math.max(0.02, 1 - Math.pow(Math.abs(x) / (L / 2), 2.2)));
  hull.add(box(L, 0.14, 0.14, W.dark, 0, -0.35, 0));
  for (let i = 0; i < 4; i++) { const st = box(0.12, 0.25, 0.12, W.dark, L / 2 - 0.05 + i * 0.03, -0.25 + i * 0.25, 0); hull.add(st); }
  hull.add(box(0.12, 1.1, 0.12, W.dark, -L / 2, 0.15, 0));
  for (let x = -L / 2 + 0.35; x < L / 2 - 0.2; x += 0.38) {
    const w = hw(x);
    const curve = new THREE.CatmullRomCurve3([-1, -0.7, -0.3, 0, 0.3, 0.7, 1].map(s => new THREE.Vector3(x, -0.35 + Math.pow(Math.abs(s), 1.6) * 1.1, s * w)));
    hull.add(mesh(new THREE.TubeGeometry(curve, 12, 0.045, 4), 0xa0703f));
  }
  for (const s of [-1, 1]) for (const lv of [0.15, 0.35]) {
    const curve = new THREE.CatmullRomCurve3([-1.7, -1, 0, 1, 1.7].map(x => new THREE.Vector3(x, -0.35 + Math.pow(lv, 1.6) * 1.1 + 0.05, s * hw(x) * lv * 1.05 + s * 0.03)));
    hull.add(mesh(new THREE.TubeGeometry(curve, 16, 0.05, 4), 0x8a5a33));
  }
  // Stützen und Gerüst
  for (const x of [-1.4, 0, 1.4]) for (const s of [-1, 1]) { const p = box(0.07, 0.9, 0.07, W.dark, x, 0.05, s * 0.95); p.rotation.x = -s * 0.35; hull.add(p); }
  for (const s of [-1, 1]) {
    for (const x of [-1.8, -0.6, 0.6, 1.8]) hull.add(box(0.08, 1.5, 0.08, W.mid, x, 0.4, s * 1.25));
    hull.add(box(4.0, 0.06, 0.3, W.pale, 0, 0.75, s * 1.25));
  }
  // Kran mit Last
  const crane = new THREE.Group(); crane.position.set(-1.9, 0.08, -1.6); g.add(crane);
  crane.add(box(0.18, 3.6, 0.18, W.dark, 0, 1.8, 0));
  for (const [dx, dz] of [[0.5, 0], [-0.5, 0], [0, 0.5], [0, -0.5]]) { const s = box(0.07, 1.2, 0.07, W.dark, dx * 0.6, 0.5, dz * 0.6); s.rotation.set(dz * 0.9, 0, -dx * 0.9); crane.add(s); }
  const jib = new THREE.Group(); jib.position.y = 3.4; crane.add(jib);
  const arm = box(2.6, 0.12, 0.12, W.mid, 1.1, 0, 0); arm.rotation.z = 0.3; jib.add(arm);
  jib.add(rope([V(2.3, 0.65, 0), V(2.3, -1.9, 0)], 0.015));
  const load = createCrate(0.36, r); load.position.set(2.3, -2.2, 0); jib.add(load);
  jib.add(rope([V(0, 0.2, 0), V(2.2, 0.62, 0)], 0.012));
  // Werkstatt mit Pultdach im Stil der Stufe 2: Fachwerk-Rückwand, Terrakotta-Ziegel
  const shed = new THREE.Group(); shed.position.set(-1.7, 0.08, 1.3); g.add(shed);
  for (const [x, z] of [[-0.7, -0.6], [0.7, -0.6], [-0.7, 0.6], [0.7, 0.6]]) shed.add(box(0.1, z < 0 ? 1.55 : 1.25, 0.1, S.beam, x, (z < 0 ? 1.55 : 1.25) / 2, z));
  shed.add(box(1.3, 0.22, 0.1, S.stone, 0, 0.11, -0.64));
  shed.add(box(1.3, 1.28, 0.06, S.wall, 0, 0.86, -0.64));
  for (const [a, b] of [[V(-0.65, 0.22, -0.6), V(0.65, 0.22, -0.6)], [V(-0.65, 0.85, -0.6), V(0.65, 0.85, -0.6)], [V(0, 0.22, -0.6), V(0, 1.5, -0.6)], [V(-0.65, 0.22, -0.6), V(0, 0.85, -0.6)], [V(0.65, 0.22, -0.6), V(0, 0.85, -0.6)]]) shed.add(beamBetween(a, b, 0.05, S.beam));
  const sr = new THREE.Group(); sr.position.set(0, 1.42, 0); sr.rotation.x = 0.25; shed.add(sr);
  sr.add(box(1.66, 0.04, 1.62, S.beam, 0, -0.03, 0));
  for (let i = 0; i < 8; i++) for (let k = 0; k < 7; k++) { const t = box(0.25, 0.04, 0.24, tint(S.roof, r, 0.18), -0.78 + (k + 0.5) * 1.56 / 7 + (i % 2) * 0.05, 0.01 + (i % 2) * 0.005, -0.79 + i * 0.21 + 0.1); t.rotation.x = -0.12; t.rotation.z = (r() - 0.5) * 0.08; sr.add(t); }
  shed.add(box(1.3, 0.08, 0.5, COMMON.woodLight, 0, 0.75, -0.3));
  for (const x of [-0.5, 0.5]) shed.add(box(0.08, 0.75, 0.08, COMMON.beam, x, 0.37, -0.3));
  // Sägegrube, Holzstapel, Planken, Teerfass
  const pile = logPile(10, 2.2, 0.13, r); pile.position.set(1.9, 0.08, -1.8); pile.rotation.y = Math.PI / 2; g.add(pile);
  for (let i = 0; i < 6; i++) g.add(box(2.0, 0.05, 0.22, tint(W.pale, r, 0.15), 2.05, 0.12 + i * 0.055, 1.6 + (i % 2) * 0.05));
  const tar = createBarrel(COMMON.pirateBlack); tar.position.set(-0.9, 0.08, 2.2); g.add(tar);
  g.add(fire(-0.4, 0.1, 2.3, 0.7));
  g.add(cyl(0.18, 0.2, 0.3, COMMON.iron, 10, -0.4, 0.4, 2.3));
  // Arbeiter
  [[0.4, 1.0, -0.3, 2], [1.4, 0.08, 1.2, 5], [-1.6, 0.08, 1.0, 7], [-1.2, 0.08, -0.9, 3]].forEach(([x, y, z, seed], i) => {
    const p = createPirate(seed, { work: ['hammer', 'saw', 'hammer', null][i] }); p.position.set(x, y, z); p.rotation.y = i * 1.3; g.add(p);
  });
  const fp = flagPole(2.4, 0.9); fp.position.set(2.4, 0.08, 2.4); g.add(fp);
  g.add(lantern(-1.7, 1.2, 1.95, 0.6));
  g.userData.update = t => { jib.rotation.y = Math.sin(t * 0.35) * 0.6; load.position.y = -2.2 + Math.sin(t * 0.7) * 0.5; };
  return finish(g, 'Werft');
}

/* ---------- Siedlungsstufe 2: Bürgerhaus (Fachwerk, zwei Geschosse) ---------- */

export function createTownHouse() {
  const g = new THREE.Group(), r = rng(131), S = STYLE[2];
  const w = 2.0, d = 1.6, h1 = 0.95, h2 = 0.85;
  g.add(box(w + 0.2, 0.14, d + 0.2, tint(S.stone, r, 0.1), 0, 0.07, 0));
  walls4(g, w, d, 0.14, len => stoneWall(len, h1, r, { color: S.stone }));
  g.add(box(w - 0.1, h1, d - 0.1, W.stone2, 0, 0.14 + h1 / 2, 0));
  const up = new THREE.Group(); up.position.y = 0.14 + h1; g.add(up);
  const UW = w + 0.16, UD = d + 0.16;
  up.add(box(UW + 0.05, 0.08, UD + 0.05, S.beam, 0, 0.04, 0));
  up.add(box(UW, h2, UD, S.wall, 0, 0.08 + h2 / 2, 0));
  const bm = (a, b) => up.add(beamBetween(a, b, 0.055, S.beam));
  for (const s of [1, -1]) {
    const z = s * (UD / 2 + 0.012);
    for (let i = 0; i <= 4; i++) { const x = -UW / 2 + i * UW / 4; bm(V(x, 0.08, z), V(x, 0.08 + h2, z)); }
    bm(V(-UW / 2, 0.08 + h2, z), V(UW / 2, 0.08 + h2, z)); bm(V(-UW / 2, 0.08 + h2 / 2, z), V(UW / 2, 0.08 + h2 / 2, z));
    bm(V(-UW / 2, 0.08, z), V(-UW / 4, 0.08 + h2 / 2, z)); bm(V(UW / 2, 0.08, z), V(UW / 4, 0.08 + h2 / 2, z));
    const x = s * (UW / 2 + 0.012);
    for (let i = 0; i <= 3; i++) { const zz = -UD / 2 + i * UD / 3; bm(V(x, 0.08, zz), V(x, 0.08 + h2, zz)); }
  }
  const roof = tiledRoof(UD, UW, 1.05, r, { color: S.roof, tiles: 9, gable: S.gable }); roof.rotation.y = Math.PI / 2; roof.position.y = 0.08 + h2; up.add(roof);
  for (const x of [-0.55, 0.55]) up.add(window2(x, 0.5, UD / 2 + 0.03, 0, { w: 0.3, h: 0.34, r, shutterColor: S.shutter }));
  up.add(window2(UW / 2 + 0.03, 0.5, 0, Math.PI / 2, { w: 0.3, h: 0.34, r, shutterColor: S.shutter }));
  // Blumenkasten in den Piratenfarben
  up.add(box(0.5, 0.08, 0.14, S.beam, 0.55, 0.3, UD / 2 + 0.12));
  for (let i = 0; i < 4; i++) { const f = mesh(new THREE.SphereGeometry(0.05, 6, 4), i % 2 ? COMMON.gold : COMMON.pirateRed); f.position.set(0.38 + i * 0.12, 0.38, UD / 2 + 0.13); up.add(f); }
  g.add(door(-0.4, 0.14, d / 2 + 0.1, 0, { w: 0.48, h: 0.8, arch: true, color: S.door }));
  g.add(window2(0.45, 0.62, d / 2 + 0.1, 0, { w: 0.36, h: 0.36, r, shutterColor: S.shutter }));
  g.add(window2(-w / 2 - 0.1, 0.62, 0, -Math.PI / 2, { w: 0.36, h: 0.36, r, shutterColor: S.shutter }));
  g.add(familyLantern(0.02, 0.9, d / 2 + 0.1));
  // Schornstein hinten rechts mit Rauch, roter Wimpel am linken Firstende
  g.add(familyChimney(0.7, -0.5, 0.14, 2.3, S.stone, r, 0.26));
  const pen = familyPennant(0.4); pen.position.set(-UW / 2 - 0.05, up.position.y + 0.08 + h2 + 0.9, 0); g.add(pen);
  // Hof: Zaun, Wäscheleine, Bewohner
  for (let i = 0; i < 9; i++) g.add(box(0.05, 0.32, 0.05, COMMON.woodLight, -1.1 + i * 0.27, 0.16, 1.22));
  g.add(box(2.2, 0.04, 0.03, COMMON.woodLight, 0, 0.27, 1.22));
  for (const x of [-1.15, 1.15]) g.add(cyl(0.03, 0.035, 1.1, S.beam, 5, x, 0.55, -1.05));
  g.add(rope([V(-1.15, 1.0, -1.05), V(0, 0.92, -1.05), V(1.15, 1.0, -1.05)], 0.01));
  for (const [x, c] of [[-0.6, COMMON.canvas], [-0.2, COMMON.pirateRed], [0.25, S.shutter], [0.65, COMMON.canvas]]) g.add(box(0.22, 0.28, 0.02, c, x, 0.8, -1.05));
  const v = createPirate(4); v.position.set(0.95, 0, 0.9); v.rotation.y = -2; g.add(v);
  return finish(g, 'Bürgerhaus');
}

/* ---------- Siedlungsstufe 3: Kapitänshaus (Steinvilla mit Balkon) ---------- */

export function createCaptainHouse() {
  const g = new THREE.Group(), r = rng(141), S = STYLE[3];
  const w = 2.3, d = 1.8, h = 2.2;
  g.add(box(w + 0.35, 0.18, d + 0.5, S.quoin, 0, 0.09, 0.1));
  walls4(g, w, d, 0.18, len => stoneWall(len, h, r, { color: S.wall }));
  g.add(box(w - 0.1, h, d - 0.1, S.stone, 0, 0.18 + h / 2, 0));
  g.add(quoins(w + 0.06, d + 0.06, h, r, S.quoin));
  g.add(box(w + 0.14, 0.08, d + 0.14, S.quoin, 0, 0.18 + h * 0.5, 0));
  g.add(box(w + 0.16, 0.08, d + 0.16, S.beam, 0, 0.18 + h + 0.02, 0));
  const roof = tiledRoof(d + 0.05, w + 0.05, 0.9, r, { color: S.roof, tiles: 10, gable: S.gable }); roof.rotation.y = Math.PI / 2; roof.position.y = 0.18 + h; g.add(roof);
  // Säulenportal
  for (const x of [-0.45, 0.45]) {
    g.add(cyl(0.08, 0.09, 1.05, S.wall, 10, x, 0.7, d / 2 + 0.4));
    g.add(box(0.22, 0.06, 0.22, S.quoin, x, 0.21, d / 2 + 0.4)); g.add(box(0.2, 0.06, 0.2, S.quoin, x, 1.2, d / 2 + 0.4));
  }
  g.add(box(1.2, 0.12, 0.55, S.quoin, 0, 1.28, d / 2 + 0.3));
  g.add(door(0, 0.18, d / 2 + 0.1, 0, { w: 0.55, h: 0.95, arch: true, color: S.door }));
  for (const x of [-0.42, 0.42]) g.add(familyLantern(x, 0.95, d / 2 + 0.1));
  // Balkon mit Geländer über dem Portal, goldener Handlauf
  g.add(box(1.2, 0.05, 0.55, S.beam, 0, 1.36, d / 2 + 0.3));
  for (let i = 0; i < 9; i++) g.add(box(0.03, 0.3, 0.03, COMMON.iron, -0.56 + i * 0.14, 1.52, d / 2 + 0.56));
  g.add(box(1.2, 0.035, 0.035, S.trim, 0, 1.67, d / 2 + 0.56));
  for (const x of [-0.75, 0.75]) g.add(window2(x, 0.75, d / 2 + 0.1, 0, { w: 0.34, h: 0.5, r, shutterColor: S.shutter }));
  for (const x of [-0.75, 0, 0.75]) g.add(window2(x, 1.75, d / 2 + 0.1, 0, { w: 0.3, h: 0.46, r, shutterColor: S.shutter }));
  for (const s of [-1, 1]) for (const y of [0.75, 1.75]) g.add(window2(s * (w / 2 + 0.1), y, 0, s * Math.PI / 2, { w: 0.3, h: 0.46, r, shutterColor: S.shutter }));
  // Schornstein hinten rechts, roter Wimpel am linken Firstende, Piratenflagge in der Mitte
  g.add(familyChimney(0.75, -0.45, 0.18 + h + 0.2, 0.18 + h + 1.0, S.quoin, r, 0.28));
  const pen = familyPennant(0.42); pen.position.set(-(w + 0.05) / 2 - 0.08, 0.18 + h + 0.77, 0); g.add(pen);
  const fp = flagPole(1.4, 0.7); fp.position.set(0, 0.18 + h + 0.6, -0.4); g.add(fp);
  // Fernrohr, Kanone als Zierde, Palmenkübel
  const scope = cyl(0.03, 0.045, 0.4, COMMON.gold, 8, 0.3, 1.58, d / 2 + 0.45); scope.rotation.z = Math.PI / 2 - 0.3; g.add(scope);
  const c = createCannon(); c.position.set(-1.05, 0.18, d / 2 + 0.55); c.rotation.y = -Math.PI / 2; g.add(c);
  for (const x of [-0.8, 0.8]) { g.add(cyl(0.14, 0.11, 0.25, STYLE[2].roof, 8, x, 0.3, d / 2 + 0.7)); g.add(box(0.3, 0.03, 0.3, S.trim, x, 0.43, d / 2 + 0.7)); g.children.at(-1).scale.set(0.95, 1, 0.95); g.add(mesh(new THREE.SphereGeometry(0.18, 7, 5), 0x4f9a3a)); g.children.at(-1).position.set(x, 0.55, d / 2 + 0.7); }
  const cap = createPirate(2); cap.position.set(0.2, 1.38, d / 2 + 0.35); cap.rotation.y = -Math.PI / 2; g.add(cap);
  return finish(g, 'Kapitänshaus');
}

/* ---------- Kaserne (2 × 2): Exerzierplatz mit Übungspuppen ---------- */

// Fachwerkfläche der Stufe 2 (wie das Bürgerhaus): Schwelle, Rähm, Ständer und Streben auf einer Wand (Breite len entlang x, außen +z)
function milTimber(len, h, beam, posts, braces = []) {
  const g = new THREE.Group(), b = (a, c) => g.add(beamBetween(a, c, 0.055, beam));
  b(V(-len / 2, 0.03, 0), V(len / 2, 0.03, 0)); b(V(-len / 2, h - 0.03, 0), V(len / 2, h - 0.03, 0));
  for (const x of posts) b(V(x, 0, 0), V(x, h, 0));
  for (const [x0, x1] of braces) b(V(x0, 0.03, 0), V(x1, h - 0.03, 0));
  return g;
}
// Stufe-2-Bau: Bruchsteinsockel, verputztes Fachwerk, Terrakotta-Dach (Firstrichtung z, Giebel vorn/hinten)
function milHouse(w, d, h, base, roofH, tiles, r, St, front, side = [[-0.05, -d / 2 + 0.08], [0.05, d / 2 - 0.08]]) {
  const g = new THREE.Group();
  walls4(g, w, d, 0, len => stoneWall(len, base, r, { color: St.stone }));
  g.add(box(w - 0.05, h, d - 0.05, St.wall, 0, h / 2, 0));
  g.add(box(w + 0.06, h - base, d + 0.06, St.wall, 0, base + (h - base) / 2, 0));
  g.add(box(w + 0.12, 0.06, d + 0.12, St.beam, 0, base, 0));
  const bw = w + 0.08, bd = d + 0.08, th = h - base;
  const back = [], bb = []; for (let x = -bw / 2; x <= bw / 2 + 1e-6; x += bw / Math.round(bw / 0.6)) back.push(x);
  for (let i = 0; i < back.length - 1; i += 2) bb.push(i % 4 ? [back[i + 1], back[i]] : [back[i], back[i + 1]]);
  walls4(g, bw, bd, base, (len, s) => s === 'front' ? milTimber(len, th, St.beam, front.posts, front.braces)
    : s === 'back' ? milTimber(len, th, St.beam, back, bb)
    : milTimber(len, th, St.beam, [-len / 2, 0, len / 2], side));
  // Giebel mit Firstsäule und Kehlbalken
  const roof = tiledRoof(w, d, roofH, r, { color: St.roof, tiles, gable: St.gable }); roof.position.y = h; g.add(roof);
  for (const s of [-1, 1]) {
    g.add(beamBetween(V(0, h, s * (d / 2 + 0.015)), V(0, h + roofH - 0.18, s * (d / 2 + 0.015)), 0.05, St.beam));
    g.add(beamBetween(V(-w * 0.25, h + roofH * 0.45, s * (d / 2 + 0.015)), V(w * 0.25, h + roofH * 0.45, s * (d / 2 + 0.015)), 0.045, St.beam));
  }
  return g;
}

export function createBarracks() {
  // Stufe 2 (Fischerdorf): Mannschaftsquartier wie das Bürgerhaus – Steinsockel, Fachwerk, Terrakotta-Ziegel, blaue Läden
  const g = new THREE.Group(), r = rng(151), St = Style.STYLE[2], C = Style.COMMON;
  g.add(box(5.4, 0.08, 5.4, 0xc4a878, 0, 0.04, 0));
  // Palisade mit Tor
  const post = (x, z) => { const p = cyl(0.09, 0.1, 1.1 + r() * 0.2, tint(C.wood, r, 0.12), 6, x, 0.6, z); g.add(p); g.add(mesh(new THREE.ConeGeometry(0.1, 0.18, 6), C.beam)); g.children.at(-1).position.set(x, 1.25 + r() * 0.1, z); };
  for (let i = 0; i <= 26; i++) { const t = -2.6 + i * 0.2; post(t, -2.6); post(-2.6, t); post(2.6, t); if (Math.abs(t) > 0.7) post(t, 2.6); }
  for (const x of [-0.75, 0.75]) { g.add(box(0.36, 0.5, 0.36, tint(St.stone, r), x, 0.25, 2.6)); g.add(box(0.25, 1.8, 0.25, St.beam, x, 0.9, 2.6)); }
  g.add(box(1.75, 0.2, 0.3, St.beam, 0, 1.75, 2.6));
  const gr = tiledRoof(0.5, 1.9, 0.28, r, { color: St.roof, tiles: 6, gable: null, over: 0.08 }); gr.rotation.y = Math.PI / 2; gr.position.set(0, 1.85, 2.6); g.add(gr);
  // Mannschaftsquartier
  const hq = milHouse(3.6, 1.4, 1.1, 0.4, 0.7, 12, r, St, { posts: [-1.82, -0.9, -0.28, 0.6, 1.82], braces: [] }); hq.position.set(0, 0.08, -1.6); g.add(hq);
  for (const x of [-1.2, 0, 1.2]) hq.add(window2(x, 0.68, 0.77, 0, { w: 0.3, h: 0.3, r, shutterColor: St.shutter }));
  hq.add(door(-0.6, 0, 0.8, 0, { w: 0.45, h: 0.78, arch: true, color: St.door }));
  // Übungspuppen, Waffenständer, Zielscheibe
  for (const [x, z] of [[-1.5, 0.6], [-0.7, 0.6]]) {
    g.add(cyl(0.04, 0.04, 1.0, C.beam, 5, x, 0.5, z));
    g.add(box(0.08, 0.06, 0.6, C.beam, x, 0.8, z));
    g.add(mesh(new THREE.CylinderGeometry(0.16, 0.14, 0.45, 8), 0xd6b25c)); g.children.at(-1).position.set(x, 0.75, z);
    g.add(mesh(new THREE.SphereGeometry(0.12, 8, 6), 0xd6b25c)); g.children.at(-1).position.set(x, 1.08, z);
  }
  const target = cyl(0.35, 0.35, 0.06, C.canvas, 14, 1.9, 0.6, 0.4); target.rotation.z = Math.PI / 2; g.add(target);
  for (const [rr, c] of [[0.25, C.pirateRed], [0.15, C.canvas], [0.07, C.pirateRed]]) { const ring = cyl(rr, rr, 0.07, c, 14, 1.88, 0.6, 0.4); ring.rotation.z = Math.PI / 2; g.add(ring); }
  g.add(box(0.06, 0.6, 0.06, C.beam, 1.92, 0.3, 0.4));
  const rack = new THREE.Group(); rack.position.set(1.8, 0.08, -0.5); g.add(rack);
  rack.add(box(0.9, 0.06, 0.1, St.beam, 0, 0.7, 0)); rack.add(box(0.9, 0.06, 0.1, St.beam, 0, 0.2, 0));
  for (let i = 0; i < 5; i++) { const m = box(0.03, 0.85, 0.03, C.beam, -0.36 + i * 0.18, 0.45, 0.06); m.rotation.z = 0.08; rack.add(m); }
  // Truppe beim Drill
  const kinds = ['entermann', 'musketier', 'musketier', 'entermann'];
  kinds.forEach((k, i) => { const s = createSoldierLite(k, i + 2); if (k === 'musketier') s.userData.auto = false; s.position.set(-0.4 + (i % 2) * 0.55 + 0.6, 0.08, 1.3 + Math.floor(i / 2) * 0.5); s.rotation.y = Math.PI / 2; g.add(s); });
  const off = createSoldierLite('offizier', 9); off.position.set(1.6, 0.08, 1.55); off.rotation.y = Math.PI; g.add(off);
  const fp = flagPole(2.2, 0.9); fp.position.set(-2.2, 0.08, 2.1); g.add(fp);
  return finish(g, 'Kaserne');
}

/* ---------- Stall (2 × 2): Pferdekoppel mit Stallgebäude ---------- */

export function createStable() {
  // Stufe 2 (Fischerdorf): Stall im Stil des Bürgerhauses – Steinsockel, Fachwerk, Terrakotta-Ziegel
  const g = new THREE.Group(), r = rng(161), St = Style.STYLE[2], C = Style.COMMON;
  g.add(box(5.4, 0.08, 5.4, 0x8fbf5a, 0, 0.04, 0));
  g.add(box(3.4, 0.02, 2.6, 0xb89a68, 0.6, 0.09, 1.0));
  // Koppelzaun
  for (const [x0, z0, x1, z1] of [[-1.1, -0.3, 2.3, -0.3], [-1.1, 2.4, 2.3, 2.4], [-1.1, -0.3, -1.1, 2.4], [2.3, -0.3, 2.3, 2.4]]) {
    const n = Math.round(Math.hypot(x1 - x0, z1 - z0) / 0.55);
    for (let i = 0; i <= n; i++) g.add(box(0.07, 0.6, 0.07, St.beam, x0 + (x1 - x0) * i / n, 0.3, z0 + (z1 - z0) * i / n));
    for (const y of [0.3, 0.52]) { const bar = beamBetween(V(x0, y, z0), V(x1, y, z1), 0.04, C.woodLight); g.add(bar); }
  }
  // Stallgebäude mit Heuboden
  const st = milHouse(3.2, 1.6, 1.3, 0.4, 0.9, 10, r, St, { posts: [-1.62, -0.35, 0.62, 1.62], braces: [[0.65, 1.59], [1.59, 0.65]] }); st.position.set(-1.0, 0.08, -1.7); g.add(st);
  for (const x of [-0.9, 0.2]) {
    st.add(box(0.78, 1.02, 0.05, St.beam, x, 0.5, 0.86));
    st.add(box(0.7, 0.95, 0.05, St.door, x, 0.48, 0.88));
    st.add(beamBetween(V(x - 0.33, 0.05, 0.91), V(x + 0.33, 0.9, 0.91), 0.04, C.woodLight));
    for (const y of [0.12, 0.84]) st.add(box(0.66, 0.05, 0.02, C.woodLight, x, y, 0.91));
  }
  st.add(box(0.7, 0.55, 0.04, St.beam, 1.0, 1.55, 0.82)); st.add(box(0.6, 0.45, 0.05, 0x1a120c, 1.0, 1.55, 0.83));
  for (let i = 0; i < 3; i++) st.add(box(0.5, 0.22, 0.3, W.straw, 1.0 + (i - 1) * 0.15, 1.45, 0.75));
  st.add(window2(-1.63, 0.8, 0, -Math.PI / 2, { w: 0.3, h: 0.3, r, shutterColor: St.shutter }));
  // Heuballen, Tränke, Pferde, Stallknecht
  for (const [x, z] of [[2.0, -1.8], [2.4, -1.5], [2.2, -1.65]]) { const h = cyl(0.25, 0.25, 0.45, W.straw, 10, x, 0.32, z); h.rotation.x = Math.PI / 2; g.add(h); }
  g.add(box(0.9, 0.25, 0.3, tint(St.stone, r), 1.6, 0.2, 2.0)); g.add(box(0.82, 0.02, 0.22, 0x3a8fb0, 1.6, 0.31, 2.0));
  [[0.2, 0.9, 0.4, 0x6b4426], [1.3, 1.4, -1.2, 0x2a1d14], [-0.3, 1.9, 2.3, 0x8a6a48]].forEach(([x, z, ry, c]) => { const h = createHorse(c); h.scale.setScalar(0.85); h.position.set(x, 0.08, z); h.rotation.y = ry; g.add(h); });
  const groom = createPirate(6, { work: 'brush' }); groom.position.set(-0.6, 0.08, 1.2); groom.rotation.y = 0.5; g.add(groom);
  return finish(g, 'Stall');
}

/* ---------- Belagerungswerkstatt (2 × 2): Werkhalle mit Katapult im Bau ---------- */

export function createSiegeWorkshop() {
  // Stufe 3 (Hafenstadt): Werkhalle auf Kalksteinsockeln mit kupfergrünem Dach und Goldbeschlag
  const g = new THREE.Group(), r = rng(171), St = Style.STYLE[3], C = Style.COMMON;
  g.add(box(5.4, 0.08, 5.4, 0xa58d63, 0, 0.04, 0));
  // offene Halle
  const hall = new THREE.Group(); hall.position.set(-0.6, 0.08, -0.9); g.add(hall);
  for (const x of [-1.6, -0.5, 0.6, 1.7]) for (const z of [-1.1, 1.1]) { hall.add(box(0.26, 0.32, 0.26, St.quoin, x, 0.16, z)); hall.add(box(0.14, 1.7, 0.14, St.beam, x, 1.15, z)); }
  for (const z of [-1.1, 1.1]) hall.add(box(3.5, 0.14, 0.14, St.beam, 0.05, 2.0, z));
  hall.add(box(3.5, 0.035, 0.02, St.trim, 0.05, 1.93, 1.18));
  const roof = tiledRoof(3.7, 2.4, 0.9, r, { color: St.roof, tiles: 12, gable: St.gable }); roof.position.y = 2.05; hall.add(roof);
  hall.add(mesh(new THREE.CylinderGeometry(0.17, 0.17, 0.03, 12), St.trim)); hall.children.at(-1).rotation.x = Math.PI / 2; hall.children.at(-1).position.set(0, 2.32, 1.23);
  hall.add(box(0.2, 0.2, 0.02, St.roof, 0, 2.32, 1.25)); hall.children.at(-1).rotation.z = Math.PI / 4;
  // Rückwand aus Kalkstein mit Eckquadern
  const back = stoneWall(3.5, 2.0, r, { color: St.wall }); back.position.set(0.05, 0, -1.15); hall.add(back);
  hall.add(box(3.5, 2.0, 0.02, St.stone, 0.05, 1.0, -1.22));
  hall.add(box(3.6, 0.08, 0.2, St.quoin, 0.05, 2.0, -1.15));
  // Werkbank, Seilwinde, Werkzeug
  hall.add(box(1.3, 0.08, 0.5, C.woodLight, -0.9, 0.7, -0.75)); for (const x of [-1.45, -0.35]) hall.add(box(0.07, 0.7, 0.45, St.beam, x, 0.35, -0.75));
  for (let i = 0; i < 4; i++) hall.add(box(0.03, 0.25, 0.08, C.iron, -1.3 + i * 0.25, 0.86, -0.85));
  const kat = createCatapult(); kat.userData.update = null; kat.position.set(0.3, 0, 0.2); kat.rotation.y = 0.3; hall.add(kat);
  // fertiger Mörser und Raketengestell im Hof
  const m = createMortar(); m.userData.auto = false; m.position.set(1.6, 0.08, 1.6); g.add(m);
  const rk = createRocketCart(); rk.userData.auto = false; rk.position.set(-1.0, 0.08, 1.9); rk.rotation.y = -0.4; g.add(rk);
  // Baumstämme, Felsbrocken, Pulverfässer
  const pile = logPile(7, 1.8, 0.12, r); pile.position.set(2.0, 0.08, -1.6); pile.rotation.y = Math.PI / 2; g.add(pile);
  for (let i = 0; i < 5; i++) { const s = mesh(new THREE.DodecahedronGeometry(0.15 + r() * 0.1), tint(St.stone, r, 0.1)); s.position.set(0.3 + (i % 3) * 0.3, 0.2, 2.2 + Math.floor(i / 3) * 0.3); g.add(s); }
  for (const [x, z] of [[-2.2, 0.8], [-2.0, 1.2]]) { const b = createBarrel(0x4a3424); b.position.set(x, 0.08, z); g.add(b); }
  const w1 = createPirate(3, { work: 'hammer' }); w1.position.set(0.2, 0.08, 0.2); w1.rotation.y = 2.4; g.add(w1);
  const w2 = createPirate(8, { work: 'saw' }); w2.position.set(-1.5, 0.08, -1.1); w2.rotation.y = 0.2; g.add(w2);
  return finish(g, 'Belagerungswerkstatt');
}
