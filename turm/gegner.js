// Grenzwacht – Gegner: Orks (+ GEGNER-Liste aller Gegner, Weiterleitung der Trolle an gegner-troll.js) als Low-Poly-Figuren mit prozeduralen 3D-Animationen.
// Jede Figur ist EIN SkinnedMesh (starre Gewichte, ein Knochen je Teil) → 1 Draw-Call pro Gegner
// (+ Schattenpass). Geometrie und Skelett-Vorlage werden je Typ einmal gebaut und geteilt; jede Figur hat
// ein eigenes Material (gleiches Shaderprogramm) für rotes Aufblitzen und Ausblenden.
// Maßstab: 1 Einheit ≈ 2 m, Füße bei y = 0, Blick in +Z. Linke Körperseite = +X.
import * as THREE from 'three';

export const GEGNER = [
  { id: 'ork_spaeher', art: 'ork', name: 'Ork-Späher', leben: 1, tempo: 1.5, gold: 1, groesse: 0.76 },
  { id: 'ork_krieger', art: 'ork', name: 'Ork-Krieger', leben: 2.5, tempo: 1.1, gold: 2, groesse: 0.85 },
  { id: 'ork_schild', art: 'ork', name: 'Ork-Schildträger', leben: 5, tempo: 0.8, gold: 3, groesse: 0.94 },
  { id: 'ork_hauptmann', art: 'ork', name: 'Ork-Hauptmann', leben: 10, tempo: 0.95, gold: 8, groesse: 1.12 },
  { id: 'troll_hoehle', art: 'troll', name: 'Höhlentroll', leben: 16, tempo: 0.65, gold: 10, groesse: 1.85 },
  { id: 'troll_stein', art: 'troll', name: 'Steintroll', leben: 24, tempo: 0.55, gold: 14, groesse: 2.05 },
  { id: 'troll_panzer', art: 'troll', name: 'Panzertroll', leben: 36, tempo: 0.5, gold: 22, groesse: 2.25 },
  { id: 'troll_haeuptling', art: 'troll', boss: true, name: 'Trollhäuptling', leben: 90, tempo: 0.45, gold: 60, groesse: 2.55 },
];

/* ================= Zufall & Farben ================= */

function rng(seed) {
  let s = seed >>> 0;
  return () => { s = (s + 0x6D2B79F5) >>> 0; let t = s; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
}

const F = {
  leder: 0x4b3423, lederD: 0x2c2018, lederH: 0x6a4a30, stoff: 0x4d4436, stoffD: 0x332e26, lumpen: 0x5c5040,
  eisen: 0x80838a, eisenD: 0x55575e, rost: 0x7a5034, bronze: 0x7a5a32, knochen: 0xd9ccaa, zahn: 0xe8dfc4,
  holz: 0x5a3e26, holzH: 0x7a5636, rinde: 0x463325, seil: 0x8a7350, fell: 0x4a3a2a, fellH: 0x6b5640,
  blut: 0x6e1a12, rotbem: 0x9a1b12, weissbem: 0xcfc6b0, auge: 0xffc21a, augeRot: 0xff4a1a, schwarz: 0x18140f,
  moos: 0x52702e, moosD: 0x3c5524, fels: 0x858278, felsD: 0x66645d,
};

/* ================= Bauen ================= */

const V = new THREE.Vector3(), Y = new THREE.Vector3(0, 1, 0);
const G = {
  box: (w, h, d) => new THREE.BoxGeometry(w, h, d),
  zyl: (rt, rb, h, s = 6) => new THREE.CylinderGeometry(rt, rb, h, s),
  kugel: (r, d = 1) => new THREE.IcosahedronGeometry(r, d),
  dodeka: r => new THREE.DodecahedronGeometry(r, 0),
  kegel: (r, h, s = 5) => new THREE.ConeGeometry(r, h, s),
  ring: (r, t, s = 8) => new THREE.TorusGeometry(r, t, 3, s),
};

// Ecken mit gleicher Position bekommen denselben Versatz → Flächen bleiben geschlossen.
function rauhen(g, amt, r) {
  const p = g.attributes.position, map = new Map();
  for (let i = 0; i < p.count; i++) {
    const k = Math.round(p.getX(i) * 1e4) + ',' + Math.round(p.getY(i) * 1e4) + ',' + Math.round(p.getZ(i) * 1e4);
    if (!map.has(k)) map.set(k, [(r() - 0.5) * 2 * amt, (r() - 0.5) * 2 * amt, (r() - 0.5) * 2 * amt]);
    const o = map.get(k); p.setXYZ(i, p.getX(i) + o[0], p.getY(i) + o[1], p.getZ(i) + o[2]);
  }
}

class Bau {
  constructor(seed) { this.r = rng(seed); this.k = []; this.idx = {}; this.teile = []; }
  knochen(name, eltern, x, y, z) {
    const e = eltern == null ? null : this.k[this.idx[eltern]];
    const w = e ? [e.w[0] + x, e.w[1] + y, e.w[2] + z] : [x, y, z];
    this.idx[name] = this.k.length;
    this.k.push({ name, eltern: e ? this.idx[eltern] : -1, rel: [x, y, z], w });
  }
  hat(name) { return name in this.idx; }
  // Teil an Knochen kn; o.p Position relativ zum Knochen, o.r Drehung (Euler), o.s Skalierung,
  // o.rau Unebenheit, o.v Farbstreuung je Fläche, o.glow Leuchten (0..1+), o.glanz Metall (0..1)
  teil(kn, geo, farbe, o = {}) {
    const m = new THREE.Matrix4();
    const s = o.s == null ? [1, 1, 1] : (typeof o.s === 'number' ? [o.s, o.s, o.s] : o.s);
    m.compose(new THREE.Vector3(...(o.p || [0, 0, 0])), new THREE.Quaternion().setFromEuler(new THREE.Euler(...(o.r || [0, 0, 0]), o.ord || 'XYZ')), new THREE.Vector3(...s));
    this._ein(kn, geo, farbe, m, o);
  }
  // Quader/Zylinder von Punkt a nach b (relativ zum Knochen); quer: Richtung der Tiefe (z. B. Klingenschneide)
  strebe(kn, a, b, geoFn, farbe, o = {}) {
    const A = new THREE.Vector3(...a), Bv = new THREE.Vector3(...b), d = Bv.clone().sub(A), len = d.length();
    d.normalize();
    let q = new THREE.Vector3(...(o.quer || [0, 0, 1]));
    q.addScaledVector(d, -q.dot(d));
    if (q.lengthSq() < 1e-6) q = new THREE.Vector3(1, 0, 0).addScaledVector(d, -d.x);
    q.normalize();
    const x = new THREE.Vector3().crossVectors(d, q);
    const m = new THREE.Matrix4().makeBasis(x, d, q).setPosition(A.addScaledVector(Bv.clone().sub(A), 0.5));
    this._ein(kn, geoFn(len), farbe, m, o);
  }
  _ein(kn, geo, farbe, m, o) {
    let g = geo;
    g.deleteAttribute('uv'); g.deleteAttribute('normal');
    if (o.rau) rauhen(g, o.rau, this.r);
    g.applyMatrix4(m);
    const w = this.k[this.idx[kn]].w;
    g.translate(w[0], w[1], w[2]);
    if (g.index) g = g.toNonIndexed();
    g.computeVertexNormals();
    const n = g.attributes.position.count, col = new Float32Array(n * 3);
    const c = new THREE.Color(farbe), v = o.v == null ? 0.1 : o.v;
    for (let i = 0; i < n; i += 3) {
      const f = 1 + (this.r() - 0.5) * v;
      for (let j = 0; j < 3; j++) { col[(i + j) * 3] = c.r * f; col[(i + j) * 3 + 1] = c.g * f; col[(i + j) * 3 + 2] = c.b * f; }
    }
    this.teile.push({ p: g.attributes.position.array, n: g.attributes.normal.array, c: col, b: this.idx[kn], glow: o.glow || 0, glanz: o.glanz || 0 });
  }
  // Fertige, geteilte Geometrie mit Skinning-Attributen
  fertig(skala) {
    const len = this.teile.reduce((s, t) => s + t.p.length, 0), nv = len / 3;
    const P = new Float32Array(len), N = new Float32Array(len), C = new Float32Array(len);
    const SI = new Uint16Array(nv * 4), SW = new Float32Array(nv * 4), GL = new Float32Array(nv), GZ = new Float32Array(nv);
    let o = 0;
    for (const t of this.teile) {
      P.set(t.p, o); N.set(t.n, o); C.set(t.c, o);
      const v0 = o / 3, cnt = t.p.length / 3;
      for (let i = 0; i < cnt; i++) { SI[(v0 + i) * 4] = t.b; SW[(v0 + i) * 4] = 1; GL[v0 + i] = t.glow; GZ[v0 + i] = t.glanz; }
      o += t.p.length;
    }
    for (let i = 0; i < len; i++) P[i] *= skala;
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(P, 3));
    geo.setAttribute('normal', new THREE.BufferAttribute(N, 3));
    geo.setAttribute('color', new THREE.BufferAttribute(C, 3));
    geo.setAttribute('skinIndex', new THREE.BufferAttribute(SI, 4));
    geo.setAttribute('skinWeight', new THREE.BufferAttribute(SW, 4));
    geo.setAttribute('aGlow', new THREE.BufferAttribute(GL, 1));
    geo.setAttribute('aGlanz', new THREE.BufferAttribute(GZ, 1));
    geo.computeBoundingSphere();
    return { geo, knochen: this.k.map(k => ({ name: k.name, eltern: k.eltern, rel: k.rel.map(x => x * skala) })), dreiecke: nv / 3 };
  }
}

/* ================= Material ================= */

function neuesMaterial() {
  const m = new THREE.MeshStandardMaterial({ vertexColors: true, flatShading: true, roughness: 0.86, metalness: 0 });
  const u = { uBlitz: { value: new THREE.Color(0, 0, 0) }, uSicht: { value: 1 } };
  m.userData.u = u;
  m.onBeforeCompile = sh => {
    Object.assign(sh.uniforms, u);
    sh.vertexShader = sh.vertexShader
      .replace('#include <common>', '#include <common>\nattribute float aGlow;\nattribute float aGlanz;\nvarying float vGlow;\nvarying float vGlanz;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvGlow = aGlow; vGlanz = aGlanz;');
    sh.fragmentShader = sh.fragmentShader
      .replace('#include <common>', '#include <common>\nvarying float vGlow;\nvarying float vGlanz;\nuniform vec3 uBlitz;\nuniform float uSicht;')
      .replace('#include <clipping_planes_fragment>', '#include <clipping_planes_fragment>\nif (uSicht < 0.999) { float dz = fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(0.06711056, 0.00583715)))); if (dz > uSicht) discard; }')
      .replace('#include <roughnessmap_fragment>', '#include <roughnessmap_fragment>\nroughnessFactor = mix(roughnessFactor, 0.5, vGlanz);')
      .replace('#include <metalnessmap_fragment>', '#include <metalnessmap_fragment>\nmetalnessFactor = mix(metalnessFactor, 0.15, vGlanz);')
      .replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\ntotalEmissiveRadiance += diffuseColor.rgb * vGlow * 2.5 + uBlitz * (0.35 + diffuseColor.rgb);');
  };
  m.customProgramCacheKey = () => 'grenzwacht-gegner-1';
  return m;
}

/* ================= Gemeinsame Bauteile ================= */

const LR = [[1, 'L'], [-1, 'R']];

// Kleiner Schädel (Trophäe) an Knochen kn
function schaedel(B, kn, p, gr = 1, ry = 0) {
  const [x, y, z] = p;
  B.teil(kn, G.kugel(0.03 * gr, 1), F.knochen, { p: [x, y + 0.008 * gr, z], s: [1, 0.95, 1.1], v: 0.18 });
  B.teil(kn, G.box(0.04 * gr, 0.02 * gr, 0.03 * gr), F.knochen, { p: [x + Math.sin(ry) * 0.018 * gr, y - 0.02 * gr, z + Math.cos(ry) * 0.018 * gr], r: [0, ry, 0] });
  for (const s of [-1, 1]) B.teil(kn, G.box(0.012 * gr, 0.012 * gr, 0.01 * gr), F.schwarz, { p: [x + Math.cos(ry) * s * 0.011 * gr + Math.sin(ry) * 0.027 * gr, y + 0.008 * gr, z + Math.cos(ry) * 0.027 * gr - Math.sin(ry) * s * 0.011 * gr], r: [0, ry, 0] });
}

