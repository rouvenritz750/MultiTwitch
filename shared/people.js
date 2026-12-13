// Figuren: Dorfbewohner, Truppen der Piraten, Pferd & Reiter und Kriegsmaschinen.
// Maßstab wie die Piratenfigur in kit.js (≈ 0,95 Einheiten ≈ 1,8 m), Blickrichtung +x.
import * as THREE from 'three';
import { mesh, box, cyl, W, rng, createBarrel, createCrate, createSack, rope, fire, smoke, collectUpdates, bake, figureLegs, finishFigure } from './kit.js';
import { effectsFor, muzzleMark, smooth } from './anim.js';

const V = (x, y, z) => new THREE.Vector3(x, y, z);

/* ---------- Grundfigur ---------- */

// Baukasten-Mensch: Beine, Rumpf, Arme, Kopf als Gruppen, damit Zubehör angehängt und animiert werden kann
function body({ shirt = 0xe9e2d0, pants = 0x3b3f4a, skin = W.skin, boots = 0x1f1712, dress = null, coat = null, belt = 0x2b1a0e, scale = 1 } = {}) {
  const g = new THREE.Group(), arms = [];
  const { legs } = figureLegs(g, pants, boots);
  if (dress) { const sk = mesh(new THREE.CylinderGeometry(0.15, 0.24, 0.42, 8), dress); sk.position.y = 0.3; g.add(sk); }
  g.add(box(0.16, 0.3, 0.26, shirt, 0, 0.58, 0));
  if (coat) { g.add(box(0.17, 0.32, 0.27, coat, -0.005, 0.58, 0)); g.add(box(0.05, 0.22, 0.28, coat, -0.06, 0.36, 0)); g.add(box(0.172, 0.28, 0.06, shirt, 0.005, 0.6, 0)); }
  if (belt) { g.add(box(0.17, 0.05, 0.27, belt, 0, 0.45, 0)); g.add(box(0.03, 0.05, 0.06, W.gold, 0.09, 0.45, 0)); }
  for (const s of [-1, 1]) {
    const sh = new THREE.Group(); sh.position.set(0, 0.7, s * 0.17); g.add(sh);
    sh.add(box(0.08, 0.28, 0.08, coat || shirt, 0, -0.13, 0)); sh.add(box(0.07, 0.07, 0.07, skin, 0, -0.3, 0));
    arms.push(sh);
  }
  const head = new THREE.Group(); head.position.y = 0.82; g.add(head);
  head.add(box(0.16, 0.17, 0.16, skin, 0, 0, 0));
  head.add(box(0.03, 0.04, 0.03, 0xcf8f66, 0.09, -0.01, 0));
  head.add(box(0.012, 0.025, 0.025, 0x1a1a1a, 0.081, 0.03, 0.04)); head.add(box(0.012, 0.025, 0.025, 0x1a1a1a, 0.081, 0.03, -0.04));
  g.userData.parts = { legs, arms, head };
  g.scale.setScalar(scale);
  return g;
}
const hair = (head, c, long = false) => { head.add(box(0.17, 0.05, 0.17, c, -0.01, 0.08, 0)); head.add(box(0.05, long ? 0.2 : 0.1, 0.17, c, -0.07, long ? -0.04 : 0.02, 0)); };
const tricorne = (head, c = 0x1f1a17, trim = null) => {
  const h = mesh(new THREE.ConeGeometry(0.17, 0.1, 3), c); h.position.set(0, 0.12, 0); h.rotation.y = Math.PI / 6; head.add(h);
  if (trim) { const t = mesh(new THREE.TorusGeometry(0.14, 0.012, 3, 3), trim); t.rotation.set(Math.PI / 2, 0, Math.PI / 6); t.position.y = 0.08; head.add(t); }
};
const bandana = (head, c) => { head.add(box(0.17, 0.06, 0.17, c, 0, 0.07, 0)); head.add(box(0.05, 0.04, 0.12, c, -0.1, 0.05, 0)); };
const hold = (arm, angle) => { arm.userData.hold = true; arm.rotation.z = angle; };

/* ---------- Dorfbewohner ---------- */

