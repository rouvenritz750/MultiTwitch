// Grenzwacht – Welt der Demo: Gebirgspass mit Weg, Bach, Felsen, Wald, Wehrmauer, Tor und vier Schützenständen,
// dazu Himmel, Licht und Nebel. Gelände, Wasser, Himmel und Bodentexturen entstehen hier, alle Formen kommen aus Sculta
// (turm/modelle/natur/*.glb und turm/modelle/bauten/*.glb).
//
//   import { erzeugeWelt } from './welt.js';
//   const W = await erzeugeWelt(renderer, { qualitaet: 'mittel', fortschritt: a => … });   // a = 0–1
//   szene.add(W.gruppe);            // setzt dabei Hintergrund, Nebel und Umgebungslicht der Szene (szene.fog, .environment …)
//   W.update(dt, kamera);           // je Bild: Wind, Wasser, Tor, Schattenausschnitt, Auswahl der sichtbaren Modelle
//
//   W.bodenHoehe(x, z)              Höhe genau auf dem gezeichneten Dreiecksnetz
//   W.bodenFarbe(x, z)              THREE.Color des Bodens (für Staub); dieselbe Instanz wird wiederverwendet
//   W.plaetze[i]                    { x, z, boden, deck }  deck = Höhe der Standfläche
//   W.tor.setzeZustand(anteil)      Lebensanteil des Tors: über 0,55 heil, darunter beschädigt, 0 = eingestürzt
//   W.tor.schlag(staerke = 1)       Wackeln; .stuerze() → Dauer in Sekunden; .zuruecksetzen(); .stufe 'heil'|'beschaedigt'|'truemmer'
//   W.sonne                         DirectionalLight; Schattenausschnitt folgt der Kamera
//   W.setzeQualitaet('niedrig'|'mittel'|'hoch')
//   W.feuerstellen                  [{ x, y, z }] Stellen für Flammen (z. B. fx.feuerAn)
//   W.entfernen()                   gibt Texturen und Netze frei
// Der Kern stellt am Renderer ein: SRGB, ACESFilmic mit exposure 1.05, shadowMap.enabled und PCFShadowMap.
import * as THREE from 'three';
import { ladeGlb } from '../glb.js';
import { BAU_GLSL, sorteVon } from '../modelle/bauten/stoff.js';
import { WEG_BREITE, WEG_LAENGE, TOR, PLAETZE, wegPunkt, wegAbstand, wegHoehe } from './karte.js';

