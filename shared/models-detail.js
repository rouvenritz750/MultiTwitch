// Detaillierte, animierte Modelle (zweite Generation).
// Merkmale aus Referenzrecherche zu stilisierten Piraten-Assets übernommen:
// – Häuser: einzelne Bretter, Steinsockel mit Eckquadern, Fachwerk, schiefe Bauweise,
//   Schindel-/Strohdächer, offene Fensterläden, leuchtende Fenster, Rauch aus dem Schornstein,
//   schwingendes Wirtshausschild, Laternen, Requisiten (Fässer, Kisten, Netze).
// – Palmen: gebogener Stamm aus Ringsegmenten, gefiederte, hängende Wedel, Kokosnüsse,
//   vertrocknete Wedel, Wind-Animation.
// – Schiff: geschwungener Rumpf mit Planken, Barkhölzer, Stückpforten mit roten Klappen,
//   Heckkastell mit Heckfenstern & Laternen, Takelage mit Wanten, Krähennest, Galionsfigur,
//   Anker, Steuerrad, sich blähende Segel mit Flicken, wehende Totenkopf-Flagge, Seegang.
// – Insel: Totenkopf-Felsen mit Höhle, Wasserfall, Lagune, Wrack, Fackeln, kreisende Möwen.
import * as THREE from 'three';
import { mat, rng, createChest, createBarrel } from './models.js';

/* ---------- Grundbausteine ---------- */

function mesh(geo, m) {
  const o = new THREE.Mesh(geo, typeof m === 'number' ? mat(m) : m);
  o.castShadow = true; o.receiveShadow = true;
  return o;
}
function box(w, h, d, m, x = 0, y = 0, z = 0) { const o = mesh(new THREE.BoxGeometry(w, h, d), m); o.position.set(x, y, z); return o; }
function cyl(rt, rb, h, m, seg = 8, x = 0, y = 0, z = 0) { const o = mesh(new THREE.CylinderGeometry(rt, rb, h, seg), m); o.position.set(x, y, z); return o; }
const tint = (hex, r, amt = 0.12) => new THREE.Color(hex).offsetHSL(0, 0, (r() - 0.5) * amt).getHex();
const glow = (c = 0xffb347, i = 1.6) => new THREE.MeshStandardMaterial({ color: c, emissive: c, emissiveIntensity: i, flatShading: true });
const vcMat = (opts = {}) => new THREE.MeshStandardMaterial({ vertexColors: true, flatShading: true, roughness: 0.85, ...opts });

const W = { dark: 0x4a2f1a, mid: 0x7a5230, light: 0xa0703f, pale: 0xc29a66, stone: 0x8f8a80, stone2: 0x6e6a63,
  plaster: 0xe8dcc0, straw: 0xd6b25c, straw2: 0xb38d3e, red: 0xa3302a, iron: 0x2f2f33, gold: 0xe8b83a, rope: 0xc9b38a };

// Rauchsäule
function smoke(n = 9, height = 2.6) {
  const g = new THREE.Group(); g.userData.noBounds = true;
  const puffs = [];
  for (let i = 0; i < n; i++) {
    const m = new THREE.MeshStandardMaterial({ color: 0xdedad4, transparent: true, opacity: 0.6, flatShading: true, depthWrite: false });
    const p = new THREE.Mesh(new THREE.IcosahedronGeometry(0.22, 0), m); g.add(p); puffs.push(p);
  }
  g.userData.update = t => puffs.forEach((p, i) => {
    const k = (t * 0.28 + i / n) % 1;
    p.position.set(Math.sin(k * 5 + i) * 0.15 + k * 0.5, k * height, Math.cos(k * 4 + i) * 0.12);
    p.scale.setScalar(0.5 + k * 2.2); p.material.opacity = 0.55 * (1 - k); p.rotation.set(k * 3, i, k * 2);
  });
  return g;
}

// Laterne mit Flackern
function lantern(x = 0, y = 0, z = 0) {
  const g = new THREE.Group(); g.position.set(x, y, z);
  g.add(box(0.22, 0.04, 0.22, W.iron, 0, 0.17, 0)); g.add(box(0.26, 0.04, 0.26, W.iron, 0, -0.15, 0));
  const glass = new THREE.Mesh(new THREE.BoxGeometry(0.18, 0.28, 0.18), glow(0xffc35a, 2)); g.add(glass);
  for (const [a, b] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) g.add(box(0.03, 0.32, 0.03, W.iron, a * 0.1, 0, b * 0.1));
  const cap = mesh(new THREE.ConeGeometry(0.17, 0.14, 4), W.iron); cap.position.y = 0.25; cap.rotation.y = Math.PI / 4; g.add(cap);
  g.userData.update = t => { glass.material.emissiveIntensity = 1.6 + Math.sin(t * 13) * 0.25 + Math.sin(t * 7.3) * 0.2; };
  return g;
}

// Totenkopf-Flagge als Textur
let jollyTex;
function jollyRoger() {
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
function wavingFlag(w = 1.4, h = 0.9) {
  const geo = new THREE.PlaneGeometry(w, h, 12, 4); geo.translate(w / 2, 0, 0);
  const base = geo.attributes.position.array.slice();
  const m = new THREE.Mesh(geo, new THREE.MeshStandardMaterial({ map: jollyRoger(), side: THREE.DoubleSide, roughness: 0.9 }));
  m.castShadow = true;
  m.userData.update = t => {
    const a = geo.attributes.position.array;
    for (let i = 0; i < a.length; i += 3) { const u = base[i] / w; a[i + 2] = Math.sin(base[i] * 4 - t * 7) * 0.12 * u; a[i + 1] = base[i + 1] - u * u * 0.08; }
    geo.attributes.position.needsUpdate = true; geo.computeVertexNormals();
  };
  return m;
}
function collectUpdates(g) {
  const list = [];
  g.traverse(o => { if (o !== g && o.userData.update) list.push(o.userData.update); });
  const own = g.userData.update;
  g.userData.update = t => { own?.(t); list.forEach(u => u(t)); };
  return g;
}

/* ---------- Rumpf (Loft aus Querschnitten) ---------- */

function makeHull({ L = 12, W: hw = 1.9, D = 1.1, deck = 1.3, bowRise = 0.45, sternRise = 0.6, transom = 0.85, nS = 44, nP = 26, color }) {
  const xB = L / 2, xS = -L / 2, bowStart = L * 0.17, sternStart = -L * 0.33;
  const halfW = x => {
    if (x > bowStart) { const k = (x - bowStart) / (xB - bowStart); return Math.max(0.04, hw * Math.sqrt(Math.max(0, 1 - Math.pow(k, 1.7)))); }
    if (x < sternStart) { const k = (sternStart - x) / (sternStart - xS); return hw * (1 - (1 - transom) * k * k); }
    return hw;
  };
  const top = x => deck + (x < 0 ? sternRise * Math.pow(Math.max(0, -x - L * 0.17) / (L * 0.33), 1.5) : bowRise * Math.pow(Math.max(0, x - bowStart) / (xB - bowStart), 2));
  const bottom = x => x > bowStart ? -D + D * 0.85 * Math.pow((x - bowStart) / (xB - bowStart), 2) : x < sternStart ? -D + D * 0.3 * ((sternStart - x) / (sternStart - xS)) : -D;
  const f = u => Math.pow(Math.sin(u * Math.PI / 2), 0.55) * (u > 0.8 ? 1 - 0.1 * (u - 0.8) / 0.2 : 1);
  const zAt = (x, y) => { const b = bottom(x), tp = top(x); const u = THREE.MathUtils.clamp((y - b) / (tp - b), 0, 1); return halfW(x) * f(u); };
  const pos = [], idx = [];
  for (const side of [1, -1]) {
    const off = pos.length / 3;
    for (let s = 0; s <= nS; s++) {
      const x = xS + (s / nS) * L, b = bottom(x), tp = top(x);
      for (let p = 0; p <= nP; p++) { const u = p / nP; pos.push(x, b + (tp - b) * u, side * halfW(x) * f(u)); }
    }
    for (let s = 0; s < nS; s++) for (let p = 0; p < nP; p++) {
      const a = off + s * (nP + 1) + p, b2 = a + nP + 1;
      if (side > 0) idx.push(a, b2, a + 1, a + 1, b2, b2 + 1); else idx.push(a, a + 1, b2, a + 1, b2 + 1, b2);
    }
  }
  // Heckspiegel
  const cIdx = pos.length / 3; pos.push(xS, (bottom(xS) + top(xS)) / 2, 0);
  for (const side of [1, -1]) {
    const off = side > 0 ? 0 : (nS + 1) * (nP + 1);
    for (let p = 0; p < nP; p++) side > 0 ? idx.push(cIdx, off + p + 1, off + p) : idx.push(cIdx, off + p, off + p + 1);
  }
  let geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); geo.setIndex(idx);
  geo = geo.toNonIndexed(); geo.computeVertexNormals();
  const P = geo.attributes.position, col = new Float32Array(P.count * 3), c = new THREE.Color();
  for (let i = 0; i < P.count; i += 3) {
    const y = (P.getY(i) + P.getY(i + 1) + P.getY(i + 2)) / 3, x = (P.getX(i) + P.getX(i + 1) + P.getX(i + 2)) / 3;
    color(c, x, y);
    for (let k = 0; k < 3; k++) col.set([c.r, c.g, c.b], (i + k) * 3);
  }
  geo.setAttribute('color', new THREE.BufferAttribute(col, 3));
  const m = new THREE.Mesh(geo, vcMat({ side: THREE.DoubleSide }));
  m.castShadow = m.receiveShadow = true;
  return { mesh: m, halfW, top, bottom, zAt, xB, xS };
}
const plankColor = (seed, { wales = [], below = -99, belowColor = 0x7d2a22 } = {}) => {
  const base = [new THREE.Color(0x5a3920), new THREE.Color(0x6b4426), new THREE.Color(0x4f321c)];
  return (c, x, y) => {
    if (y < below) return c.set(belowColor);
    for (const [y0, y1, hex] of wales) if (y >= y0 && y <= y1) return c.set(hex);
    const strake = Math.floor((y + 3) / 0.16);
    const seam = Math.floor((x + 20 + (strake % 2) * 0.9) / 1.8);
    c.copy(base[(strake + seam * 7 + seed) % 3]);
    if (((x + 20 + (strake % 2) * 0.9) % 1.8) < 0.05) c.multiplyScalar(0.7);
  };
};

