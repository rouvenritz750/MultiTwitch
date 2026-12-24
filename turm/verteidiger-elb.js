// Grenzwacht – Elben-Schützen (Stufe 1–3). Besitzer: Agent Elben.
// export function erzeugeElb(stufe) → { gruppe, bogenspitze, update(dt, z), drawCalls, dreiecke }
//
// Aufbau: je Gelenk ein zusammengeführtes Mesh mit Vertex-Farben (Beine, Rumpf, Kopf, Bogenarm, Oberarm,
// Unterarm, Bogen inkl. Sehne und aufgelegtem Pfeil) → 7 Draw-Calls, Stufe III + 1 für Lichtfunken.
// Ein eigenes Shader-Attribut „fx“ steuert je Ecke: Leuchten, Wind (Haar/Umhang), Pfeil sichtbar, Metallglanz.
// Der Bogen biegt sich über ein Morph-Ziel (Sehne und Pfeil wandern mit), die Arme folgen per Zwei-Knochen-IK.
import * as THREE from 'three';
import { mergeGeometries } from '../vendor/three/addons/utils/BufferGeometryUtils.js';

const V = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z);
const TAU = Math.PI * 2;
const ZUG = 0.34;          // Auszugslänge der Sehne
const PFEIL_L = 0.45;      // Pfeillänge (Nocke bis Spitze)
const clamp = (v, a = 0, b = 1) => Math.min(b, Math.max(a, v));
const glatt = (a, b, v) => { const t = clamp((v - a) / (b - a)); return t * t * (3 - 2 * t); };
const wrap = a => Math.atan2(Math.sin(a), Math.cos(a));

/* ======================= Geometrie-Helfer ======================= */

function matrix(p = [0, 0, 0], r = [0, 0, 0], s = 1) {
  const sc = Array.isArray(s) ? V(...s) : V(s, s, s);
  return new THREE.Matrix4().compose(V(...p), new THREE.Quaternion().setFromEuler(new THREE.Euler(...r)), sc);
}
// Rahmen: Ursprung a, +Y zeigt nach b, +Z möglichst Richtung hint. len=true → Y wird auf |b-a| skaliert.
function rahmen(a, b, hint = V(0, 0, 1), skal = null) {
  const y = b.clone().sub(a); const len = y.length(); y.normalize();
  let z = hint.clone().sub(y.clone().multiplyScalar(hint.dot(y)));
  if (z.lengthSq() < 1e-8) z = Math.abs(y.x) < 0.9 ? V(1, 0, 0).cross(y) : V(0, 0, 1).cross(y);
  z.normalize(); const x = y.clone().cross(z);
  if (skal) { x.multiplyScalar(skal[0]); y.multiplyScalar(len); z.multiplyScalar(skal[1]); }
  const m = new THREE.Matrix4().makeBasis(x, y, z); m.setPosition(a); return m;
}
// Einheits-Formen entlang +Y von 0 bis 1 (für rahmen mit skal)
const einheitZyl = (rt = 0.5, rb = 0.5, seg = 7) => new THREE.CylinderGeometry(rt, rb, 1, seg, 1, true).translate(0, 0.5, 0);
function einheitBlatt() {           // flache Raute mit Mittelgrat: Basis 0, Spitze 1, Breite ±0.5 (x), Dicke ±0.5 (z)
  const B = [0, 0, 0], L = [-0.5, 0.36, 0], R = [0.5, 0.36, 0], T = [0, 1, 0], F = [0, 0.4, 0.5], K = [0, 0.4, -0.5];
  return poly([B, R, F, R, T, F, T, L, F, L, B, F, B, K, R, R, K, T, T, K, L, L, K, B]);
}
function poly(pts) {
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pts.flat(), 3));
  return g;
}
function lathe(profil, seg = 10, phiStart = 0, phiLen = TAU, sx = 1, sz = 1) {
  const g = new THREE.LatheGeometry(profil.map(([r, y]) => new THREE.Vector2(r, y)), seg, phiStart, phiLen);
  g.scale(sx, 1, sz); return g;
}
// Radius eines Profils bei Höhe y (Profil von unten nach oben sortiert)
function radiusBei(profil, y) {
  for (let i = 0; i < profil.length - 1; i++) {
    const [r0, y0] = profil[i], [r1, y1] = profil[i + 1];
    if (y >= y0 && y <= y1) return r0 + (r1 - r0) * (y - y0) / Math.max(1e-6, y1 - y0);
  }
  return y < profil[0][1] ? profil[0][0] : profil[profil.length - 1][0];
}
// Rohr entlang Punkten mit elliptischem Querschnitt [rx, rz]; ref legt die x-Richtung des Querschnitts fest.
function rohrPunkte(punkte, radien, seiten = 5, ref = V(1, 0, 0), kappen = true) {
  const n = punkte.length, ringe = [];
  for (let i = 0; i < n; i++) {
    const T = punkte[Math.min(n - 1, i + 1)].clone().sub(punkte[Math.max(0, i - 1)]).normalize();
    const N = ref.clone().sub(T.clone().multiplyScalar(ref.dot(T)));
    if (N.lengthSq() < 1e-8) N.set(0, 1, 0).sub(T.clone().multiplyScalar(T.y));
    N.normalize(); const B = T.clone().cross(N);
    const [rx, rz] = radien[i], ring = [];
    for (let k = 0; k < seiten; k++) {
      const a = k / seiten * TAU + Math.PI / seiten;
      ring.push(punkte[i].clone().addScaledVector(N, Math.cos(a) * rx).addScaledVector(B, Math.sin(a) * rz));
    }
    ringe.push(ring);
  }
  const out = [];
  for (let i = 0; i < n - 1; i++) for (let k = 0; k < seiten; k++) {
    const k1 = (k + 1) % seiten, a = ringe[i][k], b = ringe[i][k1], c = ringe[i + 1][k1], d = ringe[i + 1][k];
    out.push(a, b, c, a, c, d);
  }
  if (kappen) for (const [i, p] of [[0, punkte[0]], [n - 1, punkte[n - 1]]]) {
    if (radien[i][0] < 1e-5) continue;
    for (let k = 0; k < seiten; k++) out.push(p, ringe[i][k], ringe[i][(k + 1) % seiten]);
  }
  return out;
}
function rohrGeo(punkte, radien, seiten, ref, kappen) {
  return poly(rohrPunkte(punkte, radien, seiten, ref, kappen).map(v => [v.x, v.y, v.z]));
}

/* ======================= Bau-Kasten ======================= */

const _col = new THREE.Color(), _n3 = new THREE.Matrix3();
class Bau {
  constructor() { this.teile = []; this.stapel = [new THREE.Matrix4()]; this.morphAn = false; }
  get basis() { return this.stapel[this.stapel.length - 1]; }
  push(m) { this.stapel.push(this.basis.clone().multiply(m)); }
  pop() { this.stapel.pop(); }
  // o: m (Matrix4), glow, wind (Zahl oder fn(x,y,z)), pfeil (bool), metall (0..1), morph ([dx,dy,dz] oder Float32Array)
  add(geo, farbe, o = {}) {
    const g = geo.index ? geo.toNonIndexed() : geo;
    for (const k of Object.keys(g.attributes)) if (k !== 'position') g.deleteAttribute(k);
    const m = this.basis.clone(); if (o.m) m.multiply(o.m);
    g.applyMatrix4(m);
    g.computeVertexNormals();
    const pos = g.attributes.position, n = pos.count;
    const col = new Float32Array(n * 3), fx = new Float32Array(n * 4);
    for (let i = 0; i < n; i += 3) {
      const cx = (pos.getX(i) + pos.getX(i + 1) + pos.getX(i + 2)) / 3, cy = (pos.getY(i) + pos.getY(i + 1) + pos.getY(i + 2)) / 3, cz = (pos.getZ(i) + pos.getZ(i + 1) + pos.getZ(i + 2)) / 3;
      _col.setHex(typeof farbe === 'function' ? farbe(cx, cy, cz, i / 3) : farbe);
      for (let j = 0; j < 3; j++) _col.toArray(col, (i + j) * 3);
    }
    for (let i = 0; i < n; i++) {
      const w = typeof o.wind === 'function' ? o.wind(pos.getX(i), pos.getY(i), pos.getZ(i)) : (o.wind || 0);
      fx.set([o.glow || 0, Math.max(0, w), o.pfeil ? 1 : 0, o.metall || 0], i * 4);
    }
    g.setAttribute('color', new THREE.BufferAttribute(col, 3));
    g.setAttribute('fx', new THREE.BufferAttribute(fx, 4));
    const mo = new Float32Array(n * 3);
    if (o.morph) {
      this.morphAn = true; _n3.setFromMatrix4(m);
      if (o.morph.length === 3) { const d = V(...o.morph).applyMatrix3(_n3); for (let i = 0; i < n; i++) d.toArray(mo, i * 3); }
      else { const d = V(); for (let i = 0; i < n; i++) { d.fromArray(o.morph, i * 3).applyMatrix3(_n3); d.toArray(mo, i * 3); } }
    }
    g.userData.morph = mo;
    this.teile.push(g);
    return g;
  }
  geometrie(pivot = [0, 0, 0]) {
    const g = mergeGeometries(this.teile, false);
    g.translate(-pivot[0], -pivot[1], -pivot[2]);
    if (this.morphAn) {
      const all = new Float32Array(g.attributes.position.count * 3); let o = 0;
      for (const t of this.teile) { all.set(t.userData.morph, o); o += t.userData.morph.length; }
      g.morphAttributes.position = [new THREE.BufferAttribute(all, 3)];
      g.morphTargetsRelative = true;
    }
    g.computeBoundingSphere(); g.boundingSphere.radius += 0.25;
    for (const t of this.teile) t.dispose();
    this.teile = [];
    return g;
  }
}

