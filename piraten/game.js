// Piraten-Imperium: Survival-Aufbauspiel auf der Low-Poly-Insel.
// Spielfigur in der dritten Person: Rohstoffe von Hand sammeln, Werkzeuge herstellen, Gebäude setzen,
// Bewohner arbeiten mit, Tag und Nacht mit Hunger und Nachtgegnern, Überfälle der Kronmarine, Fahrten zu anderen Inseln.
// Module: world.js (Welt, Rohstoffe, Tag/Nacht), village.js (Dorf), enemies.js (Gegner), sea.js (Schiff), ui.js (Oberfläche).
import * as THREE from 'three';
import { G } from './ctx.js';
import { ISLAND } from '../shared/models.js';
import { createFxLayer } from '../shared/fx.js';
import { createSack } from '../shared/kit.js';
import { effectsFor } from '../shared/anim.js';
import { ITEMS, NODES, BUILDS, DIFFS, TOOL_NAME, isTool, isFood } from './data.js';
import { SKILLS, TIERS, QUESTS } from './progress.js';
import { createPlayer, handTool } from './models.js';
import { buildWorld, groundAt, isleAt, hitNode, updateNodes, refreshNodes, updateDayNight, isNight, KRON, DAY_LEN } from './world.js';
import * as V from './village.js';
import { enemies, updateEnemies, nightSpawner, raidUpdate, towersUpdate, enemyInFront, damageEnemy } from './enemies.js';
import { placeShip, startVoyage, updateSea, sailing } from './sea.js';
import * as UI from './ui.js';
import { detectTouch, setTouchMode, initTouch, updateTouchHud } from './touch.js';

/* ---------- Spielstand ---------- */

const SAVE_KEY = 'piraten-survival-v2', VERSION = 2;
const fresh = diff => ({
  v: VERSION, diff, time: 0, inv: {}, store: {}, hp: 100, hunger: 100, pos: null, xp: 0, skills: [], tier: 1,
  buildings: [], seq: 1, nodes: {}, quest: 0, equip: null, ship: false, shipAt: 0, raid: null, sack: null, stats: {}, hideQuest: false,
});
function load() {
  try {
    const s = JSON.parse(localStorage.getItem(SAVE_KEY));
    if (!s || s.v !== VERSION || !Array.isArray(s.buildings)) return null;
    return { ...fresh(s.diff), ...s };
  } catch { return null; }
}
let lastSave = 0;
function save() {
  if (!G.state.diff) return;
  G.state.pos = { x: +G.player.pos.x.toFixed(2), z: +G.player.pos.z.toFixed(2), yaw: +G.player.yaw.toFixed(2) };
  try { localStorage.setItem(SAVE_KEY, JSON.stringify(G.state)); lastSave = performance.now(); } catch {}
}
const loaded = load();
G.state = loaded || fresh(null);

/* ---------- Regeln (für alle Module über G erreichbar) ---------- */

const S = () => G.state;
G.has = k => S().skills.includes(k);
G.diff = () => DIFFS[S().diff] || DIFFS.mittel;
G.xpAt = L => 50 * (L - 1) + 25 * (L - 1) * (L - 2);
G.level = () => { let L = 1; while (S().xp >= G.xpAt(L + 1)) L++; return L; };
G.freePoints = () => G.level() - 1 + (S().tier - 1) - S().skills.reduce((s, k) => s + (SKILLS[k]?.pts || 0), 0);
G.maxHp = () => 100 + (G.has('k1') ? 25 : 0);
G.have = k => Math.floor((S().inv[k] || 0) + (S().store[k] || 0));
// Kosten mit Rabatten: Handwerk (Gebäude), Schiffsbauer (Werft und Schiff); Dorfstufen ohne Rabatt
G.costOf = (cost, plain = false, ship = false) => {
  const k = plain ? 1 : (G.has('h1') ? 0.85 : 1) * (ship || cost === BUILDS.werft.cost ? (G.has('m1') ? 0.75 : 1) : 1);
  return Object.fromEntries(Object.entries(cost).map(([r, v]) => [r, Math.max(1, Math.round(v * k))]));
};
G.canPay = cost => Object.entries(cost).every(([k, v]) => G.have(k) >= v);
G.missingText = cost => Object.entries(cost).filter(([k, v]) => G.have(k) < v).map(([k, v]) => `${v - G.have(k)} ${ITEMS[k].name}`).join(', ');
G.pay = cost => {
  for (const [k, v] of Object.entries(cost)) {
    const fromInv = Math.min(v, S().inv[k] || 0);
    S().inv[k] = (S().inv[k] || 0) - fromInv; S().store[k] = (S().store[k] || 0) - (v - fromInv);
    if (S().inv[k] <= 0) delete S().inv[k]; if (S().store[k] <= 0) delete S().store[k];
  }
  G.changed();
};
const itemsHtml = items => Object.entries(items).map(([k, v]) => `+${v} ${UI.icon(k)}`).join(' ');
const itemsText = items => Object.entries(items).map(([k, v]) => `${v} ${ITEMS[k].name}`).join(', ');
G.give = (items, pos) => {
  if (!Object.keys(items).length) return;
  for (const [k, v] of Object.entries(items)) S().inv[k] = (S().inv[k] || 0) + v;
  if (pos) UI.floatText('+' + itemsText(items), pos, itemsHtml(items));
  G.changed();
};
G.storeAdd = (items, pos) => {
  for (const [k, v] of Object.entries(items)) S().store[k] = (S().store[k] || 0) + v;
  if (pos && pos.distanceTo(G.player.pos) < 25) UI.floatText('Lager +' + itemsText(items), pos, '🏠 ' + itemsHtml(items));
};
G.plunder = frac => {
  const lost = {};
  for (const [k, v] of Object.entries(S().store)) { const n = Math.floor(v * frac); if (n > 0) { S().store[k] -= n; lost[k] = n; } }
  return itemsText(lost);
};
G.gainXp = (n, pos) => {
  const L = G.level(); S().xp += n;
  if (pos) UI.floatText(`+${n} Ruhm`, pos.clone().setY(pos.y + 1.8), `+${n} <img class="ico" src="icons/ruhm.svg" alt="Ruhm">`);
  if (G.level() > L) { UI.message(`Stufe ${G.level()}! Neuer Skillpunkt (${G.k('K', 'Menü ☰')}: Skills)`, 3500); G.fx.play('confetti', G.player.pos.clone().setY(G.player.pos.y + 1.2), { scale: 0.3 }); }
};
G.msg = (t, ms) => UI.message(t, ms);
// Texte je nach Bedienung: G.k('Leertaste', 'Knopf ⚒')
G.k = (desk, touch) => G.touch ? touch : desk;
G.float = (t, p, h) => UI.floatText(t, p, h);
G.population = V.population;
G.lagerPos = V.lagerPos;
G.buildingObj = V.buildingObj;
G.blockedAt = V.blockedAt;
G.refreshNodes = refreshNodes;
G.ui = { lagerMode: false, bld: null };
let dirty = true;
G.changed = () => { dirty = true; };
G.save = save;
G.lightSources = () => {
  const out = [];
  if (S().inv.fackel > 0 && !G.player.sailing) out.push({ p: G.player.pos.clone().setY(G.player.pos.y + 1.3), k: 1.1, d: 15, player: true });
  for (const b of S().buildings) if (BUILDS[b.type].light) out.push({ p: V.centerOf(b.type, b.i, b.j).setY(ISLAND.plateau + 1.2), k: 1.2, d: 16 });
  return out;
};
G.arrived = isl => { G.player.isl = isl; UI.message(`Angekommen: ${G.isles[isl].def.name}. ${G.k('E', 'Benutzen')} am Steg: zurücksegeln.`, 3500); save(); };