// Geschwungene Klinge: Segmente entlang Richtung dir, die sich zur Seite 'beug' krümmen
function klinge(B, kn, start, dir, laenge, breite, dicke, beug, kruemm, farbe, segs = 4, spitz = true) {
  let p = new THREE.Vector3(...start), d = new THREE.Vector3(...dir).normalize();
  const b = new THREE.Vector3(...beug).normalize();
  const sl = laenge / segs;
  for (let i = 0; i < segs; i++) {
    const q = p.clone().addScaledVector(d, sl);
    const br = breite * (spitz && i === segs - 1 ? 0.55 : (1 + i * 0.12));
    B.strebe(kn, p.toArray(), q.toArray(), l => G.box(dicke, l * 1.04, br), farbe, { quer: b.toArray(), glanz: 1, v: 0.06 });
    p = q; d.addScaledVector(b, kruemm).normalize();
  }
  if (spitz) {
    const q = p.clone().addScaledVector(d, sl * 0.7);
    B.strebe(kn, p.toArray(), q.toArray(), l => { const g = G.kegel(breite * 0.45, l, 4); g.scale(dicke / breite * 1.6, 1, 1); return g; }, farbe, { quer: b.toArray(), glanz: 1, v: 0.06 });
  }
}

function kette(B, kn, a, b, glieder, r, farbe) {
  const A = new THREE.Vector3(...a), Bv = new THREE.Vector3(...b);
  for (let i = 0; i < glieder; i++) {
    const t = (i + 0.5) / glieder, p = A.clone().lerp(Bv, t);
    p.y -= Math.sin(t * Math.PI) * 0.04 * A.distanceTo(Bv);
    const d = Bv.clone().sub(A).normalize();
    const g = G.ring(r, r * 0.3, 6); g.scale(1, 1.5, 1);
    const q = new THREE.Quaternion().setFromUnitVectors(Y, d);
    if (i % 2) q.multiply(new THREE.Quaternion().setFromAxisAngle(Y, Math.PI / 2));
    const e = new THREE.Euler().setFromQuaternion(q);
    B.teil(kn, g, farbe, { p: p.toArray(), r: [e.x, e.y, e.z], glanz: 0.8 });
  }
}

/* ================= Ork-Körper ================= */
// Nennmaße für einen Krieger (wird später je Typ skaliert). c: { haut, breit, arm, kopf, seed }
function orkSkelett(B, c) {
  const br = c.breit;
  B.knochen('wurzel', null, 0, 0, 0);
  B.knochen('becken', 'wurzel', 0, 0.39, 0);
  for (const [s, n] of LR) {
    B.knochen('ober' + n, 'becken', s * 0.075 * br, -0.015, 0);
    B.knochen('knie' + n, 'ober' + n, 0, -0.175, 0);
    B.knochen('fuss' + n, 'knie' + n, 0, -0.17, 0);
  }
  B.knochen('bauch', 'becken', 0, 0.07, 0);
  B.knochen('brust', 'bauch', 0, 0.1, 0);
  B.knochen('kopf', 'brust', 0, 0.175, 0.025);
  B.knochen('kiefer', 'kopf', 0, -0.008, 0.02);
  for (const [s, n] of LR) {
    B.knochen('schulter' + n, 'brust', s * 0.155 * br, 0.125, -0.005);
    B.knochen('ell' + n, 'schulter' + n, 0, -0.165 * c.arm, 0);
    B.knochen('hand' + n, 'ell' + n, 0, -0.155 * c.arm, 0);
  }
  B.knochen('ruecken', 'brust', 0, 0.12, -0.1);     // Fahne/Umhang
  B.knochen('ruecken2', 'ruecken', 0, -0.2, 0);
}

function orkKoerper(B, c) {
  const H = c.haut, HD = new THREE.Color(H).multiplyScalar(0.78).getHex(), br = c.breit, mg = c.mager || 0;
  const al = c.arm;
  // Füße mit Krallen und Wickeln
  for (const [s, n] of LR) {
    B.teil('fuss' + n, G.box(0.08 * br, 0.045, 0.14), H, { p: [0, -0.012, 0.03], rau: 0.006 });
    for (const t of [-1, 0, 1]) B.teil('fuss' + n, G.kegel(0.011, 0.035, 4), F.schwarz, { p: [t * 0.025, -0.02, 0.105], r: [Math.PI / 2 + 0.3, 0, 0] });
    B.teil('fuss' + n, G.zyl(0.04, 0.045, 0.05, 6), c.wickel || F.stoffD, { p: [0, 0.015, 0.0], rau: 0.004 });
    // Unterschenkel, Wade, Knie
    B.teil('knie' + n, G.zyl(0.046 - mg * 0.01, 0.035, 0.17, 7), H, { p: [0, -0.085, 0], r: [0, 0.4, 0] });
    B.teil('knie' + n, G.kugel(0.036 - mg * 0.006, 0), H, { p: [0, -0.06, -0.014], s: [1, 1.7, 1] });
    B.teil('knie' + n, G.kugel(0.04, 0), HD, { p: [0, 0, 0.006] });
    // Oberschenkel
    B.teil('ober' + n, G.zyl(0.064 - mg * 0.012, 0.048 - mg * 0.006, 0.18, 7), c.hose || H, { p: [0, -0.085, 0], r: [0, 0.4, 0] });
    B.teil('ober' + n, G.kugel(0.05 - mg * 0.01, 0), c.hose || H, { p: [s * 0.006, -0.07, 0.016], s: [1, 1.7, 1], r: [0, 0.3, 0] });
  }
  // Becken
  B.teil('becken', G.zyl(0.105 * br, 0.095 * br, 0.1, 7), c.hose || F.lederD, { p: [0, -0.005, 0], s: [1, 1, 0.68], rau: 0.006 });
  B.teil('becken', G.kugel(0.06 * br, 0), c.hose || F.lederD, { p: [0, -0.03, -0.035], s: [1.5, 0.8, 0.9] });
  B.teil('becken', G.zyl(0.113 * br, 0.11 * br, 0.04, 8), F.leder, { p: [0, 0.045, 0], s: [1, 1, 0.68] });
  B.teil('becken', G.box(0.04, 0.035, 0.012), F.eisenD, { p: [0, 0.045, 0.078], glanz: 1 });
  // Lendenschurz vorn/hinten
  B.teil('becken', G.box(0.085, 0.15, 0.012), c.schurz || F.leder, { p: [0, -0.07, 0.072], r: [-0.08, 0, 0], rau: 0.008 });
  B.teil('becken', G.box(0.11, 0.13, 0.012), c.schurz || F.leder, { p: [0, -0.06, -0.072], r: [0.1, 0, 0], rau: 0.008 });
  // Bauch
  B.teil('bauch', G.kugel(0.1 * br, 1), H, { p: [0, 0.025, 0.008], s: [1.02 - mg * 0.15, 0.85, 0.78 - mg * 0.1] });
  // Brustkorb (oben breit) + Brustmuskeln + Nacken-Buckel
  B.teil('brust', G.zyl(0.15 * br, 0.105 * br, 0.17, 7), H, { p: [0, 0.07, -0.005], s: [1, 1, 0.66 - mg * 0.08] });
  for (const s of [-1, 1]) B.teil('brust', G.kugel(0.058 * br, 0), H, { p: [s * 0.058 * br, 0.085, 0.055 - mg * 0.01], s: [1.1, 0.8, 0.6] });
  B.teil('brust', G.kugel(0.085 * br, 1), H, { p: [0, 0.14, -0.035], s: [1.75, 0.75, 1.05] });
  if (mg) for (let i = 0; i < 3; i++) for (const s of [-1, 1]) B.teil('brust', G.box(0.05, 0.007, 0.01), HD, { p: [s * 0.05, 0.03 + i * 0.03, 0.068], r: [0, 0, s * 0.25] });
  // Hals
  B.teil('brust', G.zyl(0.045, 0.06, 0.07, 6), H, { p: [0, 0.16, 0.012], r: [0.25, 0, 0] });
  // Kopf
  const kg = c.kopf;
  B.teil('kopf', G.kugel(0.068 * kg, 1), H, { p: [0, 0.035 * kg, -0.008], s: [1, 0.88, 1.08], rau: 0.004 });
  B.teil('kopf', G.box(0.13 * kg, 0.03 * kg, 0.045 * kg), HD, { p: [0, 0.048 * kg, 0.05 * kg], r: [-0.25, 0, 0] });          // Brauenwulst
  for (const s of [-1, 1]) B.teil('kopf', G.box(0.04 * kg, 0.012 * kg, 0.03 * kg), HD, { p: [s * 0.03 * kg, 0.06 * kg, 0.055 * kg], r: [-0.3, 0, s * 0.35] });
  B.teil('kopf', G.kegel(0.026 * kg, 0.045 * kg, 4), H, { p: [0, 0.018 * kg, 0.078 * kg], r: [Math.PI / 2 + 0.5, Math.PI / 4, 0], s: [1.3, 1, 0.8] }); // Nase
  for (const s of [-1, 1]) {
    B.teil('kopf', G.kugel(0.028 * kg, 0), H, { p: [s * 0.042 * kg, 0.012 * kg, 0.055 * kg], s: [1, 0.8, 0.8] });         // Wangen
    B.teil('kopf', G.box(0.024 * kg, 0.011 * kg, 0.012 * kg), F.auge, { p: [s * 0.029 * kg, 0.031 * kg, 0.07 * kg], r: [0, s * 0.3, s * -0.25], glow: c.glow || 0.9, v: 0 });
    B.teil('kopf', G.box(0.03 * kg, 0.006 * kg, 0.006 * kg), F.schwarz, { p: [s * 0.029 * kg, 0.025 * kg, 0.073 * kg], r: [0, s * 0.3, 0] });
    // spitze, nach hinten abstehende Ohren
    B.teil('kopf', G.kegel(0.022 * kg, 0.085 * kg, 4), H, { p: [s * 0.085 * kg, 0.035 * kg, -0.015 * kg], r: [0.35, 0, -s * 1.25], s: [1, 1, 0.45] });
  }
  // Kiefer mit Hauern
  B.teil('kiefer', G.box(0.11 * kg, 0.045 * kg, 0.085 * kg), H, { p: [0, -0.02 * kg, 0.032 * kg], rau: 0.003 });
  B.teil('kiefer', G.box(0.085 * kg, 0.014 * kg, 0.012 * kg), F.zahn, { p: [0, 0.004 * kg, 0.071 * kg] });
  for (const s of [-1, 1]) B.teil('kiefer', G.kegel(0.011 * kg, (c.hauer || 0.045) * kg, 4), F.zahn, { p: [s * 0.037 * kg, 0.02 * kg, 0.066 * kg], r: [-0.15, 0, -s * 0.25] });
  // Arme
  for (const [s, n] of LR) {
    B.teil('schulter' + n, G.kugel(0.052 * br - mg * 0.01, 0), H, { p: [0, -0.012, 0], s: [1, 1.1, 1] });
    B.teil('schulter' + n, G.zyl(0.046 * br - mg * 0.01, 0.036, 0.165 * al, 7), H, { p: [0, -0.085 * al, 0], r: [0, 0.4, 0] });
    B.teil('schulter' + n, G.kugel(0.04 * br - mg * 0.01, 0), H, { p: [0, -0.08 * al, 0.014], s: [1, 1.6, 1] });
    B.teil('ell' + n, G.kugel(0.036, 0), HD, { p: [0, 0, -0.005] });
    B.teil('ell' + n, G.zyl(0.043 - mg * 0.006, 0.031, 0.15 * al, 7), H, { p: [0, -0.072 * al, 0], r: [0, 0.4, 0] });
    B.teil('hand' + n, G.box(0.05, 0.06, 0.058), H, { p: [0, -0.028, 0.004], rau: 0.004 });
    B.teil('hand' + n, G.box(0.045, 0.02, 0.05), HD, { p: [0, -0.055, 0.008] });
    for (const t of [-1, 0, 1]) B.teil('hand' + n, G.kegel(0.007, 0.022, 4), F.schwarz, { p: [t * 0.015, -0.06, 0.035], r: [Math.PI / 2, 0, 0] });
  }
}