/* ======================= Material mit fx-Attribut ======================= */

const ZEIT = { value: 0 };
function elbMaterial() {
  const m = new THREE.MeshStandardMaterial({ vertexColors: true, flatShading: true, roughness: 0.78, metalness: 0.05, side: THREE.DoubleSide });
  const u = { uT: ZEIT, uPfeil: { value: 1 }, uWind: { value: 1 } };
  m.onBeforeCompile = sh => {
    Object.assign(sh.uniforms, u);
    sh.vertexShader = sh.vertexShader
      .replace('#include <common>', '#include <common>\nattribute vec4 fx;\nuniform float uT, uPfeil, uWind;\nvarying float vGlow, vMetall;')
      .replace('#include <project_vertex>', `vGlow = fx.x; vMetall = fx.w;
if (fx.y > 0.0) {
  float w = fx.y * uWind * (0.75 + 0.25 * sin(uT * 0.73 + position.x * 2.0));
  transformed.z -= w * (0.55 + 0.45 * sin(uT * 1.9 + position.y * 7.0 + position.x * 4.0));
  transformed.x += w * 0.5 * sin(uT * 2.5 + position.y * 9.0 + position.z * 3.0);
  transformed.y += w * 0.18 * sin(uT * 3.1 + position.x * 9.0);
}
if (fx.z > 0.5 && uPfeil < 0.5) transformed = vec3(0.0);
#include <project_vertex>`);
    sh.fragmentShader = sh.fragmentShader
      .replace('#include <common>', '#include <common>\nuniform float uT;\nvarying float vGlow, vMetall;')
      .replace('#include <roughnessmap_fragment>', '#include <roughnessmap_fragment>\nroughnessFactor = mix(roughnessFactor, 0.42, vMetall);')
      .replace('#include <metalnessmap_fragment>', '#include <metalnessmap_fragment>\nmetalnessFactor = mix(metalnessFactor, 0.32, vMetall);')
      .replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\ntotalEmissiveRadiance += vColor.rgb * vGlow * (0.8 + 0.3 * sin(uT * 2.6));');
  };
  m.customProgramCacheKey = () => 'grenzwacht-elb-1';
  m.userData.u = u;
  return m;
}

/* ======================= Stile der drei Stufen ======================= */

const STIL = {
  1: { name: 'Waldläufer', haut: 0xe8c6a8, lippe: 0xb98478, haar: 0x2c2018, braue: 0x221812, augen: 0x3f7a52,
       wams: 0x6f4a2c, wams2: 0x4f331e, aermel: 0x5b6b51, hose: 0x454f3c, stiefel: 0x553a24, stiefel2: 0x3c2817,
       umhang: 0x5c7055, umhang2: 0x495a44, saum: 0x3e4c3a, schliesse: 0xc9a54a, gurt: 0x4a321d,
       bogen: { holz: 0x8a5a32, holz2: 0x6e4526, griff: 0x3a271a, band: 0x6e4526, L: 0.4, B: 0.075, R: 0.0, glow: 0 },
       sehne: 0xe6dcc2, schaft: 0xb7976a, feder: 0x4f8a4a, feder2: 0x3a6a38, spitze: 0xaab0b4, koecher: 0x5b3a21, koecher2: 0x3e2716, wind: 1 },
  2: { name: 'Hainwächter', haut: 0xf0d2b8, lippe: 0xc08c80, haar: 0xd9b56a, braue: 0xa8884a, augen: 0x4a6e9e,
       wams: 0x3d5a3c, wams2: 0x2e452e, aermel: 0x3c5a40, hose: 0x33452f, stiefel: 0x4a3220, stiefel2: 0x33220f,
       umhang: 0x2f4d37, umhang2: 0x263f2d, saum: 0xb88a45, schliesse: 0xd0a24e, gurt: 0x5a3a1e,
       schuppe: [0xab7c3c, 0x8c8a48, 0x9a6e34], bronze: 0xb88a45, gruen: 0x587a44,
       bogen: { holz: 0x5e3a22, holz2: 0x48301c, griff: 0x2e5a3a, band: 0xc89a50, L: 0.41, B: 0.1, R: 0.04, glow: 0 },
       sehne: 0xeee6cc, schaft: 0x8c6a46, feder: 0xe0d8c0, feder2: 0x6a8a5a, spitze: 0xc89a50, koecher: 0x3a4a30, koecher2: 0xb88a45, wind: 1.1 },
  3: { name: 'Sternenschütze', haut: 0xf3ddcc, lippe: 0xc8968c, haar: 0xebe7dd, braue: 0xc9c4b8, augen: 0x6fb4e0,
       wams: 0x9fb2cc, wams2: 0x7d90ad, aermel: 0xb7c4d8, hose: 0xc4cad6, stiefel: 0xd5dae2, stiefel2: 0xa9b0bc,
       umhang: 0xf3eee2, umhang2: 0xdcd6c6, saum: 0xe2b85a, schliesse: 0xe2b85a, gurt: 0xe2b85a,
       silber: 0xd8dde6, silber2: 0xb4bcc8, gold: 0xe2b85a, licht: 0xbfeaff,
       bogen: { holz: 0xeef2f6, holz2: 0xd5dde6, griff: 0xe2b85a, band: 0xe2b85a, L: 0.42, B: 0.1, R: 0.05, glow: 0.35 },
       sehne: 0xe8fbff, schaft: 0xe9eef4, feder: 0xf8f4e8, feder2: 0xbfe0ff, spitze: 0xdff6ff, koecher: 0xd8dde6, koecher2: 0xe2b85a, wind: 1.6 },
};

/* ======================= Körperteile (absolute Ruhelage-Koordinaten) ======================= */

// Rumpf-Profil [r, y], Querschnitt elliptisch (z * TZ)
const TP = [[0, 0.5], [0.066, 0.505], [0.073, 0.54], [0.066, 0.585], [0.074, 0.64], [0.086, 0.70], [0.093, 0.745], [0.088, 0.772], [0.06, 0.793], [0.022, 0.808], [0, 0.81]];
const TZ = 0.7;
const SCHULTER = 0.1, SCH_Y = 0.775, ELL_Y = 0.605, HAND_Y = 0.437, GRIFF = 0.35, L_OBER = 0.17, L_UNTER = 0.168;
const rumpfPunkt = (a, y, aus = 0, prof = TP, sz = TZ) => { const r = radiusBei(prof, y) + aus; return V(Math.sin(a) * r, y, Math.cos(a) * r * sz); };

