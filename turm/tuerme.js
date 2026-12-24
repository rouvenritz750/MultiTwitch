// Grenzwacht – Verteidigungstürme für Menschen, Zwerge und Elben (je drei Ausbaustufen).
// erzeugeTurm(volk, stufe) → THREE.Group mit Unterkante y = 0, Grundfläche ≤ 1,8 × 1,8,
// userData.hoehe = Oberkante der Standfläche (dort steht der Schütze), userData.update(dt) für Fahnen, Feuer, Lichter.
// Statische Teile werden je Material zu einem Mesh zusammengeführt (Vertex-Farben), Materialien sind geteilt.
import * as THREE from 'three';
import { mergeGeometries } from '../vendor/three/addons/utils/BufferGeometryUtils.js';
import { rng, wavingFlag } from '../shared/kit.js';

const PI = Math.PI, TAU = PI * 2;
const V = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z);

/* ---------- Materialien (geteilt) ---------- */

const MAT = {};
function grundMaterial(art) {
  if (MAT[art]) return MAT[art];
  const basis = { vertexColors: true, flatShading: true };
  let m;
  if (art === 'metall') m = new THREE.MeshStandardMaterial({ ...basis, roughness: 0.42, metalness: 0.28 });
  else if (art === 'laub') m = new THREE.MeshStandardMaterial({ ...basis, roughness: 0.78, side: THREE.DoubleSide });
  else if (art === 'stoff') m = new THREE.MeshStandardMaterial({ ...basis, roughness: 0.95, side: THREE.DoubleSide });
  else if (art === 'glanz') m = new THREE.MeshStandardMaterial({ ...basis, roughness: 0.5, metalness: 0.05 });
  else m = new THREE.MeshStandardMaterial({ ...basis, roughness: 0.9 });
  return (MAT[art] = m);
}
// Leuchtende Teile: je Turm ein eigenes Material, damit es flackern/pulsieren kann.
const leuchtMaterial = () => new THREE.MeshBasicMaterial({ vertexColors: true, toneMapped: false });

/* ---------- Baukasten: sammelt Geometrie nach Material ---------- */

function matrix(p = [0, 0, 0], r = [0, 0, 0], s = 1) {
  const sv = typeof s === 'number' ? V(s, s, s) : V(...s);
  return new THREE.Matrix4().compose(V(...p), new THREE.Quaternion().setFromEuler(new THREE.Euler(r[0], r[1], r[2], r[3] || 'XYZ')), sv);
}
// deterministisches Verbeulen (gleiche Position → gleicher Versatz, Flächen bleiben geschlossen)
function verbeule(geo, amt, seed) {
  const p = geo.attributes.position;
  for (let i = 0; i < p.count; i++) {
    const x = p.getX(i), y = p.getY(i), z = p.getZ(i);
    const h = (k) => { let v = Math.sin(x * 127.1 + y * 311.7 + z * 74.7 + seed * 13.3 + k * 57.3) * 43758.5453; return (v - Math.floor(v)) - 0.5; };
    p.setXYZ(i, x + h(1) * amt, y + h(2) * amt, z + h(3) * amt);
  }
  return geo;
}

class Bau {
  constructor(seed) {
    this.r = rng(seed); this.teile = {}; this.stapel = [new THREE.Matrix4()]; this.n = 0;
  }
  get M() { return this.stapel[this.stapel.length - 1]; }
  mit(p, r, s, fn) { this.stapel.push(this.M.clone().multiply(matrix(p, r, s))); fn(); this.stapel.pop(); }
  t(hex, amt = 0.12) { return new THREE.Color(hex).offsetHSL((this.r() - 0.5) * amt * 0.15, 0, (this.r() - 0.5) * amt).getHex(); }
  add(geo, farbe, o = {}) {
    let g = geo.index ? geo.toNonIndexed() : geo;
    for (const k of Object.keys(g.attributes)) if (k !== 'position') g.deleteAttribute(k);
    if (o.rauh) verbeule(g, o.rauh, ++this.n);
    const m = this.M.clone().multiply(o.matrix || matrix(o.p, o.r, o.s));
    g.applyMatrix4(m);
    g.computeVertexNormals();
    const c = new THREE.Color(farbe), n = g.attributes.position.count, a = new Float32Array(n * 3);
    for (let i = 0; i < n; i++) { a[i * 3] = c.r; a[i * 3 + 1] = c.g; a[i * 3 + 2] = c.b; }
    g.setAttribute('color', new THREE.BufferAttribute(a, 3));
    (this.teile[o.art || 'grund'] ||= []).push(g);
    return g;
  }
  box(w, h, d, f, o) { return this.add(new THREE.BoxGeometry(w, h, d), f, o); }
  cyl(rt, rb, h, f, seg = 8, o) { return this.add(new THREE.CylinderGeometry(rt, rb, h, seg), f, o); }
  kegel(r, h, f, seg = 6, o) { return this.add(new THREE.ConeGeometry(r, h, seg), f, o); }
  kugel(r, f, detail = 0, o) { return this.add(new THREE.IcosahedronGeometry(r, detail), f, o); }
  lathe(punkte, seg, f, o) { return this.add(new THREE.LatheGeometry(punkte.map(([x, y]) => new THREE.Vector2(x, y)), seg), f, o); }
  ring(r, rohr, f, seg = 8, rseg = 4, bogen = TAU, o) { return this.add(new THREE.TorusGeometry(r, rohr, rseg, seg, bogen), f, o); }
  rohr(punkte, r, f, o = {}) {
    const kurve = new THREE.CatmullRomCurve3(punkte.map(p => V(...p)));
    return this.add(new THREE.TubeGeometry(kurve, o.teile || 12, r, o.rseg || 5, false), f, o);
  }
  // Rundholz/Stab zwischen zwei Punkten
  balken(a, b, r, f, o = {}) {
    const A = V(...a), B = V(...b), d = B.clone().sub(A), len = d.length();
    const q = new THREE.Quaternion().setFromUnitVectors(V(0, 1, 0), d.clone().normalize());
    const geo = o.eckig ? new THREE.BoxGeometry(r * 2, len, r * 2) : new THREE.CylinderGeometry(r * (o.oben ?? 1), r, len, o.seg || 6);
    if (o.dreh) geo.rotateY(o.dreh);
    return this.add(geo, f, { ...o, matrix: new THREE.Matrix4().compose(A.clone().addScaledVector(d, 0.5), q, V(1, 1, 1)) });
  }
  fertig(gruppe, leucht) {
    for (const [art, liste] of Object.entries(this.teile)) {
      const geo = mergeGeometries(liste, false);
      const istLeucht = art === 'leucht';
      const m = new THREE.Mesh(geo, istLeucht ? leucht : grundMaterial(art));
      m.castShadow = !istLeucht; m.receiveShadow = !istLeucht;
      m.name = 'turm_' + art;
      gruppe.add(m);
      liste.forEach(g => g !== geo && g.dispose());
    }
    this.teile = {};
    return gruppe;
  }
}

/* ---------- Farben ---------- */

const F = {
  rinde: 0x5e4129, rinde2: 0x6f4e31, holz: 0x7c5a37, brett: 0x94704a, brettHell: 0xa98457, stirn: 0xc49a66,
  seil: 0xc4ab7c, stroh: 0xcfa857, sack: 0xb59a6a, eisen: 0x3b3b40, eisenHell: 0x5b5d63,
  stein: 0x8b867c, steinDunkel: 0x615d57, steinHell: 0xaaa499, moertel: 0x4d4a45,
  putz: 0xd9cdb0, fachwerk: 0x4a3221,
  granit: 0x86827c, granit2: 0x6e6a66, granitHell: 0xa09a92, basalt: 0x3e3b3b, messing: 0xc9a050, gold: 0xf2c95e,
  elbStein: 0xe4dfd2, elbStein2: 0xcfd3c9, elbWeiss: 0xf4f2ec, elbGold: 0xeac66c, elbHolz: 0x9a8970, elbHolzHell: 0xbcaa8a,
  blatt: 0x5f8f43, blatt2: 0x7ea54c, blatt3: 0xb3b85a, blattGold: 0xd9c46a, ranke: 0x4f6e38,
};
const ECKEN = [[-1, -1], [1, -1], [1, 1], [-1, 1]];

/* ---------- gemeinsame Bauteile ---------- */

// Mauerwerk eines n-eckigen (oder quadratischen) Baukörpers aus einzelnen Steinen.
// a0/a1 = Abstand Mitte→Fläche unten/oben (Böschung), y0..y0+h, reihe = Steinhöhe.
function mauerwerk(B, o) {
  const { n = 4, a0, a1 = a0, h, y0 = 0, reihe = 0.2, laenge = [0.25, 0.45], farben, tiefe = 0.12, fuge = 0.025, rauh = 0, kern = F.moertel, aus = null, verzahnt = n === 4 } = o;
  const tan = Math.tan(PI / n), neig = Math.atan2(a0 - a1, h);
  // Kern
  B.cyl((a1 - tiefe * 0.6) / Math.cos(PI / n), (a0 - tiefe * 0.6) / Math.cos(PI / n), h, kern, n, { p: [0, y0 + h / 2, 0], r: [0, PI / n, 0] });
  const reihen = Math.max(1, Math.round(h / reihe)), rh = h / reihen;
  for (let k = 0; k < n; k++) {
    B.mit([0, 0, 0], [0, k * TAU / n, 0], 1, () => {
      for (let j = 0; j < reihen; j++) {
        const yc = y0 + (j + 0.5) * rh, f = (yc - y0) / h, a = a0 + (a1 - a0) * f;
        let w = 2 * a * tan;
        if (verzahnt) w += ((j + k) % 2 ? 1 : -1) * tiefe;
        else w -= tiefe * tan * 2;
        let x = -w / 2 - (j % 2 ? B.r() * 0.12 : 0);
        while (x < w / 2 - 0.02) {
          const l = laenge[0] + B.r() * (laenge[1] - laenge[0]);
          const x0 = Math.max(x, -w / 2), x1 = Math.min(x + l, w / 2);
          if (x1 - w / 2 > -laenge[0] * 0.5 && x1 < w / 2) { /* Rest füllen */ }
          const xe = (w / 2 - x1 < laenge[0] * 0.45) ? w / 2 : x1;
          const xm = (x0 + xe) / 2;
          if (!(aus && aus(k, xm, yc))) {
            const farbe = Array.isArray(farben) ? farben[Math.floor(B.r() * farben.length)] : farben;
            B.box(xe - x0 - fuge, rh - fuge, tiefe, B.t(farbe, 0.16), { p: [xm, yc, a - tiefe / 2 + B.r() * 0.012], r: [neig, 0, 0], rauh });
          }
          x = xe;
        }
      }
    });
  }
}

