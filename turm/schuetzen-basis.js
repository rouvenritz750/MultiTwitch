// Grenzwacht – gemeinsame Bausteine für Schützen (Besitzer: Agent Verteidiger).
// Eine Figur = EIN SkinnedMesh mit starren Knochen (Hüfte, Beine, Rumpf, Kopf, Arme, Umhang, Bogen, Sehne,
// Pfeil). Teile werden je Material (Stoff 's', Metall 'm', Leuchten 'g') zusammengeführt → 1–3 Draw-Calls.
// Animation: Zwei-Knochen-IK für beide Arme, Bogen/Pfeil/Sehne als freie Knochen.
//
// Nutzung (z. B. in verteidiger-zwerg.js / verteidiger-elb.js):
//   import { baueSchuetze, MASSE, koerper, ... } from './schuetzen-basis.js';
//   return baueSchuetze({ id, volk, stufe, masse: MASSE.elb, bogen: {h, tiefe, form, holz, griff, spitze},
//                         kleide: (b, S) => { koerper(b, S, {...}); ...; return koecher(b, S, {...}); } });
//   Für Armbrust: bogen: { form: 'armbrust', holz, buegel, metall, messing? } und kleide() gibt
//   { top: [x, y, z], huefte: true } (Bolzentasche an der Hüfte, Koordinaten im Hüft-Raum) zurück.
import * as THREE from 'three';
import { mergeGeometries } from '../vendor/three/addons/utils/BufferGeometryUtils.js';

const V3 = THREE.Vector3;

/* ======================= Materialien ======================= */

const MAT = new Map();
// flach = true: Low-Poly-Facetten; false: weiche Normalen (z. B. für Sculta-Modelle)
export function material(art, glow = 0xffffff, flach = true) {
  const key = art + ':' + glow + ':' + flach;
  if (!MAT.has(key)) {
    let m;
    const flatShading = flach;
    if (art === 's') m = new THREE.MeshStandardMaterial({ vertexColors: true, flatShading, roughness: 0.86, side: THREE.DoubleSide });
    else if (art === 'm') m = new THREE.MeshStandardMaterial({ vertexColors: true, flatShading, roughness: 0.36, metalness: 0.55 });
    else m = new THREE.MeshStandardMaterial({ vertexColors: true, flatShading, roughness: 0.5, emissive: glow, emissiveIntensity: 1.3 });
    MAT.set(key, m);
  }
  return MAT.get(key);
}

export function zufall(seed) {
  let s = seed >>> 0;
  return () => { s = (s + 0x6D2B79F5) >>> 0; let t = s; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
}

/* ======================= Geometrie-Helfer ======================= */

export const box = (w, h, d) => new THREE.BoxGeometry(w, h, d);
export const cyl = (rt, rb, h, seg = 7, open = false) => new THREE.CylinderGeometry(rt, rb, h, seg, 1, open);
export const kugel = (r, w = 8, h = 6, ps = 0, pl = Math.PI * 2, ts = 0, tl = Math.PI) => new THREE.SphereGeometry(r, w, h, ps, pl, ts, tl);
export const kegel = (r, h, seg = 6) => new THREE.ConeGeometry(r, h, seg);
export const okta = r => new THREE.OctahedronGeometry(r, 0);
export const ico = (r, d = 0) => new THREE.IcosahedronGeometry(r, d);
export const dreh = (pts, seg = 8) => new THREE.LatheGeometry(pts.map(([x, y]) => new THREE.Vector2(x, y)), seg);
// Quader mit verjüngter Oberseite (unten wb × db, oben wt × dt), vz verschiebt die Oberseite in z
export function keil(wb, db, wt, dt, h, vz = 0) {
  const g = new THREE.BoxGeometry(1, h, 1), p = g.attributes.position;
  for (let i = 0; i < p.count; i++) {
    const oben = p.getY(i) > 0;
    p.setX(i, p.getX(i) * (oben ? wt : wb));
    p.setZ(i, p.getZ(i) * (oben ? dt : db) + (oben ? vz : 0));
  }
  g.computeVertexNormals();
  return g;
}
// Blatt: flache Raute, Länge entlang +Y ab Ursprung
export function blatt(l, b, d = 0.006) {
  const g = new THREE.OctahedronGeometry(1, 0); g.scale(b / 2, l / 2, d); g.translate(0, l / 2, 0); return g;
}
// Stab zwischen zwei Punkten (seg > 0 → Zylinder)
export function stab(a, b, w, d = w, seg = 0) {
  const A = new V3(...a), B = new V3(...b), dir = B.clone().sub(A), len = dir.length();
  const g = seg ? new THREE.CylinderGeometry(w, d, len, seg) : new THREE.BoxGeometry(w, len, d);
  g.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(new V3(0, 1, 0), dir.normalize()));
  g.translate((A.x + B.x) / 2, (A.y + B.y) / 2, (A.z + B.z) / 2);
  return g;
}
export function rohr(punkte, r, seg = 5, teile = 0) {
  const c = new THREE.CatmullRomCurve3(punkte.map(p => new V3(...p)));
  return new THREE.TubeGeometry(c, teile || punkte.length * 4, r, seg, false);
}

/* ======================= Bau-Kasten (Zusammenführen) ======================= */

const _m = new THREE.Matrix4(), _q = new THREE.Quaternion(), _e = new THREE.Euler(), _s = new V3(), _p = new V3();

