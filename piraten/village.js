// Dorf: Bauplätze, Gebäude (Platzieren mit Vorschau, Ausbau, Abriss), Bewohner bei der Arbeit, Dorfstufen.
import * as THREE from 'three';
import { G } from './ctx.js';
import { buildCells, ISLAND } from '../shared/models.js';
import { BUILDINGS } from '../shared/catalog.js';
import { createPirate } from '../shared/kit.js';
import { createVillager } from '../shared/people.js';
import { BUILDS, NODES } from './data.js';
import { HOUSE, TIERS } from './progress.js';
import { VILLAGE_MODELS } from './models.js';
import { groundAt, hitNode, refreshNodes, isNight } from './world.js';

const CELL = ISLAND.cell, Y = ISLAND.plateau;
export const cells = buildCells();
const cellKey = (i, j) => i + ',' + j;
const cellMap = new Map(cells.map(c => [cellKey(c.i, c.j), c]));
const sizeOf = type => BUILDS[type]?.size || 1;
const offs = n => -Math.floor((n - 1) / 2);
export function footprint(type, i, j) {
  const n = sizeOf(type), o = offs(n), out = [];
  for (let a = 0; a < n; a++) for (let b = 0; b < n; b++) out.push([i + o + a, j + o + b]);
  return out;
}
export function centerOf(type, i, j) {
  const n = sizeOf(type), o = offs(n);
  return new THREE.Vector3((i + o + (n - 1) / 2) * CELL, Y, (j + o + (n - 1) / 2) * CELL);
}
let occupied = new Map();
const reindex = () => { occupied = new Map(G.state.buildings.flatMap(b => footprint(b.type, b.i, b.j).map(([i, j]) => [cellKey(i, j), b]))); };

export const modelKey = b => BUILDS[b.type].house ? HOUSE[b.lvl || 0].model : (b.type === 'lager' && G.state.tier >= 4 ? 'kontor' : BUILDS[b.type].model);
export const makeModel = key => (VILLAGE_MODELS[key] || BUILDINGS[key])();
export const nameOf = b => BUILDS[b.type].house ? HOUSE[b.lvl || 0].name : BUILDS[b.type].name;

/* ---------- Gebäude in der Szene ---------- */