// Holzleiter (lokal: steht an der Fläche, oben bei (0, oben, 0), unten nach +Z versetzt)
function leiter(B, unten, oben, breite = 0.28, f = F.holz) {
  const [ux, uy, uz] = unten, [ox, oy, oz] = oben;
  const sx = V(ox - ux, oy - uy, oz - uz);
  const quer = V(0, 1, 0).cross(sx).normalize().multiplyScalar(breite / 2);
  if (quer.length() < 1e-4) quer.set(breite / 2, 0, 0);
  for (const s of [-1, 1]) B.balken([ux + quer.x * s, uy, uz + quer.z * s], [ox + quer.x * s, oy, oz + quer.z * s], 0.022, B.t(f), { seg: 5 });
  const len = sx.length(), n = Math.floor(len / 0.18);
  for (let i = 1; i <= n; i++) {
    const t = i / (n + 0.6), p = V(ux, uy, uz).addScaledVector(sx, t);
    B.balken([p.x - quer.x, p.y, p.z - quer.z], [p.x + quer.x, p.y, p.z + quer.z], 0.014, B.t(F.brettHell), { seg: 5 });
  }
}

// Hängelaterne mit Leuchtkern (p = Aufhängepunkt)
function laterne(B, [x, y, z], s = 1, licht = 0xffb350) {
  B.mit([x, y, z], [0, 0, 0], s, () => {
    B.ring(0.022, 0.006, F.eisen, 6, 3, TAU, { p: [0, -0.01, 0], r: [0, 0, 0] });
    B.kegel(0.07, 0.06, F.eisen, 4, { p: [0, -0.06, 0], r: [0, PI / 4, 0] });
    B.box(0.11, 0.015, 0.11, F.eisen, { p: [0, -0.09, 0] });
    for (const [sx, sz] of ECKEN) B.box(0.012, 0.12, 0.012, F.eisen, { p: [sx * 0.048, -0.15, sz * 0.048] });
    B.box(0.11, 0.02, 0.11, F.eisen, { p: [0, -0.215, 0] });
    B.box(0.075, 0.1, 0.075, licht, { p: [0, -0.155, 0], art: 'leucht' });
  });
}

// Fackel in Wandhalterung; Rückgabe: Position der Flamme (für Instanz-Flammen)
function wandfackel(B, [x, y, z], ry) {
  let flamme;
  B.mit([x, y, z], [0, ry, 0], 1, () => {
    B.box(0.06, 0.12, 0.03, F.eisen, { p: [0, 0, 0] });
    B.balken([0, -0.02, 0.01], [0, 0.02, 0.1], 0.012, F.eisen, { seg: 4 });
    B.ring(0.03, 0.008, F.eisen, 6, 3, TAU, { p: [0, 0.03, 0.1], r: [PI / 2, 0, 0] });
    B.balken([0, -0.06, 0.07], [0, 0.2, 0.14], 0.02, F.rinde, { oben: 1.2, seg: 5 });
    B.cyl(0.032, 0.026, 0.06, 0x3a2e24, 6, { p: [0, 0.2, 0.14], r: [-0.26, 0, 0] });
    flamme = V(0, 0.235, 0.15).applyMatrix4(B.M);
  });
  return flamme;
}

// Instanzierte Flammen (ein Draw-Call für alle Flammen eines Turms)
function flammen(gruppe, punkte, gross = 1) {
  const geo = new THREE.ConeGeometry(0.045, 0.16, 5); geo.translate(0, 0.07, 0);
  const m = new THREE.MeshBasicMaterial({ color: 0xffffff, toneMapped: false, transparent: true, opacity: 0.92, depthWrite: false });
  const n = punkte.length * 2, im = new THREE.InstancedMesh(geo, m, n);
  const farbeA = new THREE.Color(1.0, 0.42, 0.08), farbeI = new THREE.Color(1.0, 0.86, 0.42);
  for (let i = 0; i < n; i++) im.setColorAt(i, i % 2 ? farbeI : farbeA);
  im.castShadow = false; im.receiveShadow = false; im.frustumCulled = false; im.name = 'turm_flammen';
  gruppe.add(im);
  const mx = new THREE.Matrix4(), q = new THREE.Quaternion(), s = V(), e = new THREE.Euler();
  const update = t => {
    for (let i = 0; i < n; i++) {
      const p = punkte[i >> 1], k = i >> 1, innen = i % 2;
      const g = (p.g || gross) * 1.25 * (innen ? 0.55 : 1);
      const fl = 1 + Math.sin(t * 13 + k * 1.9) * 0.18 + Math.sin(t * 27 + k * 3.1) * 0.1;
      s.set(g * (1 - (fl - 1) * 0.5), g * fl, g * (1 - (fl - 1) * 0.5));
      e.set(Math.sin(t * 9 + k) * 0.12, t * 2 + k, Math.cos(t * 7 + k) * 0.12);
      mx.compose(p, q.setFromEuler(e), s);
      im.setMatrixAt(i, mx);
    }
    im.instanceMatrix.needsUpdate = true;
  };
  update(0);
  return update;
}

// Weicher Lichtschein (additiver Sprite) – für Laternen, Kohlebecken, Kristalle
let scheinTex = null;
function scheinTextur() {
  if (scheinTex) return scheinTex;
  const c = document.createElement('canvas'); c.width = c.height = 64;
  const x = c.getContext('2d'), g = x.createRadialGradient(32, 32, 0, 32, 32, 32);
  g.addColorStop(0, 'rgba(255,255,255,1)'); g.addColorStop(0.25, 'rgba(255,255,255,0.55)'); g.addColorStop(1, 'rgba(255,255,255,0)');
  x.fillStyle = g; x.fillRect(0, 0, 64, 64);
  scheinTex = new THREE.CanvasTexture(c); scheinTex.colorSpace = THREE.SRGBColorSpace;
  return scheinTex;
}
function schein(gruppe, punkte, farbe, groesse, staerke = 0.7) {
  const pos = new Float32Array(punkte.length * 3);
  punkte.forEach((p, i) => pos.set([p.x, p.y, p.z], i * 3));
  const geo = new THREE.BufferGeometry(); geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  const m = new THREE.PointsMaterial({ color: farbe, size: groesse, map: scheinTextur(), transparent: true, opacity: staerke, depthWrite: false, blending: THREE.AdditiveBlending, toneMapped: false });
  const pts = new THREE.Points(geo, m); pts.name = 'turm_schein'; pts.frustumCulled = false;
  gruppe.add(pts);
  return m;
}

/* ---------- Texturen (eigene Wappen) ---------- */

const TEX = {};
function leinwand(w, h, malen) {
  const c = document.createElement('canvas'); c.width = w; c.height = h;
  malen(c.getContext('2d'), w, h);
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4;
  return t;
}
// Grenzmark-Wappen: geteiltes Feld Nachtblau/Weinrot, silberner Torturm, goldener Stern, Schwalbenschwanz
function wappenBanner() {
  return TEX.banner ||= leinwand(128, 224, (x, w, h) => {
    x.clearRect(0, 0, w, h);
    x.beginPath(); x.moveTo(0, 0); x.lineTo(w, 0); x.lineTo(w, h); x.lineTo(w / 2, h - 40); x.lineTo(0, h); x.closePath(); x.clip();
    x.fillStyle = '#1d2f5c'; x.fillRect(0, 0, w / 2, h); x.fillStyle = '#6e1f24'; x.fillRect(w / 2, 0, w / 2, h);
    x.strokeStyle = '#d9a93e'; x.lineWidth = 10;
    x.beginPath(); x.moveTo(5, 0); x.lineTo(5, h - 3); x.lineTo(w / 2, h - 40 - 5); x.lineTo(w - 5, h - 3); x.lineTo(w - 5, 0); x.stroke();
    x.fillStyle = '#d9a93e'; x.fillRect(0, 0, w, 14);
    // Torturm
    x.fillStyle = '#e8e4da';
    x.fillRect(38, 92, 52, 70);
    for (let i = 0; i < 3; i++) x.fillRect(38 + i * 20, 80, 12, 14);
    x.fillStyle = '#20202a'; x.beginPath(); x.moveTo(54, 162); x.lineTo(54, 136); x.arc(64, 136, 10, PI, 0); x.lineTo(74, 162); x.fill();
    x.fillRect(60, 104, 8, 14);
    // Stern
    x.fillStyle = '#f0c24c'; x.beginPath();
    for (let i = 0; i < 16; i++) { const a = i / 16 * TAU - PI / 2, r = i % 2 ? 9 : 22; x.lineTo(64 + Math.cos(a) * r, 50 + Math.sin(a) * r); }
    x.fill();
  });
}
function fahneMensch() {
  return TEX.fahne ||= leinwand(128, 80, (x, w, h) => {
    x.fillStyle = '#7a2421'; x.fillRect(0, 0, w, h);
    x.fillStyle = '#e6d6b0'; x.beginPath(); x.moveTo(0, h * 0.38); x.lineTo(w, h * 0.12); x.lineTo(w, h * 0.3); x.lineTo(0, h * 0.56); x.fill();
    x.strokeStyle = '#d9a93e'; x.lineWidth = 6; x.beginPath(); x.arc(w * 0.32, h * 0.7, 10, 0, TAU); x.stroke();
    x.fillStyle = '#d9a93e'; x.fillRect(0, 0, 6, h);
  });
}

/* ============================================================
   MENSCHEN – Holz
   ============================================================ */

function menschStufe1(B, g, ani) {
  const H = 1.5, r = B.r;
  const k = y => 0.64 - 0.08 * y / (H + 0.3);
  const bein = (sx, sz, y) => [sx * k(y), y, sz * k(y)];
  // Fundamentsteine
  for (const [sx, sz] of ECKEN) B.box(0.26, 0.12, 0.26, B.t(0x7d786e, 0.2), { p: [sx * 0.64, 0.04, sz * 0.64], r: [0, r(), 0], rauh: 0.04 });
  // Pfosten (Rundhölzer) mit hellem Hirnholz oben
  for (const [sx, sz] of ECKEN) {
    B.balken(bein(sx, sz, 0.08), bein(sx, sz, H + 0.3), 0.065, B.t(F.rinde, 0.15), { oben: 0.85, seg: 7 });
    B.cyl(0.054, 0.054, 0.02, F.stirn, 7, { p: bein(sx, sz, H + 0.31) });
  }
  // Riegel und Kreuzstreben je Seite
  for (let i = 0; i < 4; i++) {
    const [ax, az] = ECKEN[i], [bx, bz] = ECKEN[(i + 1) % 4];
    const nx = (ax + bx) / 2, nz = (az + bz) / 2, off = (p, d) => [p[0] + nx * d, p[1], p[2] + nz * d];
    B.balken(off(bein(ax, az, 0.38), 0.05), off(bein(bx, bz, 0.38), 0.05), 0.038, B.t(F.rinde2), { seg: 6 });
    B.balken(off(bein(ax, az, 0.42), 0.075), off(bein(bx, bz, H - 0.16), 0.075), 0.03, B.t(F.rinde2), { seg: 5 });
    B.balken(off(bein(bx, bz, 0.42), 0.1), off(bein(ax, az, H - 0.16), 0.1), 0.03, B.t(F.rinde2), { seg: 5 });
    // Seilbund am Kreuzungspunkt
    const m = off(bein((ax + bx) / 2, (az + bz) / 2, (0.42 + H - 0.16) / 2), 0.085);
    B.kugel(0.04, F.seil, 0, { p: m, s: [1, 1.3, 1] });
  }
  // Tragbalken + Bohlen
  for (const z of [-0.45, 0.45]) B.box(1.38, 0.09, 0.1, B.t(F.holz), { p: [0, H - 0.1, z] });
  const nb = 8;
  for (let i = 0; i < nb; i++) {
    const x = -0.65 + (i + 0.5) * 1.3 / nb;
    B.box(1.3 / nb - 0.012, 0.045, 1.32 + (r() - 0.5) * 0.08, B.t(F.brett, 0.2), { p: [x, H - 0.022, (r() - 0.5) * 0.03], r: [0, (r() - 0.5) * 0.03, 0] });
  }
  // Geländer
  for (let i = 0; i < 4; i++) {
    const [ax, az] = ECKEN[i], [bx, bz] = ECKEN[(i + 1) % 4];
    B.balken(bein(ax, az, H + 0.26), bein(bx, bz, H + 0.26), 0.034, B.t(F.rinde2), { seg: 6 });
    if (i !== 1) B.balken(bein(ax, az, H + 0.12), bein(bx, bz, H + 0.12), 0.022, B.t(F.rinde2), { seg: 5 });
  }
  for (const [sx, sz] of ECKEN) for (const y of [H + 0.26, H + 0.12, H - 0.1]) B.cyl(0.074, 0.074, 0.035, F.seil, 7, { p: bein(sx, sz, y) });
  // Leiter an +X
  leiter(B, [0.92, 0, 0.05], [0.66, H + 0.22, 0.05], 0.3);
  // Strohsack und Pfeilfass
  B.kugel(0.17, F.sack, 1, { p: [-0.32, H + 0.07, -0.34], s: [1.25, 0.5, 0.85], rauh: 0.025 });
  B.cyl(0.12, 0.12, 0.012, F.seil, 8, { p: [-0.32, H + 0.08, -0.34], s: [1.25, 1, 0.85] });
  for (let i = 0; i < 5; i++) B.box(0.18, 0.012, 0.012, F.stroh, { p: [-0.12 - r() * 0.06, H + 0.01, -0.2 - r() * 0.2], r: [0, r() * 3, 0] });
  pfeilfass(B, [0.32, H, -0.36], 6);
  // Laterne an Ausleger (vorn links)
  const p0 = bein(-1, 1, H + 0.24);
  B.balken(p0, [p0[0] - 0.2, p0[1] + 0.08, p0[2] + 0.2], 0.018, F.rinde2, { seg: 5 });
  laterne(B, [p0[0] - 0.19, p0[1] + 0.06, p0[2] + 0.19]);
  ani.schein.push(V(p0[0] - 0.19, p0[1] - 0.1, p0[2] + 0.19));
  return H;
}