export class Bau {
  constructor(skelett = null, seed = 7) { this.teile = { s: [], m: [], g: [] }; this.sk = skelett; this.r = zufall(seed); this.glow = 0xffffff; this.flach = true; }
  // Fertige Geometrie im Modell-Raum (z. B. aus glb.js teilGeometrie: 'color', 'metall', 'leuchten').
  // Dreiecke werden nach Metall/Leuchten auf die Materialgruppen verteilt. o: { k: Knochen } oder { kf(x,y,z) } (Modell-Raum)
  glb(geo, o = {}) {
    const g = geo.index ? geo.toNonIndexed() : geo;
    const P = g.attributes.position.array, N = g.attributes.normal?.array, C = g.attributes.color?.array;
    const M = g.attributes.metall?.array, L = g.attributes.leuchten?.array, n = P.length / 3;
    const ziel = { s: [], m: [], g: [] };
    for (let t = 0; t < n; t += 3) {
      const leucht = L && (L[t * 3] + L[t * 3 + 1] + L[t * 3 + 2]) > 0.05;
      ziel[leucht ? 'g' : (M && M[t] > 0.3 ? 'm' : 's')].push(t);
    }
    for (const art of ['s', 'm', 'g']) {
      const liste = ziel[art]; if (!liste.length) continue;
      const m = liste.length * 3, pos = new Float32Array(m * 3), nor = new Float32Array(m * 3), col = new Float32Array(m * 3);
      let j = 0;
      for (const t of liste) for (let v = t; v < t + 3; v++, j++) {
        pos.set(P.subarray(v * 3, v * 3 + 3), j * 3);
        if (N) nor.set(N.subarray(v * 3, v * 3 + 3), j * 3);
        if (C) col.set(C.subarray(v * 3, v * 3 + 3), j * 3); else col.fill(0.8, j * 3, j * 3 + 3);
      }
      const ng = new THREE.BufferGeometry();
      ng.setAttribute('position', new THREE.BufferAttribute(pos, 3));
      ng.setAttribute('normal', new THREE.BufferAttribute(nor, 3));
      if (!N) ng.computeVertexNormals();
      ng.setAttribute('color', new THREE.BufferAttribute(col, 3));
      if (this.sk) {
        const si = new Uint16Array(m * 4), sw = new Float32Array(m * 4), k0 = this.sk.index[o.k || 'wurzel'];
        if (k0 === undefined && !o.kf) throw new Error('Unbekannter Knochen ' + o.k);
        for (let i = 0; i < m; i++) {
          if (o.kf) {
            const [a, b2, w] = o.kf(pos[i * 3], pos[i * 3 + 1], pos[i * 3 + 2]);
            si[i * 4] = this.sk.index[a]; si[i * 4 + 1] = this.sk.index[b2 ?? a]; sw[i * 4] = w ?? 1; sw[i * 4 + 1] = 1 - (w ?? 1);
          } else { si[i * 4] = k0; sw[i * 4] = 1; }
        }
        ng.setAttribute('skinIndex', new THREE.Uint16BufferAttribute(si, 4));
        ng.setAttribute('skinWeight', new THREE.Float32BufferAttribute(sw, 4));
      }
      this.teile[art].push(ng);
    }
    return this;
  }
  // o: { k: Knochen, basis: Knochen, dessen Ruhelage der Ursprung ist (Standard k), p, r, ro, s, a: 's'|'m'|'g',
  //      jit: Helligkeitsstreuung je Dreieck, kf(x,y,z) → [knochenA, knochenB, gewichtA] (weiche Gewichte) }
  t(geo, farbe, o = {}) {
    const g = geo.index ? geo.toNonIndexed() : geo.clone();
    for (const n of Object.keys(g.attributes)) if (n !== 'position' && n !== 'normal') g.deleteAttribute(n);
    if (!g.attributes.normal) g.computeVertexNormals();
    const s = o.s === undefined ? 1 : o.s;
    _s.set(...(typeof s === 'number' ? [s, s, s] : s));
    _q.setFromEuler(_e.set(...(o.r || [0, 0, 0]), o.ro || 'XYZ'));
    _m.compose(_p.set(...(o.p || [0, 0, 0])), _q, _s);
    g.applyMatrix4(_m);
    if (_m.determinant() < 0) wendeUm(g);
    const n = g.attributes.position.count, pos = g.attributes.position;
    const lokal = o.kf ? pos.array.slice() : null;
    if (this.sk) { const off = this.sk.rest[o.basis || o.k || 'wurzel']; g.translate(off.x, off.y, off.z); }
    const col = new Float32Array(n * 3), c = new THREE.Color(farbe), jit = o.jit ?? 0.07;
    for (let i = 0; i < n; i += 3) {
      const f = 1 + (this.r() - 0.5) * jit;
      for (let j = 0; j < 3 && i + j < n; j++) { const q = (i + j) * 3; col[q] = c.r * f; col[q + 1] = c.g * f; col[q + 2] = c.b * f; }
    }
    g.setAttribute('color', new THREE.BufferAttribute(col, 3));
    if (this.sk) {
      const si = new Uint16Array(n * 4), sw = new Float32Array(n * 4), k0 = this.sk.index[o.k || 'wurzel'];
      if (k0 === undefined) throw new Error('Unbekannter Knochen ' + o.k);
      for (let i = 0; i < n; i++) {
        if (o.kf) {
          const [a, b2, w] = o.kf(lokal[i * 3], lokal[i * 3 + 1], lokal[i * 3 + 2]);
          si[i * 4] = this.sk.index[a]; si[i * 4 + 1] = this.sk.index[b2 ?? a]; sw[i * 4] = w ?? 1; sw[i * 4 + 1] = 1 - (w ?? 1);
        } else { si[i * 4] = k0; sw[i * 4] = 1; }
      }
      g.setAttribute('skinIndex', new THREE.Uint16BufferAttribute(si, 4));
      g.setAttribute('skinWeight', new THREE.Float32BufferAttribute(sw, 4));
    }
    this.teile[o.a || 's'].push(g);
    return this;
  }
  // gespiegeltes Paar (x und -x), optional mit eigenem Knochen je Seite
  paar(geoFn, farbe, o, kL, kR) {
    const p = o.p || [0, 0, 0], r = o.r || [0, 0, 0];
    this.t(geoFn(), farbe, { ...o, k: kL ?? o.k, p: [p[0], p[1], p[2]], r });
    this.t(geoFn(), farbe, { ...o, k: kR ?? o.k, p: [-p[0], p[1], p[2]], r: [r[0], -r[1], -r[2]] });
    return this;
  }
  geometrie() {
    const liste = [], mats = [];
    for (const art of ['s', 'm', 'g']) {
      if (!this.teile[art].length) continue;
      liste.push(mergeGeometries(this.teile[art], false));
      mats.push(material(art, this.glow, this.flach));
    }
    const geo = mergeGeometries(liste, true);
    geo.computeBoundingSphere();
    return { geo, mats };
  }
  // statisches Mesh (z. B. für Türme, Pfeile)
  mesh() { const { geo, mats } = this.geometrie(); const m = new THREE.Mesh(geo, mats); m.castShadow = true; m.receiveShadow = true; return m; }
}
function wendeUm(g) {
  for (const n of ['position', 'normal']) {
    const a = g.attributes[n].array;
    for (let i = 0; i < a.length; i += 9) for (let j = 0; j < 3; j++) { const t = a[i + 3 + j]; a[i + 3 + j] = a[i + 6 + j]; a[i + 6 + j] = t; }
  }
}

export class Skelett {
  constructor() { this.k = {}; this.liste = []; this.rest = {}; this.index = {}; }
  add(name, eltern, pos) {
    const b = new THREE.Bone(); b.name = name; b.position.set(...pos);
    if (eltern) this.k[eltern].add(b);
    this.k[name] = b; this.index[name] = this.liste.length; this.liste.push(b);
    this.rest[name] = (eltern ? this.rest[eltern].clone() : new V3()).add(new V3(...pos));
    return b;
  }
}

/* ======================= Körpermaße (1 Einheit ≈ 2 m) ======================= */

export const MASSE = {
  mensch: { hueftY: 0.43, beinX: 0.047, bein: 0.062, taille: 0.505, schulterY: 0.685, schulterX: 0.104, halsY: 0.705, kopfY: 0.068, kopfR: 0.05,
    rumpfB: 0.15, brustB: 0.2, tiefe: 0.105, armD: 0.046, oa: 0.148, ua: 0.142, hals: 0.022 },
  zwerg: { hueftY: 0.25, beinX: 0.058, bein: 0.078, taille: 0.31, schulterY: 0.49, schulterX: 0.12, halsY: 0.505, kopfY: 0.068, kopfR: 0.057,
    rumpfB: 0.21, brustB: 0.25, tiefe: 0.15, armD: 0.058, oa: 0.12, ua: 0.112, hals: 0.03 },
  elb: { hueftY: 0.505, beinX: 0.044, bein: 0.056, taille: 0.585, schulterY: 0.775, schulterX: 0.098, halsY: 0.80, kopfY: 0.066, kopfR: 0.046,
    rumpfB: 0.13, brustB: 0.185, tiefe: 0.094, armD: 0.04, oa: 0.165, ua: 0.158, hals: 0.019 },
};

/* ======================= Pfeile ======================= */