export function createVillager(kind = 'fischer', seed = 1) {
  const r = rng(seed);
  let g;
  if (kind === 'fischer') {
    g = body({ shirt: 0xcfc6a8, pants: 0x4a5a6a, belt: 0x5b3a1f });
    const { head, arms } = g.userData.parts;
    const hat = mesh(new THREE.ConeGeometry(0.2, 0.12, 8), 0xd6b25c); hat.position.y = 0.13; head.add(hat);
    head.add(box(0.05, 0.08, 0.15, 0x8a6a48, -0.03, -0.1, 0));
    hold(arms[1], -0.6); const rod = cyl(0.01, 0.016, 1.3, W.dark, 5, 0.1, -0.3, 0); rod.rotation.z = -0.9; arms[1].add(rod);
    const fish = mesh(new THREE.ConeGeometry(0.04, 0.2, 5), 0x8fb3c4); fish.rotation.z = Math.PI / 2; fish.position.set(0.02, -0.36, 0); arms[0].add(fish);
    g.userData.name = 'Fischer';
  } else if (kind === 'marktfrau') {
    g = body({ shirt: 0xe9dcc0, pants: 0xa3302a, dress: 0xa3302a, belt: null });
    const { head, arms } = g.userData.parts;
    hair(head, 0x5a3416, true); head.add(box(0.18, 0.05, 0.18, 0xe9e2d0, 0, 0.1, 0));
    g.add(box(0.172, 0.18, 0.2, 0xf4ecd8, 0.005, 0.38, 0)); // Schürze
    hold(arms[0], -0.4);
    const basket = cyl(0.12, 0.09, 0.12, 0xb38d3e, 9, 0.05, -0.35, 0); arms[0].add(basket);
    for (let i = 0; i < 4; i++) { const f = mesh(new THREE.SphereGeometry(0.04, 6, 4), [0xe8b83a, 0xd9542a, 0x6fbf4a, 0xe8b83a][i]); f.position.set(0.05 + (i % 2 - 0.5) * 0.08, -0.27, (i > 1 ? 0.04 : -0.04)); arms[0].add(f); }
    g.userData.name = 'Marktfrau';
  } else if (kind === 'schmied') {
    g = body({ shirt: 0xa0703f, pants: 0x3b3f4a, skin: 0xd19468 });
    const { head, arms } = g.userData.parts;
    hair(head, 0x2a1a0c); head.add(box(0.06, 0.1, 0.17, 0x2a1a0c, -0.02, -0.1, 0));
    g.add(box(0.172, 0.4, 0.22, 0x3a2a1c, 0.01, 0.46, 0)); // Lederschürze
    hold(arms[1], -1.2);
    arms[1].add(box(0.03, 0.32, 0.03, W.dark, 0.05, -0.42, 0)); arms[1].add(box(0.08, 0.07, 0.12, W.iron, 0.05, -0.58, 0));
    g.userData.name = 'Schmied';
  } else if (kind === 'haendler') {
    g = body({ shirt: 0xf4ecd8, pants: 0x2b2b30, coat: 0x2c6b5a, belt: null });
    const { head, arms } = g.userData.parts;
    hair(head, 0xcfcfcf); tricorne(head, 0x2a1a0c, W.gold);
    hold(arms[0], -0.7); arms[0].add(box(0.12, 0.16, 0.03, 0x7a3b16, 0.06, -0.33, 0));
    g.add(mesh(new THREE.SphereGeometry(0.06, 6, 5), W.gold)); g.children.at(-1).position.set(0.06, 0.4, 0.15);
    g.userData.name = 'Händler';
  } else if (kind === 'kind') {
    g = body({ shirt: [0xe8b83a, 0x3c6f6a, 0xd9542a][seed % 3], pants: 0x5b4630, scale: 0.62 });
    hair(g.userData.parts.head, r() > 0.5 ? 0x5a3416 : 0xd6b25c);
    g.userData.name = 'Kind';
  } else { // koechin
    g = body({ shirt: 0xf4ecd8, pants: 0x5b4630, dress: 0x6b4a2a, belt: null });
    const { head, arms } = g.userData.parts;
    hair(head, 0x2a1a0c, true); head.add(box(0.18, 0.08, 0.18, 0xffffff, 0, 0.11, 0));
    hold(arms[1], -0.9); const ladle = cyl(0.012, 0.012, 0.35, W.pale, 5, 0.06, -0.4, 0); arms[1].add(ladle);
    g.userData.name = 'Köchin';
  }
  const WORK = { fischer: 'fish', schmied: 'hammer', kind: 'hop', koechin: 'stir' };
  return finishFigure(g, { seed, work: WORK[kind] || null });
}
export const VILLAGER_KINDS = ['fischer', 'marktfrau', 'schmied', 'haendler', 'kind', 'koechin'];

/* ---------- Truppen der Piraten ---------- */

// Musketen-Modell: Lauf zeigt nach +x, Kolben bei x < 0; Mündungsmarke am Laufende
function musketModel() {
  const m = new THREE.Group();
  m.add(box(0.85, 0.035, 0.035, 0x4a2f1a, 0.25, 0, 0)); m.add(box(0.6, 0.025, 0.025, W.iron, 0.4, 0.025, 0)); m.add(box(0.18, 0.07, 0.04, 0x4a2f1a, -0.13, -0.02, 0));
  muzzleMark(m, 0.72, 0.025, 0);
  return m;
}
export { musketModel };

