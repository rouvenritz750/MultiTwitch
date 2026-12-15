// 3D-Druck: Projektliste, Dateiübersicht und 3D-Viewer (STL, OBJ, 3MF).
// Projekte stehen in projekte.js. Lokale Dateien (Öffnen/Ablegen) bleiben im Browser (IndexedDB).
// Koordinaten: alle Modelle in Millimetern, Z nach oben wie im Slicer. Die Gruppe `print`
// dreht diesen Druckraum in die Y-oben-Welt von three.js.

import * as THREE from 'three';
import { OrbitControls } from '../vendor/three/addons/controls/OrbitControls.js';
import { STLLoader } from '../vendor/three/addons/loaders/STLLoader.js';
import { OBJLoader } from '../vendor/three/addons/loaders/OBJLoader.js';
import { ThreeMFLoader } from '../vendor/three/addons/loaders/3MFLoader.js';
import { PROJEKTE, DRUCKBETT, DRUCKER, AKTIV } from './projekte.js';

const $ = (id) => document.getElementById(id);
// Passt etwas in den Bauraum des Druckers? (Höhe immer, Fläche x/y)
function bedCheck(s, msg) {
  const over = [];
  if (s.x > DRUCKBETT.x || s.y > DRUCKBETT.y) over.push(msg || `größer als das Bett (${DRUCKBETT.x} × ${DRUCKBETT.y} mm)`);
  if (s.z > DRUCKBETT.z) over.push(`höher als ${DRUCKBETT.z} mm`);
  return over.length ? `<br><span style="color:var(--warn)">⚠ ${over.join(', ')} – ${esc(DRUCKER[AKTIV].name)}</span>` : '';
}
try { if (window.self !== window.top) document.body.classList.add('embedded'); } catch { document.body.classList.add('embedded'); }

// ---------- Hilfen ----------
const MODEL_EXT = ['stl', 'obj', '3mf'];
const TEXT_EXT = ['txt', 'md', 'csv', 'json', 'ini', 'cfg'];
const PALETTE = ['#9d7cff', '#3ee0c1', '#ffb23e', '#ff6b9a', '#5bc0ff', '#c8f169', '#ff8f5a'];
const ext = (name) => (String(name).split('.').pop() || '').toLowerCase();
const baseName = (p) => String(p).split('/').pop();
const stem = (p) => baseName(p).replace(/\.[^.]+$/, '');
const num = (n, d = 1) => n.toLocaleString('de-DE', { minimumFractionDigits: d, maximumFractionDigits: d });
const bytes = (b) => (b == null ? '–' : b < 1024 ? `${b} B` : b < 1048576 ? `${num(b / 1024)} KB` : `${num(b / 1048576)} MB`);
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const dims = (box) => { const s = box.getSize(new THREE.Vector3()); return `${num(s.x)} × ${num(s.y)} × ${num(s.z)} mm`; };

// ---------- Herunterladen ----------
// In claude.ai-Artifacts sind <a download> und per Script gestartete Downloads gesperrt; dort speichert
// die Fähigkeit "downloads" (claude.use('downloads').save({ filename, data })). Ohne sie (lokal, normaler
// Browser) bleibt der normale <a download>-Weg. Nicht jede Endung ist erlaubt (.3mf, .obj nicht).
const DL_OK = ['stl', 'txt', 'png', 'json', 'md', 'pdf', 'zip', 'csv', 'jpg', 'jpeg', 'svg'];
let downloads; // undefined = wird noch gefragt, null = nicht verfügbar, sonst Objekt mit save()
const downloadsP = window.claude?.use
  ? Promise.resolve().then(() => window.claude.use('downloads')).catch(() => null).then((d) => (downloads = d || null))
  : Promise.resolve((downloads = null));

function notify(msg, warn = false) {
  let el = document.getElementById('notify');
  if (!el) {
    el = document.createElement('div');
    el.id = 'notify'; el.className = 'notify'; el.setAttribute('role', 'status');
    document.body.appendChild(el);
  }
  el.textContent = msg;
  el.classList.toggle('warn', warn);
  el.hidden = false;
  clearTimeout(notify.t);
  notify.t = setTimeout(() => { el.hidden = true; }, 4000);
}

// Bytes einer Projektdatei als Blob (auch wenn nur die .b64.txt-Kopie existiert)
async function fileBlob(f) {
  if (f.blob) return f.blob;
  if (f.dlUrl) return (await fetch(f.dlUrl)).blob();
  const r = await fetch(f.url);
  if (r.ok) return r.blob();
  await fetchBytes(f); // dekodiert die Base64-Kopie und setzt f.dlUrl
  return (await fetch(f.dlUrl)).blob();
}

// Click-Handler für alle Download-Knöpfe. Ohne "downloads" läuft der Klick normal weiter.
function saveVia(e, filename, getBlob) {
  if (downloads === null) return;
  e.preventDefault();
  (async () => {
    const dl = downloads === undefined ? await downloadsP : downloads;
    if (!dl) return notify('Herunterladen ist hier nicht verfügbar – Seite im Browser öffnen.', true);
    if (!DL_OK.includes(ext(filename))) return notify(`.${ext(filename)}-Dateien lassen sich hier nicht speichern – Seite im Browser öffnen.`, true);
    try {
      const data = await getBlob();
      await dl.save({ filename, data });
      notify(`Gespeichert: ${filename}`);
    } catch (err) {
      const code = err?.code || err?.name || err?.message || '';
      if (code === 'declined') return;
      if (code === 'rate_limited') notify('Bitte kurz warten und dann noch einmal tippen.', true);
      else if (code === 'rejected_extension') notify(`.${ext(filename)}-Dateien lassen sich hier nicht speichern – Seite im Browser öffnen.`, true);
      else if (code === 'host_unavailable') notify('Auf diesem Gerät nicht möglich – im Browser öffnen.', true);
      else { console.warn('Herunterladen fehlgeschlagen', err); notify('Herunterladen hat nicht geklappt.', true); }
    }
  })();
}

