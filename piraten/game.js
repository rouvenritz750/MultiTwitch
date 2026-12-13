import * as THREE from 'three';
import { createIsland, createSky, addLights, buildCells, ISLAND } from '../shared/models.js';
import { BUILDINGS } from '../shared/catalog.js';
import { createPathTile, createPathSample, PATH_TYPES, PATH_ORDER } from '../shared/paths.js';
import { createGalleon, createSloop } from '../shared/models-detail.js';
import { createFluyt, createMerchantman, createBrigantine, createWarGalleon, createTroopship, createHorseTransport } from '../shared/ships.js';
import { createSoldier, createRider, createCatapult, createMortar, createRocketCart, createVillager, VILLAGER_KINDS } from '../shared/people.js';
import { TREES, SKILLS, TIERS, NEED_NAME, HOUSE, ISLE_TIER, UNITS, UNIT_ORDER, BARRACKS_CAP } from './progress.js';
import { createPirate } from '../shared/kit.js';
import { createFxLayer } from '../shared/fx.js';
import { ISLES, createOuterIsland, MAP_VERSION, moveOldIsleCells } from '../shared/islands.js';
import { createNavyFrigate, createShipOfLine, createNavyCutter, createNavyFort, createNavyOutpost, createMarine } from '../shared/navy.js';
import { smoke, fire } from '../shared/kit.js';
import { effectsFor, fireFrom } from '../shared/anim.js';

/* ---------- Spieldaten ---------- */

const DEFS = {
  hut:        { name: 'Zelt',           cost: { gold: 25 },                      prod: { gold: 6 },  time: 20, xp: 6,  lvl: 1, info: 'Gold, 2 Bewohner' },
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
  barracks:   { name: 'Kaserne',        cost: { gold: 300, holz: 200 },          prod: null,         time: 0,  xp: 50, lvl: 3, skill: 'h1', info: 'Bildet Truppen aus · 2×2', size: 2 },
  siege:      { name: 'Belagerungswerkstatt', cost: { gold: 500, holz: 300, rum: 40 }, prod: null,   time: 0,  xp: 70, lvl: 6, skill: 'h3', info: 'Kriegsmaschinen · 2×2', size: 2 },
  stable:     { name: 'Stall',          cost: { gold: 400, holz: 250, rum: 30 }, prod: null,         time: 0,  xp: 60, lvl: 7, skill: 'h5', info: 'Pferde für Reiter · 2×2', size: 2 },
  kontor:     { name: 'Hafenkontor',    cost: {},                                prod: null,         time: 0,  xp: 0,  lvl: 99, info: 'Ziel aller Wege', size: 2 },
};
const RES_NAME = { gold: 'Gold', holz: 'Holz', rum: 'Rum' };
// eigene Icons in piraten/icons/: Schlüssel -> [Datei, alt-Text]
const ICONS = { gold: ['gold', 'Gold'], holz: ['holz', 'Holz'], rum: ['rum', 'Rum'], pop: ['einwohner', 'Einwohner'], xp: ['ruhm', 'Ruhm'],
  skill: ['skillpunkt', 'Skillpunkte'], att: ['angriff', 'Angriff'], def: ['verteidigung', 'Verteidigung'], siege: ['belagerung', 'Belagerung'], cargo: ['fracht', 'Laderaum'] };
const iconUrl = k => new URL(`icons/${ICONS[k][0]}.svg`, import.meta.url).href;
const icon = (k, alt = ICONS[k][1]) => `<img class="ico" src="icons/${ICONS[k][0]}.svg" alt="${alt}">`;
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
  skills: [], tier: 1, army: {}, conquests: 0,
  isles: { 0: 'player', [KRON.id]: 'navy', ...(DIFFS[diff]?.head ? { [HEAD_ISLE]: 'navy' } : {}) }, diff, navy: freshNavy(), map: MAP_VERSION });
const firstVisit = !load();
let state = load() || fresh(null);
state.paths ||= [];
if (state.map !== MAP_VERSION) { moveOldIsleCells(state.buildings); moveOldIsleCells(state.paths); state.map = MAP_VERSION; }
state.isles ||= { 0: 'player', [KRON.id]: 'navy' };
state.navy ||= freshNavy();
if (state.navy.v !== 2) state.navy = { ...freshNavy(), clock: state.navy.clock || 0, won: !!state.navy.won };
state.ships ||= []; state.store ||= {};
state.skills ||= []; state.tier ||= 1; state.army ||= {}; state.conquests ||= 0;
function load() { try { return JSON.parse(localStorage.getItem(SAVE_KEY)); } catch { return null; } }
function save() { try { localStorage.setItem(SAVE_KEY, JSON.stringify(state)); } catch {} }
const level = () => { let L = 1; while (state.xp >= xpAt(L + 1)) L++; return L; };

// Skill-Baum: Punkte aus Spielerstufe, Siedlungsstufe und Eroberungen
const has = k => state.skills.includes(k);
const skillPoints = () => level() - 1 + (state.tier - 1) + 2 * state.conquests;
const freePoints = () => skillPoints() - state.skills.reduce((s, k) => s + (SKILLS[k]?.pts || 0), 0);
const PATH_SKILL = { plank: 'v1', stone: 'v2' };
const pathLocked = t => PATH_SKILL[t] && !has(PATH_SKILL[t]);
const scaleCost = (c, k) => Object.fromEntries(Object.entries(c).map(([r, v]) => [r, Math.round(v * k)]));
const costOf = type => scaleCost(DEFS[type].cost, has('w4') ? 0.85 : 1);
const lockText = d => level() < d.lvl ? `ab Stufe ${d.lvl}` : d.skill && !has(d.skill) ? `Skill: ${SKILLS[d.skill].name}` : '';
const houseOf = b => HOUSE[b.tier ?? 1];
// Bauleiste und Geist zeigen beim Wohnhaus das Zelt (neue Wohnhäuser starten als Zelt)
const modelFor = type => type === 'hut' ? (BUILDINGS.tent || BUILDINGS.hut) : BUILDINGS[type];
const nameOf = b => b.type === 'hut' ? houseOf(b).name : DEFS[b.type].name;

/* ---------- Szene ---------- */

const canvas = document.getElementById('view');
const renderer = new THREE.WebGLRenderer({ canvas, antialias: true });
renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFShadowMap;
renderer.toneMapping = THREE.ACESFilmicToneMapping;

const scene = new THREE.Scene();
scene.fog = new THREE.Fog(0xcfeefa, 200, 560);
scene.add(createSky());
const sun = addLights(scene, { shadowSize: 60 });
scene.add(sun.target);

const island = createIsland();
scene.add(island);
island.traverse(o => { if (o.name === 'terrain') o.userData.isl = 0; });
// weitere Inseln
const outer = ISLES.filter(d => !d.home).map(d => { const g = createOuterIsland(d); scene.add(g); return g; });
const isleInfo = ISLES.map((d, k) => d.home
  ? { def: d, center: new THREE.Vector3(0, 0, 0), R: ISLAND.reach, harbor: new THREE.Vector3(ISLAND.harbor.x, 0, ISLAND.harbor.z), group: island }
  : { def: d, center: outer[k - 1].userData.center, R: d.r * 1.1 + 4, harbor: outer[k - 1].userData.harbor, group: outer[k - 1] });
const terrains = [];
isleInfo.forEach(info => info.group.traverse(o => { if (o.name === 'terrain') terrains.push(o); }));
const fx = createFxLayer(scene); // Pixel-Effekte (pixelfx)
const ship = createGalleon();
scene.add(ship);

const camera = new THREE.PerspectiveCamera(35, 1, 0.5, 1500);
// Kamera: cam = aktuelle Werte, camGoal = Zielwerte (Tasten/Knöpfe gleiten weich dorthin)
const CAM_KEY = 'piraten-imperium-kamera', PITCH = [0.15, 1.5], DIST = [8, 230];
const cam = { target: new THREE.Vector3(ISLAND.harbor.x, 1, ISLAND.harbor.z - 16), dist: 46, yaw: Math.PI / 4, pitch: 0.9, lookY: 1 };
const camGoal = { yaw: cam.yaw, pitch: cam.pitch, dist: cam.dist };
let camDirty = false;
try {
  const s = JSON.parse(localStorage.getItem(CAM_KEY));
  if (s && isFinite(s.yaw) && isFinite(s.pitch) && isFinite(s.dist)) {
    camGoal.yaw = cam.yaw = s.yaw;
    camGoal.pitch = cam.pitch = THREE.MathUtils.clamp(s.pitch, ...PITCH);
    camGoal.dist = cam.dist = THREE.MathUtils.clamp(s.dist, ...DIST);
  }
} catch {}
// Kamera-Ziel setzen; now = sofort (Ziehen), sonst gleitet die Kamera hin
function camSet({ yaw = camGoal.yaw, pitch = camGoal.pitch, dist = camGoal.dist } = {}, now = false) {
  camGoal.yaw = yaw; camGoal.pitch = THREE.MathUtils.clamp(pitch, ...PITCH); camGoal.dist = THREE.MathUtils.clamp(dist, ...DIST);
  if (now) Object.assign(cam, camGoal);
  camDirty = true;
}
// Geländehöhe unter der Kamera (grob gecacht), Wasser zählt als Boden
const camGround = new Map(), camRay = new THREE.Raycaster(), camDown = new THREE.Vector3(0, -1, 0), camFrom = new THREE.Vector3();
function camGroundY(x, z) {
  const k = Math.round(x) + ',' + Math.round(z);
  let y = camGround.get(k);
  if (y === undefined) {
    camRay.set(camFrom.set(Math.round(x), 80, Math.round(z)), camDown);
    const h = camRay.intersectObjects(terrains, false)[0];
    y = Math.max(0.4, h ? h.point.y : 0);
    if (camGround.size > 20000) camGround.clear();
    camGround.set(k, y);
  }
  return y;
}
const camLook = new THREE.Vector3();
// bei flachem Blick: stehen Palmen oder Häuser zwischen Blickpunkt und Kamera, kippt die Kamera etwas
// steiler (über die Hindernisse hinweg); reicht das nicht, rückt sie näher heran
const occRay = new THREE.Raycaster(), occDir = new THREE.Vector3();
let occT = 0, occDecor = null;
const occ = { lift: 0, dist: Infinity, goalLift: 0, goalDist: Infinity };
function occHit(pitch) {
  occDir.set(Math.sin(cam.yaw) * Math.cos(pitch), Math.sin(pitch), Math.cos(cam.yaw) * Math.cos(pitch));
  occRay.set(camLook.set(cam.target.x, cam.lookY, cam.target.z), occDir); occRay.far = cam.dist; occRay.camera = camera;
  // nur kleine Dekor-Meshes der Heimatinsel (Palmen, Felsen …) und Gebäude, nicht Wasser/Gelände
  if (!occDecor) { occDecor = []; island.updateMatrixWorld(true); island.traverse(o => { if (o.isMesh && o.name !== 'terrain') { o.geometry.computeBoundingSphere(); if (o.geometry.boundingSphere.radius * o.matrixWorld.getMaxScaleOnAxis() < 12) occDecor.push(o); } }); }
  return [...occRay.intersectObjects(occDecor, false), ...occRay.intersectObjects([...objects.values()].map(o => o.group), true)]
    .sort((a, b) => a.distance - b.distance).find(h => h.distance > 2 && h.object.isMesh && h.object.visible && !h.object.material?.transparent);
}
function camOcclusion(dt) {
  if (cam.pitch > 0.8 || camFly) { occ.goalLift = 0; occ.goalDist = Infinity; }
  else if ((occT += dt) > 0.15) {
    occT = 0; occ.goalLift = 0; occ.goalDist = Infinity;
    let first = null;
    for (let lift = 0; lift <= 0.4001; lift += 0.1) {
      const h = occHit(cam.pitch + lift); first ||= h;
      if (!h) { occ.goalLift = lift; first = null; break; }
    }
    if (first) occ.goalDist = Math.max(4, first.distance - 1.5);
  }
  // schnell ausweichen, langsam zurück
  const ease = (cur, goal, up) => cur + (goal - cur) * (1 - Math.exp(-dt * (up ? 8 : 2)));
  occ.lift = ease(occ.lift, occ.goalLift, occ.goalLift > occ.lift);
  const cur = Math.min(occ.dist, cam.dist), next = ease(cur, Math.min(occ.goalDist, cam.dist), occ.goalDist < cur);
  occ.dist = next >= cam.dist - 0.01 ? Infinity : next;
}
function placeCamera() {
  const { target: t, yaw } = cam, pitch = cam.pitch + occ.lift, d = Math.min(cam.dist, occ.dist);
  camera.position.set(t.x + Math.sin(yaw) * Math.cos(pitch) * d, cam.lookY + Math.sin(pitch) * d, t.z + Math.cos(yaw) * Math.cos(pitch) * d);
  // nie unter Gelände oder Wasser; bei flachem Blick Blickpunkt etwas anheben
  const floor = Math.max(camGroundY(camera.position.x, camera.position.z), camGroundY(camera.position.x * 0.9 + t.x * 0.1, camera.position.z * 0.9 + t.z * 0.1)) + 1.2;
  if (camera.position.y < floor) camera.position.y = floor;
  camera.lookAt(camLook.set(t.x, cam.lookY, t.z));
}
function camUpdate(dt) {
  // gehaltene Tasten: Q/E drehen, Pfeil hoch/runter oder T/G kippen, +/- zoomen
  const kd = (...k) => k.some(x => keys.has(x));
  if (kd('q')) camGoal.yaw += dt * 1.4, camDirty = true;
  if (kd('e')) camGoal.yaw -= dt * 1.4, camDirty = true;
  if (kd('arrowup', 't')) camSet({ pitch: camGoal.pitch + dt * 0.9 });
  if (kd('arrowdown', 'g')) camSet({ pitch: camGoal.pitch - dt * 0.9 });
  if (kd('+', '=')) camSet({ dist: camGoal.dist * Math.exp(-dt * 1.6) });
  if (kd('-', '_')) camSet({ dist: camGoal.dist * Math.exp(dt * 1.6) });
  const k = 1 - Math.exp(-dt * 9);
  cam.yaw += (camGoal.yaw - cam.yaw) * k;
  cam.pitch += (camGoal.pitch - cam.pitch) * k;
  if (!camFly) cam.dist += (camGoal.dist - cam.dist) * k; // beim Anflug steuert camFly die Entfernung
  // Blickpunkt folgt bei flachem Blick weich dem Gelände unter dem Ziel
  const low = THREE.MathUtils.clamp((0.6 - cam.pitch) / 0.45, 0, 1);
  const lookY = cam.target.y + low * (Math.max(0, camGroundY(cam.target.x, cam.target.z) - cam.target.y + 0.6) + cam.dist * 0.05);
  cam.lookY += (lookY - cam.lookY) * (1 - Math.exp(-dt * 4));
  camOcclusion(dt);
  if (compass) compass.style.transform = `rotate(${cam.yaw}rad)`;
  if (camDirty && (camSaveT += dt) > 0.5) {
    camSaveT = 0; camDirty = false;
    try { localStorage.setItem(CAM_KEY, JSON.stringify({ yaw: +camGoal.yaw.toFixed(3), pitch: +camGoal.pitch.toFixed(3), dist: +camGoal.dist.toFixed(2), open: !camCtl?.classList.contains('shut') })); } catch {}
  }
}
let camSaveT = 0;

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
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace;
  // das Icon kommt asynchron: sobald es geladen ist, in die Plakette zeichnen und die Textur neu hochladen
  const img = new Image();
  img.onload = () => { x.drawImage(img, 26, 26, 76, 76); t.needsUpdate = true; };
  img.src = iconUrl(kind);
  return t;
}
const BADGES = { gold: badgeTexture('gold'), holz: badgeTexture('holz'), rum: badgeTexture('rum') };