export function createSoldier(kind = 'entermann', seed = 1, { lite = false } = {}) {
  let g, opts = { seed, lite };
  if (kind === 'entermann') {
    g = body({ shirt: 0xe9e2d0, pants: 0x3b3f4a });
    const { head, arms } = g.userData.parts;
    for (let i = 0; i < 3; i++) g.add(box(0.165, 0.03, 0.265, 0xa33a2c, 0, 0.5 + i * 0.09, 0));
    bandana(head, 0xa33a2c); head.add(box(0.02, 0.05, 0.05, 0x111111, 0.085, 0.02, 0.04));
    hold(arms[1], 0.45); arms[1].rotation.x = -0.12; // Säbel gesenkt, kampfbereit
    const blade = box(0.02, 0.42, 0.05, 0xd8dde2, 0.04, -0.55, 0); arms[1].add(blade);
    arms[1].add(box(0.06, 0.03, 0.1, W.gold, 0.04, -0.33, 0));
    hold(arms[0], 0.15); arms[0].add(box(0.04, 0.15, 0.045, W.dark, 0.03, -0.38, 0)); arms[0].add(box(0.05, 0.06, 0.04, 0x5b3a1f, 0.06, -0.31, 0));
    const mz = muzzleMark(arms[0], 0.03, -0.47, 0); mz.rotation.z = -Math.PI / 2;
    g.userData.name = 'Entermann';
    opts = { ...opts, weapon: 'sword', muzzle: mz };
  } else if (kind === 'musketier') {
    g = body({ shirt: 0xe9e2d0, pants: 0x2b2b30, coat: 0x5a3416 });
    const { head, arms } = g.userData.parts;
    hair(head, 0x2a1a0c); tricorne(head);
    g.add(box(0.175, 0.04, 0.05, 0x2b1a0e, 0, 0.6, 0)); g.children.at(-1).rotation.x = 0.75;
    hold(arms[1], 0.55); hold(arms[0], 0.95); arms[0].rotation.y = -0.35;
    // Muskete schräg vor der Brust (Anschlag beim Schießen)
    const musket = musketModel(); musket.position.set(0.12, 0.5, 0.04); musket.rotation.set(0, 0, 1.05); g.add(musket);
    g.userData.name = 'Musketier';
    opts = { ...opts, weapon: 'musket', gun: musket, muzzle: musket.children.at(-1) };
  } else if (kind === 'kanonier') {
    g = body({ shirt: 0x2f5f7a, pants: 0x3b3f4a });
    const { head, arms } = g.userData.parts;
    bandana(head, 0x2b2b30); head.add(box(0.06, 0.09, 0.17, 0x8a6a48, -0.03, -0.1, 0));
    hold(arms[1], 0.35); hold(arms[0], 0.35); const rammer = cyl(0.02, 0.02, 1.2, W.pale, 5, 0.05, -0.3, 0); arms[1].add(rammer);
    const sponge = cyl(0.05, 0.05, 0.12, 0x3a2a1c, 6, 0.05, -0.92, 0); arms[1].add(sponge);
    g.userData.name = 'Kanonier';
    opts = { ...opts, work: 'ram' };
  } else if (kind === 'offizier') {
    g = body({ shirt: 0xf4ecd8, pants: 0x1f1a17, coat: 0x7d2a22, boots: 0x111111 });
    const { head, arms } = g.userData.parts;
    hair(head, 0x111111, true); tricorne(head, 0x111111, W.gold);
    const feather = box(0.02, 0.22, 0.03, 0xf4ecd8, -0.06, 0.22, 0.06); feather.rotation.z = 0.5; head.add(feather);
    for (let i = 0; i < 4; i++) g.add(box(0.02, 0.02, 0.02, W.gold, 0.09, 0.48 + i * 0.07, 0.06));
    for (const s of [-1, 1]) g.add(box(0.08, 0.03, 0.06, W.gold, 0, 0.73, s * 0.15));
    hold(arms[1], 2.0); const sw = box(0.02, 0.45, 0.04, 0xd8dde2, 0.02, -0.55, 0); arms[1].add(sw); // Säbel erhoben: „Vorwärts!"
    arms[1].add(box(0.06, 0.03, 0.1, W.gold, 0.03, -0.33, 0));
    g.userData.name = 'Offizier';
    opts = { ...opts, weapon: 'sword' };
  } else { // fahnentraeger
    g = body({ shirt: 0xe9e2d0, pants: 0x3b3f4a, coat: 0x2b2b30 });
    const { head, arms } = g.userData.parts;
    bandana(head, 0x1f1a17);
    hold(arms[0], -2.6);
    const pole = cyl(0.015, 0.015, 1.6, W.dark, 5, 0, -0.55, 0); arms[0].add(pole);
    const c = document.createElement('canvas'); c.width = 64; c.height = 40; const x = c.getContext('2d');
    x.fillStyle = '#151313'; x.fillRect(0, 0, 64, 40); x.fillStyle = '#f1ece0'; x.beginPath(); x.arc(32, 17, 9, 0, 7); x.fill(); x.fillRect(27, 22, 10, 7);
    const tex = new THREE.CanvasTexture(c); tex.colorSpace = THREE.SRGBColorSpace;
    const flag = new THREE.Mesh(new THREE.PlaneGeometry(0.45, 0.3), new THREE.MeshStandardMaterial({ map: tex, side: THREE.DoubleSide })); flag.position.set(-0.23, -1.18, 0); flag.rotation.y = Math.PI / 2; arms[0].add(flag);
    flag.userData.update = t => { flag.rotation.x = Math.sin(t * 4) * 0.2; };
    g.userData.name = 'Fahnenträger';
    opts = { ...opts, work: 'flag' };
  }
  return finishFigure(g, opts);
}
export const SOLDIER_KINDS = ['entermann', 'musketier', 'kanonier', 'offizier', 'fahnentraeger'];

