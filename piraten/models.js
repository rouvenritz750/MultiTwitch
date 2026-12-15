// Eigene Modelle des Survival-Spiels im Low-Poly-Stil der gemeinsamen Modelle (shared/):
// Spielfigur, Werkzeuge in der Hand, Nachtgegner (Krabbe, Skelettpirat), abbaubare Rohstoffe
// und die kleinen Dorfbauten (Lager, Lagerfeuer, Werkbank, Sammlerhütte, Steinbruch, Schmiede, Mine).
// Maßstab: 1 Einheit ≈ 2 m, Figur ≈ 0,95 hoch, Blickrichtung +x, Eingang der Bauten nach +z.
import * as THREE from 'three';
import {
  mesh, box, cyl, W, rng, tint, fire, smoke, flames, embers, createBarrel, createCrate, createSack, createChest, flagPole, bake,
  figureLegs, finishFigure, collectUpdates, thatchRoof, lantern, rope, beamBetween, vcMat, glow, mat,
} from '../shared/kit.js';
import { createBush, createBanana, createRock } from '../shared/nature.js';
import { COMMON, STYLE } from '../shared/style.js';
import { mergeGeometries } from '../vendor/three/addons/utils/BufferGeometryUtils.js';

const V = (x, y, z) => new THREE.Vector3(x, y, z);
const finish = (g, name) => { g.userData.name = name; bake(g); return collectUpdates(g); };

/* ---------- Spielfigur ---------- */

// Kapitänin/Kapitän des Strandlagers: grüner Rock, Dreispitz mit roter Feder, Stiefel, Bart
export function createPlayer() {
  const g = new THREE.Group(), arms = [];
  const { legs } = figureLegs(g, 0x3b3226, 0x1a120c);
  const coat = 0x2f6b4f, shirt = 0xf0e8d4;
  g.add(box(0.16, 0.3, 0.26, shirt, 0, 0.58, 0));
  g.add(box(0.17, 0.33, 0.27, coat, -0.01, 0.58, 0));
  g.add(box(0.172, 0.26, 0.08, shirt, 0.006, 0.6, 0));
  g.add(box(0.06, 0.24, 0.28, coat, -0.06, 0.34, 0));            // Rockschöße
  g.add(box(0.175, 0.05, 0.28, 0x2b1a0e, 0, 0.45, 0)); g.add(box(0.03, 0.06, 0.07, W.gold, 0.095, 0.45, 0));
  const sash = box(0.178, 0.045, 0.06, 0xa3302a, 0, 0.62, 0.06); sash.rotation.x = 0.8; g.add(sash);
  for (const s of [-1, 1]) {
    const sh = new THREE.Group(); sh.position.set(0, 0.7, s * 0.17); g.add(sh);
    sh.add(box(0.085, 0.28, 0.085, coat, 0, -0.13, 0)); sh.add(box(0.09, 0.05, 0.09, 0xd9c08a, 0, -0.25, 0));
    sh.add(box(0.07, 0.07, 0.07, W.skin, 0, -0.3, 0));
    arms.push(sh);
  }
  const head = new THREE.Group(); head.position.y = 0.82; g.add(head);
  head.add(box(0.16, 0.17, 0.16, W.skin, 0, 0, 0));
  head.add(box(0.03, 0.04, 0.03, 0xcf8f66, 0.09, -0.01, 0));
  head.add(box(0.012, 0.025, 0.025, 0x1a1a1a, 0.081, 0.03, 0.04)); head.add(box(0.012, 0.025, 0.025, 0x1a1a1a, 0.081, 0.03, -0.04));
  head.add(box(0.05, 0.07, 0.15, 0x6b3a1a, 0.06, -0.08, 0));       // Bart
  head.add(box(0.06, 0.12, 0.17, 0x6b3a1a, -0.06, -0.01, 0));      // Haar hinten
  const hat = mesh(new THREE.ConeGeometry(0.19, 0.11, 3), 0x1f1a17); hat.position.y = 0.13; hat.rotation.y = Math.PI / 6; head.add(hat);
  const brim = mesh(new THREE.TorusGeometry(0.155, 0.014, 3, 3), W.gold); brim.rotation.set(Math.PI / 2, 0, Math.PI / 6); brim.position.y = 0.085; head.add(brim);
  const feather = box(0.18, 0.025, 0.04, 0xc23a2a, -0.06, 0.19, 0.07); feather.rotation.set(0.3, 0.4, 0.5); head.add(feather);
  g.userData.name = 'Kapitän';
  g.userData.parts = { legs, arms, head };
  finishFigure(g, { seed: 7 });
  g.userData.auto = false;
  // Hand: hier hängt das ausgerüstete Werkzeug (entlang der Armachse, Hand bei y = -0,3)
  const hand = new THREE.Group(); arms[1].add(hand); g.userData.hand = hand;
  return g;
}

/* ---------- Werkzeuge in der Hand ---------- */
// Alle Teile eines Werkzeugs werden je Materialart zu einem Mesh zusammengeführt (Vertex-Farben,
// flatShading): matt (Holz, Stein, Leder), Metall (glänzend), Glas und Flamme. Ein Werkzeug hat damit
// höchstens vier Draw-Calls. Lage: entlang der Armachse (–y), Hand bei y = –0,3, Schneiden zeigen
// nach –x (beim Hieb von oben nach vorn ist das die vorauseilende Seite).
const TOOL_MAT = {};
const toolMat = k => TOOL_MAT[k] ||= ({
  matte: () => vcMat(),
  metal: () => vcMat({ roughness: 0.32, metalness: 0.35 }),
  glass: () => new THREE.MeshStandardMaterial({ vertexColors: true, flatShading: true, transparent: true, opacity: 0.45, roughness: 0.1, emissive: 0xffa040, emissiveIntensity: 0.7, depthWrite: false }),
}[k]());
const _o3 = new THREE.Object3D(), _q = new THREE.Quaternion(), _up = V(0, 1, 0);
class Parts {
  constructor() { this.k = {}; }
  // Geometrie mit Farbe (Zahl oder vorhandenes color-Attribut) und Lage aufnehmen
  add(geo, color, kind = 'matte', p = [0, 0, 0], r = [0, 0, 0], s = 1) {
    const g = geo.index ? geo.toNonIndexed() : geo;
    _o3.position.set(...p); _o3.rotation.set(...r);
    if (typeof s === 'number') _o3.scale.setScalar(s); else _o3.scale.set(...s);
    _o3.updateMatrix(); g.applyMatrix4(_o3.matrix);
    for (const a of Object.keys(g.attributes)) if (a !== 'position' && a !== 'color') g.deleteAttribute(a);
    if (!g.attributes.color) {
      const c = new THREE.Color(color), n = g.attributes.position.count, a = new Float32Array(n * 3);
      for (let i = 0; i < n; i++) a.set([c.r, c.g, c.b], i * 3);
      g.setAttribute('color', new THREE.BufferAttribute(a, 3));
    }
    (this.k[kind] ||= []).push(g); return this;
  }
  box(w, h, d, c, kind, p, r) { return this.add(new THREE.BoxGeometry(w, h, d), c, kind, p, r); }
  cyl(rt, rb, h, sides, c, kind, p, r) { return this.add(new THREE.CylinderGeometry(rt, rb, h, sides), c, kind, p, r); }
  // Zylinder von Punkt a nach b (Radius ra bei a, rb bei b)
  seg(a, b, ra, rb, sides, c, kind = 'matte') {
    const d = b.clone().sub(a), geo = new THREE.CylinderGeometry(rb, ra, d.length(), sides);
    geo.translate(0, d.length() / 2, 0);
    geo.applyQuaternion(_q.setFromUnitVectors(_up, d.normalize())); geo.translate(a.x, a.y, a.z);
    return this.add(geo, c, kind);
  }
  ball(p, rad, c, kind = 'matte', detail = 0) { return this.add(new THREE.IcosahedronGeometry(rad, detail), c, kind, [p.x, p.y, p.z]); }
  tube(pts, r, c, kind = 'metal', sides = 4) { return this.add(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts), pts.length * 2, r, sides), c, kind); }
  // Bänder um einen Stiel (Schnur- oder Lederwicklung), leicht schräg wie gewickelt
  wraps(y0, y1, n, rad, c, x = 0, kind = 'matte') {
    const h = Math.abs(y1 - y0) / n;
    for (let i = 0; i < n; i++) this.add(new THREE.CylinderGeometry(rad, rad, h * 0.72, 6, 1, true), c, kind, [x, y0 + (y1 - y0) * (i + 0.5) / n, 0], [0, 0, (i % 2 ? 1 : -1) * 0.12]);
    return this;
  }
  // Stiel mit Maserung (dunklere, leicht vorstehende Faserstreifen)
  haft(y0, y1, r0, r1, wood, grain) {
    this.cyl(r1, r0, Math.abs(y0 - y1), 6, wood, 'matte', [0, (y0 + y1) / 2, 0]);
    const L = Math.abs(y0 - y1), rm = (r0 + r1) / 2;
    for (let i = 0; i < 3; i++) {
      const a = i * 2.1 + 0.4, len = L * (0.35 + 0.15 * i), yc = (y0 + y1) / 2 + (i - 1) * L * 0.18;
      this.box(0.004, len, 0.006, grain, 'matte', [Math.cos(a) * rm * 0.93, yc, Math.sin(a) * rm * 0.93], [0, -a, 0]);
    }
    return this;
  }
  // schräg über Kopf und Stiel gewickelte Bänder (Kreuzbindung)
  lash(y, rad, c, x = 0, n = 2) {
    for (let i = 0; i < n; i++) for (const a of [-0.8, 0.8]) this.add(new THREE.CylinderGeometry(rad, rad, 0.011, 8, 1, true), c, 'matte', [x, y + (i - (n - 1) / 2) * 0.016, 0], [0, 0, a]);
    return this;
  }
  build(target, x = 0.02) {
    const out = {};
    for (const [k, list] of Object.entries(this.k)) {
      const geo = mergeGeometries(list); geo.computeVertexNormals(); geo.computeBoundingSphere();
      const m = new THREE.Mesh(geo, toolMat(k)); m.position.x = x;
      m.castShadow = k !== 'glass'; m.receiveShadow = true; target.add(m); out[k] = m;
    }
    return out;
  }
}
const _col = new THREE.Color();
// Klinge/Keil aus Querschnitten: Stationen {s: Rücken, e: Schneide, h: halbe Dicke}, Profil [[u, k, Farbe]]
// von Rücken (u = 0) bis Schneide (u = 1, k = 0); N = Dickenrichtung. Ergibt scharfe Facetten an der Schneide.
function bladeGeo(st, prof, N = V(0, 0, 1)) {
  const rings = st.map(({ s, e, h }) => {
    const top = prof.map(([u, k, c]) => [s.clone().lerp(e, u).addScaledVector(N, k * h), c]);
    const bot = prof.slice().reverse().map(([u, k, c]) => [s.clone().lerp(e, u).addScaledVector(N, -k * h), c]);
    return [...top, ...bot];
  });
  const P = [], C = [], tri = (a, b, c, inside) => {
    const n = b[0].clone().sub(a[0]).cross(c[0].clone().sub(a[0]));
    if (n.lengthSq() < 1e-14) return;
    if (n.dot(a[0].clone().add(b[0]).add(c[0]).multiplyScalar(1 / 3).sub(inside)) < 0) [b, c] = [c, b];
    for (const v of [a, b, c]) { P.push(v[0].x, v[0].y, v[0].z); _col.set(v[1]); C.push(_col.r, _col.g, _col.b); }
  };
  const ctr = ring => ring.reduce((m, v) => m.add(v[0]), V(0, 0, 0)).multiplyScalar(1 / ring.length);
  const m = rings[0].length;
  for (let i = 0; i < rings.length - 1; i++) {
    const A = rings[i], B = rings[i + 1], mid = ctr(A).add(ctr(B)).multiplyScalar(0.5);
    for (let k = 0; k < m; k++) { const k1 = (k + 1) % m; tri(A[k], A[k1], B[k1], mid); tri(A[k], B[k1], B[k], mid); }
  }
  for (const [ring, nb] of [[rings[0], rings[1]], [rings.at(-1), rings.at(-2)]]) {
    const c = [ctr(ring), ring[0][1]], inside = ctr(nb);
    for (let k = 0; k < m; k++) tri(c, ring[k], ring[(k + 1) % m], inside);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3));
  g.setAttribute('color', new THREE.Float32BufferAttribute(C, 3));
  return g;
}
// Spitze aus Ringen entlang einer Kurve (Hacken-Spitzen): Radius fällt zum Ende auf 0
function spikeGeo(pts, r0, sides, col, col2 = col, pow = 1) {
  const B = new Nat(), c1 = C3(col), c2 = C3(col2);
  tube(B, pts, sides, t => r0 * Math.pow(1 - t, pow) + 0.0015, (t, k) => (k % 2 ? c1 : c2), () => 0);
  return B.geo();
}

// Säbelklinge (gebogen, einschneidig, Rückenspitze) samt Korbgefäß – auch für den Skelettpiraten
function sabreParts(P, c, L = 0.47) {
  const st = [], n = 10;
  for (let i = 0; i <= n; i++) {
    const t = i / n, ctr = V(0.07 * t * t * L / 0.47, -0.375 - L * t, 0);
    const d = V(0.14 * t * L / 0.47, -L, 0).normalize(), nn = V(-d.y, d.x, 0);       // nn zeigt zum Rücken (+x)
    let w = 0.046 * (1 - 0.12 * t), sb = 0.45, eb = 0.55;
    if (t > 0.78) { const k = (t - 0.78) / 0.22; sb = 0.45 * (1 - k) ** 1.6; eb = 0.55 * (1 - k * k); w *= 1; }
    if (i === n) { sb = -0.12; eb = 0.12; w = 0.03; }
    st.push({ s: ctr.clone().addScaledVector(nn, w * sb), e: ctr.clone().addScaledVector(nn, -w * eb), h: i === n ? 0.0004 : 0.0055 * (1 - 0.45 * t) });
  }
  P.add(bladeGeo(st, [[0, 1, c.steel], [0.1, 1, c.steel], [0.15, 0.45, c.fuller], [0.4, 0.45, c.fuller], [0.46, 1, c.steel], [0.66, 0.8, c.steel], [1, 0, c.edge]]), 0, 'metal');
  // Fehlschärfe/Ricasso am Gefäß
  P.box(0.03, 0.03, 0.013, c.steel, 'metal', [0.004, -0.38, 0]);
  // Stichblatt (Schalenblatt) und Parierstange mit eingerolltem Ende
  P.cyl(0.046, 0.04, 0.012, 8, c.guard, 'metal', [-0.008, -0.367, 0], [0, 0, 0.08]);
  P.add(new THREE.CylinderGeometry(0.046, 0.046, 0.012, 8), c.guard, 'metal', [-0.008, -0.367, 0], [0, 0, 0.08], [1, 1, 0.72]);
  P.tube([V(0.03, -0.366, 0), V(0.058, -0.372, 0), V(0.07, -0.39, 0), V(0.058, -0.4, 0)], 0.005, c.guard);
  // Korb: Griffbügel vorn plus zwei Seitenspangen
  P.tube([V(-0.045, -0.365, 0), V(-0.068, -0.33, 0), V(-0.064, -0.27, 0), V(-0.042, -0.228, 0), V(-0.012, -0.212, 0)], 0.0055, c.guard);
  for (const s of [-1, 1]) P.tube([V(-0.03, -0.364, s * 0.028), V(-0.06, -0.335, s * 0.024), V(-0.066, -0.3, s * 0.006), V(-0.065, -0.29, 0)], 0.004, c.guard);
  // Griff mit Drahtwicklung und Knauf
  P.cyl(0.0135, 0.015, 0.14, 6, c.grip, 'matte', [0, -0.295, 0]);
  for (let i = 0; i < 7; i++) P.cyl(0.0152, 0.0158, 0.006, 6, c.wire, 'metal', [0, -0.355 + i * 0.019, 0], [0, 0, 0.25]);
  P.cyl(0.017, 0.013, 0.014, 6, c.guard, 'metal', [0, -0.364, 0]);
  P.ball(V(0, -0.215, 0), 0.02, c.guard, 'metal'); P.cyl(0.004, 0.006, 0.01, 4, c.guard, 'metal', [0, -0.198, 0]);
}