function beineBau(b, S, st) {
  for (const s of [1, -1]) {
    const huefte = V(s * 0.043, 0.51, 0), knie = V(s * 0.048, 0.275, 0.006), knoechel = V(s * 0.05, 0.05, -0.004);
    const fuss = V(s * 0.054, 0, 0);
    b.add(einheitZyl(0.5, 0.5, 7), S.hose, { m: rahmen(knie, huefte, V(0, 0, 1), [0.042, 0.05]) });
    b.add(new THREE.SphereGeometry(0.021, 7, 5), S.hose, { m: matrix(knie.toArray()) });
    b.add(einheitZyl(0.5, 0.5, 7), S.hose, { m: rahmen(knoechel, knie, V(0, 0, 1), [0.03, 0.036]) });
    // Stiefel: schlanker Schaft mit Umschlag, spitzer Fuß
    b.add(new THREE.CylinderGeometry(0.023, 0.019, 0.19, 7, 1, true), S.stiefel, { m: matrix([knoechel.x, 0.14, -0.002]) });
    b.add(new THREE.CylinderGeometry(0.027, 0.025, 0.035, 7, 1, true), S.stiefel2, { m: matrix([knoechel.x, 0.235, -0.002]) });
    const fg = new THREE.CylinderGeometry(0.5, 0.5, 1, 6); fg.rotateX(Math.PI / 2);
    b.add(fg, S.stiefel, { m: matrix([fuss.x, 0.018, 0.018], [0, s * 0.12, 0], [0.034, 0.034, 0.1]) });
    b.add(new THREE.ConeGeometry(0.017, 0.04, 6).rotateX(Math.PI / 2), S.stiefel, { m: matrix([fuss.x + s * 0.008, 0.014, 0.08], [0, s * 0.12, 0], [1, 0.75, 1]) });
    b.add(new THREE.BoxGeometry(0.036, 0.008, 0.11), S.stiefel2, { m: matrix([fuss.x, 0.004, 0.02], [0, s * 0.12, 0]) });
    if (st === 2) {   // Knieschutz in Bronze
      b.add(einheitBlatt(), S.bronze, { metall: 1, m: rahmen(V(s * 0.048, 0.24, 0.026), V(s * 0.048, 0.32, 0.03), V(0, 0, 1), [0.04, 0.012]) });
    }
    if (st === 3) {   // Beinschienen in Silber mit Goldkante, Kniebuckel
      b.add(new THREE.CylinderGeometry(0.026, 0.021, 0.17, 7, 1, true), S.silber, { metall: 1, m: matrix([knoechel.x, 0.155, 0.002]) });
      b.add(new THREE.TorusGeometry(0.026, 0.0035, 4, 10).rotateX(Math.PI / 2), S.gold, { metall: 1, m: matrix([knoechel.x, 0.24, 0.002], [0, 0, 0], [1, 1, 0.95]) });
      b.add(einheitBlatt(), S.gold, { metall: 1, m: rahmen(V(s * 0.048, 0.235, 0.028), V(s * 0.048, 0.33, 0.034), V(0, 0, 1), [0.042, 0.014]) });
      b.add(einheitBlatt(), S.silber, { metall: 1, m: rahmen(V(s * 0.048, 0.2, 0.025), V(s * 0.048, 0.095, 0.03), V(0, 0, 1), [0.03, 0.01]) });
    }
  }
  // Rock / Wams-Schöße an der Hüfte
  const rockProf = [[0.094, st === 3 ? 0.42 : 0.43], [0.088, 0.47], [0.079, 0.52], [0.074, 0.565]];
  if (st === 1) {
    for (const [ps, pl] of [[-0.75, 1.5], [Math.PI - 0.75, 1.5]]) b.add(lathe([[0.1, 0.36], ...rockProf.slice(1)], 5, ps, pl, 1, 0.78), S.wams);
    b.add(lathe(rockProf, 12, 0, TAU, 1, 0.78), S.wams2);
  } else if (st === 2) {
    b.add(lathe(rockProf, 12, 0, TAU, 1, 0.8), S.wams2);
    // Schuppenrock
    schuppen(b, S, 0.43, 0.54, 3, 14, [[0.098, 0.4], [0.088, 0.47], [0.078, 0.54]], 0.8, 0.02);
    for (const [ps, pl] of [[-0.45, 0.9], [Math.PI - 0.45, 0.9]]) b.add(lathe([[0.112, 0.27], [0.103, 0.36], [0.095, 0.44], [0.08, 0.53]], 3, ps, pl, 1, 0.82), S.wams, { wind: (x, y) => 0.006 * clamp((0.42 - y) / 0.15) });
  } else {
    b.add(lathe(rockProf, 12, 0, TAU, 1, 0.8), S.wams);
    for (const [y0, y1, n, aus, w] of [[0.56, 0.47, 14, 0.008, 0.034], [0.52, 0.43, 14, 0.016, 0.03]]) for (let i = 0; i < n; i++) {   // Silber-Lamellen in zwei Lagen
      const a = (i + (y0 < 0.55 ? 0.5 : 0)) / n * TAU; if (Math.abs(wrap(a)) < 0.42) continue;
      const pr = [[0.078, 0.4], [0.078, 0.6]], top = rumpfPunkt(a, y0, aus, pr, 0.8), unten = rumpfPunkt(a, y1, aus + 0.012, pr, 0.8);
      b.add(einheitBlatt(), y0 < 0.55 ? S.silber2 : S.silber, { metall: 1, m: rahmen(top, unten, V(Math.sin(a), 0, Math.cos(a)), [w, 0.005]) });
      if (y0 > 0.55) b.add(einheitBlatt(), S.gold, { metall: 1, m: rahmen(rumpfPunkt(a, y0 - 0.01, aus + 0.003, pr, 0.8), rumpfPunkt(a, y1 + 0.02, aus + 0.011, pr, 0.8), V(Math.sin(a), 0, Math.cos(a)), [0.006, 0.006]) });
    }
    for (const [ps, pl] of [[-0.38, 0.76], [Math.PI - 0.38, 0.76]]) b.add(lathe([[0.122, 0.16], [0.11, 0.3], [0.098, 0.42], [0.08, 0.54]], 3, ps, pl, 1, 0.84), S.wams2, { wind: (x, y) => 0.012 * clamp((0.44 - y) / 0.25) });
    goldLinie(b, S, a => [a, 0.165], -0.38, 0.38, 0.122, 0.84, 0.003);
  }
}
function goldLinie(b, S, fn, a0, a1, r, sz, rad, seg = 8, farbe = S.gold || S.saum, glow = 0) {
  const pts = [];
  for (let i = 0; i <= seg; i++) { const [a, y] = fn(a0 + (a1 - a0) * i / seg); pts.push(V(Math.sin(a) * r, y, Math.cos(a) * r * sz)); }
  b.add(rohrGeo(pts, pts.map(() => [rad, rad]), 4, V(0, 1, 0)), farbe, { metall: 1, glow });
}
// Schuppen auf einer elliptischen Fläche: Reihen zwischen y0 und y1
function schuppen(b, S, y0, y1, reihen, spalten, prof, sz, laenge) {
  for (let r = 0; r < reihen; r++) {
    const y = y1 - (y1 - y0) * r / Math.max(1, reihen - 1);
    for (let c = 0; c < spalten; c++) {
      const a = (c + (r % 2) * 0.5) / spalten * TAU;
      const top = rumpfPunkt(a, y + laenge * 0.35, 0.003, prof, sz), unten = rumpfPunkt(a, y - laenge * 0.65, 0.0055, prof, sz);
      const farbe = S.schuppe[(r * 3 + c * 7) % S.schuppe.length];
      b.add(einheitBlatt(), farbe, { metall: 0.8, m: rahmen(top, unten, V(Math.sin(a), 0.2, Math.cos(a)), [TAU * radiusBei(prof, y) / spalten * 1.2, 0.0045]) });
    }
  }
}

function umhangBau(b, S, st) {
  const lang = st === 1 ? 0.2 : 0.05, weit = st === 3 ? 1.08 : 1;
  const prof = [[0.142 * weit, lang], [0.132 * weit, lang + 0.1], [0.122, 0.42], [0.113, 0.58], [0.109, 0.68], [0.105, 0.745], [0.092, 0.79], [0.06, 0.81]];
  const breite = st === 3 ? 2.5 : 2.3, ps = Math.PI - breite / 2;
  const wind = (x, y, z) => 0.034 * Math.pow(clamp((0.79 - y) / 0.75), 1.4) * (1 + 0.6 * Math.abs(x) / 0.15);
  // Außen- und Innenseite leicht versetzt (Innenseite dunkler)
  const falten = (g, tief) => {   // Stofffalten: Radius schwankt mit dem Winkel, nach unten stärker
    const p = g.attributes.position;
    for (let i = 0; i < p.count; i++) {
      const x = p.getX(i), y = p.getY(i), z = p.getZ(i), a = Math.atan2(x, z);
      const k = 1 + tief * Math.pow(clamp((0.76 - y) / 0.6), 1.2) * Math.sin(a * 9 + 0.6) + 0.02 * Math.sin(a * 5);
      p.setXYZ(i, x * k, y + (y < lang + 0.01 ? 0.012 * Math.sin(a * 9 + 0.6) : 0), z * k);
    }
    return g;
  };
  b.add(falten(lathe(prof, 18, ps, breite, 1.0, 0.82), 0.07), (x, y) => y < lang + 0.025 ? S.saum : S.umhang, { wind });
  b.add(falten(lathe(prof.map(([r, y]) => [r - 0.004, y + 0.004]), 18, ps + 0.03, breite - 0.06, 1.0, 0.82), 0.07), S.umhang2, { wind });
  if (st !== 1) {   // Saum-Borte
    const pts = [];
    for (let i = 0; i <= 18; i++) { const a = ps + breite * i / 18; pts.push(V(Math.sin(a) * prof[0][0] * 1.01, lang + 0.012, Math.cos(a) * prof[0][0] * 0.82 * 1.01)); }
    b.add(rohrGeo(pts, pts.map(() => [0.005, 0.0025]), 4, V(0, 1, 0)), S.saum, { metall: 1, wind });
  }
  // Kragen über den Schultern, Kordeln zur Schließe
  b.add(new THREE.TorusGeometry(0.068, st === 1 ? 0.012 : 0.008, 4, 12).rotateX(Math.PI / 2), st === 1 ? S.umhang : S.umhang2, { m: matrix([0, 0.797, -0.008], [0.12, 0, 0], [1, 1, 0.8]) });
  for (const s of [1, -1]) b.add(rohrGeo([V(s * 0.07, 0.795, 0.01), V(s * 0.04, 0.778, 0.052), V(s * 0.012, 0.77, 0.062)], [[0.003, 0.003], [0.003, 0.003], [0.003, 0.003]], 4), S.schliesse, { metall: 1 });
  // Schließe: Blatt (Stufe 1), Blattpaar (2), Stern (3)
  if (st === 1) {
    b.add(einheitBlatt(), S.schliesse, { metall: 1, m: rahmen(V(-0.012, 0.758, 0.066), V(0.016, 0.782, 0.064), V(0, 0, 1), [0.016, 0.006]) });
    b.add(einheitBlatt(), 0x6f8f3a, { m: rahmen(V(0.004, 0.762, 0.068), V(-0.014, 0.785, 0.066), V(0, 0, 1), [0.012, 0.005]) });
  } else if (st === 2) {
    for (const s of [1, -1]) b.add(einheitBlatt(), S.bronze, { metall: 1, m: rahmen(V(0, 0.77, 0.066), V(s * 0.02, 0.79, 0.062), V(0, 0, 1), [0.014, 0.006]) });
    b.add(new THREE.OctahedronGeometry(0.007, 0), S.gruen, { metall: 0.5, m: matrix([0, 0.77, 0.069]) });
  } else {
    for (let i = 0; i < 4; i++) b.add(einheitBlatt(), S.gold, { metall: 1, m: rahmen(V(0, 0.772, 0.07), V(Math.cos(i * Math.PI / 2) * 0.022, 0.772 + Math.sin(i * Math.PI / 2) * 0.022, 0.07), V(0, 0, 1), [0.01, 0.004]) });
    b.add(new THREE.OctahedronGeometry(0.008, 0), S.licht, { glow: 1.4, m: matrix([0, 0.772, 0.073]) });
  }
  if (st === 1) {   // zurückgeschlagene Kapuze
    b.add(lathe([[0.03, 0.69], [0.06, 0.72], [0.078, 0.76], [0.074, 0.8], [0.05, 0.82]], 7, Math.PI - 1.1, 2.2, 1, 0.9).translate(0, 0, -0.03), S.umhang, { wind: (x, y) => 0.006 * clamp((0.8 - y) / 0.1) });
    b.add(new THREE.ConeGeometry(0.03, 0.07, 5).rotateX(Math.PI), S.umhang2, { m: matrix([0, 0.675, -0.1], [-0.35, 0, 0]), wind: 0.004 });
  }
}

