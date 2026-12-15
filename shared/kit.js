// Baukasten: Materialien, Zufall, Grundformen, Effekte, Requisiten und Mesh-Zusammenführung.
// Maßstab für alle Modelle: 1 Einheit ≈ 2 m. Eine Tür ist ca. 1 Einheit hoch, eine Figur 0,9.
import * as THREE from 'three';
import { rigFigure, liteIdle, muzzleMark, effectsFor } from './anim.js';

/* ---------- Materialien & Zufall ---------- */

const matCache = new Map();
export function mat(color, opts = {}) {
  const key = color + JSON.stringify(opts);
  if (!matCache.has(key)) matCache.set(key, new THREE.MeshStandardMaterial({ color, flatShading: true, roughness: 0.85, metalness: 0, ...opts }));
  return matCache.get(key);
}
export const glow = (c = 0xffb347, i = 1.6) => new THREE.MeshStandardMaterial({ color: c, emissive: c, emissiveIntensity: i, flatShading: true });
export const vcMat = (opts = {}) => new THREE.MeshStandardMaterial({ vertexColors: true, flatShading: true, roughness: 0.85, ...opts });

export function rng(seed) {
  let s = seed >>> 0;
  return () => { s = (s + 0x6D2B79F5) >>> 0; let t = s; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
}
function hash(x, y, seed) {
  let h = x * 374761393 + y * 668265263 + seed * 144269504;
  h = (h ^ (h >>> 13)) * 1274126177;
  return ((h ^ (h >>> 16)) >>> 0) / 4294967295;
}
function vnoise(x, y, seed) {
  const xi = Math.floor(x), yi = Math.floor(y), xf = x - xi, yf = y - yi;
  const u = xf * xf * (3 - 2 * xf), v = yf * yf * (3 - 2 * yf);
  const a = hash(xi, yi, seed), b = hash(xi + 1, yi, seed), c = hash(xi, yi + 1, seed), d = hash(xi + 1, yi + 1, seed);
  return (a + (b - a) * u) + (c - a) * v * (1 - u) + (d - b) * u * v;
}
export function fbm(x, y, seed = 1, oct = 4) {
  let s = 0, a = 0.5, f = 1;
  for (let i = 0; i < oct; i++) { s += a * (vnoise(x * f, y * f, seed + i * 17) * 2 - 1); a *= 0.5; f *= 2; }
  return s;
}
export const tint = (hex, r, amt = 0.12) => new THREE.Color(hex).offsetHSL(0, 0, (r() - 0.5) * amt).getHex();

export const W = {
  dark: 0x4a2f1a, mid: 0x7a5230, light: 0xa0703f, pale: 0xc29a66, stone: 0x8f8a80, stone2: 0x6e6a63, stone3: 0xb0aa9c,
  plaster: 0xe8dcc0, straw: 0xd6b25c, straw2: 0xb38d3e, red: 0xa3302a, roof: 0xa8402e, iron: 0x2f2f33, gold: 0xe8b83a,
  rope: 0xc9b38a, copper: 0xc27a3e, teal: 0x3c6f6a, cloth: 0xe9dcc0, skin: 0xe0a77a, rum: 0x6e3414,
};

/* ---------- Grundformen ---------- */

export function mesh(geo, m) {
  const o = new THREE.Mesh(geo, typeof m === 'number' ? mat(m) : m);
  o.castShadow = true; o.receiveShadow = true;
  return o;
}
export function box(w, h, d, m, x = 0, y = 0, z = 0) { const o = mesh(new THREE.BoxGeometry(w, h, d), m); o.position.set(x, y, z); return o; }
export function cyl(rt, rb, h, m, seg = 8, x = 0, y = 0, z = 0) { const o = mesh(new THREE.CylinderGeometry(rt, rb, h, seg), m); o.position.set(x, y, z); return o; }
// Balken zwischen zwei Punkten
export function beamBetween(a, b, t, m) {
  const d = b.clone().sub(a), o = box(t, d.length(), t, m);
  o.position.copy(a).addScaledVector(d, 0.5);
  o.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), d.normalize());
  return o;
}
export function rope(points, r = 0.015, m = W.rope) {
  return mesh(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(points), Math.max(4, points.length * 4), r, 4), m);
}

/* ---------- Effekte ---------- */

export function smoke(n = 9, height = 2.2, size = 0.18) {
  const g = new THREE.Group(); g.userData.noBounds = true;
  const puffs = [];
  for (let i = 0; i < n; i++) {
    const m = new THREE.MeshStandardMaterial({ color: 0xdedad4, transparent: true, opacity: 0.6, flatShading: true, depthWrite: false });
    const p = new THREE.Mesh(new THREE.IcosahedronGeometry(size, 0), m); g.add(p); puffs.push(p);
  }
  g.userData.update = t => puffs.forEach((p, i) => {
    const k = (t * 0.28 + i / n) % 1;
    p.position.set(Math.sin(k * 5 + i) * 0.12 + k * 0.4, k * height, Math.cos(k * 4 + i) * 0.1);
    p.scale.setScalar(0.5 + k * 2.2); p.material.opacity = 0.55 * (1 - k); p.rotation.set(k * 3, i, k * 2);
  });
  return g;
}

export function lantern(x = 0, y = 0, z = 0, s = 0.8) {
  const g = new THREE.Group(); g.position.set(x, y, z); g.scale.setScalar(s);
  g.add(box(0.22, 0.04, 0.22, W.iron, 0, 0.17, 0)); g.add(box(0.26, 0.04, 0.26, W.iron, 0, -0.15, 0));
  const glass = new THREE.Mesh(new THREE.BoxGeometry(0.18, 0.28, 0.18), glow(0xffc35a, 2)); g.add(glass);
  for (const [a, b] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) g.add(box(0.03, 0.32, 0.03, W.iron, a * 0.1, 0, b * 0.1));
  const cap = mesh(new THREE.ConeGeometry(0.17, 0.14, 4), W.iron); cap.position.y = 0.25; cap.rotation.y = Math.PI / 4; g.add(cap);
  g.userData.update = t => { glass.material.emissiveIntensity = 1.6 + Math.sin(t * 13 + x) * 0.25 + Math.sin(t * 7.3) * 0.2; };
  return g;
}

export function fire(x = 0, y = 0, z = 0, s = 1) {
  const g = new THREE.Group(); g.position.set(x, y, z); g.scale.setScalar(s);
  const outer = mesh(new THREE.ConeGeometry(0.13, 0.4, 6), glow(0xff8a2a, 2.2)); outer.position.y = 0.2; outer.castShadow = false; g.add(outer);
  const core = mesh(new THREE.ConeGeometry(0.07, 0.25, 6), glow(0xffe07a, 2.5)); core.position.y = 0.14; core.castShadow = false; g.add(core);
  g.userData.update = t => { const k = 1 + Math.sin(t * 15 + x * 3) * 0.15; outer.scale.set(k, 1.2 - k * 0.2 + Math.sin(t * 9 + z) * 0.1, k); outer.rotation.y = t * 3; };
  return g;
}

