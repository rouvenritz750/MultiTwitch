// Grenzwacht – Umgebung: Tal mit Weg, Bach und Brücke, Turmplätze, Wälder, Felsen, Felder, Berge, Himmel,
// Licht, Nebel, Wolken, Vögel und Asche. Burgtor, Ork-Lager und Ruine kommen aus ./umgebung-bauten.js
// (Agent Bauten) und werden per import() mit einfacher Ersatzform eingebunden.
// Low-Poly mit flatShading. Statische Teile werden zu wenigen Meshes zusammengeführt (Vertex-Farben),
// Bäume, Felsen, Büsche und Gras sind InstancedMeshes, damit das iPhone mit wenigen Draw-Calls auskommt.
import * as THREE from 'three';
import { mergeGeometries } from '../vendor/three/addons/utils/BufferGeometryUtils.js';
import { WEG, WEG_BREITE, PLAETZE, TOR, EINGANG } from './karte.js';
import { fbm, rng } from '../shared/kit.js';

/* ---------- kleine Helfer ---------- */

const sstep = (a, b, x) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
const lerp = (a, b, t) => a + (b - a) * t;
const HW = WEG_BREITE / 2;
const _c = new THREE.Color(), _c2 = new THREE.Color();
const mischen = (a, b, t) => _c2.set(a).lerp(_c.set(b), t).getHex();

function M(x = 0, y = 0, z = 0, ry = 0, sx = 1, sy = sx, sz = sx, rx = 0, rz = 0) {
  return new THREE.Matrix4().compose(new THREE.Vector3(x, y, z),
    new THREE.Quaternion().setFromEuler(new THREE.Euler(rx, ry, rz, 'YXZ')), new THREE.Vector3(sx, sy, sz));
}

// Sammelt Geometrien mit Vertex-Farben und führt sie am Ende zu einem Mesh zusammen.
class Bau {
  constructor() { this.teile = []; }
  // farbe: Zahl oder Liste (dann bekommt jede Fläche/jedes Flächenpaar eine zufällige Farbe daraus)
  add(geo, farbe, m, { r = Math.random, jitter = 0.06, paare = false } = {}) {
    let g = geo.index ? geo.toNonIndexed() : geo.clone();
    for (const k of Object.keys(g.attributes)) if (k !== 'position') g.deleteAttribute(k);
    if (m) g.applyMatrix4(m);
    g.computeVertexNormals();
    const n = g.attributes.position.count, col = new Float32Array(n * 3), liste = Array.isArray(farbe);
    const tri = n / 3, gruppe = paare ? 2 : 1;
    for (let f = 0; f < tri; f += gruppe) {
      _c.set(liste ? farbe[Math.floor(r() * farbe.length)] : farbe);
      if (jitter) _c.offsetHSL(0, 0, (r() - 0.5) * jitter);
      for (let k = f * 3; k < Math.min(n, (f + gruppe) * 3); k++) col.set([_c.r, _c.g, _c.b], k * 3);
    }
    g.setAttribute('color', new THREE.BufferAttribute(col, 3));
    this.teile.push(g);
    return this;
  }
  box(w, h, d, farbe, m, o) { return this.add(new THREE.BoxGeometry(w, h, d), farbe, m, o); }
  geo() { return this.teile.length ? mergeGeometries(this.teile) : null; }
  mesh(material, { cast = true, receive = true } = {}) {
    const g = this.geo(); if (!g) return null;
    const me = new THREE.Mesh(g, material); me.castShadow = cast; me.receiveShadow = receive;
    return me;
  }
}

const vc = (o = {}) => new THREE.MeshStandardMaterial({ vertexColors: true, flatShading: true, roughness: 0.9, metalness: 0, ...o });

// Zufällig verbeulter Felsbrocken (Icosaeder, Ecken über Positions-Hash verschoben → bleibt geschlossen)
function felsGeo(seed, detail = 1, amp = 0.28) {
  const g = new THREE.IcosahedronGeometry(1, detail), p = g.attributes.position;
  for (let i = 0; i < p.count; i++) {
    const x = p.getX(i), y = p.getY(i), z = p.getZ(i);
    const k = 1 + fbm(x * 1.7 + seed, z * 1.7 - seed, seed, 2) * amp * 2.2 + Math.sin(y * 3 + seed) * amp * 0.3;
    p.setXYZ(i, x * k, Math.max(y * k, -0.35), z * k);
  }
  return g;
}

/* ---------- Weg, Plätze, Bach: Abstandsfelder ---------- */

// Weg mit leicht gerundeten Ecken (weicht höchstens ~0,35 von der Polylinie ab), verlängert in Höhle und Burg
function rundeWeg(pts, c = 1.1) {
  const out = [pts[0]];
  for (let i = 1; i < pts.length - 1; i++) {
    const A = pts[i - 1], P = pts[i], B = pts[i + 1];
    const la = Math.hypot(A[0] - P[0], A[1] - P[1]), lb = Math.hypot(B[0] - P[0], B[1] - P[1]);
    const ca = Math.min(c, la * 0.4), cb = Math.min(c, lb * 0.4);
    const a = [P[0] + (A[0] - P[0]) / la * ca, P[1] + (A[1] - P[1]) / la * ca];
    const b = [P[0] + (B[0] - P[0]) / lb * cb, P[1] + (B[1] - P[1]) / lb * cb];
    for (let k = 0; k <= 6; k++) {
      const t = k / 6, u = 1 - t;
      out.push([u * u * a[0] + 2 * u * t * P[0] + t * t * b[0], u * u * a[1] + 2 * u * t * P[1] + t * t * b[1]]);
    }
  }
  out.push(pts[pts.length - 1]);
  // gleichmäßig nachsampeln
  const res = [out[0]];
  for (let i = 1; i < out.length; i++) {
    const A = out[i - 1], B = out[i], l = Math.hypot(B[0] - A[0], B[1] - A[1]), n = Math.max(1, Math.ceil(l / 0.3));
    for (let k = 1; k <= n; k++) res.push([lerp(A[0], B[0], k / n), lerp(A[1], B[1], k / n)]);
  }
  return res;
}
const WEG_VOLL = [[EINGANG.x, EINGANG.z - 3.8], [EINGANG.x, EINGANG.z], ...WEG, [TOR.x, TOR.z], [TOR.x, TOR.z + 3], [TOR.x - 0.5, TOR.z + 12]];
const PFAD = rundeWeg(WEG_VOLL);

function wegAbstand(x, z) {
  let best = 1e9;
  for (let i = 1; i < PFAD.length; i++) {
    const ax = PFAD[i - 1][0], az = PFAD[i - 1][1], bx = PFAD[i][0] - ax, bz = PFAD[i][1] - az;
    const qx = x - ax, qz = z - az;
    if (Math.abs(qx) > 6 && Math.abs(qz) > 6 && best < 5) continue;
    const t = Math.max(0, Math.min(1, (qx * bx + qz * bz) / (bx * bx + bz * bz)));
    const dx = qx - bx * t, dz = qz - bz * t, d = dx * dx + dz * dz;
    if (d < best) best = d;
  }
  return Math.sqrt(best);
}
const platzAbstand = (x, z) => { let b = 1e9; for (const [px, pz] of PLAETZE) b = Math.min(b, Math.hypot(x - px, z - pz)); return b; };
const bachZ = x => -13.6 + Math.sin(x * 0.22) * 0.9 + Math.sin(x * 0.61 + 1) * 0.18;
const bachAbstand = (x, z) => Math.abs(z - bachZ(x)) * 0.95;
const MAUER_Z = TOR.z + 0.5;
const RUINE = { x: 10, z: -16 }; // Mitte der Mauer (Vorderseite bei TOR.z)

