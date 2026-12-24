// Grenzwacht – Trolle (Höhlentroll, Steintroll, Panzertroll, Trollhäuptling).
// Eigene Low-Poly-Entwürfe mit flatShading. Jeder Troll ist EIN SkinnedMesh mit starren Gewichten
// (ein Knochen je Körperteil, alle Teile je Typ zu einer Geometrie zusammengeführt) → 1 Draw-Call
// pro Troll (+ Schattenpass). Geometrie wird je Typ einmal gebaut und geteilt; jeder Troll hat ein
// eigenes Material (gleiches Shaderprogramm) für rotes Aufblitzen (emissive) und Ausblenden.
// Maßstab: 1 Einheit ≈ 2 m, Füße bei y = 0, Blick in +Z, linke Körperseite = +X.
import * as THREE from 'three';

/* ================= Zufall, Farben, Formen ================= */

function rng(seed) {
  let s = seed >>> 0;
  return () => { s = (s + 0x6D2B79F5) >>> 0; let t = s; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
}
const klemm = (x, a = 0, b = 1) => Math.min(b, Math.max(a, x));
const glatt = (a, b, x) => { const t = klemm((x - a) / (b - a)); return t * t * (3 - 2 * t); };
const PI = Math.PI;

const F = {
  fell: 0x5a4532, fellD: 0x3b2c20, fellH: 0x7a6248, leder: 0x4a3322, lederD: 0x2b1f16, seil: 0x7d6a4a,
  rinde: 0x4f3a28, rindeD: 0x352719, holz: 0x6b4c30, zahn: 0xe2d6b4, zahnD: 0xb8a882, knochen: 0xd8cba6,
  nagel: 0x3a3226, fels: 0x8c8a84, felsD: 0x62615c, felsH: 0xa9a69c, moos: 0x4f6b2a, moosD: 0x3a5220, moosH: 0x6d8a3a,
  flechte: 0xa9ad6a, flechteG: 0xc2b46a, eisen: 0x70747c, eisenD: 0x4d5057, eisenH: 0x9a9da4, rost: 0x6e4630,
  niete: 0x9a9890, kette: 0x55575c, rotbem: 0x9c1a12, schwarz: 0x141110, mund: 0x2a1212,
};

const G = {
  box: (w, h, d) => new THREE.BoxGeometry(w, h, d),
  ico: (r, d = 1) => new THREE.IcosahedronGeometry(r, d),
  dode: r => new THREE.DodecahedronGeometry(r, 0),
  okta: r => new THREE.OctahedronGeometry(r, 0),
  zyl: (rt, rb, h, s = 7) => new THREE.CylinderGeometry(rt, rb, h, s),
  kegel: (r, h, s = 5) => new THREE.ConeGeometry(r, h, s),
  ring: (R, t, s = 10, rs = 4) => new THREE.TorusGeometry(R, t, rs, s),
  schale: (r, s = 8, h = 0.5) => new THREE.SphereGeometry(r, s, 4, 0, PI * 2, 0, PI * h),
  bogen: (r, h, theta, s = 6) => new THREE.CylinderGeometry(r, r, h, s, 1, true, -theta / 2, theta),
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

/* ================= Bauen ================= */

const Z = new THREE.Vector3(0, 0, 1);

class Bau {
  constructor(seed) { this.r = rng(seed); this.k = []; this.idx = {}; this.teile = []; }
  knochen(name, eltern, x, y, z) {
    const e = eltern == null ? null : this.k[this.idx[eltern]];
    const w = e ? [e.w[0] + x, e.w[1] + y, e.w[2] + z] : [x, y, z];
    this.idx[name] = this.k.length;
    this.k.push({ name, eltern: e ? this.idx[eltern] : -1, rel: [x, y, z], w });
  }
  // Teil an Knochen kn; o.p Position relativ zum Gelenk, o.r Euler, o.s Skalierung, o.rau Unebenheit,
  // o.v Farbstreuung je Fläche, o.glow Leuchten, o.glanz Metallglanz (0..1)
  teil(kn, geo, farbe, o = {}) {
    const s = o.s == null ? [1, 1, 1] : (typeof o.s === 'number' ? [o.s, o.s, o.s] : o.s);
    const q = o.q || new THREE.Quaternion().setFromEuler(new THREE.Euler(...(o.r || [0, 0, 0]), o.ord || 'XYZ'));
    const m = new THREE.Matrix4().compose(new THREE.Vector3(...(o.p || [0, 0, 0])), q, new THREE.Vector3(...s));
    this._ein(kn, geo, farbe, m, o);
  }
  // Form von Punkt a nach b (relativ zum Gelenk), geoFn(len) entlang Y
  strebe(kn, a, b, geoFn, farbe, o = {}) {
    const A = new THREE.Vector3(...a), Bv = new THREE.Vector3(...b), d = Bv.clone().sub(A), len = d.length();
    d.normalize();
    let q = new THREE.Vector3(...(o.quer || [0, 0, 1]));
    q.addScaledVector(d, -q.dot(d));
    if (q.lengthSq() < 1e-6) q = new THREE.Vector3(1, 0, 0).addScaledVector(d, -d.x);
    q.normalize();
    const x = new THREE.Vector3().crossVectors(d, q);
    const m = new THREE.Matrix4().makeBasis(x, d, q).setPosition(A.addScaledVector(Bv.clone().sub(A), 0.5));
    if (o.s) m.multiply(new THREE.Matrix4().makeScale(...o.s));
    this._ein(kn, geoFn(len), farbe, m, o);
  }
  // Teil auf der Oberfläche eines Ellipsoids (Mitte c, Radien rad) in Richtung dir; lokales +Z = Normale
  auf(kn, c, rad, dir, geo, farbe, o = {}) {
    const d = new THREE.Vector3(...dir).normalize();
    const p = new THREE.Vector3(c[0] + d.x * rad[0], c[1] + d.y * rad[1], c[2] + d.z * rad[2]);
    const n = new THREE.Vector3(d.x / rad[0], d.y / rad[1], d.z / rad[2]).normalize();
    p.addScaledVector(n, o.tiefe || 0);
    const q = new THREE.Quaternion().setFromUnitVectors(Z, n);
    if (o.dreh) q.multiply(new THREE.Quaternion().setFromAxisAngle(Z, o.dreh));
    this.teil(kn, geo, farbe, Object.assign({}, o, { p: p.toArray(), q }));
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
    const c = new THREE.Color(farbe), v = o.v == null ? 0.12 : o.v;
    // Farbverlauf nach Höhe (dunkler unten) für mehr Tiefe
    const pos = g.attributes.position.array;
    for (let i = 0; i < n; i += 3) {
      const f = (1 + (this.r() - 0.5) * v) * (o.verlauf ? 0.8 + 0.25 * klemm(pos[i * 3 + 1] / 1.7) : 1);
      for (let j = 0; j < 3; j++) { col[(i + j) * 3] = c.r * f; col[(i + j) * 3 + 1] = c.g * f; col[(i + j) * 3 + 2] = c.b * f; }
    }
    this.teile.push({ p: pos, n: g.attributes.normal.array, c: col, b: this.idx[kn], glow: o.glow || 0, glanz: o.glanz || 0 });
  }
  fertig() {
    const len = this.teile.reduce((s, t) => s + t.p.length, 0), nv = len / 3;
    const P = new Float32Array(len), N = new Float32Array(len), C = new Float32Array(len);
    const SI = new Uint16Array(nv * 4), SW = new Float32Array(nv * 4), GL = new Float32Array(nv), GZ = new Float32Array(nv);
    let o = 0, maxY = 0;
    for (const t of this.teile) {
      P.set(t.p, o); N.set(t.n, o); C.set(t.c, o);
      const v0 = o / 3, cnt = t.p.length / 3;
      for (let i = 0; i < cnt; i++) { SI[(v0 + i) * 4] = t.b; SW[(v0 + i) * 4] = 1; GL[v0 + i] = t.glow; GZ[v0 + i] = t.glanz; maxY = Math.max(maxY, t.p[i * 3 + 1]); }
      o += t.p.length;
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(P, 3));
    geo.setAttribute('normal', new THREE.BufferAttribute(N, 3));
    geo.setAttribute('color', new THREE.BufferAttribute(C, 3));
    geo.setAttribute('skinIndex', new THREE.BufferAttribute(SI, 4));
    geo.setAttribute('skinWeight', new THREE.BufferAttribute(SW, 4));
    geo.setAttribute('aGlow', new THREE.BufferAttribute(GL, 1));
    geo.setAttribute('aGlanz', new THREE.BufferAttribute(GZ, 1));
    geo.computeBoundingSphere();
    const inverse = this.k.map(k => new THREE.Matrix4().makeTranslation(-k.w[0], -k.w[1], -k.w[2]));
    return { geo, knochen: this.k.map(k => ({ name: k.name, eltern: k.eltern, rel: k.rel })), inverse, maxY, dreiecke: nv / 3 };
  }
}

/* ================= Material ================= */

function neuesMaterial() {
  const m = new THREE.MeshStandardMaterial({ vertexColors: true, flatShading: true, roughness: 0.9, metalness: 0, emissive: 0x000000 });
  m.onBeforeCompile = sh => {
    sh.vertexShader = sh.vertexShader
      .replace('#include <common>', '#include <common>\nattribute float aGlow;\nattribute float aGlanz;\nvarying float vGlow;\nvarying float vGlanz;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvGlow = aGlow; vGlanz = aGlanz;');
    sh.fragmentShader = sh.fragmentShader
      .replace('#include <common>', '#include <common>\nvarying float vGlow;\nvarying float vGlanz;')
      .replace('#include <roughnessmap_fragment>', '#include <roughnessmap_fragment>\nroughnessFactor = mix(roughnessFactor, 0.38, vGlanz);')
      .replace('#include <metalnessmap_fragment>', '#include <metalnessmap_fragment>\nmetalnessFactor = mix(metalnessFactor, 0.3, vGlanz);')
      .replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\ntotalEmissiveRadiance += vColor.rgb * vGlow;');
  };
  m.customProgramCacheKey = () => 'grenzwacht-troll-1';
  return m;
}

/* ================= Skelett & Grundkörper ================= */

const LR = [['L', 1], ['R', -1]];

function skelett(B, c) {
  const k = c.k;
  B.knochen('wurzel', null, 0, 0, 0);
  B.knochen('becken', 'wurzel', 0, 0.6, 0);
  B.knochen('brust', 'becken', 0, 0.2, 0);
  B.knochen('kopf', 'brust', 0, 0.6, 0.42);
  B.knochen('kiefer', 'kopf', 0, 0.04, 0.04);
  for (const [s, sx] of LR) {
    B.knochen('schulter' + s, 'brust', sx * 0.53 * k, 0.58, 0.04);
    B.knochen('ell' + s, 'schulter' + s, sx * 0.06, -0.5 * c.arm, 0.03);
    B.knochen('hand' + s, 'ell' + s, sx * 0.02, -0.47 * c.arm, 0.05);
    B.knochen('huefte' + s, 'becken', sx * 0.21 * k, -0.03, 0);
    B.knochen('knie' + s, 'huefte' + s, sx * 0.05, -0.27, 0.05);
    B.knochen('fuss' + s, 'knie' + s, -sx * 0.03, -0.24, -0.05);
  }
  B.knochen('waffe', 'handR', 0, -0.1, 0.03);
}

function koerper(B, c) {
  const k = c.k, H = c.haut, HD = c.hautD, HB = c.bauch, r = B.r, RAU = 0.022;
  const haut = { rau: RAU, v: 0.16, verlauf: true };
  // --- Rumpf (brust) ---
  const brC = [0, 0.42, 0.02], brR = [0.42 * 1.25 * k, 0.42 * 1.0, 0.42 * 0.9];
  B.teil('brust', G.ico(0.42, 1), H, { ...haut, p: brC, s: [1.25 * k, 1.0, 0.9] });
  B.teil('brust', G.ico(0.27, 1), HD, { ...haut, p: [0, 0.64, -0.14], s: [1.55 * k, 0.6, 1.05] });          // Nackenbuckel
  B.teil('brust', G.ico(0.33, 1), HB, { ...haut, p: [0, 0.1, 0.13], s: [1.15 * k, 0.95, 1.0] });            // Wanst
  for (let i = 0; i < 3; i++) B.teil('brust', G.box(0.22 * k, 0.012, 0.02), c.riss, { p: [0, 0.02 + i * 0.09, 0.44 - Math.abs(i - 1) * 0.02], v: 0 }); // Bauchfalten
  for (const [, sx] of LR) {
    B.teil('brust', G.ico(0.21, 1), H, { ...haut, p: [sx * 0.2 * k, 0.52, 0.3], s: [1.15, 0.72, 0.62] });     // Brustmuskel
    B.teil('brust', G.ico(0.15, 1), HD, { ...haut, p: [sx * 0.36 * k, 0.6, -0.02], s: [1.2, 0.8, 1.2] });     // Trapez
    B.teil('brust', G.ico(0.2, 1), HD, { ...haut, p: [sx * 0.28 * k, 0.42, -0.24], s: [1, 1.2, 0.7] });      // Rückenmuskel
    B.teil('brust', G.ico(0.16, 1), H, { ...haut, p: [sx * 0.33 * k, 0.15, 0.02], s: [0.8, 1.2, 1.1] });     // Flanke
  }
  B.strebe('brust', [0, 0.46, 0.1], [0, 0.62, 0.4], l => G.zyl(0.14, 0.2, l, 7), HD, haut);                 // Nacken
  // Risse und Steinwarzen auf Brust/Rücken
  for (let i = 0; i < 16; i++) {
    const d = [(r() - 0.5) * 2, (r() - 0.3) * 1.4, r() < 0.55 ? 0.6 + r() : -(0.4 + r())];
    B.auf('brust', brC, brR, d, G.box(0.11 + r() * 0.08, 0.014, 0.02), c.riss, { dreh: r() * PI, tiefe: -0.004, v: 0.05 });
  }
  for (let i = 0; i < 10; i++) {
    const d = [(r() - 0.5) * 2, (r() - 0.2) * 1.5, (r() - 0.5) * 2];
    B.auf('brust', brC, brR, d, G.dode(0.025 + r() * 0.03), HD, { tiefe: -0.01, rau: 0.006, s: [1, 1, 0.6] });
  }
  // --- Becken ---
  B.teil('becken', G.ico(0.3, 1), HD, { ...haut, p: [0, 0, 0], s: [1.3 * k, 0.8, 1.05] });
  // --- Beine ---
  for (const [s, sx] of LR) {
    const hu = 'huefte' + s, kn = 'knie' + s, fu = 'fuss' + s;
    B.strebe(hu, [0, 0.03, 0], [sx * 0.05, -0.27, 0.05], l => G.zyl(0.17 * k, 0.13, l, 7), H, haut);
    B.teil(hu, G.ico(0.15, 1), H, { ...haut, p: [sx * 0.02, -0.1, 0.03], s: [1.05 * k, 1.1, 1.05] });       // Oberschenkel
    B.teil(kn, G.ico(0.115, 1), HD, { ...haut, p: [0, 0, 0.02] });                                            // Knie
    B.strebe(kn, [0, 0, 0], [-sx * 0.03, -0.24, -0.05], l => G.zyl(0.12, 0.11, l, 7), H, haut);
    B.teil(kn, G.ico(0.11, 1), H, { ...haut, p: [-sx * 0.01, -0.09, -0.06], s: [1, 1.2, 0.9] });             // Wade
    B.teil(fu, G.box(0.24, 0.13, 0.32), HD, { rau: 0.025, p: [sx * 0.01, 0, 0.07], v: 0.14 });             // Fuß
    B.teil(fu, G.ico(0.09, 0), HD, { rau: 0.015, p: [0, 0.02, -0.07] });                                       // Ferse
    for (let t = 0; t < 3; t++) {
      const x = sx * 0.01 + (t - 1) * 0.075;
      B.teil(fu, G.dode(0.055), H, { rau: 0.01, p: [x, -0.02, 0.23 + (t === 1 ? 0.02 : 0)], s: [1, 0.85, 1.2] });
      B.teil(fu, G.kegel(0.03, 0.06, 4), F.nagel, { p: [x, -0.02, 0.29 + (t === 1 ? 0.02 : 0)], r: [PI / 2, 0, 0], s: [1, 1, 0.6] });
    }
  }
  // --- Arme (sehr lang, riesige Hände) ---
  for (const [s, sx] of LR) {
    const sc = 'schulter' + s, el = 'ell' + s, ha = 'hand' + s;
    const eo = [sx * 0.06, -0.5 * c.arm, 0.03], ho = [sx * 0.02, -0.47 * c.arm, 0.05];
    B.teil(sc, G.ico(0.19, 1), H, { ...haut, p: [sx * 0.02, 0.0, 0], s: [1.15 * k, 1, 1.05] });               // Deltamuskel
    B.strebe(sc, [0, 0, 0], eo, l => G.zyl(0.15 * k, 0.12, l, 7), H, haut);
    B.teil(sc, G.ico(0.13, 1), H, { ...haut, p: [eo[0] * 0.45, eo[1] * 0.45, 0.05], s: [1, 1.4, 1] });       // Bizeps
    B.teil(el, G.ico(0.11, 1), HD, { ...haut, p: [0, 0, -0.03] });                                          // Ellbogen
    B.strebe(el, [0, 0, 0], ho, l => G.zyl(0.13, 0.15 * k, l, 7), H, haut);
    B.teil(el, G.ico(0.13, 1), H, { ...haut, p: [ho[0] * 0.4, ho[1] * 0.4, 0.02], s: [1.1, 1.5, 1.05] });    // Unterarmmuskel
    // Riesige Hand: Ballen, Knöchel, vier dicke gekrümmte Finger, Daumen
    B.teil(ha, G.ico(0.13, 1), H, { rau: 0.018, p: [0, -0.1, 0.02], s: [0.85, 1.0, 1.1], v: 0.15 });
    B.teil(ha, G.ico(0.1, 1), HD, { rau: 0.012, p: [0, -0.02, 0], s: [1.05, 0.8, 1.05] });
    for (let f = 0; f < 4; f++) {
      const z = -0.08 + f * 0.055, x0 = sx * 0.02;
      B.teil(ha, G.ico(0.04, 0), HD, { p: [x0, -0.2, z + 0.02] });                                              // Knöchel
      B.strebe(ha, [x0, -0.2, z + 0.02], [x0 + sx * 0.035, -0.29, z + 0.05], l => G.zyl(0.034, 0.03, l + 0.03, 5), H, { rau: 0.006 });
      B.strebe(ha, [x0 + sx * 0.035, -0.29, z + 0.05], [x0 - sx * 0.01, -0.36, z + 0.07], l => G.zyl(0.03, 0.022, l + 0.02, 5), HD, { rau: 0.005 });
      B.strebe(ha, [x0 - sx * 0.01, -0.355, z + 0.07], [x0 - sx * 0.045, -0.38, z + 0.075], l => G.kegel(0.02, l + 0.02, 4), F.nagel, {});
    }
    B.strebe(ha, [-sx * 0.07, -0.06, 0.09], [-sx * 0.11, -0.17, 0.15], l => G.zyl(0.045, 0.04, l + 0.03, 5), H, { rau: 0.008 });
    B.strebe(ha, [-sx * 0.11, -0.17, 0.15], [-sx * 0.08, -0.25, 0.14], l => G.zyl(0.04, 0.03, l + 0.02, 5), HD, { rau: 0.006 });
  }
  // --- Kopf: klein, tief zwischen den Schultern, Unterbiss mit Hauern ---
  const kC = [0, 0.12, 0];
  B.teil('kopf', G.ico(0.16, 1), H, { rau: 0.015, p: kC, s: [1.1, 0.88, 1.1], verlauf: true });
  B.teil('kopf', G.box(0.32, 0.075, 0.13), HD, { rau: 0.02, p: [0, 0.165, 0.11], r: [0.25, 0, 0] });            // Stirnwulst
  B.teil('kopf', G.kegel(0.055, 0.12, 5), H, { rau: 0.01, p: [0, 0.095, 0.19], r: [PI / 2 + 0.5, 0, 0], s: [1.3, 1, 0.8] }); // Nase
  B.teil('kopf', G.box(0.24, 0.07, 0.16), HD, { rau: 0.012, p: [0, 0.045, 0.11] });                             // Oberkiefer
  B.teil('kopf', G.box(0.17, 0.035, 0.03), F.mund, { p: [0, 0.01, 0.18], v: 0 });                                 // Maulspalt
  for (const [, sx] of LR) {
    B.teil('kopf', G.ico(0.07, 0), H, { rau: 0.01, p: [sx * 0.11, 0.08, 0.1] });                                // Wangen
    B.teil('kopf', G.kegel(0.04, 0.12, 4), H, { p: [sx * 0.16, 0.13, -0.01], r: [0, 0, -sx * 1.25], s: [1, 1, 0.5] }); // Ohren
    B.teil('kopf', G.box(0.07, 0.045, 0.03), F.schwarz, { p: [sx * 0.065, 0.122, 0.15], r: [0, -sx * 0.25, 0], v: 0 }); // Augenhöhle
    B.teil('kopf', G.ico(0.028, 0), c.auge, { p: [sx * 0.065, 0.122, 0.16], glow: c.augeGlow, v: 0 });        // Augen
    B.teil('kopf', G.box(0.06, 0.012, 0.02), F.schwarz, { p: [sx * 0.065, 0.148, 0.16], r: [0, 0, sx * 0.35], v: 0 });
  }
  // Unterkiefer (bewegt sich): breit, vorstehend, Zähne und Hauer
  B.teil('kiefer', G.box(0.28, 0.11, 0.22), H, { rau: 0.018, p: [0, -0.04, 0.1], verlauf: true });
  B.teil('kiefer', G.box(0.2, 0.06, 0.06), HD, { rau: 0.012, p: [0, -0.07, 0.2] });                            // Kinn
  for (const [, sx] of LR) {
    B.teil('kiefer', G.kegel(0.027, 0.13, 5), F.zahn, { p: [sx * 0.09, 0.055, 0.19], r: [-0.25, 0, -sx * 0.18], v: 0.06 });
    B.teil('kiefer', G.kegel(0.014, 0.045, 4), F.zahnD, { p: [sx * 0.035, 0.03, 0.205], v: 0.06 });
  }
  B.teil('kiefer', G.kegel(0.014, 0.04, 4), F.zahnD, { p: [0, 0.028, 0.21], v: 0.06 });
}

// Lendenschurz aus Fell mit Gürtel
function lendenschurz(B, c, farbe = F.fell, farbeD = F.fellD) {
  const k = c.k, r = B.r;
  B.teil('becken', G.ring(0.36 * k, 0.04, 12, 4), F.lederD, { p: [0, 0.07, 0], r: [PI / 2, 0, 0], s: [1, 0.82, 1] });
  B.teil('becken', G.box(0.38, 0.34, 0.06), farbe, { rau: 0.025, p: [0, -0.13, 0.27], r: [-0.12, 0, 0], v: 0.22 });
  B.teil('becken', G.box(0.46, 0.36, 0.06), farbeD, { rau: 0.025, p: [0, -0.12, -0.27], r: [0.15, 0, 0], v: 0.22 });
  for (const [, sx] of LR) B.teil('becken', G.box(0.06, 0.26, 0.34), farbe, { rau: 0.02, p: [sx * 0.37 * k, -0.08, 0], r: [0, 0, sx * 0.15], v: 0.22 });
  for (let i = 0; i < 5; i++) {
    B.teil('becken', G.kegel(0.04, 0.12 + r() * 0.06, 4), farbe, { p: [-0.15 + i * 0.075, -0.33, 0.3], r: [PI - 0.12, 0, 0], v: 0.2 });
    B.teil('becken', G.kegel(0.045, 0.12 + r() * 0.06, 4), farbeD, { p: [-0.18 + i * 0.09, -0.32, -0.31], r: [PI + 0.15, 0, 0], v: 0.2 });
  }
  B.teil('becken', G.box(0.09, 0.08, 0.04), F.knochen, { p: [0, 0.06, 0.3], r: [0, 0, PI / 4] }); // Gürtelknochen
}

/* ================= Waffen (am Knochen 'waffe', zeigen entlang -Y) ================= */

function baumkeule(B) {
  const r = B.r;
  B.teil('waffe', G.zyl(0.055, 0.15, 1.12, 7), F.rinde, { rau: 0.018, p: [0, -0.5, 0], v: 0.22 });
  B.teil('waffe', G.dode(0.17), F.rindeD, { rau: 0.03, p: [0, -1.05, 0] });          // Wurzelknolle
  for (let i = 0; i < 6; i++) {
    const y = -0.35 - r() * 0.65, a = r() * PI * 2, rad = 0.07 + (-y) * 0.07;
    B.teil('waffe', G.dode(0.035 + r() * 0.03), F.rindeD, { p: [Math.cos(a) * rad, y, Math.sin(a) * rad] });     // Astknoten
  }
  for (let i = 0; i < 3; i++) {
    const y = -0.5 - i * 0.2, a = i * 2.1 + 0.4;
    B.strebe('waffe', [Math.cos(a) * 0.08, y, Math.sin(a) * 0.08], [Math.cos(a) * 0.2, y - 0.08, Math.sin(a) * 0.2], l => G.zyl(0.018, 0.03, l, 4), F.rinde);
  }
  B.teil('waffe', G.ring(0.065, 0.018, 7, 3), F.seil, { p: [0, 0.0, 0], r: [PI / 2, 0, 0] });
}

function steinhammer(B) {
  B.teil('waffe', G.zyl(0.04, 0.05, 1.3, 6), F.holz, { rau: 0.01, p: [0, -0.5, 0], v: 0.18 });
  B.teil('waffe', G.dode(0.21), F.fels, { rau: 0.05, p: [0, -1.15, 0], s: [1.6, 1, 1.05], v: 0.2 });
  B.teil('waffe', G.dode(0.1), F.felsD, { rau: 0.03, p: [0.24, -1.12, 0.05] });
  B.teil('waffe', G.dode(0.07), F.moos, { rau: 0.02, p: [-0.05, -1.0, 0.12], s: [1.4, 0.4, 1] });
  for (let i = 0; i < 3; i++) B.teil('waffe', G.ring(0.06, 0.016, 7, 3), F.seil, { p: [0, -1.0 - i * 0.07, 0], r: [PI / 2, 0.4 * i, 0] });
  B.strebe('waffe', [0.1, -1.0, 0.1], [-0.1, -1.3, -0.1], l => G.box(0.025, l, 0.025), F.seil);
  B.strebe('waffe', [-0.1, -1.0, 0.1], [0.1, -1.3, -0.1], l => G.box(0.025, l, 0.025), F.seil);
  B.teil('waffe', G.zyl(0.055, 0.055, 0.22, 6), F.lederD, { p: [0, -0.02, 0] });
}

function kriegshammer(B) {
  B.teil('waffe', G.zyl(0.045, 0.05, 1.5, 6), F.holz, { rau: 0.008, p: [0, -0.6, 0], v: 0.16 });
  for (let i = 0; i < 4; i++) B.teil('waffe', G.zyl(0.058, 0.058, 0.04, 6), F.eisenD, { p: [0, -0.15 - i * 0.32, 0], glanz: 0.6 });
  B.teil('waffe', G.box(0.52, 0.26, 0.26), F.eisen, { rau: 0.012, p: [0, -1.38, 0], glanz: 0.8, v: 0.1 });
  B.teil('waffe', G.box(0.56, 0.06, 0.3), F.eisenD, { p: [0, -1.27, 0], glanz: 0.7 });
  B.teil('waffe', G.box(0.56, 0.06, 0.3), F.eisenD, { p: [0, -1.49, 0], glanz: 0.7 });
  B.teil('waffe', G.kegel(0.1, 0.3, 4), F.eisenH, { p: [-0.4, -1.38, 0], r: [0, 0, PI / 2], glanz: 0.9 });     // Dorn
  B.teil('waffe', G.box(0.06, 0.3, 0.3), F.eisenH, { p: [0.29, -1.38, 0], glanz: 0.9 });                         // Schlagfläche
  B.teil('waffe', G.kegel(0.05, 0.22, 4), F.eisenH, { p: [0, -1.62, 0], r: [PI, 0, 0], glanz: 0.9 });           // Spitze
  for (const x of [-0.18, 0, 0.18]) for (const zz of [-1, 1]) B.teil('waffe', G.ico(0.022, 0), F.niete, { p: [x, -1.38, zz * 0.135], glanz: 1 });
  B.teil('waffe', G.zyl(0.06, 0.06, 0.26, 6), F.lederD, { p: [0, 0.0, 0] });
}

function genieteteKeule(B) {
  const r = B.r;
  B.teil('waffe', G.zyl(0.06, 0.2, 1.4, 8), F.rindeD, { rau: 0.012, p: [0, -0.62, 0], v: 0.18 });
  B.teil('waffe', G.dode(0.22), F.rindeD, { rau: 0.03, p: [0, -1.32, 0] });
  for (let i = 0; i < 4; i++) {
    const y = -0.55 - i * 0.24, rad = 0.09 + (0.55 + i * 0.24) * 0.075;
    B.teil('waffe', G.zyl(rad + 0.018, rad + 0.018, 0.06, 8), F.eisenD, { p: [0, y, 0], glanz: 0.7, v: 0.08 });
    for (let j = 0; j < 6; j++) {
      const a = j / 6 * PI * 2 + i * 0.5;
      B.teil('waffe', G.ico(0.017, 0), F.niete, { p: [Math.cos(a) * (rad + 0.03), y, Math.sin(a) * (rad + 0.03)], glanz: 1 });
    }
  }
  for (let i = 0; i < 12; i++) {
    const y = -0.8 - r() * 0.55, a = r() * PI * 2, rad = 0.11 + (-y) * 0.075;
    const d = new THREE.Vector3(Math.cos(a), 0.15, Math.sin(a));
    B.strebe('waffe', [d.x * rad * 0.8, y, d.z * rad * 0.8], [d.x * (rad + 0.15), y + 0.03, d.z * (rad + 0.15)], l => G.kegel(0.03, l, 4), F.eisenH, { glanz: 0.9 });
  }
  B.teil('waffe', G.kegel(0.07, 0.25, 5), F.eisenH, { p: [0, -1.58, 0], r: [PI, 0, 0], glanz: 0.9 });
  B.teil('waffe', G.zyl(0.075, 0.075, 0.28, 7), F.lederD, { p: [0, 0.02, 0] });
  for (let i = 0; i < 3; i++) B.teil('waffe', G.kegel(0.025, 0.08, 4), F.zahn, { p: [0.08, -0.25 - i * 0.05, 0.02], r: [0, 0, -PI / 2 - 0.3] }); // Zahnkette
}

/* ================= Die vier Trolle ================= */

function baueHoehle() {
  const c = { k: 1, arm: 1.08, haut: 0x6b7a86, hautD: 0x4d5863, bauch: 0x8e989e, riss: 0x2c3138, auge: 0xffd27a, augeGlow: 1.4 };
  const B = new Bau(7);
  skelett(B, c); koerper(B, c); lendenschurz(B, c); baumkeule(B);
  // ein paar Fellfetzen an den Unterarmen
  for (const [s, sx] of LR) B.teil('ell' + s, G.ring(0.14, 0.03, 8, 3), F.seil, { p: [sx * 0.015, -0.33, 0.04], r: [PI / 2, 0, 0] });
  return { B, c, haltung: 'schleifen' };
}

function baueStein() {
  const c = { k: 1.1, arm: 1.05, haut: 0x6c6a60, hautD: 0x4f4e47, bauch: 0x87847a, riss: 0x2e2c28, auge: 0xffc25a, augeGlow: 1.5 };
  const B = new Bau(19), r = B.r;
  skelett(B, c); koerper(B, c); lendenschurz(B, c, F.fellD, F.lederD); steinhammer(B);
  const brC = [0, 0.45, 0.02], brR = [0.42 * 1.3 * c.k, 0.42 * 1.05, 0.42 * 0.95];
  // Felsige Auswüchse am Rücken mit Moos
  for (let i = 0; i < 11; i++) {
    const d = [(r() - 0.5) * 1.8, 0.2 + r() * 1.0, -(0.5 + r() * 0.8)];
    const g = 0.07 + r() * 0.08;
    B.auf('brust', brC, brR, d, G.dode(g), r() < 0.5 ? F.fels : F.felsD, { rau: 0.025, tiefe: -g * 0.3, s: [1, 1, 1.4] });
    if (r() < 0.7) B.auf('brust', brC, brR, [d[0], d[1] + 0.25, d[2]], G.ico(g * 0.9, 0), r() < 0.5 ? F.moos : F.moosD, { rau: 0.015, tiefe: g * 0.55, s: [1.3, 1.3, 0.45] });
  }
  // Grat auf dem Buckel
  for (let i = 0; i < 4; i++) B.teil('brust', G.kegel(0.07 + r() * 0.03, 0.18 + r() * 0.08, 5), F.felsD, { rau: 0.02, p: [(i - 1.5) * 0.15, 0.92 - Math.abs(i - 1.5) * 0.03, -0.2], r: [-0.5, 0, (i - 1.5) * 0.2] });
  for (let i = 0; i < 7; i++) {
    const a = -1.2 + i * 0.4;
    B.teil('brust', G.ico(0.09 + r() * 0.05, 0), i % 3 ? F.moos : F.moosH, { rau: 0.02, p: [Math.sin(a) * 0.32, 0.76 + r() * 0.04, -0.12 - Math.cos(a) * 0.12 + (r() - 0.5) * 0.1], s: [1.3, 0.45, 1.2], v: 0.25 });
  }
  // Steinplatten an Armen und Beinen
  for (const [s, sx] of LR) {
    for (let i = 0; i < 3; i++) B.teil('schulter' + s, G.dode(0.05 + r() * 0.04), i % 2 ? F.felsH : F.fels, { rau: 0.015, p: [sx * (0.1 + r() * 0.05), -0.12 - i * 0.12, -0.06 + (r() - 0.5) * 0.1] });
    for (let i = 0; i < 3; i++) B.teil('ell' + s, G.dode(0.045 + r() * 0.035), i % 2 ? F.felsH : F.fels, { rau: 0.012, p: [sx * (0.1 + r() * 0.04), -0.12 - i * 0.11, -0.04 + (r() - 0.5) * 0.12] });
    B.teil('knie' + s, G.dode(0.06), F.felsH, { rau: 0.015, p: [0, 0.0, 0.1] });
    B.teil('huefte' + s, G.ico(0.07, 0), F.moosD, { rau: 0.01, p: [sx * 0.1, -0.02, -0.08], s: [1.2, 0.5, 1] });
  }
  // Flechten (helle Flecken) auf der Brust
  for (let i = 0; i < 9; i++) {
    const d = [(r() - 0.5) * 2, (r() - 0.3) * 1.4, 0.4 + r()];
    B.auf('brust', brC, brR, d, G.ico(0.03 + r() * 0.025, 0), r() < 0.5 ? F.flechte : F.flechteG, { tiefe: -0.005, s: [1.3, 1, 0.25], v: 0.1 });
  }
  // Schulterfelsen
  for (const [s, sx] of LR) {
    B.teil('schulter' + s, G.dode(0.15), F.fels, { rau: 0.035, p: [sx * 0.06, 0.13, -0.03], s: [1.1, 0.8, 1.1] });
    B.teil('schulter' + s, G.dode(0.08), F.felsD, { rau: 0.02, p: [sx * 0.13, 0.2, 0.06] });
    B.teil('schulter' + s, G.ico(0.13, 0), F.moosD, { rau: 0.02, p: [sx * 0.05, 0.22, -0.04], s: [1.2, 0.35, 1.1] });
    B.teil('ell' + s, G.dode(0.07), F.felsD, { rau: 0.02, p: [sx * 0.06, -0.05, -0.08] });
    B.teil('huefte' + s, G.dode(0.07), F.fels, { rau: 0.02, p: [sx * 0.12, -0.08, 0.0] });
  }
  B.teil('kopf', G.dode(0.07), F.felsD, { rau: 0.02, p: [0.05, 0.25, -0.04] });
  B.teil('kopf', G.ico(0.06, 0), F.moos, { rau: 0.01, p: [-0.06, 0.24, -0.04], s: [1.3, 0.4, 1] });
  return { B, c, haltung: 'schulter' };
}

function bauePanzer() {
  const c = { k: 1.12, arm: 1.04, haut: 0x5d685e, hautD: 0x434c44, bauch: 0x6e776b, riss: 0x262b26, auge: 0xff8a3a, augeGlow: 2.2 };
  const B = new Bau(31), r = B.r;
  skelett(B, c); koerper(B, c); lendenschurz(B, c, F.lederD, F.leder); kriegshammer(B);
  const gl = { glanz: 0.6, v: 0.12 };
  const niete = (kn, p) => B.teil(kn, G.ico(0.018, 0), F.niete, { p, glanz: 1, v: 0.05 });
  // Brustpanzer aus groben, gebogenen Platten
  for (const sx of [1, -1]) {
    B.teil('brust', G.box(0.34, 0.3, 0.05), F.eisen, { ...gl, rau: 0.012, p: [sx * 0.19 * c.k, 0.55, 0.38], r: [-0.25, sx * 0.4, sx * 0.08] });
    B.teil('brust', G.box(0.36, 0.04, 0.06), F.eisenD, { ...gl, p: [sx * 0.19 * c.k, 0.7, 0.35], r: [-0.25, sx * 0.4, sx * 0.08] });
    for (const [dx, dy] of [[-0.13, 0.11], [0.13, 0.11], [-0.13, -0.11], [0.13, -0.11]]) {
      const a = sx * 0.4; niete('brust', [sx * 0.19 * c.k + Math.cos(a) * dx, 0.55 + dy, 0.41 - Math.sin(a) * dx + dy * 0.25]);
    }
  }
  B.teil('brust', G.bogen(0.5 * c.k, 0.15, 1.8, 7), F.eisenD, { ...gl, rau: 0.01, p: [0, 0.26, -0.03] });
  B.teil('brust', G.bogen(0.49 * c.k, 0.15, 1.7, 7), F.rost, { ...gl, rau: 0.01, p: [0, 0.12, 0.0], r: [0.1, 0, 0] });
  for (let i = 0; i < 5; i++) { const a = -0.8 + i * 0.4; niete('brust', [Math.sin(a) * 0.5 * c.k * 1.03, 0.3, -0.03 + Math.cos(a) * 0.5 * 1.03]); niete('brust', [Math.sin(a) * 0.49 * c.k * 1.03, 0.15, Math.cos(a) * 0.49 * 1.03]); }
  // Rückenplatte und Kettengurte
  B.teil('brust', G.box(0.6, 0.45, 0.06), F.eisenD, { ...gl, rau: 0.015, p: [0, 0.42, -0.42], r: [0.15, 0, 0] });
  for (const [x, y] of [[-0.25, 0.6], [0.25, 0.6], [-0.25, 0.25], [0.25, 0.25]]) niete('brust', [x, y, -0.46 + (y - 0.42) * 0.15]);
  // Kette quer über die Brust (liegt auf der Oberfläche)
  const brC = [0, 0.42, 0.02], brR = [0.42 * 1.25 * c.k + 0.03, 0.42 + 0.03, 0.42 * 0.9 + 0.05];
  for (let i = 0; i < 14; i++) {
    const t = i / 13, d = [0.75 - t * 1.5, 0.75 - t * 1.25, 0.75 + Math.sin(t * PI) * 0.5];
    B.auf('brust', brC, brR, d, G.ring(0.035, 0.012, 6, 3), F.kette, { dreh: i % 2 ? 0.7 : 0.7 + PI / 2, glanz: 0.8 });
  }
  // Halsring
  B.teil('brust', G.ring(0.2, 0.05, 10, 4), F.eisenD, { ...gl, p: [0, 0.6, 0.24], r: [PI / 2 - 0.55, 0, 0] });
  for (let i = 0; i < 6; i++) { const a = i / 6 * PI * 2; niete('brust', [Math.cos(a) * 0.2, 0.6 + Math.sin(a) * 0.06, 0.24 + Math.sin(a) * 0.15]); }
  // Schulterplatten mit Dornen
  for (const [s, sx] of LR) {
    B.teil('schulter' + s, G.schale(0.25, 7, 0.5), F.eisen, { ...gl, rau: 0.01, p: [sx * 0.03, 0.02, 0], r: [0, 0, -sx * 0.35], s: [1.05, 0.7, 1.05] });
    B.teil('schulter' + s, G.bogen(0.25, 0.1, 3.0, 7), F.eisenD, { ...gl, p: [sx * 0.07, -0.1, 0], r: [0, sx * PI / 2, -sx * 0.4] });
    B.teil('schulter' + s, G.kegel(0.04, 0.2, 4), F.eisenH, { p: [sx * 0.12, 0.2, 0], r: [0, 0, -sx * 0.6], glanz: 0.9 });
    for (let i = 0; i < 3; i++) niete('schulter' + s, [sx * (0.04 + i * 0.07), 0.14 - i * 0.05, 0.2]);
    // Armschienen und Beinschienen
    B.teil('ell' + s, G.zyl(0.165, 0.18, 0.26, 7), F.eisenD, { ...gl, rau: 0.008, p: [sx * 0.012, -0.3, 0.035] });
    niete('ell' + s, [sx * 0.012, -0.3, 0.21]); niete('ell' + s, [sx * 0.012 + sx * 0.17, -0.3, 0.035]);
    B.teil('knie' + s, G.schale(0.13, 6, 0.5), F.eisen, { ...gl, p: [0, 0, 0.05], r: [PI / 2, 0, 0] });
    B.teil('knie' + s, G.bogen(0.14, 0.18, 2.4, 6), F.eisenD, { ...gl, p: [-sx * 0.015, -0.13, 0.0] });
    niete('knie' + s, [0, 0.0, 0.18]);
    B.teil('huefte' + s, G.bogen(0.2, 0.16, 2.2, 6), F.rost, { ...gl, p: [sx * 0.03, -0.06, 0.0], r: [0, 0, sx * 0.1] });
  }
  // Helm mit Sehschlitz: Haube oben, Gesichtsplatte unten, dazwischen dunkler Spalt
  B.teil('kopf', G.schale(0.2, 8, 0.5), F.eisen, { ...gl, rau: 0.008, p: [0, 0.155, 0.01], s: [1.08, 0.85, 1.12] });
  B.teil('kopf', G.zyl(0.215, 0.215, 0.05, 8), F.eisenD, { ...gl, p: [0, 0.155, 0.01], s: [1.04, 1, 1.08] });
  B.teil('kopf', G.box(0.3, 0.1, 0.06), F.eisen, { ...gl, rau: 0.006, p: [0, 0.07, 0.205] });                   // Gesichtsplatte
  B.teil('kopf', G.box(0.04, 0.16, 0.05), F.eisenD, { ...gl, p: [0, 0.2, 0.225] });                           // Nasenschiene
  B.teil('kopf', G.box(0.28, 0.035, 0.03), F.schwarz, { p: [0, 0.128, 0.19], v: 0 });                          // Sehschlitz
  B.teil('kopf', G.kegel(0.05, 0.22, 4), F.eisenH, { p: [0, 0.37, -0.02], r: [-0.3, 0, 0], glanz: 0.9 });       // Helmdorn
  for (const sx of [1, -1]) { niete('kopf', [sx * 0.12, 0.07, 0.24]); niete('kopf', [sx * 0.2, 0.16, 0.06]); }
  // Kette um den Hals zum Halsring
  for (let i = 0; i < 6; i++) B.teil('brust', G.ring(0.03, 0.01, 6, 3), F.kette, { p: [0.1 - i * 0.04, 0.46 - i * 0.035, 0.42], r: [0, i % 2 ? PI / 2 : 0, 0.4], glanz: 0.8 });
  return { B, c, haltung: 'schulter' };
}

function baueHaeuptling() {
  const c = { k: 1.16, arm: 1.07, haut: 0x56606c, hautD: 0x3d4550, bauch: 0x6b7480, riss: 0x22262c, auge: 0xff3a1a, augeGlow: 4.0 };
  const B = new Bau(53), r = B.r;
  skelett(B, c); koerper(B, c); lendenschurz(B, c, F.fellD, F.fell); genieteteKeule(B);
  const brC = [0, 0.45, 0.02], brR = [0.42 * 1.3 * c.k, 0.42 * 1.05, 0.42 * 0.95];
  // Rote Kriegsbemalung: Streifen auf Brust, Armen, Gesicht
  for (let i = 0; i < 3; i++) for (const sx of [1, -1]) {
    B.auf('brust', brC, brR, [sx * (0.5 + i * 0.15), 0.1 - i * 0.2, 0.8], G.box(0.2, 0.04, 0.014), F.rotbem, { dreh: sx * (0.5 + i * 0.1), tiefe: 0.004, v: 0.1 });
  }
  B.auf('brust', brC, brR, [0, -0.25, 1], G.box(0.05, 0.3, 0.012), F.rotbem, { tiefe: -0.002, v: 0.1 });
  // Wanst: drei Krallenstreifen
  const waC = [0, 0.1, 0.13], waR = [0.33 * 1.15 * c.k, 0.33 * 0.95, 0.33];
  for (let i = 0; i < 3; i++) B.auf('brust', waC, waR, [-0.35 + i * 0.35, 0.25 - Math.abs(i - 1) * 0.08, 1], G.box(0.035, 0.24, 0.014), F.rotbem, { dreh: 0.35, tiefe: 0.002, v: 0.1 });
  for (const [s, sx] of LR) {
    for (let i = 0; i < 2; i++) B.teil('schulter' + s, G.ring(0.155, 0.02, 8, 3), F.rotbem, { p: [sx * 0.03, -0.18 - i * 0.07, 0.025], r: [PI / 2, 0, sx * 0.1] });
    B.teil('kopf', G.box(0.02, 0.1, 0.012), F.rotbem, { p: [sx * 0.07, 0.09, 0.18], r: [0, 0, sx * 0.2] });
    B.teil('kopf', G.box(0.02, 0.07, 0.012), F.rotbem, { p: [sx * 0.11, 0.08, 0.15], r: [0, sx * 0.5, sx * 0.2] });
    // Knochen-Armreif mit Zähnen
    B.teil('ell' + s, G.ring(0.16, 0.025, 8, 3), F.knochen, { p: [sx * 0.015, -0.36, 0.04], r: [PI / 2, 0, 0] });
    for (let i = 0; i < 6; i++) { const a = i / 6 * PI * 2; B.teil('ell' + s, G.kegel(0.016, 0.06, 3), F.zahn, { p: [sx * 0.015 + Math.cos(a) * 0.17, -0.38, 0.04 + Math.sin(a) * 0.17], r: [PI, 0, 0] }); }
    // Schulterschmuck: Knochenplatte mit Schädel-ähnlicher Kugel
    B.teil('schulter' + s, G.ico(0.09, 0), F.knochen, { rau: 0.01, p: [sx * 0.08, 0.16, 0.02], s: [1, 0.85, 1.1] });
    for (let i = 0; i < 3; i++) B.teil('schulter' + s, G.kegel(0.025, 0.16, 4), F.zahn, { p: [sx * (0.0 + i * 0.07), 0.2, -0.05 + i * 0.02], r: [0, 0, -sx * (0.25 + i * 0.2)] });
  }
  // Halskette aus Knochen und Zähnen
  for (let i = 0; i < 13; i++) {
    const a = -1.2 + i * (2.4 / 12), p = [Math.sin(a) * 0.36 * c.k, 0.66 - Math.cos(a) * 0.18, 0.22 + Math.cos(a) * 0.24];
    if (i % 2) B.teil('brust', G.kegel(0.028, 0.13, 4), F.zahn, { p: [p[0], p[1] - 0.05, p[2] + 0.02], r: [PI - 0.3, 0, -a * 0.4] });
    else B.teil('brust', G.box(0.04, 0.09, 0.035), F.knochen, { p, r: [0.3, 0, -a * 0.5] });
  }
  B.teil('brust', G.ico(0.07, 0), F.knochen, { rau: 0.01, p: [0, 0.42, 0.47], s: [1, 1.1, 0.8] });                 // Schädel-Anhänger
  B.teil('brust', G.box(0.06, 0.02, 0.02), F.schwarz, { p: [0, 0.43, 0.53], v: 0 });
  // Fellumhang über Schultern und Rücken
  B.teil('brust', new THREE.CylinderGeometry(0.6 * c.k, 0.46 * c.k, 1.0, 9, 1, true, -1.45, 2.9), F.fell, { rau: 0.03, p: [0, 0.22, -0.02], r: [PI, 0, 0], s: [1, 1, 0.85], v: 0.25 });
  for (let i = 0; i < 8; i++) { const a = -1.35 + i * (2.7 / 7); B.teil('brust', G.ico(0.13, 0), i % 2 ? F.fellH : F.fell, { rau: 0.03, p: [Math.sin(a) * 0.45 * c.k, 0.7, -0.05 - Math.cos(a) * 0.36], s: [1.2, 0.8, 1.1], v: 0.3 }); } // Fellkragen
  for (let i = 0; i < 9; i++) { const a = -1.3 + i * 0.325; B.teil('brust', G.kegel(0.07, 0.18 + r() * 0.12, 4), F.fell, { p: [Math.sin(a) * 0.6 * c.k, -0.33, -0.02 - Math.cos(a) * 0.51], r: [PI, 0, 0], v: 0.25 }); }
  // Eiserne Zackenkrone
  B.teil('kopf', G.zyl(0.17, 0.165, 0.06, 8), F.eisenD, { glanz: 0.6, p: [0, 0.23, 0.0], s: [1.1, 1, 1.15] });
  for (let i = 0; i < 8; i++) {
    const a = i / 8 * PI * 2, h = i % 2 ? 0.1 : 0.17;
    B.teil('kopf', G.kegel(0.035, h, 4), F.eisen, { p: [Math.sin(a) * 0.185, 0.27 + h / 2, Math.cos(a) * 0.19], r: [Math.cos(a) * 0.25, 0, -Math.sin(a) * 0.25], glanz: 0.8 });
  }
  B.teil('kopf', G.okta(0.03), 0xc03020, { p: [0, 0.24, 0.2], glow: 1.0 });                                      // roter Stein
  // Ohrringe
  for (const sx of [1, -1]) B.teil('kopf', G.ring(0.03, 0.008, 6, 3), F.knochen, { p: [sx * 0.2, 0.08, -0.02], r: [0, PI / 2, 0] });
  // Schädel am Gürtel
  B.teil('becken', G.ico(0.07, 0), F.knochen, { rau: 0.008, p: [0.28, -0.05, 0.26] });
  B.teil('becken', G.box(0.07, 0.015, 0.02), F.schwarz, { p: [0.28, -0.04, 0.33], v: 0 });
  return { B, c, haltung: 'schulter' };
}

/* ================= Typen & Vorlagen ================= */

const TYPEN = {
  troll_hoehle: { name: 'Höhlentroll', hoehe: 1.9, bau: baueHoehle, tempo: 0.65 },
  troll_stein: { name: 'Steintroll', hoehe: 2.1, bau: baueStein, tempo: 0.55 },
  troll_panzer: { name: 'Panzertroll', hoehe: 2.3, bau: bauePanzer, tempo: 0.5 },
  troll_haeuptling: { name: 'Trollhäuptling', hoehe: 2.6, bau: baueHaeuptling, tempo: 0.45 },
};
export const TROLL_IDS = Object.keys(TYPEN);

const vorlagen = new Map();
function vorlage(id) {
  if (!vorlagen.has(id)) {
    const t = TYPEN[id];
    const { B, c, haltung } = t.bau();
    const f = B.fertig();
    // Ruhehaltung ist geduckt: die gemessene Höhe stimmt etwa mit der aufrechten Figur überein
    f.skala = t.hoehe / (f.maxY * 0.97);
    f.c = c; f.haltung = haltung; f.typ = t;
    vorlagen.set(id, f);
  }
  return vorlagen.get(id);
}

/* ================= Troll erzeugen & animieren ================= */

export function erzeugeTroll(id) {
  if (!TYPEN[id]) id = 'troll_hoehle';
  const v = vorlage(id), S = v.skala, typ = v.typ;
  const bones = v.knochen.map(k => { const b = new THREE.Bone(); b.name = k.name; b.position.fromArray(k.rel); return b; });
  v.knochen.forEach((k, i) => { if (k.eltern >= 0) bones[k.eltern].add(bones[i]); });
  const K = {}; bones.forEach(b => { K[b.name] = b; });
  const material = neuesMaterial();
  const mesh = new THREE.SkinnedMesh(v.geo, material);
  mesh.add(bones[0]);
  mesh.bind(new THREE.Skeleton(bones, v.inverse.slice()), new THREE.Matrix4());
  mesh.scale.setScalar(S);
  mesh.castShadow = true; mesh.receiveShadow = true;
  mesh.frustumCulled = false;
  const gruppe = new THREE.Group();
  gruppe.add(mesh);
  gruppe.name = typ.name;
  gruppe.userData.gegner = id;

  const BEIN = 0.52;                          // Hüfte → Knöchel (Rohmaß)
  const A = 0.36;                             // Schwungweite der Beine
  const schulter = v.haltung === 'schulter';
  const zuf = Math.random();
  const st = { phase: zuf, t: zuf * 10, modus: 'laufen', trefferT: 9, sterbT: -1, jubelT: 0, lauf: 1, transparent: false };

  function grund() {
    for (let i = 0; i < bones.length; i++) { bones[i].rotation.set(0, 0, 0); bones[i].position.fromArray(v.knochen[i].rel); }
    K.brust.rotation.x = 0.22; K.kopf.rotation.x = -0.3;
    K.schulterL.rotation.z = 0.12; K.schulterR.rotation.z = -0.12;
    K.ellL.rotation.x = -0.25; K.ellR.rotation.x = -0.25;
    K.handL.rotation.x = -0.1; K.handR.rotation.x = -0.1;
    K.huefteL.rotation.z = 0.04; K.huefteR.rotation.z = -0.04;
  }

  // Waffenhaltung beim Laufen; w = Gewicht (0..1)
  function waffeHalten(w, phi) {
    if (schulter) {
      K.schulterR.rotation.x += (-0.55 + Math.sin(phi) * 0.04) * w;
      K.schulterR.rotation.z += 0.25 * w;
      K.ellR.rotation.x += (-1.85 + Math.sin(phi * 2) * 0.05) * w;
      K.ellR.rotation.z += -0.2 * w;
      const gesamt = K.schulterR.rotation.x + K.ellR.rotation.x + K.handR.rotation.x;
      K.waffe.rotation.x = (2.2 - gesamt) * w;
      K.waffe.rotation.z = -0.25 * w;
    } else {
      // Keule schleift hinterher: Winkel so, dass das dicke Ende knapp über dem Boden bleibt
      const gesamt = K.schulterR.rotation.x + K.ellR.rotation.x + K.handR.rotation.x;
      K.waffe.rotation.x = (1.18 - gesamt + Math.sin(phi) * 0.04) * w;
      K.waffe.rotation.z = 0.1 * w;
    }
  }

  function laufen(dt, tempo, w) {
    // Schrittlänge ≈ 2·Beinlänge·sin(A) je Schritt, zwei Schritte pro Zyklus → Füße rutschen nicht
    const schritt = 2 * BEIN * S * Math.sin(A) * 0.9;   // 0,9: Kniebeuge verkürzt den Schritt (am Laufband gemessen)
    st.phase += dt * (tempo > 0.01 ? tempo / (2 * schritt) : 0);
    const phi = st.phase * PI * 2, sp = Math.sin(phi), cp = Math.cos(phi);
    for (const [s, sgn] of LR) {
      const p = s === 'L' ? phi : phi + PI, sn = Math.sin(p), cn = Math.cos(p);
      const lift = Math.pow(Math.max(0, cn), 1.3);
      const th = -A * sn - lift * 0.3;
      const kn = 0.12 + lift * 0.75;
      K['huefte' + s].rotation.x += th * w;
      K['knie' + s].rotation.x += kn * w;
      K['fuss' + s].rotation.x += (-(th + kn) - K.becken.rotation.x) * w;
    }
    // Schwerer Stampfschritt: tief beim Aufsetzen, Gewicht auf das Standbein
    const stampf = Math.abs(sp);
    K.becken.position.y -= (0.045 * stampf + 0.025 * Math.pow(stampf, 6)) * w;
    K.becken.position.x += 0.035 * cp * w;
    K.becken.rotation.z += 0.07 * cp * w;
    K.becken.rotation.y += 0.1 * sp * w;
    K.brust.rotation.z -= 0.09 * cp * w;
    K.brust.rotation.y -= 0.16 * sp * w;
    K.brust.rotation.x += 0.04 * stampf * w;
    K.kopf.rotation.z += 0.05 * cp * w;
    K.kopf.rotation.y += 0.08 * sp * w;
    K.kiefer.rotation.x += (0.08 + 0.05 * Math.sin(st.t * 1.7)) * w;
    // Arme schwingen gegengleich, lange Arme pendeln nach
    K.schulterL.rotation.x += 0.38 * sp * w;
    K.ellL.rotation.x += (-0.2 - 0.15 * Math.max(0, sp)) * w;
    K.schulterL.rotation.z += 0.06 * stampf * w;
    if (!schulter) {
      K.schulterR.rotation.x += -0.22 * sp * w;
      K.ellR.rotation.x += -0.12 * w;
    }
    waffeHalten(w, phi);
  }

  function treffer(h) {
    if (h <= 0) return;
    K.brust.rotation.x -= 0.32 * h;
    K.kopf.rotation.x -= 0.35 * h;
    K.kiefer.rotation.x += 0.35 * h;
    K.becken.position.z -= 0.07 * h;
    K.becken.rotation.x -= 0.08 * h;
    K.schulterL.rotation.z += 0.35 * h;
    K.schulterL.rotation.x -= 0.25 * h;
  }

  function sterben(t) {
    const k1 = glatt(0.0, 0.35, t) * (1 - glatt(0.35, 0.9, t));       // Aufbäumen
    const knie = glatt(0.45, 1.05, t);                                 // in die Knie
    const fall = Math.pow(glatt(1.0, 1.75, t), 1.6);                   // vornüber
    const prall = Math.sin(glatt(1.7, 2.05, t) * PI) * 0.12;           // Aufprall
    K.brust.rotation.x += -0.4 * k1 + 0.15 * knie + 0.55 * fall - prall;
    K.kopf.rotation.x += -0.5 * k1 + 0.2 * knie + 0.3 * fall;
    K.kiefer.rotation.x += 0.5 * k1 + 0.2 * knie;
    K.schulterL.rotation.z += 0.4 * k1; K.schulterR.rotation.z -= 0.4 * k1;
    // Knien: Oberschenkel leicht vor, Unterschenkel flach nach hinten
    const bk = 0.55 * fall;                                            // Becken kippt mit
    K.becken.rotation.x += bk;
    for (const s of ['L', 'R']) {
      K['huefte' + s].rotation.x += -0.35 * knie - bk;
      K['knie' + s].rotation.x += 1.55 * knie;
      K['fuss' + s].rotation.x += -0.4 * knie;
    }
    K.becken.position.y -= 0.25 * knie + 0.08 * fall;
    K.becken.position.z += 0.06 * knie;
    // Arme fallen nach vorn, Waffe entgleitet
    K.schulterL.rotation.x += -0.6 * knie - 1.4 * fall;
    K.schulterR.rotation.x += -0.6 * knie - 1.2 * fall;
    K.schulterL.rotation.z += 0.3 * fall; K.schulterR.rotation.z -= 0.3 * fall;
    K.ellL.rotation.x += 0.3 * fall; K.ellR.rotation.x += 0.3 * fall;
    K.waffe.rotation.x = (schulter ? 1.2 : 1.0) * (1 - knie) + 1.6 * knie;
    K.waffe.rotation.z = 0.4 * knie;
    // ganz nach vorn kippen und in den Boden sinken
    K.wurzel.rotation.x = 0.55 * fall;
    K.wurzel.position.z = 0.12 * fall;
    K.wurzel.position.y = -0.1 * fall - 0.7 * glatt(2.4, 3.5, t);
    const sicht = 1 - glatt(2.5, 3.5, t);
    if (sicht < 1 && !st.transparent) { material.transparent = true; material.depthWrite = false; material.needsUpdate = true; st.transparent = true; }
    material.opacity = sicht;
    return t > 3.6;
  }

  function jubeln(t) {
    const ph = t * PI * 2 / 1.4, schlag = Math.max(0, Math.sin(ph * 2));
    const rein = glatt(0, 0.35, t);
    K.brust.rotation.x -= 0.32 * rein;
    K.kopf.rotation.x -= (0.45 + 0.1 * Math.sin(ph)) * rein;
    K.kiefer.rotation.x += (0.45 + 0.12 * Math.sin(ph * 3)) * rein;          // brüllen
    K.schulterR.rotation.x += (-2.6 + 0.2 * Math.sin(ph)) * rein;            // Waffe hoch
    K.schulterR.rotation.z += -0.3 * rein;
    K.ellR.rotation.x += (-0.25 + 0.3 * Math.sin(ph)) * rein;
    K.waffe.rotation.x = (0.3 + 0.2 * Math.sin(ph)) * rein;
    K.schulterL.rotation.x += (-0.95 - 0.25 * schlag) * rein;               // auf die Brust schlagen
    K.schulterL.rotation.z += (-0.15) * rein;
    K.schulterL.rotation.y += -0.6 * rein;
    K.ellL.rotation.x += (-1.6 + 0.35 * schlag) * rein;
    K.becken.position.y -= 0.04 * schlag * rein;
    K.brust.rotation.y += 0.08 * Math.sin(ph) * rein;
    for (const s of ['L', 'R']) { K['huefte' + s].rotation.x -= 0.12 * schlag * rein; K['knie' + s].rotation.x += 0.24 * schlag * rein; K['fuss' + s].rotation.x -= 0.12 * schlag * rein; }
  }

  const rot = new THREE.Color(0.85, 0.04, 0.02);
  return {
    gruppe,
    hoehe: typ.hoehe + 0.1,
    update(dt, z = {}) {
      dt = Math.min(dt, 0.1);
      st.t += dt;
      const modus = z.modus || 'laufen';
      if (modus !== st.modus) {
        if (modus === 'treffer') st.trefferT = 0;
        if (modus === 'sterben' && st.sterbT < 0) st.sterbT = 0;
        if (modus === 'jubeln') st.jubelT = 0;
        st.modus = modus;
      }
      grund();
      const atem = Math.sin(st.t * 1.5);
      K.brust.position.y += 0.008 * atem; K.brust.rotation.x += 0.015 * atem;
      st.trefferT += dt;
      let fertig = false;
      if (st.sterbT >= 0) {
        st.sterbT += dt;
        st.lauf = Math.max(0, st.lauf - dt * 4);
        if (st.lauf > 0) laufen(dt * 0.5, (z.tempo ?? typ.tempo) * 0.5, st.lauf);
        fertig = sterben(st.sterbT);
      } else if (modus === 'jubeln') {
        st.jubelT += dt;
        st.lauf = Math.max(0, st.lauf - dt * 3);
        if (st.lauf > 0) laufen(dt, 0, st.lauf);
        jubeln(st.jubelT);
      } else {
        st.lauf = Math.min(1, st.lauf + dt * 3);
        laufen(dt, z.tempo ?? typ.tempo, st.lauf);
      }
      const h = st.trefferT < 0.45 ? Math.sin(klemm(st.trefferT / 0.45) * PI) * (1 - st.trefferT / 0.45 * 0.5) : 0;
      treffer(h);
      const blitz = st.trefferT < 0.3 ? 1 - st.trefferT / 0.3 : 0;
      material.emissive.copy(rot).multiplyScalar(blitz * blitz * 0.4);
      return fertig;
    },
  };
}
