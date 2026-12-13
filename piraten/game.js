import * as THREE from 'three';
import { createIsland, createSky, addLights, buildCells, ISLAND } from '../shared/models.js';
import { BUILDINGS } from '../shared/catalog.js';
import { createPathTile, createPathSample, PATH_TYPES, PATH_ORDER } from '../shared/paths.js';
import { createGalleon } from '../shared/models-detail.js';
import { createPirate } from '../shared/kit.js';
import { createFxLayer } from '../shared/fx.js';

/* ---------- Spieldaten ---------- */

const DEFS = {
  hut:        { name: 'Piratenhütte',   cost: { gold: 50, holz: 20 },            prod: { gold: 15 }, time: 20, xp: 10, lvl: 1, info: 'Bringt Gold' },
  lumber:     { name: 'Holzfällerlager', cost: { gold: 40 },                     prod: { holz: 12 }, time: 15, xp: 8,  lvl: 1, info: 'Bringt Holz' },
  fisher:     { name: 'Fischerhütte',   cost: { gold: 60, holz: 25 },            prod: { gold: 22 }, time: 25, xp: 12, lvl: 1, info: 'Fisch für Gold' },
  distillery: { name: 'Rum-Brennerei',  cost: { gold: 120, holz: 40 },           prod: { rum: 6 },   time: 30, xp: 20, lvl: 1, info: 'Brennt Rum' },
  tavern:     { name: 'Taverne',        cost: { gold: 200, holz: 60, rum: 10 },  prod: { gold: 70 }, time: 40, xp: 40, lvl: 2, info: 'Viel Gold' },
  tower:      { name: 'Wachturm',       cost: { gold: 80, holz: 30 },            prod: null,         time: 0,  xp: 25, lvl: 2, info: 'Deko, viel Ruhm' },
  fort:       { name: 'Kanonen-Fort',   cost: { gold: 300, holz: 100, rum: 20 }, prod: null,         time: 0,  xp: 90, lvl: 3, info: 'Schützt die Bucht · 3×3', size: 3 },
  palm:       { name: 'Palme',          cost: { gold: 10 },                      prod: null,         time: 0,  xp: 2,  lvl: 1, info: 'Deko' },
  flowers:    { name: 'Blütenbusch',    cost: { gold: 8 },                       prod: null,         time: 0,  xp: 1,  lvl: 1, info: 'Deko' },
  chest:      { name: 'Schatztruhe',    cost: { gold: 150 },                     prod: null,         time: 0,  xp: 30, lvl: 1, info: 'Deko, Ruhm' },
  kontor:     { name: 'Hafenkontor',    cost: {},                                prod: null,         time: 0,  xp: 0,  lvl: 99, info: 'Ziel aller Wege', size: 2 },
};
const RES_NAME = { gold: 'Gold', holz: 'Holz', rum: 'Rum' };
const SAVE_KEY = 'piraten-imperium-v1';
const XP_PER_LVL = 100;

const fresh = () => ({ res: { gold: 300, holz: 80, rum: 0 }, xp: 0, buildings: [], paths: [], seq: 1 });
let state = load() || fresh();
state.paths ||= [];
function load() { try { return JSON.parse(localStorage.getItem(SAVE_KEY)); } catch { return null; } }
function save() { try { localStorage.setItem(SAVE_KEY, JSON.stringify(state)); } catch {} }
const level = () => Math.floor(state.xp / XP_PER_LVL) + 1;

/* ---------- Szene ---------- */

const canvas = document.getElementById('view');
const renderer = new THREE.WebGLRenderer({ canvas, antialias: true });
renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFShadowMap;
renderer.toneMapping = THREE.ACESFilmicToneMapping;

const scene = new THREE.Scene();
scene.fog = new THREE.Fog(0xcfeefa, 140, 420);
scene.add(createSky());
addLights(scene, { shadowSize: 45 });

const island = createIsland();
scene.add(island);
const fx = createFxLayer(scene); // Pixel-Effekte (pixelfx)
const ship = createGalleon();
scene.add(ship);

const camera = new THREE.PerspectiveCamera(35, 1, 0.5, 1500);
const cam = { target: new THREE.Vector3(0, 1, 14), dist: 42, yaw: Math.PI / 4, pitch: 0.9 };
function placeCamera() {
  const { target: t, dist: d, yaw, pitch } = cam;
  camera.position.set(t.x + Math.sin(yaw) * Math.cos(pitch) * d, t.y + Math.sin(pitch) * d, t.z + Math.cos(yaw) * Math.cos(pitch) * d);
  camera.lookAt(t);
}

/* ---------- Raster ---------- */

const cells = buildCells();
const cellKey = (i, j) => i + ',' + j;
const cellMap = new Map(cells.map(c => [cellKey(c.i, c.j), c]));
const Y = ISLAND.plateau;
const NB = [[0, -1, 1], [1, 0, 2], [0, 1, 4], [-1, 0, 8]]; // di, dj, Maskenbit