// Pfeil entlang +Z, Nocke bei z = 0; gibt die Länge zurück
export function pfeilTeile(b, volk, o = {}) {
  const P = (geo, f, extra = {}) => b.t(geo, f, { k: o.k, basis: o.basis, ...extra });
  if (volk === 'zwerg') {
    const L = 0.17;
    P(cyl(0.0055, 0.0055, L, 5), 0x6a4a2c, { p: [0, 0, L / 2], r: [Math.PI / 2, 0, 0] });
    P(kegel(0.011, 0.035, 4), 0x8a8e96, { p: [0, 0, L + 0.014], r: [Math.PI / 2, 0, 0], a: 'm' });
    for (let i = 0; i < 3; i++) {
      const w = i * Math.PI * 2 / 3;
      P(keil(0.002, 0.04, 0.002, 0.02, 0.016), 0xc0c4ca, { p: [Math.cos(w) * 0.011, Math.sin(w) * 0.011, 0.025], r: [0, 0, w + Math.PI / 2], a: 'm' });
    }
    return L + 0.03;
  }
  const elb = volk === 'elb', L = elb ? 0.4 : 0.36;
  const fed = o.feder || (elb ? [0x5d8a4a, 0xe8efe0, 0x5d8a4a] : [0xe8e4da, 0x9a9488, 0xa3302a]);
  P(cyl(0.0042, 0.0042, L, 4), elb ? 0xd8c8a0 : 0x9c7448, { p: [0, 0, L / 2], r: [Math.PI / 2, 0, 0] });
  if (elb) P(blatt(0.05, 0.016, 0.004), 0xc8d0d8, { p: [0, 0, L - 0.005], r: [Math.PI / 2, 0, 0], a: 'm' });
  else {
    P(kegel(0.011, 0.04, 4), 0x50545a, { p: [0, 0, L + 0.016], r: [Math.PI / 2, 0, 0], a: 'm' });
  }
  for (let i = 0; i < 3; i++) {
    const w = i * Math.PI * 2 / 3 + Math.PI / 2;
    if (elb) P(blatt(0.075, 0.026, 0.002), fed[i], { p: [Math.cos(w) * 0.008, Math.sin(w) * 0.008, 0.012], r: [Math.PI / 2, w + Math.PI / 2, 0], ro: 'YXZ' });
    else P(keil(0.002, 0.075, 0.002, 0.035, 0.022, -0.015), fed[i], { p: [Math.cos(w) * 0.011, Math.sin(w) * 0.011, 0.05], r: [Math.PI / 2, 0, w + Math.PI / 2], ro: 'ZXY' });
  }
  P(box(0.009, 0.009, 0.012), 0x2a1a10, { p: [0, 0, 0.004] });
  return L;
}

// Flugpfeil: Spitze in +Z, Ursprung in der Mitte
export function erzeugePfeil(volk = 'mensch') {
  const b = new Bau(null, 3);
  const L = pfeilTeile(b, volk);
  const { geo, mats } = b.geometrie();
  geo.translate(0, 0, -L / 2); geo.computeBoundingSphere();
  const m = new THREE.Mesh(geo, mats); m.castShadow = true;
  m.name = 'pfeil_' + volk;
  return m;
}

/* ======================= Bögen und Armbrüste ======================= */

// B: { h: Gesamthöhe, tiefe: Standhöhe der Sehne, form: 'einfach'|'lang'|'recurve'|'elb'|'elb2'|'elb3',
//      holz, griff, spitze, bauch?, metall?, leucht? }
export function bogenKurve(B, u) { // u ∈ [0,1] vom Griff zur Spitze → [y, z]
  const y = u * B.h / 2;
  let z;
  if (B.form === 'einfach') z = -B.tiefe * u * u * 0.95;
  else if (B.form === 'lang') z = -B.tiefe * Math.pow(u, 1.7);
  else if (B.form === 'recurve') z = -B.tiefe * 1.25 * u * u + (u > 0.75 ? B.tiefe * 0.56 * Math.pow((u - 0.75) / 0.25, 2) : 0);
  else z = -B.tiefe * 1.15 * Math.sin(u * Math.PI * 0.55) + (u > 0.8 ? B.tiefe * 0.9 * Math.pow((u - 0.8) / 0.2, 2) : 0);
  return [y, z];
}

export function baueBogen(b, B) {
  const N = 10, dick = B.dick ?? (B.form === 'lang' ? 0.014 : B.form === 'einfach' ? 0.012 : 0.011);
  for (const seite of [1, -1]) {
    const kn = seite > 0 ? 'bogenO' : 'bogenU';
    for (let i = 0; i < N; i++) {
      const u0 = i / N, u1 = (i + 1) / N;
      const [y0, z0] = bogenKurve(B, u0), [y1, z1] = bogenKurve(B, u1);
      const w = dick * (1 - u0 * 0.55), d = dick * 0.8 * (1 - u0 * 0.45);
      const k = u0 >= 0.5 ? kn : 'bogen';
      b.t(stab([0, y0 * seite, z0], [0, y1 * seite, z1], d, w * 1.25), B.holz, { k, basis: 'bogen', a: B.leucht ? 'g' : 's' });
      if (B.bauch) b.t(stab([0, y0 * seite, z0 + 0.005], [0, y1 * seite, z1 + 0.005], d * 0.7, w * 0.6), B.bauch, { k, basis: 'bogen' });
      if (B.wicklung && (i === 3 || i === 7)) b.t(stab([0, y0 * seite, z0], [0, (y0 + (y1 - y0) * 0.5) * seite, z0 + (z1 - z0) * 0.5], d * 1.35, w * 1.6), B.wicklung, { k, basis: 'bogen' });
      if (B.metall && B.form !== 'lang' && (i === 2 || i === 5)) b.t(blatt(0.05, 0.016, 0.004), B.metall, { k, basis: 'bogen', a: 'm', p: [0, y0 * seite, z0 + 0.008], r: [seite > 0 ? -0.5 : Math.PI + 0.5, 0, 0] });
    }
    const [yt, zt] = bogenKurve(B, 1);
    b.t(kegel(0.008, 0.03, 4), B.spitze, { k: kn, basis: 'bogen', p: [0, yt * seite + 0.01 * seite, zt], r: [seite > 0 ? 0 : Math.PI, 0, 0], a: B.spitzeMetall ? 'm' : 's' });
  }
  // Griff
  b.t(cyl(0.012, 0.012, 0.075, 6), B.griff, { k: 'bogen' });
  if (B.metall) for (const y of [0.042, -0.042]) b.t(cyl(0.014, 0.014, 0.012, 6), B.metall, { k: 'bogen', p: [0, y, 0], a: 'm' });
  b.t(box(0.006, 0.012, 0.016), B.griff, { k: 'bogen', p: [0.012, 0.042, 0.004] }); // Pfeilauflage
  // Sehne: Enden an den Spitzenknochen, Mitte an der Nocke
  const [yt, zt] = bogenKurve(B, 1), hy = yt * 0.985;
  const kf = (x, y) => (y > hy * 0.5 ? ['bogenO'] : y < -hy * 0.5 ? ['bogenU'] : ['sehne']);
  const sf = B.sehne ?? (B.leucht ? 0xeaf8ff : 0xe6dcc4);
  b.t(stab([0, hy, zt], [0, 0, zt], 0.003), sf, { k: 'sehne', basis: 'bogen', kf, a: B.leucht ? 'g' : 's' });
  b.t(stab([0, 0, zt], [0, -hy, zt], 0.003), sf, { k: 'sehne', basis: 'bogen', kf, a: B.leucht ? 'g' : 's' });
  return { tiefe: -zt, spitzeY: yt };
}

