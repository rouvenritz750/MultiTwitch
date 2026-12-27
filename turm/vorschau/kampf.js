// Grenzwacht – Kampf-Szene: Schützen, Orks, Pfeile und Effekte zusammen (Prüfstand und Vorstufe der Demo).
//
// URL: ?ansicht=spiel|schuetze1..3|seite|tor|folgen  &tempo=1|2|4|0.15  &pause=1  &feuer=1  &saat=7  &gegner=14 (gleichzeitig)
//      &leben=100  &dichte=1 (Abstand der Gruppen)  &torfest=1 (Tor hält ewig)  &qualitaet=hoch|mittel|niedrig  &schatten=0
//      &voll=1 (hohe Modelle statt der Spielfassung)  &fassung=nah|fern (Umschalten nach Bildhöhe abschalten)
//      &stoff=0 (ohne Nachschwingen)  &werte=1  &bild=1 (ohne Bedienung)
//      &hand=1 (läuft nicht von selbst, nur über window.KAMPF.schritt / zeichne)
// Einheiten: 1 Einheit = 2 m, Figuren in Metern mit 0,5 skaliert (schnittstelle_kampf.md).
import * as THREE from 'three';
import { OrbitControls } from '../../vendor/three/addons/controls/OrbitControls.js';
import { ladeGlb, teilGeometrie } from '../glb.js';
import { ladeBausatz, neueFigur } from '../animation/skelett.js';
import { Spieler } from '../animation/spieler.js';
import { erzeugeNachschwingen } from '../animation/nachschwingen.js';
import { CLIPS as MENSCH } from '../animation/clips-mensch.js';
import * as ORK from '../animation/clips-ork.js';
import { erzeugeProjektile } from '../projektile/projektile.js';
import { erzeugeEffekte } from '../projektile/effekte.js';

const V = THREE.Vector3, Q = THREE.Quaternion, M = 0.5, GRAD = Math.PI / 180;
const { clamp, lerp, smoothstep } = THREE.MathUtils;
const params = new URLSearchParams(location.search), wert = (n, d) => params.has(n) ? +params.get(n) : d, el = id => document.getElementById(id);
const bildmodus = params.get('bild') === '1', handbetrieb = params.get('hand') === '1';
if (bildmodus) document.body.classList.add('bild');
let saat = wert('saat', 7) * 7919 + 13;
const zufall = () => { saat = (saat + 0x6D2B79F5) | 0; let t = Math.imul(saat ^ (saat >>> 15), 1 | saat); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
const zw = (a, b) => a + (b - a) * zufall();
const winkel = a => Math.atan2(Math.sin(a), Math.cos(a));

/* ================= Bild und Licht ================= */
const qualitaet = params.get('qualitaet') || 'hoch';
const renderer = new THREE.WebGLRenderer({ antialias: true, preserveDrawingBuffer: bildmodus || handbetrieb });
renderer.setPixelRatio(Math.min(2, devicePixelRatio)); renderer.setSize(innerWidth, innerHeight);
renderer.outputColorSpace = THREE.SRGBColorSpace; renderer.toneMapping = THREE.ACESFilmicToneMapping; renderer.toneMappingExposure = 1.05;
renderer.shadowMap.enabled = params.get('schatten') !== '0'; renderer.shadowMap.type = THREE.PCFShadowMap;
document.body.prepend(renderer.domElement);
const szene = new THREE.Scene(); szene.background = new THREE.Color(0xa9bac4); szene.fog = new THREE.Fog(0xa9bac4, 26, 62);
{ // schlichtes Umgebungslicht: heller Himmel, dunkler Boden, warme Sonnenseite
  const u = new THREE.Scene(), g = new THREE.SphereGeometry(10, 24, 16), p = g.attributes.position, c = new Float32Array(p.count * 3), f = new THREE.Color(), n = new V();
  for (let i = 0; i < p.count; i++) { n.fromBufferAttribute(p, i).normalize(); f.setHex(0x4a4634).lerp(new THREE.Color(0xb8cbdc), smoothstep(n.y, -0.15, 0.1)).lerp(new THREE.Color(0x7fa3c8), smoothstep(n.y, 0.2, 0.9)); const s = Math.pow(Math.max(0, n.dot(new V(0.5, 0.62, 0.6).normalize())), 24); c.set([f.r + s * 3, f.g + s * 2.6, f.b + s * 2], i * 3); }
  g.setAttribute('color', new THREE.BufferAttribute(c, 3)); u.add(new THREE.Mesh(g, new THREE.MeshBasicMaterial({ vertexColors: true, side: THREE.BackSide, toneMapped: false })));
  const pm = new THREE.PMREMGenerator(renderer); szene.environment = pm.fromScene(u, 0.03).texture; szene.environmentIntensity = 0.65; pm.dispose(); g.dispose();
}
const sonne = new THREE.DirectionalLight(0xfff0d8, 2.7); sonne.position.set(9, 15, 8); sonne.castShadow = true;
sonne.shadow.mapSize.set(2048, 2048); Object.assign(sonne.shadow.camera, { left: -11, right: 11, top: 11, bottom: -11, near: 1, far: 42 }); sonne.shadow.bias = -0.0006; sonne.shadow.normalBias = 0.018;
sonne.target.position.set(0, 0, -2); szene.add(sonne, sonne.target, new THREE.HemisphereLight(0xcfe0f0, 0x5b5138, 0.55));

/* ================= Gelände, Weg ================= */
const gitter = (x, z) => { const h = (a, b) => { const s = Math.sin(a * 127.1 + b * 311.7) * 43758.5453; return s - Math.floor(s); }, i = Math.floor(x), j = Math.floor(z), w = t => t * t * (3 - 2 * t), u = w(x - i), v = w(z - j); return (h(i, j) * (1 - u) + h(i + 1, j) * u) * (1 - v) + (h(i, j + 1) * (1 - u) + h(i + 1, j + 1) * u) * v; };
const wolke = (x, z) => gitter(x, z) * 0.55 + gitter(x * 2.1 + 9, z * 2.1) * 0.28 + gitter(x * 4.3, z * 4.3 + 5) * 0.17;
const kurve = new THREE.CatmullRomCurve3([[-5.5, -21], [-4.6, -17.5], [-1, -14.8], [3.4, -13], [5.2, -9.8], [3.2, -6.8], [-1, -5.6], [-4, -3.6], [-4.2, -0.6], [-1.6, 1.3], [1.8, 2.3], [3.4, 4.6], [3.4, 7.4]].map(([x, z]) => new V(x, 0, z)), false, 'centripetal');
// Wegpunkte in genau gleichen Abständen: Kurve fein abtasten und nach der echten Länge neu einteilen. WR: Laufrichtung (Winkel wie
// bei den Figuren, 0 = +Z), WB: Biegung (Richtungsänderung je Einheit, + = nach links)
const WN = 900, [WX, WZ, WR, WB] = Array.from({ length: 4 }, () => new Float32Array(WN + 1));
const WL = (() => {
  const n = 12000, p = Array.from({ length: n + 1 }, (_, i) => kurve.getPoint(i / n)), l = new Float64Array(n + 1), nah = (i, d) => clamp(i + d, 0, WN);
  for (let i = 1; i <= n; i++) l[i] = l[i - 1] + p[i].distanceTo(p[i - 1]);
  for (let i = 0, k = 1; i <= WN; i++) { const s = l[n] * i / WN; while (k < n && l[k] < s) k++; const u = (s - l[k - 1]) / (l[k] - l[k - 1]); WX[i] = lerp(p[k - 1].x, p[k].x, u); WZ[i] = lerp(p[k - 1].z, p[k].z, u); }
  for (let i = 0; i <= WN; i++) { const a = nah(i, -6), b = nah(i, 6); WR[i] = Math.atan2(WX[b] - WX[a], WZ[b] - WZ[a]); if (i) WR[i] = WR[i - 1] + winkel(WR[i] - WR[i - 1]); }
  for (let i = 0; i <= WN; i++) { const a = nah(i, -1), b = nah(i, 1); WB[i] = (WR[b] - WR[a]) / (b - a) / (l[n] / WN); }
  return l[n];
})();
// Punkt des Weges bei Strecke s (Einheiten) mit Versatz quer (+ = in Laufrichtung links), stetig in s. dehnung: so viel länger (> 1)
// oder kürzer ist die Bahn neben der Mitte; wer außen läuft, kommt auf der Mittellinie langsamer voran. So bleibt das Lauftempo überall gleich.
function wegPunkt(s, quer, aus) {
  const t = clamp(s / WL, 0, 1) * WN, i = Math.min(WN - 1, Math.floor(t)), u = t - i, r = lerp(WR[i], WR[i + 1], u), dx = Math.sin(r), dz = Math.cos(r);
  aus.x = lerp(WX[i], WX[i + 1], u) + dz * quer; aus.z = lerp(WZ[i], WZ[i + 1], u) - dx * quer; aus.dx = dx; aus.dz = dz; aus.dehnung = clamp(1 - lerp(WB[i], WB[i + 1], u) * quer, 0.45, 1.8); return aus;
}
const TOR = { x: 3.4, z: 7.75 }, TURM = { x: -0.6, z: 5.0, b: 3.5, t: 1.7, h: 1.5 };
const wegHoehe = s => 1.5 * (1 - smoothstep(s, 1, 17)) + 0.32 * Math.exp(-(((s - 25) / 1.9) ** 2));      // Gefälle hinten, eine Kuppe vor der Kehre
const BN = 220, BG = 44, hoehen = new Float32Array((BN + 1) ** 2), abstand = new Float32Array((BN + 1) ** 2), BZ = -5;
for (let j = 0; j <= BN; j++) for (let i = 0; i <= BN; i++) {
  const x = (i / BN - 0.5) * BG, z = (j / BN - 0.5) * BG + BZ, k = j * (BN + 1) + i; let d = 1e9, b = 0;
  for (let n = 0; n <= WN; n += 5) { const e = (WX[n] - x) ** 2 + (WZ[n] - z) ** 2; if (e < d) { d = e; b = n; } }
  d = Math.sqrt(d); abstand[k] = d;
  const eben = 1 - smoothstep(Math.max(Math.abs(x - 1), Math.abs(z - 6) * 1.3), 4.5, 7), frei = smoothstep(d, 0.8, 3) * (1 - eben);
  hoehen[k] = wegHoehe(b / WN * WL) * (1 - 0.5 * smoothstep(d, 2, 8)) + frei * ((wolke(x * 0.3 + 20, z * 0.3 + 20) - 0.42) * 1.5 + smoothstep(d, 5, 15) * 1.2) + (wolke(x * 1.7, z * 1.7) - 0.5) * 0.05;
}
function rasterWert(feld, x, z) {
  const a = clamp((x / BG + 0.5) * BN, 0, BN - 1e-3), b = clamp(((z - BZ) / BG + 0.5) * BN, 0, BN - 1e-3), i = Math.floor(a), j = Math.floor(b), u = a - i, v = b - j, n = j * (BN + 1) + i;
  const h00 = feld[n], h10 = feld[n + 1], h01 = feld[n + BN + 1], h11 = feld[n + BN + 2];
  return u + v <= 1 ? h00 + (h10 - h00) * u + (h01 - h00) * v : h11 + (h01 - h11) * (1 - u) + (h10 - h11) * (1 - v);
}
const bodenHoehe = (x, z) => rasterWert(hoehen, x, z);                       // genau das gezeichnete Dreiecksnetz
const FB = { gras: new THREE.Color(0x59662f), gras2: new THREE.Color(0x7c7a42), erde: new THREE.Color(0x8b7452), erde2: new THREE.Color(0x685238) };
function bodenTon(x, z, q) {
  const w = 1 - smoothstep(rasterWert(abstand, x, z) + (wolke(x * 2, z * 2) - 0.5) * 0.7, 0.62, 1.15);
  return q.copy(FB.gras).lerp(FB.gras2, wolke(x * 0.8 + 3, z * 0.8)).lerp(_erde.copy(FB.erde2).lerp(FB.erde, wolke(x * 1.5, z * 1.5 + 7)), Math.max(w, smoothstep(wolke(x * 0.9 + 40, z * 0.9), 0.62, 0.74) * 0.7));
}
const _erde = new THREE.Color(), _ton = new THREE.Color(), bodenFarbe = (x, z) => bodenTon(x, z, _ton);
{
  const g = new THREE.PlaneGeometry(BG, BG, BN, BN).rotateX(-Math.PI / 2).translate(0, 0, BZ), p = g.attributes.position, c = new Float32Array(p.count * 3), q = new THREE.Color();
  for (let i = 0; i < p.count; i++) { p.setY(i, hoehen[i]); bodenTon(p.getX(i), p.getZ(i), q); c.set([q.r, q.g, q.b], i * 3); }
  g.setAttribute('color', new THREE.BufferAttribute(c, 3)); g.computeVertexNormals(); g.computeBoundingSphere();
  const n = 256, d = new Uint8Array(n * n * 4), per = (x, y, f) => { const a = x / n * f, b = y / n * f, s = x / n, t = y / n; return (gitter(a, b) * (1 - s) + gitter(a - f, b) * s) * (1 - t) + (gitter(a, b - f) * (1 - s) + gitter(a - f, b - f) * s) * t; };
  for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) { const v = 0.62 + 0.38 * (per(x, y, 12) * 0.35 + per(x, y, 34) * 0.35 + per(x, y, 90) * 0.5), k = (y * n + x) * 4; d[k] = d[k + 1] = d[k + 2] = Math.min(255, v * 255); d[k + 3] = 255; }
  const t = new THREE.DataTexture(d, n, n); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.repeat.set(28, 28); t.magFilter = THREE.LinearFilter; t.minFilter = THREE.LinearMipmapLinearFilter; t.generateMipmaps = true; t.anisotropy = 8; t.colorSpace = THREE.SRGBColorSpace; t.needsUpdate = true;
  const m = new THREE.Mesh(g, new THREE.MeshStandardMaterial({ vertexColors: true, map: t, roughness: 0.97 })); m.receiveShadow = true; m.name = 'boden'; szene.add(m);
}