/* ---------- Pferd & Reiter ---------- */

// Pferd mit Gangarten: walk(t) Schritt, run(t) Galopp, idle(t) Stehen (Schweif, Kopf), update: Vorführung im Wechsel
export function createHorse(color = 0x6b4426, { lite = false } = {}) {
  const g = new THREE.Group(), legs = [], knees = [];
  const dark = new THREE.Color(color).multiplyScalar(0.6).getHex();
  const rig = new THREE.Group(); g.add(rig);
  rig.add(box(0.95, 0.4, 0.34, color, 0, 0.88, 0));                 // Rumpf
  rig.add(box(0.3, 0.36, 0.3, color, 0.42, 0.95, 0));                // Brust
  const neckG = new THREE.Group(); neckG.position.set(0.5, 1.0, 0); rig.add(neckG);
  const neck = box(0.22, 0.5, 0.2, color, 0.12, 0.2, 0); neck.rotation.z = -0.55; neckG.add(neck);
  neckG.add(box(0.06, 0.42, 0.05, 0x2a1a0c, 0.05, 0.28, 0)); neckG.children.at(-1).rotation.z = -0.55;    // Mähne
  const head = new THREE.Group(); head.position.set(0.35, 0.42, 0); head.rotation.z = -0.9; neckG.add(head);
  head.add(box(0.18, 0.42, 0.17, color, 0, 0.05, 0)); head.add(box(0.15, 0.12, 0.15, dark, 0, 0.28, 0));
  for (const s of [-1, 1]) head.add(box(0.04, 0.1, 0.04, color, -0.07, -0.18, s * 0.06));
  for (const s of [-1, 1]) head.add(box(0.03, 0.03, 0.02, 0x111111, 0.07, -0.02, s * 0.085));
  const tail = new THREE.Group(); tail.position.set(-0.47, 1.02, 0); rig.add(tail);
  const tb = box(0.06, 0.45, 0.08, 0x2a1a0c, 0, -0.2, 0); tail.add(tb); tail.rotation.z = 0.35;
  for (const [x, z] of [[0.36, 0.11], [0.36, -0.11], [-0.36, 0.11], [-0.36, -0.11]]) {
    const leg = new THREE.Group(); leg.position.set(x, 0.72, z); rig.add(leg);
    leg.add(box(0.1, 0.45, 0.1, color, 0, -0.22, 0));
    const knee = new THREE.Group(); knee.position.y = -0.42; leg.add(knee);
    knee.add(box(0.08, 0.25, 0.08, color, 0, -0.13, 0)); knee.add(box(0.1, 0.06, 0.1, 0x1f1712, 0, -0.27, 0));
    legs.push(leg); knees.push(knee);
  }
  g.userData.name = 'Pferd';
  g.userData.parts = { rig, legs, knees, head, neck: neckG, tail };
  if (lite) return g;
  [...legs, ...knees, head, neckG, tail].forEach(p => { p.userData.noBake = true; });
  [...legs, ...knees, head, neckG, tail].forEach(p => bake(p));
  bake(rig);
  const seed = color % 97;
  const pose = (t, gait) => {
    let lz = [0, 0, 0, 0], kn = [0, 0, 0, 0], y = 0, pitch = 0, neckZ = 0, tailZ = 0.35, headZ = -0.9;
    if (gait === 'walk') {
      // Viertakt: hinten links, vorne links, hinten rechts, vorne rechts
      const ph = t * 8, off = [0, Math.PI, Math.PI * 1.5, Math.PI * 0.5];
      for (let i = 0; i < 4; i++) { const s = Math.sin(ph / 2 + off[i]), c = Math.cos(ph / 2 + off[i]); lz[i] = s * 0.35; kn[i] = (i < 2 ? -1 : 1) * Math.max(0, c) * 0.5; }
      y = Math.sin(ph) * 0.015; neckZ = Math.sin(ph) * 0.05; tailZ = 0.35 + Math.sin(t * 3) * 0.1;
    } else if (gait === 'run') {
      // Galopp: Beinpaare versetzt, Körper schaukelt, Kopf nickt
      const ph = t * 11, off = [0.3, 0, Math.PI + 0.4, Math.PI];
      for (let i = 0; i < 4; i++) { const s = Math.sin(ph + off[i]), c = Math.cos(ph + off[i]); lz[i] = s * 0.75; kn[i] = (i < 2 ? -1 : 1) * Math.max(0, c) * 1.0; }
      y = Math.max(0, Math.sin(ph + 0.6)) * 0.12 - 0.02; pitch = Math.sin(ph + 0.4) * 0.09; neckZ = Math.sin(ph + 1.2) * 0.15 - 0.15; tailZ = 0.9 + Math.sin(ph) * 0.15;
    } else {
      const tt = t + seed, graze = Math.max(0, Math.sin(tt * 0.17)) ** 3;
      neckZ = -graze * 1.0 + Math.sin(tt * 0.9) * 0.03; headZ = -0.9 - graze * 0.4; tailZ = 0.3 + Math.sin(tt * 2.1) * 0.12 * (Math.sin(tt * 0.5) > 0.3 ? 1 : 0.2);
      y = Math.sin(tt * 1.3) * 0.004; kn[2] = Math.sin(tt * 0.23) > 0.6 ? 0.35 : 0; lz[2] = kn[2] * 0.2;
    }
    rig.position.y = y; rig.rotation.z = pitch;
    legs.forEach((l, i) => { l.rotation.z = lz[i]; }); knees.forEach((k, i) => { k.rotation.z = kn[i]; });
    neckG.rotation.z = neckZ; head.rotation.z = headZ; tail.rotation.z = tailZ;
  };
  g.userData.walk = t => pose(t, 'walk');
  g.userData.run = t => pose(t, 'run');
  g.userData.idle = t => pose(t, 'idle');
  g.userData.auto ??= true;
  g.userData.update = t => { const k = g.userData.auto === false ? 0 : Math.floor(t / 4) % 4; pose(t, k === 1 ? 'walk' : k === 2 ? 'run' : 'idle'); };
  return g;
}
export function createRider(seed = 1) {
  const g = new THREE.Group();
  const horse = createHorse([0x6b4426, 0x2a1d14, 0x8a6a48][seed % 3]); g.add(horse);
  // Sattel und Reiter sitzen auf dem Pferderücken und schaukeln mit
  const back = new THREE.Group(); horse.userData.parts.rig.add(back);
  back.add(box(0.4, 0.06, 0.42, 0xa33a2c, 0, 1.1, 0)); back.add(box(0.3, 0.1, 0.3, 0x3a2414, 0, 1.15, 0));
  const man = body({ shirt: 0xe9e2d0, pants: 0x2b2b30, coat: 0x2a2a3a });
  const { legs, head, arms } = man.userData.parts;
  legs.forEach((l, i) => { l.rotation.x = (i ? 1 : -1) * 0.9; l.userData.knee.rotation.z = -0.5; });
  man.position.set(0, 0.78, 0); back.add(man);
  hair(head, 0x2a1a0c, true); tricorne(head, 0x111111, 0xa33a2c);
  hold(arms[1], 1.9); arms[1].add(box(0.02, 0.5, 0.04, 0xd8dde2, 0.02, -0.6, 0)); arms[1].add(box(0.06, 0.03, 0.1, W.gold, 0.03, -0.33, 0));
  hold(arms[0], 0.9);
  finishFigure(man, { seed, weapon: 'sword' });
  man.userData.auto = false;
  bake(back);
  g.userData.name = 'Reiter';
  g.userData.parts = { horse, man };
  let dead = null;
  const ride = (t, gait) => {
    if (dead) {
      if (dead.t0 === null) dead.t0 = t;
      const k = Math.min(1, (t - dead.t0) / 1.2), e = k * k;
      g.rotation.x = (Math.PI / 2 - 0.1) * e; horse.userData.idle(0); man.userData.idle(t); return;
    }
    horse.userData[gait](t);
    const bounce = gait === 'run' ? Math.abs(Math.sin(t * 11 + 0.6)) * 0.06 : gait === 'walk' ? Math.abs(Math.sin(t * 8)) * 0.02 : 0;
    man.userData.idle(t);
    man.position.y = 0.78 + bounce; man.rotation.z = gait === 'run' ? -0.15 - Math.sin(t * 11) * 0.05 : 0;
  };
  g.userData.walk = t => ride(t, 'walk');
  g.userData.run = t => ride(t, 'run');
  g.userData.idle = t => ride(t, 'idle');
  g.userData.attack = cb => man.userData.attack(cb);
  g.userData.shoot = () => false;
  g.userData.hit = () => man.userData.hit();
  g.userData.die = () => { dead ||= { t0: null }; };
  g.userData.revive = () => { dead = null; g.rotation.x = 0; };
  g.userData.auto ??= true;
  let next = null;
  g.userData.update = t => {
    if (g.userData.auto === false) return ride(t, 'idle');
    const k = Math.floor(t / 4) % 3, gait = k === 1 ? 'walk' : k === 2 ? 'run' : 'idle';
    next ??= t + 1; if (gait === 'run' && t >= next) { next = t + 1.6; man.userData.attack(); }
    ride(t, gait);
  };
  return g;
}

