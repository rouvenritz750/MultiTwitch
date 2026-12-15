import * as THREE from 'three';
import { createIsland, createWater, createSky, addLights, ISLAND } from '../shared/models.js';
import { THEMES as BASE_THEMES } from '../shared/catalog.js';
import { PIRATEN_THEME } from './katalog-piraten.js';
import { initPruefung } from './pruefung.js';
import { createPirate } from '../shared/kit.js';
import { createFxLayer, PIXEL_FX } from '../shared/fx.js';
import { createPhysics, THROWABLES } from './physics.js';

const SCALE = 1.8;
const WATER_Y = -1.2;
const PLAY_Z = 10;          // Mitte des Physik-Spielplatzes vor der ersten Reihe           // Darstellungsmaßstab im Testraum (alle Objekte gleich, damit Größen vergleichbar sind)
const NOTES_KEY = 'testraum-notes-v1';
const ROW_MAX = 12;          // höchstens so viele Exponate je Reihe, längere Themen laufen in der nächsten Reihe weiter
// Piraten 2.x zuerst: liegt direkt vor dem Startpunkt
const THEMES = [PIRATEN_THEME, ...BASE_THEMES];

const canvas = document.getElementById('c');
const renderer = new THREE.WebGLRenderer({ canvas, antialias: true });
renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFShadowMap;
renderer.toneMapping = THREE.ACESFilmicToneMapping;

const scene = new THREE.Scene();
scene.fog = new THREE.Fog(0xcfe6ee, 120, 420);
scene.add(createSky(0x4d8fc4, 0xf2e3c9));
const sun = addLights(scene, { shadowSize: 90 });
const water = createWater({ size: 900, seg: 70, color: 0x2a9fb5 });
water.position.y = WATER_Y;
scene.add(water);

/* ---------- Hilfen ---------- */

function bounds(obj) {
  obj.updateMatrixWorld(true);
  const bb = new THREE.Box3(), skip = new Set();
  obj.traverse(o => {
    if (o.userData.noBounds || (o.parent && skip.has(o.parent))) { skip.add(o); return; }
    if (o.isMesh) { o.geometry.computeBoundingBox(); bb.union(o.geometry.boundingBox.clone().applyMatrix4(o.matrixWorld)); }
  });
  return bb;
}
function stats(obj) {
  let tris = 0, meshes = 0;
  obj.traverse(o => { if (o.isMesh) { meshes++; const g = o.geometry; tris += (g.index ? g.index.count : g.attributes.position.count) / 3; } });
  return { tris: Math.round(tris), meshes };
}
function label(text, big = false) {
  const c = document.createElement('canvas'), x = c.getContext('2d'), fs = big ? 64 : 40;
  x.font = `700 ${fs}px Outfit, sans-serif`;
  const w = Math.ceil(x.measureText(text).width) + 48, h = fs + 36;
  c.width = w; c.height = h;
  x.font = `700 ${fs}px Outfit, sans-serif`;
  x.fillStyle = big ? '#5b3a1fee' : '#101a20d9'; x.beginPath(); x.roundRect(0, 0, w, h, 18); x.fill();
  x.fillStyle = big ? '#ffd08a' : '#fff'; x.textBaseline = 'middle'; x.fillText(text, 24, h / 2 + 2);
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace;
  const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: t, depthWrite: false }));
  const k = big ? 1.6 : 0.75; s.scale.set(w / h * k, k, 1);
  s.userData.isLabel = true;
  return s;
}
function plankTexture(rep) {
  const c = document.createElement('canvas'); c.width = 256; c.height = 256;
  const x = c.getContext('2d');
  for (let i = 0; i < 8; i++) {
    x.fillStyle = `hsl(28 42% ${52 + Math.random() * 12}%)`; x.fillRect(0, i * 32, 256, 32);
    x.fillStyle = '#0003'; x.fillRect(0, i * 32 + 30, 256, 2); x.fillRect(Math.random() * 256, i * 32, 2, 32);
  }
  const t = new THREE.CanvasTexture(c); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.repeat.set(rep[0], rep[1]);
  t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8;
  return t;
}