/* ================= Bühne: Schützenstand, Tor, Zaun, Bäume (vorläufig, wird später eigens gebaut) ================= */
const vc = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.92 });
// Holz aus gemischten Balken in einem Netz
function balken(liste) {
  const pos = [], nor = [], far = [], f = new THREE.Color();
  for (const [b, h, t, x, y, z, rx = 0, ry = 0, rz = 0, farbe = 0x6d4d2e] of liste) {
    const g = new THREE.BoxGeometry(b, h, t).toNonIndexed().applyMatrix4(new THREE.Matrix4().makeRotationFromEuler(new THREE.Euler(rx, ry, rz)).setPosition(x, y, z));
    f.setHex(farbe).multiplyScalar(0.82 + 0.36 * gitter(x * 7.3 + b * 3, z * 5.1 + y * 9)); pos.push(...g.attributes.position.array); nor.push(...g.attributes.normal.array); for (let i = 0; i < g.attributes.position.count; i++) far.push(f.r, f.g, f.b);
  }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3)); g.setAttribute('color', new THREE.Float32BufferAttribute(far, 3));
  const m = new THREE.Mesh(g, vc); m.castShadow = m.receiveShadow = true; m.name = 'buehne'; return m;
}
const DECK = Math.max(...[-1, 0, 1].flatMap(a => [-1, 0, 1].map(b => bodenHoehe(TURM.x + a * TURM.b / 2, TURM.z + b * TURM.t / 2)))) + TURM.h;
{
  const l = [], { x: X, z: Z, b: B, t: T } = TURM, pf = 0x59402a, pl = 0x80603c;
  for (let i = 0; i < 17; i++) l.push([B / 17 - 0.012, 0.06, T + 0.16 + 0.05 * gitter(i * 3.3, 1), X - B / 2 + (i + 0.5) * B / 17, DECK - 0.03 - 0.008 * gitter(i, 7), Z, 0, 0, 0, pl]);
  for (const a of [-1, 0, 1]) for (const b of [-1, 1]) { const x = X + a * (B / 2 - 0.1), z = Z + b * (T / 2 - 0.1), y = bodenHoehe(x, z) - 0.2; l.push([0.15, DECK - 0.06 - y, 0.15, x, (DECK - 0.06 + y) / 2, z, 0, 0, 0, pf]); }
  for (const b of [-1, 1]) { l.push([B + 0.1, 0.12, 0.12, X, DECK - 0.12, Z + b * (T / 2 - 0.1), 0, 0, 0, pf]); for (const a of [-1, 1]) l.push([1.75, 0.08, 0.06, X + a * (B / 4 - 0.05), DECK - 0.8, Z + b * (T / 2 - 0.1), 0, 0, a * b * 0.6, pf]); }
  l.push([B, 0.07, 0.08, X, DECK + 0.035, Z - T / 2 - 0.03, 0, 0, 0, pf]);           // niedrige Kante vorn, damit steile Schüsse frei sind
  for (const a of [-1, 1]) { l.push([0.06, 0.06, T, X + a * (B / 2), DECK + 0.42, Z, 0, 0, 0, pf]); for (const b of [-1, 0, 1]) l.push([0.07, 0.48, 0.07, X + a * (B / 2), DECK + 0.21, Z + b * (T / 2 - 0.05), 0, 0, 0, pf]); }
  l.push([B, 0.06, 0.06, X, DECK + 0.42, Z + T / 2, 0, 0, 0, pf]);
  szene.add(balken(l));
}
const torH = bodenHoehe(TOR.x, TOR.z), torflug = new THREE.Group(); torflug.position.set(TOR.x, torH, TOR.z); szene.add(torflug);
{
  const pf = 0x4c3825, pl = 0x755636, ei = 0x33353a, l = [], w = [];
  // niedrig und ohne Sturz, sonst verdeckt das Tor aus der Spielkamera die Orks, die darauf einschlagen
  for (let i = 0; i < 9; i++) l.push([0.225, 0.95 + 0.05 * gitter(i, 3), 0.09, -0.92 + i * 0.23, 0.46, 0, 0, 0, 0, pl]);
  for (const y of [0.24, 0.74]) l.push([2.06, 0.13, 0.05, 0, y, -0.07, 0, 0, 0, pf], [2.06, 0.035, 0.012, 0, y, -0.1, 0, 0, 0, ei]);
  torflug.add(balken(l));
  for (const a of [-1, 1]) w.push([0.3, 1.5, 0.3, TOR.x + a * 1.18, torH + 0.6, TOR.z, 0, 0, 0, pf]);
  // Palisade links und rechts
  for (let x = -7.5; x < 9.5; x += 0.24) { if (Math.abs(x - TOR.x) < 1.35) continue; const h = 0.95 + 0.14 * gitter(x * 5, 2), y = bodenHoehe(x, TOR.z); w.push([0.225, h + 0.3, 0.2, x, y + h / 2 - 0.15, TOR.z, 0, 0.3 * (gitter(x * 9, 4) - 0.5), 0.05 * (gitter(x * 3, 9) - 0.5), pl]); }
  szene.add(balken(w));
}
async function natur() {
  const [b, s] = await Promise.all(['natur_baeume', 'natur_steine'].map(n => ladeGlb(`../modelle/${n}.glb`)));
  const setze = (glb, name, liste) => { const im = new THREE.InstancedMesh(teilGeometrie(glb.teile[name]), vc, liste.length), D = new THREE.Object3D(); liste.forEach(([x, z, g], i) => { D.position.set(x, bodenHoehe(x, z) - 0.05, z); D.rotation.y = x * 7 + z; D.scale.setScalar(g); D.updateMatrix(); im.setMatrixAt(i, D.matrix); }); im.castShadow = im.receiveShadow = true; im.computeBoundingSphere(); szene.add(im); };
  const nadel = [[], [], []], fels = [[], []];
  for (let k = 0; k < 900 && nadel[0].length + nadel[1].length + nadel[2].length < 70; k++) { const x = (gitter(k * 3.7, 11) - 0.5) * 40, z = -26 + gitter(k * 5.3, 23) * 32, d = rasterWert(abstand, x, z); if (d < 3.6 + gitter(k, 31) * 3 || (z > 1 && Math.abs(x) < 9)) continue; nadel[k % 3].push([x, z, 0.85 + gitter(k, 5) * 0.75]); }
  nadel.forEach((l, i) => l.length && setze(b, 'nadel' + (i + 1), l));
  for (let k = 0; k < 200 && fels[0].length + fels[1].length < 16; k++) { const x = (gitter(k * 2.9, 71) - 0.5) * 22, z = -20 + gitter(k * 4.1, 53) * 24, d = rasterWert(abstand, x, z); if (d > 1.5 && d < 5) fels[k % 2].push([x, z, 0.18 + gitter(k, 8) * 0.35]); }
  fels.forEach((l, i) => l.length && setze(s, ['fels1', 'fels2'][i], l));
  // Grasbüschel für Maßstab und Tiefe
  const hal = []; for (let i = 0; i < 9; i++) { const w = i * 2.4, r = 0.03 + 0.03 * (i % 3), x = Math.cos(w) * r, z = Math.sin(w) * r, h = 0.08 + 0.05 * ((i * 7) % 5) / 5, nx = Math.cos(w) * 0.05, nz = Math.sin(w) * 0.05, br = 0.006; hal.push(x - br * Math.sin(w), 0, z + br * Math.cos(w), x + br * Math.sin(w), 0, z - br * Math.cos(w), x + nx, h, z + nz); }
  for (let i = 0, n = hal.length; i < n; i += 9) hal.push(...hal.slice(i, i + 3), ...hal.slice(i + 6, i + 9), ...hal.slice(i + 3, i + 6));
  const hg = new THREE.BufferGeometry(); hg.setAttribute('position', new THREE.Float32BufferAttribute(hal, 3)); hg.setAttribute('normal', new THREE.Float32BufferAttribute(hal.map((_, i) => i % 3 === 1 ? 1 : 0), 3));
  const N = 2600, im = new THREE.InstancedMesh(hg, new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 1 }), N), D = new THREE.Object3D(), q = new THREE.Color(); let k = 0;
  for (let n = 0; k < N && n < 30000; n++) { const x = (gitter(n * 1.37, 3) - 0.5) * 30, z = -20 + gitter(n * 2.11, 9) * 30; if (rasterWert(abstand, x, z) < 1.1 || gitter(x * 0.9, z * 0.9) < 0.3) continue; D.position.set(x, bodenHoehe(x, z) - 0.005, z); D.rotation.y = n; D.scale.setScalar(0.5 + gitter(n, 77) * 0.7); D.updateMatrix(); im.setMatrixAt(k, D.matrix); im.setColorAt(k++, q.copy(FB.gras).lerp(FB.gras2, gitter(n, 41) * 0.9).multiplyScalar(1.15)); }
  im.count = k; im.receiveShadow = true; im.computeBoundingSphere(); szene.add(im);
}