/* ---------- Kriegsmaschinen ---------- */
// API: fire(onRelease) startet einen Schuss; onRelease(weltPos, richtung) im Moment, in dem das Geschoss losfliegt.
// Gibt false zurück, solange die Maschine nachlädt. Ohne Spielsteuerung (auto !== false) feuern sie zur Vorführung selbst
// und werfen ein Vorführ-Geschoss.

const wheel = (r, x, z) => { const w = cyl(r, r, 0.07, W.dark, 12, x, r, z); w.rotation.x = Math.PI / 2; return w; };
const scaleOf = g => g.getWorldScale(new THREE.Vector3()).x;
const machine = (g, step, fireNow, demo) => {
  let pending = null, t0 = null, cb = null, next = null;
  g.userData.auto ??= true;
  g.userData.fire = onRelease => { if (pending || t0 !== null) return false; pending = true; cb = onRelease || null; return true; };
  g.userData.busy = () => !!(pending || t0 !== null);
  g.userData.update = t => {
    if (g.userData.auto !== false) { next ??= t + 1.2; if (t >= next) { next = t + 4.2; g.userData.fire(demo); } }
    if (pending) { pending = false; t0 = t; }
    const a = t0 === null ? null : t - t0;
    const r = step(a, t, (pos, dir) => { const c = cb; cb = null; fireNow(pos, dir); c?.(pos, dir); });
    if (r === 'done') t0 = null;
  };
};
// Vorführ-Geschoss im Testraum: fliegt nach vorne und schlägt mit Staub auf
const demoLob = (g, kind, speed, up, size, trail = false) => (pos, dir) => {
  const fx = effectsFor(g); if (!fx) return;
  const s = scaleOf(g), v = dir.clone().setY(0).normalize().multiplyScalar(speed * s); v.y = up * s;
  fx.lob(kind, pos, v, { g: 9.8 * s, size: size * s, life: 4, floor: pos.y - 0.6 * s, trail, onEnd: p => kind === 'rocket' ? fx.explode(p, 0.6 * s) : fx.dirt(p, 0.5 * s) });
};