/* ---------- Szene ---------- */

const canvas = document.getElementById('view');
setTouchMode(detectTouch());
// Handy/Tablet: Auflösung begrenzen (Desktop bleibt bei bis zu 2)
const MOBILE = G.touch;
const maxRatio = () => G.lowRes ? 1 : MOBILE ? 1.5 : 2;
const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' });
renderer.setPixelRatio(Math.min(devicePixelRatio, maxRatio()));
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFShadowMap;
renderer.toneMapping = THREE.ACESFilmicToneMapping;
const scene = new THREE.Scene();
const camera = new THREE.PerspectiveCamera(50, 1, 0.2, 1500);
Object.assign(G, { renderer, scene, camera });
G.fx = createFxLayer(scene);
buildWorld();
if (MOBILE) {
  // am Handy: kleinere Schattenkarte; hinter dem Nebel (endet bei 420) muss nichts mehr gezeichnet werden
  G.sun.shadow.mapSize.set(1024, 1024);
  camera.far = 480; camera.updateProjectionMatrix();
}

/* ---------- Spielfigur ---------- */

const P = G.player = { fig: createPlayer(), pos: new THREE.Vector3(), yaw: 0, dead: false, isl: 0, get sailing() { return sailing(); }, set sailing(v) {} };
P.pos = P.fig.position;
scene.add(P.fig);
function setEquip(k) {
  const hand = P.fig.userData.hand;
  hand.clear();
  if (k && S().inv[k] > 0) hand.add(handTool(k));
}
G.equip = k => { if (!S().inv[k]) return; S().equip = k; setEquip(k); G.changed(); };
G.eat = k => {
  if (!(S().inv[k] > 0) || !isFood(k) || P.dead) return;
  const it = ITEMS[k];
  if (S().hunger > 97 && S().hp >= G.maxHp() - 1) return UI.message('Du bist satt.');
  S().inv[k]--; if (!S().inv[k]) delete S().inv[k];
  S().hunger = Math.min(100, S().hunger + it.food);
  S().hp = Math.min(G.maxHp(), S().hp + (it.hp || 0) * (G.has('k3') ? 2 : 1));
  S().stats.eaten = (S().stats.eaten || 0) + 1;
  UI.floatText(`${it.name}: +${it.food} Hunger`, P.pos.clone().setY(P.pos.y + 1.3), `${UI.icon(k)} +${it.food}${it.hp ? ` ❤ +${it.hp * (G.has('k3') ? 2 : 1)}` : ''}`);
  G.changed();
};
function eatBest() {
  const foods = Object.keys(S().inv).filter(k => isFood(k) && S().inv[k] > 0);
  if (!foods.length) return UI.message('Du hast nichts zu essen. Beeren, Bananen und Kokosnüsse wachsen überall.');
  // bei wenig Leben zuerst Heilendes, sonst das, was am besten zum Hunger passt
  const need = 100 - S().hunger, lowHp = S().hp < G.maxHp() * 0.5;
  foods.sort((a, b) => lowHp ? (ITEMS[b].hp || 0) - (ITEMS[a].hp || 0) : Math.abs(ITEMS[a].food - need) - Math.abs(ITEMS[b].food - need));
  G.eat(foods[0]);
}
function bestTool(kind) {
  return Object.keys(S().inv).filter(k => S().inv[k] > 0 && ITEMS[k]?.tool === kind).sort((a, b) => ITEMS[b].tier - ITEMS[a].tier)[0] || null;
}
G.hurtPlayer = (dmg, from) => {
  if (P.dead || P.sailing) return;
  S().hp -= dmg;
  P.fig.userData.hit?.();
  if (from) { const d = P.pos.clone().sub(from).setY(0); if (d.lengthSq() > 0.0001) P.knock = d.normalize().multiplyScalar(4); }
  const h = document.getElementById('hurt'); h.classList.remove('on'); void h.offsetWidth; h.classList.add('on');
  UI.floatText(`−${Math.round(dmg)}`, P.pos.clone().setY(P.pos.y + 1.2), `<span class="dmg">−${Math.round(dmg)} ❤</span>`);
  if (S().hp <= 0) die();
  G.changed();
};

