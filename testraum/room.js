import * as THREE from 'three';
import { createIsland, createWater, createSky, addLights, CATALOG } from '../shared/models.js';
import { DETAIL_CATALOG } from '../shared/models-detail.js';

const canvas = document.getElementById('c');
const renderer = new THREE.WebGLRenderer({ canvas, antialias: true });
renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFShadowMap;
renderer.toneMapping = THREE.ACESFilmicToneMapping;

const scene = new THREE.Scene();
scene.fog = new THREE.Fog(0xcfe6ee, 80, 320);
scene.add(createSky(0x4d8fc4, 0xf2e3c9));
addLights(scene, { shadowSize: 45 });
const water = createWater({ size: 600, seg: 60, color: 0x2a9fb5 });
water.position.y = -1.2;
scene.add(water);

/* ---------- Plattform ---------- */

function plankTexture() {
  const c = document.createElement('canvas'); c.width = 256; c.height = 256;
  const x = c.getContext('2d');
  for (let i = 0; i < 8; i++) {
    const l = 52 + Math.random() * 12;
    x.fillStyle = `hsl(28 42% ${l}%)`; x.fillRect(0, i * 32, 256, 32);
    x.fillStyle = '#0003'; x.fillRect(0, i * 32 + 30, 256, 2);
    const off = Math.random() * 256; x.fillRect(off, i * 32, 2, 32);
  }
  const t = new THREE.CanvasTexture(c); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.repeat.set(22, 22);
  t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8;
  return t;
}
const FLOOR_R = 66;
const floor = new THREE.Mesh(new THREE.CylinderGeometry(FLOOR_R, FLOOR_R, 1, 64), [
  new THREE.MeshStandardMaterial({ color: 0x5e3b20, roughness: 0.9 }),
  new THREE.MeshStandardMaterial({ map: plankTexture(), roughness: 0.85 }),
  new THREE.MeshStandardMaterial({ color: 0x5e3b20 }),
]);
floor.position.y = -0.5; floor.receiveShadow = true;
scene.add(floor);
// Pfähle
for (let a = 0; a < Math.PI * 2; a += Math.PI / 18) {
  const p = new THREE.Mesh(new THREE.CylinderGeometry(0.5, 0.5, 6, 8), new THREE.MeshStandardMaterial({ color: 0x4a2e18, flatShading: true }));
  p.position.set(Math.cos(a) * (FLOOR_R - 0.5), -2, Math.sin(a) * (FLOOR_R - 0.5)); scene.add(p);
}

function label(text) {
  const c = document.createElement('canvas'), x = c.getContext('2d');
  x.font = '600 44px Outfit, sans-serif';
  const w = Math.ceil(x.measureText(text).width) + 48;
  c.width = w; c.height = 76;
  x.font = '600 44px Outfit, sans-serif';
  x.fillStyle = '#101a20d9'; x.beginPath(); x.roundRect(0, 0, w, 76, 20); x.fill();
  x.fillStyle = '#fff'; x.textBaseline = 'middle'; x.fillText(text, 24, 40);
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace;
  const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: t, depthWrite: false }));
  s.scale.set(w / 76 * 0.7, 0.7, 1);
  return s;
}

const stoneMat = new THREE.MeshStandardMaterial({ color: 0xd8d2c4, roughness: 0.8, flatShading: true });
const exhibits = [];

function pedestal(radius, height) {
  const g = new THREE.Group();
  const base = new THREE.Mesh(new THREE.CylinderGeometry(radius, radius * 1.1, height, 24), stoneMat);
  base.position.y = height / 2; base.castShadow = base.receiveShadow = true; g.add(base);
  const rim = new THREE.Mesh(new THREE.TorusGeometry(radius, 0.07, 6, 48), new THREE.MeshStandardMaterial({ color: 0xffb23e, roughness: 0.4, metalness: 0.4 }));
  rim.rotation.x = Math.PI / 2; rim.position.y = height; g.add(rim);
  return g;
}

