// Grenzwacht – Zwergen-Schützen (Stufe I–III) mit schwerer Armbrust.
// Eigene Entwürfe: Bergmann-Schütze, Klingenwacht, Runenmeister.
// Aufbau je Figur: 8 Meshes (Körper, Kopf, 2× Oberarm, 2× Unterarm, Armbrust, Sehne+Bolzen) mit EINEM
// gemeinsamen Material (Vertex-Farben + je Vertex Metall/Rauheit/Leuchten). Geometrien je Stufe gecacht.
// Arme folgen der Armbrust über eine Zwei-Gelenk-IK, damit die Hände sicher an Griff, Sehne und Bolzen liegen.
import * as THREE from 'three';
import { mergeGeometries } from '../vendor/three/addons/utils/BufferGeometryUtils.js';

/* ---------------- Material: Vertex-Farbe + Eigenschaften (metall, rau, leuchten, pulsieren) ---------------- */
const PULS = { value: 1 };
let MATERIAL = null;
function material() {
  if (MATERIAL) return MATERIAL;
  const m = new THREE.MeshStandardMaterial({ vertexColors: true, flatShading: true, roughness: 0.8, metalness: 0 });
  m.onBeforeCompile = sh => {
    sh.uniforms.uZwergPuls = PULS;
    sh.vertexShader = sh.vertexShader
      .replace('#include <common>', '#include <common>\nattribute vec4 eig;\nvarying vec4 vEig;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvEig = eig;');
    sh.fragmentShader = sh.fragmentShader
      .replace('#include <common>', '#include <common>\nuniform float uZwergPuls;\nvarying vec4 vEig;')
      .replace('#include <roughnessmap_fragment>', '#include <roughnessmap_fragment>\nroughnessFactor = vEig.y;')
      .replace('#include <metalnessmap_fragment>', '#include <metalnessmap_fragment>\nmetalnessFactor = vEig.x;')
      .replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\ntotalEmissiveRadiance += diffuseColor.rgb * (vEig.z + vEig.w * uZwergPuls);');
  };
  m.customProgramCacheKey = () => 'zwerg-eig';
  return (MATERIAL = m);
}

/* ---------------- Oberflächen ---------------- */
// [farbe, metall, rauheit, leuchten, pulsieren]
const S = (c, m = 0, r = 0.85, l = 0, p = 0) => ({ c: new THREE.Color(c), m, r, l, p });
const F = {
  haut: S(0xd29a74), hautD: S(0xb07656), nase: S(0xc98463), auge: S(0x1a1410, 0, 0.4), augW: S(0xe8e0d0, 0, 0.5),
  leder: S(0x6b4428), lederD: S(0x4a2e1a), lederH: S(0x8a5a34), wolle: S(0x6d6450), wolleD: S(0x4e4838),
  hose: S(0x5a4a3a), hoseD: S(0x3e3328), stiefel: S(0x3a2618), sohle: S(0x1f150e),
  holz: S(0x8a5a30), holzD: S(0x5a3a1e), holzH: S(0xa8743e), dunkelholz: S(0x3c2414), seil: S(0xc8b58c),
  eisen: S(0x4a4b50, 0.55, 0.45), stahl: S(0x9aa0a8, 0.6, 0.32), stahlD: S(0x6a7078, 0.6, 0.4),
  kette: S(0x7d8188, 0.5, 0.55), kette2: S(0x5f636a, 0.5, 0.6),
  messing: S(0xc89a40, 0.65, 0.3), gold: S(0xe0b040, 0.7, 0.25), bronze: S(0xa8703a, 0.6, 0.35),
  blau: S(0x2c3f66), blauD: S(0x1e2b48), rot: S(0x7a1e22), rotD: S(0x561418), rotH: S(0x9a2a2a),
  lampe: S(0xffd27a, 0, 0.3, 2.2, 0), lampeR: S(0xffb050, 0, 0.3, 0.9, 0),
  rune: S(0x6ad8ff, 0, 0.3, 0.9, 1.8), runeH: S(0xa8f0ff, 0, 0.3, 1.3, 2.0),
  feder: S(0xe8e0cc), federR: S(0xa03028), federB: S(0x2a3a5a),
};

/* ---------------- Baukasten für zusammengeführte Teile ---------------- */
const _m = new THREE.Matrix4(), _q = new THREE.Quaternion(), _e = new THREE.Euler(), _v = new THREE.Vector3(), _s = new THREE.Vector3();
class Teil {
  constructor() { this.geos = []; }
  // geo wird verbraucht; pos [x,y,z], rot [x,y,z], sk [x,y,z] oder Zahl
  add(geo, f, pos = [0, 0, 0], rot = [0, 0, 0], sk = 1) {
    let g = geo.index ? geo.toNonIndexed() : geo;
    g.deleteAttribute('uv'); g.deleteAttribute('normal');
    _e.set(rot[0], rot[1], rot[2]); _q.setFromEuler(_e);
    if (typeof sk === 'number') _s.set(sk, sk, sk); else _s.set(sk[0], sk[1], sk[2]);
    _m.compose(_v.set(pos[0], pos[1], pos[2]), _q, _s);
    g.applyMatrix4(_m);
    const n = g.attributes.position.count, col = new Float32Array(n * 3), eig = new Float32Array(n * 4);
    for (let i = 0; i < n; i++) { col[i * 3] = f.c.r; col[i * 3 + 1] = f.c.g; col[i * 3 + 2] = f.c.b; eig[i * 4] = f.m; eig[i * 4 + 1] = f.r; eig[i * 4 + 2] = f.l; eig[i * 4 + 3] = f.p; }
    g.setAttribute('color', new THREE.BufferAttribute(col, 3));
    g.setAttribute('eig', new THREE.BufferAttribute(eig, 4));
    this.geos.push(g);
    return this;
  }
  box(w, h, d, f, pos, rot, sk) { return this.add(new THREE.BoxGeometry(w, h, d), f, pos, rot, sk); }
  cyl(rt, rb, h, seg, f, pos, rot, sk) { return this.add(new THREE.CylinderGeometry(rt, rb, h, seg), f, pos, rot, sk); }
  kugel(r, f, pos, sk = 1, det = 1, rot) { return this.add(new THREE.IcosahedronGeometry(r, det), f, pos, rot, sk); }
  kegel(r, h, seg, f, pos, rot, sk) { return this.add(new THREE.ConeGeometry(r, h, seg), f, pos, rot, sk); }
  ring(r, t, f, pos, rot, sk, seg = 10) { return this.add(new THREE.TorusGeometry(r, t, 3, seg), f, pos, rot, sk); }
  halbkugel(r, f, pos, sk = 1, rot, seg = 8, bis = Math.PI / 2) { return this.add(new THREE.SphereGeometry(r, seg, 4, 0, Math.PI * 2, 0, bis), f, pos, rot, sk); }
  // Balken zwischen zwei Punkten (quadratischer Querschnitt t)
  balken(a, b, t, f, seg = 0) {
    const A = new THREE.Vector3(...a), B = new THREE.Vector3(...b), d = B.clone().sub(A), L = d.length();
    let g = seg ? new THREE.CylinderGeometry(t, t, L, seg) : new THREE.BoxGeometry(t, L, t);
    g = g.toNonIndexed();
    const q = new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), d.normalize());
    g.applyMatrix4(new THREE.Matrix4().compose(A.clone().lerp(B, 0.5), q, new THREE.Vector3(1, 1, 1)));
    return this.add(g, f);
  }
  geo() { const g = mergeGeometries(this.geos, false); g.computeBoundingSphere(); g.computeBoundingBox(); return g; }
}