// Große Gebäude belegen n × n Felder (Kontor 2 × 2, Fort 3 × 3); (i, j) ist ihr Ankerfeld
const sizeOf = type => DEFS[type]?.size || 1;
const offs = n => -Math.floor((n - 1) / 2);
function footprint(type, i, j) {
  const n = sizeOf(type), o = offs(n), out = [];
  for (let a = 0; a < n; a++) for (let b = 0; b < n; b++) out.push([i + o + a, j + o + b]);
  return out;
}
function centerOf(type, i, j) {
  const n = sizeOf(type), o = offs(n), c = ISLAND.cell;
  return new THREE.Vector3((i + o + (n - 1) / 2) * c, Y, (j + o + (n - 1) / 2) * c);
}
// Felder rund um ein Gebäude (dort docken Wege an)
function ringOf(b) {
  const cellsOf = footprint(b.type, b.i, b.j), own = new Set(cellsOf.map(([i, j]) => cellKey(i, j))), out = [];
  for (const [i, j] of cellsOf) for (const [di, dj] of NB) { const k = cellKey(i + di, j + dj); if (!own.has(k) && !out.includes(k)) out.push(k); }
  return out;
}
function canPlace(type, i, j) {
  return footprint(type, i, j).every(([a, b]) => { const k = cellKey(a, b); return cellMap.has(k) && !buildingCells.has(k) && !pathMap.has(k); });
}

const gridMesh = new THREE.InstancedMesh(new THREE.PlaneGeometry(2.7, 2.7).rotateX(-Math.PI / 2),
  new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.22, depthWrite: false }), cells.length);
cells.forEach((c, k) => gridMesh.setMatrixAt(k, new THREE.Matrix4().makeTranslation(c.x, Y + 0.04, c.z)));
gridMesh.visible = false;
scene.add(gridMesh);

const hover = new THREE.Mesh(new THREE.PlaneGeometry(2.9, 2.9).rotateX(-Math.PI / 2),
  new THREE.MeshBasicMaterial({ color: 0x55ff77, transparent: true, opacity: 0.5, depthWrite: false }));
hover.visible = false;
scene.add(hover);

function bounds(obj) {
  obj.updateMatrixWorld(true);
  const bb = new THREE.Box3(), skip = new Set();
  obj.traverse(o => {
    if (o.userData.noBounds || (o.parent && skip.has(o.parent))) { skip.add(o); return; }
    if (o.isMesh) { o.geometry.computeBoundingBox(); bb.union(o.geometry.boundingBox.clone().applyMatrix4(o.matrixWorld)); }
  });
  return bb;
}

/* ---------- Gebäude ---------- */

const objects = new Map(); // id -> { b, group, badge, top, base, wasReady }
const buildingAt_ = () => new Map(state.buildings.flatMap(b => footprint(b.type, b.i, b.j).map(([i, j]) => [cellKey(i, j), b])));
let buildingCells = buildingAt_();

function badgeTexture(kind) {
  const c = document.createElement('canvas'); c.width = c.height = 128;
  const x = c.getContext('2d');
  x.fillStyle = '#fff'; x.strokeStyle = '#3a230f'; x.lineWidth = 8;
  x.beginPath(); x.arc(64, 64, 54, 0, Math.PI * 2); x.fill(); x.stroke();
  if (kind === 'gold') {
    x.fillStyle = '#f2c230'; x.beginPath(); x.arc(64, 64, 34, 0, Math.PI * 2); x.fill();
    x.strokeStyle = '#b8891a'; x.lineWidth = 6; x.stroke();
    x.fillStyle = '#b8891a'; x.font = 'bold 40px sans-serif'; x.textAlign = 'center'; x.textBaseline = 'middle'; x.fillText('$', 64, 66);
  } else if (kind === 'holz') {
    x.fillStyle = '#a06a3a'; x.fillRect(26, 48, 76, 32);
    x.fillStyle = '#e0b07a'; x.beginPath(); x.arc(30, 64, 16, 0, Math.PI * 2); x.fill();
    x.strokeStyle = '#7a4a22'; x.lineWidth = 3; x.beginPath(); x.arc(30, 64, 8, 0, Math.PI * 2); x.stroke();
  } else {
    x.fillStyle = '#7a3b16'; x.fillRect(48, 50, 32, 46); x.fillRect(57, 28, 14, 24);
    x.fillStyle = '#f4e6c4'; x.fillRect(50, 62, 28, 16);
  }
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace;
  return t;
}
const BADGES = { gold: badgeTexture('gold'), holz: badgeTexture('holz'), rum: badgeTexture('rum') };

function spawn(b) {
  const def = DEFS[b.type];
  const group = BUILDINGS[b.type]();
  const c = centerOf(b.type, b.i, b.j);
  group.position.copy(c);
  group.rotation.y = (b.rot || 0) * Math.PI / 2;
  group.traverse(o => { o.userData.bid = b.id; });
  scene.add(group);
  const top = bounds(group).max.y;
  let badge = null;
  if (def.prod) {
    badge = new THREE.Sprite(new THREE.SpriteMaterial({ map: BADGES[Object.keys(def.prod)[0]], depthTest: false }));
    badge.scale.setScalar(1.3); badge.position.set(c.x, top + 1, c.z); badge.visible = false; badge.renderOrder = 10;
    badge.userData.bid = b.id;
    scene.add(badge);
  }
  objects.set(b.id, { b, group, badge, top, base: group.scale.x, born: performance.now(), wasReady: false });
}
function despawn(id) {
  const o = objects.get(id); if (!o) return;
  scene.remove(o.group); if (o.badge) scene.remove(o.badge);
  objects.delete(id);
}