const STONE = { base: 0x8a857b, light: 0xaaa597, edge: 0xc9c4b6, dark: 0x6e6a62 };
const IRON = { steel: 0xaeb5bd, light: 0xc9d0d8, edge: 0xf2f6fa, dark: 0x70767e, fuller: 0x8d959f };
export function handTool(kind) {
  const g = new THREE.Group(), P = new Parts();
  const wood = 0xb48a58, grain = 0x80592f, darkWood = 0x8e6236, leather = 0x5a3a22, cord = W.rope;
  if (kind === 'steinaxt') {
    P.haft(-0.2, -0.8, 0.016, 0.019, wood, grain).cyl(0.023, 0.02, 0.025, 6, darkWood, 'matte', [0, -0.805, 0]);
    P.wraps(-0.24, -0.4, 5, 0.019, leather);
    // Steinklinge: dick am Stiel, gerader Keil, der nach vorn zur gebogenen Schneide spitz zuläuft
    P.add(bladeGeo([
      { s: V(0.028, -0.67, 0), e: V(-0.17, -0.6, 0), h: 0.022 },
      { s: V(0.042, -0.705, 0), e: V(-0.21, -0.705, 0), h: 0.036 },
      { s: V(0.028, -0.74, 0), e: V(-0.17, -0.81, 0), h: 0.022 },
    ], [[0, 0.6, STONE.dark], [0.1, 1, STONE.base], [0.55, 0.6, STONE.base], [0.56, 0.6, STONE.light], [1, 0, STONE.edge]]), 0);
    // Schnurbindung: Wicklungen über und unter dem Kopf, Kreuzbindung um Stein und Stiel
    P.wraps(-0.61, -0.635, 3, 0.021, cord).wraps(-0.775, -0.805, 3, 0.021, cord);
    P.lash(-0.705, 0.042, cord, 0.012, 1);
  } else if (kind === 'steinhacke') {
    P.haft(-0.2, -0.82, 0.016, 0.02, wood, grain).cyl(0.024, 0.021, 0.022, 6, darkWood, 'matte', [0, -0.825, 0]);
    P.wraps(-0.24, -0.42, 6, 0.019, leather);
    // Steinkopf: lange, leicht zur Hand gebogene Spitze nach vorn, stumpfes Ende hinten
    P.add(spikeGeo(bezier(V(0.02, -0.72, 0), V(-0.08, -0.73, 0), V(-0.17, -0.71, 0), V(-0.25, -0.655, 0), 6), 0.034, 5, STONE.base, STONE.light, 0.85), 0);
    P.add(spikeGeo(bezier(V(0, -0.72, 0), V(0.04, -0.722, 0), V(0.07, -0.72, 0), V(0.095, -0.712, 0), 3), 0.034, 5, STONE.base, STONE.dark, 0.5), 0);
    // Lederbindung über Kreuz, Wicklungen und ein Holzkeil unter dem Kopf
    P.wraps(-0.66, -0.688, 3, 0.022, leather).wraps(-0.752, -0.78, 3, 0.022, leather);
    P.lash(-0.72, 0.04, 0x6b4428, 0, 1);
    P.add(new THREE.ConeGeometry(0.014, 0.05, 4), darkWood, 'matte', [-0.024, -0.775, 0], [0, Math.PI / 4, 0]);
    P.box(0.012, 0.012, 0.03, cord, 'matte', [0.02, -0.765, 0]);
  } else if (kind === 'eisenaxt') {
    P.haft(-0.2, -0.75, 0.016, 0.018, 0xa0703f, 0x6e4a26).cyl(0.022, 0.019, 0.022, 6, darkWood, 'matte', [0, -0.212, 0]);
    P.wraps(-0.25, -0.42, 6, 0.0185, leather);
    // Öhr mit Nacken, Holzkeil oben
    P.cyl(0.027, 0.027, 0.08, 6, IRON.dark, 'metal', [0, -0.705, 0]);
    P.box(0.03, 0.04, 0.036, IRON.steel, 'metal', [0.036, -0.705, 0]);
    P.box(0.008, 0.012, 0.03, 0x7a5530, 'matte', [0, -0.75, 0]);
    // geschwungenes Blatt: schmaler Hals am Öhr, Horn oben, langer Bart unten, sehr dünne Schneide
    const st = [
      [V(-0.15, -0.59, 0), V(-0.158, -0.588, 0), 0.0015],
      [V(-0.085, -0.648, 0), V(-0.172, -0.618, 0), 0.008],
      [V(-0.022, -0.676, 0), V(-0.184, -0.665, 0), 0.014],
      [V(-0.022, -0.722, 0), V(-0.186, -0.72, 0), 0.014],
      [V(-0.07, -0.752, 0), V(-0.178, -0.775, 0), 0.01],
      [V(-0.112, -0.795, 0), V(-0.158, -0.825, 0), 0.006],
      [V(-0.136, -0.85, 0), V(-0.14, -0.852, 0), 0.0015],
    ].map(([s, e, h]) => ({ s, e, h }));
    P.add(bladeGeo(st, [[0, 1, IRON.steel], [0.55, 0.55, IRON.steel], [0.8, 0.3, IRON.light], [1, 0, IRON.edge]]), 0, 'metal');
  } else if (kind === 'eisenhacke') {
    P.haft(-0.2, -0.78, 0.016, 0.019, 0xa0703f, 0x6e4a26).cyl(0.022, 0.019, 0.022, 6, darkWood, 'matte', [0, -0.212, 0]);
    P.wraps(-0.25, -0.43, 6, 0.0185, leather);
    // Tülle mit zwei Ringen um den Stiel
    P.cyl(0.026, 0.026, 0.085, 6, IRON.dark, 'metal', [0, -0.72, 0]);
    P.cyl(0.03, 0.03, 0.012, 6, IRON.steel, 'metal', [0, -0.676, 0]).cyl(0.03, 0.03, 0.012, 6, IRON.steel, 'metal', [0, -0.764, 0]);
    P.box(0.008, 0.012, 0.03, 0x7a5530, 'matte', [0, -0.785, 0]);
    // Spitze nach vorn (vierkantig, zur Hand gebogen)
    P.add(spikeGeo(bezier(V(-0.02, -0.72, 0), V(-0.1, -0.725, 0), V(-0.18, -0.71, 0), V(-0.255, -0.66, 0), 6), 0.024, 4, IRON.steel, IRON.light, 0.9), 0, 'metal');
    // Breitseite nach hinten: flache Hackenschneide, quer zum Stiel
    P.add(bladeGeo([
      { s: V(0.02, -0.72, -0.02), e: V(0.165, -0.692, -0.042), h: 0.015 },
      { s: V(0.02, -0.72, 0), e: V(0.172, -0.69, 0), h: 0.016 },
      { s: V(0.02, -0.72, 0.02), e: V(0.165, -0.692, 0.042), h: 0.015 },
    ], [[0, 1, IRON.steel], [0.6, 0.55, IRON.steel], [0.85, 0.25, IRON.light], [1, 0, IRON.edge]], V(0, 1, 0)), 0, 'metal');
  } else if (kind === 'speer') {
    g.add(box(0.025, 0.95, 0.025, W.pale, 0.02, -0.5, 0));
    const tip = mesh(new THREE.ConeGeometry(0.035, 0.14, 4), HEAD_STONE); tip.rotation.x = Math.PI; tip.position.set(0.02, -1.03, 0); g.add(tip);
  } else if (kind === 'saebel') {
    sabreParts(P, { steel: IRON.light, edge: 0xffffff, fuller: IRON.fuller, guard: W.gold, grip: 0x2a1a10, wire: 0xd9b25a });
  } else if (kind === 'angel') {
    // kurze Rute (≈ 1,5 m), Korkgriff, Rolle, Ringe, Schnur mit Pose und Haken
    const cork = 0xcaa06c, cane = 0x7a5a32, thread = 0x9a2a22, line = 0xf2f2ea;
    P.cyl(0.016, 0.016, 0.014, 6, 0x2a2420, 'matte', [0, -0.213, 0]);
    P.cyl(0.0145, 0.0155, 0.15, 6, cork, 'matte', [0, -0.295, 0]);
    for (const y of [-0.255, -0.335]) P.cyl(0.0157, 0.0157, 0.004, 6, 0x9a7a52, 'matte', [0, y, 0]);
    P.cyl(0.012, 0.012, 0.045, 6, IRON.dark, 'metal', [0, -0.392, 0]);
    // Rolle auf der Unterseite (–x): Fuß, Spule mit Schnur, Kurbel
    P.box(0.022, 0.03, 0.008, IRON.dark, 'metal', [-0.018, -0.392, 0]);
    P.cyl(0.026, 0.026, 0.018, 8, IRON.steel, 'metal', [-0.045, -0.392, 0], [Math.PI / 2, 0, 0]);
    P.cyl(0.021, 0.021, 0.02, 8, line, 'matte', [-0.045, -0.392, 0], [Math.PI / 2, 0, 0]);
    P.box(0.006, 0.03, 0.005, IRON.dark, 'metal', [-0.045, -0.4, 0.013]);
    P.cyl(0.005, 0.005, 0.014, 5, 0x2a2420, 'matte', [-0.045, -0.414, 0.02], [Math.PI / 2, 0, 0]);
    // Rutenschaft, verjüngt, mit Ringen und Bindungen
    P.cyl(0.003, 0.0085, 0.4, 5, cane, 'matte', [0, -0.615, 0]);
    const rings = [[-0.47, 0.011], [-0.56, 0.009], [-0.65, 0.0075], [-0.73, 0.0065], [-0.805, 0.0055]];
    const pts = [V(-0.045, -0.37, 0)];
    for (const [y, rr] of rings) {
      const rodR = 0.0085 - (y + 0.415) / -0.4 * 0.0055, x = -(rodR + rr + 0.002);
      P.add(new THREE.TorusGeometry(rr, 0.0022, 3, 6), IRON.light, 'metal', [x, y, 0], [Math.PI / 2, 0, 0]);
      P.box(0.004, 0.012, 0.0025, IRON.light, 'metal', [x + rr, y, 0]);
      P.cyl(rodR + 0.0015, rodR + 0.0015, 0.014, 5, thread, 'matte', [0, y, 0]);
      pts.push(V(x, y, 0));
    }
    // Schnur durch die Ringe, an der Spitze hängend; Pose (rot/weiß) und Haken
    pts.push(V(-0.006, -0.818, 0), V(-0.01, -0.85, 0.004));
    P.tube(pts, 0.0011, line, 'matte', 3);
    P.add(new THREE.ConeGeometry(0.011, 0.014, 6), 0xc8302a, 'matte', [-0.01, -0.857, 0.004], [Math.PI, 0, 0]);
    P.add(new THREE.ConeGeometry(0.011, 0.016, 6), 0xf4f0e4, 'matte', [-0.01, -0.872, 0.004]);
    P.seg(V(-0.01, -0.88, 0.004), V(-0.01, -0.91, 0.004), 0.0011, 0.0011, 3, line);
    P.add(new THREE.TorusGeometry(0.007, 0.0013, 3, 6, Math.PI * 1.3), IRON.light, 'metal', [-0.004, -0.915, 0.004], [0, 0, Math.PI * 0.75]);
  } else if (kind === 'fackel') {
    // Handlaterne: hängt am Bügel in der Hand und pendelt sich immer senkrecht aus
    const hang = new THREE.Group(); hang.position.set(0.02, -0.3, 0); g.add(hang);
    const iron = 0x3a3a3e, brass = 0xc08a3a;
    P.add(new THREE.TorusGeometry(0.042, 0.0035, 3, 8, Math.PI), iron, 'metal', [0, -0.046, 0]);
    P.ball(V(0, -0.004, 0), 0.008, iron, 'metal');
    P.cyl(0.014, 0.016, 0.022, 6, iron, 'metal', [0, -0.048, 0]).cyl(0.019, 0.019, 0.006, 6, iron, 'metal', [0, -0.036, 0]);
    P.add(new THREE.ConeGeometry(0.066, 0.032, 4), brass, 'metal', [0, -0.073, 0], [0, Math.PI / 4, 0]);
    P.box(0.096, 0.01, 0.096, iron, 'metal', [0, -0.092, 0]);
    for (const [a, b] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) P.box(0.009, 0.118, 0.009, iron, 'metal', [a * 0.043, -0.152, b * 0.043]);
    for (const s of [-1, 1]) {
      P.box(0.004, 0.11, 0.004, iron, 'metal', [s * 0.0445, -0.152, 0]); P.box(0.004, 0.11, 0.004, iron, 'metal', [0, -0.152, s * 0.0445]);
      P.box(0.09, 0.004, 0.004, iron, 'metal', [0, -0.15, s * 0.0445]); P.box(0.004, 0.004, 0.09, iron, 'metal', [s * 0.0445, -0.15, 0]);
    }
    P.box(0.104, 0.014, 0.104, brass, 'metal', [0, -0.216, 0]);
    P.cyl(0.03, 0.036, 0.012, 8, iron, 'metal', [0, -0.228, 0]);
    P.cyl(0.011, 0.012, 0.045, 6, 0xf2e6c8, 'matte', [0, -0.187, 0]);
    P.cyl(0.022, 0.024, 0.008, 6, brass, 'metal', [0, -0.205, 0]);
    P.box(0.082, 0.112, 0.082, 0xffe2a0, 'glass', [0, -0.152, 0]);
    const parts = P.build(hang, 0);
    const flameMat = new THREE.MeshStandardMaterial({ color: 0xffd27a, emissive: 0xffb040, emissiveIntensity: 2.4, flatShading: true });
    const flame = new THREE.Mesh(new THREE.ConeGeometry(0.009, 0.03, 5), flameMat); flame.position.y = -0.149; hang.add(flame);
    const core = new THREE.Mesh(new THREE.ConeGeometry(0.004, 0.014, 4), glow(0xfff2c0, 3)); core.position.y = -0.155; hang.add(core);
    const wq = new THREE.Quaternion();
    parts.metal.onBeforeRender = () => {
      // senkrecht ausrichten (gegen die Drehung von Arm und Figur) und flackern
      hang.parent.getWorldQuaternion(wq); hang.quaternion.copy(wq.invert()); hang.updateMatrixWorld(true);
      const t = performance.now() / 1000, k = 1 + Math.sin(t * 13) * 0.12 + Math.sin(t * 7.3) * 0.08;
      flame.scale.set(1, k, 1); flameMat.emissiveIntensity = 2 + k * 0.6; parts.glass.material.emissiveIntensity = 0.55 + k * 0.2;
    };
  }
  if (kind !== 'fackel') P.build(g);
  g.traverse(o => { if (o.isMesh) o.castShadow = o.material.transparent ? false : true; });
  return g;
}
const HEAD_STONE = 0x8f8a80;

/* ---------- Nachtgegner ---------- */

