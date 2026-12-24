// Grenzwacht – Bauten: Burgtor am Ende des Weges, Ork-Lager mit Höhleneingang am Anfang, alte Turmruine abseits.
// Low-Poly mit flatShading. Alles Statische landet in einem Mesh mit Vertex-Farben (ein Draw-Call),
// dazu wenige bewegliche Teile: Feuer (2 Draw-Calls für alle Flammen), Glut (1), Rauch (1, instanziert),
// Fahnen (1, gemeinsame Textur), Augen in der Höhle (1) und 2 PointLights.
// Export: erzeugeBauten() → { gruppe (Weltkoordinaten, Unterkante y = 0), update(dt) }
import * as THREE from 'three';
import { mergeGeometries } from '../vendor/three/addons/utils/BufferGeometryUtils.js';
import { TOR, EINGANG } from './karte.js';
import { rng, flames, createBarrel, createCrate, createSack } from '../shared/kit.js';

/* ---------- Helfer ---------- */

const PI = Math.PI, TAU = PI * 2;
const _c = new THREE.Color();
const sstep = (a, b, x) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };

function M(x = 0, y = 0, z = 0, rx = 0, ry = 0, rz = 0, sx = 1, sy = sx, sz = sx) {
  return new THREE.Matrix4().compose(new THREE.Vector3(x, y, z),
    new THREE.Quaternion().setFromEuler(new THREE.Euler(rx, ry, rz, 'YXZ')), new THREE.Vector3(sx, sy, sz));
}
function hash3(x, y, z, s) {
  let h = Math.imul(Math.round(x * 997) | 0, 374761393) ^ Math.imul(Math.round(y * 991) | 0, 668265263) ^ Math.imul(Math.round(z * 983) | 0, 1274126177) ^ Math.imul(s | 0, 144269504);
  h = Math.imul(h ^ (h >>> 13), 1274126177); h ^= h >>> 16;
  return (h >>> 0) / 4294967295;
}
// Ecken verschieben (über Positions-Hash, damit geteilte Ecken zusammenbleiben)
function verbeulen(geo, amp, seed = 1) {
  const p = geo.attributes.position;
  for (let i = 0; i < p.count; i++) {
    const x = p.getX(i), y = p.getY(i), z = p.getZ(i);
    p.setXYZ(i, x + (hash3(x, y, z, seed) - 0.5) * amp, y + (hash3(x, y, z, seed + 7) - 0.5) * amp, z + (hash3(x, y, z, seed + 13) - 0.5) * amp);
  }
  return geo;
}
function felsGeo(seed, detail = 1, amp = 0.32) {
  const g = new THREE.IcosahedronGeometry(1, detail), p = g.attributes.position;
  for (let i = 0; i < p.count; i++) {
    const x = p.getX(i), y = p.getY(i), z = p.getZ(i);
    const k = 1 + (hash3(x, y, z, seed) - 0.5) * amp * 2 + Math.sin(x * 2.3 + seed) * amp * 0.25;
    p.setXYZ(i, x * k, y * k, z * k);
  }
  return g;
}

// Sammelt Geometrien mit Vertex-Farben und führt sie zu einem Mesh zusammen. Mit push/pop lässt sich ein
// lokales Koordinatensystem (z. B. das Burgtor) setzen.
class Bau {
  constructor() { this.P = []; this.C = []; this.stapel = [new THREE.Matrix4()]; }
  get basis() { return this.stapel[this.stapel.length - 1]; }
  push(m) { this.stapel.push(this.basis.clone().multiply(m)); return this; }
  pop() { this.stapel.pop(); return this; }
  // farbe: Zahl oder Liste (zufällig je Flächenpaar); vari = Helligkeitsstreuung je Flächenpaar
  add(geo, farbe, m, { r = Math.random, vari = 0.05, paar = 2, dunkel = null } = {}) {
    const g = geo.index ? geo.toNonIndexed() : geo.clone();
    g.applyMatrix4(m ? this.basis.clone().multiply(m) : this.basis);
    const p = g.attributes.position.array, n = p.length / 3, liste = Array.isArray(farbe);
    for (let f = 0; f < n / 3; f += paar) {
      _c.set(liste ? farbe[Math.floor(r() * farbe.length)] : farbe);
      if (vari) _c.offsetHSL(0, 0, (r() - 0.5) * vari);
      for (let k = f * 3; k < Math.min(n, (f + paar) * 3); k++) {
        let s = 1;
        if (dunkel) s = dunkel(p[k * 3], p[k * 3 + 1], p[k * 3 + 2]);
        this.C.push(_c.r * s, _c.g * s, _c.b * s);
      }
    }
    for (let i = 0; i < p.length; i++) this.P.push(p[i]);
    return this;
  }
  box(w, h, d, farbe, m, o) { return this.add(new THREE.BoxGeometry(w, h, d), farbe, m, o); }
  // Objekt aus kit.js (Gruppe aus Meshes) übernehmen
  objekt(obj, m, o) {
    obj.updateMatrixWorld(true);
    obj.traverse(k => { if (k.isMesh && k.material?.color) this.add(k.geometry, k.material.color.getHex(), m.clone().multiply(k.matrixWorld), { vari: 0.03, ...o }); });
    return this;
  }
  mesh(material) {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(this.P, 3));
    g.setAttribute('color', new THREE.Float32BufferAttribute(this.C, 3));
    g.computeVertexNormals();
    const me = new THREE.Mesh(g, material); me.castShadow = me.receiveShadow = true;
    return me;
  }
}

/* ---------- Farben ---------- */

const STEIN = [0x9b958a, 0x8e887e, 0xa59e91, 0x878178, 0xb0a998, 0x948d80];
const STEIN_HELL = [0xb8b1a2, 0xc2bba9, 0xada694];
const MOERTEL = 0x5f5a53;
const SCHIEFER = [0x3a4558, 0x323c4e, 0x434f63, 0x2c3545];
const HOLZ = [0x5a3a22, 0x63412a, 0x4f331e, 0x6b4a2e];
const HOLZ_DUNKEL = [0x3e2716, 0x452c1a, 0x37220f];
const EISEN = 0x2a2a2e;
const FELS = [0x5d564e, 0x544e47, 0x655d54, 0x4b453f];
const FELL = [0x6b4a32, 0x7d5a3c, 0x5a3d28, 0x8a6a48, 0x4e3526, 0x93775a];
const KNOCHEN = [0xd8cdb0, 0xcabd9c, 0xe2d8bf];
const MOOS = [0x4f6b2c, 0x5d7a33, 0x435d25];
const RUIN = [0x77736a, 0x6a665e, 0x827d72, 0x5f5b54, 0x8c877b, 0x726c62];
const EFEU = [0x2f5a24, 0x3b6b2a, 0x28491e, 0x46773a];

/* ---------- Bausteine ---------- */

function stein(B, w, h, d, farbe, m, r) {
  const g = verbeulen(new THREE.BoxGeometry(w, h, d), Math.min(w, h) * 0.12, Math.floor(r() * 999));
  B.add(g, farbe, m, { r, vari: 0.07, paar: 12 });
}
// Mauerwerk auf einer Ebene (lokal: Fläche in XY bei z = zf, außen in Richtung n = ±1)
function mauerFlaeche(B, r, x0, x1, y0, y1, zf, n, { h = 0.26, w = [0.36, 0.66], farben = STEIN, tiefe = 0.08, vor = 0.035, skip = null, moos = 0 } = {}) {
  let y = y0, reihe = 0;
  while (y < y1 - 0.03) {
    const hh = Math.min(h * (0.85 + r() * 0.3), y1 - y);
    let x = x0 - (reihe % 2 ? r() * w[0] : 0);
    while (x < x1 - 0.03) {
      const sw = w[0] + r() * (w[1] - w[0]), a = Math.max(x, x0), b = Math.min(x + sw, x1);
      if (b - a > 0.07) {
        const cx = (a + b) / 2, cy = y + hh / 2;
        if (!skip || !skip(a, b, y, y + hh)) {
          let f = farben[Math.floor(r() * farben.length)];
          if (moos && r() < moos * (1.2 - cy / 3)) f = MOOS[Math.floor(r() * 3)];
          const v = vor * (0.6 + r() * 0.8);
          stein(B, b - a - 0.035, hh - 0.035, tiefe, f, M(cx, cy, zf + n * (v - tiefe / 2)), r);
        }
      }
      x += sw;
    }
    y += hh; reihe++;
  }
}
// Rundes Mauerwerk um (cx, cz); oben(a) begrenzt die Höhe je Winkel, skip(a, y) lässt Steine weg
function rundMauer(B, r, cx, cz, rad, y0, y1, { h = 0.25, w = 0.42, farben = STEIN, tiefe = 0.09, vor = 0.035, skip = null, oben = null, moos = 0, mittig = false } = {}) {
  const n = Math.max(6, Math.round(TAU * rad / w)), sw = TAU * rad / n;
  let y = y0, reihe = 0;
  while (y < y1 - 0.03) {
    const hh = Math.min(h * (0.85 + r() * 0.3), y1 - y), off = (reihe % 2) * 0.5 + r() * 0.2;
    for (let i = 0; i < n; i++) {
      const a = (i + off) / n * TAU;
      if (oben && y + hh * 0.5 > oben(a)) continue;
      if (skip && skip(a, y + hh / 2)) continue;
      let f = farben[Math.floor(r() * farben.length)];
      if (moos && r() < moos) f = MOOS[Math.floor(r() * 3)];
      const R = mittig ? rad : rad + vor * (0.6 + r() * 0.8) - tiefe / 2;
      stein(B, sw * (0.86 + r() * 0.1), hh - 0.035, tiefe, f, M(cx + Math.cos(a) * R, y + hh / 2, cz + Math.sin(a) * R, 0, PI / 2 - a, 0), r);
    }
    y += hh; reihe++;
  }
}
function fels(B, x, y, z, sx, sy, sz, ry, seed, farben = FELS, o = {}) {
  B.add(felsGeo(seed, o.detail ?? 1, o.amp ?? 0.3), farben, M(x, y, z, o.rx || 0, ry, o.rz || 0, sx, sy, sz), { r: rng(seed), vari: 0.08, paar: 1, dunkel: o.dunkel });
}
function zylinder(B, rt, rb, h, farbe, m, seg = 7, o) { return B.add(new THREE.CylinderGeometry(rt, rb, h, seg), farbe, m, o); }
// Stab zwischen zwei Punkten
function stab(B, a, b, rad, farbe, seg = 5, o) {
  const d = new THREE.Vector3().subVectors(b, a), L = d.length();
  const q = new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), d.clone().normalize());
  const m = new THREE.Matrix4().compose(a.clone().addScaledVector(d, 0.5), q, new THREE.Vector3(1, 1, 1));
  return B.add(new THREE.CylinderGeometry(rad * 0.85, rad, L, seg), farbe, m, o);
}
const V = (x, y, z) => new THREE.Vector3(x, y, z);
function rohr(B, punkte, rad, farbe, o) {
  return B.add(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(punkte), punkte.length * 3, rad, 5), farbe, null, o);
}

/* ---------- Feuer, Glut, Rauch, Fahnen ---------- */

class Feuer {
  constructor() { this.liste = []; }
  add(x, y, z, opts) { this.liste.push({ x, y, z, opts }); }
  bauen(gruppe) {
    const normal = [[], []], add = []; let ref = null, matN, matA;
    for (const f of this.liste) {
      const g = flames(f.opts); ref = g;
      for (const c of g.children) {
        const geo = c.geometry.clone().translate(f.x, f.y, f.z);
        if (c.renderOrder === 2) { normal[0].push(geo); matN = c.material; }
        else if (c.renderOrder === 3) normal[1].push(geo);
        else { add.push(geo); matA = c.material; }
      }
    }
    const a = new THREE.Mesh(mergeGeometries([...normal[0], ...normal[1]]), matN);
    a.renderOrder = 2; a.frustumCulled = false; gruppe.add(a);
    if (add.length) { const b = new THREE.Mesh(mergeGeometries(add), matA); b.renderOrder = 4; b.frustumCulled = false; gruppe.add(b); }
    this.ref = ref;
  }
  update(t) { this.ref?.userData.update?.(t); }
}