/* ---------------- Maße ---------------- */
const SCHULTER = [0.142, 0.415, -0.005];   // rechte Schulter im Körperraum (links gespiegelt)
const HALS = [0, 0.448, 0.012];
const OA = 0.122, UA = 0.146;              // Oberarm, Unterarm bis Handmitte
const LATCH_Z = 0, SEHNE_LOSE_Z = 0.152, SPITZE_Z = 0.228;

/* ---------------- Körper (Beine, Rumpf, Gürtel, Panzer, Umhang, Bolzentasche) ---------------- */
function baueKoerper(st) {
  const t = new Teil();
  // Stiefel – schwer, breite Kappe
  for (const sx of [-1, 1]) {
    const x = sx * 0.068;
    t.box(0.082, 0.022, 0.135, F.sohle, [x, 0.011, 0.018]);
    t.box(0.078, 0.05, 0.11, st === 1 ? F.stiefel : F.lederD, [x, 0.045, 0.012]);
    t.add(new THREE.CylinderGeometry(0.039, 0.039, 0.078, 8, 1, false, -Math.PI / 2, Math.PI), st === 1 ? F.stiefel : F.lederD, [x, 0.043, 0.067], [Math.PI / 2, 0, 0], [1, 1, 0.75]);
    t.cyl(0.047, 0.042, 0.06, 8, st === 1 ? F.stiefel : F.lederD, [x, 0.095, -0.002]);
    t.cyl(0.05, 0.05, 0.018, 8, st === 1 ? F.lederH : F.leder, [x, 0.126, -0.002]);   // Stulpe
    if (st >= 2) { // Stahlkappen und Beinschienen
      t.add(new THREE.SphereGeometry(0.041, 8, 3, 0, Math.PI * 2, 0, Math.PI / 2), st === 3 ? F.stahl : F.stahlD, [x, 0.05, 0.075], [Math.PI / 2.4, 0, 0], [1, 0.9, 0.8]);
      t.box(0.06, 0.07, 0.02, st === 3 ? F.stahl : F.stahlD, [x, 0.1, 0.045], [-0.1, 0, 0]);
      if (st === 3) t.box(0.062, 0.008, 0.024, F.gold, [x, 0.136, 0.046]);
    } else {
      t.box(0.03, 0.012, 0.012, F.eisen, [x, 0.06, 0.071]); // Schnalle
    }
  }
  // Beine (kurz, kräftig)
  for (const sx of [-1, 1]) {
    t.cyl(0.05, 0.044, 0.085, 8, F.hose, [sx * 0.066, 0.165, 0], [0, 0, sx * 0.06]);
    t.kugel(0.056, F.hose, [sx * 0.06, 0.205, 0], [1, 0.8, 0.95]);
  }
  // Rumpf: Fass mit Bauch
  const rumpfF = st === 1 ? F.wolle : st === 2 ? F.kette : F.kette;
  t.cyl(0.152, 0.13, 0.205, 10, rumpfF, [0, 0.318, 0], [0, 0, 0], [1, 1, 0.78]);
  t.kugel(0.13, rumpfF, [0, 0.29, 0.03], [1.05, 0.95, 0.85]);
  t.cyl(0.13, 0.152, 0.04, 10, rumpfF, [0, 0.432, 0], [0, 0, 0], [1, 1, 0.78]);
  t.kugel(0.08, rumpfF, [0, 0.43, -0.03], [1.6, 0.6, 1.1]);
  // Hüfte / Becken
  t.cyl(0.135, 0.125, 0.06, 10, st === 1 ? F.hoseD : F.kette2, [0, 0.215, 0], [0, 0, 0], [1, 1, 0.8]);

  if (st === 1) {
    // Hemd-Saum, Lederschürze mit Tasche, Hosenträger
    t.cyl(0.157, 0.157, 0.02, 10, F.wolleD, [0, 0.42, 0], [0, 0, 0], [1, 1, 0.78]);
    t.box(0.17, 0.2, 0.014, F.leder, [0, 0.23, 0.128], [-0.06, 0, 0]);
    t.box(0.17, 0.012, 0.016, F.lederD, [0, 0.133, 0.135], [-0.06, 0, 0]);
    t.box(0.08, 0.05, 0.012, F.lederH, [0.03, 0.2, 0.139], [-0.06, 0, 0]);
    t.box(0.08, 0.006, 0.014, F.lederD, [0.03, 0.225, 0.14], [-0.06, 0, 0]);
    for (const sx of [-1, 1]) t.box(0.022, 0.2, 0.012, F.lederD, [sx * 0.06, 0.34, 0.1], [-0.25, 0, sx * -0.08]);
    for (const sx of [-1, 1]) t.box(0.022, 0.2, 0.012, F.lederD, [sx * 0.06, 0.34, -0.1], [0.2, 0, sx * -0.08]);
    // Flicken
    t.box(0.04, 0.04, 0.01, F.wolleD, [-0.11, 0.33, 0.083], [0, -0.6, 0]);
  } else if (st === 2) {
    // Kettenhemd mit Waffenrock (blau) und Lederkragen, Kettenschurz
    t.cyl(0.16, 0.145, 0.1, 10, F.kette2, [0, 0.16, 0], [0, 0, 0], [1, 1, 0.8]);
    for (let i = 0; i < 10; i++) { const a = (i / 10) * Math.PI * 2; t.box(0.006, 0.09, 0.004, F.kette, [Math.sin(a) * 0.158, 0.16, Math.cos(a) * 0.125], [0, a, 0]); }
    t.box(0.12, 0.26, 0.012, F.blau, [0, 0.27, 0.13], [-0.02, 0, 0]);
    t.box(0.12, 0.26, 0.012, F.blau, [0, 0.27, -0.118], [0.02, 0, 0]);
    t.box(0.13, 0.012, 0.016, F.bronze, [0, 0.142, 0.132]);
    // eigenes Zeichen: Amboss-Raute
    t.box(0.04, 0.04, 0.006, F.bronze, [0, 0.33, 0.138], [0, 0, Math.PI / 4]);
    t.box(0.024, 0.024, 0.008, F.blauD, [0, 0.33, 0.139], [0, 0, Math.PI / 4]);
    t.cyl(0.11, 0.135, 0.035, 10, F.lederD, [0, 0.455, 0], [0, 0, 0], [1, 1, 0.85]);
    for (let i = 0; i < 6; i++) t.box(0.01, 0.01, 0.01, F.stahl, [-0.05 + i * 0.02, 0.465, 0.099]);
  } else {
    // Plattenpanzer: Brustplatte mit Mittelgrat, Goldkanten, Bauchreifen, Beintaschen, Runen
    t.kugel(0.145, F.stahl, [0, 0.335, 0.012], [1.03, 1.0, 0.82], 1);
    t.box(0.012, 0.16, 0.02, F.stahl, [0, 0.35, 0.128], [-0.12, 0, 0]);
    for (let i = 0; i < 3; i++) t.cyl(0.146 - i * 0.004, 0.152 - i * 0.004, 0.026, 10, i % 2 ? F.stahlD : F.stahl, [0, 0.23 - i * 0.024, 0], [0, 0, 0], [1, 1, 0.82]);
    t.cyl(0.149, 0.149, 0.007, 10, F.gold, [0, 0.243, 0], [0, 0, 0], [1, 1, 0.82]);
    for (const sx of [-1, 1]) {
      t.box(0.09, 0.085, 0.012, F.stahl, [sx * 0.072, 0.135, 0.11], [-0.18, sx * -0.35, 0]);
      t.box(0.09, 0.008, 0.014, F.gold, [sx * 0.072, 0.094, 0.118], [-0.18, sx * -0.35, 0]);
    }
    // Runen auf der Brust: eigenes Zeichen aus Strichen (Berg + Funke)
    const R = F.rune;
    t.box(0.006, 0.05, 0.006, R, [-0.022, 0.335, 0.132], [-0.1, 0, 0.5]);
    t.box(0.006, 0.05, 0.006, R, [0.022, 0.335, 0.132], [-0.1, 0, -0.5]);
    t.box(0.05, 0.006, 0.006, R, [0, 0.31, 0.134], [-0.1, 0, 0]);
    t.kugel(0.008, F.runeH, [0, 0.37, 0.13], 1, 0);
    for (const sx of [-1, 1]) { t.box(0.006, 0.03, 0.006, R, [sx * 0.075, 0.35, 0.112], [-0.1, sx * -0.6, 0]); t.box(0.02, 0.006, 0.006, R, [sx * 0.075, 0.338, 0.113], [-0.1, sx * -0.6, 0]); }
    // Kragen (Halsberge)
    t.cyl(0.1, 0.13, 0.04, 10, F.stahl, [0, 0.455, 0], [0, 0, 0], [1, 1, 0.85]);
    t.cyl(0.101, 0.101, 0.008, 10, F.gold, [0, 0.476, 0], [0, 0, 0], [1, 1, 0.85]);
    // Prächtiger Umhang (rot, Goldsaum, Fellkragen)
    // Umhang: Falten laufen von den Schultern fächerförmig nach unten und hinten
    const falten = 7;
    for (let i = 0; i < falten; i++) {
      const u = (i + 0.5) / falten - 0.5;
      const oben = [u * 0.26, 0.44, -0.112 - Math.cos(u * 2.4) * 0.012];
      const unten = [u * 0.4, 0.075, -0.15 - Math.cos(u * 3) * 0.03 - (i % 2) * 0.014];
      const d = new THREE.Vector3(unten[0] - oben[0], unten[1] - oben[1], unten[2] - oben[2]);
      const L = d.length(), m = [(oben[0] + unten[0]) / 2, (oben[1] + unten[1]) / 2, (oben[2] + unten[2]) / 2];
      const rx = Math.atan2(d.z, -d.y), rz = Math.atan2(d.x, -d.y);
      const breite = 0.062 + Math.abs(u) * 0.02;
      t.box(breite, L, 0.014, i % 2 ? F.rotD : F.rot, m, [-rx, u * 0.9, rz], 1);
      t.box(breite + 0.004, 0.016, 0.018, F.gold, [unten[0], unten[1] + 0.006, unten[2]], [-rx, u * 0.9, rz]);
    }
    for (const sx of [-1, 1]) t.cyl(0.02, 0.02, 0.012, 8, F.gold, [sx * 0.088, 0.44, 0.095], [Math.PI / 2, 0, 0]);
    for (const sx of [-1, 1]) t.box(0.008, 0.04, 0.004, F.gold, [sx * 0.088, 0.44, 0.102], [0, 0, sx * 0.6]);
    // Fellkragen aus Büscheln
    const fell = S(0x6a5640), fellH = S(0x8a7458);
    for (let i = 0; i < 9; i++) {
      const a = Math.PI * 0.5 + (i / 8 - 0.5) * Math.PI * 1.25;
      t.kugel(0.034, i % 2 ? fell : fellH, [Math.cos(a) * 0.12, 0.45 + (i % 2) * 0.008, -Math.sin(a) * 0.1 - 0.02], [1.1, 0.75, 1], 0, [i, i * 2, 0]);
    }
  }

  // Gürtel mit Schnalle
  const gF = st === 3 ? F.lederD : F.leder;
  t.cyl(0.142, 0.142, 0.036, 10, gF, [0, 0.235, 0.004], [0, 0, 0], [1, 1, 0.83]);
  const sF = st === 1 ? F.eisen : st === 2 ? F.bronze : F.gold;
  t.box(0.06, 0.05, 0.014, sF, [0, 0.235, 0.123]);
  t.box(0.038, 0.03, 0.016, gF, [0, 0.235, 0.124]);
  t.box(0.006, 0.03, 0.02, sF, [0, 0.235, 0.124]);
  if (st === 3) t.kugel(0.008, F.runeH, [0, 0.235, 0.133], 1, 0);
  // Beutel und Werkzeug am Gürtel
  t.box(0.05, 0.055, 0.03, F.lederH, [-0.12, 0.205, 0.06], [0, 0.7, 0]);
  t.box(0.052, 0.012, 0.034, F.lederD, [-0.12, 0.23, 0.06], [0, 0.7, 0]);
  if (st === 1) { // kleiner Hammer
    t.cyl(0.006, 0.006, 0.12, 6, F.holz, [-0.15, 0.19, -0.03], [0.2, 0, 0.1]);
    t.box(0.022, 0.022, 0.05, F.eisen, [-0.16, 0.25, -0.02], [0.2, 0, 0.1]);
  }
  if (st === 1) {
    t.balken([-0.15, 0.13, -0.13], [0.12, 0.44, -0.14], 0.012, F.holz, 6);
    t.balken([0.05, 0.44, -0.145], [0.2, 0.33, -0.145], 0.016, F.eisen);
    t.balken([0.05, 0.44, -0.145], [-0.02, 0.5, -0.145], 0.014, F.eisen);
    t.kegel(0.01, 0.03, 4, F.eisen, [0.215, 0.318, -0.145], [0, 0, 2.3]);
    t.box(0.03, 0.03, 0.03, F.eisen, [0.09, 0.4, -0.142], [0, 0, 0.85]);
    t.box(0.01, 0.12, 0.01, F.lederD, [-0.03, 0.3, -0.125], [0, 0, 0.85]);
  } else if (st === 2) {
    t.cyl(0.008, 0.008, 0.17, 6, F.holzD, [-0.15, 0.2, 0.03], [0.15, 0, -0.12]);
    t.box(0.008, 0.06, 0.06, F.stahl, [-0.158, 0.285, 0.05], [0.15, 0, -0.12]);
    t.box(0.009, 0.06, 0.008, F.stahlD, [-0.158, 0.285, 0.08], [0.15, 0, -0.12]);
    t.cyl(0.011, 0.011, 0.012, 6, F.bronze, [-0.153, 0.25, 0.035], [0.15, 0, -0.12]);
  }
  // Bolzentasche an der rechten Hüfte, Bolzen ragen schräg heraus
  const kF = st === 1 ? F.leder : st === 2 ? F.lederD : F.dunkelholz;
  const kr = [0.12, 0, -0.32];
  t.box(0.05, 0.1, 0.065, kF, [0.165, 0.2, 0.005], kr);
  t.box(0.054, 0.012, 0.069, st === 3 ? F.gold : F.lederD, [0.18, 0.248, 0.008], kr);
  if (st === 3) t.box(0.004, 0.05, 0.03, F.rune, [0.192, 0.2, 0.01], kr);
  for (let i = 0; i < 4; i++) {
    const dx = (i % 2) * 0.016 - 0.008, dz = Math.floor(i / 2) * 0.022 - 0.011;
    t.cyl(0.004, 0.004, 0.06, 4, F.holzD, [0.19 + dx, 0.275, 0.01 + dz], kr);
    t.box(0.003, 0.03, 0.016, st === 3 ? F.federB : st === 2 ? F.federR : F.feder, [0.198 + dx, 0.298, 0.01 + dz], kr);
  }
  return t.geo();
}