const V = THREE.Vector3, { clamp, lerp } = THREE.MathUtils;
const sstep = (a, b, x) => { const t = clamp((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };
const HW = WEG_BREITE / 2;

/* ================= Stufen ================= */
const STUFEN = {
  niedrig: { schatten: 1024, bewuchs: 0.3, textur: 512, normalen: 0, nah: 13, dunst: 0, waldDichte: 0.6 },
  mittel: { schatten: 2048, bewuchs: 0.55, textur: 1024, normalen: 1, nah: 17, dunst: 1, waldDichte: 0.85 },
  hoch: { schatten: 2048, bewuchs: 0.75, textur: 1024, normalen: 1, nah: 22, dunst: 1, waldDichte: 1 },
};

/* ================= Zufall und Rauschen (ganzzahlig, auf jedem Gerät gleich) ================= */
const streu = (i, j) => { let h = Math.imul(i | 0, 374761393) + Math.imul(j | 0, 668265263) | 0; h = Math.imul(h ^ (h >>> 13), 1274126177); return ((h ^ (h >>> 16)) >>> 0) / 4294967296; };
const gitter = (x, z) => { const i = Math.floor(x), j = Math.floor(z), w = t => t * t * (3 - 2 * t), u = w(x - i), v = w(z - j); return (streu(i, j) * (1 - u) + streu(i + 1, j) * u) * (1 - v) + (streu(i, j + 1) * (1 - u) + streu(i + 1, j + 1) * u) * v; };
const wolke = (x, z) => gitter(x, z) * 0.55 + gitter(x * 2.1 + 9, z * 2.1) * 0.28 + gitter(x * 4.3, z * 4.3 + 5) * 0.17;
function wuerfel(saat) { let s = saat | 0; return () => { s = (s + 0x6D2B79F5) | 0; let t = Math.imul(s ^ (s >>> 15), 1 | s); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }

/* ================= Talform ================= */
// Fuß der Felswände links und rechts, als Stützpunkte [z, x]
const LINKS = [[-46, -9.6], [-30, -8.0], [-24, -7.6], [-20, -7.0], [-17, -6.7], [-13.5, -7.7], [-9, -8.3], [-4, -7.9], [0, -7.4], [4, -6.9], [7.75, -7.7], [13, -9.6], [30, -14]];
const RECHTS = [[-46, -2.6], [-30, -3.4], [-24, -3.7], [-20.5, -3.3], [-18.4, -2.2], [-17, 0.6], [-15.6, 4.2], [-13.2, 7.0], [-10, 7.9], [-6.5, 8.4], [-3, 9.1], [1, 8.3], [4.5, 7.6], [7.75, 9.2], [13, 10.8], [30, 15]];
function linie(l, z) {
  if (z <= l[0][0]) return l[0][1]; const n = l.length; if (z >= l[n - 1][0]) return l[n - 1][1];
  let i = 0; while (l[i + 1][0] < z) i++;
  const t = (z - l[i][0]) / (l[i + 1][0] - l[i][0]), a = l[Math.max(0, i - 1)][1], b = l[i][1], c = l[i + 1][1], d = l[Math.min(n - 1, i + 2)][1];
  return b + 0.5 * t * (c - a + t * (2 * a - 5 * b + 4 * c - d + t * (3 * (b - c) + d - a)));
}
// Abstand hinter dem Wandfuß (positiv = im Berg)
const bergAbstand = (x, z) => Math.max(linie(LINKS, z) - x, x - linie(RECHTS, z)) + (wolke(x * 0.55 + 31, z * 0.55) - 0.5) * 0.9;

/* ---------- Bach: vom linken Hang herab, am Fuß der Wand entlang, unter der Wehrmauer hindurch ---------- */
const BACH_BREITE = 0.5;
const BACH = (() => {
  const k = new THREE.CatmullRomCurve3([[-17, -18.5], [-12.5, -16.2], [-9.6, -14.6], [-7.9, -13.4], [-6.5, -11.8], [-6.0, -9.6], [-6.5, -7], [-6.7, -4.2], [-6.4, -1.4], [-5.7, 1], [-4.4, 3], [-3.9, 5], [-4.5, 6.7], [-4.93, 8], [-5.3, 10], [-5.9, 14], [-6.5, 24]].map(([x, z]) => new V(x, 0, z)), false, 'centripetal');
  return k.getSpacedPoints(150).map(p => ({ x: p.x, z: p.z, y: 0 }));
})();
const _b = { d: 0, i: 0, y: 0 };
function bachAbstand(x, z) {
  let d = 1e9, b = 0; for (let i = 0; i < BACH.length; i++) { const p = BACH[i], e = (p.x - x) ** 2 + (p.z - z) ** 2; if (e < d) { d = e; b = i; } }
  let i0 = Math.max(0, b - 1), best = d, y = BACH[b].y;
  for (let i = i0; i < Math.min(BACH.length - 1, b + 1); i++) { const p = BACH[i], q = BACH[i + 1], ex = q.x - p.x, ez = q.z - p.z, u = clamp(((x - p.x) * ex + (z - p.z) * ez) / (ex * ex + ez * ez), 0, 1), e = (p.x + ex * u - x) ** 2 + (p.z + ez * u - z) ** 2; if (e <= best) { best = e; y = lerp(p.y, q.y, u); } }
  _b.d = Math.sqrt(best); _b.i = b; _b.y = y; return _b;
}

/* ---------- Weg, hinten in die Schlucht und vorn in den Hof verlängert (nur für Farbe und Bewuchs) ---------- */
const HOFWEG = [[TOR.x, 7.4], [3.3, 9.5], [2.4, 12.5], [0.8, 17], [0, 26]], SCHLUCHT = [[-5.5, -21], [-5.8, -24], [-5.9, -30], [-6, -46]];
function zugAbstand(l, x, z) { let d = 1e9; for (let i = 1; i < l.length; i++) { const [ax, az] = l[i - 1], ex = l[i][0] - ax, ez = l[i][1] - az, u = clamp(((x - ax) * ex + (z - az) * ez) / (ex * ex + ez * ez), 0, 1); d = Math.min(d, Math.hypot(ax + ex * u - x, az + ez * u - z)); } return d; }
const _w = {};
const wegFrei = (x, z) => Math.min(wegAbstand(x, z, _w).abstand, zugAbstand(HOFWEG, x, z), zugAbstand(SCHLUCHT, x, z));

/* ---------- Höhe ---------- */
const STUETZEN = Array.from({ length: 111 }, (_, i) => { const s = i / 110 * WEG_LAENGE, p = wegPunkt(s, 0, {}); return [p.x, p.z, wegHoehe(s)]; });
function grundform(x, z) {
  const { abstand: d, s } = wegAbstand(x, z, _w);
  let h = wegHoehe(s);
  if (d > HW) { // neben dem Weg: weich gemischt aus allen Wegstücken, damit zwischen zwei Schleifen keine Stufe entsteht
    let g = 0, w = 0; for (const [px, pz, ph] of STUETZEN) { const e = (px - x) ** 2 + (pz - z) ** 2 + 0.05, f = 1 / (e * e); w += f; g += f * ph; }
    h = lerp(h, g / w, sstep(HW, 2.4, d));
  }
  const hof = sstep(5.6, 7.2, z) * (1 - sstep(12, 20, z)), r = bergAbstand(x, z), berg = Math.max(0, r);
  const frei = sstep(1.0, 3.4, Math.min(d, zugAbstand(HOFWEG, x, z))) * (1 - hof);
  h += frei * (wolke(x * 0.33 + 20, z * 0.33 + 20) - 0.44) * 1.15 + sstep(0.8, 1.5, d) * (wolke(x * 1.6, z * 1.6) - 0.5) * 0.09;
  // Hang hinter den Felswänden: steiler Fuß, dann Schulter mit Wiese und Wald, weiter hinten Berge
  if (berg > 0) h += sstep(0.6, 2.5, berg) * (2.1 + wolke(x * 0.4 + 5, z * 0.4) * 1.3) + sstep(2.4, 7.5, berg) * (1.6 + wolke(x * 0.2, z * 0.2 + 8) * 1.4) + sstep(7, 26, berg) * 9 + sstep(1.8, 4.5, berg) * (wolke(x * 0.7, z * 0.7) - 0.5) * 0.9;
  h += sstep(-24, -46, z) * 7;
  return h;
}
const PLATZHOEHE = [];
function gelaende(x, z) {
  let h = grundform(x, z);
  PLAETZE.forEach((p, i) => { const e = Math.max(Math.abs(x - p.x), Math.abs(z - p.z)); if (e < 2.4) h = lerp(PLATZHOEHE[i], h, sstep(1.2, 2.3, e)); });
  const b = bachAbstand(x, z); if (b.d < 2) h = Math.min(h, lerp(b.y - 0.24, h, sstep(0.3, 1.25, b.d)));
  return h;
}
{ // Wasserspiegel: immer bergab, knapp unter dem Ufer; Plätze eben
  PLAETZE.forEach(p => PLATZHOEHE.push(grundform(p.x, p.z)));
  let y = 1e9; for (let i = 0; i < BACH.length; i++) { const p = BACH[i], n = BACH[Math.min(BACH.length - 1, i + 1)], v = BACH[Math.max(0, i - 1)], l = Math.hypot(n.x - v.x, n.z - v.z), nx = (n.z - v.z) / l, nz = -(n.x - v.x) / l; y = p.y = Math.min(y - 0.002, grundform(p.x, p.z) - 0.1, grundform(p.x + nx * 0.8, p.z + nz * 0.8) - 0.06, grundform(p.x - nx * 0.8, p.z - nz * 0.8) - 0.06); }
}

/* ================= Geländenetz ================= */
function achse(a, b, schritt, von, bis, wuchs) {
  const n = Math.round((b - a) / schritt), v = Array.from({ length: n + 1 }, (_, i) => a + (b - a) * i / n), s0 = (b - a) / n; let s = s0;
  while (v[0] > von) { s *= wuchs; v.unshift(Math.max(von, v[0] - s)); } s = s0; while (v[v.length - 1] < bis) { s *= wuchs; v.push(Math.min(bis, v[v.length - 1] + s)); }
  return Float32Array.from(v);
}
const AX = achse(-7.6, 9, 0.305, -32, 34, 1.27), AZ = achse(-22.2, 9, 0.31, -46, 28, 1.27), NX = AX.length, NZ = AZ.length;
const suche = (a, w) => { let u = 0, o = a.length - 1; while (o - u > 1) { const m = (u + o) >> 1; if (a[m] <= w) u = m; else o = m; } return u; };

function baueGelaende() {
  const pos = new Float32Array(NX * NZ * 3), feld = new Float32Array(NX * NZ * 4), idx = [], H = new Float32Array(NX * NZ);
  for (let j = 0, k = 0; j < NZ; j++) for (let i = 0; i < NX; i++, k++) {
    const x = AX[i], z = AZ[j], h = gelaende(x, z); H[k] = h; pos.set([x, h, z], k * 3);
    feld.set([h, wegFrei(x, z), bachAbstand(x, z).d, bergAbstand(x, z)], k * 4);
  }
  // Diagonale jeder Zelle wechselnd, sonst zeigen Hänge Streifen
  for (let j = 0; j < NZ - 1; j++) for (let i = 0; i < NX - 1; i++) { const a = j * NX + i, b = a + 1, c = a + NX, d = c + 1; if ((i + j) & 1) idx.push(a, c, b, b, c, d); else idx.push(a, c, d, a, d, b); }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(pos, 3)); g.setAttribute('feld', new THREE.BufferAttribute(feld, 4)); g.setIndex(idx); g.computeVertexNormals(); g.computeBoundingSphere();
  const bodenHoehe = (x, z) => {
    x = clamp(x, AX[0], AX[NX - 1]); z = clamp(z, AZ[0], AZ[NZ - 1]);
    const i = suche(AX, x), j = suche(AZ, z), u = (x - AX[i]) / (AX[i + 1] - AX[i]), v = (z - AZ[j]) / (AZ[j + 1] - AZ[j]), n = j * NX + i, a = H[n], b = H[n + 1], c = H[n + NX], d = H[n + NX + 1];
    if ((i + j) & 1) return u + v <= 1 ? a + (b - a) * u + (c - a) * v : d + (c - d) * (1 - u) + (b - d) * (1 - v);
    return u <= v ? a + (c - a) * v + (d - c) * u : a + (b - a) * u + (d - b) * v;
  };
  return { geo: g, bodenHoehe };
}

/* ================= Texturen, auf der Grafikkarte gerechnet ================= */
// Fläche der Bodenkarten in der Welt: x0, z0, Breite, Tiefe
const KARTE = new THREE.Vector4(-17, -28, 36, 46);
const RAUSCH = /* glsl */`
  float h1(vec2 p){ vec3 a = fract(vec3(p.xyx) * .1031); a += dot(a, a.yzx + 33.33); return fract((a.x + a.y) * a.z); }
  vec2 h2(vec2 p){ vec3 a = fract(vec3(p.xyx) * vec3(.1031, .1030, .0973)); a += dot(a, a.yzx + 33.33); return fract((a.xx + a.yz) * a.zy); }
  float vn(vec2 p, float per){ vec2 i = floor(p), f = fract(p); f = f*f*f*(f*(f*6.-15.)+10.); vec2 j = mod(i, per), k = mod(i + 1., per);
    return mix(mix(h1(j), h1(vec2(k.x, j.y)), f.x), mix(h1(vec2(j.x, k.y)), h1(k), f.x), f.y); }
  float fbm(vec2 p, float per){ float s = 0., a = .5; for (int i = 0; i < 5; i++) { s += a * vn(p + float(i) * 17., per); p *= 2.; per *= 2.; a *= .5; } return s / .96875; }
`;
const VOLL_V = 'varying vec2 vUv; void main(){ vUv = uv; gl_Position = vec4(position.xy, 0., 1.); }';
// Feinzeichnung, kachelbar: R Gras, G Sand und Erde, B Fels, A Kies
const FEIN_F = /* glsl */`precision highp float; varying vec2 vUv; ${RAUSCH}
  float gras(vec2 uv){ float e = .22 * fbm(uv * 14., 14.);
    for (int l = 0; l < 6; l++) { float n = 20. + float(l) * 3., fl = float(l); vec2 p = uv * n, c = floor(p);
      for (int j = -1; j <= 1; j++) for (int i = -1; i <= 1; i++) { vec2 z = c + vec2(i, j), k = mod(z, n) + fl * 57.; vec2 o = h2(k); float r = h1(k + 9.3), w = 6.283 * (vn(uv * 3. + fl, 3.) * .8 + r * .5);
        vec2 d = vec2(cos(w), sin(w)), q = p - z - o; float t = clamp(dot(q, d), 0., 1.05), b = mix(.13, .02, t / 1.05), a = length(q - d * t - vec2(-d.y, d.x) * .05 * t * t);
        float m = smoothstep(b, b * .35, a); e = mix(e, (.3 + .62 * t) * mix(.62, 1.05, h1(k + 3.1)), m); } }
    return e; }
  vec3 zellen(vec2 p, float per){ vec2 c = floor(p); float a = 9., b = 9., id = 0.; for (int j = -1; j <= 1; j++) for (int i = -1; i <= 1; i++) { vec2 z = c + vec2(i, j), k = mod(z, per), o = h2(k) * .82 + .09; float d = length(p - z - o); if (d < a) { b = a; a = d; id = h1(k + 5.); } else if (d < b) b = d; } return vec3(a, b, id); }
  float sand(vec2 uv){ float e = .34 + .3 * fbm(uv * 9., 9.) + .16 * fbm(uv * 60., 60.) + .1 * (h1(floor(uv * 700.)) - .5);
    vec3 z = zellen(uv * 34. + .25 * fbm(uv * 30., 30.), 34.); float r = mix(.12, .4, fract(z.z * 7.)); if (z.z > .84) { float k = smoothstep(r, r * .6, z.x); e = mix(e, fract(z.z * 31.) > .5 ? .74 : .26, k * .7); }
    z = zellen(uv * 88., 88.); r = .34 * fract(z.z * 13.); if (z.z > .7) e = mix(e, fract(z.z * 57.) > .5 ? .7 : .3, smoothstep(r, r * .4, z.x) * .55); return e; }
  float fels(vec2 uv){ vec2 w = vec2(fbm(uv * 4., 4.), fbm(uv * 4. + 31., 4.)); float e = .2 + .46 * fbm(uv * 8., 8.) + .36 * fbm(uv * 26., 26.);
    vec3 a = zellen(uv * 5. + w * 3., 5.), b = zellen(uv * 19. + w * 5., 19.); float an = smoothstep(.42, .6, w.y), r1 = smoothstep(0., .05, a.y - a.x), r2 = smoothstep(0., .1, b.y - b.x);
    e += (a.z - .5) * .1 + (b.z - .5) * .08; e *= mix(1., mix(.66, 1., r1), an) * mix(.88, 1., r2); return e; }
  float kies(vec2 uv){ float e = .16; for (int l = 0; l < 2; l++) { float n = l == 0 ? 30. : 15.; vec3 z = zellen(uv * n + .3 * vn(uv * n * 2., n * 2.), n); float r = mix(.3, .5, fract(z.z * 9.)), k = sqrt(max(0., 1. - pow(z.x / r, 2.))); if (l == 0 || z.z > .5) e = mix(e * (l == 0 ? 1. : 1. - .5 * smoothstep(r * 1.35, r, z.x)), (.42 + .5 * fract(z.z * 23.)) * (.55 + .45 * k), step(z.x, r)); } return e; }
  void main(){ gl_FragColor = clamp(vec4(gras(vUv), sand(vUv), fels(vUv), kies(vUv)), 0., 1.); }`;
const NORM_F = /* glsl */`precision highp float; varying vec2 vUv; uniform sampler2D t; uniform float px; uniform vec4 w;
  vec2 n(vec4 dx, vec4 dy, vec4 s){ return vec2(dot(dx, s), dot(dy, s)); }
  void main(){ vec4 dx = texture2D(t, vUv - vec2(px, 0.)) - texture2D(t, vUv + vec2(px, 0.)), dy = texture2D(t, vUv - vec2(0., px)) - texture2D(t, vUv + vec2(0., px));
    vec2 a = w.x > .5 ? vec2(dx.r, dy.r) * 1.5 : vec2(dx.b, dy.b) * 3.2, b = w.x > .5 ? vec2(dx.g, dy.g) * 2.4 : vec2(dx.a, dy.a) * 2.2; a /= sqrt(1. + dot(a, a)); b /= sqrt(1. + dot(b, b)); gl_FragColor = vec4(a, b) * .5 + .5; }`;
// Weiche Wolken in vier Größen (kachelbar): Farbflecken, Wolkenschatten, Wasser, Dunst
const GROSS_F = `precision highp float; varying vec2 vUv; ${RAUSCH} void main(){ gl_FragColor = vec4(fbm(vUv * 4., 4.), fbm(vUv * 8. + 40., 8.), fbm(vUv * 16. + 7., 16.), fbm(vUv * 32. + 3., 32.)); }`;
// Bodenkarten. modus 0: R Weg, G kahle Erde, B Kies, A Verschattung am Boden; modus 1: RGB Farbe des Bewuchses (Wurzel), A Helligkeit des Sandes
const KARTEN_F = /* glsl */`precision highp float; varying vec2 vUv; uniform sampler2D tFeld; uniform vec4 uKarte; uniform vec4 uPlatz[4]; uniform float modus; ${RAUSCH}
  float w(vec2 p){ return fbm(p + 200., 1e4); }
  void main(){ vec2 p = uKarte.xy + vUv * uKarte.zw; vec4 f = texture2D(tFeld, vUv); float h = f.x, d = f.y, b = f.z, r = f.w, a = w(p * .9), c = w(p * 2.7 + 50.), e = w(p * .33 + 90.), g = w(p * 7. + 9.);
    float hof = smoothstep(7.4, 8.3, p.y);
    float weg = 1. - smoothstep(-.3, .3, d - (${HW.toFixed(3)} + (a - .5) * .5 + (c - .5) * .5) * mix(1., .8, hof));
    float platz = 1e3; for (int i = 0; i < 4; i++) { vec2 q = abs(p - uPlatz[i].xy); platz = min(platz, max(q.x, q.y)); }
    float bach = 1. - smoothstep(.55, 1.05, b + (c - .5) * .5), schutt = smoothstep(-1.1, .1, r + (a - .5) * 1.6) * (1. - smoothstep(.6, 1.6, r));
    if (modus < .5) {
      float kahl = max(smoothstep(.61, .76, a) * .6, 1. - smoothstep(.9, 1.5, platz + (c - .5) * .9)); kahl = max(kahl, (1. - smoothstep(.1, .6, abs(p.y - ${TOR.mauer.z.toFixed(2)}) + (c - .5) * .6)) * .8);
      kahl = max(kahl, hof * (1. - smoothstep(1., 2.8, distance(p, vec2(3.2, 8.8)) + (a - .5) * 4.)) * .85); kahl = max(kahl, hof * smoothstep(.56, .68, a) * .6); kahl = max(kahl, (1. - smoothstep(.95, 1.45, d + (c - .5) * .8)) * .55);
      gl_FragColor = vec4(weg, clamp(kahl, 0., 1.), clamp(max(bach, schutt * smoothstep(.36, .56, c + .08)), 0., 1.), 1.); return; }
    vec3 k = mix(vec3(.118, .150, .044), vec3(.245, .225, .085), smoothstep(.34, .66, a)); k = mix(k, vec3(.060, .098, .030), smoothstep(.52, .7, e) * .75); k = mix(k, vec3(.300, .235, .105), smoothstep(.55, .72, c) * .4);
    k = mix(k, vec3(.075, .115, .036), (1. - smoothstep(.8, 2.4, b)) * .65);                                           // feuchtes Ufer
    k = mix(k, vec3(.255, .215, .100), (1. - smoothstep(.9, 1.9, d)) * .5);                                            // trockener Wegrand
    k = mix(k, vec3(.120, .098, .058), smoothstep(2.2, 5.5, h + (e - .5) * 3.) * .5); k *= .86 + .3 * g;               // Heide auf den Schultern
    float spur = exp(-pow((d - .4) / .13, 2.)) * (1. - hof * .3), s = .56 + (a - .5) * .7 + (g - .5) * .5 - spur * .2 * smoothstep(.3, .6, c) + .1 * exp(-d * d * 12.);
    gl_FragColor = vec4(sqrt(k), clamp(s, 0., 1.)); }`;
const SAND = [new THREE.Color(0x927a58), new THREE.Color(0xd2bb90)], ERDE = new THREE.Color(0x645644);

function backe(renderer, q, gelaendeGeo, flecken) {
  const altZiel = renderer.getRenderTarget(), altFarbe = renderer.getClearColor(new THREE.Color()), altAlpha = renderer.getClearAlpha(), altClear = renderer.autoClear, altSchatten = renderer.shadowMap.autoUpdate;
  const kam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1), sz = new THREE.Scene(), quad = new THREE.Mesh(new THREE.PlaneGeometry(2, 2)); quad.frustumCulled = false; renderer.autoClear = true; renderer.shadowMap.autoUpdate = false; renderer.setClearColor(0x000000, 1);
  const ziel = (n, o = {}) => { const t = new THREE.WebGLRenderTarget(n, n, { depthBuffer: false, wrapS: THREE.RepeatWrapping, wrapT: THREE.RepeatWrapping, minFilter: THREE.LinearMipmapLinearFilter, magFilter: THREE.LinearFilter, generateMipmaps: true, anisotropy: 4, ...o }); return t; };
  const male = (rt, frag, uniforms = {}) => { sz.clear(); sz.add(quad); quad.material = new THREE.ShaderMaterial({ vertexShader: VOLL_V, fragmentShader: frag, uniforms, depthTest: false, depthWrite: false }); renderer.setRenderTarget(rt); renderer.render(sz, kam); quad.material.dispose(); };
  const fein = ziel(q.textur), nA = ziel(q.textur), nB = ziel(q.textur), gross = ziel(256), rand = { wrapS: THREE.ClampToEdgeWrapping, wrapT: THREE.ClampToEdgeWrapping };
  male(fein, FEIN_F); male(nA, NORM_F, { t: { value: fein.texture }, px: { value: 1 / q.textur }, w: { value: new THREE.Vector4(1) } }); male(nB, NORM_F, { t: { value: fein.texture }, px: { value: 1 / q.textur }, w: { value: new THREE.Vector4(0) } }); male(gross, GROSS_F);
  // Höhe, Abstand zu Weg, Bach und Berg: das Geländenetz von oben gezeichnet, also genau das gezeichnete Netz
  const feld = ziel(512, { ...rand, type: THREE.HalfFloatType, generateMipmaps: false, minFilter: THREE.LinearFilter, anisotropy: 1 });
  { sz.clear(); const m = new THREE.Mesh(gelaendeGeo, new THREE.ShaderMaterial({ side: THREE.DoubleSide, depthTest: false, depthWrite: false, uniforms: { uKarte: { value: KARTE } }, vertexShader: 'attribute vec4 feld; varying vec4 vF; uniform vec4 uKarte; void main(){ vF = feld; gl_Position = vec4((position.xz - uKarte.xy) / uKarte.zw * 2. - 1., 0., 1.); }', fragmentShader: 'precision highp float; varying vec4 vF; void main(){ gl_FragColor = vF; }' })); m.frustumCulled = false; sz.add(m); renderer.setRenderTarget(feld); renderer.render(sz, kam); m.material.dispose(); }
  const uK = modus => ({ tFeld: { value: feld.texture }, uKarte: { value: KARTE }, uPlatz: { value: PLAETZE.map(p => new THREE.Vector4(p.x, p.z, 0, 0)) }, modus: { value: modus } });
  const maske = ziel(1024, rand), grund = ziel(512, rand);
  male(grund, KARTEN_F, uK(1)); maske.texture.generateMipmaps = false; male(maske, KARTEN_F, uK(0));
  { // weiche Verschattung unter Felsen, Bäumen, Mauer und Ständen (nur in A, malnehmend)
    sz.clear(); const g = new THREE.InstancedBufferGeometry().copy(new THREE.PlaneGeometry(2, 2)), a = new Float32Array(flecken.length * 4), b = new Float32Array(flecken.length * 3); flecken.forEach((f, i) => { a.set([f.x, f.z, f.rx, f.rz ?? f.rx], i * 4); b.set([f.w || 0, f.k ?? 0.6, f.eckig || 2], i * 3); });
    g.setAttribute('a', new THREE.InstancedBufferAttribute(a, 4)); g.setAttribute('b', new THREE.InstancedBufferAttribute(b, 3)); g.instanceCount = flecken.length;
    const m = new THREE.Mesh(g, new THREE.ShaderMaterial({ transparent: true, depthTest: false, depthWrite: false, side: THREE.DoubleSide, blending: THREE.CustomBlending, blendSrc: THREE.ZeroFactor, blendDst: THREE.OneFactor, blendSrcAlpha: THREE.ZeroFactor, blendDstAlpha: THREE.OneMinusSrcAlphaFactor, uniforms: { uKarte: { value: KARTE } },
      vertexShader: 'attribute vec4 a; attribute vec3 b; varying vec2 q; varying vec2 k; uniform vec4 uKarte; void main(){ q = position.xy; k = b.yz; vec2 p = position.xy * a.zw; float c = cos(b.x), s = sin(b.x); p = a.xy + vec2(p.x * c + p.y * s, -p.x * s + p.y * c); gl_Position = vec4((p - uKarte.xy) / uKarte.zw * 2. - 1., 0., 1.); }',
      fragmentShader: 'precision highp float; varying vec2 q; varying vec2 k; void main(){ vec2 e = pow(abs(q), vec2(k.y)); float l = pow(e.x + e.y, 1. / k.y); gl_FragColor = vec4(0., 0., 0., k.x * smoothstep(1., .25, l)); }' })); m.frustumCulled = false; sz.add(m);
    maske.texture.generateMipmaps = true; renderer.autoClear = false; renderer.setRenderTarget(maske); if (flecken.length) renderer.render(sz, kam); renderer.autoClear = true; m.material.dispose(); g.dispose(); }
  // Farbwerte für bodenFarbe zurücklesen
  const n = 128, klein = ziel(n, { ...rand, generateMipmaps: false, minFilter: THREE.LinearFilter }), px1 = new Uint8Array(n * n * 4), px2 = new Uint8Array(n * n * 4);
  male(klein, KARTEN_F, uK(1)); renderer.readRenderTargetPixels(klein, 0, 0, n, n, px1); male(klein, KARTEN_F, uK(0)); renderer.readRenderTargetPixels(klein, 0, 0, n, n, px2); klein.dispose(); quad.geometry.dispose();
  renderer.setRenderTarget(altZiel); renderer.setClearColor(altFarbe, altAlpha); renderer.autoClear = altClear; renderer.shadowMap.autoUpdate = altSchatten;
  return { fein, nA, nB, gross, feld, maske, grund, n, px1, px2 };
}

/* ================= Stoffe ================= */
const U = { uZeit: { value: 0 }, uKarte: { value: KARTE }, tFein: { value: null }, tNA: { value: null }, tNB: { value: null }, tGross: { value: null }, tFeld: { value: null }, tMaske: { value: null }, tGrund: { value: null }, uSand0: { value: SAND[0] }, uSand1: { value: SAND[1] }, uErde: { value: ERDE } };
const KOPF_F = /* glsl */`
  uniform float uZeit; uniform vec4 uKarte; uniform sampler2D tFein, tNA, tNB, tGross, tFeld, tMaske, tGrund; uniform vec3 uSand0, uSand1, uErde; varying vec3 vWelt; varying vec3 vWN;
  vec2 kUv(vec2 p){ return (p - uKarte.xy) / uKarte.zw; }
  float innen(vec2 k){ vec2 a = smoothstep(vec2(0.), vec2(.05), k) * smoothstep(vec2(1.), vec2(.95), k); return a.x * a.y; }
  float wolken(vec2 p){ return mix(.84, 1.05, smoothstep(.36, .6, texture2D(tGross, p * .021 + uZeit * vec2(.0035, .002)).r)); }
  float gAO = 1.;`;
// Welt-Ort und Welt-Normale für alle Stoffe, dazu Eingriffe an festen Stellen des Standardstoffs
function stoff(name, opt, teile) {
  const m = new THREE.MeshStandardMaterial(opt); m.name = name;
  m.onBeforeCompile = sh => {
    Object.assign(sh.uniforms, U);
    sh.vertexShader = sh.vertexShader.replace('#include <common>', `#include <common>\nuniform float uZeit; uniform vec4 uKarte; uniform sampler2D tFeld, tGrund, tGross; varying vec3 vWelt; varying vec3 vWN;\n${teile.vKopf || ''}`)
      .replace('#include <beginnormal_vertex>', `#include <beginnormal_vertex>\n${teile.vNormale || ''}\n{ vec3 q = objectNormal;\n#ifdef USE_INSTANCING\nq = mat3(instanceMatrix) * q;\n#endif\nvWN = normalize(mat3(modelMatrix) * q); }`)
      .replace('#include <begin_vertex>', `#include <begin_vertex>\n${teile.vOrt || ''}`)
      .replace('#include <project_vertex>', `#include <project_vertex>\n{ vec4 q = vec4(transformed, 1.);\n#ifdef USE_INSTANCING\nq = instanceMatrix * q;\n#endif\nvWelt = (modelMatrix * q).xyz; }`);
    sh.fragmentShader = sh.fragmentShader.replace('#include <common>', `#include <common>\n${KOPF_F}\n${teile.fKopf || ''}`)
      .replace('#include <color_fragment>', `#include <color_fragment>\n${teile.farbe || ''}\ndiffuseColor.rgb *= wolken(vWelt.xz);`)
      .replace('#include <roughnessmap_fragment>', `#include <roughnessmap_fragment>\n${teile.rau || ''}`).replace('#include <metalnessmap_fragment>', `#include <metalnessmap_fragment>\n${teile.metall || ''}`)
      .replace('#include <normal_fragment_maps>', `#include <normal_fragment_maps>\n${teile.normale || ''}`)
      .replace('#include <aomap_fragment>', '#include <aomap_fragment>\nreflectedLight.indirectDiffuse *= gAO; reflectedLight.indirectSpecular *= gAO; reflectedLight.directDiffuse *= mix(1., gAO, .35);');
  };
  m.customProgramCacheKey = () => 'welt-' + name; return m;
}
const BODEN_F = {
  fKopf: 'vec4 gewicht(vec4 w, vec4 h){ vec4 a = w * (.35 + h); float m = max(max(a.x, a.y), max(a.z, a.w)) - .16; a = max(a - m, 0.); return a / (a.x + a.y + a.z + a.w); }\nvec2 gNeig = vec2(0.);',
  farbe: /* glsl */`{
    vec2 p = vWelt.xz, k = kUv(p); float inn = innen(k); vec4 mk = texture2D(tMaske, k); mk.rgb *= inn; mk.a = mix(1., mk.a, inn);
    vec4 gr = texture2D(tGrund, k); vec4 g1 = texture2D(tGross, p * .031), g2 = texture2D(tGross, p.yx * .117 + .3); vec3 wiese = mix(mix(vec3(.10, .115, .045), vec3(.17, .145, .07), smoothstep(.38, .62, g1.r)), gr.rgb * gr.rgb, inn);
    // zwei verdrehte Kacheln, nach Flecken gemischt: kein sichtbares Muster
    vec2 u1 = p * .24, u2 = mat2(.86, .5, -.5, .86) * p * .205 + .37; float mi = smoothstep(.44, .56, g2.g); vec4 f1 = texture2D(tFein, u1), f2 = texture2D(tFein, u2), f = mix(f1, f2, mi);
    float steil = 1. - normalize(vWN).y, fw = smoothstep(.16, .34, steil + (g2.b - .5) * .16), feldR = 0.;
    vec2 uf = abs(vWN.x) > abs(vWN.z) ? vec2(p.y, vWelt.y) : vec2(p.x, vWelt.y); vec4 ff = texture2D(tFein, uf * .22); if (fw > 0.) f.b = mix(f.b, ff.b, smoothstep(.2, .4, steil));
    float sa = smoothstep(.3, .7, mk.r + (f.g - f.r) * .3), er = mk.g, ki = mk.b;
    vec4 w = vec4(0.); w.z = fw; float rest = 1. - fw; w.w = ki * rest; rest *= 1. - ki; w.y = max(sa, er) * rest; w.x = rest * (1. - max(sa, er) * .92); w = gewicht(w, f);
    vec3 sand = mix(uSand0, uSand1, clamp(gr.a + (g2.a - .5) * .25, 0., 1.)) * (.66 + .62 * f.g), erde = uErde * mix(.85, 1.1, g2.r) * (.5 + .9 * f.g);
    vec3 fels = mix(vec3(.17, .165, .155), vec3(.25, .24, .22), g2.r) * (.22 + 1.5 * f.b), kies = mix(vec3(.17, .16, .145), vec3(.31, .285, .25), g2.g) * (.35 + 1.25 * f.a); kies *= mix(1., .55, smoothstep(.55, .95, ki) * step(texture2D(tFeld, k).z, .8));
    vec3 gras = wiese * (.55 + 1.25 * f.r) * mix(vec3(1.), vec3(1.12, 1.03, .8), smoothstep(.55, .9, f.r) * .6);
    diffuseColor.rgb = gras * w.x + mix(erde, sand, sa) * w.y + fels * w.z + kies * w.w; gAO = mk.a;
#ifdef NORMALEN
    vec4 a1 = texture2D(tNA, u1), a2 = texture2D(tNA, u2), b1 = texture2D(tNB, u1); gNeig = ((mix(a1.xy, a2.xy, mi) - .5) * 1.5 * w.x + (mix(a1.zw, a2.zw, mi) - .5) * 1.15 * w.y + (b1.xy - .5) * 2.4 * w.z + (b1.zw - .5) * 1.7 * w.w);
#endif
  }`,
  rau: 'roughnessFactor = .96;',
  normale: '#ifdef NORMALEN\n{ vec3 q = normalize(vWN); q = normalize(vec3(q.x + gNeig.x, q.y, q.z + gNeig.y)); normal = normalize((viewMatrix * vec4(q, 0.)).xyz); }\n#endif',
};
// Fels: Punktfarben des Modells, dazu feine Zeichnung von drei Seiten, Moos auf flachen Stellen und weicher Übergang in den Boden
const FELS_F = {
  vKopf: 'attribute float rauheit; varying float vGross;', vOrt: '#ifdef USE_INSTANCING\nvGross = rauheit * 8. * length(instanceMatrix[1].xyz);\n#else\nvGross = rauheit * 8.;\n#endif',
  fKopf: 'varying float vGross; vec3 gDreh = vec3(0.);',
  farbe: /* glsl */`{
    vec3 n = normalize(vWN), a = pow(abs(n), vec3(4.)); a /= a.x + a.y + a.z; vec2 ux = vWelt.zy * .27, uy = vWelt.xz * .27, uz = vWelt.xy * .27 + .4; float f = texture2D(tFein, ux).b * a.x + texture2D(tFein, uy).b * a.y + texture2D(tFein, uz).b * a.z;
    vec4 g = texture2D(tGross, vWelt.xz * .13 + vWelt.y * .07); vec2 k = kUv(vWelt.xz); float inn = innen(k); vec4 gr = texture2D(tGrund, k), mk = texture2D(tMaske, k);
    float korn = texture2D(tFein, (abs(n.y) > .6 ? vWelt.xz : abs(n.x) > abs(n.z) ? vWelt.zy : vWelt.xy) * .93 + .2).b; diffuseColor.rgb *= (.30 + 1.05 * f) * (.45 + 1.0 * korn) * mix(.84, 1.12, g.g) * 1.12;
    float hb = vWelt.y - texture2D(tFeld, k).r, moos = smoothstep(.55, .86, n.y + (g.b - .5) * .55 + (f - .5) * .3) * smoothstep(.35, .6, g.r + .12); vec3 wiese = mix(vec3(.12, .13, .05), gr.rgb * gr.rgb, inn);
    float fg = texture2D(tFein, vWelt.xz * .3).r; diffuseColor.rgb = mix(diffuseColor.rgb, wiese * (.62 + .5 * fg + .35 * f), moos * .72);
    float naht = (1. - smoothstep(-.02, min(.35 + g.b * .3, vGross * .38), hb)) * inn; vec3 bod = mix(wiese * .8, mix(uErde, uSand0, mk.r), max(mk.r, mk.g * .7)); diffuseColor.rgb = mix(diffuseColor.rgb, bod * (.45 + .9 * f), naht * .75); gAO = mix(.62, 1., smoothstep(-.1, min(.9, vGross), hb)) * mix(.75, 1., f);
#ifdef NORMALEN
    vec2 nx = texture2D(tNB, ux).xy - .5, ny = texture2D(tNB, uy).xy - .5, nz = texture2D(tNB, uz).xy - .5; gDreh = (vec3(0., nx.y, nx.x) * a.x + vec3(ny.x, 0., ny.y) * a.y + vec3(nz.x, nz.y, 0.) * a.z) * 2.3;
#endif
  }`,
  rau: 'roughnessFactor = .92;',
  normale: '#ifdef NORMALEN\nnormal = normalize(normal + (viewMatrix * vec4(gDreh, 0.)).xyz);\n#endif',
};
const WIND_K = 'float wind(vec2 p){ return sin(uZeit * 1.5 + p.x * .5 + p.y * .32) * .6 + sin(uZeit * 3.3 + p.x * 1.4 - p.y * .7) * .28; }';
const EIGEN = '\n#ifdef USE_INSTANCING\nvec3 ip = instanceMatrix[3].xyz; float is = length(instanceMatrix[1].xyz);\n#else\nvec3 ip = modelMatrix[3].xyz; float is = 1.;\n#endif\n';
const baumStoff = { vKopf: WIND_K + ' varying float vHoch;', vOrt: EIGEN + 'vHoch = position.y; { float b = wind(ip.xz); float k = position.y * position.y * .0042; transformed.x += b * k; transformed.z += b * k * .5; transformed.xz += (vec2(sin(uZeit * 4.1 + position.y * 9. + ip.x), cos(uZeit * 3.6 + position.x * 8.)) * .006) * smoothstep(.3, 1.2, length(position.xz) * 2.); }',
  fKopf: 'varying float vHoch;', farbe: 'gAO = mix(.5, 1., smoothstep(0., 1.6, vHoch)); diffuseColor.rgb *= mix(vec3(.86, .92, .9), vec3(1.1, 1.06, .86), texture2D(tGross, vWelt.xz * .08).g);', rau: 'roughnessFactor = .95;', normale: 'normal = normalize(vNormal);' };
// Gras, Farn, Busch: unten Farbe des Bodens, oben die eigene; Normalen fast senkrecht, damit Büschel weich im Licht stehen
const krautStoff = { vKopf: WIND_K + ' varying vec4 vKraut;', vNormale: 'objectNormal = normalize(objectNormal + vec3(0., 2.2, 0.));',
  vOrt: EIGEN + '{ float b = wind(ip.xz * 1.7), k = position.y * is; transformed.xz += vec2(b, b * .45) * k * k * .55 / is; vec2 q = (ip.xz - uKarte.xy) / uKarte.zw; vec3 g = textureLod(tGrund, q, 0.).rgb; vKraut = vec4(g * g, k); }',
  fKopf: 'varying vec4 vKraut;', farbe: '{ float o = smoothstep(.0, .3, vKraut.w); vec3 e = diffuseColor.rgb; float l = dot(vKraut.rgb, vec3(.3, .6, .1)) / max(.02, dot(e, vec3(.3, .6, .1))); diffuseColor.rgb = mix(vKraut.rgb * .85, mix(e, e * l, .55) * 1.25, .25 + .75 * o); gAO = mix(.55, 1., o); }', rau: 'roughnessFactor = .95;', normale: 'normal = normalize(vNormal);' };   // Halme von beiden Seiten gleich hell
const fein = t => `\n#ifdef NORMALEN\n${t}\n#endif\n`;       // Maserung, Steinkorn und Rost (turm/modelle/bauten/stoff.js) nur in mittel und hoch
const bautenStoff = { vKopf: 'attribute float rauheit; attribute float metall; varying vec2 vRM;' + fein(BAU_GLSL.vKopf), vOrt: 'vRM = vec2(rauheit, metall);' + fein(BAU_GLSL.vOrt + ' vSorte.w *= 8.;'), fKopf: 'varying vec2 vRM;' + fein(BAU_GLSL.fKopf),
  rau: 'roughnessFactor = max(vRM.x, .3); if (vRM.x < .004) totalEmissiveRadiance += diffuseColor.rgb * (1.6 + .7 * sin(uZeit * 5. + vWelt.x * 20.) * sin(uZeit * 3.1));' + fein(BAU_GLSL.rau), metall: '#ifdef NORMALEN\n' + BAU_GLSL.metall + '\n#else\nmetalnessFactor = vRM.y * .8;\n#endif', normale: fein(BAU_GLSL.normale),
  farbe: fein(BAU_GLSL.farbe) + '{ vec2 k = kUv(vWelt.xz); float hb = vWelt.y - texture2D(tFeld, k).r, g = texture2D(tGross, vWelt.xz * .4 + vWelt.y * .3).b; float s = (1. - smoothstep(0., .22 + g * .25, hb)); diffuseColor.rgb = mix(diffuseColor.rgb * mix(.9, 1.1, g), uErde * .7, s * .55); gAO = mix(.6, 1., smoothstep(-.05, .5, hb)); }' };
const tuchStoff = { ...bautenStoff, vKopf: bautenStoff.vKopf + ' uniform vec4 uTuch;', vOrt: bautenStoff.vOrt + ' { float a = clamp((uTuch.x - position.y) / uTuch.y, 0., 1.), b = sin(uZeit * 2.6 - a * 5. + position.x * 3.) * .5 + sin(uZeit * 4.3 - a * 8.) * .25; transformed.z += (b * .11 + .05) * a; transformed.x += sin(uZeit * 1.9 - a * 4.) * .035 * a; }' };

/* ================= Netze aus den GLB-Teilen ================= */
// Alle Stücke eines Teils zu einem indizierten Netz mit Punktfarbe, Rauheit und Metall
function netz(stuecke, matrizen = null) {
  const l = []; for (const m of matrizen || [null]) for (const s of stuecke) l.push([s, m]);
  let n = 0, k = 0; for (const [{ geo }] of l) { n += geo.attributes.position.count; k += geo.index ? geo.index.count : geo.attributes.position.count; }
  const pos = new Float32Array(n * 3), nor = new Float32Array(n * 3), far = new Uint8Array(n * 4), rau = new Uint8Array(n), met = new Uint8Array(n), sor = new Int8Array(n * 4), idx = n > 65535 ? new Uint32Array(k) : new Uint16Array(k), v = new V(), nm = new THREE.Matrix3(); let o = 0, i0 = 0;
  for (const [{ geo, mat }, m] of l) {
    const p = geo.attributes.position, q = geo.attributes.normal, c = geo.attributes.color, so = sorteVon(mat.name); if (m) { nm.getNormalMatrix(m); v.fromArray(so).applyMatrix3(nm).normalize().toArray(so); }
    for (let i = 0; i < p.count; i++) { v.fromBufferAttribute(p, i); if (m) v.applyMatrix4(m); v.toArray(pos, (o + i) * 3); v.fromBufferAttribute(q, i); if (m) v.applyMatrix3(nm).normalize(); v.toArray(nor, (o + i) * 3); for (let a = 0; a < 3; a++) far[(o + i) * 4 + a] = Math.round(255 * Math.sqrt(clamp(mat.farbe[a] * (c ? c.array[i * 3 + a] : 1), 0, 1))); far[(o + i) * 4 + 3] = 255; rau[o + i] = mat.leuchten?.some(l => l > 0) ? 0 : Math.max(4, mat.rauheit * 255); met[o + i] = mat.metall * 255; for (let a = 0; a < 4; a++) sor[(o + i) * 4 + a] = Math.round(so[a] * (a < 3 ? 127 : 127 / 8)); }
    if (geo.index) for (let i = 0; i < geo.index.count; i++) idx[i0++] = geo.index.array[i] + o; else for (let i = 0; i < p.count; i++) idx[i0++] = i + o; o += p.count;
  }
  // Farben liegen als Wurzel in 8 Bit (feiner im Dunkeln) und werden hier wieder zu linearen Werten
  const f3 = new Float32Array(n * 3); for (let i = 0; i < n; i++) for (let a = 0; a < 3; a++) f3[i * 3 + a] = (far[i * 4 + a] / 255) ** 2;
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(pos, 3)); g.setAttribute('normal', new THREE.BufferAttribute(nor, 3)); g.setAttribute('color', new THREE.BufferAttribute(f3, 3)); g.setAttribute('rauheit', new THREE.BufferAttribute(rau, 1, true)); g.setAttribute('metall', new THREE.BufferAttribute(met, 1, true)); if (sor.some(v => v)) g.setAttribute('sorte', new THREE.BufferAttribute(sor, 4, true)); g.setIndex(new THREE.BufferAttribute(idx, 1)); g.computeBoundingBox(); g.computeBoundingSphere(); return g;
}
// Fertige Netze (mit denselben Feldern) aneinanderhängen
function sammle(l) {
  const g = new THREE.BufferGeometry(), idx = []; let o = 0; for (const n of l) { for (const i of n.index.array) idx.push(i + o); o += n.attributes.position.count; }
  for (const name of ['position', 'normal', 'color', 'rauheit', 'metall', 'sorte']) { const v = l.find(n => n.attributes[name]).attributes[name], k = v.itemSize, a = new v.array.constructor(o * k); let q = 0; for (const n of l) { if (n.attributes[name]) a.set(n.attributes[name].array, q); q += n.attributes.position.count * k; } g.setAttribute(name, new THREE.BufferAttribute(a, k, v.normalized)); }
  g.setIndex(idx); g.computeBoundingBox(); g.computeBoundingSphere(); return g;
}
// Grobe Fassung für Schatten und Ferne: Punkte je Rasterzelle zusammenziehen, entartete und doppelte Dreiecke weglassen
function grob(g, zelle) {
  const p = g.attributes.position, f = g.attributes.color, nr = new Map(), sum = [], von = new Uint32Array(p.count), idx = [], da = new Set();
  for (let i = 0; i < p.count; i++) { const x = p.getX(i), y = p.getY(i), z = p.getZ(i), k = Math.round(x / zelle) + '|' + Math.round(y / zelle) + '|' + Math.round(z / zelle); let n = nr.get(k); if (n === undefined) { nr.set(k, n = sum.length); sum.push([0, 0, 0, 0, 0, 0, 0]); } const s = sum[n]; s[0] += x; s[1] += y; s[2] += z; s[3]++; s[4] += f.getX(i); s[5] += f.getY(i); s[6] += f.getZ(i); von[i] = n; }
  const q = g.index.array; for (let i = 0; i < q.length; i += 3) { const a = von[q[i]], b = von[q[i + 1]], c = von[q[i + 2]]; if (a === b || b === c || a === c) continue; const m = Math.min(a, b, c), k = a === m ? `${a},${b},${c}` : b === m ? `${b},${c},${a}` : `${c},${a},${b}`; if (da.has(k)) continue; da.add(k); idx.push(a, b, c); }
  const n = new THREE.BufferGeometry(), feld = k => new THREE.Float32BufferAttribute(sum.flatMap(s => [s[k] / s[3], s[k + 1] / s[3], s[k + 2] / s[3]]), 3); n.setAttribute('position', feld(0)); n.setAttribute('color', feld(4)); for (const a of ['rauheit', 'metall']) n.setAttribute(a, new THREE.BufferAttribute(new Uint8Array(sum.length).fill(g.attributes[a].array[0]), 1, true)); n.setIndex(idx); n.computeVertexNormals(); n.computeBoundingSphere(); n.computeBoundingBox(); return n;
}
// Netz, das nur in die Schattenkarte zeichnet: Im Bild ist seine Anzahl 0
function nurSchatten(geo, mat, n) { const im = new THREE.InstancedMesh(geo, mat, Math.max(1, n)); im.frustumCulled = false; im.castShadow = true; im.count = 0; im.anzahl = n; im.onBeforeShadow = () => { im.count = im.anzahl; }; im.onAfterShadow = () => { im.count = 0; }; return im; }
const dreiecke = g => (g.index ? g.index.count : g.attributes.position.count) / 3;