// Haare: Kamm/Zopf
function orkHaar(B, kg, farbe = 0x1d1a16, art = 'kamm') {
  if (art === 'kamm') for (let i = 0; i < 6; i++) B.teil('kopf', G.kegel(0.016 * kg, 0.06 * kg, 4), farbe, { p: [0, (0.085 - i * 0.004) * kg, (0.03 - i * 0.022) * kg], r: [-0.6 - i * 0.15, 0, 0] });
  else if (art === 'zopf') { for (let i = 0; i < 5; i++) B.teil('kopf', G.kugel(0.015 * kg, 0), farbe, { p: [0, (0.05 - i * 0.025) * kg, -0.075 * kg - i * 0.006], s: [1, 1.3, 1] }); B.teil('kopf', G.ring(0.016, 0.005), F.bronze, { p: [0, 0.04 * kg, -0.075 * kg], r: [Math.PI / 2, 0, 0], glanz: 1 }); }
}

/* ---------- Ork-Typen ---------- */

function baueOrkSpaeher() {
  const B = new Bau(11), c = { haut: 0x75835a, breit: 0.86, arm: 1.05, kopf: 1.02, mager: 1, hose: F.stoffD, schurz: F.lumpen, wickel: F.lumpen, hauer: 0.032, glow: 1.1 };
  orkSkelett(B, c); orkKoerper(B, c);
  // Zerlumpte Kapuze und Schulterumhang
  B.teil('kopf', G.kugel(0.078, 1), F.lumpen, { p: [0, 0.05, -0.03], s: [1.08, 0.95, 1.05], rau: 0.006 });
  B.teil('kopf', G.kegel(0.05, 0.12, 5), F.lumpen, { p: [0, 0.07, -0.1], r: [-2.1, 0, 0], rau: 0.005 });
  B.teil('brust', G.zyl(0.1, 0.17, 0.12, 7), F.lumpen, { p: [0, 0.135, -0.02], s: [1, 1, 0.75], rau: 0.008 });
  for (let i = 0; i < 7; i++) {
    const a = (i / 6 - 0.5) * 2.6, l = 0.07 + (i % 3) * 0.03;
    B.teil('brust', G.box(0.035, l, 0.008), i % 2 ? F.lumpen : F.stoff, { p: [Math.sin(a) * 0.15, 0.08 - l / 2, -Math.cos(a) * 0.1 - 0.0], r: [0.15, a, 0] });
  }
  // Fetzen am Gürtel
  for (let i = 0; i < 6; i++) {
    const a = (i / 5) * Math.PI * 2, l = 0.08 + (i % 3) * 0.04;
    B.teil('becken', G.box(0.03, l, 0.008), i % 2 ? F.stoff : F.lumpen, { p: [Math.sin(a) * 0.1, 0.02 - l / 2, Math.cos(a) * 0.07], r: [0, a, Math.sin(a) * 0.15] });
  }
  // Schräger Riemen mit Beutel, Unterarm-Wickel
  B.strebe('brust', [0.11, 0.15, 0.055], [-0.1, 0.0, 0.062], l => G.box(0.025, l, 0.01), F.leder);
  B.teil('becken', G.kugel(0.03, 0), F.lederH, { p: [0.1, 0.0, 0.05], s: [1, 1.2, 0.7] });
  for (const [, n] of LR) B.teil('ell' + n, G.zyl(0.039, 0.035, 0.08, 6), F.lumpen, { p: [0, -0.1, 0], rau: 0.004 });
  // Kurzschwert rechts, Dolch links (Klinge nach vorn)
  B.teil('handR', G.zyl(0.011, 0.011, 0.07, 5), F.leder, { p: [0, -0.03, 0.0], r: [Math.PI / 2, 0, 0] });
  B.teil('handR', G.box(0.06, 0.012, 0.016), F.eisenD, { p: [0, -0.03, 0.04], glanz: 1 });
  klinge(B, 'handR', [0, -0.03, 0.045], [0, 0.15, 1], 0.2, 0.03, 0.007, [0, 1, 0], 0.06, F.eisen, 3);
  B.teil('handL', G.zyl(0.01, 0.01, 0.05, 5), F.leder, { p: [0, -0.03, 0.0], r: [Math.PI / 2, 0, 0] });
  klinge(B, 'handL', [0, -0.03, 0.03], [0, -0.1, 1], 0.1, 0.022, 0.006, [0, -1, 0], 0.15, F.rost, 2);
  return { B, skala: 0.92 };
}

function baueOrkKrieger() {
  const B = new Bau(21), c = { haut: 0x637245, breit: 1, arm: 1, kopf: 1, hose: F.lederD, schurz: F.leder };
  orkSkelett(B, c); orkKoerper(B, c); orkHaar(B, 1, 0x1d1a16, 'kamm');
  // Lederharnisch mit genieteten Metallplatten
  B.teil('brust', G.zyl(0.156, 0.115, 0.15, 7), F.leder, { p: [0, 0.07, -0.005], s: [1, 1, 0.7], rau: 0.004 });
  B.teil('bauch', G.zyl(0.115, 0.112, 0.08, 7), F.lederH, { p: [0, 0.01, 0.0], s: [1, 1, 0.75] });
  const platten = [[-0.055, 0.085, 0.07, 0.07, 0.065, 0.25], [0.06, 0.09, 0.07, 0.065, 0.06, -0.2], [0.0, 0.025, 0.08, 0.1, 0.045, 0]];
  for (const [x, y, z, w, h, rz] of platten) {
    B.teil('brust', G.box(w, h, 0.012), F.eisen, { p: [x, y, z], r: [-0.12, 0, rz], glanz: 1, rau: 0.003 });
    for (const t of [-1, 1]) B.teil('brust', G.kugel(0.006, 0), F.eisenD, { p: [x + t * w * 0.38, y + h * 0.35, z + 0.007], glanz: 1 });
  }
  // Riemen kreuzweise
  B.strebe('brust', [0.12, 0.15, 0.04], [-0.11, -0.0, 0.07], l => G.box(0.022, l, 0.012), F.lederD);
  B.strebe('brust', [0.12, 0.15, -0.06], [-0.11, -0.0, -0.08], l => G.box(0.022, l, 0.012), F.lederD);
  // Rechte Schulterplatte (geschichtet), linke Lederkappe
  for (let i = 0; i < 3; i++) B.teil('schulterR', G.zyl(0.05 + i * 0.008, 0.075 + i * 0.006, 0.035, 6, 1), i ? F.eisenD : F.eisen, { p: [-0.012, 0.01 - i * 0.026, 0], r: [0, 0, 0.35], glanz: 1, rau: 0.003 });
  B.teil('schulterL', G.zyl(0.045, 0.068, 0.045, 6), F.lederH, { p: [0.01, 0.0, 0], r: [0, 0, -0.3] });
  // Armschienen, Schienbeinschoner
  for (const [, n] of LR) {
    B.teil('ell' + n, G.zyl(0.045, 0.04, 0.085, 6), F.leder, { p: [0, -0.095, 0] });
    B.teil('ell' + n, G.box(0.02, 0.07, 0.04), F.eisenD, { p: [0, -0.095, 0.035], glanz: 1 });
    B.teil('knie' + n, G.box(0.065, 0.12, 0.03), F.lederH, { p: [0, -0.08, 0.035], r: [0.08, 0, 0] });
    B.teil('knie' + n, G.box(0.05, 0.035, 0.035), F.eisen, { p: [0, -0.012, 0.045], glanz: 1 });
  }
  // Krummsäbel rechts
  B.teil('handR', G.zyl(0.012, 0.012, 0.08, 5), F.lederD, { p: [0, -0.03, 0.0], r: [Math.PI / 2, 0, 0] });
  B.teil('handR', G.kugel(0.016, 0), F.eisenD, { p: [0, -0.03, -0.045], glanz: 1 });
  B.teil('handR', G.box(0.075, 0.016, 0.018), F.eisenD, { p: [0, -0.03, 0.045], glanz: 1 });
  klinge(B, 'handR', [0, -0.03, 0.05], [0, 0.25, 1], 0.33, 0.04, 0.008, [0, 1, 0], 0.12, F.eisen, 5);
  // Messer am Gürtel, Trophäenzahn-Kette
  B.teil('becken', G.box(0.02, 0.09, 0.012), F.leder, { p: [-0.1, -0.02, 0.04], r: [0, 0, 0.2] });
  for (let i = 0; i < 5; i++) { const a = -0.6 + i * 0.3; B.teil('brust', G.kegel(0.007, 0.022, 4), F.zahn, { p: [Math.sin(a) * 0.06, 0.135 - Math.cos(a) * 0.03, 0.085], r: [Math.PI, 0, 0] }); }
  return { B, skala: 1.07 };
}