/* ---------------- Kopf (Kopf, Gesicht, Bart, Helm) ---------------- */
function zopf(t, oben, unten, r, haar, spange, n = 6, endBuschel = true) {
  for (let i = 0; i < n; i++) {
    const k = i / (n - 1);
    const p = [oben[0] + (unten[0] - oben[0]) * k, oben[1] + (unten[1] - oben[1]) * k, oben[2] + (unten[2] - oben[2]) * k];
    const rr = r * (1 - k * 0.35);
    t.kugel(rr, haar, [p[0] + (i % 2 ? 0.004 : -0.004), p[1], p[2]], [1, 1.25, 0.9], 0, [0, 0, i % 2 ? 0.5 : -0.5]);
  }
  if (spange) {
    const ks = [0.35, 0.78];
    for (const k of ks) {
      const p = [oben[0] + (unten[0] - oben[0]) * k, oben[1] + (unten[1] - oben[1]) * k, oben[2] + (unten[2] - oben[2]) * k];
      t.cyl(r * 0.95, r * 0.95, r * 1.1, 8, spange, p);
    }
  }
  if (endBuschel) t.kegel(r * 0.9, r * 2.4, 6, haar, [unten[0], unten[1] - r * 1.5, unten[2]], [Math.PI, 0, 0]);
}