// ---------- Projekte vorbereiten ----------
function prepFiles(files) {
  let mi = 0;
  return files.map((f, idx) => {
    const kind = MODEL_EXT.includes(ext(f.file)) ? 'model' : 'doc';
    const e = { ...f, idx, kind, url: f.url || f.file, count: Math.max(1, f.count ?? 1), name: f.name || stem(f.file) };
    if (kind === 'model') e.fallbackColor = PALETTE[mi++ % PALETTE.length];
    return e;
  });
}
const projects = PROJEKTE.map((p) => ({ ...p, files: prepFiles(p.files || []) }));
const local = {
  id: 'lokal', title: 'Lokale Dateien', local: true,
  description: 'Dateien von diesem Gerät. Sie werden nicht hochgeladen und bleiben nur in diesem Browser gespeichert.',
  files: [],
};
const allProjects = () => (local.files.length ? [...projects, local] : projects);

// ---------- Modelle laden ----------
const modelCache = new Map(); // url -> Promise<Model>

function loadModel(f) {
  if (!modelCache.has(f.url)) {
    modelCache.set(f.url, (async () => {
      const buf = f.blob ? await f.blob.arrayBuffer() : await fetchBytes(f);
      return parseModel(buf, ext(f.file));
    })());
  }
  return modelCache.get(f.url);
}

// Holt eine Modelldatei. Fehlt sie (Hosts, die keine .stl/.3mf ausliefern), wird die
// Base64-Kopie <datei>.b64.txt genommen; der Download-Link zeigt dann auf die entpackten Bytes.
async function fetchBytes(f) {
  const r = await fetch(f.url);
  if (r.ok) return r.arrayBuffer();
  const t = await fetch(f.url + '.b64.txt');
  if (!t.ok) throw new Error(`HTTP ${r.status}`);
  const bin = atob((await t.text()).replace(/\s+/g, ''));
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
  f.dlUrl = URL.createObjectURL(new Blob([out], { type: 'application/octet-stream' }));
  return out.buffer;
}

function parseModel(buf, type) {
  const list = [];
  if (type === 'stl') {
    const g = new STLLoader().parse(buf);
    list.push({ geometry: g, color: null, vc: !!g.hasColors });
  } else {
    const root = type === 'obj' ? new OBJLoader().parse(new TextDecoder().decode(buf)) : new ThreeMFLoader().parse(buf);
    if (!root) throw new Error('Datei nicht lesbar');
    root.updateMatrixWorld(true);
    root.traverse((o) => {
      if (!o.isMesh) return;
      let g = o.geometry.clone();
      g.applyMatrix4(o.matrixWorld);
      const m = Array.isArray(o.material) ? o.material[0] : o.material;
      const named = m && m.name && m.name !== '__DEFAULT';
      const color = m?.color && (named || m.color.getHex() !== 0xffffff) ? `#${m.color.getHexString()}` : null;
      list.push({ geometry: g, color, vc: !!g.attributes.color });
    });
  }
  let tris = 0, volume = 0;
  const box = new THREE.Box3();
  for (const p of list) {
    if (p.geometry.index) p.geometry = p.geometry.toNonIndexed();
    const g = p.geometry;
    for (const k of Object.keys(g.attributes)) if (!['position', 'normal', 'color'].includes(k)) g.deleteAttribute(k);
    if (!g.attributes.normal || hasBadNormals(g.attributes.normal.array)) g.computeVertexNormals();
    g.computeBoundingBox();
    box.union(g.boundingBox);
    tris += g.attributes.position.count / 3;
    volume += signedVolume(g);
  }
  if (!tris || box.isEmpty()) throw new Error('Keine Dreiecke gefunden');
  return { list, tris, box, volume: Math.abs(volume), bytes: buf.byteLength };
}

function hasBadNormals(n) {
  // ASCII-STL schreibt oft "normal 0 0 0" -> Flächennormalen selbst berechnen
  for (let i = 0; i < n.length; i += 3) if (n[i] * n[i] + n[i + 1] * n[i + 1] + n[i + 2] * n[i + 2] < 0.25) return true;
  return false;
}

function signedVolume(g) {
  const p = g.attributes.position.array;
  let v = 0;
  for (let i = 0; i < p.length; i += 9) {
    const ax = p[i], ay = p[i + 1], az = p[i + 2], bx = p[i + 3], by = p[i + 4], bz = p[i + 5], cx = p[i + 6], cy = p[i + 7], cz = p[i + 8];
    v += ax * (by * cz - bz * cy) - ay * (bx * cz - bz * cx) + az * (bx * cy - by * cx);
  }
  return v / 6;
}

// ---------- three.js ----------
const canvas = $('c');
const stage = $('stage');
const renderer = new THREE.WebGLRenderer({ canvas, antialias: true });
renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
renderer.localClippingEnabled = true;
const scene = new THREE.Scene();
scene.background = new THREE.Color('#090c16');
const camera = new THREE.PerspectiveCamera(38, 1, 0.5, 8000);
camera.position.set(250, 220, 330);
const controls = new OrbitControls(camera, canvas);
controls.enableDamping = true;
controls.dampingFactor = 0.14;
controls.addEventListener('change', () => { dirty = true; });

scene.add(new THREE.HemisphereLight(0xe2dcff, 0x191430, 1.5));
const keyLight = new THREE.DirectionalLight(0xffffff, 2.3);
keyLight.position.set(260, 420, 320);
scene.add(keyLight);
const rimLight = new THREE.DirectionalLight(0x9d7cff, 1.1);
rimLight.position.set(-320, 160, -260);
scene.add(rimLight);