/* ---------- Exponate in Reihen ---------- */

const exhibits = [];
const rows = [];
const stoneMat = new THREE.MeshStandardMaterial({ color: 0xd8d2c4, roughness: 0.8, flatShading: true });
const GAP = 4;

function makeObject(it) {
  if (it.id === 'island') {
    const isle = createIsland({ withWater: false });
    const dio = new THREE.Group(); dio.add(isle);
    const sea = new THREE.Mesh(new THREE.BoxGeometry(ISLAND.size, 14.2, ISLAND.size), new THREE.MeshStandardMaterial({ color: 0x1aa7c4, transparent: true, opacity: 0.55, roughness: 0.2 }));
    sea.position.y = -7; dio.add(sea);
    const earth = new THREE.Mesh(new THREE.BoxGeometry(ISLAND.size + 0.4, 2, ISLAND.size + 0.4), new THREE.MeshStandardMaterial({ color: 0x5b4330, flatShading: true }));
    earth.position.y = -15.1; dio.add(earth);
    dio.userData.update = t => isle.userData.update?.(t);
    dio.userData.name = 'Pirateninsel';
    return dio;
  }
  return it.make();
}

let zCursor = 0;
const chunks = [];
for (const theme of THEMES) for (let i = 0; i < theme.items.length; i += ROW_MAX) chunks.push({ theme, items: theme.items.slice(i, i + ROW_MAX), first: i === 0 });
for (const { theme, items, first } of chunks) {
  const built = items.map(it => {
    const obj = makeObject(it);
    const raw = bounds(obj), rawSize = raw.getSize(new THREE.Vector3());
    const k = it.fit ? it.fit / Math.max(rawSize.x, rawSize.z) : SCALE * (it.zoom || 1);
    obj.scale.multiplyScalar(k);
    const bb = bounds(obj), size = bb.getSize(new THREE.Vector3()), ctr = bb.getCenter(new THREE.Vector3());
    obj.position.set(-ctr.x, -bb.min.y, -ctr.z);
    return { it, obj, size, real: it.fit ? rawSize.clone().multiplyScalar(k / SCALE) : rawSize.clone() };
  });
  const depth = Math.max(...built.map(b => b.size.z)) + 2;
  const width = built.reduce((s, b) => s + Math.max(b.size.x + 2, 4.5) + GAP, -GAP);
  const zRow = zCursor - depth / 2;
  let x = -width / 2;
  // Reihenschild
  const sign = new THREE.Group(); sign.position.set(-width / 2 - 6, 0, zRow);
  const post = new THREE.Mesh(new THREE.CylinderGeometry(0.15, 0.18, 4, 6), new THREE.MeshStandardMaterial({ color: 0x4a2e18, flatShading: true }));
  post.position.y = 2; sign.add(post);
  const sl = label(first ? theme.name : theme.name + ' (Forts.)', true); sl.position.y = 4.6; sign.add(sl);
  scene.add(sign);
  rows.push({ theme, z: zRow, depth, width, x0: -width / 2 });
  for (const b of built) {
    const pw = Math.max(b.size.x + 2, 4.5), pd = b.size.z + 2;
    const g = new THREE.Group(); g.position.set(x + pw / 2, 0, zRow);
    const ped = new THREE.Mesh(new THREE.BoxGeometry(pw, 0.4, pd), stoneMat); ped.position.y = 0.2; ped.receiveShadow = true; ped.castShadow = true; g.add(ped);
    const rim = new THREE.Mesh(new THREE.BoxGeometry(pw + 0.12, 0.08, pd + 0.12), new THREE.MeshStandardMaterial({ color: 0xffb23e, roughness: 0.4, metalness: 0.3 }));
    rim.position.y = 0.4; g.add(rim);
    const holder = new THREE.Group(); holder.position.y = 0.44; holder.add(b.obj); g.add(holder);
    // Maßstabsfigur (nicht bei Figuren und Inseln)
    if (theme.key !== 'R' && theme.key !== 'I') { const p = createPirate(7); p.scale.setScalar(SCALE); p.position.set(pw / 2 - 0.6, 0.44, pd / 2 - 0.6); p.rotation.y = -Math.PI / 2; g.add(p); }
    const l = label(`${b.it.code}  ${b.it.name}`); l.position.y = 0.44 + b.size.y + 1.0; g.add(l);
    scene.add(g);
    const st = stats(b.obj);
    let animated = false; b.obj.traverse(o => { if (o.userData.update) animated = true; });
    exhibits.push({ ...b.it, group: g, holder, obj: b.obj, rim, ped, size: b.size, real: b.real, stats: st, animated, spin: false,
      look: new THREE.Vector3(g.position.x, 0.44 + b.size.y * 0.5, zRow), dist: Math.max(b.size.x, b.size.y, b.size.z) * 1.25 + 4 });
    x += pw + GAP;
  }
  zCursor -= depth + 9;
}

