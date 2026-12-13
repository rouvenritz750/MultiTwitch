// Figuren: Dorfbewohner, Truppen der Piraten, Pferd & Reiter und Kriegsmaschinen.
// Maßstab wie die Piratenfigur in kit.js (≈ 0,95 Einheiten ≈ 1,8 m), Blickrichtung +x.
import * as THREE from 'three';
import { mesh, box, cyl, W, rng, createBarrel, createCrate, createSack, rope, fire, smoke, collectUpdates, bake } from './kit.js';

const V = (x, y, z) => new THREE.Vector3(x, y, z);

/* ---------- Grundfigur ---------- */

// Baukasten-Mensch: Beine, Rumpf, Arme, Kopf als Gruppen, damit Zubehör angehängt und animiert werden kann
function body({ shirt = 0xe9e2d0, pants = 0x3b3f4a, skin = W.skin, boots = 0x1f1712, dress = null, coat = null, belt = 0x2b1a0e, scale = 1 } = {}) {
  const g = new THREE.Group(), legs = [], arms = [];
  for (const s of [-1, 1]) {
    const hip = new THREE.Group(); hip.position.set(0, 0.42, s * 0.07); g.add(hip);
    hip.add(box(0.1, 0.36, 0.1, pants, 0, -0.18, 0));
    hip.add(box(0.13, 0.08, 0.11, boots, 0.02, -0.38, 0));
    legs.push(hip);
  }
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
  g.userData.walk = t => {
    legs.forEach((l, i) => l.rotation.z = Math.sin(t * 9 + i * Math.PI) * 0.5);
    arms.forEach((a, i) => { if (!a.userData.hold) a.rotation.z = Math.sin(t * 9 + i * Math.PI + Math.PI) * 0.4; });
  };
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
  return g;
}
export const VILLAGER_KINDS = ['fischer', 'marktfrau', 'schmied', 'haendler', 'kind', 'koechin'];

/* ---------- Truppen der Piraten ---------- */

export function createSoldier(kind = 'entermann', seed = 1) {
  let g;
  if (kind === 'entermann') {
    g = body({ shirt: 0xe9e2d0, pants: 0x3b3f4a });
    const { head, arms } = g.userData.parts;
    for (let i = 0; i < 3; i++) g.add(box(0.165, 0.03, 0.265, 0xa33a2c, 0, 0.5 + i * 0.09, 0));
    bandana(head, 0xa33a2c); head.add(box(0.02, 0.05, 0.05, 0x111111, 0.085, 0.02, 0.04));
    hold(arms[1], -1.3); // Säbel erhoben
    const blade = box(0.02, 0.42, 0.05, 0xd8dde2, 0.04, -0.55, 0); arms[1].add(blade);
    arms[1].add(box(0.06, 0.03, 0.1, W.gold, 0.04, -0.33, 0));
    hold(arms[0], -0.3); const pistol = box(0.14, 0.04, 0.04, W.dark, 0.1, -0.33, 0); arms[0].add(pistol);
    g.userData.name = 'Entermann';
  } else if (kind === 'musketier') {
    g = body({ shirt: 0xe9e2d0, pants: 0x2b2b30, coat: 0x5a3416 });
    const { head, arms } = g.userData.parts;
    hair(head, 0x2a1a0c); tricorne(head);
    g.add(box(0.175, 0.04, 0.05, 0x2b1a0e, 0, 0.6, 0)); g.children.at(-1).rotation.x = 0.75;
    hold(arms[0], -1.2); hold(arms[1], -1.0);
    const musket = new THREE.Group(); musket.position.set(0.18, 0.66, 0); musket.rotation.z = -0.05; g.add(musket);
    musket.add(box(0.85, 0.035, 0.035, 0x4a2f1a, 0.25, 0, 0)); musket.add(box(0.6, 0.025, 0.025, W.iron, 0.4, 0.025, 0)); musket.add(box(0.18, 0.07, 0.04, 0x4a2f1a, -0.13, -0.02, 0));
    g.userData.name = 'Musketier';
  } else if (kind === 'kanonier') {
    g = body({ shirt: 0x2f5f7a, pants: 0x3b3f4a });
    const { head, arms } = g.userData.parts;
    bandana(head, 0x2b2b30); head.add(box(0.06, 0.09, 0.17, 0x8a6a48, -0.03, -0.1, 0));
    hold(arms[1], -0.5); const rammer = cyl(0.02, 0.02, 1.2, W.pale, 5, 0.05, -0.1, 0); arms[1].add(rammer);
    const sponge = cyl(0.05, 0.05, 0.12, 0x3a2a1c, 6, 0.05, 0.5, 0); arms[1].add(sponge);
    g.userData.name = 'Kanonier';
  } else if (kind === 'offizier') {
    g = body({ shirt: 0xf4ecd8, pants: 0x1f1a17, coat: 0x7d2a22, boots: 0x111111 });
    const { head, arms } = g.userData.parts;
    hair(head, 0x111111, true); tricorne(head, 0x111111, W.gold);
    const feather = box(0.02, 0.22, 0.03, 0xf4ecd8, -0.06, 0.22, 0.06); feather.rotation.z = 0.5; head.add(feather);
    for (let i = 0; i < 4; i++) g.add(box(0.02, 0.02, 0.02, W.gold, 0.09, 0.48 + i * 0.07, 0.06));
    for (const s of [-1, 1]) g.add(box(0.08, 0.03, 0.06, W.gold, 0, 0.73, s * 0.15));
    hold(arms[1], -2.2); const sw = box(0.02, 0.45, 0.04, 0xd8dde2, 0.02, -0.55, 0); arms[1].add(sw);
    g.userData.name = 'Offizier';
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
    collectUpdates(g);
  }
  return g;
}
export const SOLDIER_KINDS = ['entermann', 'musketier', 'kanonier', 'offizier', 'fahnentraeger'];

