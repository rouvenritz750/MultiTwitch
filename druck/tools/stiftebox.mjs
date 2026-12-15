// Erzeugt die Beispiel-STL-Dateien für das Projekt „Stiftebox mit Deckel“.
// Aufruf (aus dem Ordner druck/):   node tools/stiftebox.mjs
// Schreibt binäre STL-Dateien nach projekte/stiftebox/ und prüft vorher,
// dass jedes Netz geschlossen (jede Kante genau zweimal, gegenläufig) und richtig orientiert ist.
// Alle Maße in Millimetern, Z zeigt nach oben (Druckrichtung).

import { writeFileSync, mkdirSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const OUT = join(dirname(fileURLToPath(import.meta.url)), '..', 'projekte', 'stiftebox');

// ---------- Maße ----------
const B = 70;        // Außenbreite/-tiefe der Box
const R = 7;         // Eckenradius außen
const H = 95;        // Höhe Korpus
const WAND = 2;      // Wandstärke Korpus
const BODEN = 2;     // Bodenstärke Korpus
const SPIEL = 0.25;  // Spiel zwischen Deckelrand und Innenwand
const PLATTE = 2.4;  // Stärke Deckelplatte
const RAND = 1.6;    // Wandstärke Deckelrand
const RAND_H = 6;    // Höhe Deckelrand
const FUSS_D = 12;   // Durchmesser Fuß-Pads
const FUSS_H = 2;    // Höhe Fuß-Pads
const SEG = 10;      // Segmente pro Ecke (Viertelkreis)

// ---------- Konturen ----------
// Abgerundetes Rechteck mit Mittelpunkt 0/0, um `inset` nach innen versetzt (Radius schrumpft mit).
// Gegen den Uhrzeigersinn, immer gleich viele Punkte -> Konturen lassen sich direkt verbinden.
function roundRect(w, d, r, inset) {
  const hw = w / 2 - inset, hd = d / 2 - inset, rr = Math.max(r - inset, 0.5);
  const cx = hw - rr, cy = hd - rr;
  const pts = [];
  const corners = [[cx, cy, 0], [-cx, cy, 90], [-cx, -cy, 180], [cx, -cy, 270]];
  for (const [x, y, a0] of corners) {
    for (let i = 0; i <= SEG; i++) {
      const a = (a0 + (90 * i) / SEG) * Math.PI / 180;
      pts.push([x + rr * Math.cos(a), y + rr * Math.sin(a)]);
    }
  }
  return pts;
}
function circle(dia, inset, n = 4 * (SEG + 1)) {
  const r = dia / 2 - inset, pts = [];
  for (let i = 0; i < n; i++) { const a = (i / n) * Math.PI * 2; pts.push([r * Math.cos(a), r * Math.sin(a)]); }
  return pts;
}

// ---------- Profil-Körper ----------
// profile: Liste von [inset, z]. Der Körper entsteht, indem Kontur(inset) auf Höhe z der Reihe nach
// verbunden wird: unten Deckel (nach unten), dann Wände/Ringe, oben Deckel (nach oben).
// So entstehen Becher, Deckel mit Rand usw. als ein einziges geschlossenes Netz.
function profileSolid(contourAt, profile) {
  const tris = [];
  const rings = profile.map(([inset, z]) => contourAt(inset).map(([x, y]) => [x, y, z]));
  const n = rings[0].length;
  const centroid = (ring) => ring.reduce((a, p) => [a[0] + p[0] / n, a[1] + p[1] / n, p[2]], [0, 0, 0]);
  // Unterer Deckel: Blick von unten -> im Uhrzeigersinn von oben gesehen
  const first = rings[0], c0 = centroid(first);
  for (let i = 0; i < n; i++) tris.push([c0, first[(i + 1) % n], first[i]]);
  // Mantelflächen
  for (let k = 0; k < rings.length - 1; k++) {
    const a = rings[k], b = rings[k + 1];
    for (let i = 0; i < n; i++) {
      const j = (i + 1) % n;
      tris.push([a[i], a[j], b[j]]);
      tris.push([a[i], b[j], b[i]]);
    }
  }
  // Oberer Deckel
  const last = rings[rings.length - 1], c1 = centroid(last);
  for (let i = 0; i < n; i++) tris.push([c1, last[i], last[(i + 1) % n]]);
  return tris;
}

// ---------- Prüfung ----------
function check(name, tris) {
  const key = (p) => p.map((v) => v.toFixed(5)).join(',');
  const directed = new Map();
  let vol = 0;
  for (const [a, b, c] of tris) {
    for (const [p, q] of [[a, b], [b, c], [c, a]]) {
      const k = key(p) + '>' + key(q);
      directed.set(k, (directed.get(k) || 0) + 1);
    }
    vol += (a[0] * (b[1] * c[2] - b[2] * c[1]) - a[1] * (b[0] * c[2] - b[2] * c[0]) + a[2] * (b[0] * c[1] - b[1] * c[0])) / 6;
  }
  for (const [k, cnt] of directed) {
    const [p, q] = k.split('>');
    if (cnt !== 1 || directed.get(q + '>' + p) !== 1) throw new Error(`${name}: Netz nicht geschlossen/manifold an Kante ${k}`);
  }
  if (vol <= 0) throw new Error(`${name}: Normalen zeigen nach innen (Volumen ${vol})`);
  return vol;
}

// ---------- Binäre STL ----------
function writeStl(file, name, tris) {
  const buf = Buffer.alloc(84 + tris.length * 50);
  buf.write(`${name} - erzeugt mit druck/tools/stiftebox.mjs`.slice(0, 80), 0, 'ascii');
  buf.writeUInt32LE(tris.length, 80);
  let o = 84;
  for (const [a, b, c] of tris) {
    const u = [b[0] - a[0], b[1] - a[1], b[2] - a[2]], v = [c[0] - a[0], c[1] - a[1], c[2] - a[2]];
    let nx = u[1] * v[2] - u[2] * v[1], ny = u[2] * v[0] - u[0] * v[2], nz = u[0] * v[1] - u[1] * v[0];
    const l = Math.hypot(nx, ny, nz) || 1;
    for (const f of [nx / l, ny / l, nz / l, ...a, ...b, ...c]) { buf.writeFloatLE(f, o); o += 4; }
    buf.writeUInt16LE(0, o); o += 2;
  }
  writeFileSync(file, buf);
}

// ---------- Teile ----------
const box = (inset) => roundRect(B, B, R, inset);
const innen = WAND + SPIEL; // Deckelrand beginnt hier (Versatz von außen)

const teile = {
  // Offener Becher: Boden, Außenwand, Oberkante, Innenwand, Innenboden
  'korpus.stl': profileSolid(box, [[0, 0], [0, H], [WAND, H], [WAND, BODEN]]),
  // Deckel liegt beim Drucken mit der Platte auf dem Bett, der Rand zeigt nach oben
  'deckel.stl': profileSolid(box, [
    [0, 0], [0, PLATTE], [innen, PLATTE], [innen, PLATTE + RAND_H],
    [innen + RAND, PLATTE + RAND_H], [innen + RAND, PLATTE],
  ]),
  // Rutschfester Fuß mit kleiner Fase oben
  'fuss.stl': profileSolid((inset) => circle(FUSS_D, inset), [[0, 0], [0, FUSS_H - 0.4], [0.4, FUSS_H]]),
};

mkdirSync(OUT, { recursive: true });
for (const [file, tris] of Object.entries(teile)) {
  const vol = check(file, tris);
  writeStl(join(OUT, file), file.replace('.stl', ''), tris);
  console.log(`${file}: ${tris.length} Dreiecke, Volumen ${(vol / 1000).toFixed(1)} cm³`);
}