/* ================= Figuren laden ================= */
const da = async u => (await fetch(u, { method: 'HEAD' }).catch(() => ({ ok: false }))).ok, fassung = {};
// Eine Figur in ihren Fassungen: { nah: Bausatz, fern: Bausatz | null }. nah ist die Spielfassung, ohne sie (oder mit ?voll=1) die hohe.
// Die Dateien <name>_spiel.glb und <name>_fern.glb enthalten Körper, Kleidung und Waffe in einem.
async function ladeFigur(basis, name, hoch) {
  const eine = g => ladeBausatz({ basis, koerper: g, gelenke: 'gelenke.json', waffe: g }), [spiel, fern] = await Promise.all(['spiel', 'fern'].map(a => da(`${basis}${name}_${a}.glb`)));
  const leicht = spiel && params.get('voll') !== '1'; fassung[name] = (leicht ? 'spiel' : 'hoch') + (fern ? '+fern' : '');
  const [n, f] = await Promise.all([leicht ? eine(`${name}_spiel.glb`) : ladeBausatz({ basis, gelenke: 'gelenke.json', ...hoch }), fern ? eine(`${name}_fern.glb`) : null]); return { nah: n, fern: f };
}
const ladeMensch = s => ladeFigur('../modelle/mensch/', 'mensch' + s, { koerper: 'koerper.glb', teile: [`haare${s}.glb`, `kleidung${s}.glb`], waffe: `waffe${s}.glb` });
// Schwert des Ork-Spähers in der Faust, Ruhepose in Metern (Ausgabe von modelle/ork/waffe_gen.py)
const ORKSCHWERT = { griff: new V(-0.6649, 0.8554, 0.4601), klinge: new V(0.336, 0.2843, 0.8979).normalize(), klingenlaenge: 0.548 };
async function ladeOrk(nr = 1) {
  const f = await ladeFigur('../modelle/ork/', 'ork' + nr, { koerper: 'koerper.glb', teile: [`haare${nr}.glb`, `kleidung${nr}.glb`], waffe: `waffe${nr}.glb` });
  Object.assign(f.nah.rig, ORKSCHWERT); ORK.messeHuelle(f.nah);
  // Der helle Schimmer (Sheen) der Menschen macht die dunkle Orkhaut grau; so passen Nah- und Fernfassung auch farblich zusammen
  for (const [n, staerke, farbe] of [['haut', 0.12, [0.5, 0.62, 0.38]], ['stoff', 0.12, [0.45, 0.42, 0.36]], ['stoff2', 0.12, [0.45, 0.42, 0.36]]]) { const m = f.nah.stoffe[n]; m.sheen = staerke; m.sheenColor.setRGB(...farbe); }
  return { ...f, clips: ORK.clipsFuer(f.nah.rig) };
}

/* ================= Nah- und Fernfassung an einem Skelett ================= */
// Beide Fassungen hängen an denselben Knochen. Umgeschaltet wird nur, welches Netz sichtbar ist: Haltung, steckende Pfeile und
// Trefferpunkt bleiben dabei, was sie sind. Die Fernfassung ist ein einziges Netz mit einem Stoff, also ein Zeichenaufruf.
const NAH_AB = 165, FERN_AB = 135, FIGURHOEHE = 1.8, nurFassung = params.get('fassung');      // Bildhöhe der Figur in Gerätepixeln; dazwischen bleibt es, wie es ist
// Alle Netze des Fern-Bausatzes in einem, Knochennummern auf das Skelett der Nahfassung umgeschrieben. Erst rufen, wenn das Nachschwingen
// der Nahfassung steht, denn das hängt noch Knochen an.
function fernGeometrie(nah, fern, mitStoff) {
  if (mitStoff) erzeugeNachschwingen(neueFigur(fern));                       // schreibt die Umhanggewichte der Fernfassung auf dieselben Schwungknochen
  const nr = fern.knochen.map(k => { for (let n = k.name; n; n = fern.knochen[fern.index[n]].eltern) if (nah.index[n] != null) return nah.index[n]; return 0; });
  const F = { position: 3, normal: 3, color: 3, pbr: 2, skinIndex: 4, skinWeight: 4 }, feld = Object.fromEntries(Object.keys(F).map(n => [n, []])), ix = []; let los = 0;
  for (const { klasse, geo } of fern.netze) for (const seite of klasse === 'stoff2' ? [1, -1] : [1]) {      // dünner Stoff: Rückseite als eigene Dreiecke
    for (const n in F) { const a = geo.attributes[n].array; for (let i = 0; i < a.length; i++) feld[n].push(n === 'skinIndex' ? nr[a[i]] : n === 'normal' ? a[i] * seite : a[i]); }
    const q = geo.index.array; for (let i = 0; i < q.length; i += 3) ix.push(q[i] + los, q[i + (seite > 0 ? 1 : 2)] + los, q[i + (seite > 0 ? 2 : 1)] + los); los += geo.attributes.position.count;
  }
  const g = new THREE.BufferGeometry(); for (const n in F) g.setAttribute(n, new THREE.BufferAttribute(n === 'skinIndex' ? new Uint16Array(feld[n]) : new Float32Array(feld[n]), F[n]));
  g.setIndex(ix); return g;
}
// Stoff mit eigenen Farbwerten, aber demselben Shaderprogramm
const eigenerStoff = s => Object.assign(s.clone(), { onBeforeCompile: s.onBeforeCompile, customProgramCacheKey: s.customProgramCacheKey });
class Fassungen {
  // art: { nah, fern } aus ladeFigur · figur: aus neueFigur(art.nah) · objekt: Gruppe mit Weltlage und Größe der Figur
  constructor(art, figur, objekt, { mitStoff = false } = {}) {
    this.figur = figur; this.objekt = objekt; this.nah = true; this.fern = null; if (!art.fern) return;
    art.fernNetz ||= { geo: fernGeometrie(art.nah, art.fern, mitStoff), stoff: art.nah.stoffe.fest };
    const m = this.fern = new THREE.SkinnedMesh(art.fernNetz.geo, art.fernNetz.stoff); m.name = 'fern'; m.castShadow = m.receiveShadow = true; m.visible = false;
    m.boundingSphere = new THREE.Sphere(new V(0, 1, 0), 2.2); m.bind(figur.skelett, new THREE.Matrix4()); figur.innen.add(m);
  }
  get netze() { return this.fern ? [...this.figur.netze, this.fern] : this.figur.netze; }
  setze(nah) { nah ||= !this.fern; if (nah === this.nah) return; this.nah = nah; for (const n of this.figur.netze) n.visible = nah; if (this.fern) this.fern.visible = !nah; }
  // px: Bildhöhe einer 1 Einheit großen Figur in 1 Einheit Abstand (siehe pixelMass)
  waehle(auge, px) { if (nurFassung) return this.setze(nurFassung !== 'fern'); const h = px * FIGURHOEHE * this.objekt.scale.y / Math.max(0.01, auge.distanceTo(this.objekt.position)); this.setze(h > (this.nah ? FERN_AB : NAH_AB)); }
}
const pixelMass = () => renderer.domElement.height * 0.5 / Math.tan(kamera.fov * GRAD / 2) * kamera.zoom;

/* ================= Zähler und Protokoll ================= */
const zahl = { zeit: 0, schuesse: 0, treffer: 0, daneben: 0, zielWeg: 0, ohneZiel: 0, gefallen: 0, erschienen: 0, amTor: 0, hagel: 0, hagelTreffer: 0, kritisch: 0, schaden: 0 };
const protokoll = [], schreibe = (art, d) => { if (KAMPF.mitschreiben) protokoll.push({ zeit: +zahl.zeit.toFixed(4), art, ...d }); };
const tor = { leben: 1, max: 900, wackeln: 0, gefallen: 0 };