/* ---------- Echtes Feuer: Flammenzungen, Funken, Glut ---------- */
// Alle Feuer teilen sich drei Materialien; Flackern und Funkenflug laufen im Vertex-Shader (kein JavaScript je Flamme).
const FIRE_T = { value: 0 };
const fireMats = {};
function fireMat(kind) {
  if (fireMats[kind]) return fireMats[kind];
  const m = new THREE.MeshBasicMaterial({ vertexColors: true, transparent: true, depthWrite: false, side: THREE.DoubleSide,
    blending: kind === 'add' ? THREE.AdditiveBlending : THREE.NormalBlending, toneMapped: false });
  m.onBeforeCompile = sh => {
    sh.uniforms.uFireT = FIRE_T;
    sh.vertexShader = sh.vertexShader
      .replace('#include <common>', '#include <common>\nuniform float uFireT;\nattribute vec4 fl;\nvarying float vFade;')
      .replace('#include <begin_vertex>', `vec3 transformed = vec3(position); vFade = 1.0;
float ph = fl.x, s = fl.y, amp = fl.z, t = uFireT;
if (fl.w < 0.5) {            // Flammenzunge: Spitze schlägt seitlich aus und zuckt in die Höhe
  float s2 = s * s;
  transformed.x += (sin(t * 8.3 + ph + s * 4.0) * 0.6 + sin(t * 13.1 + ph * 2.3) * 0.4) * amp * s2;
  transformed.z += (cos(t * 7.1 + ph * 1.7 + s * 3.0) * 0.6 + sin(t * 11.7 + ph) * 0.4) * amp * s2;
  transformed.y += (0.55 * sin(t * 10.0 + ph * 3.1) + 0.3 * sin(t * 17.0 + ph)) * amp * 1.4 * s;
} else if (fl.w < 1.5) {     // Funke: steigt auf, treibt ab, verglüht
  float k = fract(t * amp + ph);
  transformed.y += k * s;
  transformed.x += sin(ph * 12.9 + k * 5.0) * 0.3 * s * k;
  transformed.z += cos(ph * 7.3 + k * 4.0) * 0.3 * s * k;
  vFade = (1.0 - k) * smoothstep(0.0, 0.08, k);
} else {                     // Lichtschein am Boden flackert
  vFade = 0.8 + 0.12 * sin(t * 9.0 + ph) + 0.08 * sin(t * 23.0);
}`);
    sh.fragmentShader = sh.fragmentShader
      .replace('#include <common>', '#include <common>\nvarying float vFade;')
      .replace('#include <color_fragment>', '#include <color_fragment>\ndiffuseColor.a *= vFade;');
  };
  m.customProgramCacheKey = () => 'fire-' + kind;
  return (fireMats[kind] = m);
}
let emberMat;
const emberMaterial = () => emberMat ||= new THREE.MeshStandardMaterial({ color: 0x3a1a0c, emissive: 0xff5a14, emissiveIntensity: 1.6, flatShading: true, roughness: 1 });

class FireGeo {
  constructor() { this.p = []; this.c = []; this.f = []; }
  v(x, y, z, c, f) { this.p.push(x, y, z); this.c.push(...c); this.f.push(...f); }
  geo() {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(this.p, 3));
    g.setAttribute('color', new THREE.Float32BufferAttribute(this.c, 4));
    g.setAttribute('fl', new THREE.Float32BufferAttribute(this.f, 4));
    g.computeBoundingSphere(); g.boundingSphere.radius *= 1.4;
    return g;
  }
}
// Eine Flammenzunge: unten bauchig, oben spitz, leicht gebogen; Farbe je Ring (unten → Spitze)
function tongue(B, x, z, h, r, lean, ph, amp, cols, sides = 5) {
  const rings = 4, pts = [];
  for (let i = 0; i <= rings; i++) {
    const s = i / rings, rad = i === rings ? 0 : r * Math.pow(Math.sin(Math.PI * (0.18 + s * 0.82)), 0.9) * (1 - s * 0.35);
    const cx = x + lean.x * s * s * h, cz = z + lean.z * s * s * h, y = s * h, ring = [];
    for (let k = 0; k < sides; k++) {
      const a = k / sides * Math.PI * 2 + ph + s * 1.2;
      ring.push([cx + Math.cos(a) * rad, y, cz + Math.sin(a) * rad * 0.85]);
    }
    pts.push({ s, ring, c: cols(s) });
  }
  for (let i = 0; i < rings; i++) for (let k = 0; k < sides; k++) {
    const A = pts[i], Bp = pts[i + 1], k1 = (k + 1) % sides;
    const put = (P, kk) => B.v(...P.ring[kk], P.c, [ph, P.s, amp, 0]);
    put(A, k); put(A, k1); put(Bp, k1);
    put(A, k); put(Bp, k1); put(Bp, k);
  }
}
const lerp4 = (a, b, t) => a.map((v, i) => v + (b[i] - v) * t);
/**
 * Lagerfeuer-/Fackelflammen. opts: outer/inner [Anzahl, Höhe, Radius], spread (Abstand der Zungen von der Mitte),
 * sparks [Anzahl, Steighöhe], glow (Radius des Lichtscheins am Boden, 0 = keiner), seed.
 */