// B: { holz, buegel, metall, messing? }, stufe 1..3 (3 = breiter Bügel)
export function baueArmbrust(b, B, stufe = 1) {
  const k = 'bogen', M = B.messing || B.metall, span = B.span ?? (stufe === 3 ? 0.15 : 0.13), pz = 0.11;
  b.t(keil(0.026, 0.25, 0.03, 0.25, 0.03), B.holz, { k, p: [0, -0.005, 0.005] });
  b.t(keil(0.04, 0.09, 0.03, 0.09, 0.055), B.holz, { k, p: [0, -0.025, -0.15], r: [0.25, 0, 0] });
  b.t(box(0.008, 0.004, 0.22), 0x2a1a10, { k, p: [0, 0.011, 0.02] });
  b.t(box(0.03, 0.02, 0.03), B.metall, { k, p: [0, 0.012, -0.012], a: 'm' });
  b.t(box(0.008, 0.06, 0.012), B.metall, { k, p: [0, -0.045, -0.04], r: [0.3, 0, 0], a: 'm' });
  b.t(box(0.02, 0.045, 0.02), B.holz, { k, p: [0, -0.04, -0.075] });
  for (const s of [1, -1]) {
    const kn = s > 0 ? 'bogenO' : 'bogenU';
    b.t(stab([0, 0.004, pz], [s * span / 2, 0.004, pz - 0.006], 0.016, 0.02), B.buegel, { k, a: stufe > 1 ? 'm' : 's' });
    b.t(stab([s * span / 2, 0.004, pz - 0.006], [s * span, 0.004, pz - 0.03], 0.012, 0.016), B.buegel, { k: kn, basis: k, a: stufe > 1 ? 'm' : 's' });
    b.t(box(0.012, 0.016, 0.012), M, { k: kn, basis: k, p: [s * span, 0.004, pz - 0.03], a: 'm' });
  }
  b.t(box(0.046, 0.006, 0.006), B.metall, { k, p: [0, 0, pz + 0.05], a: 'm' });
  for (const s of [1, -1]) b.t(stab([s * 0.025, 0, pz + 0.01], [s * 0.02, 0, pz + 0.05], 0.006, 0.006), B.metall, { k, a: 'm' });
  b.t(box(0.034, 0.034, 0.03), M, { k, p: [0, 0, pz + 0.002], a: 'm' });
  const sz = pz - 0.03;
  const kf = x => (x > span * 0.5 ? ['bogenO'] : x < -span * 0.5 ? ['bogenU'] : ['sehne']);
  b.t(stab([span, 0.012, sz], [0, 0.012, sz], 0.003), 0xd8ccb0, { k: 'sehne', basis: k, kf });
  b.t(stab([0, 0.012, sz], [-span, 0.012, sz], 0.003), 0xd8ccb0, { k: 'sehne', basis: k, kf });
  return { sehneZ: sz, span };
}

/* ======================= Körper und Kleidung ======================= */

// c: { haut, haar, hose, hose2?, stiefel, stiefelHoch?, stiefelWeit?, stiefelKrempe?, wickel?, sohle?, becken?,
//      rumpf, brust?, schulter?, aermel, unterarm?, hand?, nase?, braue? }
export function koerper(b, S, c) {
  const sh = S.schulterY - S.taille, H = S.hueftY, bn = S.bein;
  for (const k of ['beinL', 'beinR']) {
    const ob = H * 0.5;
    b.t(keil(bn * 0.78, bn * 0.82, bn, bn * 1.05, ob), c.hose, { k, p: [0, -ob / 2, 0] });
    b.t(kugel(bn * 0.42, 6, 4), c.hose2 ?? c.hose, { k, p: [0, -ob, 0.004] }); // Knie
    b.t(keil(bn * 0.6, bn * 0.66, bn * 0.8, bn * 0.86, H * 0.42), c.hose2 ?? c.hose, { k, p: [0, -ob - H * 0.2, 0.002] });
    const sH = H * (c.stiefelHoch ?? 0.3), sw = c.stiefelWeit ?? 0.84;
    b.t(keil(bn * 0.74, bn * 0.8, bn * sw, bn * (sw + 0.04), sH), c.stiefel, { k, p: [0, -H + sH / 2 + 0.02, 0.002] });
    b.t(keil(bn * 0.84, bn * 1.8, bn * 0.76, bn * 1.25, 0.044), c.stiefel, { k, p: [0, -H + 0.022, bn * 0.38] });
    b.t(keil(bn * 0.6, bn * 0.4, bn * 0.4, bn * 0.3, 0.03), c.stiefel, { k, p: [0, -H + 0.026, bn * 1.15] }); // Kappe
    b.t(box(bn * 0.88, 0.012, bn * 1.85), c.sohle ?? 0x2a1c12, { k, p: [0, -H + 0.006, bn * 0.4] });
    if (c.stiefelKrempe) b.t(cyl(bn * 0.5, bn * 0.47, 0.024, 7), c.stiefelKrempe, { k, p: [0, -H + sH + 0.02, 0] });
    if (c.wickel) for (let i = 0; i < 4; i++) b.t(cyl(bn * 0.45, bn * 0.44, 0.011, 6), c.wickel, { k, p: [0, -ob - H * 0.07 - i * 0.032, 0.003], r: [0.18 * (i % 2 ? 1 : -1), 0, 0] });
  }
  b.t(keil(S.rumpfB * 0.95, S.tiefe * 0.95, S.rumpfB, S.tiefe, 0.1), c.becken ?? c.hose, { k: 'huefte', p: [0, 0.03, 0] });
  b.t(keil(S.rumpfB, S.tiefe, S.brustB, S.tiefe * 1.08, sh * 0.82), c.rumpf, { k: 'rumpf', p: [0, sh * 0.41, 0] });
  b.t(keil(S.brustB, S.tiefe * 1.08, S.brustB * 0.8, S.tiefe * 0.88, sh * 0.2), c.rumpf, { k: 'rumpf', p: [0, sh * 0.9, 0] });
  b.t(kugel(S.brustB * 0.36, 7, 5), c.brust ?? c.rumpf, { k: 'rumpf', p: [0, sh * 0.66, S.tiefe * 0.18], s: [1.25, 0.8, 0.75] });
  b.paar(() => kugel(S.armD * 0.74, 7, 5), c.schulter ?? c.rumpf, { k: 'rumpf', p: [S.schulterX, sh - 0.008, 0] });
  b.t(cyl(S.hals, S.hals * 1.15, 0.05, 7), c.haut, { k: 'rumpf', p: [0, sh + 0.02, 0] });
  for (const [o, u] of [['oberarmL', 'unterarmL'], ['oberarmR', 'unterarmR']]) {
    b.t(keil(S.armD * 0.82, S.armD * 0.86, S.armD, S.armD, S.oa), c.aermel, { k: o, p: [0, -S.oa / 2, 0] });
    b.t(kugel(S.armD * 0.45, 6, 4), c.aermel, { k: u });
    b.t(keil(S.armD * 0.66, S.armD * 0.7, S.armD * 0.84, S.armD * 0.86, S.ua * 0.78), c.unterarm ?? c.aermel, { k: u, p: [0, -S.ua * 0.39, 0] });
    b.t(keil(S.armD * 0.66, S.armD * 0.85, S.armD * 0.6, S.armD * 0.72, S.ua * 0.36), c.hand ?? c.haut, { k: u, p: [0, -S.ua * 0.95, 0.003] });
    b.t(box(S.armD * 0.22, S.ua * 0.2, S.armD * 0.26), c.hand ?? c.haut, { k: u, p: [0, -S.ua * 0.86, S.armD * 0.45] });
  }
  const ky = S.kopfY, r = S.kopfR;
  b.t(kugel(r, 8, 6), c.haut, { k: 'kopf', p: [0, ky, 0], s: [0.9, 1.04, 0.98] });
  b.t(keil(r * 1.0, r * 0.75, r * 1.5, r * 1.3, r * 0.9), c.haut, { k: 'kopf', p: [0, ky - r * 0.5, r * 0.22] });
  b.t(keil(r * 0.22, r * 0.38, r * 0.12, r * 0.12, r * 0.5, -r * 0.18), c.nase ?? c.haut, { k: 'kopf', p: [0, ky - r * 0.15, r * 0.93], r: [0.1, 0, 0] });
  b.paar(() => box(r * 0.26, r * 0.14, r * 0.1), 0x1b1410, { k: 'kopf', p: [r * 0.36, ky + r * 0.1, r * 0.86], jit: 0 });
  b.paar(() => box(r * 0.36, r * 0.08, r * 0.1), c.braue ?? c.haar, { k: 'kopf', p: [r * 0.36, ky + r * 0.28, r * 0.9], r: [0, 0, -0.15] });
  b.paar(() => kugel(r * 0.2, 5, 4), c.haut, { k: 'kopf', p: [r * 0.9, ky, -r * 0.05], s: [0.5, 1, 0.8] }); // Ohren
  b.t(box(r * 0.5, r * 0.06, r * 0.08), 0x7a4a3a, { k: 'kopf', p: [0, ky - r * 0.58, r * 0.92] });
}