/* ---------- Wege & Transport ---------- */

const pathObjs = new Map();
let pathMap = new Map(state.paths.map(p => [cellKey(p.i, p.j), p]));
let network = { best: new Map(), parent: new Map() };

function pathMask(i, j) {
  let m = 0;
  for (const [di, dj, bit] of NB) {
    const k = cellKey(i + di, j + dj), b = buildingCells.get(k);
    if (pathMap.has(k) || (b && (b.type === 'kontor' || DEFS[b.type].prod))) m |= bit;
  }
  return m;
}
function renderPath(k) {
  if (pathObjs.has(k)) { scene.remove(pathObjs.get(k)); pathObjs.delete(k); }
  const p = pathMap.get(k); if (!p) return;
  const c = cellMap.get(k);
  const tile = createPathTile(p.type, pathMask(p.i, p.j), p.i * 7 + p.j);
  tile.position.set(c.x, Y + 0.01, c.z); scene.add(tile); pathObjs.set(k, tile);
}
function renderAroundBuilding(b) { ringOf(b).forEach(renderPath); }
function renderPathAround(i, j) {
  renderPath(cellKey(i, j));
  for (const [di, dj] of NB) renderPath(cellKey(i + di, j + dj));
}
// Engpass-Suche: beste erreichbare Wegqualität vom Kontor aus (Qualität einer Strecke = schlechtestes Stück)
function computeNetwork() {
  const best = new Map(), parent = new Map();
  const kontor = state.buildings.find(b => b.type === 'kontor');
  if (kontor) {
    const open = [];
    for (const k of ringOf(kontor)) {
      const p = pathMap.get(k);
      if (p) { const q = PATH_ORDER.indexOf(p.type); if (q > (best.get(k) ?? -1)) { best.set(k, q); parent.set(k, null); open.push(k); } }
    }
    while (open.length) {
      open.sort((a, b) => best.get(b) - best.get(a));
      const k = open.shift(), [i, j] = k.split(',').map(Number), q = best.get(k);
      for (const [di, dj] of NB) {
        const n = cellKey(i + di, j + dj), p = pathMap.get(n); if (!p) continue;
        const nq = Math.min(q, PATH_ORDER.indexOf(p.type));
        if (nq > (best.get(n) ?? -1)) { best.set(n, nq); parent.set(n, k); open.push(n); }
      }
    }
  }
  network = { best, parent };
}
function connection(b) {
  let bestQ = -1, via = null;
  for (const k of ringOf(b)) { const q = network.best.get(k); if (q !== undefined && q > bestQ) { bestQ = q; via = k; } }
  return bestQ < 0 ? null : { type: PATH_ORDER[bestQ], via };
}
function prodTime(b) {
  const d = DEFS[b.type], con = connection(b);
  return d.time * (1 - (con ? PATH_TYPES[con.type].bonus : 0));
}
const isReady = b => DEFS[b.type].prod && Date.now() - b.start >= prodTime(b) * 1000;

// Träger laufen vom Gebäude über die Wege zum Kontor
const carriers = [];
function sendCarrier(b) {
  const con = connection(b); if (!con || carriers.length > 14) return;
  const kontor = state.buildings.find(x => x.type === 'kontor');
  const pts = [];
  pts.push({ p: centerOf(b.type, b.i, b.j), speed: PATH_TYPES[con.type].speed });
  for (let k = con.via; k; k = network.parent.get(k)) { const c = cellMap.get(k); pts.push({ p: new THREE.Vector3(c.x, Y + 0.1, c.z), speed: PATH_TYPES[pathMap.get(k).type].speed }); }
  pts.push({ p: centerOf('kontor', kontor.i, kontor.j), speed: 2 });
  const fig = createPirate(b.id % 7 + 1, { carry: true }); scene.add(fig);
  fig.position.copy(pts[0].p);
  carriers.push({ fig, pts, seg: 0, u: 0 });
}
function updateCarriers(dt, t) {
  for (let n = carriers.length - 1; n >= 0; n--) {
    const c = carriers[n], a = c.pts[c.seg], b = c.pts[c.seg + 1];
    if (!b) { scene.remove(c.fig); carriers.splice(n, 1); continue; }
    const len = a.p.distanceTo(b.p) || 0.01;
    c.u += dt * b.speed / len;
    if (c.u >= 1) { c.seg++; c.u = 0; continue; }
    c.fig.position.lerpVectors(a.p, b.p, c.u);
    c.fig.position.x += 0.35; // rechts gehen
    c.fig.rotation.y = Math.atan2(-(b.p.z - a.p.z), b.p.x - a.p.x);
    c.fig.userData.walk(t * b.speed / 1.6);
  }
}