export function flames({ outer = [5, 0.5, 0.08], inner = [3, 0.3, 0.05], spread = 0.08, sparks = [8, 1], glow: glowR = 0, seed = 1 } = {}) {
  const r = rng(seed), O = new FireGeo(), I = new FireGeo(), A = new FireGeo();
  const RED = [0.8, 0.12, 0.03, 0], ORG = [1.0, 0.45, 0.06, 0.95], DEEP = [0.92, 0.24, 0.04, 0.9];
  const YEL = [1.0, 0.8, 0.22, 0.95], WHITE = [1.0, 0.95, 0.7, 1], GOLD = [1.0, 0.6, 0.1, 0.1];
  const outerCol = s => s < 0.45 ? lerp4(DEEP, ORG, s / 0.45) : lerp4(ORG, RED, (s - 0.45) / 0.55);
  const innerCol = s => s < 0.35 ? lerp4(WHITE, YEL, s / 0.35) : lerp4(YEL, GOLD, (s - 0.35) / 0.65);
  const [no, ho, ro] = outer, [ni, hi, ri] = inner;
  // Kranz aus schmalen, nach außen geneigten Zungen, dazu eine hohe in der Mitte
  for (let i = 0; i < no; i++) {
    const a = i / no * Math.PI * 2 + r() * 0.6, d = spread * (0.7 + r() * 0.5), h = ho * (0.5 + r() * 0.5);
    const lean = new THREE.Vector3(Math.cos(a), 0, Math.sin(a)).multiplyScalar(0.08 + r() * 0.12);
    tongue(O, Math.cos(a) * d, Math.sin(a) * d, h, ro * (0.7 + r() * 0.4), lean, r() * 6.28, h * 0.2, outerCol);
  }
  tongue(O, 0, 0, ho * 1.1, ro * 1.4, new THREE.Vector3(), r() * 6.28, ho * 0.16, outerCol, 6);
  tongue(O, spread * 0.3, -spread * 0.2, ho * 0.85, ro * 1.1, new THREE.Vector3(0.1, 0, -0.05), r() * 6.28, ho * 0.2, outerCol);
  for (let i = 0; i < ni; i++) {
    const a = i / ni * Math.PI * 2 + r(), d = spread * 0.45 * (0.3 + r() * 0.7), h = hi * (0.7 + r() * 0.5);
    tongue(I, Math.cos(a) * d, Math.sin(a) * d, h, ri * (0.8 + r() * 0.4), new THREE.Vector3(Math.cos(a), 0, Math.sin(a)).multiplyScalar(0.06), r() * 6.28, h * 0.18, innerCol, 4);
  }
  const [ns, rise] = sparks, sz = ro * 0.2;
  for (let i = 0; i < ns; i++) {
    const x = (r() - 0.5) * spread * 2, z = (r() - 0.5) * spread * 2, y = ho * (0.3 + r() * 0.4), ph = r(), sp = 0.35 + r() * 0.45;
    const c = r() > 0.5 ? [1, 0.7, 0.2, 1] : [1, 0.42, 0.08, 1], f = [ph, rise * (0.6 + r() * 0.6), sp, 1];
    A.v(x - sz, y, z, c, f); A.v(x + sz, y, z, c, f); A.v(x, y + sz * 2.5, z, c, f);
  }
  if (glowR > 0) {
    const n = 18, cc = [1, 0.45, 0.12, 0.3], ce = [1, 0.35, 0.08, 0], f = [r() * 6, 0, 0, 2];
    for (let i = 0; i < n; i++) {
      const a0 = i / n * Math.PI * 2, a1 = (i + 1) / n * Math.PI * 2;
      A.v(0, 0.012, 0, cc, f); A.v(Math.cos(a1) * glowR, 0.012, Math.sin(a1) * glowR, ce, f); A.v(Math.cos(a0) * glowR, 0.012, Math.sin(a0) * glowR, ce, f);
    }
  }
  const g = new THREE.Group(); g.userData.noBounds = true;
  // Reihenfolge: Außenflammen, darüber der gelbe Kern (scheint durch), zuletzt Funken und Schein (additiv)
  const mo = new THREE.Mesh(O.geo(), fireMat('normal')), mi = new THREE.Mesh(I.geo(), fireMat('normal')), ma = new THREE.Mesh(A.geo(), fireMat('add'));
  mo.renderOrder = 2; mi.renderOrder = 3; ma.renderOrder = 4; g.add(mo, mi);
  if (A.p.length) g.add(ma);
  g.userData.update = t => { FIRE_T.value = t; if (emberMat) emberMat.emissiveIntensity = 1.5 + Math.sin(t * 5.3) * 0.25 + Math.sin(t * 12.7) * 0.15; };
  return g;
}
// Glutstücke (unregelmäßige Brocken, ein Mesh, glimmen mit dem Feuer)
export function embers(n, R, y = 0, seed = 2, size = 0.035) {
  const r = rng(seed), parts = [];
  for (let i = 0; i < n; i++) {
    const geo = new THREE.OctahedronGeometry(size * (0.6 + r() * 0.8), 0), a = r() * Math.PI * 2, d = Math.sqrt(r()) * R;
    geo.scale(1, 0.6, 1); geo.rotateY(r() * 3); geo.translate(Math.cos(a) * d, y, Math.sin(a) * d);
    parts.push(geo);
  }
  const P = [];
  for (const g of parts) P.push(...g.attributes.position.array);
  const geo = new THREE.BufferGeometry(); geo.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); geo.computeVertexNormals();
  const m = new THREE.Mesh(geo, emberMaterial()); m.castShadow = false; m.receiveShadow = true;
  return m;
}

let jollyTex;
export function jollyRoger() {
  if (jollyTex) return jollyTex;
  const c = document.createElement('canvas'); c.width = 256; c.height = 160;
  const x = c.getContext('2d');
  x.fillStyle = '#151313'; x.fillRect(0, 0, 256, 160);
  x.fillStyle = '#f1ece0'; x.strokeStyle = '#f1ece0'; x.lineCap = 'round';
  x.lineWidth = 16; x.beginPath(); x.moveTo(78, 128); x.lineTo(178, 46); x.moveTo(78, 46); x.lineTo(178, 128); x.stroke();
  for (const [a, b] of [[72, 122], [72, 134], [184, 40], [184, 52], [72, 40], [72, 52], [184, 122], [184, 134]]) { x.beginPath(); x.arc(a, b, 10, 0, 7); x.fill(); }
  x.beginPath(); x.arc(128, 74, 36, 0, 7); x.fill(); x.fillRect(108, 92, 40, 26);
  x.fillStyle = '#151313'; x.beginPath(); x.arc(114, 72, 10, 0, 7); x.arc(142, 72, 10, 0, 7); x.fill();
  x.beginPath(); x.moveTo(128, 82); x.lineTo(122, 94); x.lineTo(134, 94); x.fill();
  for (let i = 0; i < 4; i++) x.fillRect(113 + i * 9, 106, 3, 12);
  jollyTex = new THREE.CanvasTexture(c); jollyTex.colorSpace = THREE.SRGBColorSpace;
  return jollyTex;
}
export function wavingFlag(w = 1.4, h = 0.9, color, map) {
  const geo = new THREE.PlaneGeometry(w, h, 12, 4); geo.translate(w / 2, 0, 0);
  const base = geo.attributes.position.array.slice();
  const m = new THREE.Mesh(geo, new THREE.MeshStandardMaterial(color ? { color, side: THREE.DoubleSide, roughness: 0.9 } : { map: map || jollyRoger(), side: THREE.DoubleSide, roughness: 0.9 }));
  m.castShadow = true;
  m.userData.update = t => {
    const a = geo.attributes.position.array;
    for (let i = 0; i < a.length; i += 3) { const u = base[i] / w; a[i + 2] = Math.sin(base[i] * 4 / w - t * 7) * 0.1 * w * u; a[i + 1] = base[i + 1] - u * u * 0.06 * w; }
    geo.attributes.position.needsUpdate = true; geo.computeVertexNormals();
  };
  return m;
}
// Fahnenmast mit wehender Flagge
export function flagPole(h = 1.6, fw = 0.7) {
  const g = new THREE.Group();
  g.add(cyl(0.025, 0.035, h, W.dark, 5, 0, h / 2, 0));
  g.add(mesh(new THREE.SphereGeometry(0.05, 6, 4), W.gold)); g.children.at(-1).position.y = h + 0.03;
  const f = wavingFlag(fw, fw * 0.62); f.position.y = h - fw * 0.34; g.add(f);
  return g;
}