/* ---------- Segel ---------- */

function squareSail(w, h, belly, phase, r) {
  const geo = new THREE.PlaneGeometry(w, h, 10, 7);
  const base = geo.attributes.position.array.slice();
  const cols = new Float32Array(geo.attributes.position.count * 3), c = new THREE.Color();
  const px = (r() - 0.5) * w * 0.6, py = (r() - 0.5) * h * 0.5;
  for (let i = 0; i < geo.attributes.position.count; i++) {
    const x = base[i * 3], y = base[i * 3 + 1];
    c.set(0xf0e4c6).offsetHSL(0, 0, (r() - 0.5) * 0.04);
    if (Math.abs(x - px) < w * 0.12 && Math.abs(y - py) < h * 0.14) c.set(0xcdb88f);
    if (Math.abs(Math.abs(x) - w / 2) < 0.01 || Math.abs(Math.abs(y) - h / 2) < 0.01) c.multiplyScalar(0.88);
    cols.set([c.r, c.g, c.b], i * 3);
  }
  geo.setAttribute('color', new THREE.BufferAttribute(cols, 3));
  const m = new THREE.Mesh(geo, new THREE.MeshStandardMaterial({ vertexColors: true, side: THREE.DoubleSide, roughness: 0.95 }));
  m.castShadow = true;
  m.userData.update = t => {
    const a = geo.attributes.position.array, puff = 1 + Math.sin(t * 1.3 + phase) * 0.12 + Math.sin(t * 3.1 + phase) * 0.04;
    for (let i = 0; i < a.length; i += 3) {
      const u = base[i] / (w / 2), v = (base[i + 1] + h / 2) / h;
      a[i + 2] = belly * (1 - u * u) * (0.55 + 0.45 * Math.sin(v * Math.PI * 0.9 + 0.2)) * puff;
    }
    geo.attributes.position.needsUpdate = true; geo.computeVertexNormals();
  };
  m.userData.update(0);
  return m;
}
function triSail(pts, belly, phase) {
  const [a, b, c] = pts.map(p => new THREE.Vector3(...p));
  const n = 8, pos = [], idx = [], base = [];
  for (let i = 0; i <= n; i++) for (let j = 0; j <= n - i; j++) {
    const u = i / n, v = j / n, p = a.clone().multiplyScalar(1 - u - v).addScaledVector(b, u).addScaledVector(c, v);
    pos.push(p.x, p.y, p.z); base.push(u * v * (1 - u - v) * 27);
  }
  let k = 0; const row = [];
  for (let i = 0; i <= n; i++) { row.push(k); k += n - i + 1; }
  for (let i = 0; i < n; i++) for (let j = 0; j < n - i; j++) {
    const p0 = row[i] + j, p1 = row[i + 1] + j, p2 = row[i] + j + 1; idx.push(p0, p1, p2);
    if (j < n - i - 1) idx.push(p2, p1, row[i + 1] + j + 1);
  }
  const geo = new THREE.BufferGeometry(); geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); geo.setIndex(idx);
  const orig = new Float32Array(pos);
  const normal = new THREE.Vector3().crossVectors(b.clone().sub(a), c.clone().sub(a)).normalize();
  const m = new THREE.Mesh(geo, new THREE.MeshStandardMaterial({ color: 0xeee1c2, side: THREE.DoubleSide, roughness: 0.95 }));
  m.castShadow = true;
  m.userData.update = t => {
    const arr = geo.attributes.position.array, s = belly * (1 + Math.sin(t * 1.4 + phase) * 0.15);
    for (let i = 0; i < base.length; i++) for (let d = 0; d < 3; d++) arr[i * 3 + d] = orig[i * 3 + d] + normal.getComponent(d) * base[i] * s;
    geo.attributes.position.needsUpdate = true; geo.computeVertexNormals();
  };
  m.userData.update(0);
  return m;
}

/* ---------- Detail-Galeone ---------- */