function newGame() {
  for (const id of [...objects.keys()]) despawn(id);
  for (const k of [...pathObjs.keys()]) { scene.remove(pathObjs.get(k)); pathObjs.delete(k); }
  carriers.splice(0).forEach(c => scene.remove(c.fig));
  state = fresh();
  pathMap = new Map(); buildingCells = new Map();
  setupStart();
  state.buildings.forEach(spawn);
  pathMap = new Map(state.paths.map(p => [cellKey(p.i, p.j), p]));
  buildingCells = buildingAt_(); computeNetwork();
  pathMap.forEach((p, k) => renderPath(k));
  save(); updateHud();
}
function setupStart() {
  const near = [...cells].sort((a, b) => Math.hypot(a.x - ISLAND.harbor.x, a.z - 22) - Math.hypot(b.x - ISLAND.harbor.x, b.z - 22));
  // Ankerfeld nahe am Hafen, auf dem das ganze 2 × 2-Kontor und der Startweg Platz haben
  const k = near.find(c => canPlace('kontor', c.i, c.j) && cellMap.has(cellKey(c.i, c.j - 1)) && cellMap.has(cellKey(c.i, c.j - 2))) || near[0];
  state.buildings.push({ id: state.seq++, type: 'kontor', i: k.i, j: k.j, rot: 0, start: Date.now() });
  const occupied = new Set(state.buildings.flatMap(b => footprint(b.type, b.i, b.j).map(([i, j]) => cellKey(i, j))));
  const free = c => !occupied.has(cellKey(c.i, c.j));
  // Startweg nach Norden und zwei Gebäude daneben
  const p1 = cellMap.get(cellKey(k.i, k.j - 1)), p2 = cellMap.get(cellKey(k.i, k.j - 2));
  for (const p of [p1, p2]) if (p) state.paths.push({ i: p.i, j: p.j, type: 'dirt' });
  const hutC = p1 && cellMap.get(cellKey(k.i - 1, k.j - 1)), lumC = p2 && cellMap.get(cellKey(k.i + 1, k.j - 2));
  if (hutC && free(hutC)) state.buildings.push({ id: state.seq++, type: 'hut', i: hutC.i, j: hutC.j, rot: 1, start: Date.now() - 12000 });
  if (lumC && free(lumC)) state.buildings.push({ id: state.seq++, type: 'lumber', i: lumC.i, j: lumC.j, rot: 3, start: Date.now() - 8000 });
}
// alter Spielstand ohne Kontor
if (state.buildings.length && !state.buildings.some(b => b.type === 'kontor')) {
  const near = [...cells].sort((a, b) => Math.hypot(a.x - ISLAND.harbor.x, a.z - 22) - Math.hypot(b.x - ISLAND.harbor.x, b.z - 22));
  const k = near.find(c => !state.buildings.some(b => b.i === c.i && b.j === c.j));
  state.buildings.push({ id: state.seq++, type: 'kontor', i: k.i, j: k.j, rot: 0, start: Date.now() });
}
state.buildings = state.buildings.filter(b => DEFS[b.type]);
fixFootprints();

// Spielstände von vor den großen Gebäuden: Kontor und Fort brauchen jetzt mehrere Felder.
// Überdeckte Wege werden entfernt; ein Kontor ohne Platz zieht um, ein Fort ohne Platz wird erstattet.
function fixFootprints() {
  const taken = new Map();
  for (const b of state.buildings) if (sizeOf(b.type) === 1) taken.set(cellKey(b.i, b.j), b);
  const fits = (b, i, j) => footprint(b.type, i, j).every(([a, c]) => { const k = cellKey(a, c); return cellMap.has(k) && !taken.has(k); });
  for (const b of [...state.buildings].sort((x, y) => (x.type === 'kontor' ? -1 : 0) - (y.type === 'kontor' ? -1 : 0))) {
    if (sizeOf(b.type) === 1) continue;
    if (!fits(b, b.i, b.j)) {
      const spot = b.type === 'kontor' && [...cells].sort((a, c) => Math.hypot(a.i - b.i, a.j - b.j) - Math.hypot(c.i - b.i, c.j - b.j)).find(c => fits(b, c.i, c.j));
      if (spot) { b.i = spot.i; b.j = spot.j; }
      else {
        for (const [r, v] of Object.entries(DEFS[b.type].cost)) state.res[r] += v;
        state.buildings = state.buildings.filter(x => x !== b); continue;
      }
    }
    for (const [a, c] of footprint(b.type, b.i, b.j)) taken.set(cellKey(a, c), b);
  }
  const before = state.paths.length;
  state.paths = state.paths.filter(p => !taken.has(cellKey(p.i, p.j)));
  if (state.paths.length !== before) save();
}

/* ---------- HUD ---------- */

const $ = id => document.getElementById(id);
const buildEl = $('build');
let mode = { kind: 'view' }; // view | build | path | demolish
let ghost = null, ghostRot = 0;

const BUILDABLE = Object.keys(DEFS).filter(k => k !== 'kontor');
const costText = cost => Object.entries(cost).map(([k, v]) => `${v} ${RES_NAME[k]}`).join(' · ');
const canAfford = cost => Object.entries(cost).every(([k, v]) => state.res[k] >= v);