function pfeilfass(B, [x, y, z], n = 6, h = 0.24) {
  B.cyl(0.1, 0.085, h, B.t(F.holz), 8, { p: [x, y + h / 2, z] });
  for (const yy of [0.04, h - 0.04]) B.cyl(0.103 - yy * 0.06, 0.103 - yy * 0.06, 0.02, F.eisen, 8, { p: [x, y + yy, z] });
  for (let i = 0; i < n; i++) {
    const a = i / n * TAU + B.r(), rr = 0.04 + B.r() * 0.03, ax = x + Math.cos(a) * rr, az = z + Math.sin(a) * rr;
    const top = [ax + Math.cos(a) * 0.05, y + h + 0.2, az + Math.sin(a) * 0.05];
    B.balken([ax, y + 0.05, az], top, 0.006, F.brettHell, { seg: 4 });
    B.box(0.004, 0.06, 0.03, 0xe8e0cc, { p: [top[0], top[1] - 0.03, top[2]], r: [0, -a, 0] });
  }
}

function menschStufe2(B, g, ani) {
  const H = 1.75, r = B.r;
  // Palisade rund um den Fuß (Lücke an +X für die Leiter)
  const R = 0.84, n = 34;
  for (let i = 0; i < n; i++) {
    const a = i / n * TAU, x = Math.cos(a) * R, z = Math.sin(a) * R;
    if (Math.abs(a) < 0.34 || Math.abs(a - TAU) < 0.34) continue;
    const h = 0.52 + r() * 0.16, d = 0.045 + r() * 0.01;
    B.cyl(d, d, h, B.t(F.rinde, 0.2), 6, { p: [x, h / 2, z], r: [(r() - 0.5) * 0.06, 0, (r() - 0.5) * 0.06] });
    B.kegel(d, 0.11, B.t(F.stirn, 0.15), 6, { p: [x, h + 0.055, z] });
  }
  B.ring(R - 0.06, 0.02, F.holz, 34, 4, TAU - 0.72, { p: [0, 0.3, 0], r: [PI / 2, 0, 0.36] });
  B.ring(R - 0.06, 0.016, F.seil, 34, 4, TAU - 0.72, { p: [0, 0.42, 0], r: [PI / 2, 0, 0.36] });
  // Kantholz-Pfosten mit Kopfbändern
  const k = 0.56;
  for (const [sx, sz] of ECKEN) {
    B.box(0.14, H + 0.62, 0.14, B.t(F.holz, 0.15), { p: [sx * k, (H + 0.62) / 2, sz * k] });
    B.kegel(0.11, 0.12, F.fachwerk, 4, { p: [sx * k, H + 0.68, sz * k], r: [0, PI / 4, 0] });
    B.box(0.18, 0.1, 0.18, B.t(0x7d786e, 0.2), { p: [sx * k, 0.04, sz * k], rauh: 0.03 });
    // Kopfbänder unter der überstehenden Plattform
    B.balken([sx * k, H - 0.45, sz * k], [sx * 0.74, H - 0.1, sz * k], 0.035, F.holz, { eckig: true });
    B.balken([sx * k, H - 0.45, sz * k], [sx * k, H - 0.1, sz * 0.74], 0.035, F.holz, { eckig: true });
  }
  for (let i = 0; i < 4; i++) {
    const [ax, az] = ECKEN[i], [bx, bz] = ECKEN[(i + 1) % 4];
    for (const y of [0.55, H * 0.55]) B.box(Math.abs(bx - ax) * k + 0.06 || 0.08, 0.09, Math.abs(bz - az) * k + 0.06 || 0.08, B.t(F.holz), { p: [(ax + bx) / 2 * (k + 0.03), y, (az + bz) / 2 * (k + 0.03)] });
    // Andreaskreuz
    const nx = (ax + bx) / 2, nz = (az + bz) / 2;
    B.balken([ax * k + nx * 0.07, 0.6, az * k + nz * 0.07], [bx * k + nx * 0.07, H * 0.55 - 0.05, bz * k + nz * 0.07], 0.03, B.t(F.holz), { eckig: true });
    B.balken([bx * k + nx * 0.09, 0.6, bz * k + nz * 0.09], [ax * k + nx * 0.09, H * 0.55 - 0.05, az * k + nz * 0.09], 0.03, B.t(F.holz), { eckig: true });
  }
  // Plattform: Rahmen + Bohlen, überstehend
  const P = 0.76;
  for (const s of [-1, 1]) { B.box(1.56, 0.1, 0.1, F.holz, { p: [0, H - 0.1, s * 0.7] }); B.box(0.1, 0.1, 1.56, F.holz, { p: [s * 0.7, H - 0.1, 0] }); }
  const nb = 10;
  for (let i = 0; i < nb; i++) B.box(2 * P / nb - 0.012, 0.05, 2 * P + (r() - 0.5) * 0.05, B.t(F.brett, 0.2), { p: [-P + (i + 0.5) * 2 * P / nb, H - 0.025, 0] });
  // Brüstung aus senkrechten Brettern mit Abdeckleiste
  for (let s = 0; s < 4; s++) B.mit([0, H, 0], [0, s * PI / 2, 0], 1, () => {
    const nB = 11;
    for (let i = 0; i < nB; i++) {
      const x = -P + (i + 0.5) * 2 * P / nB;
      if (s === 1 && Math.abs(x) < 0.17) continue;      // Durchstieg an +X
      const hh = 0.24 + (r() - 0.5) * 0.03;
      B.box(2 * P / nB - 0.01, hh, 0.035, B.t(F.brettHell, 0.2), { p: [x, hh / 2, P - 0.02] });
    }
    B.box(2 * P, 0.035, 0.07, F.holz, { p: [0, 0.265, P - 0.02] });
    B.box(2 * P, 0.05, 0.05, F.holz, { p: [0, 0.07, P + 0.01] });
  });
  // Rundschilde außen an der Brüstung
  for (const [x, z, ry] of [[-0.35, P + 0.03, 0], [0.35, P + 0.03, 0], [-P - 0.03, -0.3, -PI / 2], [0, -P - 0.03, PI]]) B.mit([x, H + 0.11, z], [0, ry, 0], 1, () => {
    B.cyl(0.13, 0.13, 0.025, 0x8a2a25, 10, { r: [PI / 2, 0, 0] });
    B.box(0.035, 0.24, 0.03, 0xe0d2ac, { p: [0, 0, 0.006] });
    B.ring(0.13, 0.012, F.eisen, 10, 3, TAU, {});
    B.kugel(0.035, F.eisenHell, 0, { p: [0, 0, 0.02] });
  });
  // Leiter
  leiter(B, [1.02, 0, 0], [P + 0.02, H + 0.2, 0], 0.3);
  // Ausstattung: Pfeilfass, Seilrolle, Fass unten
  pfeilfass(B, [-0.46, H, -0.46], 8, 0.26);
  B.ring(0.09, 0.03, F.seil, 10, 4, TAU, { p: [0.5, H + 0.03, -0.5], r: [PI / 2, 0, 0] });
  B.cyl(0.12, 0.12, 0.26, B.t(F.holz), 9, { p: [-0.25, 0.13, 0.3] });
  B.cyl(0.125, 0.125, 0.02, F.eisen, 9, { p: [-0.25, 0.22, 0.3] });
  // Laterne vorn rechts
  laterne(B, [0.56, H + 0.5, 0.67]);
  B.box(0.03, 0.03, 0.14, F.holz, { p: [0.56, H + 0.51, 0.62] });
  ani.schein.push(V(0.56, H + 0.34, 0.67));
  // Fahne an hinterem linken Pfosten
  const fahne = wavingFlag(0.62, 0.38, null, fahneMensch());
  B.cyl(0.02, 0.025, 0.8, F.fachwerk, 5, { p: [-k, H + 0.95, -k] });
  B.kugel(0.04, F.gold, 0, { p: [-k, H + 1.37, -k], art: 'metall' });
  fahne.position.set(-k, H + 1.15, -k); fahne.rotation.y = -0.4;
  g.add(fahne); ani.fahnen.push(fahne);
  return H;
}