class Rauch {
  constructor() { this.quellen = []; }
  add(x, y, z, { n = 10, hoehe = 3, groesse = 0.2, tempo = 0.22, farbe = 0x6d6660 } = {}) { this.quellen.push({ x, y, z, n, hoehe, groesse, tempo, farbe }); }
  bauen(gruppe) {
    const anzahl = this.quellen.reduce((s, q) => s + q.n, 0);
    const mat = new THREE.MeshStandardMaterial({ color: 0xffffff, transparent: true, opacity: 0.3, flatShading: true, depthWrite: false, roughness: 1 });
    this.mesh = new THREE.InstancedMesh(new THREE.IcosahedronGeometry(1, 1), mat, anzahl);
    this.mesh.frustumCulled = false; this.mesh.renderOrder = 5; this.mesh.castShadow = false;
    let i = 0;
    for (const q of this.quellen) for (let k = 0; k < q.n; k++, i++) this.mesh.setColorAt(i, _c.set(q.farbe).offsetHSL(0, 0, (k % 3) * 0.04));
    gruppe.add(this.mesh); this.update(0);
  }
  update(t) {
    const m = new THREE.Matrix4(), q = new THREE.Quaternion(), e = new THREE.Euler(), p = new THREE.Vector3(), s = new THREE.Vector3();
    let i = 0;
    for (const Q of this.quellen) for (let k = 0; k < Q.n; k++, i++) {
      const u = (t * Q.tempo + k / Q.n) % 1;
      p.set(Q.x + Math.sin(u * 4 + k * 2.1) * 0.15 * (0.3 + u) + u * u * 0.9, Q.y + u * Q.hoehe, Q.z + Math.cos(u * 3 + k) * 0.12 * (0.3 + u) - u * u * 0.3);
      const g = Q.groesse * (0.45 + u * 2.4) * (u < 0.8 ? 1 : (1 - u) / 0.2) * (u < 0.06 ? u / 0.06 : 1);
      s.setScalar(Math.max(g, 0.001)); e.set(u * 2 + k, k * 1.3, u * 1.5);
      this.mesh.setMatrixAt(i, m.compose(p, q.setFromEuler(e), s));
    }
    this.mesh.instanceMatrix.needsUpdate = true;
  }
}

// Wappen-/Banner-Atlas (512 × 512): links oben Mastflagge Burg, Mitte Burgbanner, rechts Ork-Banner
const ATLAS = { mast: [0, 0, 256, 160], banner: [256, 0, 128, 300], ork: [384, 0, 128, 300] };
function wappenTurm(x, cx, cy, s, farbe) {
  // Turm über Wellen (eigenes Wappen der Grenzwacht)
  x.fillStyle = farbe;
  x.fillRect(cx - 14 * s, cy - 26 * s, 28 * s, 34 * s);
  for (let i = 0; i < 4; i++) x.fillRect(cx - 17 * s + i * 9.5 * s, cy - 34 * s, 6 * s, 9 * s);
  x.fillRect(cx - 18 * s, cy - 28 * s, 36 * s, 4 * s);
  x.fillStyle = '#1d3666'; x.beginPath(); x.moveTo(cx - 5 * s, cy + 8 * s); x.lineTo(cx - 5 * s, cy - 2 * s); x.arc(cx, cy - 2 * s, 5 * s, PI, 0); x.lineTo(cx + 5 * s, cy + 8 * s); x.fill();
  x.fillRect(cx - 2 * s, cy - 20 * s, 4 * s, 7 * s);
  x.strokeStyle = farbe; x.lineWidth = 4 * s; x.lineCap = 'round';
  for (let k = 0; k < 3; k++) {
    x.beginPath();
    for (let i = 0; i <= 20; i++) { const px = cx - 24 * s + i * 2.4 * s, py = cy + 15 * s + k * 9 * s + Math.sin(i / 20 * TAU * 2) * 2.6 * s; i ? x.lineTo(px, py) : x.moveTo(px, py); }
    x.stroke();
  }
  // Stern über dem Turm
  x.fillStyle = farbe; x.beginPath();
  for (let i = 0; i < 10; i++) { const a = -PI / 2 + i * PI / 5, rr = i % 2 ? 2.6 * s : 6.5 * s; x.lineTo(cx + Math.cos(a) * rr, cy - 45 * s + Math.sin(a) * rr); }
  x.fill();
}
let atlasTex;
function atlas() {
  if (atlasTex) return atlasTex;
  const c = document.createElement('canvas'); c.width = 512; c.height = 512;
  const x = c.getContext('2d'), r = rng(77);
  const BLAU = '#1d3666', SILBER = '#d9dde2';
  // Mastflagge mit Schwalbenschwanz
  {
    const [X, Y, W, H] = ATLAS.mast;
    x.save(); x.beginPath(); x.moveTo(X, Y); x.lineTo(X + W, Y); x.lineTo(X + W * 0.8, Y + H / 2); x.lineTo(X + W, Y + H); x.lineTo(X, Y + H); x.closePath(); x.clip();
    x.fillStyle = BLAU; x.fillRect(X, Y, W, H);
    x.fillStyle = SILBER; x.fillRect(X, Y + 8, W, 7); x.fillRect(X, Y + H - 15, W, 7);
    wappenTurm(x, X + 92, Y + 92, 1.45, SILBER);
    x.restore();
  }
  // Burgbanner: blau, silberner Rand, Wappen, Spitzen unten
  {
    const [X, Y, W, H] = ATLAS.banner;
    x.save(); x.beginPath(); x.moveTo(X, Y); x.lineTo(X + W, Y); x.lineTo(X + W, Y + H - 40); x.lineTo(X + W * 0.75, Y + H - 12); x.lineTo(X + W / 2, Y + H - 40);
    x.lineTo(X + W * 0.25, Y + H - 12); x.lineTo(X, Y + H - 40); x.closePath(); x.clip();
    x.fillStyle = BLAU; x.fillRect(X, Y, W, H);
    x.strokeStyle = SILBER; x.lineWidth = 7; x.strokeRect(X + 9, Y - 10, W - 18, H - 30);
    x.fillStyle = SILBER; x.fillRect(X, Y, W, 14);
    wappenTurm(x, X + W / 2, Y + 130, 1.55, SILBER);
    x.fillStyle = '#b9c1cc'; for (let i = 0; i < 6; i++) x.fillRect(X + 14 + i * 18, Y + 20, 8, 4);
    x.restore();
  }
  // Ork-Banner: zerfetztes, dunkles Leder mit roter Kralle
  {
    const [X, Y, W, H] = ATLAS.ork;
    x.save(); x.beginPath(); x.moveTo(X + 4, Y);
    x.lineTo(X + W - 4, Y);
    let px = X + W - 4;
    for (let yy = Y; yy < Y + H - 50; yy += 22) { px = X + W - 4 - r() * 12; x.lineTo(px, yy); }
    for (let i = 0; i <= 9; i++) { const xx = X + W - 6 - i * (W - 12) / 9; x.lineTo(xx, Y + H - 60 + (i % 2 ? 50 + r() * 14 : r() * 20)); }
    for (let yy = Y + H - 60; yy > Y; yy -= 22) x.lineTo(X + 2 + r() * 12, yy);
    x.closePath(); x.clip();
    const grad = x.createLinearGradient(X, Y, X, Y + H); grad.addColorStop(0, '#2c1f18'); grad.addColorStop(1, '#1a120e');
    x.fillStyle = grad; x.fillRect(X, Y, W, H);
    for (let i = 0; i < 90; i++) { x.fillStyle = `rgba(${60 + r() * 40},${40 + r() * 20},${25},${0.25})`; x.fillRect(X + r() * W, Y + r() * H, 2 + r() * 8, 2 + r() * 6); }
    // Kralle: drei gebogene Klauen, die aus einem Ballen wachsen, mit Tropfen
    x.fillStyle = '#9e1b14'; x.strokeStyle = '#9e1b14'; x.lineCap = 'round';
    const cx = X + W / 2, cy = Y + 170;
    x.beginPath(); x.ellipse(cx, cy, 22, 16, 0, 0, TAU); x.fill();
    for (const [dx, len, bog] of [[-17, 70, -22], [0, 84, 4], [17, 70, 24]]) {
      x.beginPath(); x.moveTo(cx + dx - 8, cy - 4);
      x.quadraticCurveTo(cx + dx * 1.5 + bog * 0.2 - 6, cy - len * 0.6, cx + dx * 1.2 + bog, cy - len);
      x.quadraticCurveTo(cx + dx * 1.5 + bog * 0.2 + 6, cy - len * 0.55, cx + dx + 8, cy - 4); x.fill();
    }
    x.lineWidth = 5; for (const dx of [-12, 4, 15]) { x.beginPath(); x.moveTo(cx + dx, cy + 12); x.lineTo(cx + dx + r() * 2, cy + 28 + r() * 26); x.stroke(); }
    x.lineWidth = 4; x.strokeStyle = '#6e5038';
    for (let i = 0; i < 7; i++) { x.beginPath(); x.moveTo(X + 10 + i * 17, Y + 6); x.lineTo(X + 14 + i * 17, Y + 18); x.stroke(); }
    x.restore();
  }
  atlasTex = new THREE.CanvasTexture(c); atlasTex.colorSpace = THREE.SRGBColorSpace; atlasTex.anisotropy = 4;
  return atlasTex;
}

// Alle Fahnen in einem Mesh; Bewegung je Ecke im lokalen Raum, dann mit der Matrix in die Welt
class Fahnen {
  constructor() { this.liste = []; }
  // art: 'mast' (am linken Rand befestigt, weht) oder 'banner' (oben befestigt, hängt und schwingt)
  add(m, w, h, art, region, { ph = Math.random() * 6, staerke = 1 } = {}) { this.liste.push({ m, w, h, art, region, ph, staerke }); }
  bauen(gruppe) {
    const P = [], U = [], I = []; this.daten = [];
    for (const f of this.liste) {
      const nx = f.art === 'mast' ? 14 : 5, ny = f.art === 'mast' ? 5 : 10, g = new THREE.PlaneGeometry(f.w, f.h, nx, ny);
      if (f.art === 'mast') g.translate(f.w / 2, 0, 0); else g.translate(0, -f.h / 2, 0);
      const [X, Y, W, H] = ATLAS[f.region], basis = P.length / 3;
      const pa = g.attributes.position.array, ua = g.attributes.uv.array;
      for (let i = 0; i < pa.length; i += 3) P.push(pa[i], pa[i + 1], pa[i + 2]);
      for (let i = 0; i < ua.length; i += 2) U.push((X + ua[i] * W) / 512, 1 - (Y + (1 - ua[i + 1]) * H) / 512);
      for (const k of g.index.array) I.push(k + basis);
      this.daten.push({ ...f, basis, n: pa.length / 3, lokal: pa.slice() });
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute(P, 3));
    geo.setAttribute('uv', new THREE.Float32BufferAttribute(U, 2));
    geo.setIndex(I);
    const mat = new THREE.MeshStandardMaterial({ map: atlas(), side: THREE.DoubleSide, alphaTest: 0.5, roughness: 0.85 });
    this.mesh = new THREE.Mesh(geo, mat); this.mesh.castShadow = true; this.mesh.receiveShadow = true; this.mesh.frustumCulled = false;
    gruppe.add(this.mesh); this.update(0);
  }
  update(t) {
    const a = this.mesh.geometry.attributes.position.array, v = new THREE.Vector3();
    for (const f of this.daten) {
      const L = f.lokal, e = f.m.elements;
      for (let i = 0; i < f.n; i++) {
        let x = L[i * 3], y = L[i * 3 + 1], z = 0;
        if (f.art === 'mast') {
          const u = x / f.w;
          z = (Math.sin(x * 5.5 / f.w - t * 6.5 + f.ph) * 0.11 + Math.sin(x * 9 / f.w - t * 9.7 + f.ph * 2) * 0.03) * f.w * u * f.staerke;
          y -= u * u * 0.05 * f.w; x -= Math.abs(z) * 0.25;
        } else {
          const u = -y / f.h;
          z = (Math.sin(t * 1.6 + f.ph - y * 1.8) * 0.07 + Math.sin(t * 3.3 + f.ph * 2 + x * 4) * 0.025) * f.h * u * f.staerke;
          x += Math.sin(t * 1.1 + f.ph) * 0.03 * f.h * u * f.staerke;
        }
        v.set(x, y, z);
        const k = (f.basis + i) * 3;
        a[k] = e[0] * v.x + e[4] * v.y + e[8] * v.z + e[12];
        a[k + 1] = e[1] * v.x + e[5] * v.y + e[9] * v.z + e[13];
        a[k + 2] = e[2] * v.x + e[6] * v.y + e[10] * v.z + e[14];
      }
    }
    this.mesh.geometry.attributes.position.needsUpdate = true;
    this.mesh.geometry.computeVertexNormals();
  }
}