function baueOrkSchild() {
  const B = new Bau(31), c = { haut: 0x5c6344, breit: 1.1, arm: 1, kopf: 1, hose: F.lederD, schurz: F.eisenD };
  orkSkelett(B, c); orkKoerper(B, c);
  B.knochen('schild', 'ellL', 0, -0.08, 0);
  const E = F.eisen, ED = F.eisenD, R = F.rost;
  // Brustpanzer aus geschmiedeten Stücken
  B.teil('brust', G.zyl(0.17, 0.125, 0.18, 7), ED, { p: [0, 0.07, 0.0], s: [1, 1, 0.74], glanz: 1, rau: 0.004 });
  B.teil('brust', G.box(0.18, 0.11, 0.02), E, { p: [0, 0.09, 0.088], r: [-0.12, 0, 0], glanz: 1, rau: 0.004 });
  B.teil('brust', G.box(0.03, 0.12, 0.024), R, { p: [0, 0.08, 0.1], r: [-0.12, 0, 0], glanz: 0.6 });
  for (let i = 0; i < 5; i++) for (const s of [-1, 1]) B.teil('brust', G.kugel(0.006, 0), F.bronze, { p: [s * 0.075, 0.04 + i * 0.024, 0.093 - i * 0.003], glanz: 1 });
  for (let i = 0; i < 3; i++) B.teil('bauch', G.zyl(0.128 - i * 0.004, 0.124 - i * 0.004, 0.032, 8), i % 2 ? E : ED, { p: [0, 0.05 - i * 0.03, 0], s: [1, 1, 0.78], glanz: 1 });
  // Rückenplatte mit Stacheln
  B.teil('brust', G.box(0.2, 0.15, 0.02), ED, { p: [0, 0.09, -0.08], r: [0.1, 0, 0], glanz: 1, rau: 0.004 });
  for (let i = 0; i < 3; i++) B.teil('brust', G.kegel(0.014, 0.06, 4), E, { p: [0, 0.05 + i * 0.045, -0.1], r: [-Math.PI / 2 - 0.3, 0, 0], glanz: 1 });
  // Schulterpanzer, geschichtet, mit Dornen
  for (const [s, n] of LR) {
    for (let i = 0; i < 3; i++) B.teil('schulter' + n, G.zyl(0.06 + i * 0.008, 0.085 + i * 0.005, 0.04, 7), i === 1 ? R : ED, { p: [s * 0.012, 0.015 - i * 0.03, 0], r: [0, 0, -s * 0.4], glanz: 1, rau: 0.003 });
    B.teil('schulter' + n, G.kegel(0.016, 0.07, 4), E, { p: [s * 0.03, 0.07, 0], r: [0, 0, -s * 0.5], glanz: 1 });
    // Armschienen/Handschuhe
    B.teil('ell' + n, G.zyl(0.048, 0.043, 0.11, 7), ED, { p: [0, -0.08, 0], glanz: 1 });
    B.teil('hand' + n, G.box(0.06, 0.05, 0.066), E, { p: [0, -0.02, 0.004], glanz: 1 });
    // Beinpanzer
    B.teil('ober' + n, G.box(0.1, 0.11, 0.1), ED, { p: [s * 0.01, -0.05, 0.0], r: [0, 0, s * 0.08], glanz: 1, rau: 0.003 });
    B.teil('knie' + n, G.zyl(0.05, 0.043, 0.13, 7), ED, { p: [0, -0.075, 0.004], glanz: 1 });
    B.teil('knie' + n, G.kegel(0.03, 0.05, 4), E, { p: [0, 0.0, 0.045], r: [Math.PI / 2, 0, 0], glanz: 1 });
    B.teil('fuss' + n, G.box(0.09, 0.05, 0.15), ED, { p: [0, -0.008, 0.03], glanz: 1 });
  }
  // Tassetten am Becken
  for (const s of [-1, 1]) B.teil('becken', G.box(0.085, 0.1, 0.014), E, { p: [s * 0.07, -0.05, 0.075], r: [-0.1, 0, s * 0.08], glanz: 1 });
  // Helm mit Hörnern und Gesichtsplatte
  B.teil('kopf', G.kugel(0.078, 1), ED, { p: [0, 0.045, -0.008], s: [1.04, 0.9, 1.1], glanz: 1 });
  B.teil('kopf', G.zyl(0.082, 0.086, 0.025, 8), R, { p: [0, 0.035, -0.006], s: [1, 1, 1.12], glanz: 0.7 });
  B.teil('kopf', G.box(0.012, 0.075, 0.04), E, { p: [0, 0.065, 0.06], r: [-0.3, 0, 0], glanz: 1 });       // Nasenschutz
  for (const s of [-1, 1]) {
    B.teil('kopf', G.box(0.05, 0.05, 0.015), ED, { p: [s * 0.05, 0.0, 0.065], r: [0, s * 0.5, 0], glanz: 1 });   // Wangenschutz
    let p = new THREE.Vector3(s * 0.07, 0.07, -0.01), d = new THREE.Vector3(s * 1, 0.3, 0.2).normalize();
    for (let i = 0; i < 4; i++) {
      const l = 0.04, q = p.clone().addScaledVector(d, l), r = 0.017 * (1 - i * 0.22);
      B.strebe('kopf', p.toArray(), q.toArray(), L => i === 3 ? G.kegel(r, L * 1.6, 5) : G.zyl(r * 0.8, r, L * 1.1, 5), i % 2 ? F.knochen : 0xc8b993, {});
      p = q; d.add(new THREE.Vector3(-s * 0.15, 0.45, 0.1)).normalize();
    }
  }
  for (let i = 0; i < 3; i++) B.teil('kopf', G.kegel(0.01, 0.04, 4), E, { p: [0, 0.12 - i * 0.008, 0.02 - i * 0.04], r: [-0.4 - i * 0.3, 0, 0], glanz: 1 });
  // Großer Schild (Schildknochen wird aufrecht gehalten)
  const S = 'schild';
  B.teil(S, G.box(0.3, 0.42, 0.025), F.holz, { p: [0.03, -0.02, 0.08], rau: 0.006 });
  for (let i = -1; i <= 1; i++) B.teil(S, G.box(0.3, 0.008, 0.03), F.holzH, { p: [0.03, -0.02 + i * 0.12, 0.08], v: 0.2 });
  B.teil(S, G.box(0.32, 0.03, 0.035), ED, { p: [0.03, 0.19, 0.08], glanz: 1 });
  B.teil(S, G.box(0.32, 0.03, 0.035), ED, { p: [0.03, -0.23, 0.08], glanz: 1 });
  for (const s of [-1, 1]) B.teil(S, G.box(0.03, 0.44, 0.035), ED, { p: [0.03 + s * 0.15, -0.02, 0.08], glanz: 1 });
  B.teil(S, G.box(0.04, 0.34, 0.03), R, { p: [0.03, -0.02, 0.097], r: [0, 0, 0.55], glanz: 0.6 });
  B.teil(S, G.box(0.04, 0.34, 0.03), R, { p: [0.03, -0.02, 0.097], r: [0, 0, -0.55], glanz: 0.6 });
  B.teil(S, G.zyl(0.045, 0.055, 0.03, 7), E, { p: [0.03, -0.02, 0.105], r: [Math.PI / 2, 0, 0], glanz: 1 });
  B.teil(S, G.kegel(0.025, 0.08, 5), E, { p: [0.03, -0.02, 0.15], r: [Math.PI / 2, 0, 0], glanz: 1 });
  for (const [x, y] of [[-0.11, 0.17], [0.17, 0.17], [-0.11, -0.21], [0.17, -0.21]]) B.teil(S, G.kegel(0.012, 0.04, 4), E, { p: [x, y, 0.11], r: [Math.PI / 2, 0, 0], glanz: 1 });
  // Breites Hackmesser rechts
  B.teil('handR', G.zyl(0.012, 0.012, 0.08, 5), F.lederD, { p: [0, -0.03, 0.0], r: [Math.PI / 2, 0, 0] });
  B.teil('handR', G.box(0.07, 0.018, 0.02), ED, { p: [0, -0.03, 0.045], glanz: 1 });
  klinge(B, 'handR', [0, -0.03, 0.05], [0, 0.15, 1], 0.24, 0.06, 0.01, [0, 1, 0], 0.06, F.eisen, 3, false);
  B.teil('handR', G.box(0.01, 0.07, 0.04), F.eisen, { p: [0, 0.03, 0.29], r: [-0.4, 0, 0], glanz: 1 });
  return { B, skala: 1.1 };
}

function baueOrkHauptmann() {
  const B = new Bau(41), c = { haut: 0x6a5c3e, breit: 1.12, arm: 1.05, kopf: 1.05, hose: F.lederD, schurz: F.blut, hauer: 0.06, glow: 1.2 };
  orkSkelett(B, c); orkKoerper(B, c); orkHaar(B, 1.05, 0x1a1612, 'zopf');
  B.knochen('fahne', 'ruecken', 0, 0.42, -0.02);
  const kg = 1.05;
  // Kriegsbemalung: weiße Streifen übers Gesicht, rote Handabdrücke auf der Brust
  for (const s of [-1, 1]) {
    B.teil('kopf', G.box(0.012, 0.06, 0.008), F.weissbem, { p: [s * 0.03, 0.03 * kg, 0.074 * kg], r: [-0.2, 0, s * 0.1], v: 0.05 });
    B.teil('kopf', G.box(0.008, 0.04, 0.008), F.weissbem, { p: [s * 0.05, 0.015 * kg, 0.064 * kg], r: [-0.1, s * 0.5, 0], v: 0.05 });
  }
  B.teil('kopf', G.box(0.075, 0.01, 0.01), F.rotbem, { p: [0, 0.064 * kg, 0.068 * kg], r: [-0.3, 0, 0] });
  // Schwerer Brustharnisch (Eisen mit Bronzekante) unter dem Fell
  B.teil('brust', G.zyl(0.165, 0.12, 0.16, 7), F.eisenD, { p: [0, 0.07, 0.0], s: [1, 1, 0.72], glanz: 1, rau: 0.004 });
  B.teil('brust', G.box(0.16, 0.012, 0.02), F.bronze, { p: [0, 0.145, 0.085], glanz: 1 });
  for (let i = 0; i < 3; i++) B.teil('brust', G.box(0.13 - i * 0.015, 0.03, 0.016), i % 2 ? F.eisen : F.eisenD, { p: [0, 0.1 - i * 0.033, 0.088 - i * 0.004], r: [-0.12, 0, 0], glanz: 1 });
  for (let i = 0; i < 3; i++) B.teil('bauch', G.zyl(0.124, 0.12, 0.032, 8), i % 2 ? F.leder : F.lederD, { p: [0, 0.045 - i * 0.03, 0], s: [1, 1, 0.78] });
  // Fellkragen + Fellumhang am Rücken
  for (let i = 0; i < 11; i++) {
    const a = (i / 10 - 0.5) * 3.6;
    B.teil('brust', G.kugel(0.05, 0), i % 2 ? F.fell : F.fellH, { p: [Math.sin(a) * 0.15, 0.16, Math.cos(a) * 0.08 - 0.01], s: [1.2, 0.9, 1.1], rau: 0.01, v: 0.2 });
  }
  B.teil('ruecken', G.box(0.3, 0.2, 0.03), F.fell, { p: [0, -0.07, -0.01], rau: 0.012, v: 0.2 });
  B.teil('ruecken2', G.box(0.32, 0.22, 0.03), F.fell, { p: [0, -0.1, -0.005], rau: 0.014, v: 0.2 });
  for (let i = 0; i < 6; i++) B.teil('ruecken2', G.kegel(0.03, 0.08, 4), i % 2 ? F.fell : F.fellH, { p: [-0.14 + i * 0.056, -0.24, 0], r: [Math.PI, 0, 0], rau: 0.006 });
  // Schulterplatten mit Stacheln
  for (const [s, n] of LR) {
    B.teil('schulter' + n, G.zyl(0.06, 0.09, 0.05, 7), F.eisenD, { p: [s * 0.012, 0.0, 0], r: [0, 0, -s * 0.4], glanz: 1 });
    B.teil('schulter' + n, G.zyl(0.07, 0.095, 0.03, 7), F.bronze, { p: [s * 0.02, -0.03, 0], r: [0, 0, -s * 0.4], glanz: 1 });
    for (let i = 0; i < 2; i++) B.teil('schulter' + n, G.kegel(0.013, 0.06, 4), F.eisen, { p: [s * 0.04, 0.05, -0.025 + i * 0.05], r: [0, 0, -s * 0.6], glanz: 1 });
    B.teil('ell' + n, G.zyl(0.047, 0.042, 0.09, 7), F.lederD, { p: [0, -0.09, 0] });
    for (let i = 0; i < 3; i++) B.teil('ell' + n, G.kegel(0.008, 0.03, 4), F.eisen, { p: [s * 0.04, -0.06 - i * 0.03, -0.005], r: [0, 0, -s * Math.PI / 2], glanz: 1 });
    B.teil('knie' + n, G.box(0.07, 0.13, 0.03), F.eisenD, { p: [0, -0.08, 0.035], glanz: 1 });
  }
  // Trophäen: Schädel am Gürtel, Knochen
  schaedel(B, 'becken', [0.095, -0.01, 0.06], 1, 0.6);
  schaedel(B, 'becken', [-0.1, -0.015, 0.05], 0.9, -0.6);
  B.strebe('becken', [0.11, 0.02, -0.04], [0.12, -0.1, -0.06], l => G.zyl(0.007, 0.009, l, 4), F.knochen);
  // Große Kriegsaxt rechts (Schaft durch die Faust, Kopf oben)
  B.strebe('handR', [0, -0.03, -0.12], [0, -0.03, 0.42], l => G.zyl(0.014, 0.017, l, 6), F.holz, { quer: [0, 1, 0] });
  for (const z of [-0.1, 0.06, 0.34]) B.teil('handR', G.zyl(0.019, 0.019, 0.025, 6), F.lederD, { p: [0, -0.03, z], r: [Math.PI / 2, 0, 0] });
  B.teil('handR', G.kegel(0.018, 0.06, 5), F.eisen, { p: [0, -0.03, 0.45], r: [Math.PI / 2, 0, 0], glanz: 1 });
  // doppelte, gezackte Axtklinge
  for (const s of [-1, 1]) {
    B.teil('handR', G.box(0.012, 0.12, 0.07), F.eisen, { p: [0, -0.03 + s * 0.07, 0.36], glanz: 1 });
    B.teil('handR', G.box(0.012, 0.06, 0.13), F.eisen, { p: [0, -0.03 + s * 0.125, 0.36], glanz: 1 });
    for (const z of [0.31, 0.36, 0.41]) B.teil('handR', G.kegel(0.012, 0.03, 4), F.eisenD, { p: [0, -0.03 + s * 0.165, z], r: [s > 0 ? 0 : Math.PI, 0, 0], glanz: 1 });
  }
  B.teil('handR', G.box(0.03, 0.05, 0.05), F.eisenD, { p: [0, -0.03, 0.36], glanz: 1 });
  // Kriegsbanner auf dem Rücken: Stange, Querholz, gezackte Fahne mit Krallenspuren, Hörner oben
  B.strebe('ruecken', [0, -0.2, -0.015], [0, 0.62, -0.015], l => G.zyl(0.011, 0.013, l, 6), F.holz, { quer: [1, 0, 0] });
  B.teil('ruecken', G.box(0.26, 0.018, 0.018), F.holz, { p: [0, 0.5, -0.015] });
  for (const s of [-1, 1]) B.teil('ruecken', G.kegel(0.012, 0.07, 4), F.knochen, { p: [s * 0.14, 0.52, -0.015], r: [0, 0, -s * 1.1] });
  schaedel(B, 'ruecken', [0, 0.56, -0.005], 1.1, 0);
  B.teil('ruecken', G.kegel(0.012, 0.09, 4), F.eisen, { p: [0, 0.66, -0.015], glanz: 1 });
  const FA = 'fahne';
  B.teil(FA, G.box(0.24, 0.26, 0.008), F.blut, { p: [0, -0.06, 0], rau: 0.006, v: 0.12 });
  for (let i = 0; i < 4; i++) B.teil(FA, G.kegel(0.03, 0.07, 3), F.blut, { p: [-0.09 + i * 0.06, -0.22, 0], r: [Math.PI, 0, 0], s: [1, 1, 0.15] });
  for (let i = 0; i < 3; i++) B.teil(FA, G.box(0.012, 0.15, 0.004), F.schwarz, { p: [-0.045 + i * 0.045, -0.06, -0.006], r: [0, 0, 0.3], v: 0 });
  B.teil(FA, G.box(0.012, 0.15, 0.004), F.schwarz, { p: [0, -0.06, 0.006], r: [0, 0, 0.3], v: 0 });
  return { B, skala: 1.22 };
}