// Plattform passend zu allen Reihen
const minX = Math.min(...rows.map(r => r.x0)) - 10, maxX = -minX, minZ = zCursor + 4, maxZ = PLAY_Z + 12;
const deckW = maxX - minX, deckD = maxZ - minZ, midZ = (minZ + maxZ) / 2;
const side = new THREE.MeshStandardMaterial({ color: 0x5e3b20 });
const floor = new THREE.Mesh(new THREE.BoxGeometry(deckW, 1, deckD), [side, side, new THREE.MeshStandardMaterial({ map: plankTexture([deckW / 6, deckD / 6]), roughness: 0.85 }), side, side, side]);
floor.position.set(0, -0.5, midZ); floor.receiveShadow = true; scene.add(floor);
for (let xx = minX; xx <= maxX + 0.1; xx += 10) for (const zz of [minZ, maxZ]) {
  const p = new THREE.Mesh(new THREE.CylinderGeometry(0.5, 0.5, 6, 8), new THREE.MeshStandardMaterial({ color: 0x4a2e18, flatShading: true }));
  p.position.set(xx, -2, zz); scene.add(p);
}
for (let i = 0; i < rows.length - 1; i++) {
  const zz = rows[i].z - rows[i].depth / 2 - 4.5;
  const strip = new THREE.Mesh(new THREE.BoxGeometry(deckW - 8, 0.02, 0.25), new THREE.MeshStandardMaterial({ color: 0x3d2614 }));
  strip.position.set(0, 0.01, zz); scene.add(strip);
}
{
  const c = sun.shadow.camera, half = Math.max(deckW, deckD) / 2 + 5;
  c.left = -half; c.right = half; c.top = half; c.bottom = -half; c.far = 400; c.updateProjectionMatrix();
  sun.shadow.mapSize.set(4096, 4096);
  sun.target.position.set(0, 0, midZ); scene.add(sun.target);
  sun.position.set(60, 120, midZ + 60);
}

/* ---------- Seitenliste ---------- */

const list = document.getElementById('list');
list.innerHTML = THEMES.map(t => `<h3>${t.key} · ${t.name}</h3>` + t.items.map(it => {
  const i = exhibits.findIndex(e => e.code === it.code);
  return `<button data-i="${i}"><b>${it.code}</b> ${it.name}</button>`;
}).join('')).join('');
list.addEventListener('click', ev => {
  const b = ev.target.closest('button'); if (!b) return;
  const e = exhibits[+b.dataset.i]; flyTo(e); select(e);
});

/* ---------- Auswahl & Notizen ---------- */