export function createGalleon() {
  const g = new THREE.Group(), r = rng(5);
  const H = makeHull({ color: plankColor(0, { wales: [[0.42, 0.56, 0xd9a93a], [1.02, 1.12, 0x2b1a0e], [1.45, 1.55, 0xd9a93a]], below: -0.55 }) });
  g.add(H.mesh);
  const { zAt, halfW, top } = H;
  // Deck (Planken)
  const outline = new THREE.Shape(); const xs = [];
  for (let x = -5.95; x <= 5.9; x += 0.25) xs.push(x);
  xs.forEach((x, i) => i ? outline.lineTo(x, halfW(x) * 0.97) : outline.moveTo(x, halfW(x) * 0.97));
  [...xs].reverse().forEach(x => outline.lineTo(x, -halfW(x) * 0.97));
  const deckGeo = new THREE.ShapeGeometry(outline); deckGeo.rotateX(Math.PI / 2);
  const deckTex = (() => { const c = document.createElement('canvas'); c.width = 64; c.height = 256; const x = c.getContext('2d');
    for (let i = 0; i < 8; i++) { x.fillStyle = `hsl(30 35% ${48 + Math.random() * 10}%)`; x.fillRect(i * 8, 0, 8, 256); x.fillStyle = '#0004'; x.fillRect(i * 8 + 7, 0, 1, 256); x.fillRect(i * 8, Math.random() * 256, 8, 1); }
    const t = new THREE.CanvasTexture(c); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.repeat.set(0.25, 0.08); t.colorSpace = THREE.SRGBColorSpace; return t; })();
  const deck = mesh(deckGeo, new THREE.MeshStandardMaterial({ map: deckTex, roughness: 0.9, side: THREE.DoubleSide })); deck.position.y = 1.05; g.add(deck);
  // Achterdeck & Back
  const qd = box(2.9, 0.1, halfW(-4.5) * 2 - 0.1, W.light, -4.55, 1.75, 0); g.add(qd);
  g.add(box(0.1, 0.7, halfW(-3.1) * 2 - 0.15, W.mid, -3.1, 1.4, 0));
  for (const z of [-0.6, 0.6]) { g.add(box(0.12, 0.5, 0.45, W.dark, -3.05, 1.3, z)); g.add(box(0.06, 0.22, 0.2, glow(0xffb347, 1), -3.0, 1.35, z)); }
  const fc = box(1.7, 0.1, halfW(4.2) * 2 - 0.1, W.light, 4.25, 1.5, 0); g.add(fc);
  g.add(box(0.1, 0.45, halfW(3.4) * 2 - 0.1, W.mid, 3.4, 1.28, 0));
  // Reling mit Docken
  for (let x = -5.6; x <= 5.4; x += 0.4) {
    const y = top(x);
    for (const s of [1, -1]) g.add(box(0.06, 0.28, 0.06, W.pale, x, y + 0.14, s * zAt(x, y) * 0.97));
  }
  const rail = s => { const pts = []; for (let x = -5.9; x <= 5.7; x += 0.3) { const y = top(x) + 0.3; pts.push(new THREE.Vector3(x, y, s * zAt(x, top(x)) * 0.97)); }
    return mesh(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts), 60, 0.05, 4), W.dark); };
  g.add(rail(1), rail(-1));
  // Stückpforten, Klappen, Kanonen
  for (const s of [1, -1]) for (const x of [-2.6, -1.4, -0.2, 1.0, 2.2]) {
    const y = 0.78, z = s * (zAt(x, y) + 0.02);
    g.add(box(0.34, 0.3, 0.05, 0x1a120c, x, y, z));
    const lid = box(0.38, 0.34, 0.04, W.red, x, y + 0.32, z + s * 0.12); lid.rotation.x = s * -1.0; g.add(lid);
    const gun = cyl(0.07, 0.09, 0.5, W.iron, 8, x, y, z + s * 0.12); gun.rotation.x = Math.PI / 2; g.add(gun);
  }
  // Heckspiegel: Fenster, Galerie, Laternen
  const sx = -6.02;
  g.add(box(0.08, 0.5, halfW(-6) * 1.7, W.gold, sx - 0.02, 1.55, 0));
  for (const z of [-0.95, -0.47, 0, 0.47, 0.95]) {
    g.add(box(0.06, 0.38, 0.32, glow(0xffc35a, 1.3), sx - 0.06, 1.55, z));
    g.add(box(0.07, 0.42, 0.05, W.dark, sx - 0.07, 1.55, z + 0.18));
  }
  g.add(box(0.5, 0.06, halfW(-6) * 1.9, W.mid, sx - 0.22, 1.25, 0));
  for (const z of [-1, -0.5, 0, 0.5, 1]) g.add(box(0.04, 0.25, 0.04, W.pale, sx - 0.44, 1.38, z * 0.9));
  g.add(box(0.06, 0.05, halfW(-6) * 1.9, W.mid, sx - 0.44, 1.5, 0));
  for (const z of [-1.1, 1.1]) { g.add(cyl(0.025, 0.025, 0.6, W.iron, 4, sx - 0.15, 2.25, z)); g.add(lantern(sx - 0.15, 2.65, z)); }
  // Ruder
  g.add(box(0.5, 1.9, 0.1, W.dark, sx - 0.12, -0.05, 0));
  // Steuerrad
  const wheel = new THREE.Group(); wheel.position.set(-3.9, 2.35, 0); wheel.rotation.y = Math.PI / 2;
  wheel.add(mesh(new THREE.TorusGeometry(0.36, 0.04, 6, 16), W.mid));
  for (let i = 0; i < 8; i++) { const sp = box(0.03, 0.95, 0.03, W.pale); sp.rotation.z = i * Math.PI / 8; wheel.add(sp); }
  wheel.add(cyl(0.08, 0.08, 0.12, W.dark, 8)); wheel.children.at(-1).rotation.x = Math.PI / 2;
  g.add(wheel); g.add(box(0.15, 0.6, 0.15, W.dark, -3.95, 2.0, 0));
  // Galionsfigur & Bugspriet
  const fig = new THREE.Group(); fig.position.set(5.95, 1.0, 0); fig.rotation.z = -0.6;
  fig.add(mesh(new THREE.ConeGeometry(0.16, 0.7, 6), mat(W.gold, { metalness: 0.5, roughness: 0.4 })));
  const head = mesh(new THREE.SphereGeometry(0.13, 8, 6), mat(W.gold, { metalness: 0.5, roughness: 0.4 })); head.position.y = 0.42; fig.add(head);
  g.add(fig);
  const bsp = cyl(0.06, 0.1, 4.2, W.dark, 6, 7.4, 2.1, 0); bsp.rotation.z = -Math.PI / 2 + 0.32; g.add(bsp);
  // Anker
  const anchor = new THREE.Group(); anchor.position.set(5.0, 0.5, zAt(5, 0.5) + 0.12);
  anchor.add(cyl(0.04, 0.04, 1.1, W.iron, 6));
  const arc = mesh(new THREE.TorusGeometry(0.32, 0.045, 5, 12, Math.PI), W.iron); arc.rotation.z = Math.PI; arc.position.y = -0.3; anchor.add(arc);
  anchor.add(box(0.6, 0.06, 0.06, W.iron, 0, 0.45, 0)); anchor.rotation.z = 0.15;
  g.add(anchor);
  // Masten, Rahen, Segel
  const rigging = [];
  const masts = [{ x: 3.0, h: 8.2, w: 3.4, tiers: 3 }, { x: -0.1, h: 10.2, w: 4.0, tiers: 3 }, { x: -4.4, h: 6.8, w: 0, tiers: 0 }];
  let phase = 0;
  for (const m of masts) {
    const baseY = m.x < -3 ? 1.75 : 1.05;
    g.add(cyl(0.08, 0.15, m.h, W.dark, 8, m.x, baseY + m.h / 2, 0));
    // Mastkorb
    const topY = baseY + m.h * 0.62;
    g.add(cyl(0.45, 0.4, 0.12, W.mid, 10, m.x, topY, 0));
    for (let i = 0; i < 10; i++) { const a = i / 10 * Math.PI * 2; g.add(box(0.04, 0.3, 0.04, W.pale, m.x + Math.cos(a) * 0.42, topY + 0.2, Math.sin(a) * 0.42)); }
    let y = baseY + 1.7, w = m.w, hh = m.h * 0.24;
    for (let t = 0; t < m.tiers; t++) {
      const yard = cyl(0.05, 0.05, w + 0.4, W.dark, 6, m.x + 0.12, y + hh, 0); yard.rotation.x = Math.PI / 2; g.add(yard);
      const sail = squareSail(w, hh * 0.95, 0.55 * (w / 4), phase++, r);
      sail.rotation.y = Math.PI / 2; sail.position.set(m.x + 0.18, y + hh / 2, 0); g.add(sail);
      y += hh + 0.12; w *= 0.78; hh *= 0.82;
    }
    // Wanten mit Webeleinen
    const mastTop = new THREE.Vector3(m.x, topY, 0);
    for (const s of [1, -1]) {
      const feet = [-0.5, 0, 0.5].map(dx => new THREE.Vector3(m.x + dx, top(m.x + dx) + 0.1, s * zAt(m.x + dx, top(m.x + dx))));
      feet.forEach(f => rigging.push(mastTop.clone().setZ(s * 0.15), f));
      for (let k = 0.15; k < 0.95; k += 0.11) {
        const a = feet[0].clone().lerp(mastTop, k), b = feet[2].clone().lerp(mastTop, k);
        rigging.push(a, b);
      }
    }
    if (m.x === -4.4) {
      // Gaffelsegel am Besan
      const gaff = triSail([[m.x - 0.1, baseY + 1.1, 0], [m.x - 0.1, baseY + m.h * 0.85, 0], [m.x - 2.6, baseY + 1.3, 0]], 0.35, 7);
      g.add(gaff);
      const boom = cyl(0.04, 0.04, 2.7, W.dark, 6, m.x - 1.3, baseY + 1.2, 0); boom.rotation.z = Math.PI / 2; g.add(boom);
    }
    const flag = wavingFlag(m.h > 9 ? 1.6 : 1.0, m.h > 9 ? 1.0 : 0.62); flag.position.set(m.x, baseY + m.h + 0.1, 0); flag.rotation.y = Math.PI; g.add(flag);
  }
  // Stage & Klüver
  rigging.push(new THREE.Vector3(3.0, 9.2, 0), new THREE.Vector3(9.3, 2.75, 0), new THREE.Vector3(-0.1, 11.2, 0), new THREE.Vector3(3.0, 9.2, 0),
    new THREE.Vector3(-0.1, 11.2, 0), new THREE.Vector3(-4.4, 8.5, 0), new THREE.Vector3(-4.4, 8.5, 0), new THREE.Vector3(-6.0, 2.2, 0));
  g.add(triSail([[3.1, 8.4, 0], [8.6, 2.55, 0], [3.4, 1.8, 0]], 0.3, 3));
  g.add(triSail([[3.1, 6.2, 0], [6.8, 2.1, 0], [3.3, 1.7, 0]], 0.25, 4));
  const rig = new THREE.LineSegments(new THREE.BufferGeometry().setFromPoints(rigging), new THREE.LineBasicMaterial({ color: 0x3b2c1d }));
  g.add(rig);
  // Deckausstattung
  for (const [x, z] of [[1.6, 0.9], [1.9, 0.6], [-2.4, -1.0]]) { const b = createBarrel(); b.scale.setScalar(0.7); b.position.set(x, 1.05, z); g.add(b); }
  g.add(box(0.6, 0.45, 0.6, W.pale, -2.0, 1.28, 1.0));
  const coil = mesh(new THREE.TorusGeometry(0.22, 0.07, 5, 12), W.rope); coil.rotation.x = Math.PI / 2; coil.position.set(0.9, 1.1, -1.1); g.add(coil);
  g.add(box(1.0, 0.12, 0.8, W.mid, 1.2, 1.1, -0.2)); // Ladeluke
  for (let i = 0; i < 4; i++) g.add(box(0.04, 0.13, 0.8, W.dark, 0.8 + i * 0.27, 1.11, -0.2));
  g.userData.name = 'Galeone (Detail)';
  g.userData.update = t => { g.rotation.z = Math.sin(t * 0.8) * 0.035; g.rotation.x = Math.sin(t * 0.55) * 0.025; g.position.y = Math.sin(t * 1.1) * 0.06; wheel.rotation.x = Math.sin(t * 0.4) * 0.5; };
  return collectUpdates(g);
}

