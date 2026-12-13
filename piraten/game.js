import * as THREE from 'three';
import { createIsland, createSky, addLights, buildCells, ISLAND } from '../shared/models.js';
import { BUILDINGS } from '../shared/catalog.js';
import { createPathTile, createPathSample, PATH_TYPES, PATH_ORDER } from '../shared/paths.js';
import { createGalleon, createSloop } from '../shared/models-detail.js';
import { createFluyt, createMerchantman, createBrigantine, createWarGalleon } from '../shared/ships.js';
import { createPirate } from '../shared/kit.js';
import { createFxLayer } from '../shared/fx.js';
import { ISLES, createOuterIsland } from '../shared/islands.js';
import { createNavyFrigate, createShipOfLine, createNavyCutter, createNavyFort, createNavyOutpost } from '../shared/navy.js';
import { smoke, fire } from '../shared/kit.js';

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
  shipyard:   { name: 'Werft',          cost: { gold: 250, holz: 150 },          prod: null,         time: 0,  xp: 40, lvl: 4, info: 'Baut Schiffe · 2×2', size: 2 },
  kontor:     { name: 'Hafenkontor',    cost: {},                                prod: null,         time: 0,  xp: 0,  lvl: 99, info: 'Ziel aller Wege', size: 2 },
};
const RES_NAME = { gold: 'Gold', holz: 'Holz', rum: 'Rum' };
const SAVE_KEY = 'piraten-imperium-v1';
// Ruhm für die nächste Stufe steigt mit jeder Stufe (100, 160, 220 …): Inseln kommen erst nach gutem Aufbau
const xpAt = L => 100 * (L - 1) + 30 * (L - 1) * (L - 2);

// Schwierigkeitsgrade der Kronmarine (Zeiten in Spielsekunden, nur während das Spiel offen ist)
// Die Marine startet mit Vorsprung (höhere Marine-Stufe, besetzte Insel), wächst aber langsam.
// Erst kleine Geplänkel mit Kuttern, der große Krieg beginnt deutlich später.
const DIFFS = {
  friedlich: { name: 'Friedlich', info: 'Keine Angriffe. Die Marine bleibt in ihrer Festung.', raids: false, mult: 0.6, nl0: 1, grow: 0 },
  leicht: { name: 'Leicht', info: 'Erste Kutter nach ~20 Min., großer Krieg nach ~2 Std.', raids: true, nl0: 1, grow: 1 / 1800, skirmish: 1200, skirmishEvery: 720, war: 7200, warEvery: 540, claimEvery: 1500, loot: 0.08, mult: 0.75 },
  mittel: { name: 'Mittel', info: 'Marine mit Vorsprung. Kutter nach ~12 Min., Krieg nach ~75 Min.', raids: true, head: true, nl0: 2, grow: 1 / 1500, skirmish: 720, skirmishEvery: 540, war: 4500, warEvery: 420, claimEvery: 1200, loot: 0.15, mult: 1 },
  schwer: { name: 'Schwer', info: 'Großer Vorsprung. Kutter nach ~7 Min., Krieg nach ~45 Min.', raids: true, head: true, nl0: 3, grow: 1 / 1200, skirmish: 420, skirmishEvery: 360, war: 2700, warEvery: 300, claimEvery: 900, loot: 0.25, mult: 1.3 },
};
const HEAD_ISLE = 3; // Vorsprung: die Marine hält von Anfang an Goldsand
const KRON = ISLES.find(d => d.navy);
const freshNavy = () => ({ v: 2, clock: 0, raids: 0, nextSkirmish: null, nextRaid: null, nextClaim: null, warOn: false, won: false });
const fresh = diff => ({ res: { gold: 300, holz: 80, rum: 0 }, xp: 0, buildings: [], paths: [], ships: [], store: {}, seq: 1,
  isles: { 0: 'player', [KRON.id]: 'navy', ...(DIFFS[diff]?.head ? { [HEAD_ISLE]: 'navy' } : {}) }, diff, navy: freshNavy() });
const firstVisit = !load();
let state = load() || fresh(null);
state.paths ||= [];
state.isles ||= { 0: 'player', [KRON.id]: 'navy' };
state.navy ||= freshNavy();
if (state.navy.v !== 2) state.navy = { ...freshNavy(), clock: state.navy.clock || 0, won: !!state.navy.won };
state.ships ||= []; state.store ||= {};
function load() { try { return JSON.parse(localStorage.getItem(SAVE_KEY)); } catch { return null; } }
function save() { try { localStorage.setItem(SAVE_KEY, JSON.stringify(state)); } catch {} }
const level = () => { let L = 1; while (state.xp >= xpAt(L + 1)) L++; return L; };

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
const sun = addLights(scene, { shadowSize: 45 });
scene.add(sun.target);

const island = createIsland();
scene.add(island);
island.traverse(o => { if (o.name === 'terrain') o.userData.isl = 0; });
// weitere Inseln
const outer = ISLES.filter(d => !d.home).map(d => { const g = createOuterIsland(d); scene.add(g); return g; });
const isleInfo = ISLES.map((d, k) => d.home
  ? { def: d, center: new THREE.Vector3(0, 0, 0), R: 40, harbor: new THREE.Vector3(ISLAND.harbor.x, 0, ISLAND.harbor.z), group: island }
  : { def: d, center: outer[k - 1].userData.center, R: d.r * 1.1 + 4, harbor: outer[k - 1].userData.harbor, group: outer[k - 1] });
const terrains = [];
isleInfo.forEach(info => info.group.traverse(o => { if (o.name === 'terrain') terrains.push(o); }));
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

// Bauplätze aller Inseln auf einem gemeinsamen Raster; mitten auf der Kronfeste steht die Marine-Festung
const cells = [...buildCells().map(c => ({ ...c, isl: 0 })), ...outer.flatMap(g => g.userData.cells)]
  .filter(c => !(c.isl === KRON.id && Math.abs(c.i - KRON.ci) <= 2 && Math.abs(c.j - KRON.cj) <= 2));
const owned = isl => state.isles[isl] === 'player';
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
  const isl = cellMap.get(cellKey(i, j))?.isl;
  return footprint(type, i, j).every(([a, b]) => { const k = cellKey(a, b), c = cellMap.get(k); return c && c.isl === isl && owned(isl) && !buildingCells.has(k) && !pathMap.has(k); });
}