/* ---------- Platzhalter, solange ein Modell fehlt ---------- */
const stueck = (geo, farbe, rauheit = 0.9, metall = 0) => { if (!geo.attributes.normal) geo.computeVertexNormals(); return { geo, mat: { farbe: new THREE.Color(farbe).toArray(), rauheit, metall } }; };
const kasten = (b, h, t, x, y, z, farbe, rx = 0, ry = 0, rz = 0) => stueck(new THREE.BoxGeometry(b, h, t).applyMatrix4(new THREE.Matrix4().makeRotationFromEuler(new THREE.Euler(rx, ry, rz)).setPosition(x, y, z)), farbe);
function brocken(b, h, t, saat, fein = 3, farbe = 0x8b867c) {
  const g = new THREE.IcosahedronGeometry(1, fein), p = g.attributes.position, v = new V();
  for (let i = 0; i < p.count; i++) { v.fromBufferAttribute(p, i); const k = 0.82 + (wolke(v.x * 1.3 + saat, v.y * 1.6 + v.z * 1.3 + saat) - 0.5) * 0.9, e = 1 / Math.max(Math.abs(v.x), Math.abs(v.y), Math.abs(v.z)) * 0.55 + 0.45; v.multiplyScalar(k * e); p.setXYZ(i, v.x * b / 2, Math.max(-0.1, (v.y * 0.5 + 0.42) * h), v.z * t / 2); }
  g.computeVertexNormals(); return [stueck(g, farbe)];
}
function ersatz(name) {
  const [art, nr] = [name.replace(/_?\d.*$/, ''), +(name.match(/\d/) || [1])[0]], holz = 0x80603c, dunkel = 0x59402a;
  if (art === 'wand') return brocken(5.6, 4.2 + nr * 0.4, 2.4, nr * 7, 5); if (art === 'klippe') return brocken(3.4, 4.6, 2.6, nr * 13, 5);
  if (art === 'fels') return brocken(1, 0.62, 0.8, nr * 3, 3); if (art === 'geroell') return brocken(0.5, 0.12, 0.4, nr * 5, 1); if (art === 'stumpf') return [stueck(new THREE.CylinderGeometry(0.13, 0.19, 0.32, 9).translate(0, 0.14, 0), dunkel)];
  if (art === 'nadel') return [stueck(new THREE.CylinderGeometry(0.05, 0.11, 0.9, 6).translate(0, 0.4, 0), 0x4a3522), ...[0, 1, 2, 3, 4].map(i => stueck(new THREE.ConeGeometry(0.95 - i * 0.17, 1.15 - i * 0.08, 9).translate(0, 0.95 + i * 0.62, 0), 0x2d4527))];
  if (art === 'busch') return brocken(0.7, 0.45, 0.6, nr * 3, 2, 0x47592c);
  if (art === 'gras' || art === 'farn') { const p = []; for (let i = 0; i < 9; i++) { const w = i * 2.4, h = (art === 'farn' ? 0.2 : 0.16) + 0.05 * (i % 3), r = 0.06, c = Math.cos(w), s = Math.sin(w), b = 0.012; p.push(c * r * 0.4 - s * b, 0, s * r * 0.4 + c * b, c * r * 0.4 + s * b, 0, s * r * 0.4 - c * b, c * r * 1.8, h, s * r * 1.8); } const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(p, 3)); return [stueck(g, 0x8d9450)]; }
  if (name === 'stand') { const l = []; for (let i = 0; i < 9; i++) l.push(kasten(0.18, 0.06, 1.7, -0.76 + i * 0.19, 1.47, 0, holz)); for (const a of [-1, 1]) for (const b of [-1, 1]) l.push(kasten(0.14, 1.85, 0.14, a * 0.74, 0.52, b * 0.74, dunkel)); for (const b of [-1, 1]) l.push(kasten(1.7, 0.1, 0.1, 0, 1.38, b * 0.74, dunkel), kasten(1.75, 0.07, 0.06, 0, 0.8, b * 0.74, dunkel, 0, 0, b * 0.6)); return l; }
  if (art === 'mauer') return Array.from({ length: 9 }, (_, i) => kasten(0.215, 1.15, 0.2, -0.89 + i * 0.2225, 0.32, 0, holz)); if (name === 'mauer_pfosten') return [kasten(0.3, 1.55, 0.3, 0, 0.57, 0, dunkel)];
  if (art === 'tor_heil' || art === 'tor_beschaedigt') { const l = []; for (let i = 0; i < 9; i++) if (name === 'tor_heil' || i % 4 !== 2) l.push(kasten(0.225, 0.92, 0.09, -0.92 + i * 0.23, 0.46, 0, holz)); for (const y of [0.24, 0.74]) l.push(kasten(2.06, 0.13, 0.05, 0, y, 0.07, dunkel)); return l; }
  if (art === 'truemmer') return [kasten(0.32, 0.9, 0.09, -0.85 + (nr - 1) * 0.34, 0.46, 0, holz)];
  if (name === 'wachfeuer') return [stueck(new THREE.CylinderGeometry(0.3, 0.36, 0.14, 12).translate(0, 0.07, 0), 0x55504a)]; if (name === 'banner_stange') return [kasten(0.05, 1.7, 0.05, 0, 0.85, 0, dunkel), kasten(0.5, 0.04, 0.04, 0, 1.6, 0, dunkel)];
  if (name === 'banner_tuch') return [stueck(new THREE.PlaneGeometry(0.44, 0.85, 4, 8).translate(0, 1.16, 0.03), 0x7d2f28)]; if (name === 'karren') return [kasten(1.1, 0.3, 0.65, 0, 0.4, 0, holz)]; return [stueck(new THREE.CylinderGeometry(0.16, 0.16, 0.44, 12).translate(0, 0.22, 0), holz)];
}
const DATEIEN = {
  'natur/felsen': ['wand_1', 'wand_2', 'wand_3', 'klippe_1', 'klippe_2', 'fels_1', 'fels_2', 'fels_3', 'fels_4', 'geroell_1', 'geroell_2', 'geroell_3'],
  'natur/baeume': ['nadel_1', 'nadel_2', 'nadel_3', 'nadel_1_fern', 'nadel_2_fern', 'nadel_3_fern', 'stumpf_1', 'stumpf_2'],
  'natur/buesche': ['busch_1', 'busch_2', 'farn_1', 'farn_2', 'gras_1', 'gras_2', 'gras_3'],
  'bauten/stand': ['stand'], 'bauten/mauer': ['mauer_1', 'mauer_2', 'mauer_pfosten'], 'bauten/tor': ['tor_heil', 'tor_beschaedigt', 'truemmer_1', 'truemmer_2', 'truemmer_3', 'truemmer_4', 'truemmer_5', 'truemmer_6'],
  'bauten/deko': ['wachfeuer', 'banner_stange', 'banner_tuch', 'karren', 'fass_1', 'fass_2'],
};
async function ladeModelle(fortschritt) {
  const teile = {}, fehlt = []; let fertig = 0; const n = Object.keys(DATEIEN).length;
  await Promise.all(Object.entries(DATEIEN).map(async ([datei, namen]) => {
    const glb = await ladeGlb(new URL(`../modelle/${datei}.glb`, import.meta.url).href).catch(() => null);
    for (const name of namen) { teile[name] = glb?.teile[name]; if (!teile[name]?.length) { teile[name] = ersatz(name); fehlt.push(name); } }
    fortschritt(0.7 * ++fertig / n);
  }));
  return { teile, fehlt };
}