/* ---------- Detail-Palme ---------- */

function frondGeometry(len, droop, r, dry = false) {
  const n = 14, pos = [], cols = [];
  const rib = s => new THREE.Vector3(s * len, len * (0.32 * s - droop * s * s), 0);
  const green = [new THREE.Color(dry ? 0xa07a3c : 0x3f9a34), new THREE.Color(dry ? 0x7d5a2a : 0x2c7a28), new THREE.Color(dry ? 0xc2a060 : 0x6cc04a)];
  for (let i = 0; i < n; i++) {
    const s0 = i / n, s1 = (i + 1) / n, p0 = rib(s0), p1 = rib(s1);
    const wid = len * 0.32 * Math.pow(Math.sin(Math.PI * Math.min(1, s0 * 1.1 + 0.05)), 0.7);
    for (const side of [1, -1]) {
      const tip = p0.clone().add(new THREE.Vector3(len * 0.09, -len * 0.08 - wid * 0.25, side * wid));
      for (const p of side > 0 ? [p0, p1, tip] : [p0, tip, p1]) pos.push(p.x, p.y, p.z);
      const c0 = green[1], c1 = (i + (side > 0 ? 0 : 1)) % 2 ? green[0] : green[2];
      for (const c of [c0, c0, c1]) cols.push(c.r, c.g, c.b);
    }
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  geo.setAttribute('color', new THREE.Float32BufferAttribute(cols, 3));
  geo.computeVertexNormals();
  return geo;
}
const frondMat = vcMat({ side: THREE.DoubleSide, roughness: 0.8 });

export function createPalmHD(seed = 3, height = 6) {
  const g = new THREE.Group(), r = rng(seed);
  const lean = 1.2 + r() * 1.2, dir = r() * Math.PI * 2;
  const curve = new THREE.CubicBezierCurve3(new THREE.Vector3(0, 0, 0), new THREE.Vector3(0, height * 0.4, 0),
    new THREE.Vector3(Math.cos(dir) * lean * 0.6, height * 0.75, Math.sin(dir) * lean * 0.6), new THREE.Vector3(Math.cos(dir) * lean, height, Math.sin(dir) * lean));
  const segs = 14, up = new THREE.Vector3(0, 1, 0);
  const trunk = new THREE.Group(); g.add(trunk);
  for (let i = 0; i < segs; i++) {
    const t0 = i / segs, t1 = (i + 1) / segs;
    const a = curve.getPoint(t0), b = curve.getPoint(t1), len = a.distanceTo(b);
    const rad = 0.32 - t0 * 0.14;
    const s = mesh(new THREE.CylinderGeometry(rad * 0.92, rad * 1.12, len * 1.04, 8), tint(i % 2 ? 0x8d6a45 : 0x7a5a38, r, 0.08));
    s.position.copy(a).lerp(b, 0.5);
    s.quaternion.setFromUnitVectors(up, b.clone().sub(a).normalize());
    trunk.add(s);
  }
  // Wurzelansatz
  const root = mesh(new THREE.CylinderGeometry(0.34, 0.55, 0.4, 8), 0x6b4d30); root.position.y = 0.15; g.add(root);
  const crown = new THREE.Group(); crown.position.copy(curve.getPoint(1)); g.add(crown);
  crown.add(mesh(new THREE.IcosahedronGeometry(0.3, 0), 0x6b5a2c));
  const fronds = [];
  const n = 9;
  for (let i = 0; i < n + 2; i++) {
    const dry = i >= n;
    const pivot = new THREE.Group();
    pivot.rotation.y = (i / n) * Math.PI * 2 + r() * 0.4;
    const tilt = new THREE.Group(); tilt.rotation.z = dry ? -1.1 : 0.35 - r() * 0.5;
    const f = new THREE.Mesh(frondGeometry(2.6 + r() * 0.8, dry ? 1.4 : 0.75 + r() * 0.3, r, dry), frondMat);
    f.castShadow = true;
    tilt.add(f); pivot.add(tilt); crown.add(pivot);
    fronds.push({ tilt, base: tilt.rotation.z, ph: r() * 6 });
  }
  for (let i = 0; i < 4; i++) {
    const c = mesh(new THREE.SphereGeometry(0.2, 7, 5), i % 2 ? 0x5b3d1f : 0x7a8a2a);
    c.position.set(Math.cos(i * 1.7) * 0.25, -0.25, Math.sin(i * 1.7) * 0.25); crown.add(c);
  }
  g.userData.name = 'Palme (Detail)';
  g.userData.update = t => {
    const w = Math.sin(t * 0.9 + seed) * 0.5 + Math.sin(t * 2.3 + seed) * 0.2;
    trunk.rotation.z = w * 0.012; crown.rotation.z = w * 0.05; crown.position.copy(curve.getPoint(1)); crown.position.x += w * 0.08;
    fronds.forEach(f => { f.tilt.rotation.z = f.base + Math.sin(t * 2.2 + f.ph) * 0.07 + w * 0.05; });
  };
  return g;
}

/* ---------- Detail-Taverne ---------- */

function signTexture(text) {
  const c = document.createElement('canvas'); c.width = 256; c.height = 160; const x = c.getContext('2d');
  x.fillStyle = '#6b4426'; x.fillRect(0, 0, 256, 160);
  for (let i = 0; i < 5; i++) { x.fillStyle = '#0002'; x.fillRect(0, i * 32 + 30, 256, 2); }
  x.strokeStyle = '#2b1a0e'; x.lineWidth = 10; x.strokeRect(5, 5, 246, 150);
  x.fillStyle = '#e8b83a'; x.font = 'bold 30px Georgia, serif'; x.textAlign = 'center'; x.fillText(text, 128, 52);
  x.fillStyle = '#d8d0c0'; x.fillRect(104, 72, 40, 54); x.fillStyle = '#e8b83a'; x.fillRect(108, 80, 32, 42);
  x.strokeStyle = '#d8d0c0'; x.lineWidth = 8; x.beginPath(); x.arc(148, 98, 14, -1.2, 1.2); x.stroke();
  x.fillStyle = '#fff'; x.beginPath(); x.ellipse(124, 72, 24, 9, 0, 0, 7); x.fill();
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; return t;
}

function window2(x, y, z, ry, { w = 0.5, h = 0.6, shutters = true, r } = {}) {
  const g = new THREE.Group(); g.position.set(x, y, z); g.rotation.y = ry;
  g.add(box(w, h, 0.06, glow(0xffb75a, 1.1)));
  g.add(box(w + 0.12, 0.08, 0.12, W.dark, 0, h / 2 + 0.04, 0.02)); g.add(box(w + 0.16, 0.08, 0.16, W.dark, 0, -h / 2 - 0.04, 0.04));
  g.add(box(0.06, h, 0.1, W.dark, -w / 2 - 0.03, 0, 0.02)); g.add(box(0.06, h, 0.1, W.dark, w / 2 + 0.03, 0, 0.02));
  g.add(box(0.04, h, 0.08, W.dark, 0, 0, 0.03)); g.add(box(w, 0.04, 0.08, W.dark, 0, 0, 0.03));
  if (shutters) for (const s of [-1, 1]) {
    const p = new THREE.Group(); p.position.set(s * (w / 2 + 0.06), 0, 0.05); p.rotation.y = s * (1.9 + (r ? r() * 0.5 : 0));
    const sh = box(w / 2, h, 0.04, tint(0x3c6f6a, r || Math.random, 0.1), s * w / 4, 0, 0); p.add(sh);
    p.add(box(w / 2 - 0.06, 0.05, 0.05, W.dark, s * w / 4, h * 0.3, 0.03)); p.add(box(w / 2 - 0.06, 0.05, 0.05, W.dark, s * w / 4, -h * 0.3, 0.03));
    g.add(p);
  }
  return g;
}

export function createTavernHD() {
  const g = new THREE.Group(), r = rng(11);
  const Wd = 4.2, Dp = 3.4, H1 = 1.7, H2 = 1.5;
  g.add(box(Wd + 0.4, 0.3, Dp + 0.4, W.stone2, 0, 0.15, 0));
  // Erdgeschoss aus Stein
  g.add(box(Wd, H1, Dp, W.stone, 0, 0.3 + H1 / 2, 0));
  for (const [cx, cz] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) for (let y = 0.45, k = 0; y < H1 + 0.2; y += 0.3, k++) {
    const long = k % 2 === 0;
    g.add(box(long ? 0.5 : 0.3, 0.26, long ? 0.3 : 0.5, tint(0xb0aa9c, r), cx * (Wd / 2 - (long ? 0.2 : 0.1)), y, cz * (Dp / 2 - (long ? 0.1 : 0.2))));
  }
  for (let i = 0; i < 26; i++) {
    const face = i % 2 ? 1 : -1, sx = (r() - 0.5) * (Wd - 0.8), sy = 0.5 + r() * (H1 - 0.4);
    g.add(box(0.3 + r() * 0.25, 0.16 + r() * 0.1, 0.06, tint(W.stone, r, 0.2), sx, sy, face * (Dp / 2 + 0.02)));
  }
  // Obergeschoss: Fachwerk, leicht schief und überstehend
  const up = new THREE.Group(); up.position.y = 0.3 + H1; up.rotation.z = 0.018; up.rotation.y = 0.012; g.add(up);
  const UW = Wd + 0.4, UD = Dp + 0.4;
  up.add(box(UW + 0.1, 0.16, UD + 0.1, W.dark, 0, 0.08, 0));
  up.add(box(UW, H2, UD, W.plaster, 0, 0.16 + H2 / 2, 0));
  const beam = (w, h, d, x, y, z, rot = 0, axis = 'z') => { const b = box(w, h, d, W.dark, x, y, z); b.rotation[axis] = rot; up.add(b); };
  for (const s of [1, -1]) {
    for (let i = 0; i <= 5; i++) beam(0.12, H2, 0.06, -UW / 2 + i * UW / 5, 0.16 + H2 / 2, s * (UD / 2 + 0.02));
    beam(UW, 0.12, 0.06, 0, 0.16 + H2, s * (UD / 2 + 0.02));
    for (const i of [0, 4]) beam(0.1, Math.hypot(UW / 5, H2) * 0.98, 0.05, -UW / 2 + (i + 0.5) * UW / 5, 0.16 + H2 / 2, s * (UD / 2 + 0.04), (i ? -1 : 1) * Math.atan2(UW / 5, H2));
    for (let i = 0; i <= 4; i++) beam(0.06, H2, 0.12, s * (UW / 2 + 0.02), 0.16 + H2 / 2, -UD / 2 + i * UD / 4);
    beam(0.06, 0.12, UD, s * (UW / 2 + 0.02), 0.16 + H2, 0);
  }
  // Fenster
  for (const x of [-1.3, 1.3]) g.add(window2(x, 1.2, Dp / 2 + 0.03, 0, { r }));
  for (const x of [-1.25, 0, 1.25]) up.add(window2(x * 1.15 - 0.15, 0.95, UD / 2 + 0.05, 0, { w: 0.45, h: 0.55, r }));
  up.add(window2(UW / 2 + 0.05, 0.95, 0, Math.PI / 2, { w: 0.45, h: 0.55, r }));
  g.add(window2(-Wd / 2 - 0.03, 1.2, 0, -Math.PI / 2, { r }));
  // Tür mit Rundbogen
  g.add(box(0.85, 1.05, 0.1, W.dark, 0, 0.82, Dp / 2 + 0.03));
  const arch = mesh(new THREE.CylinderGeometry(0.425, 0.425, 0.1, 12, 1, false, -Math.PI / 2, Math.PI), W.dark);
  arch.rotation.x = Math.PI / 2; arch.position.set(0, 1.35, Dp / 2 + 0.03); g.add(arch);
  for (let i = 0; i < 4; i++) g.add(box(0.03, 1.2, 0.02, 0x3a2414, -0.3 + i * 0.2, 0.9, Dp / 2 + 0.09));
  for (const y of [0.55, 1.15]) g.add(box(0.8, 0.06, 0.03, W.iron, 0, y, Dp / 2 + 0.1));
  for (let i = 0; i < 9; i++) { const a = Math.PI * i / 8; g.add(box(0.14, 0.2, 0.12, tint(0xb0aa9c, r), Math.cos(a) * 0.55, 1.35 + Math.sin(a) * 0.55, Dp / 2 + 0.04)); }
  g.add(box(1.1, 0.12, 0.5, W.stone2, 0, 0.36, Dp / 2 + 0.3));
  g.add(lantern(0.75, 1.65, Dp / 2 + 0.2));
  // Dach mit Schindeln
  const roofG = new THREE.Group(); roofG.position.y = 0.16 + H2; up.add(roofG);
  const RH = 1.7, half = UW / 2 + 0.3, slope = Math.hypot(half, RH), ang = Math.atan2(RH, half);
  for (const s of [1, -1]) {
    const rows = Math.ceil(slope / 0.26);
    for (let i = 0; i < rows; i++) {
      const d = slope - i * 0.26 - 0.13;
      const cx = s * (half - Math.cos(ang) * (slope - d)), cy = Math.sin(ang) * (slope - d);
      const strip = new THREE.Group(); strip.position.set(cx, cy, 0); strip.rotation.z = s * -ang;
      const cols = 9;
      for (let k = 0; k < cols; k++) {
        const t = box(0.3, 0.06, (UD + 0.5) / cols - 0.02, tint(i % 2 ? 0x9e3b2a : 0xb04a33, r, 0.16), 0, 0, -(UD + 0.5) / 2 + (k + 0.5) * (UD + 0.5) / cols + (i % 2) * 0.08);
        t.rotation.z = (r() - 0.5) * 0.08; strip.add(t);
      }
      roofG.add(strip);
    }
  }
  const ridge = box(0.22, 0.18, UD + 0.6, W.dark, 0, RH + 0.05, 0); roofG.add(ridge);
  for (const s of [1, -1]) {
    const tri = new THREE.Shape(); tri.moveTo(-UW / 2, 0); tri.lineTo(UW / 2, 0); tri.lineTo(0, RH - 0.05); tri.closePath();
    const gable = mesh(new THREE.ShapeGeometry(tri), mat(W.plaster, { side: THREE.DoubleSide })); gable.position.z = s * UD / 2; roofG.add(gable);
    const b1 = box(0.1, slope * 0.92, 0.07, W.dark, -UW / 4, RH / 2, s * (UD / 2 + 0.03)); b1.rotation.z = -(Math.PI / 2 - ang); roofG.add(b1);
    const b2 = b1.clone(); b2.position.x = UW / 4; b2.rotation.z = Math.PI / 2 - ang; roofG.add(b2);
    roofG.add(box(0.1, RH * 0.8, 0.07, W.dark, 0, RH * 0.4, s * (UD / 2 + 0.03)));
  }
  // Schornstein mit Rauch
  const ch = new THREE.Group(); ch.position.set(1.3, 0, -0.6); g.add(ch);
  for (let y = 2.0, i = 0; y < 5.4; y += 0.28, i++) ch.add(box(0.62 + (r() - 0.5) * 0.06, 0.26, 0.62, tint(W.stone, r, 0.2), (r() - 0.5) * 0.04, y, 0));
  ch.add(box(0.75, 0.12, 0.75, W.stone2, 0, 5.45, 0));
  const sm = smoke(); sm.position.set(1.3, 5.6, -0.6); g.add(sm);
  // Schwingendes Schild
  const arm = box(1.1, 0.08, 0.08, W.iron, Wd / 2 + 0.35, 2.4, Dp / 2 + 0.25); g.add(arm);
  const brace = box(0.06, 0.6, 0.06, W.iron, Wd / 2 + 0.05, 2.15, Dp / 2 + 0.25); brace.rotation.z = 0.8; g.add(brace);
  const sign = new THREE.Group(); sign.position.set(Wd / 2 + 0.6, 2.36, Dp / 2 + 0.25); g.add(sign);
  const board = mesh(new THREE.BoxGeometry(0.9, 0.56, 0.06), [mat(W.dark), mat(W.dark), mat(W.dark), mat(W.dark),
    new THREE.MeshStandardMaterial({ map: signTexture('Zum Rumfass') }), new THREE.MeshStandardMaterial({ map: signTexture('Zum Rumfass') })]);
  board.position.y = -0.45; board.rotation.y = Math.PI / 2; sign.add(board);
  for (const z of [-0.3, 0.3]) sign.add(box(0.02, 0.17, 0.02, W.iron, 0, -0.09, z));
  // Requisiten
  const props = [[-1.7, 2.1, 0.8], [-1.25, 2.15, 0.75], [-1.5, 2.6, 0.75]];
  props.forEach(([x, z, s], i) => { const b = createBarrel(); b.scale.setScalar(s); b.position.set(x, i === 2 ? 0.3 + 0.62 : 0.3, z); g.add(b); });
  g.add(box(0.6, 0.6, 0.6, W.pale, 1.7, 0.6, 2.2)); g.add(box(0.4, 0.4, 0.4, W.light, 1.6, 1.1, 2.15));
  g.add(box(1.2, 0.08, 0.35, W.mid, 1.0, 0.65, 2.0));
  for (const x of [0.55, 1.45]) g.add(box(0.08, 0.35, 0.3, W.dark, x, 0.47, 2.0));
  for (const x of [0.8, 1.2]) g.add(cyl(0.06, 0.06, 0.14, W.pale, 8, x, 0.76, 2.0));
  g.userData.name = 'Taverne (Detail)';
  g.userData.update = t => { sign.rotation.x = Math.sin(t * 1.6) * 0.18 + Math.sin(t * 0.7) * 0.06; };
  return collectUpdates(g);
}

/* ---------- Fischerhütte auf Stelzen ---------- */

function plankWall(w, h, axis, r, color = W.light) {
  const g = new THREE.Group(), n = Math.round(h / 0.22);
  for (let i = 0; i < n; i++) {
    const p = box(w + (r() - 0.5) * 0.15, 0.2, 0.07, tint(color, r, 0.2), (r() - 0.5) * 0.05, 0.11 + i * 0.22, (r() - 0.5) * 0.02);
    p.rotation.z = (r() - 0.5) * 0.04; g.add(p);
  }
  if (axis === 'x') g.rotation.y = Math.PI / 2;
  return g;
}
function thatchRoof(w, d, h, r) {
  const g = new THREE.Group();
  for (let l = 0; l < 3; l++) {
    const k = 1 - l * 0.14;
    const s = new THREE.Shape(); s.moveTo(-w / 2 * k - 0.35, 0); s.lineTo(w / 2 * k + 0.35, 0); s.lineTo(0, h * k); s.closePath();
    const geo = new THREE.ExtrudeGeometry(s, { depth: d + 0.7 - l * 0.12, bevelEnabled: false });
    geo.translate(0, 0, -(d + 0.7 - l * 0.12) / 2);
    const m = mesh(geo, l % 2 ? W.straw2 : W.straw); m.position.y = l * 0.22; g.add(m);
  }
  // Ausgefranste Traufe
  for (const s of [1, -1]) for (let z = -(d + 0.7) / 2; z <= (d + 0.7) / 2; z += 0.18) {
    const c = mesh(new THREE.ConeGeometry(0.1, 0.35 + r() * 0.2, 4), tint(W.straw, r, 0.15));
    c.rotation.z = Math.PI; c.position.set(s * (w / 2 + 0.3), -0.1, z); g.add(c);
  }
  g.add(box(0.24, 0.24, d + 0.6, W.straw2, 0, 0.44 + h * 0.72 - 0.05, 0));
  return g;
}
function rowboat(r) {
  const H = makeHull({ L: 2.4, W: 0.5, D: 0.32, deck: 0.18, bowRise: 0.12, sternRise: 0.08, transom: 0.7, nS: 16, nP: 8,
    color: (c, x, y) => c.set(y > 0.1 ? 0x3c6f6a : Math.floor((y + 1) / 0.1) % 2 ? 0x8a5a33 : 0x7a4e2c) });
  const g = new THREE.Group(); g.add(H.mesh);
  for (const x of [-0.4, 0.4]) g.add(box(0.12, 0.04, 0.85, W.pale, x, 0.05, 0));
  const oar = box(1.8, 0.04, 0.07, W.pale, 0.1, 0.18, 0.2); oar.rotation.y = 0.2; g.add(oar);
  return g;
}

export function createStiltHouse() {
  const g = new THREE.Group(), r = rng(21);
  const DW = 4.6, DD = 3.8, DY = 1.9;
  // Stelzen
  for (const x of [-2.1, 0, 2.1]) for (const z of [-1.7, 1.7]) {
    const p = cyl(0.11, 0.14, DY + 0.6, tint(W.dark, r), 6, x + (r() - 0.5) * 0.1, (DY - 0.6) / 2 + 0.3, z); p.rotation.set((r() - 0.5) * 0.06, 0, (r() - 0.5) * 0.06); g.add(p);
  }
  for (const z of [-1.7, 1.7]) { const b = box(4.4, 0.08, 0.08, W.dark, 0, 0.8, z); b.rotation.z = 0.32; g.add(b); }
  // Plankenboden
  for (let i = 0; i < 17; i++) g.add(box(0.27, 0.1, DD + (r() - 0.5) * 0.2, tint(W.pale, r, 0.18), -DW / 2 + 0.14 + i * 0.28, DY, (r() - 0.5) * 0.08));
  // Steg vorne
  for (let i = 0; i < 6; i++) g.add(box(1.1, 0.08, 0.25, tint(W.pale, r, 0.18), 1.2, DY - 0.02, DD / 2 + 0.2 + i * 0.27));
  for (const x of [0.7, 1.7]) g.add(cyl(0.07, 0.08, DY + 0.5, W.dark, 6, x, DY / 2 - 0.2, DD / 2 + 1.5));
  // Wände
  const HW = 3.4, HD = 2.8, WH = 1.75, base = DY + 0.05;
  const walls = [[0, HD / 2, HW, 'z'], [0, -HD / 2, HW, 'z'], [HW / 2, 0, HD, 'x'], [-HW / 2, 0, HD, 'x']];
  walls.forEach(([x, z, w, ax]) => { const wl = plankWall(w, WH, ax, r); wl.position.set(x, base, z); g.add(wl); });
  for (const x of [-1, 1]) for (const z of [-1, 1]) g.add(box(0.16, WH + 0.1, 0.16, W.dark, x * HW / 2, base + WH / 2, z * HD / 2));
  g.add(box(0.75, 1.3, 0.08, W.dark, -0.7, base + 0.65, HD / 2 + 0.05));
  g.add(box(0.06, 0.12, 0.1, W.gold, -0.45, base + 0.65, HD / 2 + 0.1));
  g.add(window2(0.75, base + 1.0, HD / 2 + 0.06, 0, { w: 0.55, h: 0.5, r }));
  g.add(window2(HW / 2 + 0.06, base + 1.0, 0, Math.PI / 2, { w: 0.5, h: 0.5, r }));
  // Dach
  const roof = thatchRoof(HW, HD, 1.5, r); roof.position.y = base + WH; g.add(roof);
  // Schornstein, schief
  const ch = new THREE.Group(); ch.position.set(-1.0, base + WH, -0.6); ch.rotation.z = 0.08; g.add(ch);
  for (let i = 0; i < 9; i++) { const s = box(0.42, 0.22, 0.42, tint(W.stone, r, 0.25), (r() - 0.5) * 0.05, 0.6 + i * 0.22, (r() - 0.5) * 0.05); s.rotation.y = (r() - 0.5) * 0.2; ch.add(s); }
  const sm = smoke(8, 2.2); sm.position.set(-0.85, base + WH + 2.7, -0.6); g.add(sm);
  // Geländer mit Seil
  const railPts = [];
  for (let x = -2.2; x <= 2.21; x += 0.88) { g.add(box(0.08, 0.6, 0.08, W.dark, x, DY + 0.35, DD / 2 - 0.05)); railPts.push(new THREE.Vector3(x, DY + 0.6, DD / 2 - 0.05)); }
  for (let i = 0; i < railPts.length - 1; i++) {
    const a = railPts[i], b = railPts[i + 1], mid = a.clone().lerp(b, 0.5); mid.y -= 0.12;
    g.add(mesh(new THREE.TubeGeometry(new THREE.QuadraticBezierCurve3(a, mid, b), 8, 0.025, 4), W.rope));
  }
  // Fischernetz
  const netTex = (() => { const c = document.createElement('canvas'); c.width = c.height = 64; const x = c.getContext('2d'); x.strokeStyle = '#d9c9a0'; x.lineWidth = 2;
    for (let i = 0; i <= 64; i += 8) { x.beginPath(); x.moveTo(i, 0); x.lineTo(i, 64); x.moveTo(0, i); x.lineTo(64, i); x.stroke(); }
    const t = new THREE.CanvasTexture(c); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.repeat.set(4, 2); return t; })();
  const netGeo = new THREE.PlaneGeometry(1.8, 1.0, 8, 5); const np = netGeo.attributes.position;
  for (let i = 0; i < np.count; i++) np.setZ(i, Math.sin((np.getX(i) + 0.9) * 1.7) * 0.15 + (0.5 - np.getY(i)) * 0.25);
  const net = new THREE.Mesh(netGeo, new THREE.MeshStandardMaterial({ map: netTex, transparent: true, side: THREE.DoubleSide, alphaTest: 0.3 }));
  net.position.set(-1.2, DY + 0.15, DD / 2 + 0.1); g.add(net);
  // Hängende Fische
  const fishes = [];
  g.add(box(1.2, 0.05, 0.05, W.dark, 1.2, base + 1.55, HD / 2 + 0.45));
  for (let i = 0; i < 3; i++) {
    const f = new THREE.Group(); f.position.set(0.8 + i * 0.4, base + 1.55, HD / 2 + 0.45);
    f.add(box(0.01, 0.25, 0.01, W.rope, 0, -0.12, 0));
    const body = mesh(new THREE.ConeGeometry(0.08, 0.4, 5), 0x8fa3ad); body.position.y = -0.45; f.add(body);
    const tail = mesh(new THREE.ConeGeometry(0.08, 0.12, 3), 0x6d7f88); tail.position.y = -0.7; tail.rotation.z = Math.PI; f.add(tail);
    g.add(f); fishes.push(f);
  }
  // Laterne an Stange, Fässer, Krabbenkorb
  g.add(cyl(0.04, 0.05, 1.6, W.dark, 5, 1.85, DY + 0.8, DD / 2 + 1.4)); g.add(box(0.4, 0.04, 0.04, W.dark, 1.7, DY + 1.6, DD / 2 + 1.4));
  const lt = lantern(1.55, DY + 1.38, DD / 2 + 1.4); g.add(lt);
  const b1 = createBarrel(); b1.scale.setScalar(0.65); b1.position.set(2.0, DY + 0.05, -1.4); g.add(b1);
  const pot = cyl(0.3, 0.35, 0.4, W.pale, 8, 1.9, DY + 0.25, -0.7); g.add(pot);
  // Leiter & Ruderboot
  for (const x of [1.95, 2.35]) g.add(box(0.06, 2.2, 0.06, W.dark, x, DY - 0.9, DD / 2 + 1.65));
  for (let y = 0.1; y < DY; y += 0.3) g.add(box(0.46, 0.05, 0.05, W.pale, 2.15, y, DD / 2 + 1.65));
  const boat = rowboat(r); boat.position.set(-1.2, 0.25, DD / 2 + 1.9); boat.rotation.y = 0.15; g.add(boat);
  const rope = mesh(new THREE.TubeGeometry(new THREE.QuadraticBezierCurve3(new THREE.Vector3(0, 0.4, 0), new THREE.Vector3(0.5, 0.2, 0.3), new THREE.Vector3(1.1, 0.1, 0.9)), 8, 0.02, 4), W.rope);
  rope.position.set(-0.5, DY - 0.2, DD / 2 + 0.6); g.add(rope);
  g.userData.name = 'Fischerhütte';
  g.userData.update = t => {
    fishes.forEach((f, i) => { f.rotation.z = Math.sin(t * 1.8 + i) * 0.12; f.rotation.y = Math.sin(t * 0.9 + i * 2) * 0.4; });
    boat.position.y = 0.25 + Math.sin(t * 1.3) * 0.05; boat.rotation.z = Math.sin(t * 1.1) * 0.05;
  };
  return collectUpdates(g);
}

/* ---------- Totenkopf-Insel mit Wasserfall ---------- */

function torch(x, y, z) {
  const g = new THREE.Group(); g.position.set(x, y, z);
  g.add(cyl(0.05, 0.06, 1.3, W.dark, 5, 0, 0.65, 0));
  g.add(cyl(0.12, 0.08, 0.2, W.iron, 6, 0, 1.35, 0));
  const fire = mesh(new THREE.ConeGeometry(0.13, 0.4, 6), glow(0xff8a2a, 2.2)); fire.position.y = 1.62; g.add(fire);
  const core = mesh(new THREE.ConeGeometry(0.07, 0.25, 6), glow(0xffe07a, 2.5)); core.position.y = 1.58; g.add(core);
  g.userData.update = t => { const s = 1 + Math.sin(t * 15 + x) * 0.15; fire.scale.set(s, 1.2 - s * 0.2 + Math.sin(t * 9 + z) * 0.1, s); fire.rotation.y = t * 3; };
  return g;
}
function gull(radius, height, speed, phase) {
  const g = new THREE.Group(); g.userData.noBounds = true;
  const bird = new THREE.Group(); g.add(bird);
  const body = mesh(new THREE.ConeGeometry(0.08, 0.4, 5), 0xf4f4f0); body.rotation.x = Math.PI / 2; bird.add(body);
  const wings = [];
  for (const s of [1, -1]) {
    const geo = new THREE.BufferGeometry().setFromPoints([new THREE.Vector3(0, 0, -0.1), new THREE.Vector3(0, 0, 0.12), new THREE.Vector3(s * 0.55, 0, -0.05)]);
    geo.computeVertexNormals();
    const w = new THREE.Mesh(geo, mat(0xe9e9e4, { side: THREE.DoubleSide })); bird.add(w); wings.push([w, s]);
  }
  g.userData.update = t => {
    const a = t * speed + phase;
    bird.position.set(Math.cos(a) * radius, height + Math.sin(a * 2) * 0.4, Math.sin(a) * radius);
    bird.rotation.y = -a; bird.rotation.z = -0.25;
    wings.forEach(([w, s]) => w.rotation.z = s * Math.sin(t * 6 + phase) * 0.5);
  };
  return g;
}

export function createSkullIsland() {
  const g = new THREE.Group(), r = rng(77);
  // Wasser
  const wg = new THREE.CircleGeometry(10, 48, 0, Math.PI * 2); wg.rotateX(-Math.PI / 2);
  const wb = wg.attributes.position.array.slice();
  const water = new THREE.Mesh(wg, new THREE.MeshStandardMaterial({ color: 0x23b4c8, transparent: true, opacity: 0.8, roughness: 0.2, flatShading: true }));
  water.receiveShadow = true; g.add(water);
  const bed = mesh(new THREE.CylinderGeometry(10, 9.6, 1.2, 48), 0x1d8ea3); bed.position.y = -1.3; g.add(bed);
  // Strand (Lathe mit Rauschen)
  const prof = [new THREE.Vector2(0, 0.8), new THREE.Vector2(4.5, 0.7), new THREE.Vector2(6.2, 0.35), new THREE.Vector2(7.6, -0.3), new THREE.Vector2(8.2, -0.6)];
  const sand = new THREE.LatheGeometry(prof, 40); const sp = sand.attributes.position;
  for (let i = 0; i < sp.count; i++) { const x = sp.getX(i), z = sp.getZ(i), a = Math.atan2(z, x); const k = 1 + Math.sin(a * 3) * 0.08 + Math.sin(a * 7 + 1) * 0.04; sp.setX(i, x * k); sp.setZ(i, z * k); }
  sand.computeVertexNormals();
  g.add(mesh(sand, 0xf0d9a0));
  const grass = mesh(new THREE.CylinderGeometry(4.2, 4.8, 0.3, 20), 0x6fbf4a); grass.position.set(0.4, 0.85, -0.6); g.add(grass);
  // Totenkopf-Felsen
  const skullGeo = new THREE.IcosahedronGeometry(2.6, 2); const kp = skullGeo.attributes.position;
  for (let i = 0; i < kp.count; i++) { const x = kp.getX(i), y = kp.getY(i), z = kp.getZ(i); const n = 1 + (r() - 0.5) * 0.08; kp.setXYZ(i, x * n, y * (y < 0 ? 0.75 : 1.05) * n, z * n * 0.95); }
  skullGeo.computeVertexNormals();
  const skull = new THREE.Group(); skull.position.set(-0.6, 3.1, -2.2); g.add(skull);
  skull.add(mesh(skullGeo, 0xbdb5a6));
  const dark = mat(0x1d1814);
  for (const s of [-1, 1]) { const e = mesh(new THREE.SphereGeometry(0.62, 10, 8), dark); e.scale.set(1, 0.85, 0.6); e.position.set(s * 0.95, 0.35, 2.15); skull.add(e); }
  const nose = mesh(new THREE.ConeGeometry(0.3, 0.6, 3), dark); nose.rotation.z = Math.PI; nose.position.set(0, -0.45, 2.38); nose.scale.z = 0.5; skull.add(nose);
  const mouth = mesh(new THREE.SphereGeometry(1.0, 12, 8, 0, Math.PI * 2, 0, Math.PI / 2), dark); mouth.rotation.x = Math.PI; mouth.scale.set(1.2, 0.9, 0.7); mouth.position.set(0, -1.15, 1.75); skull.add(mouth);
  for (let i = -3; i <= 3; i++) skull.add(box(0.24, 0.32, 0.2, 0xd8d0bf, i * 0.3, -1.25, 2.18 - Math.abs(i) * 0.05));
  // Kiefer-/Felsbrocken
  for (let i = 0; i < 9; i++) {
    const rock = mesh(new THREE.DodecahedronGeometry(0.5 + r() * 0.7, 0), tint(0x8b8478, r, 0.2));
    const a = Math.PI * 0.75 + r() * Math.PI * 1.5; rock.position.set(-0.6 + Math.cos(a) * 2.6, 0.9 + r() * 0.5, -2.2 + Math.sin(a) * 2.2); rock.rotation.set(r(), r(), r()); g.add(rock);
  }
  // Moos & Palmen oben
  for (let i = 0; i < 5; i++) { const m = mesh(new THREE.IcosahedronGeometry(0.4 + r() * 0.3, 0), 0x4f9d3a); m.position.set(-0.6 + (r() - 0.5) * 2.5, 5.4 + r() * 0.3, -2.6 + (r() - 0.5) * 1.5); g.add(m); }
  const pTop = createPalmHD(5, 3.2); pTop.position.set(-1.4, 5.3, -2.8); pTop.scale.setScalar(0.7); g.add(pTop);
  // Wasserfall
  const fallTex = (() => { const c = document.createElement('canvas'); c.width = 64; c.height = 128; const x = c.getContext('2d');
    x.fillStyle = '#7fd6e6'; x.fillRect(0, 0, 64, 128);
    for (let i = 0; i < 40; i++) { x.fillStyle = `rgba(255,255,255,${0.3 + Math.random() * 0.6})`; x.fillRect(Math.random() * 64, Math.random() * 128, 2 + Math.random() * 3, 10 + Math.random() * 30); }
    const t = new THREE.CanvasTexture(c); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.repeat.set(1, 1.5); return t; })();
  const fallCurve = new THREE.CatmullRomCurve3([new THREE.Vector3(1.9, 5.0, -1.4), new THREE.Vector3(2.4, 4.4, -1.1), new THREE.Vector3(2.7, 2.5, -0.9), new THREE.Vector3(2.8, 0.9, -0.7)]);
  const fall = new THREE.Mesh(new THREE.TubeGeometry(fallCurve, 16, 0.32, 6), new THREE.MeshStandardMaterial({ map: fallTex, transparent: true, opacity: 0.85, roughness: 0.1 }));
  fall.scale.set(1, 1, 1); g.add(fall);
  const pool = mesh(new THREE.CircleGeometry(1.3, 16), new THREE.MeshStandardMaterial({ color: 0x5fd0df, roughness: 0.1 })); pool.rotation.x = -Math.PI / 2; pool.position.set(2.9, 1.01, -0.4); g.add(pool);
  const foam = [];
  for (let i = 0; i < 7; i++) { const f = mesh(new THREE.IcosahedronGeometry(0.18, 0), mat(0xffffff, { transparent: true, opacity: 0.85 })); f.position.set(2.8 + (r() - 0.5) * 0.8, 1.05, -0.6 + (r() - 0.5) * 0.6); g.add(f); foam.push(f); }
  const stream = mesh(new THREE.PlaneGeometry(0.6, 3.5), new THREE.MeshStandardMaterial({ map: fallTex, transparent: true, opacity: 0.8 })); stream.rotation.set(-Math.PI / 2, 0, -0.5); stream.position.set(4.3, 0.98, 1.0); g.add(stream);
  // Strandausstattung
  for (const [x, z, s] of [[4.5, 2.5, 11], [-4.6, 1.8, 12], [-3.2, 4.4, 13], [1.4, 4.8, 14]]) { const p = createPalmHD(s, 4.2 + (s % 3) * 0.6); p.position.set(x, 0.75 - (Math.hypot(x, z) > 5 ? 0.25 : 0), z); p.scale.setScalar(0.72); g.add(p); }
  const chest = createChest(); chest.position.set(-0.6, 0.85, 1.5); chest.rotation.y = 0.3; g.add(chest);
  const wreck = rowboat(r); wreck.position.set(-5.8, 0.15, -2.6); wreck.rotation.set(0.35, 1.2, 0.5); g.add(wreck);
  const br = createBarrel(); br.position.set(3.6, 0.7, 3.2); br.rotation.z = Math.PI / 2; br.scale.setScalar(0.8); g.add(br);
  for (const [x, z] of [[-2.2, 2.0], [1.0, 2.2]]) g.add(torch(x, 0.82, z));
  // Steg
  for (let i = 0; i < 7; i++) g.add(box(1.0, 0.08, 0.3, tint(W.pale, r, 0.2), 0, 0.55, 5.2 + i * 0.36));
  for (const x of [-0.45, 0.45]) for (const z of [5.4, 7.4]) g.add(cyl(0.07, 0.07, 1.4, W.dark, 5, x, 0, z));
  // Möwen
  for (let i = 0; i < 3; i++) g.add(gull(5 + i * 1.4, 7 + i * 0.8, 0.35 + i * 0.07, i * 2));
  g.userData.name = 'Totenkopf-Insel';
  g.userData.update = t => {
    fallTex.offset.y = t * 1.2;
    const a = wg.attributes.position.array;
    for (let i = 0; i < a.length; i += 3) { const d = Math.hypot(wb[i], wb[i + 2]); a[i + 1] = d > 7.5 ? Math.sin(wb[i] * 0.9 + t * 1.4) * 0.06 + Math.cos(wb[i + 2] * 0.8 + t) * 0.06 : 0; }
    wg.attributes.position.needsUpdate = true; wg.computeVertexNormals();
    foam.forEach((f, i) => { const k = (t * 0.8 + i / foam.length) % 1; f.scale.setScalar(0.6 + k * 1.2); f.material.opacity = 0.9 * (1 - k); });
  };
  return collectUpdates(g);
}

export const DETAIL_CATALOG = [
  { id: 'galleon', name: 'Galeone (Detail)', make: createGalleon, size: 13 },
  { id: 'tavernHD', name: 'Taverne (Detail)', make: createTavernHD, size: 8 },
  { id: 'stilt', name: 'Fischerhütte', make: createStiltHouse, size: 8 },
  { id: 'palmHD', name: 'Palme (Detail)', make: () => createPalmHD(3), size: 8 },
  { id: 'skull', name: 'Totenkopf-Insel', make: createSkullIsland, size: 14 },
];