const print = new THREE.Group(); // Druckraum: Z oben, mm
print.rotation.x = -Math.PI / 2;
scene.add(print);
print.add(makeBed());
const content = new THREE.Group();
print.add(content);

const clipPlane = new THREE.Plane(new THREE.Vector3(0, -1, 0), 1e6);

function makeBed() {
  const g = new THREE.Group();
  const W = DRUCKBETT.x, D = DRUCKBETT.y;
  const plate = new THREE.Mesh(new THREE.PlaneGeometry(W, D),
    new THREE.MeshStandardMaterial({ color: 0x0f1328, roughness: 0.95, polygonOffset: true, polygonOffsetFactor: 2, polygonOffsetUnits: 2 }));
  plate.position.z = -0.05;
  g.add(plate);
  const minor = [], major = [];
  for (let x = -W / 2; x <= W / 2 + 1e-6; x += 10) (Math.round(x) % 50 === 0 ? major : minor).push(x, -D / 2, 0, x, D / 2, 0);
  for (let y = -D / 2; y <= D / 2 + 1e-6; y += 10) (Math.round(y) % 50 === 0 ? major : minor).push(-W / 2, y, 0, W / 2, y, 0);
  const lines = (arr, color, opacity) => {
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute(arr, 3));
    return new THREE.LineSegments(geo, new THREE.LineBasicMaterial({ color, transparent: true, opacity }));
  };
  g.add(lines(minor, 0x2a3257, 0.7));
  g.add(lines(major, 0x5b4a9e, 0.8));
  g.add(lines([-W / 2, -D / 2, 0, W / 2, -D / 2, 0, W / 2, -D / 2, 0, W / 2, D / 2, 0, W / 2, D / 2, 0, -W / 2, D / 2, 0, -W / 2, D / 2, 0, -W / 2, -D / 2, 0], 0x9d7cff, 0.9));
  // Achsen an der vorderen linken Ecke: X rot, Y grün, Z blau (wie im Slicer)
  const o = [-W / 2, -D / 2, 0.1];
  const axis = (dx, dy, dz, color) => lines([...o, o[0] + dx, o[1] + dy, o[2] + dz], color, 1);
  g.add(axis(25, 0, 0, 0xff5a6e), axis(0, 25, 0, 0x5ee08a), axis(0, 0, 25, 0x5aa8ff));
  for (const c of g.children) c.raycast = () => {};
  return g;
}

// ---------- Zustand ----------
let current = projects[0] || local;
let mode = 'assembly';         // 'assembly' | 'plate' | 'single'
let selected = null;           // Datei-Eintrag im Einzelteil-Modus
let instances = [];            // { obj, f, model, base, center0, placed }
let frontMeshes = [];
let helpers = [];
let dirty = true;
let wire = false;
let buildToken = 0;
let hovered = null;

// ---------- Szene aufbauen ----------
function clearContent() {
  for (const inst of instances) inst.obj.traverse((o) => { if (o.material) o.material.dispose(); });
  for (const h of helpers) { h.geometry?.dispose(); h.material?.dispose(); h.removeFromParent(); }
  content.clear();
  content.position.set(0, 0, 0);
  instances = []; frontMeshes = []; helpers = []; hovered = null;
  $('labels').innerHTML = '';
}

function makeInstance(f, model) {
  const obj = new THREE.Group();
  obj.name = f.name;
  for (const p of model.list) {
    const hex = f.color || p.color || f.fallbackColor || PALETTE[0];
    const col = new THREE.Color(hex);
    const front = new THREE.MeshStandardMaterial({
      color: p.vc ? 0xffffff : col, vertexColors: p.vc, roughness: 0.55, metalness: 0.06,
      clippingPlanes: [clipPlane], wireframe: wire,
    });
    const back = new THREE.MeshBasicMaterial({ color: col.clone().multiplyScalar(0.38), side: THREE.BackSide, clippingPlanes: [clipPlane] });
    const m = new THREE.Mesh(p.geometry, front);
    m.userData.inst = obj;
    const b = new THREE.Mesh(p.geometry, back);
    b.raycast = () => {};
    b.visible = !wire;
    b.userData.back = true;
    obj.add(m, b);
    frontMeshes.push(m);
  }
  obj.userData.file = f;
  content.add(obj);
  return obj;
}

function placeFlat(obj, model, x, y) {
  // Teil liegt wie in der Datei (= Druckausrichtung) mit der Unterseite auf dem Bett
  obj.position.set(x - model.box.min.x, y - model.box.min.y, -model.box.min.z);
}

function packOnBed(items, startX, startY, rowWidth) {
  // einfaches Regal-Packen: Zeilen von links nach rechts, 6 mm Abstand
  const gap = 6;
  let x = startX, y = startY, rowH = 0;
  for (const it of items) {
    const s = it.model.box.getSize(new THREE.Vector3());
    if (x > startX && x + s.x > startX + rowWidth) { x = startX; y += rowH + gap; rowH = 0; }
    placeFlat(it.obj, it.model, x, y);
    x += s.x + gap;
    rowH = Math.max(rowH, s.y);
  }
}

function instBox(inst) {
  inst.obj.updateMatrix();
  return inst.model.box.clone().applyMatrix4(inst.obj.matrix);
}