function baueKopf(st) {
  const t = new Teil();
  const haar = st === 1 ? S(0x8a4a22) : st === 2 ? S(0x3a2a1e) : S(0xcfc6b8);
  const haarD = st === 1 ? S(0x6a3818) : st === 2 ? S(0x281c14) : S(0xa8a094);
  const spange = st === 1 ? F.bronze : st === 2 ? F.stahl : F.gold;
  // Kopf (breites, kantiges Gesicht)
  t.kugel(0.068, F.haut, [0, 0.07, 0.008], [1.02, 1.08, 1], 1);
  t.box(0.1, 0.05, 0.06, F.haut, [0, 0.045, 0.03]);
  // Ohren
  for (const sx of [-1, 1]) t.kugel(0.016, F.hautD, [sx * 0.068, 0.07, 0.0], [0.6, 1, 0.8], 0);
  // Knollennase, Wangen
  t.kugel(0.022, F.nase, [0, 0.066, 0.075], [0.9, 1.1, 1], 0);
  t.box(0.02, 0.03, 0.02, F.nase, [0, 0.08, 0.068], [0.3, 0, 0]);
  for (const sx of [-1, 1]) t.kugel(0.02, F.haut, [sx * 0.033, 0.065, 0.058], [1, 0.8, 0.8], 0);
  // Augen tief unter buschigen Brauen
  for (const sx of [-1, 1]) {
    t.box(0.016, 0.01, 0.006, F.augW, [sx * 0.024, 0.088, 0.066]);
    t.box(0.008, 0.009, 0.006, F.auge, [sx * 0.023, 0.088, 0.069]);
    t.box(0.032, 0.014, 0.022, haarD, [sx * 0.026, 0.1, 0.064], [0.2, 0, sx * -0.25]);
  }
  // Haar an Seiten und hinten
  t.kugel(0.07, haarD, [0, 0.07, -0.016], [1.05, 1.0, 0.95], 1);
  // Bart: breite Masse über Kinn und Brust
  t.kugel(0.066, haar, [0, 0.018, 0.05], [1.15, 0.9, 0.9], 1);
  t.kugel(0.062, haar, [0, -0.04, 0.095], [1.1, 1.2, 0.7], 1);
  t.kugel(0.052, haar, [0, -0.1, 0.13], [1.0, 1.2, 0.55], 1);
  t.kugel(0.04, haar, [0, -0.14, 0.148], [0.9, 1.0, 0.5], 1);
  for (const sx of [-1, 1]) t.kugel(0.042, haar, [sx * 0.045, -0.035, 0.08], [0.8, 1.3, 0.7], 0);
  // Schnurrbart: zwei geschwungene Wülste
  for (const sx of [-1, 1]) {
    t.kugel(0.019, haarD, [sx * 0.02, 0.045, 0.084], [1.4, 0.7, 0.8], 0, [0, 0, sx * 0.4]);
    t.kugel(0.014, haarD, [sx * 0.045, 0.03, 0.08], [1.2, 0.8, 0.8], 0, [0, 0, sx * 0.9]);
  }
  t.box(0.026, 0.006, 0.006, S(0x5a2a20), [0, 0.033, 0.088]); // Mund
  // Geflochtene Zöpfe: Mitte lang, zwei seitliche
  zopf(t, [0, -0.16, 0.158], [0, -0.26, 0.166], 0.02, haar, spange, 6);
  for (const sx of [-1, 1]) zopf(t, [sx * 0.05, -0.08, 0.115], [sx * 0.058, -0.19, 0.142], 0.016, haarD, spange, 5);
  if (st === 2) { // Bartringe aus Metall
    for (const [y, z] of [[-0.07, 0.112], [-0.115, 0.145]]) t.ring(0.03, 0.005, F.stahl, [0, y, z], [Math.PI / 2 - 0.35, 0, 0], [1.5, 1, 1]);
  }
  if (st === 3) { // Goldperlen im Hauptbart
    for (const [x, y, z] of [[-0.03, -0.06, 0.122], [0.03, -0.06, 0.122], [0, -0.1, 0.158]]) t.kugel(0.009, F.gold, [x, y, z], 1, 0);
  }

  // Helme
  if (st === 1) {
    // Lederkappe mit Krempe, Grubenlampe an der Stirn
    t.halbkugel(0.076, F.leder, [0, 0.085, 0.002], [1.03, 0.95, 1.05]);
    t.cyl(0.08, 0.08, 0.016, 10, F.lederD, [0, 0.09, 0.002], [0, 0, 0], [1.03, 1, 1.05]);
    t.add(new THREE.SphereGeometry(0.0775, 8, 1, 0, Math.PI * 2, 0.55, 0.12), F.lederD, [0, 0.085, 0.002], [0, 0, 0], [1.03, 0.95, 1.05]);
    t.kugel(0.012, F.lederD, [0, 0.158, 0.002], [1, 0.5, 1], 0);
    // Lampe
    t.box(0.03, 0.016, 0.02, F.lederD, [0, 0.11, 0.074]);
    t.cyl(0.02, 0.016, 0.03, 8, F.messing, [0, 0.12, 0.089], [Math.PI / 2, 0, 0]);
    t.cyl(0.0165, 0.0165, 0.004, 8, F.lampe, [0, 0.12, 0.105], [Math.PI / 2, 0, 0]);
    t.ring(0.019, 0.003, F.messing, [0, 0.12, 0.105], [0, 0, 0], 1, 8);
    t.kegel(0.012, 0.014, 6, F.messing, [0, 0.142, 0.085]);
    // Kinnriemen
    for (const sx of [-1, 1]) t.box(0.008, 0.05, 0.008, F.lederD, [sx * 0.068, 0.06, 0.02], [0, 0, sx * 0.1]);
  } else if (st === 2) {
    // Spangenhelm: Kegel, Bronzespangen, Stirnreif, Nasenschutz, Kettenbrünne
    t.kegel(0.08, 0.085, 8, F.stahl, [0, 0.135, 0.002], [0, Math.PI / 8, 0], [1, 1, 1.05]);
    t.cyl(0.079, 0.081, 0.03, 8, F.stahlD, [0, 0.095, 0.002], [0, Math.PI / 8, 0], [1, 1, 1.05]);
    for (let i = 0; i < 4; i++) { const a = i / 4 * Math.PI * 2; t.balken([Math.sin(a) * 0.078, 0.1, Math.cos(a) * 0.08], [Math.sin(a) * 0.006, 0.175, Math.cos(a) * 0.006], 0.012, F.bronze); }
    t.cyl(0.084, 0.084, 0.014, 8, F.bronze, [0, 0.087, 0.002], [0, Math.PI / 8, 0], [1, 1, 1.05]);
    t.kugel(0.01, F.bronze, [0, 0.178, 0.002], 1, 0);
    t.box(0.016, 0.05, 0.01, F.stahl, [0, 0.065, 0.088], [-0.08, 0, 0]);
    t.box(0.02, 0.008, 0.012, F.bronze, [0, 0.09, 0.087]);
    t.cyl(0.082, 0.09, 0.06, 10, F.kette, [0, 0.055, -0.012], [0, 0, 0], [1, 1, 1]);
    t.box(0.12, 0.05, 0.08, F.kette, [0, 0.055, -0.02]);
  } else {
    // Runenhelm: Glocke, Wangenklappen, Goldkamm, Runenreif
    t.halbkugel(0.082, F.stahl, [0, 0.09, 0.0], [1.02, 1.05, 1.05], undefined, 10);
    t.cyl(0.085, 0.085, 0.02, 10, F.gold, [0, 0.093, 0], [0, 0, 0], [1.02, 1, 1.05]);
    for (let i = 0; i < 5; i++) { const a = -0.6 + i * 0.3; t.box(0.008, 0.006, 0.004, F.rune, [Math.sin(a) * 0.087, 0.093, Math.cos(a) * 0.09], [0, a, 0]); }
    // Kamm von vorn nach hinten
    t.add(new THREE.CylinderGeometry(0.104, 0.104, 0.014, 14, 1, false, -1.25, 2.6), F.gold, [0, 0.09, -0.004], [0, 0, Math.PI / 2]);
    t.add(new THREE.CylinderGeometry(0.098, 0.098, 0.018, 14, 1, false, -1.2, 2.5), F.stahlD, [0, 0.09, -0.004], [0, 0, Math.PI / 2]);
    // Wangenklappen
    for (const sx of [-1, 1]) {
      t.box(0.012, 0.075, 0.05, F.stahl, [sx * 0.078, 0.06, 0.03], [0.1, sx * 0.3, sx * 0.08]);
      t.box(0.014, 0.008, 0.052, F.gold, [sx * 0.078, 0.024, 0.033], [0.1, sx * 0.3, sx * 0.08]);
      t.kugel(0.006, F.runeH, [sx * 0.086, 0.065, 0.037], 1, 0);
    }
    // Stirnschild mit Rune
    t.box(0.04, 0.03, 0.01, F.stahl, [0, 0.11, 0.085], [-0.2, 0, 0]);
    t.box(0.006, 0.022, 0.006, F.runeH, [0, 0.111, 0.092], [-0.2, 0, 0]);
    t.box(0.018, 0.005, 0.006, F.runeH, [0, 0.115, 0.092], [-0.2, 0, 0]);
    t.box(0.012, 0.035, 0.01, F.stahl, [0, 0.08, 0.086], [-0.1, 0, 0]);
    t.box(0.09, 0.05, 0.03, F.stahl, [0, 0.06, -0.06], [-0.2, 0, 0]);
  }
  return t.geo();
}