/* ---------- Burgtor ---------- */
// Lokales System: Ursprung bei TOR, Vorderseite der Mauer bei z = 0, die Burg liegt bei +z, vorne (Feind) ist −z.

const TURM_X = 2.38, TURM_R = 1.08, TURM_Z = 0.32, TURM_H = 4.1;
const MAUER_H = 2.5, MAUER_D = 1.0, TORHAUS_H = 3.5;
const BOGEN_W = 1.1, BOGEN_S = 1.25; // halbe Durchgangsbreite, Kämpferhöhe (Bogen beginnt dort)

function bogenOffen(x, y) { // liegt (x, y) im Torbogen?
  if (Math.abs(x) > BOGEN_W) return false;
  return y < BOGEN_S || Math.hypot(x, y - BOGEN_S) < BOGEN_W;
}

function zinnen(B, r, x0, x1, y, z, d, { w = 0.32, luecke = 0.22, h = 0.36, farben = STEIN } = {}) {
  const n = Math.max(1, Math.round((x1 - x0 + luecke) / (w + luecke))), schritt = (x1 - x0) / n;
  for (let i = 0; i < n; i++) {
    const cx = x0 + schritt * (i + 0.5), ww = schritt - luecke;
    stein(B, ww, h, d, farben[Math.floor(r() * farben.length)], M(cx, y + h / 2, z), r);
    stein(B, ww + 0.05, 0.06, d + 0.05, STEIN_HELL[Math.floor(r() * 3)], M(cx, y + h + 0.02, z), r);
  }
}

function burgTurm(B, r, F, G, cx, cz, seite) {
  // Sockel mit Anlauf
  zylinder(B, TURM_R + 0.04, TURM_R + 0.28, 1.2, MOERTEL, M(cx, -0.2, cz), 16);
  rundMauer(B, r, cx, cz, TURM_R + 0.17, -0.5, 0.45, { h: 0.3, w: 0.5, farben: STEIN_HELL, tiefe: 0.14 });
  // Schaft
  zylinder(B, TURM_R, TURM_R, TURM_H, MOERTEL, M(cx, TURM_H / 2, cz), 16);
  const schiess = (a, y) => {
    for (const [sa, sy] of [[-PI / 2, 1.45], [-PI / 2 + seite * 0.95, 2.6], [-PI / 2 - seite * 0.4, 3.0], [PI / 2 + seite * 0.8, 2.4]])
      if (Math.abs(Math.atan2(Math.sin(a - sa), Math.cos(a - sa))) < 0.13 && Math.abs(y - sy) < 0.4) return true;
    // Tür hinten
    if (Math.abs(Math.atan2(Math.sin(a - PI / 2), Math.cos(a - PI / 2))) < 0.3 && y < 0.95) return true;
    return false;
  };
  rundMauer(B, r, cx, cz, TURM_R, 0.45, TURM_H - 0.35, { skip: schiess });
  // Schießscharten und Fenster
  for (const [sa, sy, licht] of [[-PI / 2, 1.45], [-PI / 2 + seite * 0.95, 2.6], [-PI / 2 - seite * 0.4, 3.0], [PI / 2 + seite * 0.8, 2.4, true]]) {
    const x = cx + Math.cos(sa) * (TURM_R + 0.0), z = cz + Math.sin(sa) * (TURM_R + 0.0);
    if (licht) { G.box(0.16, 0.34, 0.05, 0xffb04a, M(x + TOR.x, sy, z + TOR.z, 0, PI / 2 - sa, 0)); B.box(0.24, 0.05, 0.12, STEIN_HELL[0], M(x + Math.cos(sa) * 0.03, sy + 0.2, z + Math.sin(sa) * 0.03, 0, PI / 2 - sa, 0)); }
    else B.box(0.07, 0.56, 0.05, 0x141210, M(x, sy, z, 0, PI / 2 - sa, 0));
    B.box(0.22, 0.06, 0.12, STEIN_HELL[1], M(x + Math.cos(sa) * 0.03, sy - (licht ? 0.2 : 0.3), z + Math.sin(sa) * 0.03, 0, PI / 2 - sa, 0));
  }
  // Tür hinten (Holz mit Eisen)
  {
    const a = PI / 2, x = cx + Math.cos(a) * TURM_R, z = cz + Math.sin(a) * TURM_R;
    B.push(M(x, 0, z, 0, PI / 2 - a, 0));
    for (let i = 0; i < 4; i++) B.box(0.11, 0.85, 0.05, HOLZ[i % 4], M(-0.17 + i * 0.113, 0.43, -0.02));
    B.box(0.48, 0.04, 0.06, EISEN, M(0, 0.25, 0)); B.box(0.48, 0.04, 0.06, EISEN, M(0, 0.65, 0));
    for (let i = 0; i < 7; i++) { const aa = PI * i / 6; B.box(0.12, 0.1, 0.14, STEIN_HELL[i % 3], M(Math.cos(aa) * -0.3, 0.9 + Math.sin(aa) * 0.08, 0.01, 0, 0, aa)); }
    B.box(0.6, 0.06, 0.24, STEIN_HELL[0], M(0, 0.03, 0.08));
    B.pop();
  }
  // Konsolen (Kragsteine) und auskragender Zinnenkranz
  const yk = TURM_H - 0.35;
  for (let i = 0; i < 18; i++) {
    const a = i / 18 * TAU, R = TURM_R + 0.08;
    stein(B, 0.13, 0.26, 0.24, STEIN_HELL[i % 3], M(cx + Math.cos(a) * R, yk + 0.05, cz + Math.sin(a) * R, 0, PI / 2 - a, 0), r);
  }
  zylinder(B, TURM_R + 0.2, TURM_R + 0.2, 0.55, MOERTEL, M(cx, yk + 0.45, cz), 16);
  rundMauer(B, r, cx, cz, TURM_R + 0.2, yk + 0.18, yk + 0.72, { h: 0.27, w: 0.4 });
  for (let i = 0; i < 12; i++) {
    const a = (i + 0.5) / 12 * TAU, R = TURM_R + 0.14;
    stein(B, 0.34, 0.32, 0.2, STEIN[i % 6], M(cx + Math.cos(a) * R, yk + 0.88, cz + Math.sin(a) * R, 0, PI / 2 - a, 0), r);
  }
  // Spitzdach in Stufen (Schieferschindeln), Wetterfahne mit Mastflagge
  const y0 = yk + 0.75; let rad = TURM_R + 0.38, y = y0;
  const stufen = [[0.55, 0.78], [0.55, 0.62], [0.6, 0.6], [0.75, 0.0]];
  for (const [h, k] of stufen) {
    const rt = k ? rad * k : 0.0;
    B.add(new THREE.CylinderGeometry(rt, rad, h, 14, 2, true), SCHIEFER, M(cx, y + h / 2, cz, 0, r(), 0), { r, vari: 0.06, paar: 2 });
    if (rt === 0) B.add(new THREE.CylinderGeometry(rt, rad, h, 14, 1), SCHIEFER[0], M(cx, y + h / 2, cz), { r });
    rad = rt + 0.1; y += h - 0.08;
  }
  B.add(new THREE.CircleGeometry(TURM_R + 0.38, 14).rotateX(PI / 2), MOERTEL, M(cx, y0 + 0.001, cz));
  B.add(new THREE.TorusGeometry(TURM_R + 0.36, 0.05, 4, 16).rotateX(PI / 2), EISEN, M(cx, y0 + 0.01, cz));
  const spitze = y + 0.08;
  zylinder(B, 0.02, 0.03, 0.9, 0x3a3a3e, M(cx, spitze + 0.45, cz), 5);
  B.add(new THREE.SphereGeometry(0.06, 6, 4), 0xc9a54a, M(cx, spitze + 0.12, cz));
  B.add(new THREE.ConeGeometry(0.035, 0.14, 5), 0xc9a54a, M(cx, spitze + 0.96, cz));
  F.add(M(TOR.x + cx + 0.02, spitze + 0.68, TOR.z + cz, 0, seite > 0 ? 0.35 : PI - 0.35, 0), 0.82, 0.5, 'mast', 'mast', { ph: seite * 1.7 });
}

function feuerschale(B, G, FE, R, x, y, z) {
  for (let i = 0; i < 3; i++) { const a = i / 3 * TAU + 0.3; stab(B, V(x + Math.cos(a) * 0.2, y, z + Math.sin(a) * 0.2), V(x + Math.cos(a) * 0.1, y + 0.42, z + Math.sin(a) * 0.1), 0.018, EISEN, 4); }
  const prof = []; for (let i = 0; i <= 5; i++) { const v = i / 5; prof.push(new THREE.Vector2(0.06 + Math.sin(v * PI / 2) * 0.17, v * 0.14)); }
  B.add(new THREE.LatheGeometry(prof, 10), EISEN, M(x, y + 0.4, z), { vari: 0.02 });
  B.add(new THREE.TorusGeometry(0.23, 0.016, 4, 12).rotateX(PI / 2), 0x3a3a40, M(x, y + 0.545, z));
  for (let i = 0; i < 8; i++) { const a = i / 8 * TAU; B.add(new THREE.ConeGeometry(0.02, 0.07, 4), EISEN, M(x + Math.cos(a) * 0.23, y + 0.57, z + Math.sin(a) * 0.23)); }
  for (let i = 0; i < 9; i++) { const a = i * 2.4, d = (i % 3) * 0.06; G.add(new THREE.OctahedronGeometry(0.05 + (i % 2) * 0.02, 0), 0xff6a1a, M(x + Math.cos(a) * d, y + 0.53, z + Math.sin(a) * d, i, i, 0, 1, 0.6, 1)); }
  FE.add(x, y + 0.53, z, { outer: [6, 0.5, 0.075], inner: [4, 0.3, 0.05], spread: 0.08, sparks: [8, 1.1], seed: Math.round(x * 10) });
  R.add(x, y + 0.85, z, { n: 7, hoehe: 2.0, groesse: 0.09, farbe: 0x8a847e, tempo: 0.3 });
}

function wandfackel(B, G, FE, x, y, z, ry) {
  B.push(M(x, y, z, 0, ry, 0));
  B.box(0.06, 0.18, 0.04, EISEN, M(0, -0.12, -0.02));
  stab(B, V(0, -0.1, -0.02), V(0, 0.05, -0.2), 0.016, EISEN, 4);
  B.add(new THREE.TorusGeometry(0.045, 0.012, 4, 8).rotateX(PI / 2), EISEN, M(0, 0.04, -0.21));
  B.pop();
  const p = new THREE.Vector3(0, 0, -0.22).applyMatrix4(M(x, y, z, 0, ry, 0));
  const B2 = B; // Fackelstiel
  stab(B2, V(p.x, p.y - 0.22, p.z), V(p.x, p.y + 0.12, p.z), 0.028, 0x5a3a22, 6);
  for (let i = 0; i < 3; i++) zylinder(B2, 0.045, 0.048, 0.045, [0x7d6a4a, 0x5a4632, 0x3a2e24][i], M(p.x, p.y + 0.1 + i * 0.04, p.z, 0.15 * (i - 1), i, 0), 7);
  G.add(new THREE.OctahedronGeometry(0.04, 0), 0xff6a1a, M(p.x, p.y + 0.2, p.z));
  FE.add(p.x, p.y + 0.21, p.z, { outer: [4, 0.3, 0.05], inner: [3, 0.17, 0.03], spread: 0.03, sparks: [5, 0.6], seed: Math.round(p.x * 7 + 3) });
}