async function rebuild({ fit = true } = {}) {
  const my = ++buildToken;
  const proj = current;
  const files = proj.files.filter((f) => f.kind === 'model');
  updateModeButtons();
  if (!files.length) {
    clearContent();
    $('empty').hidden = false;
    $('empty').textContent = proj.local ? 'Noch keine lokalen Dateien.' : 'Dieses Projekt hat noch keine 3D-Dateien.';
    $('hud').innerHTML = '';
    dirty = true;
    return;
  }
  $('empty').hidden = true;
  $('busy').hidden = false;
  const loaded = await Promise.all(files.map((f) => loadModel(f).then((model) => ({ f, model })).catch((err) => ({ f, err }))));
  if (my !== buildToken) return;
  $('busy').hidden = true;
  clearContent();
  const ok = loaded.filter((x) => x.model);
  for (const x of loaded) if (x.err) console.warn(`3D-Druck: ${x.f.file} konnte nicht geladen werden:`, x.err.message);
  if (!ok.length) {
    $('empty').hidden = false;
    $('empty').textContent = 'Die 3D-Dateien konnten nicht geladen werden.';
    $('hud').innerHTML = '';
    return;
  }

  if (mode === 'single') {
    const x = ok.find((x) => x.f === selected) || ok[0];
    selected = x.f;
    const obj = makeInstance(x.f, x.model);
    const s = x.model.box.getSize(new THREE.Vector3());
    placeFlat(obj, x.model, -s.x / 2, -s.y / 2);
    instances.push({ obj, f: x.f, model: x.model });
    const bh = new THREE.Box3Helper(instBox(instances[0]), 0x9d7cff);
    bh.material.transparent = true; bh.material.opacity = 0.55;
    bh.raycast = () => {};
    content.add(bh); helpers.push(bh);
    makeDimLabels();
  } else if (mode === 'plate') {
    const items = [];
    for (const x of ok) for (let i = 0; i < x.f.count; i++) items.push({ obj: makeInstance(x.f, x.model), f: x.f, model: x.model });
    packOnBed(items, 0, 0, DRUCKBETT.x - 16);
    instances = items;
    centerContentXY();
  } else {
    const placed = [], loose = [];
    for (const x of ok) {
      const a = x.f.assembly;
      const list = Array.isArray(a) ? a : a ? [a] : [];
      if (!list.length) { loose.push(x); continue; }
      for (const pl of list) {
        const obj = makeInstance(x.f, x.model);
        const [px = 0, py = 0, pz = 0] = pl.pos || [];
        const [rx = 0, ry = 0, rz = 0] = pl.rot || [];
        obj.position.set(px, py, pz);
        obj.rotation.set(THREE.MathUtils.degToRad(rx), THREE.MathUtils.degToRad(ry), THREE.MathUtils.degToRad(rz), 'XYZ');
        placed.push({ obj, f: x.f, model: x.model, placed: true });
      }
    }
    const asm = new THREE.Box3();
    for (const inst of placed) { inst.base = inst.obj.position.clone(); const b = instBox(inst); inst.center0 = b.getCenter(new THREE.Vector3()); asm.union(b); }
    const asmCenter = asm.isEmpty() ? new THREE.Vector3() : asm.getCenter(new THREE.Vector3());
    // Explosion vor allem in der Höhe (Z), seitlich nur ein wenig
    for (const inst of placed) inst.dir = inst.center0.clone().sub(asmCenter).multiply(new THREE.Vector3(0.45, 0.45, 1));
    const looseItems = loose.map((x) => ({ obj: makeInstance(x.f, x.model), f: x.f, model: x.model }));
    if (looseItems.length) {
      const startX = asm.isEmpty() ? 0 : asm.max.x + 20;
      const startY = asm.isEmpty() ? 0 : asm.min.y;
      packOnBed(looseItems, startX, startY, asm.isEmpty() ? DRUCKBETT.x - 16 : Math.max(80, DRUCKBETT.x / 2));
    }
    instances = [...placed, ...looseItems];
    applyExplode();
    if (!placed.length) centerContentXY();
  }
  applyClip();
  updateHud();
  if (fit) fitCamera();
  dirty = true;
}

function centerContentXY() {
  const b = new THREE.Box3();
  for (const inst of instances) b.union(instBox(inst));
  const c = b.getCenter(new THREE.Vector3());
  for (const inst of instances) { inst.obj.position.x -= c.x; inst.obj.position.y -= c.y; if (inst.base) { inst.base.x -= c.x; inst.base.y -= c.y; } }
}

function applyExplode(_e, k = (+$('explode').value / 100) * 1.3) {
  if (mode !== 'assembly') return;
  for (const inst of instances) if (inst.placed) inst.obj.position.copy(inst.base).addScaledVector(inst.dir, k);
  // Zusammenbau steht auf dem Bett: tiefster Punkt auf Z = 0
  let minZ = Infinity;
  for (const inst of instances) if (inst.placed) minZ = Math.min(minZ, instBox(inst).min.z);
  content.position.z = Number.isFinite(minZ) ? -minZ : 0;
  applyClip();
  updateHud();
  dirty = true;
}

function worldBox() {
  const b = new THREE.Box3();
  for (const inst of instances) b.expandByObject(inst.obj);
  return b;
}

function applyClip() {
  const v = +$('clip').value;
  if (v >= 100 || !instances.length) { clipPlane.constant = 1e6; }
  else {
    scene.updateMatrixWorld(true);
    const b = worldBox();
    clipPlane.constant = b.min.y + (b.max.y - b.min.y) * (v / 100) + 0.01;
  }
  dirty = true;
}

function fitCamera() {
  scene.updateMatrixWorld(true);
  const b = instances.length ? worldBox() : new THREE.Box3(new THREE.Vector3(-60, 0, -60), new THREE.Vector3(60, 60, 60));
  if (mode === 'assembly' && instances.some((i) => i.placed)) {
    // Platz für einen Teil der Explosion einplanen, damit beim Ziehen wenig aus dem Bild läuft
    applyExplode(null, 0.7);
    scene.updateMatrixWorld(true);
    b.union(worldBox());
    applyExplode();
    scene.updateMatrixWorld(true);
  }
  const sphere = b.getBoundingSphere(new THREE.Sphere());
  const r = Math.max(sphere.radius, 10);
  const vFov = THREE.MathUtils.degToRad(camera.fov);
  const hFov = 2 * Math.atan(Math.tan(vFov / 2) * camera.aspect);
  const dist = (r / Math.sin(Math.min(vFov, hFov) / 2)) * 1.15;
  const dir = new THREE.Vector3(0.62, 0.55, 1).normalize();
  controls.target.copy(sphere.center);
  camera.position.copy(sphere.center).addScaledVector(dir, dist);
  camera.near = Math.max(0.1, dist / 200);
  camera.far = dist * 20 + 2000;
  camera.updateProjectionMatrix();
  controls.update();
  dirty = true;
}