/* ---------- Sturz und Aufwachen im Dorf ---------- */

let sackObj = null;
function placeSack() {
  if (sackObj) { scene.remove(sackObj); sackObj = null; }
  const s = S().sack; if (!s) return;
  sackObj = new THREE.Group();
  const sk = createSack(); sk.scale.setScalar(2); sackObj.add(sk);
  const beam = new THREE.Mesh(new THREE.CylinderGeometry(0.12, 0.25, 6, 8, 1, true), new THREE.MeshBasicMaterial({ color: 0xffe07a, transparent: true, opacity: 0.35, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide }));
  beam.position.y = 3; sackObj.add(beam);
  sackObj.position.set(s.x, groundAt(s.x, s.z), s.z); scene.add(sackObj);
}
function die() {
  if (P.dead) return;
  P.dead = true; S().hp = 0;
  P.fig.userData.die?.();
  // ein Drittel jedes Stapels (ohne Werkzeuge) bleibt im Beutel am Unglücksort
  const lost = {};
  for (const [k, v] of Object.entries(S().inv)) if (!isTool(k)) { const n = Math.ceil(v / 3); if (n > 0) { lost[k] = n; S().inv[k] -= n; if (!S().inv[k]) delete S().inv[k]; } }
  if (Object.keys(lost).length) {
    const old = S().sack?.items || {};
    for (const [k, v] of Object.entries(old)) lost[k] = (lost[k] || 0) + v;
    S().sack = { x: P.pos.x, z: P.pos.z, items: lost };
  }
  placeSack(); UI.closeWins(); V.cancelBuild(); G.changed();
  setTimeout(() => UI.showDeath(itemsText(lost), respawn), 1800);
  save();
}
function respawn() {
  const L = V.lagerPos();
  P.pos.set(L.x, groundAt(L.x, L.z + 3), L.z + 3);
  P.dead = false; P.isl = 0; P.fig.userData.revive?.();
  S().hp = Math.round(G.maxHp() * 0.6); S().hunger = Math.max(S().hunger, 50);
  // war das Schiff anderswo, segelt die Mannschaft es heim
  if (S().shipAt && S().shipAt !== 0) { S().shipAt = 0; placeShip(); }
  for (const e of [...enemies]) if (e.kind !== 'marine' && Math.hypot(e.pos.x - P.pos.x, e.pos.z - P.pos.z) < 25) { e.fleeing = true; }
  UI.message('Du wachst im Dorf wieder auf.', 3000);
  save(); G.changed();
}

/* ---------- Kamera (dritte Person) ---------- */

const CAM_KEY = 'piraten-survival-kamera';
const cam = { yaw: 0, pitch: 0.42, dist: 8.5, target: new THREE.Vector3() };
try { const c = JSON.parse(localStorage.getItem(CAM_KEY)); if (c && isFinite(c.pitch) && isFinite(c.dist)) { cam.pitch = c.pitch; cam.dist = c.dist; } } catch {}
const PITCH = [0.05, 1.35], DIST = [3, 30];
let camSaveT = 0;
function placeCamera(dt) {
  const look = P.sailing ? P.fig.getWorldPosition(new THREE.Vector3()) : P.pos;
  const goal = new THREE.Vector3(look.x, look.y + 1.0, look.z);
  if (cam.target.lengthSq() === 0) cam.target.copy(goal);
  cam.target.lerp(goal, 1 - Math.exp(-dt * 10));
  const d = P.sailing ? Math.max(cam.dist, 16) : cam.dist;
  const t = cam.target, cp = Math.cos(cam.pitch);
  camera.position.set(t.x + Math.sin(cam.yaw) * cp * d, t.y + Math.sin(cam.pitch) * d, t.z + Math.cos(cam.yaw) * cp * d);
  const floor = Math.max(groundAt(camera.position.x, camera.position.z), 0.1) + 0.5;
  if (camera.position.y < floor) camera.position.y = floor;
  camera.lookAt(t);
  if ((camSaveT += dt) > 2) { camSaveT = 0; try { localStorage.setItem(CAM_KEY, JSON.stringify({ pitch: +cam.pitch.toFixed(3), dist: +cam.dist.toFixed(2) })); } catch {} }
}

/* ---------- Eingabe ---------- */