const info = document.getElementById('info');
const $ = id => document.getElementById(id);
let selected = null;
const selBox = new THREE.Box3Helper(new THREE.Box3(), 0xffd23e); selBox.visible = false; scene.add(selBox);
let notes = [];
try { notes = JSON.parse(localStorage.getItem(NOTES_KEY)) || []; } catch {}
const saveNotes = () => { try { localStorage.setItem(NOTES_KEY, JSON.stringify(notes)); } catch {} };
const esc = s => String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const m2 = v => (v * 2).toFixed(1).replace('.', ',');

function select(e) {
  if (selected) selected.rim.material.color.set(0xffb23e);
  selected = e;
  if (!e) { info.hidden = true; selBox.visible = false; return; }
  dispatchEvent(new CustomEvent('testraum:select', { detail: e }));
  e.rim.material.color.set(0x3ee0c1);
  selBox.box.copy(bounds(e.obj)).expandByScalar(0.15); selBox.visible = true;
  info.hidden = false;
  $('i-code').textContent = e.code;
  $('i-name').textContent = e.name;
  $('i-theme').textContent = e.theme;
  $('i-size').textContent = `${m2(e.real.x)} × ${m2(e.real.y)} × ${m2(e.real.z)} m`;
  if (e.fx) { const m = PIXEL_FX[e.fx].mod.meta; $('i-tris').textContent = `Pixel-Effekt ${m.size[0]}×${m.size[1]} px · ${m.loop ? 'Schleife' : m.duration + ' s'} · pixelfx`; }
  else $('i-tris').textContent = e.stats.tris.toLocaleString('de-DE') + ' Dreiecke · ' + e.stats.meshes + ' Teile';
  $('i-anim').textContent = e.animated ? 'ja' : 'nein';
  $('i-spin').textContent = e.spin ? 'Drehen stoppen' : 'Drehen';
  const existing = notes.find(n => n.code === e.code);
  $('i-note').value = existing ? existing.text : '';
  $('i-saved').textContent = '';
}
function renderNotes() {
  $('n-count').textContent = notes.length;
  $('n-list').innerHTML = notes.length ? notes.map((n, i) => `<li><b>${esc(n.code)}</b> ${esc(n.name)}: ${esc(n.text)} <button data-del="${i}" aria-label="Notiz löschen">✕</button></li>`).join('')
    : '<li class="empty">Noch keine Notizen. Wähle ein Objekt und schreib dazu, was geändert werden soll.</li>';
}
function notesText(arr) {
  return 'Testraum-Anweisungen für Claude:\n' + arr.map(n => `- [${n.code}] ${n.name}: ${n.text}`).join('\n');
}
async function copy(text, btn) {
  const old = btn.textContent;
  try { await navigator.clipboard.writeText(text); btn.textContent = 'Kopiert ✓'; }
  catch { $('copy-fallback').hidden = false; $('copy-text').value = text; $('copy-text').select(); btn.textContent = 'Text unten markiert'; }
  setTimeout(() => btn.textContent = old, 1800);
}
$('i-close').onclick = () => select(null);
$('i-fly').onclick = () => selected && flyTo(selected);
$('i-spin').onclick = () => { if (!selected) return; selected.spin = !selected.spin; if (!selected.spin) selected.holder.rotation.y = 0; $('i-spin').textContent = selected.spin ? 'Drehen stoppen' : 'Drehen'; };
$('i-save').onclick = () => {
  if (!selected) return;
  const text = $('i-note').value.trim();
  notes = notes.filter(n => n.code !== selected.code);
  if (text) notes.push({ code: selected.code, name: selected.name, text, at: Date.now() });
  notes.sort((a, b) => a.code.localeCompare(b.code, 'de', { numeric: true }));
  saveNotes(); renderNotes();
  $('i-saved').textContent = text ? 'Gespeichert' : 'Notiz entfernt';
};
$('i-copy').onclick = e => {
  if (!selected) return;
  const text = $('i-note').value.trim() || '(bitte Anweisung eintragen)';
  copy(notesText([{ code: selected.code, name: selected.name, text }]), e.currentTarget);
};
$('n-copy').onclick = e => copy(notes.length ? notesText(notes) : 'Keine Notizen.', e.currentTarget);
$('n-list').onclick = e => { const b = e.target.closest('[data-del]'); if (!b) return; notes.splice(+b.dataset.del, 1); saveNotes(); renderNotes(); };
$('n-toggle').onclick = () => $('notes').classList.toggle('open');
renderNotes();

