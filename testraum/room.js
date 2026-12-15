// Testraum 1.4: Modell-Viewer. Die Liste (pruefung.js) ist die Navigation; die Ansicht zeigt genau ein Teil
// groß auf einem Sockel im Studio. „Drehen“ schaltet freies 360°-Drehen (OrbitControls) ein, „Auto“ dreht langsam,
// „⌂“ stellt die Startansicht wieder her. Teile werden erst beim ersten Anzeigen gebaut und dann zwischengespeichert.
import * as THREE from 'three';
import { OrbitControls } from '../vendor/three/addons/controls/OrbitControls.js';
import { createIsland, ISLAND } from '../shared/models.js';
import { THEMES as BASE_THEMES } from '../shared/catalog.js';
import { PIXEL_FX } from '../shared/fx.js';
import { PIRATEN_THEME } from './katalog-piraten.js';
import { initPruefung } from './pruefung.js';

const R = 2;                          // jedes Teil wird auf diesen Umkugel-Radius gebracht (Licht/Schatten passen immer)
const PED_H = 0.2;                    // Sockelhöhe
const NOTES_KEY = 'testraum-notes-v1';
const UI_KEY = 'testraum-viewer-v1';
const START_DIR = new THREE.Vector3(0.62, 0.42, 1).normalize();
const THEMES = [PIRATEN_THEME, ...BASE_THEMES];
const exhibits = THEMES.flatMap(t => t.items);

const $ = id => document.getElementById(id);
const stage = $('stage'), canvas = $('c');

/* ---------- Studio ---------- */

const renderer = new THREE.WebGLRenderer({ canvas, antialias: true });
renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFShadowMap;
renderer.toneMapping = THREE.ACESFilmicToneMapping;

const BG = 0x26323b;
const scene = new THREE.Scene();
scene.background = new THREE.Color(BG);
scene.fog = new THREE.Fog(BG, 14, 34);
scene.add(new THREE.HemisphereLight(0xe8f4ff, 0x5a4c3e, 1.35));
const key = new THREE.DirectionalLight(0xfff1d6, 2.6);
key.position.set(4.5, 8, 5.5);
key.castShadow = true;
key.shadow.mapSize.set(2048, 2048);
Object.assign(key.shadow.camera, { left: -4.5, right: 4.5, top: 4.5, bottom: -4.5, near: 1, far: 30 });
key.shadow.bias = -0.0004; key.shadow.normalBias = 0.02;
scene.add(key);
const fill = new THREE.DirectionalLight(0xbfd8ff, 0.7); fill.position.set(-6, 3, -4); scene.add(fill);
const rimL = new THREE.DirectionalLight(0xffffff, 0.5); rimL.position.set(0, 4, -8); scene.add(rimL);

const floor = new THREE.Mesh(new THREE.CircleGeometry(40, 64).rotateX(-Math.PI / 2), new THREE.MeshStandardMaterial({ color: 0x33414b, roughness: 0.95 }));
floor.receiveShadow = true; scene.add(floor);
const pedMat = new THREE.MeshStandardMaterial({ color: 0xd8d2c4, roughness: 0.8 });
const ped = new THREE.Mesh(new THREE.CylinderGeometry(1, 1.04, PED_H, 64), pedMat);
ped.position.y = PED_H / 2; ped.receiveShadow = true; ped.castShadow = true; scene.add(ped);
const rim = new THREE.Mesh(new THREE.TorusGeometry(1, 0.018, 8, 96).rotateX(Math.PI / 2), new THREE.MeshStandardMaterial({ color: 0xffb23e, roughness: 0.4, metalness: 0.3 }));
rim.position.y = PED_H; scene.add(rim);

const camera = new THREE.PerspectiveCamera(40, 1, 0.05, 200);
const controls = new OrbitControls(camera, canvas);
controls.enableDamping = true;
controls.dampingFactor = 0.08;
controls.enablePan = false;
controls.minPolarAngle = 0.05;
controls.maxPolarAngle = Math.PI - 0.05;
controls.rotateSpeed = 0.9;
controls.autoRotateSpeed = 2.2;
controls.enabled = false;
canvas.style.touchAction = 'none';    // OrbitControls setzt es nur beim Verbinden; die Seite soll nie mitscrollen