// Eingabezustand: Tastatur und Maus schreiben hier hinein, die Touch-Steuerung (touch.js) in `tin`
const input = { x: 0, y: 0, run: false, action: false };
const tin = { joy: false, x: 0, y: 0, run: false, action: false, buildAt: null };
const keys = new Set();
const typing = e => e.target.closest?.('input, textarea, select');
addEventListener('keydown', e => {
  if (typing(e) || !document.getElementById('diff').hidden) return;
  const k = e.key.toLowerCase();
  if (k === 'tab' || k === ' ') e.preventDefault();
  if (e.repeat && !['w', 'a', 's', 'd', 'arrowup', 'arrowdown', 'arrowleft', 'arrowright'].includes(k)) return;
  keys.add(k);
  if (k === 'escape') { if (V.build.type) V.cancelBuild(); else UI.closeWins(); }
  else if (k === 'i' || k === 'tab') { G.ui.lagerMode = false; UI.showWin('w-inv'); }
  else if (k === 'b') { if (V.build.type) V.cancelBuild(); else UI.showWin('w-build'); }
  else if (k === 'v') UI.showWin('w-village');
  else if (k === 'k') UI.showWin('w-skills');
  else if (k === 'h') document.getElementById('help').hidden = !document.getElementById('help').hidden;
  else if (k === 'e') interact();
  else if (k === 'f') eatBest();
  else if (k === 'r' && V.build.type) V.build.rot = (V.build.rot + 1) % 4;
  else if (/^[1-9]$/.test(k)) UI.useSlot(UI.hotbarItems()[+k - 1]);
});
addEventListener('keyup', e => keys.delete(e.key.toLowerCase()));
addEventListener('blur', () => { keys.clear(); input.action = false; tin.action = false; });
function readKeys() {
  const kd = (...a) => a.some(x => keys.has(x));
  input.x = (kd('d', 'arrowright') ? 1 : 0) - (kd('a', 'arrowleft') ? 1 : 0);
  input.y = (kd('w', 'arrowup') ? 1 : 0) - (kd('s', 'arrowdown') ? 1 : 0);
  input.run = kd('shift');
  if (tin.joy) { input.x = tin.x; input.y = tin.y; input.run = tin.run; }
  G.keepBuilding = kd('shift');
  input.action = kd(' ') || mouse.hold || tin.action;
}
// Maus: Ziehen dreht die Kamera, Klick baut ab / greift an / setzt Gebäude, Rad zoomt
const mouse = { down: null, drag: false, hold: false, ndc: new THREE.Vector2(), over: false };
canvas.addEventListener('contextmenu', e => e.preventDefault());
canvas.addEventListener('pointerdown', e => {
  if (e.pointerType === 'touch') return; // Finger: siehe touch.js
  canvas.setPointerCapture(e.pointerId);
  mouse.down = { x: e.clientX, y: e.clientY, b: e.button, t: performance.now(), lx: e.clientX, ly: e.clientY };
  mouse.drag = false;
});
canvas.addEventListener('pointermove', e => {
  if (e.pointerType === 'touch') return;
  mouse.ndc.set(e.clientX / innerWidth * 2 - 1, -(e.clientY / innerHeight) * 2 + 1); mouse.over = true;
  const d = mouse.down; if (!d) return;
  if (!mouse.drag && Math.hypot(e.clientX - d.x, e.clientY - d.y) > 6) { mouse.drag = true; mouse.hold = false; }
  if (mouse.drag) {
    cam.yaw -= (e.clientX - d.lx) * 0.007;
    cam.pitch = THREE.MathUtils.clamp(cam.pitch + (e.clientY - d.ly) * 0.005, ...PITCH);
  }
  d.lx = e.clientX; d.ly = e.clientY;
});
const endPointer = e => {
  if (e.pointerType === 'touch') return;
  const d = mouse.down; mouse.down = null; mouse.hold = false;
  if (!d || mouse.drag || e.type === 'pointercancel') return;
  if (d.b === 0) { if (V.build.type) V.placeBuilding(); else if (performance.now() - d.t < 350) clickAction(); }
};
canvas.addEventListener('pointerup', endPointer);
canvas.addEventListener('pointercancel', endPointer);
canvas.addEventListener('pointerleave', () => { mouse.over = false; });
canvas.addEventListener('wheel', e => { e.preventDefault(); cam.dist = THREE.MathUtils.clamp(cam.dist * Math.exp(e.deltaY * 0.0012), ...DIST); }, { passive: false });

/* ---------- Bewegung ---------- */

const fwd = new THREE.Vector3(), right = new THREE.Vector3(), mv = new THREE.Vector3();
function movePlayer(dt, t) {
  const ud = P.fig.userData;
  if (P.sailing) return;
  if (P.dead) { ud.update?.(t); ud.idle?.(t); return; }
  fwd.set(-Math.sin(cam.yaw), 0, -Math.cos(cam.yaw));
  right.set(Math.cos(cam.yaw), 0, -Math.sin(cam.yaw));
  mv.set(0, 0, 0).addScaledVector(fwd, input.y).addScaledVector(right, input.x);
  const moving = mv.lengthSq() > 0.01 && !UI.anyWin();
  const g0 = groundAt(P.pos.x, P.pos.z), wet = g0 < 0.15;
  const run = input.run && moving && S().hunger > 5;
  if (moving) {
    const amt = Math.min(1, mv.length()); // Joystick: wenig ausgeschlagen = langsamer gehen
    mv.normalize();
    const speed = (run ? 6 : 3.4 * Math.max(0.4, amt)) * (wet ? 0.6 : 1);
    const nx = P.pos.x + mv.x * speed * dt, nz = P.pos.z + mv.z * speed * dt;
    const tryMove = (x, z) => groundAt(x, z) > -0.75 && isleAt(x, z) !== KRON.id;
    if (tryMove(nx, nz)) { P.pos.x = nx; P.pos.z = nz; }
    else if (tryMove(nx, P.pos.z)) P.pos.x = nx;
    else if (tryMove(P.pos.x, nz)) P.pos.z = nz;
    const want = Math.atan2(-mv.z, mv.x);
    let d = want - P.yaw; d = Math.atan2(Math.sin(d), Math.cos(d));
    P.yaw += d * Math.min(1, dt * 12);
  }
  if (P.knock) { P.pos.x += P.knock.x * dt; P.pos.z += P.knock.z * dt; P.knock.multiplyScalar(Math.exp(-dt * 9)); if (P.knock.lengthSq() < 0.01) P.knock = null; if (groundAt(P.pos.x, P.pos.z) < -0.75) P.knock = null; }
  // Kollision mit Bäumen, Felsen und Gebäuden
  for (const n of G.nodes) {
    if (!n.alive || !n.def.r || n.isl !== P.isl) continue;
    const dx = P.pos.x - n.x, dz = P.pos.z - n.z, d = Math.hypot(dx, dz), R = n.def.r + 0.3;
    if (d < R && d > 0.001) { P.pos.x = n.x + dx / d * R; P.pos.z = n.z + dz / d * R; }
  }
  if (P.isl === 0) V.pushOut(P.pos);
  P.pos.y = Math.max(groundAt(P.pos.x, P.pos.z), -0.55);
  P.fig.rotation.y = P.yaw;
  const isl = isleAt(P.pos.x, P.pos.z); if (isl >= 0) P.isl = isl;
  if (ud.busy?.()) { ud.idle(t); return; }
  if (moving) run ? ud.run(t) : ud.walk(t); else ud.idle(t);
  P.running = run;
}