// Riesenkrabbe: kriecht seitwärts, kneift mit den Scheren. Glieder hängen an Gelenken (Kugelgelenke an
// jedem Knick, Segmente beginnen im Inneren von Panzer bzw. Gelenkkugel), damit in keiner Pose Lücken entstehen.
export function createCrab(seed = 1) {
  const r = rng(seed), g = new THREE.Group(), body = new THREE.Group(); g.add(body);
  const shell = tint(0xd2552e, r, 0.1), dark = 0x8a2f1a, light = 0xe8794a, belly = 0xe9b48a, tip = 0x3a1a10;
  const B = new Parts();
  // Panzer: breit und flach, helle Oberseite, Bauchplatte, gezackter Vorderrand
  B.add(new THREE.IcosahedronGeometry(0.28, 1), shell, 'matte', [0, 0.2, 0], [0, 0, 0], [1, 0.45, 1.25]);
  B.add(new THREE.IcosahedronGeometry(0.17, 0), light, 'matte', [-0.01, 0.29, 0], [0, 0, 0], [1, 0.38, 1.35]);
  B.add(new THREE.IcosahedronGeometry(0.22, 0), belly, 'matte', [0, 0.14, 0], [0, 0, 0], [1, 0.3, 1.2]);
  for (let i = -3; i <= 3; i++) {
    if (i === 0) continue;
    const a = i * 0.32, x = Math.cos(a) * 0.27, z = Math.sin(a) * 0.33;
    B.seg(V(x * 0.95, 0.21, z * 0.95), V(x * 1.17, 0.235, z * 1.12), 0.02, 0.002, 4, dark);
  }
  B.box(0.04, 0.05, 0.1, dark, 'matte', [0.255, 0.17, 0]);                         // Mundwerkzeuge
  for (const s of [-1, 1]) {
    B.seg(V(0.18, 0.24, s * 0.06), V(0.24, 0.37, s * 0.085), 0.016, 0.012, 5, dark);
    B.ball(V(0.24, 0.38, s * 0.085), 0.03, 0x111111, 'matte', 1);
  }
  B.build(body, 0);
  // Laufbeine: je Seite 4, Hüfte im Panzer, Knie mit Gelenkkugel, Unterschenkel mit dunkler Spitze
  const legs = [], claws = [];
  for (const s of [-1, 1]) for (let i = 0; i < 4; i++) {
    const x = 0.09 - i * 0.085, zs = 0.35 * Math.sqrt(1 - (x / 0.28) ** 2);
    const hip = new THREE.Group(); hip.position.set(x, 0.19, s * zs * 0.7); body.add(hip);
    const dx = (x + 0.04) * 0.55, K = V(dx, 0.11, s * (zs * 0.3 + 0.13)), F = V(dx * 1.7, -0.19, s * (zs * 0.3 + 0.27));
    const H = new Parts();
    H.seg(V(-dx * 0.2, -0.01, -s * 0.03), K, 0.03, 0.024, 5, shell);
    H.build(hip, 0);
    const knee = new THREE.Group(); knee.position.copy(K); hip.add(knee);
    const Kp = new Parts();
    Kp.ball(V(0, 0, 0), 0.03, dark);
    const F2 = F.clone().sub(K), mid = F2.clone().multiplyScalar(0.55).add(V(0, 0.015, s * 0.01));
    Kp.seg(V(0, 0, 0), mid, 0.024, 0.019, 5, light);
    Kp.ball(mid, 0.02, shell);
    Kp.seg(mid, F2.clone().add(V(0, 0.012, 0)), 0.019, 0.009, 5, shell);
    Kp.seg(F2.clone().add(V(0, 0.012, 0)), F2, 0.009, 0.002, 4, tip);
    Kp.build(knee, 0);
    hip.userData = { s, i, knee }; legs.push(hip);
  }
  // Scheren: Schulter im Panzer, Oberarm, Gelenk, Handgelenk, große Schere mit festem und beweglichem Finger
  for (const s of [-1, 1]) {
    const c = new THREE.Group(); c.position.set(0.17, 0.19, s * 0.17); body.add(c);
    const A = new Parts(), E = V(0.1, 0.02, s * 0.13), Wr = E.clone().add(V(0.09, 0.035, -s * 0.06)), palm = Wr.clone().add(V(0.075, 0.005, 0));
    A.seg(V(-0.03, 0, -s * 0.02), E, 0.034, 0.03, 5, shell).ball(E, 0.036, dark);
    A.seg(E, Wr, 0.03, 0.033, 5, shell).ball(Wr, 0.037, dark);
    A.add(new THREE.IcosahedronGeometry(0.075, 1), shell, 'matte', [palm.x, palm.y, palm.z], [0, s * 0.3, 0], [1.3, 0.85, 0.8]);
    A.add(new THREE.IcosahedronGeometry(0.05, 0), light, 'matte', [palm.x - 0.01, palm.y + 0.03, palm.z], [0, 0, 0], [1.3, 0.6, 0.9]);
    const fx = palm.clone().add(V(0.085, -0.02, 0));
    A.seg(fx, fx.clone().add(V(0.085, 0.012, 0)), 0.03, 0.012, 5, shell).seg(fx.clone().add(V(0.085, 0.012, 0)), fx.clone().add(V(0.115, 0.03, 0)), 0.012, 0.002, 4, tip);
    for (let k = 0; k < 3; k++) A.add(new THREE.ConeGeometry(0.008, 0.02, 4), belly, 'matte', [fx.x + 0.02 + k * 0.03, fx.y + 0.024, fx.z]);
    A.build(c, 0);
    const jaw = new THREE.Group(); jaw.position.copy(palm).add(V(0.075, 0.03, 0)); c.add(jaw);
    const J = new Parts();
    J.ball(V(0, 0, 0), 0.026, dark);
    J.seg(V(0, 0, 0), V(0.09, 0.0, 0), 0.026, 0.012, 5, light).seg(V(0.09, 0, 0), V(0.12, -0.022, 0), 0.012, 0.002, 4, tip);
    J.build(jaw, 0);
    c.userData.jaw = jaw; claws.push(c);
  }
  g.traverse(o => { if (o.isMesh) o.castShadow = true; });
  let snap = -9, dead = null;
  g.userData.walk = t => {
    legs.forEach(l => {
      const { s, i, knee } = l.userData, ph = t * 14 + i * 1.6 + (s > 0 ? 0 : Math.PI), lift = Math.max(0, Math.sin(ph));
      l.rotation.x = s * lift * 0.35; l.rotation.y = Math.cos(ph) * 0.22; knee.rotation.x = s * lift * 0.25;
    });
    body.position.y = Math.abs(Math.sin(t * 14)) * 0.02;
  };
  g.userData.idle = t => { legs.forEach(l => { l.rotation.x *= 0.9; l.rotation.y *= 0.9; l.userData.knee.rotation.x *= 0.9; }); claws.forEach((c, i) => { c.rotation.y = Math.sin(t * 2 + i) * 0.1; }); };
  g.userData.attack = () => { snap = performance.now() / 1000; return true; };
  g.userData.hit = () => { body.rotation.x = 0.3; };
  g.userData.die = () => { dead = performance.now() / 1000; };
  g.userData.update = t => {
    const k = t - snap;
    claws.forEach((c, i) => { const up = k < 0.4 ? Math.sin(k / 0.4 * Math.PI) : 0; c.rotation.z = up * 0.8; c.userData.jaw.rotation.z = 0.12 + up * 0.5 - (k > 0.25 && k < 0.45 ? 0.12 : 0) + Math.sin(t * 6 + i) * 0.05; });
    body.rotation.x *= 0.85;
    if (dead) { const d = Math.min(1, (t - dead) / 0.6); body.rotation.x = d * Math.PI; body.position.y = Math.sin(d * Math.PI) * 0.3 + d * 0.15; }
  };
  g.userData.name = 'Riesenkrabbe';
  return g;
}

// Skelettpirat: Schädel mit Unterkiefer und Zähnen, Rippen, Dreispitz mit Totenkopf, Augenklappe,
// zerrissenes Hemd und offene Weste, Gürtel mit Schnalle, Kniebundhose, Holzbein, Haken und Entersäbel.
// Kommt nur nachts aus dem Sand.
export function createSkeleton(seed = 1) {
  const r = rng(seed), g = new THREE.Group(), arms = [];
  const bone = tint(0xe8e0c8, r, 0.08), boneD = 0xbdb398, dark = 0x2a2420;
  const vest = [0x6a2424, 0x2f4458, 0x4a4030][seed % 3], shirt = 0xcfc3a4, pants = 0x3d342a;
  // Beine: links Knochenbein, rechts Holzbein; zerfranste Kniebundhose
  const legs = [];
  for (const s of [-1, 1]) {
    const hip = new THREE.Group(); hip.position.set(0, 0.42, s * 0.07); g.add(hip);
    hip.add(box(0.11, 0.19, 0.11, pants, 0, -0.085, 0));
    for (let k = 0; k < 3; k++) { const f = box(0.035, 0.05, 0.01, pants, -0.035 + k * 0.035, -0.19, s * 0.05 - (k - 1) * 0.004); f.rotation.x = (k - 1) * 0.3; hip.add(f); }
    const knee = new THREE.Group(); knee.position.y = -0.18; hip.add(knee);
    if (s < 0) {
      knee.add(mesh(new THREE.IcosahedronGeometry(0.032, 0), bone));
      knee.add(box(0.036, 0.16, 0.036, bone, 0, -0.09, 0)); knee.add(box(0.016, 0.15, 0.016, boneD, -0.016, -0.09, 0.016));
      knee.add(box(0.05, 0.035, 0.05, bone, 0.005, -0.18, 0));
      knee.add(box(0.1, 0.025, 0.06, bone, 0.035, -0.205, 0));
      for (let k = -1; k <= 1; k++) knee.add(box(0.03, 0.018, 0.014, bone, 0.095, -0.208, k * 0.02));
    } else {
      knee.add(cyl(0.045, 0.04, 0.05, 0x6b4a2a, 6, 0, -0.015, 0));
      knee.add(cyl(0.028, 0.018, 0.17, 0x8a6236, 6, 0, -0.12, 0));
      knee.add(cyl(0.048, 0.048, 0.014, 0x3a2e24, 6, 0, -0.03, 0));
      knee.add(cyl(0.022, 0.024, 0.02, 0x3a3a3e, 6, 0, -0.2, 0));
    }
    hip.userData.knee = knee; legs.push(hip);
  }
  // Becken, Wirbelsäule, Rippen und Brustbein (vorne zwischen der offenen Weste sichtbar)
  g.add(box(0.06, 0.3, 0.05, boneD, -0.045, 0.6, 0));
  for (let i = 0; i < 4; i++) {
    const w = 0.24 - i * 0.025, y = 0.69 - i * 0.055;
    g.add(box(0.12, 0.022, w, bone, 0.01, y, 0));
    for (const s of [-1, 1]) g.add(box(0.03, 0.022, 0.03, bone, 0.06, y - 0.006, s * (w / 2 - 0.02)));
  }
  g.add(box(0.025, 0.17, 0.03, bone, 0.07, 0.63, 0));
  g.add(box(0.03, 0.03, 0.3, bone, 0, 0.735, 0));                                  // Schlüsselbeine
  // zerrissenes Hemd hinten, offene Weste an den Seiten, zerfranster Saum
  g.add(box(0.05, 0.3, 0.25, shirt, -0.07, 0.6, 0));
  for (const s of [-1, 1]) {
    g.add(box(0.15, 0.27, 0.05, vest, -0.005, 0.6, s * 0.115));
    g.add(box(0.02, 0.24, 0.012, 0xb8903a, 0.07, 0.6, s * 0.094));                     // Westensaum
    for (let k = 0; k < 3; k++) { const t = box(0.04, 0.06, 0.045, vest, -0.05 + k * 0.045, 0.45, s * 0.115); t.rotation.z = (k - 1) * 0.35; t.rotation.x = s * 0.15; g.add(t); }
    const fl = box(0.05, 0.06, 0.01, shirt, -0.1, 0.44, s * 0.06); fl.rotation.y = 0.4 * s; g.add(fl);
  }
  // Gürtel mit großer Schnalle und Schärpe
  g.add(box(0.15, 0.045, 0.27, 0x2b1a0e, 0, 0.47, 0));
  g.add(box(0.012, 0.05, 0.06, W.gold, 0.08, 0.47, 0)); g.add(box(0.014, 0.022, 0.03, 0x2b1a0e, 0.081, 0.47, 0));
  const sash = box(0.03, 0.09, 0.04, 0xa3302a, 0.06, 0.41, 0.09); sash.rotation.x = -0.25; g.add(sash);
  for (const s of [-1, 1]) {
    const sh = new THREE.Group(); sh.position.set(0, 0.7, s * 0.16); g.add(sh);
    sh.add(box(0.085, 0.1, 0.085, shirt, 0, -0.04, 0));                             // Hemdärmel (zerrissen)
    const tear = box(0.03, 0.04, 0.086, shirt, 0.02, -0.1, 0); tear.rotation.z = 0.4; sh.add(tear);
    sh.add(box(0.04, 0.15, 0.04, bone, 0, -0.08, 0));
    sh.add(mesh(new THREE.IcosahedronGeometry(0.03, 0), bone)); sh.children.at(-1).position.y = -0.155;
    sh.add(box(0.018, 0.13, 0.018, bone, 0, -0.225, -0.012)); sh.add(box(0.018, 0.13, 0.018, boneD, 0, -0.225, 0.012));
    if (s < 0) {
      // Haken statt Hand
      sh.add(cyl(0.032, 0.026, 0.055, 0x5a3a22, 6, 0, -0.29, 0));
      sh.add(cyl(0.008, 0.008, 0.05, 0x8a8f96, 5, 0, -0.335, 0));
      const hook = mesh(new THREE.TorusGeometry(0.03, 0.007, 4, 8, Math.PI * 1.25), mat(0x9aa0a8, { metalness: 0.5, roughness: 0.35 }));
      hook.position.set(0.03, -0.36, 0); hook.rotation.z = Math.PI; sh.add(hook);
    } else {
      sh.add(box(0.05, 0.04, 0.055, bone, 0, -0.3, 0));
      for (let k = -1; k <= 1; k++) sh.add(box(0.035, 0.012, 0.012, bone, 0.025, -0.32, k * 0.017));
    }
    arms.push(sh);
  }
  // rostiger Entersäbel in der rechten Hand
  const S = new Parts();
  sabreParts(S, { steel: 0x9a8a78, edge: 0xc8bba8, fuller: 0x6e5a48, guard: 0x7a5a2a, grip: 0x2a1a10, wire: 0x8a6a3a }, 0.4);
  S.build(arms[1]);
  arms[1].rotation.z = 0.3; arms[1].userData.hold = true;
  // Schädel: Hirnschale, Wangenknochen, Oberkiefer mit Zähnen, Unterkiefer leicht offen
  const head = new THREE.Group(); head.position.y = 0.85; g.add(head);
  head.add(box(0.16, 0.13, 0.15, bone, -0.005, 0.02, 0));
  head.add(box(0.12, 0.05, 0.13, bone, 0.02, -0.055, 0));
  for (const s of [-1, 1]) head.add(box(0.06, 0.03, 0.02, bone, 0.05, -0.03, s * 0.07));
  for (let k = -2; k <= 2; k++) head.add(box(0.012, 0.02, 0.016, 0xf4efe0, 0.081, -0.085, k * 0.019));
  const jaw = new THREE.Group(); jaw.position.set(-0.02, -0.08, 0); jaw.rotation.z = -0.18; head.add(jaw);
  jaw.add(box(0.11, 0.025, 0.11, bone, 0.04, -0.03, 0));
  for (const s of [-1, 1]) jaw.add(box(0.025, 0.05, 0.02, bone, -0.005, -0.01, s * 0.05));
  for (let k = -2; k <= 2; k++) jaw.add(box(0.012, 0.018, 0.016, 0xf4efe0, 0.088, -0.012, k * 0.018));
  head.add(box(0.02, 0.045, 0.045, dark, 0.074, 0.005, -0.04));                    // Augenhöhle
  head.add(box(0.02, 0.03, 0.02, dark, 0.074, -0.035, 0));                         // Nasenloch
  // Augenklappe mit Band
  head.add(box(0.016, 0.052, 0.05, 0x111111, 0.082, 0.005, 0.04));
  const band = box(0.168, 0.012, 0.158, 0x111111, -0.004, 0.03, 0); band.rotation.x = -0.3; head.add(band);
  // Dreispitz (Spitze nach vorn) mit Goldborte und Totenkopf
  const hat = mesh(new THREE.ConeGeometry(0.21, 0.13, 3), 0x1c1715); hat.position.y = 0.145; hat.rotation.y = Math.PI / 6; head.add(hat);
  head.add(box(0.165, 0.035, 0.16, 0x1c1715, -0.005, 0.095, 0));
  const brim = mesh(new THREE.TorusGeometry(0.17, 0.012, 3, 3), W.gold); brim.rotation.set(Math.PI / 2, 0, Math.PI / 6); brim.position.y = 0.082; head.add(brim);
  const badge = new THREE.Group(); badge.position.set(0.075, 0.13, 0); badge.rotation.z = 0.69; head.add(badge);
  for (const a of [-0.75, 0.75]) { const b = box(0.008, 0.075, 0.012, 0xf1ece0, 0.002, -0.004, 0); b.rotation.x = a; badge.add(b); }
  badge.add(box(0.012, 0.036, 0.038, 0xf1ece0, 0.006, 0.006, 0)); badge.add(box(0.012, 0.014, 0.022, 0xf1ece0, 0.006, -0.016, 0));
  for (const s of [-1, 1]) badge.add(box(0.006, 0.011, 0.01, 0x111111, 0.013, 0.01, s * 0.009));
  // glühendes Auge
  const e = mesh(new THREE.SphereGeometry(0.014, 4, 3), new THREE.MeshBasicMaterial({ color: 0x7affc8 })); e.position.set(0.078, 0.005, -0.04); e.userData.noBake = true; head.add(e);
  g.userData.name = 'Skelettpirat';
  g.userData.parts = { legs, arms, head };
  finishFigure(g, { seed, weapon: 'sword' });
  g.userData.auto = false;
  return g;
}