/* ---------- Teile bauen (bei Bedarf) ---------- */

function bounds(obj) {
  obj.updateMatrixWorld(true);
  const bb = new THREE.Box3(), skip = new Set();
  obj.traverse(o => {
    if (o.userData.noBounds || (o.parent && skip.has(o.parent))) { skip.add(o); return; }
    if (o.isMesh) { o.geometry.computeBoundingBox(); bb.union(o.geometry.boundingBox.clone().applyMatrix4(o.matrixWorld)); }
  });
  return bb;
}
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
function stats(obj) {
  let tris = 0, meshes = 0;
  obj.traverse(o => { if (o.isMesh && o.visible !== false && o.material?.visible !== false) { meshes++; const g = o.geometry; tris += (g.index ? g.index.count : g.attributes.position.count) / 3; } });
  return { tris: Math.round(tris), meshes };
}

const cache = new Map();
function build(it) {
  if (cache.has(it.id)) return cache.get(it.id);
  let obj;
  try { obj = makeObject(it); if (!obj?.isObject3D) throw new Error('kein 3D-Objekt'); }
  catch (err) {
    console.warn('Testraum: Modell konnte nicht gebaut werden:', it.id, err);
    obj = new THREE.Mesh(new THREE.BoxGeometry(0.6, 0.6, 0.6), new THREE.MeshStandardMaterial({ color: 0xd23a3a }));
  }
  const raw = bounds(obj), real = raw.getSize(new THREE.Vector3());
  const sphere = raw.getBoundingSphere(new THREE.Sphere());
  const k = R / Math.max(sphere.radius, 1e-3);
  obj.scale.multiplyScalar(k);
  const bb = bounds(obj), size = bb.getSize(new THREE.Vector3()), ctr = bb.getCenter(new THREE.Vector3());
  const holder = new THREE.Group();
  obj.position.add(new THREE.Vector3(-ctr.x, PED_H - bb.min.y, -ctr.z));
  holder.add(obj);
  let animated = false; obj.traverse(o => { if (o.userData.update) animated = true; });
  const c = { it, obj, holder, size, real, center: new THREE.Vector3(0, PED_H + size.y / 2, 0),
    radius: Math.max(0.2, new THREE.Vector3(size.x, size.y, size.z).length() / 2), stats: stats(obj), animated };
  cache.set(it.id, c);
  return c;
}

/* ---------- Kamera: passend zur Teilgröße, Bildmitte im freien Bereich zwischen Kopfzeile und Knöpfen ---------- */

let current = null;
const free = { top: 0, bottom: 0 };
function measureFree() {
  const H = stage.clientHeight;
  const head = $('v-head'), tools = $('v-tools');
  free.top = head.hidden ? 0 : Math.min(H * 0.35, head.querySelector('#v-title').getBoundingClientRect().bottom - stage.getBoundingClientRect().top + 4);
  free.bottom = tools.hidden ? 0 : Math.min(H * 0.3, tools.getBoundingClientRect().height - 8);
}
function resize() {
  const W = stage.clientWidth, H = stage.clientHeight;
  if (!W || !H) return;
  renderer.setSize(W, H, false);
  camera.aspect = W / H;
  measureFree();
  const shift = (free.top - free.bottom) / 2;
  if (shift) camera.setViewOffset(W, H, 0, -shift, W, H); else camera.clearViewOffset();
  camera.updateProjectionMatrix();
}
function fitDistance(c) {
  const W = stage.clientWidth || 1, H = stage.clientHeight || 1;
  const fh = Math.max(80, H - free.top - free.bottom);
  const tv = Math.tan(THREE.MathUtils.degToRad(camera.fov) / 2);
  const half = Math.min(Math.atan(tv * fh / H), Math.atan(tv * W / H));
  return c.radius * 0.96 / Math.sin(half);
}
function startView(c, animate = false) {
  resize();
  const d = fitDistance(c);
  controls.minDistance = c.radius * 1.05;
  controls.maxDistance = Math.max(d * 2.6, c.radius * 4);
  const to = c.center.clone().addScaledVector(START_DIR, d);
  if (animate) { tween = { from: camera.position.clone(), fromT: controls.target.clone(), to, toT: c.center.clone(), t: 0 }; return; }
  tween = null;
  controls.target.copy(c.center);
  camera.position.copy(to);
  camera.near = Math.max(0.02, d / 100); camera.far = 200; camera.updateProjectionMatrix();
  controls.update();
}
let tween = null;