export function collectUpdates(g) {
  const list = [];
  g.traverse(o => { if (o !== g && o.userData.update) list.push(o.userData.update); });
  const own = g.userData.update;
  g.userData.update = t => { own?.(t); list.forEach(u => u(t)); };
  return g;
}

/* ---------- Bauteile ---------- */

export function signTexture(text, icon = 'mug') {
  const c = document.createElement('canvas'); c.width = 256; c.height = 160; const x = c.getContext('2d');
  x.fillStyle = '#6b4426'; x.fillRect(0, 0, 256, 160);
  for (let i = 0; i < 5; i++) { x.fillStyle = '#0002'; x.fillRect(0, i * 32 + 30, 256, 2); }
  x.strokeStyle = '#2b1a0e'; x.lineWidth = 10; x.strokeRect(5, 5, 246, 150);
  x.fillStyle = '#e8b83a'; x.font = 'bold 30px Georgia, serif'; x.textAlign = 'center'; x.fillText(text, 128, 48);
  if (icon === 'mug') {
    x.fillStyle = '#d8d0c0'; x.fillRect(104, 72, 40, 54); x.fillStyle = '#e8b83a'; x.fillRect(108, 80, 32, 42);
    x.strokeStyle = '#d8d0c0'; x.lineWidth = 8; x.beginPath(); x.arc(148, 98, 14, -1.2, 1.2); x.stroke();
    x.fillStyle = '#fff'; x.beginPath(); x.ellipse(124, 72, 24, 9, 0, 0, 7); x.fill();
  } else if (icon === 'anchor') {
    x.strokeStyle = '#d8d0c0'; x.lineWidth = 9; x.beginPath(); x.moveTo(128, 70); x.lineTo(128, 135); x.moveTo(108, 82); x.lineTo(148, 82); x.stroke();
    x.beginPath(); x.arc(128, 110, 28, 0.3, Math.PI - 0.3); x.stroke(); x.beginPath(); x.arc(128, 64, 8, 0, 7); x.stroke();
  } else if (icon === 'bottle') {
    x.fillStyle = '#3d6b3a'; x.fillRect(112, 92, 32, 46); x.fillRect(122, 68, 12, 26); x.fillStyle = '#e9dcc0'; x.fillRect(114, 104, 28, 16);
  }
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; return t;
}
// Schwingendes Schild an Ausleger (Ausleger zeigt nach +x)
export function hangingSign(text, icon, len = 0.7) {
  const g = new THREE.Group();
  g.add(box(len, 0.05, 0.05, W.iron, len / 2, 0, 0));
  const br = box(0.04, len * 0.6, 0.04, W.iron, len * 0.22, -len * 0.18, 0); br.rotation.z = 0.85; g.add(br);
  const sign = new THREE.Group(); sign.position.set(len * 0.75, -0.02, 0); g.add(sign);
  const tex = new THREE.MeshStandardMaterial({ map: signTexture(text, icon) });
  const board = mesh(new THREE.BoxGeometry(0.04, 0.36, 0.58), [tex, tex, mat(W.dark), mat(W.dark), mat(W.dark), mat(W.dark)]);
  board.position.y = -0.3; sign.add(board);
  for (const z of [-0.2, 0.2]) sign.add(box(0.015, 0.12, 0.015, W.iron, 0, -0.07, z));
  g.userData.update = t => { sign.rotation.z = Math.sin(t * 1.6) * 0.16 + Math.sin(t * 0.7) * 0.05; };
  return g;
}

export function window2(x, y, z, ry, { w = 0.36, h = 0.42, shutters = true, r = Math.random, lit = true, shutterColor = W.teal } = {}) {
  const g = new THREE.Group(); g.position.set(x, y, z); g.rotation.y = ry;
  g.add(box(w, h, 0.04, lit ? glow(0xffb75a, 1.1) : mat(0x2a2018)));
  g.add(box(w + 0.08, 0.06, 0.08, W.dark, 0, h / 2 + 0.03, 0.02)); g.add(box(w + 0.12, 0.06, 0.12, W.dark, 0, -h / 2 - 0.03, 0.04));
  g.add(box(0.05, h, 0.07, W.dark, -w / 2 - 0.02, 0, 0.02)); g.add(box(0.05, h, 0.07, W.dark, w / 2 + 0.02, 0, 0.02));
  g.add(box(0.03, h, 0.06, W.dark, 0, 0, 0.03)); g.add(box(w, 0.03, 0.06, W.dark, 0, 0, 0.03));
  if (shutters) for (const s of [-1, 1]) {
    const p = new THREE.Group(); p.position.set(s * (w / 2 + 0.05), 0, 0.04); p.rotation.y = s * (1.9 + r() * 0.5);
    p.add(box(w / 2, h, 0.03, tint(shutterColor, r, 0.1), s * w / 4, 0, 0));
    p.add(box(w / 2 - 0.04, 0.04, 0.04, W.dark, s * w / 4, h * 0.3, 0.02)); p.add(box(w / 2 - 0.04, 0.04, 0.04, W.dark, s * w / 4, -h * 0.3, 0.02));
    g.add(p);
  }
  return g;
}

export function door(x, y, z, ry, { w = 0.5, h = 0.95, arch = false, color = W.dark } = {}) {
  const g = new THREE.Group(); g.position.set(x, y, z); g.rotation.y = ry;
  g.add(box(w, h, 0.06, color, 0, h / 2, 0));
  if (arch) { const a = mesh(new THREE.CylinderGeometry(w / 2, w / 2, 0.06, 10, 1, false, -Math.PI / 2, Math.PI), color); a.rotation.x = Math.PI / 2; a.position.y = h; g.add(a); }
  for (let i = 1; i < 4; i++) g.add(box(0.015, h * 0.95, 0.02, 0x2b1a0e, -w / 2 + i * w / 4, h / 2, 0.035));
  for (const yy of [0.25, 0.75]) g.add(box(w * 0.9, 0.04, 0.02, W.iron, 0, h * yy, 0.045));
  g.add(mesh(new THREE.SphereGeometry(0.03, 6, 4), W.gold)); g.children.at(-1).position.set(w * 0.32, h * 0.5, 0.06);
  g.add(box(w + 0.1, 0.05, 0.08, W.dark, 0, h + (arch ? w / 2 : 0) + 0.03, 0.02));
  return g;
}