/* ================= Gegner ================= */
const _w = { x: 0, z: 0, dx: 0, dz: 1, dehnung: 1 }, _a = new V(), _b = new V(), _c = new V(), _m = new THREE.Matrix4(), _q = new Q();
// Plätze vor dem Tor: vorn schlagen vier, dahinter warten Reihen. quer: Versatz zur Wegmitte, zurueck: Abstand von der vordersten Reihe
const PLAETZE = [-0.72, -0.24, 0.24, 0.72].map(q => ({ quer: q, zurueck: 0, wer: null })).concat([0, 1, 2, 3, 4, 5, 6, 7, 8].flatMap(r => [-0.6, 0, 0.6].map(q => ({ quer: q + (r % 2 ? 0.28 : -0.1), zurueck: 0.85 + r * 0.72, wer: null }))));
// Aufhellen beim Treffer: nur ein kurzer warmer Hauch, das Trefferbild kommt von Staub, Blut und Pfeil
const BLITZ_DAUER = 0.06, BLITZ_STAERKE = 0.3;                                    // Anteil auf die eigene Farbe, damit dunkle Haut nicht ausbleicht
class Gegner {
  constructor(i) {
    this.nr = i; this.g = new THREE.Group(); this.g.visible = false; szene.add(this.g);
    this.figur = neueFigur(ork.nah); this.g.add(this.figur.objekt); this.fassung = new Fassungen(ork, this.figur, this.g);
    // eigene Stoffe je Gegner: Aufblitzen und leicht verschiedene Färbung, in beiden Fassungen gleich
    const eigen = new Map(), t = zw(0.95, 1.25), w = zw(-0.05, 0.05); this.ton = [t * (1 + w), t, t * (1 - w)];
    for (const n of this.fassung.netze) { let m = eigen.get(n.name); if (!m) { eigen.set(n.name, m = eigenerStoff(n.material)); } n.material = m; }
    this.stoffe = [...eigen.values()]; this.faerbe(0);
    this.sp = new Spieler(this.figur, ork.clips, { versatz: (i * 0.381966) % 1, streuung: 0.07 });
    this.sp.auf('*', (n, d) => this.ereignis(n, d));
    this.v = new V(); this.zustand = 'weg'; this.leben = 0; this.pos = new V(); this.platz = null; this.unterwegs = 0; this.gier = 0; this.trefferRadius = 0.07; this.oberflaeche = o => this.schildTreffer(o);
  }
  faerbe(b) { const [r, g, l] = this.ton; for (const m of this.stoffe) m.color.setRGB(r * (1 + b), g * (1 + 0.8 * b), l * (1 + 0.5 * b)); }
  // --- treffbare Figur (schnittstelle_kampf.md)
  trefferpunkt(o) { return this.sp.trefferpunkt(o); }
  geschwindigkeit(o) { return o.copy(this.v); }
  knochenObjekt(n) { return this.sp.knochenObjekt(n); }
  lebt() { return this.leben > 0; }

  // bruelltBei: Strecke auf dem Weg, an der dieser Ork stehen bleibt und brüllt (gleich s: sofort beim Erscheinen)
  start(s, quer, o = {}) {
    this.s = s; this.quer = this.querSoll = quer; this.groesse = M * (o.groesse ?? zw(0.95, 1.06)); this.tempo = o.tempo ?? zw(...TEMPO); this.bruelltBei = o.bruelltBei ?? Infinity; this.trefferRadius = 0.07 * this.groesse / M; this.max = this.leben = o.leben ?? 100;
    this.g.scale.setScalar(this.groesse); this.fest = null; this.zustand = 'laufen'; this.v.set(0, 0, 0); this.ist = this.tempo; this.t = 0; this.blitz = 0; this.unterwegs = 0; this.balken = 0; this.platz = null; this.lauf = laufClip(this.tempo / this.groesse); this.pfeile = 0; this.todTempo = 0;
    wegPunkt(s, quer, _w); this.pos.set(_w.x, bodenHoehe(_w.x, _w.z), _w.z); this.gier = Math.atan2(_w.dx, _w.dz); this.sp.belebe(this.lauf); this.sp.phase = zufall(); this.stelle(); this.g.visible = true; zahl.erschienen++;
    this.g.updateMatrixWorld(true); this.sp.aktualisiere(0, 0); return this;
  }
  // Figur auf das Gelände stellen: Neigung nach vorn ganz, zur Seite halb
  stelle() {
    const { x, z } = this.pos, d = 0.22, vx = Math.sin(this.gier), vz = Math.cos(this.gier);
    const auf = (bodenHoehe(x + vx * d, z + vz * d) - bodenHoehe(x - vx * d, z - vz * d)) / (2 * d), seit = (bodenHoehe(x + vz * d, z - vx * d) - bodenHoehe(x - vz * d, z + vx * d)) / (2 * d);
    _c.set(vx, auf, vz).normalize(); _a.set(vz, seit * (this.zustand === 'tot' ? 1 : 0.5), -vx).normalize(); _b.crossVectors(_c, _a).normalize(); _a.crossVectors(_b, _c);
    this.g.quaternion.setFromRotationMatrix(_m.makeBasis(_a, _b, _c)); this.g.position.set(x, this.pos.y - (this.sinkt || 0), z);
  }
  // Trefferstelle der Klinge, 10 cm vor der Spitze (Welt)
  klingenPunkt(o) { const f = this.figur, r = f.rig; f.punkt('hand_r', _b.copy(r.griff).addScaledVector(r.klinge, r.klingenlaenge - 0.1), o); return f.innen.localToWorld(o); }
  // Schild auf dem Rücken: Liegt er auf der Flugbahn, bleibt der Pfeil dort im Holz stecken, sonst trifft er den Körper
  schildTreffer({ ort, richtung }) {
    const k = this.figur.k.brust; _m.copy(k.matrixWorld).invert(); _b.copy(richtung).transformDirection(_m); const e = _b.dot(SCHILD.normale); if (e > -0.15) return 'koerper';
    _a.copy(ort).applyMatrix4(_m).sub(SCHILD.mitte); _a.addScaledVector(_b, -_a.dot(SCHILD.normale) / e); if (_a.lengthSq() > SCHILD.halbmesser ** 2) return 'koerper';
    return { oberflaeche: 'holz', knochen: 'brust', ort: k.localToWorld(_a.add(SCHILD.mitte)) };
  }
  ereignis(n, d) {
    if (n === 'treffer' && this.zustand === 'angriff') { this.klingenPunkt(_a); _a.z = Math.max(_a.z, TOR.z - 0.12); _b.set(0.1, -0.25, 1).normalize(); FX.splitter(_a, _b, { staerke: 1.1 }); torTreffer(9); }
    else if (/^schritt/.test(n) && this.zustand === 'laufen' && this.ist > 0.8) { const f = this.figur.k['fuss_' + n.slice(-1)]; f.getWorldPosition(_a); _a.y = bodenHoehe(_a.x, _a.z); FX.schritt(_a, 0.55); }
    else if (n === 'aufprall') { this.figur.k.brust.getWorldPosition(_a); _b.set(this.faellt * Math.sin(this.gier), 0, this.faellt * Math.cos(this.gier)); _a.y = bodenHoehe(_a.x, _a.z); FX.sturz(_a, _b); }
    else if (n === 'ende') { if (this.zustand === 'angriff') this.schlag(); else if (this.zustand === 'warten') this.sp.spiele('stehen', { blende: 0.25 }); else if (this.zustand === 'bruellen') { this.zustand = 'laufen'; this.sp.spiele(this.lauf, { blende: 0.28 }); } }
  }
  schlag() { this.sp.spiele(zufall() < 0.55 ? 'angriff' : 'angriff_2', { blende: 0.14, ab: 0, weiter: false }); }
  schaden(n, info) {
    if (this.leben <= 0) return; this.leben -= n; zahl.schaden += n; this.blitz = 1; this.balken = 3; this.pfeile++;
    if (this.leben <= 0) this.stirb(info.richtung); else this.sp.treffer({ richtung: info.richtung, staerke: info.kritisch ? 1.5 : 1 });
  }
  stirb(richtung) {
    this.leben = 0; this.zustand = 'tot'; this.t = 0; this.todTempo = Math.hypot(this.v.x, this.v.z) / this.groesse; if (this.platz) { this.platz.wer = null; this.platz = null; }
    this.sp.sterbe({ richtung, tempo: this.todTempo }); this.faellt = this.sp.clip.faellt || 1; zahl.gefallen++; schreibe('tod', { gegner: this.nr, clip: this.sp.name, tempo: this.todTempo, richtung: richtung.toArray() });
  }
  schritt(dt) {
    if (this.zustand === 'weg') return;
    this.t += dt; this.balken -= dt;
    if (this.blitz > 0) { this.blitz = Math.max(0, this.blitz - dt / BLITZ_DAUER); this.faerbe(this.blitz * BLITZ_STAERKE); }
    const x0 = this.pos.x, y0 = this.pos.y, z0 = this.pos.z; let strecke = null;
    if (this.fest && this.zustand !== 'tot') { this.v.copy(this.fest); this.pos.addScaledVector(this.fest, dt); this.pos.y = bodenHoehe(this.pos.x, this.pos.z); strecke = this.fest.length() * dt / this.groesse; }
    else if (this.zustand === 'tot') { this.v.set(0, 0, 0); if (this.t > 4.2) { this.sinkt = (this.t - 4.2) ** 2 * 0.09 + (this.t - 4.2) * 0.02; if (!this.geloest && this.sinkt > 0.10) { this.geloest = true; P.loese(this, 0.6); } if (this.sinkt > 0.42) { this.entferne(); return; } } }
    else {
      if (this.s > WL - 10 && !this.platz) this.platzSuchen();
      const ende = WL + TOR.z - 0.1 - WZ[WN] - ork.clips.angriff.reichweite * this.groesse - (this.platz ? this.platz.zurueck : 7.4), rest = ende - this.s, laeuft = rest > 0.03;
      if (this.platz) this.querSoll = this.platz.quer;
      const ruf = this.zustand === 'bruellen' ? 0 : this.bruelltBei - this.s, bremst = w => w > 0.03 ? 0.35 + (w - 0.03) * 3.2 : 0;      // Weg bis zum Brüllen; vorher im Lauf abbremsen, damit nichts rutscht
      let soll = Math.min(this.tempo, bremst(rest), bremst(ruf));
      // Abstand halten: wer dicht hinter einem anderen läuft, wird langsamer und weicht aus; um Stehende herum früher
      for (const o of lebende) {
        if (o === this || o.zustand === 'tot') continue; const ds = o.s - this.s; if (ds <= 0 || ds > (o.ist < 0.4 ? 1.9 : 0.75) || Math.abs(o.quer - this.quer) >= 0.36) continue;
        if (ds < 0.75) soll = Math.min(soll, o.ist * (0.55 + 0.6 * ds));
        if (!this.platz) { const seite = this.quer >= o.quer ? 0.4 : -0.4, z = o.quer + seite; this.querSoll = clamp(Math.abs(z) > 0.64 ? o.quer - seite : z, -0.64, 0.64); }
      }
      this.ist += clamp(soll - this.ist, -5 * dt, 3.5 * dt); if (!laeuft || ruf <= 0.03) this.ist = 0;
      if (this.ist > 0) { this.s = Math.min(ende, this.s + this.ist * dt / wegPunkt(this.s, this.quer, _w).dehnung); this.quer += clamp(this.querSoll - this.quer, -0.4 * dt, 0.4 * dt); }
      wegPunkt(this.s, this.quer, _w); this.pos.set(_w.x, bodenHoehe(_w.x, _w.z), _w.z);
      const mx = this.pos.x - x0, mz = this.pos.z - z0, w = Math.hypot(mx, mz); strecke = Math.hypot(w, this.pos.y - y0) / this.groesse;
      if (dt > 0) { this.v.set(mx, this.pos.y - y0, mz).divideScalar(dt); const g = w > 0.15 * dt ? Math.atan2(mx, mz) : Math.atan2(_w.dx, _w.dz); this.gier += winkel(g - this.gier) * (1 - Math.exp(-dt * 14)); }
      if (ruf <= 0.03 && this.zustand === 'laufen') { this.zustand = 'bruellen'; this.bruelltBei = Infinity; this.sp.spiele('bruellen', { blende: this.t < 0.1 ? 0 : 0.3, ab: 0 }); schreibe('gebruell', { gegner: this.nr }); }
      if (this.zustand === 'bruellen') { /* weiter geht es mit dem Ereignis „ende“ */ }
      else if (this.ist > 0.05) { if (this.zustand !== 'laufen') { this.zustand = 'laufen'; this.sp.spiele(this.lauf, { blende: 0.18 }); } }
      else if (this.zustand === 'laufen') {
        if (this.platz && !this.platz.zurueck && rest < 0.05) { this.zustand = 'angriff'; this.schlag(); zahl.amTor++; }
        else { this.zustand = 'warten'; if (zufall() < 0.4) this.sp.spiele('bruellen', { blende: 0.2, ab: 0 }); else this.sp.spiele('stehen', { blende: 0.25 }); }
      }
    }
    this.stelle(); this.g.updateMatrixWorld(true); this.sp.aktualisiere(dt, strecke);
  }
  platzSuchen() {
    let b = null; for (const p of PLAETZE) if (!p.wer && (!b || p.zurueck * 3 + Math.abs(p.quer - this.quer) < b.zurueck * 3 + Math.abs(b.quer - this.quer))) b = p; if (b) { b.wer = this; this.platz = b; }
  }
  entferne() { P.loese(this, 0.05); if (this.platz) this.platz.wer = null; this.platz = null; this.zustand = 'weg'; this.sinkt = 0; this.geloest = false; this.leben = 0; this.g.visible = false; this.balken = 0; this.faerbe(0); }
}
// Der Clip, dessen eigenes Tempo am besten passt (tempo in m/s im Modellmaß), damit die Beine nicht in Zeitlupe laufen
function laufClip(tempo) { const ab = n => Math.abs(Math.log(tempo * ork.clips[n].dauer / ork.clips[n].meterProZyklus)); return ['laufen', 'laufen_2'].sort((a, b) => ab(a) - ab(b))[0]; }
const TEMPO = [1.5, 2.0];                                                    // Einheiten/s; die beiden Laufclips passen bei 1,60 und 1,93
const SCHILD = { mitte: new V(0.009, 0.101, -0.142), normale: new V(0.026, 0.19, -0.981).normalize(), halbmesser: 0.21 };      // Außenseite, vom Knochen brust aus (Meter)
function nachruecken() { // wartende Orks füllen freie Plätze vorn am Tor
  for (const p of PLAETZE) { if (p.wer) continue; let b = null; for (const o of PLAETZE) if (o.wer && o.zurueck > p.zurueck + 0.3 && o.wer.leben > 0 && Math.abs(o.quer - p.quer) < 0.75 && (!b || o.zurueck < b.zurueck)) b = o; if (b) { p.wer = b.wer; b.wer.platz = p; b.wer = null; } }
}
function torTreffer(n) {
  tor.wackeln = 1; if (params.get('torfest') === '1' || tor.gefallen) return; tor.leben = Math.max(0, tor.leben - n / tor.max);
  if (tor.leben <= 0) { tor.gefallen = 3; melde('Das Tor ist gefallen'); }
}