/* ---------------- Arme ---------------- */
// Oberarm: Ursprung Schulter, hängt entlang -Y. Unterarm: Ursprung Ellbogen, Handmitte bei y = -UA.
function baueOberarm(st, sx) {
  const t = new Teil();
  const armel = st === 1 ? F.wolle : F.kette;
  t.kugel(0.052, armel, [0, -0.005, 0], [1, 1, 1], 1);
  t.cyl(0.047, 0.04, OA, 8, armel, [0, -OA / 2, 0]);
  t.kugel(0.041, armel, [0, -OA, 0], 1, 0);
  if (st === 1) {
    t.cyl(0.05, 0.05, 0.02, 8, F.wolleD, [0, -OA + 0.012, 0]);  // aufgekrempelter Ärmel
  } else if (st === 2) {
    // Schulterplatte: gestufte Stahlschalen mit Bronzerand
    for (let i = 0; i < 2; i++) t.halbkugel(0.064 - i * 0.007, i === 0 ? F.stahl : F.stahlD, [sx * (0.006 + i * 0.008), 0.012 - i * 0.03, 0], [1, 0.75, 1.05], [0, 0, sx * -0.4], 8, Math.PI / 2);
    t.add(new THREE.SphereGeometry(0.066, 8, 1, 0, Math.PI * 2, 1.3, 0.27), F.bronze, [sx * 0.006, 0.012, 0], [0, 0, sx * -0.4], [1, 0.75, 1.05]);
  } else {
    for (let i = 0; i < 3; i++) {
      const r0 = 0.072 - i * 0.008, p = [sx * (0.008 + i * 0.008), 0.02 - i * 0.03, 0];
      t.halbkugel(r0, i ? F.stahlD : F.stahl, p, [1, 0.8, 1.1], [0, 0, sx * -0.45], 10, Math.PI / 2);
      t.add(new THREE.SphereGeometry(r0 * 1.04, 10, 1, 0, Math.PI * 2, 1.28, 0.29), F.gold, p, [0, 0, sx * -0.45], [1, 0.8, 1.1]);
    }
    t.kugel(0.009, F.runeH, [sx * 0.05, 0.03, 0], 1, 0);
    t.cyl(0.046, 0.046, 0.05, 8, F.stahlD, [0, -0.08, 0]);
  }
  return t.geo();
}
function baueUnterarm(st, sx) {
  const t = new Teil();
  const L = UA - 0.03;
  if (st === 1) {
    t.cyl(0.039, 0.033, L, 8, F.haut, [0, -L / 2, 0]);           // nackte, kräftige Unterarme
    t.cyl(0.037, 0.037, 0.04, 8, F.leder, [0, -L + 0.022, 0]);   // Lederstulpe
    t.box(0.012, 0.04, 0.012, F.eisen, [0, -L + 0.022, 0.034]);
  } else {
    t.cyl(0.038, 0.033, L, 8, F.kette, [0, -L / 2, 0]);
    const b = st === 3 ? F.stahl : F.stahlD;
    t.cyl(0.04, 0.036, 0.06, 8, b, [0, -L + 0.036, 0]);           // Armschiene
    t.cyl(0.044, 0.037, 0.018, 8, b, [0, -L + 0.004, 0]);           // Stulpe des Handschuhs
    if (st === 3) { t.cyl(0.044, 0.044, 0.006, 8, F.gold, [0, -L + 0.075, 0]); t.box(0.004, 0.04, 0.006, F.rune, [0, -L + 0.04, 0.043]); }
    t.kugel(0.038, b, [0, 0, 0], [1, 0.9, 1], 0);                 // Ellbogenkachel
  }
  // Faust (Handschuh bei II/III)
  const h = st === 1 ? F.haut : st === 2 ? F.lederD : F.stahlD;
  t.box(0.05, 0.052, 0.046, h, [0, -UA + 0.002, 0]);
  t.box(0.05, 0.016, 0.02, h, [0, -UA - 0.018, 0.016]);           // Finger umschließen
  t.box(0.016, 0.03, 0.018, h, [sx * -0.026, -UA + 0.004, 0.012], [0, 0, sx * 0.4]);  // Daumen
  return t.geo();
}

