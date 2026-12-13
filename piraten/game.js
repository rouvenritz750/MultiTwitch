import * as THREE from 'three';
import { createIsland, createShip, createSky, addLights, buildCells, ISLAND, CATALOG } from '../shared/models.js';

/* ---------- Spieldaten ---------- */

const DEFS = {
  hut:        { cost: { gold: 50, holz: 20 },            prod: { gold: 15 }, time: 20, xp: 10, lvl: 1, info: 'Bringt Gold' },
  lumber:     { cost: { gold: 40 },                      prod: { holz: 12 }, time: 15, xp: 8,  lvl: 1, info: 'Bringt Holz' },
  distillery: { cost: { gold: 120, holz: 40 },           prod: { rum: 6 },   time: 30, xp: 20, lvl: 1, info: 'Brennt Rum' },
  tavern:     { cost: { gold: 200, holz: 60, rum: 10 },  prod: { gold: 70 }, time: 40, xp: 40, lvl: 2, info: 'Viel Gold' },
  tower:      { cost: { gold: 80, holz: 30 },            prod: null,         time: 0,  xp: 25, lvl: 2, info: 'Deko, viel Ruhm' },
  fort:       { cost: { gold: 300, holz: 100, rum: 20 }, prod: null,         time: 0,  xp: 90, lvl: 3, info: 'Schützt die Bucht' },
  palm:       { cost: { gold: 10 },                      prod: null,         time: 0,  xp: 2,  lvl: 1, info: 'Deko' },
  chest:      { cost: { gold: 150 },                     prod: null,         time: 0,  xp: 30, lvl: 1, info: 'Deko, Ruhm' },
};
const RES_NAME = { gold: 'Gold', holz: 'Holz', rum: 'Rum' };
const MODELS = Object.fromEntries(CATALOG.map(c => [c.id, c]));
const SAVE_KEY = 'piraten-imperium-v1';
const XP_PER_LVL = 100;

const fresh = () => ({ res: { gold: 300, holz: 80, rum: 0 }, xp: 0, buildings: [], seq: 1 });
let state = load() || fresh();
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
const ship = createShip();
scene.add(ship);

const camera = new THREE.PerspectiveCamera(35, 1, 0.5, 1500);
const cam = { target: new THREE.Vector3(0, 1, 12), dist: 58, yaw: Math.PI / 4, pitch: 0.95 };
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

const gridMesh = new THREE.InstancedMesh(new THREE.PlaneGeometry(2.7, 2.7).rotateX(-Math.PI / 2),
  new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.22, depthWrite: false }), cells.length);
cells.forEach((c, k) => gridMesh.setMatrixAt(k, new THREE.Matrix4().makeTranslation(c.x, Y + 0.04, c.z)));
gridMesh.visible = false;
scene.add(gridMesh);

const hover = new THREE.Mesh(new THREE.PlaneGeometry(2.9, 2.9).rotateX(-Math.PI / 2),
  new THREE.MeshBasicMaterial({ color: 0x55ff77, transparent: true, opacity: 0.5, depthWrite: false }));
hover.visible = false;
scene.add(hover);

/* ---------- Gebäude ---------- */

const objects = new Map(); // id -> { b, group, badge }
const occupied = () => new Set(state.buildings.map(b => cellKey(b.i, b.j)));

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
  const group = MODELS[b.type].make();
  const c = cellMap.get(cellKey(b.i, b.j));
  group.position.set(c.x, Y, c.z);
  group.rotation.y = (b.rot || 0) * Math.PI / 2;
  if (b.type === 'chest') group.scale.setScalar(1.3);
  group.traverse(o => { o.userData.bid = b.id; });
  scene.add(group);
  let badge = null;
  if (def.prod) {
    badge = new THREE.Sprite(new THREE.SpriteMaterial({ map: BADGES[Object.keys(def.prod)[0]], depthTest: false }));
    badge.scale.setScalar(1.6); badge.position.set(c.x, Y + 5, c.z); badge.visible = false; badge.renderOrder = 10;
    badge.userData.bid = b.id;
    scene.add(badge);
  }
  objects.set(b.id, { b, group, badge, born: performance.now() });
}
function despawn(id) {
  const o = objects.get(id); if (!o) return;
  scene.remove(o.group); if (o.badge) scene.remove(o.badge);
  objects.delete(id);
}
function isReady(b) { const d = DEFS[b.type]; return d.prod && Date.now() - b.start >= d.time * 1000; }