/* ================= Viele gleiche Modelle ================= */
// Jede Art hat feste Orte. Vor dem Zeichnen werden nur die sichtbaren ausgewählt, fern eine einfachere Fassung.
// Schatten wirft ein eigenes Netz (gern die Fernfassung): Es zeichnet nur in die Schattenkarte, im Bild ist seine Anzahl 0.
class Art {
  constructor(gruppe, { name, geo, fern = null, schatten = null, mat, liste, wald = false, kraut = false }) {
    Object.assign(this, { name, liste, wald, kraut, geo }); const n = this.n = liste.length; this.m = new Float32Array(n * 16); this.k = new Float32Array(n * 4); this.f = new Float32Array(n * 3); this.rang = new Float32Array(n); this.klein = new Uint8Array(n); this.mass = new Float32Array(n); this.fernAb = 1e9; this.dichte = 1;
    const D = new THREE.Object3D(), v = new V(), c = new THREE.Color(), s = geo.boundingSphere; D.rotation.order = 'YXZ';
    liste.forEach((p, i) => { D.position.set(p.x, p.y, p.z); D.rotation.set(p.rx || 0, p.ry || 0, p.rz || 0); D.scale.set(p.sx ?? p.s ?? 1, p.sy ?? p.s ?? 1, p.sz ?? p.s ?? 1); D.updateMatrix(); D.matrix.toArray(this.m, i * 16); v.copy(s.center).applyMatrix4(D.matrix); this.k.set([v.x, v.y, v.z, s.radius * Math.max(D.scale.x, D.scale.y, D.scale.z)], i * 4); c.set(p.ton ?? 0xffffff); if (p.hell) c.multiplyScalar(p.hell); c.toArray(this.f, i * 3); this.rang[i] = p.rang ?? 0; this.klein[i] = p.klein ? 1 : 0; this.mass[i] = Math.min(1.6, p.s ?? 1.6); });
    const mache = (g, zusatz) => { const im = new THREE.InstancedMesh(g, mat, Math.max(1, n)); im.name = name + zusatz; im.frustumCulled = false; im.instanceMatrix.setUsage(THREE.DynamicDrawUsage); im.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(Math.max(1, n) * 3).fill(1), 3); im.receiveShadow = true; im.count = 0; gruppe.add(im); return im; };
    this.nah = mache(geo, ''); this.fern = fern && mache(fern, '_fern');
    if (schatten) { const im = this.wurf = nurSchatten(schatten, mat, n); im.name = name + '_schatten'; im.anzahl = 0; im.instanceMatrix.setUsage(THREE.DynamicDrawUsage); gruppe.add(im); }
  }
  waehle(fr, ort, wurf) {
    let a = 0, b = 0, c = 0; const { m, k, f, nah, fern, wurf: w } = this, setze = (im, j, i) => { im.instanceMatrix.array.set(m.subarray(i * 16, i * 16 + 16), j * 16); if (im.instanceColor) im.instanceColor.array.set(f.subarray(i * 3, i * 3 + 3), j * 3); };
    for (let i = 0; i < this.n; i++) {
      if (this.rang[i] >= this.dichte) continue; const x = k[i * 4], y = k[i * 4 + 1], z = k[i * 4 + 2], r = k[i * 4 + 3]; let da = true, sch = !!w;
      for (let e = 0; e < 5; e++) { const p = fr.planes[e === 4 ? 4 : e], n = p.normal, q = n.x * x + n.y * y + n.z * z + p.constant; if (q < -r - 0.5) { da = false; if (q + Math.max(0, n.x * wurf.x + n.y * wurf.y + n.z * wurf.z) * r * 1.6 < -r - 0.5) { sch = false; break; } } }
      if (da) { if (fern && Math.hypot(x - ort.x, y - ort.y, z - ort.z) * ort.w > this.fernAb * this.mass[i]) setze(fern, b++, i); else setze(nah, a++, i); }
      if (sch && !this.klein[i]) setze(w, c++, i);
    }
    for (const [im, n] of [[nah, a], [fern, b], [w, c]]) if (im) { if (im === w) w.anzahl = n; else im.count = n; im.visible = n > 0; im.instanceMatrix.clearUpdateRanges(); im.instanceMatrix.addUpdateRange(0, n * 16); im.instanceMatrix.needsUpdate = true; if (!im.instanceColor) continue; im.instanceColor.clearUpdateRanges(); im.instanceColor.addUpdateRange(0, n * 3); im.instanceColor.needsUpdate = true; }
  }
}