/* ---------- Physik-Spielplatz (Rapier) und Pixel-Effekte (pixelfx) ---------- */

const fxLayer = createFxLayer(scene);
{
  const sign = new THREE.Group(); sign.position.set(-14, 0, PLAY_Z - 4);
  const post = new THREE.Mesh(new THREE.CylinderGeometry(0.15, 0.18, 4, 6), new THREE.MeshStandardMaterial({ color: 0x4a2e18, flatShading: true }));
  post.position.y = 2; sign.add(post);
  const sl = label('P · Physik-Spielplatz (Rapier)', true); sl.position.y = 4.6; sign.add(sl);
  scene.add(sign);
  const sand = new THREE.Mesh(new THREE.BoxGeometry(30, 0.04, 14), new THREE.MeshStandardMaterial({ color: 0xe6cf98, roughness: 1 }));
  sand.position.set(0, 0.02, PLAY_Z); sand.receiveShadow = true; scene.add(sand);
}
let phys = null, kind = 'crate';
const physEl = $('phys');
function setKind(k) {
  kind = k;
  physEl.querySelectorAll('[data-kind]').forEach(b => b.setAttribute('aria-pressed', b.dataset.kind === k));
}
function throwNow() {
  if (!phys) return;
  const dir = new THREE.Vector3(0, 0, -1).applyEuler(camera.rotation);
  phys.throwFrom(kind, camera.position, dir);
}
physEl.addEventListener('click', e => {
  const b = e.target.closest('button'); if (!b) return;
  if (b.dataset.kind) setKind(b.dataset.kind);
  if (b.id === 'p-throw') throwNow();
  if (b.id === 'p-reset') phys?.reset();
  b.blur();
});
setKind('crate');
(async () => {
  try {
    scene.updateMatrixWorld(true);
    const statics = [];
    for (const e of exhibits) {
      statics.push(new THREE.Box3().setFromObject(e.ped));
      if (e.fx || ['grass', 'fern'].includes(e.id)) continue;
      const bb = bounds(e.obj), sz = bb.getSize(new THREE.Vector3());
      bb.expandByVector(new THREE.Vector3(-sz.x * 0.12, 0, -sz.z * 0.12));
      statics.push(bb);
    }
    phys = await createPhysics({
      scene, scale: SCALE, statics, waterY: WATER_Y,
      deck: { w: deckW, d: deckD, cz: midZ },
      playground: { x: 0, z: PLAY_Z },
      onSplash: p => fxLayer.play(PIXEL_FX.splash ? 'splash' : 'poof', p, { scale: 1.4 }),
      onImpact: (p, k) => fxLayer.play('poof', p.setY(Math.max(0, p.y - 0.3)), { scale: k === 'ball' ? 0.6 : 0.9 }),
    });
    $('p-status').textContent = 'F werfen · 1/2/3 wählen · R aufräumen';
    physEl.classList.add('ready');
  } catch (err) {
    console.error(err);
    $('p-status').textContent = 'Physik konnte nicht geladen werden.';
  }
})();

/* ---------- Bewegung ---------- */

const camera = new THREE.PerspectiveCamera(65, 1, 0.1, 1500);
camera.rotation.order = 'YXZ';
const player = { pos: new THREE.Vector3(-6, 6, PLAY_Z + 14), yaw: -0.25, pitch: -0.22 };
const keys = new Set();
let fly = null;