function newGame() {
  for (const id of [...objects.keys()]) despawn(id);
  state = fresh();
  // Startgebäude nahe dem Hafen
  const near = [...cells].sort((a, b) => Math.hypot(a.x - ISLAND.harbor.x, a.z - 20) - Math.hypot(b.x - ISLAND.harbor.x, b.z - 20));
  [['hut', near[0]], ['lumber', near[2]], ['palm', near[4]]].forEach(([type, c]) => {
    state.buildings.push({ id: state.seq++, type, i: c.i, j: c.j, rot: 0, start: Date.now() - 12000 });
  });
  state.buildings.forEach(spawn);
  save(); updateHud();
}

/* ---------- HUD ---------- */

const $ = id => document.getElementById(id);
const buildEl = $('build');
let mode = { kind: 'view' }; // view | build | demolish
let ghost = null, ghostRot = 0;

const BUILDABLE = Object.keys(DEFS);
const costText = cost => Object.entries(cost).map(([k, v]) => `${v} ${RES_NAME[k]}`).join(' · ');
const canAfford = cost => Object.entries(cost).every(([k, v]) => state.res[k] >= v);

function renderBuildBar(thumbs = {}) {
  buildEl.innerHTML = BUILDABLE.map(id => {
    const d = DEFS[id];
    return `<button class="card" data-id="${id}" id="card-${id}">
      ${thumbs[id] ? `<img src="${thumbs[id]}" alt="">` : '<img alt="">'}
      <b>${MODELS[id].name}</b><small>${costText(d.cost)}</small><small class="lv"></small></button>`;
  }).join('');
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
  $('t-demolish').classList.toggle('on', mode.kind === 'demolish');
  gridMesh.visible = mode.kind === 'build';
}
let msgTimer;
function message(text) {
  const m = $('msg'); m.textContent = text; m.style.display = 'block';
  clearTimeout(msgTimer); msgTimer = setTimeout(() => m.style.display = 'none', 2200);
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
  if (m.kind === 'build') {
    ghost = MODELS[m.type].make();
    ghost.traverse(o => { if (o.isMesh) { o.material = o.material.clone(); o.material.transparent = true; o.material.opacity = 0.65; o.castShadow = false; } });
    ghost.rotation.y = ghostRot * Math.PI / 2;
    ghost.visible = false; scene.add(ghost);
  }
  hover.visible = false;
  updateHud();
}