function menschStufe3(B, g, ani) {
  const H = 2.0, r = B.r, S = 1.05;
  // Steinsockel (geböscht) mit Sockelzone, Eckquadern und Gurtgesims
  B.box(1.6, 0.14, 1.6, F.steinDunkel, { p: [0, 0.07, 0], rauh: 0.02 });
  mauerwerk(B, { n: 4, a0: 0.74, a1: 0.68, h: S - 0.14, y0: 0.14, reihe: 0.15, laenge: [0.18, 0.34], farben: [F.stein, F.steinHell, F.stein, 0x958c7c], tiefe: 0.1, rauh: 0.012,
    aus: (k, x, y) => k === 1 && Math.abs(x) < 0.2 && y < 0.72 });
  B.box(1.52, 0.07, 1.52, F.steinHell, { p: [0, S + 0.02, 0] });
  // Tür an +X mit Bogen
  B.mit([0.70, 0, 0], [0, PI / 2, 0], 1, () => {
    B.box(0.34, 0.58, 0.06, F.fachwerk, { p: [0, 0.43, 0] });
    for (let i = 0; i < 4; i++) B.box(0.078, 0.56, 0.02, B.t(F.holz, 0.2), { p: [-0.12 + i * 0.08, 0.43, 0.035] });
    for (const y of [0.24, 0.6]) B.box(0.34, 0.03, 0.02, F.eisen, { p: [0, y, 0.05], art: 'metall' });
    B.ring(0.2, 0.05, F.steinHell, 8, 4, PI, { p: [0, 0.72, 0.02] });
    B.box(0.1, 0.58, 0.12, F.steinHell, { p: [-0.21, 0.43, 0.01] }); B.box(0.1, 0.58, 0.12, F.steinHell, { p: [0.21, 0.43, 0.01] });
    B.ring(0.025, 0.007, F.eisen, 6, 3, TAU, { p: [0.08, 0.42, 0.06], art: 'metall' });
  });
  // Fachwerk-Aufbau
  const A = 0.62, y0 = S + 0.055, y1 = H - 0.1;
  B.box(2 * A - 0.04, y1 - y0, 2 * A - 0.04, F.putz, { p: [0, (y0 + y1) / 2, 0] });
  for (let s = 0; s < 4; s++) B.mit([0, 0, 0], [0, s * PI / 2, 0], 1, () => {
    const z = A - 0.02;
    B.box(2 * A, 0.07, 0.06, F.fachwerk, { p: [0, y0 + 0.035, z] });
    B.box(2 * A, 0.07, 0.06, F.fachwerk, { p: [0, y1 - 0.035, z] });
    for (const x of [-A + 0.04, 0, A - 0.04]) B.box(0.07, y1 - y0, 0.06, F.fachwerk, { p: [x, (y0 + y1) / 2, z] });
    B.balken([-A + 0.06, y0 + 0.06, z], [-0.04, y1 - 0.06, z], 0.03, F.fachwerk, { eckig: true });
    B.balken([A - 0.06, y0 + 0.06, z], [0.04, y1 - 0.06, z], 0.03, F.fachwerk, { eckig: true });
    // Schießscharte mit Laden
    B.box(0.08, 0.2, 0.02, 0x241a14, { p: [-A / 2 - 0.02, (y0 + y1) / 2 + 0.06, z + 0.02] });
  });
  // Kragbalken + Konsolen unter überstehender Plattform
  const P = 0.82;
  for (let s = 0; s < 4; s++) B.mit([0, 0, 0], [0, s * PI / 2, 0], 1, () => {
    for (const x of [-0.42, 0, 0.42]) {
      B.box(0.08, 0.08, 0.32, F.fachwerk, { p: [x, H - 0.12, A + 0.1] });
      B.balken([x, H - 0.5, A], [x, H - 0.15, A + 0.18], 0.03, F.fachwerk, { eckig: true });
    }
  });
  // Plattform
  B.box(2 * P, 0.08, 2 * P, F.holz, { p: [0, H - 0.06, 0] });
  const nb = 11;
  for (let i = 0; i < nb; i++) B.box(2 * P / nb - 0.012, 0.03, 2 * P - 0.02, B.t(F.brett, 0.2), { p: [-P + (i + 0.5) * 2 * P / nb, H - 0.012, 0] });
  // Zinnen-Brüstung aus Bohlen mit Eisenspitzen auf den Eckpfosten
  for (let s = 0; s < 4; s++) B.mit([0, H, 0], [0, s * PI / 2, 0], 1, () => {
    const nB = 7;
    for (let i = 0; i < nB; i++) {
      const x = -P + 0.08 + (i + 0.5) * (2 * P - 0.16) / nB, hoch = i % 2 === 0;
      B.box((2 * P - 0.16) / nB - 0.015, hoch ? 0.29 : 0.19, 0.05, B.t(F.brettHell, 0.18), { p: [x, (hoch ? 0.29 : 0.19) / 2, P - 0.03] });
    }
    B.box(2 * P - 0.1, 0.04, 0.07, F.fachwerk, { p: [0, 0.1, P] });
    B.box(0.1, 0.34, 0.1, F.fachwerk, { p: [-P + 0.05, 0.17, P - 0.05] });
    B.kegel(0.03, 0.12, F.eisenHell, 4, { p: [-P + 0.05, 0.4, P - 0.05], art: 'metall' });
  });
  // Wappenbanner an der Front (+Z), Querstange mit goldenen Knäufen
  B.cyl(0.015, 0.015, 0.72, F.fachwerk, 6, { p: [0, H - 0.16, P + 0.06], r: [0, 0, PI / 2] });
  for (const s of [-1, 1]) B.kugel(0.032, F.gold, 0, { p: [s * 0.37, H - 0.16, P + 0.06], art: 'metall' });
  for (const s of [-1, 1]) B.balken([s * 0.3, H - 0.16, P + 0.06], [s * 0.22, H + 0.05, P - 0.02], 0.006, F.seil, { seg: 3 });
  const bannerGeo = new THREE.PlaneGeometry(0.56, 0.98, 1, 6); bannerGeo.translate(0, -0.49, 0);
  const banner = new THREE.Mesh(bannerGeo, new THREE.MeshStandardMaterial({ map: wappenBanner(), side: THREE.DoubleSide, roughness: 0.9, alphaTest: 0.5 }));
  banner.position.set(0, H - 0.17, P + 0.075); banner.castShadow = true; banner.name = 'turm_banner';
  g.add(banner); ani.banner.push(banner);
  // Fackeln am Sockel vorn
  for (const sx of [-1, 1]) ani.flammen.push(wandfackel(B, [sx * 0.42, 0.72, 0.71], 0));
  // Waffengestell auf der Plattform (hinten): Speere und Schild
  B.mit([0, H, -P + 0.2], [0, 0, 0], 1, () => {
    B.box(0.56, 0.04, 0.06, F.fachwerk, { p: [0, 0.32, 0] });
    B.box(0.56, 0.04, 0.12, F.fachwerk, { p: [0, 0.03, 0] });
    for (const x of [-0.26, 0.26]) B.box(0.04, 0.36, 0.04, F.fachwerk, { p: [x, 0.18, 0] });
    for (let i = 0; i < 4; i++) {
      const x = -0.18 + i * 0.12;
      B.balken([x, 0.04, 0.02], [x + 0.02, 0.62, -0.02], 0.009, F.holz, { seg: 4 });
      B.kegel(0.022, 0.09, F.eisenHell, 4, { p: [x + 0.021, 0.66, -0.022], art: 'metall' });
    }
  });
  pfeilfass(B, [0.56, H, -0.5], 8, 0.24);
  pfeilfass(B, [-0.56, H, 0.5], 7, 0.22);
  // zusätzliche Fahne hinten rechts
  B.cyl(0.02, 0.025, 1.0, F.fachwerk, 5, { p: [P - 0.05, H + 0.8, -P + 0.05] });
  B.kegel(0.04, 0.1, F.gold, 5, { p: [P - 0.05, H + 1.33, -P + 0.05], art: 'metall' });
  const fahne = wavingFlag(0.6, 0.36, null, fahneMensch());
  fahne.position.set(P - 0.05, H + 1.1, -P + 0.05); fahne.rotation.y = 0.5;
  g.add(fahne); ani.fahnen.push(fahne);
  ani.schein.push(...ani.flammen.map(p => p.clone().add(V(0, 0.06, 0))));
  return H;
}

/* ============================================================
   ZWERGE – Stein
   ============================================================ */

function zwergTuer(B, breite, hoehe, holz, beschlag, art = 'metall') {
  B.box(breite, hoehe, 0.05, F.basalt, { p: [0, hoehe / 2, -0.02] });
  const n = 4;
  for (let i = 0; i < n; i++) B.box(breite / n - 0.012, hoehe - 0.03, 0.03, B.t(holz, 0.15), { p: [-breite / 2 + (i + 0.5) * breite / n, hoehe / 2, 0.01] });
  for (const y of [hoehe * 0.25, hoehe * 0.72]) B.box(breite, 0.04, 0.025, beschlag, { p: [0, y, 0.035], art });
  for (const y of [hoehe * 0.25, hoehe * 0.72]) for (let i = 0; i < 4; i++) B.kugel(0.012, beschlag, 0, { p: [-breite / 2 + 0.04 + i * (breite - 0.08) / 3, y, 0.05], art });
}

function zwergStufe1(B, g, ani) {
  const H = 1.4, r = B.r;
  // Geröll am Fuß
  for (let i = 0; i < 14; i++) {
    const a = r() * TAU, d = 0.82 + r() * 0.05;
    B.kugel(0.06 + r() * 0.06, B.t(F.steinDunkel, 0.2), 0, { p: [Math.cos(a) * d, 0.03, Math.sin(a) * d], s: [1, 0.6, 1], rauh: 0.02 });
  }
  // gedrungener, geböschter Körper aus groben Quadern
  mauerwerk(B, { n: 4, a0: 0.82, a1: 0.7, h: H - 0.12, y0: 0, reihe: 0.22, laenge: [0.3, 0.55], farben: [F.granit, F.granit2, 0x938a7e, F.granitHell], tiefe: 0.16, fuge: 0.035, rauh: 0.035,
    aus: (k, x, y) => k === 1 && Math.abs(x) < 0.24 && y < 0.62 });
  // Abdeckplatten und niedrige Brüstung aus Bruchstein
  B.box(1.5, 0.12, 1.5, F.granit2, { p: [0, H - 0.06, 0], rauh: 0.03 });
  for (let s = 0; s < 4; s++) B.mit([0, H, 0], [0, s * PI / 2, 0], 1, () => {
    let x = -0.75;
    while (x < 0.6) {
      const l = 0.22 + r() * 0.2, xe = (0.65 - x - l < 0.15) ? 0.65 : x + l;
      const hh = 0.17 + r() * 0.06;
      B.box(xe - x - 0.025, hh, 0.17, B.t(r() < 0.5 ? F.granit : F.granitHell, 0.2), { p: [(x + xe) / 2, hh / 2, 0.66], rauh: 0.025 });
      x = xe;
    }
  });
  // Tür an +X mit grobem Sturz
  B.mit([0.76, 0, 0], [0, PI / 2, 0], 1, () => {
    zwergTuer(B, 0.4, 0.56, 0x5a3c22, F.eisen, 'grund');
    B.box(0.62, 0.14, 0.2, F.granitHell, { p: [0, 0.64, -0.02], rauh: 0.03 });
    for (const s of [-1, 1]) B.box(0.12, 0.56, 0.18, F.granit2, { p: [s * 0.27, 0.28, -0.03], rauh: 0.03 });
  });
  // Scharten
  for (const s of [0, 3]) B.mit([0, 0, 0], [0, s * PI / 2, 0], 1, () => B.box(0.07, 0.26, 0.04, 0x1d1a18, { p: [0, 0.78, 0.74] }));
  // Holzstufen hinauf: Steintreppe außen an +X
  for (let i = 0; i < 4; i++) B.box(0.28, 0.12, 0.22, B.t(F.granit2, 0.2), { p: [0.84, 0.06 + i * 0.12, -0.5 + i * 0.0], rauh: 0.03, s: [1, 1 + i, 1] });
  // Auf der Plattform: Bolzenkiste, Amboss-Stein
  B.box(0.3, 0.14, 0.2, B.t(0x5a3c22), { p: [-0.42, H + 0.07, -0.4] });
  B.box(0.32, 0.02, 0.22, F.eisen, { p: [-0.42, H + 0.15, -0.4] });
  B.box(0.2, 0.12, 0.16, F.granitHell, { p: [0.45, H + 0.06, -0.45], rauh: 0.02 });
  // Fackel hinten an der Brüstung
  ani.flammen.push(wandfackel(B, [-0.55, H + 0.12, 0.76], 0));
  ani.schein.push(ani.flammen[0].clone().add(V(0, 0.06, 0)));
  return H;
}