/* ---------- Natur nach echten Vorbildern (Version 2.2) ----------
   Kurzanalyse der Vorbilder (Fotos/Beschreibungen, alles hier prozedural nachgebaut, keine fremden Modelle):
   - Kokospalme: unverzweigter, schlanker Stamm, am Fuß leicht verdickt, meist schräg/gebogen zum Licht
     bzw. zum Meer. Blattnarben als Ringe (oben und unten dichter, in der Mitte weiter). Krone aus
     ~25–35 gefiederten Wedeln: junge stehen steil, ältere bogen aus und hängen, die ältesten sind braun
     und hängen am Stamm. Fiederblättchen hängen V-förmig nach unten, Wedel werden zur Spitze heller.
     Kokosnüsse sitzen in Büscheln direkt unter der Krone.
   - Tropischer Laubbaum (Regenbaum, Mango): kurzer, kräftiger Stamm mit Wurzelanläufen, gabelt sich
     früh in 3–4 schräg aufsteigende Hauptäste, die sich noch einmal teilen. Krone schirm-/kuppelförmig,
     breiter als hoch, aus mehreren Blattballen. Licht: Oberseiten gelbgrün, innen und unten dunkel
     blaugrün. Rinde graubraun, unten dunkler, Moosspuren am Fuß.
   - Felsen: Küstengranit bricht entlang von Klüften in große, flache Facetten mit scharfen Kanten
     (frische Bruchflächen heller), Basalt dunkler und kantiger. Oberseiten tragen Moos/Flechten in
     Flecken (grün bis graugrün), Unterseiten und Spalten liegen dunkler im Schatten.
     Erze: rostbraune Adern und dunkle, metallisch glänzende Knollen (Eisen), Gold in Quarzadern mit
     weißen Kristallen.
   - Wiese: nie einfarbig – große Flecken in mehreren Grüntönen, trockene, gelblichere Stellen,
     ein ausgefranster Übergang zum Sand, Trampelerde um Lager und Wege, Blumen wachsen in Gruppen
     einer Farbe. Gras: dunkler Halm-Fuß, helle Spitzen, wiegt in Böen, die über die Fläche wandern.
   - Stilisiert/Low-Poly: klare Silhouette vor Detail, Blattmassen als Volumen (verformte Icosphären),
     Licht/Schatten über Vertex-Farben statt Texturen, Windstärke als Vertex-Attribut
     (Stamm 0 → Spitzen 1), Gras instanziert mit Wind im Vertex-Shader.
   Leistung: je Art wenige Varianten, deren Geometrien geteilt werden; ein Material für alle Pflanzen;
   Wind läuft komplett im Vertex-Shader (kein JavaScript pro Baum). */

// gemeinsamer Wind-Takt (world.js setzt WIND.value = Zeit)
export const WIND = { value: 0 };
const WIND_GLSL = `
uniform float uWind;
vec2 windAt(vec2 p) {
  float gust = 0.55 + 0.45 * sin(uWind * 0.55 + p.x * 0.045 + p.y * 0.035);
  return vec2(sin(uWind * 1.7 + p.x * 0.5 + p.y * 0.23), 0.55 * cos(uWind * 1.3 + p.x * 0.31 + p.y * 0.47)) * gust;
}`;
// Wind im Vertex-Shader: verschiebt Weltposition um windAt() * Gewicht
function windy(m, weight, decl, key, bothUp = false) {
  m.onBeforeCompile = sh => {
    if (bothUp) sh.fragmentShader = sh.fragmentShader.replace('#include <normal_fragment_begin>', THREE.ShaderChunk.normal_fragment_begin.replace('float faceDirection = gl_FrontFacing ? 1.0 : - 1.0;', 'float faceDirection = 1.0;'));
    sh.uniforms.uWind = WIND;
    sh.vertexShader = sh.vertexShader
      .replace('#include <common>', '#include <common>\n' + WIND_GLSL + decl)
      .replace('#include <project_vertex>', `vec4 mvPosition = vec4(transformed, 1.0);
#ifdef USE_INSTANCING
  mvPosition = instanceMatrix * mvPosition;
#endif
  mvPosition = modelMatrix * mvPosition;
  mvPosition.xz += windAt(mvPosition.xz) * (${weight});
  mvPosition = viewMatrix * mvPosition;
  gl_Position = projectionMatrix * mvPosition;`);
  };
  m.customProgramCacheKey = () => key;
  return m;
}
const NAT = {
  solid: windy(new THREE.MeshStandardMaterial({ vertexColors: true, flatShading: true, roughness: 0.9 }), 'wind', '\nattribute float wind;', 'nat-solid'),
  leaf: windy(new THREE.MeshStandardMaterial({ vertexColors: true, flatShading: true, roughness: 0.85, side: THREE.DoubleSide }), 'wind', '\nattribute float wind;', 'nat-leaf'),
  stone: new THREE.MeshStandardMaterial({ vertexColors: true, flatShading: true, roughness: 0.95 }),
  iron: new THREE.MeshStandardMaterial({ vertexColors: true, flatShading: true, roughness: 0.35, metalness: 0.65 }),
  gold: new THREE.MeshStandardMaterial({ vertexColors: true, flatShading: true, roughness: 0.3, metalness: 0.6, emissive: 0x5a3a00, emissiveIntensity: 0.6 }),
};

// Rauschen im Raum (für Formen und Farben, deterministisch)
const h3 = (x, y, z) => { const s = Math.sin(x * 127.1 + y * 311.7 + z * 74.7) * 43758.5453; return s - Math.floor(s); };
function noise3(x, y, z) {
  const xi = Math.floor(x), yi = Math.floor(y), zi = Math.floor(z), xf = x - xi, yf = y - yi, zf = z - zi;
  const u = xf * xf * (3 - 2 * xf), v = yf * yf * (3 - 2 * yf), w = zf * zf * (3 - 2 * zf);
  const L = (a, b, t) => a + (b - a) * t;
  const c = (dx, dy, dz) => h3(xi + dx, yi + dy, zi + dz);
  return L(L(L(c(0, 0, 0), c(1, 0, 0), u), L(c(0, 1, 0), c(1, 1, 0), u), v), L(L(c(0, 0, 1), c(1, 0, 1), u), L(c(0, 1, 1), c(1, 1, 1), u), v), w);
}
const sstep = (a, b, t) => { t = Math.min(1, Math.max(0, (t - a) / (b - a))); return t * t * (3 - 2 * t); };
const C3 = h => new THREE.Color(h);

// Sammelt Dreiecke mit Farbe und Windgewicht und baut daraus eine BufferGeometry
class Nat {
  constructor() { this.p = []; this.c = []; this.w = []; }
  v(p, c, w = 0) { this.p.push(p.x, p.y, p.z); this.c.push(c.r, c.g, c.b); this.w.push(w); }
  tri(a, b, c, ca, cb = ca, cc = ca, wa = 0, wb = wa, wc = wa) { this.v(a, ca, wa); this.v(b, cb, wb); this.v(c, cc, wc); }
  geo() {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(this.p, 3));
    g.setAttribute('color', new THREE.Float32BufferAttribute(this.c, 3));
    g.setAttribute('wind', new THREE.Float32BufferAttribute(this.w, 1));
    g.computeVertexNormals(); g.computeBoundingSphere();
    return g;
  }
}
const merged = (...bs) => { const g = mergeGeometries(bs.map(b => b.geo())); g.computeBoundingSphere(); return g; };

// Röhre entlang einer Punktfolge (Stämme, Äste). rad(t, Winkel), col(t, Winkel, Ring), wind(t)
function tube(B, pts, sides, rad, col, wind, cap = true) {
  const n = pts.length, rings = [], ts = [];
  let ref = new THREE.Vector3(1, 0, 0.3).normalize();
  for (let i = 0; i < n; i++) {
    const T = pts[Math.min(n - 1, i + 1)].clone().sub(pts[Math.max(0, i - 1)]).normalize();
    const N = ref.clone().addScaledVector(T, -ref.dot(T));
    if (N.lengthSq() < 1e-6) N.set(0, 0, 1); N.normalize();
    const Bn = new THREE.Vector3().crossVectors(T, N); ref = N;
    const t = i / (n - 1), ring = [];
    for (let k = 0; k < sides; k++) {
      const a = k / sides * Math.PI * 2, r = rad(t, a);
      ring.push(pts[i].clone().addScaledVector(N, Math.cos(a) * r).addScaledVector(Bn, Math.sin(a) * r));
    }
    rings.push(ring); ts.push(t);
  }
  for (let i = 0; i < n - 1; i++) for (let k = 0; k < sides; k++) {
    const k1 = (k + 1) % sides, a = rings[i][k], b = rings[i][k1], c = rings[i + 1][k1], d = rings[i + 1][k];
    const ca = col(ts[i], k, i), cb = col(ts[i + 1], k, i), w0 = wind(ts[i]), w1 = wind(ts[i + 1]);
    B.tri(a, b, c, ca, ca, cb, w0, w0, w1); B.tri(a, c, d, ca, cb, cb, w0, w1, w1);
  }
  if (cap) { const e = pts[n - 1], ring = rings[n - 1], c = col(1, 0, n - 1), w = wind(1); for (let k = 0; k < sides; k++) B.tri(ring[k], ring[(k + 1) % sides], e, c, c, c, w, w, w); }
}
const bezier = (a, b, c, d, n) => { const cv = new THREE.CubicBezierCurve3(a, b, c, d); return cv.getPoints(n); };

// Blattballen / Busch-Kugel: verformte Icosphäre, Farbe je Ecke über col(Position, Richtung)
function blob(B, ctr, R, sy, seed, col, wind, detail = 1, spiky = 0.35) {
  const g = new THREE.IcosahedronGeometry(1, detail), p = g.attributes.position, d = new THREE.Vector3(), o = seed * 17.3;
  for (let i = 0; i < p.count; i += 3) {
    const tri = [];
    for (let j = 0; j < 3; j++) {
      d.fromBufferAttribute(p, i + j).normalize();
      const n1 = noise3(d.x * 1.8 + o, d.y * 1.8, d.z * 1.8), n2 = noise3(d.x * 4.5 + o, d.y * 4.5 + 3, d.z * 4.5);
      const k = 1 + (n1 - 0.5) * 0.45 + Math.max(0, n2 - 0.62) * spiky * 2;
      const pos = new THREE.Vector3(ctr.x + d.x * R * k, ctr.y + d.y * R * k * sy, ctr.z + d.z * R * k);
      tri.push([pos, col(pos, d.clone()), wind(pos)]);
    }
    B.tri(tri[0][0], tri[1][0], tri[2][0], tri[0][1], tri[1][1], tri[2][1], tri[0][2], tri[1][2], tri[2][2]);
  }
  g.dispose();
}

const VARIANTS = 6, CACHE = new Map();
const cached = (key, make) => { if (!CACHE.has(key)) CACHE.set(key, make()); return CACHE.get(key); };
function natMesh(geo, m, scale = 1) {
  const o = new THREE.Mesh(geo, m); o.scale.setScalar(scale); o.castShadow = true; o.receiveShadow = true; return o;
}

/* ---------- Laubbaum (Regenbaum/Mango) ---------- */

const LEAF_PAL = [
  { dark: 0x1d4f26, mid: 0x3a8a34, light: 0x9fd055 },     // sattes Grün
  { dark: 0x24502a, mid: 0x4a9438, light: 0xbcd85a },     // gelblich, sonnig
  { dark: 0x173f2a, mid: 0x2f7a3e, light: 0x7cc25a },     // tief blaugrün
];
function broadleafGeo(v) {
  const r = rng(2100 + v * 31), H = 4.2, trunk = new Nat(), crown = new Nat();
  const pal = LEAF_PAL[v % 3], dark = C3(pal.dark), mid = C3(pal.mid), light = C3(pal.light);
  const bark = C3(0x6a4a32), barkD = C3(0x3d2a1c), barkL = C3(0x8a6a4c), moss = C3(0x4f6a2a), c = new THREE.Color();
  const barkCol = (t, k, i) => { c.copy(barkD).lerp(bark, sstep(0, 0.35, t)); if ((k + i) % 3 === 0) c.lerp(barkL, 0.35); if (t < 0.12 && k % 4 < 2) c.lerp(moss, 0.45 * (1 - t / 0.12)); return c.clone(); };
  const lean = new THREE.Vector3((r() - 0.5) * 0.5, 0, (r() - 0.5) * 0.5);
  const forkY = H * (0.34 + r() * 0.08), fork = new THREE.Vector3(lean.x, forkY, lean.z);
  const R0 = H * 0.062;
  // Stamm mit Wurzelanläufen
  const buttress = 4 + Math.floor(r() * 2), bOff = r() * 6;
  tube(trunk, bezier(new THREE.Vector3(0, -0.1, 0), new THREE.Vector3(0, forkY * 0.4, 0), new THREE.Vector3(lean.x * 0.4, forkY * 0.75, lean.z * 0.4), fork, 7), 8,
    (t, a) => R0 * (1 - t * 0.35) * (1 + 0.9 * Math.pow(Math.max(0, Math.cos(a * buttress + bOff)), 3) * Math.pow(1 - t, 6)), barkCol, () => 0, false);
  // Hauptäste, die sich noch einmal teilen → Enden tragen die Blattballen
  const ends = [], nb = 3 + (r() > 0.5 ? 1 : 0), a0 = r() * 6.28;
  for (let i = 0; i < nb; i++) {
    const az = a0 + i / nb * Math.PI * 2 + (r() - 0.5) * 0.5, el = 0.55 + r() * 0.35, L = H * (0.3 + r() * 0.08);
    const dir = new THREE.Vector3(Math.cos(az) * Math.cos(el), Math.sin(el), Math.sin(az) * Math.cos(el));
    const end = fork.clone().addScaledVector(dir, L); end.y += L * 0.15;
    const mid1 = fork.clone().addScaledVector(dir, L * 0.45); mid1.y -= L * 0.05;
    tube(trunk, bezier(fork, mid1, end.clone().lerp(mid1, 0.3), end, 4), 6, t => R0 * (0.62 - t * 0.34), barkCol, t => t * 0.03);
    for (let s = -1; s <= 1; s += 2) {
      const az2 = az + s * (0.45 + r() * 0.3), l2 = H * (0.13 + r() * 0.06);
      const tip = end.clone().add(new THREE.Vector3(Math.cos(az2) * l2, l2 * (0.5 + r() * 0.5), Math.sin(az2) * l2));
      tube(trunk, [end, end.clone().lerp(tip, 0.5).add(new THREE.Vector3(0, 0.05, 0)), tip], 5, t => R0 * (0.28 - t * 0.16), barkCol, t => 0.03 + t * 0.03);
      ends.push(tip);
    }
  }
  // Krone: Ballen an den Astenden plus eine zentrale Kuppel
  const top = Math.max(...ends.map(e => e.y)) + H * 0.25, bot = Math.min(...ends.map(e => e.y)) - H * 0.12;
  const cx = ends.reduce((s, e) => s + e.x, 0) / ends.length, cz = ends.reduce((s, e) => s + e.z, 0) / ends.length;
  const Rc = Math.max(...ends.map(e => Math.hypot(e.x - cx, e.z - cz))) + H * 0.2;
  let bk = 1;
  const leafCol = (p, d) => {
    const h = sstep(bot, top, p.y), rad = Math.min(1, Math.hypot(p.x - cx, p.z - cz) / Rc);
    c.copy(dark).lerp(mid, 0.25 + h * 0.75);
    c.lerp(light, Math.pow(Math.max(0, d.y), 1.3) * (0.45 + 0.5 * h));
    c.multiplyScalar(bk * (0.8 + 0.25 * rad) * (0.92 + noise3(p.x * 2.1, p.y * 2.1, p.z * 2.1) * 0.2));
    return c.clone();
  };
  const leafWind = p => 0.04 + 0.06 * sstep(bot, top, p.y);
  ends.forEach((e, i) => (bk = 0.9 + r() * 0.22) && blob(crown, e.clone().add(new THREE.Vector3(0, H * 0.07, 0)), H * (0.19 + r() * 0.06), 0.75, v * 10 + i, leafCol, leafWind, 1));
  bk = 1.05;
  blob(crown, new THREE.Vector3(cx, top - H * 0.17, cz), H * 0.3, 0.62, v * 10 + 9, leafCol, leafWind, 1);
  for (let i = 0; i < 3; i++) { const a = r() * 6.28; blob(crown, new THREE.Vector3(cx + Math.cos(a) * Rc * 0.45, top - H * 0.24, cz + Math.sin(a) * Rc * 0.45), H * 0.2, 0.7, v * 10 + 20 + i, leafCol, leafWind, 1); }
  // Blüten (Flammenbaum-Variante) oder Mangos
  if (v % 3 === 1) {
    const fl = C3(0xe8552e), fl2 = C3(0xf59a2e);
    for (let i = 0; i < 26; i++) {
      const e = ends[i % ends.length], a = r() * 6.28, R = H * 0.17;
      const p = e.clone().add(new THREE.Vector3(Math.cos(a) * R * 0.8, H * 0.06 + R * 0.55 * r(), Math.sin(a) * R * 0.8));
      const s = H * 0.03, w = leafWind(p);
      crown.tri(p.clone().add(new THREE.Vector3(-s, 0, 0)), p.clone().add(new THREE.Vector3(s, 0, s * 0.3)), p.clone().add(new THREE.Vector3(0, s * 1.4, -s * 0.2)), i % 2 ? fl : fl2, fl, fl2, w, w, w);
    }
  } else if (v % 3 === 0) {
    const m1 = C3(0x9ab83a), m2 = C3(0xe8a23a);
    for (let i = 0; i < 6; i++) {
      const e = ends[i % ends.length], p = e.clone().add(new THREE.Vector3((r() - 0.5) * 0.4, -H * 0.05, (r() - 0.5) * 0.4));
      blob(crown, p, H * 0.025, 1.3, 50 + i, () => (i % 2 ? m1 : m2), () => leafWind(p), 0, 0);
    }
  }
  return merged(trunk, crown);
}