/* ---------- Pferd & Reiter ---------- */

export function createHorse(color = 0x6b4426) {
  const g = new THREE.Group(), legs = [];
  const dark = new THREE.Color(color).multiplyScalar(0.6).getHex();
  g.add(box(0.95, 0.4, 0.34, color, 0, 0.88, 0));                 // Rumpf
  g.add(box(0.3, 0.36, 0.3, color, 0.42, 0.95, 0));                // Brust
  const neck = box(0.22, 0.5, 0.2, color, 0.62, 1.2, 0); neck.rotation.z = -0.55; g.add(neck);
  const head = new THREE.Group(); head.position.set(0.85, 1.42, 0); head.rotation.z = -0.9; g.add(head);
  head.add(box(0.18, 0.42, 0.17, color, 0, 0.05, 0)); head.add(box(0.15, 0.12, 0.15, dark, 0, 0.28, 0));
  for (const s of [-1, 1]) head.add(box(0.04, 0.1, 0.04, color, -0.07, -0.18, s * 0.06));
  for (const s of [-1, 1]) head.add(box(0.03, 0.03, 0.02, 0x111111, 0.07, -0.02, s * 0.085));
  g.add(box(0.06, 0.42, 0.05, 0x2a1a0c, 0.55, 1.28, 0)); g.children.at(-1).rotation.z = -0.55;    // Mähne
  const tail = box(0.06, 0.45, 0.08, 0x2a1a0c, -0.52, 0.8, 0); tail.rotation.z = 0.35; g.add(tail);
  for (const [x, z] of [[0.36, 0.11], [0.36, -0.11], [-0.36, 0.11], [-0.36, -0.11]]) {
    const leg = new THREE.Group(); leg.position.set(x, 0.72, z); g.add(leg);
    leg.add(box(0.1, 0.45, 0.1, color, 0, -0.22, 0)); leg.add(box(0.08, 0.25, 0.08, color, 0, -0.55, 0)); leg.add(box(0.1, 0.06, 0.1, 0x1f1712, 0, -0.69, 0));
    legs.push(leg);
  }
  g.userData.name = 'Pferd';
  g.userData.walk = t => { legs.forEach((l, i) => l.rotation.z = Math.sin(t * 8 + (i === 0 || i === 3 ? 0 : Math.PI)) * 0.4); head.rotation.z = -0.9 + Math.sin(t * 8) * 0.05; tail.rotation.z = 0.35 + Math.sin(t * 5) * 0.1; };
  return g;
}
export function createRider(seed = 1) {
  const g = new THREE.Group();
  const horse = createHorse([0x6b4426, 0x2a1d14, 0x8a6a48][seed % 3]); g.add(horse);
  // Sattel und Satteldecke
  g.add(box(0.4, 0.06, 0.42, 0xa33a2c, 0, 1.1, 0)); g.add(box(0.3, 0.1, 0.3, 0x3a2414, 0, 1.15, 0));
  const man = body({ shirt: 0xe9e2d0, pants: 0x2b2b30, coat: 0x2a2a3a });
  const { legs, head, arms } = man.userData.parts;
  legs.forEach((l, i) => { l.rotation.x = (i ? 1 : -1) * 0.9; });
  man.position.set(0, 0.78, 0); g.add(man);
  hair(head, 0x2a1a0c, true); tricorne(head, 0x111111, 0xa33a2c);
  hold(arms[1], -2.0); arms[1].add(box(0.02, 0.5, 0.04, 0xd8dde2, 0.02, -0.6, 0));
  g.userData.name = 'Reiter';
  g.userData.walk = t => { horse.userData.walk(t); g.position.y = Math.abs(Math.sin(t * 8)) * 0.04; };
  return g;
}