function zwergStufe2(B, g, ani) {
  const H = 1.55, r = B.r, A = 0.74;  // Achteck
  const n = 8, ca = Math.cos(PI / n);
  // Sockel
  B.cyl((A + 0.1) / ca, (A + 0.12) / ca, 0.16, F.granit2, n, { p: [0, 0.08, 0], r: [0, PI / n, 0] });
  mauerwerk(B, { n, a0: A, a1: A - 0.04, h: H - 0.32, y0: 0.16, reihe: 0.17, laenge: [0.22, 0.32], farben: [F.granit, F.granitHell, 0x7a746e], tiefe: 0.08, fuge: 0.018,
    aus: (k, x, y) => k === 0 && Math.abs(x) < 0.2 && y < 0.78 });
  // Eckpilaster aus hellem Stein mit Messingkappen
  for (let i = 0; i < n; i++) {
    const a = (i + 0.5) * TAU / n, R = A / ca;
    B.box(0.11, H - 0.32, 0.11, F.granitHell, { p: [Math.sin(a) * R, 0.16 + (H - 0.32) / 2, Math.cos(a) * R], r: [0, a, 0] });
    B.box(0.13, 0.04, 0.13, F.messing, { p: [Math.sin(a) * R, 0.2, Math.cos(a) * R], r: [0, a, 0], art: 'metall' });
  }
  // Messingbänder
  for (const y of [0.18, H * 0.55]) B.cyl((A + 0.02) / ca, (A + 0.02) / ca, 0.04, F.messing, n, { p: [0, y, 0], r: [0, PI / n, 0], art: 'metall' });
  // Kranzgesims mit Konsolen
  for (let i = 0; i < n * 2; i++) {
    const a = i / (n * 2) * TAU, R = A - 0.01;
    B.box(0.08, 0.12, 0.1, F.granit2, { p: [Math.sin(a) * R, H - 0.22, Math.cos(a) * R], r: [0, a, 0] });
  }
  B.cyl((A + 0.1) / ca, (A + 0.02) / ca, 0.16, F.granitHell, n, { p: [0, H - 0.08, 0], r: [0, PI / n, 0] });
  B.cyl((A + 0.11) / ca, (A + 0.11) / ca, 0.03, F.messing, n, { p: [0, H - 0.015, 0], r: [0, PI / n, 0], art: 'metall' });
  // Zinnen: an jeder Fläche eine Zinne, dazwischen niedrige Brüstung
  const RA = A + 0.04;
  for (let i = 0; i < n; i++) {
    const a = i * TAU / n;
    B.mit([0, H, 0], [0, a, 0], 1, () => {
      const w = 2 * RA * Math.tan(PI / n);
      B.box(w + 0.03, 0.12, 0.13, B.t(F.granit, 0.1), { p: [0, 0.06, RA] });
      B.box(w * 0.5, 0.29, 0.15, B.t(F.granitHell, 0.1), { p: [0, 0.145, RA] });
      B.box(w * 0.5 + 0.03, 0.03, 0.17, F.messing, { p: [0, 0.29, RA], art: 'metall' });
      B.kegel(0.03, 0.05, F.messing, 4, { p: [0, 0.33, RA], r: [0, PI / 4, 0], art: 'metall' });
    });
  }
  // Tor an +Z (Front) mit Messingbeschlägen und Giebelsturz
  B.mit([0, 0.16, A + 0.005], [0, 0, 0], 1, () => {
    zwergTuer(B, 0.36, 0.6, 0x5c3b22, F.messing);
    B.balken([-0.24, 0.6, 0.02], [0, 0.76, 0.02], 0.045, F.granitHell, { eckig: true });
    B.balken([0.24, 0.6, 0.02], [0, 0.76, 0.02], 0.045, F.granitHell, { eckig: true });
    for (const s of [-1, 1]) B.box(0.09, 0.62, 0.1, F.granitHell, { p: [s * 0.22, 0.3, 0.01] });
  });
  // Wappenschild über dem Tor: Messing-Sechseck mit dunkler Raute und Hammerstrich
  B.mit([0, H * 0.72, A + 0.02], [0, 0, 0], 1, () => {
    B.cyl(0.15, 0.15, 0.03, F.messing, 6, { r: [PI / 2, PI / 6, 0], art: 'metall' });
    B.box(0.12, 0.12, 0.02, F.basalt, { p: [0, 0, 0.02], r: [0, 0, PI / 4] });
    B.box(0.03, 0.15, 0.02, F.messing, { p: [0, 0, 0.032], art: 'metall' });
    B.box(0.09, 0.035, 0.02, F.messing, { p: [0, 0.05, 0.034], art: 'metall' });
  });
  // Laternen an zwei Seiten
  for (const a of [PI / 2, -PI / 2]) {
    const x = Math.sin(a) * (A + 0.02), z = Math.cos(a) * (A + 0.02);
    B.box(0.04, 0.04, 0.16, F.messing, { p: [x + Math.sin(a) * 0.07, H - 0.35, z], r: [0, a, 0], art: 'metall' });
    laterne(B, [x + Math.sin(a) * 0.14, H - 0.35, z], 1.05, 0xffbe5a);
    ani.schein.push(V(x + Math.sin(a) * 0.14, H - 0.52, z));
  }
  // Plattform-Ausstattung
  B.box(0.3, 0.16, 0.2, 0x5a3c22, { p: [-0.36, H + 0.08, -0.42], r: [0, 0.4, 0] });
  for (const dx of [-0.08, 0.08]) B.box(0.02, 0.165, 0.21, F.messing, { p: [-0.36 + dx * Math.cos(0.4), H + 0.08, -0.42 - dx * Math.sin(0.4)], r: [0, 0.4, 0], art: 'metall' });
  B.cyl(0.1, 0.12, 0.3, F.granit2, 8, { p: [0.4, H + 0.15, -0.38] });
  pfeilfass(B, [0.4, H + 0.3, -0.38], 5, 0.02);
  return H;
}

// eingemeißelte Rune aus Strichen (Liste von [x0,y0,x1,y1] in -1..1)
const RUNEN = [
  [[-1, -1, -1, 1], [-1, 1, 1, 0], [-1, 0, 1, -1]],
  [[0, -1, 0, 1], [-1, 0.4, 0, 1], [1, 0.4, 0, 1], [-1, -0.4, 1, -0.4]],
  [[-1, -1, 1, 1], [1, -1, -1, 1], [0, -1, 0, -0.2]],
  [[-1, 1, 1, 1], [0, 1, 0, -1], [-1, -1, 0, -0.2], [1, -1, 0, -0.2]],
  [[-1, -1, 0, 1], [0, 1, 1, -1], [-0.5, 0, 0.5, 0]],
  [[-1, -1, -1, 1], [1, -1, 1, 1], [-1, 1, 1, -1]],
  [[0, -1, 0, 1], [0, 0.5, 1, 1], [0, 0, 1, -0.5], [0, -0.5, -1, -1]],
  [[-1, 0, 0, 1], [0, 1, 1, 0], [1, 0, 0, -1], [0, -1, -1, 0]],
];
function rune(B, idx, s, f) {
  for (const [x0, y0, x1, y1] of RUNEN[idx % RUNEN.length]) {
    B.balken([x0 * s * 0.6, y0 * s, 0], [x1 * s * 0.6, y1 * s, 0], s * 0.12, f, { eckig: true, art: 'leucht' });
  }
}