/* ---------- Gelände ---------- */

function grund(x, z) {
  let h = 0.3 + fbm(x * 0.085 + 3, z * 0.085, 3, 4) * 1.35 + fbm(x * 0.33, z * 0.33, 9, 2) * 0.16;
  const ax = Math.abs(x - 1);
  h += sstep(10, 24, ax) * (2.6 + fbm(x * 0.05, z * 0.05, 21, 3) * 2.5) + sstep(22, 55, ax) * 7;
  // Mauerband vorne einebnen
  h *= lerp(1, sstep(0.8, 3, Math.abs(z - MAUER_Z)), 1 - sstep(16, 21, ax));
  // Hinten: schroffe Felswand mit Spalt beim Eingang
  const rid = 1 - Math.abs(fbm(x * 0.075, z * 0.075, 31, 4) * 1.6);
  const back = sstep(-25, -35, z);
  let berg = back * (3.5 + rid * rid * 7 + fbm(x * 0.4, z * 0.4, 5, 2) * 1.2);
  const spalt = (1 - sstep(1.3, 2.9, Math.abs(x - EINGANG.x))) * sstep(-31.2, -29.7, z);
  berg *= 1 - spalt * 0.97;
  h += berg;
  // Ferne Bergkette
  const rid2 = 1 - Math.abs(fbm(x * 0.032 + 7, z * 0.032, 33, 4) * 1.5);
  const fern = sstep(-42, -85, z);
  h += fern * (5 + rid2 * rid2 * 26 + fbm(x * 0.015, z * 0.015, 41, 2) * 8);
  // vorn hinter der Mauer: sanfte Wiesen
  h -= sstep(15, 30, z) * 0.3;
  return h;
}
function gelaende(x, z) {
  const dW = wegAbstand(x, z), dP = platzAbstand(x, z), dB = bachAbstand(x, z);
  let h = grund(x, z);
  let m = sstep(HW + 0.2, HW + 2.8, dW) * sstep(1.3, 3.6, dP);
  // eben für die Bauten: Tor, Höhleneingang, Ruine
  m *= sstep(4, 6.5, Math.hypot(x - TOR.x, z - TOR.z)) * sstep(4, 6.5, Math.hypot(x - EINGANG.x, z - EINGANG.z));
  m *= sstep(3, 5, Math.hypot(x - RUINE.x, z - RUINE.z));
  h *= m;
  if (h > 0) h *= lerp(0.15, 1, sstep(0.9, 3.8, dB));
  const k = 1 - sstep(0.55, 1.55, dB);
  return { h: lerp(h, -0.65, k), dW, dP, dB };
}

function achse(a, b, schritt, aussenA, aussenB) {
  const v = [];
  for (let x = a; x <= b + 1e-6; x += schritt) v.push(x);
  let s = schritt; for (let x = a; x > aussenA;) { s *= 1.18; x -= s; v.unshift(x); }
  s = schritt; for (let x = b; x < aussenB;) { s *= 1.18; x += s; v.push(x); }
  return v;
}