// Maßbeschriftung im Einzelteil-Modus
let dimLabels = [];
function makeDimLabels() {
  const wrap = $('labels');
  wrap.innerHTML = '';
  dimLabels = ['x', 'y', 'z'].map((axis) => { const s = document.createElement('span'); s.dataset.axis = axis; wrap.appendChild(s); return s; });
}
function updateDimLabels() {
  if (mode !== 'single' || !instances.length || !dimLabels.length) return;
  const b = worldBox();
  const size = instances[0].model.box.getSize(new THREE.Vector3());
  const cx = (b.min.x + b.max.x) / 2, cy = (b.min.y + b.max.y) / 2, cz = (b.min.z + b.max.z) / 2;
  // Welt: X = Druck-X, Y = Druck-Z (Höhe), Z = -Druck-Y (vorne = +Z)
  const pts = [[cx, b.min.y, b.max.z, size.x], [b.max.x, b.min.y, cz, size.y], [b.max.x, cy, b.max.z, size.z]];
  const w = stage.clientWidth, h = stage.clientHeight;
  const v = new THREE.Vector3();
  pts.forEach(([x, y, z, mm], i) => {
    v.set(x, y, z).project(camera);
    const el = dimLabels[i];
    el.textContent = `${'BTH'[i]} ${num(mm)} mm`;
    el.style.display = v.z > 1 ? 'none' : '';
    el.style.left = `${Math.min(w - 40, Math.max(40, (v.x * 0.5 + 0.5) * w))}px`;
    el.style.top = `${Math.min(h - 12, Math.max(12, (-v.y * 0.5 + 0.5) * h))}px`;
  });
}

// ---------- Anzeige-Texte ----------
function updateHud() {
  const hud = $('hud');
  if (!instances.length) { hud.innerHTML = ''; return; }
  if (mode === 'single') {
    const { f, model } = instances[0];
    hud.innerHTML = `<b>${esc(f.name)}</b> · ${esc(baseName(f.file))}<br>`
      + `B × T × H <span class="acc">${dims(model.box)}</span><br>`
      + `${model.tris.toLocaleString('de-DE')} Dreiecke · ${num(model.volume / 1000)} cm³`
      + `${f.material ? ` · ${esc(f.material)}` : ''} · ${f.count}×`
      + bedCheck(model.box.getSize(new THREE.Vector3()));
    return;
  }
  scene.updateMatrixWorld(true);
  const b = new THREE.Box3();
  for (const inst of instances) b.union(instBox(inst));
  if (mode === 'plate') {
    const s = b.getSize(new THREE.Vector3());
    hud.innerHTML = `<b>Druckplatte</b> · ${instances.length} Objekte<br>`
      + `belegt <span class="acc">${num(s.x)} × ${num(s.y)} mm</span> von ${DRUCKBETT.x} × ${DRUCKBETT.y} mm`
      + bedCheck(s, 'passt nicht auf eine Platte');
  } else {
    const placed = instances.filter((i) => i.placed);
    const ab = new THREE.Box3();
    for (const inst of (placed.length ? placed : instances)) ab.union(instBox(inst));
    hud.innerHTML = `<b>Zusammenbau</b> · ${instances.length} Teile<br>`
      + `${placed.length ? 'Gesamtmaß' : 'Fläche'} <span class="acc">${dims(ab)}</span>`
      + (placed.length && placed.length < instances.length ? `<br>${instances.length - placed.length} ohne Einbaulage daneben` : '');
  }
}

function updateModeButtons() {
  for (const b of document.querySelectorAll('#modes .seg')) b.setAttribute('aria-pressed', String(b.dataset.mode === mode));
  const hasModels = current.files.some((f) => f.kind === 'model');
  for (const b of document.querySelectorAll('#modes .seg')) b.disabled = !hasModels;
  $('single-nav').hidden = mode !== 'single';
  $('explode-wrap').hidden = mode !== 'assembly' || !current.files.some((f) => f.assembly);
  for (const li of document.querySelectorAll('#file-list .file')) li.classList.toggle('sel', mode === 'single' && selected && +li.dataset.idx === selected.idx);
}

// ---------- Seitenleiste ----------
function renderProjects() {
  const ul = $('proj-list');
  ul.innerHTML = '';
  for (const p of allProjects()) {
    const li = document.createElement('li');
    const n = p.files.filter((f) => f.kind === 'model').length;
    li.innerHTML = `<button type="button" aria-current="${p === current}"><span>${esc(p.title)}</span><span class="n">${n} ${n === 1 ? 'Modell' : 'Modelle'}</span></button>`;
    li.firstChild.addEventListener('click', () => selectProject(p));
    ul.appendChild(li);
  }
}

function renderDetail() {
  const p = current;
  $('p-title').textContent = p.title;
  $('p-desc').textContent = p.description || '';
  const models = p.files.filter((f) => f.kind === 'model');
  const prints = models.reduce((a, f) => a + f.count, 0);
  $('p-sum').innerHTML = `<div><b>${models.length}</b><span>Modelle</span></div><div><b>${prints}</b><span>zu drucken</span></div><div><b>${p.files.length}</b><span>Dateien</span></div>`;
  const act = $('p-actions');
  act.innerHTML = '';
  if (p.local && p.files.length) {
    const clear = document.createElement('button');
    clear.className = 'btn sm'; clear.type = 'button'; clear.textContent = 'Alle lokalen Dateien entfernen';
    clear.addEventListener('click', clearLocal);
    act.appendChild(clear);
  }
  const ul = $('file-list');
  ul.innerHTML = '';
  for (const f of p.files) ul.appendChild(fileCard(f));
  updateModeButtons();
}