function koecherBau(b, S, st) {
  const a = V(0.07, 0.56, -0.098), e = V(-0.07, 0.83, -0.11);
  b.push(rahmen(a, e, V(0, 0, -1)));
  const L = a.distanceTo(e);
  b.add(new THREE.CylinderGeometry(0.021, 0.017, L, 7).translate(0, L / 2, 0), S.koecher, { m: matrix([0, 0, 0], [0, 0, 0], [1, 1, 0.75]) });
  for (const y of [0.03, L - 0.02]) b.add(new THREE.TorusGeometry(0.02, 0.0035, 4, 9).rotateX(Math.PI / 2), S.koecher2, { metall: st > 1 ? 1 : 0, m: matrix([0, y, 0], [0, 0, 0], [1, 1, 0.78]) });
  if (st === 2) for (let i = 0; i < 3; i++) b.add(einheitBlatt(), S.bronze, { metall: 1, m: rahmen(V(0, 0.07 + i * 0.07, -0.016), V(0, 0.12 + i * 0.07, -0.016), V(0, 0, -1), [0.014, 0.004]) });
  if (st === 3) { const pts = []; for (let i = 0; i <= 10; i++) { const t = i / 10; pts.push(V(Math.sin(t * 9) * 0.008, 0.03 + t * (L - 0.06), -0.0165)); } b.add(rohrGeo(pts, pts.map(() => [0.0022, 0.0022]), 3), S.gold, { metall: 1 }); }
  // Pfeile im Köcher
  for (let i = 0; i < 5; i++) {
    const ox = (i % 3 - 1) * 0.009, oz = (i < 3 ? 0.004 : -0.006), h = L - 0.03 + (i % 2) * 0.012;
    b.push(matrix([ox, h, oz], [Math.PI / 2 + 0.06 * (i - 2), 0, 0.08 * (i - 2)]));  // Pfeil lokal +z zeigt hier nach unten: Federn oben
    pfeilBau(b, S, st, { nurHinten: true, z0: -0.1 });
    b.pop();
  }
  b.pop();
}

// Pfeil entlang +z, Nocke bei z0, Spitze bei z0 + PFEIL_L
function pfeilBau(b, S, st, o = {}) {
  const z0 = o.z0 ?? 0, x = o.x ?? 0, y = o.y ?? 0, opt = { pfeil: o.pfeil, morph: o.morph };
  const glowS = st === 3 ? (o.nurHinten ? 0.6 : 0.5) : 0;
  const lang = o.nurHinten ? 0.17 : PFEIL_L;
  b.add(rohrGeo([V(x, y, z0), V(x, y, z0 + lang)], [[0.0028, 0.0028], [0.0028, 0.0028]], 4, V(1, 0, 0)), S.schaft, { ...opt, glow: glowS });
  b.add(new THREE.SphereGeometry(0.0042, 4, 3), S.koecher2 ?? S.schaft, { ...opt, m: matrix([x, y, z0 + 0.003]) });
  for (let i = 0; i < 3; i++) {   // drei Federn
    const w = i * TAU / 3 + 0.4, d = V(Math.cos(w), Math.sin(w), 0);
    b.add(einheitBlatt(), i ? S.feder : S.feder2, { ...opt, glow: st === 3 ? 0.25 : 0, m: rahmen(V(x, y, z0 + 0.012).addScaledVector(d, 0.006), V(x, y, z0 + 0.075).addScaledVector(d, 0.006), d, [0.014, 0.003]) });
  }
  if (!o.nurHinten) {   // blattförmige Spitze
    b.add(einheitBlatt(), S.spitze, { ...opt, metall: 1, glow: st === 3 ? 1.6 : 0, m: rahmen(V(x, y, z0 + PFEIL_L - 0.006), V(x, y, z0 + PFEIL_L + 0.034), V(0, 1, 0), [0.013, 0.004]) });
  }
}