function flyTo(e) {
  const to = e.look.clone().add(new THREE.Vector3(e.dist * 0.35, e.dist * 0.45, e.dist * 0.95));
  const d = e.look.clone().sub(to);
  fly = { from: player.pos.clone(), to, yaw0: player.yaw, pitch0: player.pitch,
    yaw1: Math.atan2(-d.x, -d.z), pitch1: Math.atan2(d.y, Math.hypot(d.x, d.z)), t: 0 };
  while (fly.yaw1 - fly.yaw0 > Math.PI) fly.yaw1 -= Math.PI * 2;
  while (fly.yaw1 - fly.yaw0 < -Math.PI) fly.yaw1 += Math.PI * 2;
}

// Sofort zum Exponat springen und es mittig im freien Bildbereich zeigen (Prüfliste)
const inset = { left: 0, bottom: 0 };
function teleportTo(e) {
  const W = innerWidth, H = innerHeight;
  const visW = Math.max(120, W - inset.left), visH = Math.max(120, H - inset.bottom);
  const d = e.dist / Math.min(1, visW / visH) * (H / visH) * 0.85;
  const to = e.look.clone().add(new THREE.Vector3(d * 0.3, d * 0.42, d * 0.92));
  const v = e.look.clone().sub(to);
  fly = null; vel.set(0, 0, 0);
  player.pos.copy(to); player.pos.y = Math.max(player.pos.y, 0.8);
  player.yaw = Math.atan2(-v.x, -v.z); player.pitch = Math.atan2(v.y, Math.hypot(v.x, v.z));
  if (locked) document.exitPointerLock();
  start.style.display = 'none';
}
function setInset(left, bottom) { inset.left = left; inset.bottom = bottom; resize(); }

const start = document.getElementById('start'), cross = document.getElementById('cross');
const coarse = matchMedia('(pointer:coarse)').matches;
let locked = false;
async function lock() { try { await canvas.requestPointerLock(); } catch { start.style.display = 'none'; } }
start.addEventListener('click', () => { if (coarse) start.style.display = 'none'; else lock(); });
if (coarse) start.querySelector('div').innerHTML = 'Links: Joystick zum Laufen<br>Rechts wischen: umsehen<br>Antippen: Objekt auswählen';
document.addEventListener('pointerlockchange', () => {
  locked = document.pointerLockElement === canvas;
  if (locked) start.style.display = 'none';
  cross.style.display = locked ? 'block' : 'none';
  lastNear = undefined;
});
document.addEventListener('mousemove', e => {
  if (!locked) return;
  player.yaw -= e.movementX * 0.0022;
  player.pitch = THREE.MathUtils.clamp(player.pitch - e.movementY * 0.0022, -1.5, 1.5);
  fly = null;
});

const ray = new THREE.Raycaster();
function pick(ndc) {
  ray.setFromCamera(ndc, camera);
  const hit = ray.intersectObjects(exhibits.map(e => e.group), true).find(h => h.object.type !== 'Sprite' && !h.object.userData.isLabel);
  if (!hit) return null;
  return exhibits.find(e => { let o = hit.object; while (o) { if (o === e.group) return true; o = o.parent; } return false; });
}
// Ziehen zum Umsehen, kurzes Klicken/Tippen = Auswahl
let look = null;
canvas.addEventListener('pointerdown', e => {
  if (locked) return;
  look = { id: e.pointerId, x: e.clientX, y: e.clientY, moved: 0 }; canvas.setPointerCapture(e.pointerId);
});
canvas.addEventListener('pointermove', e => {
  if (!look || look.id !== e.pointerId) return;
  const dx = e.clientX - look.x, dy = e.clientY - look.y; look.moved += Math.abs(dx) + Math.abs(dy);
  player.yaw += dx * 0.005; player.pitch = THREE.MathUtils.clamp(player.pitch + dy * 0.005, -1.5, 1.5);
  look.x = e.clientX; look.y = e.clientY; if (look.moved > 4) fly = null;
});
canvas.addEventListener('pointerup', e => {
  if (locked) {
    const hitE = pick(new THREE.Vector2(0, 0));
    if (hitE) { select(hitE); document.exitPointerLock(); }
    return;
  }
  if (look && look.moved < 6) {
    const hitE = pick(new THREE.Vector2(e.clientX / innerWidth * 2 - 1, -(e.clientY / innerHeight) * 2 + 1));
    if (hitE) select(hitE);
    else if (!coarse) lock();
  }
  look = null;
});