/* ================= Schützen ================= */
const REICHWEITE = 11.5, STUFEN = [{ schaden: 34, tempo: 1.0 }, { schaden: 42, tempo: 1.15 }, { schaden: 52, tempo: 1.35 }];
let feuer = params.get('feuer') === '1';
class Schuetze {
  constructor(art, stufe, x, z) {
    this.stufe = stufe; this.nr = stufe - 1; this.werte = STUFEN[stufe - 1]; this.g = new THREE.Group(); this.g.scale.setScalar(M); this.g.position.set(x, DECK, z); this.g.rotation.y = Math.PI; szene.add(this.g);
    this.figur = neueFigur(art.nah); this.g.add(this.figur.objekt); this.stoff = params.get('stoff') === '0' ? null : erzeugeNachschwingen(this.figur); this.fassung = new Fassungen(art, this.figur, this.g, { mitStoff: !!this.stoff });
    this.sp = new Spieler(this.figur, MENSCH, { versatz: 0.17 + stufe * 0.29, streuung: 0.05, nachschwingen: this.stoff }); this.sp.spiele('stehen', { blende: 0 });
    this.gier = this.gierSoll = Math.PI; this.zustand = 'stehen'; this.t = 0; this.ziel = null; this.zielpunkt = new V(); this.halten = 0; this.letzteLage = null; this.fehler = 0; this.dreht = false; this.schuesse = 0;
    this.sp.auf('loslassen', () => this.los()); this.sp.auf('auflegen', () => { this.waehle(); if (!this.ziel) { this.zustand = 'bereit'; this.t = 0; this.sp.spiele('bereit', { blende: 0.3 }); } });
    this.lage = null; this.weitweg = false; this.flamme = null; this.wickel = null;
  }
  spannt() { const p = this.sp.phase; return this.sp.name === 'schuss' && p < LOS && p > 0.10; }
  winkelZu(p, aus = {}) { const o = this.g.position, dx = p.x - o.x, dz = p.z - o.z; aus.gier = Math.atan2(dx, dz); aus.weit = Math.hypot(dx, dz); aus.hoehe = Math.atan2(p.y - o.y - 0.76, aus.weit) / GRAD; return aus; }
  // Erster auf dem Weg, der in Reichweite ist und nicht schon genug Pfeile unterwegs hat
  waehle(auch = null) {
    let b = null, n = -1e9;
    for (const e of lebende) {
      if (e.leben <= 0 || e.unterwegs >= e.leben) continue; e.trefferpunkt(_a); this.winkelZu(_a, _wi); if (_wi.weit > REICHWEITE || _wi.hoehe < -43 || Math.abs(winkel(_wi.gier - Math.PI)) > 2.1) continue;
      const w = e.s - Math.abs(winkel(_wi.gier - this.gier)) * 1.2 + (e === auch ? 1.5 : 0); if (w > n) { n = w; b = e; }
    }
    this.ziel = b; return b;
  }
  schritt(dt) {
    if (this.aus) return; this.t += dt; const sp = this.sp;
    if (this.ziel && (this.ziel.leben <= 0 || this.ziel.zustand === 'weg')) { const alt = this.ziel; this.ziel = null; if (this.zustand === 'schuss' && sp.phase < LOS) { this.waehle(); schreibe('zielwechsel', { schuetze: this.nr, phase: sp.phase, neu: this.ziel?.nr ?? null, alt: alt.nr }); } }
    if (this.zustand !== 'schuss') {
      if (!this.ziel) this.waehle();
      if (this.zustand === 'stehen' && this.ziel) { this.zustand = 'bereit'; this.t = 0; sp.spiele('bereit', { blende: 0.45 }); }
      else if (this.zustand === 'bereit') { if (this.ziel && this.t > 0.5 && Math.abs(winkel(this.gierSoll - this.gier)) < 0.35) { this.zustand = 'schuss'; this.t = 0; this.halten = 0; sp.spiele('schuss', { blende: 0.12, ab: 0 }); } else if (!this.ziel && this.t > 4) { this.zustand = 'stehen'; sp.spiele('stehen', { blende: 0.5 }); } }
    } else if (sp.phase < LOS && !this.ziel && !this.waehle()) { // Ziel gestorben und kein anderes da: absetzen
      this.zustand = 'bereit'; this.t = 0; sp.spiele('bereit', { blende: 0.4 }); schreibe('abgesetzt', { schuetze: this.nr });
    }
    // Zielen: Punkt mit Vorhalt; das Einschwenken der Figur hinkt etwa 0,11 s nach, darum entsprechend weiter vorn zielen
    let genau = true;
    if (this.ziel) {
      const e = this.ziel; if (!this.lage) this.lage = { ort: new V() };
      if (!this.ursprung) this.ursprung = new V(); this.ursprung.set(...this.muendung()); P.vorhalt({ von: this.ursprung, ziel: e, art: feuer ? 'feuer' : 'pfeil', stufe: this.stufe }, this.zielpunkt); this.zielpunkt.addScaledVector(e.v, 0.11);
      this.winkelZu(this.zielpunkt, _wi); const d = winkel(_wi.gier - this.gier) / GRAD; this.gierSoll = _wi.gier;
      if (Math.abs(d) > 44) this.weitweg = true; else if (Math.abs(d) < 22) this.weitweg = false;   // Zielwechsel im Spannen: der Oberkörper reicht nicht so weit, die ganze Figur dreht mit
      const darf = this.zustand !== 'schuss' || sp.phase < 0.12 || sp.phase > LOS + 0.05 || this.weitweg; if (Math.abs(d) > 30 && darf) this.dreht = true; if (Math.abs(d) < 3 || !darf) this.dreht = false;
      this.imBereich = sp.zieleAuf(this.zielpunkt); this.fehler = Math.max(Math.abs(sp.ziel.hoehe - sp.zielIst.hoehe), Math.abs(sp.ziel.seite - sp.zielIst.seite)); genau = this.fehler < 2.5 && this.imBereich;
    } else this.dreht = false;
    const drehe = this.dreht ? clamp(winkel(this.gierSoll - this.gier) * 5, -3.2, 3.2) : 0; this.dreh = (this.dreh || 0) + (drehe - (this.dreh || 0)) * (1 - Math.exp(-dt * 12)); if (Math.abs(this.dreh) > 1e-4) { this.gier += this.dreh * dt; this.g.rotation.y = this.gier; }
    // Voller Auszug, aber noch nicht im Ziel (neues Ziel mitten im Spannen): kurz halten; auch bei langen Zeitschritten löst kein Schuss, solange die Richtung nicht stimmt
    sp.tempo = this.werte.tempo; genau &&= Math.abs(this.dreh) < 0.8;
    if (this.zustand === 'schuss' && sp.phase < LOS && !genau) {
      if (sp.phase > VOLL) { this.halten += dt; sp.tempo = 0.02; }
      if (dt > 0) sp.tempo = clamp((LOS - 0.004 - sp.phase) * sp.clip.dauer / (dt * sp.eigentempo), 0, sp.tempo);
      if (this.halten > 2.5) { this.zustand = 'bereit'; this.t = 0; sp.spiele('bereit', { blende: 0.4 }); schreibe('abgesetzt', { schuetze: this.nr }); }
    } else this.halten = 0;
    this.g.updateMatrixWorld(true); sp.aktualisiere(dt); this.brennpfeil();
  }
  muendung() { const r = this.figur.satz.rig, p = MENSCH.schuss.pfeilUrsprung ? (this._mz === undefined || Math.abs(this._mz - this.sp.ziel.hoehe) + Math.abs(this._ms - this.sp.ziel.seite) > 1.5 ? (this._mz = this.sp.ziel.hoehe, this._ms = this.sp.ziel.seite, this._mp = MENSCH.schuss.pfeilUrsprung(r, this.sp.ziel)) : this._mp) : (this._mp ||= new V(-0.05, 1.55, 0.2)); return this.figur.objekt.localToWorld(_a.copy(p)).toArray(); }
  los() {
    const sp = this.sp, l = sp.pfeilLage(), e = this.ziel && this.ziel.leben > 0 ? this.ziel : null, art = feuer ? 'feuer' : 'pfeil', krit = zufall() < 0.12, n = this.werte.schaden * (krit ? 2 : 1) * (art === 'feuer' ? 1.15 : 1);
    const ziel = e || this.zielpunkt.clone(); let ideal = null; if (KAMPF.mitschreiben) { const p = P.vorhalt({ von: l.ort, ziel, art, stufe: this.stufe }); ideal = p.sub(l.ort).normalize().angleTo(l.richtung) / GRAD; }
    if (e) e.unterwegs += n; else zahl.ohneZiel++;
    zahl.schuesse++; this.schuesse++; this.letzteLage = l; const id = zahl.schuesse;
    const nr = P.schiesse({ art, stufe: this.stufe, von: l.ort, richtung: l.richtung, drehung: l.drehung, ziel, kritisch: krit, beiTreffer: info => {
      if (info.getroffen && e) { zahl.treffer++; if (krit) zahl.kritisch++; e.unterwegs = Math.max(0, e.unterwegs - n); schreibe('treffer', { schuss: id, gegner: e.nr, ort: info.ort.toArray(), abstand: info.ort.distanceTo(e.trefferpunkt(new V())), lebte: e.leben > 0 }); e.schaden(n, info); }
      else { if (e) { e.unterwegs = Math.max(0, e.unterwegs - n); if (e.leben <= 0) zahl.zielWeg++; else zahl.daneben++; } schreibe('daneben', { schuss: id, gegner: e?.nr ?? null, lebt: e ? e.leben > 0 : null }); }
    } });
    this.pfeilNr = nr; letzterSchuss = { nr, id, schuetze: this, gegner: e, zeit: zahl.zeit };
    schreibe('schuss', { schuss: id, nr, schuetze: this.nr, gegner: e?.nr ?? null, ort: l.ort.toArray(), richtung: l.richtung.toArray(), spitze: l.spitze.toArray(), ideal, hoehe: sp.zielIst.hoehe, seite: sp.zielIst.seite, imBereich: this.imBereich });
    if (this.flamme) { this.flamme.aus(); this.flamme = null; }
  }
  // Feuerpfeil: Pechwickel und Flamme sitzen schon am Bogen auf dem Pfeil
  brennpfeil() {
    const k = this.figur.k.pfeil; if (!k) return; const zeigt = this.figur.pfeilModus && k.scale.x > 0.5 && feuer;
    if (feuer && !this.wickel && wickelGeo) { this.wickel = new THREE.Mesh(wickelGeo, wickelStoff); this.wickel.castShadow = true; k.add(this.wickel); }
    if (this.wickel) this.wickel.visible = !!zeigt;
    const brennt = zeigt && this.sp.name === 'schuss' && this.sp.phase > 0.05 && this.sp.phase < LOS;       // Flamme erst beim Heben des Bogens
    if (brennt && !this.flamme) this.flamme = FX.feuerAn((ort, r) => { k.updateWorldMatrix(true, false); ort.set(0, 0, 0.66); k.localToWorld(ort); r?.set(0, 0, 1).transformDirection(k.matrixWorld); return this.figur.pfeilModus ? undefined : false; }, { art: 'pfeil', staerke: 0.8 });
    else if (!brennt && this.flamme) { this.flamme.aus(); this.flamme = null; }
  }
}
const _wi = {}, LOS = MENSCH.schuss.phasen?.loslassen ?? 0.436, VOLL = Math.min(LOS - 0.01, (MENSCH.schuss.phasen?.voll ?? 0.36) + 0.02);
let wickelGeo = null; const wickelStoff = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.95 });

