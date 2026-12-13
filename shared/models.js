// Gemeinsame, prozedural erzeugte 3D-Modelle (Low-Poly) für alle Projekte.
// Wird von der Lobby, dem Piraten-Spiel und dem Testraum genutzt.
import * as THREE from 'three';

import { mat, rng, fbm } from './kit.js';
import { createPalm, createBroadleafTree, createBush, createFern, createGrass, createBanana, createRock } from './nature.js';
import { createDock, createLighthouse } from './buildings.js';
import { createChest } from './kit.js';
export { mat, rng, fbm };

/* ---------- Insel ---------- */

export const ISLAND = {
  radius: 54,          // mittlerer Küstenradius
  reach: 68,           // weitester Küstenpunkt plus Rand (Hindernis für Seewege)
  size: 168,           // Kantenlänge des Geländes
  plateau: 1.2,        // Höhe der bebaubaren Fläche
  cell: 3,             // Rastergröße eines Bauplatzes
  grid: 23,            // Bauplätze liegen bei i, j in -grid..grid
  hill: { x: -17, z: -15, r: 9.5, h: 10 },   // Totenkopf-Berg
  // kleine Hügel und Felsnasen am Rand
  hills: [
    { x: 45, z: -31, r: 8, h: 6 },
    { x: -52, z: 10, r: 7, h: 4.5 },
    { x: -24, z: 47, r: 6, h: 3.5 },
  ],
  harbor: { x: 2, z: 45 },                  // Hafen im Süden (in einer runden Bucht)
  // Buchten (−) und Landzungen (+) an der Küste: Richtung in Grad (0 = Osten, 90 = Süden), Breite in Grad, Stärke
  coast: [
    { a: 90, w: 6, d: -0.1 },     // Hafenbucht zwischen zwei Landarmen
    { a: 73, w: 7, d: 0.13 },
    { a: 108, w: 5, d: 0.16 },
    { a: 34, w: 12, d: -0.2 },
    { a: -138, w: 15, d: -0.17 },
    { a: -80, w: 5, d: -0.14 },
    { a: 162, w: 8, d: -0.12 },
    { a: -6, w: 4, d: -0.13 },
    { a: -38, w: 14, d: 0.1 },
    { a: 130, w: 13, d: 0.12 },
    { a: -110, w: 10, d: 0.08 },
    { a: 192, w: 12, d: 0.05 },
  ],
};

function smooth(a, b, t) { t = Math.min(1, Math.max(0, (t - a) / (b - a))); return t * t * (3 - 2 * t); }

// Küstenradius je Himmelsrichtung: weiche Wellen statt eines Kreises
function coastRadius(a) {
  let k = 1 + 0.09 * Math.cos(2 * (a - 0.35)) + 0.05 * Math.sin(3 * a + 1.9) + 0.035 * Math.sin(5 * a + 0.4)
    + 0.12 * fbm(Math.cos(a) * 2.2 + 3, Math.sin(a) * 2.2 + 3, 5, 4);
  const deg = a * 180 / Math.PI;
  for (const c of ISLAND.coast) {
    const da = ((deg - c.a) % 360 + 540) % 360 - 180;
    k += c.d * Math.exp(-((da / c.w) ** 2));
  }
  return ISLAND.radius * k;
}