function renderBuildBar(thumbs = {}) {
  const card = (id, name, cost) => `<button class="card" data-id="${id}" id="card-${id.replace(':', '-')}">
      ${thumbs[id] ? `<img src="${thumbs[id]}" alt="">` : '<img alt="">'}
      <b>${name}</b><small>${costText(cost)}</small><small class="lv"></small></button>`;
  buildEl.innerHTML = PATH_ORDER.map(t => card('path:' + t, PATH_TYPES[t].name, PATH_TYPES[t].cost)).join('')
    + '<span class="sep"></span>' + BUILDABLE.map(id => card(id, DEFS[id].name, DEFS[id].cost)).join('');
}
function updateHud() {
  for (const k of ['gold', 'holz', 'rum']) $('r-' + k).textContent = Math.floor(state.res[k]);
  $('lvl').textContent = 'Stufe ' + level();
  $('xp').style.width = (state.xp % XP_PER_LVL) + '%';
  for (const id of BUILDABLE) {
    const el = $('card-' + id); if (!el) continue;
    const d = DEFS[id], locked = level() < d.lvl;
    el.classList.toggle('off', locked || !canAfford(d.cost));
    el.classList.toggle('sel', mode.kind === 'build' && mode.type === id);
    el.querySelector('.lv').textContent = locked ? `ab Stufe ${d.lvl}` : d.info;
  }
  for (const t of PATH_ORDER) {
    const el = $('card-path-' + t); if (!el) continue;
    const d = PATH_TYPES[t], locked = level() < d.lvl;
    el.classList.toggle('off', locked || !canAfford(d.cost));
    el.classList.toggle('sel', mode.kind === 'path' && mode.type === t);
    el.querySelector('.lv').textContent = locked ? `ab Stufe ${d.lvl}` : d.info;
  }
  $('t-demolish').classList.toggle('on', mode.kind === 'demolish');
  gridMesh.visible = mode.kind === 'build' || mode.kind === 'path';
}
let msgTimer;
function message(text) {
  const m = $('msg'); m.textContent = text; m.style.display = 'block';
  clearTimeout(msgTimer); msgTimer = setTimeout(() => m.style.display = 'none', 2400);
}
function floatText(text, pos) {
  const v = pos.clone().project(camera);
  const el = document.createElement('div'); el.className = 'float'; el.textContent = text;
  el.style.left = ((v.x + 1) / 2 * innerWidth - 30) + 'px'; el.style.top = ((1 - v.y) / 2 * innerHeight) + 'px';
  document.body.appendChild(el);
  requestAnimationFrame(() => { el.style.transform = 'translateY(-60px)'; el.style.opacity = '0'; });
  setTimeout(() => el.remove(), 1300);
}

function setMode(m) {
  mode = m;
  if (ghost) { scene.remove(ghost); ghost = null; }
  if (m.kind === 'build' || m.kind === 'path') {
    ghost = m.kind === 'build' ? BUILDINGS[m.type]() : createPathTile(m.type, 0, 1);
    ghost.traverse(o => {
      if (!o.isMesh) return;
      const see = m => { m = m.clone(); m.transparent = true; m.opacity = 0.65; return m; };
      o.material = Array.isArray(o.material) ? o.material.map(see) : see(o.material); o.castShadow = false;
    });
    ghost.rotation.y = m.kind === 'build' ? ghostRot * Math.PI / 2 : 0;
    ghost.visible = false; scene.add(ghost);
  }
  hover.visible = false;
  updateHud();
}

buildEl.addEventListener('click', e => {
  const card = e.target.closest('.card'); if (!card) return;
  const id = card.dataset.id;
  if (id.startsWith('path:')) {
    const t = id.slice(5), d = PATH_TYPES[t];
    if (mode.kind === 'path' && mode.type === t) return setMode({ kind: 'view' });
    if (level() < d.lvl) return message(`${d.name} gibt es ab Stufe ${d.lvl}.`);
    if (!canAfford(d.cost)) return message(`Nicht genug Vorräte: ${costText(d.cost)}`);
    message('Wege ziehen: Maustaste gedrückt halten und über Felder fahren. Bestehende Wege werden verbessert.');
    return setMode({ kind: 'path', type: t });
  }
  const d = DEFS[id];
  if (mode.kind === 'build' && mode.type === id) return setMode({ kind: 'view' });
  if (level() < d.lvl) return message(`${d.name} gibt es ab Stufe ${d.lvl}.`);
  if (!canAfford(d.cost)) return message(`Nicht genug Vorräte: ${costText(d.cost)}`);
  setMode({ kind: 'build', type: id });
});
$('t-demolish').onclick = () => setMode(mode.kind === 'demolish' ? { kind: 'view' } : { kind: 'demolish' });
$('t-reset').onclick = () => {
  if ($('t-reset').dataset.confirm) { delete $('t-reset').dataset.confirm; $('t-reset').textContent = 'Neu'; setMode({ kind: 'view' }); newGame(); message('Neue Insel, neues Glück!'); }
  else { $('t-reset').dataset.confirm = 1; $('t-reset').textContent = 'Sicher?'; setTimeout(() => { delete $('t-reset').dataset.confirm; $('t-reset').textContent = 'Neu'; }, 3000); }
};

/* ---------- Eingabe ---------- */