/* ---------- Abbauen, Angreifen, Interagieren ---------- */

const facing = () => new THREE.Vector3(Math.cos(P.yaw), 0, -Math.sin(P.yaw));
function nodeReach(n) { return 1.25 + n.def.r + (n.def.water ? 2.6 : 0); }
// bestes Ziel vor der Figur: Gegner zuerst, dann Rohstoffe
function findTarget() {
  const e = enemyInFront(P.pos, P.yaw);
  if (e) return { enemy: e };
  const f = facing();
  let best = null, bs = 1e9;
  for (const n of G.nodes) {
    if (!n.alive || n.isl !== P.isl) continue;
    const dx = n.x - P.pos.x, dz = n.z - P.pos.z, d = Math.hypot(dx, dz), reach = nodeReach(n);
    if (d > reach) continue;
    const dot = d > 0.01 ? (dx * f.x + dz * f.z) / d : 1;
    if (dot < 0.35 && d > n.def.r + 0.7) continue;
    const s = d - dot * 1.2;
    if (s < bs) { bs = s; best = n; }
  }
  return best ? { node: best } : null;
}
function toolProblem(n) {
  const need = n.def.tool; if (!need) return '';
  const t = bestTool(need);
  if (!t || ITEMS[t].tier < (n.def.tier || 1)) {
    const name = { axt: ['Steinaxt', 'Eisenaxt'], hacke: ['Steinhacke', 'Eisenhacke'], angel: ['Angel', 'Angel'] }[need][(n.def.tier || 1) - 1];
    return `${n.def.name}: Dafür brauchst du ${(n.def.tier || 1) > 1 ? 'mindestens eine ' : 'eine '}${name}.`;
  }
  return '';
}
function act(target) {
  if (P.dead || P.sailing || UI.anyWin()) return;
  const ud = P.fig.userData;
  if (ud.busy?.()) return;
  const tg = target || findTarget();
  const face = (x, z) => { P.yaw = Math.atan2(-(z - P.pos.z), x - P.pos.x); P.fig.rotation.y = P.yaw; };
  if (tg?.enemy) {
    const e = tg.enemy, w = bestTool('waffe');
    if (w && S().equip !== w) G.equip(w);
    const eq = ITEMS[S().equip];
    let dmg = eq?.tool === 'waffe' ? eq.dmg * (G.has('k2') ? 1.5 : 1) : eq?.dmg ? Math.max(1, Math.round(eq.dmg * 0.7)) : 1;
    face(e.pos.x, e.pos.z);
    ud.attack(() => { if (!e.dead && Math.hypot(e.pos.x - P.pos.x, e.pos.z - P.pos.z) < 2.4) damageEnemy(e, dmg, P.pos); });
    return;
  }
  if (tg?.node) {
    const n = tg.node, why = toolProblem(n);
    if (why) { UI.message(why); ud.attack(); return; }
    let dmg = 1;
    if (n.def.tool) { const t = bestTool(n.def.tool); if (S().equip !== t) G.equip(t); dmg = n.def.tool === 'angel' ? 1 : ITEMS[t].dmg + (G.has('h4') ? 1 : 0); }
    else if (ITEMS[S().equip]?.dmg) dmg = 2;
    if (n.def.tool !== 'angel') dmg += G.has('s1') ? 1 : 0;
    face(n.x, n.z);
    ud.attack(() => {
      const drops = hitNode(n, dmg, P.pos);
      if (!drops) return;
      if (G.has('s2') && Math.random() < 0.25) for (const k in drops) drops[k] *= 2;
      G.give(drops, new THREE.Vector3(n.x, n.y + 1.2, n.z));
      G.gainXp(n.def.tool ? 3 : 1, null);
      S().stats[n.type] = (S().stats[n.type] || 0) + 1;
    });
    return;
  }
  ud.attack();
}
// Klick: Ziel unter der Maus (wenn in Reichweite), sonst das Ziel vor der Figur
const ray = new THREE.Raycaster();
function clickAction(onlyHit = false) {
  ray.setFromCamera(mouse.ndc, camera);
  const near = G.nodes.filter(n => n.alive && Math.hypot(n.x - P.pos.x, n.z - P.pos.z) < 9).map(n => n.wrap);
  const es = enemies.filter(e => !e.dead && Math.hypot(e.pos.x - P.pos.x, e.pos.z - P.pos.z) < 9).map(e => e.fig);
  const hit = ray.intersectObjects([...es, ...near], true)[0];
  if (hit) {
    let o = hit.object; while (o && !o.userData.node && !es.includes(o)) o = o.parent;
    if (o?.userData.node) { const n = o.userData.node; if (Math.hypot(n.x - P.pos.x, n.z - P.pos.z) <= nodeReach(n) + 0.3) return act({ node: n }), true; if (onlyHit) return UI.message(`${n.def.name}: zu weit weg – geh näher heran.`), true; }
    else if (o) { const e = enemies.find(x => x.fig === o); if (e && Math.hypot(e.pos.x - P.pos.x, e.pos.z - P.pos.z) < 2.3) return act({ enemy: e }), true; }
  }
  if (!onlyHit) act();
  return false;
}
// Was ist in Reichweite für E?
function interactTarget() {
  const s = S().sack;
  if (s && Math.hypot(s.x - P.pos.x, s.z - P.pos.z) < 2.2) return { kind: 'sack', label: 'Beutel aufheben' };
  const info = G.isles[P.isl];
  if (info) {
    const dx = P.pos.x - info.dock.x, dz = P.pos.z - info.dock.z, along = dx * info.dir.x + dz * info.dir.z, side = Math.abs(dx * info.dir.z - dz * info.dir.x);
    if (along > -2.5 && along < 7 && side < 2.2) return { kind: 'dock', label: S().ship && (S().shipAt ?? 0) === P.isl ? 'Seekarte' : 'Steg' };
  }
  if (P.isl === 0) { const b = V.buildingNear(P.pos); if (b) return { kind: 'bld', b, label: V.nameOf(b) }; }
  return null;
}
function interact() {
  if (P.dead || P.sailing) return;
  const it = interactTarget();
  if (!it) return UI.message(G.k('Hier gibt es nichts zu tun. E wirkt an Gebäuden, am Steg und am Beutel.', 'Hier gibt es nichts zu benutzen. Der Benutzen-Knopf erscheint an Gebäuden, am Steg und am Beutel.'));
  if (it.kind === 'sack') { G.give(S().sack.items, P.pos.clone().setY(P.pos.y + 1.2)); S().sack = null; placeSack(); UI.message('Beutel zurückgeholt!'); save(); return; }
  if (it.kind === 'dock') return UI.showWin('w-sea', false);
  if (it.b.type === 'lager') { G.ui.lagerMode = true; return UI.showWin('w-inv', false); }
  G.ui.bld = it.b; UI.showWin('w-bld', false);
}