/* ================= Verteilung ================= */
const mauerTeile = []; { const v = TOR.breite / 2 + 0.3; for (let i = 0; i < 6; i++) mauerTeile.push(TOR.x - v - 1 - i * 2); for (let i = 0; i < 4; i++) mauerTeile.push(TOR.x + v + 1 + i * 2); }
const SCHUSS = []; for (const p of PLAETZE) for (let s = 1; s < WEG_LAENGE; s += 0.6) { const w = wegPunkt(s, 0, {}); if (Math.hypot(w.x - p.x, w.z - p.z) < 10) SCHUSS.push([p.x, p.z, w.x, w.z, wegHoehe(s) + 0.35]); }
const WEGORTE = Array.from({ length: 150 }, (_, i) => { const p = wegPunkt(i / 149 * WEG_LAENGE, 0, {}); return [p.x, p.z]; });
// Steht ein Ding von Höhe h und Halbmesser r in einer Schusslinie (Stand → Weg) oder verdeckt es aus der Spielkamera den Weg?
function stoert(x, z, y, h, r) {
  for (const [ax, az, bx, bz, by] of SCHUSS) { const ex = bx - ax, ez = bz - az, u = ((x - ax) * ex + (z - az) * ez) / (ex * ex + ez * ez); if (u < 0 || u > 1.02) continue; if (Math.hypot(ax + ex * u - x, az + ez * u - z) < r + 0.12 && y + h > lerp(by + 1.9, by, u) - 0.1) return true; }
  const tief = h * 1.12; for (const [px, pz] of WEGORTE) { if (pz > z + r || pz < z - tief - 0.4) continue; const t = clamp((z - pz) / tief, 0, 1); for (const q of [0.05, 0.22]) if (Math.abs(px - (x - q * (z - pz))) < HW * 0.75 + r * (1 - t * 0.75)) return true; }
  for (const p of PLAETZE) { if (Math.max(Math.abs(x - p.x), Math.abs(z - p.z)) < 1.05 + r) return true; for (const q of [0.05, 0.22]) if (z > p.z && z - p.z < tief + 0.6 && Math.abs(x - q * (z - p.z) - p.x) < 0.9 + r) return true; }
  return false;
}
function verteile(boden, geos) {
  const O = {}, r = wuerfel(4711), flecken = []; for (const n of [...DATEIEN['natur/felsen'], 'nadel_1', 'nadel_2', 'nadel_3', 'stumpf_1', 'stumpf_2', ...DATEIEN['natur/buesche']]) O[n] = [];
  const mass = n => { const b = geos[n].boundingBox; return { b: b.max.x - b.min.x, h: b.max.y, t: b.max.z - b.min.z }; }, zu = (a, b) => a + (b - a) * r();
  /* Felswände: entlang beider Talränder, zum Tal gedreht, überlappend; darüber eine zweite, zurückgesetzte Reihe */
  const waende = (l, seite, von, bis) => {
    let z = von, i = 0; while (z < bis) {
      const x = linie(l, z), e = 0.6, dx = linie(l, z + e) - linie(l, z - e), n = Math.hypot(dx, 2 * e), nx = seite * 2 * e / n, nz = -seite * dx / n;     // nach innen ins Tal
      const art = 'wand_' + (1 + (i * 2 + (seite > 0 ? 0 : 1)) % 3), g = mass(art), s = zu(0.8, 1.05), vorn = z > 5.5 ? 0.72 : 1, sy = s * vorn * zu(0.75, 1) * (seite > 0 && z > -8 ? 0.8 : 1), px = x - nx * 0.7, pz = z - nz * 0.7;
      const schritt = g.b * s * 0.76 * Math.max(0.35, 2 * e / n), b = bachAbstand(px, pz).d;
      if (b > 1.9) { O[art].push({ x: px, z: pz, y: boden(x + nx * 0.4, z + nz * 0.4) - 0.35, ry: Math.atan2(nx, nz) + zu(-0.22, 0.22), sx: s, sy, sz: s, hell: zu(0.88, 1.08) }); flecken.push({ x: x + nx * 0.25, z: z + nz * 0.25, rx: g.b * s * 0.62, rz: 1.15, w: Math.atan2(nx, nz), k: 0.5, eckig: 3 }); }
      if (i % 2 === (seite > 0 ? 0 : 1)) { const k = 'klippe_' + (1 + i % 4 / 2 | 0), q = zu(1.9, 3.1), kx = x - nx * q, kz = z - nz * q; if (bachAbstand(kx, kz).d > 2.3 && O[k]) O[k].push({ x: kx, z: kz, y: boden(kx, kz) - 1.1, ry: Math.atan2(nx, nz) + zu(-0.6, 0.6), s: zu(0.65, 0.95) * vorn, hell: zu(0.85, 1.05) }); }
      z += schritt; i++;
    }
  };
  waende(LINKS, 1, -27, 12); waende(RECHTS, -1, -27, 12.5);
  // Mauerenden laufen in den Fels
  for (const [n, x, z, ry, s] of [['klippe_1', 9.6, 6.4, -0.9, 0.62], ['klippe_2', 10.9, 8.3, -0.5, 0.66], ['wand_2', 11.2, 9.6, -0.9, 0.7], ['klippe_2', -9.6, 8.9, 0.8, 0.62]]) { O[n].push({ x, z, y: boden(x, z) - 0.9, ry, s, hell: 0.98 }); flecken.push({ x, z, rx: 1.5, k: 0.5 }); }
  { // Klemmblock über der Schlucht: Die Gegner kommen darunter aus dem Dunkel hervor
    const g = mass('fels_1'), s = 4.7 / g.b; O.fels_1.push({ x: -5.2, z: -20.5, y: 1.5 + 1.75, ry: 0.35, rx: 0.12, sx: s * 1.4, sy: 1.9 / g.h, sz: 3.3 / g.t, hell: 0.85 }, { x: -7.5, z: -20.2, y: 3.2, ry: 1.9, sx: 1.7, sy: 2.2, sz: 1.7, hell: 0.9 }); flecken.push({ x: -5.5, z: -21.5, rx: 2.6, rz: 2.7, k: 0.85, eckig: 3 }); }
  /* Felsen und Geröll */
  const fels = (x, z, s, i) => { const n = 'fels_' + (s > 0.62 ? [1, 3][i % 2] : 1 + i % 4), g = mass(n); O[n].push({ x, z, y: boden(x, z) - g.h * s * 0.16, ry: r() * 6.28, rx: zu(-0.15, 0.15), rz: zu(-0.15, 0.15), s, klein: s < 0.5, hell: zu(0.9, 1.15) }); flecken.push({ x, z, rx: g.b * s * 0.78, k: 0.55 }); for (let k = 0; k < 3; k++) { const w = r() * 6.28, d = g.b * s * zu(0.5, 0.9), gx = x + Math.cos(w) * d, gz = z + Math.sin(w) * d; if (wegFrei(gx, gz) > 1.05) O['geroell_' + (1 + k)].push({ x: gx, z: gz, y: boden(gx, gz) - 0.015, ry: r() * 6.28, s: zu(0.6, 1.2), hell: zu(0.85, 1.15), rang: 0.3 * k }); } };
  for (let v = 0, n = 0; v < 900 && n < 34; v++) { const x = zu(-7.6, 9), z = zu(-19, 6.6), d = wegFrei(x, z), g = r(), s = g < 0.72 ? zu(0.3, 0.6) : zu(0.65, 1.15), b = bergAbstand(x, z); if (d < 0.98 + s * 1.05 || b > 0.3 || bachAbstand(x, z).d < 0.4 || (b < -1.6 && r() < 0.6)) continue; if (stoert(x, z, boden(x, z), 0.55 * s, 0.45 * s)) continue; fels(x, z, s, n++); }
  for (let i = 6; i < BACH.length - 14; i += 3) for (const q of [-1, 1]) { const p = BACH[i], w = BACH[i + 1], l = Math.hypot(w.x - p.x, w.z - p.z), e = zu(0.5, 0.85) * q, x = p.x + (w.z - p.z) / l * e, z = p.z - (w.x - p.x) / l * e; if (r() < 0.6 && wegFrei(x, z) > 1.1) { const n = 'geroell_' + (1 + i % 3); O[n].push({ x, z, y: boden(x, z) - 0.03, ry: r() * 6.28, s: zu(0.9, 1.7), hell: zu(0.75, 1.05) }); if (r() < 0.3) { const g = zu(0.22, 0.42); O['fels_' + (1 + i % 4)].push({ x: x + 0.1 * q, z, y: boden(x, z) - 0.08 * g, ry: r() * 6.28, s: g, klein: true, hell: 0.8 }); } } }
  // Kleine Steine am Wegrand, damit die Kante des Weges lebt
  for (let s = 1; s < WEG_LAENGE - 1; s += 0.42) for (const q of [-1, 1]) if (r() < 0.34) { const p = wegPunkt(s, q * zu(0.98, 1.3), {}); O['geroell_' + (1 + (s * 7 | 0) % 3)].push({ x: p.x, z: p.z, y: boden(p.x, p.z) - 0.012, ry: r() * 6.28, s: zu(0.45, 1), hell: zu(0.95, 1.25), rang: r() * 0.9 }); }
  /* Wald auf den Schultern, einzelne Bäume im Tal, wo sie nichts verdecken */
  const baeume = []; for (let v = 0; v < 5200 && baeume.length < 190; v++) {
    const x = zu(-24, 26), z = zu(-38, 15), b = bergAbstand(x, z), i = v % 3, g = mass('nadel_' + (i + 1)), s = zu(0.7, 1.12) * (4 / g.h), R = 0.62 * s * g.b / 2 + 0.12, h = g.h * s; if (b > -0.3 && b < 1.5) continue; if (b > 0 && wolke(x * 0.35 + 3, z * 0.35) < 0.42) continue; if (b < 0 && r() < 0.5) continue; if (z > (b > 0 ? 9.4 : 5.5)) continue;
    if (wegFrei(x, z) < Math.max(1.7, 0.95 + g.b * s * 0.52) || bachAbstand(x, z).d < 1.1 || (Math.abs(z - TOR.z) < 1.2 && b < 0.5)) continue; if (baeume.some(p => Math.hypot(p.x - x, p.z - z) < 1.15 + R * 0.6)) continue; const y = boden(x, z); if (stoert(x, z, y, h, R)) continue;
    baeume.push({ x, z }); O['nadel_' + (i + 1)].push({ x, z, y: y - 0.08, ry: r() * 6.28, rx: zu(-0.03, 0.03), rz: zu(-0.03, 0.03), s, hell: zu(0.85, 1.15), rang: b > 2.5 ? r() : 0 }); flecken.push({ x, z, rx: R * 1.9, k: 0.6 }); }
  const setze = (namen, n, h, breit, frei, bedingung, masse) => { for (let v = 0, k = 0; v < n * 25 && k < n; v++) { const x = zu(-9.5, 11), z = zu(-21, 9.6), d = wegFrei(x, z); if (d < frei || bachAbstand(x, z).d < 0.62 || !bedingung(x, z, d)) continue; const a = namen[v % namen.length], g = mass(a), s = zu(masse[0], masse[1]), y = boden(x, z); if (h && d < 0.95 + g.b * s * 0.52) continue; if (h && stoert(x, z, y, g.h * s, g.b * s * 0.4)) continue; if (PLAETZE.some(p => Math.max(Math.abs(x - p.x), Math.abs(z - p.z)) < 1.1)) continue; O[a].push({ x, z, y: y - 0.02, ry: r() * 6.28, rx: zu(-0.1, 0.1), rz: zu(-0.1, 0.1), s, hell: zu(0.85, 1.2), rang: r() }); if (breit) flecken.push({ x, z, rx: g.b * s * breit, k: 0.5 }); k++; } };
  setze(['stumpf_1', 'stumpf_2'], 7, 1, 0.9, 1.4, (x, z) => { const b = bergAbstand(x, z); return b < -0.6 && z < 6; }, [0.5, 0.75]);
  setze(['busch_1', 'busch_2'], 46, 1, 0.8, 1.35, (x, z) => { const b = bergAbstand(x, z); return z < 7 && (b > -1.5 || wolke(x * 0.6, z * 0.6 + 40) > 0.6) && !(b > 0.05 && b < 1.6); }, [0.75, 1.25]);
  setze(['farn_1', 'farn_2'], 190, 0, 0, 1.15, (x, z) => { const b = bergAbstand(x, z); return z < 7.2 && b < 0.1 && (b > -1.2 || bachAbstand(x, z).d < 1.5 || wolke(x * 0.7 + 60, z * 0.7) > 0.64); }, [0.8, 1.35]);
  setze(['gras_1', 'gras_2', 'gras_3'], 2000, 0, 0, 0.92, (x, z, d) => { const b = bergAbstand(x, z); if (b > 0 && b < 1.7) return false; if (Math.abs(z - TOR.z) < 0.3) return r() < 0.25; const w = wolke(x * 0.9 + 7, z * 0.9); return d < 1.35 ? r() < 0.55 : w > 0.44 || r() < 0.1; }, [0.7, 1.4]);
  return { O, flecken };
}