const ray = new THREE.Raycaster(), ndc = new THREE.Vector2();
const ground = new THREE.Plane(new THREE.Vector3(0, 1, 0), -Y);
function setNdc(e) { ndc.set(e.clientX / innerWidth * 2 - 1, -(e.clientY / innerHeight) * 2 + 1); ray.setFromCamera(ndc, camera); }
function cellAt(e) {
  setNdc(e);
  const p = new THREE.Vector3();
  if (!ray.ray.intersectPlane(ground, p)) return null;
  return cellMap.get(cellKey(Math.round(p.x / ISLAND.cell), Math.round(p.z / ISLAND.cell))) || null;
}
function buildingAt(e) {
  setNdc(e);
  const list = [];
  objects.forEach(o => { list.push(o.group); if (o.badge?.visible) list.push(o.badge); });
  const hit = ray.intersectObjects(list, true)[0];
  return hit ? objects.get(hit.object.userData.bid) : null;
}

const tip = $('tip');
function showTip(e, html) { tip.innerHTML = html; tip.style.display = 'block'; tip.style.left = (e.clientX + 16) + 'px'; tip.style.top = (e.clientY + 12) + 'px'; }
function transportText(b) {
  const con = connection(b);
  return con ? `Weg zum Kontor: ${PATH_TYPES[con.type].name} (−${Math.round(PATH_TYPES[con.type].bonus * 100)} %)` : 'Nicht ans Kontor angebunden: Weg bauen!';
}

function onHover(e) {
  tip.style.display = 'none';
  if (mode.kind === 'build' || mode.kind === 'path') {
    const c = cellAt(e);
    if (!c) { hover.visible = false; ghost.visible = false; return; }
    const k = cellKey(c.i, c.j), p = pathMap.get(k);
    const build = mode.kind === 'build', n = build ? sizeOf(mode.type) : 1;
    const free = build ? canPlace(mode.type, c.i, c.j) : !buildingCells.has(k) && (!p || PATH_ORDER.indexOf(p.type) < PATH_ORDER.indexOf(mode.type));
    const at = build ? centerOf(mode.type, c.i, c.j) : new THREE.Vector3(c.x, Y, c.z);
    hover.visible = true; hover.position.set(at.x, Y + 0.06, at.z); const hs = (n * 3 - 0.1) / 2.9; hover.scale.set(hs, 1, hs);
    hover.material.color.set(free ? 0x55ff77 : 0xff4433);
    ghost.visible = true; ghost.position.set(at.x, Y + 0.02, at.z);
    return;
  }
  const o = buildingAt(e);
  hover.visible = false;
  if (!o) {
    canvas.style.cursor = 'grab';
    if (mode.kind === 'demolish') { const c = cellAt(e); if (c && pathMap.has(cellKey(c.i, c.j))) showTip(e, `<b>${PATH_TYPES[pathMap.get(cellKey(c.i, c.j)).type].name}</b><br>Klicken zum Entfernen`); }
    return;
  }
  canvas.style.cursor = 'pointer';
  const d = DEFS[o.b.type], name = d.name;
  if (o.b.type === 'kontor') return showTip(e, `<b>${name}</b><br>Hierhin bringen die Träger die Waren.<br>Verbinde Gebäude mit Wegen: je besser der Weg, desto schneller.`);
  if (mode.kind === 'demolish') return showTip(e, `<b>${name}</b><br>Klicken zum Abreißen (50 % zurück)`);
  if (!d.prod) return showTip(e, `<b>${name}</b><br>${d.info}`);
  const left = Math.ceil((prodTime(o.b) * 1000 - (Date.now() - o.b.start)) / 1000);
  const [k, v] = Object.entries(d.prod)[0];
  showTip(e, `<b>${name}</b><br>${left > 0 ? `+${v} ${RES_NAME[k]} in ${left} s` : `Bereit: Klicken für +${v} ${RES_NAME[k]}`}<br><small>${transportText(o.b)}</small>`);
}