function zwergStufe3(B, g, ani) {
  const H = 1.72, r = B.r, A = 0.66, n = 8, ca = Math.cos(PI / n);
  // gestufter Sockel
  B.box(1.76, 0.1, 1.76, F.granit2, { p: [0, 0.05, 0] });
  B.box(1.62, 0.1, 1.62, F.granit, { p: [0, 0.15, 0] });
  B.box(1.64, 0.025, 1.64, F.gold, { p: [0, 0.2, 0], art: 'metall' });
  B.cyl((A + 0.08) / ca, (A + 0.1) / ca, 0.12, F.basalt, n, { p: [0, 0.26, 0], r: [0, PI / n, 0] });
  // Körper aus dunklem, glattem Stein
  mauerwerk(B, { n, a0: A, a1: A - 0.03, h: H - 0.52, y0: 0.32, reihe: 0.2, laenge: [0.2, 0.3], farben: [0x4a4d54, 0x555861, 0x42454b], tiefe: 0.07, fuge: 0.012, kern: 0x24252a });
  // Strebepfeiler an den Diagonalen mit Goldpyramiden
  for (let i = 0; i < 4; i++) {
    const a = PI / 4 + i * PI / 2, R = A + 0.06;
    B.mit([Math.sin(a) * R, 0, Math.cos(a) * R], [0, a, 0], 1, () => {
      B.box(0.2, H - 0.1, 0.22, F.granitHell, { p: [0, 0.2 + (H - 0.1) / 2 - 0.1, 0], rauh: 0.005 });
      B.box(0.24, 0.5, 0.3, F.granitHell, { p: [0, 0.5, 0.04] });
      B.box(0.25, 0.03, 0.31, F.gold, { p: [0, 0.76, 0.04], art: 'metall' });
      B.box(0.22, 0.04, 0.24, F.gold, { p: [0, H * 0.55, 0], art: 'metall' });
      B.box(0.22, 0.04, 0.24, F.gold, { p: [0, H - 0.02, 0], art: 'metall' });
      B.kegel(0.13, 0.22, F.gold, 4, { p: [0, H + 0.36, 0], r: [0, PI / 4, 0], art: 'metall' });
      B.box(0.16, 0.24, 0.16, F.granitHell, { p: [0, H + 0.13, 0] });
      // Rune am Strebepfeiler
      B.mit([0, 0.5, 0.195], [0, 0, 0], 1, () => { B.box(0.15, 0.3, 0.01, 0x1a1818, {}); rune(B, i + 3, 0.09, 0x7ae8ff); });
      ani.scheinBlau.push(V(0, 0.5, 0.24).applyMatrix4(B.M));
    });
  }
  // Goldbänder mit Zickzack-Ornament
  for (const y of [0.34, H * 0.55]) {
    B.cyl((A + 0.015) / ca, (A + 0.015) / ca, 0.05, F.gold, n, { p: [0, y, 0], r: [0, PI / n, 0], art: 'metall' });
  }
  for (let i = 0; i < n; i++) B.mit([0, 0, 0], [0, i * TAU / n, 0], 1, () => {
    const w = 2 * A * Math.tan(PI / n) - 0.08;
    // Rautenfries in Gold
    for (let j = 0; j < 4; j++) B.box(0.05, 0.05, 0.02, F.gold, { p: [-w / 2 + (j + 0.5) * w / 4, H * 0.55 + 0.07, A - 0.005], r: [0, 0, PI / 4], art: 'metall' });
    // Runentafel auf jeder Fläche außer der Torfläche
    if (i !== 0) {
      B.box(0.27, 0.4, 0.03, 0x1b1919, { p: [0, 0.8, A - 0.01] });
      B.box(0.3, 0.035, 0.04, F.gold, { p: [0, 1.015, A - 0.005], art: 'metall' });
      B.box(0.3, 0.035, 0.04, F.gold, { p: [0, 0.585, A - 0.005], art: 'metall' });
      B.mit([0, 0.8, A + 0.012], [0, 0, 0], 1, () => rune(B, i, 0.14, 0x7ae8ff));
      ani.scheinBlau.push(V(0, 0.8, A + 0.06).applyMatrix4(B.M));
    }
  });
  // Tor (+Z) mit goldener Einfassung und Leuchtrune
  B.mit([0, 0.32, A + 0.005], [0, 0, 0], 1, () => {
    zwergTuer(B, 0.34, 0.58, 0x4e321c, F.gold);
    for (const s of [-1, 1]) {
      B.box(0.08, 0.64, 0.08, F.granitHell, { p: [s * 0.21, 0.32, 0.01] });
      B.box(0.1, 0.04, 0.1, F.gold, { p: [s * 0.21, 0.64, 0.01], art: 'metall' });
    }
    B.box(0.52, 0.12, 0.1, F.granitHell, { p: [0, 0.7, 0.01] });
    B.box(0.54, 0.025, 0.11, F.gold, { p: [0, 0.77, 0.01], art: 'metall' });
    B.mit([0, 0.7, 0.065], [0, 0, 0], 1, () => rune(B, 7, 0.045, 0x7ae8ff));
  });
  B.mit([0, H * 0.55 + 0.2, A + 0.03], [0, 0, 0], 1, () => {
    B.cyl(0.17, 0.17, 0.04, F.gold, 6, { r: [PI / 2, PI / 6, 0], art: 'metall' });
    B.cyl(0.13, 0.13, 0.045, 0x24252a, 6, { r: [PI / 2, PI / 6, 0] });
    B.add(new THREE.ConeGeometry(0.1, 0.14, 3), F.gold, { p: [0, -0.01, 0.025], s: [1, 1, 0.2], art: 'metall' });
    B.add(new THREE.ConeGeometry(0.06, 0.09, 3), F.gold, { p: [0.07, -0.035, 0.03], s: [1, 1, 0.2], art: 'metall' });
    B.kugel(0.022, 0x7ae8ff, 0, { p: [0, 0.09, 0.03], art: 'leucht' });
  });
  ani.scheinBlau.push(V(0, H * 0.55 + 0.29, A + 0.08));
  // Kranz: Gesims, Goldkante, Zinnen mit Goldkappen
  B.cyl((A + 0.13) / ca, (A + 0.01) / ca, 0.2, F.granitHell, n, { p: [0, H - 0.1, 0], r: [0, PI / n, 0] });
  B.cyl((A + 0.145) / ca, (A + 0.145) / ca, 0.035, F.gold, n, { p: [0, H - 0.05, 0], r: [0, PI / n, 0], art: 'metall' });
  const RA = A + 0.07;
  for (let i = 0; i < n; i++) B.mit([0, H, 0], [0, i * TAU / n, 0], 1, () => {
    const w = 2 * RA * Math.tan(PI / n);
    B.box(w + 0.02, 0.1, 0.12, F.basalt, { p: [0, 0.05, RA] });
    if (i % 2 === 0) {
      B.box(w * 0.55, 0.27, 0.14, 0x4a4d54, { p: [0, 0.135, RA] });
      B.box(w * 0.55 + 0.03, 0.03, 0.16, F.gold, { p: [0, 0.27, RA], art: 'metall' });
      B.mit([0, 0.16, RA + 0.072], [0, 0, 0], 1, () => rune(B, i + 1, 0.05, 0x6fe0ff));
    } else B.box(w * 0.6, 0.025, 0.13, F.gold, { p: [0, 0.11, RA], art: 'metall' });
  });
  // Kohlebecken auf den vorderen Ecken (Dreibein + Schale + Glut)
  for (const sx of [-1, 1]) {
    const p = [sx * 0.42, H, 0.42];
    B.mit(p, [0, 0, 0], 1, () => {
      for (let j = 0; j < 3; j++) { const a = j / 3 * TAU; B.balken([Math.cos(a) * 0.11, 0, Math.sin(a) * 0.11], [Math.cos(a) * 0.05, 0.2, Math.sin(a) * 0.05], 0.012, F.eisen, { seg: 4 }); }
      B.lathe([[0.02, 0], [0.11, 0.03], [0.14, 0.09], [0.135, 0.1]], 8, F.eisenHell, { p: [0, 0.19, 0], art: 'metall' });
      B.ring(0.14, 0.012, F.gold, 8, 3, TAU, { p: [0, 0.29, 0], r: [PI / 2, 0, 0], art: 'metall' });
      for (let j = 0; j < 6; j++) B.kugel(0.035, j % 2 ? 0xff7a2a : 0xffb347, 0, { p: [(r() - 0.5) * 0.12, 0.28, (r() - 0.5) * 0.12], art: 'leucht' });
    });
    ani.flammen.push(V(p[0], p[1] + 0.29, p[2])); ani.flammen.at(-1).g = 1.5;
    ani.schein.push(V(p[0], p[1] + 0.38, p[2]));
  }
  // Waffen: Axt an der Brüstung hinten, Goldtruhe
  B.mit([-0.3, H, -0.38], [0, 0.3, 0], 1, () => {
    B.box(0.3, 0.16, 0.2, 0x4e321c, { p: [0, 0.08, 0] });
    B.box(0.32, 0.03, 0.22, F.gold, { p: [0, 0.16, 0], art: 'metall' });
    for (const s of [-1, 1]) B.box(0.03, 0.17, 0.215, F.gold, { p: [s * 0.1, 0.085, 0], art: 'metall' });
  });
  ani.runen = true;
  return H;
}

/* ============================================================
   ELBEN – Baum, heller Stein, Weiß und Gold
   ============================================================ */

function blattBuschel(B, mitte, groesse, farben, n = 7) {
  for (let i = 0; i < n; i++) {
    const a = B.r() * TAU, e = (B.r() - 0.3) * 1.2, d = groesse * (0.3 + B.r() * 0.5);
    const p = [mitte[0] + Math.cos(a) * Math.cos(e) * d, mitte[1] + Math.sin(e) * d * 0.6, mitte[2] + Math.sin(a) * Math.cos(e) * d];
    B.kugel(groesse * (0.45 + B.r() * 0.3), B.t(farben[Math.floor(B.r() * farben.length)], 0.15), 1, { p, s: [1, 0.7, 1], rauh: groesse * 0.12, art: 'laub' });
  }
}
// rautenförmiges Blatt
function blatt(B, p, r, l, f, art = 'laub') {
  B.add(new THREE.OctahedronGeometry(1, 0), f, { p, r: [r[0], r[1], r[2], 'YXZ'], s: [l * 0.42, 0.012, l], art });
}

function elbStufe1(B, g, ani) {
  const H = 1.9, r = B.r, TZ = -0.52;   // Stamm hinter der Plattform
  // Wurzeln
  for (let i = 0; i < 7; i++) {
    const a = i / 7 * TAU + r() * 0.4, l = 0.45 + r() * 0.2;
    B.rohr([[0, 0.5, TZ], [Math.cos(a) * 0.22, 0.2, TZ + Math.sin(a) * 0.22], [Math.cos(a) * l, 0.02, TZ + Math.sin(a) * l * 0.8]], 0.05 + r() * 0.02, B.t(F.elbHolz, 0.12), { teile: 6, rseg: 5 });
  }
  // gedrehter Stamm (Lathe mit Verdrillung)
  const stamm = new THREE.LatheGeometry([[0.0, 0], [0.3, 0], [0.24, 0.4], [0.19, 1.0], [0.18, 1.8], [0.16, 2.5], [0.13, 3.0], [0.0, 3.1]].map(([x, y]) => new THREE.Vector2(x, y)), 9);
  const sp = stamm.attributes.position;
  for (let i = 0; i < sp.count; i++) { const y = sp.getY(i), a = y * 0.9, x = sp.getX(i), z = sp.getZ(i); sp.setXYZ(i, x * Math.cos(a) - z * Math.sin(a), y, x * Math.sin(a) + z * Math.cos(a)); }
  B.add(stamm, F.elbHolz, { p: [0, 0, TZ] });
  // Rindenleisten
  for (let i = 0; i < 6; i++) {
    const pts = []; for (let j = 0; j <= 6; j++) { const y = 0.2 + j * 0.45, a = i / 6 * TAU + y * 0.9, rr = 0.2 - y * 0.02; pts.push([Math.cos(a) * rr, y, TZ + Math.sin(a) * rr]); }
    B.rohr(pts, 0.025, B.t(F.elbHolzHell, 0.1), { teile: 18, rseg: 3 });
  }
  // Plattform (Flet): runde Scheibe mit Randring und radialen Bohlen
  B.cyl(0.66, 0.6, 0.08, F.elbHolzHell, 12, { p: [0, H - 0.04, 0] });
  for (let i = 0; i < 12; i++) blatt(B, [Math.sin(i / 12 * TAU) * 0.33, H + 0.003, Math.cos(i / 12 * TAU) * 0.33], [0, i / 12 * TAU, 0], 0.32, B.t(0xc6b494, 0.08), 'grund');
  B.ring(0.65, 0.03, F.elbHolz, 16, 4, TAU, { p: [0, H - 0.02, 0], r: [PI / 2, 0, 0] });
  // tragende Äste vom Stamm unter die Plattform
  for (const a of [-0.9, -0.3, 0.3, 0.9, PI - 0.7, 0.7 - PI]) {
    const ex = Math.sin(a) * 0.55, ez = Math.cos(a) * 0.55;
    B.rohr([[0, H - 0.75, TZ], [ex * 0.4, H - 0.4, TZ + (ez - TZ) * 0.4], [ex, H - 0.08, ez]], 0.035, F.elbHolz, { teile: 8, rseg: 4 });
  }
  // Geländer: geschwungene Ast-Reling auf niedrigen Stützen
  const RR = 0.6, pts = [];
  for (let i = 0; i <= 20; i++) { const a = 0.55 + i / 20 * (TAU - 1.1); pts.push([Math.sin(a) * RR, H + 0.24 + Math.sin(i * 0.9) * 0.015, Math.cos(a) * RR]); }
  // Lücke hinten am Stamm: Bogen von a=0.55 bis TAU-0.55, vorne offen? → hinten ist der Stamm (−Z = a≈π)
  const vorn = []; for (let i = 0; i <= 24; i++) { const a = PI + 0.5 + i / 24 * (TAU - 1.0); vorn.push([Math.sin(a) * RR, H + 0.24 + Math.sin(i * 0.8) * 0.012, Math.cos(a) * RR]); }
  B.rohr(vorn, 0.018, F.elbHolzHell, { teile: 40, rseg: 4 });
  for (let i = 0; i <= 8; i++) {
    const a = PI + 0.5 + i / 8 * (TAU - 1.0);
    B.rohr([[Math.sin(a) * RR, H, Math.cos(a) * RR], [Math.sin(a + 0.08) * (RR + 0.02), H + 0.12, Math.cos(a + 0.08) * (RR + 0.02)], [Math.sin(a) * RR, H + 0.24, Math.cos(a) * RR]], 0.011, F.elbHolz, { teile: 4, rseg: 3 });
  }
  // Seil-/Strickleiter an +X
  B.mit([0.62, 0, 0.1], [0, 0, 0], 1, () => {
    for (const z of [-0.12, 0.12]) B.balken([0.18, 0.02, z], [0.02, H - 0.02, z], 0.009, F.seil, { seg: 4 });
    for (let i = 1; i < 9; i++) { const t = i / 9; B.box(0.035, 0.025, 0.26, F.elbHolzHell, { p: [0.18 - t * 0.16, t * H, 0] }); }
  });
  // Krone: Äste nach oben + Blattbüschel (hinter/über dem Schützen)
  const kronenAeste = [[-0.7, 2.75, -0.55], [0.7, 2.8, -0.5], [0, 3.25, -0.75], [-0.35, 3.1, -0.1], [0.4, 3.05, -0.15]];
  for (const [x, y, z] of [[-0.42, H + 0.45, -0.62], [0.44, H + 0.5, -0.6], [-0.55, H - 0.25, -0.25], [0.58, H - 0.2, -0.3]]) B.rohr([[0, y - 0.35, TZ], [x * 0.5, y - 0.1, (z + TZ) / 2], [x, y, z]], 0.025, F.elbHolz, { teile: 6, rseg: 4 });
  for (const [x, y, z] of kronenAeste) B.rohr([[0, 2.0, TZ], [x * 0.4, y - 0.4, TZ + (z - TZ) * 0.5], [x, y, z]], 0.04, F.elbHolz, { teile: 8, rseg: 4 });
  const kroneB = new Bau(77);
  for (const [x, y, z] of kronenAeste) blattBuschel(kroneB, [x, y + 0.08, z], 0.32, [F.blatt, F.blatt2, F.blatt3, F.blattGold], 6);
  blattBuschel(kroneB, [0, 3.35, TZ], 0.4, [F.blatt, F.blatt2, F.blattGold], 7);
  // kleinere Büschel seitlich am Stamm und unter der Plattform
  for (const [x, y, z, gr] of [[-0.42, H + 0.45, -0.62, 0.2], [0.44, H + 0.5, -0.6, 0.2], [-0.55, H - 0.25, -0.25, 0.16], [0.58, H - 0.2, -0.3, 0.15], [0.15, 1.1, -0.72, 0.15]]) blattBuschel(kroneB, [x, y, z], gr, [F.blatt, F.blatt2, F.blatt3], 4);
  const krone = new THREE.Group(); krone.name = 'turm_krone';
  kroneB.fertig(krone); g.add(krone); ani.wiegen.push(krone);
  // kleine Laternen (silbrig-blau) an einem Ast
  laterne(B, [-0.55, 2.6, -0.4], 0.9, 0xcfe6ff);
  B.balken([-0.55, 2.6, -0.4], [-0.62, 2.72, -0.5], 0.006, F.elbHolzHell, { seg: 3 });
  ani.schein.push(V(-0.55, 2.45, -0.4));
  ani.scheinFarbe = 0xbfe0ff;
  // Blätter am Plattformrand
  for (let i = 0; i < 9; i++) { const a = PI + 0.6 + r() * (TAU - 1.2); blatt(B, [Math.sin(a) * 0.64, H - 0.06, Math.cos(a) * 0.64], [0.6, a, 0], 0.12, B.t(F.blatt2, 0.2)); }
  return H;
}