// Begrenzungsbox ohne Rauch, Möwen u. Ä. (userData.noBounds)
function bounds(obj) {
  obj.updateMatrixWorld(true);
  const bb = new THREE.Box3(), skip = new Set();
  obj.traverse(o => {
    if (o.userData.noBounds || (o.parent && skip.has(o.parent))) { skip.add(o); return; }
    if (o.isMesh) { o.geometry.computeBoundingBox(); bb.union(o.geometry.boundingBox.clone().applyMatrix4(o.matrixWorld)); }
  });
  return bb;
}
function fit(obj, maxSize) {
  const bb = bounds(obj), size = bb.getSize(new THREE.Vector3());
  const s = maxSize / Math.max(size.x, size.y, size.z);
  obj.scale.multiplyScalar(s);
  const bb2 = bounds(obj);
  obj.position.y -= bb2.min.y;
  return bb2.getSize(new THREE.Vector3()).y;
}

function exhibit(name, obj, pos, { radius = 2.4, height = 1, size = 3.6, spin = true, group = 'Basis-Modelle' } = {}) {
  const g = new THREE.Group(); g.position.copy(pos);
  g.add(pedestal(radius, height));
  const holder = new THREE.Group(); holder.position.y = height + 0.06;
  holder.add(obj);
  const h = fit(obj, size);
  g.add(holder);
  const l = label(name); l.position.y = height + h + 1.2; g.add(l);
  scene.add(g);
  exhibits.push({ name, cat: group, group: g, holder, spin, obj, look: new THREE.Vector3(pos.x, height + h / 2, pos.z), dist: Math.max(size * (group === 'Basis-Modelle' ? 1.6 : 1.05), 6) });
}

/* ---------- Mittelstück: Insel als Diorama ---------- */

const isle = createIsland({ withWater: false });
const dio = new THREE.Group();
dio.add(isle);
const sea = new THREE.Mesh(new THREE.BoxGeometry(96, 14.2, 96), new THREE.MeshStandardMaterial({ color: 0x1aa7c4, transparent: true, opacity: 0.55, roughness: 0.2 }));
sea.position.y = -7; dio.add(sea);
const earth = new THREE.Mesh(new THREE.BoxGeometry(96.4, 2, 96.4), new THREE.MeshStandardMaterial({ color: 0x5b4330, flatShading: true }));
earth.position.y = -15.1; dio.add(earth);
dio.scale.setScalar(0.17);
{
  const g = new THREE.Group();
  g.add(pedestal(11.5, 1.3));
  dio.position.y = 1.3 + 16.1 * 0.17; g.add(dio);
  const l = label('Pirateninsel'); l.position.y = 6.5; g.add(l);
  scene.add(g);
  exhibits.unshift({ name: 'Pirateninsel', cat: 'Basis-Modelle', group: g, holder: dio, spin: false, obj: isle, look: new THREE.Vector3(0, 2.5, 0), dist: 22 });
}

/* ---------- Ring aus Modellen ---------- */

CATALOG.forEach((m, k) => {
  const a = (k / CATALOG.length) * Math.PI * 2 - Math.PI / 2;
  const R = m.id === 'ship' ? 31 : 27;
  const pos = new THREE.Vector3(Math.cos(a) * R, 0, Math.sin(a) * R);
  const big = m.id === 'ship' || m.id === 'dock';
  exhibit(m.name, m.make(), pos, big ? { radius: 3.6, size: 6.2 } : {});
});

/* ---------- Äußerer Ring: Detail-Modelle (animiert) ---------- */

DETAIL_CATALOG.forEach((m, k) => {
  const a = (k / DETAIL_CATALOG.length) * Math.PI * 2 - Math.PI / 2 + 0.35;
  const pos = new THREE.Vector3(Math.cos(a) * 51, 0, Math.sin(a) * 51);
  exhibit(m.name, m.make(), pos, { radius: m.size * 0.55, height: 1.2, size: m.size, spin: m.id !== 'skull', group: 'Detail-Modelle (animiert)' });
});

/* ---------- Seitenliste ---------- */

const list = document.getElementById('list');
let lastCat = '';
list.innerHTML = exhibits.map((e, i) => {
  const head = e.cat !== lastCat ? `<h3>${e.cat}</h3>` : ''; lastCat = e.cat;
  return head + `<button data-i="${i}">${e.name}</button>`;
}).join('');
list.addEventListener('click', ev => {
  const b = ev.target.closest('button'); if (!b) return;
  flyTo(exhibits[+b.dataset.i]);
});