/* ---------------- Armbrust ---------------- */
// Ursprung = Nuss (Spannstelle), +Z = Schussrichtung, +Y = oben. Bügel bei z ≈ 0.16.
const BUEGEL_Z = 0.158, BUEGEL_TIP = [0.145, 0.006, 0.128];
function baueArmbrust(st) {
  const t = new Teil();
  const holz = st === 1 ? F.holz : st === 2 ? F.holzD : F.dunkelholz;
  const holzH = st === 1 ? F.holzH : st === 2 ? F.holz : F.holzD;
  const met = st === 1 ? F.eisen : st === 2 ? F.stahl : F.stahl;
  const zier = st === 1 ? F.eisen : st === 2 ? F.bronze : F.gold;
  // Säule (Schaft)
  t.box(0.034, 0.036, 0.29, holz, [0, -0.012, 0.03]);
  t.box(0.004, 0.004, 0.28, F.dunkelholz, [0, 0.0065, 0.035]);   // Bolzenrille
  // Kolben, breiter und tiefer
  t.box(0.042, 0.075, 0.1, holz, [0, -0.035, -0.12], [0.12, 0, 0]);
  t.box(0.046, 0.08, 0.012, holzH, [0, -0.038, -0.172], [0.12, 0, 0]);
  // Nuss und Abzugsbügel
  t.cyl(0.012, 0.012, 0.04, 8, st === 1 ? F.holzH : met, [0, 0.004, LATCH_Z], [0, 0, Math.PI / 2]);
  t.box(0.008, 0.006, 0.11, met, [0, -0.04, -0.03], [0.18, 0, 0]);
  // Beschläge
  for (const z of [-0.06, 0.08]) t.box(0.04, 0.042, 0.012, zier, [0, -0.012, z]);
  // Bügel (Bogen) aus drei Segmenten je Seite, nach hinten geschwungen
  const bF = st === 1 ? F.holzH : st === 2 ? F.stahl : F.stahlD;
  const pts = [[0, 0, BUEGEL_Z + 0.006], [0.055, 0, BUEGEL_Z + 0.002], [0.105, 0, BUEGEL_Z - 0.012], [BUEGEL_TIP[0], 0, BUEGEL_TIP[2]]];
  for (const sx of [-1, 1]) {
    for (let i = 0; i < 3; i++) {
      const a = pts[i], b = pts[i + 1], th = (st === 1 ? 0.022 : 0.018) * (1 - i * 0.2);
      t.balken([a[0] * sx, a[1], a[2]], [b[0] * sx, b[1], b[2]], th, bF);
    }
    t.kugel(0.01, zier, [BUEGEL_TIP[0] * sx, 0.004, BUEGEL_TIP[2]], [1, 1.4, 1], 0);   // Sehnenkerbe
    if (st === 3) { t.box(0.03, 0.006, 0.006, F.rune, [0.07 * sx, 0.012, BUEGEL_Z - 0.004], [0, sx * 0.15, 0]); t.kegel(0.008, 0.03, 4, F.gold, [(BUEGEL_TIP[0] + 0.012) * sx, 0.004, BUEGEL_TIP[2] - 0.006], [0, 0, -sx * Math.PI / 2]); }
  }
  // Umwicklung am Bügel
  t.box(0.05, 0.05, 0.03, st === 1 ? F.seil : zier, [0, -0.008, BUEGEL_Z]);
  // Steigbügel vorn
  if (st >= 2) {
    t.ring(0.03, 0.005, met, [0, -0.012, 0.2], [0, Math.PI / 2, 0], [1, 1, 1], 8);
  } else {
    t.box(0.03, 0.03, 0.02, F.holzD, [0, -0.014, 0.185]);
  }
  if (st === 2) { // Stahlverstärkung längs
    for (const sx of [-1, 1]) t.box(0.004, 0.012, 0.25, F.stahl, [sx * 0.0185, -0.012, 0.03]);
    t.box(0.02, 0.02, 0.04, F.stahlD, [0, -0.04, 0.03]);  // Spannzahn
  }
  if (st === 3) {
    for (const sx of [-1, 1]) { t.box(0.004, 0.008, 0.24, F.gold, [sx * 0.0185, 0.0, 0.03]); t.box(0.004, 0.006, 0.1, F.rune, [sx * 0.0225, -0.03, -0.12], [0.12, 0, 0]); }
    t.kugel(0.012, F.runeH, [0, 0.0, -0.172], [1, 1, 0.5], 0);
    t.kegel(0.016, 0.03, 6, F.gold, [0, -0.012, 0.208], [Math.PI / 2, 0, 0]);
    // Visier
    t.box(0.004, 0.022, 0.004, F.gold, [0, 0.02, -0.045]);
  }
  if (st === 1) { // Schnurwicklung am Griff
    for (let i = 0; i < 3; i++) t.box(0.038, 0.04, 0.005, F.seil, [0, -0.012, -0.03 + i * 0.012]);
  }
  return t.geo();
}

/* ---------------- Sehne + Bolzen (dynamisch, Vorlagen) ---------------- */
function vorlageBolzen(st) {
  const t = new Teil();   // Ursprung = hinteres Ende, +Z = Spitze
  const schaft = st === 3 ? S(0x2a1a10) : F.holzD;
  t.cyl(0.0055, 0.0055, 0.19, 5, schaft, [0, 0, 0.095], [Math.PI / 2, 0, 0]);
  t.kegel(0.012, 0.04, 4, st === 1 ? F.eisen : st === 2 ? F.stahl : F.runeH, [0, 0, 0.208], [Math.PI / 2, 0, 0]);
  const fed = st === 1 ? F.feder : st === 2 ? F.federB : F.rune;
  t.box(0.002, 0.016, 0.045, fed, [0, 0.008, 0.03]);
  t.box(0.016, 0.002, 0.045, fed, [0.008, -0.002, 0.03], [0, 0, -0.5]);
  t.box(0.016, 0.002, 0.045, fed, [-0.008, -0.002, 0.03], [0, 0, 0.5]);
  return t.geo();
}
function vorlageSehne(st) {
  const t = new Teil();   // Einheitsbalken entlang +Y (0..1), wird je Bild zwischen Punkte gesetzt
  const f = st === 3 ? S(0xd8f4ff, 0, 0.4, 0.3, 0.3) : F.seil;
  t.box(0.0045, 1, 0.0045, f, [0, 0.5, 0]);
  return t.geo();
}

const CACHE = new Map();
function teile(st) {
  if (!CACHE.has(st)) CACHE.set(st, {
    koerper: baueKoerper(st), kopf: baueKopf(st),
    oberL: baueOberarm(st, -1), oberR: baueOberarm(st, 1), unterL: baueUnterarm(st, -1), unterR: baueUnterarm(st, 1),
    armbrust: baueArmbrust(st), bolzen: vorlageBolzen(st), sehne: vorlageSehne(st),
  });
  return CACHE.get(st);
}

/* ---------------- Posen ---------------- */
const V = (x, y, z) => new THREE.Vector3(x, y, z);
const Qe = (x, y, z) => new THREE.Quaternion().setFromEuler(new THREE.Euler(x, y, z, 'YXZ'));
// Armbrust-Posen im Figurenraum (nach Gierdrehung)
const POSE = {
  ruhe:   { p: V(0.12, 0.368, 0.056), q: Qe(-2.45, -0.15, 0.3) },
  zielen: { p: V(0.06, 0.455, 0.21), q: Qe(0.05, 0, 0) },
  laden:  { p: V(0.02, 0.27, 0.19), q: Qe(1.0, 0.1, 0) },
};
// Griffpunkte in Armbrust-Koordinaten
const GRIFF_R = V(0.0, -0.045, -0.05);
const GRIFF_L = V(0.0, -0.04, 0.075);
const GUERTEL_L = V(-0.1, 0.25, 0.115);     // Körperraum
const TASCHE_R = V(0.2, 0.29, 0.015);       // Körperraum (Bolzentasche)

const sstep = (a, b, x) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
const glatt = (x) => x * x * (3 - 2 * x);