/* ---------- Kokospalme ---------- */

function palmGeo(v) {
  const r = rng(1100 + v * 37), H = 5, trunk = new Nat(), fronds = new Nat(), c = new THREE.Color();
  const lean = H * (0.12 + r() * 0.2), dir = r() * 6.28;
  const top = new THREE.Vector3(Math.cos(dir) * lean, H, Math.sin(dir) * lean);
  const pts = bezier(new THREE.Vector3(0, -0.1, 0), new THREE.Vector3(0, H * 0.35, 0), new THREE.Vector3(top.x * 0.55, H * 0.72, top.z * 0.55), top, 22);
  const ringL = C3(0x9a7a58), ringM = C3(0x7d6046), ringD = C3(0x4f3b2a), base = C3(0x5e4836);
  // Blattnarben: dunkle, leicht vorstehende Ringe, oben und unten dichter
  const ringAt = t => { const k = t * 14 + Math.sin(t * Math.PI) * 2.2; return k - Math.floor(k); };
  tube(trunk, pts, 7,
    (t, a) => H * (0.034 + 0.03 * Math.pow(1 - t, 5) - 0.008 * t) * (ringAt(t) < 0.18 ? 1.08 : 1) * (1 + 0.04 * Math.cos(a * 3)),
    (t, k) => { c.copy(ringAt(t) < 0.18 ? ringD : (k % 2 ? ringL : ringM)); if (t < 0.1) c.lerp(base, 1 - t / 0.1); return c.clone(); },
    t => t * t * 0.05, false);
  // Blattansatz und Kokosnüsse
  const crownC = C3(0x6a6a2a), crownD = C3(0x4a4a22);
  blob(trunk, top.clone().add(new THREE.Vector3(0, -0.05, 0)), H * 0.055, 1.1, 7, (p, d) => (d.y > 0 ? crownC : crownD), () => 0.05, 0, 0.2);
  const nuts = 3 + Math.floor(r() * 3), nut = [C3(0x6f8a2a), C3(0x5b3d1f), C3(0x8a9a3a)];
  for (let i = 0; i < nuts; i++) {
    const a = i / nuts * 6.28 + r(), p = top.clone().add(new THREE.Vector3(Math.cos(a) * H * 0.05, -H * 0.045 - r() * H * 0.02, Math.sin(a) * H * 0.05));
    blob(trunk, p, H * 0.032, 1.05, 20 + i, (q, d) => nut[i % 3].clone().multiplyScalar(0.8 + 0.25 * Math.max(0, d.y)), () => 0.05, 0, 0);
  }
  // Wedel: Mittelrippe als Bogen, Fiederblättchen hängen V-förmig
  const n = 12 + Math.floor(r() * 3), fBase = C3(0x2a6a26), fMid = C3(0x3f8f30), fTip = C3(0x8cc84a), rachis = C3(0xa8a050);
  const dryC = C3(0x9a7038), dryT = C3(0xc2a060);
  for (let i = 0; i < n + 3; i++) {
    const dry = i >= n, az = i * 2.39996 + r() * 0.3;
    const L = H * (dry ? 0.36 : 0.36 + r() * 0.12), rise = dry ? -0.9 : (i < 4 ? 0.85 : 0.35) + r() * 0.3, droop = dry ? 0.4 : (i < 4 ? 0.55 : 0.95) + r() * 0.35;
    const hd = new THREE.Vector3(Math.cos(az), 0, Math.sin(az)), side = new THREE.Vector3(-hd.z, 0, hd.x);
    const P = s => top.clone().addScaledVector(hd, L * s * (dry ? 0.5 : 1)).add(new THREE.Vector3(0, L * (rise * s - droop * s * s) + (dry ? -L * 0.25 * s : 0), 0));
    const segs = 9;
    for (let k = 0; k < segs; k++) {
      const s0 = k / segs, s1 = (k + 1) / segs, p0 = P(s0), p1 = P(s1);
      const w0 = Math.pow(s0, 1.4) * 0.16, w1 = Math.pow(s1, 1.4) * 0.16;
      const tng = p1.clone().sub(p0).normalize();
      // Mittelrippe als schmales Band
      const rw = H * 0.008 * (1 - s0);
      fronds.tri(p0.clone().addScaledVector(side, rw), p0.clone().addScaledVector(side, -rw), p1, dry ? dryC : rachis, dry ? dryC : rachis, dry ? dryC : rachis, w0, w0, w1);
      if (s0 < 0.08) continue;
      const len = L * 0.3 * Math.pow(Math.sin(Math.PI * Math.min(1, s0 * 0.95 + 0.08)), 0.7), hang = 0.55 + s0 * 0.5;
      for (const sd of [1, -1]) {
        const out = side.clone().multiplyScalar(sd * Math.cos(hang)).add(new THREE.Vector3(0, -Math.sin(hang), 0)).addScaledVector(tng, 0.45).normalize();
        const tip = p0.clone().lerp(p1, 0.5).addScaledVector(out, len), wt = Math.pow(s0, 1.4) * 0.16 + 0.03;
        const cb = dry ? dryC : c.copy(fBase).lerp(fMid, s0).clone(), ct = dry ? dryT : c.copy(fMid).lerp(fTip, 0.4 + s0 * 0.6).clone();
        fronds.tri(p0, p1, tip, cb, cb, ct, w0, w1, wt);
        // zweites, etwas versetztes Blättchen für dichtere Wedel (nur im breiten Mittelteil)
        if (s0 > 0.7) continue;
        const tip2 = p1.clone().addScaledVector(out, len * 0.9).add(new THREE.Vector3(0, -len * 0.08, 0));
        fronds.tri(p0.clone().lerp(p1, 0.5), p1, tip2, cb, cb, ct, (w0 + w1) / 2, w1, wt);
      }
    }
  }
  return { trunk: trunk.geo(), fronds: fronds.geo() };
}

/* ---------- Büsche, Farne, hohes Gras ---------- */

function bushGeo(v, berries = false) {
  const r = rng(4100 + v * 13 + (berries ? 500 : 0)), B = new Nat(), c = new THREE.Color(), S = 0.75;
  const pal = LEAF_PAL[(v + 1) % 3], dark = C3(pal.dark), mid = C3(pal.mid), light = C3(pal.light);
  const col = (p, d) => { c.copy(dark).lerp(mid, sstep(0, S * 1.1, p.y)).lerp(light, Math.pow(Math.max(0, d.y), 2) * 0.55); c.multiplyScalar(0.9 + noise3(p.x * 3, p.y * 3, p.z * 3) * 0.2); return c.clone(); };
  const n = 4 + Math.floor(r() * 3);
  for (let i = 0; i < n; i++) {
    const a = r() * 6.28, d = i ? S * (0.25 + r() * 0.3) : 0, R = S * (i ? 0.3 + r() * 0.15 : 0.45);
    blob(B, new THREE.Vector3(Math.cos(a) * d, R * 0.7 + (i ? 0 : S * 0.1), Math.sin(a) * d), R, 0.85, v * 7 + i, col, p => Math.max(0, p.y) * 0.05, 1, 0.5);
  }
  if (berries) {
    const bc = [C3(0xc8283c), C3(0x8a2a6a), C3(0xe0405a)];
    for (let i = 0; i < 11; i++) {
      const a = r() * 6.28, el = r() * 1.0, R = S * 0.5;
      const p = new THREE.Vector3(Math.cos(a) * Math.cos(el) * R, S * 0.32 + Math.sin(el) * R * 0.75, Math.sin(a) * Math.cos(el) * R);
      for (let j = 0; j < 2; j++) blob(B, p.clone().add(new THREE.Vector3((j - 0.5) * 0.05, -j * 0.02, (j % 2) * 0.04)), 0.04, 1, 60 + i * 3 + j, (q, d) => bc[(i + j) % 3].clone().multiplyScalar(0.75 + 0.4 * Math.max(0, d.y)), () => 0.03, 0, 0);
    }
  }
  return B.geo();
}
// Grashalm-Büschel (auch Ziergras): Halm = Viereck + Spitze, Fuß dunkel, Spitze hell, biegt sich nach außen
function bladeTuft(B, r, n, H, rad, base, tipC, windK) {
  const c = new THREE.Color();
  for (let i = 0; i < n; i++) {
    const a = r() * 6.28, d = Math.sqrt(r()) * rad, h = H * (0.55 + r() * 0.65), w = H * (0.07 + r() * 0.04);
    const bx = Math.cos(a) * d, bz = Math.sin(a) * d, lean = 0.2 + r() * 0.55 + d / rad * 0.3, la = a + (r() - 0.5) * 0.8;
    const o = new THREE.Vector3(Math.cos(la), 0, Math.sin(la)), side = new THREE.Vector3(-o.z, 0, o.x).multiplyScalar(w);
    const P = s => new THREE.Vector3(bx, h * s, bz).addScaledVector(o, h * lean * s * s);
    const p0 = P(0), p1 = P(0.55), p3 = P(1), s1 = side.clone().multiplyScalar(0.7);
    const c1 = c.copy(base).lerp(tipC, 0.55).clone(), W1 = 0.3 * windK;
    B.tri(p0.clone().add(side), p0.clone().sub(side), p1.clone().sub(s1), base, base, c1, 0, 0, W1);
    B.tri(p0.clone().add(side), p1.clone().sub(s1), p1.clone().add(s1), base, c1, c1, 0, W1, W1);
    B.tri(p1.clone().add(s1), p1.clone().sub(s1), p3, c1, c1, tipC, W1, W1, windK);
  }
}
// Farnwedel: gebogene Rippe mit gegenständigen, kleiner werdenden Fiedern
function fernFrond(B, az, L, rise, col0, col1, windK) {
  const hd = new THREE.Vector3(Math.cos(az), 0, Math.sin(az)), side = new THREE.Vector3(-hd.z, 0, hd.x), c = new THREE.Color();
  const P = s => hd.clone().multiplyScalar(L * s).add(new THREE.Vector3(0, L * (rise * s - 0.9 * s * s) + 0.02, 0));
  const segs = 8;
  for (let k = 0; k < segs; k++) {
    const s0 = k / segs, s1 = (k + 1) / segs, p0 = P(s0), p1 = P(s1), w0 = s0 * s0 * windK, w1 = s1 * s1 * windK;
    const len = L * 0.22 * Math.sin(Math.PI * Math.min(1, s0 * 0.9 + 0.12)), cc = c.copy(col0).lerp(col1, s0).clone();
    for (const sd of [1, -1]) {
      const tip = p0.clone().lerp(p1, 0.6).addScaledVector(side, sd * len).add(new THREE.Vector3(0, -len * 0.25, 0)).addScaledVector(hd, len * 0.35);
      B.tri(p0, p1, tip, col0, cc, col1, w0, w1, (w0 + w1) / 2 + 0.01);
    }
  }
}
function tallGrassGeo(v) {
  const r = rng(6100 + v * 11), B = new Nat();
  bladeTuft(B, r, 16, 0.6, 0.22, C3(0x2f6a24), C3(0xb9d86a), 0.12);
  bladeTuft(B, r, 5, 0.75, 0.1, C3(0x4a7a2a), C3(0xd8cf80), 0.14);   // ein paar trockene Rispen
  const f0 = C3(0x245e22), f1 = C3(0x78b844);
  for (let i = 0; i < 6; i++) fernFrond(B, i / 6 * 6.28 + v, 0.42 + r() * 0.12, 0.9, f0, f1, 0.06);
  return B.geo();
}

/* ---------- Felsen, Kiesel, Erze ---------- */