/* ================= Lebensbalken: ein Zeichenaufruf ================= */
const balkenNetz = (() => {
  const g = new THREE.PlaneGeometry(1, 1), n = 64, a = new THREE.InstancedBufferAttribute(new Float32Array(n * 4), 4).setUsage(THREE.DynamicDrawUsage), b = new THREE.InstancedBufferAttribute(new Float32Array(n * 2), 2).setUsage(THREE.DynamicDrawUsage); g.setAttribute('iOrt', a); g.setAttribute('iWert', b);
  const m = new THREE.ShaderMaterial({ transparent: true, depthTest: false, depthWrite: false, uniforms: { uSeite: { value: 1 }, uMin: { value: 0.1 } },
    vertexShader: `attribute vec4 iOrt; attribute vec2 iWert; uniform float uSeite, uMin; varying vec2 vUv; varying vec2 vW;
      void main() { vUv = uv; vW = iWert; vec4 p = projectionMatrix * viewMatrix * vec4(iOrt.xyz, 1.0); float b = max(0.62 * projectionMatrix[1][1] / p.w, uMin); p.xy += position.xy * vec2(b / uSeite, max(b * 0.125, uMin * 0.15)) * p.w; gl_Position = p; }`,
    fragmentShader: `varying vec2 vUv; varying vec2 vW; void main() { float r = step(0.03, vUv.x) * step(vUv.x, 0.97) * step(0.18, vUv.y) * step(vUv.y, 0.82), u = (vUv.x - 0.03) / 0.94;
      vec3 f = u < vW.x ? mix(vec3(0.85, 0.22, 0.12), vec3(0.45, 0.78, 0.25), smoothstep(0.25, 0.7, vW.x)) : vec3(0.16, 0.13, 0.11); gl_FragColor = vec4(mix(vec3(0.04), f * (0.8 + 0.3 * vUv.y), r), vW.y * 0.92); }` });
  const im = new THREE.InstancedMesh(g, m, n); for (let i = 0; i < n; i++) im.setMatrixAt(i, new THREE.Matrix4()); im.frustumCulled = false; im.renderOrder = 50; im.count = 0; im.a = a; im.b = b; im.name = 'lebensbalken'; szene.add(im); return im;
})();
function balkenStellen() {
  let n = 0; for (const e of gegner) { if (e.zustand === 'weg' || e.zustand === 'tot' || e.balken <= 0 || n >= 64) continue; const k = e.figur.k.kopf.matrixWorld.elements; balkenNetz.a.setXYZW(n, k[12], k[13] + 0.22, k[14], 0); balkenNetz.b.setXY(n++, clamp(e.leben / e.max, 0, 1), clamp(e.balken * 2, 0, 1)); }
  balkenNetz.count = n; balkenNetz.visible = n > 0; balkenNetz.a.needsUpdate = balkenNetz.b.needsUpdate = true; balkenNetz.material.uniforms.uSeite.value = kamera.aspect; balkenNetz.material.uniforms.uMin.value = 64 / innerHeight;
}

/* ================= Laden ================= */
let ork, P, FX, letzterSchuss = null;
const gegner = [], lebende = [], schuetzen = [], HOECHST = clamp(wert('gegner', 14), 1, 60), DICHTE = wert('dichte', 1);
const kamera = new THREE.PerspectiveCamera(42, innerWidth / innerHeight, 0.05, 120), steuerung = new OrbitControls(kamera, renderer.domElement); steuerung.enableDamping = true; steuerung.maxPolarAngle = 1.5;
const KAMPF = window.KAMPF = { fertig: false, mitschreiben: params.get('mitschreiben') === '1' || handbetrieb, protokoll, zahl, tor, THREE, szene, kamera, renderer, steuerung, gegner, schuetzen, lebende, bodenHoehe, wegPunkt, WL, fassung };
try {
  const [m1, m2, m3, o1, fp] = await Promise.all([ladeMensch(1), ladeMensch(2), ladeMensch(3), ladeOrk(1), ladeGlb('../modelle/projektile/pfeil_feuer.glb').catch(() => null), natur()]);
  ork = o1;
  if (fp) wickelGeo = teilGeometrie([...(fp.teile.glut || []), ...fp.teile.schaft.filter(t => /pech|stoff/.test(t.mat.name))]);
  FX = erzeugeEffekte(szene, { qualitaet, bodenHoehe, bodenFarbe, feuerschein: 0.6, feld: { minX: -13, maxX: 13, minZ: -23, maxZ: 10 } });
  P = erzeugeProjektile(szene, { bodenHoehe, qualitaet, effekte: FX, licht: sonne.position.clone().sub(sonne.target.position) }); await P.bereit;
  [m1, m2, m3].forEach((s, i) => schuetzen.push(new Schuetze(s, i + 1, TURM.x + (i - 1) * 1.08, TURM.z - 0.3)));
  for (let i = 0; i < HOECHST + 4; i++) gegner.push(new Gegner(i));             // Vorrat gleich anlegen (+4 für Gefallene), sonst stockt das Bild beim ersten Auftritt
  Object.assign(KAMPF, { P, FX, ork });
} catch (e) { el('laden').textContent = 'Fehler beim Laden: ' + e.message; throw e; }