// Wand aus waagerechten Brettern (Breite w entlang x)
export function plankWall(w, h, r, color = W.light, ph = 0.14) {
  const g = new THREE.Group(), n = Math.round(h / ph);
  for (let i = 0; i < n; i++) {
    const p = box(w + (r() - 0.5) * 0.08, ph * 0.92, 0.05, tint(color, r, 0.22), (r() - 0.5) * 0.03, ph / 2 + i * ph, (r() - 0.5) * 0.015);
    p.rotation.z = (r() - 0.5) * 0.03; g.add(p);
  }
  return g;
}
// Wand aus senkrechten Brettern
export function boardWall(w, h, r, color = W.light, bw = 0.16) {
  const g = new THREE.Group(), n = Math.round(w / bw);
  for (let i = 0; i < n; i++) g.add(box(bw * 0.94, h + (r() - 0.5) * 0.06, 0.05, tint(color, r, 0.22), -w / 2 + bw / 2 + i * bw, h / 2, (r() - 0.5) * 0.015));
  g.add(box(w, 0.06, 0.04, W.dark, 0, h * 0.2, 0.04)); g.add(box(w, 0.06, 0.04, W.dark, 0, h * 0.8, 0.04));
  return g;
}
// Steinwand mit versetzten Steinen auf massivem Kern
export function stoneWall(w, h, r, { color = W.stone, d = 0.12, sh = 0.16 } = {}) {
  const g = new THREE.Group();
  g.add(box(w, h, d, W.stone2, 0, h / 2, 0));
  let y = 0;
  for (let row = 0; y < h - 0.01; row++) {
    const hh = Math.min(sh, h - y); let x = -w / 2 + (row % 2 ? -0.08 : 0);
    while (x < w / 2) {
      const sw = 0.18 + r() * 0.16, x0 = Math.max(x, -w / 2), x1 = Math.min(x + sw, w / 2);
      if (x1 - x0 > 0.03) g.add(box(x1 - x0 - 0.02, hh - 0.02, 0.04, tint(color, r, 0.22), (x0 + x1) / 2, y + hh / 2, d / 2 + 0.01 + r() * 0.01));
      x += sw;
    }
    y += hh;
  }
  return g;
}
// Eckquader an einem rechteckigen Steinbau
export function quoins(w, d, h, r, color = W.stone3) {
  const g = new THREE.Group();
  for (const [cx, cz] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) for (let y = 0.1, k = 0; y < h; y += 0.2, k++) {
    const long = k % 2 === 0;
    g.add(box(long ? 0.32 : 0.18, 0.18, long ? 0.18 : 0.32, tint(color, r), cx * (w / 2 - (long ? 0.12 : 0.06)), y, cz * (d / 2 - (long ? 0.06 : 0.12))));
  }
  return g;
}

// Satteldach mit Ziegel- oder Schindelreihen. Breite w (x), Tiefe d (z), First entlang z.
export function tiledRoof(w, d, h, r, { color = W.roof, over = 0.18, rowH = 0.17, tiles = 8, gable = W.plaster } = {}) {
  const g = new THREE.Group();
  const half = w / 2 + over, slope = Math.hypot(half, h), ang = Math.atan2(h, half), D = d + over * 2;
  for (const s of [1, -1]) {
    const rows = Math.ceil(slope / rowH);
    for (let i = 0; i < rows; i++) {
      const dist = slope - (i + 0.5) * rowH;
      const strip = new THREE.Group();
      strip.position.set(s * (half - Math.cos(ang) * (slope - dist)) , Math.sin(ang) * (slope - dist) - over * Math.tan(ang), 0);
      strip.rotation.z = s * -ang;
      for (let k = 0; k < tiles; k++) {
        const t = box(rowH * 1.15, 0.04, D / tiles - 0.015, tint(color, r, 0.18), 0, 0, -D / 2 + (k + 0.5) * D / tiles + (i % 2) * 0.05);
        t.rotation.z = (r() - 0.5) * 0.08; strip.add(t);
      }
      g.add(strip);
    }
  }
  g.add(box(0.12, 0.1, D + 0.05, W.dark, 0, h - over * Math.tan(ang) + 0.04, 0));
  if (gable !== null) for (const s of [1, -1]) {
    const tri = new THREE.Shape(); tri.moveTo(-w / 2, 0); tri.lineTo(w / 2, 0); tri.lineTo(0, h - over * Math.tan(ang) - 0.02); tri.closePath();
    const gm = mesh(new THREE.ShapeGeometry(tri), mat(gable, { side: THREE.DoubleSide })); gm.position.z = s * d / 2; g.add(gm);
  }
  return g;
}

// Strohdach in Lagen mit ausgefranster Traufe (First entlang z)
export function thatchRoof(w, d, h, r, { over = 0.22 } = {}) {
  const g = new THREE.Group();
  for (let l = 0; l < 3; l++) {
    const k = 1 - l * 0.13, D = d + over * 2 - l * 0.08;
    const s = new THREE.Shape(); s.moveTo(-w / 2 * k - over, 0); s.lineTo(w / 2 * k + over, 0); s.lineTo(0, h * k); s.closePath();
    const geo = new THREE.ExtrudeGeometry(s, { depth: D, bevelEnabled: false }); geo.translate(0, 0, -D / 2);
    const m = mesh(geo, l % 2 ? W.straw2 : W.straw); m.position.y = l * 0.12; g.add(m);
  }
  for (const s of [1, -1]) for (let z = -(d + over * 2) / 2; z <= (d + over * 2) / 2; z += 0.12) {
    const c = mesh(new THREE.ConeGeometry(0.06, 0.18 + r() * 0.12, 4), tint(W.straw, r, 0.15));
    c.rotation.z = Math.PI; c.position.set(s * (w / 2 + over - 0.02), -0.04, z); g.add(c);
  }
  g.add(box(0.14, 0.14, d + over * 2, W.straw2, 0, 0.24 + h * 0.74 - 0.03, 0));
  for (let z = -d / 2; z <= d / 2; z += d / 3) { const b = box(0.04, 0.3, 0.04, W.dark, 0, 0.24 + h * 0.74 + 0.05, z); b.rotation.z = 0.6; g.add(b); const b2 = b.clone(); b2.rotation.z = -0.6; g.add(b2); }
  return g;
}