function show(it) {
  $('v-notes').hidden = true;
  if (current) scene.remove(current.holder);
  current = null;
  const load = $('v-load'); load.hidden = false;
  const want = it;
  // erst die Kopfzeile zeichnen lassen, dann bauen (große Modelle brauchen einen Moment)
  requestAnimationFrame(() => setTimeout(() => {
    if (want !== pending) return;
    const c = build(it);
    current = c; scene.add(c.holder);
    const pr = Math.max(c.size.x, c.size.z) / 2;
    ped.scale.set(pr * 1.1 + 0.15, 1, pr * 1.1 + 0.15);
    rim.scale.set(pr * 1.1 + 0.16, 1, pr * 1.1 + 0.16);
    startView(c);
    load.hidden = true;
    renderNoteButton();
  }, 0));
  pending = it;
}
let pending = null;

/* ---------- Drehen / Auto / Zurücksetzen ---------- */

let ui = { rot: false, auto: false };
try { ui = { ...ui, ...JSON.parse(localStorage.getItem(UI_KEY)) }; } catch {}
const saveUi = () => { try { localStorage.setItem(UI_KEY, JSON.stringify(ui)); } catch {} };
function applyUi() {
  controls.enabled = ui.rot;
  controls.autoRotate = ui.auto;
  stage.classList.toggle('drehen', ui.rot);
  $('v-rot').setAttribute('aria-pressed', ui.rot);
  $('v-rot').textContent = ui.rot ? '⟳ Drehen an' : '⟳ Drehen';
  $('v-auto').setAttribute('aria-pressed', ui.auto);
}
$('v-rot').onclick = () => { ui.rot = !ui.rot; saveUi(); applyUi(); hint(false); };
$('v-auto').onclick = () => { ui.auto = !ui.auto; saveUi(); applyUi(); };
$('v-reset').onclick = () => current && startView(current, true);
applyUi();

// Hinweis, wenn jemand bei ausgeschaltetem Drehen auf der Ansicht wischt (die Ansicht bleibt dabei ruhig)
let drag = null;
function hint(on) { $('v-hint').classList.toggle('show', on); clearTimeout(hint.t); if (on) hint.t = setTimeout(() => hint(false), 1600); }
canvas.addEventListener('pointerdown', e => { if (!ui.rot) drag = { x: e.clientX, y: e.clientY, shown: false }; });
canvas.addEventListener('pointermove', e => { if (drag && !drag.shown && Math.hypot(e.clientX - drag.x, e.clientY - drag.y) > 24) { drag.shown = true; hint(true); } });
addEventListener('pointerup', () => drag = null);
addEventListener('pointercancel', () => drag = null);
// Kein Browser-Zoom/Scrollen bei Gesten in der Ansicht
stage.addEventListener('wheel', e => e.preventDefault(), { passive: false });
stage.addEventListener('touchmove', e => { if (!e.target.closest('textarea, .sheet')) e.preventDefault(); }, { passive: false });
for (const ev of ['gesturestart', 'gesturechange']) stage.addEventListener(ev, e => e.preventDefault());
canvas.addEventListener('dblclick', () => current && startView(current, true));

/* ---------- Notizen für Claude ---------- */