function spawn(b) {
  const def = DEFS[b.type];
  const group = (b.type === 'hut' ? BUILDINGS[houseOf(b).model] || BUILDINGS.hut : BUILDINGS[b.type])();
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
  const d = DEFS[b.type], con = connection(b), base = b.type === 'hut' ? houseOf(b).time : d.time;
  return base * (1 - (con ? PATH_TYPES[con.type].bonus : 0)) * (has('w1') ? 0.9 : 1);
}
// Ertrag eines Gebäudes mit Inselbonus, Hausstufe, Skills und Hauptstadt-Bonus
function yieldOf(b) {
  let [k, v] = Object.entries(DEFS[b.type].prod)[0];
  if (b.type === 'hut') v = houseOf(b).gold;
  v *= ISLES[isleOf(b)]?.bonus?.[k] || 1;
  if (k === 'gold') v *= (has('w3') ? 1.2 : 1) * (state.tier >= 4 ? 1.2 : 1);
  if (k === 'rum' && has('w2')) v *= 1.25;
  return [k, Math.round(v)];
}
const population = () => state.buildings.reduce((s, b) => s + (b.type === 'hut' ? houseOf(b).pop : 0), 0);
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
  if (inv) { inv.ships.forEach(x => scene.remove(x.ship.w)); inv.figs.forEach(f => scene.remove(f.fig)); inv.foes.forEach(m => scene.remove(m)); inv = null; }
  walkers.splice(0).forEach(w => scene.remove(w.fig));
  setupStart();
  state.buildings.forEach(spawn);
  pathMap = new Map(state.paths.map(p => [cellKey(p.i, p.j), p]));
  buildingCells = buildingAt_(); computeNetwork();
  pathMap.forEach((p, k) => renderPath(k));
  save(); updateHud();
}
function setupStart() {
  const near = [...cells].sort((a, b) => Math.hypot(a.x - ISLAND.harbor.x, a.z - ISLAND.harbor.z + 8) - Math.hypot(b.x - ISLAND.harbor.x, b.z - ISLAND.harbor.z + 8));
  // Ankerfeld nahe am Hafen, auf dem das ganze 2 × 2-Kontor und der Startweg Platz haben
  const k = near.find(c => canPlace('kontor', c.i, c.j) && cellMap.has(cellKey(c.i, c.j - 1)) && cellMap.has(cellKey(c.i, c.j - 2))) || near[0];
  state.buildings.push({ id: state.seq++, type: 'kontor', i: k.i, j: k.j, rot: 0, start: Date.now() });
  const occupied = new Set(state.buildings.flatMap(b => footprint(b.type, b.i, b.j).map(([i, j]) => cellKey(i, j))));
  const free = c => !occupied.has(cellKey(c.i, c.j));
  // Startweg nach Norden und zwei Gebäude daneben
  const p1 = cellMap.get(cellKey(k.i, k.j - 1)), p2 = cellMap.get(cellKey(k.i, k.j - 2));
  for (const p of [p1, p2]) if (p) state.paths.push({ i: p.i, j: p.j, type: 'dirt' });
  const hutC = p1 && cellMap.get(cellKey(k.i - 1, k.j - 1)), lumC = p2 && cellMap.get(cellKey(k.i + 1, k.j - 2));
  if (hutC && free(hutC)) state.buildings.push({ id: state.seq++, type: 'hut', tier: 0, i: hutC.i, j: hutC.j, rot: 1, start: Date.now() - 12000 });
  const tent2 = p1 && cellMap.get(cellKey(k.i - 1, k.j - 2));
  if (tent2 && free(tent2)) state.buildings.push({ id: state.seq++, type: 'hut', tier: 0, i: tent2.i, j: tent2.j, rot: 1, start: Date.now() - 4000 });
  if (lumC && free(lumC)) state.buildings.push({ id: state.seq++, type: 'lumber', i: lumC.i, j: lumC.j, rot: 3, start: Date.now() - 8000 });
}
// alter Spielstand ohne Kontor
if (state.buildings.length && !state.buildings.some(b => b.type === 'kontor')) {
  const near = [...cells].sort((a, b) => Math.hypot(a.x - ISLAND.harbor.x, a.z - ISLAND.harbor.z + 8) - Math.hypot(b.x - ISLAND.harbor.x, b.z - ISLAND.harbor.z + 8));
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
// Inhalt nur ersetzen, wenn er sich geändert hat (sonst verschwinden Knöpfe mitten im Klick)
const setHtml = (el, html) => { if (el._html !== html) { el._html = html; el.innerHTML = html; } };
const buildEl = $('build');
let mode = { kind: 'view' }; // view | build | path | demolish
let ghost = null, ghostRot = 0;

const BUILDABLE = Object.keys(DEFS).filter(k => k !== 'kontor');
// Kosten als reiner Text (Meldungen, Tooltips ohne HTML)
const costText = cost => Object.entries(cost).map(([k, v]) => `${v} ${RES_NAME[k]}`).join(' · ');
// Kosten/Mengen als Icon + Zahl (HTML); alt-Text hält es zugänglich
const costHtml = cost => `<span class="cost">${Object.entries(cost).map(([k, v]) => `<span>${icon(k)}${v}</span>`).join('')}</span>`;
const canAfford = cost => Object.entries(cost).every(([k, v]) => state.res[k] >= v);

function renderBuildBar(thumbs = {}) {
  const card = (id, name, cost) => `<button class="card" data-id="${id}" id="card-${id.replace(':', '-')}">
      ${thumbs[id] ? `<img src="${thumbs[id]}" alt="">` : '<img alt="">'}
      <b>${name}</b><small>${costHtml(cost)}</small><small class="lv"></small></button>`;
  buildEl.innerHTML = PATH_ORDER.map(t => card('path:' + t, PATH_TYPES[t].name, PATH_TYPES[t].cost)).join('')
    + '<span class="sep"></span>' + BUILDABLE.map(id => card(id, DEFS[id].name, costOf(id))).join('');
}
function updateHud() {
  for (const k of ['gold', 'holz', 'rum']) $('r-' + k).textContent = Math.floor(state.res[k]);
  $('lvl').textContent = 'Stufe ' + level();
  const L = level(); $('xp').style.width = Math.min(100, (state.xp - xpAt(L)) / (xpAt(L + 1) - xpAt(L)) * 100) + '%';
  $('lvl').title = `${state.xp - xpAt(L)} / ${xpAt(L + 1) - xpAt(L)} Ruhm bis Stufe ${L + 1}`;
  for (const id of BUILDABLE) {
    const el = $('card-' + id); if (!el) continue;
    const d = DEFS[id], lock = lockText(d);
    el.classList.toggle('off', !!lock || !canAfford(costOf(id)));
    el.classList.toggle('sel', mode.kind === 'build' && mode.type === id);
    el.querySelector('.lv').textContent = lock || d.info;
  }
  for (const t of PATH_ORDER) {
    const el = $('card-path-' + t); if (!el) continue;
    const d = PATH_TYPES[t], locked = pathLocked(t);
    el.classList.toggle('off', locked || !canAfford(d.cost));
    el.classList.toggle('sel', mode.kind === 'path' && mode.type === t);
    el.querySelector('.lv').textContent = locked ? `Skill: ${SKILLS[PATH_SKILL[t]].name}` : d.info;
  }
  $('t-demolish').classList.toggle('on', mode.kind === 'demolish');
  const fp = freePoints(); $('t-skills').innerHTML = `Skills${fp > 0 ? ` <em class="pts">${icon('skill', 'freie Skillpunkte:')}${fp}</em>` : ''}`; $('t-skills').classList.toggle('glow', fp > 0);
  $('tier').textContent = TIERS[state.tier].name; $('pop').textContent = `${population()} Einwohner`;
  gridMeshes.forEach((m, id) => m.visible = (mode.kind === 'build' || mode.kind === 'path') && owned(id));
  updateIsleUi();
}
let msgTimer;
function message(text) {
  const m = $('msg'); m.textContent = text; m.style.display = 'block';
  clearTimeout(msgTimer); msgTimer = setTimeout(() => m.style.display = 'none', 2400);
}
// html: optionale Variante mit Icons (Text bleibt als Fallback/aria-label)
function floatText(text, pos, html) {
  const v = pos.clone().project(camera);
  const el = document.createElement('div'); el.className = 'float';
  if (html) { el.innerHTML = html; el.setAttribute('aria-label', text); } else el.textContent = text;
  el.style.left = ((v.x + 1) / 2 * innerWidth - 30) + 'px'; el.style.top = ((1 - v.y) / 2 * innerHeight) + 'px';
  document.body.appendChild(el);
  requestAnimationFrame(() => { el.style.transform = 'translateY(-60px)'; el.style.opacity = '0'; });
  setTimeout(() => el.remove(), 1300);
}

function setMode(m) {
  mode = m;
  if (ghost) { scene.remove(ghost); ghost = null; }
  if (m.kind === 'build' || m.kind === 'path') {
    ghost = m.kind === 'build' ? modelFor(m.type)() : createPathTile(m.type, 0, 1);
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
    if (pathLocked(t)) return message(`${d.name}: im Skill-Baum (Versorgung) freischalten.`);
    if (!canAfford(d.cost)) return message(`Nicht genug Vorräte: ${costText(d.cost)}`);
    message('Wege ziehen: Maustaste gedrückt halten und über Felder fahren. Bestehende Wege werden verbessert.');
    return setMode({ kind: 'path', type: t });
  }
  const d = DEFS[id];
  if (mode.kind === 'build' && mode.type === id) return setMode({ kind: 'view' });
  if (level() < d.lvl) return message(`${d.name} gibt es ab Stufe ${d.lvl}.`);
  if (d.skill && !has(d.skill)) return message(`${d.name}: erst im Skill-Baum „${SKILLS[d.skill].name}“ lernen.`);
  if (!canAfford(costOf(id))) return message(`Nicht genug Vorräte: ${costText(costOf(id))}`);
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
  const d = DEFS[o.b.type], name = nameOf(o.b);
  if (o.b.type === 'kontor' && isleOf(o.b) !== 0) { const st = storeOf(isleOf(o.b)); return showTip(e, `<b>Inselkontor ${ISLES[isleOf(o.b)].name}</b><br>Lager: ${Math.floor(st.gold)} Gold · ${Math.floor(st.holz)} Holz · ${Math.floor(st.rum)} Rum (je max. ${storeCap()})<br>${shipsOn(isleOf(o.b))} Handelsschiffe holen die Waren ab.`); }
  if (o.b.type === 'kontor') return showTip(e, `<b>${name}</b><br>Hierhin bringen die Träger die Waren.<br>Verbinde Gebäude mit Wegen: je besser der Weg, desto schneller.`);
  if (mode.kind === 'demolish') return showTip(e, `<b>${name}</b><br>Klicken zum Abreißen (50 % zurück)`);
  if (!d.prod) return showTip(e, `<b>${name}</b><br>${d.info}${UNIT_HOME[o.b.type] ? '<br><small>Klicken: Heer öffnen</small>' : o.b.type === 'shipyard' ? '<br><small>Klicken: Flotte öffnen</small>' : ''}`);
  const left = Math.ceil((prodTime(o.b) * 1000 - (Date.now() - o.b.start)) / 1000);
  const [k, v] = yieldOf(o.b);
  const colony = isleOf(o.b) !== 0;
  showTip(e, `<b>${name}</b><br>${left > 0 ? `+${v} ${icon(k)} in ${left} s` : colony ? 'Wartet: Inselkontor voll' : `Bereit: Klicken für +${v} ${icon(k)}`}<br><small>${colony ? 'Ertrag geht ins Inselkontor, Handelsschiffe bringen ihn heim. ' : ''}${transportText(o.b)}${o.b.type === 'hut' ? `<br>${houseOf(o.b).pop} Bewohner${(o.b.tier ?? 1) === 3 ? '' : ' · Klicken (wenn nicht bereit): ausbauen'}` : ''}</small>`);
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
    const d = DEFS[mode.type], cost = costOf(mode.type);
    if (!canAfford(cost)) { message('Nicht genug Vorräte!'); return setMode({ kind: 'view' }); }
    for (const [r, v] of Object.entries(cost)) state.res[r] -= v;
    const b = { id: state.seq++, type: mode.type, i: c.i, j: c.j, rot: ghostRot, start: Date.now(), ...(mode.type === 'hut' ? { tier: 0 } : {}) };
    state.buildings.push(b); buildingCells = buildingAt_(); spawn(b); renderAroundBuilding(b);
    fx.play('poof', centerOf(b.type, b.i, b.j).setY(Y + 0.1), { scale: 1.8 * sizeOf(b.type), fx: { seed: b.id } });
    gainXp(d.xp, centerOf(b.type, b.i, b.j).setY(Y + 3));
    if (d.prod && !connection(b)) message('Tipp: Verbinde das Gebäude mit einem Weg zum Kontor, dann geht es schneller.');
    save();
    if (!canAfford(cost)) setMode({ kind: 'view' }); else updateHud();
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
  if (UNIT_HOME[o.b.type]) return openSide('army');
  if (o.b.type === 'shipyard') return openSide('fleet');
  if (o.b.type === 'hut' && !isReady(o.b)) return openHouse(o.b);
  if (isReady(o.b) && isleOf(o.b) !== 0) { if (!autoHarvest(o)) message('Das Inselkontor ist voll. Schicke mehr Handelsschiffe auf die Route (Flotte).'); return; }
  if (isReady(o.b)) {
    const [k, v] = yieldOf(o.b);
    state.res[k] += v; o.b.start = Date.now(); o.wasReady = false;
    floatText(`+${v} ${RES_NAME[k]}`, o.badge.position, `+${v} ${icon(k)}`);
    fx.play(k === 'gold' ? 'coin-drop' : 'poof', new THREE.Vector3(o.group.position.x, o.top + 0.3, o.group.position.z), { scale: 1.5, fx: { seed: o.b.id + state.xp } });
    gainXp(Math.ceil(d.xp / 5));
    o.born = performance.now() - 200;
    save(); updateHud();
  }
}
function gainXp(n, pos) {
  const before = level(); state.xp += n;
  if (pos) floatText(`+${n} Ruhm`, pos, `+${n} ${icon('xp')}`);
  if (level() > before) {
    const L = level(), news = [...Object.values(DEFS), ...Object.values(SHIPS)].filter(d => d.lvl === L && !d.skill).map(d => d.name)
      .concat(ISLES.filter(d => d.lvl === L).map(d => d.name + ' (Insel)'));
    message(`Stufe ${L} erreicht! +1 Skillpunkt.${news.length ? ' Neu: ' + news.join(', ') : ''}`);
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
    // zwei Finger: auseinander = Zoom, drehen = Drehen, gemeinsam hoch/runter = Kippen
    pinch = { d: Math.hypot(a.x - b.x, a.y - b.y), dist: cam.dist, ang: Math.atan2(b.y - a.y, b.x - a.x), yaw: cam.yaw, my: (a.y + b.y) / 2, pitch: cam.pitch }; drag = null; return;
  }
  // rechte oder mittlere Maustaste bzw. Alt + linke: drehen und kippen
  const rotate = e.button === 2 || e.button === 1 || (e.button === 0 && e.altKey && e.pointerType === 'mouse');
  const paint = mode.kind === 'path' && e.button === 0 && !rotate;
  drag = { x: e.clientX, y: e.clientY, moved: 0, rotate, paint };
  if (paint) placePath(cellAt(e));
});
canvas.addEventListener('pointermove', e => {
  if (pointers.has(e.pointerId)) pointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
  if (pinch && pointers.size === 2) {
    const [a, b] = [...pointers.values()];
    let da = Math.atan2(b.y - a.y, b.x - a.x) - pinch.ang;
    da = Math.atan2(Math.sin(da), Math.cos(da));
    camSet({ dist: pinch.dist * pinch.d / Math.max(1, Math.hypot(a.x - b.x, a.y - b.y)), yaw: pinch.yaw + da, pitch: pinch.pitch + ((a.y + b.y) / 2 - pinch.my) * 0.006 }, true);
    camFly = null;
    return;
  }
  if (!drag) return onHover(e);
  if (drag.paint) { onHover(e); return placePath(cellAt(e)); }
  const dx = e.clientX - drag.x, dy = e.clientY - drag.y;
  drag.moved += Math.abs(dx) + Math.abs(dy); drag.x = e.clientX; drag.y = e.clientY;
  if (drag.moved < 6) return;
  tip.style.display = 'none'; canvas.style.cursor = 'grabbing';
  if (drag.rotate) { camSet({ yaw: cam.yaw - dx * 0.008, pitch: cam.pitch + dy * 0.005 }, true); return; }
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
canvas.addEventListener('wheel', e => { e.preventDefault(); camSet({ dist: camGoal.dist * (1 + Math.sign(e.deltaY) * 0.12) }); }, { passive: false });
const keys = new Set();
addEventListener('keydown', e => {
  if (e.target.closest?.('input, textarea, select')) return;
  if (e.key === 'ArrowUp' || e.key === 'ArrowDown') e.preventDefault();
  keys.add(e.key.toLowerCase());
  if (e.key.toLowerCase() === 'n' && !e.ctrlKey && !e.metaKey) camPreset('north');
  if (e.key === 'Escape') setMode({ kind: 'view' });
  if (e.key.toLowerCase() === 'r' && ghost && mode.kind === 'build') { ghostRot = (ghostRot + 1) % 4; ghost.rotation.y = ghostRot * Math.PI / 2; }
});
addEventListener('keyup', e => keys.delete(e.key.toLowerCase()));
addEventListener('blur', () => keys.clear());

// Kamera-Leiste unten rechts: Kippen, Drehen, Zoomen, Ansichten
const CAM_PRESETS = { top: { pitch: 1.45 }, tilt: { pitch: 0.9, dist: 42 }, low: { pitch: 0.25, dist: 18 } };
function camPreset(p) {
  if (p === 'north') return camSet({ yaw: Math.round(camGoal.yaw / (2 * Math.PI)) * 2 * Math.PI });
  camSet(CAM_PRESETS[p]);
}
const CAM_STEP = { up: { pitch: 0.15 }, down: { pitch: -0.15 }, left: { yaw: 0.4 }, right: { yaw: -0.4 }, in: { dist: 0.8 }, out: { dist: 1.25 } };
function camStep(k) {
  const s = CAM_STEP[k];
  camSet({ yaw: camGoal.yaw + (s.yaw || 0), pitch: camGoal.pitch + (s.pitch || 0), dist: camGoal.dist * (s.dist || 1) });
}
const camCtl = document.getElementById('camctl'), compass = camCtl?.querySelector('.needle');
if (camCtl) {
  let saved = null; try { saved = JSON.parse(localStorage.getItem(CAM_KEY)); } catch {}
  const setOpen = open => { camCtl.classList.toggle('shut', !open); camCtl.querySelector('[data-cam="toggle"]').setAttribute('aria-expanded', open); };
  setOpen(typeof saved?.open === 'boolean' ? saved.open : !matchMedia('(max-width: 640px)').matches);
  // gedrückt halten wiederholt Kippen/Drehen/Zoomen
  let rep = null;
  const stop = () => { clearTimeout(rep); rep = null; };
  camCtl.addEventListener('pointerdown', e => {
    const b = e.target.closest('[data-step]'); if (!b) return;
    e.preventDefault(); camStep(b.dataset.step); stop();
    const again = d => { rep = setTimeout(() => { camStep(b.dataset.step); again(110); }, d); };
    again(380);
  });
  ['pointerup', 'pointerleave', 'pointercancel'].forEach(t => camCtl.addEventListener(t, stop));
  camCtl.addEventListener('click', e => {
    const b = e.target.closest('button'); if (!b) return;
    if (b.dataset.step) { if (e.detail === 0) camStep(b.dataset.step); return; } // Tastatur (Enter/Leertaste)
    if (b.dataset.cam === 'toggle') { setOpen(camCtl.classList.contains('shut')); camDirty = true; return; }
    if (b.dataset.cam) camPreset(b.dataset.cam);
  });
}
if (location.search.includes('debug')) window.__cam = { cam, camGoal, camera, camSet, camGroundY, occ };

/* ---------- Inseln: besiedeln, erobern, ansteuern ---------- */

let camFly = null;
function flyToIsle(isl) {
  // fremde Inseln: Blick auf Hafen und Außenposten, eigene: auf die Inselmitte
  const info = isleInfo[isl], c = owned(isl) ? info.center : info.center.clone().lerp(info.harbor, isl === KRON.id ? 0.35 : 0.6);
  camFly = { from: cam.target.clone(), to: isl === 0 ? new THREE.Vector3(ISLAND.harbor.x, 1, ISLAND.harbor.z - 16) : new THREE.Vector3(c.x, 1, c.z), d0: cam.dist, d1: isl === 0 ? 46 : isleInfo[isl].R * 2.4, t: 0 };
}
const diff = () => DIFFS[state.diff] || DIFFS.mittel;
// Marine-Stufe: Vorsprung zu Beginn, danach langsames Wachstum
const navyLevel = () => (diff().nl0 || 1) + state.navy.clock * (diff().grow || 0);
const isleStrength = d => Math.round((d.navy ? 40 + navyLevel() * 4 : d.strength + navyLevel() * 2) * diff().mult);
// Verteidigung einer Insel gegen Überfälle und Kampfkraft für Eroberungen
const DEF_VAL = { kontor: 1, tower: 2, fort: 6, barracks: 2 };
const isleOf = b => cellMap.get(cellKey(b.i, b.j))?.isl;
// Verteidigung: Kontor, Türme, Forts (Bastionen +50 %), Kaserne; daheim hilft das halbe Heer mit
const defenseOf = isl => Math.round(state.buildings.reduce((s, b) => s + (isleOf(b) === isl ? (DEF_VAL[b.type] || 0) * (has('a2') && (b.type === 'tower' || b.type === 'fort') ? 1.5 : 1) : 0), 0)
  + (isl === 0 ? attackOf(state.army) / 2 : 0));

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
  return { cls: 'free', text: level() < d.lvl ? `frei · ab Stufe ${d.lvl}` : state.tier < (ISLE_TIER[d.id] || 1) ? `frei · ab ${TIERS[ISLE_TIER[d.id]].name}` : 'frei · besiedeln' };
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
  $('threat').innerHTML = `<b>Kronmarine</b> · ${D.name} · Marine-Stufe ${navyLevel().toFixed(1).replace('.', ',')}<br><span class="${raid && raid.phase !== 'leave' && raid.phase !== 'sink' ? 'alarm' : ''}">${raidTxt}</span><br>${raid ? '<small>Klicken: zum Schiff</small><br>' : ''}<small>Heer ${attackOf(state.army)} · Flotte ${fleetStr()} · Verteidigung hier ${defenseOf(nearestIsle())} + Flotte</small>`;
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
function openIsle(isl) { panelIsl = isl; panel.hidden = false; $('house-panel').hidden = true; fillPanel(isl); }
function fillPanel(isl) {
  const d = ISLES[isl], st = state.isles[isl];
  let body = '', btn = '';
  if (st === 'player') body = `<p>Diese Insel gehört dir.${d.bonus ? ' ' + d.info : ''}</p>`;
  else if (st === 'navy') {
    const pick = embark(), o = invasionOdds(isl, pick), n = Object.values(pick).reduce((a, b) => a + b, 0), prov = provisions(pick);
    const ok = (k, t) => `<b class="${k ? 'ok' : 'bad'}">${t}</b>`;
    const verdict = !n ? '' : o.escort < o.guard ? ok(false, 'Die Eskorte ist zu schwach, die Landung scheitert.') : o.att >= o.def * 1.15 ? ok(true, 'Sieg sehr wahrscheinlich') : o.att >= o.def * 0.85 ? '<b>Riskant: etwa ausgeglichen</b>' : ok(false, 'Aussichtslos: zu wenig Truppen');
    body = `<p>${d.navy ? 'Das Hauptquartier der Kronmarine. Wer es erobert, hat die Marine besiegt.' : 'Von der Kronmarine besetzt.'}${d.bonus ? '<br>' + d.info : ''}</p>
      <p>Besatzung ${o.garrison} · Mauern ${o.walls} · Wachschiffe ${o.guard}</p>
      ${inv ? '<p><b>Eine Landung läuft bereits.</b></p>' : !troopShips().length ? `<p class="bad">Du brauchst Truppenschiffe (Skill Heer: Kaserne, Werft) und Truppen aus der Kaserne.</p>`
        : !n ? '<p class="bad">Keine Truppen bereit. Rekrutiere sie im Heer (Kaserne).</p>'
        : `<p>Landungstrupp (${o.slots}/${transportCap().all} Plätze): ${UNIT_ORDER.filter(k => pick[k]).map(k => `${pick[k]} ${UNITS[k].name}`).join(', ')}</p>
      <p>1. Seegefecht: Eskorte ${ok(o.escort >= o.guard, o.escort)} gegen ${o.guard}<br>
      2. Belagerung: ${icon('siege')} ${o.siege} zerstört ${Math.min(o.walls, o.siege)} von ${o.walls} Mauern<br>
      3. Sturm: ${icon('att')} ${ok(o.att >= o.def, o.att)} gegen ${icon('def')} ${o.def}</p>
      <p>${verdict}<br><small>Proviant: ${costHtml(prov)}. Kriegsschiffe begleiten als Eskorte. Kavallerie braucht Pferdetransporter.</small></p>`}`;
    const go = !inv && n && o.escort >= o.guard && o.att >= o.def * 0.85 && canAfford(prov);
    btn = `<button class="plank tool${go ? '' : ' off'}" id="isle-go">${d.navy ? 'Festung stürmen' : 'Landung starten'}</button>`;
  } else {
    const tierNeed = ISLE_TIER[d.id] || 1;
    body = `<p>Unbewohnt. ${d.info}</p><p>Besiedeln kostet ${costHtml(d.cost)}${level() < d.lvl ? `<br><b class="bad">ab Stufe ${d.lvl}</b>` : ''}${state.tier < tierNeed ? `<br><b class="bad">Siedlung muss ${TIERS[tierNeed].name} sein</b>` : ''}</p>`;
    btn = `<button class="plank tool${level() >= d.lvl && state.tier >= tierNeed && canAfford(d.cost) ? '' : ' off'}" id="isle-go">Besiedeln</button>`;
  }
  setHtml(panel, `<button class="x" id="isle-x" aria-label="Schließen">✕</button><h3>${d.name}</h3>${body}${btn}`);
}
panel.addEventListener('click', e => {
  if (e.target.id === 'isle-x') { panel.hidden = true; panelIsl = null; return; }
  if (e.target.id !== 'isle-go') return;
  const isl = panelIsl, d = ISLES[isl], st = state.isles[isl];
  if (st === 'navy') {
    if (!startInvasion(isl)) return;
  } else if (!st) {
    if (level() < d.lvl) return message(`${d.name} kann ab Stufe ${d.lvl} besiedelt werden.`);
    if (state.tier < (ISLE_TIER[d.id] || 1)) return message(`${d.name}: Deine Siedlung muss erst ${TIERS[ISLE_TIER[d.id]].name} werden.`);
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
  // Der Heimathafen liegt tief in einer Bucht der großen Insel: erst aus der Bucht hinaus, dann um die Insel herum
  if (skip.includes(0)) {
    const h = isleInfo[0], dir = h.harbor.clone().sub(h.center).setY(0).normalize(), rest = skip.filter(s => s !== 0);
    const inside = p => Math.hypot(p.x - h.center.x, p.z - h.center.z) < h.R;
    const out = p => p.clone().addScaledVector(dir, h.R + 8 - p.clone().sub(h.center).setY(0).dot(dir)).setY(0.1);
    if (inside(a)) return [a, ...route(out(a), b, rest, depth)];
    if (inside(b)) return [...route(a, out(b), rest, depth), b];
  }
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
// Geschosse: Kugel (Kanone), Stein (Katapult), Bombe (Mörser, hoher Bogen), Rakete (mit Feuerschweif), Kugel der Muskete.
// o.src: Schiff oder Gebäude, dessen passende Kanone feuert (Mündungsfeuer, Rauch, Rückstoß); o.silent: Mündungsfeuer
// macht schon die Figur/Maschine selbst; o.at = 'ship': Treffer am Schiff statt Wasserfontäne.
const SHOT = {
  ball:   { geo: new THREE.SphereGeometry(0.22, 8, 6), mat: new THREE.MeshStandardMaterial({ color: 0x1a1a1e }), arc: 0.18, speed: 40, base: 0.6 },
  stone:  { geo: new THREE.DodecahedronGeometry(0.26, 0), mat: new THREE.MeshStandardMaterial({ color: 0x8f8a80, flatShading: true }), arc: 0.3, speed: 30, base: 0.7 },
  mortar: { geo: new THREE.SphereGeometry(0.26, 8, 6), mat: new THREE.MeshStandardMaterial({ color: 0x1a1a1e }), arc: 0.6, speed: 26, base: 0.9 },
  rocket: { geo: new THREE.ConeGeometry(0.16, 0.7, 6).rotateZ(-Math.PI / 2), mat: new THREE.MeshStandardMaterial({ color: 0xa33a2c, flatShading: true }), arc: 0.12, speed: 34, base: 0.4 },
  shot:   { geo: new THREE.SphereGeometry(0.06, 5, 4), mat: new THREE.MeshBasicMaterial({ color: 0x2a2a2a }), arc: 0.03, speed: 90, base: 0.15 },
};
const efx = () => effectsFor(scene);
function shoot(from, to, onHit, o = {}) {
  const kind = o.kind || 'ball', K = SHOT[kind];
  if (o.src) { const mz = fireFrom(o.src, to); if (mz) from = mz; else if (!o.silent) efx()?.muzzle(from, to.clone().sub(from), 1.3); }
  else if (!o.silent) efx()?.muzzle(from, to.clone().sub(from), kind === 'shot' ? 0.6 : 1.3);
  const m = new THREE.Mesh(K.geo, K.mat); m.castShadow = true;
  m.position.copy(from); scene.add(m);
  balls.push({ m, kind, at: o.at, from: from.clone(), to: to.clone(), t: 0, dur: K.base + from.distanceTo(to) / K.speed, onHit, arc: K.arc });
}
// Einschlag: Fontäne im Wasser, Erdbrocken an Land, Splitter am Schiff, Feuer bei Raketen
function impact(b) {
  const e = efx(); if (!e) return;
  const p = b.to, gy = groundY(p.x, p.z); const s = b.kind === 'shot' ? 0.35 : b.kind === 'mortar' ? 1.6 : 1.2;
  if (b.kind === 'rocket') { e.explode(p, 1.1); return; }
  if (b.at === 'ship' && Math.random() < 0.4) { e.debris(p, 0.4, 0.15); e.puff(p, 1, { n: 3, color: 0x6a625a }); e.spark(p, 2, 0xffc060); return; }
  if (gy < 0.05 && p.y < 3.5) { const q = p.clone().setY(0.15); e.splash(q, b.at === 'ship' ? 1.1 : s); return; }
  if (b.kind === 'shot') { e.puff(p, 0.4, { n: 1, color: 0xb89e78, life: 0.8 }); return; }
  e.dirt(p.y - gy < 1.5 ? p.clone().setY(gy + 0.1) : p, s);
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
  if (kronFort.position.distanceTo(cam.target) < 120) kronFort.userData.update?.(t);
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
        if (fs.length && Math.random() < 0.35) { const f = fs[Math.floor(Math.random() * fs.length)]; shoot(f.ship.w.position.clone().setY(2), sp.clone().add(new THREE.Vector3((Math.random() - 0.5) * 3, 0, (Math.random() - 0.5) * 3)), p => fx.play('poof', p, { scale: 2 }), { src: f.ship.s, at: 'ship' }); }
        else if (Math.random() < 0.55 || !defenseOf(isl)) shoot(sp, tp.add(new THREE.Vector3((Math.random() - 0.5) * 3, 0, (Math.random() - 0.5) * 3)), p => fx.play('poof', p, { scale: 2 }), { src: raid.ship.s });
        else {
          const guns = targets.filter(b => DEF_VAL[b.type]);
          const g = guns[Math.floor(Math.random() * guns.length)];
          shoot(centerOf(g.type, g.i, g.j).setY(Y + 2.5), sp.clone().add(new THREE.Vector3((Math.random() - 0.5) * 4, 0, (Math.random() - 0.5) * 4)), p => fx.play('poof', p, { scale: 2 }), { src: objects.get(g.id)?.group, at: 'ship' });
        }
      }
      if (raid.t > 5) resolveRaid();
    } else if (raid.phase === 'leave') { if (sail(raid, dt)) endRaid(); }
    else if (raid.phase === 'sink') {
      // Untergang: Explosion und Trümmer zu Beginn, dann Schaum, Blasen und Rauch
      if (raid.t === 0) { const e = efx(), p = raid.ship.w.position.clone().setY(1.5); e?.explode(p, 2); e?.debris(p, 1.4, 0.15); }
      if (Math.random() < dt * 8) efx()?.foam(raid.ship.w.position.clone().setY(0.16).add(new THREE.Vector3((Math.random() - 0.5) * 6, 0, (Math.random() - 0.5) * 6)), 1.4);
      if (Math.random() < dt * 3) efx()?.puff(raid.ship.w.position.clone().setY(2 - raid.t * 0.8), 1.6, { n: 2, color: 0x5a544e, life: 3, rise: 1.2 });
      raid.t += dt;
      raid.ship.w.position.y = -raid.t * 1.6; raid.ship.w.rotation.z = Math.min(0.7, raid.t * 0.25); raid.ship.w.rotation.x = raid.t * 0.05;
      if (Math.random() < dt * 4) fx.play('poof', raid.ship.w.position.clone().setY(0.5).add(new THREE.Vector3((Math.random() - 0.5) * 6, 0, (Math.random() - 0.5) * 3)), { scale: 2 });
      if (raid.t > 5) endRaid();
    }
  }
  for (let i = balls.length - 1; i >= 0; i--) {
    const b = balls[i]; b.t += dt / b.dur;
    if (b.t >= 1) { scene.remove(b.m); balls.splice(i, 1); impact(b); b.onHit?.(b.to); continue; }
    const prev = b.m.position.clone();
    b.m.position.lerpVectors(b.from, b.to, b.t); b.m.position.y += Math.sin(b.t * Math.PI) * b.from.distanceTo(b.to) * b.arc;
    if (b.kind === 'rocket') { const d = b.m.position.clone().sub(prev); if (d.lengthSq() > 1e-6) b.m.quaternion.setFromUnitVectors(new THREE.Vector3(1, 0, 0), d.normalize()); efx()?.trail(b.m.position, dt, 1.4); }
    else if (b.kind === 'stone') b.m.rotation.x += dt * 8;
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
  galleon:  { name: 'Kriegsgaleone',     kind: 'war',   str: 7,   speed: 3.8, lvl: 6, skill: 'a1', xp: 50, cost: { gold: 500, holz: 300, rum: 40 },    make: createGalleon,     info: '20 Kanonen' },
  black:    { name: 'Schwarze Galeone',  kind: 'war',   str: 15,  speed: 3.6, lvl: 9, skill: 'a3', xp: 100, cost: { gold: 1500, holz: 700, rum: 120 }, make: createWarGalleon,  info: 'Flaggschiff, gefürchtet' },
  troop:    { name: 'Truppenschiff',     kind: 'troop', slots: 12, speed: 4.0, lvl: 4, skill: 'h1', xp: 30, cost: { gold: 300, holz: 200 },          make: createTroopship,     info: 'bringt Truppen an Land' },
  horse:    { name: 'Pferdetransporter', kind: 'troop', slots: 20, horses: true, speed: 3.4, lvl: 7, skill: 'h5', xp: 60, cost: { gold: 900, holz: 500, rum: 50 }, make: createHorseTransport, info: 'auch für Pferde' },
};
const SHIP_ORDER = Object.keys(SHIPS);
const storeCap = () => has('v3') ? 1000 : 500;
const tradeCap = def => Math.round(def.cap * (has('v5') ? 1.5 : 1));
const warMult = () => 1 + (has('a1') ? 0.25 : 0) + (has('a4') ? 0.25 : 0);
const storeOf = isl => (state.store[isl] ||= { gold: 0, holz: 0, rum: 0 });
const hasYard = () => state.buildings.some(b => b.type === 'shipyard');
function warships() { return state.ships.filter(s => SHIPS[s.type]?.kind === 'war'); }
function fleetStr() { return Math.round(warships().reduce((a, s) => a + SHIPS[s.type].str, 0) * warMult()); }
const troopShips = () => state.ships.filter(s => SHIPS[s.type]?.kind === 'troop');
const tradeShips = () => state.ships.filter(s => SHIPS[s.type]?.kind === 'trade');
const colonies = () => ISLES.filter(d => !d.home && owned(d.id));

// Kolonie-Gebäude ernten selbst ins Inselkontor (solange Platz ist)
function autoHarvest(o) {
  const d = DEFS[o.b.type], isl = isleOf(o.b), st = storeOf(isl);
  const [k, v] = yieldOf(o.b);
  if (st[k] >= storeCap()) return false;
  st[k] = Math.min(storeCap(), st[k] + v); o.b.start = Date.now(); o.wasReady = false;
  if (o.group.position.distanceTo(cam.target) < 70) fx.play('poof', new THREE.Vector3(o.group.position.x, o.top + 0.3, o.group.position.z), { scale: 1 });
  gainXp(Math.ceil(d.xp / 5));
  return true;
}

const fleet = new Map(); // id -> Laufzeitobjekt
const homeWater = () => harborWater(0);
function berth(id) {
  const hw = homeWater(), k = id % 8;
  return hw.clone().add(new THREE.Vector3((k - 3.5) * 7, 0, 12 + Math.floor(k / 4) * 2));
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
  if (def.kind === 'war') { o.ang = (data.id * 2.4) % (Math.PI * 2); o.R = ISLAND.reach + 10 + (data.id % 3) * 7; }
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
    if (def.kind === 'troop') return;
    warStep(o, def, dt, t);
  });
}
function tradeStep(o, def, dt) {
  const isl = o.data.route;
  o.speed = def.speed * (has('v4') ? 1.25 : 1);
  if (o.phase === 'idle') {
    if (isl != null && owned(isl)) { const p = tradePath(isl); go(o, [o.ship.w.position.clone(), ...p]); o.phase = 'out'; o.dest = isl; }
  } else if (o.phase === 'out') { if (sail(o, dt)) { o.phase = 'load'; o.t = 0; } }
  else if (o.phase === 'load') {
    o.t += dt;
    const st = storeOf(o.dest), total = st.gold + st.holz + st.rum;
    if (o.t > 3 && (total > 0 || o.t > 12)) {
      // nach Anteil laden, bis der Laderaum voll ist
      const k = total ? Math.min(1, tradeCap(def) / total) : 0;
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
        floatText(parts.map(([r, v]) => `+${v} ${RES_NAME[r]}`).join(' '), o.ship.w.position.clone().setY(5), parts.map(([r, v]) => `+${v} ${icon(r)}`).join(' '));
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

const shipCost = def => scaleCost(def.cost, has('w5') ? 0.8 : 1);
function buildShip(type) {
  const def = SHIPS[type], cost = shipCost(def);
  if (!hasYard()) return message('Du brauchst zuerst eine Werft (ab Stufe 4).');
  if (level() < def.lvl) return message(`${def.name} gibt es ab Stufe ${def.lvl}.`);
  if (def.skill && !has(def.skill)) return message(`${def.name}: erst im Skill-Baum „${SKILLS[def.skill].name}“ lernen.`);
  if (!canAfford(cost)) return message(`Nicht genug Vorräte: ${costText(cost)}`);
  for (const [r, v] of Object.entries(cost)) state.res[r] -= v;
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
const capOn = isl => state.ships.filter(s => s.route === isl).reduce((a, s) => a + tradeCap(SHIPS[s.type]), 0);

// Panel "Flotte & Handel"
const fleetEl = $('fleet');
let thumbs = {};
function renderFleet() {
  if (fleetEl.hidden) return;
  const L = level(), yard = hasYard();
  const card = k => {
    const d = SHIPS[k], n = state.ships.filter(s => s.type === k).length, lock = lockText(d), off = !yard || lock || !canAfford(shipCost(d));
    return `<div class="scard${off ? ' off' : ''}">${thumbs['ship:' + k] ? `<img src="${thumbs['ship:' + k]}" alt="">` : ''}
      <b>${d.name}</b><small>${d.kind === 'trade' ? `${icon('cargo')} ${tradeCap(d)}` : d.kind === 'troop' ? `${d.slots} Plätze` : `${icon('att', 'Stärke')} ${Math.round(d.str * warMult())}`} · ${d.info}</small>
      <small>${costHtml(shipCost(d))}</small>
      ${lock ? `<small class="bad">${lock}</small>` : `<button class="plank tool" data-build="${k}">Bauen</button>`}
      ${n ? `<em>${n}×</em>` : ''}</div>`;
  };
  const idle = tradeShips().filter(s => s.route == null).length;
  const routes = colonies().map(d => {
    const st = storeOf(d.id), full = Math.max(st.gold, st.holz, st.rum) >= storeCap();
    return `<div class="route"><b>${d.name}</b> <span class="${full ? 'bad' : ''}">Lager: ${costHtml({ gold: Math.floor(st.gold), holz: Math.floor(st.holz), rum: Math.floor(st.rum) })}${full ? ' (voll!)' : ''}</span>
      <span class="ctl"><button class="plank tool" data-route="${d.id}" data-d="-1" aria-label="Schiff abziehen">−</button>
      ${shipsOn(d.id)} Schiffe · ${icon('cargo')} ${capOn(d.id)}
      <button class="plank tool" data-route="${d.id}" data-d="1" aria-label="Schiff zuteilen">+</button></span></div>`;
  }).join('') || '<p><small>Noch keine Kolonie. Sobald du eine Insel besiedelst, bringt eine kostenlose Fleute ihre Waren nach Hause.</small></p>';
  setHtml(fleetEl, `<button class="x" id="fleet-x" aria-label="Schließen">✕</button><h3>Flotte &amp; Handel</h3>
    ${yard ? '' : '<p class="bad">Baue eine Werft (ab Stufe 4), dann kannst du hier Schiffe bauen.</p>'}
    <h4>Handelsschiffe</h4><div class="srow">${SHIP_ORDER.filter(k => SHIPS[k].kind === 'trade').map(card).join('')}</div>
    <h4>Kriegsschiffe</h4><div class="srow">${SHIP_ORDER.filter(k => SHIPS[k].kind === 'war').map(card).join('')}</div>
    <h4>Truppentransporter</h4><div class="srow">${SHIP_ORDER.filter(k => SHIPS[k].kind === 'troop').map(card).join('')}</div>
    <h4>Handelsrouten</h4>${routes}<p><small>Im Hafen frei: ${idle} Handelsschiffe · Inselkontore fassen je ${storeCap()} pro Ware.</small></p>
    <h4>Kriegsflotte</h4><p>${warships().length} Schiffe · Stärke ${icon('att', '')} ${fleetStr()}<br><small>Kreuzt vor der Schädelbucht, fängt Angreifer vor jeder deiner Inseln ab und begleitet Landungen als Eskorte.</small></p>`);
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
$('t-fleet').onclick = () => openSide('fleet', true);
state.ships.forEach(spawnShip);

/* ---------- Seitenleisten: Flotte, Heer, Skills, Siedlung ---------- */

const SIDES = ['fleet', 'army', 'skills', 'village'];
function openSide(id, toggle = false) {
  const el = $(id), show = toggle ? el.hidden : true;
  SIDES.forEach(k => $(k).hidden = true);
  el.hidden = !show; renderSides();
}
function renderSides() { renderFleet(); renderArmy(); renderSkills(); renderVillage(); }
for (const k of SIDES) $(k).addEventListener('click', e => { if (e.target.classList.contains('x')) $(k).hidden = true; });
$('t-army').onclick = () => openSide('army', true);
$('t-skills').onclick = () => openSide('skills', true);
$('t-village').onclick = () => openSide('village', true);

// Skill-Baum
function skillState(k) {
  const s = SKILLS[k];
  if (has(k)) return 'own';
  if (s.need && !has(s.need)) return 'need';
  if (level() < s.lvl) return 'lvl';
  return freePoints() >= s.pts ? 'ready' : 'pts';
}
function renderSkills() {
  const el = $('skills'); if (el.hidden) return;
  const cols = TREES.map(t => `<div class="tree" style="--c:${t.color}"><h4>${t.name}</h4><small>${t.info}</small>
    ${Object.entries(SKILLS).filter(([, s]) => s.tree === t.key).map(([k, s]) => {
      const st = skillState(k);
      const why = st === 'need' ? `braucht „${SKILLS[s.need].name}“` : st === 'lvl' ? `ab Stufe ${s.lvl}` : st === 'pts' ? `${s.pts} Punkt${s.pts > 1 ? 'e' : ''} nötig` : '';
      return `<div class="skill ${st}"><b>${s.name}</b><small>${s.info}</small>
        ${st === 'own' ? '<small class="ok">gelernt</small>' : st === 'ready' ? `<button class="plank tool" data-skill="${k}">Lernen · ${s.pts} ${icon('skill', 'P')}</button>` : `<small class="bad">${why}</small>`}</div>`;
    }).join('')}</div>`).join('');
  setHtml(el, `<button class="x" aria-label="Schließen">✕</button><h3>Skill-Baum</h3>
    <p>${icon('skill', '')} Freie Skillpunkte: <b>${freePoints()}</b> von ${skillPoints()}<br><small>Punkte gibt es für jede Spielerstufe, jede Siedlungsstufe und 2 für jede eroberte Insel.</small></p>
    <div class="trees">${cols}</div>`);
}
$('skills').addEventListener('click', e => {
  const k = e.target.closest('[data-skill]')?.dataset.skill; if (!k || skillState(k) !== 'ready') return;
  state.skills.push(k);
  message(`Gelernt: ${SKILLS[k].name}. ${SKILLS[k].info}`);
  const kt = objects.get(kontors()[0]?.id); if (kt) fx.play('loot-beam', kt.group.position.clone().setY(Y + 0.2), { scale: 2 });
  renderBuildBar(thumbs); save(); updateHud(); renderSides();
});

// Siedlungsstufen
function tierCheck() {
  const next = TIERS[state.tier + 1]; if (!next) return null;
  const pop = population() >= next.pop, need = next.need.map(t => [t, state.buildings.some(b => b.type === t)]);
  return { next, pop, need, ok: pop && need.every(([, v]) => v) && canAfford(next.cost) };
}
function renderVillage() {
  const el = $('village'); if (el.hidden) return;
  const c = tierCheck(), counts = [0, 1, 2, 3].map(t => state.buildings.filter(b => b.type === 'hut' && (b.tier ?? 1) === t).length);
  const ok = (v, t) => `<span class="${v ? 'ok' : 'bad'}">${v ? '✓' : '✗'} ${t}</span>`;
  const steps = TIERS.slice(1).map((t, i) => `<li class="${i + 1 === state.tier ? 'cur' : i + 1 < state.tier ? 'done' : ''}"><b>${i + 1}. ${t.name}</b><small>${t.info}</small></li>`).join('');
  setHtml(el, `<button class="x" aria-label="Schließen">✕</button><h3>${TIERS[state.tier].name}</h3>
    <p>${icon('pop', '')} ${population()} Einwohner · ${counts[0]} Zelte · ${counts[1]} Hütten · ${counts[2]} Bürgerhäuser · ${counts[3]} Kapitänshäuser</p>
    <ol class="tiers">${steps}</ol>
    ${c ? `<h4>Aufstieg ${state.tier + 1 === 2 ? 'zum' : 'zur'} ${c.next.name}</h4><p>${ok(c.pop, `${c.next.pop} Einwohner (jetzt ${population()})`)}<br>${c.need.map(([t, v]) => ok(v, NEED_NAME[t])).join('<br>')}<br>Kosten: ${costHtml(c.next.cost)}</p>
      <button class="plank tool${c.ok ? '' : ' off'}" id="tier-up">Aufsteigen</button>` : '<p class="ok">Höchste Stufe erreicht. Deine Hauptstadt ist die Perle der Karibik!</p>'}
    <h4>Häuser ausbauen</h4><p><small>Klicke auf ein Wohnhaus (wenn es gerade nichts zum Einsammeln hat). Zelt (2 Bewohner, 6 Gold) → Piratenhütte (4 Bewohner, 15 Gold, Skill „Zimmerei“) → Bürgerhaus (10 Bewohner, 35 Gold, ab Fischerdorf, braucht Weganschluss) → Kapitänshaus (20 Bewohner, 80 Gold, ab Hafenstadt, braucht Holzbohlenweg oder besser und eine Taverne auf der Insel).</small></p>
    <button class="plank tool" id="up-all">Alle möglichen Wohnhäuser ausbauen</button>`);
}
$('village').addEventListener('click', e => {
  if (e.target.id === 'up-all') {
    let n = 0;
    for (const b of state.buildings.filter(b => b.type === 'hut')) if (!houseBlock(b) && canAfford(HOUSE[(b.tier ?? 1) + 1].cost)) { upgradeHouse(b, true); n++; }
    message(n ? `${n} Häuser ausgebaut.` : 'Gerade kann kein Wohnhaus ausgebaut werden (Skill, Stufe, Weg, Taverne oder Vorräte fehlen).');
    save(); updateHud(); renderSides(); return;
  }
  if (e.target.id !== 'tier-up') return;
  const c = tierCheck(); if (!c?.ok) return message('Noch nicht alle Bedingungen erfüllt.');
  for (const [r, v] of Object.entries(c.next.cost)) state.res[r] -= v;
  state.tier++;
  message(`Deine Siedlung ist jetzt ein${state.tier === 2 ? '' : 'e'} ${c.next.name}! +1 Skillpunkt. ${c.next.info}`);
  const kt = objects.get(kontors()[0]?.id);
  if (kt) { fx.play('confetti', kt.group.position.clone().setY(kt.top + 1), { scale: 3 }); fx.play('firework', kt.group.position.clone().setY(kt.top + 8), { scale: 2 }); }
  gainXp(50 * state.tier); save(); updateHud(); renderSides();
});

// Hausausbau
function houseBlock(b) {
  const next = HOUSE[(b.tier ?? 1) + 1]; if (!next) return 'Höchste Stufe';
  if (next.skill && !has(next.skill)) return `erst im Skill-Baum „${SKILLS[next.skill].name}“ lernen`;
  if (next.tier && state.tier < next.tier) return `Siedlung muss ${TIERS[next.tier].name} sein`;
  const con = connection(b);
  if (next.road && (!con || PATH_ORDER.indexOf(con.type) < PATH_ORDER.indexOf(next.road))) return next.road === 'dirt' ? 'braucht einen Weg zum Kontor' : 'braucht Holzbohlenweg oder Pflasterstraße zum Kontor';
  if (next.tavern && !state.buildings.some(x => x.type === 'tavern' && isleOf(x) === isleOf(b))) return 'braucht eine Taverne auf der Insel';
  return '';
}
function upgradeHouse(b, quiet = false) {
  const next = HOUSE[(b.tier ?? 1) + 1];
  for (const [r, v] of Object.entries(next.cost)) state.res[r] -= v;
  b.tier = (b.tier ?? 1) + 1; b.start = Date.now();
  despawn(b.id); spawn(b);
  const o = objects.get(b.id);
  fx.play('poof', o.group.position.clone().setY(Y + 0.1), { scale: 2.2, fx: { seed: b.id } });
  if (!quiet) fx.play('confetti', o.group.position.clone().setY(o.top + 0.5), { scale: 1.2 });
  gainXp(next.xp, quiet ? null : o.group.position.clone().setY(o.top + 1));
}
const bpanel = $('house-panel'); let panelHouse = null;
function openHouse(b) { panelHouse = b; panel.hidden = true; panelIsl = null; fillHouse(); bpanel.hidden = false; }
function fillHouse() {
  const b = panelHouse; if (!b) return;
  const h = houseOf(b), next = HOUSE[(b.tier ?? 1) + 1], block = houseBlock(b);
  setHtml(bpanel, `<button class="x" id="house-x" aria-label="Schließen">✕</button><h3>${h.name}</h3>
    <p>${icon('pop', '')} ${h.pop} Bewohner · ${icon('gold')} ${yieldOf(b)[1]} je Ernte</p>
    ${next ? `<p>Ausbau zum <b>${next.name}</b>: ${icon('pop', '')} ${next.pop} Bewohner, ${icon('gold')} ${next.gold} je Ernte<br>Kosten: ${costHtml(next.cost)}${block ? `<br><b class="bad">${block}</b>` : ''}</p>
      <button class="plank tool${!block && canAfford(next.cost) ? '' : ' off'}" id="house-up">Ausbauen</button>` : '<p class="ok">Prächtiger geht es nicht.</p>'}`);
}
bpanel.addEventListener('click', e => {
  if (e.target.id === 'house-x') { bpanel.hidden = true; panelHouse = null; return; }
  if (e.target.id !== 'house-up') return;
  const b = panelHouse, block = houseBlock(b), next = HOUSE[(b.tier ?? 1) + 1];
  if (block) return message(block);
  if (!canAfford(next.cost)) return message(`Nicht genug Vorräte: ${costText(next.cost)}`);
  upgradeHouse(b); message(`${next.name} fertig!`);
  save(); updateHud(); fillHouse();
});

/* ---------- Heer: Truppen, Kriegsmaschinen, Landungen ---------- */

const UNIT_HOME = { barracks: 1, stable: 1, siege: 1 };
const attackOf = pick => Math.round(Object.entries(pick).reduce((s, [k, n]) => s + (UNITS[k]?.att || 0) * n, 0) * (has('h7') ? 1.25 : 1));
const siegeOf = pick => Object.entries(pick).reduce((s, [k, n]) => s + (UNITS[k]?.siege || 0) * n, 0);
const slotsOf = pick => Object.entries(pick).reduce((s, [k, n]) => s + (UNITS[k]?.slots || 0) * n, 0);
const armyCap = () => state.buildings.reduce((s, b) => s + (UNIT_HOME[b.type] ? BARRACKS_CAP : 0), 0);
function transportCap() {
  const t = troopShips();
  return { all: t.reduce((s, x) => s + SHIPS[x.type].slots, 0), horse: t.reduce((s, x) => s + (SHIPS[x.type].horses ? SHIPS[x.type].slots : 0), 0) };
}
// so viele Truppen wie auf die Transportschiffe passen: erst Reiter (nur Pferdetransporter), dann Maschinen, Musketiere, Entermänner
function embark() {
  const cap = transportCap(); let free = cap.all, freeH = cap.horse; const pick = {};
  for (const k of ['reiter', 'moerser', 'raketen', 'katapult', 'musketier', 'entermann']) {
    const u = UNITS[k], n = state.army[k] || 0; let take = 0;
    while (take < n && u.slots <= free && (!u.horse || u.slots <= freeH)) { take++; free -= u.slots; if (u.horse) freeH -= u.slots; }
    if (take) pick[k] = take;
  }
  return pick;
}
const provisions = pick => ({ rum: slotsOf(pick) * 2 });
const navyGuard = d => Math.round((d.navy ? 10 + navyLevel() * 2 : 3 + navyLevel()) * diff().mult);
const wallsOf = d => Math.round((d.navy ? 30 + navyLevel() * 2 : 8) * diff().mult);
function invasionOdds(isl, pick) {
  const d = ISLES[isl], walls = wallsOf(d), siege = siegeOf(pick), left = Math.max(0, walls - siege), garrison = isleStrength(d);
  return { att: attackOf(pick), siege, walls, left, garrison, def: Math.round(garrison * (1 + left / 10)), guard: navyGuard(d), escort: fleetStr(), slots: slotsOf(pick) };
}
function recruit(k, n) {
  const u = UNITS[k];
  if (!has(u.skill)) return message(`${u.name}: erst im Skill-Baum „${SKILLS[u.skill].name}“ lernen.`);
  if (!state.buildings.some(b => b.type === u.at)) return message(`${u.name} braucht ${u.at === 'barracks' ? 'eine Kaserne' : u.at === 'stable' ? 'einen Stall' : 'eine Belagerungswerkstatt'}.`);
  let done = 0;
  while (done < n && slotsOf(state.army) + u.slots <= armyCap() && canAfford(u.cost)) {
    for (const [r, v] of Object.entries(u.cost)) state.res[r] -= v;
    state.army[k] = (state.army[k] || 0) + 1; done++;
  }
  if (!done) return message(slotsOf(state.army) + u.slots > armyCap() ? 'Kein Platz mehr: baue weitere Kasernen, Ställe oder Werkstätten (je 20 Plätze).' : `Nicht genug Vorräte: ${costText(u.cost)}`);
  gainXp(done * 2); message(`${done} × ${u.name} bereit.`); save(); updateHud(); renderSides();
}
function renderArmy() {
  const el = $('army'); if (el.hidden) return;
  const cap = transportCap(), used = slotsOf(state.army);
  const card = k => {
    const u = UNITS[k], n = state.army[k] || 0, lock = !has(u.skill) ? `Skill: ${SKILLS[u.skill].name}` : !state.buildings.some(b => b.type === u.at) ? `braucht ${DEFS[u.at].name}` : '';
    return `<div class="scard${lock || !canAfford(u.cost) ? ' off' : ''}">${thumbs['unit:' + k] ? `<img src="${thumbs['unit:' + k]}" alt="">` : ''}
      <b>${u.name}</b><small>${icon('att')} ${u.att}${u.siege ? ` · ${icon('siege')} ${u.siege}` : ''} · ${u.slots} Platz${u.slots > 1 ? 'e' : ''}<br>${u.info}</small><small>${costHtml(u.cost)}</small>
      ${lock ? `<small class="bad">${lock}</small>` : `<span class="two"><button class="plank tool" data-rec="${k}" data-n="1">+1</button><button class="plank tool" data-rec="${k}" data-n="5">+5</button></span>`}
      ${n ? `<em>${n}×</em>` : ''}</div>`;
  };
  const targets = ISLES.filter(d => state.isles[d.id] === 'navy');
  setHtml(el, `<button class="x" aria-label="Schließen">✕</button><h3>Heer</h3>
    ${has('h1') ? '' : '<p class="bad">Lerne im Skill-Baum „Heer: Kaserne“, dann baue eine Kaserne.</p>'}
    <p>${icon('att', '')} Angriff <b>${attackOf(state.army)}</b> · ${icon('siege', '')} Belagerung <b>${siegeOf(state.army)}</b> · Plätze ${used}/${armyCap()}${has('h7') ? ' · Drill +25 %' : ''}<br>
    <small>Truppenschiffe: ${troopShips().length} · ${cap.all} Plätze (davon ${cap.horse} für Pferde). Daheim verteidigt das halbe Heer die Schädelbucht mit.</small></p>
    <h4>Fußtruppen &amp; Reiter</h4><div class="srow">${['entermann', 'musketier', 'reiter'].map(card).join('')}</div>
    <h4>Kriegsmaschinen</h4><div class="srow">${['katapult', 'moerser', 'raketen'].map(card).join('')}</div>
    <h4>Landung</h4>${targets.length ? targets.map(d => `<div class="route"><b>${d.name}</b> <span>Besatzung ${isleStrength(d)} · Mauern ${wallsOf(d)} · Wachschiffe ${navyGuard(d)}</span>
      <span class="ctl"><button class="plank tool" data-plan="${d.id}">Angriff planen</button></span></div>`).join('') : '<p><small>Keine Insel der Kronmarine in Reichweite.</small></p>'}
    <p><small>Ablauf: Kriegsschiffe besiegen die Wachschiffe, Kriegsmaschinen schießen die Mauern zusammen, dann stürmen die Truppen. Je weniger Mauern stehen, desto schwächer die Besatzung.</small></p>`);
}
$('army').addEventListener('click', e => {
  const b = e.target.closest('button'); if (!b) return;
  if (b.dataset.rec) return recruit(b.dataset.rec, +b.dataset.n);
  if (b.dataset.plan) { const isl = +b.dataset.plan; $('army').hidden = true; flyToIsle(isl); openIsle(isl); }
});

// Landung: Transporter und Eskorte segeln hin, Seegefecht, Truppen gehen an Land, Belagerung, Sturm
let inv = null;
const groundCache = new Map(), down = new THREE.Raycaster(), DOWN = new THREE.Vector3(0, -1, 0);
function groundY(x, z) {
  const k = Math.round(x * 2) + ',' + Math.round(z * 2);
  if (!groundCache.has(k)) { down.set(new THREE.Vector3(x, 60, z), DOWN); const h = down.intersectObjects(terrains, false)[0]; groundCache.set(k, h ? h.point.y : 0); }
  return groundCache.get(k);
}
const UNIT_FIG = { entermann: s => createSoldier('entermann', s), musketier: s => createSoldier('musketier', s), reiter: s => createRider(s), katapult: () => createCatapult(), moerser: () => createMortar(), raketen: () => createRocketCart() };
function invTarget(isl) { return isl === KRON.id ? kronFort.position.clone() : navyDeco.get(isl)?.post.position.clone() || isleInfo[isl].center.clone(); }
function startInvasion(isl) {
  if (inv) return message('Es läuft bereits eine Landung.') && false;
  const pick = embark(), o = invasionOdds(isl, pick), prov = provisions(pick);
  if (!slotsOf(pick)) return message('Keine Truppen an Bord. Rekrutiere Truppen und baue Truppenschiffe.') && false;
  if (o.escort < o.guard) return message(`Die Eskorte (${o.escort}) ist schwächer als die Wachschiffe (${o.guard}). Baue mehr Kriegsschiffe.`) && false;
  if (!canAfford(prov)) return message(`Nicht genug Proviant: ${costText(prov)}`) && false;
  for (const [r, v] of Object.entries(prov)) state.res[r] -= v;
  for (const [k, n] of Object.entries(pick)) state.army[k] -= n;
  // sichtbare Flotte: bis zu 3 Transporter und 2 Kriegsschiffe, die echten Transporter bleiben solange unsichtbar
  const tr = troopShips(), ws = [...warships()].sort((a, b) => SHIPS[b.type].str - SHIPS[a.type].str);
  const models = [...tr.slice(0, 3).map(s => s.type), ...ws.slice(0, 2).map(s => s.type)];
  tr.forEach(s => { const f = fleet.get(s.id); if (f) f.ship.w.visible = false; });
  const from = homeWater(), goal = harborWater(isl), side = new THREE.Vector3(-(goal.z - from.z), 0, goal.x - from.x).normalize();
  const ships = models.map((type, k) => {
    const s = SHIPS[type].make(), w = new THREE.Group(); w.add(s); scene.add(w);
    const off = side.clone().multiplyScalar((k - (models.length - 1) / 2) * 7);
    const pts = route(from.clone().add(off), goal.clone().add(off), [0, isl]);
    w.position.copy(pts[0]);
    return { ship: { w, s }, pts, seg: 0, u: 0, speed: 6, done: false, war: SHIPS[type].kind === 'war' };
  });
  inv = { isl, pick, odds: o, ships, phase: 'sail', t: 0, fireT: 0, figs: [], foes: [], roll: 0.85 + Math.random() * 0.3 };
  message(`Die Landungsflotte sticht in See: Kurs ${ISLES[isl].name}! Angriff ${o.att}, Belagerung ${o.siege}.`);
  save(); updateHud(); return true;
}
function landTroops() {
  const i = inv, info = isleInfo[i.isl], beach = info.harbor.clone(), target = invTarget(i.isl);
  const dir = target.clone().sub(beach).setY(0).normalize(), side = new THREE.Vector3(-dir.z, 0, dir.x);
  const stage = beach.clone().lerp(target, i.isl === KRON.id ? 0.45 : 0.5);
  let n = 0;
  for (const k of ['reiter', 'musketier', 'entermann', 'katapult', 'moerser', 'raketen']) {
    const count = Math.min(i.pick[k] || 0, k === 'entermann' || k === 'musketier' ? 6 : 3);
    for (let c = 0; c < count; c++, n++) {
      const fig = UNIT_FIG[k](n + 3); fig.scale.setScalar(1.6); fig.userData.auto = false; scene.add(fig);
      const row = Math.floor(n / 5), col = n % 5 - 2;
      const off = side.clone().multiplyScalar(col * 1.8).addScaledVector(dir, -row * 1.8 - (UNITS[k].siege ? 3 : 0));
      const a = beach.clone().add(off).addScaledVector(dir, -2), b = stage.clone().add(off);
      fig.position.copy(a); fig.rotation.y = Math.atan2(-dir.z, dir.x);
      i.figs.push({ fig, a, b, k, u: -Math.random() * 0.15, speed: k === 'reiter' ? 2.6 : UNITS[k].siege ? 1.1 : 1.6 });
    }
  }
  // Verteidiger vor der Festung
  for (let c = 0; c < 6; c++) {
    const m = createMarine(c + 1); m.scale.setScalar(1.6); m.userData.auto = false;
    const p = target.clone().addScaledVector(dir, -(i.isl === KRON.id ? 9 : 5)).addScaledVector(side, (c - 2.5) * 1.8);
    m.position.set(p.x, groundY(p.x, p.z), p.z); m.rotation.y = Math.atan2(dir.z, -dir.x); scene.add(m); i.foes.push(m);
  }
}
function finishInvasion(win) {
  const i = inv, d = ISLES[i.isl], o = i.odds;
  if (win) {
    const frac = Math.min(0.6, o.def / Math.max(1, o.att) * 0.45);
    for (const [k, n] of Object.entries(i.pick)) state.army[k] = (state.army[k] || 0) + n - Math.round(n * frac * (UNITS[k].siege ? 0.5 : 1));
    const loot = o.garrison * 25;
    state.res.gold += loot; state.conquests++;
    takeIsle(i.isl); gainXp(o.garrison * 5, isleInfo[i.isl].center.clone().setY(8));
    i.foes.forEach(m => { fx.play('poof', m.position.clone(), { scale: 1.5 }); scene.remove(m); }); i.foes = [];
    if (d.navy) { state.navy.won = true; endRaid(); message(`Sieg! Die Kronfeste ist gefallen, die Kronmarine ist besiegt. +${loot} Gold, +2 Skillpunkte`); fx.play('firework', isleInfo[i.isl].center.clone().setY(14), { scale: 3 }); }
    else message(`${d.name} erobert! +${loot} Gold, +2 Skillpunkte. Verluste: ${Math.round(frac * 100)} % der Fußtruppen.`);
  } else {
    for (const [k, n] of Object.entries(i.pick)) state.army[k] = (state.army[k] || 0) + Math.floor(n * 0.3);
    message(`Der Sturm auf ${d.name} ist gescheitert (Angriff ${o.att} gegen ${o.def}). Nur 30 % der Truppen kehren zurück.`);
  }
  save(); updateHud(); renderSides();
}
function sailHome() {
  const i = inv;
  i.ships.forEach((s, k) => { s.pts = route(s.ship.w.position.clone(), berth(900 + k), [i.isl, 0]); s.seg = 0; s.u = 0; s.done = false; });
  i.phase = 'home'; i.t = 0;
}
function invasionUpdate(dt, t) {
  const i = inv; if (!i) return;
  i.ships.forEach(s => { s.ship.s.userData.update(t); if (!s.done && (i.phase === 'sail' || i.phase === 'home')) s.done = sail(s, dt); });
  const target = invTarget(i.isl).setY(0);
  const guardShip = i.isl === KRON.id ? anchored[0] : navyDeco.get(i.isl)?.ship;
  i.t += dt; i.fireT -= dt;
  if (i.phase === 'sail' && i.ships.every(s => s.done)) { i.phase = 'naval'; i.t = 0; message(`Seegefecht vor ${ISLES[i.isl].name}!`); }
  else if (i.phase === 'naval') {
    if (i.fireT <= 0 && guardShip) {
      i.fireT = 0.4;
      const ws = i.ships.filter(s => s.war), src = ws[Math.floor(Math.random() * ws.length)] || i.ships[0], a = src.ship.w.position.clone().setY(2), g = guardShip.w.position.clone().setY(2);
      if (Math.random() < 0.6) shoot(a, g.add(new THREE.Vector3((Math.random() - 0.5) * 4, 0, (Math.random() - 0.5) * 4)), p => fx.play('poof', p, { scale: 2 }), { src: src.ship.s, at: 'ship' });
      else shoot(g, a.add(new THREE.Vector3((Math.random() - 0.5) * 5, -1, (Math.random() - 0.5) * 5)), p => fx.play('splash', p.setY(0.2), { scale: 2 }), { src: guardShip.s, at: 'ship' });
    }
    if (i.t > 4) { i.phase = 'land'; i.t = 0; landTroops(); message('Die Truppen gehen an Land!'); }
  } else if (i.phase === 'land' || i.phase === 'siege' || i.phase === 'storm') {
    let arrived = 0;
    const storm = i.phase === 'storm', dir = target.clone().sub(isleInfo[i.isl].harbor).setY(0).normalize();
    const aliveFoes = i.foes.filter(m => !m.userData.dead);
    i.figs.forEach((f, k) => {
      const ud = f.fig.userData;
      if (f.fallen) { if (ud.die) { if (!f.dying) { f.dying = true; ud.die(); } ud.idle?.(t); } else f.fig.rotation.z = Math.min(Math.PI / 2, f.fig.rotation.z + dt * 3); return; }
      if (UNITS[f.k].siege) {
        // Kriegsmaschinen rollen zur Stellung und feuern dort mit eigener Animation
        if (f.u < 1) { const len = f.a.distanceTo(f.b) || 1; f.u = Math.min(1, f.u + dt * f.speed / len); } else arrived++;
        const p = f.a.clone().lerp(f.b, Math.max(0, f.u)); f.fig.position.set(p.x, groundY(p.x, p.z), p.z);
        ud.update?.(t); return;
      }
      if (!storm) {
        if (f.u < 1) { const len = f.a.distanceTo(f.b) || 1; f.u = Math.min(1, f.u + dt * f.speed / len); ud.walk?.(t * f.speed / 1.4); }
        else { arrived++; ud.idle?.(t); }
        const p = f.a.clone().lerp(f.b, Math.max(0, f.u)); f.fig.position.set(p.x, groundY(p.x, p.z), p.z);
        return;
      }
      // Sturm: Entermänner und Reiter rennen auf einen Verteidiger zu und fechten, Musketiere rücken vor und schießen.
      // Sind alle Verteidiger gefallen, stürmen die Sieger bis an die Festung.
      const foe = aliveFoes.length ? aliveFoes[k % aliveFoes.length] : null;
      let goal;
      if (f.k === 'musketier') goal = f.b.clone().addScaledVector(dir, 3);
      else if (foe) { const side = new THREE.Vector3(-dir.z, 0, dir.x); goal = foe.position.clone().addScaledVector(dir, -1.5).addScaledVector(side, ((Math.floor(k / Math.max(1, aliveFoes.length)) % 3) - 1) * 0.9); }
      else goal = i.win ? target.clone().addScaledVector(dir, -4).add(new THREE.Vector3(Math.sin(k * 2.4) * 2, 0, Math.cos(k * 2.4) * 2)) : f.fig.position.clone();
      const pos = f.fig.position, to = goal.clone().sub(pos).setY(0), dist = to.length(), sp = f.speed * 1.5;
      if (dist > 0.15) {
        pos.addScaledVector(to.normalize(), Math.min(dist, sp * dt)); pos.y = groundY(pos.x, pos.z);
        f.fig.rotation.y = Math.atan2(-to.z, to.x);
        (ud.run || ud.walk)?.(t * f.speed / 1.4);
      } else {
        if (foe) { const d = foe.position.clone().sub(pos); f.fig.rotation.y = Math.atan2(-d.z, d.x); }
        ud.idle?.(t);
        f.next ??= t + Math.random();
        if (foe && f.k !== 'musketier' && t > f.next && foe.position.distanceTo(pos) < 3) {
          f.next = t + 0.9 + Math.random() * 0.8;
          ud.attack?.(() => { foe.userData.hit?.(); efx()?.spark(foe.position.clone().setY(foe.position.y + 1.1), 1.2, 0xfff0c0); });
        }
      }
    });
    // Verteidiger: drehen sich zum nächsten Angreifer, fechten im Nahkampf zurück
    i.foes.forEach(m => {
      const ud = m.userData;
      if (!ud.dead && storm) {
        let near = null, nd = 1e9;
        for (const f of i.figs) { if (f.fallen || UNITS[f.k].siege) continue; const d = f.fig.position.distanceTo(m.position); if (d < nd) { nd = d; near = f; } }
        if (near) { const d = near.fig.position.clone().sub(m.position); m.rotation.y = Math.atan2(-d.z, d.x); }
        m.userData.next ??= t + 0.5 + Math.random();
        if (near && nd < 3 && t > m.userData.next) { m.userData.next = t + 1 + Math.random() * 0.9; ud.attack?.(() => near.fig.userData.hit?.()); }
      }
      ud.idle?.(t);
    });
    if (i.phase === 'land' && (arrived >= i.figs.length || i.t > 14)) { i.phase = 'siege'; i.t = 0; message('Belagerung: die Kriegsmaschinen feuern!'); }
    if (i.phase === 'siege' || i.phase === 'storm') {
      if (i.fireT <= 0) {
        i.fireT = 0.35;
        const shooters = i.figs.filter(f => !f.fallen && (UNITS[f.k].siege || f.k === 'musketier' || i.phase === 'storm'));
        const sh = shooters[Math.floor(Math.random() * shooters.length)];
        const tp = target.clone().add(new THREE.Vector3((Math.random() - 0.5) * 6, 2 + Math.random() * 3, (Math.random() - 0.5) * 6));
        const hitFx = p => fx.play(UNITS[sh.k].siege ? 'barrel-explosion' : 'poof', p, { scale: UNITS[sh.k].siege ? 1.6 : 1.2 });
        if (sh && Math.random() < 0.65) {
          // Maschinen und Schützen feuern mit ihrer Animation; das Geschoss startet im Moment des Abschusses an Löffel, Rohr oder Lauf
          const ud = sh.fig.userData, kind = { katapult: 'stone', moerser: 'mortar', raketen: 'rocket' }[sh.k];
          const foe = i.foes.filter(m => !m.userData.dead)[Math.floor(Math.random() * i.foes.length)];
          const aim = storm && foe ? foe.position.clone().setY(foe.position.y + 1) : tp;
          let ok = false;
          if (kind) ok = ud.fire?.(p => shoot(p, tp, hitFx, { kind, silent: true }));
          else ok = ud.shoot?.(p => shoot(p, aim, hitFx, { kind: 'shot', silent: true }));
          if (!ok && !kind && !ud.shoot) shoot(sh.fig.position.clone().setY(sh.fig.position.y + 1.5), tp, hitFx);
        } else {
          const alive = i.figs.filter(f => !f.fallen), v = alive[Math.floor(Math.random() * alive.length)];
          if (v) {
            // Gegenfeuer: Kanonen der Festung bzw. ein Musketen-Schütze der Verteidiger
            const vp = v.fig.position.clone().setY(v.fig.position.y + 0.5), gunner = i.foes.find(m => !m.userData.dead && !m.userData.busy?.() && Math.random() < 0.4);
            const post = i.isl === KRON.id ? kronFort : navyDeco.get(i.isl)?.post;
            if (gunner && gunner.userData.shoot?.(p => shoot(p, vp, q => fx.play('poof', q, { scale: 0.8 }), { kind: 'shot', silent: true }))) { const d = vp.clone().sub(gunner.position); gunner.rotation.y = Math.atan2(-d.z, d.x); }
            else shoot(target.clone().setY(target.y + 5), vp, p => fx.play('dirt-explosion', p, { scale: 1.2 }), { src: post });
          }
        }
      }
      if (i.phase === 'siege' && i.t > 6) {
        i.phase = 'storm'; i.t = 0;
        i.win = i.odds.att * i.roll >= i.odds.def;
        message(i.win ? 'Die Mauern brechen! Sturmangriff!' : 'Die Mauern halten … Sturmangriff!');
      }
      if (i.phase === 'storm') {
        const lossShare = i.win ? Math.min(0.5, i.odds.def / Math.max(1, i.odds.att) * 0.45) : 0.85;
        i.figs.forEach((f, k) => { if (!f.fallen && !UNITS[f.k].siege && i.t > 1 + k * 0.4 && (k * 0.618) % 1 < lossShare && i.t < 7) f.fallen = true; });
        if (i.win) i.foes.forEach((m, k) => { if (i.t > 1.5 + k * 0.6) { if (m.userData.die) m.userData.die(); else m.rotation.x = Math.min(Math.PI / 2, m.rotation.x + dt * 3); } });
        if (i.t > 7) { finishInvasion(i.win); i.phase = 'after'; i.t = 0; if (i.win) i.figs.forEach(f => { if (!f.fallen) f.fig.userData.cheer?.(); }); }
      }
    }
  } else if (i.phase === 'after' && i.t <= 4) {
    i.figs.forEach(f => { const ud = f.fig.userData; if (UNITS[f.k].siege) ud.update?.(t); else ud.idle?.(t); });
    i.foes.forEach(m => m.userData.idle?.(t));
  } else if (i.phase === 'after' && i.t > 4) {
    i.figs.forEach(f => { fx.play('poof', f.fig.position.clone(), { scale: 1 }); scene.remove(f.fig); }); i.figs = [];
    i.foes.forEach(m => scene.remove(m)); i.foes = [];
    sailHome();
  } else if (i.phase === 'home' && i.ships.every(s => s.done)) {
    i.ships.forEach(s => scene.remove(s.ship.w));
    troopShips().forEach(s => { const f = fleet.get(s.id); if (f) f.ship.w.visible = true; });
    inv = null; updateHud();
  }
}

// Dorfbewohner spazieren über die Wege der Heimatinsel
const walkers = [];
function walkersUpdate(dt, t) {
  const homePaths = state.paths.filter(p => cellMap.get(cellKey(p.i, p.j))?.isl === 0);
  const want = homePaths.length < 3 ? 0 : Math.min(16, Math.floor(population() / 8));
  while (walkers.length < want) {
    const p = homePaths[Math.floor(Math.random() * homePaths.length)], c = cellMap.get(cellKey(p.i, p.j));
    const fig = createVillager(VILLAGER_KINDS[walkers.length % VILLAGER_KINDS.length], walkers.length + 2); scene.add(fig);
    const at = new THREE.Vector3(c.x, Y + 0.05, c.z); fig.position.copy(at);
    walkers.push({ fig, from: at, to: at.clone(), cell: c, prev: null, u: 1, side: (Math.random() < 0.5 ? -1 : 1) * 0.35, speed: 0.9 + Math.random() * 0.5, wait: Math.random() * 3 });
  }
  while (walkers.length > want) scene.remove(walkers.pop().fig);
  const near = Math.hypot(cam.target.x, cam.target.z) < 90;
  for (const w of walkers) {
    w.fig.visible = near; if (!near) continue;
    if (w.wait > 0) { w.wait -= dt; w.fig.userData.idle?.(t); continue; }
    if (w.u >= 1) {
      const nb = NB.map(([di, dj]) => cellKey(w.cell.i + di, w.cell.j + dj)).filter(k => pathMap.has(k));
      const opts = nb.filter(k => k !== w.prev); const k = (opts.length ? opts : nb)[Math.floor(Math.random() * (opts.length || nb.length))];
      if (!k) { w.wait = 2; continue; }
      w.prev = cellKey(w.cell.i, w.cell.j); w.cell = cellMap.get(k);
      w.from = w.fig.position.clone(); w.to = new THREE.Vector3(w.cell.x, Y + 0.05, w.cell.z); w.u = 0;
      const d = w.to.clone().sub(w.from); w.off = new THREE.Vector3(-d.z, 0, d.x).normalize().multiplyScalar(w.side);
      w.to.add(w.off);
      if (Math.random() < 0.15) w.wait = 1 + Math.random() * 3;
    }
    const len = w.from.distanceTo(w.to) || 1;
    w.u = Math.min(1, w.u + dt * w.speed / len);
    w.fig.position.lerpVectors(w.from, w.to, w.u);
    w.fig.rotation.y = Math.atan2(-(w.to.z - w.from.z), w.to.x - w.from.x);
    w.fig.userData.walk(t * w.speed * 0.8);
  }
}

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
if (location.search.includes('debug')) window.__pi = { get state() { return state; }, cells, canPlace, spawnAt: (type, c) => { const b = { id: state.seq++, type, i: c.i, j: c.j, rot: 0, start: Date.now() }; state.buildings.push(b); buildingCells = buildingAt_(); spawn(b); }, startRaid, claimIsle, get raid() { return raid; }, buildShip: k => buildShip(k), fleet: () => fleet, storeOf: i => storeOf(i), takeIsle: i => takeIsle(i),
  learn: k => { state.skills.push(k); renderBuildBar(thumbs); updateHud(); }, startInvasion, get inv() { return inv; }, embark, invasionOdds, recruit, openSide, upgradeHouse, houseBlock, population };

/* ---------- Bauleisten-Vorschaubilder ---------- */

function makeThumbs() {
  const r = new THREE.WebGLRenderer({ antialias: true, alpha: true, preserveDrawingBuffer: true });
  r.setSize(184, 140); r.toneMapping = THREE.ACESFilmicToneMapping;
  const s = new THREE.Scene();
  s.add(new THREE.HemisphereLight(0xffffff, 0x8a6f4a, 1.8));
  const l = new THREE.DirectionalLight(0xffffff, 2.2); l.position.set(3, 5, 4); s.add(l);
  const c = new THREE.PerspectiveCamera(30, 184 / 140, 0.1, 100);
  const out = {};
  const items = [...PATH_ORDER.map(t => ['path:' + t, () => createPathSample(t)]), ...BUILDABLE.map(id => [id, modelFor(id)]), ...SHIP_ORDER.map(k => ['ship:' + k, SHIPS[k].make]),
    ...UNIT_ORDER.map(k => ['unit:' + k, () => UNIT_FIG[k](2)])];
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
  camUpdate(dt);
  if (camFly) { camFly.t = Math.min(1, camFly.t + dt / 1.2); const k = camFly.t * camFly.t * (3 - 2 * camFly.t); cam.target.lerpVectors(camFly.from, camFly.to, k); camGoal.dist = cam.dist = THREE.MathUtils.lerp(camFly.d0, camFly.d1, k); if (camFly.t >= 1) camFly = null; }
  placeCamera();
  sun.position.set(cam.target.x + 40, 60, cam.target.z + 25); sun.target.position.set(cam.target.x, 0, cam.target.z);
  island.userData.update(t);
  outer.forEach(g => g.userData.update(t));
  navyUpdate(dt, t);
  const a = t * 0.035, R = ISLAND.reach + 14;
  ship.position.set(Math.cos(a) * R, 0.1, Math.sin(a) * R);
  ship.rotation.y = -a - Math.PI / 2;
  ship.visible = !warships().length;
  if (ship.visible) ship.userData.update(t);
  ship.position.set(Math.cos(a) * R, 0.1 + ship.position.y, Math.sin(a) * R);
  fleetUpdate(dt, t);
  invasionUpdate(dt, t);
  walkersUpdate(dt, t);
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
  if ((hudTick += dt) > 1) { hudTick = 0; updateHud(); renderSides(); if (panelHouse && !bpanel.hidden) fillHouse(); if (++saveTick % 10 === 0) save(); }
  renderer.render(scene, camera);
  requestAnimationFrame(frame);
}
document.getElementById('load').remove();
frame();