/* ================= Gruppen und Ablauf ================= */
let grundleben = wert('leben', 100);
const nachschub = { naechste: 1.2, warte: [] }, START = 3.5, BRUELLORT = [17, 20];      // Der Erste einer Gruppe brüllt: gleich beim Erscheinen oder dort, wo er ins Bild kommt
function neuerGegner(s, quer, o) { let e = gegner.find(g => g.zustand === 'weg'); if (!e) { if (gegner.length >= HOECHST + 14) return null; e = new Gegner(gegner.length); gegner.push(e); } e.start(s, quer, { leben: grundleben, ...o }); lebende.push(e); return e; }
function nachschubSchritt(dt) {
  nachschub.naechste -= dt;
  if (nachschub.naechste <= 0) { const n = 4 + Math.floor(zufall() * 4); let t = 0; for (let i = 0; i < n; i++) { nachschub.warte.push({ t, quer: clamp(((i % 3) - 1) * 0.42 + zw(-0.14, 0.14), -0.6, 0.6), bruelltBei: i === 0 ? (zufall() < 0.4 ? START : zw(...BRUELLORT)) : undefined }); t += zw(0.22, 0.6); } nachschub.naechste = (8.5 + zw(0, 2)) / DICHTE; }
  for (let i = 0; i < nachschub.warte.length; i++) { const w = nachschub.warte[i]; w.t -= dt; if (w.t <= 0) { if (lebende.length < HOECHST && !lebende.some(e => e.s < START + 0.7 && Math.abs(e.quer - w.quer) < 0.36) && neuerGegner(START, w.quer, w)) nachschub.warte.splice(i--, 1); else w.t = 0.3; } }
}
// Prüfpuppe an beliebiger Stelle, steht oder läuft geradeaus (nur für Prüfskripte)
function puppe(x, z, o = {}) { const e = neuerGegner(5, 0, o); e.fest = o.v ? new V(...o.v) : new V(); e.pos.set(x, bodenHoehe(x, z), z); e.gier = o.gier ?? (o.v ? Math.atan2(o.v[0], o.v[2]) : 0); e.s = o.s ?? 20; e.sp.spiele(o.v ? 'laufen' : 'stehen', { blende: 0 }); e.stelle(); e.g.updateMatrixWorld(true); e.sp.aktualisiere(0, 0); return e; }
// Kürzester Weg zum Zusehen: beim Start stehen schon Orks auf dem Weg
function beginn() { nachschub.naechste = 3; nachschub.warte.length = 0; [[15.5, -0.35], [14.6, 0.3], [13.5, -0.1], [12.6, 0.45], [11.6, -0.4]].forEach(([s, q], i) => neuerGegner(s, q, { bruelltBei: i === 1 ? 17 : undefined })); }
function alles_neu() {
  P.leeren(); FX.leeren?.(); for (const g of gegner) if (g.zustand !== 'weg') g.entferne(); lebende.length = 0; for (const p of PLAETZE) p.wer = null; for (const k in zahl) zahl[k] = 0; tor.leben = 1; tor.gefallen = 0; protokoll.length = 0; hagel.bereit = 0;
  for (const s of schuetzen) { s.ziel = null; s.zustand = 'stehen'; s.sp.spiele('stehen', { blende: 0.3 }); s.t = 0; } beginn();
}
const messung = { gegner: 0, schuetzen: 0, stoff: 0, projektile: 0, effekte: 0, alles: 0, max: 0, bild: 0 };
const glatt = (k, v) => { messung[k] += (v - messung[k]) * 0.04; };
// Ein Spielschritt (dt in Spielsekunden); lange Schritte werden geteilt, damit Laufwege und Zielen nicht springen
function schritt(dt) { const n = Math.max(1, Math.ceil(dt / 0.1 - 1e-6)); for (let i = 0; i < n; i++) teilschritt(dt / n); }
function teilschritt(dt) {
  const t0 = performance.now(); zahl.zeit += dt; hagel.bereit = Math.max(0, hagel.bereit - dt);
  if (KAMPF.nachschub !== false && !tor.gefallen) nachschubSchritt(dt); nachruecken();
  for (const e of gegner) e.schritt(dt); for (let i = lebende.length - 1; i >= 0; i--) if (lebende[i].leben <= 0) lebende.splice(i, 1);
  const t1 = performance.now(); for (const s of schuetzen) s.schritt(dt);
  const t2 = performance.now(); P.update(dt, kamera); const t3 = performance.now(); FX.update(dt); const t4 = performance.now();
  if (tor.wackeln > 0) { tor.wackeln = Math.max(0, tor.wackeln - dt * 4); torflug.rotation.x = Math.sin(tor.wackeln * 14) * 0.012 * tor.wackeln; }
  if (tor.gefallen) { tor.gefallen -= dt; if (tor.gefallen <= 0) alles_neu(); }
  glatt('gegner', t1 - t0); glatt('schuetzen', t2 - t1); glatt('projektile', t3 - t2); glatt('effekte', t4 - t3); glatt('alles', t4 - t0); messung.max = Math.max(messung.max * 0.998, t4 - t0); KAMPF.nachSchritt?.(dt);
}

/* ================= Pfeilhagel ================= */
const hagel = { bereit: 0 }, VORLAUF = 1.4, HAGELSCHADEN = 16;             // jeder Ork im Kreis bekommt rund vier Pfeile ab: schwer verletzt, nicht sicher tot
function hagelAuf(ort) {
  if (hagel.bereit > 0) { melde('Pfeilhagel lädt noch', 700); return null; } hagel.bereit = 6; zahl.hagel++;
  // Wer auf laufende Gegner tippt, meint die Gruppe: Der Hagel braucht rund 1,4 s, also dorthin legen, wo sie dann ist
  const mitte = ort.clone(), nah = lebende.filter(e => e.leben > 0 && Math.hypot(e.pos.x - ort.x, e.pos.z - ort.z) < 1.6);
  if (nah.length) { for (const e of nah) { const p = wegPunkt(e.s, 0, {}), z = wegPunkt(e.s + (e.zustand === 'laufen' ? e.ist * VORLAUF : 0), 0, {}); mitte.x += (z.x - p.x) / nah.length; mitte.z += (z.z - p.z) / nah.length; } mitte.y = bodenHoehe(mitte.x, mitte.z); }
  return P.hagel({ mitte, radius: 1.5, anzahl: 44, dauer: 1.5, art: feuer ? 'feuer' : 'pfeil', ziele: () => lebende, herkunft: new V(TURM.x, 0, TURM.z + 6), beiEinschlag: info => { if (info.ziel && info.getroffen) { zahl.hagelTreffer++; info.ziel.schaden(HAGELSCHADEN, info); } } });
}