// Profil eines Lathe-Turms → Radius bei Höhe y
const profilRadius = (profil, y) => {
  for (let i = 1; i < profil.length; i++) if (profil[i][1] >= y) { const [r0, y0] = profil[i - 1], [r1, y1] = profil[i]; return r0 + (r1 - r0) * (y - y0) / Math.max(1e-6, y1 - y0); }
  return profil.at(-1)[0];
};

// Kranz aus steinernen/goldenen Blättern, die flach auf der Turmhaut nach unten liegen
function blattFries(B, profil, y, n, len, farben, versatz = 0) {
  const d = 0.06, r0 = profilRadius(profil, y + d), r1 = profilRadius(profil, y - d);
  const neig = Math.atan2(r0 - r1, 2 * d);           // Neigung der Turmhaut gegen die Senkrechte
  for (let i = 0; i < n; i++) {
    const a = i / n * TAU + versatz, [f, art] = farben[i % farben.length];
    const rr = profilRadius(profil, y) + 0.018;
    blatt(B, [Math.sin(a) * rr, y, Math.cos(a) * rr], [PI / 2 + neig, a, 0], len, f, art);
  }
}

function elbStufe2(B, g, ani) {
  const H = 2.0, r = B.r;
  const profil = [[0.0, 0], [0.7, 0], [0.7, 0.08], [0.6, 0.12], [0.5, 0.25], [0.38, 0.55], [0.3, 0.95], [0.28, 1.3], [0.33, 1.6], [0.46, 1.8], [0.62, 1.92], [0.7, 1.97], [0.0, 1.97]];
  B.lathe(profil, 12, F.elbStein, {});
  // Stufenring am Fuß
  B.cyl(0.8, 0.84, 0.06, F.elbStein2, 16, { p: [0, 0.03, 0] });
  // Kannelur-Rippen
  for (let i = 0; i < 12; i++) {
    const a = (i + 0.5) / 12 * TAU, pts = [];
    for (let j = 0; j <= 10; j++) { const y = 0.14 + j / 10 * 1.66; pts.push([Math.sin(a) * (profilRadius(profil, y) + 0.008), y, Math.cos(a) * (profilRadius(profil, y) + 0.008)]); }
    B.rohr(pts, 0.016, F.elbStein2, { teile: 16, rseg: 3 });
  }
  // zwei gegenläufige Ranken mit Blättern
  for (const dir of [1, -1]) {
    const pts = [];
    for (let j = 0; j <= 30; j++) { const y = 0.1 + j / 30 * 1.75, a = dir * j / 30 * TAU * 1.25 + (dir > 0 ? 0 : PI), rr = profilRadius(profil, y) + 0.03; pts.push([Math.sin(a) * rr, y, Math.cos(a) * rr]); }
    B.rohr(pts, 0.018, F.ranke, { teile: 60, rseg: 4 });
    for (let j = 1; j < 30; j += 1) {
      const [x, y, z] = pts[j], a = Math.atan2(x, z);
      blatt(B, [x * 1.08, y, z * 1.08], [0.9 + r() * 0.4, a + 0.7, 0], 0.075 + r() * 0.03, B.t(j % 4 === 0 ? F.blatt3 : F.blatt2, 0.18));
      blatt(B, [x * 1.06, y + 0.02, z * 1.06], [0.7 + r() * 0.4, a - 0.7, 0], 0.065 + r() * 0.03, B.t(F.blatt, 0.18));
      if (j % 5 === 2) B.kugel(0.018, 0xf4f0ff, 0, { p: [x * 1.12, y + 0.03, z * 1.12] });
    }
  }
  // Blatt-Konsolen unter dem Kranz (steinerne Blätter, nach unten hängend)
  blattFries(B, profil, 1.74, 14, 0.2, [[F.elbWeiss, 'grund'], [F.elbStein, 'grund']]);
  blattFries(B, profil, 1.6, 14, 0.15, [[F.elbStein2, 'grund']], PI / 14);
  // Brüstung: Säulchen mit Bögen
  const RR = 0.66, nb = 14;
  for (let i = 0; i < nb; i++) {
    const a = i / nb * TAU, a2 = (i + 1) / nb * TAU;
    B.cyl(0.018, 0.024, 0.2, F.elbStein, 6, { p: [Math.sin(a) * RR, H - 0.03 + 0.1, Math.cos(a) * RR] });
    B.add(new THREE.OctahedronGeometry(1, 0), F.elbStein2, { p: [Math.sin(a) * RR, H + 0.3, Math.cos(a) * RR], s: [0.025, 0.06, 0.025] });
    const m = (a + a2) / 2, sehne = 2 * RR * Math.sin(PI / nb);
    B.ring(sehne / 2, 0.014, F.elbStein2, 8, 3, PI, { p: [Math.sin(m) * RR * Math.cos(PI / nb), H + 0.15, Math.cos(m) * RR * Math.cos(PI / nb)], r: [0, m, 0] });
  }
  B.ring(RR, 0.022, F.elbStein, 28, 4, TAU, { p: [0, H + 0.26, 0], r: [PI / 2, 0, 0] });
  // zwei steinerne Blattwedel hinten, schwungvoll nach außen
  for (const s of [-1, 1]) {
    const pts = [[s * 0.35, H, -0.55], [s * 0.55, H + 0.35, -0.62], [s * 0.6, H + 0.75, -0.5], [s * 0.45, H + 1.0, -0.38]];
    B.rohr(pts, 0.03, F.elbStein2, { teile: 12, rseg: 4 });
    for (let j = 0; j < 6; j++) {
      const t = 0.15 + j * 0.15, p = new THREE.CatmullRomCurve3(pts.map(q => V(...q))).getPoint(t);
      blatt(B, [p.x + s * 0.06, p.y, p.z], [0, s * 1.2, s * 0.6 - 0.3], 0.13 - j * 0.01, F.elbStein, 'grund');
    }
  }
  // Eingang +Z: spitzbogige Nische
  B.mit([0, 0.12, profilRadius(profil, 0.3) - 0.05], [-0.18, 0, 0], 1, () => {
    B.box(0.2, 0.36, 0.06, 0x5d6a62, { p: [0, 0.2, 0] });
    B.ring(0.12, 0.022, F.elbStein2, 8, 3, PI, { p: [0, 0.38, 0.03] });
  });
  // Lampe (kühles Licht) in Schale vorn am Kranz
  B.mit([0, 1.74, 0.6], [0, 0, 0], 1, () => {
    B.lathe([[0.0, 0], [0.05, 0.01], [0.07, 0.05]], 8, F.elbStein2, {});
    B.kugel(0.035, 0xd6f0ff, 1, { p: [0, 0.06, 0], art: 'leucht' });
  });
  ani.schein.push(V(0, 1.8, 0.6)); ani.scheinFarbe = 0xbfe6ff;
  return H;
}