/* ---------- Kriegsmaschinen ---------- */

const wheel = (r, x, z) => { const w = cyl(r, r, 0.07, W.dark, 12, x, r, z); w.rotation.x = Math.PI / 2; return w; };

export function createCatapult() {
  const g = new THREE.Group();
  for (const s of [-1, 1]) { g.add(box(1.5, 0.12, 0.12, W.mid, 0, 0.3, s * 0.35)); g.add(wheel(0.24, 0.55, s * 0.46)); g.add(wheel(0.24, -0.55, s * 0.46)); }
  for (const x of [-0.6, 0, 0.6]) g.add(box(0.1, 0.1, 0.82, W.mid, x, 0.32, 0));
  // A-Gestell
  for (const s of [-1, 1]) { for (const d of [-1, 1]) { const p = box(0.08, 0.95, 0.08, W.dark, d * 0.22, 0.75, s * 0.32); p.rotation.z = -d * 0.35; g.add(p); } }
  g.add(box(0.1, 0.1, 0.8, W.dark, 0, 1.18, 0));
  // Wurfarm mit Löffel und Stein
  const arm = new THREE.Group(); arm.position.set(0, 0.4, 0); g.add(arm);
  arm.add(box(1.4, 0.09, 0.09, W.pale, -0.35, 0, 0));
  const cup = cyl(0.14, 0.09, 0.1, W.dark, 8, -1.02, 0.05, 0); arm.add(cup);
  const stone = mesh(new THREE.DodecahedronGeometry(0.11), W.stone); stone.position.set(-1.02, 0.16, 0); arm.add(stone);
  arm.rotation.z = 0.2;
  // Torsionsbündel
  const tor = cyl(0.12, 0.12, 0.62, W.rope, 8, 0, 0.4, 0); tor.rotation.x = Math.PI / 2; g.add(tor);
  g.add(rope([V(-0.9, 0.35, 0), V(0.3, 0.32, 0)], 0.015));
  for (let i = 0; i < 4; i++) { const s = mesh(new THREE.DodecahedronGeometry(0.1), W.stone2); s.position.set(0.85 + (i % 2) * 0.18, 0.1 + (i > 1 ? 0.15 : 0), 0.15 * (i % 3 - 1)); g.add(s); }
  g.userData.name = 'Katapult';
  g.userData.update = t => { const k = (t * 0.4) % 1; arm.rotation.z = k < 0.15 ? 0.2 - k / 0.15 * 1.6 : -1.4 + (k - 0.15) / 0.85 * 1.6; stone.visible = k > 0.3; };
  return g;
}
export function createMortar() {
  const g = new THREE.Group();
  g.add(box(1.0, 0.16, 0.9, W.mid, 0, 0.08, 0));
  for (const s of [-1, 1]) g.add(box(0.8, 0.3, 0.1, W.dark, 0, 0.3, s * 0.3));
  const prof = [V(0, -0.25, 0), V(0.26, -0.25, 0), V(0.3, -0.1, 0), V(0.28, 0.2, 0), V(0.32, 0.26, 0), V(0.32, 0.32, 0), V(0.22, 0.32, 0), V(0.2, 0.0, 0)].map(p => new THREE.Vector2(p.x, p.y + 0.25));
  const barrel = mesh(new THREE.LatheGeometry(prof, 14), W.iron); barrel.position.set(0, 0.32, 0); barrel.rotation.z = -0.65; g.add(barrel);
  const tr = cyl(0.07, 0.07, 0.75, W.iron, 8, 0, 0.42, 0); tr.rotation.x = Math.PI / 2; g.add(tr);
  for (let i = 0; i < 5; i++) { const b = mesh(new THREE.SphereGeometry(0.11, 8, 6), 0x1a1a1e); b.position.set(-0.6 + (i % 2) * 0.22, 0.11 + (i > 2 ? 0.17 : 0), -0.25 + (i % 3) * 0.22); g.add(b); }
  const k = createBarrel(0x4a3424, 0.7); k.position.set(0.65, 0, -0.35); g.add(k);
  const sm = smoke(5, 1.2, 0.12); sm.position.set(0.25, 0.85, 0); g.add(sm);
  g.userData.name = 'Belagerungsmörser';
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
    const tip = mesh(new THREE.ConeGeometry(0.045, 0.12, 6), 0xa33a2c); tip.rotation.z = -Math.PI / 2; tip.position.set(0.48, 0.08 + i * 0.1, -0.22 + k * 0.15); rack.add(tip); tips.push(tip);
  }
  for (const s of [-1, 1]) { const st = box(0.06, 0.45, 0.06, W.dark, 0.3, 0.6, s * 0.3); g.add(st); }
  g.add(fire(-0.5, 0.42, 0.25, 0.6));
  g.userData.name = 'Brandraketen-Gestell';
  return collectUpdates(g);
}