// "Inselfaktor": 0 an der Küste, ~1 in der Mitte, negativ im Meer
export function islandShape(x, z) {
  const len = Math.hypot(x, z);
  let t = 1 - len / coastRadius(Math.atan2(z, x));
  t += fbm(x * 0.04, z * 0.04, 7, 3) * 0.13 + fbm(x * 0.11, z * 0.11, 8, 3) * 0.05;
  // runde Hafenbucht
  const h = ISLAND.harbor;
  t -= Math.exp(-((x - h.x) ** 2 + (z - h.z - 6) ** 2) / 70) * 0.22;
  return t;
}
function bump(x, z, p) { return Math.max(0, 1 - Math.hypot(x - p.x, z - p.z) / p.r); }
function hillAmount(x, z) {
  let m = bump(x, z, ISLAND.hill);
  for (const h of ISLAND.hills) m = Math.max(m, bump(x, z, h));
  return m;
}
export function islandHeight(x, z) {
  const t = islandShape(x, z);
  let h;
  if (t < 0) h = Math.max(-14, t * 22);
  else h = smooth(0, 0.08, t) * ISLAND.plateau;
  if (t > 0) for (const p of [ISLAND.hill, ...ISLAND.hills]) {
    const k0 = bump(x, z, p); if (k0 <= 0) continue;
    const k = k0 * k0 * (3 - 2 * k0);
    h += k * p.h * (0.8 + 0.35 * fbm(x * 0.2, z * 0.2, 3, 3)) * smooth(0, 0.2, t);
  }
  // zum Rand des Geländes hin sanft in die Tiefe
  const edge = Math.max(Math.abs(x), Math.abs(z)) / (ISLAND.size / 2);
  if (edge > 0.8) h = h + (-14 - h) * smooth(0.8, 1, edge);
  return h;
}

// Liste der bebaubaren Rasterfelder
export function buildCells() {
  const cs = ISLAND.cell, cells = [];
  const n = ISLAND.grid;
  for (let i = -n; i <= n; i++) for (let j = -n; j <= n; j++) {
    const x = i * cs, z = j * cs;
    let ok = true;
    for (const [dx, dz] of [[0, 0], [-1.6, -1.6], [1.6, -1.6], [-1.6, 1.6], [1.6, 1.6]]) {
      const px = x + dx, pz = z + dz;
      if (islandShape(px, pz) < 0.1 || hillAmount(px, pz) > 0.02) { ok = false; break; }
    }
    if (Math.hypot(x - ISLAND.harbor.x, z - ISLAND.harbor.z) < 7) ok = false;
    if (ok) cells.push({ i, j, x, z });
  }
  return cells;
}

const SAND = new THREE.Color(0xf0d9a0), SAND_WET = new THREE.Color(0xc9ae74), GRASS = new THREE.Color(0x6fbf4a),
  GRASS2 = new THREE.Color(0x5fac42), ROCK = new THREE.Color(0x8b8478), ROCK2 = new THREE.Color(0x6b655c), SEABED = new THREE.Color(0xd8c08a), DEEP = new THREE.Color(0x157a90);

export function createIslandTerrain({ size = ISLAND.size, seg = 210 } = {}) {
  const g = new THREE.PlaneGeometry(size, size, seg, seg);
  g.rotateX(-Math.PI / 2);
  const p = g.attributes.position;
  for (let i = 0; i < p.count; i++) p.setY(i, islandHeight(p.getX(i), p.getZ(i)));
  const geo = g.toNonIndexed();
  geo.computeVertexNormals();
  const pos = geo.attributes.position, nrm = geo.attributes.normal;
  const col = new Float32Array(pos.count * 3), c = new THREE.Color();
  for (let f = 0; f < pos.count; f += 3) {
    let y = 0, x = 0, z = 0;
    for (let k = 0; k < 3; k++) { y += pos.getY(f + k); x += pos.getX(f + k); z += pos.getZ(f + k); }
    y /= 3; x /= 3; z /= 3;
    const slope = 1 - nrm.getY(f);
    const n = fbm(x * 0.3, z * 0.3, 11, 2);
    if (y < -0.2) c.copy(SEABED).lerp(DEEP, Math.min(1, -y / 7));
    else if (y < 0.15) c.copy(SAND_WET);
    else if (y < 0.85) c.copy(SAND);
    else if (slope > 0.35 || y > 6.5) c.copy(n > 0 ? ROCK : ROCK2);
    else if (y > 3) c.copy(GRASS2).lerp(ROCK, (y - 3) / 4);
    else c.copy(n > 0.05 ? GRASS : GRASS2);
    for (let k = 0; k < 3; k++) col.set([c.r, c.g, c.b], (f + k) * 3);
  }
  geo.setAttribute('color', new THREE.BufferAttribute(col, 3));
  const m = new THREE.Mesh(geo, new THREE.MeshStandardMaterial({ vertexColors: true, flatShading: true, roughness: 0.95 }));
  m.receiveShadow = true; m.castShadow = true;
  m.name = 'terrain';
  return m;
}