// Umhang: offene Schale am Rücken, weich auf 'umhang' und 'umhang2' gewichtet
export function umhang(b, S, farbe, o = {}) {
  const L = o.laenge ?? (S.schulterY * 0.78), w = o.breite ?? 1.25, r0 = S.tiefe * 0.62, r1 = S.tiefe * (o.weit ?? 1.1), sx = o.sx ?? 1.3;
  const g = new THREE.CylinderGeometry(r0, r1, L, 9, 5, true, Math.PI - w, w * 2);
  g.translate(0, -L / 2, 0);
  const kf = (x, y) => { const u = Math.min(1, Math.max(0, -y / L)); return u < 0.45 ? ['umhang', 'umhang2', 1 - u * 0.6] : ['umhang2', 'umhang', 0.73 + (u - 0.45) * 0.49]; };
  b.t(g, farbe, { k: 'umhang', kf, s: [sx, 1, 1] });
  if (o.saum) {
    const s = new THREE.CylinderGeometry(r1 * 1.01, r1 * 1.02, 0.025, 9, 1, true, Math.PI - w, w * 2);
    s.translate(0, -L + 0.012, 0);
    b.t(s, o.saum, { k: 'umhang2', basis: 'umhang', s: [sx, 1, 1], a: o.saumMetall ? 'm' : 's' });
  }
  if (o.kragen) b.t(cyl(S.tiefe * 0.55, S.tiefe * 0.75, 0.04, 9, true), o.kragen, { k: 'rumpf', p: [0, S.schulterY - S.taille + 0.005, -0.005], s: [1.45, 1, 1.1] });
}

// Rückenköcher (Öffnung über der rechten Schulter). Gibt { top } für die Zieh-Animation zurück.
export function koecher(b, S, o) {
  const sh = S.schulterY - S.taille, L = o.laenge ?? sh * 1.05, R = o.r ?? 0.026;
  const rz = o.neigung ?? 0.45, c = [o.x ?? -0.01, o.y ?? sh * 0.5, -(S.tiefe * 0.62 + R)];
  b.t(cyl(R, R * 0.85, L, 7), o.farbe, { k: 'rumpf', p: c, r: [0.15, 0, rz] });
  b.t(cyl(R * 1.1, R * 1.1, 0.018, 7), o.rand ?? o.farbe, { k: 'rumpf', p: [c[0] - Math.sin(rz) * L * 0.46, c[1] + Math.cos(rz) * L * 0.46, c[2]], r: [0.15, 0, rz], a: o.randMetall ? 'm' : 's' });
  b.t(cyl(R * 0.9, R * 0.9, 0.016, 7), o.rand ?? o.farbe, { k: 'rumpf', p: [c[0] + Math.sin(rz) * L * 0.48, c[1] - Math.cos(rz) * L * 0.48, c[2]], r: [0.15, 0, rz], a: o.randMetall ? 'm' : 's' });
  if (o.band) b.t(cyl(R * 1.06, R * 1.06, 0.012, 7), o.band, { k: 'rumpf', p: [c[0] + Math.sin(rz) * L * 0.2, c[1] - Math.cos(rz) * L * 0.2, c[2]], r: [0.15, 0, rz], a: o.bandMetall ? 'm' : 's' });
  const gurt = o.gurt ?? 0x3a2414;
  b.t(box(0.016, sh * 1.25, 0.006), gurt, { k: 'rumpf', p: [0, sh * 0.55, S.tiefe * 0.56], r: [0, 0, 0.75] });
  b.t(box(0.016, sh * 1.25, 0.006), gurt, { k: 'rumpf', p: [0, sh * 0.55, -S.tiefe * 0.58], r: [0, 0, -0.75] });
  const top = new V3(c[0] - Math.sin(rz) * L * 0.5, c[1] + Math.cos(rz) * L * 0.5, c[2]);
  const n = o.pfeile ?? 5, rr = zufall(n * 13 + 1);
  for (let i = 0; i < n; i++) {
    const a = i / n * Math.PI * 2, ox = Math.cos(a) * R * 0.5, oz = Math.sin(a) * R * 0.5, h = 0.05 + rr() * 0.025;
    const p = [top.x + ox - Math.sin(rz) * h * 0.5, top.y + Math.cos(rz) * h * 0.5, top.z + oz];
    b.t(cyl(0.0035, 0.0035, h, 4), o.schaft ?? 0x9c7448, { k: 'rumpf', p, r: [0.15, 0, rz] });
    const f = o.feder ? o.feder[i % o.feder.length] : 0xe8e4da;
    b.t(keil(0.003, 0.022, 0.003, 0.012, 0.042), f, { k: 'rumpf', p: [p[0] - Math.sin(rz) * h * 0.35, p[1] + Math.cos(rz) * h * 0.35, p[2]], r: [0.15, a, rz], ro: 'ZXY' });
  }
  return { top: [top.x - Math.sin(rz) * 0.03, top.y + 0.03, top.z] };
}

export function guertel(b, S, farbe, schnalle, o = {}) {
  b.t(cyl(S.rumpfB * 0.53, S.rumpfB * 0.53, o.h ?? 0.022, 9), farbe, { k: 'rumpf', p: [0, 0.005, 0], s: [1, 1, S.tiefe / S.rumpfB * 1.06] });
  if (schnalle) b.t(box(o.sb ?? 0.026, o.sh ?? 0.022, 0.008), schnalle, { k: 'rumpf', p: [0, 0.005, S.tiefe * 0.53], a: 'm' });
}

// Rockschoß (Wams, Waffenrock) am Becken
export function rock(b, S, farbe, o = {}) {
  const L = o.laenge ?? S.hueftY * 0.35;
  b.t(cyl(S.rumpfB * 0.54, S.rumpfB * (o.weit ?? 0.68), L, o.seg ?? 9, true), farbe, { k: 'huefte', p: [0, (S.taille - S.hueftY) - L / 2 + 0.01, 0], s: [1, 1, S.tiefe / S.rumpfB * 1.05] });
}

export function langeHaare(b, S, farbe, o = {}) {
  const ky = S.kopfY, r = S.kopfR, L = o.laenge ?? 0.17;
  b.t(kugel(r * 1.07, 8, 5, 0, Math.PI * 2, 0, Math.PI * 0.55), farbe, { k: 'kopf', p: [0, ky + 0.004, -0.004], s: [0.95, 1, 1.02] });
  b.t(keil(r * 1.5, r * 0.5, r * 1.7, r * 0.9, L), farbe, { k: 'kopf', p: [0, ky - L / 2 + r * 0.3, -r * 0.72], r: [0.12, 0, 0] });
  if (o.straehnen !== false) b.paar(() => keil(r * 0.3, r * 0.25, r * 0.4, r * 0.4, L * 0.75), farbe, { k: 'kopf', p: [r * 0.78, ky - L * 0.3, r * 0.15], r: [-0.08, 0, 0.08] });
}

export function spitzeOhren(b, S, farbe) {
  const ky = S.kopfY, r = S.kopfR;
  b.paar(() => kegel(r * 0.2, r * 1.05, 4), farbe, { k: 'kopf', p: [r * 0.98, ky + r * 0.15, -r * 0.08], r: [-0.45, 0, -1.05] });
}