function baueBurg(B, G, FE, R, F, r) {
  B.push(M(TOR.x, 0, TOR.z));
  // --- Torhaus mit Bogen (Extrusion mit Loch) ---
  const TW = TURM_X - 0.4;
  {
    // U-Form: Durchgang unten offen
    const s = new THREE.Shape(); s.moveTo(-TW, -0.8); s.lineTo(-BOGEN_W, -0.8); s.lineTo(-BOGEN_W, BOGEN_S);
    s.absarc(0, BOGEN_S, BOGEN_W, PI, 0, true); s.lineTo(BOGEN_W, -0.8); s.lineTo(TW, -0.8); s.lineTo(TW, TORHAUS_H); s.lineTo(-TW, TORHAUS_H); s.closePath();
    const g = new THREE.ExtrudeGeometry(s, { depth: MAUER_D + 0.2, bevelEnabled: false, curveSegments: 12 });
    B.add(g, MOERTEL, M(0, 0, -0.05), { vari: 0.02 });
    // Durchgang innen: Steinlaibung
    const skip = (a, b, y0, y1) => bogenOffen((a + b) / 2, (y0 + y1) / 2) || bogenOffen(a, y0) || bogenOffen(b, y0) || bogenOffen(a, y1) || bogenOffen(b, y1) || Math.hypot((a + b) / 2, (y0 + y1) / 2 - BOGEN_S) < BOGEN_W + 0.32 && (y0 + y1) / 2 > BOGEN_S - 0.1;
    mauerFlaeche(B, r, -TW, TW, 0, TORHAUS_H - 0.02, -0.05, -1, { skip });
    mauerFlaeche(B, r, -TW, TW, 0, TORHAUS_H - 0.02, MAUER_D + 0.15, 1, { skip });
    // Bogensteine (Keilsteine) vorn und hinten, Schlussstein
    for (const [zf, n] of [[-0.05, -1], [MAUER_D + 0.15, 1]]) {
      const k = 11;
      for (let i = 0; i < k; i++) {
        const a = PI - (i + 0.5) / k * PI, R = BOGEN_W + 0.16, schluss = i === 5;
        stein(B, schluss ? 0.26 : 0.2, schluss ? 0.42 : 0.32, 0.12, STEIN_HELL[i % 3], M(Math.cos(a) * R, BOGEN_S + Math.sin(a) * R, zf + n * 0.03, 0, 0, a - PI / 2), r);
      }
      for (const sx of [-1, 1]) for (let y = 0.0; y < BOGEN_S - 0.05; y += 0.31) {
        const brei = (Math.round(y / 0.31) % 2) ? 0.22 : 0.34;
        stein(B, brei, 0.28, 0.12, STEIN_HELL[Math.floor(r() * 3)], M(sx * (BOGEN_W + brei / 2 + 0.01), y + 0.15, zf + n * 0.03), r);
      }
    }
    // Leibung im Durchgang (Steinreihen innen an den Seitenwänden)
    for (const sx of [-1, 1]) for (let y = 0.05; y < BOGEN_S; y += 0.27) for (let z = 0.0; z < MAUER_D + 0.1; z += 0.4)
      stein(B, 0.05, 0.24, 0.36, STEIN[Math.floor(r() * 6)], M(sx * (BOGEN_W - 0.01), y + 0.12, z + 0.2), r);
    // Wappenschild über dem Bogen
    B.push(M(0, 2.98, -0.1));
    const sh = new THREE.Shape(); sh.moveTo(-0.26, 0.2); sh.lineTo(0.26, 0.2); sh.lineTo(0.26, -0.05); sh.quadraticCurveTo(0.24, -0.25, 0, -0.34); sh.quadraticCurveTo(-0.24, -0.25, -0.26, -0.05); sh.closePath();
    B.add(new THREE.ExtrudeGeometry(sh, { depth: 0.06, bevelEnabled: true, bevelThickness: 0.02, bevelSize: 0.03, bevelSegments: 1 }), 0x23406f, M(0, 0, -0.06), { vari: 0 });
    B.box(0.16, 0.2, 0.03, 0xcfd4da, M(0, 0.02, -0.1)); for (let i = 0; i < 3; i++) B.box(0.045, 0.05, 0.03, 0xcfd4da, M(-0.06 + i * 0.06, 0.14, -0.1));
    for (let i = 0; i < 2; i++) B.box(0.3 - i * 0.06, 0.025, 0.03, 0xcfd4da, M(0, -0.12 - i * 0.06, -0.1));
    B.pop();
    // Zinnen auf dem Torhaus mit Wehrgang
    B.box(2 * TW, 0.1, MAUER_D + 0.1, STEIN_HELL[0], M(0, TORHAUS_H + 0.05, 0.5));
    zinnen(B, r, -TW, TW, TORHAUS_H + 0.1, -0.03, 0.24);
    zinnen(B, r, -TW, TW, TORHAUS_H + 0.1, MAUER_D + 0.05, 0.2, { h: 0.26 });
    // Pechnase über dem Tor
    for (const sx of [-0.6, -0.36, 0.36, 0.6]) stein(B, 0.12, 0.22, 0.3, STEIN_HELL[1], M(sx, TORHAUS_H - 0.28, -0.2), r);
    B.box(1.4, 0.3, 0.3, STEIN[2], M(0, TORHAUS_H - 0.05, -0.26));
    for (let i = 0; i < 3; i++) B.box(0.08, 0.16, 0.05, 0x141210, M(-0.4 + i * 0.4, TORHAUS_H - 0.05, -0.42));
  }
  // --- Fallgitter (halb hochgezogen) ---
  {
    const unten = 1.42, gx = BOGEN_W + 0.05;
    for (let x = -gx + 0.1; x <= gx - 0.05; x += 0.2) {
      const oben = BOGEN_S + Math.sqrt(Math.max(0, BOGEN_W * BOGEN_W - x * x)) + 0.1;
      B.box(0.05, oben - unten, 0.05, EISEN, M(x, (oben + unten) / 2, 0.18), { vari: 0.03 });
      B.add(new THREE.ConeGeometry(0.035, 0.16, 4), EISEN, M(x, unten - 0.08, 0.18, PI, 0, 0));
    }
    for (let y = unten + 0.12; y < BOGEN_S + BOGEN_W; y += 0.26) {
      const hw = y < BOGEN_S ? BOGEN_W : Math.sqrt(Math.max(0, BOGEN_W * BOGEN_W - (y - BOGEN_S) ** 2));
      if (hw > 0.1) B.box(hw * 2, 0.045, 0.06, 0x333338, M(0, y, 0.18), { vari: 0.03 });
    }
  }
  // --- Torflügel (geschlossen), Bohlen der Bogenform folgend, Eisenbänder, Nieten, Ringe ---
  {
    const zT = 0.62;
    const n = 12, bw = (2 * BOGEN_W) / n;
    for (let i = 0; i < n; i++) {
      const x = -BOGEN_W + bw * (i + 0.5), xa = Math.abs(x) + bw / 2;
      const h = BOGEN_S + Math.sqrt(Math.max(0, BOGEN_W * BOGEN_W - Math.min(xa, BOGEN_W) ** 2));
      B.box(bw - 0.012, h, 0.09, HOLZ[(i * 3) % 4], M(x, h / 2, zT + (i % 2) * 0.01), { vari: 0.08, paar: 2 });
    }
    B.box(0.03, 2.3, 0.1, 0x241509, M(0, 1.15, zT - 0.01));
    for (const y of [0.35, 1.0, 1.65]) {
      B.box(2 * BOGEN_W - 0.06, 0.07, 0.03, EISEN, M(0, y, zT - 0.055), { vari: 0.02 });
      for (let x = -BOGEN_W + 0.1; x < BOGEN_W; x += 0.18) B.add(new THREE.OctahedronGeometry(0.022, 0), 0x46464c, M(x, y, zT - 0.075));
    }
    for (const sx of [-1, 1]) {
      // Diagonalstreben
      const d = B.box(0.07, 1.0, 0.03, EISEN, M(sx * 0.55, 0.68, zT - 0.055, 0, 0, sx * 0.75), { vari: 0.02 });
      // Ziehring
      B.add(new THREE.TorusGeometry(0.075, 0.016, 4, 10), 0x3a3a40, M(sx * 0.2, 1.05, zT - 0.08));
      B.add(new THREE.CylinderGeometry(0.035, 0.035, 0.02, 6).rotateX(PI / 2), EISEN, M(sx * 0.2, 1.13, zT - 0.07));
      // Angelbänder mit Spitzen
      for (const y of [0.5, 1.5]) { B.box(0.5, 0.09, 0.03, EISEN, M(sx * (BOGEN_W - 0.25), y, zT - 0.06), { vari: 0.02 }); B.add(new THREE.ConeGeometry(0.05, 0.12, 4).rotateZ(sx * PI / 2), EISEN, M(sx * (BOGEN_W - 0.55), y, zT - 0.06)); }
    }
    // Schwelle
    B.box(2 * BOGEN_W + 0.3, 0.08, 0.5, STEIN_HELL[2], M(0, 0.0, zT - 0.2));
  }
  // --- Tortürme ---
  burgTurm(B, r, F, G, -TURM_X, TURM_Z, -1);
  burgTurm(B, r, F, G, TURM_X, TURM_Z, 1);

  // --- Kurtinen links und rechts mit Wehrgang ---
  const XL = -18.5, XR = 16.5; // Mauerenden (lokal), gehen dort in Felsen über
  const kurtine = (x0, x1) => {
    B.box(x1 - x0, MAUER_H + 0.8, MAUER_D, MOERTEL, M((x0 + x1) / 2, (MAUER_H - 0.8) / 2, MAUER_D / 2), { vari: 0.02 });
    mauerFlaeche(B, r, x0, x1, 0.32, MAUER_H, 0, -1, { h: 0.27, w: [0.42, 0.8], moos: 0.06 });
    mauerFlaeche(B, r, x0, x1, 0.12, MAUER_H, MAUER_D, 1, { h: 0.27, w: [0.42, 0.8], moos: 0.03 });
    // Anlauf (schräger Sockel) vorne
    B.add(new THREE.BoxGeometry(x1 - x0, 0.9, 0.42), STEIN_HELL, M((x0 + x1) / 2, -0.12, -0.1, -0.32, 0, 0), { r, vari: 0.05, paar: 2 });
    for (let x = x0 + 0.2; x < x1 - 0.2; x += 0.55 + r() * 0.2) stein(B, 0.5, 0.22, 0.46, STEIN_HELL[Math.floor(r() * 3)], M(x, 0.25, -0.14, -0.3, 0, 0), r);
    // Gesims, Wehrgang-Boden aus Platten, Brustwehr und Zinnen
    B.box(x1 - x0, 0.1, 0.12, STEIN_HELL[0], M((x0 + x1) / 2, MAUER_H - 0.05, -0.05));
    for (let x = x0; x < x1 - 0.05; x += 0.5) B.box(Math.min(0.48, x1 - x), 0.05, 0.36, STEIN_HELL[Math.floor(r() * 3)], M(x + 0.25, MAUER_H + 0.02, 0.38 + (Math.round(x * 2) % 2) * 0.36), { vari: 0.08 });
    B.box(x1 - x0, 0.28, 0.24, MOERTEL, M((x0 + x1) / 2, MAUER_H + 0.14, 0.1));
    mauerFlaeche(B, r, x0, x1, MAUER_H, MAUER_H + 0.28, -0.02, -1, { h: 0.28, w: [0.4, 0.6] });
    zinnen(B, r, x0, x1, MAUER_H + 0.28, 0.1, 0.26);
    // niedrige Brüstung hinten
    B.box(x1 - x0, 0.16, 0.14, STEIN[1], M((x0 + x1) / 2, MAUER_H + 0.08, MAUER_D - 0.07), { vari: 0.05 });
  };
  kurtine(XL, -TURM_X - 0.6);
  kurtine(TURM_X + 0.6, XR);
  // Verbindungsstücke Turm–Torhaus oben (Wehrgang)
  // --- Schalentürme (eckig) in der Kurtine ---
  for (const tx of [-10.5, 10]) {
    const w = 1.7, d = 1.6, h = 3.2, z0 = -0.45;
    B.box(w, h + 0.8, d, MOERTEL, M(tx, (h - 0.8) / 2, z0 + d / 2), { vari: 0.02 });
    B.push(M(tx, 0, z0 + d / 2));
    mauerFlaeche(B, r, -w / 2, w / 2, 0.1, h, -d / 2, -1, { moos: 0.05, skip: (a, b, y0, y1) => Math.abs((a + b) / 2) < 0.06 && y0 > 1.6 && y1 < 2.5 });
    mauerFlaeche(B, r, -w / 2, w / 2, 0.1, h, d / 2, 1, {});
    B.push(M(0, 0, 0, 0, PI / 2, 0)); mauerFlaeche(B, r, -d / 2, d / 2, 0.1, h, w / 2, 1, {}); mauerFlaeche(B, r, -d / 2, d / 2, 0.1, h, -w / 2, -1, {}); B.pop();
    // Eckquader
    for (const [ex, ez] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) for (let y = 0.15, k = 0; y < h; y += 0.3, k++) {
      const lang = k % 2 === 0;
      stein(B, lang ? 0.42 : 0.22, 0.27, lang ? 0.22 : 0.42, STEIN_HELL[k % 3], M(ex * (w / 2 - (lang ? 0.17 : 0.07)), y, ez * (d / 2 - (lang ? 0.07 : 0.17))), r);
    }
    B.box(0.07, 0.6, 0.05, 0x141210, M(0, 2.05, -d / 2 - 0.02));
    B.box(w + 0.12, 0.1, d + 0.12, STEIN_HELL[0], M(0, h + 0.05, 0));
    zinnen(B, r, -w / 2, w / 2, h + 0.1, -d / 2 + 0.11, 0.22);
    B.push(M(0, 0, 0, 0, PI / 2, 0)); zinnen(B, r, -d / 2, d / 2, h + 0.1, w / 2 - 0.11, 0.22); zinnen(B, r, -d / 2, d / 2, h + 0.1, -w / 2 + 0.11, 0.22); B.pop();
    B.box(w - 0.3, 0.06, d - 0.3, HOLZ[1], M(0, h + 0.08, 0));
    B.pop();
  }
  // --- Felsen an den Mauerenden ---
  for (const [sx, xe] of [[-1, XL], [1, XR]]) {
    const rr = rng(sx > 0 ? 51 : 52);
    for (let i = 0; i < 7; i++) {
      const x = xe + sx * (0.3 + i * 0.6 + rr() * 0.4), s = 1.4 + rr() * 1.1 - i * 0.05;
      fels(B, x, s * 0.45 + i * 0.12, 0.4 + (rr() - 0.5) * 1.6, s, s * (1.1 + rr() * 0.4), s * 0.9, rr() * 6, 300 + i * 7 + (sx > 0 ? 50 : 0));
    }
    for (let i = 0; i < 4; i++) fels(B, xe - sx * (0.2 + rr() * 0.5), 0.15, -0.6 - rr() * 0.6, 0.35 + rr() * 0.3, 0.25 + rr() * 0.2, 0.35, rr() * 6, 340 + i + (sx > 0 ? 9 : 0));
  }
  // --- Treppe zum Wehrgang (hinten links und rechts) ---
  for (const [x0, dir] of [[-4.2, -1], [6.2, 1]]) {
    const stufen = 10, sl = 0.32, sh = MAUER_H / stufen;
    for (let i = 0; i < stufen; i++) {
      const x = x0 + dir * (stufen - i) * sl;
      B.box(sl + 0.02, sh * (i + 1), 0.7, MOERTEL, M(x, sh * (i + 1) / 2, MAUER_D + 0.35), { vari: 0.02 });
      for (let y = 0; y < sh * (i + 1) - 0.05; y += 0.25) stein(B, sl - 0.03, Math.min(0.22, sh * (i + 1) - y - 0.03), 0.06, STEIN[Math.floor(r() * 6)], M(x, y + Math.min(0.22, sh * (i + 1) - y - 0.03) / 2 + 0.015, MAUER_D + 0.71), r);
      B.box(sl + 0.06, 0.05, 0.74, STEIN_HELL[i % 3], M(x - dir * 0.02, sh * (i + 1) + 0.01, MAUER_D + 0.36));
    }
  }
  // --- Feuerschalen auf dem Wehrgang, Fackeln am Tor ---
  B.pop();
  feuerschale(B, G, FE, R, TOR.x - 4.4, MAUER_H + 0.04, TOR.z + 0.6);
  feuerschale(B, G, FE, R, TOR.x + 4.4, MAUER_H + 0.04, TOR.z + 0.6);
  B.push(M(TOR.x, 0, TOR.z));
  for (const sx of [-1, 1]) {
    const a = -PI / 2 + sx * 0.55, x = TOR.x + sx * TURM_X + Math.cos(a) * (TURM_R + 0.02), z = TOR.z + TURM_Z + Math.sin(a) * (TURM_R + 0.02);
    B.pop(); wandfackel(B, G, FE, x, 1.75, z, Math.atan2(-Math.cos(a), -Math.sin(a))); B.push(M(TOR.x, 0, TOR.z));
  }
  // --- Banner an der Mauer vorn, neben den Türmen ---
  for (const sx of [-1, 1]) {
    const x = TOR.x + sx * 4.4;
    F.add(M(x, MAUER_H + 0.25, TOR.z - 0.07, 0, PI, 0), 0.62, 1.55, 'banner', 'banner', { ph: sx * 2, staerke: 0.8 });
    B.pop(); B.box(0.78, 0.05, 0.05, 0x3e2716, M(x, MAUER_H + 0.27, TOR.z - 0.09)); for (const e of [-1, 1]) B.add(new THREE.SphereGeometry(0.035, 5, 3), 0xc9a54a, M(x + e * 0.4, MAUER_H + 0.27, TOR.z - 0.09)); B.push(M(TOR.x, 0, TOR.z));
  }
  // --- Hof hinter dem Tor: Fässer, Kisten, Säcke, Speerständer ---
  B.pop();
  const kr = rng(9);
  const lager = [[-1.9, 2.25, 'fass'], [-2.35, 2.0, 'fass'], [-2.05, 2.6, 'kiste'], [-2.6, 2.55, 'kiste', 0.36], [-2.3, 2.6, 'kiste2'],
    [2.05, 2.3, 'fass'], [2.5, 2.2, 'kiste'], [2.3, 2.75, 'sack'], [2.6, 2.6, 'sack'], [-4.6, -0.95, 'fass'], [-4.15, -1.05, 'kiste', 0.34], [7.8, -0.9, 'fass']];
  for (const [lx, lz, art, s] of lager) {
    const x = TOR.x + lx, z = TOR.z + lz;
    if (art === 'fass') B.objekt(createBarrel(HOLZ[Math.floor(kr() * 4)], 0.95), M(x, 0, z, 0, kr() * 6, 0));
    else if (art === 'kiste') B.objekt(createCrate(s || 0.4, kr), M(x, 0, z, 0, kr() * 1.5, 0));
    else if (art === 'kiste2') B.objekt(createCrate(0.32, kr), M(x, 0.4, z - 0.05, 0, 0.4, 0));
    else B.objekt(createSack(kr), M(x, 0, z, 0, kr() * 6, 0));
  }
  // Speerständer am Turm
  {
    const x = TOR.x - 3.3, z = TOR.z + 1.6;
    B.box(0.9, 0.06, 0.08, HOLZ[0], M(x, 0.55, z)); B.box(0.9, 0.06, 0.08, HOLZ[0], M(x, 0.15, z));
    for (const e of [-0.42, 0.42]) B.box(0.06, 0.7, 0.06, HOLZ[2], M(x + e, 0.35, z));
    for (let i = 0; i < 4; i++) {
      const px = x - 0.3 + i * 0.2;
      stab(B, V(px, 0.05, z - 0.12), V(px + 0.05, 1.55, z + 0.08), 0.014, HOLZ[3], 4);
      B.add(new THREE.ConeGeometry(0.03, 0.16, 4), 0x9aa0a8, M(px + 0.053, 1.62, z + 0.085, 0.13, 0, -0.03));
    }
  }
}

