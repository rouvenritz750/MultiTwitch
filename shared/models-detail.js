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
import { mat, rng, mesh, box, cyl, tint, glow, vcMat, W, lantern, wavingFlag, collectUpdates, createChest, createBarrel, createPirate, bake } from './kit.js';
import { createPalm } from './nature.js';
import { shipMotion, muzzleMark } from './anim.js';

/* ---------- Rumpf (Loft aus Querschnitten) ---------- */

export function makeHull({ L = 12, W: hw = 1.9, D = 1.1, deck = 1.3, bowRise = 0.45, sternRise = 0.6, transom = 0.85, nS = 44, nP = 26, color }) {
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
export const plankColor = (seed, { wales = [], below = -99, belowColor = 0x7d2a22, base: baseHex = [0x5a3920, 0x6b4426, 0x4f321c] } = {}) => {
  const base = baseHex.map(h => new THREE.Color(h));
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

export function squareSail(w, h, belly, phase, r, { color = 0xf0e4c6, patches = true } = {}) {
  const geo = new THREE.PlaneGeometry(w, h, 10, 7);
  const base = geo.attributes.position.array.slice();
  const cols = new Float32Array(geo.attributes.position.count * 3), c = new THREE.Color();
  const px = (r() - 0.5) * w * 0.6, py = (r() - 0.5) * h * 0.5;
  for (let i = 0; i < geo.attributes.position.count; i++) {
    const x = base[i * 3], y = base[i * 3 + 1];
    c.set(color).offsetHSL(0, 0, (r() - 0.5) * 0.04);
    if (patches && Math.abs(x - px) < w * 0.12 && Math.abs(y - py) < h * 0.14) c.set(0xcdb88f);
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
export function triSail(pts, belly, phase, color = 0xeee1c2) {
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
  const m = new THREE.Mesh(geo, new THREE.MeshStandardMaterial({ color, side: THREE.DoubleSide, roughness: 0.95 }));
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

// Optionen für Varianten (z. B. Schwarze Galeone): Segel-, Rumpf-, Klappenfarbe und Name
export function createGalleon({ sail = 0xf0e4c6, patches = true, wales = [[0.42, 0.56, 0xd9a93a], [1.02, 1.12, 0x2b1a0e], [1.45, 1.55, 0xd9a93a]], base, lid = W.red, name = 'Galeone' } = {}) {
  const g = new THREE.Group(), r = rng(5);
  const H = makeHull({ color: plankColor(0, { wales, below: -0.55, ...(base ? { base } : {}) }) });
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
    const lidM = box(0.38, 0.34, 0.04, lid, x, y + 0.32, z + s * 0.12); lidM.rotation.x = s * -1.0; g.add(lidM);
    const gun = cyl(0.07, 0.09, 0.5, W.iron, 8, x, y, z + s * 0.12); gun.rotation.x = Math.PI / 2; g.add(gun);
    muzzleMark(g, x, y, z + s * 0.4, -s * Math.PI / 2, s);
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
  const wheel = new THREE.Group(); wheel.userData.noBake = true; wheel.position.set(-3.9, 2.35, 0); wheel.rotation.y = Math.PI / 2;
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
      const sl = squareSail(w, hh * 0.95, 0.55 * (w / 4), phase++, r, { color: sail, patches });
      sl.rotation.y = Math.PI / 2; sl.position.set(m.x + 0.18, y + hh / 2, 0); g.add(sl);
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
      const gaff = triSail([[m.x - 0.1, baseY + 1.1, 0], [m.x - 0.1, baseY + m.h * 0.85, 0], [m.x - 2.6, baseY + 1.3, 0]], 0.35, 7, sail);
      g.add(gaff);
      const boom = cyl(0.04, 0.04, 2.7, W.dark, 6, m.x - 1.3, baseY + 1.2, 0); boom.rotation.z = Math.PI / 2; g.add(boom);
    }
    const flag = wavingFlag(m.h > 9 ? 1.6 : 1.0, m.h > 9 ? 1.0 : 0.62); flag.position.set(m.x, baseY + m.h + 0.1, 0); flag.rotation.y = Math.PI; g.add(flag);
  }
  // Stage & Klüver
  rigging.push(new THREE.Vector3(3.0, 9.2, 0), new THREE.Vector3(9.3, 2.75, 0), new THREE.Vector3(-0.1, 11.2, 0), new THREE.Vector3(3.0, 9.2, 0),
    new THREE.Vector3(-0.1, 11.2, 0), new THREE.Vector3(-4.4, 8.5, 0), new THREE.Vector3(-4.4, 8.5, 0), new THREE.Vector3(-6.0, 2.2, 0));
  g.add(triSail([[3.1, 8.4, 0], [8.6, 2.55, 0], [3.4, 1.8, 0]], 0.3, 3, sail));
  g.add(triSail([[3.1, 6.2, 0], [6.8, 2.1, 0], [3.3, 1.7, 0]], 0.25, 4, sail));
  const rig = new THREE.LineSegments(new THREE.BufferGeometry().setFromPoints(rigging), new THREE.LineBasicMaterial({ color: 0x3b2c1d }));
  g.add(rig);
  // Deckausstattung
  for (const [x, z] of [[1.6, 0.9], [1.9, 0.6], [-2.4, -1.0]]) { const b = createBarrel(); b.position.set(x, 1.05, z); g.add(b); }
  g.add(box(0.6, 0.45, 0.6, W.pale, -2.0, 1.28, 1.0));
  const coil = mesh(new THREE.TorusGeometry(0.22, 0.07, 5, 12), W.rope); coil.rotation.x = Math.PI / 2; coil.position.set(0.9, 1.1, -1.1); g.add(coil);
  g.add(box(1.0, 0.12, 0.8, W.mid, 1.2, 1.1, -0.2)); // Ladeluke
  for (let i = 0; i < 4; i++) g.add(box(0.04, 0.13, 0.8, W.dark, 0.8 + i * 0.27, 1.11, -0.2));
  g.userData.name = name;
  g.userData.update = shipMotion(g, { roll: 0.035, pitch: 0.025, bob: 0.06, fr: 0.8, fp: 0.55, fb: 1.1, bow: H.xB, stern: H.xS, hw: halfW(0), extra: t => { wheel.rotation.x = Math.sin(t * 0.4) * 0.5; } });
  bake(g);
  return collectUpdates(g);
}

/* ---------- Schaluppe (kleines, schnelles Piratenschiff) ---------- */

export function createSloop() {
  const g = new THREE.Group(), r = rng(9);
  const H = makeHull({ L: 6.4, W: 1.1, D: 0.7, deck: 0.75, bowRise: 0.3, sternRise: 0.25, transom: 0.8, nS: 32, nP: 18,
    color: plankColor(1, { wales: [[0.3, 0.38, 0x2b1a0e], [0.68, 0.76, 0x3c6f6a]], below: -0.3, belowColor: 0x2b2b2b }) });
  g.add(H.mesh);
  const { halfW, top, zAt } = H;
  const outline = new THREE.Shape(); const xs = [];
  for (let x = -3.15; x <= 3.1; x += 0.2) xs.push(x);
  xs.forEach((x, i) => i ? outline.lineTo(x, halfW(x) * 0.96) : outline.moveTo(x, halfW(x) * 0.96));
  [...xs].reverse().forEach(x => outline.lineTo(x, -halfW(x) * 0.96));
  const dg = new THREE.ShapeGeometry(outline); dg.rotateX(Math.PI / 2);
  const deck = mesh(dg, mat(0xb08550, { side: THREE.DoubleSide })); deck.position.y = 0.6; g.add(deck);
  for (let x = -3; x <= 3; x += 0.35) for (const s of [1, -1]) g.add(box(0.05, 0.2, 0.05, W.pale, x, top(x) + 0.1, s * zAt(x, top(x)) * 0.96));
  // Mast mit Gaffelsegel, Toppsegel und Klüver
  g.add(cyl(0.06, 0.1, 6.2, W.dark, 8, 0.6, 0.6 + 3.1, 0));
  g.add(triSail([[0.5, 1.2, 0], [0.5, 5.6, 0], [-2.9, 1.35, 0]], 0.35, 2));
  const boom = cyl(0.04, 0.04, 3.5, W.dark, 6, -1.15, 1.2, 0); boom.rotation.z = Math.PI / 2; g.add(boom);
  const ts = squareSail(1.6, 1.0, 0.25, 5, r); ts.rotation.y = Math.PI / 2; ts.position.set(0.7, 5.3, 0); g.add(ts);
  const yard = cyl(0.03, 0.03, 1.9, W.dark, 6, 0.65, 5.8, 0); yard.rotation.x = Math.PI / 2; g.add(yard);
  const bsp = cyl(0.04, 0.07, 2.2, W.dark, 6, 4.0, 1.05, 0); bsp.rotation.z = -Math.PI / 2 + 0.25; g.add(bsp);
  g.add(triSail([[0.75, 5.4, 0], [5.0, 1.3, 0], [0.9, 1.0, 0]], 0.3, 6));
  const f = wavingFlag(0.8, 0.5); f.position.set(0.6, 6.7, 0); f.rotation.y = Math.PI; g.add(f);
  g.add(new THREE.LineSegments(new THREE.BufferGeometry().setFromPoints([
    new THREE.Vector3(0.6, 5.6, 0), new THREE.Vector3(0.4, top(0.4), 1.05), new THREE.Vector3(0.6, 5.6, 0), new THREE.Vector3(0.4, top(0.4), -1.05),
    new THREE.Vector3(0.6, 6.4, 0), new THREE.Vector3(-3.2, 1.0, 0)]), new THREE.LineBasicMaterial({ color: 0x3b2c1d })));
  for (const s of [1, -1]) { const c = cyl(0.06, 0.08, 0.45, W.iron, 8, -0.6, 0.85, s * 0.9); c.rotation.x = Math.PI / 2; g.add(c); g.add(box(0.36, 0.22, 0.3, W.dark, -0.6, 0.72, s * 0.7)); muzzleMark(g, -0.6, 0.85, s * 1.13, -s * Math.PI / 2, s); }
  const tiller = box(1.0, 0.05, 0.05, W.dark, -2.8, 0.85, 0); tiller.rotation.z = 0.15; g.add(tiller);
  g.add(box(0.35, 1.0, 0.06, W.dark, -3.25, 0.1, 0));
  for (const [x, z] of [[1.6, 0.4], [1.95, 0.2]]) { const b = createBarrel(); b.position.set(x, 0.6, z); g.add(b); }
  g.userData.name = 'Schaluppe';
  g.userData.update = shipMotion(g, { roll: 0.04, pitch: 0.03, bob: 0.05, fr: 1.0, fp: 0.7, fb: 1.3, bow: H.xB, stern: H.xS, hw: halfW(0) });
  bake(g);
  return collectUpdates(g);
}

// Ruderboot mit Ruderer: Riemen tauchen ein, ziehen durch, heben aus; der Ruderer legt sich in jeden Schlag
export function createRowboat() {
  const b = rowboat(rng(3)); b.remove(b.children.at(-1)); b.userData.name = 'Ruderboot';
  const oars = [1, -1].map(s => {
    const o = new THREE.Group(); o.position.set(0.05, 0.34, s * 0.44); b.add(o);
    o.add(box(0.04, 0.04, 1.5, W.pale, 0, 0, s * 0.45)); o.add(box(0.03, 0.16, 0.32, W.pale, 0, 0, s * 1.2));
    return [o, s];
  });
  const man = createPirate(4); man.position.set(0.4, -0.19, 0); man.rotation.y = Math.PI; b.add(man);
  const { legs, knees, arms, rig, head } = man.userData.parts;
  legs.forEach(l => { l.rotation.z = 1.45; }); knees.forEach(k => { k.rotation.z = -1.5; });
  b.userData.update = t => {
    const ph = t * 2.6, c = Math.cos(ph), dip = Math.sin(ph);
    oars.forEach(([o, s]) => { o.rotation.y = s * 0.5 * c; o.rotation.x = s * (0.12 + 0.16 * dip); });
    rig.rotation.z = -0.3 * c; arms.forEach(a => { a.rotation.z = 1.0 + 0.45 * c; a.rotation.x = 0; });
    head.rotation.z = 0.15 * c;
    b.rotation.z = Math.sin(t * 1.2) * 0.025 + Math.max(0, -dip) * 0.015; b.position.y = Math.sin(t * 1.5) * 0.02;
  };
  return b;
}

/* ---------- Ruderboot ---------- */

// Rumpf außen: blaugrüner Farbgang oben, Planken darunter. Innen eine Holzauskleidung, deren Boden (Bodenbretter)
// über der Wasserlinie liegt – so steht im Boot kein Wasser, auch wenn es im Meer schwimmt.
export function rowboat(r) {
  const FLOOR = 0.07, IX = 0.96, IZ = 0.88;
  const H = makeHull({ L: 2.4, W: 0.5, D: 0.3, deck: 0.28, bowRise: 0.12, sternRise: 0.08, transom: 0.7, nS: 16, nP: 8,
    color: (c, x, y) => c.set(y > 0.19 ? 0x3c6f6a : y > 0.15 ? 0x2a4a46 : Math.floor((y + 1) / 0.1) % 2 ? 0x8a5a33 : 0x7a4e2c) });
  const body = new THREE.Group(); body.add(H.mesh);
  // Innenauskleidung: Rumpfgeometrie nach innen versetzt, alles unter FLOOR wird zum ebenen Bodenbelag
  const lin = H.mesh.geometry.clone(), P = lin.attributes.position, C = lin.attributes.color, c = new THREE.Color();
  for (let i = 0; i < P.count; i++) P.setXYZ(i, P.getX(i) * IX, Math.max(FLOOR, P.getY(i)), P.getZ(i) * IZ);
  for (let i = 0; i < P.count; i += 3) {
    const x = (P.getX(i) + P.getX(i + 1) + P.getX(i + 2)) / 3, y = (P.getY(i) + P.getY(i + 1) + P.getY(i + 2)) / 3, z = (P.getZ(i) + P.getZ(i + 1) + P.getZ(i + 2)) / 3;
    if (y < FLOOR + 0.002) c.set(Math.floor((z + 1) / 0.075) % 2 ? 0x9a7048 : 0x8a6240);                   // Bodenbretter längs
    else c.set(Math.floor((y + 1) / 0.055) % 2 ? 0xa87b4c : 0x956a40);                                       // Innenplanken
    c.multiplyScalar(0.94 + ((Math.sin(x * 37.1 + z * 11.3) + 1) * 0.04));
    for (let k = 0; k < 3; k++) C.setXYZ(i + k, c.r, c.g, c.b);
  }
  lin.computeVertexNormals();
  const lining = new THREE.Mesh(lin, vcMat({ side: THREE.DoubleSide })); lining.castShadow = lining.receiveShadow = true; body.add(lining);
  // Höhe und Breite der Innenwand an einer Stelle
  const zIn = (x, y) => H.zAt(x / IX, y) * IZ, topIn = x => H.top(x / IX);
  // Dollbord: Leiste über der Fuge von Außenhaut und Auskleidung
  const n = 16;
  for (const sd of [1, -1]) for (let i = 0; i < n; i++) {
    const x0 = -1.12 + i / n * 2.24, x1 = -1.12 + (i + 1) / n * 2.24;
    const a = new THREE.Vector3(x0, H.top(x0) + 0.012, sd * (H.zAt(x0, H.top(x0)) + zIn(x0, topIn(x0))) / 2);
    const b2 = new THREE.Vector3(x1, H.top(x1) + 0.012, sd * (H.zAt(x1, H.top(x1)) + zIn(x1, topIn(x1))) / 2);
    const rail = box(a.distanceTo(b2) + 0.01, 0.03, 0.05, W.dark); rail.position.copy(a).lerp(b2, 0.5);
    rail.rotation.y = -Math.atan2(b2.z - a.z, b2.x - a.x); rail.rotation.z = Math.atan2(b2.y - a.y, Math.hypot(b2.x - a.x, b2.z - a.z)); body.add(rail);
  }
  // Spanten: gebogene Rippen an der Innenwand, quer über den Boden verbunden
  for (const x of [-0.75, -0.45, -0.15, 0.15, 0.45, 0.72]) {
    const w = zIn(x, FLOOR + 0.01);
    body.add(box(0.035, 0.016, w * 2, W.mid, x, FLOOR + 0.008, 0));
    for (const sd of [1, -1]) {
      const pts = [0, 0.35, 0.7, 1].map(t => { const y = FLOOR + t * (topIn(x) - FLOOR - 0.01); return new THREE.Vector3(x, y, sd * (zIn(x, y) - 0.012)); });
      for (let k = 0; k < pts.length - 1; k++) {
        const a = pts[k], b2 = pts[k + 1], rib = box(0.035, a.distanceTo(b2) + 0.01, 0.022, W.mid);
        rib.position.copy(a).lerp(b2, 0.5); rib.rotation.x = -Math.atan2(b2.z - a.z, b2.y - a.y); body.add(rib);
      }
    }
  }
  // Ruderbänke (Duchten) mit Knie-Stützen, Heckbank, Bugbrett
  for (const [x, y] of [[-0.42, 0.2], [0.4, 0.2]]) {
    const w = zIn(x, y + 0.02) * 2; body.add(box(0.15, 0.03, w, W.pale, x, y, 0));
    for (const sd of [1, -1]) body.add(box(0.03, y - FLOOR, 0.03, W.mid, x, (y + FLOOR) / 2, sd * w * 0.3));
  }
  { const x = -0.95, y = 0.21, w = zIn(x, y) * 2; body.add(box(0.22, 0.03, w, W.pale, x, y, 0)); }
  { const x = 0.95, y = 0.24, w = zIn(x, y) * 2; body.add(box(0.12, 0.03, w, W.pale, x, y, 0)); }
  // Dollen für die Riemen
  for (const sd of [1, -1]) for (const x of [0.05]) body.add(box(0.02, 0.06, 0.02, W.iron, x, H.top(x) + 0.05, sd * zIn(x, H.top(x))));
  bake(body);
  const g = new THREE.Group(); g.add(body);
  const oar = box(1.8, 0.04, 0.07, W.pale, 0.1, FLOOR + 0.04, 0.12); oar.rotation.y = 0.12; g.add(oar);
  return g;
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
  const pTop = createPalm(5, 3.2); pTop.position.set(-1.4, 5.3, -2.8); pTop.scale.setScalar(0.7); g.add(pTop);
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
  for (const [x, z, s] of [[4.5, 2.5, 11], [-4.6, 1.8, 12], [-3.2, 4.4, 13], [1.4, 4.8, 14]]) { const p = createPalm(s, 4.2 + (s % 3) * 0.6); p.position.set(x, 0.75 - (Math.hypot(x, z) > 5 ? 0.25 : 0), z); p.scale.setScalar(0.72); g.add(p); }
  const chest = createChest(); chest.scale.setScalar(1.2); chest.position.set(-0.6, 0.85, 1.5); chest.rotation.y = 0.3; g.add(chest);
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
  bake(g);
  return collectUpdates(g);
}