let notes = [];
try { notes = JSON.parse(localStorage.getItem(NOTES_KEY)) || []; } catch {}
const saveNotes = () => { try { localStorage.setItem(NOTES_KEY, JSON.stringify(notes)); } catch {} };
const m2 = v => (v * 2).toFixed(1).replace('.', ',');
const notesText = arr => 'Testraum-Anweisungen für Claude:\n' + arr.map(n => `- [${n.code}] ${n.name}: ${n.text}`).join('\n');
async function copy(text, btn) {
  const old = btn.innerHTML;
  try { await navigator.clipboard.writeText(text); btn.textContent = 'Kopiert ✓'; }
  catch { $('copy-fallback').hidden = false; $('copy-text').value = text; $('copy-text').select(); btn.textContent = 'Text markiert'; }
  setTimeout(() => btn.innerHTML = old, 1800);
}
function renderNoteButton() {
  $('n-count').textContent = notes.length;
  $('v-note').classList.toggle('has', !!(current && notes.some(n => n.code === current.it.code)));
}
$('v-note').onclick = () => {
  const box = $('v-notes');
  if (!box.hidden || !current) { box.hidden = true; return; }
  $('v-edit').hidden = true;
  const c = current, it = c.it;
  let info = `${it.code} · ${it.name} · ${m2(c.real.x)} × ${m2(c.real.y)} × ${m2(c.real.z)} m`;
  if (it.fx && PIXEL_FX[it.fx]) { const m = PIXEL_FX[it.fx].mod.meta; info += ` · Pixel-Effekt ${m.size[0]}×${m.size[1]} px`; }
  else info += ` · ${c.stats.tris.toLocaleString('de-DE')} Dreiecke`;
  if (c.animated) info += ' · animiert';
  $('i-info').textContent = info;
  $('i-note').value = notes.find(n => n.code === it.code)?.text || '';
  $('i-saved').textContent = '';
  box.hidden = false;
};
$('i-close').onclick = () => { $('v-notes').hidden = true; };
$('i-save').onclick = () => {
  if (!current) return;
  const it = current.it, text = $('i-note').value.trim();
  notes = notes.filter(n => n.code !== it.code);
  if (text) notes.push({ code: it.code, name: it.name, text, at: Date.now() });
  notes.sort((a, b) => a.code.localeCompare(b.code, 'de', { numeric: true }));
  saveNotes(); renderNoteButton();
  $('i-saved').textContent = text ? 'Gespeichert' : 'Notiz entfernt';
};
$('i-copy').onclick = e => {
  if (!current) return;
  copy(notesText([{ code: current.it.code, name: current.it.name, text: $('i-note').value.trim() || '(bitte Anweisung eintragen)' }]), e.currentTarget);
};
$('n-copy').onclick = e => copy(notes.length ? notesText(notes) : 'Keine Notizen.', e.currentTarget);
$('v-no').addEventListener('click', () => { $('v-notes').hidden = true; });

/* ---------- Schleife ---------- */

new ResizeObserver(() => { resize(); }).observe(stage);
new ResizeObserver(() => { resize(); }).observe($('v-head'));
const t0 = performance.now(); let last = t0;
function frame() {
  const now = performance.now(), dt = Math.min((now - last) / 1000, 0.1), t = (now - t0) / 1000; last = now;
  if (tween) {
    tween.t = Math.min(1, tween.t + dt / 0.6);
    const k = tween.t * tween.t * (3 - 2 * tween.t);
    camera.position.lerpVectors(tween.from, tween.to, k);
    controls.target.lerpVectors(tween.fromT, tween.toT, k);
    if (tween.t >= 1) tween = null;
  }
  controls.update(dt);
  current?.obj.userData.update?.(t);
  renderer.render(scene, camera);
  requestAnimationFrame(frame);
}
window.testraum = { camera, controls };   // zum Nachsehen in der Konsole
resize();
initPruefung({ exhibits, show, copy });
renderNoteButton();
frame();