export function createCatapult() {
  const g = new THREE.Group();
  const base = new THREE.Group(); g.add(base);
  for (const s of [-1, 1]) { base.add(box(1.5, 0.12, 0.12, W.mid, 0, 0.3, s * 0.35)); base.add(wheel(0.24, 0.55, s * 0.46)); base.add(wheel(0.24, -0.55, s * 0.46)); }
  for (const x of [-0.6, 0, 0.6]) base.add(box(0.1, 0.1, 0.82, W.mid, x, 0.32, 0));
  // A-Gestell
  for (const s of [-1, 1]) { for (const d of [-1, 1]) { const p = box(0.08, 0.95, 0.08, W.dark, d * 0.22, 0.75, s * 0.32); p.rotation.z = -d * 0.35; base.add(p); } }
  base.add(box(0.1, 0.1, 0.8, W.dark, 0, 1.18, 0));
  // Wurfarm mit Löffel und Stein
  const arm = new THREE.Group(); arm.position.set(0, 0.4, 0); base.add(arm);
  arm.add(box(1.4, 0.09, 0.09, W.pale, -0.35, 0, 0));
  const cup = cyl(0.14, 0.09, 0.1, W.dark, 8, -1.02, 0.05, 0); arm.add(cup);
  const stone = mesh(new THREE.DodecahedronGeometry(0.11), W.stone); stone.position.set(-1.02, 0.16, 0); arm.add(stone);
  arm.rotation.z = 0.2;
  // Torsionsbündel
  const tor = cyl(0.12, 0.12, 0.62, W.rope, 8, 0, 0.4, 0); tor.rotation.x = Math.PI / 2; base.add(tor);
  base.add(rope([V(-0.9, 0.35, 0), V(0.3, 0.32, 0)], 0.015));
  for (let i = 0; i < 4; i++) { const s = mesh(new THREE.DodecahedronGeometry(0.1), W.stone2); s.position.set(0.85 + (i % 2) * 0.18, 0.1 + (i > 1 ? 0.15 : 0), 0.15 * (i % 3 - 1)); base.add(s); }
  arm.userData.noBake = true; stone.userData.noBake = true;
  g.userData.name = 'Katapult';
  const rest = 0.2, top = -1.45;
  // Schuss: Arm schnellt hoch (0,18 s), Stein fliegt bei ~ -1,1 los, Arm prallt an den Querbalken, Gestell ruckt, dann langsames Spannen
  machine(g, (a, t, release) => {
    if (a === null) { arm.rotation.z = rest + Math.sin(t * 1.3) * 0.005; stone.visible = true; base.rotation.z = 0; return; }
    if (a < 0.18) { const k = a / 0.18; arm.rotation.z = rest + (top - rest) * k * k; }
    // Stein löst sich, sobald der Arm fast senkrecht steht (auch bei großen Bildsprüngen genau einmal)
    if (stone.visible && (a >= 0.18 || arm.rotation.z < -1.05)) { if (a >= 0.18) arm.rotation.z = -1.1; stone.visible = false; g.updateMatrixWorld(true); release(stone.getWorldPosition(new THREE.Vector3()), new THREE.Vector3(1, 0.4, 0).transformDirection(g.matrixWorld)); }
    if (a < 0.18) return;
    if (a < 0.6) { const k = (a - 0.18) / 0.42; arm.rotation.z = top + Math.sin(k * Math.PI * 2.5) * 0.12 * (1 - k); base.rotation.z = Math.sin(k * Math.PI * 2) * 0.04 * (1 - k); stone.visible = false; }
    else if (a < 2.6) { const k = smooth((a - 0.6) / 2.0); arm.rotation.z = top + (rest - top) * k; base.rotation.z = 0; }
    else { stone.visible = true; arm.rotation.z = rest; return 'done'; }
  }, (pos) => effectsFor(g)?.puff(pos, 0.4 * scaleOf(g), { n: 2, color: 0xb89e78, life: 1 }), demoLob(g, 'stone', 5.5, 5.5, 0.22));
  bake(base);
  return g;
}
export function createMortar() {
  const g = new THREE.Group();
  const bed = new THREE.Group(); g.add(bed);
  bed.add(box(1.0, 0.16, 0.9, W.mid, 0, 0.08, 0));
  for (const s of [-1, 1]) bed.add(box(0.8, 0.3, 0.1, W.dark, 0, 0.3, s * 0.3));
  const prof = [V(0, -0.25, 0), V(0.26, -0.25, 0), V(0.3, -0.1, 0), V(0.28, 0.2, 0), V(0.32, 0.26, 0), V(0.32, 0.32, 0), V(0.22, 0.32, 0), V(0.2, 0.0, 0)].map(p => new THREE.Vector2(p.x, p.y + 0.25));
  const tube = new THREE.Group(); tube.position.set(0, 0.32, 0); tube.rotation.z = -0.65; bed.add(tube);
  tube.add(mesh(new THREE.LatheGeometry(prof, 14), W.iron));
  const mz = new THREE.Object3D(); mz.position.set(0, 0.6, 0); tube.add(mz);
  const tr = cyl(0.07, 0.07, 0.75, W.iron, 8, 0, 0.42, 0); tr.rotation.x = Math.PI / 2; bed.add(tr);
  for (let i = 0; i < 5; i++) { const b = mesh(new THREE.SphereGeometry(0.11, 8, 6), 0x1a1a1e); b.position.set(-0.6 + (i % 2) * 0.22, 0.11 + (i > 2 ? 0.17 : 0), -0.25 + (i % 3) * 0.22); g.add(b); }
  const k = createBarrel(0x4a3424, 0.7); k.position.set(0.65, 0, -0.35); g.add(k);
  const sm = smoke(5, 1.2, 0.12); sm.position.set(0.25, 0.85, 0); g.add(sm);
  tube.userData.noBake = true;
  g.userData.name = 'Belagerungsmörser';
  // Schuss: großes Mündungsfeuer, Rohr stößt zurück, ganzer Mörser hüpft, Rauch
  machine(g, (a, t, release) => {
    if (a === null) { tube.position.set(0, 0.32, 0); bed.position.y = 0; return; }
    if (a < 0.05) { /* Lunte */ }
    else if (!tube.userData.shot) {
      tube.userData.shot = true; g.updateMatrixWorld(true);
      const dir = new THREE.Vector3(0, 1, 0).transformDirection(tube.matrixWorld);
      release(mz.getWorldPosition(new THREE.Vector3()), dir);
    }
    const r = Math.max(0, a - 0.05);
    tube.position.set(-Math.exp(-r * 6) * Math.sin(Math.min(1, r / 0.04) * Math.PI / 2) * 0.12, 0.32 - Math.exp(-r * 6) * 0.05, 0);
    bed.position.y = r < 0.25 ? Math.sin(r / 0.25 * Math.PI) * 0.05 : 0;
    if (a > 1.8) { tube.userData.shot = false; return 'done'; }
  }, (pos, dir) => effectsFor(g)?.muzzle(pos, dir, 1.1 * scaleOf(g)), demoLob(g, 'ball', 2.2, 8, 0.2));
  return collectUpdates(g);
}
export function createRocketCart() {
  // Brandraketen-Gestell: Karren mit Abschussrohren, verschießt brennende Raketen
  const g = new THREE.Group();
  g.add(box(1.2, 0.1, 0.7, W.mid, 0, 0.36, 0));
  for (const s of [-1, 1]) { g.add(wheel(0.28, 0.25, s * 0.42)); }
  g.add(box(0.8, 0.07, 0.07, W.dark, 0.95, 0.3, 0));
  const rack = new THREE.Group(); rack.position.set(-0.1, 0.5, 0); rack.rotation.z = 0.55; g.add(rack);
  rack.add(box(0.9, 0.06, 0.62, W.dark, 0, 0, 0));
  const tips = [];
  for (let i = 0; i < 3; i++) for (let k = 0; k < 4; k++) {
    const tube = cyl(0.045, 0.045, 0.85, 0x5a4632, 6, 0, 0.08 + i * 0.1, -0.22 + k * 0.15); tube.rotation.z = Math.PI / 2; rack.add(tube);
    const tip = mesh(new THREE.ConeGeometry(0.045, 0.12, 6), 0xa33a2c); tip.rotation.z = -Math.PI / 2; tip.position.set(0.48, 0.08 + i * 0.1, -0.22 + k * 0.15); tip.userData.noBake = true; rack.add(tip); tips.push(tip);
  }
  for (const s of [-1, 1]) { const st = box(0.06, 0.45, 0.06, W.dark, 0.3, 0.6, s * 0.3); g.add(st); }
  g.add(fire(-0.5, 0.42, 0.25, 0.6));
  g.userData.name = 'Brandraketen-Gestell';
  rack.userData.noBake = true;
  bake(rack); bake(g);
  // Schuss: eine Rakete zündet (Funken am Rohrende), fliegt aus dem Rohr; Gestell wackelt. Nach 12 Raketen wird nachgeladen.
  let n = 0;
  machine(g, (a, t, release) => {
    if (a === null) { rack.rotation.z = 0.55; return; }
    const tip = tips[n % tips.length];
    if (a < 0.25) { if (Math.random() < 0.5) { g.updateMatrixWorld(true); effectsFor(g)?.spark(tip.getWorldPosition(new THREE.Vector3()).add(new THREE.Vector3(-0.4, -0.2, 0).transformDirection(rack.matrixWorld).multiplyScalar(scaleOf(g))), 0.6 * scaleOf(g), 0xffd060); } }
    else if (tip.visible) {
      tip.visible = false; g.updateMatrixWorld(true);
      release(tip.getWorldPosition(new THREE.Vector3()), new THREE.Vector3(1, 0, 0).transformDirection(rack.matrixWorld));
      n++; if (n % tips.length === 0) setTimeout(() => tips.forEach(x => { x.visible = true; }), 2500);
    }
    rack.rotation.z = 0.55 + (a > 0.25 && a < 0.6 ? Math.sin((a - 0.25) / 0.35 * Math.PI * 3) * 0.03 : 0);
    if (a > 0.7) return 'done';
  }, (pos, dir) => { const fx = effectsFor(g); fx?.puff(pos, 0.5 * scaleOf(g), { n: 3, color: 0xbab4aa, life: 1.4 }); fx?.spark(pos, 0.8 * scaleOf(g), 0xffc040); },
  demoLob(g, 'rocket', 8, 3.5, 0.3, true));
  return collectUpdates(g);
}