function placePath(c) {
  if (!c) return;
  const k = cellKey(c.i, c.j), d = PATH_TYPES[mode.type], old = pathMap.get(k);
  if (buildingCells.has(k)) return;
  if (old && PATH_ORDER.indexOf(old.type) >= PATH_ORDER.indexOf(mode.type)) return;
  if (!canAfford(d.cost)) { message('Nicht genug Vorräte für weitere Wege.'); return setMode({ kind: 'view' }); }
  for (const [r, v] of Object.entries(d.cost)) state.res[r] -= v;
  if (old) old.type = mode.type; else { const p = { i: c.i, j: c.j, type: mode.type }; state.paths.push(p); pathMap.set(k, p); }
  computeNetwork(); renderPathAround(c.i, c.j);
  gainXp(1); save(); updateHud();
}
function onClick(e) {
  if (mode.kind === 'path') return placePath(cellAt(e));
  if (mode.kind === 'build') {
    const c = cellAt(e); if (!c) return;
    if (!canPlace(mode.type, c.i, c.j)) return message(sizeOf(mode.type) > 1 ? `Das ${DEFS[mode.type].name} braucht ${sizeOf(mode.type)} × ${sizeOf(mode.type)} freie Felder.` : 'Hier steht schon etwas.');
    const d = DEFS[mode.type];
    if (!canAfford(d.cost)) { message('Nicht genug Vorräte!'); return setMode({ kind: 'view' }); }
    for (const [r, v] of Object.entries(d.cost)) state.res[r] -= v;
    const b = { id: state.seq++, type: mode.type, i: c.i, j: c.j, rot: ghostRot, start: Date.now() };
    state.buildings.push(b); buildingCells = buildingAt_(); spawn(b); renderAroundBuilding(b);
    fx.play('poof', centerOf(b.type, b.i, b.j).setY(Y + 0.1), { scale: 1.8 * sizeOf(b.type), fx: { seed: b.id } });
    gainXp(d.xp, centerOf(b.type, b.i, b.j).setY(Y + 3));
    if (d.prod && !connection(b)) message('Tipp: Verbinde das Gebäude mit einem Weg zum Kontor, dann geht es schneller.');
    save();
    if (!canAfford(d.cost)) setMode({ kind: 'view' }); else updateHud();
    return;
  }
  const o = buildingAt(e);
  if (mode.kind === 'demolish') {
    if (!o) {
      const c = cellAt(e), k = c && cellKey(c.i, c.j), p = k && pathMap.get(k);
      if (p) {
        for (const [r, v] of Object.entries(PATH_TYPES[p.type].cost)) state.res[r] += Math.floor(v / 2);
        state.paths = state.paths.filter(x => x !== p); pathMap.delete(k);
        computeNetwork(); renderPathAround(c.i, c.j); save(); updateHud();
      }
      return;
    }
    if (o.b.type === 'kontor') return message('Das Hafenkontor kann nicht abgerissen werden.');
    const d = DEFS[o.b.type];
    for (const [r, v] of Object.entries(d.cost)) state.res[r] += Math.floor(v / 2);
    state.buildings = state.buildings.filter(b => b.id !== o.b.id);
    buildingCells = buildingAt_();
    fx.play('poof', new THREE.Vector3(o.group.position.x, Y + 0.1, o.group.position.z), { scale: 2.6 * sizeOf(o.b.type), fx: { seed: o.b.id } });
    despawn(o.b.id); renderAroundBuilding(o.b); save(); updateHud();
    return;
  }
  if (!o) return;
  const d = DEFS[o.b.type];
  if (isReady(o.b)) {
    const [k, v] = Object.entries(d.prod)[0];
    state.res[k] += v; o.b.start = Date.now(); o.wasReady = false;
    floatText(`+${v} ${RES_NAME[k]}`, o.badge.position);
    fx.play(k === 'gold' ? 'coin-drop' : 'poof', new THREE.Vector3(o.group.position.x, o.top + 0.3, o.group.position.z), { scale: 1.5, fx: { seed: o.b.id + state.xp } });
    gainXp(Math.ceil(d.xp / 5));
    o.born = performance.now() - 200;
    save(); updateHud();
  }
}
function gainXp(n, pos) {
  const before = level(); state.xp += n;
  if (pos) floatText(`+${n} Ruhm`, pos);
  if (level() > before) {
    message(`Stufe ${level()} erreicht! Neue Gebäude und Wege verfügbar.`);
    const k = objects.get(state.buildings.find(b => b.type === 'kontor')?.id);
    if (k) {
      const p = k.group.position;
      fx.play('confetti', new THREE.Vector3(p.x, k.top + 0.5, p.z), { scale: 2 });
      fx.play('firework', new THREE.Vector3(p.x - 2, k.top + 6, p.z), { scale: 1.6, fx: { seed: level() } });
    }
  }
  updateHud();
}

// Ziehen, Klicken, Zoomen, Drehen
const pointers = new Map();
let drag = null, pinch = null;
canvas.addEventListener('contextmenu', e => e.preventDefault());
canvas.addEventListener('pointerdown', e => {
  canvas.setPointerCapture(e.pointerId);
  pointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
  if (pointers.size === 2) {
    const [a, b] = [...pointers.values()];
    pinch = { d: Math.hypot(a.x - b.x, a.y - b.y), dist: cam.dist }; drag = null; return;
  }
  const paint = mode.kind === 'path' && e.button === 0;
  drag = { x: e.clientX, y: e.clientY, moved: 0, rotate: e.button === 2 || e.button === 1, paint };
  if (paint) placePath(cellAt(e));
});
canvas.addEventListener('pointermove', e => {
  if (pointers.has(e.pointerId)) pointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
  if (pinch && pointers.size === 2) {
    const [a, b] = [...pointers.values()];
    cam.dist = THREE.MathUtils.clamp(pinch.dist * pinch.d / Math.max(1, Math.hypot(a.x - b.x, a.y - b.y)), 14, 140);
    return;
  }
  if (!drag) return onHover(e);
  if (drag.paint) { onHover(e); return placePath(cellAt(e)); }
  const dx = e.clientX - drag.x, dy = e.clientY - drag.y;
  drag.moved += Math.abs(dx) + Math.abs(dy); drag.x = e.clientX; drag.y = e.clientY;
  if (drag.moved < 6) return;
  tip.style.display = 'none'; canvas.style.cursor = 'grabbing';
  if (drag.rotate) { cam.yaw -= dx * 0.008; cam.pitch = THREE.MathUtils.clamp(cam.pitch + dy * 0.005, 0.35, 1.35); return; }
  const k = cam.dist * 0.0016;
  const s = Math.sin(cam.yaw), c = Math.cos(cam.yaw);
  cam.target.x -= (dx * c + dy * s) * k;
  cam.target.z -= (-dx * s + dy * c) * k;
  const len = Math.hypot(cam.target.x, cam.target.z);
  if (len > 45) cam.target.multiplyScalar(45 / len), cam.target.y = 1;
});
const endPointer = e => {
  pointers.delete(e.pointerId);
  if (pinch) { if (pointers.size < 2) pinch = null; drag = null; return; }
  if (drag && !drag.paint && drag.moved < 6 && e.type === 'pointerup' && !drag.rotate) onClick(e);
  drag = null; canvas.style.cursor = 'grab';
};
canvas.addEventListener('pointerup', endPointer);
canvas.addEventListener('pointercancel', endPointer);
canvas.addEventListener('wheel', e => { e.preventDefault(); cam.dist = THREE.MathUtils.clamp(cam.dist * (1 + Math.sign(e.deltaY) * 0.1), 14, 140); }, { passive: false });
const keys = new Set();
addEventListener('keydown', e => {
  keys.add(e.key.toLowerCase());
  if (e.key === 'Escape') setMode({ kind: 'view' });
  if (e.key.toLowerCase() === 'r' && ghost && mode.kind === 'build') { ghostRot = (ghostRot + 1) % 4; ghost.rotation.y = ghostRot * Math.PI / 2; }
});
addEventListener('keyup', e => keys.delete(e.key.toLowerCase()));