// Bart mit geflochtenen Zöpfen: o.zoepfe = [[xFaktor, längenFaktor], ...], o.spangen = Farbe der Spangen
export function bart(b, S, farbe, o = {}) {
  const ky = S.kopfY, r = S.kopfR, L = o.laenge ?? 0.2;
  b.t(keil(r * 2.0, r * 0.9, r * 1.75, r * 1.2, r * 0.9), farbe, { k: 'kopf', p: [0, ky - r * 0.65, r * 0.42] });
  b.t(keil(r * 1.0, r * 0.6, r * 2.0, r * 0.95, L * 0.45, -r * 0.1), farbe, { k: 'kopf', p: [0, ky - r * 0.95 - L * 0.22, r * 0.68] });
  b.paar(() => box(r * 0.75, r * 0.2, r * 0.25), farbe, { k: 'kopf', p: [r * 0.38, ky - r * 0.38, r * 0.98], r: [0, 0, 0.3] });
  for (const [x, lfak] of (o.zoepfe ?? [[0, 1]])) {
    const n = Math.round(L * lfak / 0.022);
    for (let i = 0; i < n; i++) {
      const y = ky - r * 1.15 - L * 0.42 - i * 0.022, s = 1 - i / n * 0.45;
      b.t(okta(r * 0.32 * s), i % 2 ? farbe : (o.farbe2 ?? farbe), { k: 'kopf', p: [x * r, y, r * 0.78 - i * 0.004], s: [1, 1.25, 0.8], r: [0, i % 2 ? 0.5 : -0.2, 0] });
      if (o.spangen && (i === Math.floor(n * 0.45) || i === n - 1)) b.t(cyl(r * 0.25 * s, r * 0.25 * s, 0.018, 6), o.spangen, { k: 'kopf', p: [x * r, y, r * 0.78 - i * 0.004], a: 'm' });
    }
  }
}

/* ======================= Schütze zusammenbauen ======================= */

// opt: { id, volk, stufe, masse (S), bogen (B), kleide(b, S) → koecher-Info, glow?: Farbe des Leuchtmaterials,
//        wehen?: 0..1 Stärke des Umhang-Wehens, pulsieren?: Leuchten pulsieren lassen }
export function baueSchuetze(opt) {
  const S = opt.masse, B = opt.bogen, armbrust = B.form === 'armbrust';
  const sk = new Skelett(), sh = S.schulterY - S.taille;
  sk.add('wurzel', null, [0, 0, 0]);
  sk.add('huefte', 'wurzel', [0, S.hueftY, 0]);
  sk.add('beinL', 'huefte', [S.beinX, 0, 0]);
  sk.add('beinR', 'huefte', [-S.beinX, 0, 0]);
  sk.add('rumpf', 'huefte', [0, S.taille - S.hueftY, 0]);
  sk.add('kopf', 'rumpf', [0, S.halsY - S.taille, 0]);
  sk.add('oberarmL', 'rumpf', [S.schulterX, sh - 0.012, 0]);
  sk.add('unterarmL', 'oberarmL', [0, -S.oa, 0]);
  sk.add('oberarmR', 'rumpf', [-S.schulterX, sh - 0.012, 0]);
  sk.add('unterarmR', 'oberarmR', [0, -S.oa, 0]);
  sk.add('umhang', 'rumpf', [0, sh + 0.01, -S.tiefe * 0.25]);
  sk.add('umhang2', 'umhang', [0, -S.schulterY * 0.4, 0]);
  const hand = sk.rest.unterarmL.clone().add(new V3(0, -S.ua, 0));
  sk.add('bogen', 'wurzel', [hand.x, hand.y, hand.z]);
  if (armbrust) {
    const span = B.span ?? (opt.stufe === 3 ? 0.15 : 0.13);
    sk.add('bogenO', 'bogen', [span / 2, 0.004, 0.104]);
    sk.add('bogenU', 'bogen', [-span / 2, 0.004, 0.104]);
    sk.add('sehne', 'bogen', [0, 0, 0.08]);
  } else {
    const [ym, zm] = bogenKurve(B, 0.5), [, zt] = bogenKurve(B, 1);
    sk.add('bogenO', 'bogen', [0, ym, zm]);
    sk.add('bogenU', 'bogen', [0, -ym, zm]);
    sk.add('sehne', 'bogen', [0, 0, zt]);
  }
  sk.add('pfeil', 'wurzel', [0, 0.3, 0.3]);

  const b = new Bau(sk, opt.id.length * 31 + (opt.stufe || 1));
  b.glow = opt.glow ?? 0xffffff;
  if (opt.weich) b.flach = false;
  const koe = opt.kleide(b, S, sk) || { top: [-0.08, sh + 0.05, -S.tiefe] };
  let bogenInfo = null, armInfo = null;
  // opt.bogenFertig / opt.pfeilFertig: Bogen bzw. Pfeil kommen schon aus kleide() (z. B. Sculta-GLB)
  if (armbrust) armInfo = opt.bogenFertig ? { sehneZ: 0.08, span: B.span ?? 0.13 } : baueArmbrust(b, B, opt.stufe);
  else bogenInfo = opt.bogenFertig ? { tiefe: -bogenKurve(B, 1)[1], spitzeY: B.h / 2 } : baueBogen(b, B);
  if (!opt.pfeilFertig) pfeilTeile(b, opt.volk, { k: 'pfeil', feder: opt.feder });

  const { geo, mats } = b.geometrie();
  const mesh = new THREE.SkinnedMesh(geo, mats);
  mesh.add(sk.k.wurzel);
  mesh.updateMatrixWorld(true);
  mesh.bind(new THREE.Skeleton(sk.liste));
  mesh.castShadow = true; mesh.receiveShadow = true; mesh.frustumCulled = false;

  const gruppe = new THREE.Group();
  gruppe.name = 'schuetze_' + opt.id;
  gruppe.add(mesh);
  const bogenspitze = new THREE.Object3D();
  bogenspitze.name = 'bogenspitze';
  if (armbrust) bogenspitze.position.set(0, 0.015, 0.16); else bogenspitze.position.set(0.006, 0, 0.14);
  sk.k.bogen.add(bogenspitze);

  const anim = new Animator(sk, S, B, opt, { bogenInfo, armInfo, koe, mesh, gruppe });
  anim.update(0, { modus: 'ruhe', zielWinkel: 0, fortschritt: 0 });
  return { gruppe, bogenspitze, mesh, drawCalls: mats.length, update: (dt, z) => anim.update(dt, z || {}) };
}

/* ======================= Animation ======================= */

export const ease = x => (x <= 0 ? 0 : x >= 1 ? 1 : x * x * (3 - 2 * x));
const seg = (p, a, b) => ease((p - a) / (b - a));
const _a = new V3(), _b = new V3(), _c = new V3(), _d = new V3(), _qa = new THREE.Quaternion(), _mx = new THREE.Matrix4();
function wrap(a) { while (a > Math.PI) a -= Math.PI * 2; while (a < -Math.PI) a += Math.PI * 2; return a; }
// Quaternion mit lokaler +Z entlang zDir, +Y möglichst nahe yHint
const _k1 = new V3(), _k2 = new V3(), _k3 = new V3();
function basisQuat(zDir, yHint, out) {
  const z = _k1.copy(zDir).normalize(), x = _k2.crossVectors(yHint, z).normalize(), y = _k3.crossVectors(z, x);
  _mx.makeBasis(x, y, z); return out.setFromRotationMatrix(_mx);
}
// Quaternion mit lokaler +Y entlang yAchse, +Z möglichst nahe zHint
function knochenQuat(yAchse, zHint, out) {
  const y = _k1.copy(yAchse).normalize(), x = _k2.crossVectors(y, zHint).normalize(), z = _k3.crossVectors(x, y);
  _mx.makeBasis(x, y, z); return out.setFromRotationMatrix(_mx);
}
function bogenLerp(out, a, b, t, hoch = 0) { out.lerpVectors(a, b, t); out.y += Math.sin(Math.PI * t) * hoch; return out; }