function fileCard(f) {
  const li = document.createElement('li');
  li.className = `file ${f.kind}`;
  li.dataset.idx = f.idx;
  const type = ext(f.file).toUpperCase() || 'DATEI';
  const color = f.kind === 'model' ? (f.color || f.fallbackColor) : null;
  li.innerHTML = `
    <div class="r1">${color ? `<span class="sw" style="background:${esc(color)}"></span>` : ''}<b title="${esc(f.name)}">${esc(f.name)}</b>
      <span class="badge">${esc(type)}</span>${f.kind === 'model' ? `<span class="badge cnt" title="Anzahl zu drucken">${f.count}×</span>` : ''}</div>
    <div class="meta" data-m1>${esc(baseName(f.file))} · <span data-size>…</span>${f.kind === 'model' ? ' · <span data-tris>…</span>' : ''}</div>
    ${f.kind === 'model' ? `<div class="meta" data-m2><span data-dims>…</span>${f.material ? ` · ${esc(f.material)}` : ''}</div>` : ''}
    ${f.note ? `<div class="note">${esc(f.note)}</div>` : ''}
    <div class="row"></div>`;
  const row = li.querySelector('.row');
  const add = (html) => { const t = document.createElement('template'); t.innerHTML = html.trim(); const el = t.content.firstChild; row.appendChild(el); return el; };
  if (f.kind === 'model') {
    add('<button type="button" class="btn sm">Ansehen</button>').addEventListener('click', (e) => { e.stopPropagation(); showSingle(f); });
    li.addEventListener('click', (e) => { if (!e.target.closest('a,button')) showSingle(f); });
  } else if (TEXT_EXT.includes(ext(f.file))) {
    add('<button type="button" class="btn sm" aria-expanded="false">Anzeigen</button>').addEventListener('click', (e) => toggleText(f, li, e.currentTarget));
  } else {
    add(`<a class="btn sm" href="${esc(f.url)}" target="_blank" rel="noopener">Öffnen</a>`);
  }
  add(`<a class="btn sm" href="${esc(f.url)}" download="${esc(baseName(f.file))}">Herunterladen</a>`)
    .addEventListener('click', (e) => { e.stopPropagation(); saveVia(e, baseName(f.file), () => fileBlob(f)); });
  if (f.local) {
    add('<button type="button" class="btn sm">Entfernen</button>').addEventListener('click', (e) => { e.stopPropagation(); removeLocal(f); });
  }
  fillMeta(f, li);
  return li;
}

async function fillMeta(f, li) {
  const set = (sel, html) => { const el = li.querySelector(sel); if (el) el.innerHTML = html; };
  if (f.kind === 'model') {
    try {
      const m = await loadModel(f);
      if (f.dlUrl) li.querySelectorAll('a[download]').forEach((a) => { a.href = f.dlUrl; });
      set('[data-size]', bytes(m.bytes));
      set('[data-tris]', `${m.tris.toLocaleString('de-DE')} Dreiecke`);
      set('[data-dims]', `${dims(m.box)} · ${num(m.volume / 1000)} cm³`);
      const own = m.list.find((p) => p.color)?.color;
      if (!f.color && own) { f.color = own; const sw = li.querySelector('.sw'); if (sw) sw.style.background = own; }
    } catch (err) {
      set('[data-size]', '–');
      set('[data-tris]', '<span class="err">Fehler beim Laden</span>');
      set('[data-dims]', `<span class="err">${esc(err.message)}</span>`);
    }
  } else if (f.blob) {
    set('[data-size]', bytes(f.blob.size));
  } else {
    try {
      const r = await fetch(f.url, { method: 'HEAD' });
      const len = r.ok ? r.headers.get('content-length') : null;
      set('[data-size]', r.ok ? bytes(len == null ? null : +len) : '<span class="err">fehlt</span>');
    } catch { set('[data-size]', '–'); }
  }
}

async function toggleText(f, li, btn) {
  let pre = li.querySelector('pre');
  if (pre) { pre.remove(); btn.textContent = 'Anzeigen'; btn.setAttribute('aria-expanded', 'false'); return; }
  pre = document.createElement('pre');
  pre.textContent = 'Lade …';
  li.appendChild(pre);
  btn.textContent = 'Ausblenden';
  btn.setAttribute('aria-expanded', 'true');
  try {
    const r = await fetch(f.url);
    if (!r.ok) throw new Error(`HTTP ${r.status}`);
    pre.textContent = await r.text();
  } catch (err) { pre.textContent = `Konnte nicht geladen werden (${err.message}).`; }
}

// ---------- Navigation ----------
function selectProject(p, { keepMode = false } = {}) {
  current = p;
  if (!keepMode) { mode = 'assembly'; selected = null; }
  $('explode').value = 0;
  $('clip').value = 100;
  renderProjects();
  renderDetail();
  writeHash();
  rebuild();
}

function showSingle(f) {
  mode = 'single';
  selected = f;
  $('clip').value = 100;
  writeHash();
  rebuild();
  if (window.matchMedia('(max-width: 760px)').matches) $('view').scrollIntoView({ behavior: 'smooth', block: 'start' });
}

function setMode(m) {
  if (m === mode && m !== 'single') return;
  mode = m;
  if (m === 'single' && !selected) selected = current.files.find((f) => f.kind === 'model') || null;
  writeHash();
  rebuild();
}

function stepPart(d) {
  const models = current.files.filter((f) => f.kind === 'model');
  if (!models.length) return;
  const i = Math.max(0, models.indexOf(selected));
  showSingle(models[(i + d + models.length) % models.length]);
}