/* ---------------- IK-Hilfe ---------------- */
const _d = new THREE.Vector3(), _n = new THREE.Vector3(), _pp = new THREE.Vector3(), _ell = new THREE.Vector3(), _x = new THREE.Vector3(), _y = new THREE.Vector3(), _z = new THREE.Vector3(), _mb = new THREE.Matrix4();
function setzeGlied(obj, von, nach, pol) {
  // obj: lokal -Y zeigt von → nach, lokal -Z zeigt Richtung pol
  _y.subVectors(von, nach).normalize();
  _z.copy(pol).addScaledVector(_y, -pol.dot(_y)).normalize().negate();
  _x.crossVectors(_y, _z).normalize();
  _z.crossVectors(_x, _y);
  _mb.makeBasis(_x, _y, _z);
  obj.position.copy(von);
  obj.quaternion.setFromRotationMatrix(_mb);
}
function ik(schulter, ziel, pol, ober, unter) {
  _d.subVectors(ziel, schulter);
  let L = _d.length();
  L = Math.min(Math.max(L, Math.abs(OA - UA) + 0.01), OA + UA - 0.002);
  _n.copy(_d).normalize();
  const cosA = (OA * OA + L * L - UA * UA) / (2 * OA * L), sinA = Math.sqrt(Math.max(0, 1 - cosA * cosA));
  _pp.copy(pol).addScaledVector(_n, -pol.dot(_n)).normalize();
  _ell.copy(schulter).addScaledVector(_n, OA * cosA).addScaledVector(_pp, OA * sinA);
  const hand = _d.copy(schulter).addScaledVector(_n, L);
  setzeGlied(ober, schulter, _ell, pol);
  setzeGlied(unter, _ell, hand, _pp.copy(pol).negate());
}