/* ================= Troll-Körper ================= */

function trollSkelett(B, c) {
  B.knochen('wurzel', null, 0, 0, 0);
  B.knochen('becken', 'wurzel', 0, 0.72, 0);
  for (const [s, n] of LR) {
    B.knochen('ober' + n, 'becken', s * 0.21, -0.04, 0);
    B.knochen('knie' + n, 'ober' + n, 0, -0.33, 0);
    B.knochen('fuss' + n, 'knie' + n, 0, -0.3, 0);
  }
  B.knochen('bauch', 'becken', 0, 0.15, 0);
  B.knochen('brust', 'bauch', 0, 0.27, 0);
  B.knochen('kopf', 'brust', 0, 0.42, 0.14);
  B.knochen('kiefer', 'kopf', 0, -0.02, 0.05);
  for (const [s, n] of LR) {
    B.knochen('schulter' + n, 'brust', s * 0.43, 0.3, 0);
    B.knochen('ell' + n, 'schulter' + n, 0, -0.47 * c.arm, 0);
    B.knochen('hand' + n, 'ell' + n, 0, -0.45 * c.arm, 0);
  }
}

function trollKoerper(B, c) {
  const H = c.haut, HD = new THREE.Color(H).multiplyScalar(0.75).getHex(), HL = new THREE.Color(H).multiplyScalar(1.12).getHex();
  const r = B.r, al = c.arm, RAU = 0.018;
  for (const [s, n] of LR) {
    // Breite Füße mit drei Zehen
    B.teil('fuss' + n, G.box(0.22, 0.09, 0.3), H, { p: [0, -0.01, 0.06], rau: RAU });
    for (const t of [-1, 0, 1]) {
      B.teil('fuss' + n, G.kugel(0.05, 0), H, { p: [t * 0.07, -0.02, 0.22], s: [1, 0.8, 1.3], rau: 0.01 });
      B.teil('fuss' + n, G.kegel(0.025, 0.05, 4), F.knochen, { p: [t * 0.07, -0.02, 0.28], r: [Math.PI / 2, 0, 0], s: [1.2, 1, 0.7] });
    }
    B.teil('fuss' + n, G.kugel(0.08, 0), H, { p: [0, 0.02, -0.07], rau: 0.01 });
    B.teil('knie' + n, G.zyl(0.125, 0.1, 0.3, 7), H, { p: [0, -0.15, 0], rau: RAU });
    B.teil('knie' + n, G.kugel(0.11, 0), H, { p: [0, -0.09, -0.04], s: [1, 1.5, 1], rau: 0.012 });
    B.teil('knie' + n, G.kugel(0.115, 0), HD, { p: [0, 0, 0.01], rau: 0.012 });
    B.teil('ober' + n, G.zyl(0.17, 0.13, 0.33, 7), H, { p: [0, -0.15, 0], rau: RAU });
  }
  // Becken, Bauch, mächtiger Oberkörper mit Buckel
  B.teil('becken', G.kugel(0.27, 1), H, { p: [0, 0.0, 0], s: [1.1, 0.62, 0.85], rau: RAU });
  B.teil('bauch', G.kugel(0.31, 1), H, { p: [0, 0.06, 0.06], s: [1, 0.85, 0.95], rau: RAU });
  B.teil('brust', G.kugel(0.38, 1), H, { p: [0, 0.14, 0], s: [1.18, 0.8, 0.82], rau: RAU });
  B.teil('brust', G.kugel(0.3, 1), HL, { p: [0, 0.25, -0.15], s: [1.1, 0.8, 0.9], rau: RAU });
  for (const s of [-1, 1]) {
    B.teil('brust', G.kugel(0.17, 0), H, { p: [s * 0.18, 0.15, 0.22], s: [1.1, 0.75, 0.55], rau: 0.012 });   // Brustmuskeln
    B.teil('brust', G.kugel(0.17, 0), H, { p: [s * 0.25, 0.33, -0.02], s: [1.2, 0.7, 1], rau: 0.012 });      // Nackenwulst
  }
  B.teil('brust', G.zyl(0.11, 0.15, 0.14, 7), H, { p: [0, 0.37, 0.09], r: [0.6, 0, 0], rau: 0.01 });
  // Warzen/Knubbel
  for (let i = 0; i < 14; i++) {
    const a = r() * Math.PI * 2, h = r();
    B.teil(i < 9 ? 'brust' : 'bauch', G.kugel(0.025 + r() * 0.025, 0), HD, { p: [Math.sin(a) * 0.36, (i < 9 ? 0.05 : -0.05) + h * 0.25, Math.cos(a) * 0.28], rau: 0.006 });
  }
  // Kleiner Kopf: flache Stirn, Wulst, breite Nase, Unterbiss
  const kg = c.kopf || 1;
  B.teil('kopf', G.kugel(0.12 * kg, 1), H, { p: [0, 0.05 * kg, -0.03], s: [1.05, 0.85, 1.1], rau: 0.008 });
  B.teil('kopf', G.box(0.23 * kg, 0.05 * kg, 0.07 * kg), HD, { p: [0, 0.07 * kg, 0.07 * kg], r: [-0.3, 0, 0], rau: 0.008 });
  B.teil('kopf', G.kugel(0.045 * kg, 0), HL, { p: [0, 0.02 * kg, 0.12 * kg], s: [1.3, 0.9, 1], rau: 0.006 });
  for (const s of [-1, 1]) {
    B.teil('kopf', G.box(0.04 * kg, 0.016 * kg, 0.015 * kg), c.auge || F.auge, { p: [s * 0.05 * kg, 0.042 * kg, 0.105 * kg], r: [0, s * 0.3, s * -0.2], glow: c.glow || 1.0, v: 0 });
    B.teil('kopf', G.kegel(0.03 * kg, 0.07 * kg, 4), H, { p: [s * 0.12 * kg, 0.05 * kg, -0.02], r: [0.3, 0, -s * 1.4], s: [1, 1, 0.5] });
    B.teil('kopf', G.kugel(0.04 * kg, 0), H, { p: [s * 0.075 * kg, 0.0, 0.08 * kg], s: [1, 0.8, 0.9] });
  }
  B.teil('kiefer', G.box(0.22 * kg, 0.08 * kg, 0.15 * kg), H, { p: [0, -0.04 * kg, 0.045 * kg], rau: 0.008 });
  B.teil('kiefer', G.box(0.2 * kg, 0.04 * kg, 0.1 * kg), HD, { p: [0, -0.075 * kg, 0.03 * kg], rau: 0.008 });
  for (let i = 0; i < 5; i++) {
    const x = (i - 2) * 0.04 * kg, big = i === 0 || i === 4;
    B.teil('kiefer', G.kegel((big ? 0.018 : 0.012) * kg, (big ? 0.07 : 0.035) * kg, 4), F.zahn, { p: [x, (big ? 0.02 : 0.005) * kg, 0.115 * kg], r: [-0.1, 0, -x * 2] });
  }
  // Lange, schwere Arme mit großen Händen
  for (const [s, n] of LR) {
    B.teil('schulter' + n, G.kugel(0.17, 1), H, { p: [0, -0.02, 0], rau: 0.014 });
    B.teil('schulter' + n, G.zyl(0.14, 0.11, 0.47 * al, 7), H, { p: [0, -0.23 * al, 0], rau: RAU });
    B.teil('ell' + n, G.kugel(0.11, 0), HD, { p: [0, 0, -0.02], rau: 0.01 });
    B.teil('ell' + n, G.zyl(0.12, 0.15, 0.44 * al, 7), H, { p: [0, -0.22 * al, 0], rau: RAU });
    B.teil('ell' + n, G.kugel(0.13, 0), H, { p: [0, -0.15 * al, -0.03], s: [1, 1.6, 1], rau: 0.012 });
    B.teil('hand' + n, G.kugel(0.13, 0), H, { p: [0, -0.06, 0.01], s: [1, 1.15, 1.1], rau: 0.012 });
    for (const t of [-1, 0, 1]) B.teil('hand' + n, G.zyl(0.035, 0.03, 0.12, 5), H, { p: [t * 0.06, -0.15, 0.06], r: [0.5, 0, 0], rau: 0.006 });
    B.teil('hand' + n, G.zyl(0.035, 0.03, 0.1, 5), H, { p: [s * 0.09, -0.1, 0.08], r: [0.7, 0, s * 0.4] });
  }
  // Lendenschurz aus Fell mit Seil
  B.teil('becken', G.zyl(0.3, 0.29, 0.06, 9), F.seil, { p: [0, 0.1, 0.02], s: [1, 1, 0.8], rau: 0.006 });
  B.teil('becken', G.box(0.32, 0.34, 0.03), c.schurz || F.fell, { p: [0, -0.1, 0.24], r: [-0.12, 0, 0], rau: 0.016, v: 0.2 });
  B.teil('becken', G.box(0.4, 0.3, 0.03), c.schurz || F.fell, { p: [0, -0.08, -0.23], r: [0.15, 0, 0], rau: 0.016, v: 0.2 });
}

// Baumstammkeule in Hand kn: läuft vom Griff nach "hinten unten" (wird geschleift)
function keule(B, kn, laenge, dick, stacheln = 0) {
  const A = [0, -0.05, 0.0], Bv = [0, -0.05 - laenge, 0.0];
  B.strebe(kn, [0, 0.12, 0], Bv, l => { const g = G.zyl(dick, 0.07, l, 7); return g; }, F.rinde, { rau: 0.02, quer: [1, 0, 0] });
  B.teil(kn, G.kugel(dick * 1.05, 0), F.rinde, { p: [0, -0.05 - laenge, 0], rau: 0.03 });
  const r = B.r;
  for (let i = 0; i < 4; i++) {
    const y = -0.3 - i * (laenge - 0.3) / 4, a = r() * 6.28;
    B.strebe(kn, [Math.sin(a) * 0.08, y, Math.cos(a) * 0.08], [Math.sin(a) * 0.2, y - 0.08, Math.cos(a) * 0.2], l => G.zyl(0.02, 0.04, l, 5), F.holz);
  }
  for (let i = 0; i < stacheln; i++) {
    const y = -laenge * 0.45 - (i / stacheln) * laenge * 0.55, a = i * 2.4, rr = dick * (0.6 + (i / stacheln) * 0.4);
    B.strebe(kn, [Math.sin(a) * rr * 0.8, y, Math.cos(a) * rr * 0.8], [Math.sin(a) * (rr + 0.1), y, Math.cos(a) * (rr + 0.1)], l => G.kegel(0.025, l, 4), F.eisen, { glanz: 1 });
  }
  B.teil(kn, G.zyl(0.085, 0.085, 0.12, 7), F.seil, { p: [0, -0.06, 0], rau: 0.006 });
  return [A, Bv];
}

function felsAuswuchs(B, kn, p, gr, moos) {
  B.teil(kn, G.dodeka(gr), F.fels, { p, r: [B.r() * 3, B.r() * 3, 0], s: [1, 0.8 + B.r() * 0.6, 1], rau: gr * 0.25, v: 0.25 });
  if (moos) B.teil(kn, G.kugel(gr * 0.75, 0), B.r() > 0.5 ? F.moos : F.moosD, { p: [p[0], p[1] + gr * 0.6, p[2]], s: [1.2, 0.4, 1.2], rau: gr * 0.2, v: 0.2 });
}

/* ---------- Troll-Typen ---------- */

function baueTrollHoehle() {
  const B = new Bau(51), c = { haut: 0x6d7e8a, arm: 1, kopf: 1 };
  trollSkelett(B, c); trollKoerper(B, c);
  keule(B, 'handR', 0.95, 0.17);
  // ein paar Knochen und Lederfetzen
  B.strebe('becken', [0.22, 0.05, 0.15], [0.28, -0.18, 0.2], l => G.zyl(0.018, 0.022, l, 5), F.knochen);
  B.teil('becken', G.kugel(0.03, 0), F.knochen, { p: [0.28, -0.19, 0.2] });
  B.strebe('brust', [0.3, 0.4, 0.05], [-0.36, -0.05, 0.3], l => G.box(0.06, l, 0.03), F.lederD, { quer: [0, 0, 1] });
  return { B, skala: 0.93 };
}