function rumpfBau(b, S, st) {
  // Grundkörper
  b.add(lathe(TP, 12, 0, TAU, 1, TZ), st === 3 ? S.wams : st === 2 ? S.wams : (x, y) => y > 0.77 ? S.aermel : S.wams);
  if (st === 1) {
    // Schnürung vorn, Nähte
    for (let y = 0.6; y < 0.75; y += 0.028) {
      const p = rumpfPunkt(0, y, 0.001);
      for (const s of [1, -1]) b.add(new THREE.BoxGeometry(0.018, 0.0025, 0.003), S.wams2, { m: matrix([p.x, p.y, p.z + 0.001], [0, 0, s * 0.6]) });
    }
    b.add(lathe([[0.03, 0.785], [0.034, 0.8], [0.024, 0.815]], 10, 0, TAU, 1, 0.9), S.aermel);
    // Schulterpolster aus Leder
    for (const s of [1, -1]) b.add(new THREE.SphereGeometry(0.028, 7, 3, 0, TAU, 0, 1.1), S.wams2, { m: matrix([s * 0.08, 0.773, 0], [0, 0, -s * 0.55], [1, 0.45, 0.85]) });
  } else if (st === 2) {
    schuppen(b, S, 0.6, 0.76, 8, 20, TP, TZ, 0.026);
    b.add(new THREE.TorusGeometry(0.058, 0.007, 4, 12).rotateX(Math.PI / 2), S.bronze, { metall: 1, m: matrix([0, 0.786, 0], [0.1, 0, 0], [1, 1, 0.78]) });
    b.add(lathe([[0.03, 0.785], [0.034, 0.8], [0.026, 0.818]], 10, 0, TAU, 1, 0.9), S.wams2);
    goldLinie(b, S, a => [a, 0.598], -Math.PI, Math.PI, 0.072, TZ * 1.02, 0.004, 16, S.bronze);
  } else {
    // Brustpanzer: Silberschale mit geschwungenen Goldlinien
    const BP = TP.map(([r, y]) => [r > 0 ? r + 0.005 : 0, y]).filter(([, y]) => y >= 0.575 && y <= 0.79);
    b.add(lathe(BP, 12, 0, TAU, 1, TZ), (x, y, z) => z > 0 ? S.silber : S.silber2, { metall: 1 });
    const ranke = (fn, n, r) => { const pts = []; for (let i = 0; i <= n; i++) { const [a, y] = fn(i / n); pts.push(rumpfPunkt(a, y, 0.0075)); } b.add(rohrGeo(pts, pts.map((_, i) => [r * (1 - 0.6 * i / n), r * (1 - 0.6 * i / n)]), 4, V(0, 1, 0)), S.gold, { metall: 1 }); };
    for (const s of [1, -1]) {
      ranke(t => [s * (0.08 + 0.75 * Math.sin(t * Math.PI * 0.9) * (1 - 0.25 * t)), 0.772 - t * 0.17], 14, 0.0034);
      ranke(t => [s * (0.08 + 0.45 * t), 0.72 - 0.05 * Math.sin(t * Math.PI) - t * 0.02], 10, 0.0026);
      ranke(t => [s * (0.55 + 0.35 * t), 0.66 + 0.05 * Math.sin(t * Math.PI * 1.2)], 8, 0.0022);
    }
    b.add(new THREE.OctahedronGeometry(0.009, 0), S.licht, { glow: 1.5, m: matrix(rumpfPunkt(0, 0.705, 0.01).toArray(), [0, 0, 0], [0.8, 1.3, 0.6]) });
    // hoher Kragen
    b.add(lathe([[0.038, 0.785], [0.036, 0.8], [0.03, 0.818]], 10, -2.2, 4.4, 1, 0.9), S.silber, { metall: 1 });
    b.add(new THREE.TorusGeometry(0.062, 0.005, 4, 12).rotateX(Math.PI / 2), S.gold, { metall: 1, m: matrix([0, 0.783, 0], [0.08, 0, 0], [1, 1, 0.78]) });
  }
  // Gürtel mit Schnalle
  b.add(new THREE.CylinderGeometry(0.071, 0.072, 0.022, 12, 1, true), st === 3 ? S.gold : S.gurt, { metall: st === 3 ? 1 : 0, m: matrix([0, 0.572, 0], [0, 0, 0], [1, 1, 0.76]) });
  b.add(st === 1 ? new THREE.BoxGeometry(0.018, 0.02, 0.006) : new THREE.OctahedronGeometry(0.012, 0), S.schliesse, { metall: 1, glow: st === 3 ? 0.4 : 0, m: matrix([0, 0.572, 0.056], [0, 0, 0], [1, 1, 0.5]) });
  // Köchergurt quer über die Brust
  const gp = []; for (let i = 0; i <= 8; i++) { const t = i / 8; const a = -0.95 + t * 1.75, y = 0.79 - t * 0.2; gp.push(rumpfPunkt(a, y, 0.006)); }
  b.add(rohrGeo(gp, gp.map(() => [0.007, 0.002]), 4, V(0, 0, 1)), st === 3 ? S.wams2 : S.gurt);
  umhangBau(b, S, st);
  koecherBau(b, S, st);
  // langes Haar über dem Rücken (bleibt beim Kopfdrehen am Rücken)
  const wind = (x, y) => 0.014 * Math.pow(clamp((0.85 - y) / 0.2), 1.2);
  const umR = [[0.122, 0.42], [0.113, 0.58], [0.109, 0.68], [0.105, 0.745], [0.092, 0.79], [0.06, 0.81], [0.045, 0.87]];
  const N = 9;
  for (let i = 0; i < N; i++) {
    const u = i / (N - 1) * 2 - 1, a = Math.PI + u * 0.78, ende = 0.6 + Math.abs(u) * 0.06 + ((i * 7) % 3) * 0.018;
    const pts = [], rad = [];
    for (let k = 0; k <= 6; k++) {
      const t = k / 6, y = 0.88 - (0.88 - ende) * t, r = (y > 0.81 ? 0.047 + (0.87 - y) * 0.3 : radiusBei(umR, y)) + 0.011 + 0.004 * ((i + 1) % 2);
      pts.push(V(Math.sin(a) * r * (1 + 0.1 * t), y, Math.cos(a) * r * 0.86 - 0.003));
      const w = 0.017 * (1 - 0.75 * Math.pow(t, 1.6)) * (1 - 0.25 * Math.abs(u));
      rad.push([w, 0.0042 * (1 - 0.6 * t)]);
    }
    b.add(rohrGeo(pts, rad, 4, V(Math.cos(a), 0, -Math.sin(a))), i % 3 === 1 ? S.braue : S.haar, { wind });
  }
}

function kopfBau(b, S, st) {
  const C = V(0, 0.895, 0.006);
  b.add(new THREE.CylinderGeometry(0.0135, 0.0165, 0.07, 7), S.haut, { m: matrix([0, 0.836, -0.004]) });
  // Schädel: schmal, hohe Wangenknochen, spitzes Kinn
  const g = new THREE.SphereGeometry(1, 12, 10), p = g.attributes.position;
  for (let i = 0; i < p.count; i++) {
    let x = p.getX(i), y = p.getY(i), z = p.getZ(i);
    const lo = Math.max(0, -y);
    x *= 1 - 0.47 * Math.pow(lo, 1.7);
    if (z > 0) z *= 1 - 0.06 * lo; else z *= 1.1;
    if (z > 0 && lo > 0.5) z += 0.08 * (lo - 0.5);
    if (y > -0.1 && y < 0.25) x *= 1.03;
    p.setXYZ(i, C.x + x * 0.039, C.y + y * 0.057, C.z + z * 0.046);
  }
  b.add(g, S.haut);
  // Gesicht
  for (const s of [1, -1]) {
    b.add(einheitBlatt(), 0xe9e4da, { m: rahmen(V(s * 0.0072, 0.8992, C.z + 0.0438), V(s * 0.0235, 0.9024, C.z + 0.0372), V(s * 0.3, 0, 1), [0.0068, 0.0034]) });
    b.add(new THREE.OctahedronGeometry(0.0029, 0), S.augen, { m: matrix([s * 0.0146, 0.9002, C.z + 0.0446], [0, 0, 0], [1, 1.05, 0.6]) });
    b.add(new THREE.BoxGeometry(0.0014, 0.0016, 0.002), 0x0a0c0e, { m: matrix([s * 0.0146, 0.9002, C.z + 0.0463]) });
    b.add(new THREE.BoxGeometry(0.0135, 0.0012, 0.003), 0x2a1e18, { m: matrix([s * 0.0155, 0.9031, C.z + 0.0425], [0, s * 0.35, s * 0.12]) });
    b.add(new THREE.BoxGeometry(0.016, 0.0024, 0.005), S.braue, { m: matrix([s * 0.0158, 0.9095, C.z + 0.041], [0, s * 0.35, s * 0.08]) });
    // spitze Ohren
    b.add(einheitBlatt(), S.haut, { m: rahmen(V(s * 0.036, 0.888, -0.002), V(s * 0.062, 0.94, -0.024), V(s, 0, 0.35), [0.02, 0.006]) });
  }
  b.add(poly([[0, 0.906, C.z + 0.042], [-0.0065, 0.883, C.z + 0.043], [0, 0.884, C.z + 0.0525], [0, 0.906, C.z + 0.042], [0, 0.884, C.z + 0.0525], [0.0065, 0.883, C.z + 0.043], [-0.0065, 0.883, C.z + 0.043], [0.0065, 0.883, C.z + 0.043], [0, 0.884, C.z + 0.0525]]), S.haut);
  b.add(new THREE.BoxGeometry(0.013, 0.0024, 0.004), S.lippe, { m: matrix([0, 0.873, C.z + 0.038]) });
  // Haar: Kappe, Hinterkopf, Strähnen nach vorn
  b.add(new THREE.SphereGeometry(1, 10, 5, 0, TAU, 0, 1.25), S.haar, { m: matrix([0, C.y + 0.004, C.z - 0.004], [-0.15, 0, 0], [0.0435, 0.06, 0.051]) });
  b.add(new THREE.SphereGeometry(1, 10, 4, Math.PI - 0.15, Math.PI + 0.3, 1.1, 1.25), S.haar, { m: matrix([0, C.y + 0.002, C.z - 0.006], [0, 0, 0], [0.046, 0.062, 0.054]) });
  for (const s of [1, -1]) b.add(rohrGeo([V(s * 0.041, 0.915, 0.014), V(s * 0.049, 0.88, 0.012), V(s * 0.054, 0.835, 0.022), V(s * 0.056, 0.79, 0.034)], [[0.011, 0.0028], [0.012, 0.003], [0.01, 0.0026], [0.003, 0.0015]], 4, V(0, 0, 1)), S.haar, { wind: (x, y) => 0.004 * clamp((0.88 - y) / 0.08) });
  if (st === 2) {   // Stirnreif mit Blatt
    b.add(new THREE.TorusGeometry(1, 0.06, 4, 16).rotateX(Math.PI / 2), S.bronze, { metall: 1, m: matrix([0, 0.913, C.z - 0.002], [-0.12, 0, 0], [0.0465, 0.05, 0.054]) });
    b.add(einheitBlatt(), S.schliesse, { metall: 1, m: rahmen(V(0, 0.912, C.z + 0.051), V(0, 0.935, C.z + 0.05), V(0, 0, 1), [0.012, 0.004]) });
    b.add(new THREE.OctahedronGeometry(0.0045, 0), S.gruen, { metall: 0.6, m: matrix([0, 0.917, C.z + 0.054]) });
  }
  if (st === 3) {   // hoher Helm mit geschwungenem Kamm und Flügeln
    b.add(new THREE.SphereGeometry(1, 12, 6, 0, TAU, 0, 1.42), (x, y, z) => S.silber, { metall: 1, m: matrix([0, C.y + 0.001, C.z - 0.006], [-0.2, 0, 0], [0.047, 0.063, 0.056]) });
    b.add(new THREE.SphereGeometry(1, 10, 4, Math.PI - 0.5, Math.PI + 1.0, 1.3, 0.9), S.silber2, { metall: 1, m: matrix([0, C.y, C.z - 0.008], [0, 0, 0], [0.049, 0.064, 0.058]) });
    b.add(new THREE.TorusGeometry(1, 0.06, 4, 16).rotateX(Math.PI / 2), S.gold, { metall: 1, m: matrix([0, 0.913, C.z - 0.005], [-0.2, 0, 0], [0.0475, 0.05, 0.0565]) });
    const kamm = []; for (let i = 0; i <= 10; i++) { const t = i / 10; kamm.push(V(0, 0.935 + t * 0.1 + Math.sin(t * Math.PI) * 0.02, C.z + 0.045 - t * 0.14 - t * t * 0.04)); }
    b.add(rohrGeo(kamm, kamm.map((_, i) => { const t = i / 10; return [0.002, 0.0085 * Math.sin(Math.min(1, t + 0.12) * Math.PI) + 0.0015]; }), 4, V(1, 0, 0)), S.gold, { metall: 1 });
    for (const s of [1, -1]) for (const [h, l] of [[0, 1], [-0.016, 0.75]]) {
      const w = []; for (let i = 0; i <= 8; i++) { const t = i / 8; w.push(V(s * (0.045 + t * 0.018 * l), 0.915 + h + t * 0.085 * l + t * t * 0.02, C.z - 0.005 - t * 0.06 * l)); }
      b.add(rohrGeo(w, w.map((_, i) => { const t = i / 8; return [0.0026, 0.02 * Math.pow(Math.sin(Math.min(1, t * 0.9 + 0.1) * Math.PI), 0.8) * l + 0.001]; }), 4, V(s, 0, 0)), h ? S.silber2 : S.silber, { metall: 1 });
    }
    b.add(new THREE.OctahedronGeometry(0.0065, 0), S.licht, { glow: 2.2, m: matrix([0, 0.922, C.z + 0.054], [0, 0, 0], [0.8, 1.3, 0.6]) });
    for (const s of [1, -1]) b.add(einheitBlatt(), S.silber2, { metall: 1, m: rahmen(V(s * 0.04, 0.912, C.z + 0.012), V(s * 0.031, 0.868, C.z + 0.028), V(s, 0, 0.3), [0.018, 0.005]) });
  }
}

