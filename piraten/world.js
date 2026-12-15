// Welt: Inseln, Bodenhöhe, abbaubare Rohstoffe (Treffer, Umfallen, Nachwachsen) und Tag/Nacht.
import * as THREE from 'three';
import { G } from './ctx.js';
import { createIsland, createSky, addLights, ISLAND, islandShape, islandHeight, rng } from '../shared/models.js';
import { ISLES, createOuterIsland, outerShape, outerHeight } from '../shared/islands.js';
import { createLighthouse, createDock } from '../shared/buildings.js';
import { createNavyFort, createNavyFrigate, createShipOfLine } from '../shared/navy.js';
import { createGrass, createFern } from '../shared/nature.js';
import { effectsFor } from '../shared/anim.js';
import { NODES } from './data.js';
import { createNode } from './models.js';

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

  // Ziergras (nicht abbaubar) für etwas mehr Leben auf den Wiesen
  const r = rng(77);
  for (let i = 0; i < 70; i++) {
    const a = r() * 6.28, d = r() * ISLAND.reach, x = Math.cos(a) * d, z = Math.sin(a) * d;
    const t = islandShape(x, z), h = islandHeight(x, z);
    if (t < 0.08 || h > 5 || h < 0.9) continue;
    const o = i % 3 ? createGrass(900 + i, 0.3) : createFern(950 + i, 0.4); o.position.set(x, h - 0.02, z); o.rotation.y = r() * 6; home.add(o);
  }
  spawnNodes();
  setupNight();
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