const typing = () => ['INPUT', 'TEXTAREA'].includes(document.activeElement?.tagName);
addEventListener('keydown', e => {
  if (typing()) return;
  keys.add(e.code);
  if (['Space', 'ArrowUp', 'ArrowDown'].includes(e.code)) e.preventDefault();
  if (e.code === 'KeyF') throwNow();
  if (e.code === 'KeyR' && phys) phys.reset();
  if (e.code === 'Digit1') setKind('crate');
  if (e.code === 'Digit2') setKind('barrel');
  if (e.code === 'Digit3') setKind('ball');
});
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
for (const id of ['up', 'down']) {
  const b = document.getElementById(id);
  b.addEventListener('pointerdown', () => vert[id] = true);
  for (const ev of ['pointerup', 'pointerleave', 'pointercancel']) b.addEventListener(ev, () => vert[id] = false);
}

/* ---------- Schleife ---------- */

function resize() {
  renderer.setSize(innerWidth, innerHeight, false); camera.aspect = innerWidth / innerHeight;
  // freier Bildbereich neben/über der Prüfliste: Bildmitte dorthin verschieben
  if (inset.left || inset.bottom) camera.setViewOffset(innerWidth, innerHeight, -inset.left / 2, inset.bottom / 2, innerWidth, innerHeight);
  else camera.clearViewOffset();
  camera.updateProjectionMatrix();
}
addEventListener('resize', resize); resize();

const vel = new THREE.Vector3(), labelEl = document.getElementById('label');
const t0 = performance.now(); let last = t0;
let lastNear;
function frame() {
  const nowT = performance.now(), dt = Math.min((nowT - last) / 1000, 0.1), t = (nowT - t0) / 1000; last = nowT;
  const f = (keys.has('KeyW') || keys.has('ArrowUp') ? 1 : 0) - (keys.has('KeyS') || keys.has('ArrowDown') ? 1 : 0) - stick.y;
  const s = (keys.has('KeyD') || keys.has('ArrowRight') ? 1 : 0) - (keys.has('KeyA') || keys.has('ArrowLeft') ? 1 : 0) + stick.x;
  const u = (keys.has('Space') || vert.up ? 1 : 0) - (keys.has('KeyC') || keys.has('ControlLeft') || vert.down ? 1 : 0);
  const speed = keys.has('ShiftLeft') || keys.has('ShiftRight') ? 28 : 10;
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
  player.pos.y = THREE.MathUtils.clamp(player.pos.y, 0.8, 150);
  camera.position.copy(player.pos);
  camera.rotation.set(player.pitch, player.yaw, 0);

  water.userData.update(t);
  phys?.update(dt);
  fxLayer.update(t);
  let near = null, best = 1e9;
  for (const e of exhibits) {
    if (e.spin) e.holder.rotation.y = t * 0.3;
    e.obj.userData.update?.(t);
    const d = e.look.distanceTo(player.pos) - e.dist * 0.5;
    if (d < best) { best = d; near = e; }
  }
  if (selected) selBox.box.copy(bounds(selected.obj)).expandByScalar(0.15);
  if (best > 8) near = null;
  if (near !== lastNear) {
    lastNear = near;
    labelEl.textContent = near ? `${near.code} ${near.name}` + (locked ? ' · Klicken zum Auswählen' : '') : '';
    list.querySelectorAll('button').forEach(b => b.classList.toggle('near', !!near && exhibits[+b.dataset.i] === near));
  }
  renderer.render(scene, camera);
  requestAnimationFrame(frame);
}
initPruefung({ exhibits, teleport: e => { teleportTo(e); select(e); }, select, copy, setInset, hideStart: () => { start.style.display = 'none'; } });
frame();