const ROCK_PAL = [
  { base: 0x9a948a, dark: 0x6d675f, fresh: 0xbab4a6 },   // heller Küstengranit
  { base: 0x6e6b66, dark: 0x4a4744, fresh: 0x8f8b84 },   // dunkler Basalt
  { base: 0x8f8a7a, dark: 0x625c50, fresh: 0xb2ab98 },   // warmer, gelblicher Granit
  { base: 0x858a8c, dark: 0x5a5e60, fresh: 0xa8adb0 },   // kühler, grauer Stein
];
// Ein Felsbrocken: verformte Icosphäre, an zufälligen Kluftebenen abgeschnitten → flache Bruchflächen
function rockPiece(B, seed, at, size, pal, { moss = 0.5, cuts = 5, detail = 2, squash = 0.7, ore = null } = {}) {
  const r = rng(seed), g = new THREE.IcosahedronGeometry(1, detail), p = g.attributes.position, o = seed * 3.7;
  const sx = 0.9 + r() * 0.4, sz = 0.85 + r() * 0.35, sy = squash * (0.85 + r() * 0.3);
  const planes = [];
  for (let i = 0; i < cuts; i++) {
    const a = r() * 6.28, el = i === 0 ? 1.2 + r() * 0.3 : (r() - 0.3) * 1.1;
    planes.push({ n: new THREE.Vector3(Math.cos(a) * Math.cos(el), Math.sin(el), Math.sin(a) * Math.cos(el)), d: 0.6 + r() * 0.2 });
  }
  const veins = ore ? [0, 1].map(() => ({ n: new THREE.Vector3(r() - 0.5, (r() - 0.5) * 0.6, r() - 0.5).normalize(), d: (r() - 0.5) * 0.6 })) : [];
  const base = C3(pal.base), dark = C3(pal.dark), fresh = C3(pal.fresh), mossC = C3(0x5d8a34), mossL = C3(0x86a84a), lichen = C3(0xa8ab84);
  const pos = [], d = new THREE.Vector3();
  for (let i = 0; i < p.count; i++) {
    d.fromBufferAttribute(p, i).normalize();
    const k = 1 + (noise3(d.x * 1.6 + o, d.y * 1.6, d.z * 1.6) - 0.5) * 0.35 + (noise3(d.x * 4 + o, d.y * 4, d.z * 4) - 0.5) * 0.08;
    const q = new THREE.Vector3(d.x * k * sx, d.y * k, d.z * k * sz);
    for (const pl of planes) { const t = q.dot(pl.n); if (t > pl.d) q.addScaledVector(pl.n, -(t - pl.d)); }
    q.y *= sy; if (q.y < -0.18) q.y = -0.18 - (q.y + 0.18) * 0.15;
    pos.push(q.multiplyScalar(size).add(at));
  }
  const c = new THREE.Color(), e1 = new THREE.Vector3(), e2 = new THREE.Vector3(), fn = new THREE.Vector3(), ctr = new THREE.Vector3();
  for (let i = 0; i < pos.length; i += 3) {
    const a = pos[i], b = pos[i + 1], cc = pos[i + 2];
    fn.crossVectors(e1.subVectors(b, a), e2.subVectors(cc, a)).normalize();
    ctr.copy(a).add(b).add(cc).multiplyScalar(1 / 3);
    const lc = ctr.clone().sub(at).divideScalar(size);
    const nz = noise3(ctr.x * 1.3 / size + o, ctr.y * 1.3 / size, ctr.z * 1.3 / size);
    c.copy(base).lerp(dark, sstep(0.2, -0.6, fn.y) * 0.8);                       // Unterseiten im Schatten
    c.lerp(dark, Math.max(0, Math.sin(lc.y * 9 + nz * 3)) * 0.18);                 // Schichtung
    const nn = fn.clone(); nn.y /= sy;
    if (planes.some(pl => Math.abs(nn.normalize().dot(pl.n)) > 0.985)) c.lerp(fresh, 0.55);   // frische Bruchfläche
    c.multiplyScalar(0.92 + h3(ctr.x, ctr.y, ctr.z) * 0.16);
    let ov = false;
    if (ore) for (const vn of veins) { const t = Math.abs(lc.dot(vn.n) - vn.d); if (t < 0.075) { c.copy(t < 0.035 ? ore.core : ore.edge).multiplyScalar(0.9 + h3(ctr.z, ctr.x, 1) * 0.2); ov = true; break; } }
    if (!ov && fn.y > 0.45 && moss > 0) {
      const m = sstep(0.45, 0.85, fn.y) * sstep(0.35, 0.6, nz + moss * 0.35);
      if (m > 0) c.lerp(nz > 0.6 ? mossL : (nz > 0.45 ? mossC : lichen), Math.min(0.9, m * 1.2));
    }
    B.tri(a, b, cc, c.clone());
  }
  g.dispose();
  return pos;
}
function rockGeo(v, ore = null) {
  const r = rng(8100 + v * 19 + (ore ? 300 : 0)), B = new Nat(), pal = ROCK_PAL[ore ? (ore.pal ?? 1) : v % 4];
  const S = 1;
  rockPiece(B, 8100 + v * 19, new THREE.Vector3(0, S * 0.12, 0), S, pal, { moss: ore ? 0.15 : 0.35 + (v % 3) * 0.25, cuts: 7 + (v % 3), squash: 0.66 + r() * 0.2, ore });
  const n = 1 + Math.floor(r() * 2);
  for (let i = 0; i < n; i++) {
    const a = r() * 6.28, d = S * (0.9 + r() * 0.35), s = S * (0.3 + r() * 0.2);
    rockPiece(B, 8200 + v * 19 + i, new THREE.Vector3(Math.cos(a) * d, s * 0.1, Math.sin(a) * d), s, pal, { moss: 0.3, cuts: 5, detail: 1, ore: ore && i === 0 ? ore : null });
  }
  for (let i = 0; i < 4; i++) {   // Splitter am Fuß
    const a = r() * 6.28, d = S * (0.85 + r() * 0.6);
    rockPiece(B, 8300 + v * 19 + i, new THREE.Vector3(Math.cos(a) * d, 0, Math.sin(a) * d), S * (0.08 + r() * 0.07), pal, { moss: 0, cuts: 2, detail: 0, squash: 0.6 });
  }
  return B.geo();
}
// Kristalle und Knollen der Erzbrocken (eigenes, glänzendes Material)
function oreCrystalGeo(v, kind) {
  const r = rng(9100 + v * 23 + (kind === 'gold' ? 77 : 0)), B = new Nat(), c = new THREE.Color();
  const cols = kind === 'gold' ? [C3(0xf2c230), C3(0xffe07a), C3(0xd99a1a)] : [C3(0x5a5250), C3(0x7a6a64), C3(0x8a4a2a)];
  const quartz = [C3(0xf2f0ea), C3(0xd8e4ea)];
  const n = kind === 'gold' ? 4 : 5;
  for (let g = 0; g < n; g++) {
    const a = g / n * 6.28 + r() * 0.8, el = 0.25 + r() * 0.75, R = 0.78;
    const base = new THREE.Vector3(Math.cos(a) * Math.cos(el) * R * 1.05, 0.12 + Math.sin(el) * R * 0.55, Math.sin(a) * Math.cos(el) * R * 1.05);
    const nrm = base.clone().setY(base.y * 1.6).normalize();
    const cnt = 2 + Math.floor(r() * 3);
    for (let k = 0; k < cnt; k++) {
      const quartzy = kind === 'gold' && k > 0;
      const dir = nrm.clone().add(new THREE.Vector3(r() - 0.5, r() - 0.3, r() - 0.5).multiplyScalar(0.8)).normalize();
      const len = (quartzy ? 0.22 : 0.14) + r() * 0.12, w = quartzy ? 0.045 : 0.06 + r() * 0.03;
      const p0 = base.clone().addScaledVector(dir, -0.05);
      if (quartzy || (kind === 'iron' && k === 0 && g % 2)) {
        // sechseckiger Kristall mit Spitze
        const col0 = quartzy ? quartz[k % 2] : cols[0];
        tube(B, [p0, p0.clone().addScaledVector(dir, len)], 6, () => w, (t, kk) => c.copy(col0).multiplyScalar(kk % 2 ? 0.85 : 1).clone(), () => 0, false);
        const top = p0.clone().addScaledVector(dir, len), tip = top.clone().addScaledVector(dir, w * 1.8);
        const ring = []; const ax = new THREE.Vector3(1, 0, 0); if (Math.abs(dir.x) > 0.9) ax.set(0, 0, 1);
        const N = ax.clone().addScaledVector(dir, -ax.dot(dir)).normalize(), Bn = new THREE.Vector3().crossVectors(dir, N);
        for (let s = 0; s < 6; s++) { const an = s / 6 * 6.28; ring.push(top.clone().addScaledVector(N, Math.cos(an) * w).addScaledVector(Bn, Math.sin(an) * w)); }
        for (let s = 0; s < 6; s++) B.tri(ring[s], ring[(s + 1) % 6], tip, c.copy(col0).multiplyScalar(1.05).clone());
      } else {
        // Erzknolle / Nugget
        blob(B, base.clone().addScaledVector(dir, 0.03 + k * 0.05).add(new THREE.Vector3((r() - 0.5) * 0.12, 0, (r() - 0.5) * 0.12)), 0.07 + r() * 0.05, 0.8, g * 5 + k + v * 31,
          (p, d) => cols[(g + k) % 3].clone().multiplyScalar(0.8 + 0.35 * Math.max(0, d.y)), () => 0, 0, 0.6);
      }
    }
  }
  return B.geo();
}
const ORE = {
  iron: { core: C3(0x7a3a22), edge: C3(0xa0603e), pal: 1 },
  gold: { core: C3(0xe8b020), edge: C3(0xe8e2d0), pal: 0 },
};
function pebblesGeo(v) {
  const r = rng(7100 + v * 7), B = new Nat();
  const pals = [{ base: 0xb8b0a0, dark: 0x8a8274, fresh: 0xd0c8b8 }, { base: 0x8e8a84, dark: 0x6a6660, fresh: 0xa8a49c }, { base: 0xa89a84, dark: 0x7a6e5c, fresh: 0xc4b8a2 }];
  const n = 3 + (v % 3);
  for (let i = 0; i < n; i++) {
    const a = r() * 6.28, d = i ? 0.12 + r() * 0.22 : 0, s = (i ? 0.08 : 0.15) + r() * 0.06;
    rockPiece(B, 7100 + v * 7 + i, new THREE.Vector3(Math.cos(a) * d, s * 0.25, Math.sin(a) * d), s, pals[(v + i) % 3], { moss: 0, cuts: 2, detail: 1, squash: 0.55 });
  }
  return B.geo();
}

/* ---------- Abbaubare Rohstoffe ---------- */

function natNode(name, ...meshes) { const g = new THREE.Group(); meshes.forEach(m => g.add(m)); g.userData.name = name; return g; }
function berryBush(seed, size) {
  const geo = cached('beeren' + seed % VARIANTS, () => bushGeo(seed % VARIANTS, true));
  return natNode('Beerenbusch', natMesh(geo, NAT.solid, size));
}

/* ---------- Wiese: instanzierte Grasbüschel, Blumen, Steinchen, Farne ---------- */

// Gras: Normalen zeigen nach oben (wirkt wie Teil des Bodens), Farbe: Vertex-Verlauf × Instanzfarbe
const grassMat = windy(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 1, side: THREE.DoubleSide }), 'wind', '\nattribute float wind;', 'nat-grass', true);
// Blumen: nur die (weißen) Blütenblätter nehmen die Instanzfarbe an, Stiel und Mitte bleiben
const flowerMat = windy(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.8, side: THREE.DoubleSide }), 'wind', '\nattribute float wind;', 'nat-flower', true);
{
  const prev = flowerMat.onBeforeCompile;
  flowerMat.onBeforeCompile = sh => {
    prev(sh);
    sh.vertexShader = sh.vertexShader.replace('#include <color_vertex>', THREE.ShaderChunk.color_vertex.replace('vColor.rgb *= instanceColor.rgb;', 'vColor.rgb *= mix(vec3(1.0), instanceColor.rgb, step(2.95, color.r + color.g + color.b));'));
  };
}
const upNormals = g => { const n = g.attributes.normal; for (let i = 0; i < n.count; i++) n.setXYZ(i, 0, 1, 0); return g; };
export function meadowParts() {
  return cached('wiese', () => {
    const r = rng(515);
    const tuft = new Nat(); bladeTuft(tuft, r, 11, 0.26, 0.14, C3(0x4a8a32), C3(0xa2cc62), 0.14);
    const fl = new Nat(), stem = C3(0x4a8a34), white = C3(0xffffff), mid = C3(0xf5d23a);
    for (let k = 0; k < 3; k++) {   // drei Blüten auf unterschiedlich hohen Stielen
      const a = k * 2.1, d = k ? 0.07 : 0, h = 0.2 + k * 0.05 - (k === 2 ? 0.09 : 0);
      const b = new THREE.Vector3(Math.cos(a) * d, 0, Math.sin(a) * d), top = b.clone().add(new THREE.Vector3(0.02, h, 0.01)), s = new THREE.Vector3(0.012, 0, 0.012);
      fl.tri(b.clone().add(s), b.clone().sub(s), top, stem, stem, stem, 0, 0, 0.12);
      const R = 0.08 - k * 0.01;
      for (let i = 0; i < 5; i++) {
        const a0 = i / 5 * 6.28, a1 = a0 + 0.9;
        fl.tri(top, top.clone().add(new THREE.Vector3(Math.cos(a0) * R, 0.012, Math.sin(a0) * R)), top.clone().add(new THREE.Vector3(Math.cos(a1) * R, 0.012, Math.sin(a1) * R)), white, white, white, 0.12, 0.13, 0.13);
      }
      const ctr = top.clone().add(new THREE.Vector3(0, 0.018, 0));
      for (let i = 0; i < 3; i++) { const a0 = i / 3 * 6.28; fl.tri(ctr, ctr.clone().add(new THREE.Vector3(Math.cos(a0) * 0.015, -0.01, Math.sin(a0) * 0.015)), ctr.clone().add(new THREE.Vector3(Math.cos(a0 + 2.1) * 0.015, -0.01, Math.sin(a0 + 2.1) * 0.015)), mid, mid, mid, 0.12, 0.12, 0.12); }
      bladeTuft(fl, r, 2, 0.12, 0.04, C3(0x3d7a2c), C3(0x8ac25a), 0.08);
    }
    const peb = new Nat();
    rockPiece(peb, 77, new THREE.Vector3(0, 0.02, 0), 0.1, { base: 0xdedad4, dark: 0xa8a49e, fresh: 0xeeeae4 }, { moss: 0, cuts: 2, detail: 0, squash: 0.55 });
    const fern = new Nat(), f0 = C3(0x235a22), f1 = C3(0x7ab846);
    for (let i = 0; i < 7; i++) fernFrond(fern, i / 7 * 6.28 + r() * 0.3, 0.42 + r() * 0.12, 0.95, f0, f1, 0.07);
    return {
      tuft: upNormals(tuft.geo()), flower: upNormals(fl.geo()), pebble: peb.geo(), fern: fern.geo(),
      grassMat, flowerMat, stoneMat: NAT.stone, fernMat: NAT.leaf,
    };
  });
}

function sugarCane(seed) {
  const g = new THREE.Group(), r = rng(seed);
  for (let i = 0; i < 7; i++) {
    const h = 1.2 + r() * 0.8, a = r() * 6.28, d = r() * 0.3, x = Math.cos(a) * d, z = Math.sin(a) * d;
    for (let s = 0; s < 4; s++) { const seg = cyl(0.035, 0.04, h / 4 - 0.02, s % 2 ? 0x8fbf3a : 0x7aa832, 5, x, h / 8 + s * h / 4, z); g.add(seg); g.add(cyl(0.045, 0.045, 0.025, 0x5f7a2a, 5, x, s * h / 4 + 0.01, z)); }
    const leaf = box(0.02, 0.5, 0.08, 0x5fae42, x + 0.1, h - 0.1, z); leaf.rotation.z = -0.7; leaf.rotation.y = a; g.add(leaf);
  }
  bake(g); return g;
}
function driftwood(seed) {
  const g = new THREE.Group(), r = rng(seed);
  for (let i = 0; i < 3; i++) { const p = box(0.9 + r() * 0.5, 0.06, 0.16, tint(0x9a8a74, r, 0.2), (r() - 0.5) * 0.4, 0.05 + i * 0.05, (r() - 0.5) * 0.5); p.rotation.y = r() * 3; p.rotation.z = (r() - 0.5) * 0.2; g.add(p); }
  const c = createCrate(0.34, r); c.position.set(0.3, 0, 0.2); c.rotation.set(0.1, 0.6, 0.15); g.add(c);
  g.add(rope([V(-0.3, 0.12, -0.1), V(0, 0.05, 0.1), V(0.25, 0.2, 0.2)], 0.012));
  bake(g); return g;
}
// Kleiner Fisch (Nase +x, Länge ≈ 1): spindelförmiger Körper, Rücken dunkel, Bauch hell, Gabelschwanz,
// Rücken-, Brust- und Afterflosse, Augen. Geschwommen wird im Vertex-Shader (fishMaterial).
const FISH_PAL = [
  { back: 0x24506e, side: 0x8fb8c8, belly: 0xf2f4ee, fin: 0x5f8ea8, stripe: 0xe8c040 },   // Makrele, gelber Seitenstreif
  { back: 0x2e6a5a, side: 0x9cc8b0, belly: 0xf4f0dc, fin: 0xe0b030, stripe: 0xf0d050 },   // Gelbschwanz
  { back: 0x3a4a7a, side: 0xa8b4d8, belly: 0xf0f0f4, fin: 0x4a6ab0, stripe: 0x7ad0e8 },   // blaue Riffmakrele
];
function fishShape(B, pal) {
  const back = C3(pal.back), side = C3(pal.side), belly = C3(pal.belly), fin = C3(pal.fin), stripe = C3(pal.stripe), eye = C3(0x101418), eyeW = C3(0xf4f0e0);
  const N = 8, prof = [[-0.5, 0.035], [-0.42, 0.06], [-0.25, 0.12], [-0.05, 0.155], [0.15, 0.145], [0.3, 0.11], [0.42, 0.06], [0.5, 0]];
  const ring = ([x, h], k) => { const a = k / N * Math.PI * 2; return new THREE.Vector3(x, Math.cos(a) * h, Math.sin(a) * h * 0.5); };
  const col = (k, x) => { const up = Math.cos(k / N * Math.PI * 2); return up > 0.6 ? back : up > 0.1 ? (Math.abs(x + 0.05) < 0.28 && up < 0.4 ? side.clone().lerp(stripe, 0.5) : side) : up > -0.6 ? side.clone().lerp(belly, 0.5) : belly; };
  const T = (a, b, c, ca, cb = ca, cc = ca) => B.tri(a, b, c, ca, cb, cc);
  for (let i = 0; i < prof.length - 1; i++) for (let k = 0; k < N; k++) {
    const a = ring(prof[i], k), b = ring(prof[i], k + 1), c = ring(prof[i + 1], k + 1), d = ring(prof[i + 1], k);
    const ca = col(k + 0.5, prof[i][0]);
    if (i === prof.length - 2) T(a, c, b, ca); else { T(a, c, b, ca); T(a, d, c, ca); }
  }
  for (let k = 0; k < N; k++) T(ring(prof[0], k), ring(prof[0], k + 1), V(-0.5, 0, 0), col(k + 0.5, -0.5));
  // Gabelschwanz
  const t0 = V(-0.48, 0, 0);
  T(t0, V(-0.78, 0.2, 0), V(-0.68, 0.02, 0), fin); T(t0, V(-0.68, -0.02, 0), V(-0.78, -0.2, 0), fin);
  T(t0, V(-0.68, 0.02, 0), V(-0.68, -0.02, 0), fin);
  // Rücken- und Afterflosse
  T(V(-0.12, 0.15, 0), V(0.12, 0.14, 0), V(-0.14, 0.27, 0), fin);
  T(V(-0.3, 0.09, 0), V(-0.14, 0.13, 0), V(-0.36, 0.17, 0), fin);
  T(V(-0.32, -0.07, 0), V(-0.14, -0.11, 0), V(-0.36, -0.15, 0), fin);
  // Brustflossen
  for (const s of [1, -1]) {
    T(V(0.2, -0.04, s * 0.06), V(0.12, -0.02, s * 0.07), V(0.02, -0.09, s * 0.15), fin);
    // Auge: heller Ring, dunkle Pupille (leicht vor der Körperfläche)
    const e = V(0.36, 0.03, s * 0.043), r1 = 0.028, r2 = 0.016;
    for (let k = 0; k < 5; k++) {
      const a0 = k / 5 * 6.28, a1 = (k + 1) / 5 * 6.28, P = (a, r, dz) => V(e.x + Math.cos(a) * r, e.y + Math.sin(a) * r, e.z + s * dz);
      s > 0 ? T(P(a0, r1, 0), P(a1, r1, 0), P(0, 0, 0.004), eyeW) : T(P(a1, r1, 0), P(a0, r1, 0), P(0, 0, 0.004), eyeW);
      s > 0 ? T(P(a0, r2, 0.005), P(a1, r2, 0.005), P(0, 0, 0.008), eye) : T(P(a1, r2, 0.005), P(a0, r2, 0.005), P(0, 0, 0.008), eye);
    }
  }
}
// Schwarm im Vertex-Shader: jeder Fisch zieht seinen Kreis, der Schwanz schlägt (Biegung wächst zum Schwanz hin)
const FISH_T = { value: 0 };
let fishMat;
function fishMaterial() {
  if (fishMat) return fishMat;
  fishMat = new THREE.MeshStandardMaterial({ vertexColors: true, flatShading: true, roughness: 0.45, metalness: 0.15, side: THREE.DoubleSide });
  fishMat.onBeforeCompile = sh => {
    sh.uniforms.uFishT = FISH_T;
    sh.vertexShader = sh.vertexShader
      .replace('#include <common>', '#include <common>\nuniform float uFishT;\nattribute vec4 swim;\nattribute float lenK;')
      .replace('#include <begin_vertex>', `vec3 p = position;
float t = uFishT, a = swim.x + t * swim.z, dir = sign(swim.z);
float tail = clamp(0.25 - p.x, 0.0, 1.2);
p.z += sin(t * 9.0 * abs(swim.z) + swim.w * 6.3 + p.x * 4.0) * 0.16 * tail * tail;   // Schwanzschlag
p *= lenK;
vec3 fw = vec3(-sin(a), 0.0, cos(a)) * dir, sd = vec3(-cos(a), 0.0, -sin(a)) * dir;
vec3 transformed = vec3(cos(a) * swim.y, sin(t * 2.0 + swim.w * 6.3) * 0.012, sin(a) * swim.y) + fw * p.x + vec3(0.0, p.y, 0.0) + sd * p.z;`);
  };
  fishMat.customProgramCacheKey = () => 'fish-swim';
  return fishMat;
}
function fishSwarm(seed) {
  const g = new THREE.Group(), r = rng(seed), pal = FISH_PAL[seed % FISH_PAL.length];
  const ringMat = new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.35, depthWrite: false });
  const ring = new THREE.Mesh(new THREE.RingGeometry(0.75, 0.85, 20).rotateX(-Math.PI / 2), ringMat); ring.position.y = 0.2; g.add(ring);
  // ein Mesh für den ganzen Schwarm; Bahn, Tempo und Takt je Fisch stehen als Attribut an den Ecken
  const B = new Nat(), swim = [], lenK = [], n = 6;
  for (let i = 0; i < n; i++) {
    const before = B.p.length / 3;
    fishShape(B, pal);
    const s = [r() * 6.28, 0.22 + r() * 0.5, (0.7 + r() * 0.6) * (i % 3 === 2 ? -1 : 1), r()], L = 0.24 + r() * 0.1, y = -0.045 + r() * 0.05;
    for (let k = before; k < B.p.length / 3; k++) { swim.push(...s); lenK.push(L); B.p[k * 3 + 1] += y / L; }
  }
  const geo = B.geo();
  geo.setAttribute('swim', new THREE.Float32BufferAttribute(swim, 4));
  geo.setAttribute('lenK', new THREE.Float32BufferAttribute(lenK, 1));
  geo.boundingSphere = new THREE.Sphere(new THREE.Vector3(), 1.1);
  const school = new THREE.Mesh(geo, fishMaterial()); school.castShadow = false; school.receiveShadow = false; g.add(school);
  g.userData.update = t => {
    FISH_T.value = t;
    const k = (t * 0.5 + seed * 0.1) % 1; ring.scale.setScalar(0.6 + k * 0.8); ringMat.opacity = 0.4 * (1 - k);
  };
  return g;
}
function buriedChest(seed) {
  const g = new THREE.Group(), c = createChest(seed); c.scale.setScalar(0.8); c.position.y = -0.12; c.rotation.z = 0.15; g.add(c);
  const mound = mesh(new THREE.IcosahedronGeometry(0.5, 1), 0xd9bf86); mound.scale.set(1.2, 0.25, 1); g.add(mound);
  const cross = box(0.5, 0.02, 0.07, 0xa3302a, 0.6, 0.02, 0.4); cross.rotation.y = 0.8; g.add(cross);
  const cross2 = box(0.5, 0.02, 0.07, 0xa3302a, 0.6, 0.02, 0.4); cross2.rotation.y = -0.8; g.add(cross2);
  return g;
}
// Modell eines Rohstoff-Knotens (seed sorgt für Abwechslung). Gleiche Art + Variante teilen sich die Geometrie;
// r() wird je Art genauso oft gezogen wie früher, damit die Rohstoffe an denselben Stellen liegen.
export function createNode(type, seed, r = Math.random) {
  const v = seed % VARIANTS;
  switch (type) {
    case 'palme': { const h = 4.4 + r() * 1.8, g = cached('palme' + v, () => palmGeo(v)); return natNode('Kokospalme', natMesh(g.trunk, NAT.solid, h / 5), natMesh(g.fronds, NAT.leaf, h / 5)); }
    case 'baum': { const h = 3.6 + r() * 1.3; return natNode('Laubbaum', natMesh(cached('baum' + v, () => broadleafGeo(v)), NAT.solid, h / 4.2)); }
    case 'banane': return createBanana(3000 + seed, 1.3 + r() * 0.5);
    case 'busch': { const s = 0.6 + r() * 0.35; return natNode('Busch', natMesh(cached('busch' + v, () => bushGeo(v)), NAT.solid, s / 0.75)); }
    case 'beeren': return berryBush(seed, 1);
    case 'gras': { const m = natMesh(cached('gras' + v, () => tallGrassGeo(v)), NAT.leaf, 1); m.castShadow = false; return natNode('Hohes Gras', m); }
    case 'kiesel': { for (let i = 0; i < 6; i++) r(); const m = natMesh(cached('kiesel' + v, () => pebblesGeo(v)), NAT.stone, 1); m.castShadow = false; return natNode('Kiesel', m); }
    case 'fels': { const s = 0.8 + r() * 0.5; return natNode('Felsen', natMesh(cached('fels' + v, () => rockGeo(v)), NAT.stone, s * 0.85)); }
    case 'eisen': return natNode('Eisenader', natMesh(cached('eisen' + v, () => rockGeo(v, ORE.iron)), NAT.stone, 0.85), natMesh(cached('eisenK' + v, () => oreCrystalGeo(v, 'iron')), NAT.iron, 0.85));
    case 'gold': return natNode('Goldader', natMesh(cached('gold' + v, () => rockGeo(v, ORE.gold)), NAT.stone, 0.85), natMesh(cached('goldK' + v, () => oreCrystalGeo(v, 'gold')), NAT.gold, 0.85));
    case 'zucker': return sugarCane(10000 + seed);
    case 'wrack': return driftwood(11000 + seed);
    case 'fisch': return fishSwarm(seed);
    case 'truhe': return buriedChest(seed);
  }
  return new THREE.Group();
}