export function createWater({ size = 400, seg = 80, color = 0x2bb3c9 } = {}) {
  const g = new THREE.PlaneGeometry(size, size, seg, seg);
  g.rotateX(-Math.PI / 2);
  const m = new THREE.Mesh(g, waterMaterial(color));
  m.receiveShadow = true;
  m.position.y = 0.05;
  m.userData.update = (t) => { m.material.userData.uTime.value = t; };
  return m;
}

// Wellen im Vertex-Shader (mehrere Richtungswellen, Weltkoordinaten), hellere Kämme und Glitzern im Fragment-Shader.
// Flat-Shading leitet die Normalen aus den verschobenen Ecken ab – keine Normalenberechnung auf der CPU.
const WAVE_GLSL = `
uniform float uTime;
varying float vWave;
varying vec2 vWorld;
float waveH(vec2 p, float t) {
  float h = sin(dot(p, vec2(0.18, 0.04)) + t * 1.1) * 0.10;
  h += cos(dot(p, vec2(-0.05, 0.21)) + t * 0.9) * 0.10;
  h += sin(dot(p, vec2(0.37, 0.29)) - t * 1.7) * 0.045;
  h += sin(dot(p, vec2(-0.52, 0.61)) + t * 2.3) * 0.022;
  return h;
}`;
function waterMaterial(color) {
  const mat = new THREE.MeshStandardMaterial({ color, transparent: true, opacity: 0.78, roughness: 0.25, metalness: 0.1, flatShading: true });
  const uTime = { value: 0 };
  mat.userData.uTime = uTime;
  mat.onBeforeCompile = sh => {
    sh.uniforms.uTime = uTime;
    sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\n' + WAVE_GLSL)
      .replace('#include <begin_vertex>', `#include <begin_vertex>
        vec2 wp = (modelMatrix * vec4(transformed, 1.0)).xz;
        float wh = waveH(wp, uTime);
        transformed.y += wh; vWave = wh; vWorld = wp;`);
    sh.fragmentShader = sh.fragmentShader.replace('#include <common>', '#include <common>\nuniform float uTime;\nvarying float vWave;\nvarying vec2 vWorld;')
      .replace('#include <color_fragment>', `#include <color_fragment>
        float crest = smoothstep(0.1, 0.24, vWave);
        diffuseColor.rgb = mix(diffuseColor.rgb * (0.9 + vWave * 0.9), vec3(0.86, 0.97, 1.0), crest * 0.45);
        diffuseColor.a = min(1.0, diffuseColor.a + crest * 0.15);`)
      .replace('#include <emissivemap_fragment>', `#include <emissivemap_fragment>
        float sp = sin(dot(vWorld, vec2(1.73, 0.61)) + uTime * 1.9) * sin(dot(vWorld, vec2(-0.47, 1.29)) - uTime * 1.4) * sin(dot(vWorld, vec2(0.83, -1.07)) + uTime * 0.7);
        float mask = smoothstep(0.35, 1.0, sin(dot(vWorld, vec2(0.11, 0.07)) + uTime * 0.23) * sin(dot(vWorld, vec2(-0.06, 0.13)) - uTime * 0.17) + 0.6);
        totalEmissiveRadiance += vec3(1.0, 0.98, 0.9) * pow(max(sp, 0.0), 18.0) * 1.8 * mask * (0.35 + crest);`);
  };
  return mat;
}