/* ---------- Ziele ---------- */

const questApi = { have: k => G.have(k), built: k => V.count(k) > 0, tier: () => S().tier, stat: k => S().stats[k] || 0, ship: () => !!S().ship };
function checkQuest() {
  const q = QUESTS[S().quest];
  if (q && q.check(questApi)) {
    S().quest++;
    UI.message(`Ziel erreicht: ${q.text}! +${q.xp} Ruhm`, 3200);
    G.gainXp(q.xp, P.pos);
    G.changed();
  }
}

/* ---------- Oberflächen-Aktionen ---------- */

UI.bindUi({
  close: () => UI.closeWins(),
  inv: () => { G.ui.lagerMode = false; UI.showWin('w-inv', false); },
  lagerinv: () => { G.ui.lagerMode = true; UI.showWin('w-inv', false); },
  build: type => V.startBuild(type),
  sail: isl => { if (startVoyage(isl)) { V.cancelBuild(); } },
  tierup: () => { V.tierUp(); UI.refresh(); },
  upgrade: () => { V.upgradeHouse(G.ui.bld); UI.refresh(); },
  demolish: () => { const b = G.ui.bld; UI.closeWins(); V.demolish(b); },
  ship: () => {
    const cost = G.costOf({ holz: 30, seil: 8, eisen: 4 }, false, true);
    if (!G.canPay(cost)) return UI.message('Dir fehlen: ' + G.missingText(cost));
    G.pay(cost); S().ship = true; S().shipAt = 0; placeShip(); UI.refresh();
    UI.message(`Die Schaluppe liegt am Steg im Hafen. ${G.k('E', 'Benutzen')} am Steg öffnet die Seekarte!`, 4000); G.gainXp(40, P.pos); save();
  },
  put: k => { S().store[k] = (S().store[k] || 0) + S().inv[k]; delete S().inv[k]; if (S().equip === k) { S().equip = null; setEquip(null); } G.changed(); UI.refresh(); },
  take: k => { S().inv[k] = (S().inv[k] || 0) + S().store[k]; delete S().store[k]; G.changed(); UI.refresh(); },
  putall: () => { for (const k of Object.keys(S().inv)) if (!isTool(k) && !isFood(k)) { S().store[k] = (S().store[k] || 0) + S().inv[k]; delete S().inv[k]; } G.changed(); UI.refresh(); },
  takefood: () => { for (const k of Object.keys(S().store)) if (isFood(k)) { S().inv[k] = (S().inv[k] || 0) + S().store[k]; delete S().store[k]; } G.changed(); UI.refresh(); },
  quest: () => { S().hideQuest = !S().hideQuest; G.changed(); },
  help: () => { const h = document.getElementById('help'); h.hidden = !h.hidden; },
  new: () => UI.askDifficulty(true, d => newGame(d)),
  invbtn: () => UI.showWin('w-inv'),
  // Touch-Knöpfe und -Menü
  village: () => UI.showWin('w-village', false),
  skills: () => UI.showWin('w-skills', false),
  use: () => interact(),
  eat: () => eatBest(),
  buildmenu: () => { if (V.build.type) V.cancelBuild(); else UI.showWin('w-build'); },
  place: () => { if (V.build.type) V.placeBuilding(); },
  rotate: () => { if (V.build.type) V.build.rot = (V.build.rot + 1) % 4; },
  cancelbuild: () => V.cancelBuild(),
});
document.getElementById('t-village').onclick = () => UI.showWin('w-village');
document.getElementById('t-skills').onclick = () => UI.showWin('w-skills');
document.getElementById('t-build').onclick = () => { if (V.build.type) V.cancelBuild(); else UI.showWin('w-build'); };
document.getElementById('t-inv').onclick = () => { G.ui.lagerMode = false; UI.showWin('w-inv'); };

/* ---------- Touch-Steuerung ---------- */