/* ---------- Dorfbauten ---------- */

// Dorflager: Plane auf Pfosten, Kisten, Fässer, Säcke und die Piratenflagge
export function createStockpile() {
  const g = new THREE.Group(), r = rng(31), S = STYLE[0];
  for (const [x, z] of [[-1, -0.8], [1, -0.8], [-1, 0.8], [1, 0.8]]) g.add(cyl(0.05, 0.06, 1.5, S.pole, 6, x, 0.75, z));
  const tarp = box(2.3, 0.04, 1.9, S.canvas, 0, 1.52, 0); tarp.rotation.z = 0.08; g.add(tarp);
  for (let i = 0; i < 3; i++) g.add(box(2.32, 0.045, 0.12, S.patches[i], 0, 1.53, -0.6 + i * 0.6));
  const items = [[-0.6, -0.4, 'crate'], [-0.25, -0.45, 'crate'], [-0.45, -0.1, 'crate2'], [0.5, -0.4, 'barrel'], [0.75, -0.1, 'barrel'], [0.4, 0.3, 'sack'], [0.15, 0.4, 'sack'], [-0.6, 0.45, 'logs']];
  for (const [x, z, k] of items) {
    let o;
    if (k === 'crate') o = createCrate(0.38, r); else if (k === 'crate2') { o = createCrate(0.3, r); o.position.y = 0.38; }
    else if (k === 'barrel') o = createBarrel(COMMON.wood, 0.9); else if (k === 'sack') o = createSack(r);
    else { o = new THREE.Group(); for (let i = 0; i < 5; i++) { const l = cyl(0.07, 0.07, 0.8, tint(0x6b4a2e, r, 0.15), 6, 0, 0.07 + (i > 2 ? 0.12 : 0), (i % 3 - 1) * 0.15 + (i > 2 ? 0.07 : 0)); l.rotation.z = Math.PI / 2; o.add(l); } }
    o.position.x = x; o.position.z = z; g.add(o);
  }
  const f = flagPole(2.4, 0.8); f.position.set(1.15, 0, 0.95); g.add(f);
  g.add(lantern(-1, 1.25, 0.8, 0.6));
  return finish(g, 'Dorflager');
}

// Lagerfeuer: Steinring, Asche, gekreuzte und angelehnte Scheite mit Glut, lebendige Flammenzungen, Funkenflug,
// flackernder Lichtschein am Boden, Rauch; daneben Bratspieß mit Fisch und ein Sitzstamm
export function createCampfire() {
  const g = new THREE.Group(), r = rng(41), B = new Nat();
  // Aschebett: unregelmäßige Scheibe, zur Mitte hin schwarz verkohlt
  const ash = [C3(0x6a645c), C3(0x4a4540), C3(0x1e1b19)];
  for (let i = 0; i < 14; i++) {
    const a0 = i / 14 * 6.28, a1 = (i + 1) / 14 * 6.28, R0 = 0.5 + Math.sin(i * 2.3) * 0.04, R1 = 0.5 + Math.sin((i + 1) * 2.3) * 0.04;
    const m0 = V(Math.cos(a0) * R0 * 0.5, 0.025, Math.sin(a0) * R0 * 0.5), m1 = V(Math.cos(a1) * R1 * 0.5, 0.025, Math.sin(a1) * R1 * 0.5);
    B.tri(V(0, 0.03, 0), m1, m0, ash[2], ash[1], ash[1]);
    B.tri(m0, m1, V(Math.cos(a1) * R1, 0.012, Math.sin(a1) * R1), ash[1], ash[1], ash[0]);
    B.tri(m0, V(Math.cos(a1) * R1, 0.012, Math.sin(a1) * R1), V(Math.cos(a0) * R0, 0.012, Math.sin(a0) * R0), ash[1], ash[0], ash[0]);
  }
  // Steinring aus echten Feldsteinen (verschieden groß, rußgeschwärzt zur Glut hin)
  const pals = [ROCK_PAL[0], ROCK_PAL[1], ROCK_PAL[3]];
  for (let i = 0; i < 11; i++) {
    const a = i / 11 * Math.PI * 2 + (r() - 0.5) * 0.2, R = 0.5 + (r() - 0.5) * 0.05, s = 0.1 + r() * 0.04;
    rockPiece(B, 4100 + i * 7, V(Math.cos(a) * R, s * 0.3, Math.sin(a) * R), s, pals[i % 3], { moss: 0, cuts: 3, detail: 1, squash: 0.75 });
  }
  const ring = natMesh(B.geo(), NAT.stone); g.add(ring);
  // Scheite: zwei gekreuzt am Boden, vier zum Zelt gegeneinander gelehnt; Rinde außen, verkohlte Enden innen
  const bark = 0x4a3424, char = 0x1c1512, cut = 0xb08a5a;
  const log = (a, b, rad) => {
    const d = b.clone().sub(a), L = d.length(), m = a.clone().lerp(b, 0.62);
    g.add(beamBetweenCyl(a, m, rad, bark)); g.add(beamBetweenCyl(m, b, rad * 0.85, char));
    const cap = mesh(new THREE.CircleGeometry(rad * 0.95, 6), cut); cap.position.copy(a).addScaledVector(d, -0.002 / L);
    cap.lookAt(a.clone().addScaledVector(d, -1)); g.add(cap);
  };
  log(V(-0.42, 0.05, -0.12), V(0.3, 0.06, 0.08), 0.05); log(V(-0.1, 0.1, 0.4), V(0.08, 0.1, -0.38), 0.048);
  for (let i = 0; i < 4; i++) {
    const a = i / 4 * Math.PI * 2 + 0.4;
    log(V(Math.cos(a) * 0.36, 0.05, Math.sin(a) * 0.36), V(Math.cos(a + 0.3) * 0.04, 0.34, Math.sin(a + 0.3) * 0.04), 0.038);
  }
  g.add(embers(16, 0.2, 0.05, 43, 0.04));
  const f = flames({ outer: [7, 0.62, 0.075], inner: [5, 0.36, 0.05], spread: 0.13, sparks: [14, 1.7], glow: 1.2, seed: 9 });
  f.position.y = 0.05; g.add(f);
  const sm = smoke(7, 2.4, 0.08); sm.position.y = 1.0; g.add(sm);
  // Spieß mit Fisch auf zwei Astgabeln
  for (const s of [-1, 1]) {
    g.add(cyl(0.02, 0.025, 0.7, W.dark, 5, 0.62 * s, 0.35, 0));
    for (const k of [-1, 1]) { const y = cyl(0.012, 0.015, 0.14, W.dark, 4, 0.62 * s + k * 0.035, 0.72, 0); y.rotation.z = -k * 0.5; g.add(y); }
  }
  const spit = cyl(0.014, 0.014, 1.4, W.pale, 5, 0, 0.7, 0); spit.rotation.z = Math.PI / 2; g.add(spit);
  const FB = new Nat(); fishShape(FB, { back: 0x7a4620, side: 0xc8843e, belly: 0xeab872, fin: 0x8a5428, stripe: 0xd89a50 });
  const fish = natMesh(FB.geo(), NAT.stone, 0.36); fish.position.set(0.12, 0.7, 0); fish.rotation.x = 0.3; g.add(fish);
  // Sitzstamm
  const seat = cyl(0.09, 0.1, 0.8, 0x9a8a74, 7, 0, 0.09, 0.95); seat.rotation.z = Math.PI / 2; g.add(seat);
  for (const s of [-1, 1]) { const c = cyl(0.085, 0.085, 0.01, 0xc9a878, 7, s * 0.405, 0.09, 0.95); c.rotation.z = Math.PI / 2; g.add(c); }
  return finish(g, 'Lagerfeuer');
}
// Rundholz zwischen zwei Punkten
function beamBetweenCyl(a, b, rad, col) {
  const d = b.clone().sub(a), o = mesh(new THREE.CylinderGeometry(rad, rad, d.length(), 6), col);
  o.position.copy(a).addScaledVector(d, 0.5); o.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), d.normalize());
  return o;
}

export function createWorkbench() {
  const g = new THREE.Group(), r = rng(51);
  g.add(box(1.4, 0.08, 0.7, COMMON.woodLight, 0, 0.62, 0));
  for (const [x, z] of [[-0.6, -0.28], [0.6, -0.28], [-0.6, 0.28], [0.6, 0.28]]) g.add(box(0.08, 0.6, 0.08, COMMON.beam, x, 0.3, z));
  g.add(box(1.3, 0.05, 0.05, COMMON.beam, 0, 0.18, 0.28)); g.add(box(1.3, 0.05, 0.05, COMMON.beam, 0, 0.18, -0.28));
  g.add(box(0.06, 0.06, 0.26, W.iron, 0.4, 0.69, 0.05)); { const hd = box(0.03, 0.22, 0.03, W.pale, 0.4, 0.68, -0.08); hd.rotation.x = 1.5; g.add(hd); }
  const saw = box(0.5, 0.12, 0.012, 0xbfc4c8, -0.25, 0.67, -0.15); saw.rotation.x = -Math.PI / 2; g.add(saw);
  g.add(box(0.3, 0.06, 0.12, COMMON.wood, -0.3, 0.69, 0.15));
  const vise = box(0.12, 0.14, 0.12, W.iron, 0.62, 0.72, 0.25); g.add(vise);
  const stump = cyl(0.25, 0.28, 0.4, 0x7a5a38, 8, 1.05, 0.2, 0.55); g.add(stump); g.add(cyl(0.24, 0.24, 0.01, 0xd9b07a, 8, 1.05, 0.405, 0.55));
  const axe = box(0.03, 0.5, 0.03, W.pale, 1.05, 0.6, 0.55); axe.rotation.z = 0.3; g.add(axe);
  for (let i = 0; i < 4; i++) { const p = box(0.9, 0.04, 0.16, tint(COMMON.woodLight, r, 0.15), -0.1, 0.03 + i * 0.045, -0.75); p.rotation.y = 0.1; g.add(p); }
  return finish(g, 'Werkbank');
}