// Schaumring an der Küste
function createFoam() {
  const pts = [];
  for (let a = 0; a < Math.PI * 2; a += 0.012) {
    // Küstenlinie per Bisektion suchen
    let lo = 0, hi = ISLAND.reach + 6;
    for (let k = 0; k < 18; k++) { const mid = (lo + hi) / 2; islandHeight(Math.cos(a) * mid, Math.sin(a) * mid) > 0.12 ? lo = mid : hi = mid; }
    pts.push(new THREE.Vector3(Math.cos(a) * hi, 0.18, Math.sin(a) * hi));
  }
  const curve = new THREE.CatmullRomCurve3(pts, true);
  const g = new THREE.TubeGeometry(curve, 700, 0.22, 4, true);
  g.scale(1, 0.2, 1);
  const m = new THREE.Mesh(g, new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.55 }));
  m.userData.update = shoreFoam(m, g, 0);
  return m;
}
// Brandung: der Schaumring pulsiert, ein zweiter Ring läuft immer wieder von außen auf den Strand zu und verebbt
export function shoreFoam(m, geo, seed = 0) {
  const wash = [0, 1].map(() => { const w = new THREE.Mesh(geo, new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0, depthWrite: false })); w.raycast = () => {}; m.add(w); return w; });
  return t => {
    m.material.opacity = 0.4 + Math.sin(t * 1.6 + seed) * 0.15;
    m.scale.set(1 + Math.sin(t * 1.6 + seed) * 0.004, 1, 1 + Math.sin(t * 1.6 + seed) * 0.004);
    wash.forEach((w, i) => {
      const k = (t * 0.16 + seed * 0.1 + i * 0.5) % 1, s = 1 + 0.045 * (1 - k) * (1 - k);
      w.scale.set(s, 1 + k, s); w.material.opacity = Math.sin(k * Math.PI) * 0.4 * (1 - k * 0.5);
    });
  };
}

/* ---------- Komplette Insel-Szene ---------- */