/* ---------- Ork-Lager mit Höhle ---------- */

function pfahl(B, r, x, z, h, rad = 0.075, neigX = 0, neigZ = 0, farbe) {
  const f = farbe || HOLZ[Math.floor(r() * 4)];
  B.push(M(x, 0, z, neigX, 0, neigZ));
  B.add(verbeulen(new THREE.CylinderGeometry(rad, rad * 1.1, h, 6, 2), rad * 0.3, Math.floor(r() * 99)), f, M(0, h / 2 - 0.25, 0, 0, r() * 3, 0), { r, vari: 0.08, paar: 2 });
  B.add(new THREE.ConeGeometry(rad, 0.26, 6), 0x8a6a48, M(0, h - 0.25 + 0.13, 0, 0, r() * 3, 0), { r });
  B.pop();
}
function palisade(B, r, a, b, { hoehe = [1.15, 1.5] } = {}) {
  const d = new THREE.Vector2(b[0] - a[0], b[1] - a[1]), L = d.length(), n = Math.round(L / 0.16);
  const ry = Math.atan2(d.x, d.y);
  for (let i = 0; i <= n; i++) {
    const t = i / n, x = a[0] + d.x * t + (r() - 0.5) * 0.03, z = a[1] + d.y * t + (r() - 0.5) * 0.03;
    pfahl(B, r, x, z, hoehe[0] + r() * (hoehe[1] - hoehe[0]), 0.07 + r() * 0.02, (r() - 0.5) * 0.08, (r() - 0.5) * 0.08);
  }
  // Querbänder (Seile) und Stützstreben innen
  for (const y of [0.35, 0.85]) B.add(new THREE.BoxGeometry(0.17, 0.05, L), 0x3b2c1e, M((a[0] + b[0]) / 2, y, (a[1] + b[1]) / 2, 0, ry, 0));
  return ry;
}
function zelt(B, r, x, z, rad, h, ry, seed) {
  const rr = rng(seed);
  B.push(M(x, 0, z, 0, ry, 0));
  // Stangen, oben gekreuzt
  const n = 7;
  for (let i = 0; i < n; i++) {
    const a = i / n * TAU + 0.2;
    stab(B, V(Math.cos(a) * rad * 1.02, -0.1, Math.sin(a) * rad * 1.02), V(-Math.cos(a) * 0.2, h + 0.45, -Math.sin(a) * 0.2), 0.03, HOLZ[i % 4], 4);
  }
  // Fellhaut: Kegel, unten unregelmäßig, Eingangsklappe nach +Z (lokal)
  const g = new THREE.ConeGeometry(rad, h, 9, 4, true, PI / 2 + 0.45, TAU - 0.9);
  verbeulen(g, 0.1, seed);
  B.add(g, [FELL[seed % 6], FELL[(seed + 2) % 6], FELL[seed % 6]], M(0, h / 2, 0, 0, 0, 0), { r: rr, vari: 0.06, paar: 2 });
  B.add(new THREE.ConeGeometry(rad * 0.96, h * 0.96, 9, 1, true, PI / 2 + 0.45, TAU - 0.9).scale(-1, 1, 1), 0x2a1d14, M(0, h * 0.48, 0), { vari: 0 });
  // dunkler Eingang und aufgeschlagene Klappe
  B.add(new THREE.CircleGeometry(rad * 0.8, 6, 0, PI).rotateX(-PI / 2), 0x120c09, M(0, 0.012, 0, 0, PI, 0), { vari: 0 });
  B.box(0.38, h * 0.55, 0.04, FELL[3], M(rad * 0.38, h * 0.3, rad * 0.62, 0.15, 0.7, 0.05));
  // Nähte / Riemen und Pelz-Flecken
  for (let i = 0; i < 4; i++) { const a = rr() * TAU, yy = 0.2 + rr() * h * 0.5, k = 1 - yy / h; B.box(0.26, 0.2, 0.03, [0xb9ab94, 0x8c8577, 0x6a5440][i % 3], M(Math.cos(a) * rad * k * 1.02, yy, Math.sin(a) * rad * k * 1.02, 0, PI / 2 - a, 0.15)); }
  B.add(new THREE.TorusGeometry(rad * 0.45, 0.02, 3, 9).rotateX(PI / 2), 0x3b2c1e, M(0, h * 0.55, 0));
  // Steine am Saum
  for (let i = 0; i < 8; i++) { const a = i / 8 * TAU + rr(); fels(B, Math.cos(a) * rad, 0.04, Math.sin(a) * rad, 0.11, 0.08, 0.1, rr() * 6, seed + i, FELS); }
  B.pop();
}
function firstzelt(B, r, x, z, w, h, L, ry, seed) {
  const rr = rng(seed);
  B.push(M(x, 0, z, 0, ry, 0));
  for (const zz of [-L / 2, L / 2]) {
    stab(B, V(-w / 2 - 0.1, 0, zz), V(0.05, h + 0.2, zz), 0.03, HOLZ[1], 4);
    stab(B, V(w / 2 + 0.1, 0, zz), V(-0.05, h + 0.2, zz), 0.03, HOLZ[2], 4);
  }
  stab(B, V(0, h + 0.05, -L / 2 - 0.25), V(0, h + 0.05, L / 2 + 0.25), 0.03, HOLZ[0], 4);
  const sl = Math.hypot(w / 2, h), ang = Math.atan2(h, w / 2);
  for (const s of [-1, 1]) {
    const g = verbeulen(new THREE.BoxGeometry(sl, 0.035, L + 0.1, 4, 1, 4), 0.06, seed + s);
    B.add(g, [FELL[seed % 6], FELL[(seed + 3) % 6], FELL[seed % 6], FELL[seed % 6]], M(s * w / 4, h / 2, 0, 0, 0, -s * ang), { r: rr, vari: 0.06, paar: 2 });
  }
  // Rückwand und halb offene Vorderseite
  const tri = new THREE.Shape(); tri.moveTo(-w / 2, 0); tri.lineTo(w / 2, 0); tri.lineTo(0, h); tri.closePath();
  B.add(new THREE.ShapeGeometry(tri), FELL[4], M(0, 0, -L / 2 + 0.02), { vari: 0.05 });
  B.add(new THREE.ShapeGeometry(tri).scale(-1, 1, 1), FELL[4], M(0, 0, -L / 2 + 0.02), { vari: 0.05 });
  const tri2 = new THREE.Shape(); tri2.moveTo(-w / 2, 0); tri2.lineTo(-w * 0.12, 0); tri2.lineTo(0, h); tri2.closePath();
  B.add(new THREE.ShapeGeometry(tri2), FELL[2], M(0, 0, L / 2), { vari: 0.05 });
  B.add(new THREE.ShapeGeometry(tri2).scale(-1, 1, 1), FELL[2], M(0, 0, L / 2), { vari: 0.05 });
  B.add(new THREE.PlaneGeometry(w * 0.7, h * 0.85).rotateX(-PI / 2), 0x120c09, M(0, 0.012, 0), { vari: 0 });
  // Pelz über dem First, Fransen am Saum, Spannseile mit Heringen, Nähte
  B.add(verbeulen(new THREE.BoxGeometry(0.5, 0.06, 0.7, 2, 1, 2), 0.05, seed), 0xc9c0ae, M(0.12, h - 0.05, -0.1, 0, 0.2, -0.6), { r: rr, vari: 0.1 });
  for (const s of [-1, 1]) {
    for (let zz = -L / 2; zz < L / 2; zz += 0.11) {
      const lx = s * (w / 2 + 0.02), ly = 0.03;
      B.add(new THREE.ConeGeometry(0.035, 0.12 + rr() * 0.08, 3), FELL[(seed + 1) % 6], M(lx, ly + 0.02, zz + 0.05, 0, rr(), s * 0.35), { r: rr, vari: 0.08 });
    }
    for (const zz of [-L / 2, L / 2]) {
      const a = V(s * 0.05, h + 0.12, zz), b = V(s * (w / 2 + 0.55), 0.02, zz + (zz > 0 ? 0.35 : -0.35));
      stab(B, a, b, 0.006, 0x8a7a5a, 3);
      B.add(new THREE.CylinderGeometry(0.018, 0.012, 0.16, 4), HOLZ[2], M(b.x, 0.06, b.z, 0, 0, s * 0.3));
    }
    for (let i = 0; i < 3; i++) { const zz = -L / 2 + (i + 0.5) * L / 3; B.add(new THREE.BoxGeometry(0.02, 0.012, 0.07), 0x2a1d14, M(s * w / 4 + s * 0.012, h / 2 + 0.02, zz, 0, 0, -s * ang)); }
  }
  B.pop();
}
function schaedel(B, x, y, z, ry, s = 1, gehoernt = true) {
  B.push(M(x, y, z, 0.15, ry, 0, s));
  B.add(verbeulen(new THREE.IcosahedronGeometry(0.11, 0), 0.02, 3).scale(1, 0.85, 1.05), KNOCHEN, M(0, 0, 0), { vari: 0.05, paar: 1 });
  B.add(new THREE.BoxGeometry(0.11, 0.08, 0.17).translate(0, 0, 0.08), KNOCHEN[1], M(0, -0.04, 0.06, 0.2, 0, 0), { vari: 0.03 });
  for (const sx of [-1, 1]) B.box(0.045, 0.04, 0.02, 0x16110c, M(sx * 0.045, 0.01, 0.1), { vari: 0 });
  B.box(0.03, 0.03, 0.02, 0x16110c, M(0, -0.03, 0.25), { vari: 0 });
  if (gehoernt) for (const sx of [-1, 1]) rohr(B, [V(sx * 0.08, 0.03, 0), V(sx * 0.2, 0.08, -0.03), V(sx * 0.27, 0.2, 0.02), V(sx * 0.25, 0.3, 0.09)], 0.022, 0xd2c39c);
  else for (const sx of [-1, 1]) B.add(new THREE.ConeGeometry(0.015, 0.09, 4), 0xeee4c8, M(sx * 0.04, -0.1, 0.18, PI, 0, 0));
  B.pop();
}
function knochen(B, x, y, z, ry, L = 0.25) {
  B.push(M(x, y, z, 0, ry, PI / 2));
  zylinder(B, 0.016, 0.016, L, KNOCHEN[0], M(0, 0, 0), 5);
  for (const e of [-1, 1]) for (const k of [-1, 1]) B.add(new THREE.SphereGeometry(0.024, 5, 3), KNOCHEN[1], M(k * 0.016, e * L / 2, 0));
  B.pop();
}
function baueLager(B, G, FE, R, F, A, r) {
  const ex = EINGANG.x, ez = EINGANG.z;
  // --- Felswand mit Höhleneingang (Mund bei z ≈ ez − 3.3) ---
  const zm = ez - 3.3;
  const tief = (x, y, z) => 0.35 + 0.65 * sstep(zm - 1.0, zm + 0.7, z) + 0.15 * sstep(2.5, 4, Math.abs(x - ex));
  // Dunkles Inneres
  B.box(3.4, 3.2, 0.4, 0x050404, M(ex, 1.5, zm - 1.6), { vari: 0 });
  B.add(new THREE.PlaneGeometry(3.2, 2.0).rotateX(-PI / 2), 0x0d0a09, M(ex, 0.01, zm - 0.7), { vari: 0 });
  for (let i = 0; i < 5; i++) {
    const z = zm - 0.3 - i * 0.28, k = 0.25 - i * 0.04;
    for (const sx of [-1, 1]) fels(B, ex + sx * (1.4 - i * 0.05), 1.0, z, 0.55, 1.4, 0.4, i, 600 + i * 3 + sx, [0x2b2723, 0x24201d], { dunkel: () => k * 3 });
    fels(B, ex, 2.75 - i * 0.05, z, 1.8, 0.45, 0.4, i, 640 + i, [0x2b2723, 0x24201d], { dunkel: () => k * 3 });
  }
  // Torpfeiler aus Fels, Sturz oben
  const rr = rng(61);
  for (const sx of [-1, 1]) {
    fels(B, ex + sx * 1.85, 1.2, zm + 0.2, 0.9, 1.7, 0.95, sx, 700 + sx, FELS, { dunkel: tief });
    fels(B, ex + sx * 2.3, 2.6, zm - 0.1, 1.1, 1.3, 1.0, sx * 2, 710 + sx, FELS, { dunkel: tief });
    fels(B, ex + sx * 1.6, 0.25, zm + 0.75, 0.55, 0.4, 0.5, sx * 3, 720 + sx, FELS);
  }
  fels(B, ex - 0.2, 3.45, zm - 0.05, 2.3, 0.85, 1.1, 0.3, 730, FELS, { dunkel: tief });
  fels(B, ex + 0.6, 4.3, zm - 0.6, 1.8, 1.0, 1.2, 1.3, 731, FELS);
  // Felswand links und rechts, zwei Reihen, hinten höher
  for (let i = 0; i < 16; i++) {
    const x = ex - 9.5 + i * 1.25, d = Math.abs(x - ex);
    if (d < 2.6) continue;
    const h = 2.6 + rr() * 2.2 + Math.min(2, d * 0.15);
    fels(B, x, h * 0.4, zm - 0.3 - rr() * 0.6, 1.0 + rr() * 0.5, h * 0.55, 1.0 + rr() * 0.4, rr() * 6, 750 + i);
    fels(B, x + 0.5, h * 0.75, zm - 1.6 - rr() * 0.6, 1.3 + rr() * 0.5, h * 0.6, 1.2, rr() * 6, 780 + i, [0x5a534b, 0x4e4842]);
  }
  // Geröll vor der Wand
  for (let i = 0; i < 26; i++) {
    const x = ex + (rr() - 0.5) * 16, z = zm + 0.4 + rr() * 1.2;
    if (Math.abs(x - ex) < 1.4) continue;
    const s = 0.12 + rr() * 0.3; fels(B, x, s * 0.35, z, s, s * 0.7, s, rr() * 6, 820 + i);
  }
  // Augen in der Dunkelheit
  for (const [dx, y, dz] of [[-0.55, 1.1, -1.3], [0.7, 1.4, -1.2], [0.1, 0.75, -1.45]]) for (const s of [-1, 1]) A.add(new THREE.OctahedronGeometry(0.035, 0).scale(1.4, 0.7, 0.5), 0xff3010, M(ex + dx + s * 0.07, y, zm + dz));

  // --- Palisade vorn mit Tor ---
  const zp = ez + 5.6;
  palisade(B, r, [ex - 6.2, zp - 0.3], [ex - 1.25, zp]);
  palisade(B, r, [ex + 1.35, zp], [ex + 4.6, zp - 0.4]);
  palisade(B, r, [ex - 6.2, zp - 0.3], [ex - 6.8, zm + 0.6]);
  palisade(B, r, [ex + 4.6, zp - 0.4], [ex + 5.2, zm + 0.9]);
  // Torpfosten mit Schädeln und Querbalken
  for (const sx of [-1, 1]) {
    const x = ex + sx * 1.2 + 0.25;
    pfahl(B, r, x, zp, 2.4, 0.1, 0, sx * 0.04, HOLZ_DUNKEL[0]);
    schaedel(B, x, 2.25, zp + 0.06, 0, 1.25);
    wandfackel(B, G, FE, x - sx * 0.02, 1.35, zp + 0.13, PI);
  }
  stab(B, V(ex - 1.1 + 0.25, 1.95, zp), V(ex + 1.3 + 0.25, 1.95, zp), 0.05, HOLZ_DUNKEL[1], 5);
  for (let i = 0; i < 5; i++) { const x = ex - 0.7 + 0.25 + i * 0.35; stab(B, V(x, 1.92, zp + 0.02), V(x + 0.02, 1.62 - (i % 2) * 0.12, zp + 0.03), 0.006, 0x3b2c1e, 3); B.add(new THREE.ConeGeometry(0.025, 0.08, 4), KNOCHEN[2], M(x + 0.02, 1.57 - (i % 2) * 0.12, zp + 0.03, PI, 0, 0)); }
  // Spanische Reiter (schräge Spitzpfähle) vor der Palisade
  for (const [x0, n] of [[ex - 5.6, 4], [ex + 2.4, 3]]) for (let i = 0; i < n; i++) {
    const x = x0 + i * 0.9;
    stab(B, V(x - 0.35, 0.4, zp + 0.35), V(x + 0.35, 0.4, zp + 0.35), 0.05, HOLZ[1], 5);
    for (const s of [-1, 1]) {
      const a = V(x, 0.0, zp + 0.35 - s * 0.4), b = V(x + s * 0.05, 0.8, zp + 0.35 + s * 0.4);
      stab(B, a, b, 0.04, HOLZ[(i + 2) % 4], 5);
      const d = b.clone().sub(a).normalize(), q = new THREE.Quaternion().setFromUnitVectors(V(0, 1, 0), d);
      B.add(new THREE.ConeGeometry(0.04, 0.18, 5), 0x8a6a48, new THREE.Matrix4().compose(b.clone().addScaledVector(d, 0.09), q, V(1, 1, 1)));
    }
  }
  // --- Zelte ---
  zelt(B, r, ex - 4.2, ez - 0.9, 1.15, 1.9, 0.9, 901);
  firstzelt(B, r, ex - 4.4, ez + 3.0, 1.5, 1.05, 1.7, 0.25, 902);
  zelt(B, r, ex + 3.4, ez - 0.4, 1.05, 1.75, -1.1, 903);
  firstzelt(B, r, ex + 3.0, ez + 3.1, 1.4, 1.0, 1.6, -0.35, 904);
  // Gestell mit aufgespannter Haut
  {
    const x = ex + 1.9, z = ez + 1.25;
    B.push(M(x, 0, z, 0, -0.5, 0));
    for (const e of [-0.45, 0.45]) stab(B, V(e, 0, 0), V(e, 1.25, 0), 0.03, HOLZ[e > 0 ? 1 : 2], 4);
    stab(B, V(-0.55, 1.15, 0), V(0.55, 1.15, 0), 0.025, HOLZ[0], 4); stab(B, V(-0.55, 0.25, 0), V(0.55, 0.25, 0), 0.025, HOLZ[0], 4);
    const s = new THREE.Shape(); s.moveTo(-0.32, 0.3); s.lineTo(-0.38, 0.75); s.lineTo(-0.28, 1.1); s.lineTo(0, 1.05); s.lineTo(0.3, 1.1); s.lineTo(0.38, 0.7); s.lineTo(0.3, 0.3); s.lineTo(0, 0.38); s.closePath();
    B.add(new THREE.ExtrudeGeometry(s, { depth: 0.015, bevelEnabled: false }), 0xa98a64, M(0, 0, -0.01), { vari: 0.06 });
    for (let i = 0; i < 6; i++) stab(B, V(-0.42, 0.35 + i * 0.15, 0), V(-0.33, 0.37 + i * 0.13, 0), 0.004, 0x2a1d14, 3);
    B.pop();
  }
  // --- Lagerfeuer mit Bratspieß ---
  {
    const x = ex - 2.2, z = ez + 1.3;
    for (let i = 0; i < 10; i++) { const a = i / 10 * TAU; fels(B, x + Math.cos(a) * 0.42, 0.07, z + Math.sin(a) * 0.42, 0.13, 0.1, 0.12, a, 950 + i, [0x4a4440, 0x5a524a]); }
    for (let i = 0; i < 5; i++) { const a = i / 5 * TAU + 0.3; stab(B, V(x + Math.cos(a) * 0.32, 0.03, z + Math.sin(a) * 0.32), V(x - Math.cos(a) * 0.05, 0.22, z - Math.sin(a) * 0.05), 0.045, [0x2a1a10, 0x1d140e, 0x3a2414][i % 3], 5); }
    for (let i = 0; i < 16; i++) { const a = i * 2.4, d = (i % 4) * 0.07; G.add(new THREE.OctahedronGeometry(0.045 + (i % 3) * 0.015, 0), 0xff5a14, M(x + Math.cos(a) * d, 0.06, z + Math.sin(a) * d, i, i * 2, 0, 1, 0.6, 1)); }
    FE.add(x, 0.08, z, { outer: [8, 0.85, 0.12], inner: [5, 0.5, 0.08], spread: 0.16, sparks: [14, 2.0], glow: 1.4, seed: 21 });
    R.add(x + 0.05, 0.95, z, { n: 16, hoehe: 4.2, groesse: 0.17, farbe: 0x6e6862, tempo: 0.15 });
    // Spieß
    for (const sx of [-1, 1]) { stab(B, V(x + sx * 0.6, 0, z), V(x + sx * 0.6, 0.95, z), 0.025, HOLZ[1], 4); stab(B, V(x + sx * 0.6, 0.85, z), V(x + sx * 0.66, 1.0, z + 0.05), 0.016, HOLZ[1], 4); stab(B, V(x + sx * 0.6, 0.85, z), V(x + sx * 0.54, 1.0, z - 0.05), 0.016, HOLZ[1], 4); }
    stab(B, V(x - 0.75, 0.9, z), V(x + 0.8, 0.9, z), 0.014, 0x3a3a3e, 4);
    B.add(verbeulen(new THREE.IcosahedronGeometry(0.17, 1), 0.05, 5).scale(1.6, 0.8, 0.9), [0x6a2c18, 0x7a3a1e, 0x52200f], M(x + 0.05, 0.9, z), { vari: 0.1, paar: 1 });
    knochen(B, x + 0.32, 0.92, z, 0.1, 0.22);
    // Sitzstämme
    for (const [dx, dz, a] of [[-0.95, 0.5, 0.6], [0.2, 1.05, -0.2], [-0.4, -0.95, 0.3]]) {
      B.add(new THREE.CylinderGeometry(0.13, 0.14, 0.95, 7).rotateZ(PI / 2), HOLZ, M(x + dx, 0.12, z + dz, 0, a, 0), { vari: 0.05 });
      for (const e of [-1, 1]) B.add(new THREE.CircleGeometry(0.12, 7).rotateY(e * PI / 2), 0xa98a5a, M(x + dx + Math.cos(-a) * 0.48 * e, 0.12, z + dz + Math.sin(-a) * 0.48 * e, 0, a, 0));
    }
  }
  // --- Kessel auf Dreibein ---
  {
    const x = ex + 2.1, z = ez + 3.6;
    for (let i = 0; i < 3; i++) { const a = i / 3 * TAU + 0.4; stab(B, V(x + Math.cos(a) * 0.5, 0, z + Math.sin(a) * 0.5), V(x, 1.15, z), 0.025, HOLZ[i], 4); }
    stab(B, V(x, 1.15, z), V(x, 0.62, z), 0.006, EISEN, 3);
    const prof = []; for (let i = 0; i <= 7; i++) { const v = i / 7; prof.push(new THREE.Vector2(0.05 + Math.sin(v * PI * 0.92) * 0.23, v * 0.34)); }
    B.add(new THREE.LatheGeometry(prof, 11), 0x1c1c1f, M(x, 0.26, z), { vari: 0.04 });
    B.add(new THREE.CircleGeometry(0.175, 10).rotateX(-PI / 2), 0x4c5a20, M(x, 0.57, z), { vari: 0.05 });
    B.add(new THREE.TorusGeometry(0.2, 0.012, 3, 10, PI), EISEN, M(x, 0.6, z));
    for (let i = 0; i < 4; i++) { const a = i / 4 * TAU; fels(B, x + Math.cos(a) * 0.28, 0.08, z + Math.sin(a) * 0.28, 0.12, 0.1, 0.12, a, 970 + i, [0x4a4440]); }
    for (let i = 0; i < 6; i++) G.add(new THREE.OctahedronGeometry(0.04, 0), 0xff5a14, M(x + Math.cos(i) * 0.08, 0.05, z + Math.sin(i) * 0.08, i, i, 0, 1, 0.6, 1));
    FE.add(x, 0.06, z, { outer: [5, 0.25, 0.06], inner: [3, 0.14, 0.04], spread: 0.07, sparks: [4, 0.6], seed: 33 });
    R.add(x, 0.75, z, { n: 5, hoehe: 1.4, groesse: 0.09, farbe: 0x9aa38a, tempo: 0.25 });
  }
  // --- Waffenständer ---
  {
    const x = ex + 3.9, z = ez + 1.4;
    B.push(M(x, 0, z, 0, -1.2, 0));
    for (const e of [-0.55, 0.55]) { stab(B, V(e, 0, -0.22), V(e, 0.95, 0), 0.03, HOLZ[1], 4); stab(B, V(e, 0, 0.22), V(e, 0.95, 0), 0.03, HOLZ[2], 4); }
    stab(B, V(-0.65, 0.92, 0), V(0.65, 0.92, 0), 0.03, HOLZ[0], 4);
    // Speere, Hackmesser, Axt, Schild
    for (let i = 0; i < 3; i++) { const px = -0.45 + i * 0.22; stab(B, V(px, 0, 0.3), V(px + 0.03, 1.55, -0.08), 0.016, HOLZ_DUNKEL[i % 3], 4); B.add(new THREE.ConeGeometry(0.035, 0.22, 3), 0x5c5e62, M(px + 0.035, 1.66, -0.11, -0.25, 0, 0)); }
    const klinge = new THREE.Shape(); klinge.moveTo(0, 0); klinge.lineTo(0.16, 0.04); klinge.lineTo(0.2, 0.42); klinge.lineTo(0.06, 0.52); klinge.lineTo(-0.02, 0.44); klinge.closePath();
    stab(B, V(0.25, 0, 0.25), V(0.28, 0.65, 0.02), 0.02, HOLZ_DUNKEL[0], 4);
    B.add(new THREE.ExtrudeGeometry(klinge, { depth: 0.02, bevelEnabled: false }), [0x4a4c50, 0x5d4a3a], M(0.27, 0.62, 0.02, -0.35, PI / 2, 0), { vari: 0.05 });
    stab(B, V(0.48, 0, 0.2), V(0.5, 0.8, 0.0), 0.02, HOLZ[3], 4);
    B.add(new THREE.BoxGeometry(0.03, 0.18, 0.2), 0x4a4c50, M(0.5, 0.78, 0.08, -0.25, 0, 0));
    B.add(new THREE.CylinderGeometry(0.3, 0.3, 0.04, 9).rotateX(PI / 2 - 0.25), HOLZ, M(-0.15, 0.36, 0.33), { vari: 0.12 });
    B.add(new THREE.TorusGeometry(0.3, 0.025, 3, 9).rotateX(-0.25), EISEN, M(-0.15, 0.36, 0.33));
    B.add(new THREE.SphereGeometry(0.07, 5, 3).rotateX(PI / 2 - 0.25), EISEN, M(-0.15, 0.36, 0.36));
    for (let i = 0; i < 4; i++) B.box(0.05, 0.05, 0.02, 0x9e1b14, M(-0.15 + Math.cos(i * 1.6) * 0.16, 0.36 + Math.sin(i * 1.6) * 0.16, 0.36, -0.25, 0, i), { vari: 0 });
    B.pop();
  }
  // --- Schädelpfähle am Weg und Kriegsbanner ---
  for (const [dx, dz, s] of [[-1.7, -0.7, 1], [1.6, -0.9, 1.1], [-1.5, 3.4, 0.9], [1.5, 2.2, 1]]) {
    pfahl(B, r, ex + dx, ez + dz, 1.6, 0.05, 0, (r() - 0.5) * 0.1, HOLZ_DUNKEL[1]);
    schaedel(B, ex + dx, 1.45, ez + dz, (r() - 0.5) + (dx < 0 ? 0.4 : -0.4), s, s !== 0.9);
  }
  for (const [dx, dz, ph] of [[-2.25, -2.3, 0.4], [2.15, -2.4, 2.2], [-6.1, 4.9, 3.1]]) {
    const x = ex + dx, z = ez + dz;
    pfahl(B, r, x, z, 3.1, 0.055, 0, 0, HOLZ_DUNKEL[0]);
    stab(B, V(x - 0.45, 2.62, z), V(x + 0.45, 2.62, z), 0.025, HOLZ_DUNKEL[2], 4);
    schaedel(B, x, 2.95, z + 0.03, 0, 0.9);
    for (const e of [-0.42, 0.42]) { stab(B, V(x + e, 2.62, z), V(x + e, 2.42, z + 0.02), 0.005, 0x2a1d14, 3); B.add(new THREE.ConeGeometry(0.02, 0.07, 4), KNOCHEN[0], M(x + e, 2.38, z + 0.02, PI, 0, 0)); }
    F.add(M(x, 2.6, z + 0.04), 0.78, 1.75, 'banner', 'ork', { ph, staerke: 1.1 });
  }
  // --- Knochen, Rippen, Krüge verstreut ---
  const kr = rng(88);
  for (let i = 0; i < 26; i++) {
    const x = ex + (kr() - 0.5) * 9, z = ez + (kr() - 0.4) * 7.5;
    if (Math.abs(x - (ex + (z - ez) * 0.05)) < 1.05) continue;
    knochen(B, x, 0.025, z, kr() * 6, 0.16 + kr() * 0.16);
  }
  for (const [dx, dz] of [[1.2, -1.8], [-3.3, 1.6]]) {
    const x = ex + dx, z = ez + dz;
    for (let i = 0; i < 5; i++) rohr(B, [V(x - 0.06, 0.02, z - 0.15 + i * 0.08), V(x + 0.05, 0.18, z - 0.15 + i * 0.08), V(x + 0.2, 0.04, z - 0.12 + i * 0.08)], 0.012, KNOCHEN[i % 3]);
    stab(B, V(x - 0.07, 0.03, z - 0.2), V(x - 0.05, 0.03, z + 0.25), 0.02, KNOCHEN[0], 4);
  }
  schaedel(B, ex - 1.3, 0.06, ez - 1.9, 2.5, 0.9, false);
  schaedel(B, ex + 3.1, 0.06, ez + 2.1, -0.6, 1.0, true);
  // Säcke/Kisten der Plünderer
  B.objekt(createBarrel(0x4f331e, 0.9), M(ex - 3.2, 0, ez + 4.4, 0.0, 1, 0));
  B.objekt(createBarrel(0x4f331e, 0.9), M(ex - 3.6, 0.12, ez + 4.8, PI / 2, 0.4, 0));
  B.objekt(createCrate(0.38, kr), M(ex + 4.1, 0, ez - 1.9, 0, 0.5, 0));
  B.objekt(createSack(kr), M(ex + 4.4, 0, ez - 1.5, 0, 1, 0));
}