function writeHash() {
  let h = `#${current.id}`;
  if (mode === 'single' && selected) h += `/${encodeURIComponent(stem(selected.file))}`;
  else if (mode === 'plate') h += '/druckplatte';
  if (location.hash !== h) history.replaceState(null, '', h);
}

function readHash() {
  const [pid, part] = decodeURIComponent(location.hash.slice(1)).split('/');
  const p = allProjects().find((x) => x.id === pid);
  if (!p) return false;
  current = p;
  mode = 'assembly'; selected = null;
  if (part === 'druckplatte') mode = 'plate';
  else if (part) {
    const f = p.files.find((x) => x.kind === 'model' && stem(x.file) === part);
    if (f) { mode = 'single'; selected = f; }
  }
  return true;
}

// ---------- Werkzeuge ----------
document.querySelectorAll('#modes .seg').forEach((b) => b.addEventListener('click', () => setMode(b.dataset.mode)));
$('prev').addEventListener('click', () => stepPart(-1));
$('next').addEventListener('click', () => stepPart(1));
$('explode').addEventListener('input', applyExplode);
$('clip').addEventListener('input', applyClip);
$('wire').addEventListener('click', () => {
  wire = !wire;
  $('wire').setAttribute('aria-pressed', String(wire));
  for (const inst of instances) inst.obj.traverse((o) => {
    if (!o.isMesh) return;
    if (o.userData.back) o.visible = !wire; else o.material.wireframe = wire;
  });
  dirty = true;
});
$('reset').addEventListener('click', fitCamera);
$('shot').addEventListener('click', (e) => {
  renderer.render(scene, camera);
  const part = mode === 'single' && selected ? `-${stem(selected.file)}` : mode === 'plate' ? '-druckplatte' : '';
  const name = `${current.id}${part}.png`;
  if (downloads !== null) { // Artifact: über die Fähigkeit "downloads" speichern
    const blobP = new Promise((res, rej) => canvas.toBlob((b) => (b ? res(b) : rej(new Error('toBlob'))), 'image/png'));
    saveVia(e, name, () => blobP);
    return;
  }
  const a = document.createElement('a');
  a.href = canvas.toDataURL('image/png');
  a.download = name;
  document.body.appendChild(a);
  a.click();
  a.remove();
});
window.addEventListener('keydown', (e) => {
  if (e.target.closest('input, textarea') || mode !== 'single') return;
  if (e.key === 'ArrowRight') stepPart(1);
  else if (e.key === 'ArrowLeft') stepPart(-1);
  else if (e.key === 'Escape') setMode('assembly');
});

// ---------- Anklicken im 3D ----------
const ray = new THREE.Raycaster();
const ndc = new THREE.Vector2();
let downAt = null;
function pick(e) {
  const r = canvas.getBoundingClientRect();
  ndc.set(((e.clientX - r.left) / r.width) * 2 - 1, -((e.clientY - r.top) / r.height) * 2 + 1);
  ray.setFromCamera(ndc, camera);
  const hits = ray.intersectObjects(frontMeshes, false).filter((h) => clipPlane.distanceToPoint(h.point) >= 0);
  return hits.length ? hits[0].object.userData.inst : null;
}
function setHover(obj, e) {
  const tip = $('tip');
  if (obj !== hovered) {
    if (hovered) hovered.traverse((o) => { if (o.isMesh && !o.userData.back) o.material.emissive.setHex(0); });
    hovered = obj;
    if (obj && mode !== 'single') obj.traverse((o) => { if (o.isMesh && !o.userData.back) o.material.emissive.copy(o.material.color).multiplyScalar(0.28); });
    canvas.style.cursor = obj && mode !== 'single' ? 'pointer' : '';
    dirty = true;
  }
  if (obj && mode !== 'single' && e) {
    const r = stage.getBoundingClientRect();
    tip.hidden = false;
    tip.textContent = `${obj.userData.file.name} – klicken für Einzelansicht`;
    tip.style.left = `${Math.min(e.clientX - r.left, r.width - 220)}px`;
    tip.style.top = `${e.clientY - r.top}px`;
  } else tip.hidden = true;
}
canvas.addEventListener('pointerdown', (e) => { downAt = { x: e.clientX, y: e.clientY }; setHover(null); });
canvas.addEventListener('pointerup', (e) => {
  if (!downAt || e.button !== 0) return;
  const moved = Math.hypot(e.clientX - downAt.x, e.clientY - downAt.y);
  downAt = null;
  if (moved > 6) return;
  const obj = pick(e);
  if (obj && (mode !== 'single' || obj.userData.file !== selected)) showSingle(obj.userData.file);
});
canvas.addEventListener('pointermove', (e) => { if (e.buttons || e.pointerType === 'touch') return; setHover(pick(e), e); });
canvas.addEventListener('pointerleave', () => setHover(null));

// ---------- Lokale Dateien (Öffnen, Ablegen, IndexedDB) ----------
let dbPromise = null;
function db() {
  if (!('indexedDB' in window)) return Promise.reject(new Error('kein IndexedDB'));
  dbPromise ||= new Promise((res, rej) => {
    const r = indexedDB.open('druck-viewer', 1);
    r.onupgradeneeded = () => r.result.createObjectStore('dateien', { keyPath: 'key' });
    r.onsuccess = () => res(r.result);
    r.onerror = () => rej(r.error);
  });
  return dbPromise;
}
async function dbDo(modeRW, fn) {
  const d = await db();
  return new Promise((res, rej) => {
    const tx = d.transaction('dateien', modeRW);
    const req = fn(tx.objectStore('dateien'));
    tx.oncomplete = () => res(req?.result);
    tx.onerror = () => rej(tx.error);
  });
}