/* ================= Wasser, Dunst, Himmel ================= */
function baueBach() {
  const Q = 5, n = BACH.length, pos = [], uv = [], idx = [], gef = []; let l = 0;
  for (let i = 0; i < n; i++) { const p = BACH[i], a = BACH[Math.max(0, i - 1)], b = BACH[Math.min(n - 1, i + 1)], e = Math.hypot(b.x - a.x, b.z - a.z), nx = (b.z - a.z) / e, nz = -(b.x - a.x) / e; if (i) l += Math.hypot(p.x - a.x, p.z - a.z); const breit = BACH_BREITE * 1.9;
    for (let q = 0; q <= Q; q++) { const t = q / Q * 2 - 1; pos.push(p.x + nx * t * breit, p.y, p.z + nz * t * breit); uv.push(t, l); gef.push(clamp((a.y - b.y) / e, 0, 1.5)); if (i && q) { const c = i * (Q + 1) + q; idx.push(c, c - Q - 1, c - 1, c - 1, c - Q - 1, c - Q - 2); } } }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); g.setAttribute('gef', new THREE.Float32BufferAttribute(gef, 1)); g.setIndex(idx);
  const m = new THREE.Mesh(g, new THREE.ShaderMaterial({ transparent: true, depthWrite: false, side: THREE.DoubleSide, fog: true, uniforms: { ...THREE.UniformsUtils.clone(THREE.UniformsLib.fog), uZeit: U.uZeit, uKarte: U.uKarte, tGross: U.tGross, tFeld: U.tFeld, uSonne: { value: new V() } },
    vertexShader: 'attribute float gef; varying vec3 vW; varying vec2 vU; varying float vG;\n#include <fog_pars_vertex>\nvoid main(){ vU = uv; vG = gef; vW = position; vec4 mvPosition = modelViewMatrix * vec4(position, 1.); gl_Position = projectionMatrix * mvPosition;\n#include <fog_vertex>\n}',
    fragmentShader: /* glsl */`uniform float uZeit; uniform vec4 uKarte; uniform sampler2D tGross, tFeld; uniform vec3 uSonne; varying vec3 vW; varying vec2 vU; varying float vG;
      #include <common>
      #include <fog_pars_fragment>
      void main(){ vec2 k = (vW.xz - uKarte.xy) / uKarte.zw; float tief = vW.y - texture2D(tFeld, k).r; if (tief < .004) discard; float v = .55 + vG * 1.6; vec2 u = vec2(vU.x * .42, vU.y * .3);
        vec2 r1 = texture2D(tGross, u * vec2(1.2, .7) - vec2(0., uZeit * .09 * v)).ba, r2 = texture2D(tGross, u * vec2(2., 1.) + vec2(.3, -uZeit * .15 * v)).ab, w = r1 + r2 - 1.;
        float z1 = texture2D(tGross, vec2(vU.x * .55 + .1 * w.x, vU.y * .055 - uZeit * .034 * v)).b, z2 = texture2D(tGross, vec2(vU.x * .9 + .12 * w.y + .5, vU.y * .1 - uZeit * .055 * v)).g;                 // Schlieren längs der Strömung
        vec3 n = normalize(vec3(w.x * 1.1, 1., w.y * 1.1)), a = normalize(cameraPosition - vW); float fr = .05 + .7 * pow(1. - max(dot(n, a), 0.), 4.); vec3 c = mix(vec3(.110, .105, .062), vec3(.022, .042, .031), smoothstep(.03, .2, tief)) * (.75 + .5 * z2); c = mix(c, vec3(.50, .56, .56), fr);
        c += vec3(1., .88, .66) * pow(max(dot(reflect(-uSonne, n), a), 0.), 70.) * .7; float ufer = 1. - smoothstep(.0, .05, tief), z3 = texture2D(tGross, vec2(vU.x * 1.5 + .15 * w.y, vU.y * .16 - uZeit * .08 * v)).a, fall = smoothstep(.12, .8, vG), s = smoothstep(.63, .86, z1 * .42 + z2 * .34 + z3 * .3 + fall * .26 + ufer * .05); c = mix(c, vec3(.58, .61, .56) * (.75 + .5 * z3), s * (.4 + .5 * fall));
        gl_FragColor = vec4(c, clamp(smoothstep(.0, .06, tief) * (.45 + smoothstep(.05, .22, tief) * .42) + s * .35, 0., .95));
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
        #include <fog_fragment>
      }` }));
  m.name = 'bach'; m.renderOrder = 1; return m;
}
function baueDunst(boden) {
  const orte = [[-5.6, -23.5, 7, 2.6], [-3, -20.5, 7, 2.2], [-7, -17, 7, 2.2], [4, -17, 9, 2.6], [8, -12.5, 8, 2.6], [-8.5, -11, 8, 2.4], [9.5, -6, 7, 2.2]], g = new THREE.InstancedBufferGeometry().copy(new THREE.PlaneGeometry(1, 1)), a = new Float32Array(orte.length * 4), b = new Float32Array(orte.length * 2);
  orte.forEach(([x, z, w, h], i) => { a.set([x, boden(x, z) + h * 0.3, z, i * 0.37], i * 4); b.set([w, h], i * 2); }); g.setAttribute('a', new THREE.InstancedBufferAttribute(a, 4)); g.setAttribute('b', new THREE.InstancedBufferAttribute(b, 2)); g.instanceCount = orte.length;
  const m = new THREE.Mesh(g, new THREE.ShaderMaterial({ transparent: true, depthWrite: false, uniforms: { uZeit: U.uZeit, uKarte: U.uKarte, tGross: U.tGross, tFeld: U.tFeld, uFarbe: { value: new THREE.Color() } },
    vertexShader: 'attribute vec4 a; attribute vec2 b; varying vec2 vU; varying vec3 vW; varying float vI; void main(){ vU = uv; vI = a.w; vec3 r = vec3(viewMatrix[0][0], viewMatrix[1][0], viewMatrix[2][0]); vec3 q = a.xyz + r * position.x * b.x + vec3(0., 1., 0.) * position.y * b.y; q.x += sin(cos(a.w * 9.) + a.w * 40.) * .4; vW = q; gl_Position = projectionMatrix * viewMatrix * vec4(q, 1.); }',
    fragmentShader: 'uniform float uZeit; uniform vec4 uKarte; uniform sampler2D tGross, tFeld; uniform vec3 uFarbe; varying vec2 vU; varying vec3 vW; varying float vI; void main(){ vec2 q = vU * 2. - 1.; float n = texture2D(tGross, vec2(vU.x * .5 + vI + uZeit * .006, vU.y * .22 + vI * 3.)).r, m = texture2D(tGross, vec2(vU.x * .3 - uZeit * .009, vU.y * .2 + vI)).g; float a = smoothstep(1., .15, length(q * vec2(1., 1.05))) * smoothstep(.34, .7, n * .6 + m * .5) ; a *= smoothstep(.0, .9, vW.y - texture2D(tFeld, (vW.xz - uKarte.xy) / uKarte.zw).r); gl_FragColor = vec4(uFarbe, a * .5); }' }));
  m.name = 'dunst'; m.frustumCulled = false; m.renderOrder = 30; return m;
}
const HIMMEL = { oben: new THREE.Color(0x84a6c4), mitte: new THREE.Color(0xb4c6cd), dunst: new THREE.Color(0xc3c6bd), sonne: new THREE.Color(0xffe3b0) };
function baueHimmel(richtung) {
  const s = c => ({ value: c.clone().convertLinearToSRGB() });
  const m = new THREE.Mesh(new THREE.SphereGeometry(90, 32, 20), new THREE.ShaderMaterial({ side: THREE.BackSide, depthWrite: false, fog: false, uniforms: { tGross: U.tGross, uZeit: U.uZeit, uO: s(HIMMEL.oben), uM: s(HIMMEL.mitte), uD: s(HIMMEL.dunst), uS: s(HIMMEL.sonne), uR: { value: richtung } },
    vertexShader: 'varying vec3 vR; void main(){ vR = position; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.); gl_Position.z = gl_Position.w * .99999; }',
    fragmentShader: /* glsl */`uniform sampler2D tGross; uniform float uZeit; uniform vec3 uO, uM, uD, uS, uR; varying vec3 vR;
      void main(){ vec3 r = normalize(vR); float h = r.y; vec3 c = mix(uD, uM, smoothstep(.0, .16, h)); c = mix(c, uO, smoothstep(.12, .75, h)); float s = max(dot(r, uR), 0.); c += (uS - c * .6) * (pow(s, 6.) * .22 + pow(s, 60.) * .4);
        vec2 p = r.xz / (max(h, .02) + .14); vec4 a = texture2D(tGross, p * .06 + uZeit * .0006), b = texture2D(tGross, p * .17 + .4 + uZeit * .0011); float w = smoothstep(.5, .72, a.r * .7 + b.g * .32 + .02) * smoothstep(.02, .22, h); c = mix(c, mix(vec3(.94, .92, .88), vec3(.78, .80, .83), smoothstep(.55, .75, b.b)), w * .7);
        // ferne Bergketten im Dunst
        float az = atan(r.x, -r.z) / 6.2832; for (int i = 0; i < 3; i++) { float f = float(i), n = texture2D(tGross, vec2(az * (2. + f) + f * .3, .13 + f * .21)).r * .7 + texture2D(tGross, vec2(az * (7. + f * 3.), .6 + f * .1)).g * .3, k = .24 - f * .055 + (n - .5) * (.5 - f * .1); c = mix(c, mix(uD, vec3(.42, .49, .53), .22 + f * .16), smoothstep(.006, -.006, h - k)); }
        c = mix(uD, c, smoothstep(-.02, .05, h)); gl_FragColor = vec4(c, 1.); }` }));
  m.name = 'himmel'; m.frustumCulled = false; m.renderOrder = -10; return m;
}
function umgebungslicht(renderer, richtung) {
  const u = new THREE.Scene(), g = new THREE.SphereGeometry(10, 32, 20), p = g.attributes.position, c = new Float32Array(p.count * 3), f = new THREE.Color(), n = new V(), bod = new THREE.Color(0x5a5038), hor = new THREE.Color(0xcfd2c8), ob = new THREE.Color(0x7d9fc4);
  for (let i = 0; i < p.count; i++) { n.fromBufferAttribute(p, i).normalize(); f.copy(bod).lerp(hor, sstep(-0.12, 0.1, n.y)).lerp(ob, sstep(0.15, 0.85, n.y)); const s = Math.max(0, n.dot(richtung)) ** 20; c.set([f.r + s * 2.6, f.g + s * 2.1, f.b + s * 1.4], i * 3); }
  g.setAttribute('color', new THREE.BufferAttribute(c, 3)); const m = new THREE.Mesh(g, new THREE.MeshBasicMaterial({ vertexColors: true, side: THREE.BackSide, toneMapped: false })); u.add(m); const pm = new THREE.PMREMGenerator(renderer), rt = pm.fromScene(u, 0.03); pm.dispose(); g.dispose(); m.material.dispose(); return rt;
}