// Raster je Insel: sichtbar nur auf eigenen Inseln
const gridGeo = new THREE.PlaneGeometry(2.7, 2.7).rotateX(-Math.PI / 2);
const gridMat = new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.22, depthWrite: false });
const gridMeshes = ISLES.map(d => {
  const cs = cells.filter(c => c.isl === d.id);
  const m = new THREE.InstancedMesh(gridGeo, gridMat, Math.max(1, cs.length)); m.count = cs.length;
  cs.forEach((c, k) => m.setMatrixAt(k, new THREE.Matrix4().makeTranslation(c.x, Y + 0.04, c.z)));
  m.visible = false; scene.add(m); return m;
});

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
let network = { best: new Map(), parent: new Map(), root: new Map() };
const kontors = () => state.buildings.filter(b => b.type === 'kontor');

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
  // jede Insel hat ihr eigenes Kontor; ein Weg gehört zum Kontor, von dem aus er am besten erreichbar ist
  const best = new Map(), parent = new Map(), root = new Map(), open = [];
  for (const kontor of kontors()) for (const k of ringOf(kontor)) {
    const p = pathMap.get(k);
    if (p) { const q = PATH_ORDER.indexOf(p.type); if (q > (best.get(k) ?? -1)) { best.set(k, q); parent.set(k, null); root.set(k, kontor); open.push(k); } }
  }
  while (open.length) {
    open.sort((a, b) => best.get(b) - best.get(a));
    const k = open.shift(), [i, j] = k.split(',').map(Number), q = best.get(k);
    for (const [di, dj] of NB) {
      const n = cellKey(i + di, j + dj), p = pathMap.get(n); if (!p) continue;
      const nq = Math.min(q, PATH_ORDER.indexOf(p.type));
      if (nq > (best.get(n) ?? -1)) { best.set(n, nq); parent.set(n, k); root.set(n, root.get(k)); open.push(n); }
    }
  }
  network = { best, parent, root };
}
function connection(b) {
  let bestQ = -1, via = null;
  for (const k of ringOf(b)) { const q = network.best.get(k); if (q !== undefined && q > bestQ) { bestQ = q; via = k; } }
  return bestQ < 0 ? null : { type: PATH_ORDER[bestQ], via, kontor: network.root.get(via) };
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
  const kontor = con.kontor;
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

function newGame(diff = state.diff) {
  for (const id of [...objects.keys()]) despawn(id);
  for (const k of [...pathObjs.keys()]) { scene.remove(pathObjs.get(k)); pathObjs.delete(k); }
  carriers.splice(0).forEach(c => scene.remove(c.fig));
  state = fresh(diff);
  pathMap = new Map(); buildingCells = new Map();
  clearFleet(); resetNavy();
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
  const L = level(); $('xp').style.width = Math.min(100, (state.xp - xpAt(L)) / (xpAt(L + 1) - xpAt(L)) * 100) + '%';
  $('lvl').title = `${state.xp - xpAt(L)} / ${xpAt(L + 1) - xpAt(L)} Ruhm bis Stufe ${L + 1}`;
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
  gridMeshes.forEach((m, id) => m.visible = (mode.kind === 'build' || mode.kind === 'path') && owned(id));
  updateIsleUi();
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
  if ($('t-reset').dataset.confirm) { delete $('t-reset').dataset.confirm; $('t-reset').textContent = 'Neu'; setMode({ kind: 'view' }); askDifficulty(true); }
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
    const free = build ? canPlace(mode.type, c.i, c.j) : owned(c.isl) && !buildingCells.has(k) && (!p || PATH_ORDER.indexOf(p.type) < PATH_ORDER.indexOf(mode.type));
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
    if (mode.kind === 'view') { const hit = ray.intersectObjects(terrains, false)[0]; if (hit && !owned(hit.object.userData.isl)) { const d = ISLES[hit.object.userData.isl]; canvas.style.cursor = 'pointer'; showTip(e, `<b>${d.name}</b><br>${isleStatus(d).text}<br><small>Klicken für Details</small>`); } }
    if (mode.kind === 'demolish') { const c = cellAt(e); if (c && pathMap.has(cellKey(c.i, c.j))) showTip(e, `<b>${PATH_TYPES[pathMap.get(cellKey(c.i, c.j)).type].name}</b><br>Klicken zum Entfernen`); }
    return;
  }
  canvas.style.cursor = 'pointer';
  const d = DEFS[o.b.type], name = d.name;
  if (o.b.type === 'kontor' && isleOf(o.b) !== 0) { const st = storeOf(isleOf(o.b)); return showTip(e, `<b>Inselkontor ${ISLES[isleOf(o.b)].name}</b><br>Lager: ${Math.floor(st.gold)} Gold · ${Math.floor(st.holz)} Holz · ${Math.floor(st.rum)} Rum (je max. ${STORE_CAP})<br>${shipsOn(isleOf(o.b))} Handelsschiffe holen die Waren ab.`); }
  if (o.b.type === 'kontor') return showTip(e, `<b>${name}</b><br>Hierhin bringen die Träger die Waren.<br>Verbinde Gebäude mit Wegen: je besser der Weg, desto schneller.`);
  if (mode.kind === 'demolish') return showTip(e, `<b>${name}</b><br>Klicken zum Abreißen (50 % zurück)`);
  if (!d.prod) return showTip(e, `<b>${name}</b><br>${d.info}`);
  const left = Math.ceil((prodTime(o.b) * 1000 - (Date.now() - o.b.start)) / 1000);
  const [k, v0] = Object.entries(d.prod)[0], v = Math.round(v0 * (ISLES[cellMap.get(cellKey(o.b.i, o.b.j))?.isl]?.bonus?.[k] || 1));
  const colony = isleOf(o.b) !== 0;
  showTip(e, `<b>${name}</b><br>${left > 0 ? `+${v} ${RES_NAME[k]} in ${left} s` : colony ? 'Wartet: Inselkontor voll' : `Bereit: Klicken für +${v} ${RES_NAME[k]}`}<br><small>${colony ? 'Ertrag geht ins Inselkontor, Handelsschiffe bringen ihn heim. ' : ''}${transportText(o.b)}</small>`);
}