/* ---------- Turmruine ---------- */

const RUINE = { x: 10.6, z: -16.2 };
function baueRuine(B, G, r) {
  const { x: cx, z: cz } = RUINE, rad = 1.3, dicke = 0.34;
  // Höhenprofil: eine hohe zackige Seite (hinten links), vorn rechts fast abgetragen
  const oben = a => {
    const t = Math.cos(a - 4.4);
    let h = 1.2 + t * 1.6 + Math.sin(a * 5) * 0.25 + Math.sin(a * 11 + 1) * 0.18;
    if (t > 0.75) h += 0.7 + Math.sin(a * 17) * 0.3;
    return Math.max(0.3, h);
  };
  const tuer = (a, y) => Math.abs(Math.atan2(Math.sin(a - 5.5), Math.cos(a - 5.5))) < 0.32 && y < 1.15;
  const fenster = (a, y) => Math.abs(Math.atan2(Math.sin(a - 4.0), Math.cos(a - 4.0))) < 0.12 && y > 1.6 && y < 2.3;
  B.add(new THREE.CylinderGeometry(rad + 0.25, rad + 0.35, 0.9, 14, 1, true), MOERTEL, M(cx, -0.3, cz));
  B.add(new THREE.CircleGeometry(rad - dicke + 0.02, 12).rotateX(-PI / 2), [0x5a4e3c, 0x4f4535, 0x635843], M(cx, 0.03, cz), { r, vari: 0.08, paar: 1 });
  rundMauer(B, r, cx, cz, rad + 0.22, -0.6, 0.18, { h: 0.3, w: 0.5, farben: RUIN, tiefe: 0.24, moos: 0.12 });
  rundMauer(B, r, cx, cz, rad - dicke / 2 + 0.02, 0.18, 3.8, { h: 0.27, w: 0.46, tiefe: dicke, mittig: true, farben: RUIN, oben, skip: (a, y) => tuer(a, y) || fenster(a, y), moos: 0.16 });
  // Mauerreste: eingestürzte Wand nach außen
  B.push(M(cx, 0, cz, 0, -2.3, 0));
  for (let i = 0; i < 6; i++) {
    const x = rad + 0.2 + i * 0.38, hmax = 1.25 - i * 0.2 + Math.sin(i * 2.7) * 0.15;
    for (let y = 0; y < hmax; y += 0.27) {
      if (y > 0.2 && r() < 0.18) continue;
      stein(B, 0.34 + r() * 0.06, 0.25, 0.32, r() < 0.15 ? MOOS[0] : RUIN[Math.floor(r() * 6)], M(x + (r() - 0.5) * 0.06, y + 0.12, (r() - 0.5) * 0.05, 0, (r() - 0.5) * 0.25, (r() - 0.5) * 0.08 * (y + 0.3)), r);
    }
  }
  B.pop();
  // Türsturz und Fensterlaibung
  { const a = 5.5, R = rad + 0.0; B.push(M(cx + Math.cos(a) * R, 0, cz + Math.sin(a) * R, 0, PI / 2 - a, 0)); B.box(0.95, 0.2, dicke + 0.06, STEIN_HELL[0], M(0, 1.24, -dicke / 2 + 0.02)); B.pop(); }
  // Morsche Balken (ehemaliger Boden) und Efeu
  stab(B, V(cx - 0.8, 1.85, cz - 0.9), V(cx + 0.9, 1.25, cz + 0.4), 0.05, 0x4a3a2a, 4);
  stab(B, V(cx - 1.0, 1.7, cz + 0.1), V(cx + 0.2, 0.15, cz + 0.6), 0.05, 0x3e3022, 4);
  const er = rng(404);
  // Efeu: Ranken mit Blattbüscheln, innen und außen an der hohen Seite
  for (let k = 0; k < 11; k++) {
    const a0 = 4.4 + (k - 5) * 0.27 + (er() - 0.5) * 0.1, innen = k % 3 === 1, R = innen ? rad - dicke - 0.03 : rad + 0.05;
    const top = oben(a0) * (0.55 + er() * 0.4), pts = [];
    for (let i = 0; i <= 6; i++) { const y = 0.05 + i / 6 * top, a = a0 + Math.sin(i * 1.4 + k) * 0.06; pts.push(V(cx + Math.cos(a) * R, y, cz + Math.sin(a) * R)); }
    rohr(B, pts, 0.011, 0x3a2e1e);
    const n = Math.round(top * 34);
    for (let i = 0; i < n; i++) {
      const t = er(), y = 0.05 + t * top, breit = 0.05 + (1 - t) * 0.18, a = a0 + Math.sin(t * 8.4 + k) * 0.06 + (er() - 0.5) * breit / R * 2;
      const s = 0.04 + er() * 0.04;
      B.add(new THREE.OctahedronGeometry(s, 0).scale(1.2, 0.8, 0.35), EFEU, M(cx + Math.cos(a) * (R + (innen ? -1 : 1) * er() * 0.03), y + (er() - 0.5) * 0.08, cz + Math.sin(a) * (R + (innen ? -1 : 1) * er() * 0.03), er(), PI / 2 - a, er()), { r: er, vari: 0.1, paar: 1 });
    }
  }
  // Moospolster auf den Mauerkronen (vereinzelt)
  for (let i = 0; i < 40; i++) {
    if (er() > 0.4) continue;
    const a = i / 40 * TAU, h = oben(a), y = 0.18 + Math.floor((h - 0.18) / 0.27) * 0.27;
    if (h > 3.6 || y < 0.3) continue;
    B.add(verbeulen(new THREE.BoxGeometry(0.2 + er() * 0.1, 0.05, dicke * 0.8, 2, 1, 2), 0.04, i), MOOS, M(cx + Math.cos(a) * (rad - dicke / 2), y + 0.02, cz + Math.sin(a) * (rad - dicke / 2), 0, PI / 2 - a, 0), { r: er, vari: 0.1 });
  }
  // Herumliegende Steine, Schutthaufen innen und außen
  for (let i = 0; i < 46; i++) {
    const a = er() * TAU, d = i < 14 ? er() * rad * 0.7 : rad + 0.4 + er() * 2.4;
    const w = 0.16 + er() * 0.18;
    if (er() < 0.7) stein(B, w, 0.2 + er() * 0.06, 0.24 + er() * 0.1, er() < 0.25 ? MOOS[1] : RUIN[Math.floor(er() * 6)], M(cx + Math.cos(a) * d, 0.08, cz + Math.sin(a) * d, (er() - 0.5) * 0.6, er() * 3, (er() - 0.5) * 0.5), er);
    else fels(B, cx + Math.cos(a) * d, 0.05, cz + Math.sin(a) * d, w * 0.7, w * 0.4, w * 0.6, er() * 6, 1100 + i, [0x8a847a, 0x7a746a]);
  }
  for (let i = 0; i < 12; i++) { const a = -0.6 + (er() - 0.5) * 0.9, d = rad + 1.2 + er() * 1.1; stein(B, 0.34, 0.24, 0.3, RUIN[i % 6], M(cx + Math.cos(a) * d, 0.1 + (i % 3) * 0.12, cz + Math.sin(a) * d, er(), er() * 3, er()), er); }
}