// Sammlerhütte: offener Unterstand mit Reetdach, Körbe voller Beeren und Bananen, kleiner Zaun
export function createGatherer() {
  const g = new THREE.Group(), r = rng(61), S = STYLE[1];
  for (const [x, z] of [[-0.8, -0.6], [0.8, -0.6], [-0.8, 0.6], [0.8, 0.6]]) g.add(cyl(0.05, 0.06, 1.2, S.beam, 6, x, 0.6, z));
  const roof = thatchRoof(1.8, 1.4, 0.7, r); roof.position.y = 1.2; g.add(roof);
  g.add(box(1.6, 0.06, 0.5, COMMON.wood, 0, 0.45, -0.35));
  for (const [x, c] of [[-0.5, 0xc23a4a], [0, 0xe8c53a], [0.5, 0x6fbf4a]]) {
    g.add(cyl(0.17, 0.13, 0.16, 0xb38d3e, 9, x, 0.56, -0.35));
    for (let i = 0; i < 5; i++) { const f = mesh(new THREE.SphereGeometry(0.05, 5, 4), c); f.position.set(x + (r() - 0.5) * 0.18, 0.66, -0.35 + (r() - 0.5) * 0.16); g.add(f); }
  }
  for (let i = 0; i < 7; i++) g.add(box(0.05, 0.4, 0.05, COMMON.beam, -1.2 + i * 0.4, 0.2, 1.05));
  g.add(box(2.5, 0.04, 0.04, COMMON.beam, 0, 0.3, 1.05));
  const b = createBush(77, 0.5); b.position.set(-1.1, 0, 0.6); g.add(b);
  const s = createSack(r); s.position.set(0.5, 0, 0.3); g.add(s);
  return finish(g, 'Sammlerhütte');
}

// Behauener Fels für den Steinbruch: wie rockPiece, aber mit festen Schnittebenen (Abbaukanten, Stufen)
// und zufälligen Kluftflächen. Frisch gebrochene Flächen hell, Unterseiten dunkel, oben etwas Bewuchs.
function hewnRock(B, seed, at, size, pal, fixed, { cuts = 5, sy = 1, moss = 0.3 } = {}) {
  const r = rng(seed), g = new THREE.IcosahedronGeometry(1, 2), p = g.attributes.position, o = seed * 3.7;
  const planes = fixed.map(([x, y, z, d]) => ({ n: V(x, y, z).normalize(), d, cut: true }));
  for (let i = 0; i < cuts; i++) { const a = r() * 6.28, el = (r() - 0.2) * 1.2; planes.push({ n: V(Math.cos(a) * Math.cos(el), Math.sin(el), Math.sin(a) * Math.cos(el)), d: 0.55 + r() * 0.2 }); }
  const pos = [], d = new THREE.Vector3();
  for (let i = 0; i < p.count; i++) {
    d.fromBufferAttribute(p, i).normalize();
    const k = 1 + (noise3(d.x * 1.6 + o, d.y * 1.6, d.z * 1.6) - 0.5) * 0.3 + (noise3(d.x * 4 + o, d.y * 4, d.z * 4) - 0.5) * 0.08;
    const q = d.clone().multiplyScalar(k);
    for (const pl of planes) { const t = q.dot(pl.n); if (t > pl.d) q.addScaledVector(pl.n, -(t - pl.d)); }
    if (q.y < -0.3) q.y = -0.3 - (q.y + 0.3) * 0.1;
    q.y *= sy; pos.push(q.multiplyScalar(size).add(at));
  }
  const base = C3(pal.base), dark = C3(pal.dark), fresh = C3(pal.fresh), mossC = C3(0x5d8a34), lichen = C3(0xa8ab84);
  const c = new THREE.Color(), e1 = new THREE.Vector3(), e2 = new THREE.Vector3(), fn = new THREE.Vector3(), ctr = new THREE.Vector3();
  for (let i = 0; i < pos.length; i += 3) {
    const a = pos[i], b = pos[i + 1], cc = pos[i + 2];
    fn.crossVectors(e1.subVectors(b, a), e2.subVectors(cc, a)).normalize();
    ctr.copy(a).add(b).add(cc).multiplyScalar(1 / 3);
    const nz = noise3(ctr.x * 1.5 / size + o, ctr.y * 1.5 / size, ctr.z * 1.5 / size);
    const ly = (ctr.y - at.y) / size;
    c.copy(base).lerp(dark, sstep(0.2, -0.6, fn.y) * 0.8);
    c.lerp(dark, Math.max(0, Math.sin(ly * 11 + nz * 2.5)) * 0.2);                         // Gesteinsschichten
    const nn = fn.clone(); nn.y /= sy; nn.normalize();
    const pl = planes.find(q => Math.abs(nn.dot(q.n)) > 0.98);
    if (pl) c.copy(pl.cut ? fresh : base.clone().lerp(fresh, 0.5)).multiplyScalar(pl.cut ? 1 : 0.95 - Math.max(0, -fn.y) * 0.3);                                           // Abbau- und Bruchflächen
    if (pl?.cut && Math.abs(fn.y) < 0.5 && h3(Math.floor(ctr.x * 9), Math.floor(ctr.y * 9), 3) > 0.86) c.multiplyScalar(0.7);   // Keil- und Bohrspuren
    c.multiplyScalar(0.92 + h3(ctr.x, ctr.y, ctr.z) * 0.16);
    if (fn.y > 0.55 && moss > 0 && !pl?.cut) { const m = sstep(0.55, 0.9, fn.y) * sstep(0.4, 0.62, nz + moss * 0.3); if (m > 0) c.lerp(nz > 0.55 ? mossC : lichen, Math.min(0.85, m * 1.2)); }
    B.tri(a, b, cc, c.clone());
  }
  g.dispose();
}
// Gesägter Quader mit körniger Oberfläche (Farbe je Dreieck leicht gestreut) und dunkleren Kanten-Streifen
function ashlar(B, at, w, h, d, ry, hex, seed) {
  const r = rng(seed), geo = new THREE.BoxGeometry(w, h, d, 2, 1, 2).toNonIndexed(), p = geo.attributes.position, base = C3(hex), c = new THREE.Color();
  geo.rotateY(ry); geo.translate(at.x, at.y + h / 2, at.z);
  for (let i = 0; i < p.count; i += 3) {
    const tri = [0, 1, 2].map(k => V(p.getX(i + k), p.getY(i + k), p.getZ(i + k)));
    c.copy(base).multiplyScalar(0.9 + r() * 0.18);
    const top = (tri[0].y + tri[1].y + tri[2].y) / 3 > at.y + h * 0.99;
    if (!top) c.multiplyScalar(0.93);
    B.tri(tri[0], tri[1], tri[2], c.clone());
  }
  geo.dispose();
}

// Steinbruch: abgebaute Felswand mit Stufen und Bruchkanten, gestapelte gesägte Quader, Geröll, Holzkran mit Flaschenzug
export function createQuarry() {
  const g = new THREE.Group(), r = rng(71), B = new Nat();
  const WALL = { base: 0x8f8a80, dark: 0x5e5952, fresh: 0xc4beb0 }, WALL2 = { base: 0x9a948a, dark: 0x6d675f, fresh: 0xd0cabc };
  // Felswand: drei Blöcke, vorn senkrecht abgebaut, oben in Stufen
  hewnRock(B, 711, V(-0.95, 0.0, -1.1), 0.9, WALL, [[0, 0, 1, 0.42], [0, 1, 0, 0.62], [0.15, 0, 1, 0.5]], { sy: 1.5, moss: 0.6 });
  hewnRock(B, 712, V(0.1, 0.0, -1.3), 1.1, WALL2, [[0, 0, 1, 0.45], [0, 1, 0, 0.8], [-0.25, 0, 1, 0.5]], { sy: 1.65, moss: 0.5 });
  hewnRock(B, 715, V(0.15, 0.0, -0.75), 0.62, WALL2, [[0, 0, 1, 0.5], [0, 1, 0, 0.35], [1, 0, 0.2, 0.75]], { cuts: 2, sy: 1.2, moss: 0.2 });
  hewnRock(B, 713, V(1.15, 0.0, -1.05), 0.85, WALL, [[0, 0, 1, 0.4], [0, 1, 0, 0.55], [-1, 0, 0.5, 0.75]], { sy: 1.4, moss: 0.7 });
  // halb herausgelöster Block vor der Wand
  hewnRock(B, 714, V(-0.45, 0.0, -0.45), 0.3, WALL2, [[0, 1, 0, 0.55], [1, 0, 0, 0.6], [-1, 0, 0, 0.6], [0, 0, 1, 0.6]], { cuts: 2, sy: 1, moss: 0 });
  // gesägte Quader auf Unterlegbalken, zwei Lagen
  const greys = [0xb8b2a6, 0xa49e94, 0xc6c0b2, 0x968f86];
  const stack = V(-0.75, 0.06, 0.35);
  for (let i = 0; i < 5; i++) {
    const row = i < 3 ? 0 : 1, k = row ? i - 3 : i, x = stack.x + (k - (row ? 0.5 : 1)) * 0.4 + (r() - 0.5) * 0.03;
    ashlar(B, V(x, stack.y + row * 0.26, stack.z + (r() - 0.5) * 0.04), 0.37, 0.25, 0.3, (r() - 0.5) * 0.12, greys[i % 4], 720 + i);
  }
  ashlar(B, V(-0.05, 0, 0.75), 0.42, 0.24, 0.32, 0.5, greys[2], 731);
  ashlar(B, V(0.4, 0, 0.45), 0.3, 0.18, 0.22, -0.3, greys[3], 732);
  // Geröll und Splitter am Fuß der Wand
  const pals = [ROCK_PAL[0], ROCK_PAL[3], ROCK_PAL[1]];
  for (let i = 0; i < 16; i++) {
    const x = -1.3 + r() * 2.6, z = -0.5 + r() * 0.45 + (i > 11 ? 0.9 : 0), s = 0.05 + r() * 0.09;
    rockPiece(B, 7400 + i * 5, V(x, s * 0.2, z), s, pals[i % 3], { moss: 0, cuts: 3, detail: i % 3 ? 0 : 1, squash: 0.6 });
  }
  g.add(natMesh(B.geo(), NAT.stone));
  for (const x of [-0.95, -0.55]) g.add(box(0.08, 0.06, 0.5, COMMON.beam, x + 0.2, 0.03, 0.35));
  // Holzkran: Dreibein mit Rolle, Seil und hängendem Quader
  const top = V(0.85, 2.0, 0.1);
  for (const [x, z] of [[0.3, -0.35], [1.45, -0.25], [0.9, 0.95]]) g.add(beamBetween(V(x, 0, z), top, 0.08, COMMON.beam));
  const pulley = cyl(0.09, 0.09, 0.06, W.iron, 10, top.x, top.y - 0.16, top.z); pulley.rotation.x = Math.PI / 2; g.add(pulley);
  g.add(rope([top.clone().add(V(0.08, -0.16, 0)), V(0.93, 1.4, 0.1), V(0.93, 0.98, 0.1)], 0.013));
  g.add(rope([top.clone().add(V(-0.08, -0.16, 0)), V(0.6, 1.2, 0.35), V(0.4, 0.5, 0.8), V(0.35, 0.12, 0.9)], 0.012));
  g.add(cyl(0.025, 0.03, 0.25, COMMON.beam, 5, 0.35, 0.1, 0.92));
  for (const s of [-1, 1]) g.add(rope([V(0.93, 0.98, 0.1), V(0.93 + s * 0.13, 0.84, 0.1)], 0.01));
  const HB = new Nat(); ashlar(HB, V(0.93, 0.6, 0.1), 0.34, 0.24, 0.26, 0.2, greys[0], 741); g.add(natMesh(HB.geo(), NAT.stone));
  // Werkzeug: Spitzhacke, Vorschlaghammer, Keile
  const pick = new THREE.Group(); pick.position.set(-1.05, 0.04, 0.85); pick.rotation.set(0, 0.6, Math.PI / 2 - 0.05);
  pick.add(box(0.035, 0.6, 0.035, W.pale, 0, 0, 0)); { const hd = box(0.03, 0.03, 0.34, W.iron, 0, 0.29, 0); pick.add(hd); }
  g.add(pick);
  const ham = new THREE.Group(); ham.position.set(1.3, 0.05, 0.55); ham.rotation.set(0, -0.4, Math.PI / 2);
  ham.add(box(0.035, 0.55, 0.035, W.pale, 0, 0, 0)); ham.add(box(0.1, 0.09, 0.16, W.iron, 0, 0.27, 0)); g.add(ham);
  for (let i = 0; i < 3; i++) { const w = mesh(new THREE.ConeGeometry(0.03, 0.1, 4), W.iron); w.position.set(1.15 + i * 0.07, 0.03, 0.8); w.rotation.z = Math.PI / 2; g.add(w); }
  return finish(g, 'Steinbruch');
}

// Schmiede: gemauerte Esse mit Schornstein, Amboss, Wassertrog, Vordach
export function createForge() {
  const g = new THREE.Group(), r = rng(81), S = STYLE[1];
  g.add(box(1.0, 0.8, 0.9, W.stone2, -0.4, 0.4, -0.3));
  g.add(box(0.8, 0.12, 0.7, W.stone3, -0.4, 0.86, -0.3));
  const coals = mesh(new THREE.BoxGeometry(0.5, 0.06, 0.4), new THREE.MeshStandardMaterial({ color: 0xff5a1a, emissive: 0xff4a10, emissiveIntensity: 1.6 })); coals.position.set(-0.4, 0.93, -0.25); g.add(coals);
  g.add(box(0.5, 1.6, 0.5, W.stone, -0.55, 1.7, -0.55));
  const sm = smoke(7, 2.2, 0.1); sm.position.set(-0.55, 2.55, -0.55); g.add(sm);
  g.add(fire(-0.4, 0.93, -0.2, 0.8));
  // Amboss
  g.add(cyl(0.16, 0.2, 0.4, 0x6b4a2e, 7, 0.6, 0.2, 0.2));
  g.add(box(0.42, 0.12, 0.18, W.iron, 0.6, 0.46, 0.2));
  const horn = mesh(new THREE.ConeGeometry(0.07, 0.2, 5), W.iron); horn.rotation.z = -Math.PI / 2; horn.position.set(0.9, 0.48, 0.2); g.add(horn);
  { const hm = box(0.03, 0.22, 0.03, W.pale, 0.55, 0.6, 0.15); hm.rotation.z = 1.2; g.add(hm); }
  // Wassertrog
  g.add(box(0.7, 0.3, 0.35, COMMON.wood, 0.6, 0.15, -0.6));
  const water = box(0.62, 0.02, 0.27, 0x2b8aa0, 0.6, 0.29, -0.6); g.add(water);
  // Vordach
  for (const [x, z] of [[1.0, 0.8], [-1.0, 0.8]]) g.add(cyl(0.05, 0.06, 1.5, S.beam, 6, x, 0.75, z));
  const roof = box(2.2, 0.06, 1.0, S.roof, 0, 1.5, 0.45); roof.rotation.x = 0.25; g.add(roof);
  const bars = createCrate(0.3, r); bars.position.set(-1.0, 0, 0.4); g.add(bars);
  return finish(g, 'Schmiede');
}

// Erzmine: Stolleneingang im Felshügel mit Balkenrahmen, Lore auf Schienen
export function createMine() {
  const g = new THREE.Group(), r = rng(91);
  const hill = mesh(new THREE.IcosahedronGeometry(1.5, 1), W.stone2); hill.scale.set(1.1, 0.75, 1); hill.position.set(0, 0.2, -0.5); g.add(hill);
  const hill2 = createRock(93, 0.9); hill2.position.set(0.9, 0, -0.9); g.add(hill2);
  g.add(box(0.9, 1.0, 0.1, 0x151210, 0, 0.5, 0.55));
  for (const x of [-0.5, 0.5]) g.add(box(0.12, 1.15, 0.12, COMMON.beam, x, 0.57, 0.62));
  g.add(box(1.25, 0.14, 0.16, COMMON.beam, 0, 1.15, 0.62));
  g.add(lantern(0.5, 1.0, 0.75, 0.5));
  for (const x of [-0.2, 0.2]) g.add(box(0.04, 0.03, 1.6, W.iron, x, 0.02, 1.2));
  for (let i = 0; i < 6; i++) g.add(box(0.6, 0.03, 0.1, COMMON.wood, 0, 0.01, 0.55 + i * 0.27));
  const cart = new THREE.Group(); cart.position.set(0, 0.1, 1.4); g.add(cart);
  cart.add(box(0.45, 0.25, 0.6, W.iron, 0, 0.2, 0));
  for (let i = 0; i < 5; i++) { const o = mesh(new THREE.OctahedronGeometry(0.08), i % 2 ? 0xb5652d : W.stone); o.position.set((r() - 0.5) * 0.3, 0.35, (r() - 0.5) * 0.4); cart.add(o); }
  for (const [x, z] of [[-0.2, -0.2], [0.2, -0.2], [-0.2, 0.2], [0.2, 0.2]]) { const w = cyl(0.07, 0.07, 0.04, 0x2a2a2a, 8, x * 1.2, 0.05, z); w.rotation.x = Math.PI / 2; w.rotation.z = Math.PI / 2; cart.add(w); }
  return finish(g, 'Erzmine');
}

// Eigene Dorfmodelle (die übrigen kommen aus shared/catalog.js)
export const VILLAGE_MODELS = {
  lager: createStockpile, feuer: createCampfire, werkbank: createWorkbench, sammler: createGatherer,
  steinbruch: createQuarry, schmiede: createForge, mine: createMine,
};