/* ---------- Requisiten ---------- */

export function createBarrel(color = W.mid, s = 1) {
  const g = new THREE.Group();
  const prof = []; for (let i = 0; i <= 6; i++) { const v = i / 6; prof.push(new THREE.Vector2(0.17 + Math.sin(v * Math.PI) * 0.04, v * 0.46)); }
  const body = mesh(new THREE.LatheGeometry(prof, 12), color); g.add(body);
  g.add(cyl(0.17, 0.17, 0.01, W.dark, 12, 0, 0.46, 0));
  for (const y of [0.06, 0.4]) { const h = mesh(new THREE.TorusGeometry(0.185, 0.012, 4, 14), W.iron); h.rotation.x = Math.PI / 2; h.position.y = y; g.add(h); }
  for (const y of [0.17, 0.29]) { const h = mesh(new THREE.TorusGeometry(0.205, 0.012, 4, 14), W.iron); h.rotation.x = Math.PI / 2; h.position.y = y; g.add(h); }
  g.scale.setScalar(s);
  g.userData.name = 'Fass';
  return g;
}
export function createCrate(s = 0.4, r = Math.random) {
  const g = new THREE.Group();
  g.add(box(s, s, s, tint(W.pale, r), 0, s / 2, 0));
  const e = s * 0.12;
  for (const [x, z] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) g.add(box(e, s + 0.01, e, W.mid, x * (s / 2 - e / 2 + 0.005), s / 2, z * (s / 2 - e / 2 + 0.005)));
  for (const y of [e / 2, s - e / 2]) for (const z of [-1, 1]) { g.add(box(s + 0.01, e, e, W.mid, 0, y, z * (s / 2 - e / 2 + 0.005))); g.add(box(e, e, s + 0.01, W.mid, z * (s / 2 - e / 2 + 0.005), y, 0)); }
  const diag = box(e * 0.8, s * 1.25, 0.01, W.mid, 0, s / 2, s / 2 + 0.006); diag.rotation.z = Math.PI / 4; g.add(diag);
  g.userData.name = 'Kiste';
  return g;
}
export function createSack(r = Math.random) {
  const geo = new THREE.IcosahedronGeometry(0.16, 1); const p = geo.attributes.position;
  for (let i = 0; i < p.count; i++) { const y = p.getY(i); p.setXYZ(i, p.getX(i) * (1.1 - y), y * 1.3 + 0.2 - (y < -0.1 ? (y + 0.1) * 0.6 : 0), p.getZ(i) * (1.1 - y)); }
  geo.computeVertexNormals();
  const g = new THREE.Group(); g.add(mesh(geo, tint(0xc9b080, r)));
  const tie = cyl(0.04, 0.05, 0.05, W.rope, 6, 0, 0.43, 0); g.add(tie);
  g.userData.name = 'Sack';
  return g;
}
// Kanone (Mündung zeigt nach +x). live: eigene Animation (Rückstoß, im Testraum Vorführ-Schüsse);
// sonst bleibt sie statisch und wird mit dem Gebäude/Schiff zusammengeführt – die Mündung ist trotzdem markiert,
// sodass fireFrom(gebäude, ziel) dort Mündungsfeuer und Rauch erzeugt.
export function createCannon({ live = false } = {}) {
  const g = new THREE.Group();
  const car = new THREE.Group(); g.add(car);
  car.add(box(0.5, 0.14, 0.36, W.mid, 0, 0.17, 0));
  for (const z of [-0.17, 0.17]) { const s = box(0.5, 0.18, 0.05, W.dark, 0, 0.26, z); car.add(s); }
  for (const z of [-0.2, 0.2]) for (const x of [-0.17, 0.17]) { const w = cyl(0.1, 0.1, 0.05, W.dark, 10, x, 0.1, z); w.rotation.x = Math.PI / 2; car.add(w); }
  const gun = new THREE.Group(); gun.position.set(-0.22, 0.36, 0); car.add(gun);
  const prof = [new THREE.Vector2(0, 0), new THREE.Vector2(0.11, 0), new THREE.Vector2(0.12, 0.08), new THREE.Vector2(0.1, 0.12), new THREE.Vector2(0.075, 0.7), new THREE.Vector2(0.09, 0.72), new THREE.Vector2(0.09, 0.78), new THREE.Vector2(0.05, 0.78)];
  const bar = mesh(new THREE.LatheGeometry(prof, 12), W.iron); bar.rotation.z = -Math.PI / 2 + 0.12; gun.add(bar);
  const knob = mesh(new THREE.SphereGeometry(0.05, 6, 4), W.iron); knob.position.set(-0.05, 0, 0); gun.add(knob);
  for (let i = 0; i < 3; i++) { const b = mesh(new THREE.SphereGeometry(0.06, 8, 6), W.iron); b.position.set(0.15 + i * 0.12, 0.06, 0.32); g.add(b); }
  const mz = muzzleMark(gun, 0.8, 0.1, 0, 0);
  g.userData.name = 'Kanone';
  g.userData.isCannon = true;
  if (live) {
    // Rückstoß: Lafette rollt zurück, Rohr springt hoch, rollt langsam wieder vor
    let t0 = null, pending = false, last = 0, next = null, nowT = 0;
    gun.userData.recoil = () => { pending = true; };
    g.userData.fire = () => {
      const fx = effectsFor(g); if (!fx) { pending = true; return; }
      g.updateMatrixWorld(true);
      const p = mz.getWorldPosition(new THREE.Vector3()), d = new THREE.Vector3(1, 0, 0).transformDirection(mz.matrixWorld);
      fx.muzzle(p, d, g.getWorldScale(new THREE.Vector3()).x);
      pending = true;
      return p;
    };
    g.userData.auto ??= true;
    g.userData.update = t => {
      nowT = t;
      if (g.userData.auto !== false) { next ??= t + 1; if (t >= next) { next = t + 3.5; g.userData.fire(); } }
      if (pending) { pending = false; t0 = t; }
      const a = t0 === null ? 9 : t - t0;
      const back = a < 0.08 ? a / 0.08 : Math.max(0, 1 - (a - 0.08) / 1.4);
      car.position.x = -0.16 * back * back; gun.rotation.z = a < 0.5 ? Math.sin(Math.min(1, a / 0.5) * Math.PI) * 0.12 : 0;
      car.rotation.z = a < 0.35 ? Math.sin(a / 0.35 * Math.PI) * 0.05 : 0;
      last = nowT;
    };
  }
  return g;
}
export function createChest(seed = 4) {
  const r = rng(seed), g = new THREE.Group();
  g.add(box(0.6, 0.3, 0.38, W.dark, 0, 0.15, 0));
  const lid = mesh(new THREE.CylinderGeometry(0.19, 0.19, 0.6, 10, 1, false, 0, Math.PI), W.mid);
  lid.rotation.z = Math.PI / 2; lid.rotation.y = Math.PI / 2;
  const pivot = new THREE.Group(); pivot.position.set(0, 0.3, -0.19); lid.position.set(0, 0, 0.19); pivot.add(lid); pivot.rotation.x = -1.1; g.add(pivot);
  for (const x of [-0.22, 0.22]) g.add(box(0.04, 0.31, 0.39, W.gold, x, 0.155, 0));
  g.add(box(0.09, 0.1, 0.03, W.gold, 0, 0.22, 0.2));
  const gold = mat(W.gold, { metalness: 0.7, roughness: 0.3 });
  for (let i = 0; i < 16; i++) {
    const c = new THREE.Mesh(new THREE.CylinderGeometry(0.045, 0.045, 0.015, 8), gold);
    c.position.set((r() - 0.5) * 0.5, 0.31 + r() * 0.06, (r() - 0.5) * 0.28); c.rotation.set(r(), r(), r()); g.add(c);
  }
  for (let i = 0; i < 4; i++) { const c = new THREE.Mesh(new THREE.CylinderGeometry(0.045, 0.045, 0.015, 8), gold); c.position.set(0.35 + r() * 0.15, 0.008, (r() - 0.5) * 0.4); g.add(c); }
  const gem = mesh(new THREE.OctahedronGeometry(0.04), mat(0xd0204a, { metalness: 0.3, roughness: 0.2 })); gem.position.set(0.08, 0.38, 0); g.add(gem);
  g.userData.name = 'Schatztruhe';
  return g;
}
export function createTorch(h = 0.9) {
  const g = new THREE.Group(), r = rng(7);
  // Stiel: leicht krummer Ast, oben dünner
  const stick = mesh(new THREE.CylinderGeometry(0.024, 0.032, h, 6, 3), 0x5a3a22); stick.position.y = h / 2;
  const sp = stick.geometry.attributes.position;
  for (let i = 0; i < sp.count; i++) { const y = sp.getY(i) / h; sp.setX(i, sp.getX(i) + Math.sin(y * 4) * 0.008); }
  stick.geometry.computeVertexNormals(); g.add(stick);
  // Tuchwicklung am Kopf: schräg gewickelte, nach oben verkohlte Lagen
  const cloth = [0x9a8460, 0x7d6a4a, 0x5a4632, 0x3a2e24, 0x231c18];
  for (let i = 0; i < 5; i++) {
    const rad = 0.044 + Math.sin(i / 4 * Math.PI) * 0.012;
    const band = mesh(new THREE.CylinderGeometry(rad, rad * 1.04, 0.05, 7), cloth[i]);
    band.position.set((r() - 0.5) * 0.006, h - 0.07 + i * 0.038, (r() - 0.5) * 0.006); band.rotation.set((r() - 0.5) * 0.35, r() * 3, (r() - 0.5) * 0.35); g.add(band);
  }
  const tail = box(0.012, 0.07, 0.03, cloth[1], 0.047, h - 0.1, 0); tail.rotation.z = -0.2; g.add(tail);   // loses Tuchende
  bake(g);
  g.add(embers(7, 0.035, h + 0.115, 11, 0.022));
  const f = flames({ outer: [4, 0.26, 0.045], inner: [3, 0.15, 0.028], spread: 0.025, sparks: [6, 0.55], seed: 5 });
  f.position.y = h + 0.11; g.add(f);
  g.userData.name = 'Fackel';
  return collectUpdates(g);
}