/* ---------------- Figur ---------------- */
let ZAEHLER = 0;
export function erzeugeZwerg(stufe = 1) {
  const st = Math.min(3, Math.max(1, stufe | 0));
  const T = teile(st), M = material();
  const mk = (g) => { const o = new THREE.Mesh(g, M); o.castShadow = true; o.receiveShadow = true; return o; };

  const gruppe = new THREE.Group();
  gruppe.name = 'zwerg' + st;
  const koerper = mk(T.koerper); gruppe.add(koerper);
  const kopf = mk(T.kopf); koerper.add(kopf); kopf.position.set(...HALS); kopf.scale.setScalar(1.14);
  const oberL = mk(T.oberL), oberR = mk(T.oberR), unterL = mk(T.unterL), unterR = mk(T.unterR);
  gruppe.add(oberL, oberR, unterL, unterR);
  const armbrust = mk(T.armbrust); gruppe.add(armbrust);
  // Sehne + Bolzen: eigene Geometrie je Figur, Positionen werden je Bild neu geschrieben
  const sehneN = T.sehne.attributes.position.count, bolzN = T.bolzen.attributes.position.count;
  const dyn = mergeGeometries([T.sehne, T.sehne, T.bolzen], false);
  dyn.attributes.position.setUsage(THREE.DynamicDrawUsage);
  dyn.boundingSphere = new THREE.Sphere(V(0, 0, 0.08), 0.3);
  const dynMesh = mk(dyn); dynMesh.frustumCulled = false; armbrust.add(dynMesh);
  const vSehne = T.sehne.attributes.position.array, vBolz = T.bolzen.attributes.position.array;
  const pos = dyn.attributes.position.array;

  const bogenspitze = new THREE.Object3D(); bogenspitze.position.set(0, 0.0115, SPITZE_Z); armbrust.add(bogenspitze);

  // Zustand
  const phase = (ZAEHLER++ * 2.399) % (Math.PI * 2);
  let zeit = phase, gier = 0, aufnahme = 0;
  const aP = POSE.ruhe.p.clone(), aQ = POSE.ruhe.q.clone();
  let gL = 1;      // linke Hand am Gürtel (1) oder an der Armbrust (0)
  let dreh = 0, lehne = 0;
  const zP = new THREE.Vector3(), zQ = new THREE.Quaternion(), tmpQ = new THREE.Quaternion();
  const schR = V(), schL = V(), hR = V(), hL = V(), w = V(), polR = V(), polL = V();
  const bolzM = new THREE.Matrix4(), invA = new THREE.Matrix4(), mtmp = new THREE.Matrix4();
  const quatTmp = new THREE.Quaternion(), vtmp = V(), vtmp2 = V();
  let erster = true;

  function schreibeBalken(off, a, b) {
    // Einheitsbalken (0..1 auf Y) von a nach b
    vtmp.subVectors(b, a); const L = vtmp.length();
    quatTmp.setFromUnitVectors(_y.set(0, 1, 0), vtmp.divideScalar(L || 1));
    mtmp.compose(a, quatTmp, vtmp2.set(1, L, 1));
    const e = mtmp.elements;
    for (let i = 0; i < sehneN; i++) {
      const x = vSehne[i * 3], y = vSehne[i * 3 + 1], z = vSehne[i * 3 + 2], o = (off + i) * 3;
      pos[o] = e[0] * x + e[4] * y + e[8] * z + e[12];
      pos[o + 1] = e[1] * x + e[5] * y + e[9] * z + e[13];
      pos[o + 2] = e[2] * x + e[6] * y + e[10] * z + e[14];
    }
  }
  const tipL = V(-BUEGEL_TIP[0], BUEGEL_TIP[1], BUEGEL_TIP[2]), tipR = V(BUEGEL_TIP[0], BUEGEL_TIP[1], BUEGEL_TIP[2]), mitte = V();
  function schreibeDyn(sehneZ, bolzSichtbar, bolzMatrix) {
    mitte.set(0, 0.006, sehneZ);
    // Bügelspitzen biegen sich beim Spannen leicht nach hinten
    const spann = 1 - sehneZ / SEHNE_LOSE_Z;
    tipL.z = tipR.z = BUEGEL_TIP[2] - spann * 0.012;
    schreibeBalken(0, tipL, mitte);
    schreibeBalken(sehneN, tipR, mitte);
    const e = bolzMatrix.elements, s = bolzSichtbar ? 1 : 0, off = sehneN * 2;
    for (let i = 0; i < bolzN; i++) {
      const x = vBolz[i * 3] * s, y = vBolz[i * 3 + 1] * s, z = vBolz[i * 3 + 2] * s, o = (off + i) * 3;
      pos[o] = e[0] * x + e[4] * y + e[8] * z + e[12];
      pos[o + 1] = e[1] * x + e[5] * y + e[9] * z + e[13];
      pos[o + 2] = e[2] * x + e[6] * y + e[10] * z + e[14];
    }
    dyn.attributes.position.needsUpdate = true;
  }
  const BOLZ_RUHE = new THREE.Matrix4().makeTranslation(0, 0.0115, -0.004);

  function update(dt, z = {}) {
    dt = Math.min(dt || 0, 0.1);
    zeit += dt;
    PULS.value = 0.75 + 0.35 * Math.sin(performance.now() * 0.0025) + 0.1 * Math.sin(performance.now() * 0.0071);
    const modus = z.modus || 'ruhe';
    const f = modus === 'schiessen' ? Math.min(1, Math.max(0, z.fortschritt ?? 0)) : 0;

    // Gierdrehung weich zum Ziel
    if (modus !== 'ruhe' && typeof z.zielWinkel === 'number') {
      let d = z.zielWinkel - gier; d = Math.atan2(Math.sin(d), Math.cos(d));
      gier += d * (1 - Math.exp(-dt * 7));
    }
    gruppe.rotation.y = gier;

    // Ziel-Pose bestimmen
    let sehneZ = LATCH_Z, bolzSicht = true, rueck = 0, handR = 'griff', bolzInHand = false, zielGL = 0, zielDreh = 0.28, zielLehne = 0;
    let rate = 9;
    if (modus === 'ruhe') {
      zP.copy(POSE.ruhe.p); zQ.copy(POSE.ruhe.q);
      zielGL = 1; zielDreh = 0.05;
      rate = 4.5;
    } else if (modus === 'zielen' || f < 0.7) {
      zP.copy(POSE.zielen.p); zQ.copy(POSE.zielen.q);
      // feines Nachzielen, ruhiger kurz vor dem Schuss
      const ruhig = modus === 'schiessen' ? 1 - sstep(0.0, 0.6, f) * 0.85 : 1;
      zP.x += Math.sin(zeit * 1.7) * 0.003 * ruhig; zP.y += Math.sin(zeit * 2.3) * 0.003 * ruhig;
      rate = modus === 'schiessen' ? 14 : 8;
      zielLehne = modus === 'schiessen' ? sstep(0.3, 0.68, f) * 0.03 : 0.01;
    } else {
      // Schuss und Nachladen
      const u = (f - 0.7) / 0.3;
      rueck = Math.pow(Math.max(0, 1 - u / 0.22), 2);
      const runter = sstep(0.08, 0.26, u) * (1 - sstep(0.8, 0.98, u));
      zP.lerpVectors(POSE.zielen.p, POSE.laden.p, runter);
      zQ.slerpQuaternions(POSE.zielen.q, POSE.laden.q, runter);
      // Sehne: gelöst, dann gespannt zwischen u 0.28..0.5
      sehneZ = SEHNE_LOSE_Z * (1 - sstep(0.28, 0.5, u));
      bolzSicht = u > 0.58;
      bolzInHand = u > 0.58 && u < 0.8;
      if (u >= 0.2 && u < 0.52) handR = 'sehne';
      else if (u >= 0.52 && u < 0.66) handR = 'tasche';
      else if (u >= 0.66 && u < 0.84) handR = 'einlegen';
      zielDreh = 0.28 - runter * 0.2; zielLehne = runter * 0.12 - rueck * 0.05;
      rate = 16;
    }
    const k = erster ? 1 : 1 - Math.exp(-dt * rate);
    aP.lerp(zP, k); aQ.slerp(zQ, k);
    gL += (zielGL - gL) * (erster ? 1 : 1 - Math.exp(-dt * 5));
    dreh += (zielDreh - dreh) * k; lehne += (zielLehne - lehne) * k;

    // Körper: Atmen, Gewicht verlagern, Drehung zur Schussseite, Rückstoß
    const atem = Math.sin(zeit * 1.9), gew = Math.sin(zeit * 0.55);
    const ruheW = modus === 'ruhe' ? 1 : 0.35;
    koerper.rotation.set(lehne + rueck * -0.06, dreh, gew * 0.018 * ruheW, 'YXZ');
    koerper.position.set(gew * 0.006 * ruheW, 0, -rueck * 0.01);
    koerper.scale.set(1 + atem * 0.008, 1 + atem * 0.006, 1 + atem * 0.012);
    // Kopf: blickt nach vorn (gleicht Rumpfdrehung aus), Bart wippt mit kleinem Nicken
    const blick = modus === 'ruhe' ? Math.sin(zeit * 0.37) * 0.35 + Math.sin(zeit * 0.13) * 0.2 : 0;
    kopf.rotation.set(Math.sin(zeit * 3.1) * 0.025 + atem * 0.015 - lehne * 0.8 + (modus !== 'ruhe' ? 0.06 : 0) + rueck * 0.1,
      -dreh + blick, modus !== 'ruhe' ? -0.12 * (1 - (modus === 'schiessen' && f >= 0.7 ? sstep(0.7, 0.78, f) : 0)) : gew * 0.03, 'YXZ');

    // Armbrust-Transform (+ Rückstoß)
    armbrust.position.copy(aP);
    armbrust.quaternion.copy(aQ);
    if (rueck > 0) {
      armbrust.position.z -= rueck * 0.035; armbrust.position.y += rueck * 0.01;
      tmpQ.setFromAxisAngle(_x.set(1, 0, 0), -rueck * 0.28); armbrust.quaternion.multiply(tmpQ);
    }
    armbrust.updateMatrix();

    // Schultern im Figurenraum
    koerper.updateMatrix();
    schR.set(SCHULTER[0], SCHULTER[1], SCHULTER[2]).applyMatrix4(koerper.matrix);
    schL.set(-SCHULTER[0], SCHULTER[1], SCHULTER[2]).applyMatrix4(koerper.matrix);

    // Handziele
    hR.copy(GRIFF_R).applyMatrix4(armbrust.matrix);
    if (handR === 'sehne') {
      hR.set(0, 0.03, sehneZ - 0.01).applyMatrix4(armbrust.matrix);
    } else if (handR === 'tasche') {
      w.copy(TASCHE_R).applyMatrix4(koerper.matrix);
      const u = ((f - 0.7) / 0.3 - 0.52) / 0.14;
      vtmp.set(0, 0.03, 0.01).applyMatrix4(armbrust.matrix);
      hR.lerpVectors(vtmp, w, Math.sin(Math.min(1, u * 1.6) * Math.PI / 2));
    } else if (handR === 'einlegen') {
      const u = ((f - 0.7) / 0.3 - 0.66) / 0.18;
      w.copy(TASCHE_R).applyMatrix4(koerper.matrix);
      vtmp.set(0.0, 0.03, 0.01 + (1 - glatt(Math.min(1, u * 1.4))) * 0.0).applyMatrix4(armbrust.matrix);
      const a = glatt(Math.min(1, u * 1.5));
      hR.lerpVectors(w, vtmp, a);
      if (u > 0.7) hR.lerp(_x.copy(GRIFF_R).applyMatrix4(armbrust.matrix), glatt((u - 0.7) / 0.3));
    }
    hL.copy(GRIFF_L).applyMatrix4(armbrust.matrix);
    if (gL > 0.001) { w.copy(GUERTEL_L).applyMatrix4(koerper.matrix); hL.lerp(w, gL); }

    polR.set(0.75, -0.55, -0.45);
    polL.set(-0.8, -0.6, -0.1);
    if (modus === 'ruhe') polR.set(0.9, -0.3, -0.3);
    else if (handR === 'tasche' || handR === 'einlegen') polR.set(0.85, -0.2, -0.5);
    ik(schR, hR, polR, oberR, unterR);
    ik(schL, hL, polL, oberL, unterL);

    // Bolzen: in der Rille, in der Hand oder nicht sichtbar
    let bm = BOLZ_RUHE;
    if (bolzInHand) {
      invA.copy(armbrust.matrix).invert();
      vtmp.copy(hR).applyMatrix4(invA);       // Handmitte im Armbrustraum
      const u = ((f - 0.7) / 0.3 - 0.58) / 0.22;
      const a = sstep(0.45, 1, u);
      // aus der Hand (schräg) in die Rille gleiten lassen
      vtmp2.set(0, 0.0115, -0.004);
      vtmp.lerp(vtmp2, a);
      quatTmp.setFromEuler(_e.set((1 - a) * -0.9, (1 - a) * 0.6, 0));
      bolzM.compose(vtmp, quatTmp, _s.set(1, 1, 1));
      bm = bolzM;
    }
    schreibeDyn(sehneZ, bolzSicht, bm);
    erster = false;
  }
  update(0, { modus: 'ruhe' });
  return { gruppe, bogenspitze, update, stufe: st, hoehe: 0.68 };
}