function baueTrollStein() {
  const B = new Bau(61), c = { haut: 0x7b7a6c, arm: 1.02, kopf: 0.95 };
  trollSkelett(B, c); trollKoerper(B, c);
  // Felsige Auswüchse auf Rücken, Schultern und Unterarmen, Moos obenauf
  const rueck = [[0, 0.45, -0.2, 0.13], [-0.2, 0.38, -0.25, 0.11], [0.22, 0.4, -0.24, 0.1], [0.05, 0.25, -0.38, 0.12], [-0.15, 0.15, -0.38, 0.09], [0.18, 0.12, -0.36, 0.1], [0, 0.0, -0.36, 0.08]];
  for (const [x, y, z, g] of rueck) felsAuswuchs(B, 'brust', [x, y, z], g, true);
  for (const [s, n] of LR) {
    felsAuswuchs(B, 'schulter' + n, [s * 0.05, 0.1, -0.03], 0.1, true);
    felsAuswuchs(B, 'schulter' + n, [s * 0.12, -0.05, -0.05], 0.07, false);
    felsAuswuchs(B, 'ell' + n, [s * 0.07, -0.16, -0.08], 0.07, false);
    felsAuswuchs(B, 'ell' + n, [s * 0.04, -0.3, -0.1], 0.06, false);
    felsAuswuchs(B, 'knie' + n, [s * 0.03, -0.05, 0.08], 0.06, false);
  }
  felsAuswuchs(B, 'kopf', [0, 0.14, -0.05], 0.06, true);
  B.teil('bauch', G.kugel(0.15, 0), F.moosD, { p: [0.1, 0.25, -0.25], s: [1.5, 0.4, 1], rau: 0.03 });
  // Steinhammer: Holzschaft, gewaltiger Felskopf mit Seilwicklungen
  const kn = 'handR';
  B.strebe(kn, [0, 0.15, 0], [0, -0.72, 0], l => G.zyl(0.04, 0.05, l, 6), F.holz, { rau: 0.006 });
  B.teil(kn, G.dodeka(0.2), F.fels, { p: [0, -0.8, 0], s: [1.25, 0.85, 0.95], rau: 0.05, v: 0.25 });
  B.teil(kn, G.dodeka(0.12), F.felsD, { p: [0.12, -0.75, 0.05], rau: 0.03, v: 0.2 });
  for (const y of [-0.66, -0.74, -0.86]) B.teil(kn, G.ring(0.13, 0.018, 7), F.seil, { p: [0, y, 0], r: [Math.PI / 2, 0, 0], s: [1.3, 1, 1] });
  B.teil(kn, G.zyl(0.06, 0.06, 0.13, 6), F.seil, { p: [0, -0.05, 0] });
  return { B, skala: 1.0 };
}

function baueTrollPanzer() {
  const B = new Bau(71), c = { haut: 0x5c6a76, arm: 1, kopf: 1, schurz: F.eisenD };
  trollSkelett(B, c); trollKoerper(B, c);
  const E = F.eisen, ED = F.eisenD, R = F.rost;
  // Brust- und Bauchplatten, mit Nieten
  B.teil('brust', G.box(0.62, 0.36, 0.05), ED, { p: [0, 0.16, 0.29], r: [-0.15, 0, 0], glanz: 1, rau: 0.01 });
  B.teil('brust', G.box(0.28, 0.3, 0.05), R, { p: [-0.18, 0.18, 0.31], r: [-0.15, 0.25, 0.06], glanz: 0.6, rau: 0.01 });
  B.teil('brust', G.box(0.7, 0.4, 0.05), ED, { p: [0, 0.3, -0.3], r: [0.5, 0, 0], glanz: 1, rau: 0.01 });
  for (let i = 0; i < 6; i++) for (const s of [-1, 1]) B.teil('brust', G.kugel(0.014, 0), F.bronze, { p: [s * 0.28, 0.02 + i * 0.06, 0.32 - i * 0.008], glanz: 1 });
  for (let i = 0; i < 3; i++) B.teil('bauch', G.zyl(0.33 - i * 0.012, 0.32 - i * 0.012, 0.08, 9), i % 2 ? E : ED, { p: [0, 0.15 - i * 0.085, 0.05], s: [1, 1, 0.95], glanz: 1, rau: 0.006 });
  // Riesige Schulterpanzer mit Dornen
  for (const [s, n] of LR) {
    for (let i = 0; i < 3; i++) B.teil('schulter' + n, G.zyl(0.15 + i * 0.02, 0.22 + i * 0.012, 0.09, 8), i === 1 ? R : ED, { p: [s * 0.03, 0.06 - i * 0.075, 0], r: [0, 0, -s * 0.45], glanz: 1, rau: 0.008 });
    for (let i = 0; i < 3; i++) B.teil('schulter' + n, G.kegel(0.035, 0.16, 5), E, { p: [s * 0.1, 0.17, -0.1 + i * 0.1], r: [0, 0, -s * 0.5], glanz: 1 });
    B.teil('ell' + n, G.zyl(0.15, 0.17, 0.22, 8), ED, { p: [0, -0.28, 0], glanz: 1, rau: 0.008 });
    B.teil('ell' + n, G.ring(0.17, 0.025, 8), R, { p: [0, -0.4, 0], r: [Math.PI / 2, 0, 0], glanz: 0.8 });
    kette(B, 'ell' + n, [s * 0.16, -0.4, 0.05], [s * 0.2, -0.72, 0.08], 6, 0.035, ED);
    B.teil('knie' + n, G.zyl(0.14, 0.13, 0.2, 8), ED, { p: [0, -0.12, 0.01], glanz: 1, rau: 0.006 });
    B.teil('knie' + n, G.kegel(0.07, 0.12, 5), E, { p: [0, 0.0, 0.11], r: [Math.PI / 2, 0, 0], glanz: 1 });
    B.teil('ober' + n, G.box(0.3, 0.22, 0.3), ED, { p: [s * 0.02, -0.08, 0], r: [0, 0, s * 0.1], glanz: 1, rau: 0.008 });
  }
  // Kettengehänge quer über die Brust
  kette(B, 'brust', [0.38, 0.38, 0.12], [-0.3, -0.05, 0.36], 9, 0.04, E);
  kette(B, 'brust', [-0.38, 0.38, 0.12], [0.3, -0.05, 0.36], 9, 0.04, ED);
  // Helm mit Sehschlitz, Kamm aus Dornen
  const kg = 1;
  B.teil('kopf', G.kugel(0.15, 1), ED, { p: [0, 0.07, -0.01], s: [1.05, 0.95, 1.15], glanz: 1, rau: 0.006 });
  B.teil('kopf', G.box(0.26, 0.09, 0.05), E, { p: [0, 0.015, 0.14], r: [-0.1, 0, 0], glanz: 1, rau: 0.005 });
  B.teil('kopf', G.box(0.26, 0.08, 0.05), ED, { p: [0, 0.11, 0.13], r: [-0.45, 0, 0], glanz: 1 });
  for (let i = 0; i < 5; i++) B.teil('kopf', G.kegel(0.025, 0.11 - Math.abs(i - 2) * 0.02, 4), E, { p: [0, 0.2 - Math.abs(i - 2) * 0.015, 0.1 - i * 0.07], r: [-0.3 - i * 0.25, 0, 0], glanz: 1 });
  for (const s of [-1, 1]) B.teil('kopf', G.box(0.06, 0.03, 0.02), F.augeRot, { p: [s * 0.055, 0.065 * kg, 0.155], glow: 1.4, v: 0 });
  // Riesenhammer aus Eisen
  const kn = 'handR';
  B.strebe(kn, [0, 0.18, 0], [0, -0.78, 0], l => G.zyl(0.04, 0.045, l, 6), F.holz);
  for (const y of [-0.05, -0.3, -0.55]) B.teil(kn, G.zyl(0.055, 0.055, 0.04, 6), ED, { p: [0, y, 0], glanz: 1 });
  B.teil(kn, G.box(0.34, 0.24, 0.24), ED, { p: [0, -0.86, 0], glanz: 1, rau: 0.01 });
  for (const s of [-1, 1]) {
    B.teil(kn, G.box(0.06, 0.28, 0.28), E, { p: [s * 0.17, -0.86, 0], glanz: 1 });
    B.teil(kn, G.kegel(0.05, 0.14, 4), E, { p: [s * 0.25, -0.86, 0], r: [0, 0, -s * Math.PI / 2], glanz: 1 });
  }
  B.teil(kn, G.kegel(0.05, 0.12, 4), E, { p: [0, -1.02, 0], r: [Math.PI, 0, 0], glanz: 1 });
  return { B, skala: 1.08 };
}

function baueTrollHaeuptling() {
  const B = new Bau(81), c = { haut: 0x56606d, arm: 1.05, kopf: 1.05, auge: F.augeRot, glow: 2.2, schurz: F.fellH };
  trollSkelett(B, c); trollKoerper(B, c);
  const RB = F.rotbem, kg = 1.05;
  // Rote Kriegsbemalung: Streifen auf Brust, Armen, Gesicht
  for (let i = 0; i < 3; i++) for (const s of [-1, 1]) {
    B.teil('brust', G.box(0.2, 0.03, 0.02), RB, { p: [s * 0.16, 0.05 + i * 0.08, 0.32 - i * 0.02], r: [-0.3, s * 0.4, s * (0.3 - i * 0.15)], v: 0.06 });
  }
  for (const [s, n] of LR) for (let i = 0; i < 3; i++) B.teil('schulter' + n, G.zyl(0.145, 0.142, 0.025, 7), RB, { p: [0, -0.18 - i * 0.08, 0], v: 0.06 });
  B.teil('kopf', G.box(0.2, 0.025, 0.02), RB, { p: [0, 0.03 * kg, 0.125 * kg], r: [-0.1, 0, 0] });
  for (const s of [-1, 1]) B.teil('kopf', G.box(0.02, 0.08, 0.02), RB, { p: [s * 0.05, 0.0, 0.118 * kg], v: 0.06 });
  // Eisenkrone mit Zähnen und Hauern
  B.teil('kopf', G.zyl(0.135, 0.14, 0.045, 9), F.eisenD, { p: [0, 0.12, -0.02], s: [1, 1, 1.1], glanz: 1, rau: 0.005 });
  for (let i = 0; i < 9; i++) {
    const a = (i / 9) * Math.PI * 2, gross = i % 2 === 0;
    B.teil('kopf', G.kegel(gross ? 0.025 : 0.018, gross ? 0.13 : 0.08, 4), gross ? F.eisen : F.zahn, { p: [Math.sin(a) * 0.135, 0.19 + (gross ? 0.02 : 0), Math.cos(a) * 0.148 - 0.02], r: [Math.cos(a) * -0.2, 0, Math.sin(a) * 0.2], glanz: gross ? 1 : 0 });
  }
  // Knochenschmuck: Halskette aus Zähnen und Schädeln, Schulterschädel
  for (let i = 0; i < 13; i++) {
    const a = (i / 12 - 0.5) * 2.4;
    B.teil('brust', G.kegel(0.018, 0.07, 4), F.zahn, { p: [Math.sin(a) * 0.3, 0.38 - Math.cos(a) * 0.12, Math.cos(a) * 0.26], r: [Math.PI + 0.3, 0, 0] });
  }
  schaedel(B, 'brust', [0, 0.24, 0.36], 2.2, 0);
  schaedel(B, 'brust', [0.16, 0.28, 0.33], 1.6, 0.4);
  schaedel(B, 'brust', [-0.16, 0.28, 0.33], 1.6, -0.4);
  for (const [s, n] of LR) {
    B.teil('schulter' + n, G.zyl(0.15, 0.2, 0.06, 7), F.fell, { p: [s * 0.03, 0.06, 0], r: [0, 0, -s * 0.4], rau: 0.02, v: 0.2 });
    schaedel(B, 'schulter' + n, [s * 0.06, 0.15, 0], 2.8, s * 1.2);
    B.teil('schulter' + n, G.kegel(0.025, 0.14, 4), F.knochen, { p: [s * 0.13, 0.13, -0.06], r: [0, 0, -s * 0.7] });
    for (let i = 0; i < 2; i++) B.teil('ell' + n, G.ring(0.155, 0.02, 8), F.knochen, { p: [0, -0.33 - i * 0.05, 0], r: [Math.PI / 2, 0, 0] });
  }
  // Fellumhang über dem Rücken
  B.teil('brust', G.box(0.8, 0.45, 0.06), F.fell, { p: [0, 0.2, -0.38], r: [0.35, 0, 0], rau: 0.03, v: 0.22 });
  for (let i = 0; i < 7; i++) B.teil('brust', G.kegel(0.06, 0.15, 4), i % 2 ? F.fell : F.fellH, { p: [-0.33 + i * 0.11, -0.05, -0.44], r: [Math.PI + 0.35, 0, 0], rau: 0.01 });
  // Rechts: riesige Keule mit Eisenbändern und Stacheln
  keule(B, 'handR', 1.05, 0.2, 10);
  for (const y of [-0.5, -0.8]) B.teil('handR', G.zyl(0.16, 0.16, 0.05, 8), F.eisenD, { p: [0, y, 0], glanz: 1 });
  // Links: großes, grobes Hackbeil
  const kn = 'handL';
  B.strebe(kn, [0, 0.12, 0], [0, -0.35, 0], l => G.zyl(0.035, 0.04, l, 6), F.holz);
  B.teil(kn, G.box(0.04, 0.5, 0.26), F.eisen, { p: [0, -0.6, 0.06], glanz: 1, rau: 0.012 });
  B.teil(kn, G.box(0.05, 0.5, 0.04), F.eisenD, { p: [0, -0.6, -0.08], glanz: 1 });
  for (let i = 0; i < 4; i++) B.teil(kn, G.kegel(0.025, 0.06, 4), F.eisenD, { p: [0, -0.4 - i * 0.12, -0.11], r: [-Math.PI / 2, 0, 0], glanz: 1 });
  B.teil(kn, G.box(0.042, 0.06, 0.24), F.rost, { p: [0, -0.84, 0.06], glanz: 0.6 });
  return { B, skala: 1.2 };
}