/* ---------- Figur (Maßstab & Träger) ---------- */

// Beine mit Knie (Oberschenkel an der Hüfte, Unterschenkel samt Stiefel am Knie)
export function figureLegs(g, pants, boots = 0x1f1712) {
  const legs = [], knees = [];
  for (const s of [-1, 1]) {
    const hip = new THREE.Group(); hip.position.set(0, 0.42, s * 0.07); g.add(hip);
    hip.add(box(0.1, 0.2, 0.1, pants, 0, -0.09, 0));
    const knee = new THREE.Group(); knee.position.y = -0.18; hip.add(knee);
    knee.add(box(0.095, 0.19, 0.095, pants, 0, -0.085, 0));
    knee.add(box(0.13, 0.08, 0.11, boots, 0.02, -0.2, 0));
    hip.userData.knee = knee;
    legs.push(hip); knees.push(knee);
  }
  return { legs, knees };
}

/**
 * Schließt eine Baukasten-Figur ab: alles in eine innere Gruppe (Drehpunkt Füße) für Wippen und Neigen,
 * jedes Körperteil zu einem Mesh zusammenführen (wenige Draw-Calls) und die Animationen anhängen.
 * opts: siehe rigFigure (weapon, gun, muzzle, work, seed). keep: weitere eigenständig bewegte Gruppen.
 * lite: alles zu einem Mesh, nur Umsehen/Drehen (für Mannschaften an Deck und Wachen in Festungen).
 */
export function finishFigure(g, opts = {}) {
  const { legs, arms, head } = g.userData.parts;
  const knees = legs.map(l => l.userData.knee || null);
  const updates = [];
  g.traverse(o => { if (o !== g && o.userData.update) updates.push(o.userData.update); });
  if (opts.lite) {
    bake(g);
    liteIdle(g, opts.seed || 1);
    if (updates.length) { const own = g.userData.update; g.userData.update = t => { own(t); updates.forEach(u => u(t)); }; }
    return g;
  }
  const rig = new THREE.Group(); rig.name = 'rig';
  [...g.children].forEach(c => rig.add(c)); g.add(rig);
  const parts = [...legs, ...knees, ...arms, head, opts.gun, ...(opts.keep || [])].filter(Boolean);
  parts.forEach(p => { p.userData.noBake = true; });
  parts.forEach(p => bake(p));
  bake(rig);
  rigFigure(g, { rig, legs, knees, arms, head }, opts);
  g.userData.parts = { legs, knees, arms, head, rig };
  if (updates.length) { const own = g.userData.update; g.userData.update = t => { own(t); updates.forEach(u => u(t)); }; }
  return g;
}
// Werkzeuge in der Hand (entlang der Armachse, Hand bei y = -0,3)
export function tool(arm, kind) {
  if (kind === 'hammer') { arm.add(box(0.025, 0.26, 0.025, W.pale, 0.02, -0.42, 0)); arm.add(box(0.07, 0.06, 0.12, W.iron, 0.02, -0.55, 0)); }
  else if (kind === 'axe') { arm.add(box(0.03, 0.5, 0.03, W.pale, 0.02, -0.5, 0)); arm.add(box(0.04, 0.12, 0.14, W.iron, 0.02, -0.7, 0.05)); }
  else if (kind === 'saw') { arm.add(box(0.012, 0.42, 0.1, 0xbfc4c8, 0.04, -0.5, 0)); }
  else if (kind === 'brush') { arm.add(box(0.06, 0.05, 0.12, 0x5b3a1f, 0.04, -0.34, 0)); }
  else if (kind === 'mug') { arm.add(cyl(0.04, 0.04, 0.09, 0x7a5230, 7, 0.05, -0.33, 0)); arm.add(box(0.05, 0.03, 0.06, 0xf4ecd8, 0.05, -0.28, 0)); }
}