// Arm (s=+1 links/Bogenarm, -1 rechts). teil: 'ganz' | 'ober' | 'unter'
function armBau(b, S, st, s, teil) {
  const x = s * SCHULTER, ober = teil !== 'unter', unter = teil !== 'ober';
  if (ober) {
    b.add(new THREE.SphereGeometry(0.023, 7, 5), S.aermel, { m: matrix([x, SCH_Y, 0]) });
    b.add(einheitZyl(0.5, 0.5, 7), S.aermel, { m: rahmen(V(x, ELL_Y, 0), V(x, SCH_Y, 0), V(0, 0, 1), [0.034, 0.038]) });
    if (st === 1) b.add(new THREE.SphereGeometry(0.028, 7, 3, 0, TAU, 0, 1.2), S.wams2, { m: matrix([x + s * 0.003, SCH_Y + 0.002, 0], [0, 0, -s * 0.5], [1, 0.55, 0.9]) });
    if (st === 2) for (const [dz, l] of [[-0.016, 0.07], [0.016, 0.07], [0, 0.085]]) {
      b.add(einheitBlatt(), dz ? S.gruen : S.bronze, { metall: dz ? 0.5 : 1, m: rahmen(V(x - s * 0.006, SCH_Y + 0.02, dz), V(x + s * 0.03, SCH_Y + 0.02 - l, dz * 1.5), V(s, 0.4, 0), [0.04, 0.01]) });
    }
    if (st === 3) {
      b.add(new THREE.SphereGeometry(0.033, 8, 4, 0, TAU, 0, 1.25), S.silber, { metall: 1, m: matrix([x + s * 0.004, SCH_Y + 0.004, 0], [0, 0, -s * 0.45], [1, 0.85, 0.95]) });
      b.add(new THREE.SphereGeometry(0.031, 8, 3, 0, TAU, 0.9, 0.5), S.gold, { metall: 1, m: matrix([x + s * 0.008, SCH_Y - 0.008, 0], [0, 0, -s * 0.45], [1, 0.85, 0.95]) });
      b.add(new THREE.SphereGeometry(0.029, 8, 3, 0, TAU, 0.6, 0.7), S.silber2, { metall: 1, m: matrix([x + s * 0.012, SCH_Y - 0.03, 0], [0, 0, -s * 0.3], [1, 0.8, 0.95]) });
    }
  }
  if (unter) {
    b.add(new THREE.SphereGeometry(0.0175, 6, 4), S.aermel, { m: matrix([x, ELL_Y, 0]) });
    b.add(einheitZyl(0.5, 0.5, 7), S.aermel, { m: rahmen(V(x, 0.458, 0), V(x, ELL_Y, 0), V(0, 0, 1), [0.026, 0.032]) });
    const schiene = st === 1 ? (s > 0 ? S.wams : S.wams2) : st === 2 ? S.bronze : S.silber;
    b.add(new THREE.CylinderGeometry(0.0185, 0.0148, 0.11, 7, 1, true), schiene, { metall: st > 1 ? 1 : 0, m: matrix([x, 0.53, 0]) });
    if (st === 1) for (let y = 0.495; y < 0.58; y += 0.022) b.add(new THREE.TorusGeometry(0.0175, 0.0018, 3, 8).rotateX(Math.PI / 2), S.wams2, { m: matrix([x, y, 0]) });
    if (st > 1) {
      b.add(new THREE.TorusGeometry(0.0182, 0.0025, 3, 9).rotateX(Math.PI / 2), st === 3 ? S.gold : S.gruen, { metall: 1, m: matrix([x, 0.584, 0]) });
      b.add(einheitBlatt(), st === 3 ? S.gold : S.schliesse, { metall: 1, glow: st === 3 ? 0.2 : 0, m: rahmen(V(x + s * 0.016, 0.49, 0), V(x + s * 0.019, 0.575, 0), V(s, 0, 0), [0.014, 0.004]) });
    }
    // Hand (Faust), Daumen
    const hand = s > 0 ? S.haut : (st === 1 ? S.wams2 : st === 2 ? S.gurt : S.haut);
    b.add(new THREE.BoxGeometry(0.023, 0.034, 0.028), hand, { m: matrix([x, HAND_Y, 0.004]) });
    b.add(new THREE.BoxGeometry(0.008, 0.016, 0.008), hand, { m: matrix([x - s * 0.009, HAND_Y + 0.006, 0.019], [0.3, 0, 0]) });
  }
}

/* ======================= Bogen (Bogen-Raum: Griff im Ursprung, +Z Schussrichtung, +Y oberer Arm) ======================= */

function bogenKurve(BS) {
  return (t, k) => {
    const u = Math.abs(t), h = Math.pow(Math.max(0, u - 0.7), 2) / 0.09;
    return V(0, BS.L * t * (1 - (0.04 + 0.09 * k) * t * t), -(BS.B + 0.11 * k) * t * t + BS.R * (1 - 0.35 * k) * h);
  };
}
function morphRohr(b, kurve, t0, t1, n, rad, seiten, farbe, o = {}) {
  const ts = []; for (let i = 0; i <= n; i++) ts.push(t0 + (t1 - t0) * i / n);
  const r = ts.map(rad);
  const p0 = rohrPunkte(ts.map(t => kurve(t, 0)), r, seiten, V(1, 0, 0));
  const p1 = rohrPunkte(ts.map(t => kurve(t, 1)), r, seiten, V(1, 0, 0));
  const mo = new Float32Array(p0.length * 3);
  p0.forEach((v, i) => { mo[i * 3] = p1[i].x - v.x; mo[i * 3 + 1] = p1[i].y - v.y; mo[i * 3 + 2] = p1[i].z - v.z; });
  b.add(poly(p0.map(v => [v.x, v.y, v.z])), farbe, { ...o, morph: mo });
}
function bogenBau(b, S, st) {
  const BS = S.bogen, k = bogenKurve(BS);
  const dick = t => { const u = Math.abs(t); return 0.0095 * (1 - u * 0.62) + (u < 0.1 ? 0.0035 : 0); };
  const rad = t => [dick(t) * 1.35, dick(t) * 0.8];
  const g = BS.glow;
  for (const s of [1, -1]) {
    morphRohr(b, k, s * 0.1, s * 1, 12, rad, 5, BS.holz, { glow: g });
    // Bänder/Verzierungen auf den Wurfarmen
    const baender = st === 1 ? [0.97] : st === 2 ? [0.3, 0.55, 0.8, 0.97] : [0.22, 0.42, 0.62, 0.82, 0.97];
    for (const t of baender) morphRohr(b, k, s * (t - 0.012), s * (t + 0.012), 1, t2 => rad(t2).map(v => v * 1.2 + 0.0008), 5, BS.band, { metall: st > 1 ? 1 : 0, glow: st === 3 ? 0.8 : 0 });
    if (st > 1) {   // geschwungene Zierleiste auf dem Rücken
      morphRohr(b, (t, kk) => k(t, kk).add(V(0, 0, 0.004)), s * 0.12, s * 0.9, 10, t => [0.0022, dick(t) * 0.55 + 0.0015], 3, st === 3 ? S.gold : BS.band, { metall: 1, glow: st === 3 ? 1.1 : 0 });
    }
  }
  morphRohr(b, k, -0.11, 0.11, 4, t => rad(t).map(v => v * 1.18), 6, BS.griff, { metall: st === 3 ? 1 : 0 });
  if (st > 1) for (const s of [1, -1]) b.add(einheitBlatt(), st === 3 ? S.licht : S.gruen, { glow: st === 3 ? 1.5 : 0, metall: 0.5, m: rahmen(V(0, s * 0.045, 0.012), V(0, s * 0.085, 0.006), V(0, 0, 1), [0.014, 0.006]) });
  // Sehne: oben – Nocke – unten (morpht mit)
  const top0 = k(1, 0), top1 = k(1, 1), z0 = top0.z;
  const sehne = (t, kk) => {
    const tip = (kk ? top1 : top0).clone(), nock = V(0, 0.0, z0 - ZUG * kk);
    if (t < 0) { tip.y = -tip.y; return tip.lerp(nock, 1 + t); }
    return nock.lerp(tip, t);
  };
  const sk = (t, kk) => sehne(t, kk);
  morphRohr(b, sk, -1, 0, 6, () => [0.0016, 0.0016], 3, S.sehne, { glow: st === 3 ? 1.2 : 0 });
  morphRohr(b, sk, 0, 1, 6, () => [0.0016, 0.0016], 3, S.sehne, { glow: st === 3 ? 1.2 : 0 });
  // aufgelegter Pfeil (wird beim Loslassen ausgeblendet)
  pfeilBau(b, S, st, { z0, x: 0.007, y: 0.012, pfeil: true, morph: [0, 0, -ZUG] });
  return { z0 };
}