/* ================= Tor ================= */
function baueTor(teile, mat, boden, zusatz) {
  const g = new THREE.Group(), y = boden(TOR.x, TOR.z), fluegel = new THREE.Group(); g.name = 'tor'; g.position.set(TOR.x, y, TOR.z); g.add(fluegel);
  const mache = (n, el) => { const m = new THREE.Mesh(netz(teile[n]), mat); m.name = n; m.castShadow = m.receiveShadow = true; el.add(m); return m; }, heil = mache('tor_heil', fluegel), schaden = mache('tor_beschaedigt', fluegel);
  const stuecke = [1, 2, 3, 4, 5, 6].map(i => { // jedes Trümmerstück dreht sich um seine eigene Mitte
    const m = mache('truemmer_' + i, g), c = m.geometry.boundingBox.getCenter(new V()), gr = m.geometry.boundingBox.getSize(new V()); m.geometry.translate(-c.x, -c.y, -c.z); m.geometry.computeBoundingBox(); m.geometry.computeBoundingSphere();
    const z = streu(i, 71), w = streu(i, 13), dreh = new THREE.Quaternion().setFromEuler(new THREE.Euler(-Math.PI / 2 + (z - 0.5) * 0.24, (w - 0.5) * 1.5, (z - 0.5) * 0.3, 'YXZ')), ziel = new V(c.x * 1.12 + (w - 0.5) * 0.35, 0, 0.28 + c.y * 0.75 + z * 0.55), v = new V(); let tief = 1e9;
    const p = m.geometry.attributes.position; for (let k = 0; k < p.count; k++) { v.fromBufferAttribute(p, k).applyQuaternion(dreh); tief = Math.min(tief, v.y - (boden(TOR.x + ziel.x + v.x, TOR.z + ziel.z + v.z) - y)); } ziel.y = -tief + 0.004 + i * 0.0015;
    return { m, start: c, ziel, dreh, gr, warte: 0.04 + 0.22 * w * (1 - c.y), fall: 0.5 + 0.16 * z }; });
  let anteil = 1, wackeln = 0, kraft = 1, uhr = -1; const T = { stufe: 'heil', dauer: 1.25 };
  const zeige = () => { heil.visible = T.stufe === 'heil'; schaden.visible = T.stufe === 'beschaedigt'; for (const s of stuecke) s.m.visible = T.stufe === 'truemmer'; zusatz?.(T.stufe); };
  const stelle = t => { for (const s of stuecke) { const u = clamp((t - s.warte) / s.fall, 0, 1), e = clamp((t - s.warte - s.fall) / 0.34, 0, 1), f = u * u; s.m.position.lerpVectors(s.start, s.ziel, u * (1.6 - 0.6 * u)); s.m.position.y = lerp(s.start.y, s.ziel.y, f) + Math.sin(u * Math.PI) * 0.1 + Math.abs(Math.sin(e * Math.PI)) * 0.07 * (1 - e); s.m.quaternion.identity().slerp(s.dreh, clamp(u * 1.04, 0, 1) ** 1.35); if (e > 0 && e < 1) s.m.rotateX(Math.sin(e * Math.PI * 2) * 0.05 * (1 - e)); } };
  Object.assign(T, {
    setzeZustand(a) { a = clamp(+a || 0, 0, 1); if (a <= 0) { T.stuerze(); return; } anteil = a; const neu = a > 0.55 ? 'heil' : 'beschaedigt'; if (neu !== T.stufe) { if (T.stufe === 'heil') { wackeln = 1; kraft = 1.8; } T.stufe = neu; uhr = -1; zeige(); } },
    schlag(staerke = 1) { if (T.stufe === 'truemmer') return; wackeln = 1; kraft = clamp(staerke, 0.2, 3); },
    stuerze() { if (T.stufe !== 'truemmer') { T.stufe = 'truemmer'; uhr = 0; anteil = 0; stelle(0); zeige(); } return T.dauer; },
    zuruecksetzen() { anteil = 1; wackeln = 0; uhr = -1; T.stufe = 'heil'; fluegel.rotation.set(0, 0, 0); fluegel.position.set(0, 0, 0); zeige(); },
  });
  const update = dt => {
    if (uhr >= 0) { uhr += dt; stelle(uhr); if (uhr > T.dauer) uhr = -1; }
    if (wackeln > 0) wackeln = Math.max(0, wackeln - dt * 2.6); const w = wackeln * wackeln * kraft, t = (1 - wackeln) * 26, neig = T.stufe === 'beschaedigt' ? 0.05 * (1 - anteil / 0.55) : 0;   // je weniger Leben, desto schiefer hängt es
    fluegel.rotation.x = Math.sin(t) * 0.045 * w + neig; fluegel.rotation.z = Math.sin(t * 0.7 + 1) * 0.008 * w - neig * 0.35; fluegel.position.z = Math.cos(t) * 0.012 * w;
  };
  zeige(); return { gruppe: g, T, update };
}