/* ---------- Hauptfunktion ---------- */

export function erzeugeBauten() {
  const gruppe = new THREE.Group(); gruppe.name = 'Bauten';
  const B = new Bau(), G = new Bau(), A = new Bau();
  const FE = new Feuer(), R = new Rauch(), F = new Fahnen();
  const r = rng(1234);

  baueBurg(B, G, FE, R, F, r);
  baueLager(B, G, FE, R, F, A, rng(5678));
  baueRuine(B, G, rng(91011));

  const statisch = B.mesh(new THREE.MeshStandardMaterial({ vertexColors: true, flatShading: true, roughness: 0.9, metalness: 0 }));
  statisch.name = 'Bauten (statisch)';
  gruppe.add(statisch);
  const glutMat = new THREE.MeshStandardMaterial({ vertexColors: true, color: 0x3a1a0c, emissive: 0xff5a14, emissiveIntensity: 1.8, flatShading: true, roughness: 1 });
  const glut = G.mesh(glutMat); glut.castShadow = false; gruppe.add(glut);
  const augenMat = new THREE.MeshBasicMaterial({ color: 0xff3a14, toneMapped: false });
  const augen = A.mesh(augenMat); augen.castShadow = augen.receiveShadow = false; gruppe.add(augen);
  FE.bauen(gruppe); R.bauen(gruppe); F.bauen(gruppe);

  // Zwei Lichter: Burgtor und Lagerfeuer
  const torLicht = new THREE.PointLight(0xff9a40, 4.5, 8, 1.6); torLicht.position.set(TOR.x, 2.0, TOR.z - 1.3);
  const feuerLicht = new THREE.PointLight(0xff8a30, 10, 10, 1.6); feuerLicht.position.set(EINGANG.x - 2.2, 0.9, EINGANG.z + 1.3);
  gruppe.add(torLicht, feuerLicht);

  let t = 0, blinzeln = 3;
  function update(dt) {
    dt = Math.min(dt || 0, 0.1); t += dt;
    FE.update(t); R.update(t); F.update(t);
    const fl = Math.sin(t * 9.1) * 0.12 + Math.sin(t * 23.7) * 0.07 + Math.sin(t * 4.3) * 0.08;
    glutMat.emissiveIntensity = 1.7 + fl * 2.5;
    torLicht.intensity = 4.5 * (1 + fl);
    feuerLicht.intensity = 10 * (1 + fl * 1.3 + Math.sin(t * 15.3) * 0.06);
    blinzeln -= dt;
    if (blinzeln < 0) { augen.visible = !augen.visible; blinzeln = augen.visible ? 2.5 + Math.random() * 4 : 0.12; }
  }
  update(0);
  return { gruppe, update };
}