/* ======================= Rig-Mathematik ======================= */

const _bx = V(), _by = V(), _bz = V(), _bm = new THREE.Matrix4();
// Quaternion, deren lokale −Y entlang dir zeigt und lokale +Z möglichst nach ref
function knochenQuat(dir, ref, out = new THREE.Quaternion()) {
  _by.copy(dir).multiplyScalar(-1).normalize();
  _bz.copy(ref).addScaledVector(_by, -ref.dot(_by));
  if (_bz.lengthSq() < 1e-8) _bz.set(0, 0, 1).addScaledVector(_by, -_by.z);
  _bz.normalize(); _bx.crossVectors(_by, _bz);
  return out.setFromRotationMatrix(_bm.makeBasis(_bx, _by, _bz));
}
function rahmenQuat(yAchse, zAchse, out = new THREE.Quaternion()) {
  _bz.copy(zAchse).normalize();
  _by.copy(yAchse).addScaledVector(_bz, -yAchse.dot(_bz)).normalize();
  _bx.crossVectors(_by, _bz);
  return out.setFromRotationMatrix(_bm.makeBasis(_bx, _by, _bz));
}
// Zwei-Knochen-IK: liefert Ellbogen-Position
function ik(S, T, l1, l2, pol, out) {
  const d = T.clone().sub(S); let len = d.length();
  len = clamp(len, Math.abs(l1 - l2) + 1e-3, l1 + l2 - 1e-4);
  const u = d.normalize();
  const cosA = clamp((l1 * l1 + len * len - l2 * l2) / (2 * l1 * len), -1, 1), sinA = Math.sqrt(1 - cosA * cosA);
  const v = pol.clone().addScaledVector(u, -pol.dot(u)).normalize();
  return out.copy(S).addScaledVector(u, l1 * cosA).addScaledVector(v, l1 * sinA);
}

/* ======================= Lichtfunken (Stufe III) ======================= */

let funkenTex = null;
function funkenTextur() {
  if (funkenTex || typeof document === 'undefined') return funkenTex;
  const c = document.createElement('canvas'); c.width = c.height = 32;
  const x = c.getContext('2d'), gr = x.createRadialGradient(16, 16, 0, 16, 16, 16);
  gr.addColorStop(0, 'rgba(255,255,255,1)'); gr.addColorStop(0.3, 'rgba(200,240,255,0.8)'); gr.addColorStop(1, 'rgba(160,220,255,0)');
  x.fillStyle = gr; x.fillRect(0, 0, 32, 32);
  funkenTex = new THREE.CanvasTexture(c); return funkenTex;
}

/* ======================= Figur zusammensetzen ======================= */

const GEO_CACHE = {};
function geometrien(st) {
  if (GEO_CACHE[st]) return GEO_CACHE[st];
  const S = STIL[st], b = new Bau();
  beineBau(b, S, st); const beine = b.geometrie();
  rumpfBau(b, S, st); const rumpf = b.geometrie([0, 0.52, 0]);
  kopfBau(b, S, st); const kopf = b.geometrie([0, 0.815, 0]);
  armBau(b, S, st, 1, 'ganz'); const armL = b.geometrie([SCHULTER, SCH_Y, 0]);
  armBau(b, S, st, -1, 'ober'); const oberR = b.geometrie([-SCHULTER, SCH_Y, 0]);
  armBau(b, S, st, -1, 'unter'); const unterR = b.geometrie([-SCHULTER, ELL_Y, 0]);
  const info = bogenBau(b, S, st); const bogen = b.geometrie();
  return (GEO_CACHE[st] = { beine, rumpf, kopf, armL, oberR, unterR, bogen, z0: info.z0 });
}

export const ELBEN = [
  { stufe: 1, name: STIL[1].name }, { stufe: 2, name: STIL[2].name }, { stufe: 3, name: STIL[3].name },
];