function baueGelaende() {
  const xs = achse(-14, 15, 0.4, -110, 110), zs = achse(-46, 22, 0.4, -190, 70);
  const nx = xs.length, nz = zs.length, pos = new Float32Array(nx * nz * 3), col = new Float32Array(nx * nz * 3);
  const H = new Float32Array(nx * nz), info = [];
  for (let j = 0; j < nz; j++) for (let i = 0; i < nx; i++) {
    const x = xs[i], z = zs[j], g = gelaende(x, z), k = j * nx + i;
    H[k] = g.h; info[k] = g; pos.set([x, g.h, z], k * 3);
  }
  const C = new THREE.Color(), T = new THREE.Color();
  for (let j = 0; j < nz; j++) for (let i = 0; i < nx; i++) {
    const k = j * nx + i, x = xs[i], z = zs[j], h = H[k], { dW, dP, dB } = info[k];
    const i0 = Math.max(0, i - 1), i1 = Math.min(nx - 1, i + 1), j0 = Math.max(0, j - 1), j1 = Math.min(nz - 1, j + 1);
    const steil = Math.hypot((H[j * nx + i1] - H[j * nx + i0]) / (xs[i1] - xs[i0]), (H[j1 * nx + i] - H[j0 * nx + i]) / (zs[j1] - zs[j0]));
    const n1 = fbm(x * 0.18, z * 0.18, 51, 3), n2 = fbm(x * 0.07 + 9, z * 0.07, 52, 2), n3 = fbm(x * 0.9, z * 0.9, 53, 1);
    // Gras in mehreren Grüntönen, trockene Flecken
    C.set(0x5b8a3a).lerp(T.set(0x76a046), sstep(-0.3, 0.4, n1));
    C.lerp(T.set(0x47732f), sstep(0.1, 0.5, -n1) * 0.7);
    C.lerp(T.set(0xa39a55), sstep(0.18, 0.42, n2) * 0.75);
    C.offsetHSL(0, 0, n3 * 0.035);
    // vorn satter, hinten düster und verbrannt
    C.lerp(T.set(0x6f9a3c), sstep(4, 14, z) * 0.35);
    C.lerp(T.set(0x55583a), sstep(-8, -22, z) * 0.75);
    const lager = sstep(7, 2.5, Math.hypot(x - EINGANG.x + 1, z - EINGANG.z - 4));
    C.lerp(T.set(0x3e3428), lager * 0.75);
    // Erde am Weg
    C.lerp(T.set(0x5f5232), sstep(HW + 1.0, HW + 0.1, dW + n3 * 0.25) * 0.85);
    // Turmplätze: festgetretener, staubiger Grund
    C.lerp(T.set(0x7f7658), sstep(2.0, 1.15, dP) * 0.7);
    // Bach: feuchtes Ufer, Kies im Bett
    C.lerp(T.set(0x3f5a2c), sstep(2.4, 1.3, dB) * 0.6);
    C.lerp(T.set(0x6b5f4c), sstep(1.4, 0.8, dB));
    C.lerp(T.set(0x5a554e), sstep(0.9, 0.4, dB));
    // Berghänge hinten: dunkles Heidekraut und Geröll statt Wiese
    C.lerp(T.set(fbm(x * 0.3, z * 0.3, 54, 2) > 0 ? 0x4a4438 : 0x3d3f36), sstep(-25.5, -31, z) * 0.9);
    // Fels an Steilhängen, hinten dunkler
    const fels = sstep(0.75, 1.3, steil + n3 * 0.15);
    C.lerp(T.set(z < -22 ? 0x52525a : 0x6e6a64), fels);
    C.lerp(T.set(0x3c3c44), sstep(-26, -36, z) * sstep(3, 7, h) * 0.8);
    // Gipfel: Asche nah, Schnee fern
    C.lerp(T.set(0x6a6466), sstep(10, 16, h) * 0.6);
    C.lerp(T.set(0xdcdfe6), sstep(15, 22, h + n2 * 4) * sstep(-45, -70, z));
    col.set([C.r, C.g, C.b], k * 3);
  }
  const idx = [];
  for (let j = 0; j < nz - 1; j++) for (let i = 0; i < nx - 1; i++) {
    const a = j * nx + i, b = a + 1, c = a + nx, d = c + 1;
    if ((i + j) % 2) idx.push(a, c, b, b, c, d); else idx.push(a, c, d, a, d, b);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  g.setAttribute('color', new THREE.BufferAttribute(col, 3));
  g.setIndex(idx); g.computeVertexNormals();
  const me = new THREE.Mesh(g, vc({ roughness: 1 })); me.receiveShadow = true; me.castShadow = true;
  return me;
}

/* ---------- Weg-Band mit Spurrillen ---------- */

function baueWeg(r) {
  const pos = [], col = [], quer = [-1.08, -0.72, -0.42, -0.12, 0.12, 0.42, 0.72, 1.08];
  const farbeQuer = [0x6f5a3c, 0x8a6c48, 0x5d4730, 0x846846, 0x7d6a44, 0x5d4730, 0x8a6c48, 0x6f5a3c];
  const reihen = [];
  for (let i = 0; i < PFAD.length; i++) {
    const A = PFAD[Math.max(0, i - 1)], B = PFAD[Math.min(PFAD.length - 1, i + 1)];
    let tx = B[0] - A[0], tz = B[1] - A[1]; const l = Math.hypot(tx, tz); tx /= l; tz /= l;
    const [x, z] = PFAD[i], reihe = [];
    for (let q = 0; q < quer.length; q++) {
      const rand = q === 0 || q === quer.length - 1;
      const w = quer[q] * HW * (rand ? 0.98 + fbm(x * 1.3, z * 1.3, 61 + q, 2) * 0.22 : 1);
      const px = x - tz * w, pz = z + tx * w;
      _c.set(farbeQuer[q]).offsetHSL(0, 0, fbm(px * 0.8, pz * 0.8, 71, 2) * 0.09 + (r() - 0.5) * 0.03);
      if (q === 3 || q === 4) _c.lerp(_c2.set(0x6f7a3a), sstep(0.15, 0.45, fbm(x * 0.4, z * 0.4, 72, 2)) * 0.6);
      reihe.push([px, pz, _c.r, _c.g, _c.b]);
    }
    reihen.push({ reihe, unterBruecke: bachAbstand(x, z) < 1.35 });
  }
  for (let i = 1; i < reihen.length; i++) {
    if (reihen[i].unterBruecke || reihen[i - 1].unterBruecke) continue;
    const A = reihen[i - 1].reihe, B = reihen[i].reihe;
    for (let q = 0; q < quer.length - 1; q++) {
      for (const v of [A[q], B[q], A[q + 1], A[q + 1], B[q], B[q + 1]]) { pos.push(v[0], 0.004, v[1]); col.push(v[2], v[3], v[4]); }
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  g.computeVertexNormals();
  const me = new THREE.Mesh(g, vc({ roughness: 1, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -4 }));
  me.receiveShadow = true;
  return me;
}

/* ---------- Texturen ---------- */

function wasserTextur() {
  const c = document.createElement('canvas'); c.width = 128; c.height = 128;
  const x = c.getContext('2d');
  x.fillStyle = '#5a8288'; x.fillRect(0, 0, 128, 128);
  for (let i = 0; i < 46; i++) {
    x.fillStyle = `rgba(${200 + Math.random() * 55},${225 + Math.random() * 30},255,${0.15 + Math.random() * 0.35})`;
    const y = Math.random() * 128, w = 10 + Math.random() * 40, px = Math.random() * 128;
    x.fillRect(px, y, w, 1.5 + Math.random() * 1.5); x.fillRect(px - 128, y, w, 2);
  }
  const t = new THREE.CanvasTexture(c); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

/* ---------- Wind-Shader (Gras, Bäume, Fahnen) ---------- */

const ZEIT = { value: 0 };
function windMaterial(basis, amp, ab, schluessel) {
  basis.onBeforeCompile = sh => {
    sh.uniforms.uZeit = ZEIT;
    sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nuniform float uZeit;')
      .replace('#include <begin_vertex>', `#include <begin_vertex>
#ifdef USE_INSTANCING
vec2 ip = instanceMatrix[3].xz;
#else
vec2 ip = vec2(0.0);
#endif
float wk = max(position.y - ${ab.toFixed(2)}, 0.0);
float ww = sin(uZeit * 1.6 + ip.x * 0.45 + ip.y * 0.3) * 0.6 + sin(uZeit * 3.7 + ip.x * 1.3) * 0.25;
transformed.x += ww * wk * ${amp.toFixed(3)};
transformed.z += ww * wk * ${(amp * 0.5).toFixed(3)};`);
  };
  basis.customProgramCacheKey = () => 'wind-' + schluessel;
  return basis;
}
/* ---------- Gebäude & Deko (statisch) ---------- */

const STEIN = [0x8d877c, 0x7c766c, 0x9a9488, 0x847d71, 0x736d64];
const STEIN_HELL = [0xa8a294, 0xb3ad9f, 0x9d978a];
const HOLZ = [0x6b4a2c, 0x5c3f25, 0x7a5532, 0x654528];

function baueZaun(B, r, pts) {
  for (let i = 1; i < pts.length; i++) {
    const [ax, az] = pts[i - 1], [bx, bz] = pts[i], l = Math.hypot(bx - ax, bz - az), n = Math.ceil(l / 1.1), a = Math.atan2(bx - ax, bz - az);
    for (let k = 0; k <= n; k++) {
      const x = lerp(ax, bx, k / n), z = lerp(az, bz, k / n), y = gelaende(x, z).h;
      B.box(0.07, 0.55, 0.07, HOLZ, M(x, y + 0.22, z, r() * 0.4, 1, 1, 1, (r() - 0.5) * 0.12), { r });
    }
    const y = (gelaende(ax, az).h + gelaende(bx, bz).h) / 2;
    for (const yy of [0.22, 0.4]) B.box(0.04, 0.05, l, HOLZ, M((ax + bx) / 2, y + yy, (az + bz) / 2, a, 1, 1, 1, Math.atan2(gelaende(ax, az).h - gelaende(bx, bz).h, l)), { r });
  }
}

function bauePlaetze(B, r) {
  for (const [x, z] of PLAETZE) {
    B.add(new THREE.CylinderGeometry(1.12, 1.18, 0.1, 18), 0x6f6a60, M(x, 0.0, z), { r, jitter: 0.05 });
    // Platte aus Segmenten
    for (let k = 0; k < 9; k++) {
      const a0 = k / 9 * Math.PI * 2;
      const g = new THREE.CylinderGeometry(1.0, 1.02, 0.08, 3, 1, false, a0 + 0.02, Math.PI * 2 / 9 - 0.04);
      B.add(g, STEIN, M(x, 0.05, z), { r, jitter: 0.1 });
    }
    B.add(new THREE.CylinderGeometry(0.42, 0.42, 0.09, 10), STEIN_HELL, M(x, 0.055, z), { r });
    // eingeritzter Ring mit vier Kerben (Markierung)
    B.add(new THREE.RingGeometry(0.62, 0.68, 24), 0x55504a, M(x, 0.096, z, 0, 1, 1, 1, -Math.PI / 2));
    for (let k = 0; k < 4; k++) { const a = k * Math.PI / 2 + Math.PI / 4; B.box(0.06, 0.012, 0.22, 0xc8b27a, M(x + Math.sin(a) * 0.8, 0.096, z + Math.cos(a) * 0.8, a)); }
  }
}

function baueBruecke(B, r) {
  // Kreuzungspunkt Weg/Bach suchen
  let best = 1e9, bi = 0;
  for (let i = 0; i < PFAD.length; i++) { const d = bachAbstand(PFAD[i][0], PFAD[i][1]); if (d < best) { best = d; bi = i; } }
  const [x, z] = PFAD[bi], A = PFAD[bi - 3], Bp = PFAD[bi + 3];
  const a = Math.atan2(Bp[0] - A[0], Bp[1] - A[1]);
  const len = 3.0, br = WEG_BREITE + 0.3;
  for (let k = -len / 2; k < len / 2; k += 0.24) {
    B.box(br, 0.07, 0.22, HOLZ, M(x + Math.sin(a) * (k + 0.12), 0.0, z + Math.cos(a) * (k + 0.12), a, 1, 1, 1, 0, (r() - 0.5) * 0.04), { r, jitter: 0.12 });
  }
  for (const s of [-1, 1]) {
    const ox = Math.cos(a) * s * (br / 2 - 0.1), oz = -Math.sin(a) * s * (br / 2 - 0.1);
    B.box(0.14, 0.16, len + 0.4, HOLZ[1], M(x + ox, -0.12, z + oz, a));
    B.box(0.08, 0.08, len, HOLZ[2], M(x + ox * 1.06, 0.48, z + oz * 1.06, a));
    for (const k of [-len / 2, 0, len / 2]) B.box(0.1, 0.95, 0.1, HOLZ[0], M(x + ox * 1.06 + Math.sin(a) * k, 0.06, z + oz * 1.06 + Math.cos(a) * k, a));
  }
  for (const k of [-0.6, 0.6]) B.box(0.16, 0.7, 0.16, HOLZ[3], M(x + Math.sin(a) * k, -0.4, z + Math.cos(a) * k, a));
  return { x, z, a };
}

// Einfache Ersatzform für die Bauten (Mauer mit Toröffnung, Höhlenschlund)
function ersatzBauten() {
  const B = new Bau(), gruppe = new THREE.Group();
  B.box(TOR.x - 1.2 + 16, 2.2, 1, 0x7c766c, M((TOR.x - 1.2 - 16) / 2, 1.1, TOR.z + 0.5));
  B.box(20 - TOR.x - 1.2, 2.2, 1, 0x7c766c, M((TOR.x + 1.2 + 20) / 2, 1.1, TOR.z + 0.5));
  B.box(2.4, 0.8, 1, 0x7c766c, M(TOR.x, 2.6, TOR.z + 0.5));
  B.box(2.4, 2.2, 0.2, 0x5c3f25, M(TOR.x, 1.1, TOR.z + 0.2));
  B.box(3.2, 2.6, 1.0, 0x070505, M(EINGANG.x, 1.3, EINGANG.z - 3.5));
  gruppe.add(B.mesh(vc()));
  return { gruppe, update() {} };
}

/* ---------- Instanzierte Natur ---------- */

function nadelbaumGeo() {
  const B = new Bau(), r = rng(7);
  B.add(new THREE.CylinderGeometry(0.07, 0.11, 0.8, 5), 0x4a3220, M(0, 0.4, 0));
  const stufen = [[0.95, 1.2, 0.75], [0.75, 1.05, 1.35], [0.52, 0.9, 1.9], [0.3, 0.7, 2.4]];
  stufen.forEach(([rad, h, y], i) => B.add(new THREE.ConeGeometry(rad, h, 7), [0x2f5a32, 0x2a5130, 0x36633a], M(0, y, 0, i * 0.7), { r, jitter: 0.08 }));
  return B.geo();
}
function laubbaumGeo() {
  const B = new Bau(), r = rng(9);
  B.add(new THREE.CylinderGeometry(0.08, 0.13, 1.3, 6), 0x5a3e26, M(0, 0.65, 0));
  B.add(new THREE.CylinderGeometry(0.04, 0.06, 0.6, 5), 0x5a3e26, M(0.18, 1.25, 0, 0, 1, 1, 1, 0, -0.7));
  for (const [x, y, z, s] of [[0, 1.75, 0, 0.78], [0.42, 1.5, 0.15, 0.55], [-0.38, 1.55, -0.1, 0.6], [0.05, 2.2, -0.05, 0.55], [-0.1, 1.45, 0.4, 0.5]])
    B.add(new THREE.IcosahedronGeometry(1, 0), [0x4f8236, 0x5c9140, 0x467a30], M(x, y, z, r() * 3, s, s * 0.85, s), { r, jitter: 0.1 });
  return B.geo();
}
function toterBaumGeo() {
  const B = new Bau();
  B.add(new THREE.CylinderGeometry(0.05, 0.12, 1.9, 5), 0x3a302a, M(0, 0.95, 0, 0, 1, 1, 1, 0.05));
  for (const [y, a, l, t] of [[1.1, 0.3, 0.8, 0.9], [1.4, 2.4, 0.7, 0.8], [1.7, 4.2, 0.55, 0.7], [0.8, 5.2, 0.5, 1.1]])
    B.add(new THREE.CylinderGeometry(0.02, 0.045, l, 4), 0x3a302a, M(Math.sin(a) * l * 0.35, y + 0.2, Math.cos(a) * l * 0.35, a, 1, 1, 1, t));
  return B.geo();
}
function buschGeo() {
  const B = new Bau(), r = rng(11);
  for (const [x, y, z, s] of [[0, 0.25, 0, 0.42], [0.3, 0.2, 0.1, 0.3], [-0.28, 0.18, -0.05, 0.32], [0.05, 0.2, 0.3, 0.28]])
    B.add(new THREE.IcosahedronGeometry(1, 0), [0x4a7a32, 0x3f6d2c, 0x568a3a], M(x, y, z, r() * 3, s, s * 0.8, s), { r });
  return B.geo();
}
function grasGeo() {
  const pos = [], col = [];
  const unten = new THREE.Color(0x3d6428), oben = new THREE.Color(0x9cbf5a);
  for (let k = 0; k < 5; k++) {
    const a = k / 5 * Math.PI * 2 + 0.3, l = 0.22 + (k % 3) * 0.06, w = 0.035, nx = Math.cos(a), nz = Math.sin(a);
    const bx = nx * 0.04, bz = nz * 0.04, tx = nx * 0.14, tz = nz * 0.14;
    pos.push(bx - nz * w, 0, bz + nx * w, bx + nz * w, 0, bz - nx * w, tx, l, tz);
    col.push(unten.r, unten.g, unten.b, unten.r, unten.g, unten.b, oben.r, oben.g, oben.b);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  g.computeVertexNormals();
  return g;
}
function blumenGeo() {
  const B = new Bau();
  B.add(new THREE.OctahedronGeometry(0.05, 0), 0xffffff, M(0, 0.16, 0, 0, 1, 0.5, 1));
  B.add(new THREE.OctahedronGeometry(0.04, 0), 0xffffff, M(0.08, 0.12, 0.05, 0, 1, 0.5, 1));
  B.add(new THREE.CylinderGeometry(0.008, 0.008, 0.16, 3), 0x4a7a30, M(0, 0.08, 0));
  return B.geo();
}

function platziere(n, r, pruef, maxVersuche = n * 30) {
  const out = [];
  for (let v = 0; v < maxVersuche && out.length < n; v++) { const p = pruef(r); if (p) out.push(p); }
  return out;
}
function instanzen(geo, mat, liste, { cast = true, receive = true } = {}) {
  const im = new THREE.InstancedMesh(geo, mat, Math.max(1, liste.length));
  const m = new THREE.Matrix4(), c = new THREE.Color();
  liste.forEach((p, i) => {
    im.setMatrixAt(i, M(p.x, p.y, p.z, p.ry || 0, p.s, p.sy ?? p.s, p.sz ?? p.s, p.rx || 0, p.rz || 0));
    im.setColorAt(i, c.set(p.farbe ?? 0xffffff));
  });
  im.count = liste.length;
  im.castShadow = cast; im.receiveShadow = receive;
  im.computeBoundingSphere();
  return im;
}

/* ---------- Himmel ---------- */

function baueHimmel(sonneDir) {
  const mat = new THREE.ShaderMaterial({
    side: THREE.BackSide, depthWrite: false, fog: false,
    uniforms: { uSonne: { value: sonneDir.clone().normalize() } },
    vertexShader: 'varying vec3 vDir; void main(){ vDir = normalize(position); gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.0); gl_Position.z = gl_Position.w; }',
    fragmentShader: `varying vec3 vDir; uniform vec3 uSonne;
void main(){
  vec3 d = normalize(vDir); float y = d.y;
  float hinten = smoothstep(0.2, -0.9, d.z);
  vec3 zenit = mix(vec3(0.20,0.27,0.45), vec3(0.13,0.10,0.18), hinten);
  vec3 mitte = mix(vec3(0.62,0.62,0.72), vec3(0.42,0.24,0.26), hinten);
  vec3 horiz = mix(vec3(1.0,0.78,0.55), vec3(0.85,0.36,0.22), hinten);
  vec3 c = mix(horiz, mitte, smoothstep(0.0, 0.18, y));
  c = mix(c, zenit, smoothstep(0.18, 0.75, y));
  c = mix(c, vec3(0.38,0.30,0.32), smoothstep(0.0, -0.2, y));
  float s = max(dot(d, uSonne), 0.0);
  c += vec3(1.0,0.75,0.45) * pow(s, 9.0) * 0.45 + vec3(1.0,0.9,0.7) * smoothstep(0.9975, 0.999, s);
  // Glutschein hinter den Bergen
  c += vec3(0.55,0.12,0.04) * hinten * exp(-abs(y - 0.03) * 9.0) * 0.8;
  gl_FragColor = vec4(c, 1.0);
  #include <colorspace_fragment>
}`,
  });
  const m = new THREE.Mesh(new THREE.SphereGeometry(450, 32, 16), mat);
  m.frustumCulled = false; m.renderOrder = -10;
  return m;
}

/* ---------- Hauptfunktion ---------- */

export function erzeugeUmgebung(renderer) {
  const szene = new THREE.Scene();
  const r = rng(2024);
  if (renderer) {
    renderer.shadowMap.enabled = true; renderer.shadowMap.type = THREE.PCFShadowMap;
    renderer.toneMapping = THREE.ACESFilmicToneMapping; renderer.toneMappingExposure = 1.08;
    renderer.outputColorSpace = THREE.SRGBColorSpace;
  }
  const nebelFarbe = new THREE.Color(0x8f777a);
  szene.fog = new THREE.Fog(nebelFarbe, 45, 175);
  szene.background = nebelFarbe;

  // Licht: tiefe warme Sonne von rechts vorn, kühles Himmelslicht
  const sonne = new THREE.DirectionalLight(0xffd0a0, 2.7);
  const sonnePos = new THREE.Vector3(20, 17, 9);
  sonne.position.copy(sonnePos).add(new THREE.Vector3(0, 0, -6)); sonne.target.position.set(0, 0, -6);
  sonne.castShadow = true;
  sonne.shadow.mapSize.set(2048, 2048);
  Object.assign(sonne.shadow.camera, { left: -27, right: 27, top: 27, bottom: -27, near: 1, far: 90 });
  sonne.position.copy(sonne.target.position).addScaledVector(sonnePos.clone().normalize(), 40);
  sonne.shadow.bias = -0.0006; sonne.shadow.normalBias = 0.03;
  szene.add(sonne, sonne.target);
  szene.add(new THREE.HemisphereLight(0xb0bfe6, 0x5a4a38, 1.35));
  szene.add(baueHimmel(sonnePos));

  // Gelände, Weg, Wasser
  szene.add(baueGelaende());
  szene.add(baueWeg(r));

  const fest = new Bau();
  bauePlaetze(fest, r);
  const bruecke = baueBruecke(fest, r);
  baueZaun(fest, r, [[8.4, 7.6], [12.2, 7.2], [12.6, 11.6], [8.8, 11.9], [8.4, 9.5]]);
  baueZaun(fest, r, [[-12.5, 6.5], [-8.6, 6.9], [-8.2, 10.8]]);
  // kleines Feld im Tal (rechts vorn) und Heuballen
  for (let z = 7.9; z < 11.4; z += 0.42) fest.box(3.4, 0.18, 0.24, [0xc9a845, 0xd4b553, 0xb89a3e], M(10.5, gelaende(10.5, z).h + 0.06, z, 0.05), { r, jitter: 0.12 });
  for (const [x, z] of [[-10.4, 8.6], [-11.4, 9.6], [-9.8, 10.0]]) {
    const y = gelaende(x, z).h;
    fest.add(new THREE.CylinderGeometry(0.32, 0.36, 0.42, 9), [0xc9a845, 0xb8973c], M(x, y + 0.2, z, 0, 1, 1, 1, Math.PI / 2), { r });
  }
  // Pfützen-Ränder (dunkler Matsch) werden mit dem Wasser gebaut

  // Bach + Pfützen (ein Mesh, Textur fließt)
  const wTex = wasserTextur();
  const wGeos = [];
  {
    const pos = [], uv = [], breite = 1.45;
    let u = 0, prev = null;
    for (let x = -60; x <= 60; x += 0.5) {
      const z = bachZ(x), dz = (bachZ(x + 0.01) - z) / 0.01, l = Math.hypot(1, dz), nx = -dz / l, nz = 1 / l;
      if (prev) {
        u += Math.hypot(x - prev[0], z - prev[1]) / 2.2;
        const a = [prev[0] + prev[2] * breite / 2, prev[1] + prev[3] * breite / 2], b = [prev[0] - prev[2] * breite / 2, prev[1] - prev[3] * breite / 2];
        const c = [x + nx * breite / 2, z + nz * breite / 2], d = [x - nx * breite / 2, z - nz * breite / 2];
        const u0 = u - Math.hypot(x - prev[0], z - prev[1]) / 2.2;
        pos.push(a[0], -0.3, a[1], b[0], -0.3, b[1], c[0], -0.3, c[1], c[0], -0.3, c[1], b[0], -0.3, b[1], d[0], -0.3, d[1]);
        uv.push(u0, 1, u0, 0, u, 1, u, 1, u0, 0, u, 0);
      }
      prev = [x, z, nx, nz];
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
    g.computeVertexNormals(); wGeos.push(g);
  }
  const pfuetzen = [];
  for (const t of [0.16, 0.33, 0.47, 0.62, 0.78]) {
    const [x, z] = PFAD[Math.floor(t * (PFAD.length - 1))];
    if (bachAbstand(x, z) < 3 || platzAbstand(x, z) < 1.5) continue;
    const g = new THREE.CircleGeometry(1, 9); g.deleteAttribute('uv');
    const uvA = new Float32Array(g.attributes.position.count * 2).fill(0.03); g.setAttribute('uv', new THREE.BufferAttribute(uvA, 2));
    const px = x + (r() - 0.5) * 0.5, pz = z + (r() - 0.5) * 0.5, pr = r() * 3, sx = 0.22 + r() * 0.14, sz = 0.14 + r() * 0.08;
    g.applyMatrix4(M(px, 0.024, pz, pr, sx, sz, 1, -Math.PI / 2));
    fest.add(new THREE.CircleGeometry(1, 9), 0x4a3828, M(px, 0.018, pz, pr, sx + 0.12, sz + 0.1, 1, -Math.PI / 2), { jitter: 0 });
    // Circle liegt in xy → nach Rotation um x: in xz. Skalierung passiert vorher (lokal x,y)
    wGeos.push(g.toNonIndexed());
    pfuetzen.push([x, z]);
  }
  const wasser = new THREE.Mesh(mergeGeometries(wGeos.map(g => { const h = g.index ? g.toNonIndexed() : g; for (const k of Object.keys(h.attributes)) if (!['position', 'uv'].includes(k)) h.deleteAttribute(k); h.computeVertexNormals(); return h; })),
    new THREE.MeshStandardMaterial({ map: wTex, color: 0x8fb0b0, roughness: 0.12, metalness: 0.15, transparent: true, opacity: 0.88, emissive: 0x12282a, emissiveIntensity: 0.6, side: THREE.DoubleSide, polygonOffset: true, polygonOffsetFactor: -3, polygonOffsetUnits: -6 }));
  wasser.receiveShadow = true;
  szene.add(wasser);
  szene.add(fest.mesh(vc()));

  // Natur: Platzierung abseits von Weg, Plätzen, Bach, Burg und Lager
  const frei = (x, z, { weg = HW + 1.2, platz = 2.0, bach = 1.5, burg = true, lager = true } = {}) => {
    if (wegAbstand(x, z) < weg || platzAbstand(x, z) < platz || bachAbstand(x, z) < bach) return false;
    if (burg && z > TOR.z - 2.2 && z < TOR.z + 3 && x > -17 && x < 21) return false;
    if (lager && (Math.hypot(x - EINGANG.x, z - EINGANG.z - 3) < 6.5 || Math.hypot(x - EINGANG.x, z - EINGANG.z) < 5)) return false;
    if (Math.hypot(x - TOR.x, z - TOR.z) < 5) return false;
    if (Math.hypot(x - RUINE.x, z - RUINE.z) < 4) return false;
    if (x > 8 && x < 13 && z > 7 && z < 12.2) return false; // Feld
    return true;
  };
  // Waldstücke: Zentren
  const nadel = [], laub = [], tot = [], busch = [], felsen = [], gras = [], blumen = [];
  const wald = [[-12, -14, 3.5, 'n'], [-13.5, -3, 3, 'n'], [12.5, -9, 3.2, 'n'], [13, 1, 2.8, 'm'], [-12.5, 11.5, 2.5, 'l'], [14, 9.5, 2.2, 'l'],
    [2, -24, 3.5, 'n'], [9, -24, 4, 'n'], [-15, -22, 3, 'n'], [16, -18, 4, 'n'], [-3.8, 10.8, 1.3, 'l'], [0, -2.8, 1.2, 'l'], [7.8, -1.5, 1.3, 'l'],
    [-8.5, -12, 1.6, 'n'], [6.5, -19.5, 1.8, 'n'], [-17, 4, 4, 'n'], [18, -2, 4, 'n'], [-18, -10, 4, 'n'], [17, -28, 6, 'n'], [-17, -30, 6, 'n'],
    [-9.5, 14, 2, 'l'], [16, 13.5, 2, 'l'], [-20, 16, 4, 'l'], [22, 18, 4, 'l']];
  for (const [cx, cz, rad, art] of wald) {
    const n = Math.round(rad * rad * 1.1);
    for (let k = 0, ok = 0; k < n * 4 && ok < n; k++) {
      const a = r() * 6.28, d = Math.sqrt(r()) * rad, x = cx + Math.cos(a) * d, z = cz + Math.sin(a) * d;
      if (!frei(x, z)) continue;
      const g = gelaende(x, z); if (g.h > 13) continue;
      const nadelbaum = art === 'n' || (art === 'm' && r() < 0.5);
      const s = (nadelbaum ? 0.95 : 0.85) + r() * 0.55;
      const p = { x, y: g.h - 0.05, z, ry: r() * 6.28, s, sy: s * (0.85 + r() * 0.3), farbe: new THREE.Color(1, 1, 1).offsetHSL((r() - 0.5) * 0.04, (r() - 0.5) * 0.1, (r() - 0.5) * 0.14).getHex() };
      (nadelbaum ? nadel : laub).push(p); ok++;
    }
  }
  // einzelne Bäume, Büsche
  platziere(60, r, rr => {
    const x = -14 + rr() * 29, z = -24 + rr() * 37; if (!frei(x, z, { weg: HW + 1.6, platz: 2.3 })) return null;
    const s = 0.8 + rr() * 0.5, lb = z > -8 && rr() < 0.7;
    (lb ? laub : nadel).push({ x, y: gelaende(x, z).h - 0.05, z, ry: rr() * 6, s, sy: s, farbe: new THREE.Color(1, 1, 1).offsetHSL(0, 0, (rr() - 0.5) * 0.12).getHex() });
    return 1;
  });
  // ferne Hänge: viele Nadelbäume als Silhouette
  platziere(200, r, rr => {
    const x = (rr() - 0.5) * 80, z = -60 + rr() * 85;
    if (Math.abs(x) < 13 && z > -26) return null;
    if (!frei(x, z, { weg: 3, platz: 2.5 })) return null;
    const h = gelaende(x, z).h; if (h > 9 || h < 0.5 || z < -30) return null;
    if (fbm(x * 0.1, z * 0.1, 91, 2) < -0.05) return null;
    const s = 1 + rr() * 0.7;
    nadel.push({ x, y: h - 0.1, z, ry: rr() * 6, s, sy: s * 1.1, farbe: new THREE.Color(1, 1, 1).offsetHSL(0, -0.05, -0.05 - rr() * 0.12).getHex() });
    return 1;
  });
  // tote Bäume beim Lager und an den hinteren Hängen
  platziere(26, r, rr => {
    const x = EINGANG.x + (rr() - 0.5) * 18, z = -27 + rr() * 12;
    if (!frei(x, z, { lager: false, weg: HW + 1.3 }) || Math.hypot(x - EINGANG.x, z - EINGANG.z - 3.8) < 5) return null;
    const s = 0.8 + rr() * 0.6;
    tot.push({ x, y: gelaende(x, z).h - 0.05, z, ry: rr() * 6, s, rx: (rr() - 0.5) * 0.2 }); return 1;
  });
  platziere(110, r, rr => {
    const x = -14 + rr() * 29, z = -26 + rr() * 42; if (!frei(x, z, { weg: HW + 0.8, platz: 1.7 })) return null;
    const s = 0.65 + rr() * 0.7;
    busch.push({ x, y: gelaende(x, z).h - 0.04, z, ry: rr() * 6, s, sy: s * 0.9, farbe: new THREE.Color(1, 1, 1).offsetHSL((rr() - 0.5) * 0.05, 0, (rr() - 0.5) * 0.15).getHex() });
    return 1;
  });
  // Felsen: große Brocken, kleine Steine am Wegrand
  platziere(70, r, rr => {
    const x = -15 + rr() * 31, z = -30 + rr() * 44; if (!frei(x, z, { weg: HW + 1.0, platz: 1.9, bach: 1.0 })) return null;
    const s = 0.22 + rr() * rr() * 0.75, hinten = z < -16;
    felsen.push({ x, y: gelaende(x, z).h + s * 0.15, z, ry: rr() * 6, s, sy: s * (0.55 + rr() * 0.4), sz: s * (0.8 + rr() * 0.4), farbe: hinten ? 0x8a8484 : 0xc8c4bc });
    return 1;
  });
  for (let i = 3; i < PFAD.length - 30; i += 1) {
    if (r() > 0.55) continue;
    const [x, z] = PFAD[i], B2 = PFAD[i + 1], tx = B2[0] - x, tz = B2[1] - z, l = Math.hypot(tx, tz) || 1, s = r() < 0.5 ? -1 : 1;
    const off = HW + 0.05 + r() * 0.45, px = x - tz / l * off * s, pz = z + tx / l * off * s;
    if (bachAbstand(px, pz) < 1.4 || platzAbstand(px, pz) < 1.3) continue;
    const sc = 0.07 + r() * 0.12;
    felsen.push({ x: px, y: gelaende(px, pz).h + 0.01, z: pz, ry: r() * 6, s: sc, sy: sc * 0.6, farbe: 0xb8b2a6 });
  }
  // Bachsteine
  for (let x = -16; x < 17; x += 0.5) {
    if (r() > 0.6) continue;
    const s = r() < 0.5 ? 1 : -1, px = x, pz = bachZ(x) + s * (0.75 + r() * 0.4);
    if (wegAbstand(px, pz) < HW + 1) continue;
    const sc = 0.1 + r() * 0.18; felsen.push({ x: px, y: gelaende(px, pz).h + 0.03, z: pz, ry: r() * 6, s: sc, sy: sc * 0.6, farbe: 0xa09a90 });
  }
  // Gras und Blumen
  platziere(4200, r, rr => {
    const x = -15 + rr() * 31, z = -27 + rr() * 45;
    const g = gelaende(x, z);
    if (g.dW < HW + 0.15 || g.dP < 1.25 || g.dB < 1.0 || g.h > 5) return null;
    if (z > TOR.z - 0.3 && z < TOR.z + 1.3 && x > -16 && x < 20) return null;
    const s = 0.55 + rr() * 0.5;
    const hinten = sstep(-8, -22, z);
    const farbe = new THREE.Color(1, 1, 1).lerp(_c.set(0xc8b88a), hinten * 0.6 + (fbm(x * 0.07 + 9, z * 0.07, 52, 2) > 0.2 ? 0.4 : 0)).offsetHSL(0, 0, (rr() - 0.5) * 0.2);
    gras.push({ x, y: g.h - 0.02, z, ry: rr() * 6, s, sy: s * (0.8 + rr() * 0.6), farbe: farbe.getHex() });
    return 1;
  });
  const BLUMENFARBEN = [0xf2efe6, 0xf3d24a, 0xb48ad8, 0xe86a5a, 0xf2efe6];
  platziere(380, r, rr => {
    const x = -14 + rr() * 29, z = -6 + rr() * 23;
    const g = gelaende(x, z);
    if (g.dW < HW + 0.4 || g.dP < 1.4 || g.dB < 1.4 || !frei(x, z, { weg: HW + 0.4, platz: 1.4, bach: 1.4 })) return null;
    if (fbm(x * 0.25, z * 0.25, 77, 2) < 0.05) return null;
    blumen.push({ x, y: g.h - 0.02, z, ry: rr() * 6, s: 0.8 + rr() * 0.6, farbe: BLUMENFARBEN[Math.floor(rr() * BLUMENFARBEN.length)] });
    return 1;
  });

  const nadelMat = windMaterial(vc(), 0.012, 0.9, 'n'), laubMat = windMaterial(vc(), 0.02, 1.0, 'l');
  szene.add(instanzen(nadelbaumGeo(), nadelMat, nadel));
  szene.add(instanzen(laubbaumGeo(), laubMat, laub));
  szene.add(instanzen(toterBaumGeo(), vc(), tot));
  szene.add(instanzen(buschGeo(), windMaterial(vc(), 0.05, 0.1, 'b'), busch));
  szene.add(instanzen(new Bau().add(felsGeo(3, 1, 0.25), [0x8f8a82, 0x7d786f, 0x9a958b], null, { r, jitter: 0.08 }).geo(), vc(), felsen));
  szene.add(instanzen(grasGeo(), windMaterial(vc({ side: THREE.DoubleSide }), 0.35, 0.0, 'g'), gras, { cast: false }));
  szene.add(instanzen(blumenGeo(), windMaterial(vc(), 0.3, 0.0, 'f'), blumen, { cast: false }));

  // Asche/Glut-Partikel hinten
  const ASCHE = 260, aPos = new Float32Array(ASCHE * 3), aCol = new Float32Array(ASCHE * 3), aSeed = [];
  for (let i = 0; i < ASCHE; i++) {
    const x = -16 + r() * 28, z = -34 + r() * 18, y = r() * 10;
    aPos.set([x, y, z], i * 3); aSeed.push([x, z, r() * 6, 0.25 + r() * 0.5]);
    _c.set(r() < 0.45 ? 0xff7a2a : 0x7a6e6a); aCol.set([_c.r, _c.g, _c.b], i * 3);
  }
  const aGeo = new THREE.BufferGeometry(); aGeo.setAttribute('position', new THREE.BufferAttribute(aPos, 3)); aGeo.setAttribute('color', new THREE.BufferAttribute(aCol, 3));
  const asche = new THREE.Points(aGeo, new THREE.PointsMaterial({ size: 0.07, vertexColors: true, transparent: true, opacity: 0.85, depthWrite: false }));
  asche.frustumCulled = false; szene.add(asche);

  // Wolken: ziehende Low-Poly-Wolken
  const wolkenGeo = (() => { const B = new Bau(), rr = rng(3); for (const [x, y, z, s] of [[0, 0, 0, 2.2], [2.2, -0.3, 0.4, 1.6], [-2.1, -0.4, -0.2, 1.7], [0.8, 0.8, -0.3, 1.5], [-0.9, 0.5, 0.6, 1.3], [3.6, -0.6, 0, 1.0]]) B.add(new THREE.IcosahedronGeometry(1, 0), [0xffffff, 0xf2eaea], M(x, y, z, rr() * 3, s, s * 0.6, s * 0.85), { r: rr }); return B.geo(); })();
  const WOLKEN = 11, wolken = new THREE.InstancedMesh(wolkenGeo, vc({ emissive: 0x3a2a2e, roughness: 1 }), WOLKEN), wolkenDaten = [];
  for (let i = 0; i < WOLKEN; i++) {
    wolkenDaten.push({ x: (r() - 0.5) * 140, y: 20 + r() * 14, z: -110 + r() * 105, s: 1.3 + r() * 1.6, v: 0.6 + r() * 0.8, ry: r() * 6 });
    const hinten = sstep(-20, -90, wolkenDaten[i].z);
    wolken.setColorAt(i, new THREE.Color(0xf0dcd6).lerp(_c.set(0x8a6a6e), hinten * 0.8));
  }
  wolken.frustumCulled = false; szene.add(wolken);

  // Vögel / Krähen kreisen über dem Lager, ein Schwarm über der Wiese
  const vogelGeo = new THREE.BufferGeometry();
  vogelGeo.setAttribute('position', new THREE.Float32BufferAttribute([
    0, 0, 0.12, -0.03, 0, -0.1, 0.03, 0, -0.1,
    0, 0, 0.05, -0.32, 0.03, -0.04, 0, 0, -0.07,
    0, 0, 0.05, 0, 0, -0.07, 0.32, 0.03, -0.04], 3));
  vogelGeo.computeVertexNormals();
  const vogelMat = new THREE.MeshStandardMaterial({ color: 0x1c1616, side: THREE.DoubleSide, flatShading: true, roughness: 1 });
  vogelMat.onBeforeCompile = sh => {
    sh.uniforms.uZeit = ZEIT;
    sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nuniform float uZeit;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\ntransformed.y += sin(uZeit * 9.0 + float(gl_InstanceID) * 1.9) * abs(position.x) * 0.9;');
  };
  vogelMat.customProgramCacheKey = () => 'vogel';
  const VOEGEL = 14, voegel = new THREE.InstancedMesh(vogelGeo, vogelMat, VOEGEL), vogelDaten = [];
  for (let i = 0; i < VOEGEL; i++) {
    const krähe = i < 8;
    vogelDaten.push(krähe ? { cx: EINGANG.x + 1, cz: EINGANG.z + 3, y: 6 + r() * 3, rad: 3 + r() * 3, v: (0.35 + r() * 0.25) * (r() < 0.3 ? -1 : 1), ph: r() * 6, s: 1.6 + r() * 0.5 }
      : { cx: -2 + r() * 6, cz: 2 + r() * 6, y: 8 + r() * 2, rad: 9 + r() * 4, v: 0.18 + r() * 0.05, ph: 1 + r() * 0.5, s: 0.8 + r() * 0.2 });
  }
  voegel.frustumCulled = false; voegel.castShadow = false; szene.add(voegel);

  // Bauten (Burgtor, Ork-Lager, Ruine) vom Agenten Bauten; bis dahin einfache Ersatzform
  let bauten = null;
  const ersatz = ersatzBauten(); szene.add(ersatz.gruppe);
  import('./umgebung-bauten.js').then(mod => {
    const b = mod.erzeugeBauten();
    if (!b || !b.gruppe) throw new Error('erzeugeBauten lieferte nichts');
    szene.remove(ersatz.gruppe); szene.add(b.gruppe); bauten = b;
  }).catch(e => console.info('Umgebung: Bauten noch nicht verfügbar, nutze Ersatz –', e.message));

  // ---------- Update ----------
  let zeit = 0;
  const dm = new THREE.Matrix4(), q = new THREE.Quaternion(), v3 = new THREE.Vector3(), sc = new THREE.Vector3(), eu = new THREE.Euler();
  function update(dt) {
    dt = Math.min(dt, 0.1); zeit += dt; ZEIT.value = zeit;
    bauten?.update?.(dt);
    wTex.offset.x -= dt * 0.22;
    // Asche
    const a = aGeo.attributes.position.array;
    for (let i = 0; i < ASCHE; i++) {
      const [x0, z0, ph, sp] = aSeed[i];
      let y = a[i * 3 + 1] + dt * sp; if (y > 11) y = 0;
      a[i * 3] = x0 + Math.sin(zeit * 0.4 + ph) * 1.2 + y * 0.35; a[i * 3 + 1] = y; a[i * 3 + 2] = z0 + Math.cos(zeit * 0.3 + ph) * 0.8;
    }
    aGeo.attributes.position.needsUpdate = true;
    // Wolken
    for (let i = 0; i < WOLKEN; i++) {
      const w = wolkenDaten[i]; w.x += dt * w.v; if (w.x > 80) w.x = -80;
      dm.compose(v3.set(w.x, w.y, w.z), q.setFromEuler(eu.set(0, w.ry, 0)), sc.set(w.s, w.s, w.s)); wolken.setMatrixAt(i, dm);
    }
    wolken.instanceMatrix.needsUpdate = true;
    // Vögel
    for (let i = 0; i < VOEGEL; i++) {
      const b = vogelDaten[i], ang = b.ph + zeit * b.v;
      const x = b.cx + Math.cos(ang) * b.rad, z = b.cz + Math.sin(ang) * b.rad, y = b.y + Math.sin(zeit * 0.7 + i) * 0.4;
      const dir = Math.atan2(-Math.sin(ang) * Math.sign(b.v), Math.cos(ang) * Math.sign(b.v));
      dm.compose(v3.set(x, y, z), q.setFromEuler(eu.set(0, dir, Math.sign(b.v) * 0.25)), sc.setScalar(b.s)); voegel.setMatrixAt(i, dm);
    }
    voegel.instanceMatrix.needsUpdate = true;
  }
  update(0.016);

  function bodenHoehe(x, z) {
    if (wegAbstand(x, z) < HW + 0.15 || platzAbstand(x, z) < 1.25) return 0;
    return gelaende(x, z).h;
  }

  return {
    szene, update, bodenHoehe,
    kameraStart: { position: new THREE.Vector3(0.5, 27, 26), ziel: new THREE.Vector3(0, 0, -7.5), fov: 50 },
    info: { bruecke, pfuetzen },
  };
}