/* ---------- Bewegung ---------- */

const camera = new THREE.PerspectiveCamera(65, 1, 0.1, 1500);
camera.rotation.order = 'YXZ';
const player = { pos: new THREE.Vector3(0, 9, 64), yaw: 0, pitch: -0.18 };
const keys = new Set();
let fly = null;

function flyTo(e) {
  const dir = new THREE.Vector3(e.look.x, 0, e.look.z);
  if (dir.lengthSq() < 0.01) dir.set(0, 0, 1); dir.normalize();
  if (e.cat !== 'Basis-Modelle') dir.negate();
  const to = e.look.clone().add(dir.multiplyScalar(e.dist)); to.y = e.look.y + e.dist * 0.35;
  const d = e.look.clone().sub(to);
  fly = { from: player.pos.clone(), to, yaw0: player.yaw, pitch0: player.pitch,
    yaw1: Math.atan2(-d.x, -d.z), pitch1: Math.atan2(d.y, Math.hypot(d.x, d.z)), t: 0 };
  // kürzester Drehweg
  while (fly.yaw1 - fly.yaw0 > Math.PI) fly.yaw1 -= Math.PI * 2;
  while (fly.yaw1 - fly.yaw0 < -Math.PI) fly.yaw1 += Math.PI * 2;
}

const start = document.getElementById('start'), cross = document.getElementById('cross');
const coarse = matchMedia('(pointer:coarse)').matches;
let locked = false;
async function lock() {
  try { await canvas.requestPointerLock(); } catch { start.style.display = 'none'; }
}
start.addEventListener('click', () => { if (coarse) start.style.display = 'none'; else lock(); });
if (coarse) start.querySelector('div').innerHTML = 'Links: Joystick zum Laufen<br>Rechts wischen: umsehen<br>▲ ▼ hoch und runter';
document.addEventListener('pointerlockchange', () => {
  locked = document.pointerLockElement === canvas;
  start.style.display = locked ? 'none' : (coarse ? 'none' : '');
  cross.style.display = locked ? 'block' : 'none';
});
document.addEventListener('mousemove', e => {
  if (!locked) return;
  player.yaw -= e.movementX * 0.0022;
  player.pitch = THREE.MathUtils.clamp(player.pitch - e.movementY * 0.0022, -1.5, 1.5);
  fly = null;
});
// Ziehen zum Umsehen (Touch oder ohne Pointer-Lock)
let look = null;
canvas.addEventListener('pointerdown', e => {
  if (locked) return;
  if (!coarse && start.style.display !== 'none') return;
  look = { id: e.pointerId, x: e.clientX, y: e.clientY }; canvas.setPointerCapture(e.pointerId);
});
canvas.addEventListener('pointermove', e => {
  if (!look || look.id !== e.pointerId) return;
  player.yaw += (e.clientX - look.x) * 0.005; player.pitch = THREE.MathUtils.clamp(player.pitch + (e.clientY - look.y) * 0.005, -1.5, 1.5);
  look.x = e.clientX; look.y = e.clientY; fly = null;
});
canvas.addEventListener('pointerup', () => look = null);
canvas.addEventListener('click', () => { if (!coarse && !locked && start.style.display === 'none') lock(); });

addEventListener('keydown', e => { keys.add(e.code); if (['Space', 'ArrowUp', 'ArrowDown'].includes(e.code)) e.preventDefault(); });
addEventListener('keyup', e => keys.delete(e.code));
addEventListener('blur', () => keys.clear());

// Touch-Joystick
const joy = document.getElementById('joy'), knob = joy.querySelector('i');
const stick = { x: 0, y: 0, id: null };
joy.addEventListener('pointerdown', e => { stick.id = e.pointerId; joy.setPointerCapture(e.pointerId); moveStick(e); });
joy.addEventListener('pointermove', e => { if (e.pointerId === stick.id) moveStick(e); });
const endStick = () => { stick.id = null; stick.x = stick.y = 0; knob.style.transform = ''; };
joy.addEventListener('pointerup', endStick); joy.addEventListener('pointercancel', endStick);
function moveStick(e) {
  const r = joy.getBoundingClientRect();
  let x = (e.clientX - r.left - r.width / 2) / (r.width / 2), y = (e.clientY - r.top - r.height / 2) / (r.height / 2);
  const l = Math.hypot(x, y); if (l > 1) { x /= l; y /= l; }
  stick.x = x; stick.y = y; knob.style.transform = `translate(${x * 35}px, ${y * 35}px)`;
}
const vert = { up: false, down: false };
for (const [id, k] of [['up', 'up'], ['down', 'down']]) {
  const b = document.getElementById(id);
  b.addEventListener('pointerdown', () => vert[k] = true);
  for (const ev of ['pointerup', 'pointerleave', 'pointercancel']) b.addEventListener(ev, () => vert[k] = false);
}