/* ================= Kamera ================= */
// Bildausschnitt so weit weg, dass alle Punkte ins Bild passen (Hochkant und Quer)
function passend(richtung, ziel, punkte, fov, rand = 0.92) {
  const r = richtung.clone().normalize(), c = kamera.clone(); c.fov = fov; c.aspect = innerWidth / innerHeight; c.updateProjectionMatrix(); let d = 3;
  for (; d < 60; d += 0.25) { c.position.copy(ziel).addScaledVector(r, d); c.lookAt(ziel); c.updateMatrixWorld(true); if (punkte.every(p => { _a.copy(p).project(c); return Math.abs(_a.x) < rand && _a.y < rand && _a.y > -rand + 0.12 && _a.z < 1; })) break; }
  return [c.position.toArray(), ziel.toArray(), fov];
}
const hoch = () => innerWidth / innerHeight < 0.8, SCH = i => schuetzen[i].g.position;
const ANSICHTEN = {
  spiel: ['Spielkamera', () => passend(hoch() ? new V(0.08, 1.05, 1) : new V(0.22, 0.92, 1), hoch() ? new V(0.2, 0.4, 0.6) : new V(0.4, 0.3, 1.9), (hoch() ? [[-4.5, 0.3, -1.5], [4.6, 0.5, 5.6], [TOR.x + 1.3, 0, TOR.z], [2.6, 0.9, -7]] : [[-4.9, 0.3, -1.5], [4.7, 0.5, 6.4], [TOR.x + 1.3, 0, TOR.z], [4.8, 0.9, -7.2]]).map(p => new V(...p)), hoch() ? 46 : 34, 0.98)],
  schuetze1: ['Schütze I', () => { const p = SCH(0); return [[p.x - 1.7, p.y + 0.95, p.z - 1.6], [p.x + 0.05, p.y + 0.52, p.z - 0.1], 40]; }],
  schuetze2: ['Schütze II', () => { const p = SCH(1); return [[p.x + 1.1, p.y + 1.25, p.z + 1.9], [p.x - 0.05, p.y + 0.45, p.z - 0.4], 42]; }],
  schuetze3: ['Schütze III', () => { const p = SCH(2); return [[p.x + 1.7, p.y + 0.85, p.z - 1.5], [p.x, p.y + 0.52, p.z - 0.05], 40]; }],
  seite: ['Seite', () => [[-9.5, 2.6, 3.4], [-0.5, 0.9, 0.6], 40]],
  tor: ['Tor', () => [[6.6, 1.5, 4.0], [3.2, 0.7, 6.9], 44]],
  folgen: ['Pfeil folgen', () => null],
};
let ansichtName = 'spiel';
function blick(pos, ziel, fov = 40) { kamera.fov = fov; kamera.aspect = innerWidth / innerHeight; kamera.updateProjectionMatrix(); steuerung.target.set(...ziel); kamera.position.set(...pos); kamera.lookAt(...ziel); kamera.updateMatrixWorld(true); }
const mark = (sel, f) => document.querySelectorAll(sel).forEach(b => b.classList.toggle('an', f(b)));
function ansicht(n) { if (!ANSICHTEN[n]) n = 'spiel'; ansichtName = n; const v = ANSICHTEN[n][1](); folge.p = null; if (v) blick(...v); steuerung.enabled = n !== 'folgen'; mark('#sichten [data-a]', b => b.dataset.a === n); }
// Pfeil folgen: hinter dem Pfeil her, nach dem Einschlag kurz beim Getroffenen bleiben
const folge = { p: null, nr: 0, rest: 0, ziel: new V(), dir: new V(0, -0.3, -1), ort: new V() };
function folgen(dt) {
  const f = folge; if (f.p && (f.p.nr !== f.nr || f.p.zustand === 0)) f.p = null;
  if (f.rest > 0) f.rest -= dt; if ((!f.p || (f.p.zustand !== 1 && f.rest <= 0)) && letzterSchuss) { const p = P._innen.aktiv.find(p => p.nr === letzterSchuss.nr && p.zustand === 1); if (p) { f.p = p; f.nr = p.nr; f.neu = true; f.rest = 0; f.steckt = false; } }
  if (!f.p) { if (!f.je) { const v = ANSICHTEN.seite[1](); blick(...v); } return; } f.je = true;
  const p = f.p; if (p.zustand !== 1 && !f.steckt) { f.steckt = true; f.rest = 1.6; }
  f.ziel.set(p.x, p.y, p.z); if (p.zustand === 2) { const e = p.welt.elements; f.ziel.set(e[12] + e[8] * 0.6, e[13] + e[9] * 0.6, e[14] + e[10] * 0.6); } else if (p.zustand === 1) f.dir.set(p.fx, p.fy * 0.6, p.fz).normalize();
  const weit = p.zustand === 1 ? 1.15 : 2.0; _a.copy(f.ziel).addScaledVector(f.dir, -weit); _a.y += p.zustand === 1 ? 0.18 : 0.75; _a.x += f.dir.z * 0.35; _a.z -= f.dir.x * 0.35; _a.y = Math.max(_a.y, bodenHoehe(_a.x, _a.z) + 0.25);
  const k = f.neu ? 1 : 1 - Math.exp(-dt * 9); kamera.fov = 46; kamera.updateProjectionMatrix(); kamera.position.lerp(_a, k); steuerung.target.lerp(f.ziel, f.neu ? 1 : 1 - Math.exp(-dt * 16)); kamera.lookAt(steuerung.target); kamera.updateMatrixWorld(true); f.neu = false;
}

/* ================= Bedienung ================= */
let tempo = wert('tempo', 1), pause = params.get('pause') === '1', meldeUhr = 0;
function melde(t, ms = 1800) { const m = el('meldung'); m.textContent = t; m.classList.add('an'); clearTimeout(meldeUhr); meldeUhr = setTimeout(() => m.classList.remove('an'), ms); }
for (const [a, v] of Object.entries(ANSICHTEN)) { const b = document.createElement('button'); b.dataset.a = a; b.textContent = v[0]; b.onclick = () => { ansicht(a); klappe(false); }; el('sichten').append(b); }
function klappe(auf) { document.body.classList.toggle('waehlt', auf); el('ansichten').classList.toggle('an', auf); el('ansichten').setAttribute('aria-expanded', auf); }
el('ansichten').onclick = () => klappe(!document.body.classList.contains('waehlt'));
const setzeTempo = t => { tempo = t; setzePause(false); mark('#tempi [data-t]', b => +b.dataset.t === t); }, setzePause = p => { pause = p; el('pause').textContent = p ? 'Start' : 'Pause'; el('pause').classList.toggle('an', p); };
document.querySelectorAll('#tempi [data-t]').forEach(b => { b.onclick = () => setzeTempo(+b.dataset.t); }); mark('#tempi [data-t]', b => +b.dataset.t === tempo);
el('pause').onclick = () => setzePause(!pause); setzePause(pause); el('neu').onclick = alles_neu;
const setzeFeuer = f => { feuer = f; el('feuer').classList.toggle('an', f); }; el('feuer').onclick = () => setzeFeuer(!feuer); setzeFeuer(feuer);
el('mehr').onclick = () => { el('leistung').hidden = !el('leistung').hidden; el('mehr').classList.toggle('an', !el('leistung').hidden); }; if (params.get('werte') === '1') el('mehr').onclick();
{ // Antippen des Geländes ruft den Pfeilhagel, Ziehen dreht die Kamera
  let a = null; const strahl = new THREE.Raycaster(), maus = new THREE.Vector2();
  renderer.domElement.addEventListener('pointerdown', e => { a = e.isPrimary ? { x: e.clientX, y: e.clientY, t: performance.now() } : null; });
  renderer.domElement.addEventListener('pointerup', e => { if (!a || Math.hypot(e.clientX - a.x, e.clientY - a.y) > 9 || performance.now() - a.t > 450) return; maus.set(e.clientX / innerWidth * 2 - 1, 1 - e.clientY / innerHeight * 2); strahl.setFromCamera(maus, kamera); const o = bodenStrahl(strahl.ray); if (o) hagelAuf(o); });
}
function bodenStrahl(r) { const p = new V(); let vor = 0; for (let t = 0.5; t < 80; t += 0.2) { r.at(t, p); if (p.y < bodenHoehe(p.x, p.z)) { let a = vor, b = t; for (let i = 0; i < 12; i++) { const m = (a + b) / 2; r.at(m, p); if (p.y < bodenHoehe(p.x, p.z)) b = m; else a = m; } r.at(b, p); p.y = bodenHoehe(p.x, p.z); return Math.abs(p.x) < 13 && p.z > -23 && p.z < 10 ? p : null; } vor = t; } return null; }
function anpassen() { renderer.setSize(innerWidth, innerHeight); kamera.aspect = innerWidth / innerHeight; kamera.updateProjectionMatrix(); if (ansichtName === 'spiel') ansicht('spiel'); }
addEventListener('resize', anpassen);
function anzeige(bps) {
  el('zSchuss').textContent = zahl.schuesse; el('zTreffer').textContent = zahl.treffer; el('zGefallen').textContent = zahl.gefallen; el('torwert').textContent = Math.round(tor.leben * 100) + ' %'; el('torbalken').firstElementChild.style.width = tor.leben * 100 + '%';
  if (!el('leistung').hidden) { const i = renderer.info, m = messung, f = x => x.toFixed(2).padStart(5); el('leistung').textContent = `${String(bps).padStart(3)} Bilder/s  Zeichnen ${f(m.bild)} ms\n${i.render.calls} Aufrufe  ${Math.round(i.render.triangles / 1000)}k Dreiecke\nGegner ${lebende.length}  Pfeile ${P.statistik().aktiv}+${P.statistik().steckend}\nRechnen ${f(m.alles)} ms (max ${f(m.max)})\n Orks ${f(m.gegner)}  Schützen ${f(m.schuetzen)}\n Pfeile ${f(m.projektile)}  Effekte ${f(m.effekte)}`; }
}

/* ================= Schleife ================= */
function fassungenWaehlen() { const px = pixelMass(); for (const l of [gegner, schuetzen]) for (const e of l) if (e.g.visible) e.fassung.waehle(kamera.position, px); }
function zeichne() { balkenStellen(); fassungenWaehlen(); const t = performance.now(); renderer.render(szene, kamera); glatt('bild', performance.now() - t); }
let letzt = performance.now(), bilder = 0, bps = 0, bt = letzt;
function schleife(t) {
  const dt = clamp((t - letzt) / 1000, 0, 0.1); letzt = t; bilder++; if (t - bt > 500) { bps = Math.round(bilder * 1000 / (t - bt)); bilder = 0; bt = t; anzeige(bps); }
  if (!pause) schritt(dt * tempo); if (ansichtName === 'folgen') folgen(dt * Math.max(1, tempo)); else steuerung.update(); zeichne(); requestAnimationFrame(schleife);
}
Object.defineProperties(KAMPF, Object.getOwnPropertyDescriptors({
  schritt, zeichne, ansicht, puppe, setzeSaat(n) { saat = n * 7919 + 13; }, setzeLeben(n) { grundleben = n; }, blick, hagelAuf, neuerGegner, alles_neu, messung, PLAETZE, folgen, setzeFeuer, setzeTempo, setzePause, TURM, TOR, DECK, LOS, VOLL, ANSICHTEN,
  get letzterSchuss() { return letzterSchuss; }, get tempo() { return tempo; }, get pause() { return pause; }, get ansichtName() { return ansichtName; },
  bild(b, h) { if (b) { renderer.setPixelRatio(1); renderer.setSize(b, h, false); kamera.aspect = b / h; kamera.updateProjectionMatrix(); } zeichne(); return renderer.domElement.toDataURL(KAMPF.jpg ? 'image/jpeg' : 'image/png', 0.93); },
  statistik() { const p = P.statistik(); return { ...zahl, gegner: gegner.length, lebend: lebende.length, flug: p.aktiv, steckend: p.steckend, faehrten: p.faehrten, projektilAufrufe: p.drawCalls, aufrufe: renderer.info.render.calls, dreiecke: renderer.info.render.triangles, geometrien: renderer.info.memory.geometries, texturen: renderer.info.memory.textures, programme: renderer.info.programs.length, objekte: (() => { let n = 0; szene.traverse(() => n++); return n; })(), messung: { ...messung }, tor: tor.leben }; },
}));   // so bleiben die Abfragen (tempo, ansichtName …) lebendig
beginn(); ansicht(params.get('ansicht') || 'spiel'); el('laden').remove();
// Alle Shader vor dem ersten Kampf übersetzen
{ const v = gegner.map(g => g.g.visible); gegner.forEach(g => { g.g.visible = true; }); await renderer.compileAsync?.(szene, kamera).catch(() => {}); gegner.forEach((g, i) => { g.g.visible = v[i]; }); }
zeichne(); KAMPF.fertig = true; letzt = performance.now(); if (!handbetrieb) requestAnimationFrame(schleife);