export class Animator {
  constructor(sk, S, B, opt, x) {
    Object.assign(this, { sk, S, B, opt, ...x });
    this.k = sk.k; this.seed = Math.random() * 100; this.t = 0; this.yaw = 0; this.a = 0;
    this.armbrust = B.form === 'armbrust'; this.la = S.oa; this.lb = S.ua;
    this.wqi = new THREE.Quaternion();
    this.v = { SL: new V3(), SR: new V3(), K: new V3(), G: new V3(), H: new V3(), N: new V3(), Q: new V3(), A: new V3(), aim: new V3() };
    this.q = { bogen: new THREE.Quaternion(), rest: new THREE.Quaternion(), ziel: new THREE.Quaternion() };
    this.glowMat = x.mesh.material.find(m => m.emissiveIntensity !== undefined && m.emissive && m.emissive.getHex() !== 0) || null;
  }
  wp(obj, out) { obj.getWorldPosition(out); return this.k.wurzel.worldToLocal(out); }
  wQuat(obj, out) { obj.getWorldQuaternion(out); return out.premultiply(this.wqi); }
  lok(obj, x, y, z) { const v = obj.localToWorld(new V3(x, y, z)); return this.k.wurzel.worldToLocal(v); }
  // Zwei-Knochen-IK im Wurzel-Raum (unabhängig von Skalierung/Drehung der Gruppe)
  ik(ober, unter, ziel, pole) {
    const S0 = this.wp(ober, new V3()), d = ziel.clone().sub(S0), la = this.la, lb = this.lb;
    const dist = Math.min(Math.max(d.length(), Math.abs(la - lb) + 0.01), (la + lb) * 0.999);
    const dir = d.normalize();
    const cosA = Math.min(1, Math.max(-1, (la * la + dist * dist - lb * lb) / (2 * la * dist))), sinA = Math.sqrt(1 - cosA * cosA);
    const pn = pole.clone().addScaledVector(dir, -pole.dot(dir));
    if (pn.lengthSq() < 1e-6) pn.set(0, 0, -1);
    pn.normalize();
    const E = S0.clone().addScaledVector(dir, cosA * la).addScaledVector(pn, sinA * la);
    const T = S0.clone().addScaledVector(dir, dist);
    const qU = knochenQuat(S0.clone().sub(E), pn, new THREE.Quaternion());
    const qL = knochenQuat(E.clone().sub(T), pn, new THREE.Quaternion());
    const qp = this.wQuat(ober.parent, new THREE.Quaternion());
    ober.quaternion.copy(qp.invert().multiply(qU));
    unter.quaternion.copy(qU.invert().multiply(qL));
  }
  update(dt, z) {
    dt = Math.min(Math.max(dt || 0, 0), 0.1);
    const { k, S, v } = this;
    this.t += dt; const t = this.t + this.seed;
    const modus = z.modus || 'ruhe';
    const p = Math.min(1, Math.max(0, z.fortschritt ?? 0));
    if (z.zielWinkel !== undefined && z.zielWinkel !== null) {
      if (dt === 0 && this.t === 0) this.yaw = z.zielWinkel;
      else this.yaw += wrap(z.zielWinkel - this.yaw) * (1 - Math.exp(-dt * 7));
    }
    const aZiel = modus === 'ruhe' ? 0 : 1;
    this.a += (aZiel - this.a) * (1 - Math.exp(-dt * 6));
    if (z.sofort) this.a = aZiel;
    const a = ease(this.a), r = 1 - a;
    const neig = z.zielNeigung ?? -0.18;
    v.aim.set(0, Math.sin(neig), Math.cos(neig));
    const schuss = modus === 'schiessen';
    const ruck = schuss && p >= 0.7 ? Math.exp(-(p - 0.7) * 18) : 0;

    // Körper: Atmen, Umschauen, Gewicht verlagern; beim Zielen seitliche Schussstellung
    const atmen = Math.sin(t * 1.7), schau = Math.sin(t * 0.31) * 0.6 + Math.sin(t * 0.83 + 1) * 0.25, gewicht = Math.sin(t * 0.42);
    k.wurzel.rotation.y = this.yaw;
    const st = this.armbrust ? 0.35 : 0.62;
    k.huefte.position.set(gewicht * 0.01 * r, S.hueftY - 0.006 * a + atmen * 0.0015, 0);
    k.huefte.rotation.set(0, -st * a, gewicht * 0.035 * r);
    k.beinL.rotation.set(-0.12 * a * (this.armbrust ? 0 : 1), st * 0.45 * a, -gewicht * 0.035 * r - 0.07 * a);
    k.beinR.rotation.set(0.1 * a * (this.armbrust ? 0 : 1), st * 0.45 * a, -gewicht * 0.035 * r + 0.07 * a);
    const lehne = this.armbrust ? 0.06 * a : -0.03 * a;
    k.rumpf.rotation.set(atmen * 0.018 + lehne - ruck * (this.armbrust ? 0.12 : 0.03), -(this.armbrust ? 0 : 0.42) * a, 0);
    const kopfYaw = (st + (this.armbrust ? 0 : 0.42)) * a * 0.92;
    k.kopf.rotation.set(-neig * 0.5 * a + Math.sin(t * 0.5) * 0.04 * r + (this.armbrust ? 0.12 * a : 0), schau * 0.55 * r + kopfYaw, this.armbrust ? -0.2 * a : 0.1 * a);
    const wehen = this.opt.wehen ?? 0.35;
    k.umhang.rotation.set(0.02 + wehen * (0.12 + 0.08 * Math.sin(t * 1.9)) + a * 0.03 - k.rumpf.rotation.x, 0, Math.sin(t * 1.3) * 0.04 * wehen);
    k.umhang2.rotation.set(wehen * (0.05 + 0.2 * Math.sin(t * 1.9 - 1.1)), 0, Math.sin(t * 1.1 + 2) * 0.05 * wehen);

    k.wurzel.updateMatrixWorld(true);
    k.wurzel.getWorldQuaternion(this.wqi); this.wqi.invert();
    this.wp(k.oberarmL, v.SL); this.wp(k.oberarmR, v.SR); this.wp(k.kopf, v.K);
    if (this.armbrust) this.armbrustPose(modus, p, a, t, ruck); else this.bogenPose(modus, p, a, t, ruck);
    k.wurzel.updateMatrixWorld(true);
    if (this.glowMat && this.opt.pulsieren) this.glowMat.emissiveIntensity = 1.1 + 0.3 * Math.sin(this.t * 2.4) + (schuss && p > 0.45 && p < 0.72 ? 0.7 * seg(p, 0.45, 0.68) : 0);
  }