buildEl.addEventListener('click', e => {
  const card = e.target.closest('.card'); if (!card) return;
  const id = card.dataset.id, d = DEFS[id];
  if (mode.kind === 'build' && mode.type === id) return setMode({ kind: 'view' });
  if (level() < d.lvl) return message(`${MODELS[id].name} gibt es ab Stufe ${d.lvl}.`);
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

function onHover(e) {
  tip.style.display = 'none';
  if (mode.kind === 'build') {
    const c = cellAt(e);
    if (!c) { hover.visible = false; ghost.visible = false; return; }
    const free = !occupied().has(cellKey(c.i, c.j));
    hover.visible = true; hover.position.set(c.x, Y + 0.06, c.z);
    hover.material.color.set(free ? 0x55ff77 : 0xff4433);
    ghost.visible = true; ghost.position.set(c.x, Y, c.z);
    if (mode.type === 'chest') ghost.scale.setScalar(1.3);
    return;
  }
  const o = buildingAt(e);
  hover.visible = false;
  if (!o) { canvas.style.cursor = 'grab'; return; }
  canvas.style.cursor = 'pointer';
  const d = DEFS[o.b.type], name = MODELS[o.b.type].name;
  if (mode.kind === 'demolish') return showTip(e, `<b>${name}</b><br>Klicken zum Abreißen (50 % zurück)`);
  if (!d.prod) return showTip(e, `<b>${name}</b><br>${d.info}`);
  const left = Math.ceil((d.time * 1000 - (Date.now() - o.b.start)) / 1000);
  const [k, v] = Object.entries(d.prod)[0];
  showTip(e, `<b>${name}</b><br>${left > 0 ? `+${v} ${RES_NAME[k]} in ${left} s` : `Bereit: Klicken für +${v} ${RES_NAME[k]}`}`);
}

function onClick(e) {
  if (mode.kind === 'build') {
    const c = cellAt(e); if (!c) return;
    if (occupied().has(cellKey(c.i, c.j))) return message('Hier steht schon etwas.');
    const d = DEFS[mode.type];
    if (!canAfford(d.cost)) { message('Nicht genug Vorräte!'); return setMode({ kind: 'view' }); }
    for (const [k, v] of Object.entries(d.cost)) state.res[k] -= v;
    const b = { id: state.seq++, type: mode.type, i: c.i, j: c.j, rot: ghostRot, start: Date.now() };
    state.buildings.push(b); spawn(b);
    gainXp(d.xp, new THREE.Vector3(c.x, Y + 3, c.z));
    save();
    if (!canAfford(d.cost)) setMode({ kind: 'view' }); else updateHud();
    return;
  }
  const o = buildingAt(e); if (!o) return;
  const d = DEFS[o.b.type];
  if (mode.kind === 'demolish') {
    for (const [k, v] of Object.entries(d.cost)) state.res[k] += Math.floor(v / 2);
    state.buildings = state.buildings.filter(b => b.id !== o.b.id);
    despawn(o.b.id); save(); updateHud();
    return;
  }
  if (isReady(o.b)) {
    const [k, v] = Object.entries(d.prod)[0];
    state.res[k] += v; o.b.start = Date.now();
    floatText(`+${v} ${RES_NAME[k]}`, o.badge.position);
    gainXp(Math.ceil(d.xp / 5));
    o.born = performance.now() - 200;
    save(); updateHud();
  }
}
function gainXp(n, pos) {
  const before = level(); state.xp += n;
  if (pos) floatText(`+${n} Ruhm`, pos);
  if (level() > before) message(`Stufe ${level()} erreicht! Neue Gebäude verfügbar.`);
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
  drag = { x: e.clientX, y: e.clientY, moved: 0, rotate: e.button === 2 || e.button === 1 };
});
canvas.addEventListener('pointermove', e => {
  if (pointers.has(e.pointerId)) pointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
  if (pinch && pointers.size === 2) {
    const [a, b] = [...pointers.values()];
    cam.dist = THREE.MathUtils.clamp(pinch.dist * pinch.d / Math.max(1, Math.hypot(a.x - b.x, a.y - b.y)), 22, 140);
    return;
  }
  if (!drag) return onHover(e);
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
  if (drag && drag.moved < 6 && e.type === 'pointerup' && !drag.rotate) onClick(e);
  drag = null; canvas.style.cursor = 'grab';
};
canvas.addEventListener('pointerup', endPointer);
canvas.addEventListener('pointercancel', endPointer);
canvas.addEventListener('wheel', e => { e.preventDefault(); cam.dist = THREE.MathUtils.clamp(cam.dist * (1 + Math.sign(e.deltaY) * 0.1), 22, 140); }, { passive: false });
const keys = new Set();
addEventListener('keydown', e => {
  keys.add(e.key.toLowerCase());
  if (e.key === 'Escape') setMode({ kind: 'view' });
  if (e.key.toLowerCase() === 'r' && ghost) { ghostRot = (ghostRot + 1) % 4; ghost.rotation.y = ghostRot * Math.PI / 2; }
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
  for (const id of BUILDABLE) {
    const m = MODELS[id].make(); s.add(m);
    const bb = new THREE.Box3().setFromObject(m), size = bb.getSize(new THREE.Vector3()), ctr = bb.getCenter(new THREE.Vector3());
    const d = Math.max(size.x, size.y, size.z) * 1.9;
    c.position.set(ctr.x + d * 0.7, ctr.y + d * 0.55, ctr.z + d * 0.7); c.lookAt(ctr);
    r.render(s, c); out[id] = r.domElement.toDataURL();
    s.remove(m);
  }
  r.dispose(); r.forceContextLoss?.();
  return out;
}
renderBuildBar();
if (!state.buildings.length) newGame(); else state.buildings.forEach(spawn);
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
  // Schiff kreuzt um die Insel
  const a = t * 0.04, R = 50;
  ship.position.set(Math.cos(a) * R, 0.1, Math.sin(a) * R);
  ship.rotation.y = -a - Math.PI / 2;
  ship.userData.update(t);
  const now = performance.now();
  objects.forEach(o => {
    const age = (now - o.born) / 400;
    if (age < 1) { const s = 0.4 + 0.6 * (1 - (1 - age) ** 3) + Math.sin(age * Math.PI) * 0.12; o.group.scale.setScalar(s * (o.b.type === 'chest' ? 1.3 : 1)); }
    if (o.badge) { o.badge.visible = isReady(o.b); o.badge.position.y = Y + 5 + Math.sin(t * 3 + o.b.id) * 0.25; }
  });
  if ((hudTick += dt) > 1) { hudTick = 0; updateHud(); }
  renderer.render(scene, camera);
  requestAnimationFrame(frame);
}
document.getElementById('load').remove();
frame();