function localEntry(name, blob, key) {
  return {
    file: name, name: stem(name), kind: 'model', url: URL.createObjectURL(blob), blob, key,
    count: 1, local: true, idx: 0, fallbackColor: PALETTE[local.files.length % PALETTE.length],
  };
}
function reindexLocal() { local.files.forEach((f, i) => { f.idx = i; }); }

async function addLocalFiles(list) {
  const files = [...list];
  const models = files.filter((f) => MODEL_EXT.includes(ext(f.name)));
  const skipped = files.filter((f) => !MODEL_EXT.includes(ext(f.name)));
  if (skipped.length) toast(`Übersprungen (nur STL, OBJ, 3MF): ${skipped.map((f) => f.name).join(', ')}`);
  if (!models.length) return;
  let last = null;
  for (const file of models) {
    const key = `${file.name}|${file.size}|${file.lastModified}`;
    let entry = local.files.find((f) => f.key === key);
    if (!entry) {
      entry = localEntry(file.name, file, key);
      local.files.push(entry);
      try {
        const data = await file.arrayBuffer();
        await dbDo('readwrite', (s) => s.put({ key, name: file.name, data, added: Date.now() }));
      } catch (err) { console.warn('3D-Druck: lokale Datei nicht gespeichert:', err.message); }
    }
    last = entry;
  }
  reindexLocal();
  current = local;
  $('explode').value = 0;
  $('clip').value = 100;
  if (models.length === 1) { mode = 'single'; selected = last; } else { mode = 'plate'; selected = null; }
  renderProjects();
  renderDetail();
  writeHash();
  rebuild();
}

async function restoreLocal() {
  try {
    const recs = await dbDo('readonly', (s) => s.getAll());
    for (const r of (recs || []).sort((a, b) => a.added - b.added)) local.files.push(localEntry(r.name, new Blob([r.data]), r.key));
    reindexLocal();
  } catch (err) { /* ohne Speicher geht es auch */ }
}

async function removeLocal(f) {
  local.files = local.files.filter((x) => x !== f);
  modelCache.delete(f.url);
  URL.revokeObjectURL(f.url);
  reindexLocal();
  try { await dbDo('readwrite', (s) => s.delete(f.key)); } catch { /* egal */ }
  if (selected === f) { selected = null; if (mode === 'single') mode = local.files.length ? 'plate' : 'assembly'; }
  if (!local.files.length) { selectProject(projects[0] || local); return; }
  renderProjects(); renderDetail(); writeHash(); rebuild();
}

async function clearLocal() {
  for (const f of local.files) { modelCache.delete(f.url); URL.revokeObjectURL(f.url); }
  local.files = [];
  try { await dbDo('readwrite', (s) => s.clear()); } catch { /* egal */ }
  selectProject(projects[0] || local);
}

function toast(msg) {
  const el = $('empty');
  el.hidden = false;
  el.textContent = msg;
  setTimeout(() => { if (el.textContent === msg) el.hidden = true; }, 3500);
}

$('open-btn').addEventListener('click', () => $('file-input').click());
$('file-input').addEventListener('change', (e) => { addLocalFiles(e.target.files); e.target.value = ''; });
let dragDepth = 0;
const hasFiles = (e) => [...(e.dataTransfer?.types || [])].includes('Files');
window.addEventListener('dragenter', (e) => { if (!hasFiles(e)) return; e.preventDefault(); dragDepth++; $('drop').hidden = false; });
window.addEventListener('dragover', (e) => { if (!hasFiles(e)) return; e.preventDefault(); e.dataTransfer.dropEffect = 'copy'; });
window.addEventListener('dragleave', () => { dragDepth = Math.max(0, dragDepth - 1); if (!dragDepth) $('drop').hidden = true; });
window.addEventListener('drop', (e) => {
  if (!hasFiles(e)) return;
  e.preventDefault();
  dragDepth = 0;
  $('drop').hidden = true;
  addLocalFiles(e.dataTransfer.files);
});

// ---------- Größe und Renderschleife ----------
function resize() {
  const w = Math.max(1, stage.clientWidth), h = Math.max(1, stage.clientHeight);
  renderer.setSize(w, h, false);
  camera.aspect = w / h;
  camera.updateProjectionMatrix();
  dirty = true;
}
new ResizeObserver(resize).observe(stage);
resize();

function loop() {
  requestAnimationFrame(loop);
  if (controls.update() || dirty) {
    dirty = false;
    renderer.render(scene, camera);
    updateDimLabels();
  }
}

// ---------- Start ----------
await restoreLocal();
if (!readHash() && !projects.length && local.files.length) current = local;
window.addEventListener('hashchange', () => { if (readHash()) { renderProjects(); renderDetail(); rebuild(); } });
renderProjects();
renderDetail();
rebuild();
loop();
// Für Tests/Hub: kleine Schnittstelle
window.druck = { get state() { return { project: current.id, mode, selected: selected?.name || null, file: mode === 'single' ? selected?.file || null : null, instances: instances.length }; } };

// Druckerkarte in der Seitenleiste
{
  const d = DRUCKER[AKTIV], el = document.getElementById('printer');
  if (el) el.innerHTML = `<h2>Drucker</h2><p class="pr-name">${esc(d.name)}</p>
    <p class="dim">Bauraum <span class="acc">${d.bauraum.x} × ${d.bauraum.y} × ${d.bauraum.z} mm</span> · Düse ${esc(d.duese)} · ${esc(d.slicer)}</p>
    <details><summary>Mehr zum Drucker</summary><p class="dim">${esc(d.info)}</p><p class="dim">Materialien: ${esc(d.materialien)}</p></details>
    <details class="warnbox"><summary>Stützen richtig einstellen</summary><ul>${d.stuetzen.map(t => `<li>${esc(t)}</li>`).join('')}</ul></details>`;
}