/* ================= Animation ================= */

// Grundhaltung und Gangparameter je Art
const ART = {
  ork: {
    pose: { bauch: [0.12, 0, 0], brust: [0.28, 0, 0], kopf: [-0.42, 0, 0], schulterL: [-0.05, 0, 0.2], schulterR: [-0.05, 0, -0.2], ellL: [-0.55, 0, 0], ellR: [-0.6, 0, 0], kiefer: [0.08, 0, 0] },
    A: 0.5, K: 1.15, t0: -0.22, k0: 0.42, arm: 0.6, kopfWipp: 0.09, drehung: 0.14, seite: 0.03, schwer: 0,
  },
  troll: {
    pose: { bauch: [0.12, 0, 0], brust: [0.38, 0, 0], kopf: [-0.55, 0, 0], schulterL: [-0.1, 0, 0.14], schulterR: [0.22, 0, -0.1], ellL: [-0.3, 0, 0], ellR: [-0.15, 0, 0], kiefer: [0.12, 0, 0] },
    A: 0.36, K: 0.9, t0: -0.12, k0: 0.24, arm: 0.28, kopfWipp: 0.05, drehung: 0.08, seite: 0.07, schwer: 1,
  },
};
const TYP = {
  ork_spaeher: { bau: baueOrkSpaeher, pose: { brust: [0.42, 0, 0], kopf: [-0.55, 0, 0], ellL: [-0.9, 0, 0], ellR: [-0.95, 0, 0] }, A: 0.58, t0: -0.3, k0: 0.6, arm: 0.7 },
  ork_krieger: { bau: baueOrkKrieger, pose: { ellR: [-0.75, 0.2, 0] } },
  ork_schild: { bau: baueOrkSchild, pose: { brust: [0.2, 0, 0], kopf: [-0.3, 0, 0], schulterL: [-0.55, 0, 0.12], ellL: [-0.95, -0.35, 0] }, A: 0.4, arm: 0.35, schild: true },
  ork_hauptmann: { bau: baueOrkHauptmann, pose: { brust: [0.18, 0, 0], kopf: [-0.25, 0, 0], schulterR: [-0.45, 0, -0.2], ellR: [-1.35, 0, 0] }, A: 0.45, arm: 0.45, armR: 0.2, fahne: true },
  troll_hoehle: { bau: baueTrollHoehle },
  troll_stein: { bau: baueTrollStein, pose: { brust: [0.45, 0, 0], kopf: [-0.6, 0, 0] } },
  troll_panzer: { bau: baueTrollPanzer, pose: { brust: [0.3, 0, 0], kopf: [-0.45, 0, 0] } },
  troll_haeuptling: { bau: baueTrollHaeuptling, pose: { brust: [0.3, 0, 0], kopf: [-0.45, 0, 0], schulterL: [0.15, 0, 0.18], ellL: [-0.35, 0, 0] } },
};

const VORLAGEN = {};
function vorlage(id) {
  if (VORLAGEN[id]) return VORLAGEN[id];
  const t = TYP[id], info = GEGNER.find(g => g.id === id);
  if (!t || !info) throw new Error('Unbekannter Gegner: ' + id);
  const { B, skala } = t.bau();
  const v = B.fertig(skala);
  const art = ART[info.art];
  v.info = info; v.skala = skala;
  v.cfg = { ...art, ...t, pose: { ...art.pose, ...(t.pose || {}) } };
  const idx = n => v.knochen.findIndex(k => k.name === n);
  v.L1 = -v.knochen[idx('knieL')].rel[1];
  v.L2 = -v.knochen[idx('fussL')].rel[1];
  const ob = v.knochen[idx('oberL')].rel[1], be = v.knochen[idx('becken')].rel[1];
  v.fussH = be + ob - v.L1 - v.L2;           // Höhe des Knöchels über dem Boden
  v.beckenOff = ob;                          // Hüftgelenk relativ zum Becken (negativ)
  VORLAGEN[id] = v;
  return v;
}

const lerp = (a, b, t) => a + (b - a) * t;
const klemm = (x, a = 0, b = 1) => Math.min(b, Math.max(a, x));
const glatt = (a, b, x) => { const t = klemm((x - a) / (b - a)); return t * t * (3 - 2 * t); };

/* ================= Weiterleitung Trolle ================= */
// Trolle baut der Agent „Trolle“ in ./gegner-troll.js (erzeugeTroll). Solange die Datei fehlt oder fehlschlägt,
// dient der eingebaute einfache Troll-Bau in dieser Datei als Ersatzform.
let trollModul = null;
export const bereit = import('./gegner-troll.js')
  .then(m => { if (typeof m.erzeugeTroll === 'function') trollModul = m; })
  .catch(e => console.warn('gegner-troll.js nicht geladen, nutze Ersatz-Trolle:', e && e.message));
// Kurz auf die Troll-Datei warten (mit Zeitlimit, damit ein Import-Zyklus nie hängen bleibt)
await Promise.race([bereit, new Promise(r => setTimeout(r, 1500))]);

export function erzeugeGegner(id) {
  const info = GEGNER.find(g => g.id === id);
  if (info && info.art === 'troll' && trollModul) {
    try { const t = trollModul.erzeugeTroll(id); if (t && t.gruppe) return Object.assign({ id, info }, t); } catch (e) { console.warn('erzeugeTroll fehlgeschlagen:', e); }
  }
  return erzeugeEigen(id);
}