const touchAt = (x, y) => mouse.ndc.set(x / innerWidth * 2 - 1, -(y / innerHeight) * 2 + 1);
G.isBuilding = () => !!V.build.type;
initTouch({
  canvas, tin, cam, PITCH, DIST, act: () => { actT = 0.25; act(); },
  // Antippen: Rohstoff oder Gegner in der Nähe abbauen/angreifen
  tap: (x, y) => { if (!P.dead && !P.sailing && !UI.anyWin()) { touchAt(x, y); clickAction(true); } },
  // beim Bauen: Vorschau dorthin, wo getippt wurde
  buildTap: (x, y) => { touchAt(x, y); ray.setFromCamera(mouse.ndc, camera); if (ray.ray.intersectPlane(plane, hitP)) tin.buildAt = hitP.clone(); },
});
let slowT = 0;
function touchHud(dt) {
  const { tg, it } = seen, n = tg?.node;
  updateTouchHud({
    building: !!V.build.type, buildOk: V.build.ok && !!V.build.type && G.canPay(G.costOf(BUILDS[V.build.type].cost)), win: UI.anyWin(),
    use: it && !P.dead && !P.sailing ? it.label : '',
    act: tg?.enemy ? '⚔|Angreifen' : n ? (n.def.water ? '🎣|Angeln' : n.def.tool === 'axt' ? '🪓|Fällen' : '⚒|Abbauen') : '⚒|Schlagen',
    food: Object.keys(S().inv).some(k => isFood(k) && S().inv[k] > 0),
    pts: G.freePoints(), glow: G.freePoints() > 0, tier: 'Dorf: ' + TIERS[S().tier].name,
  });
  // zu langsam (unter ~22 Bildern/s über mehrere Sekunden)? Dann Auflösung senken
  if (!G.lowRes && devicePixelRatio > 1) {
    slowT = dt > 0.045 ? slowT + dt : Math.max(0, slowT - dt);
    if (slowT > 4) { G.lowRes = true; resize(); }
  }
}

/* ---------- Neues Spiel / Laden ---------- */

function startCell() {
  const goal = new THREE.Vector3(ISLAND.harbor.x, 0, ISLAND.harbor.z - 12);
  const sorted = [...V.cells].sort((a, b) => Math.hypot(a.x - goal.x, a.z - goal.z) - Math.hypot(b.x - goal.x, b.z - goal.z));
  return sorted[0];
}
function placePlayerStart() {
  if (S().pos && isFinite(S().pos.x)) { P.pos.set(S().pos.x, 0, S().pos.z); P.yaw = S().pos.yaw || 0; }
  else { const L = V.lagerPos(); P.pos.set(L.x, 0, L.z + 3.2); P.yaw = Math.PI / 2; }
  P.pos.y = groundAt(P.pos.x, P.pos.z);
  P.isl = Math.max(0, isleAt(P.pos.x, P.pos.z));
  cam.yaw = P.yaw - Math.PI / 2; cam.target.set(0, 0, 0);
}
function newGame(diff) {
  G.state = fresh(diff);
  for (const e of [...enemies]) { scene.remove(e.fig); } enemies.length = 0;
  const c = startCell();
  S().buildings.push({ id: S().seq++, type: 'lager', i: c.i, j: c.j, rot: 0, lvl: 0 });
  S().inv = {};
  V.loadBuildings(); refreshNodes(); placeShip(); placeSack();
  P.dead = false; P.fig.userData.revive?.();
  placePlayerStart(); setEquip(null);
  UI.closeWins();
  UI.message(`Gestrandet! Schwierigkeit: ${DIFFS[diff].name}. Sammle Äste und Steine.`, 4000);
  save(); G.changed();
}
function startGame() {
  if (!S().buildings.some(b => b.type === 'lager')) { const c = startCell(); S().buildings.push({ id: S().seq++, type: 'lager', i: c.i, j: c.j, rot: 0, lvl: 0 }); }
  V.loadBuildings(); refreshNodes(); placeShip(); placeSack();
  placePlayerStart(); setEquip(S().equip);
}
startGame();
if (!S().diff) UI.askDifficulty(false, d => { S().diff = d; UI.message(`Gestrandet! Schwierigkeit: ${DIFFS[d].name}. Sammle Äste und Steine.`, 4000); save(); });

/* ---------- Hinweise über Zielen ---------- */

const tgtEl = document.getElementById('target');
let seen = { tg: null, it: null };
function showTarget() {
  seen = { tg: null, it: null };
  if (P.dead || P.sailing || UI.anyWin() || V.build.type) { tgtEl.hidden = true; return; }
  const tg = findTarget(), it = interactTarget();
  seen = { tg, it };
  let html = '', pos = null;
  if (tg?.enemy) {
    const e = tg.enemy; pos = e.pos.clone().setY(e.pos.y + 1.4);
    html = `<b>${e.K.name}</b><span class="hp"><i style="width:${Math.max(0, e.hp / e.K.hp * 100)}%"></i></span><small>${G.k('Leertaste: angreifen', '⚒ oder antippen: angreifen')}</small>`;
  } else if (tg?.node) {
    const n = tg.node, why = toolProblem(n); pos = new THREE.Vector3(n.x, n.y + (n.def.fall ? 2.2 : 1.1), n.z);
    html = `<b>${n.def.name}</b>${n.hp < n.def.hp ? `<span class="hp"><i style="width:${n.hp / n.def.hp * 100}%"></i></span>` : ''}<small class="${why ? 'bad' : ''}">${why ? why.split(': ')[1] : G.k('Leertaste: ', '⚒ oder antippen: ') + (n.def.water ? 'angeln' : 'abbauen')}</small>`;
  }
  if (it) { html += `<small class="key">E: ${it.label}</small>`; pos ||= P.pos.clone().setY(P.pos.y + 1.6); }
  if (!html) { tgtEl.hidden = true; return; }
  const v = pos.project(camera);
  tgtEl.hidden = false;
  if (tgtEl._h !== html) { tgtEl._h = html; tgtEl.innerHTML = html; }
  tgtEl.style.left = ((v.x + 1) / 2 * innerWidth) + 'px'; tgtEl.style.top = ((1 - v.y) / 2 * innerHeight) + 'px';
}