const objects = new Map(); // id -> { b, group, top, r, born, key }
export const buildingObj = id => objects.get(id);
export const allObjects = () => objects;
function bounds(obj) {
  obj.updateMatrixWorld(true);
  const bb = new THREE.Box3();
  obj.traverse(o => { if (o.isMesh && !o.userData.noBounds && !o.parent?.userData.noBounds) { o.geometry.computeBoundingBox(); bb.union(o.geometry.boundingBox.clone().applyMatrix4(o.matrixWorld)); } });
  return bb;
}
export function spawn(b, pop = false) {
  const key = modelKey(b), group = makeModel(key), c = centerOf(b.type, b.i, b.j);
  group.position.copy(c); group.rotation.y = (b.rot || 0) * Math.PI / 2;
  group.traverse(o => { o.userData.bid = b.id; });
  G.scene.add(group);
  const top = bounds(group).max.y;
  objects.set(b.id, { b, group, top, r: sizeOf(b.type) * 1.25, born: pop ? performance.now() : 0, key });
}
export function despawn(id) { const o = objects.get(id); if (o) { G.scene.remove(o.group); objects.delete(id); } }
export function respawn(b) { despawn(b.id); spawn(b, true); }
export function loadBuildings() {
  objects.forEach((o, id) => despawn(id));
  reindex();
  G.state.buildings.forEach(b => spawn(b));
  workers.splice(0).forEach(w => G.scene.remove(w.fig));
}
export function animateBuildings(t) {
  const now = performance.now();
  objects.forEach(o => {
    if (o.born) {
      const age = (now - o.born) / 450;
      if (age < 1) o.group.scale.setScalar(0.4 + 0.6 * (1 - (1 - age) ** 3) + Math.sin(age * Math.PI) * 0.12);
      else { o.group.scale.setScalar(1); o.born = 0; }
    }
    o.group.userData.update?.(t);
  });
}
// Liegt ein Punkt unter einem Gebäude? (Rohstoffe wachsen dort nicht nach)
export function blockedAt(x, z, isl) {
  if (isl !== 0) return false;
  for (const o of objects.values()) {
    const n = sizeOf(o.b.type) * CELL / 2 + 0.3, c = o.group.position;
    if (Math.abs(x - c.x) < n && Math.abs(z - c.z) < n) return true;
  }
  return false;
}
// Kollision der Spielfigur mit Gebäuden (Kreis)
export function pushOut(p, rad = 0.35) {
  for (const o of objects.values()) {
    const c = o.group.position, dx = p.x - c.x, dz = p.z - c.z, d = Math.hypot(dx, dz), R = o.r * (o.b.type === 'feuer' ? 0.45 : 0.85) + rad;
    if (d < R && d > 0.001) { p.x = c.x + dx / d * R; p.z = c.z + dz / d * R; }
  }
}
export const lager = () => G.state.buildings.find(b => b.type === 'lager');
export const lagerPos = () => { const l = lager(); return l ? centerOf('lager', l.i, l.j) : new THREE.Vector3(ISLAND.harbor.x, Y, ISLAND.harbor.z - 12); };
export const count = type => G.state.buildings.filter(b => b.type === type).length;
export const population = () => G.state.buildings.reduce((s, b) => s + (BUILDS[b.type].house ? HOUSE[b.lvl || 0].pop : 0), 0);
export const jobsTotal = () => G.state.buildings.reduce((s, b) => s + (BUILDS[b.type].workers || 0), 0);
// Stationen in der Nähe (für Rezepte)
export function stationNear(st, p, range = 6) {
  return G.state.buildings.some(b => BUILDS[b.type].station === st && centerOf(b.type, b.i, b.j).distanceTo(p.clone().setY(Y)) < range + sizeOf(b.type));
}
// Gebäude in Reichweite (für E)
export function buildingNear(p, range = 2.2) {
  let best = null, bd = 1e9;
  for (const o of objects.values()) {
    const d = Math.hypot(p.x - o.group.position.x, p.z - o.group.position.z) - o.r * 0.85;
    if (d < range && d < bd) { bd = d; best = o.b; }
  }
  return best;
}

/* ---------- Bauen mit Vorschau ---------- */