function placePath(c) {
  if (!c) return;
  const k = cellKey(c.i, c.j), d = PATH_TYPES[mode.type], old = pathMap.get(k);
  if (buildingCells.has(k) || !owned(c.isl)) return;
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
    if (!owned(c.isl)) return message('Diese Insel gehört dir nicht. Besiedle oder erobere sie zuerst.');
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
  if (!o) {
    const hit = ray.intersectObjects(terrains, false)[0];
    if (hit && !owned(hit.object.userData.isl)) openIsle(hit.object.userData.isl);
    return;
  }
  const d = DEFS[o.b.type];
  if (isReady(o.b) && isleOf(o.b) !== 0) { if (!autoHarvest(o)) message('Das Inselkontor ist voll. Schicke mehr Handelsschiffe auf die Route (Flotte).'); return; }
  if (isReady(o.b)) {
    const [k, v0] = Object.entries(d.prod)[0], v = Math.round(v0 * (ISLES[cellMap.get(cellKey(o.b.i, o.b.j))?.isl]?.bonus?.[k] || 1));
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
    const L = level(), news = [...Object.values(DEFS), ...Object.values(PATH_TYPES), ...Object.values(SHIPS)].filter(d => d.lvl === L).map(d => d.name)
      .concat(ISLES.filter(d => d.lvl === L).map(d => d.name + ' (Insel)'));
    message(`Stufe ${L} erreicht!${news.length ? ' Neu: ' + news.join(', ') : ''}`);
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
  if (len > 200) cam.target.multiplyScalar(200 / len), cam.target.y = 1;
  camFly = null;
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

/* ---------- Inseln: besiedeln, erobern, ansteuern ---------- */

let camFly = null;
function flyToIsle(isl) {
  // fremde Inseln: Blick auf Hafen und Außenposten, eigene: auf die Inselmitte
  const info = isleInfo[isl], c = owned(isl) ? info.center : info.center.clone().lerp(info.harbor, isl === KRON.id ? 0.35 : 0.6);
  camFly = { from: cam.target.clone(), to: new THREE.Vector3(c.x, 1, c.z + (isl === 0 ? 14 : 0)), d0: cam.dist, d1: isl === 0 ? 42 : isleInfo[isl].R * 2.4, t: 0 };
}
const diff = () => DIFFS[state.diff] || DIFFS.mittel;
// Marine-Stufe: Vorsprung zu Beginn, danach langsames Wachstum
const navyLevel = () => (diff().nl0 || 1) + state.navy.clock * (diff().grow || 0);
const isleStrength = d => Math.round((d.navy ? 40 + navyLevel() * 4 : d.strength + navyLevel() * 2) * diff().mult);
// Verteidigung einer Insel gegen Überfälle und Kampfkraft für Eroberungen
const DEF_VAL = { kontor: 1, tower: 2, fort: 6 };
const POW_VAL = { tower: 2, fort: 6, tavern: 1 };
const isleOf = b => cellMap.get(cellKey(b.i, b.j))?.isl;
const defenseOf = isl => state.buildings.reduce((s, b) => s + (isleOf(b) === isl ? DEF_VAL[b.type] || 0 : 0), 0);
const power = () => state.buildings.reduce((s, b) => s + (POW_VAL[b.type] || 0), 0) + fleetStr();
const conquerCost = d => d.navy ? { gold: 2000, rum: 150 } : { gold: 100 + isleStrength(d) * 20, rum: isleStrength(d) * 3 };

// Ankerfeld für ein Kontor (bzw. den Außenposten der Marine) möglichst nah am Hafen der Insel
function anchorFor(isl) {
  const h = isleInfo[isl].harbor;
  const list = cells.filter(c => c.isl === isl).sort((a, b) => Math.hypot(a.x - h.x, a.z - h.z) - Math.hypot(b.x - h.x, b.z - h.z));
  return list.find(c => footprint('kontor', c.i, c.j).every(([a, b]) => { const k = cellKey(a, b), cc = cellMap.get(k); return cc && cc.isl === isl && !buildingCells.has(k) && !pathMap.has(k); }));
}
function takeIsle(isl) {
  state.isles[isl] = 'player';
  // das Siedlerschiff bleibt als Fleute auf der neuen Handelsroute; freie Handelsschiffe fahren gleich mit
  if (!ISLES[isl].home) {
    const gift = { id: state.seq++, type: 'fluyt', route: isl }; state.ships.push(gift); spawnShip(gift);
    state.ships.filter(x => SHIPS[x.type].kind === 'trade' && x.route == null).forEach(x => x.route = isl);
  }
  refreshNavyDeco();
  const a = anchorFor(isl); if (!a) return;
  const b = { id: state.seq++, type: 'kontor', i: a.i, j: a.j, rot: 0, start: Date.now() };
  state.buildings.push(b); buildingCells = buildingAt_();
  // ein Stück Trampelpfad auf der dem Hafen abgewandten Seite
  const h = isleInfo[isl].harbor;
  const ring = ringOf(b).map(k => cellMap.get(k)).filter(c => c && c.isl === isl && !buildingCells.has(cellKey(c.i, c.j)))
    .sort((x, y) => Math.hypot(y.x - h.x, y.z - h.z) - Math.hypot(x.x - h.x, x.z - h.z));
  if (ring[0]) { const p = { i: ring[0].i, j: ring[0].j, type: 'dirt' }; state.paths.push(p); pathMap.set(cellKey(p.i, p.j), p); }
  spawn(b); computeNetwork(); pathMap.forEach((p, k) => renderPath(k));
  fx.play('confetti', centerOf('kontor', a.i, a.j).setY(Y + 4), { scale: 2 });
}

const islesEl = $('isles'), panel = $('isle-panel');
let panelIsl = null;
function isleStatus(d) {
  const st = state.isles[d.id];
  if (st === 'player') return { cls: 'own', text: d.home ? 'Heimatinsel' : 'Deine Insel' };
  if (st === 'navy') return { cls: 'navy', text: `Kronmarine · Stärke ${isleStrength(d)}` };
  return { cls: 'free', text: level() < d.lvl ? `frei · ab Stufe ${d.lvl}` : 'frei · besiedeln' };
}
// Klick auf die Marine-Anzeige: zum angreifenden Schiff fliegen
$('threat').addEventListener('click', () => {
  if (!raid) return;
  const p = raid.ship.w.position;
  camFly = { from: cam.target.clone(), to: new THREE.Vector3(p.x, 1, p.z), d0: cam.dist, d1: 55, t: 0 };
});
function renderIsles() {
  islesEl.innerHTML = ISLES.map(d => `<button class="plank isle" data-isl="${d.id}"><b>${d.name}</b><small id="isle-st-${d.id}"></small></button>`).join('');
}
islesEl.addEventListener('click', e => {
  const b = e.target.closest('[data-isl]'); if (!b) return;
  const isl = +b.dataset.isl; flyToIsle(isl);
  if (owned(isl)) { panel.hidden = true; panelIsl = null; } else openIsle(isl);
});
function updateIsleUi() {
  for (const d of ISLES) {
    const el = $('isle-st-' + d.id); if (!el) continue;
    const st = isleStatus(d); el.textContent = st.text; el.parentElement.className = 'plank isle ' + st.cls;
  }
  updateLabels();
  if (panelIsl !== null) fillPanel(panelIsl);
  const n = state.navy, D = diff();
  const raidTxt = !state.diff ? 'Schwierigkeit wählen' : n.won ? 'besiegt' : !D.raids ? 'friedlich' : raid ? raidText()
    : n.warOn ? `Krieg! Nächster Angriff in ${fmtTime(Math.max(0, n.nextRaid - n.clock))}`
    : `Geplänkel: nächster Kutter in ${fmtTime(Math.max(0, (n.nextSkirmish ?? D.skirmish) - n.clock))}<br><small>Großer Krieg in etwa ${Math.ceil(Math.max(0, D.war - n.clock) / 60)} Min.</small>`;
  $('threat').innerHTML = `<b>Kronmarine</b> · ${D.name} · Marine-Stufe ${navyLevel().toFixed(1).replace('.', ',')}<br><span class="${raid && raid.phase !== 'leave' && raid.phase !== 'sink' ? 'alarm' : ''}">${raidTxt}</span><br>${raid ? '<small>Klicken: zum Schiff</small><br>' : ''}<small>Kampfkraft ${power()} · Verteidigung hier ${defenseOf(nearestIsle())} + Flotte ${fleetStr()}</small>`;
}
function raidText() {
  const n = ISLES[raid.target].name;
  if (raid.phase === 'prep' || raid.phase === 'sail') return `${raid.name} (Stärke ${raid.str}) → ${n}: ${fmtTime(raid.eta)} · Verteidigung dort ${defenseOf(raid.target) + fleetStr()}`;
  if (raid.phase === 'battle') return `Seeschlacht vor ${n}!`;
  return raid.phase === 'sink' ? `${raid.name} sinkt` : `${raid.name} zieht ab`;
}
const fmtTime = s => `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, '0')}`;
function nearestIsle() {
  let best = 0, bd = Infinity;
  for (const info of isleInfo) { const d = Math.hypot(info.center.x - cam.target.x, info.center.z - cam.target.z); if (d < bd) { bd = d; best = info.def.id; } }
  return best;
}
function openIsle(isl) { panelIsl = isl; panel.hidden = false; fillPanel(isl); }
function fillPanel(isl) {
  const d = ISLES[isl], st = state.isles[isl];
  let body = '', btn = '';
  if (st === 'player') body = `<p>Diese Insel gehört dir.${d.bonus ? ' ' + d.info : ''}</p>`;
  else if (st === 'navy') {
    const s = isleStrength(d), cost = conquerCost(d), ok = power() >= s && canAfford(cost);
    body = `<p>${d.navy ? 'Das Hauptquartier der Kronmarine. Wer es erobert, hat die Marine besiegt.' : 'Von der Kronmarine besetzt.'}${d.bonus ? '<br>' + d.info : ''}</p>
      <p>Stärke der Besatzung: <b>${s}</b><br>Deine Kampfkraft: <b class="${power() >= s ? 'ok' : 'bad'}">${power()}</b><br><small>Kampfkraft: Fort 6 · Wachturm 2 · Taverne 1 · plus alle Kriegsschiffe (${fleetStr()})</small></p>
      <p>Angriff kostet ${costText(cost)}</p>`;
    btn = `<button class="plank tool${ok ? '' : ' off'}" id="isle-go">${d.navy ? 'Festung stürmen' : 'Insel erobern'}</button>`;
  } else {
    body = `<p>Unbewohnt. ${d.info}</p><p>Besiedeln kostet ${costText(d.cost)}${level() < d.lvl ? `<br><b class="bad">ab Stufe ${d.lvl}</b>` : ''}</p>`;
    btn = `<button class="plank tool${level() >= d.lvl && canAfford(d.cost) ? '' : ' off'}" id="isle-go">Besiedeln</button>`;
  }
  panel.innerHTML = `<button class="x" id="isle-x" aria-label="Schließen">✕</button><h3>${d.name}</h3>${body}${btn}`;
}
panel.addEventListener('click', e => {
  if (e.target.id === 'isle-x') { panel.hidden = true; panelIsl = null; return; }
  if (e.target.id !== 'isle-go') return;
  const isl = panelIsl, d = ISLES[isl], st = state.isles[isl];
  if (st === 'navy') {
    const s = isleStrength(d), cost = conquerCost(d);
    if (power() < s) return message(`Zu schwach: Kampfkraft ${power()} von ${s}. Baue Forts, Wachtürme, Tavernen und Kriegsschiffe.`);
    if (!canAfford(cost)) return message(`Nicht genug Vorräte: ${costText(cost)}`);
    for (const [r, v] of Object.entries(cost)) state.res[r] -= v;
    battleAt(isleInfo[isl].harbor, 8);
    setTimeout(() => {
      state.res.gold += s * 25;
      takeIsle(isl); gainXp(s * 5, isleInfo[isl].center.clone().setY(8));
      if (d.navy) { state.navy.won = true; endRaid(); message('Sieg! Die Kronfeste ist gefallen, die Kronmarine ist besiegt.'); fx.play('firework', isleInfo[isl].center.clone().setY(14), { scale: 3 }); }
      else message(`${d.name} erobert! +${s * 25} Gold`);
      save(); updateHud();
    }, 3200);
  } else if (!st) {
    if (level() < d.lvl) return message(`${d.name} kann ab Stufe ${d.lvl} besiedelt werden.`);
    if (!canAfford(d.cost)) return message(`Nicht genug Vorräte: ${costText(d.cost)}`);
    for (const [r, v] of Object.entries(d.cost)) state.res[r] -= v;
    takeIsle(isl); gainXp(40, isleInfo[isl].center.clone().setY(6));
    message(`${d.name} besiedelt! Das Kontor steht am Hafen.`);
    save();
  }
  panel.hidden = true; panelIsl = null; updateHud();
});

// Namensschilder über den Inseln
const labels = ISLES.map(d => {
  const c = document.createElement('canvas'); c.width = 512; c.height = 128;
  const tex = new THREE.CanvasTexture(c); tex.colorSpace = THREE.SRGBColorSpace;
  const sp = new THREE.Sprite(new THREE.SpriteMaterial({ map: tex, depthWrite: false, transparent: true }));
  const info = isleInfo[d.id]; sp.position.set(info.center.x, 18, info.center.z); sp.scale.set(18, 4.5, 1);
  sp.userData = { c, tex, key: '' }; scene.add(sp); return sp;
});
function updateLabels() {
  ISLES.forEach((d, k) => {
    const sp = labels[k], st = isleStatus(d), key = st.text + st.cls;
    if (sp.userData.key === key) return; sp.userData.key = key;
    const x = sp.userData.c.getContext('2d'); x.clearRect(0, 0, 512, 128);
    x.fillStyle = st.cls === 'navy' ? '#1f3a72e6' : st.cls === 'own' ? '#2f6b34e6' : '#5b3a1fe6';
    x.beginPath(); x.roundRect(8, 8, 496, 112, 24); x.fill();
    x.fillStyle = '#f4e6c4'; x.textAlign = 'center'; x.font = "700 46px 'Pirata One', Outfit, serif"; x.fillText(d.name, 256, 58);
    x.font = '600 28px Outfit, sans-serif'; x.fillText(st.text, 256, 100);
    sp.userData.tex.needsUpdate = true;
  });
}

/* ---------- Kronmarine: Festung, Patrouillen, Überfälle ---------- */

const kronFort = createNavyFort();
kronFort.position.set(KRON.ci * ISLAND.cell, Y, KRON.cj * ISLAND.cell); kronFort.rotation.y = Math.atan2(isleInfo[KRON.id].harbor.x - kronFort.position.x, isleInfo[KRON.id].harbor.z - kronFort.position.z);
scene.add(kronFort);
const SHIP_MAKERS = { cutter: createNavyCutter, frigate: createNavyFrigate, line: createShipOfLine };
const SHIP_NAMES = { cutter: 'Marine-Kutter', frigate: 'Marine-Fregatte', line: 'Linienschiff' };
const SHIP_A = { cutter: 'Ein', frigate: 'Eine', line: 'Ein' };
function makeShip(kind) { const s = SHIP_MAKERS[kind](); const w = new THREE.Group(); w.add(s); scene.add(w); return { w, s }; }
const offshore = (isl, from, extra = 0) => { const i = isleInfo[isl], d = new THREE.Vector3(from.x - i.center.x, 0, from.z - i.center.z).normalize(); return i.center.clone().addScaledVector(d, i.R + extra).setY(0.1); };
function harborWater(isl) { const i = isleInfo[isl]; const d = i.harbor.clone().sub(i.center).setY(0).normalize(); return i.harbor.clone().addScaledVector(d, 8).setY(0.1); }

// Ankerplatz-Schiffe und Patrouillen an der Kronfeste und an Außenposten
const anchored = [];
{
  const i = isleInfo[KRON.id], hw = harborWater(KRON.id).add(i.harbor.clone().sub(i.center).setY(0).normalize().multiplyScalar(8)), line = makeShip('line');
  line.w.position.copy(hw); line.w.rotation.y = Math.atan2(-(hw.z - isleInfo[KRON.id].center.z), hw.x - isleInfo[KRON.id].center.x) + Math.PI / 2;
  anchored.push(line);
}
const patrols = [0, Math.PI].map((a0, k) => ({ ...makeShip(k ? 'frigate' : 'cutter'), a0, isl: KRON.id, speed: k ? 0.05 : 0.08 }));
const navyDeco = new Map(); // Insel -> { post, ship }
function refreshNavyDeco() {
  for (const d of ISLES) {
    if (d.home || d.navy) continue;
    const held = state.isles[d.id] === 'navy', has = navyDeco.get(d.id);
    if (held && !has) {
      const a = anchorFor(d.id); if (!a) continue;
      const post = createNavyOutpost(); post.position.copy(centerOf('kontor', a.i, a.j));
      const h = isleInfo[d.id].harbor; post.rotation.y = Math.atan2(h.x - post.position.x, h.z - post.position.z);
      scene.add(post);
      const ship = makeShip('cutter'), hw = harborWater(d.id); ship.w.position.copy(hw); ship.w.rotation.y = Math.random() * 6;
      navyDeco.set(d.id, { post, ship });
    } else if (!held && has) {
      scene.remove(has.post); scene.remove(has.ship.w); navyDeco.delete(d.id);
      fx.play('poof', has.post.position.clone(), { scale: 4 });
    }
  }
}

// Seeweg um Inseln herum (Umwege an Inseln, die im Weg liegen)
function route(a, b, skip, depth = 0) {
  if (depth < 3) for (const info of isleInfo) {
    if (skip.includes(info.def.id)) continue;
    const ab = b.clone().sub(a), t = THREE.MathUtils.clamp(info.center.clone().sub(a).dot(ab) / ab.lengthSq(), 0, 1);
    const close = a.clone().addScaledVector(ab, t), dist = Math.hypot(close.x - info.center.x, close.z - info.center.z), R = info.R + 6;
    if (dist < R && t > 0.02 && t < 0.98) {
      let dir = close.clone().sub(info.center).setY(0);
      if (dir.lengthSq() < 1) dir.set(-ab.z, 0, ab.x);
      const wp = info.center.clone().addScaledVector(dir.normalize(), R + 8).setY(0.1);
      return [...route(a, wp, skip, depth + 1), ...route(wp, b, skip, depth + 1).slice(1)];
    }
  }
  return [a, b];
}

let raid = null;
const balls = [], burning = [];
function resetNavy() {
  endRaid();
  burning.splice(0).forEach(f => f.parent.remove(f.grp));
  refreshNavyDeco();
}
function endRaid() { if (raid) { scene.remove(raid.ship.w); raid = null; } }
function startRaid(skirmish = false) {
  const D = diff(), n = state.navy;
  const mine = ISLES.filter(d => owned(d.id));
  const target = skirmish ? 0 : mine[Math.floor(Math.random() * mine.length)].id;
  const bases = ISLES.filter(d => state.isles[d.id] === 'navy');
  if (!bases.length) return;
  const tc = isleInfo[target].center;
  const base = bases.sort((a, b) => isleInfo[a.id].center.distanceTo(tc) - isleInfo[b.id].center.distanceTo(tc))[0].id;
  // Geplänkel: einzelne Kutter (Stärke 1–3); im Krieg wächst die Stärke mit der Marine-Stufe
  const nl = navyLevel();
  const str = skirmish ? 1 + Math.floor(Math.random() * Math.min(3, nl)) : Math.round((2 + nl * 1.5) * D.mult); n.raids++;
  const kind = str <= 3 ? 'cutter' : str <= 8 ? 'frigate' : 'line';
  const start = offshore(base, tc, 4), goal = offshore(target, isleInfo[base].center, 3);
  const pts = route(start, goal, [base, target]);
  const ship = makeShip(kind); ship.w.position.copy(start);
  const len = pts.reduce((s, p, i) => i ? s + p.distanceTo(pts[i - 1]) : 0, 0), speed = kind === 'cutter' ? 4.2 : kind === 'frigate' ? 3.4 : 2.8, PREP = 20;
  raid = { ship, kind, name: SHIP_NAMES[kind], str, target, base, pts, seg: 0, u: 0, speed, phase: 'prep', t: 0, fireT: 0, eta: PREP + len / speed };
  message(`Alarm! ${SHIP_A[kind]} ${SHIP_NAMES[kind]} (Stärke ${str}) läuft aus und nimmt Kurs auf ${ISLES[target].name}. Ankunft in etwa ${Math.round(raid.eta)} s, Verteidigung dort: ${defenseOf(target) + fleetStr()}.`);
  updateHud();
}
function claimIsle() {
  const free = ISLES.filter(d => !d.home && !d.navy && !state.isles[d.id]);
  if (!free.length) return;
  const d = free[Math.floor(Math.random() * free.length)];
  state.isles[d.id] = 'navy'; refreshNavyDeco(); save();
  message(`Die Kronmarine hat ${d.name} besetzt! Erobere die Insel zurück.`);
  updateHud();
}
function shoot(from, to, onHit) {
  const m = new THREE.Mesh(new THREE.SphereGeometry(0.22, 8, 6), new THREE.MeshStandardMaterial({ color: 0x1a1a1e }));
  m.position.copy(from); scene.add(m);
  fx.play('poof', from.clone(), { scale: 1.2 });
  balls.push({ m, from: from.clone(), to: to.clone(), t: 0, dur: 0.6 + from.distanceTo(to) / 40, onHit });
}
function battleAt(pos, n) {
  const from = pos.clone().add(new THREE.Vector3(0, 2, 0));
  for (let i = 0; i < n; i++) setTimeout(() => shoot(from.clone().add(new THREE.Vector3((Math.random() - 0.5) * 6, 0, (Math.random() - 0.5) * 6)),
    pos.clone().add(new THREE.Vector3((Math.random() - 0.5) * 10, 1, (Math.random() - 0.5) * 10)), p => fx.play('poof', p, { scale: 2.2 })), i * 350);
}
function burn(b) {
  const o = objects.get(b.id); if (!o) return;
  const grp = new THREE.Group(); grp.position.set(o.group.position.x, o.top * 0.7, o.group.position.z);
  grp.add(fire(0, 0, 0, 2.2)); const sm = smoke(10, 5, 0.3); sm.position.y = 0.6; grp.add(sm);
  scene.add(grp); burning.push({ grp, parent: scene, until: performance.now() + 25000 });
}
function resolveRaid() {
  const D = diff(), isl = raid.target, def = defenseOf(isl) + fleetStr(), name = ISLES[isl].name;
  if (def >= raid.str) {
    const g = raid.str * 15;
    state.res.gold += g; gainXp(raid.str * 3, raid.ship.w.position.clone().setY(6));
    message(`Sieg bei ${name}! ${raid.kind === 'frigate' ? 'Die' : 'Der'} ${raid.name} sinkt (Verteidigung ${def} gegen ${raid.str}). +${g} Gold`);
    raid.phase = 'sink'; raid.t = 0;
  } else {
    // auf der Heimatinsel wird die Schatzkammer geplündert, auf Kolonien das Inselkontor
    const pot = isl === 0 ? state.res : storeOf(isl);
    const lg = Math.floor(pot.gold * D.loot * (isl === 0 ? 1 : 3)), lr = Math.floor(pot.rum * D.loot * (isl === 0 ? 1 : 3));
    pot.gold -= lg; pot.rum -= lr;
    const prod = state.buildings.filter(b => isleOf(b) === isl && DEFS[b.type].prod);
    for (let k = 0; k < 2 && prod.length; k++) { const b = prod.splice(Math.floor(Math.random() * prod.length), 1)[0]; b.start = Date.now(); burn(b); }
    message(`${name} geplündert! −${lg} Gold, −${lr} Rum (Verteidigung ${def} gegen ${raid.str}). Baue Wachtürme, Forts oder Kriegsschiffe!`);
    raid.phase = 'leave'; raid.pts = route(raid.ship.w.position.clone(), harborWater(raid.base), [raid.base, isl]); raid.seg = 0; raid.u = 0;
  }
  save(); updateHud();
}
function sail(r, dt) {
  const a = r.pts[r.seg], b = r.pts[r.seg + 1];
  if (!b) return true;
  const len = a.distanceTo(b) || 0.01;
  r.u += dt * r.speed / len;
  if (r.u >= 1) { r.seg++; r.u = 0; return !r.pts[r.seg + 1]; }
  r.ship.w.position.lerpVectors(a, b, r.u);
  const want = Math.atan2(-(b.z - a.z), b.x - a.x);
  let d = want - r.ship.w.rotation.y; d = Math.atan2(Math.sin(d), Math.cos(d));
  r.ship.w.rotation.y += d * Math.min(1, dt * 2);
  return false;
}
function navyUpdate(dt, t) {
  const n = state.navy, D = diff();
  if (state.diff && D.raids && !n.won) {
    n.clock += dt;
    n.nextSkirmish ??= D.skirmish;
    if (!n.warOn && n.clock >= D.war) {
      n.warOn = true; n.nextRaid = n.clock + 60; n.nextClaim = n.clock + D.claimEvery / 2;
      message('Die Kronmarine erklärt den Krieg! Ab jetzt kommen Fregatten und Linienschiffe, und freie Inseln werden besetzt.');
    }
    if (!n.warOn) { if (!raid && n.clock >= n.nextSkirmish) { n.nextSkirmish = n.clock + D.skirmishEvery; startRaid(true); } }
    else {
      if (!raid && n.clock >= n.nextRaid) { n.nextRaid = n.clock + D.warEvery; startRaid(); }
      if (n.clock >= n.nextClaim) { n.nextClaim = n.clock + D.claimEvery; claimIsle(); }
    }
  }
  anchored.forEach(s => s.s.userData.update(t));
  // Inselschilder nur aus der Ferne
  labels.forEach((sp, k) => { const c = isleInfo[k].center; sp.visible = k !== 0 && Math.hypot(cam.target.x - c.x, cam.target.z - c.z) > isleInfo[k].R * 1.3; });
  for (const p of patrols) {
    const c = isleInfo[p.isl].center, R = isleInfo[p.isl].R + 10, a = p.a0 + t * p.speed;
    p.w.position.set(c.x + Math.cos(a) * R, 0.1, c.z + Math.sin(a) * R); p.w.rotation.y = -a - Math.PI / 2;
    p.s.userData.update(t);
  }
  navyDeco.forEach(d => { d.post.userData.update?.(t); d.ship.s.userData.update(t); });
  if (raid) {
    raid.ship.s.userData.update(t);
    if (raid.phase === 'prep') { raid.t += dt; raid.eta = Math.max(0, raid.eta - dt); if (raid.t > 20) { raid.phase = 'sail'; raid.t = 0; } }
    else if (raid.phase === 'sail') { raid.eta = Math.max(0, raid.eta - dt); if (sail(raid, dt)) { raid.phase = 'battle'; raid.t = 0; } }
    else if (raid.phase === 'battle') {
      raid.t += dt; raid.fireT -= dt;
      if (raid.fireT <= 0) {
        raid.fireT = 0.45;
        const isl = raid.target, sp = raid.ship.w.position.clone().setY(2);
        const targets = state.buildings.filter(b => isleOf(b) === isl);
        const tb = targets[Math.floor(Math.random() * targets.length)];
        const tp = tb ? centerOf(tb.type, tb.i, tb.j).setY(Y + 1) : isleInfo[isl].harbor.clone().setY(1);
        const fs = fightingShips();
        if (fs.length && Math.random() < 0.35) { const f = fs[Math.floor(Math.random() * fs.length)]; shoot(f.ship.w.position.clone().setY(2), sp.clone(), p => fx.play('poof', p, { scale: 2 })); }
        else if (Math.random() < 0.55 || !defenseOf(isl)) shoot(sp, tp.add(new THREE.Vector3((Math.random() - 0.5) * 3, 0, (Math.random() - 0.5) * 3)), p => fx.play('poof', p, { scale: 2 }));
        else {
          const guns = targets.filter(b => DEF_VAL[b.type]);
          const g = guns[Math.floor(Math.random() * guns.length)];
          shoot(centerOf(g.type, g.i, g.j).setY(Y + 2.5), sp.clone().add(new THREE.Vector3((Math.random() - 0.5) * 4, 0, (Math.random() - 0.5) * 4)), p => fx.play('poof', p, { scale: 2 }));
        }
      }
      if (raid.t > 5) resolveRaid();
    } else if (raid.phase === 'leave') { if (sail(raid, dt)) endRaid(); }
    else if (raid.phase === 'sink') {
      raid.t += dt;
      raid.ship.w.position.y = -raid.t * 1.6; raid.ship.w.rotation.z = Math.min(0.7, raid.t * 0.25); raid.ship.w.rotation.x = raid.t * 0.05;
      if (Math.random() < dt * 4) fx.play('poof', raid.ship.w.position.clone().setY(0.5).add(new THREE.Vector3((Math.random() - 0.5) * 6, 0, (Math.random() - 0.5) * 3)), { scale: 2 });
      if (raid.t > 5) endRaid();
    }
  }
  for (let i = balls.length - 1; i >= 0; i--) {
    const b = balls[i]; b.t += dt / b.dur;
    if (b.t >= 1) { scene.remove(b.m); balls.splice(i, 1); b.onHit?.(b.to); continue; }
    b.m.position.lerpVectors(b.from, b.to, b.t); b.m.position.y += Math.sin(b.t * Math.PI) * b.from.distanceTo(b.to) * 0.18;
  }
  const now = performance.now();
  for (let i = burning.length - 1; i >= 0; i--) {
    const f = burning[i]; f.grp.traverse(o => o.userData.update?.(t));
    if (now > f.until) { scene.remove(f.grp); burning.splice(i, 1); }
  }
}

/* ---------- Flotte: Werft, Handelsschiffe, Kriegsschiffe ---------- */

// Handelsschiffe holen die Erträge der Kolonien (Inselkontor) in die Schatzkammer der Heimatinsel.
// Kriegsschiffe kreuzen vor der Heimatinsel, fangen Angreifer ab und zählen zur Kampfkraft.
const SHIPS = {
  sloop:    { name: 'Handelsschaluppe',  kind: 'trade', cap: 40,  speed: 4.6, lvl: 5, xp: 15, cost: { gold: 150, holz: 80 },              make: createSloop,       info: 'klein und schnell' },
  fluyt:    { name: 'Fleute',            kind: 'trade', cap: 120, speed: 3.9, lvl: 6, xp: 30, cost: { gold: 350, holz: 200 },             make: createFluyt,       info: 'der Lastesel der Meere' },
  merchant: { name: 'Kauffahrer',        kind: 'trade', cap: 300, speed: 3.5, lvl: 8, xp: 60, cost: { gold: 800, holz: 450, rum: 40 },    make: createMerchantman, info: 'riesiger Laderaum' },
  brig:     { name: 'Kaperbrigantine',   kind: 'war',   str: 3,   speed: 4.8, lvl: 4, xp: 25, cost: { gold: 200, holz: 120, rum: 15 },    make: createBrigantine,  info: 'schnell, 8 Kanonen' },
  galleon:  { name: 'Kriegsgaleone',     kind: 'war',   str: 7,   speed: 3.8, lvl: 6, xp: 50, cost: { gold: 500, holz: 300, rum: 40 },    make: createGalleon,     info: '20 Kanonen' },
  black:    { name: 'Schwarze Galeone',  kind: 'war',   str: 15,  speed: 3.6, lvl: 9, xp: 100, cost: { gold: 1500, holz: 700, rum: 120 }, make: createWarGalleon,  info: 'Flaggschiff, gefürchtet' },
};
const SHIP_ORDER = Object.keys(SHIPS);
const STORE_CAP = 500;
const storeOf = isl => (state.store[isl] ||= { gold: 0, holz: 0, rum: 0 });
const hasYard = () => state.buildings.some(b => b.type === 'shipyard');
function warships() { return state.ships.filter(s => SHIPS[s.type]?.kind === 'war'); }
function fleetStr() { return warships().reduce((a, s) => a + SHIPS[s.type].str, 0); }
const tradeShips = () => state.ships.filter(s => SHIPS[s.type]?.kind === 'trade');
const colonies = () => ISLES.filter(d => !d.home && owned(d.id));

// Kolonie-Gebäude ernten selbst ins Inselkontor (solange Platz ist)
function autoHarvest(o) {
  const d = DEFS[o.b.type], isl = isleOf(o.b), st = storeOf(isl);
  const [k, v0] = Object.entries(d.prod)[0], v = Math.round(v0 * (ISLES[isl]?.bonus?.[k] || 1));
  if (st[k] >= STORE_CAP) return false;
  st[k] = Math.min(STORE_CAP, st[k] + v); o.b.start = Date.now(); o.wasReady = false;
  if (o.group.position.distanceTo(cam.target) < 70) fx.play('poof', new THREE.Vector3(o.group.position.x, o.top + 0.3, o.group.position.z), { scale: 1 });
  gainXp(Math.ceil(d.xp / 5));
  return true;
}

const fleet = new Map(); // id -> Laufzeitobjekt
const homeWater = () => harborWater(0);
function berth(id) {
  const hw = homeWater(), k = id % 8;
  return hw.clone().add(new THREE.Vector3((k - 3.5) * 7, 0, 6 + Math.floor(k / 4) * 2));
}
const routeCache = new Map();
function tradePath(isl) {
  if (!routeCache.has(isl)) routeCache.set(isl, route(homeWater(), harborWater(isl), [0, isl]));
  return routeCache.get(isl);
}
function spawnShip(data) {
  const def = SHIPS[data.type]; if (!def) return;
  const s = def.make(), w = new THREE.Group(); w.add(s); scene.add(w);
  const o = { data, ship: { w, s }, speed: def.speed, phase: 'idle', t: Math.random() * 3, pts: null, seg: 0, u: 0, cargo: null, ang: 0, mode: 'patrol', k: fleet.size };
  if (def.kind === 'war') { o.ang = (data.id * 2.4) % (Math.PI * 2); o.R = 56 + (data.id % 3) * 7; }
  else { w.position.copy(berth(data.id)); w.rotation.y = Math.PI / 2; }
  fleet.set(data.id, o);
  return o;
}
function clearFleet() { fleet.forEach(o => scene.remove(o.ship.w)); fleet.clear(); }
const go = (o, pts) => { o.pts = pts; o.seg = 0; o.u = 0; };

function fleetUpdate(dt, t) {
  fleet.forEach(o => {
    const def = SHIPS[o.data.type], w = o.ship.w;
    if (w.position.distanceTo(cam.target) < 160) o.ship.s.userData.update(t);
    if (def.kind === 'trade') return tradeStep(o, def, dt);
    warStep(o, def, dt, t);
  });
}
function tradeStep(o, def, dt) {
  const isl = o.data.route;
  if (o.phase === 'idle') {
    if (isl != null && owned(isl)) { const p = tradePath(isl); go(o, [o.ship.w.position.clone(), ...p]); o.phase = 'out'; o.dest = isl; }
  } else if (o.phase === 'out') { if (sail(o, dt)) { o.phase = 'load'; o.t = 0; } }
  else if (o.phase === 'load') {
    o.t += dt;
    const st = storeOf(o.dest), total = st.gold + st.holz + st.rum;
    if (o.t > 3 && (total > 0 || o.t > 12)) {
      // nach Anteil laden, bis der Laderaum voll ist
      const k = total ? Math.min(1, def.cap / total) : 0;
      o.cargo = {}; for (const r of ['gold', 'holz', 'rum']) { const v = Math.floor(st[r] * k); o.cargo[r] = v; st[r] -= v; }
      go(o, [...tradePath(o.dest)].reverse().concat([berth(o.data.id)])); o.phase = 'back';
    }
  } else if (o.phase === 'back') { if (sail(o, dt)) { o.phase = 'unload'; o.t = 0; } }
  else if (o.phase === 'unload') {
    o.t += dt;
    if (o.t > 2) {
      const c = o.cargo || {}, parts = Object.entries(c).filter(([, v]) => v > 0);
      for (const [r, v] of parts) state.res[r] += v;
      if (parts.length && o.ship.w.position.distanceTo(cam.target) < 90) {
        floatText(parts.map(([r, v]) => `+${v} ${RES_NAME[r]}`).join(' '), o.ship.w.position.clone().setY(5));
        fx.play('coin-drop', o.ship.w.position.clone().setY(3), { scale: 1.5 });
      }
      o.cargo = null; o.phase = 'idle'; updateHud();
    }
  }
}
function warStep(o, def, dt, t) {
  const w = o.ship.w, threat = raid && (raid.phase === 'battle' || (raid.phase === 'sail' && raid.eta < 35));
  if (threat && (o.mode === 'patrol' || o.mode === 'return')) {
    const goal = raid.pts[raid.pts.length - 1], k = o.k % 4;
    const off = new THREE.Vector3(Math.cos(k * 1.6) * 9, 0, Math.sin(k * 1.6) * 9);
    go(o, route(w.position.clone(), goal.clone().add(off), [])); o.mode = 'go';
  } else if (!threat && (o.mode === 'go' || o.mode === 'fight')) {
    const a = Math.atan2(w.position.z, w.position.x); o.ang = a;
    go(o, route(w.position.clone(), new THREE.Vector3(Math.cos(a) * o.R, 0.1, Math.sin(a) * o.R), [])); o.mode = 'return';
  }
  if (o.mode === 'patrol') {
    o.ang += dt * def.speed * 0.35 / o.R;
    w.position.set(Math.cos(o.ang) * o.R, 0.1, Math.sin(o.ang) * o.R); w.rotation.y = -o.ang - Math.PI / 2;
  } else if (o.mode === 'go') { if (sail(o, dt)) o.mode = 'fight'; }
  else if (o.mode === 'return') { if (sail(o, dt)) o.mode = 'patrol'; }
  else if (o.mode === 'fight' && raid) {
    const d = raid.ship.w.position.clone().sub(w.position);
    const want = Math.atan2(-d.z, d.x) + Math.PI / 2; let dd = want - w.rotation.y; dd = Math.atan2(Math.sin(dd), Math.cos(dd)); w.rotation.y += dd * Math.min(1, dt);
  }
}
// Kriegsschiffe, die gerade am Gefecht teilnehmen
const fightingShips = () => [...fleet.values()].filter(o => o.mode === 'fight');

function buildShip(type) {
  const def = SHIPS[type];
  if (!hasYard()) return message('Du brauchst zuerst eine Werft (ab Stufe 4).');
  if (level() < def.lvl) return message(`${def.name} gibt es ab Stufe ${def.lvl}.`);
  if (!canAfford(def.cost)) return message(`Nicht genug Vorräte: ${costText(def.cost)}`);
  for (const [r, v] of Object.entries(def.cost)) state.res[r] -= v;
  const data = { id: state.seq++, type, route: null };
  // neue Handelsschiffe fahren gleich die Route mit dem vollsten Inselkontor
  if (def.kind === 'trade') {
    const c = colonies().sort((a, b) => fill(b.id) / (1 + shipsOn(b.id)) - fill(a.id) / (1 + shipsOn(a.id)))[0];
    if (c) data.route = c.id;
  }
  state.ships.push(data); const o = spawnShip(data);
  fx.play('confetti', o.ship.w.position.clone().setY(4), { scale: 2 });
  gainXp(def.xp, o.ship.w.position.clone().setY(6));
  message(`${def.name} vom Stapel gelaufen!${data.route != null ? ' Fährt die Route nach ' + ISLES[data.route].name + '.' : ''}`);
  save(); updateHud(); renderFleet();
}
const fill = isl => { const s = storeOf(isl); return s.gold + s.holz + s.rum; };
const shipsOn = isl => state.ships.filter(s => s.route === isl).length;
const capOn = isl => state.ships.filter(s => s.route === isl).reduce((a, s) => a + SHIPS[s.type].cap, 0);

// Panel "Flotte & Handel"
const fleetEl = $('fleet');
let thumbs = {};
function renderFleet() {
  if (fleetEl.hidden) return;
  const L = level(), yard = hasYard();
  const card = k => {
    const d = SHIPS[k], n = state.ships.filter(s => s.type === k).length, off = !yard || L < d.lvl || !canAfford(d.cost);
    return `<div class="scard${off ? ' off' : ''}">${thumbs['ship:' + k] ? `<img src="${thumbs['ship:' + k]}" alt="">` : ''}
      <b>${d.name}</b><small>${d.kind === 'trade' ? `Laderaum ${d.cap}` : `Stärke ${d.str}`} · ${d.info}</small>
      <small>${costText(d.cost)}</small>
      ${L < d.lvl ? `<small class="bad">ab Stufe ${d.lvl}</small>` : `<button class="plank tool" data-build="${k}">Bauen</button>`}
      ${n ? `<em>${n}×</em>` : ''}</div>`;
  };
  const idle = tradeShips().filter(s => s.route == null).length;
  const routes = colonies().map(d => {
    const st = storeOf(d.id), full = Math.max(st.gold, st.holz, st.rum) >= STORE_CAP;
    return `<div class="route"><b>${d.name}</b> <span class="${full ? 'bad' : ''}">Lager: ${Math.floor(st.gold)} Gold · ${Math.floor(st.holz)} Holz · ${Math.floor(st.rum)} Rum${full ? ' (voll!)' : ''}</span>
      <span class="ctl"><button class="plank tool" data-route="${d.id}" data-d="-1" aria-label="Schiff abziehen">−</button>
      ${shipsOn(d.id)} Schiffe · ${capOn(d.id)} Laderaum
      <button class="plank tool" data-route="${d.id}" data-d="1" aria-label="Schiff zuteilen">+</button></span></div>`;
  }).join('') || '<p><small>Noch keine Kolonie. Sobald du eine Insel besiedelst, bringt eine kostenlose Fleute ihre Waren nach Hause.</small></p>';
  fleetEl.innerHTML = `<button class="x" id="fleet-x" aria-label="Schließen">✕</button><h3>Flotte &amp; Handel</h3>
    ${yard ? '' : '<p class="bad">Baue eine Werft (ab Stufe 4), dann kannst du hier Schiffe bauen.</p>'}
    <h4>Handelsschiffe</h4><div class="srow">${SHIP_ORDER.filter(k => SHIPS[k].kind === 'trade').map(card).join('')}</div>
    <h4>Kriegsschiffe</h4><div class="srow">${SHIP_ORDER.filter(k => SHIPS[k].kind === 'war').map(card).join('')}</div>
    <h4>Handelsrouten</h4>${routes}<p><small>Im Hafen frei: ${idle} Handelsschiffe · Inselkontore fassen je ${STORE_CAP} pro Ware.</small></p>
    <h4>Kriegsflotte</h4><p>${warships().length} Schiffe · Stärke ${fleetStr()}<br><small>Kreuzt vor der Schädelbucht, fängt Angreifer vor jeder deiner Inseln ab und zählt zur Kampfkraft.</small></p>`;
}
fleetEl.addEventListener('click', e => {
  if (e.target.id === 'fleet-x') { fleetEl.hidden = true; return; }
  const b = e.target.closest('button'); if (!b) return;
  if (b.dataset.build) return buildShip(b.dataset.build);
  if (b.dataset.route) {
    const isl = +b.dataset.route;
    if (b.dataset.d === '1') {
      const s = tradeShips().filter(x => x.route == null).sort((a, c) => SHIPS[c.type].cap - SHIPS[a.type].cap)[0];
      if (!s) return message('Kein freies Handelsschiff im Hafen. Baue eins in der Werft oder ziehe eins von einer anderen Route ab.');
      s.route = isl;
    } else {
      const s = state.ships.filter(x => x.route === isl).sort((a, c) => SHIPS[a.type].cap - SHIPS[c.type].cap)[0];
      if (s) s.route = null;
    }
    save(); renderFleet();
  }
});
$('t-fleet').onclick = () => { fleetEl.hidden = !fleetEl.hidden; renderFleet(); };
state.ships.forEach(spawnShip);

// Schwierigkeitsauswahl (neues Spiel oder alter Spielstand ohne Einstellung)
function askDifficulty(isNew) {
  const box = $('diff');
  box.querySelector('.opts').innerHTML = Object.entries(DIFFS).map(([k, d]) => `<button class="plank opt" data-d="${k}"><b>${d.name}</b><small>${d.info}</small></button>`).join('');
  box.querySelector('p').textContent = isNew ? 'Neues Spiel: Wie stark soll die Kronmarine sein?' : firstVisit ? 'Die Kronmarine beherrscht die Gewässer. Wie stark soll sie sein?' : 'Neu: die Kronmarine! Wähle, wie stark sie sein soll. Dein Spielstand bleibt erhalten.';
  box.hidden = false;
  box.onclick = e => {
    const b = e.target.closest('[data-d]');
    if (!b) { if (e.target === box && state.diff) box.hidden = true; return; }
    box.hidden = true;
    if (isNew) { newGame(b.dataset.d); flyToIsle(0); message(`Neue Insel, neues Glück! Schwierigkeit: ${DIFFS[b.dataset.d].name}`); }
    else {
      state.diff = b.dataset.d; state.navy = freshNavy();
      if (DIFFS[state.diff].head && !state.isles[HEAD_ISLE]) { state.isles[HEAD_ISLE] = 'navy'; refreshNavyDeco(); }
      save(); updateHud(); message(`Schwierigkeit: ${DIFFS[b.dataset.d].name}. Viel Erfolg, Kapitän!`); }
  };
}
renderIsles();
refreshNavyDeco();
// Testzugang: piraten/index.html?debug
if (location.search.includes('debug')) window.__pi = { get state() { return state; }, cells, canPlace, spawnAt: (type, c) => { const b = { id: state.seq++, type, i: c.i, j: c.j, rot: 0, start: Date.now() }; state.buildings.push(b); buildingCells = buildingAt_(); spawn(b); }, startRaid, claimIsle, get raid() { return raid; }, buildShip: k => buildShip(k), fleet: () => fleet, storeOf: i => storeOf(i), takeIsle: i => takeIsle(i) };

/* ---------- Bauleisten-Vorschaubilder ---------- */

function makeThumbs() {
  const r = new THREE.WebGLRenderer({ antialias: true, alpha: true, preserveDrawingBuffer: true });
  r.setSize(184, 140); r.toneMapping = THREE.ACESFilmicToneMapping;
  const s = new THREE.Scene();
  s.add(new THREE.HemisphereLight(0xffffff, 0x8a6f4a, 1.8));
  const l = new THREE.DirectionalLight(0xffffff, 2.2); l.position.set(3, 5, 4); s.add(l);
  const c = new THREE.PerspectiveCamera(30, 184 / 140, 0.1, 100);
  const out = {};
  const items = [...PATH_ORDER.map(t => ['path:' + t, () => createPathSample(t)]), ...BUILDABLE.map(id => [id, BUILDINGS[id]]), ...SHIP_ORDER.map(k => ['ship:' + k, SHIPS[k].make])];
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
if (!state.diff) askDifficulty(false);
try { thumbs = makeThumbs(); renderBuildBar(thumbs); } catch (err) { console.warn('Vorschaubilder fehlgeschlagen', err); }
updateHud();

/* ---------- Schleife ---------- */

function resize() { renderer.setSize(innerWidth, innerHeight, false); camera.aspect = innerWidth / innerHeight; camera.updateProjectionMatrix(); }
addEventListener('resize', resize); resize();

const t0 = performance.now(); let last = t0;
let hudTick = 0, saveTick = 0;
function frame() {
  const nowT = performance.now(), dt = Math.min((nowT - last) / 1000, 0.1), t = (nowT - t0) / 1000; last = nowT;
  if (keys.has('q')) cam.yaw += dt * 1.4;
  if (keys.has('e')) cam.yaw -= dt * 1.4;
  if (camFly) { camFly.t = Math.min(1, camFly.t + dt / 1.2); const k = camFly.t * camFly.t * (3 - 2 * camFly.t); cam.target.lerpVectors(camFly.from, camFly.to, k); cam.dist = THREE.MathUtils.lerp(camFly.d0, camFly.d1, k); if (camFly.t >= 1) camFly = null; }
  placeCamera();
  sun.position.set(cam.target.x + 40, 60, cam.target.z + 25); sun.target.position.set(cam.target.x, 0, cam.target.z);
  island.userData.update(t);
  outer.forEach(g => g.userData.update(t));
  navyUpdate(dt, t);
  const a = t * 0.035, R = 54;
  ship.position.set(Math.cos(a) * R, 0.1, Math.sin(a) * R);
  ship.rotation.y = -a - Math.PI / 2;
  ship.visible = !warships().length;
  if (ship.visible) ship.userData.update(t);
  ship.position.set(Math.cos(a) * R, 0.1 + ship.position.y, Math.sin(a) * R);
  fleetUpdate(dt, t);
  const now = performance.now();
  objects.forEach(o => {
    const age = (now - o.born) / 400;
    if (age < 1) { const s = 0.4 + 0.6 * (1 - (1 - age) ** 3) + Math.sin(age * Math.PI) * 0.12; o.group.scale.setScalar(s * o.base); }
    else if (o.group.scale.x !== o.base) o.group.scale.setScalar(o.base);
    o.group.userData.update?.(t);
    if (o.badge) {
      let ready = isReady(o.b);
      if (ready && !o.wasReady) sendCarrier(o.b);
      if (ready && isleOf(o.b) !== 0 && autoHarvest(o)) ready = false;
      o.wasReady = ready;
      o.badge.visible = ready; o.badge.position.y = o.top + 0.9 + Math.sin(t * 3 + o.b.id) * 0.2;
    }
  });
  updateCarriers(dt, t);
  fx.update(t);
  if ((hudTick += dt) > 1) { hudTick = 0; updateHud(); renderFleet(); if (++saveTick % 10 === 0) save(); }
  renderer.render(scene, camera);
  requestAnimationFrame(frame);
}
document.getElementById('load').remove();
frame();