/* ---------- Gruppenaufstellungen (Testraum) ---------- */

export function createVillagerGroup() {
  const g = new THREE.Group();
  VILLAGER_KINDS.forEach((k, i) => { const v = createVillager(k, i + 1); v.position.set((i % 3) * 0.55 - 0.55, 0, Math.floor(i / 3) * 0.6 - 0.3); v.rotation.y = -Math.PI / 2 + (i - 2) * 0.2; g.add(v); });
  g.userData.name = 'Dorfbevölkerung';
  return g;
}
export function createArmyGroup() {
  const g = new THREE.Group();
  SOLDIER_KINDS.forEach((k, i) => { const v = createSoldier(k, i + 1); v.position.set((i % 3) * 0.55 - 0.55, 0, Math.floor(i / 3) * 0.6 - 0.3); v.rotation.y = -Math.PI / 2; g.add(v); });
  g.userData.name = 'Piratenheer';
  return collectUpdates(g);
}
export const VILLAGER_NAMES = { fischer: 'Fischer', marktfrau: 'Marktfrau', schmied: 'Schmied', haendler: 'Händler', kind: 'Kind', koechin: 'Köchin' };
export const SOLDIER_NAMES = { entermann: 'Entermann (Säbel)', musketier: 'Musketier', kanonier: 'Kanonier', offizier: 'Offizier', fahnentraeger: 'Fahnenträger' };