/* ---------- Schleife ---------- */

function resize() { renderer.setPixelRatio(Math.min(devicePixelRatio, maxRatio())); renderer.setSize(innerWidth, innerHeight, false); camera.aspect = innerWidth / innerHeight; camera.updateProjectionMatrix(); }
addEventListener('resize', resize); resize();
addEventListener('visibilitychange', () => { if (document.hidden) save(); });
addEventListener('pagehide', save);

const plane = new THREE.Plane(new THREE.Vector3(0, 1, 0), -ISLAND.plateau), hitP = new THREE.Vector3();
let last = performance.now(), t0 = last, slow = 0, questT = 0, hudT = 0, actT = 0;
function frame() {
  const now = performance.now(), dt = Math.min((now - last) / 1000, 0.1), t = (now - t0) / 1000; last = now;
  const paused = !document.getElementById('diff').hidden;
  if (!paused) S().time += dt;
  readKeys();
  if (!paused) movePlayer(dt, t);
  // gehaltene Aktion (Leertaste oder Maustaste) wiederholt sich
  if (mouse.down && !mouse.drag && mouse.down.b === 0 && performance.now() - mouse.down.t > 350 && !V.build.type) mouse.hold = true;
  if (input.action && !V.build.type && (actT -= dt) <= 0) { actT = 0.1; if (mouse.hold) clickAction(); else act(); }
  // Bauvorschau unter der Maus (oder vor der Figur)
  if (V.build.type) {
    ray.setFromCamera(mouse.ndc, camera);
    const p = tin.buildAt ? tin.buildAt : !G.touch && mouse.over && ray.ray.intersectPlane(plane, hitP) ? hitP : P.pos.clone().addScaledVector(facing(), 4);
    V.updateGhost(p);
    const bb = document.getElementById('buildbar'); bb.hidden = false;
    const html = `<b>${BUILDS[V.build.type].name}</b> ${UI.costHtml(G.costOf(BUILDS[V.build.type].cost))} <small class="${V.build.ok ? 'ok' : 'bad'}">${V.build.ok ? G.k('Klick: hier bauen', '✓ setzt hier') : V.build.why}</small><small>${G.k('R: drehen · Esc: abbrechen', 'Boden antippen: Platz wählen')}</small>`;
    if (bb._h !== html) { bb._h = html; bb.innerHTML = html; }
  } else { document.getElementById('buildbar').hidden = true; tin.buildAt = null; }

  // Hunger und Leben
  if (!paused && !P.dead && !P.sailing) {
    const D = G.diff(), k = (G.has('s3') ? 0.7 : 1) * D.hunger * (P.running && !G.has('s3') ? 1.7 : 1);
    S().hunger = Math.max(0, S().hunger - dt / 6.5 * k);
    if (S().hunger <= 0) { S().hp -= dt * 0.8; if (S().hp <= 0) die(); }
    else if (S().hunger > 50) S().hp = Math.min(G.maxHp(), S().hp + dt * 0.4);
  }
  const L = updateDayNight(dt, P.sailing ? P.fig.getWorldPosition(new THREE.Vector3()) : P.pos);
  G.updaters.forEach(u => u(t));
  if (!paused) {
    updateNodes(dt, t);
    V.updateWorkers(dt, t);
    updateEnemies(dt, t);
    nightSpawner(dt);
    raidUpdate(dt, t);
    towersUpdate(dt);
    updateSea(dt, t);
  }
  V.animateBuildings(t);
  if (sackObj) { sackObj.children[1].material.opacity = 0.25 + Math.sin(t * 3) * 0.1; sackObj.children[0].position.y = Math.abs(Math.sin(t * 2)) * 0.1; }
  G.fx.update(t);
  placeCamera(dt);
  showTarget();
  if (G.touch) touchHud(dt);
  if ((questT += dt) > 0.5) { questT = 0; checkQuest(); }
  if (dirty || (hudT += dt) > 0.5) {
    hudT = 0; UI.renderHud();
    if (dirty) { UI.renderHotbar(); UI.refresh(); dirty = false; }
  }
  if (now - lastSave > 10000) save();
  document.body.classList.toggle('night', L.night > 0.5);
  renderer.render(scene, camera);
  requestAnimationFrame(frame);
}
UI.renderHotbar(); UI.renderHud();
document.getElementById('load').remove();
frame();
setTimeout(() => { try { UI.setThumbs(UI.makeThumbs()); } catch (err) { console.warn('Vorschaubilder fehlgeschlagen', err); } }, 300);

// Testzugang: piraten/index.html?debug
if (location.search.includes('debug')) window.__pi = {
  G, get state() { return G.state; }, give: items => G.give(items), store: items => G.storeAdd(items),
  setTime: s => { G.state.time = s; }, act, interact, enemies, spawn: (kind, dx = 3, dz = 0) => import('./enemies.js').then(m => m.spawnEnemy(kind, P.pos.x + dx, P.pos.z + dz)),
  build: (type, i, j) => { V.startBuild(type); V.build.cell = { i, j }; V.build.why = V.placeProblem(type, i, j); V.build.ok = !V.build.why; const ok = V.placeBuilding(); V.cancelBuild(); return ok || V.build.why; },
  cam, V, newGame, raidNow: () => { G.state.raid = { next: 0, n: 0 }; }, die,
};