function erzeugeEigen(id) {
  const v = vorlage(id), cfg = v.cfg, S = v.skala;
  const bones = v.knochen.map(k => { const b = new THREE.Bone(); b.name = k.name; b.position.fromArray(k.rel); return b; });
  v.knochen.forEach((k, i) => { if (k.eltern >= 0) bones[k.eltern].add(bones[i]); });
  const K = {}; bones.forEach(b => { K[b.name] = b; });
  const material = neuesMaterial();
  const mesh = new THREE.SkinnedMesh(v.geo, material);
  mesh.add(bones[0]);
  mesh.bind(new THREE.Skeleton(bones));
  mesh.castShadow = true; mesh.receiveShadow = true;
  mesh.frustumCulled = false;
  const gruppe = new THREE.Group();
  gruppe.add(mesh);
  gruppe.name = v.info.name;
  gruppe.userData.gegner = id;

  const zuf = Math.random();
  const st = { phase: zuf, t: zuf * 10, modus: 'laufen', trefferT: 9, sterbT: -1, jubelT: 0, fertig: false };
  const posen = Object.entries(cfg.pose).filter(([n]) => K[n]);
  const istTroll = v.info.art === 'troll';
  const L1 = v.L1, L2 = v.L2;

  function bein(n, phi, tempoF) {
    const s = cfg.A * Math.sin(phi) * tempoF;
    const sw = Math.max(0, Math.cos(phi)) * tempoF;
    const lift = cfg.K * Math.pow(sw, 1.4);
    const th = cfg.t0 - s - lift * 0.42, kn = cfg.k0 + lift;
    K['ober' + n].rotation.x = th;
    K['knie' + n].rotation.x = kn;
    // Fuß flach halten, beim Abdrücken Zehen nach unten
    const abdr = Math.max(0, -Math.sin(phi)) * Math.max(0, Math.cos(phi) + 0.3) * 0.9 * tempoF;
    K['fuss' + n].rotation.x = -(th + kn) + abdr;
    return L1 * Math.cos(th) + L2 * Math.cos(th + kn);
  }

  function grundpose() {
    for (const b of bones) { b.rotation.set(0, 0, 0); }
    for (let i = 0; i < bones.length; i++) bones[i].position.fromArray(v.knochen[i].rel);
    for (const [n, r] of posen) K[n].rotation.set(r[0], r[1], r[2]);
  }

  function laufen(dt, tempo) {
    const tf = klemm(tempo / Math.max(0.05, v.info.tempo), 0, 1.6);
    const tempoF = Math.min(1, tf * 1.2);
    // Schrittfrequenz: pro Zyklus zwei Schritte, Schrittlänge ≈ 2·L·sin(A)
    const schritt = 2 * (L1 + L2) * Math.sin(cfg.A * Math.max(0.35, tempoF)) * 0.92;
    const freq = tempo > 0.01 ? tempo / (2 * schritt) : 0;
    st.phase += dt * freq;
    const phi = st.phase * Math.PI * 2;
    const hL = bein('L', phi, tempoF), hR = bein('R', phi + Math.PI, tempoF);
    const atem = Math.sin(st.t * (istTroll ? 1.6 : 2.6));
    K.becken.position.y = v.fussH - v.beckenOff + Math.max(hL, hR) + (1 - tempoF) * atem * 0.003 * S;
    // Gewichtsverlagerung und Hüftdrehung
    const c = Math.cos(phi), s = Math.sin(phi);
    K.becken.rotation.y = cfg.drehung * s * tempoF;
    K.becken.rotation.z = -cfg.seite * 0.6 * c * tempoF;
    K.becken.position.x = cfg.seite * 0.6 * -c * tempoF * S * (istTroll ? 1 : 0.4);
    K.bauch.rotation.y -= cfg.drehung * 0.6 * s * tempoF;
    K.brust.rotation.y -= cfg.drehung * 0.7 * s * tempoF;
    K.brust.rotation.z += cfg.seite * 1.1 * c * tempoF;
    const doppel = Math.cos(phi * 2);
    if (istTroll) {
      // Stampfen: Ruck beim Aufsetzen, Oberkörper sackt nach
      const ruck = Math.pow(Math.max(0, -doppel), 3) * tempoF;
      K.brust.rotation.x += 0.05 * ruck + 0.02 * atem;
      K.kopf.rotation.x += -0.05 * ruck + cfg.kopfWipp * doppel * tempoF;
      K.kiefer.rotation.x += 0.06 * ruck;
    } else {
      K.brust.rotation.x += 0.05 * doppel * tempoF + 0.015 * atem;
      K.kopf.rotation.x += cfg.kopfWipp * doppel * tempoF;
      K.kopf.rotation.y += 0.12 * Math.sin(st.t * 0.9 + zuf * 5) * (1 - tempoF * 0.5);
      K.kiefer.rotation.x += 0.05 * Math.max(0, Math.sin(st.t * 3.1));
    }
    // Armschwung gegengleich zu den Beinen
    const aL = cfg.arm * tempoF, aR = (cfg.armR != null ? cfg.armR : cfg.arm) * tempoF;
    K.schulterL.rotation.x += aL * s * (cfg.schild ? 0.3 : 1);
    K.ellL.rotation.x -= aL * 0.4 * Math.max(0, -s);
    if (istTroll) {
      // Schleifende Waffe: rechter Arm hängt nach hinten, pendelt schwer
      K.schulterR.rotation.x += aR * 0.35 * -s + 0.04 * ruckFn(doppel);
      K.schulterR.rotation.z += 0.04 * c * tempoF;
      K.handR.rotation.x = 0.25;
    } else {
      K.schulterR.rotation.x += aR * -s;
      K.ellR.rotation.x -= aR * 0.4 * Math.max(0, s);
    }
    if (K.ruecken) K.ruecken.rotation.x = -(K.bauch.rotation.x + K.brust.rotation.x) * 0.85;
    if (cfg.fahne && K.fahne) {
      K.fahne.rotation.x = 0.1 + tempoF * 0.3 + Math.sin(st.t * 7 + 1) * 0.1 + Math.sin(st.t * 11.3) * 0.05;
      K.fahne.rotation.y = Math.sin(st.t * 5.1) * 0.15;
      K.ruecken2.rotation.x = 0.1 + tempoF * 0.25 + Math.sin(st.t * 4 + phi) * 0.06;
    }
  }
  const ruckFn = d => Math.pow(Math.max(0, -d), 3);

  function treffer(k) {
    // Zucken: Oberkörper und Kopf nach hinten, Arme zucken auseinander
    const f = Math.sin(Math.min(1, k) * Math.PI) * (1 - k * 0.3);
    K.brust.rotation.x -= 0.32 * f * (istTroll ? 0.6 : 1);
    K.bauch.rotation.x -= 0.12 * f;
    K.kopf.rotation.x -= 0.35 * f;
    K.kopf.rotation.z += 0.15 * f * (zuf > 0.5 ? 1 : -1);
    K.kiefer.rotation.x += 0.35 * f;
    K.schulterL.rotation.z += 0.3 * f; K.schulterR.rotation.z -= 0.3 * f;
    K.becken.position.z -= 0.025 * f * S;
  }

  function sterben(t) {
    if (!istTroll) {
      // Ork: Knie knicken ein, nach hinten fallen, Arme fliegen hoch
      const k = glatt(0, 0.22, t), f = Math.pow(klemm((t - 0.1) / 0.55), 2.2), aufprall = t > 0.65 ? Math.sin(klemm((t - 0.65) / 0.25) * Math.PI) * 0.12 * (1 - klemm((t - 0.65) / 0.25)) : 0;
      K.wurzel.rotation.x = -1.42 * f + aufprall;
      K.wurzel.position.y = 0.05 * S * f;
      K.wurzel.position.z = -0.06 * S * f;
      for (const n of ['L', 'R']) { K['ober' + n].rotation.x = lerp(cfg.t0, -0.9 + (n === 'L' ? 0.25 : 0), k * (1 - f * 0.5)); K['knie' + n].rotation.x = lerp(cfg.k0, 1.1, k * (1 - f * 0.4)); K['fuss' + n].rotation.x = 0.4 * f; }
      K.becken.position.y = lerp(K.becken.position.y, K.becken.position.y - 0.08 * S, k * (1 - f));
      K.brust.rotation.x = lerp(K.brust.rotation.x, -0.25, f);
      K.bauch.rotation.x = lerp(K.bauch.rotation.x, -0.1, f);
      K.kopf.rotation.x = lerp(K.kopf.rotation.x, 0.35, glatt(0.5, 0.8, t)) - 0.6 * Math.sin(klemm(t / 0.6) * Math.PI);
      K.kopf.rotation.y = 0.5 * glatt(0.6, 0.9, t) * (zuf > 0.5 ? 1 : -1);
      K.kiefer.rotation.x = 0.4;
      const arm = glatt(0.05, 0.5, t);
      K.schulterL.rotation.x = lerp(K.schulterL.rotation.x, -2.4, arm); K.schulterL.rotation.z = lerp(K.schulterL.rotation.z, 0.7, arm);
      K.schulterR.rotation.x = lerp(K.schulterR.rotation.x, -2.0, arm); K.schulterR.rotation.z = lerp(K.schulterR.rotation.z, -0.9, arm);
      K.ellL.rotation.x = lerp(K.ellL.rotation.x, -0.2, arm); K.ellR.rotation.x = lerp(K.ellR.rotation.x, -0.3, arm);
      if (K.schild) K.schild.rotation.set(0.6 * arm, 0, -0.8 * arm);
      if (K.fahne) K.fahne.rotation.x = 0.3 + 0.8 * f;
      return { sinkStart: 1.4, ende: 2.3 };
    }
    // Troll: in die Knie, vornüber stürzen, Arme fallen nach vorn
    const k = glatt(0, 0.5, t), f = Math.pow(klemm((t - 0.45) / 0.6), 2.4);
    const aufprall = t > 1.05 ? Math.sin(klemm((t - 1.05) / 0.3) * Math.PI) * 0.08 * (1 - klemm((t - 1.05) / 0.3)) : 0;
    for (const n of ['L', 'R']) {
      const off = n === 'L' ? 0.15 : -0.05;
      K['ober' + n].rotation.x = lerp(cfg.t0, -0.25 + off, k);
      K['knie' + n].rotation.x = lerp(cfg.k0, 1.75, k);
      K['fuss' + n].rotation.x = lerp(0, 0.9, k);
    }
    const hb = L1 * Math.cos(-0.25) + v.fussH * 0.5;
    K.becken.position.y = lerp(K.becken.position.y, hb - v.beckenOff, k);
    K.wurzel.rotation.x = 1.3 * f - aufprall;
    K.wurzel.position.y = 0.12 * S * f;
    K.wurzel.position.z = 0.1 * S * k;
    K.bauch.rotation.x = lerp(K.bauch.rotation.x, 0.25, k);
    K.brust.rotation.x = lerp(K.brust.rotation.x, 0.15, f) - 0.25 * Math.sin(klemm(t / 0.5) * Math.PI);
    K.kopf.rotation.x = lerp(K.kopf.rotation.x, -0.9, glatt(0, 0.4, t)) + 0.6 * glatt(0.8, 1.2, t);
    K.kopf.rotation.y = 0.4 * glatt(1.0, 1.3, t) * (zuf > 0.5 ? 1 : -1);
    K.kiefer.rotation.x = 0.3 + 0.2 * Math.sin(klemm(t / 0.6) * Math.PI);
    const arm = glatt(0.4, 0.95, t);
    K.schulterL.rotation.x = lerp(K.schulterL.rotation.x, -1.6, arm); K.schulterL.rotation.z = lerp(K.schulterL.rotation.z, 0.45, arm);
    K.schulterR.rotation.x = lerp(K.schulterR.rotation.x, -1.0, arm); K.schulterR.rotation.z = lerp(K.schulterR.rotation.z, -0.6, arm);
    K.ellL.rotation.x = lerp(K.ellL.rotation.x, -0.2, arm); K.ellR.rotation.x = lerp(K.ellR.rotation.x, 0, arm);
    return { sinkStart: 2.0, ende: 3.0 };
  }

  function jubeln(t) {
    const w = glatt(0, 0.3, st.jubelT), puls = Math.sin(t * (istTroll ? 6 : 9));
    if (!istTroll) {
      K.becken.position.y += Math.abs(puls) * 0.035 * S * w;
      K.schulterR.rotation.x = lerp(K.schulterR.rotation.x, -2.75 + puls * 0.25, w);
      K.schulterR.rotation.z = lerp(K.schulterR.rotation.z, -0.25, w);
      K.ellR.rotation.x = lerp(K.ellR.rotation.x, -0.5 - puls * 0.3, w);
      K.schulterL.rotation.x = lerp(K.schulterL.rotation.x, cfg.schild ? -0.9 : -2.2 - puls * 0.2, w);
      K.schulterL.rotation.z = lerp(K.schulterL.rotation.z, 0.4, w);
      K.ellL.rotation.x = lerp(K.ellL.rotation.x, -0.9, w);
      K.brust.rotation.x = lerp(K.brust.rotation.x, -0.05, w);
      K.kopf.rotation.x = lerp(K.kopf.rotation.x, -0.55 - Math.abs(puls) * 0.15, w);
      K.kiefer.rotation.x = lerp(0.1, 0.5, w * Math.abs(puls));
    } else {
      // Troll: Waffe stemmen, brüllen, mit dem linken Fuß stampfen
      const p2 = Math.max(0, puls);
      K.schulterR.rotation.x = lerp(K.schulterR.rotation.x, -2.6 + puls * 0.15, w);
      K.schulterR.rotation.z = lerp(K.schulterR.rotation.z, -0.3, w);
      K.ellR.rotation.x = lerp(K.ellR.rotation.x, -0.5, w);
      K.handR.rotation.x = lerp(K.handR.rotation.x, -1.2, w);
      K.schulterL.rotation.x = lerp(K.schulterL.rotation.x, -1.8, w);
      K.schulterL.rotation.z = lerp(K.schulterL.rotation.z, 0.6 + p2 * 0.2, w);
      K.ellL.rotation.x = lerp(K.ellL.rotation.x, -1.2, w);
      K.brust.rotation.x = lerp(K.brust.rotation.x, 0.05 - p2 * 0.08, w);
      K.kopf.rotation.x = lerp(K.kopf.rotation.x, -0.85, w);
      K.kiefer.rotation.x = lerp(0.1, 0.55, w * (0.6 + 0.4 * Math.abs(puls)));
      K.oberL.rotation.x = lerp(K.oberL.rotation.x, cfg.t0 - 0.5 * p2, w);
      K.knieL.rotation.x = lerp(K.knieL.rotation.x, cfg.k0 + 0.6 * p2, w);
      K.fussL.rotation.x = -(K.oberL.rotation.x + K.knieL.rotation.x);
    }
  }

  function aufrichtenSchild() {
    if (!K.schild) return;
    // Schild bleibt aufrecht vor dem Körper (Gegendrehung zur Armkette)
    K.schild.rotation.x = -(K.brust.rotation.x + K.bauch.rotation.x + K.schulterL.rotation.x + K.ellL.rotation.x) * 0.9;
    K.schild.rotation.y = -K.ellL.rotation.y - 0.25;
    K.schild.rotation.z = -K.schulterL.rotation.z * 0.8;
  }

  const u = material.userData.u;
  function update(dt, z = {}) {
    dt = Math.min(dt, 0.1);
    st.t += dt;
    const modus = z.modus || 'laufen';
    if (modus === 'treffer' && st.modus !== 'treffer' && st.sterbT < 0) st.trefferT = 0;
    if (modus === 'sterben' && st.sterbT < 0) { st.sterbT = 0; st.trefferT = 0; }
    if (modus === 'jubeln') st.jubelT += dt; else st.jubelT = Math.max(0, st.jubelT - dt * 3);
    st.modus = modus;
    st.trefferT += dt;
    grundpose();
    let blitz = Math.max(0, 1 - st.trefferT / 0.22);
    if (st.sterbT >= 0) {
      st.sterbT += dt;
      laufen(0, 0);
      const { sinkStart, ende } = sterben(st.sterbT);
      const sk = klemm((st.sterbT - sinkStart) / (ende - sinkStart));
      K.wurzel.position.y -= sk * sk * 0.35 * v.info.groesse * (istTroll ? 0.6 : 1);
      u.uSicht.value = 1 - glatt(0.15, 1, sk);
      mesh.castShadow = sk < 0.3;
      blitz *= 1.4;
      if (st.sterbT >= ende) { st.fertig = true; u.uSicht.value = 0; mesh.visible = false; }
    } else {
      const tempo = z.tempo != null ? z.tempo : (modus === 'jubeln' ? 0 : v.info.tempo);
      laufen(dt, modus === 'jubeln' ? 0 : tempo);
      if (st.jubelT > 0) jubeln(st.t);
      if (st.trefferT < 0.35) treffer(st.trefferT / 0.35);
    }
    aufrichtenSchild();
    u.uBlitz.value.setRGB(0.55 * blitz, 0.05 * blitz, 0.03 * blitz);
    return st.fertig;
  }

  // Höhe (für den Lebensbalken) einmalig in Grundhaltung messen
  if (v.hoehe == null) {
    update(0, { modus: 'laufen', tempo: 0 });
    mesh.updateMatrixWorld(true); mesh.skeleton.update();
    const p = v.geo.attributes.position, t = new THREE.Vector3();
    let maxY = 0;
    const si = v.geo.attributes.skinIndex, ohne = new Set(['ruecken', 'ruecken2', 'fahne'].map(n => v.knochen.findIndex(k => k.name === n)));
    for (let i = 0; i < p.count; i += 3) { if (ohne.has(si.getX(i))) continue; t.fromBufferAttribute(p, i); mesh.applyBoneTransform(i, t); if (t.y > maxY) maxY = t.y; }
    v.hoehe = maxY;
  }
  update(0, { modus: 'laufen', tempo: 0 });

  return { gruppe, hoehe: v.hoehe, update, id, info: v.info, dreiecke: v.dreiecke, mesh };
}