/* ================= Welt ================= */
export async function erzeugeWelt(renderer, { qualitaet = 'mittel', fortschritt = () => {}, sonnenstand = null } = {}) {
  let Q = STUFEN[qualitaet] || STUFEN.mittel, stufe = STUFEN[qualitaet] ? qualitaet : 'mittel';
  const zeiten = {}; let uhr = performance.now(); const messe = n => { const t = performance.now(); zeiten[n] = Math.round(t - uhr); uhr = t; };
  const gruppe = new THREE.Group(); gruppe.name = 'welt'; const { teile, fehlt } = await ladeModelle(fortschritt); messe('laden'); const { geo: gGeo, bodenHoehe } = baueGelaende(), geos = {}; for (const n of [...DATEIEN['natur/felsen'], ...DATEIEN['natur/baeume'], ...DATEIEN['natur/buesche']]) geos[n] = netz(teile[n]);
  for (const n of DATEIEN['natur/felsen']) geos[n].attributes.rauheit.array.fill(clamp(geos[n].boundingBox.max.y / 8, 0, 1) * 255);
  messe('gelaende'); const { O, flecken } = verteile(bodenHoehe, geos); messe('verteilen'); fortschritt(0.8);
  for (const p of PLAETZE) flecken.push({ x: p.x, z: p.z, rx: 1.45, k: 0.62, eckig: 4 }); for (const x of mauerTeile) flecken.push({ x, z: TOR.z + 0.05, rx: 1.25, rz: 0.62, k: 0.6, eckig: 4 }); flecken.push({ x: TOR.x, z: TOR.z, rx: 1.4, rz: 0.5, k: 0.4, eckig: 4 });

  /* Licht */
  const richtung = new V(...(sonnenstand || [-0.74, 0.66, 0.12])).normalize(), sonne = new THREE.DirectionalLight(0xffddb0, 3.8); sonne.name = 'sonne'; sonne.castShadow = true; sonne.shadow.bias = -0.0007; sonne.shadow.normalBias = 0.02; sonne.shadow.radius = 2.2; sonne.shadow.camera.near = 1; sonne.shadow.camera.far = 60;
  const himmelslicht = new THREE.HemisphereLight(0xb4cbe8, 0x5c5038, 0.42); gruppe.add(sonne, sonne.target, himmelslicht);
  const nebel = new THREE.Fog(HIMMEL.dunst.clone(), 23, 64), szenen = new Set(); let umgebung = umgebungslicht(renderer, richtung);

  /* Texturen und Stoffe */
  let tex = null; const setzeTexturen = () => { const alt = tex; tex = backe(renderer, Q, gGeo, flecken); for (const [u, n] of [['tFein', 'fein'], ['tNA', 'nA'], ['tNB', 'nB'], ['tGross', 'gross'], ['tFeld', 'feld'], ['tMaske', 'maske'], ['tGrund', 'grund']]) { U[u].value = tex[n].texture; alt?.[n].dispose(); } }; setzeTexturen(); messe('texturen'); fortschritt(0.9);
  const S = { boden: stoff('boden', { color: 0xffffff }, BODEN_F), fels: stoff('fels', { vertexColors: true }, FELS_F), baum: stoff('baum', { vertexColors: true, side: THREE.DoubleSide }, baumStoff), kraut: stoff('kraut', { vertexColors: true, side: THREE.DoubleSide }, krautStoff), bauten: stoff('bauten', { vertexColors: true }, bautenStoff), tuch: stoff('tuch', { vertexColors: true, side: THREE.DoubleSide }, tuchStoff) };

  S.schatten = new THREE.MeshStandardMaterial(); const boden = new THREE.Mesh(gGeo, S.boden); boden.name = 'boden'; boden.receiveShadow = true; gruppe.add(boden);
  const bach = baueBach(); bach.material.uniforms.uSonne.value = richtung; gruppe.add(bach); const himmel = baueHimmel(richtung); gruppe.add(himmel); const dunst = baueDunst(bodenHoehe); dunst.material.uniforms.uFarbe.value.copy(HIMMEL.dunst).convertLinearToSRGB(); gruppe.add(dunst);

  /* Natur */
  const arten = [], art = (name, o) => { if (O[name]?.length) arten.push(new Art(gruppe, { name, geo: geos[name], liste: O[name], ...o })); };
  for (const n of DATEIEN['natur/felsen']) { const k = n.startsWith('geroell') ? 0 : n.startsWith('fels') ? 1 : 2; art(n, { mat: S.fels, fern: k > 1 ? null : grob(geos[n], k ? 0.17 : 0.09), schatten: k ? grob(geos[n], k === 1 ? 0.24 : 0.6) : null }); }
  for (const n of ['nadel_1', 'nadel_2', 'nadel_3']) art(n, { mat: S.baum, fern: geos[n + '_fern'], schatten: geos[n + '_fern'], wald: true });
  for (const n of ['stumpf_1', 'stumpf_2']) art(n, { mat: S.bauten }); for (const n of ['busch_1', 'busch_2']) art(n, { mat: S.kraut }); for (const n of ['farn_1', 'farn_2', 'gras_1', 'gras_2', 'gras_3']) art(n, { mat: S.kraut, kraut: true });

  /* Bauten: Stände als Instanzen, Mauer, Pfosten und Lager zu einem Netz zusammengefasst (spart Zeichenaufrufe) */
  const plaetze = PLAETZE.map((p, i) => ({ x: p.x, z: p.z, boden: bodenHoehe(p.x, p.z), deck: bodenHoehe(p.x, p.z) + p.hoehe, ry: [0.0, 0.12, -0.1, 0.16][i] }));
  { const g = netz(teile.stand), im = new THREE.InstancedMesh(g, S.bauten, 4), w = nurSchatten(grob(g, 0.075), S.schatten, 4), D = new THREE.Object3D(); plaetze.forEach((p, i) => { D.position.set(p.x, p.boden, p.z); D.updateMatrix(); im.setMatrixAt(i, D.matrix); w.setMatrixAt(i, D.matrix); }); im.receiveShadow = true; w.name = 'staende_schatten'; gruppe.add(w); im.name = 'staende'; im.computeBoundingSphere(); gruppe.add(im); }
  const mm = (x, z, ry = 0, s = 1, sy = s, tief = 0) => new THREE.Matrix4().compose(new V(x, bodenHoehe(x, z) - tief, z), new THREE.Quaternion().setFromEuler(new THREE.Euler(0, ry, 0)), new V(s, sy, s)), lager = [], dazu = (name, ...m) => { for (const x of m) lager.push([name, x]); };
  const eben = bodenHoehe(TOR.x, TOR.z), mauerM = x => new THREE.Matrix4().makeTranslation(x, eben, TOR.z);
  for (const n of ['mauer_1', 'mauer_2']) { const g = netz(teile[n]); arten.push(new Art(gruppe, { name: n, geo: g, mat: S.bauten, schatten: grob(g, 0.11), liste: mauerTeile.filter((_, i) => (i % 2 ? 'mauer_1' : 'mauer_2') === n).map(x => ({ x, y: eben, z: TOR.z })) })); }
  const pfB = teile.mauer_pfosten.reduce((h, s) => { s.geo.computeBoundingBox(); return Math.max(h, s.geo.boundingBox.max.y); }, 0); for (const a of [-1, 1]) dazu('mauer_pfosten', mauerM(TOR.x + a * (TOR.breite / 2 + 0.15)).scale(new V(1.05, 1.35 / pfB, 1.05))); dazu('mauer_pfosten', mauerM(mauerTeile[3] + 1), mauerM(mauerTeile[3] - 1));
  const FEUER = [0.35, 9.55], BANNER = [[1.55, 8.15], [5.25, 8.15]]; dazu('wachfeuer', mm(...FEUER)); dazu('karren', mm(6.7, 9.35, 0.5)); dazu('fass_1', mm(5.9, 8.45, 0.4), mm(-1.6, 8.4, 2)); dazu('fass_2', mm(6.25, 8.5, 1.4), mm(-1.2, 8.5, 0.3)); for (const [x, z] of BANNER) dazu('banner_stange', mm(x, z));
  { const m = new THREE.Mesh(sammle(lager.map(([n, x]) => netz(teile[n], [x]))), S.bauten); m.name = 'lager'; m.receiveShadow = true; const w = nurSchatten(grob(m.geometry, 0.13), S.schatten, 1); w.setMatrixAt(0, new THREE.Matrix4()); w.name = 'lager_schatten'; gruppe.add(m, w); }
  { const g = netz(teile.banner_tuch), im = new THREE.InstancedMesh(g, S.tuch, BANNER.length); BANNER.forEach(([x, z], i) => im.setMatrixAt(i, mm(x, z))); im.castShadow = im.receiveShadow = true; im.name = 'banner'; im.computeBoundingSphere(); gruppe.add(im); const b = g.boundingBox, alt = S.tuch.onBeforeCompile; S.tuch.onBeforeCompile = sh => { alt(sh); sh.uniforms.uTuch = { value: new THREE.Vector4(b.max.y, b.max.y - b.min.y, 0, 0) }; }; }
  const tor = baueTor(teile, S.bauten, bodenHoehe); gruppe.add(tor.gruppe);

  /* Bodenfarbe aus den zurückgelesenen Karten, gleiche Mischung wie im Bild (ohne Feinzeichnung) */
  const _f = new THREE.Color(), _s = new THREE.Color();
  function bodenFarbe(x, z) { const { n, px1, px2 } = tex, i = clamp(Math.round((x - KARTE.x) / KARTE.z * n - 0.5), 0, n - 1), j = clamp(Math.round((z - KARTE.y) / KARTE.w * n - 0.5), 0, n - 1), k = (j * n + i) * 4, w = sstep(0.3, 0.7, px2[k] / 255), e = px2[k + 1] / 255 * 0.9; _f.setRGB((px1[k] / 255) ** 2, (px1[k + 1] / 255) ** 2, (px1[k + 2] / 255) ** 2); _s.copy(ERDE).lerp(_a.copy(SAND[0]).lerp(SAND[1], px1[k + 3] / 255), w); return _f.lerp(_s, Math.max(w, e)); }
  const _a = new THREE.Color();

  /* Auswahl und Schattenausschnitt nach der Kamera */
  const _gr = new THREE.Vector2(), fr = new THREE.Frustum(), pv = new THREE.Matrix4(), alt = new THREE.Matrix4().makeScale(0, 0, 0), wurf = richtung.clone().multiplyScalar(-1), r1 = new V(0, 1, 0).cross(richtung).normalize(), r2 = new V().crossVectors(richtung, r1), ecke = new V(), rk = new V(); let neu = true;
  const anders = () => { const a = alt.elements, b = pv.elements; for (let i = 0; i < 16; i++) if (Math.abs(a[i] - b[i]) > (i > 11 ? 0.25 : 0.006)) return true; return false; };
  function sichtbar(kamera) {
    kamera.updateMatrixWorld(); pv.multiplyMatrices(kamera.projectionMatrix, kamera.matrixWorldInverse); if (!neu && !anders()) return; neu = false; alt.copy(pv); fr.setFromProjectionMatrix(pv); const ort = rk.setFromMatrixPosition(kamera.matrixWorld); ort.w = Math.tan(kamera.fov * Math.PI / 360) / kamera.zoom / 0.4245 * clamp(844 / renderer.getSize(_gr).y, 0.6, 2);   // Maß für die Größe im Bild: 1 bei 46° und 844 Punkten Bildhöhe
    for (const a of arten) a.waehle(fr, ort, wurf);
    // sichtbarer Boden im Raster der Sonne: kleinstes Rechteck, auf ganze Texel gerundet, damit Schattenkanten beim Schieben nicht flimmern
    let himmelDa = false, u0 = 1e9, u1 = -1e9, v0 = 1e9, v1 = -1e9; for (let i = 0; i <= 4; i++) for (let j = 0; j <= 4; j++) { ecke.set(i / 2 - 1, j / 2 - 1, 0.5).unproject(kamera).sub(ort).normalize(); let t = ecke.y < -0.02 ? (ort.y - 0.4) / -ecke.y : 60; t = Math.min(t, 60); himmelDa ||= ecke.y > -0.03; const x = clamp(ort.x + ecke.x * t, -10, 11), z = clamp(ort.z + ecke.z * t, -24, 11.5); for (const y of [0, 1.6]) { ecke.set(x, y, z); const u = ecke.dot(r1), v = ecke.dot(r2); u0 = Math.min(u0, u); u1 = Math.max(u1, u); v0 = Math.min(v0, v); v1 = Math.max(v1, v); } ecke.set(0, 0, 0); }
    himmel.visible = himmelDa;
    const b = Math.ceil((u1 - u0 + 1) / 2) * 2, h = Math.ceil((v1 - v0 + 1) / 2) * 2, tu = b / Q.schatten, tv = h / Q.schatten, cu = Math.round((u0 + u1) / 2 / tu) * tu, cv = Math.round((v0 + v1) / 2 / tv) * tv, sc = sonne.shadow.camera;
    sonne.target.position.set(0, 0, 0).addScaledVector(r1, cu).addScaledVector(r2, cv); sonne.position.copy(sonne.target.position).addScaledVector(richtung, 30); sonne.target.updateMatrixWorld(); sonne.updateMatrixWorld(); if (sc.right !== b / 2 || sc.top !== h / 2) { sc.left = -b / 2; sc.right = b / 2; sc.top = h / 2; sc.bottom = -h / 2; sc.updateProjectionMatrix(); }
  }
  function stufeSetzen() {
    for (const m of [S.boden, S.fels, S.bauten, S.tuch]) { m.defines = m.defines || {}; if (Q.normalen) m.defines.NORMALEN = 1; else delete m.defines.NORMALEN; m.needsUpdate = true; }
    if (sonne.shadow.mapSize.x !== Q.schatten) { sonne.shadow.mapSize.set(Q.schatten, Q.schatten); sonne.shadow.map?.dispose(); sonne.shadow.map = null; }
    dunst.visible = !!Q.dunst; for (const a of arten) { a.fernAb = Q.nah * (a.name.startsWith('geroell') ? 0.6 : a.name.startsWith('fels') ? 1.5 : 1); a.dichte = a.wald ? Q.waldDichte : a.kraut || a.name.startsWith('geroell') || a.name.startsWith('busch') ? Q.bewuchs : 1.01; } neu = true;
  }
  stufeSetzen();

  /* Szene: Hintergrund, Nebel und Umgebungslicht kommen mit der Gruppe */
  const anSzene = sz => { szenen.add(sz); sz.fog = nebel; sz.background = nebel.color; sz.environment = umgebung.texture; sz.environmentIntensity = 0.62; };
  gruppe.addEventListener('added', () => { let o = gruppe.parent; while (o && !o.isScene) o = o.parent; if (o) anSzene(o); });
  const wieder = () => { setzeTexturen(); umgebung.dispose(); umgebung = umgebungslicht(renderer, richtung); for (const sz of szenen) sz.environment = umgebung.texture; neu = true; };   // verlorenes 3D-Bild: alles Gerechnete neu
  renderer.domElement.addEventListener('webglcontextrestored', wieder);

  messe('bauen'); fortschritt(1);
  return {
    gruppe, bodenHoehe, bodenFarbe, plaetze, tor: tor.T, sonne, himmelslicht, nebel, get umgebung() { return umgebung.texture; }, anSzene, fehlt, feuerstellen: [{ x: FEUER[0], y: bodenHoehe(...FEUER) + 0.12, z: FEUER[1] }],
    get qualitaet() { return stufe; }, arten, stoffe: S, boden, richtung,
    update(dt, kamera) { U.uZeit.value = (U.uZeit.value + dt) % 3600; tor.update(dt); if (kamera) { himmel.position.setFromMatrixPosition(kamera.matrixWorld); sichtbar(kamera); } },
    setzeQualitaet(q) { if (!STUFEN[q] || q === stufe) return; const t = Q.textur; stufe = q; Q = STUFEN[q]; if (Q.textur !== t) setzeTexturen(); stufeSetzen(); },
    entfernen() { renderer.domElement.removeEventListener('webglcontextrestored', wieder); gruppe.removeFromParent(); gruppe.traverse(o => { o.geometry?.dispose(); o.dispose?.(); }); Object.values(S).forEach(m => m.dispose()); for (const t of Object.values(tex)) t.dispose?.(); umgebung.dispose(); sonne.shadow.map?.dispose(); },
    info: { dreieckeBoden: dreiecke(gGeo), zeiten },
  };
}