/* ---------- Gruppenaufstellungen (Testraum) ---------- */

export function createVillagerGroup() {
  const g = new THREE.Group();
  VILLAGER_KINDS.forEach((k, i) => { const v = createVillager(k, i + 1); v.position.set((i % 3) * 0.55 - 0.55, 0, Math.floor(i / 3) * 0.6 - 0.3); v.rotation.y = -Math.PI / 2 + (i - 2) * 0.2; g.add(v); });
  g.userData.name = 'Dorfbevölkerung';
  return collectUpdates(g);
}
export function createArmyGroup() {
  const g = new THREE.Group();
  SOLDIER_KINDS.forEach((k, i) => { const v = createSoldier(k, i + 1); v.position.set((i % 3) * 0.55 - 0.55, 0, Math.floor(i / 3) * 0.6 - 0.3); v.rotation.y = -Math.PI / 2; g.add(v); });
  g.userData.name = 'Piratenheer';
  return collectUpdates(g);
}
export const VILLAGER_NAMES = { fischer: 'Fischer', marktfrau: 'Marktfrau', schmied: 'Schmied', haendler: 'Händler', kind: 'Kind', koechin: 'Köchin' };
export const SOLDIER_NAMES = { entermann: 'Entermann (Säbel)', musketier: 'Musketier', kanonier: 'Kanonier', offizier: 'Offizier', fahnentraeger: 'Fahnenträger' };