export function createIsland({ withWater = true, waterSize = 1600, decor = true } = {}) {
  const g = new THREE.Group();
  g.add(createIslandTerrain());
  if (withWater) {
    const w = createWater({ size: waterSize, seg: 120 }); g.add(w); g.add(createFoam());
    const floor = new THREE.Mesh(new THREE.PlaneGeometry(waterSize, waterSize).rotateX(-Math.PI / 2), new THREE.MeshStandardMaterial({ color: DEEP, roughness: 1 }));
    floor.position.y = -14.02; g.add(floor);
  }
  if (decor) {
    const r = rng(42);
    const cells = buildCells();
    const cellSet = new Set(cells.map(c => c.i + ',' + c.j)), cs = ISLAND.cell;
    const nearCell = (x, z, m = 2.1) => {
      const i0 = Math.round(x / cs), j0 = Math.round(z / cs);
      for (let i = i0 - 1; i <= i0 + 1; i++) for (let j = j0 - 1; j <= j0 + 1; j++)
        if (cellSet.has(i + ',' + j) && Math.abs(i * cs - x) < m && Math.abs(j * cs - z) < m) return true;
      return false;
    };
    const spot = (minT, maxT, maxH = 99, minH = -99) => {
      for (let k = 0; k < 60; k++) {
        const a = r() * Math.PI * 2, d = r() * ISLAND.reach, x = Math.cos(a) * d, z = Math.sin(a) * d;
        const t = islandShape(x, z), h = islandHeight(x, z);
        if (t < minT || t > maxT || h > maxH || h < minH || nearCell(x, z) || Math.hypot(x - ISLAND.harbor.x, z - ISLAND.harbor.z) < 7) continue;
        return { x, z, h };
      }
      return null;
    };
    const put = (o, p, sink = 0.05) => { if (!p) return; o.position.set(p.x, p.h - sink, p.z); o.rotation.y = r() * 6.28; g.add(o); };
    for (let i = 0; i < 80; i++) put(createPalm(100 + i, 4.6 + r() * 2), spot(0.03, 0.3, 3.5));
    for (let i = 0; i < 18; i++) put(createPalm(200 + i, 4 + r() * 1.6), spot(0.2, 1, 6, 2));
    for (let i = 0; i < 16; i++) put(createBroadleafTree(300 + i, 3.8 + r() * 1.4), spot(0.16, 1, 5));
    for (let i = 0; i < 22; i++) put(createBanana(400 + i, 1.3 + r() * 0.6), spot(0.12, 1, 4));
    for (let i = 0; i < 80; i++) put(createBush(500 + i, 0.6 + r() * 0.5, r() > 0.6), spot(0.08, 1, 6));
    for (let i = 0; i < 46; i++) put(createFern(600 + i, 0.5 + r() * 0.3), spot(0.12, 1, 7));
    for (let i = 0; i < 140; i++) put(createGrass(700 + i, 0.25 + r() * 0.2), spot(0.06, 1, 7), 0.02);
    for (let i = 0; i < 30; i++) put(createRock(800 + i, 0.4 + r() * 0.8), spot(0.0, 0.12, 2, -1.5), 0.15);
    for (let i = 0; i < 16; i++) put(createRock(900 + i, 0.6 + r() * 1.2), spot(0.15, 1, 99, 3.5), 0.2);
    for (let i = 0; i < 18; i++) put(createRock(950 + i, 0.5 + r() * 1.0), spot(0.1, 1, 99, 1.9), 0.2);
    // Hafen im Süden
    const dock = createDock();
    const hx = ISLAND.harbor.x, hz = ISLAND.harbor.z - 4;
    dock.position.set(hx, 0.25, hz); g.add(dock);
    // Schatz am Fuß des Berges
    const chest = createChest(); chest.rotation.y = 0.6; chest.scale.setScalar(1.0);
    const cx = ISLAND.hill.x + 6, cz = ISLAND.hill.z + 5;
    chest.position.set(cx, islandHeight(cx, cz), cz); g.add(chest);
    // Leuchtturm auf einer Landspitze
    let best = null;
    for (let a = 0; a < Math.PI * 2; a += 0.05) {
      for (let d = ISLAND.reach; d > 10; d -= 0.5) {
        const x = Math.cos(a) * d, z = Math.sin(a) * d;
        if (islandShape(x, z) > 0.06) { if (!best || d > best.d) best = { x, z, d }; break; }
      }
    }
    if (best) { const lh = createLighthouse(); lh.position.set(best.x, islandHeight(best.x, best.z), best.z); g.add(lh); }
  }
  const updaters = [];
  g.traverse(o => o !== g && o.userData.update && updaters.push(o.userData.update));
  g.userData.update = (t) => updaters.forEach(u => u(t));
  g.userData.name = 'Pirateninsel';
  return g;
}

/* ---------- Himmel & Licht ---------- */

export function createSky(top = 0x3d9be0, bottom = 0xcfeefa) {
  const geo = new THREE.SphereGeometry(900, 24, 12);
  const m = new THREE.ShaderMaterial({
    side: THREE.BackSide, depthWrite: false,
    uniforms: { top: { value: new THREE.Color(top) }, bottom: { value: new THREE.Color(bottom) } },
    vertexShader: 'varying vec3 vP; void main(){ vP = normalize(position); gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.0); }',
    fragmentShader: 'uniform vec3 top; uniform vec3 bottom; varying vec3 vP; void main(){ float h = clamp(vP.y*1.6+0.05,0.0,1.0); gl_FragColor = vec4(mix(bottom, top, h),1.0); }',
  });
  const s = new THREE.Mesh(geo, m); s.renderOrder = -1;
  return s;
}

export function addLights(scene, { shadowSize = 60 } = {}) {
  scene.add(new THREE.HemisphereLight(0xdff4ff, 0x8a6f4a, 1.4));
  const sun = new THREE.DirectionalLight(0xfff1d6, 2.4);
  sun.position.set(40, 60, 25);
  sun.castShadow = true;
  sun.shadow.mapSize.set(2048, 2048);
  const c = sun.shadow.camera; c.left = -shadowSize; c.right = shadowSize; c.top = shadowSize; c.bottom = -shadowSize; c.far = 200;
  sun.shadow.bias = -0.0005; sun.shadow.normalBias = 0.03;
  scene.add(sun);
  return sun;
}