  // Bogen: Pfeil aus dem Köcher (0–0.18) → einnocken (–0.34) → ausziehen (–0.68) → Loslassen 0.7 → Nachschwingen
  bogenPose(modus, p, a, t, ruck) {
    const { k, v, q, S, B } = this, tiefe = this.bogenInfo.tiefe;
    const armL = (this.la + this.lb) * 0.985;
    const A = v.A.copy(v.K).add(_b.set(-0.014, S.kopfY - S.kopfR * 0.85, S.kopfR * 0.55)); // Ankerpunkt am Kinn
    const w = _a.copy(A).sub(v.SL), wa = w.dot(v.aim);
    const zug = -wa + Math.sqrt(Math.max(0, wa * wa - w.lengthSq() + armL * armL));
    const Gz = v.G.copy(A).addScaledVector(v.aim, zug);
    const nach = modus === 'schiessen' && p > 0.7 ? ease(Math.min(1, (p - 0.7) * 6)) * (1 - seg(p, 0.82, 1)) : 0;
    const kipp = 0.14 + 0.2 * nach;
    basisQuat(_c.copy(v.aim).add(_d.set(0, -0.12 * nach, 0)), _b.set(-Math.sin(kipp), Math.cos(kipp), 0), q.ziel);
    if (ruck > 0) Gz.addScaledVector(v.aim, 0.012 * ruck);
    const Gr = _d.copy(v.SL).add(_b.set(0.03, -armL * 0.92, 0.06));
    basisQuat(_c.set(0.25, -0.35, 1), _b.set(0.05, 1, 0.3).normalize(), q.rest);
    const Gp = new V3().lerpVectors(Gr, Gz, a);
    q.bogen.slerpQuaternions(q.rest, q.ziel, a);
    k.bogen.position.copy(Gp); k.bogen.quaternion.copy(q.bogen);

    let d = 0, hand = 'sehne', pfeil = modus !== 'ruhe' ? 'nocke' : 'weg';
    const voll = zug - tiefe;
    if (modus === 'zielen') d = 0.85 + Math.sin(t * 9) * 0.01;
    else if (modus === 'schiessen') {
      if (p < 0.34) { hand = 'koecher'; pfeil = p > 0.13 ? 'hand' : 'weg'; }
      else if (p < 0.7) d = seg(p, 0.36, 0.68);
      else { pfeil = 'weg'; hand = 'nach'; }
    }
    let sehneZ = -tiefe - d * voll;
    if (modus === 'schiessen' && p >= 0.7) { const tau = (p - 0.7) * 3; sehneZ = -tiefe + voll * 0.2 * Math.exp(-tau * 9) * Math.cos(tau * 70); }
    k.sehne.position.z = sehneZ;
    const flex = (B.form === 'lang' ? 0.3 : 0.4) * d * a + (modus === 'schiessen' && p >= 0.7 ? 0.08 * Math.exp(-(p - 0.7) * 25) * Math.sin((p - 0.7) * 200) : 0);
    k.bogenO.rotation.x = -flex; k.bogenU.rotation.x = flex;
    k.bogen.updateMatrixWorld(true);
    const N = this.wp(k.sehne, v.N);

    const H = v.H, X = _a.copy(A).add(_b.set(-0.035, -0.035, -0.06));
    const kt = this.koe.top, Q = v.Q.copy(this.lok(k.rumpf, kt[0], kt[1], kt[2]));
    if (hand === 'sehne') H.copy(N);
    else if (hand === 'koecher') {
      if (p < 0.18) bogenLerp(H, X, Q, seg(p, 0, 0.16), 0.07);
      else bogenLerp(H, Q, N, seg(p, 0.18, 0.33), 0.06);
    } else {
      const F = _c.copy(A).add(_b.set(-0.06, 0.01, -0.1)), Nv = new V3().copy(Gp).addScaledVector(v.aim, -zug);
      if (p < 0.76) H.lerpVectors(Nv, F, seg(p, 0.7, 0.75));
      else H.lerpVectors(F, X, seg(p, 0.76, 1));
    }
    H.lerp(_d.copy(v.SR).add(_b.set(-0.02, -armL * 0.9, 0.04)), 1 - a);
    this.ik(k.oberarmL, k.unterarmL, Gp, new V3(0.4, -1, -0.3).lerp(_b.set(1, -0.7, -0.3), a));
    this.ik(k.oberarmR, k.unterarmR, H, new V3(-0.3, 0.1, -1).lerp(_b.set(-1, 0.55, -0.7), a));

    const pf = k.pfeil;
    if (pfeil === 'weg' || a < 0.35) { pf.scale.setScalar(0.0001); return; }
    pf.scale.setScalar(1);
    if (pfeil === 'nocke') {
      pf.position.copy(N).add(_b.set(0.008, 0, 0).applyQuaternion(q.bogen));
      pf.quaternion.copy(q.bogen);
    } else {
      const s = seg(p, 0.2, 0.33), qK = basisQuat(_c.set(0.25, -1, -0.35), _b.set(0, 0, 1), new THREE.Quaternion());
      pf.quaternion.slerpQuaternions(qK, q.bogen, s);
      pf.position.copy(H);
    }
  }

  // Armbrust: anheben (0–0.12) → zielen → Schuss 0.7 mit Rückstoß → absenken → spannen → Bolzen einlegen
  armbrustPose(modus, p, a, t, ruck) {
    const { k, v, S } = this, sz0 = this.armInfo.sehneZ, gespannt = 0;
    const Z = new V3().copy(v.SR).add(_b.set(0.045, 0.035, 0)).addScaledVector(v.aim, 0.16);
    const qZ = basisQuat(v.aim, _b.set(0, 1, 0), new THREE.Quaternion());
    const L = new V3(0.01, S.hueftY + 0.02, 0.13);
    const qL = basisQuat(_c.set(0, -0.9, 0.42), _b.set(0, 0.45, 0.9).normalize(), new THREE.Quaternion());
    const R = new V3(0, S.taille - 0.04, 0.13);
    const qR = basisQuat(_c.set(0.55, -0.45, 0.7), _b.set(0, 1, 0), new THREE.Quaternion());
    const pos = new V3(), quat = new THREE.Quaternion();
    let sehne = gespannt, bolzen = 'nut', rechts = 'griff';
    if (modus === 'schiessen') {
      if (p < 0.12) { const s = seg(p, 0, 0.12); pos.lerpVectors(L, Z, s); quat.slerpQuaternions(qL, qZ, s); }
      else if (p < 0.78) { pos.copy(Z); quat.copy(qZ); }
      else { const s = seg(p, 0.78, 0.86); pos.lerpVectors(Z, L, s); quat.slerpQuaternions(qZ, qL, s); }
      if (p >= 0.7) { bolzen = 'weg'; sehne = sz0; }
      if (p >= 0.7 && p < 0.89) { const tau = (p - 0.7) * 3; sehne = sz0 - 0.02 * Math.exp(-tau * 9) * Math.cos(tau * 70) + 0.02 * Math.exp(-tau * 9); }
      if (p >= 0.86 && p < 0.89) rechts = 'zursehne';
      else if (p >= 0.89 && p < 0.93) { rechts = 'spannen'; sehne = sz0 + (gespannt - sz0) * seg(p, 0.89, 0.93); }
      else if (p >= 0.93) { sehne = gespannt; rechts = 'bolzen'; bolzen = p < 0.95 ? 'weg' : p < 0.985 ? 'hand' : 'nut'; }
      if (ruck > 0) { pos.addScaledVector(v.aim, -0.035 * ruck); pos.y += 0.012 * ruck; quat.multiply(_qa.setFromAxisAngle(_b.set(1, 0, 0), -0.35 * ruck)); }
    } else { pos.copy(Z); quat.copy(qZ); if (modus === 'zielen') { pos.y += Math.sin(t * 1.3) * 0.003; pos.x += Math.sin(t * 0.9) * 0.003; } }
    pos.lerpVectors(R, pos, a); quat.slerpQuaternions(qR, quat, a);
    k.bogen.position.copy(pos); k.bogen.quaternion.copy(quat);
    k.sehne.position.z = sehne;
    const flex = (sz0 - sehne) / (sz0 - gespannt);
    k.bogenO.rotation.y = 0.32 * flex; k.bogenU.rotation.y = -0.32 * flex;
    k.bogen.updateMatrixWorld(true);
    const griff = this.lok(k.bogen, 0, -0.04, -0.07), vorn = this.lok(k.bogen, 0, -0.02, 0.06);
    const N = this.wp(k.sehne, v.N), tasche = this.lok(k.huefte, this.koe.top[0], this.koe.top[1], this.koe.top[2]);
    const H = v.H;
    if (rechts === 'griff') H.copy(griff);
    else if (rechts === 'zursehne') bogenLerp(H, griff, N, seg(p, 0.86, 0.89), 0.03);
    else if (rechts === 'spannen') H.copy(N);
    else if (p < 0.95) bogenLerp(H, N, tasche, seg(p, 0.93, 0.95), 0.03);
    else bogenLerp(H, tasche, N.clone().add(_b.set(0, 0.02, 0.03)), seg(p, 0.95, 0.985), 0.05);
    this.ik(k.oberarmL, k.unterarmL, vorn, new V3(0.8, -1, -0.2));
    this.ik(k.oberarmR, k.unterarmR, H, new V3(-1, -0.8, -0.3));
    const pf = k.pfeil;
    if (bolzen === 'weg') { pf.scale.setScalar(0.0001); return; }
    pf.scale.setScalar(1);
    if (bolzen === 'nut') pf.position.copy(this.lok(k.bogen, 0, 0.016, gespannt + 0.002)); else pf.position.copy(H);
    pf.quaternion.copy(quat);
  }
}