// Pirat (Maßstabsfigur). work: Arbeitsschleife ('hammer', 'chop', 'saw', 'drink', 'brush'), lite: Deckfigur
export function createPirate(seed = 1, { carry = false, work = null, lite = false } = {}) {
  const r = rng(seed), g = new THREE.Group();
  const shirts = [0xe9e2d0, 0xa33a2c, 0x2f5f7a, 0xd9c08a], pants = [0x3b3f4a, 0x5b4630, 0x2b2b30];
  const { legs } = figureLegs(g, pants[seed % 3]);
  const shirt = shirts[seed % 4];
  g.add(box(0.16, 0.3, 0.26, shirt, 0, 0.58, 0));
  if (seed % 2) for (let i = 0; i < 3; i++) g.add(box(0.165, 0.03, 0.265, 0xa33a2c, 0, 0.5 + i * 0.09, 0));
  g.add(box(0.17, 0.05, 0.27, 0x2b1a0e, 0, 0.45, 0)); g.add(box(0.03, 0.05, 0.06, W.gold, 0.09, 0.45, 0));
  const arms = [];
  for (const s of [-1, 1]) {
    const sh = new THREE.Group(); sh.position.set(0, 0.7, s * 0.17); g.add(sh);
    sh.add(box(0.08, 0.28, 0.08, shirt, 0, -0.13, 0)); sh.add(box(0.07, 0.07, 0.07, W.skin, 0, -0.3, 0));
    arms.push(sh);
  }
  const head = new THREE.Group(); head.position.y = 0.82; g.add(head);
  head.add(box(0.16, 0.17, 0.16, W.skin, 0, 0, 0));
  head.add(box(0.03, 0.04, 0.03, 0xcf8f66, 0.09, -0.01, 0));
  if (seed % 3 === 0) { head.add(box(0.06, 0.07, 0.16, 0x3a2414, -0.03, -0.09, 0)); }
  if (seed % 2 === 0) {
    const hat = mesh(new THREE.ConeGeometry(0.17, 0.1, 3), 0x1f1a17); hat.rotation.y = Math.PI / 6; head.add(hat); hat.position.set(0, 0.12, 0);
  } else {
    head.add(box(0.17, 0.06, 0.17, 0xa33a2c, 0, 0.07, 0)); head.add(box(0.05, 0.04, 0.12, 0xa33a2c, -0.1, 0.05, 0));
  }
  if (seed % 4 === 1) head.add(box(0.02, 0.05, 0.05, 0x111111, 0.085, 0.02, 0.04));
  if (carry) { const c = createCrate(0.24); c.position.set(0.12, 0.66, 0); arms.forEach(a => { a.rotation.z = 1.1; a.userData.hold = true; }); g.add(c); }
  const T = { hammer: 'hammer', chop: 'axe', saw: 'saw', drink: 'mug', brush: 'brush' };
  if (work && T[work]) { tool(arms[1], T[work]); if (work === 'chop') tool(arms[0], null); }
  if (work === 'drink') { arms[1].rotation.z = 0.5; arms[1].userData.hold = true; }
  g.userData.name = 'Pirat';
  g.userData.parts = { legs, arms, head };
  return finishFigure(g, { seed, work, lite });
}

/* ---------- Zusammenführen statischer Teile (weniger Draw-Calls) ---------- */

function bakeable(o, root) {
  if (!o.isMesh || o.children.length || o.userData.update || o.userData.noBake) return false;
  const m = o.material;
  if (Array.isArray(m) || m.map || m.transparent || !m.isMeshStandardMaterial) return false;
  if (m.emissive && m.emissive.getHex() !== 0 && m.emissiveIntensity > 0) return false;
  for (let p = o.parent; p && p !== root; p = p.parent) if (p.userData.update || p.userData.noBake) return false;
  return true;
}
const BAKED = {};
const bakedMat = dbl => (BAKED[dbl] ||= vcMat(dbl ? { side: THREE.DoubleSide } : {}));
export function bake(root) {
  root.updateMatrixWorld(true);
  const inv = root.matrixWorld.clone().invert();
  const buckets = { front: [], double: [] };
  const list = [];
  root.traverse(o => { if (bakeable(o, root)) list.push(o); });
  for (const o of list) {
    let geo = o.geometry.index ? o.geometry.toNonIndexed() : o.geometry.clone();
    geo.applyMatrix4(new THREE.Matrix4().multiplyMatrices(inv, o.matrixWorld));
    const n = geo.attributes.position.count;
    let col = geo.attributes.color;
    if (!col || !o.material.vertexColors) {
      const c = o.material.color, a = new Float32Array(n * 3);
      for (let i = 0; i < n; i++) a.set([c.r, c.g, c.b], i * 3);
      col = new THREE.BufferAttribute(a, 3);
    }
    if (!geo.attributes.normal) geo.computeVertexNormals();
    (o.material.side === THREE.DoubleSide ? buckets.double : buckets.front).push({ p: geo.attributes.position.array, n: geo.attributes.normal.array, c: col.array });
    o.parent.remove(o);
  }
  for (const [k, parts] of Object.entries(buckets)) {
    if (!parts.length) continue;
    const len = parts.reduce((s, p) => s + p.p.length, 0);
    const P = new Float32Array(len), N = new Float32Array(len), Cc = new Float32Array(len);
    let off = 0;
    for (const p of parts) { P.set(p.p, off); N.set(p.n, off); Cc.set(p.c, off); off += p.p.length; }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(P, 3));
    geo.setAttribute('normal', new THREE.BufferAttribute(N, 3));
    geo.setAttribute('color', new THREE.BufferAttribute(Cc, 3));
    const m = new THREE.Mesh(geo, bakedMat(k === 'double'));
    m.castShadow = m.receiveShadow = true; m.userData.baked = true;
    root.add(m);
  }
  return root;
}