const ghostMat = new THREE.MeshBasicMaterial({ color: 0x55ff77, transparent: true, opacity: 0.45, depthWrite: false });
const hover = new THREE.Mesh(new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ color: 0x55ff77, transparent: true, opacity: 0.35, depthWrite: false }));
hover.visible = false;
export const build = { type: null, ghost: null, rot: 0, cell: null, ok: false, why: '' };
export function startBuild(type) {
  cancelBuild();
  if (!hover.parent) G.scene.add(hover);
  build.type = type; build.rot = 0;
  const g = makeModel(BUILDS[type].house ? 'tent' : BUILDS[type].model);
  g.traverse(o => { if (o.isMesh) { o.material = ghostMat; o.castShadow = false; } });
  g.userData.update = null;
  G.scene.add(g); build.ghost = g;
}
export function cancelBuild() {
  if (build.ghost) G.scene.remove(build.ghost);
  build.type = null; build.ghost = null; build.cell = null; hover.visible = false;
}
// Prüft, ob an Feld (i, j) gebaut werden darf. Liefert '' oder einen Grund
export function placeProblem(type, i, j) {
  const fp = footprint(type, i, j);
  for (const [a, b] of fp) { const k = cellKey(a, b); if (!cellMap.has(k)) return 'Hier ist kein ebener Bauplatz.'; if (occupied.has(k)) return 'Hier steht schon etwas.'; }
  const c = centerOf(type, i, j), n = sizeOf(type) * CELL / 2 + 0.2;
  const node = G.nodes.find(o => o.alive && o.isl === 0 && Math.abs(o.x - c.x) < n && Math.abs(o.z - c.z) < n);
  if (node) return `Erst abbauen: ${node.def.name}`;
  if (Math.hypot(G.player.pos.x - c.x, G.player.pos.z - c.z) < sizeOf(type) * 1.4) return 'Du stehst im Weg.';
  if (BUILDS[type].coast) {
    let water = false;
    for (let a = 0; a < 24 && !water; a++) for (const r of [n + 3, n + 6, n + 9]) { const x = c.x + Math.cos(a / 24 * 6.28) * r, z = c.z + Math.sin(a / 24 * 6.28) * r; if (groundAt(x, z) < -0.3) { water = true; break; } }
    if (!water) return 'Die Werft muss direkt am Wasser stehen.';
  }
  return '';
}
// Vorschau an der Stelle p (Mausposition auf dem Boden oder vor der Figur)
export function updateGhost(p) {
  if (!build.type) return;
  const n = sizeOf(build.type), o = offs(n);
  const i = Math.round(p.x / CELL - (o + (n - 1) / 2)), j = Math.round(p.z / CELL - (o + (n - 1) / 2));
  const c = centerOf(build.type, i, j);
  const far = Math.hypot(G.player.pos.x - c.x, G.player.pos.z - c.z) > 16;
  build.cell = { i, j };
  build.why = G.player.isl !== 0 ? 'Gebaut wird nur auf der Heimatinsel.' : far ? 'Zu weit weg – geh näher heran.' : placeProblem(build.type, i, j);
  build.ok = !build.why;
  build.ghost.position.set(c.x, Y + 0.02, c.z); build.ghost.rotation.y = build.rot * Math.PI / 2;
  build.ghost.visible = true;
  ghostMat.color.set(build.ok ? 0x55ff77 : 0xff5544);
  hover.visible = true; hover.position.set(c.x, Y + 0.06, c.z); hover.scale.set(n * CELL - 0.1, 1, n * CELL - 0.1);
  hover.material.color.set(build.ok ? 0x55ff77 : 0xff4433);
}
export function placeBuilding() {
  if (!build.type || !build.cell) return false;
  if (!build.ok) { G.msg(build.why || 'Hier geht es nicht.'); return false; }
  if (G.state.tier < BUILDS[build.type].tier) { G.msg(`${BUILDS[build.type].name}: ab Dorfstufe ${TIERS[BUILDS[build.type].tier].name}`); return false; }
  const type = build.type, cost = G.costOf(BUILDS[type].cost);
  if (!G.canPay(cost)) { G.msg('Dir fehlen Rohstoffe: ' + G.missingText(cost)); return false; }
  G.pay(cost);
  const b = { id: G.state.seq++, type, i: build.cell.i, j: build.cell.j, rot: build.rot, lvl: 0 };
  G.state.buildings.push(b); reindex(); spawn(b, true);
  refreshNodes();
  G.fx.play('poof', centerOf(type, b.i, b.j).setY(Y + 0.5), { scale: 0.8 + sizeOf(type) * 0.4 });
  G.gainXp(BUILDS[type].xp || 5, centerOf(type, b.i, b.j));
  G.msg(`${BUILDS[type].name} gebaut!` + (BUILDS[type].house ? ' Neue Bewohner ziehen ein.' : BUILDS[type].workers ? (freeWorkers() >= 0 ? '' : ' Es fehlen Bewohner: baue Zelte.') : ''));
  G.save();
  if (!G.keepBuilding || !G.canPay(G.costOf(BUILDS[type].cost))) cancelBuild();
  return true;
}
export function demolish(b) {
  if (b.type === 'lager') return;
  const cost = BUILDS[b.type].cost, back = {};
  for (const [k, v] of Object.entries(cost)) back[k] = Math.floor(v / 2);
  G.state.buildings.splice(G.state.buildings.indexOf(b), 1); reindex(); despawn(b.id);
  G.fx.play('poof', centerOf(b.type, b.i, b.j).setY(Y + 0.5), { scale: 1.4 });
  G.storeAdd(back);
  refreshNodes();
  G.msg(`${nameOf(b)} abgerissen. Die Hälfte der Rohstoffe liegt im Dorflager.`);
  G.save();
}
export function houseUpgrade(b) {
  const next = HOUSE[(b.lvl || 0) + 1];
  if (!next) return 'Höchste Stufe erreicht.';
  if (G.state.tier < next.tier) return `Braucht die Dorfstufe ${TIERS[next.tier].name}.`;
  if (next.skill && !G.has(next.skill)) return 'Braucht den Skill „Zimmerei“.';
  return '';
}
export function upgradeHouse(b) {
  const why = houseUpgrade(b), next = HOUSE[(b.lvl || 0) + 1];
  if (why) { G.msg(why); return; }
  const cost = G.costOf(next.cost);
  if (!G.canPay(cost)) { G.msg('Dir fehlen: ' + G.missingText(cost)); return; }
  G.pay(cost); b.lvl = (b.lvl || 0) + 1; respawn(b);
  G.fx.play('poof', centerOf(b.type, b.i, b.j).setY(Y + 0.5), { scale: 1.4 });
  G.gainXp(15 * b.lvl, centerOf(b.type, b.i, b.j));
  G.msg(`Ausgebaut: ${next.name} (${next.pop} Bewohner)`);
  G.save();
}