/* ---------- Schleife ---------- */

function resize() { renderer.setSize(innerWidth, innerHeight, false); camera.aspect = innerWidth / innerHeight; camera.updateProjectionMatrix(); }
addEventListener('resize', resize); resize();

const vel = new THREE.Vector3(), labelEl = document.getElementById('label');
const t0 = performance.now(); let last = t0;
let lastNear = -1;
function frame() {
  const nowT = performance.now(), dt = Math.min((nowT - last) / 1000, 0.1), t = (nowT - t0) / 1000; last = nowT;
  const f = (keys.has('KeyW') || keys.has('ArrowUp') ? 1 : 0) - (keys.has('KeyS') || keys.has('ArrowDown') ? 1 : 0) - stick.y;
  const s = (keys.has('KeyD') || keys.has('ArrowRight') ? 1 : 0) - (keys.has('KeyA') || keys.has('ArrowLeft') ? 1 : 0) + stick.x;
  const u = (keys.has('Space') || vert.up ? 1 : 0) - (keys.has('KeyC') || keys.has('ControlLeft') || vert.down ? 1 : 0);
  const speed = keys.has('ShiftLeft') || keys.has('ShiftRight') ? 26 : 10;
  if (f || s || u) fly = null;
  const fwd = new THREE.Vector3(-Math.sin(player.yaw) * Math.cos(player.pitch), Math.sin(player.pitch), -Math.cos(player.yaw) * Math.cos(player.pitch));
  const right = new THREE.Vector3(Math.cos(player.yaw), 0, -Math.sin(player.yaw));
  const want = fwd.multiplyScalar(f).add(right.multiplyScalar(s)).add(new THREE.Vector3(0, u, 0));
  if (want.lengthSq() > 1) want.normalize();
  vel.lerp(want.multiplyScalar(speed), 1 - Math.exp(-dt * 10));
  if (fly) {
    fly.t = Math.min(1, fly.t + dt / 1.4);
    const k = fly.t * fly.t * (3 - 2 * fly.t);
    player.pos.lerpVectors(fly.from, fly.to, k);
    player.yaw = fly.yaw0 + (fly.yaw1 - fly.yaw0) * k;
    player.pitch = fly.pitch0 + (fly.pitch1 - fly.pitch0) * k;
    if (fly.t >= 1) fly = null;
    vel.set(0, 0, 0);
  } else player.pos.addScaledVector(vel, dt);
  player.pos.y = THREE.MathUtils.clamp(player.pos.y, 0.6, 120);
  const len = Math.hypot(player.pos.x, player.pos.z);
  if (len > 250) { player.pos.x *= 250 / len; player.pos.z *= 250 / len; }
  camera.position.copy(player.pos);
  camera.rotation.set(player.pitch, player.yaw, 0);

  water.userData.update(t);
  isle.userData.update(t);
  // nächstes Modell
  let near = -1, best = 1e9;
  exhibits.forEach((e, i) => {
    if (e.spin) e.holder.rotation.y = t * (e.cat === 'Basis-Modelle' ? 0.3 : 0.12);
    e.obj.userData.update?.(t);
    const d = e.look.distanceTo(player.pos) - e.dist * 0.5;
    if (d < best) { best = d; near = i; }
  });
  if (best > 10) near = -1;
  if (near !== lastNear) {
    lastNear = near;
    labelEl.textContent = near >= 0 ? exhibits[near].name : '';
    list.querySelectorAll('button').forEach(b => b.classList.toggle('near', +b.dataset.i === near));
  }
  renderer.render(scene, camera);
  requestAnimationFrame(frame);
}
frame();