function elbStufe3(B, g, ani) {
  const H = 2.2, r = B.r;
  const profil = [[0.0, 0], [0.62, 0], [0.62, 0.06], [0.5, 0.1], [0.42, 0.2], [0.3, 0.5], [0.24, 0.9], [0.22, 1.3], [0.25, 1.6], [0.36, 1.86], [0.56, 2.04], [0.7, 2.13], [0.72, 2.17], [0.0, 2.17]];
  B.lathe(profil, 16, F.elbWeiss, { art: 'glanz' });
  // Sockelring + goldene Bänder
  B.cyl(0.78, 0.82, 0.05, F.elbStein, 20, { p: [0, 0.025, 0] });
  B.cyl(0.8, 0.8, 0.03, F.elbGold, 20, { p: [0, 0.06, 0], art: 'metall' });
  for (const y of [0.5, 1.0, 1.6]) { const rr = profilRadius(profil, y) + 0.006; B.cyl(rr, rr, 0.03, F.elbGold, 16, { p: [0, y, 0], art: 'metall' }); }
  // feine goldene Kannelur zwischen Bändern
  for (let i = 0; i < 16; i++) {
    const a = (i + 0.5) / 16 * TAU, pts = [];
    for (let j = 0; j <= 8; j++) { const y = 1.0 + j / 8 * 0.6; pts.push([Math.sin(a) * (profilRadius(profil, y) + 0.004), y, Math.cos(a) * (profilRadius(profil, y) + 0.004)]); }
    B.rohr(pts, 0.007, F.elbGold, { teile: 8, rseg: 3, art: 'metall' });
  }
  // leuchtende Fensterschlitze
  for (let i = 0; i < 4; i++) {
    const a = i / 4 * TAU + PI / 4, y = 1.25, rr = profilRadius(profil, y);
    B.box(0.035, 0.2, 0.02, 0xbfe8ff, { p: [Math.sin(a) * rr, y, Math.cos(a) * rr], r: [0, a, 0], art: 'leucht' });
    B.ring(0.03, 0.008, F.elbGold, 6, 3, PI, { p: [Math.sin(a) * (rr + 0.01), y + 0.1, Math.cos(a) * (rr + 0.01)], r: [0, a, 0], art: 'metall' });
  }
  // goldene Strebebögen: vom Sockel geschwungen zum Schaft
  for (let i = 0; i < 4; i++) {
    const a = i / 4 * TAU;
    const P = (d, y) => [Math.sin(a) * d, y, Math.cos(a) * d];
    B.rohr([P(0.74, 0.06), P(0.76, 0.45), P(0.6, 0.95), P(0.32, 1.35)], 0.026, F.elbGold, { teile: 18, rseg: 5, art: 'metall' });
    B.rohr([P(0.66, 0.06), P(0.62, 0.4), P(0.44, 0.7), P(0.3, 0.75)], 0.015, F.elbGold, { teile: 12, rseg: 4, art: 'metall' });
    B.kugel(0.035, 0xd6f0ff, 1, { p: P(0.76, 0.5), art: 'leucht' });
    // weiße Fußplatte
    B.box(0.12, 0.06, 0.12, F.elbStein, { p: P(0.74, 0.08), r: [0, a, 0] });
  }
  // Blattkranz unter der Plattform (gold und weiß)
  blattFries(B, profil, 1.94, 16, 0.22, [[F.elbWeiss, 'glanz'], [F.elbGold, 'metall']]);
  blattFries(B, profil, 1.78, 16, 0.16, [[F.elbGold, 'metall']], PI / 16);
  // leuchtendes Band unter dem Rand
  B.cyl(0.705, 0.68, 0.025, 0xcfeaff, 24, { p: [0, 2.105, 0], art: 'leucht' });
  // Brüstung: goldene Bögen auf weißen Säulchen
  const RR = 0.68, nb = 16;
  for (let i = 0; i < nb; i++) {
    const a = i / nb * TAU, m = a + PI / nb, sehne = 2 * RR * Math.sin(PI / nb);
    B.cyl(0.016, 0.022, 0.19, F.elbWeiss, 6, { p: [Math.sin(a) * RR, H - 0.03 + 0.095, Math.cos(a) * RR] });
    B.ring(sehne / 2, 0.012, F.elbGold, 8, 3, PI, { p: [Math.sin(m) * RR * Math.cos(PI / nb), H + 0.15, Math.cos(m) * RR * Math.cos(PI / nb)], r: [0, m, 0], art: 'metall' });
  }
  B.ring(RR, 0.02, F.elbGold, 32, 4, TAU, { p: [0, H + 0.25, 0], r: [PI / 2, 0, 0], art: 'metall' });
  // hoher goldener Halbbogen hinter dem Schützen mit Kristall
  const bogenR = 0.5;
  B.ring(bogenR, 0.026, F.elbGold, 20, 5, PI, { p: [0, H + 0.2, -0.6], art: 'metall' });
  B.ring(bogenR - 0.08, 0.014, F.elbGold, 20, 4, PI, { p: [0, H + 0.2, -0.6], art: 'metall' });
  for (const s of [-1, 1]) {
    B.cyl(0.03, 0.04, 0.24, F.elbWeiss, 6, { p: [s * bogenR, H + 0.1, -0.6] });
    for (let j = 0; j < 5; j++) { const t = 0.15 + j * 0.16, aa = PI * (s > 0 ? t * 0.5 : 1 - t * 0.5); blatt(B, [Math.cos(aa) * (bogenR + 0.06), H + 0.2 + Math.sin(aa) * (bogenR + 0.06), -0.6], [0, 0, aa - PI / 2 + s * 0.4, 'XYZ'], 0.11, F.elbGold, 'metall'); }
  }
  B.add(new THREE.OctahedronGeometry(0.075, 0), 0xcff2ff, { p: [0, H + 0.2 + bogenR + 0.08, -0.6], s: [0.7, 1.4, 0.7], art: 'leucht' });
  ani.schein.push(V(0, H + 0.2 + bogenR + 0.08, -0.6));
  // Eingang
  // Eingang: leuchtendes Spitzbogentor, schräg der Turmhaut folgend
  const ey = 0.28, er = profilRadius(profil, ey), eneig = Math.atan2(profilRadius(profil, ey - 0.1) - profilRadius(profil, ey + 0.1), 0.2);
  B.mit([0, ey, er - 0.005], [-eneig, 0, 0], 1, () => {
    B.box(0.15, 0.24, 0.03, 0xcfeeff, { p: [0, 0, 0], art: 'leucht' });
    B.add(new THREE.CylinderGeometry(0.075, 0.075, 0.03, 3), 0xcfeeff, { p: [0, 0.14, 0], r: [PI / 2, 0, 0], s: [1, 1, 1], art: 'leucht' });
    for (const sx of [-1, 1]) B.box(0.025, 0.26, 0.04, F.elbGold, { p: [sx * 0.085, 0, 0.01], art: 'metall' });
    B.box(0.2, 0.025, 0.05, F.elbGold, { p: [0, -0.125, 0.01], art: 'metall' });
  });
  ani.schein.push(V(0, ey, er + 0.08));
  ani.scheinFarbe = 0xbfe6ff;
  ani.gluehw = { n: 22, h0: 0.3, h1: H + 0.9, r0: 0.55, r1: 1.0 };
  ani.pulsieren = true;
  return H;
}

/* ---------- Glühwürmchen (animiert, ein Draw-Call) ---------- */
function gluehwuermchen(gruppe, o, seed) {
  const r = rng(seed), n = o.n, daten = [];
  for (let i = 0; i < n; i++) daten.push({ a: r() * TAU, w: (0.2 + r() * 0.35) * (r() < 0.5 ? -1 : 1), y: o.h0 + r() * (o.h1 - o.h0), d: o.r0 + r() * (o.r1 - o.r0), p: r() * TAU, f: 0.8 + r() * 1.4 });
  const pos = new Float32Array(n * 3), geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  const m = new THREE.PointsMaterial({ color: 0xe8ffb0, size: 0.11, map: scheinTextur(), transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, toneMapped: false });
  const pts = new THREE.Points(geo, m); pts.frustumCulled = false; pts.name = 'turm_gluehwuermchen';
  gruppe.add(pts);
  const update = t => {
    for (let i = 0; i < n; i++) {
      const q = daten[i], a = q.a + t * q.w;
      pos[i * 3] = Math.sin(a) * (q.d + Math.sin(t * 0.7 + q.p) * 0.08);
      pos[i * 3 + 1] = q.y + Math.sin(t * q.f + q.p) * 0.12;
      pos[i * 3 + 2] = Math.cos(a) * (q.d + Math.sin(t * 0.7 + q.p) * 0.08);
    }
    geo.attributes.position.needsUpdate = true;
    m.opacity = 0.75 + Math.sin(t * 3.1) * 0.2;
  };
  update(0);
  return update;
}

/* ---------- Haupteingang ---------- */

const BAUER = {
  mensch: [menschStufe1, menschStufe2, menschStufe3],
  zwerg: [zwergStufe1, zwergStufe2, zwergStufe3],
  elb: [elbStufe1, elbStufe2, elbStufe3],
};

export function erzeugeTurm(volk, stufe) {
  const liste = BAUER[volk] || BAUER.mensch;
  const st = Math.min(3, Math.max(1, Math.round(stufe) || 1));
  const gruppe = new THREE.Group();
  gruppe.name = `turm_${volk}_${st}`;
  const ani = { fahnen: [], banner: [], flammen: [], schein: [], scheinBlau: [], wiegen: [], scheinFarbe: 0xffb35a };
  const B = new Bau(1000 + st * 37 + (volk === 'zwerg' ? 300 : volk === 'elb' ? 600 : 0));
  const H = liste[st - 1](B, gruppe, ani);
  const leucht = leuchtMaterial();
  B.fertig(gruppe, leucht);

  const updates = [];
  if (ani.flammen.length) updates.push(flammen(gruppe, ani.flammen));
  let scheinMat = null;
  if (ani.schein.length) scheinMat = schein(gruppe, ani.schein, ani.scheinFarbe, ani.flammen.length ? 0.55 : 0.45, 0.55);
  let blauMat = null;
  if (ani.scheinBlau.length) blauMat = schein(gruppe, ani.scheinBlau, 0x5fd8ff, 0.42, 0.5);
  if (ani.gluehw) updates.push(gluehwuermchen(gruppe, ani.gluehw, 31 + st));

  gruppe.userData.hoehe = H;
  gruppe.userData.volk = volk; gruppe.userData.stufe = st;
  let t = Math.random() * 10;
  const phase = Math.random() * TAU;
  gruppe.userData.update = (dt = 0.016) => {
    t += dt;
    for (const f of ani.fahnen) f.userData.update(t);
    for (const b of ani.banner) { b.rotation.x = Math.sin(t * 1.3 + phase) * 0.05 - 0.03; b.rotation.y = Math.sin(t * 0.9) * 0.04; }
    for (const k of ani.wiegen) { k.rotation.z = Math.sin(t * 0.6 + phase) * 0.012; k.rotation.x = Math.sin(t * 0.47 + phase) * 0.01; }
    for (const u of updates) u(t);
    // Flackern / Pulsieren der Leuchtteile
    const fl = ani.flammen.length ? 0.85 + Math.sin(t * 11 + phase) * 0.08 + Math.sin(t * 23) * 0.06 : (ani.pulsieren || ani.runen ? 0.85 + Math.sin(t * 1.6 + phase) * 0.15 : 1);
    leucht.color.setScalar(ani.runen ? 0.75 + Math.sin(t * 1.4 + phase) * 0.25 : fl);
    if (scheinMat) scheinMat.opacity = 0.5 * fl;
    if (blauMat) blauMat.opacity = 0.25 + Math.sin(t * 1.4 + phase) * 0.15;
  };
  gruppe.userData.update(0);
  return gruppe;
}

// Für die Vorschau: Liste aller Türme
export const TURM_LISTE = ['mensch', 'zwerg', 'elb'].flatMap(volk => [1, 2, 3].map(stufe => ({ volk, stufe })));