/* ---------- Bauleisten-Vorschaubilder ---------- */

function makeThumbs() {
  const r = new THREE.WebGLRenderer({ antialias: true, alpha: true, preserveDrawingBuffer: true });
  r.setSize(184, 140); r.toneMapping = THREE.ACESFilmicToneMapping;
  const s = new THREE.Scene();
  s.add(new THREE.HemisphereLight(0xffffff, 0x8a6f4a, 1.8));
  const l = new THREE.DirectionalLight(0xffffff, 2.2); l.position.set(3, 5, 4); s.add(l);
  const c = new THREE.PerspectiveCamera(30, 184 / 140, 0.1, 100);
  const out = {};
  const items = [...PATH_ORDER.map(t => ['path:' + t, () => createPathSample(t)]), ...BUILDABLE.map(id => [id, BUILDINGS[id]])];
  for (const [id, make] of items) {
    const m = make(); s.add(m);
    const bb = bounds(m), size = bb.getSize(new THREE.Vector3()), ctr = bb.getCenter(new THREE.Vector3());
    const d = Math.max(size.x, size.y, size.z) * 1.75;
    c.position.set(ctr.x + d * 0.7, ctr.y + d * 0.55, ctr.z + d * 0.7); c.lookAt(ctr);
    r.render(s, c); out[id] = r.domElement.toDataURL();
    s.remove(m);
  }
  r.dispose(); r.forceContextLoss?.();
  return out;
}
renderBuildBar();
if (!state.buildings.length) newGame();
else {
  state.buildings.forEach(spawn);
  pathMap = new Map(state.paths.map(p => [cellKey(p.i, p.j), p]));
  buildingCells = buildingAt_(); computeNetwork();
  pathMap.forEach((p, k) => renderPath(k));
}
updateHud();
try { renderBuildBar(makeThumbs()); } catch (err) { console.warn('Vorschaubilder fehlgeschlagen', err); }
updateHud();

/* ---------- Schleife ---------- */

function resize() { renderer.setSize(innerWidth, innerHeight, false); camera.aspect = innerWidth / innerHeight; camera.updateProjectionMatrix(); }
addEventListener('resize', resize); resize();

const t0 = performance.now(); let last = t0;
let hudTick = 0;
function frame() {
  const nowT = performance.now(), dt = Math.min((nowT - last) / 1000, 0.1), t = (nowT - t0) / 1000; last = nowT;
  if (keys.has('q')) cam.yaw += dt * 1.4;
  if (keys.has('e')) cam.yaw -= dt * 1.4;
  placeCamera();
  island.userData.update(t);
  const a = t * 0.035, R = 54;
  ship.position.set(Math.cos(a) * R, 0.1, Math.sin(a) * R);
  ship.rotation.y = -a - Math.PI / 2;
  ship.userData.update(t);
  ship.position.set(Math.cos(a) * R, 0.1 + ship.position.y, Math.sin(a) * R);
  const now = performance.now();
  objects.forEach(o => {
    const age = (now - o.born) / 400;
    if (age < 1) { const s = 0.4 + 0.6 * (1 - (1 - age) ** 3) + Math.sin(age * Math.PI) * 0.12; o.group.scale.setScalar(s * o.base); }
    else if (o.group.scale.x !== o.base) o.group.scale.setScalar(o.base);
    o.group.userData.update?.(t);
    if (o.badge) {
      const ready = isReady(o.b);
      if (ready && !o.wasReady) sendCarrier(o.b);
      o.wasReady = ready;
      o.badge.visible = ready; o.badge.position.y = o.top + 0.9 + Math.sin(t * 3 + o.b.id) * 0.2;
    }
  });
  updateCarriers(dt, t);
  fx.update(t);
  if ((hudTick += dt) > 1) { hudTick = 0; updateHud(); }
  renderer.render(scene, camera);
  requestAnimationFrame(frame);
}
document.getElementById('load').remove();
frame();