export function erzeugeElb(stufe = 1) {
  const st = clamp(Math.round(stufe) || 1, 1, 3), S = STIL[st], G = geometrien(st);
  const mat = elbMaterial(); mat.userData.u.uWind.value = S.wind;
  const mesh = (geo) => { const m = new THREE.Mesh(geo, mat); m.castShadow = true; m.receiveShadow = true; return m; };

  const gruppe = new THREE.Group(); gruppe.name = 'elb' + st;
  const dreh = new THREE.Group(); gruppe.add(dreh);
  const beine = mesh(G.beine); dreh.add(beine);
  const rumpf = new THREE.Group(); rumpf.position.set(0, 0.52, 0); dreh.add(rumpf);
  const rumpfM = mesh(G.rumpf); rumpf.add(rumpfM);
  const kopf = mesh(G.kopf); kopf.position.set(0, 0.815 - 0.52, 0); rumpf.add(kopf);
  const armL = mesh(G.armL); armL.position.set(SCHULTER, SCH_Y - 0.52, 0); rumpf.add(armL);
  const oberR = mesh(G.oberR); oberR.position.set(-SCHULTER, SCH_Y - 0.52, 0); rumpf.add(oberR);
  const unterR = mesh(G.unterR); unterR.position.set(0, ELL_Y - SCH_Y, 0); oberR.add(unterR);
  const bogen = mesh(G.bogen); bogen.position.set(0, -GRIFF, 0); armL.add(bogen);
  bogen.updateMorphTargets();
  const bogenspitze = new THREE.Object3D(); bogenspitze.name = 'bogenspitze'; bogen.add(bogenspitze);

  let funken = null, funkenPos = null, funkenCol = null;
  const NF = 26;
  if (st === 3) {
    const fg = new THREE.BufferGeometry();
    funkenPos = new Float32Array(NF * 3); funkenCol = new Float32Array(NF * 3);
    fg.setAttribute('position', new THREE.BufferAttribute(funkenPos, 3));
    fg.setAttribute('color', new THREE.BufferAttribute(funkenCol, 3));
    fg.boundingSphere = new THREE.Sphere(V(), 1);
    funken = new THREE.Points(fg, new THREE.PointsMaterial({ size: 0.03, map: funkenTextur(), vertexColors: true, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, sizeAttenuation: true }));
    funken.frustumCulled = false;
    bogen.add(funken);
  }
  const kurve = bogenKurve(S.bogen);

  // Zustand
  const zs = { t: Math.random() * 100, yaw: null, a: 0, zug: 0, vibT: 9, prevP: 0, halten: false, pfeil: 0 };
  const tmp = { SL: V(), SR: V(), H: V(), E: V(), T: V(), Q: V(), d: V(), n: V(), pol: V(), ref: V() };
  const qR = new THREE.Quaternion(), qL = new THREE.Quaternion(), qB = new THREE.Quaternion(), qB2 = new THREE.Quaternion(), qU = new THREE.Quaternion(), qF = new THREE.Quaternion(), qI = new THREE.Quaternion();
  const HR = V(0.135, 0.445, 0.075), HAND_R_RUHE = V(-0.118, 0.468, 0.03), ANKER = V(-0.032, 0.856, 0.03);
  const BOGEN_RUHE_Y = V(0.1, 1, 0.32), BOGEN_RUHE_Z = V(0.15, -0.15, 1), BOGEN_ZIEL_Y = V(0.16, 1, 0);
  const inDreh = (lok, out) => out.copy(lok).sub(rumpf.position).applyQuaternion(qR).add(rumpf.position); // lok: absolute Rumpf-Koordinaten

  function update(dt, z = {}) {
    dt = Math.min(Math.max(dt || 0, 0), 0.1); zs.t += dt;
    ZEIT.value = (typeof performance !== 'undefined' ? performance.now() : Date.now()) / 1000;
    const modus = z.modus || 'ruhe', p = clamp(z.fortschritt ?? 0);
    const schiessen = modus === 'schiessen', aktiv = modus !== 'ruhe';
    // Drehung zum Ziel
    if (typeof z.zielWinkel === 'number') {
      if (zs.yaw === null) zs.yaw = z.zielWinkel;
      else if (aktiv) zs.yaw += wrap(z.zielWinkel - zs.yaw) * (1 - Math.exp(-dt * 6));
    }
    dreh.rotation.y = zs.yaw ?? 0;
    // Anschlag einblenden
    zs.a += ((aktiv ? 1 : 0) - zs.a) * (1 - Math.exp(-dt * (aktiv ? 4.5 : 2.2)));
    if (dt === 0 && zs.t > 0 && !zs.init) { zs.a = aktiv ? 1 : 0; }
    zs.init = true;
    const a = glatt(0, 1, zs.a);
    // Sehne
    let zugZiel = 0;
    if (modus === 'zielen') zugZiel = a > 0.7 ? 1 : 0;
    if (schiessen) {
      if (zs.prevP > p + 0.2 || !zs.warSchiessen) zs.halten = zs.zug > 0.8;
      if (p < 0.7) zugZiel = Math.max(glatt(0.02, 0.6, p), zs.halten ? 1 : 0); else zs.halten = false;
      if (zs.prevP < 0.7 && p >= 0.7 && zs.zug > 0.3) { zs.zug = 0; zs.vibT = 0; zs.halten = false; }
    }
    zs.warSchiessen = schiessen; zs.prevP = schiessen ? p : 0;
    zs.zug += (zugZiel - zs.zug) * (1 - Math.exp(-dt * (zugZiel > zs.zug ? 16 : 10)));
    zs.vibT += dt;
    const vib = zs.vibT < 1.2 ? Math.exp(-zs.vibT * 7) * Math.sin(zs.vibT * 46) : 0;
    const nach = zs.vibT < 1.2 ? Math.exp(-zs.vibT * 5) * Math.sin(Math.min(Math.PI, zs.vibT * 9)) : 0;
    bogen.morphTargetInfluences[0] = zs.zug - 0.22 * vib;

    // Haltung: seitlicher Stand beim Zielen
    const twist = -1.18 * a;
    const atem = Math.sin(zs.t * 1.6);
    beine.rotation.y = 0.5 * twist;
    rumpf.rotation.set(0.02 * atem * (1 - a) - 0.03 * a, twist, 0.012 * Math.sin(zs.t * 0.55) * (1 - a));
    rumpfM.scale.set(1 + 0.008 * atem, 1 + 0.004 * atem, 1 + 0.012 * atem);
    qR.copy(rumpf.quaternion);
    // Kopf: Blick schweift in Ruhe, beim Zielen zum Ziel
    const blick = 0.45 * Math.sin(zs.t * 0.31) + 0.2 * Math.sin(zs.t * 0.83 + 1);
    kopf.rotation.set(0.05 * Math.sin(zs.t * 0.47) * (1 - a) + 0.06 * a, blick * (1 - a) - twist * 0.97, -0.1 * a);

    // Bogenarm
    inDreh(V(SCHULTER, SCH_Y, 0), tmp.SL); inDreh(V(-SCHULTER, SCH_Y, 0), tmp.SR);
    tmp.d.set(0, 0.06, 1).normalize();
    const Haim = tmp.n.copy(ANKER).addScaledVector(tmp.d, ZUG - G.z0 + 0.012);
    tmp.H.lerpVectors(HR, Haim, a); tmp.H.y -= 0.025 * nach * a; tmp.H.y += 0.006 * atem * (1 - a);
    const dirL = tmp.H.clone().sub(tmp.SL).normalize();
    tmp.ref.set(0, 0, 1).lerp(V(0, 1, -0.2), a);
    knochenQuat(dirL, tmp.ref, qL);
    armL.quaternion.copy(qI.copy(qR).invert().multiply(qL));
    const griff = tmp.SL.clone().addScaledVector(dirL, GRIFF);
    // Bogen-Ausrichtung (Dreh-Raum)
    rahmenQuat(BOGEN_RUHE_Y, BOGEN_RUHE_Z, qB);
    rahmenQuat(BOGEN_ZIEL_Y, tmp.d, qB2);
    qB.slerp(qB2, a);
    if (nach) qB.multiply(new THREE.Quaternion().setFromAxisAngle(V(1, 0, 0), -0.16 * nach));
    bogen.quaternion.copy(qI.copy(qL).invert().multiply(qB));
    // Nocke/Hand-Ziel
    const nockZ = G.z0 - ZUG * zs.zug;
    const nock = V(0.004, -0.002, nockZ - 0.012).applyQuaternion(qB).add(griff);
    const nock0 = V(0.004, -0.002, G.z0 - 0.012).applyQuaternion(qB).add(griff);
    inDreh(V(-0.072, 0.9, -0.115), tmp.Q);
    let T = tmp.T;
    let pfeilDa = a > 0.85;
    if (a < 0.999 && !schiessen) {
      // beim Anlegen: Hand zum Köcher, dann zur Sehne (beim Absetzen umgekehrt)
      if (a < 0.55) T.lerpVectors(HAND_R_RUHE, tmp.Q, glatt(0, 0.55, a));
      else T.lerpVectors(tmp.Q, nock, glatt(0.55, 0.95, a));
    } else T.copy(nock);
    if (schiessen && p >= 0.7) {
      const q = (p - 0.7) / 0.3;
      const nachher = V(-0.03, 0.02, -0.07).add(V(0.004, -0.002, G.z0 - ZUG - 0.012).applyQuaternion(qB).add(griff));
      if (q < 0.22) T.lerpVectors(V(0.004, -0.002, G.z0 - ZUG - 0.012).applyQuaternion(qB).add(griff), nachher, glatt(0, 0.12, q));
      else if (q < 0.6) T.lerpVectors(nachher, tmp.Q, glatt(0.22, 0.6, q));
      else T.lerpVectors(tmp.Q, nock0, glatt(0.6, 0.95, q));
      pfeilDa = q > 0.93;
    }
    mat.userData.u.uPfeil.value = pfeilDa ? 1 : 0;
    // Zugarm per IK
    tmp.pol.set(0.1, -0.2, -1).lerp(V(-0.55, 0.35, -1), a).normalize();
    ik(tmp.SR, T, L_OBER, L_UNTER, tmp.pol, tmp.E);
    knochenQuat(tmp.E.clone().sub(tmp.SR), tmp.pol.clone().negate(), qU);
    knochenQuat(T.clone().sub(tmp.E), tmp.pol.clone().negate(), qF);
    oberR.quaternion.copy(qI.copy(qR).invert().multiply(qU));
    unterR.quaternion.copy(qI.copy(qU).invert().multiply(qF));
    // Pfeilspitze
    bogenspitze.position.set(0.007, 0.012, G.z0 + PFEIL_L + 0.03 - ZUG * zs.zug);
    // Funken
    if (funken) {
      for (let i = 0; i < NF; i++) {
        const ph = (zs.t * (0.3 + (i % 5) * 0.04) + i * 0.618) % 1, tt = ((i * 0.37) % 1) * 2 - 1;
        const P = kurve(tt, zs.zug);
        const sw = i * 2.4;
        funkenPos[i * 3] = P.x + Math.sin(sw + ph * 4) * (0.012 + ph * 0.03);
        funkenPos[i * 3 + 1] = P.y + ph * 0.07;
        funkenPos[i * 3 + 2] = P.z + Math.cos(sw + ph * 3) * (0.012 + ph * 0.03);
        const hell = Math.sin(ph * Math.PI) * (0.55 + 0.45 * Math.sin(zs.t * 7 + i));
        funkenCol[i * 3] = 0.7 * hell; funkenCol[i * 3 + 1] = 0.9 * hell; funkenCol[i * 3 + 2] = 1.0 * hell;
      }
      funken.geometry.attributes.position.needsUpdate = true; funken.geometry.attributes.color.needsUpdate = true;
    }
  }
  update(0, { modus: 'ruhe', zielWinkel: 0, fortschritt: 0 });
  const geos = [G.beine, G.rumpf, G.kopf, G.armL, G.oberR, G.unterR, G.bogen];
  const dreiecke = geos.reduce((s, g) => s + g.attributes.position.count / 3, 0);
  return { gruppe, bogenspitze, update, stufe: st, name: S.name, drawCalls: geos.length + (funken ? 1 : 0), dreiecke, hoehe: st === 3 ? 1.06 : 1.0 };
}