/* ---------- Dorfstufen ---------- */

export function tierProblems() {
  const next = TIERS[G.state.tier + 1]; if (!next) return null;
  const out = [];
  if (population() < next.pop) out.push(`${next.pop} Bewohner (jetzt ${population()})`);
  for (const k of next.need) if (!count(k)) out.push(BUILDS[k].name);
  return out;
}
export function tierUp() {
  const next = TIERS[G.state.tier + 1]; if (!next) return;
  const p = tierProblems(), cost = G.costOf(next.cost, true);
  if (p.length) { G.msg('Noch nötig: ' + p.join(', ')); return; }
  if (!G.canPay(cost)) { G.msg('Dir fehlen: ' + G.missingText(cost)); return; }
  G.pay(cost); G.state.tier++;
  const l = lager(); if (l && G.state.tier === 4) respawn(l);
  G.fx.play('confetti', lagerPos().setY(Y + 2), { scale: 0.8 });
  G.gainXp(50 * G.state.tier, lagerPos());
  G.msg(`🎉 Dein Dorf ist jetzt: ${next.name}! +1 Skillpunkt`, 4000);
  G.save();
}

/* ---------- Bewohner bei der Arbeit ---------- */

const workers = [];
export const freeWorkers = () => population() - jobsTotal();
const FIG = {
  holzfaeller: s => createPirate(s, { work: 'chop' }), steinbruch: s => createPirate(s, { work: 'hammer' }), mine: s => createPirate(s, { work: 'hammer' }),
  sammler: s => createVillager('marktfrau', s), fischer: s => createVillager('fischer', s),
};
let workT = 0, prodT = 0;
export function updateWorkers(dt, t) {
  // Arbeitsplätze in Baureihenfolge besetzen, solange Bewohner da sind
  if ((workT += dt) > 1) {
    workT = 0;
    let free = population();
    const want = [];
    for (const b of G.state.buildings) { const n = BUILDS[b.type].workers || 0; for (let k = 0; k < n; k++) if (free > 0) { free--; want.push(b.id + ':' + k); } }
    for (let i = workers.length - 1; i >= 0; i--) if (!want.includes(workers[i].key)) { G.scene.remove(workers[i].fig); workers.splice(i, 1); }
    for (const key of want) if (!workers.some(w => w.key === key)) {
      const [id] = key.split(':').map(Number), b = G.state.buildings.find(x => x.id === id), c = centerOf(b.type, b.i, b.j);
      const fig = FIG[b.type](id * 3 + workers.length); fig.userData.auto = false;
      fig.position.set(c.x + 1.6, Y, c.z + 1.6); G.scene.add(fig);
      workers.push({ key, b, fig, pos: fig.position, state: 'find', node: null, carry: null, t: 0, wait: 0 });
    }
  }
  const speed = (G.has('h2') ? 1.3 : 1) * (count('taverne') ? 1.2 : 1);
  for (const w of workers) stepWorker(w, dt * speed, t);
  // Taverne und Brennerei verarbeiten Vorräte im Dorflager
  if ((prodT += dt) > 15) {
    prodT = 0;
    const s = G.state.store;
    if (count('taverne') && (s.fisch || 0) > 0) { const n = Math.min(s.fisch, count('taverne') * 2); s.fisch -= n; s.bratfisch = (s.bratfisch || 0) + n; }
    if (count('brennerei') && (s.zuckerrohr || 0) >= 3) { s.zuckerrohr -= 3; s.rum = (s.rum || 0) + 1; }
  }
}
function walk(w, x, z, dt, sp = 1.9) {
  const dx = x - w.pos.x, dz = z - w.pos.z, d = Math.hypot(dx, dz);
  if (d < 0.1) return d;
  const step = Math.min(d, sp * dt), nx = w.pos.x + dx / d * step, nz = w.pos.z + dz / d * step;
  if (groundAt(nx, nz) < -0.45) return -1; // weiter geht es nicht (Wasser)
  w.pos.x = nx; w.pos.z = nz; w.pos.y = Math.max(groundAt(nx, nz), -0.3);
  w.fig.rotation.y = Math.atan2(-dz, dx);
  return d;
}
function stepWorker(w, dt, t) {
  const ud = w.fig.userData, job = BUILDS[w.b.type].job, home = centerOf(w.b.type, w.b.i, w.b.j);
  // nachts ruhen die Bewohner am Lager
  if (isNight() && !w.carry) {
    const L = lagerPos(), d = walk(w, L.x + 2 + (w.b.id % 3), L.z + 2 + (w.b.id % 2), dt);
    if (d > 0.2) ud.walk(t); else ud.idle(t);
    w.node = null; w.state = 'find';
    return;
  }
  if (w.state === 'find') {
    if ((w.wait -= dt) > 0) { ud.work(t); return; }
    const taken = new Set(workers.filter(o => o !== w && o.node).map(o => o.node));
    let best = null, bd = 34;
    for (const n of G.nodes) {
      if (!n.alive || n.isl !== 0 || !job.includes(n.type) || taken.has(n)) continue;
      const d = Math.hypot(n.x - home.x, n.z - home.z); if (d < bd) { bd = d; best = n; }
    }
    if (!best) { w.wait = 4; return; }
    w.node = best; w.state = 'go';
  }
  if (w.state === 'go') {
    const n = w.node;
    if (!n.alive) { w.state = 'find'; return; }
    const d = Math.hypot(n.x - w.pos.x, n.z - w.pos.z), stop = n.def.r + 0.8;
    if (d > stop) { const r = walk(w, n.x, n.z, dt); if (r === -1 && d < 6) { w.state = 'work'; w.t = 0; } else ud.walk(t); return; }
    w.state = 'work'; w.t = 0;
  }
  if (w.state === 'work') {
    const n = w.node;
    if (!n.alive) { w.state = w.carry ? 'back' : 'find'; return; }
    w.fig.rotation.y = Math.atan2(-(n.z - w.pos.z), n.x - w.pos.x);
    ud.work(t);
    if ((w.t += dt) > 1.6) {
      w.t = 0;
      const drops = hitNode(n, 1, w.pos);
      if (drops) { if (G.has('h3')) for (const k in drops) drops[k] *= 2; w.carry = drops; w.state = 'back'; w.node = null; }
    }
    return;
  }
  if (w.state === 'back') {
    const L = lagerPos(), d = walk(w, L.x + 1.2, L.z + 1.4, dt);
    if (d > 0.3 && d !== -1) { ud.walk(t); return; }
    G.storeAdd(w.carry, w.pos.clone().setY(w.pos.y + 1.2));
    w.carry = null; w.state = 'find';
  }
}
