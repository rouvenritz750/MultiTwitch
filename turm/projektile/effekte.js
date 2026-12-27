// Grenzwacht – Effekte: Staub, Funken, Spritzer, Splitter, Feuer, Luftspur, Hagel-Markierung.
//
//   import { erzeugeEffekte } from './projektile/effekte.js';
//   const fx = erzeugeEffekte(szene, { qualitaet: 'mittel', bodenHoehe });   // bodenHoehe(x, z) → y, siehe umgebung.js
//   … je Bild:  fx.update(dt);            // dt = Spielzeit in Sekunden (bei 2× also doppelt), Ruckler sind erlaubt
//
// Alles in Weltkoordinaten der Spielszene (1 Einheit = 2 m, Y oben). `ort` und `richtung` sind Vector3 oder {x,y,z};
// sie werden sofort gelesen und nicht festgehalten. `richtung` ist immer die Flugrichtung des Geschosses.
//
//   Optionen: qualitaet 'niedrig'|'mittel'|'hoch', bodenHoehe(x, z), bodenFarbe (Farbe oder (x, z) => Farbe; färbt Staub und
//   Krümel wie den Untergrund), feuerschein (Lichtstärke der Feuer, 1), wind (Vector3), feld {minX,maxX,minZ,maxZ}.
//   `opt` der Einschläge darf auch einfach die Stärke als Zahl sein; krit(ort, staerke) geht ebenfalls.
//   Farben: Hex-Zahl, CSS-Text, THREE.Color oder [r, g, b] linear.
//
//   fx.staub(ort, richtung, { staerke, farbe })            Pfeil trifft Boden: Erdkrümel und feiner Staub
//   fx.spritzer(ort, richtung, { staerke, farbe, stoff })  Körpertreffer: dunkler Spritzer, Stofffetzen (stoff: Farbe | false)
//   fx.splitter(ort, richtung, { staerke, farbe, normale })Holz (Schild, Tor)
//   fx.funken(ort, richtung, { staerke, normale })         Metall: Funken, die abprallen
//   fx.einschlag('boden'|'koerper'|'holz'|'metall', ort, richtung, opt)      dasselbe über den Werkstoff
//   fx.krit(ort, richtung, { staerke })                    Aufleuchten beim kritischen Treffer (zusätzlich zum Einschlag)
//   fx.schritt(ort, { staerke })                           Staub unter dem Fuß schwerer Gegner
//   fx.sturz(ort, richtung, { laenge, staerke })           umfallende Figur (richtung = wohin sie fällt)
//   fx.feuerAn(geber, { art: 'pfeil'|'figur'|'boden', groesse, dauer }) → { aus(), lebt }
//        geber: Object3D | Vector3 | Funktion (ort: Vector3, richtung: Vector3) => void|false | treffbare Figur (knochenObjekt/trefferpunkt).
//        false beendet das Feuer.
//   Luftspur im Sofortmodus (ohne neue Objekte, liegt genau auf der Bahn ort(s) = P − V·s + ½·A·s²):
//        fx.spurenBeginn(); je Pfeil fx.spurZeichne(art, px,py,pz, vx,vy,vz, ax,ay,az, dauer, staerke); fx.spurenEnde();
//        art: 'pfeil' | 'krit' | 'feuer' | 'elb' | 'rune'
//   fx.spur({ krit, art, staerke, farbe }) → { punkt(ort), aus() }   dasselbe mit Griff; `punkt` je Bild rufen
//   fx.hagelMarkierung({ mitte, radius, dauer, vorlauf }) → { aus() }
//        vorlauf = Zeit bis zum ersten Einschlag (Schwarm-Schatten wird dunkler), dauer = Gesamtdauer
//   fx.update(dt)   fx.leeren()   fx.statistik()   fx.entsorgen()   fx.wind (Vector3, gilt für neue Partikel)
//
// Technik: fünf feste Ringpuffer, je ein Draw-Call (Bodenzeichnung, Brocken, Staub/Rauch, Luftspur, Feuer/Funken).
// Die Bahn jedes Partikels ist eine geschlossene Formel (Luftwiderstand, Endgeschwindigkeit, Aufprall) und wird im
// Vertex-Shader aus Startwerten und Spielzeit berechnet. Darum sieht jeder Zeitschritt gleich aus.
// Leere Puffer werden nicht gezeichnet (nur im allerersten Bild einmal, damit die Shader beim Laden übersetzt werden). Die Punktlichter bleiben dauerhaft in der Szene (Stärke 0), damit three.js
// beim ersten Feuer keine Materialien neu übersetzen muss.
import * as THREE from 'three';
import { FELD } from '../karte.js';

/* ================= Zufall und Rauschen ================= */

let zufallStand = 1234567;
function zufall() { // mulberry32
  zufallStand = (zufallStand + 0x6D2B79F5) | 0;
  let t = Math.imul(zufallStand ^ (zufallStand >>> 15), 1 | zufallStand);
  t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
}
const von = (a, b) => a + (b - a) * zufall();
const pm = a => (zufall() * 2 - 1) * a;
const klemme = (x, a, b) => x < a ? a : x > b ? b : x;
const stufe = (a, b, x) => { const t = klemme((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };

const PERM = new Uint8Array(512);
{ let s = 77; for (let i = 0; i < 256; i++) PERM[i] = i; for (let i = 255; i > 0; i--) { s = (s * 16807) % 2147483647; const j = s % (i + 1), t = PERM[i]; PERM[i] = PERM[j]; PERM[j] = t; } PERM.copyWithin(256, 0, 256); }
const GX = new Float32Array(16), GY = new Float32Array(16);
for (let i = 0; i < 16; i++) { GX[i] = Math.cos(i * Math.PI / 8); GY[i] = Math.sin(i * Math.PI / 8); }
// Gradientenrauschen, kachelbar mit ganzzahliger Periode p (≤ 256); Ergebnis etwa −1 … 1
function rausch(x, y, p, saat) {
  const xi = Math.floor(x), yi = Math.floor(y), fx = x - xi, fy = y - yi;
  const x0 = ((xi % p) + p) % p, y0 = ((yi % p) + p) % p, x1 = (x0 + 1) % p, y1 = (y0 + 1) % p;
  const u = fx * fx * fx * (fx * (fx * 6 - 15) + 10), v = fy * fy * fy * (fy * (fy * 6 - 15) + 10);
  const h = (a, b) => PERM[(PERM[(a + saat) & 255] + b) & 255] & 15;
  const a = h(x0, y0), b = h(x1, y0), c = h(x0, y1), d = h(x1, y1);
  const n00 = GX[a] * fx + GY[a] * fy, n10 = GX[b] * (fx - 1) + GY[b] * fy;
  const n01 = GX[c] * fx + GY[c] * (fy - 1), n11 = GX[d] * (fx - 1) + GY[d] * (fy - 1);
  return 1.5 * ((n00 + (n10 - n00) * u) * (1 - v) + (n01 + (n11 - n01) * u) * v);
}
function wolke(x, y, p, oktaven, saat) {
  let s = 0, a = 0.5, n = 0;
  for (let i = 0; i < oktaven; i++) { s += a * rausch(x, y, p, saat + i * 31); n += a; x *= 2; y *= 2; p *= 2; a *= 0.5; }
  return s / n;
}

/* ================= Texturen (zur Laufzeit) ================= */

// Atlas 4 × 4 Kacheln, RGBA = Normale x, Normale y, Dichte, Feinstruktur.
//  0–7 Staubballen · 8–9 dünne Rauchschwaden · 10–11 feiner Sprühnebel · 12 Tropfen · 13–14 Körnerwolke · 15 weicher Fleck
const K_BALLEN = 0, K_SCHWADEN = 8, K_SPRUEH = 10, K_TROPFEN = 12, K_KOERNER = 13, K_FLECK = 15;
function baueAtlas(n, rauschen) {
  // Rauschen aus der fertigen Rauschtextur lesen (glatt, −1 … 1): viel schneller als neu zu rechnen
  const rb = rauschen.image.data, rn = rauschen.image.width;
  const feld = (k, x, y) => { x -= Math.floor(x); y -= Math.floor(y); x *= rn; y *= rn; const i = x | 0, j = y | 0, a = x - i, b = y - j, i1 = (i + 1) % rn, j1 = (j + 1) % rn; return ((rb[(j * rn + i) * 4 + k] * (1 - a) + rb[(j * rn + i1) * 4 + k] * a) * (1 - b) + (rb[(j1 * rn + i) * 4 + k] * (1 - a) + rb[(j1 * rn + i1) * 4 + k] * a) * b - 127.5) / 150; };
  const breit = n * 4, bild = new Uint8Array(breit * breit * 4), hoehe = new Float32Array(n * n), dichte = new Float32Array(n * n), fein = new Float32Array(n * n);
  const merk = zufallStand; zufallStand = 4711;
  for (let k = 0; k < 16; k++) {
    hoehe.fill(0); dichte.fill(0);
    const kugeln = [];
    if (k < 8) for (let i = 0; i < 15; i++) { // Ballen aus vielen Kugeln, außen kleinere
      const w = zufall() * 6.283, r = Math.sqrt(zufall()) * 0.46, g = 0.36 - r * 0.38 + zufall() * 0.09;
      kugeln.push([Math.cos(w) * r, Math.sin(w) * r, g * g]);
    }
    const stempel = (anzahl, gross) => { for (let i = 0; i < anzahl; i++) { // feine Punkte, zum Rand hin dünner
      const w = zufall() * 6.283, r = Math.pow(zufall(), 0.72) * 0.84, g = Math.max(gross(zufall(), r), 1.1 / n), a = Math.cos(w) * r, b = Math.sin(w) * r;
      const x0 = Math.max(0, (a - g * 1.6 + 1) / 2 * n | 0), x1 = Math.min(n - 1, (a + g * 1.6 + 1) / 2 * n + 1 | 0), y0 = Math.max(0, (b - g * 1.6 + 1) / 2 * n | 0), y1 = Math.min(n - 1, (b + g * 1.6 + 1) / 2 * n + 1 | 0);
      for (let j = y0; j <= y1; j++) for (let k2 = x0; k2 <= x1; k2++) { const ex = (k2 + 0.5) / n * 2 - 1 - a, ey = (j + 0.5) / n * 2 - 1 - b, t = 1 - stufe(0.4, 1.5, Math.sqrt(ex * ex + ey * ey) / g); if (t > dichte[j * n + k2]) dichte[j * n + k2] = t; }
    } };
    if (k === 10 || k === 11) stempel(70, (z, r) => 0.014 + 0.05 * z * z * z * z * (1 - r * 0.6));
    if (k === 13 || k === 14) stempel(110, z => 0.012 + 0.03 * z * z * z);
    for (let j = 0, q = 0; j < n; j++) for (let i = 0; i < n; i++, q++) {
      const x = (i + 0.5) / n * 2 - 1, y = (j + 0.5) / n * 2 - 1, r = Math.sqrt(x * x + y * y);
      const n1 = feld(0, x * 0.4 + k * 0.37, y * 0.4 + k * 0.61), n2 = feld(2, x * 0.4 + k * 0.53, y * 0.4 + k * 0.29);
      const rand = 1 - stufe(0.72, 0.97, r);
      fein[q] = 0.5 + 0.55 * feld(1, x * 0.45 + k * 0.41, y * 0.45 + k * 0.17);
      let h = 0, d = 0;
      if (k < 8) {
        const px = x + n1 * 0.2, py = y + n2 * 0.2;
        for (const [a, b, g] of kugeln) { const e = g - (px - a) * (px - a) - (py - b) * (py - b); if (e > 0) { h += Math.sqrt(e) * 0.5; d += e * 2.6; } }
        h += (n1 + n2) * 0.05; d = (1 - Math.exp(-d * 1.5)) * (0.7 + 0.5 * fein[q]);
      } else if (k < 10) {
        const a = feld(0, x * 0.2 + n1 * 0.16 + k * 0.7, y * 0.12 + n2 * 0.16 + k * 0.3);
        d = Math.pow(klemme(1 - Math.abs(a) * 1.7, 0, 1), 1.5) * Math.exp(-r * r * 3.0) * 1.1; h = d * 0.3;
      } else if (k < 12 || k === 13 || k === 14) {
        d = Math.max(dichte[q], (k < 12 ? 0.34 : 0.2) * Math.exp(-r * r * 5) * (0.6 + 0.8 * fein[q])); h = d * 0.1;
      } else if (k === 12) { // Tropfen: vorn (+y) rund, hinten spitz auslaufend
        const b = 0.34 * Math.sqrt(klemme((0.86 - y) / 0.45, 0, 1)) * Math.pow(klemme((y + 0.95) / 1.4, 0, 1), 0.8);
        d = b > 0.004 ? 1 - stufe(0.45, 1.15, Math.abs(x) / b) : 0; h = Math.sqrt(Math.max(0, b * b - x * x));
      } else { d = Math.exp(-r * r * 4.2); h = d * 0.3; }
      hoehe[q] = h; dichte[q] = klemme(d, 0, 1) * rand;
    }
    if (k < 10) for (let w = 0; w < 2; w++) { // Höhen glätten: Staub soll weich schattiert sein, nicht wie zerknittertes Tuch
      for (let j = 0; j < n; j++) for (let i = 1, q = j * n + 1, v = hoehe[j * n]; i < n - 1; i++, q++) { const a = hoehe[q]; hoehe[q] = (v + 2 * a + hoehe[q + 1]) / 4; v = a; }
      for (let i = 0; i < n; i++) for (let j = 1, q = n + i, v = hoehe[i]; j < n - 1; j++, q += n) { const a = hoehe[q]; hoehe[q] = (v + 2 * a + hoehe[q + n]) / 4; v = a; }
    }
    const ox = (k % 4) * n, oy = (k >> 2) * n, m = n / 128;
    for (let j = 0, q = 0; j < n; j++) for (let i = 0; i < n; i++, q++) {
      const l = hoehe[j * n + Math.max(0, i - 1)], r = hoehe[j * n + Math.min(n - 1, i + 1)], u = hoehe[Math.max(0, j - 1) * n + i], o = hoehe[Math.min(n - 1, j + 1) * n + i];
      const nx = (l - r) * 17 * m, ny = (u - o) * 17 * m, f = 1 / Math.sqrt(1 + nx * nx + ny * ny), z = ((oy + j) * breit + ox + i) * 4;
      bild[z] = 127.5 + 127.5 * nx * f; bild[z + 1] = 127.5 + 127.5 * ny * f; bild[z + 2] = 255 * dichte[q]; bild[z + 3] = 255 * klemme(fein[q], 0, 1);
    }
  }
  zufallStand = merk;
  const t = new THREE.DataTexture(bild, breit, breit, THREE.RGBAFormat);
  t.magFilter = THREE.LinearFilter; t.minFilter = THREE.LinearMipmapLinearFilter; t.generateMipmaps = true; t.needsUpdate = true;
  return t;
}
// Kachelbares Rauschen: R grob, G mittel, B zweites grobes Feld, A fein
function baueRauschen(n) {
  const bild = new Uint8Array(n * n * 4), w = x => klemme(127.5 + 150 * x, 0, 255);
  for (let j = 0, z = 0; j < n; j++) for (let i = 0; i < n; i++, z += 4) {
    const x = i / n, y = j / n;
    bild[z] = w(wolke(x * 5, y * 5, 5, 3, 3)); bild[z + 1] = w(wolke(x * 11, y * 11, 11, 3, 50));
    bild[z + 2] = w(wolke(x * 5, y * 5, 5, 3, 120)); bild[z + 3] = w(wolke(x * 29, y * 29, 29, 2, 200));
  }
  const t = new THREE.DataTexture(bild, n, n, THREE.RGBAFormat);
  t.wrapS = t.wrapT = THREE.RepeatWrapping; t.magFilter = THREE.LinearFilter; t.minFilter = THREE.LinearMipmapLinearFilter; t.generateMipmaps = true; t.needsUpdate = true;
  return t;
}

/* ================= Shader ================= */

const KOPF = /* glsl */`
uniform float uZeit, uHoehePx; uniform sampler2D uGelaende; uniform vec4 uFeld;
float gelaende(vec2 p) { return texture2D(uGelaende, (p - uFeld.xy) * uFeld.zw).r; }
// Bahn mit Luftwiderstand k und Endgeschwindigkeit e; nach dem Aufprall (Zeit a) ein kleiner Hüpfer, dann Ruhe
vec3 flug(vec3 v, vec3 e, float k, float t) { return (v - e) * (1.0 - exp(-k * t)) / k + e * t; }
vec3 bahn(vec3 o, vec3 v, vec3 e, float k, float t, float a, float prall) {
  if (t <= a) return o + flug(v, e, k, t);
  vec3 p = o + flug(v, e, k, a), w = v * exp(-k * a) + e * (1.0 - exp(-k * a));
  w = vec3(w.x, -w.y, w.z) * vec3(prall * 1.3, prall, prall * 1.3);
  float h = min(t - a, 2.0 * w.y / max(-e.y * k, 0.01));
  return p + flug(w, e, k, h);
}`;
const FRAG_KOPF = /* glsl */`
vec3 ton(vec3 c) {
  #ifdef TONE_MAPPING
    c = toneMapping(c);
  #endif
  return linearToOutputTexel(vec4(c, 1.0)).rgb;
}
// Leuchtendes ohne Tonwertkurve: ACES würde Orange zu Blassgelb entsättigen; hell und gelb wird es durch Überlagerung
vec3 leuchten(vec3 c) { return linearToOutputTexel(vec4(min(c, vec3(1.0)), 1.0)).rgb; }
#ifdef USE_FOG
  uniform vec3 fogColor; varying float vTiefe;
  #ifdef FOG_EXP2
    uniform float fogDensity;
  #else
    uniform float fogNear, fogFar;
  #endif
  float nebel() {
    #ifdef FOG_EXP2
      return 1.0 - exp(-fogDensity * fogDensity * vTiefe * vTiefe);
    #else
      return smoothstep(fogNear, fogFar, vTiefe);
    #endif
  }
#endif`;
const TIEFE_KOPF = '\n#ifdef USE_FOG\nvarying float vTiefe;\n#endif\n', TIEFE = '\n#ifdef USE_FOG\nvTiefe = -mv.z;\n#endif\n';

const V_PARTIKEL = /* glsl */`
#include <common>
#include <lights_pars_begin>
${KOPF}${TIEFE_KOPF}
attribute vec4 i0, i1, i2, i3, i4, i5, i6;
varying vec2 vE; varying vec4 vFarbe; varying vec4 vWert; varying vec2 vDreh;
#ifdef WEICH
  varying vec2 vUv; varying vec3 vUmlicht; varying float vHoch;
#endif
void main() {
  float t = uZeit - i0.w, p = t / i1.w;
  if (t < 0.0 || p >= 1.0 || i1.w <= 0.0) { gl_Position = vec4(2.0, 2.0, 2.0, 1.0); return; }
  float k = i2.w, saat = i5.y, art = i5.x;
  vec3 o = bahn(i0.xyz, i1.xyz, i2.xyz, k, t, i6.x, i6.y);
  // Wirbel: wächst mit dem Alter, jede Bahn bekommt eigene Frequenzen
  float w = i6.z * (1.0 - exp(-t * 2.0));
  vec3 ph = vec3(saat * 61.0, saat * 97.0, saat * 43.0), wv = vec3(3.1, 2.3, 2.7) * (0.7 + saat * 0.8);
  o += w * vec3(sin(ph.x + t * wv.x + o.y * 3.0) + 0.5 * sin(ph.y + t * 6.1), 0.35 * sin(ph.y + t * wv.y), sin(ph.z + t * wv.z + o.x * 3.0) + 0.5 * sin(ph.x + t * 5.3));
  float wuchs = 1.0 - (1.0 - p) * (1.0 - p);
  float s = mix(i3.x, i3.y, wuchs);
  vec4 mv = viewMatrix * vec4(o, 1.0);
  float px = 2.0 * -mv.z / (projectionMatrix[1][1] * uHoehePx);
  // Aus der Spielkamera werden die Effekte etwas größer gezeichnet, damit sie bei 45–60 Pixel hohen Figuren lesbar bleiben
  float fern = smoothstep(0.004, 0.014, px);
  s *= 1.0 + fern * GROESSER;
  vec2 e = position.xy, ax, schub = vec2(0.0); float lang = 1.0, matt = 1.0;
  if (i5.z > 0.0) { // entlang der Bewegung gestreckt (Tropfen, Funken) oder aufsteigend (Flammen)
    vec3 v = (o - bahn(i0.xyz, i1.xyz, i2.xyz, k, max(t - 0.012, 0.0), i6.x, i6.y)) / max(min(t, 0.012), 0.001);
    if (t < 0.0011) v = i1.xyz;
    float eil = art < 0.5 ? smoothstep(2.0, 4.5, length(v)) : 0.0; // schnelle Flamme: Zunge weht nach hinten
    if (art < 0.5) v = v * mix(0.8, -1.0, eil) + vec3(0.0, 0.5, 0.0);
    vec3 vv = (viewMatrix * vec4(v, 0.0)).xyz, blick = normalize(mv.xyz);
    vec3 quer = vv - blick * dot(vv, blick); float l = length(quer);
    ax = l > 1e-4 ? normalize(quer.xy + 1e-6) : vec2(0.0, 1.0);
    if (art < 0.5) { lang = 1.25 + i5.z * l; schub = ax * s * lang * 0.8 * eil; } // Flamme
    else { float s0 = s; s = max(s, (0.62 + 0.25 * fern) * px); matt = s0 / s; lang = 1.0 + min(l, 14.0) * i5.z / s; matt = max(matt, 0.45 + 0.3 * fern); }
  } else { float d = i3.z + i3.w * (1.0 - exp(-t * 1.2)) / 1.2; ax = vec2(sin(d), cos(d)); }
  vec2 sx = vec2(ax.y, -ax.x);
  vec2 ecke = (sx * e.x + ax * e.y * lang) * s + schub;
  mv.xy += ecke;
  vE = e; vDreh = ax; vFarbe = i4; vWert = vec4(p, saat, art, t);
  vFarbe.a *= matt;
  #ifdef WEICH
    float kach = floor(art + 0.5);
    vUv = (vec2(mod(kach, 4.0), floor(kach / 4.0)) + 0.5 + e * 0.496) * 0.25;
    vec3 welt = o + vec3(viewMatrix[0][0], viewMatrix[1][0], viewMatrix[2][0]) * ecke.x + vec3(viewMatrix[0][1], viewMatrix[1][1], viewMatrix[2][1]) * ecke.y;
    vHoch = (welt.y - gelaende(welt.xz)) / max(s, 0.01);
    vec3 licht = ambientLightColor;
    #if NUM_HEMI_LIGHTS > 0
      licht += mix(hemisphereLights[0].groundColor, hemisphereLights[0].skyColor, 0.68);
    #endif
    #if NUM_DIR_LIGHTS > 1
      for (int i = 1; i < NUM_DIR_LIGHTS; i++) licht += directionalLights[i].color * 0.4;
    #endif
    #if NUM_POINT_LIGHTS > 0
      for (int i = 0; i < NUM_POINT_LIGHTS; i++) { vec3 d = pointLights[i].position - mv.xyz; licht += 0.6 * pointLights[i].color * getDistanceAttenuation(length(d) + 0.12, pointLights[i].distance, pointLights[i].decay); }
    #endif
    vUmlicht = licht;
  #endif
  gl_Position = projectionMatrix * mv;
  // Tiefe um den Radius zur Kamera ziehen: das Bild schneidet so keine Kante in Boden, Wand oder Figur
  vec4 vor = projectionMatrix * vec4(mv.xyz * (1.0 - min(s * 0.9, 0.5) / max(length(mv.xyz), 0.6)), 1.0);
  gl_Position.z = vor.z / vor.w * gl_Position.w;
  ${TIEFE}
}`;

const F_WEICH = /* glsl */`
#include <common>
#include <lights_pars_begin>
${FRAG_KOPF}
uniform sampler2D uAtlas;
varying vec2 vE, vUv, vDreh; varying vec4 vFarbe, vWert; varying vec3 vUmlicht; varying float vHoch;
void main() {
  vec4 x = texture2D(uAtlas, vUv);
  float p = vWert.x, art = vWert.z, d;
  bool wolke = art < 9.5 || art > 14.5;
  if (wolke) { // Wolken lösen sich von den dünnen Stellen her auf
    float loch = p * 0.5 * (0.5 + 1.0 * x.a);
    d = smoothstep(loch, loch + 0.7 + 0.35 * p, x.b) * 1.15 * smoothstep(0.0, 0.07, p) * pow(1.0 - p, 1.25);
  } else d = x.b * smoothstep(0.0, 0.03, p) * (1.0 - smoothstep(0.55, 1.0, p));
  d *= vFarbe.a * smoothstep(-0.42, 0.4, vHoch);
  if (d < 0.003) discard;
  vec2 n2 = x.xy * 2.0 - 1.0;
  vec3 n = normalize(vec3((vec2(vDreh.y, -vDreh.x) * n2.x + vDreh * n2.y) * 1.05 + vE * 0.4, 0.85));
  vec3 licht = vUmlicht * (0.72 + 0.34 * n.y);
  #if NUM_DIR_LIGHTS > 0
    float nl = dot(n, directionalLights[0].direction);
    float durch = pow(max(-directionalLights[0].direction.z, 0.0), 2.0) * (1.0 - x.b); // Gegenlicht scheint durch dünnen Staub
    licht += directionalLights[0].color * (clamp(nl * 0.85 + 0.25, 0.0, 1.1) + durch * 0.7);
  #endif
  vec3 c = vFarbe.rgb * RECIPROCAL_PI * licht * (wolke ? 0.86 + 0.28 * x.a : 1.0);
  #ifdef USE_FOG
    c = mix(c, fogColor, nebel());
  #endif
  gl_FragColor = vec4(ton(c) * d, d);
}`;

const F_GLUT = /* glsl */`
#include <common>
${FRAG_KOPF}
uniform sampler2D uRauschen;
varying vec2 vE, vDreh; varying vec4 vFarbe, vWert;
vec3 hitze(float h) { // rußiges Rot → Orange → Gelborange → helles Gelb (linear)
  vec3 c = mix(vec3(0.10, 0.004, 0.0), vec3(0.72, 0.075, 0.004), smoothstep(0.0, 0.3, h));
  c = mix(c, vec3(1.0, 0.27, 0.018), smoothstep(0.22, 0.6, h));
  return mix(c, vec3(1.0, 0.66, 0.2), smoothstep(0.55, 1.0, h));
}
void main() {
  float p = vWert.x, saat = vWert.y, art = vWert.z, t = vWert.w, a, deck; vec3 c;
  if (art < 0.5) { // Flammenzunge; vFarbe: r = Helligkeit, g = Einblendzeit, b = Hitze
    vec2 q = vE, u = vec2(q.x * 0.17, q.y * 0.15) + vec2(saat * 7.31, saat * 3.17);
    float n1 = texture2D(uRauschen, u * 0.8 + vec2(0.0, -t * 0.5)).r - 0.5, n2 = texture2D(uRauschen, u * 1.35 + vec2(0.31, -t * 0.85)).g - 0.5;
    float hoch = q.y * 0.5 + 0.5;
    q.x += n1 * 1.7 * hoch + n2 * 0.4;
    float breit = 0.6 * sqrt(clamp(hoch * 3.5, 0.0, 1.0)) * (1.0 - 0.88 * smoothstep(0.1, 0.96, hoch));
    float d = 1.0 - abs(q.x) / max(breit, 0.02), riss = vFarbe.g < 0.05 ? 0.6 : 1.15; // im Flug weniger zerrissen
    d = min(d, 1.0) + n2 * riss - p * 0.7 - smoothstep(0.55, 1.0, hoch) * 0.8;
    float kante = smoothstep(1.0, 0.75, abs(vE.x)) * smoothstep(1.0, 0.85, vE.y) * smoothstep(0.0, 0.42, hoch - n1 * 0.12);
    float ein = smoothstep(0.0, vFarbe.g, p);
    a = smoothstep(-0.05, 0.75, d) * kante;
    c = hitze(clamp(vFarbe.b * (d * 0.7 + 0.3) * mix(0.75, 1.0, ein) - p * 0.34 - hoch * 0.12, 0.0, 1.0)) * vFarbe.r;
    a *= ein * (1.0 - smoothstep(0.55, 1.0, p)) * vFarbe.a; deck = 0.7;
  } else if (art < 1.5) { // Funke: dünner Strich, vorn hell, kühlt ab
    float quer = 1.0 - abs(vE.x), l = vE.y * 0.5 + 0.5;
    a = smoothstep(0.0, 0.9, quer) * smoothstep(0.0, 0.75, l) * smoothstep(1.0, 0.9, l) * vFarbe.a * (1.0 - smoothstep(0.7, 1.0, p));
    c = hitze(clamp(1.0 - p * 0.75, 0.0, 1.0)) * vFarbe.rgb + vec3(0.0, 0.25, 0.45) * exp(-t * 22.0); deck = 0.5;
  } else if (art < 2.5) { // weicher Schein
    float r = length(vE); a = pow(max(1.0 - r, 0.0), 2.2) * vFarbe.a * smoothstep(0.0, 0.18, p) * (1.0 - p) ; c = vFarbe.rgb; deck = 0.0;
  } else if (art < 3.5) { // aufsteigendes Glutkorn
    float r = length(vE); a = (smoothstep(0.75, 0.15, r) + 0.25 * max(1.0 - r, 0.0)) * vFarbe.a * (1.0 - smoothstep(0.55, 1.0, p));
    a *= 0.65 + 0.35 * sin(t * (17.0 + saat * 20.0) + saat * 60.0);
    c = hitze(clamp(0.72 - p * 0.5, 0.0, 1.0)) * vFarbe.rgb; deck = 0.4;
  } else { // kritischer Treffer: kurzer Lichtkern mit feinen, ungleichen Strahlen
    float r = length(vE), w = atan(vE.y, vE.x);
    float s = texture2D(uRauschen, vec2(w * 0.4775 + saat * 5.0, saat)).a, s2 = texture2D(uRauschen, vec2(w * 0.1592 + saat * 3.0, saat + 0.4)).g;
    float strahl = smoothstep(0.5, 0.95, s * 0.75 + s2 * 0.4) * pow(max(1.0 - r / (0.5 + 0.5 * s2), 0.0), 1.6);
    float kern = exp(-r * r * mix(70.0, 160.0, p)) * 1.1 + pow(max(1.0 - r, 0.0), 3.5) * 0.3;
    a = (kern + strahl * 0.75) * vFarbe.a * pow(1.0 - p, 1.6); c = vFarbe.rgb * (1.0 + kern); deck = 0.15;
  }
  a = clamp(a, 0.0, 1.0);
  if (a < 0.004) discard;
  #ifdef USE_FOG
    a *= 1.0 - nebel();
  #endif
  gl_FragColor = vec4(leuchten(c) * a, a * deck);
}`;

const V_BROCKEN = /* glsl */`
#include <common>
#include <lights_pars_begin>
${KOPF}${TIEFE_KOPF}
attribute vec4 i0, i1, i2, i3, i4, i5;
varying vec3 vN, vFarbe, vUmlicht;
mat3 drehung(vec3 a, float w) { float s = sin(w), c = cos(w), o = 1.0 - c; return mat3(o*a.x*a.x+c, o*a.x*a.y+a.z*s, o*a.z*a.x-a.y*s, o*a.x*a.y-a.z*s, o*a.y*a.y+c, o*a.y*a.z+a.x*s, o*a.z*a.x+a.y*s, o*a.y*a.z-a.x*s, o*a.z*a.z+c); }
void main() {
  float t = uZeit - i0.w, p = t / i1.w;
  if (t < 0.0 || p >= 1.0 || i1.w <= 0.0) { gl_Position = vec4(2.0, 2.0, 2.0, 1.0); return; }
  float saat = i5.y, art = i5.x, auf = i5.z;
  vec3 o = bahn(i0.xyz, i1.xyz, i2.xyz, i2.w, t, auf, i5.w);
  vec3 g = i3.xyz, q = position, n = normal;
  vec4 mitte = viewMatrix * vec4(o, 1.0);
  float px = 2.0 * -mitte.z / (projectionMatrix[1][1] * uHoehePx);
  if (art < 0.5) { // Erdkrümel: unrunde Klümpchen
    float b = sin(q.x * 5.0 + saat * 40.0) * sin(q.y * 4.0 + saat * 71.0) + 0.6 * sin(q.z * 6.0 + saat * 23.0);
    q *= 1.0 + 0.24 * b; g = max(g, vec3(0.55 * px));
  } else if (art < 1.5) { // Holzsplitter: faserig, an einem Ende spitz
    float l = q.z; q.xy *= 0.35 + 0.65 * smoothstep(-1.0, 0.5, l) * (1.0 - 0.7 * smoothstep(0.55, 1.0, l));
    q.x += 0.35 * sin(l * 2.6 + saat * 30.0); g.xy = max(g.xy, vec2(0.6 * px));
  } else { // Stofffetzen: dünn, in sich gewellt, flattert
    float f = t * 9.0 * exp(-max(t - auf, 0.0) * 6.0) + saat * 30.0;
    q.y = q.y * 0.05 + 0.34 * sin(q.x * 2.6 + f) + 0.22 * sin(q.z * 3.4 + f * 0.7);
    q.z *= 0.85 + 0.35 * sin(q.x * 5.0 + saat * 31.0);
    q.x *= 0.8 + 0.3 * sin(q.z * 4.0 + saat * 50.0); n = normalize(vec3(-0.9 * cos(q.x * 2.4 + f), sign(n.y + 0.001), -0.4 * cos(q.z * 3.0 + f * 0.7))); g = max(g, vec3(0.8 * px));
  }
  g *= 1.0 - smoothstep(0.82, 1.0, p);
  float dt = min(t, auf), rest = max(t - auf, 0.0);
  float w = saat * 6.28 + i3.w * (dt + 0.35 * (1.0 - exp(-rest * 5.0)) / 5.0);
  mat3 R = drehung(normalize(vec3(sin(saat * 91.0), 0.35 + sin(saat * 57.0), cos(saat * 33.0))), w);
  vec3 welt = o + R * (q * g);
  vN = normalize((viewMatrix * vec4(R * (n / max(g, vec3(1e-4)) * g.y), 0.0)).xyz);
  vec4 mv = viewMatrix * vec4(welt, 1.0);
  vFarbe = i4.rgb * (0.8 + 0.4 * fract(saat * 17.0)); if (art < 1.5 && art > 0.5) vFarbe *= 0.75 + 0.5 * smoothstep(-1.0, 1.0, position.x + sin(position.z * 9.0));
  vec3 licht = ambientLightColor;
  #if NUM_HEMI_LIGHTS > 0
    licht += getHemisphereLightIrradiance(hemisphereLights[0], vN);
  #endif
  #if NUM_POINT_LIGHTS > 0
    for (int i = 0; i < NUM_POINT_LIGHTS; i++) { vec3 d = pointLights[i].position - mv.xyz; float l = length(d); licht += (0.3 + 0.7 * max(dot(vN, d / l), 0.0)) * pointLights[i].color * getDistanceAttenuation(l + 0.1, pointLights[i].distance, pointLights[i].decay); }
  #endif
  vUmlicht = licht;
  gl_Position = projectionMatrix * mv;
  ${TIEFE}
}`;
const F_BROCKEN = /* glsl */`
#include <common>
#include <lights_pars_begin>
${FRAG_KOPF}
varying vec3 vN, vFarbe, vUmlicht;
void main() {
  vec3 n = normalize(vN), licht = vUmlicht;
  #if NUM_DIR_LIGHTS > 0
    for (int i = 0; i < NUM_DIR_LIGHTS; i++) licht += directionalLights[i].color * max(dot(n, directionalLights[i].direction), 0.0);
  #endif
  vec3 c = vFarbe * RECIPROCAL_PI * licht;
  #ifdef USE_FOG
    c = mix(c, fogColor, nebel());
  #endif
  gl_FragColor = vec4(ton(c), 1.0);
}`;

const V_SPUR = /* glsl */`
#include <common>
${KOPF}${TIEFE_KOPF}
attribute vec4 i0, i1, i2, i3, i4;
varying vec4 vFarbe; varying vec3 vS;
void main() { // Bahn rückwärts: ort(s) = P − V·s + ½·A·s², s = 0 (Kopf) … Dauer
  float s = (0.5 - position.x) * i1.w, seit = i4.w > 0.5 ? 0.0 : uZeit - i0.w, leben = i4.x;
  if (leben <= 0.0 || seit < 0.0 || seit >= leben) { gl_Position = vec4(2.0, 2.0, 2.0, 1.0); return; }
  vec3 o = i0.xyz - i1.xyz * s + 0.5 * i2.xyz * s * s, r = i1.xyz - i2.xyz * s;
  vec4 mv = viewMatrix * vec4(o, 1.0);
  vec3 quer = cross((viewMatrix * vec4(r, 0.0)).xyz, mv.xyz); quer /= max(length(quer), 1e-5);
  float px = 2.0 * -mv.z / (projectionMatrix[1][1] * uHoehePx), p = clamp((seit + s) / leben, 0.0, 1.0);
  float b0 = i2.w * (0.45 + 1.5 * p), b = max(b0, (i4.y > 0.0 ? 1.7 : 1.05) * px);
  mv.xyz += quer * position.y * 2.0 * b;
  // i4.y > 0: einfache Pfeile bekommen aus der Ferne eine größere Mindestbreite und werden aufgehellt, nah bleibt die Spur zart
  vFarbe = vec4(i3.rgb, i3.w * mix(1.0, b0 / b, 0.5) * (1.0 + i4.y * smoothstep(1.5, 4.0, b / b0))); vS = vec3(position.y * 2.0, p, dot(o, vec3(1.1, 0.7, 0.9)));
  gl_Position = projectionMatrix * mv;
  ${TIEFE}
}`;
const F_SPUR = /* glsl */`
#include <common>
${FRAG_KOPF}
uniform sampler2D uRauschen;
varying vec4 vFarbe; varying vec3 vS;
void main() {
  float q = abs(vS.x), n = texture2D(uRauschen, vec2(vS.z * 0.35, 0.37)).g;
  float kern = smoothstep(1.0, 0.0, q + (n - 0.5) * 0.5 * vS.y); kern *= kern;
  float a = kern * vFarbe.a * pow(1.0 - vS.y, 2.1) * mix(1.0, smoothstep(0.2, 0.75, n) * 1.5, min(vS.y * 1.6, 1.0));
  #ifdef USE_FOG
    a *= 1.0 - nebel();
  #endif
  if (a < 0.003) discard;
  gl_FragColor = vec4(leuchten(vFarbe.rgb) * a, a * 0.8);
}`;

// Bodenzeichnung: Gitterflecken, die sich über die Höhentextur an das Gelände schmiegen
const V_BODEN = /* glsl */`
#include <common>
${KOPF}${TIEFE_KOPF}
attribute vec4 i0, i1, i2;
varying vec2 vP; varying vec4 vA, vB; varying vec4 vFarbe; varying float vPx;
void main() {
  float t = uZeit - i0.w;
  if (t < 0.0 || t >= i1.x || i1.x <= 0.0) { gl_Position = vec4(2.0, 2.0, 2.0, 1.0); return; }
  float rand = i1.y < 0.5 ? 1.25 : 1.0;
  vP = position.xy * 2.0 * rand; vec2 xz = i0.xy + vP * i0.z;
  vec4 mv = viewMatrix * vec4(xz.x, gelaende(xz) + 0.012, xz.y, 1.0);
  vA = i1; vB = vec4(t, i0.z, i0.xy); vFarbe = i2;
  vPx = 2.0 * -mv.z / (projectionMatrix[1][1] * uHoehePx) / i0.z;
  gl_Position = projectionMatrix * mv;
  vec4 vor = projectionMatrix * vec4(mv.xyz * (1.0 - 0.07 / max(length(mv.xyz), 0.5)), 1.0);
  gl_Position.z = vor.z / vor.w * gl_Position.w;
  ${TIEFE}
}`;
const F_BODEN = /* glsl */`
#include <common>
${FRAG_KOPF}
uniform float uZeit; uniform sampler2D uRauschen;
varying vec2 vP; varying vec4 vA, vB, vFarbe; varying float vPx;
vec3 wuerfel(vec2 c) { vec3 q = fract(vec3(c.xyx) * vec3(0.1031, 0.1030, 0.0973)); q += dot(q, q.yxz + 33.33); return fract((q.xxy + q.yzz) * q.zyx); }
// Schatten eines Pfeilschwarms: schmale Striche gleiten aus der Flugrichtung heran, werden dabei scharf und verschwinden
// beim Einschlag; zwei versetzte Lagen lösen einander ab, in jeder Runde an neuen Stellen
float schwarm(vec2 w, float zeit, float dichte, float saat) {
  float s = 0.0; vec2 r = normalize(vec2(0.35, -1.0)), q = vec2(-r.y, r.x);
  for (int k = 0; k < 2; k++) {
    float takt = zeit / 0.62 + float(k) * 0.5 + saat, runde = floor(takt), nah = fract(takt), hell = smoothstep(0.0, 0.45, nah) * (1.0 - smoothstep(0.94, 1.0, nah));
    vec2 g = w - r * (1.0 - nah) * -1.5, z = vec2(dot(g, q) / 0.24, dot(g, r) / 0.46), c = floor(z);
    float weich = mix(0.08, 0.012, nah);
    for (int j = -1; j <= 1; j++) for (int i = -1; i <= 1; i++) {
      vec2 n = c + vec2(float(i), float(j)); vec3 h = wuerfel(n + saat * 31.0 + runde * 7.0 + float(k) * 13.0);
      if (h.z > dichte) continue;
      vec2 d = (z - n - 0.05 - 0.9 * h.xy) * vec2(0.24, 0.46); d.x += d.y * (h.z - 0.4) * 0.35; float lg = 0.07 + 0.07 * h.x;
      s += (1.0 - smoothstep(0.0, weich * (0.7 + 0.6 * h.y) + 0.006, abs(d.x))) * (1.0 - smoothstep(lg, lg + weich * 2.0, abs(d.y))) * mix(0.4, 1.0, nah) * hell;
    }
  }
  return min(s, 1.0);
}
void main() {
  float t = vB.x, leben = vA.x, art = vA.y, saat = vA.z, r = length(vP), a = 0.0, deck = 1.0; vec3 c = vec3(0.0);
  vec2 w = vP * vB.y;
  if (art < 0.5) { // Zielkreis + Schwarm-Schatten; vA.w = Vorlauf bis zum ersten Einschlag
    float vor = vA.w, ein = smoothstep(0.0, 0.28, t), aus = 1.0 - smoothstep(leben - 0.55, leben, t);
    float naehe = clamp(t / vor, 0.0, 1.0), danach = 1.0 - smoothstep(vor, vor + 0.6, t) * 0.7, ende = 1.0 - smoothstep(leben - 0.9, leben - 0.35, t);
    float n = texture2D(uRauschen, w * 0.11 + vB.zw * 0.05 + vec2(t * 0.02, 0.0)).r, n2 = texture2D(uRauschen, w * 0.45 + 0.3).g;
    float innen = 1.0 - smoothstep(0.62 + 0.3 * n, 1.02 + 0.1 * n, r);
    float dunkel = innen * naehe * naehe * mix(0.75, 1.0, n) * 0.44 * ende;
    float kraft = innen * ende * smoothstep(0.1, 0.6, naehe) * 0.55 * danach, striche = kraft > 0.01 ? kraft * schwarm(w, t, mix(0.3, 0.8, naehe), saat) : 0.0;
    dunkel = max(dunkel, 1.0 - (1.0 - dunkel) * (1.0 - striche));
    float ring = 1.0 + 0.3 * (1.0 - ein) * (1.0 - ein), dr = abs(r - ring), dick = max(0.011, 1.1 * vPx);
    float linie = 1.0 - smoothstep(dick * 0.4, dick * 1.7, dr);
    float dr2 = abs(r - ring + 0.055 + 2.0 * vPx), wi = atan(vP.y, vP.x), teil = smoothstep(0.32, 0.4, abs(fract(wi * 3.8197 + t * 0.12) - 0.5));
    float linie2 = (1.0 - smoothstep(dick * 0.25, dick * 1.2, dr2)) * teil * 0.7;
    float schein = exp(-dr * 13.0) * 0.2 * (r < ring ? 1.0 : 0.5);
    float hell = clamp((linie + linie2) * (0.62 + 0.5 * n2) + schein, 0.0, 1.0) * ein * aus * (0.8 + 0.2 * sin(t * 5.0));
    float kont = (1.0 - smoothstep(dick * 1.2, dick * 4.5, dr)) * 0.3 * ein * aus; // dunkler Saum, damit der Ring auch auf hellem Boden lesbar bleibt
    dunkel = max(dunkel, kont);
    a = 1.0 - (1.0 - hell) * (1.0 - dunkel); float sicht = 1.0;
    #ifdef USE_FOG
      sicht -= nebel();
    #endif
    if (a * sicht < 0.004) discard;
    gl_FragColor = vec4(leuchten(vFarbe.rgb) * hell, a) * sicht;
    return;
  } else if (art < 1.5) { // Feuerschein auf dem Boden, flackert
    float f = texture2D(uRauschen, vec2(uZeit * 0.21 + saat, saat * 3.0)).g, f2 = texture2D(uRauschen, w * 0.35 + vec2(uZeit * 0.15, saat)).r;
    a = pow(max(1.0 - r, 0.0), 2.0) * vA.w * (1.0 - smoothstep(0.03, leben, t)) * (0.62 + 0.76 * f) * (0.85 + 0.3 * f2); c = vFarbe.rgb; deck = 0.0;
  } else if (art > 2.5) { // weicher Schatten unter einer Staubwolke
    a = pow(max(1.0 - r, 0.0), 1.4) * vA.w * smoothstep(0.0, 0.12, t) * (1.0 - smoothstep(0.35 * leben, leben, t));
  } else { // Brandfleck mit Glutresten
    float n = texture2D(uRauschen, w * 0.8 + saat).r, n2 = texture2D(uRauschen, w * 2.3 + saat * 2.0).g, p = t / leben;
    float k = 1.0 - smoothstep(0.45 + 0.5 * n, 0.75 + 0.4 * n, r + 0.15);
    a = k * vA.w * 0.62 * smoothstep(0.0, 0.8, t) * (1.0 - smoothstep(0.7, 1.0, p)) * (0.75 + 0.5 * n2);
    float glut = k * smoothstep(0.58, 0.78, n2) * (1.0 - smoothstep(0.35, 0.85, p)) * (0.6 + 0.4 * sin(uZeit * 3.0 + n * 40.0));
    c = vec3(0.012, 0.009, 0.007) + vec3(0.9, 0.09, 0.006) * glut * vFarbe.a;
  }
  a = clamp(a, 0.0, 1.0);
  #ifdef USE_FOG
    a *= 1.0 - nebel();
  #endif
  if (a < 0.004) discard;
  gl_FragColor = vec4(leuchten(c) * a, a * deck);
}`;

/* ================= Ringpuffer ================= */

class Ring {
  // fest = Plätze am Anfang, die nicht umlaufen (Luftspuren im Sofortmodus)
  // lebt = Feld mit der Lebensdauer: erloschene Plätze werden zuerst wieder benutzt, leere am Ende nicht gezeichnet (0 = strenger Umlauf)
  constructor({ geo, max, felder, material, name, ordnung, fest = 0, lebt = 0 }) {
    this.lebt = lebt; this.jetzt = 0; this.festEnde = -1;
    this.max = max + fest; this.fest = fest; this.festZahl = 0; this.breite = felder * 4; this.daten = new Float32Array(this.max * this.breite);
    this.puffer = new THREE.InstancedInterleavedBuffer(this.daten, this.breite, 1).setUsage(THREE.DynamicDrawUsage);
    const g = new THREE.InstancedBufferGeometry(); g.setIndex(geo.index); for (const k in geo.attributes) if (k !== 'uv') g.setAttribute(k, geo.attributes[k]);
    for (let i = 0; i < felder; i++) g.setAttribute('i' + i, new THREE.InterleavedBufferAttribute(this.puffer, 4, i * 4));
    g.instanceCount = 0; this.geo = g;
    const m = new THREE.Mesh(g, material); m.name = 'effekte_' + name; m.frustumCulled = false; m.renderOrder = ordnung; m.visible = false; m.matrixAutoUpdate = false; m.castShadow = m.receiveShadow = false; m.raycast = () => {};
    this.netz = m; this.warm = false; this.gen = 0; this.bereich = { start: 0, count: 0 }; this.zurueck();
    this.puffer.onUpload(() => { this.von = 1e9; this.bis = -1; });
  }
  zurueck() { this.naechst = this.hoch = this.fest; this.ende = -1; this.gen++; this.von = 1e9; this.bis = -1; }
  // nächster Platz (überschreibt den ältesten); liefert den Index in `daten`
  platz(stirbt) {
    const i = this.lebt ? this.sucheFrei() : this.naechst; this.naechst = i + 1 === this.max ? (this.gen++, this.fest) : i + 1;
    if (i >= this.hoch) this.hoch = i + 1;
    if (stirbt > this.ende) this.ende = stirbt;
    this.netz.visible = true; this.geo.instanceCount = this.hoch;
    this.schmutzig(i); return i * this.breite;
  }
  tot(i) { const a = this.daten, o = i * this.breite; return a[o + 3] + a[o + this.lebt] <= this.jetzt; }
  sucheFrei() { // erst erloschene Plätze, dann neue am Ende; ist alles voll, wie bisher der nächste im Umlauf
    let i = this.naechst; if (i >= this.hoch && this.hoch > this.fest && this.tot(this.fest)) i = this.fest;
    let j = i; const grenze = Math.min(this.hoch, i + 200); while (j < grenze && !this.tot(j)) j++;
    if (j === grenze) j = this.hoch;
    return j < this.max ? j : i;
  }
  schmutzig(i) { // nur der geänderte Bereich geht zur Grafikkarte
    if (i < this.von) this.von = i; if (i > this.bis) this.bis = i;
    const b = this.bereich, l = this.puffer.updateRanges; b.start = this.von * this.breite; b.count = (this.bis - this.von + 1) * this.breite;
    if (l.length === 0) l.push(b); this.puffer.needsUpdate = true;
  }
  schluss(zeit) {
    const an = this.ende > zeit; this.jetzt = zeit;
    if (!an && this.hoch > this.fest) this.zurueck();
    if (this.lebt) { while (this.hoch > this.fest && this.tot(this.hoch - 1)) this.hoch--; if (this.naechst > this.hoch) this.naechst = this.hoch; }
    if (this.festZahl && this.festEnde >= 0 && this.festEnde <= zeit) { this.festZahl = 0; this.festEnde = -1; }
    // Bis zum ersten Zeichnen einmal leer mitlaufen lassen: Shader und Texturen sind dann schon beim Laden fertig, nicht beim ersten Treffer
    this.netz.visible = an || this.festZahl > 0 || !this.warm; this.geo.instanceCount = an ? this.hoch : Math.max(this.festZahl, this.warm ? 0 : 1);
  }
  verschiebe(d) { const a = this.daten, n = this.hoch * this.breite; for (let i = 3; i < n; i += this.breite) a[i] -= d; this.ende -= d; this.jetzt -= d; if (this.festEnde >= 0) this.festEnde = Math.max(0, this.festEnde - d); if (this.hoch) { this.schmutzig(0); this.schmutzig(this.hoch - 1); } }
  lebend(zeit, l) { let n = 0; const a = this.daten; for (let i = 0; i < this.hoch * this.breite; i += this.breite) if (a[i + l] > 0 && zeit - a[i + 3] < a[i + l] && zeit >= a[i + 3]) n++; return n; }
  leeren() { this.daten.fill(0); this.festZahl = 0; this.festEnde = -1; this.zurueck(); this.schluss(0); }
}

/* ================= Hauptfunktion ================= */

const STUFEN = {
  niedrig: { menge: 0.45, weich: 500, glut: 400, brocken: 160, spur: 96, sofort: 120, boden: 10, scheine: 6, lichter: 0, kachel: 64, raster: 14, fein: 6 },
  mittel: { menge: 0.75, weich: 1000, glut: 850, brocken: 350, spur: 192, sofort: 200, boden: 20, scheine: 12, lichter: 1, kachel: 128, raster: 20, fein: 8 },
  hoch: { menge: 1, weich: 1500, glut: 1000, brocken: 500, spur: 256, sofort: 256, boden: 24, scheine: 16, lichter: 2, kachel: 128, raster: 24, fein: 8 },
};
const G = 4.9;               // Erdbeschleunigung in Einheiten/s² (1 Einheit = 2 m)
const FEUER_MAX = 40, HAGEL_PLAETZE = 3;
const ERDE = [0.34, 0.265, 0.175], HOLZ = [0.46, 0.30, 0.16], KLEIDERSTAUB = [0.5, 0.43, 0.34], BLUT = [0.07, 0.013, 0.01], STOFF = [0.15, 0.105, 0.065];
const STAUBHELL = 1.45;       // Helligkeit von Staub gegenüber dem Boden
const SPUR = { // Luftspuren je Geschossart
  pfeil: { farbe: [0.8, 0.8, 0.78], breite: 0.0085, dicht: 0.2, leben: 0.18, fern: 4.6 }, krit: { farbe: [1, 0.6, 0.2], breite: 0.014, dicht: 0.6, leben: 0.26 },
  feuer: { farbe: [1, 0.3, 0.04], breite: 0.013, dicht: 0.3, leben: 0.2 }, elb: { farbe: [0.55, 0.85, 0.62], breite: 0.011, dicht: 0.36, leben: 0.22, fern: 1.2 }, rune: { farbe: [1, 0.42, 0.1], breite: 0.013, dicht: 0.42, leben: 0.22 },
};
const texturen = {};         // einmal je Auflösung, von allen Instanzen geteilt

export function erzeugeEffekte(szene, opt = {}) {
  const stufeName = STUFEN[opt.qualitaet] ? opt.qualitaet : 'mittel', Q = STUFEN[stufeName];
  const t0 = performance.now();
  const rauschTex = texturen.r ||= baueRauschen(256), atlas = texturen['a' + Q.kachel] ||= baueAtlas(Q.kachel, rauschTex);
  const texMs = performance.now() - t0;

  // Höhen des Geländes einmal abtasten: für Bodenzeichnung, weiche Bodenkante und Aufprall der Krümel
  const feld = opt.feld || { minX: FELD.minX - 4, maxX: FELD.maxX + 4, minZ: FELD.minZ - 2, maxZ: FELD.maxZ + 6 };
  const HX = Q.kachel < 128 ? 64 : 96, HZ = Q.kachel < 128 ? 104 : 156, hoehen = new Float32Array(HX * HZ), halb = new Uint16Array(HX * HZ);
  const dx = (feld.maxX - feld.minX) / HX, dz = (feld.maxZ - feld.minZ) / HZ;
  const gelaendeTex = new THREE.DataTexture(halb, HX, HZ, THREE.RedFormat, THREE.HalfFloatType);
  gelaendeTex.magFilter = gelaendeTex.minFilter = THREE.LinearFilter;
  let hatHoehe = false;
  function gelaendeLesen(bodenHoehe) {
    hatHoehe = true;
    for (let j = 0, q = 0; j < HZ; j++) for (let i = 0; i < HX; i++, q++) { const y = bodenHoehe(feld.minX + (i + 0.5) * dx, feld.minZ + (j + 0.5) * dz); hoehen[q] = Number.isFinite(y) ? y : 0; halb[q] = THREE.DataUtils.toHalfFloat(klemme(hoehen[q], -60000, 60000)); }
    gelaendeTex.needsUpdate = true;
  }
  if (opt.bodenHoehe) gelaendeLesen(opt.bodenHoehe); else gelaendeTex.needsUpdate = true;
  const gelaendeMs = performance.now() - t0 - texMs;
  function hoeheBei(x, z) {
    const u = klemme((x - feld.minX) / dx - 0.5, 0, HX - 1.001), v = klemme((z - feld.minZ) / dz - 0.5, 0, HZ - 1.001), i = u | 0, j = v | 0, a = u - i, b = v - j, q = j * HX + i;
    return (hoehen[q] * (1 - a) + hoehen[q + 1] * a) * (1 - b) + (hoehen[q + HX] * (1 - a) + hoehen[q + HX + 1] * a) * b;
  }

  const U = { // gemeinsame Uniforms (dieselben Objekte in allen Materialien)
    uZeit: { value: 0 }, uHoehePx: { value: 1080 }, uGelaende: { value: gelaendeTex }, uAtlas: { value: atlas }, uRauschen: { value: rauschTex },
    uFeld: { value: new THREE.Vector4(feld.minX, feld.minZ, 1 / (feld.maxX - feld.minX), 1 / (feld.maxZ - feld.minZ)) },
  };
  const material = (vertexShader, fragmentShader, extra = {}) => new THREE.ShaderMaterial({
    uniforms: { ...THREE.UniformsUtils.clone(extra.lights ? THREE.UniformsUtils.merge([THREE.UniformsLib.lights, THREE.UniformsLib.fog]) : THREE.UniformsLib.fog), ...U },
    vertexShader, fragmentShader, fog: true, transparent: true, depthWrite: false, premultipliedAlpha: true, ...extra });
  const quad = new THREE.PlaneGeometry(2, 2), band = new THREE.PlaneGeometry(1, 1, 8, 1), gitter = new THREE.PlaneGeometry(1, 1, Q.raster, Q.raster), gitterKlein = new THREE.PlaneGeometry(1, 1, Q.fein, Q.fein), kugel = new THREE.IcosahedronGeometry(1, stufeName === 'niedrig' ? 0 : 1);
  { // Kugel mit weichen Normalen und gemeinsamen Punkten
    const p = kugel.attributes.position, karte = new Map(), pos = [], idx = [];
    for (let i = 0; i < p.count; i++) { const s = [p.getX(i), p.getY(i), p.getZ(i)].map(v => v.toFixed(4)).join(); let k = karte.get(s); if (k === undefined) { k = pos.length / 3; karte.set(s, k); pos.push(p.getX(i), p.getY(i), p.getZ(i)); } idx.push(k); }
    kugel.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); kugel.setAttribute('normal', new THREE.Float32BufferAttribute(pos, 3)); kugel.setIndex(idx);
  }
  // Bodenzeichnung: große Zielkreise mit feinem Gitter, kleine Flecken (Lichtschein, Brandflecken, Staubschatten) mit grobem
  const bodenMat = material(V_BODEN, F_BODEN, { polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -4, side: THREE.DoubleSide });
  const boden = new Ring({ geo: gitter, max: 0, fest: HAGEL_PLAETZE, felder: 3, name: 'boden', ordnung: 20, material: bodenMat });
  const flecken = new Ring({ geo: gitterKlein, max: Q.boden, fest: Q.scheine, felder: 3, lebt: 4, name: 'flecken', ordnung: 20, material: bodenMat });
  const brocken = new Ring({ geo: kugel, max: Q.brocken, felder: 6, lebt: 7, name: 'brocken', ordnung: 0, material: material(V_BROCKEN, F_BROCKEN, { lights: true, transparent: false, depthWrite: true, side: THREE.DoubleSide }) });
  const weich = new Ring({ geo: quad, max: Q.weich, felder: 7, lebt: 7, name: 'weich', ordnung: 21, material: material(V_PARTIKEL, F_WEICH, { lights: true, defines: { WEICH: 1, GROESSER: '0.25' } }) });
  const spuren = new Ring({ geo: band, max: Q.spur, fest: Q.sofort, felder: 5, name: 'spur', ordnung: 22, material: material(V_SPUR, F_SPUR, { side: THREE.DoubleSide }) });
  const glut = new Ring({ geo: quad, max: Q.glut, felder: 7, lebt: 7, name: 'glut', ordnung: 23, material: material(V_PARTIKEL, F_GLUT, { lights: true, defines: { GROESSER: '(art > 3.5 ? 0.8 : art > 1.5 && art < 2.5 ? 0.5 : art < 0.5 ? 0.3 : 0.0)' } }) });
  const ringe = [boden, flecken, brocken, weich, spuren, glut], gruppe = new THREE.Group(); gruppe.name = 'effekte'; gruppe.matrixAutoUpdate = false;
  const puffergroesse = new THREE.Vector2();
  for (const r of ringe) { gruppe.add(r.netz); r.schluss(0); r.netz.onBeforeRender = renderer => { r.warm = true; const z = renderer.getRenderTarget(); U.uHoehePx.value = z ? z.height : renderer.getDrawingBufferSize(puffergroesse).y; }; }
  const lichter = [];
  for (let i = 0; i < Q.lichter; i++) { const l = new THREE.PointLight(0xff8a3c, 0, 5, 1.7); l.name = 'effekte_feuerlicht'; l.castShadow = false; lichter.push(l); gruppe.add(l); }
  szene.add(gruppe);

  let zeit = 0, messung = 0;
  const wind = new THREE.Vector3(0.16, 0, 0.05); if (opt.wind) wind.copy(opt.wind);
  const feuerschein = opt.feuerschein ?? 1; // Stärke des Lichtscheins von Feuern (nachts größer, bei hellem Tag kleiner)
  const erdeFest = typeof opt.bodenFarbe === 'function' ? null : farbe3(opt.bodenFarbe, ERDE).slice(), erdeBei = (x, z) => erdeFest || farbe3(opt.bodenFarbe(x, z), ERDE);
  // Viele Einschläge im selben Bild (Pfeilhagel) teilen sich die Teilchen, damit kein Ruckler entsteht
  let gedraengt = 0;
  const menge = n => { const m = n * Q.menge / (1 + Math.max(0, gedraengt - 5) * 0.07), g = Math.floor(m); return Math.max(1, g + (zufall() < m - g ? 1 : 0)); };

  /* ---------- Partikel schreiben ---------- */

  // Aufprallzeit einer Bahn auf dem Gelände: Wurfparabel als Startwert, dann Newton; zweiter Durchgang mit der Höhe am Aufprallort
  function aufprall(x, y, z, vx, vy, vz, fall, k, max, dick) {
    const g = fall * k; let hy = hoeheBei(x, z) + dick, a = 0;
    for (let r = 0; r < 2; r++) {
      const h = Math.max(y - hy, 0); a = (vy + Math.sqrt(vy * vy + 2 * g * h)) / g;
      if (a <= 0) return 0;
      for (let i = 0; i < 3; i++) { const e = Math.exp(-k * a), d = (vy + fall) * e - fall; if (d > -1e-3) { a *= 1.3; continue; } a -= (h + (vy + fall) * (1 - e) / k - fall * a) / d; }
      if (r || a > max * 1.5) break;
      const w = (1 - Math.exp(-k * a)) / k; hy = hoeheBei(x + vx * w, z + vz * w) + dick;
    }
    return a > max ? 1e6 : Math.max(a, 0);
  }
  // e = Endgeschwindigkeit (Wind, Auftrieb oder Fallen), k = Luftwiderstand
  function partikel(ring, art, x, y, z, vx, vy, vz, leben, ex, ey, ez, k, s0, s1, dreh, drehtempo, r, g, b, alpha, streck, wirbel, auf, prall, geburt = zeit) {
    const i = ring.platz(geburt + leben), a = ring.daten;
    a[i] = x; a[i + 1] = y; a[i + 2] = z; a[i + 3] = geburt; a[i + 4] = vx; a[i + 5] = vy; a[i + 6] = vz; a[i + 7] = leben;
    a[i + 8] = ex; a[i + 9] = ey; a[i + 10] = ez; a[i + 11] = k; a[i + 12] = s0; a[i + 13] = s1; a[i + 14] = dreh; a[i + 15] = drehtempo;
    a[i + 16] = r; a[i + 17] = g; a[i + 18] = b; a[i + 19] = alpha; a[i + 20] = art; a[i + 21] = zufall(); a[i + 22] = streck; a[i + 23] = 0;
    a[i + 24] = auf; a[i + 25] = prall; a[i + 26] = wirbel; a[i + 27] = 0;
  }
  function ballen(x, y, z, vx, vy, vz, leben, steigt, k, s0, s1, f, alpha, wirbel = 0.03, art = K_BALLEN + (zufall() * 8 | 0), hell = STAUBHELL) {
    // Erdstaub streut das Licht: heller und blasser als der Boden, von dem er kommt, sonst geht er im hellen Tageslicht unter. hell = 1: Farbe bleibt
    const h = von(1.05, 1.4) * hell, blass = hell > 1 ? 0.3 : 0, g = (f[0] * 0.3 + f[1] * 0.55 + f[2] * 0.15) * h * blass, b = h * (1 - blass);
    partikel(weich, art, x, y, z, vx, vy, vz, leben, wind.x, steigt, wind.z, k, s0, s1, von(0, 6.28), pm(0.9), f[0] * b + g, f[1] * b + g, f[2] * b + g, alpha, 0, wirbel, 1e6, 0);
  }
  function brock(art, x, y, z, vx, vy, vz, leben, gx, gy, gz, f, { k = 0.5, fall = G / k, prall = 0.32, dreh = pm(22) } = LEER) {
    const auf = aufprall(x, y, z, vx, vy, vz, fall, k, leben, gy * 0.6);
    const i = brocken.platz(zeit + leben), a = brocken.daten;
    a[i] = x; a[i + 1] = y; a[i + 2] = z; a[i + 3] = zeit; a[i + 4] = vx; a[i + 5] = vy; a[i + 6] = vz; a[i + 7] = leben;
    a[i + 8] = 0; a[i + 9] = -fall; a[i + 10] = 0; a[i + 11] = k; a[i + 12] = gx; a[i + 13] = gy; a[i + 14] = gz; a[i + 15] = dreh;
    a[i + 16] = f[0]; a[i + 17] = f[1]; a[i + 18] = f[2]; a[i + 19] = 1; a[i + 20] = art; a[i + 21] = zufall(); a[i + 22] = auf; a[i + 23] = prall;
  }
  function funke(x, y, z, vx, vy, vz, leben, dick, alpha, k = 0.9, strich = 0.011) {
    const fall = G / k, auf = aufprall(x, y, z, vx, vy, vz, fall, k, leben, 0.004);
    partikel(glut, 1, x, y, z, vx, vy, vz, leben, 0, -fall, 0, k, dick, dick * 0.6, 0, 0, 1, 1, 1, alpha, strich, 0, auf, 0.45);
  }
  const schein = (x, y, z, leben, s0, s1, r, g, b, alpha, art = 2) => partikel(glut, art, x, y, z, 0, 0, 0, leben, 0, 0, 0, 1, s0, s1, von(0, 6.28), 0, r, g, b, alpha, 0, 0, 1e6, 0);
  // Feste Bodenplätze: in `boden` die Zielkreise, in `flecken` je Feuer ein Lichtschein; der Rest läuft um (Brandflecken, Staubschatten)
  const hagelGen = [0, 0, 0], scheinFrei = Array.from({ length: Q.scheine }, () => true);
  const festPlatz = (ring, nr, stirbt) => { if (stirbt > ring.festEnde) ring.festEnde = stirbt; ring.festZahl = Math.max(ring.festZahl, nr + 1); ring.netz.visible = true; ring.geo.instanceCount = Math.max(ring.geo.instanceCount, ring.festZahl); ring.schmutzig(nr); return nr * ring.breite; };
  function fleck(typ, x, z, radius, leben, wert, r, g, b, w = 0, nr = -1) {
    const ring = nr < 0 || nr >= HAGEL_PLAETZE ? flecken : boden, i = nr < 0 ? ring.platz(zeit + leben) : festPlatz(ring, ring === boden ? nr : nr - HAGEL_PLAETZE, zeit + leben), a = ring.daten;
    a[i] = x; a[i + 1] = z; a[i + 2] = radius; a[i + 3] = zeit; a[i + 4] = leben; a[i + 5] = typ; a[i + 6] = zufall(); a[i + 7] = wert; a[i + 8] = r; a[i + 9] = g; a[i + 10] = b; a[i + 11] = w;
    return i;
  }

  // Richtung und eine Basis dazu (ohne neue Objekte)
  const R = new THREE.Vector3(), N = new THREE.Vector3(), S = new THREE.Vector3(), T = new THREE.Vector3(), V = new THREE.Vector3(), H = new THREE.Vector3();
  function achse(ziel, r, fx = 0, fy = -1, fz = 0) { if (r) ziel.set(r.x, r.y, r.z); else ziel.set(fx, fy, fz); if (ziel.lengthSq() < 1e-8) ziel.set(fx, fy, fz); return ziel.normalize(); }
  function basis(n) { S.set(Math.abs(n.y) > 0.9 ? 1 : 0, Math.abs(n.y) > 0.9 ? 0 : 1, 0).cross(n).normalize(); T.copy(n).cross(S); }
  // Zufallsrichtung im Kegel um n (halber Öffnungswert `auf` 0…1) nach V
  function kegel(n, auf, tempo) { const w = zufall() * 6.283, r = Math.sqrt(zufall()) * auf, h = Math.sqrt(Math.max(0, 1 - r * r)), a = Math.cos(w) * r, b = Math.sin(w) * r; return V.set((n.x * h + S.x * a + T.x * b) * tempo, (n.y * h + S.y * a + T.y * b) * tempo, (n.z * h + S.z * a + T.z * b) * tempo); }

  /* ---------- Einschläge ---------- */

  function staub(ort, richtung, opt) {
    const { staerke: s = 1, farbe } = lies(opt), f = farbe3(farbe, null) || erdeBei(ort.x, ort.z), x = ort.x, z = ort.z, y = ort.y + 0.01;
    achse(R, richtung); N.set(-R.x * 0.55, 1, -R.z * 0.55).normalize(); basis(N); // Erde spritzt zurück, gegen die Flugrichtung
    const dunkel = mal(DUNKEL, f, 0.48, 0.46, 0.44); gedraengt++;
    for (let i = menge(13); i--;) { kegel(N, 0.78, (0.35 + 2.5 * Math.pow(zufall(), 1.4)) * Math.sqrt(s)); const r = von(0.026, 0.052) * s; ballen(x + V.x * 0.015, y + 0.01, z + V.z * 0.015, V.x, V.y * 0.85, V.z, von(0.45, 1.15), 0.05, von(4, 6), r, r * von(2.8, 4.6), f, von(0.22, 0.44)); }
    for (let i = menge(3); i--;) { const w = zufall() * 6.283, t = von(0.4, 1.0) * Math.sqrt(s), r = von(0.045, 0.07) * s; ballen(x, y, z, Math.cos(w) * t, 0.08, Math.sin(w) * t, von(0.6, 1.2), 0.02, 5, r, r * 3, f, von(0.2, 0.34)); }
    for (let i = menge(2); i--;) { kegel(N, 0.5, von(0.5, 0.9)); const r = von(0.07, 0.1) * s; ballen(x, y + 0.02, z, V.x, V.y, V.z, von(1.3, 2.1), 0.04, 4, r, r * 3, f, 0.22, 0.05, K_SCHWADEN + (zufall() * 2 | 0)); } // langer dünner Schleier
    for (let i = menge(6); i--;) { kegel(N, 0.6, von(0.5, 2.6) * Math.sqrt(s)); const r = von(0.022, 0.05) * s; partikel(weich, K_KOERNER + (zufall() * 2 | 0), x, y, z, V.x, V.y, V.z, von(0.2, 0.5), 0, -1.6, 0, 3, r, r * 2.8, von(0, 6.28), pm(1), dunkel[0], dunkel[1], dunkel[2], 0.75, 0, 0, 1e6, 0); }
    for (let i = menge(13); i--;) { kegel(N, 0.65, von(0.8, 2.3) * Math.sqrt(s)); const g = (0.0025 + 0.0075 * Math.pow(zufall(), 2.5)) * (0.7 + 0.3 * s); brock(0, x + V.x * 0.01, y + 0.01, z + V.z * 0.01, V.x, V.y, V.z, von(1.0, 2.2), g, g * von(0.6, 0.9), g * von(0.8, 1.2), dunkel); }
  }

  function spritzer(ort, richtung, opt) {
    const { staerke: s = 1, farbe, stoff } = lies(opt), f = farbe3(farbe, BLUT), x = ort.x, y = ort.y, z = ort.z;
    gedraengt++; achse(R, richtung, 0, 0, -1); N.set(-R.x, -R.y + 0.25, -R.z).normalize(); basis(N); // das meiste kommt an der Einschussseite zurück
    for (let i = menge(2); i--;) { kegel(N, 0.5, von(0.25, 0.6)); ballen(x + N.x * 0.02, y, z + N.z * 0.02, V.x, V.y, V.z, von(0.22, 0.38), -0.25, 6, 0.018 * s, von(0.045, 0.065) * s, f, 0.36, 0.01, undefined, 1); }
    for (let i = menge(2); i--;) { kegel(N, 0.4, von(0.5, 1.0)); partikel(weich, K_SPRUEH + (zufall() * 2 | 0), x, y, z, V.x, V.y, V.z, von(0.2, 0.32), 0, -1.2, 0, 4, 0.02 * s, von(0.05, 0.08) * s, von(0, 6.28), 0, f[0], f[1], f[2], 0.68, 0, 0, 1e6, 0); }
    for (let i = menge(8); i--;) {
      kegel(N, 0.62, von(0.5, 1.7) * Math.sqrt(s)); const k = 0.8, l = von(0.35, 0.65), auf = aufprall(x, y, z, V.x, V.y, V.z, G / k, k, l, 0.003);
      partikel(weich, K_TROPFEN, x, y, z, V.x, V.y, V.z, Math.min(l, auf + 0.05), 0, -G / k, 0, k, von(0.0045, 0.01), 0.004, 0, 0, f[0], f[1], f[2], 0.9, 0.01, 0, auf, 0);
    }
    // Staub aus der Kleidung: macht den Treffer aus der Spielkamera erkennbar, ohne mehr Blut zu zeigen
    if (stoff !== false) for (let i = menge(5); i--;) { kegel(N, 0.7, von(0.4, 1.3)); ballen(x + N.x * 0.04, y + N.y * 0.04, z + N.z * 0.04, V.x, V.y, V.z, von(0.45, 0.85), 0.06, 4.5, 0.035 * s, von(0.13, 0.23) * s, KLEIDERSTAUB, 0.5, 0.01, undefined, 1); }
    if (stoff !== false) { const c = farbe3(stoff, STOFF); for (let i = menge(4); i--;) { kegel(N, 0.75, von(0.5, 1.3)); const g = von(0.0055, 0.0115); brock(2, x, y, z, V.x, V.y + 0.25, V.z, von(1.2, 2.0), g, g * 0.8, g * von(0.7, 1.7), c, FETZEN); } }
  }

  function splitter(ort, richtung, opt) {
    const { staerke: s = 1, farbe, normale } = lies(opt), f = farbe3(farbe, HOLZ), x = ort.x, y = ort.y, z = ort.z;
    achse(R, richtung, 0, 0, -1); abprall(normale); basis(N);
    const hell = mal(HELL, f, 1.35, 1.3, 1.15), st = mal(DUNKEL, f, 1.1, 1.12, 1.2); gedraengt++;
    for (let i = menge(4); i--;) { kegel(N, 0.6, von(0.3, 0.9)); const r = von(0.03, 0.05) * s; ballen(x + N.x * 0.02, y + N.y * 0.02, z + N.z * 0.02, V.x, V.y, V.z, von(0.45, 1.0), -0.06, 5, r, r * von(2.6, 3.8), st, von(0.28, 0.45), 0.02, undefined, 1); }
    for (let i = menge(5); i--;) { kegel(N, 0.75, von(0.4, 1.9)); partikel(weich, K_KOERNER + (zufall() * 2 | 0), x, y, z, V.x, V.y + 0.2, V.z, von(0.16, 0.4), 0, -1.6, 0, 3, von(0.012, 0.025) * s, von(0.04, 0.085) * s, von(0, 6.28), 0, hell[0], hell[1], hell[2], 0.75, 0, 0, 1e6, 0); }
    for (let i = menge(15); i--;) { kegel(N, 0.75, von(0.6, 2.6) * Math.sqrt(s)); const l = 0.006 + 0.028 * Math.pow(zufall(), 2.2), d = l * von(0.09, 0.17) + 0.001; brock(1, x, y, z, V.x, V.y + 0.35, V.z, von(1.0, 2.1), d, d * 0.7, l, zufall() < 0.45 ? f : hell, SPAN); }
  }

  function funken(ort, richtung, opt) {
    gedraengt++; const { staerke: s = 1, normale } = lies(opt), x = ort.x, y = ort.y, z = ort.z;
    achse(R, richtung, 0, 0, -1); abprall(normale, 0.55); basis(N);
    schein(x + N.x * 0.02, y + N.y * 0.02, z + N.z * 0.02, 0.1, 0.05 * s, 0.13 * s, 1, 0.72, 0.4, 0.9);
    for (let i = menge(22); i--;) { kegel(N, 0.66, von(1.4, 5.8) * Math.sqrt(s)); funke(x, y, z, V.x, V.y + 0.3, V.z, 0.12 + 0.42 * Math.pow(zufall(), 1.6), von(0.0022, 0.0042), 1, 2.2); }
    for (let i = menge(1); i--;) { kegel(N, 0.4, 0.3); ballen(x, y, z, V.x, V.y, V.z, 0.45, 0.12, 5, 0.02, 0.07, GRAU, 0.16, 0.01, undefined, 1); }
  }
  // Abprallrichtung nach N: Spiegelung von R an der Fläche, halb zur Flächennormale gezogen
  function abprall(normale, spiegeln = 0.25) {
    if (!normale) { N.set(-R.x, -R.y + 0.2, -R.z).normalize(); return; }
    H.set(normale.x, normale.y, normale.z).normalize(); const d = 2 * R.dot(H); N.copy(R).addScaledVector(H, -d).multiplyScalar(d > 0 ? 0 : spiegeln).addScaledVector(H, 1 - spiegeln * 0.6).normalize();
  }

  function krit(ort, richtung, opt) { // auch krit(ort, staerke)
    if (typeof richtung === 'number') { opt = richtung; richtung = null; }
    gedraengt++; const { staerke: s = 1 } = lies(opt), x = ort.x, y = ort.y, z = ort.z;
    schein(x, y, z, 0.24, 0.2 * s, 0.34 * s, 1, 0.66, 0.27, 1, 4);
    schein(x, y, z, 0.34, 0.2 * s, 0.46 * s, 0.95, 0.36, 0.08, 0.55);
    achse(R, richtung, 0, 0, -1); N.set(-R.x * 0.6, -R.y * 0.6 + 0.35, -R.z * 0.6).normalize(); basis(N);
    for (let i = menge(9); i--;) { kegel(N, 0.95, von(0.9, 2.6)); funke(x, y, z, V.x, V.y, V.z, von(0.18, 0.42), von(0.0025, 0.004), 0.9, 3.2); }
  }

  /* ---------- Schritte und Stürze ---------- */

  function schritt(ort, opt) {
    gedraengt++; const { staerke: s = 1, farbe } = lies(opt), f = farbe3(farbe, null) || erdeBei(ort.x, ort.z), x = ort.x, z = ort.z, y = hoeheBei(x, z) + 0.015;
    if (Q.boden > 10) fleck(3, x - 0.08, z, 0.4 * s, 1.0, 0.2, 0, 0, 0);
    for (let n = menge(13), i = n; i--;) { const w = (i + von(0.1, 0.9)) / n * 6.283, t = von(0.4, 1.15) * Math.sqrt(s), r = von(0.05, 0.08) * s, c = Math.cos(w), q = Math.sin(w); ballen(x + c * 0.05 * s, y, z + q * 0.05 * s, c * t, von(0.02, 0.22), q * t, von(0.6, 1.3), 0.035, 4.5, r, r * von(2.2, 3.3), f, von(0.26, 0.44)); }
    const d = mal(DUNKEL, f, 0.5, 0.48, 0.46);
    for (let i = menge(4 * s); i--;) { const w = zufall() * 6.283, t = von(0.3, 0.9), g = von(0.004, 0.01); brock(0, x + Math.cos(w) * 0.05, y, z + Math.sin(w) * 0.05, Math.cos(w) * t, von(0.4, 1.0), Math.sin(w) * t, von(0.8, 1.5), g, g * 0.8, g, d); }
  }
  function sturz(ort, richtung, opt) {
    gedraengt++; const { laenge = 0.85, staerke: s = 1, farbe } = lies(opt), f = farbe3(farbe, null) || erdeBei(ort.x, ort.z), d = mal(DUNKEL, f, 0.5, 0.48, 0.46);
    achse(R, richtung, 0, 0, 1); R.y = 0; if (R.lengthSq() < 1e-4) R.set(0, 0, 1); R.normalize(); const qx = R.z, qz = -R.x;
    if (Q.boden > 10) fleck(3, ort.x + R.x * laenge * 0.5 - 0.1, ort.z + R.z * laenge * 0.5, 0.75 * laenge * Math.sqrt(s), 1.5, 0.34, 0, 0, 0);
    for (let i = menge(24 * s); i--;) { // Staub wird entlang des Körpers zu beiden Seiten herausgedrückt
      const l = von(0.05, 1.05) * laenge, seite = zufall() < 0.5 ? -1 : 1, t = seite * von(0.35, 1.15) * Math.sqrt(s), n = von(-0.15, 0.4), x = ort.x + R.x * l + qx * seite * 0.09, z = ort.z + R.z * l + qz * seite * 0.09, r = von(0.07, 0.115) * Math.sqrt(s);
      ballen(x, hoeheBei(x, z) + 0.03, z, qx * t + R.x * n, von(0.04, 0.32), qz * t + R.z * n, von(0.8, 1.7), 0.05, von(3.6, 5), r, r * von(2.2, 3.3), f, von(0.26, 0.46), 0.045);
    }
    for (let i = menge(8 * s); i--;) { const l = von(0.2, 1) * laenge, w = zufall() * 6.283, g = von(0.005, 0.012), x = ort.x + R.x * l, z = ort.z + R.z * l; brock(0, x, hoeheBei(x, z) + 0.02, z, Math.cos(w) * von(0.3, 1), von(0.5, 1.2), Math.sin(w) * von(0.3, 1), von(0.9, 1.7), g, g * 0.8, g, d); }
  }

  /* ---------- Feuer ---------- */

  const feuer = []; for (let i = 0; i < FEUER_MAX; i++) feuer.push({ an: false, gen: 0, geber: null, art: 0, groesse: 1, bis: 0, ort: new THREE.Vector3(), alt: new THREE.Vector3(), tempo: new THREE.Vector3(), neu: true, rest: [0, 0, 0, 0], knochen: null, schein: -1, licht: 0, saat: 0 });
  const ZUEGE = ['rumpf', 'becken', 'rumpf', 'oberarm_l', 'oberarm_r', 'oberschenkel_l', 'oberschenkel_r', 'kopf'];
  let feuerZahl = 0;
  function loesche(e) { if (!e.an) return; e.an = false; e.geber = e.knochen = null; feuerZahl--; if (e.schein >= 0) scheinFrei[e.schein] = true; e.schein = -1; }
  function feuerAn(geber, { art, staerke = 1, groesse = staerke, dauer = Infinity, hoehe = 0.8 } = LEER) {
    let e = feuer.find(q => !q.an); if (!e) { e = feuer[0]; for (const q of feuer) if (q.start < e.start) e = q; loesche(e); }
    const istFigur = typeof geber.knochenObjekt === 'function' || typeof geber.trefferpunkt === 'function';
    const a = art || (istFigur ? 'figur' : geber.isVector3 ? 'boden' : 'pfeil');
    e.an = true; e.gen++; e.art = a === 'pfeil' ? 0 : a === 'figur' ? 1 : 2; e.groesse = groesse; e.bis = zeit + dauer; e.start = zeit; e.neu = true; e.hoehe = hoehe; e.saat = zufall() * 100;
    e.geber = geber.isVector3 ? geber.clone() : geber; e.knochen = null; e.rest.fill(0); e.schein = scheinFrei.indexOf(true); if (e.schein >= 0) scheinFrei[e.schein] = false; e.licht = 0; e.tempo.set(0, 0, 0);
    if (typeof geber.knochenObjekt === 'function') { const l = ZUEGE.map(n => geber.knochenObjekt(n)).filter(Boolean); if (l.length) e.knochen = l; }
    feuerZahl++;
    if (e.art === 2) { holeOrt(e, e.ort); fleck(2, e.ort.x, e.ort.z, 0.34 * groesse, Math.min(dauer, 60) + 7, 1, 0, 0, 0, 1); }
    const gen = e.gen;
    return { aus() { if (e.gen === gen) loesche(e); }, get lebt() { return e.gen === gen && e.an; } };
  }
  function holeOrt(e, out) {
    const g = e.geber;
    if (typeof g === 'function') return g(out, H) !== false;
    if (g.isVector3) { out.copy(g); return true; }
    if (g.isObject3D) { g.updateWorldMatrix(true, false); out.setFromMatrixPosition(g.matrixWorld); return true; }
    if (typeof g.trefferpunkt === 'function') { const r = g.trefferpunkt(out); return r !== false && !(typeof g.lebt === 'function' && g.lebt() === false && e.art === 0); }
    return false;
  }
  const P = new THREE.Vector3();
  // je Feuerart: Flammen/s, Größe, Leben, Steigen, Glut/s, Rauch/s, Schein-Radius
  const F_ART = [
    { flammen: 60, s: 0.06, leben: 0.3, steigt: 0.6, glut: 9, rauch: 9, hell: 0.16, streu: 0.012 },
    { flammen: 125, s: 0.108, leben: 0.52, steigt: 0.95, glut: 13, rauch: 10, hell: 0.4, streu: 0.12 },
    { flammen: 85, s: 0.135, leben: 0.6, steigt: 0.95, glut: 11, rauch: 8, hell: 0.5, streu: 0.13 },
  ];
  let randlage = 0;
  function emittiere(e, dt, spar) {
    const A = F_ART[e.art], g = e.groesse, gw = Math.sqrt(g), bewegt = !e.neu, tempo = e.tempo.length();
    const reichweite = bewegt ? e.alt.distanceTo(e.ort) : 0;
    const punkt = (u) => { // Ausgangspunkt zur Teilzeit u (0 = Bildanfang, 1 = jetzt)
      if (bewegt) P.lerpVectors(e.alt, e.ort, u); else P.copy(e.ort);
      if (e.art === 1) {
        if (e.knochen) { const k = e.knochen[zufall() * e.knochen.length | 0]; k.updateWorldMatrix(true, false); P.setFromMatrixPosition(k.matrixWorld); P.x += pm(0.05); P.y += pm(0.07); P.z += pm(0.05); }
        else { const w = zufall() * 6.283; P.x += Math.cos(w) * 0.1 * g; P.z += Math.sin(w) * 0.1 * g; P.y += typeof e.geber.trefferpunkt === 'function' ? von(-0.4, 0.28) * e.hoehe : von(0.12, 0.88) * e.hoehe; }
      } else { randlage = Math.sqrt(zufall()); const r = randlage * A.streu * g, w = zufall() * 6.283; P.x += Math.cos(w) * r; P.z += Math.sin(w) * r; if (e.art === 2) P.y += 0.02; }
      return P;
    };
    // Anzahl aus der Zeit; bei schnellem Flug aus der Strecke, damit keine Lücken entstehen
    const zahl = (nr, rate, leben, strecke = 0) => { const sicht = Math.min(dt, leben); let n = Math.max(rate * Q.menge * spar * sicht, strecke) + e.rest[nr]; const z = Math.floor(n); e.rest[nr] = n - z; return Math.min(z, 60); };
    const schnell = tempo > 4, sL = Math.min(dt, A.leben), sF = zahl(0, A.flammen, A.leben, schnell ? reichweite * sL / Math.max(dt, 1e-4) / 0.1 * spar : 0);
    for (let i = 0; i < sF; i++) {
      const u = (i + zufall()) / sF, alt = (1 - u) * sL, q = punkt(1 - alt / Math.max(dt, 1e-4)), klein = von(0.5, 1.15), s = A.s * gw * klein * (e.art === 2 ? 1.15 - 0.45 * randlage : 1), l = A.leben * von(0.6, 1.15) * (schnell ? 0.5 : 1);
      const m = schnell ? von(0.3, 0.97) : 0.5; // im Flug: manche Zungen bleiben an der Spitze, andere reißen ab
      partikel(glut, 0, q.x, q.y + (schnell ? 0 : s * 0.5), q.z, e.tempo.x * m + pm(0.12), e.tempo.y * m + von(0.1, 0.35), e.tempo.z * m + pm(0.12), l, wind.x * 0.8, A.steigt * gw * von(0.75, 1.2), wind.z * 0.8, 5, s * 0.8, s * von(0.85, 1.25), 0, 0, 1, schnell ? 0.02 : 0.16, von(0.85, 1.1), schnell ? 0.8 : klein > 0.95 ? 0.55 : 0.75, schnell ? 0.12 : 0.36, 0.012, 1e6, 0, zeit - alt);
    }
    const mit = schnell ? 0.35 : 0.5, mx = e.tempo.x * mit, my = e.tempo.y * mit, mz = e.tempo.z * mit;
    for (let i = zahl(1, A.glut, 0.9); i--;) { const u = zufall(), sT = Math.min(dt, 0.9), q = punkt(1 - u * sT / Math.max(dt, 1e-4)); partikel(glut, 3, q.x, q.y + 0.03, q.z, mx * 0.7 + pm(0.35), my * 0.7 + von(0.3, 1.1) * gw, mz * 0.7 + pm(0.35), von(0.5, 1.5), wind.x * 1.4, von(0.35, 0.8), wind.z * 1.4, 1.6, von(0.0045, 0.0085), 0.0035, 0, 0, 1.2, 1.1, 1, 1, 0.004, 0.07 * gw, 1e6, 0, zeit - u * sT); }
    for (let i = zahl(2, A.rauch, 1.6, e.art === 0 ? reichweite / 0.3 * spar : 0); i--;) {
      const u = zufall(), sT = Math.min(dt, 1.6), q = punkt(1 - u * sT / Math.max(dt, 1e-4)), s = A.s * gw * von(0.6, 0.95), d = von(0.05, 0.1);
      partikel(weich, zufall() < 0.6 ? K_SCHWADEN + (zufall() * 2 | 0) : K_BALLEN + (zufall() * 8 | 0), q.x, q.y + A.s * gw * von(1.4, 2.4), q.z, mx * 0.6 + pm(0.08), my * 0.6 + von(0.3, 0.6), mz * 0.6 + pm(0.08), von(1.1, 2.4) * (e.art ? 1 : 0.6), wind.x * 1.6, von(0.35, 0.6) * gw, wind.z * 1.6, 2, s, s * von(2.6, 3.8), von(0, 6.28), pm(0.7), d, d * 0.94, d * 0.88, e.art ? 0.24 : 0.2, 0, 0.05 * gw, 1e6, 0, zeit - u * sT);
    }
    for (let i = zahl(3, 14, 0.2); i--;) { const q = P.copy(e.ort); if (e.art === 1 && !e.knochen && typeof e.geber.trefferpunkt !== 'function') q.y += 0.5 * e.hoehe; schein(q.x + pm(0.01), q.y + A.s * 0.6, q.z + pm(0.01), von(0.18, 0.3), A.hell * gw * von(0.8, 1.2), A.hell * gw, 0.9, 0.2, 0.02, e.art ? 0.2 : 0.24); }
  }

  /* ---------- Luftspur ---------- */

  // Sofortmodus: je Bild spurenBeginn(), je Pfeil spurZeichne(…), spurenEnde(). Die Spur liegt genau auf der Flugbahn:
  // ort(s) = P − V·s + ½·A·s² für s = 0 … dauer Sekunden vor jetzt.
  let sofort = 0;
  function spurenBeginn() { sofort = 0; }
  function spurZeichne(art, px, py, pz, vx, vy, vz, ax, ay, az, dauer, staerke = 1) {
    if (sofort >= spuren.fest || !(dauer > 0)) return;
    const S = SPUR[art] || SPUR.pfeil, i = sofort++ * spuren.breite; spurStueck(i, px, py, pz, zeit, vx, vy, vz, dauer, ax, ay, az, S.breite, S.farbe, S.dicht * staerke, dauer, 1, S.fern);
    spuren.schmutzig(i / spuren.breite);
  }
  function spurenEnde() {
    const a = spuren.daten; for (let n = sofort; n < spuren.festZahl; n++) { a[n * spuren.breite + 16] = 0; spuren.schmutzig(n); }
    spuren.festZahl = sofort; spuren.schluss(zeit);
  }
  function spurStueck(i, px, py, pz, geb, vx, vy, vz, dauer, ax, ay, az, breite, f, dicht, leben, jetzt, fern = 0) {
    const a = spuren.daten; a[i] = px; a[i + 1] = py; a[i + 2] = pz; a[i + 3] = geb; a[i + 4] = vx; a[i + 5] = vy; a[i + 6] = vz; a[i + 7] = dauer; a[i + 8] = ax; a[i + 9] = ay; a[i + 10] = az; a[i + 11] = breite;
    a[i + 12] = f[0]; a[i + 13] = f[1]; a[i + 14] = f[2]; a[i + 15] = dicht; a[i + 16] = leben; a[i + 17] = fern; a[i + 19] = jetzt;
  }
  // Mit Griff: der Rufer meldet nur Orte; die Spur bleibt in der Luft stehen und verblasst
  function spur({ krit: k = false, art = k ? 'krit' : 'pfeil', staerke = 1, farbe } = LEER) {
    const S = SPUR[art] || SPUR.pfeil, f = farbe3(farbe, S.farbe).slice(), A = new THREE.Vector3(); let i = -1, gen = -1, hat = false, tA = 0, aus = false;
    return {
      punkt(ort) {
        if (aus) return;
        if (!hat || zeit < tA) { A.set(ort.x, ort.y, ort.z); tA = zeit; hat = true; i = -1; return; }
        const d = zeit - tA, l = Math.hypot(ort.x - A.x, ort.y - A.y, ort.z - A.z); if (l < 1e-4 || d < 1e-5) return;
        if (i < 0 || gen !== platzGen(i)) { i = spuren.platz(zeit + S.leben); gen = platzGen(i); } // neues Stück ab A
        spurStueck(i, ort.x, ort.y, ort.z, zeit, (ort.x - A.x) / d, (ort.y - A.y) / d, (ort.z - A.z) / d, d, 0, 0, 0, S.breite, f, S.dicht * staerke, S.leben, 0, S.fern);
        spuren.schmutzig(i / spuren.breite); if (zeit + S.leben > spuren.ende) spuren.ende = zeit + S.leben;
        if (l > 0.3) { A.set(ort.x, ort.y, ort.z); tA = zeit; i = -1; } // Stück abgeschlossen
      },
      aus() { aus = true; },
    };
  }
  const platzGen = i => spuren.gen - (i / spuren.breite >= spuren.naechst ? 1 : 0);

  /* ---------- Pfeilhagel ---------- */

  function hagelMarkierung({ mitte, radius = 2, dauer = 3, vorlauf = Math.min(0.9, dauer * 0.4), farbe, bodenHoehe: hoehe }) {
    if (hoehe && !hatHoehe) gelaendeLesen(hoehe);
    const f = farbe3(farbe, BERNSTEIN), a = boden.daten, br = boden.breite; let nr = 0; // freier Platz, sonst der am längsten laufende
    for (let n = 1; n < HAGEL_PLAETZE; n++) if (a[n * br + 3] + a[n * br + 4] < a[nr * br + 3] + a[nr * br + 4]) nr = n;
    const gen = ++hagelGen[nr], i = fleck(0, mitte.x, mitte.z, radius, dauer, Math.max(vorlauf, 0.05), f[0], f[1], f[2], 0, nr);
    return { aus() { if (gen !== hagelGen[nr]) return; const rest = zeit - a[i + 3] + 0.55; if (rest < a[i + 4]) { a[i + 4] = rest; boden.schmutzig(nr); } } };
  }

  /* ---------- je Bild ---------- */

  function update(dt) {
    const m0 = performance.now();
    if (!(dt > 0)) dt = 0;
    zeit += dt; gedraengt = 0;
    if (zeit > 1200) { for (const r of ringe) r.verschiebe(zeit); for (const e of feuer) { e.bis -= zeit; e.start -= zeit; } zeit = 0; } // Rechengenauigkeit im Shader halten
    U.uZeit.value = zeit;
    if (feuerZahl) {
      const spar = Math.min(1, 14 / feuerZahl + 0.12);
      for (const e of feuer) if (e.an) {
        if (zeit >= e.bis) { loesche(e); continue; }
        e.alt.copy(e.ort);
        if (!holeOrt(e, e.ort)) { loesche(e); continue; }
        if (e.neu) e.alt.copy(e.ort);
        if (dt > 0) { e.tempo.subVectors(e.ort, e.alt).multiplyScalar(1 / dt); if (e.tempo.lengthSq() > 3600) e.tempo.setLength(0); emittiere(e, dt, spar); }
        e.neu = false;
        // vorgetäuschter Lichtschein auf dem Boden
        if (e.schein < 0) continue;
        const y = e.ort.y + (e.art === 1 ? 0.3 : 0) - hoeheBei(e.ort.x, e.ort.z), nah = klemme(1 - y / 1.6, 0, 1), rad = (e.art ? 1.15 : 0.7) * Math.sqrt(e.groesse), stark = nah * nah * (e.art ? 0.29 : 0.13) * feuerschein * Math.min(1, (zeit - e.start) * 4);
        const i = fleck(1, e.ort.x, e.ort.z, rad, 0.35, stark, 0.62, 0.17, 0.03, 0, HAGEL_PLAETZE + e.schein); flecken.daten[i + 6] = e.saat * 0.01;
      }
    }
    if (lichter.length) { // echte Lichter für die größten Feuer
      for (const l of lichter) l.userData.frei = true;
      for (let n = 0; n < lichter.length; n++) {
        let b = null, w = 0; for (const e of feuer) if (e.an && e.licht !== zeit) { const g = e.groesse * (e.art ? 1 : 0.35); if (g > w) { w = g; b = e; } }
        const l = lichter[n], k = 1 - Math.exp(-dt * 14);
        if (b) { b.licht = zeit; const f = 0.8 + 0.13 * Math.sin(zeit * 11 + b.saat) + 0.1 * Math.sin(zeit * 23.7 + b.saat * 3) + 0.06 * Math.sin(zeit * 41 + b.saat * 7); H.set(b.ort.x, b.ort.y + (b.art ? 0.28 : 0.05), b.ort.z); if (l.intensity < 0.01) l.position.copy(H); else l.position.lerp(H, Math.max(k, 0.5)); l.intensity += (0.75 * feuerschein * w * f - l.intensity) * k; }
        else l.intensity = l.intensity < 0.004 ? 0 : l.intensity * (1 - k);
      }
    }
    for (const r of ringe) r.schluss(zeit);
    messung += (performance.now() - m0 - messung) * 0.05;
  }

  function leeren() {
    for (const r of ringe) r.leeren();
    for (const e of feuer) { loesche(e); e.gen++; } for (let i = 0; i < HAGEL_PLAETZE; i++) hagelGen[i]++;
    for (const l of lichter) l.intensity = 0;
  }
  function statistik() {
    let speicher = halb.byteLength + hoehen.byteLength + atlas.image.data.byteLength * 4 / 3 + rauschTex.image.data.byteLength * 4 / 3; for (const r of ringe) speicher += r.daten.byteLength;
    return { qualitaet: stufeName, drawCalls: ringe.filter(r => r.netz.visible).length, partikel: weich.lebend(zeit, 7) + glut.lebend(zeit, 7) + brocken.lebend(zeit, 7), hoechstzahl: Q.weich + Q.glut + Q.brocken,
      staub: weich.lebend(zeit, 7), glut: glut.lebend(zeit, 7), brocken: brocken.lebend(zeit, 7), spur: spuren.lebend(zeit, 16), boden: boden.lebend(zeit, 4) + flecken.lebend(zeit, 4), dreiecke: ringe.reduce((n, r) => n + (r.netz.visible ? r.geo.instanceCount * r.geo.index.count / 3 : 0), 0), feuer: feuerZahl, lichter: Q.lichter, speicherKB: Math.round(speicher / 1024), updateMs: messung, texturMs: texMs, gelaendeMs };
  }
  function entsorgen() { szene.remove(gruppe); for (const r of ringe) { r.geo.dispose(); r.netz.material.dispose(); } gelaendeTex.dispose(); for (const g of [quad, band, gitter, gitterKlein, kugel]) g.dispose(); }
  const WERKSTOFF = { boden: staub, koerper: spritzer, holz: splitter, metall: funken };
  const einschlag = (werkstoff, ort, richtung, o) => (WERKSTOFF[werkstoff] || staub)(ort, richtung, o);

  return { staub, spritzer, splitter, funken, einschlag, krit, schritt, sturz, feuerAn, spur, spurenBeginn, spurZeichne, spurenEnde, hagelMarkierung, update, leeren, statistik, entsorgen, gelaendeLesen, wind, objekt: gruppe, zufallSetzen(s) { zufallStand = s | 0; }, get zeit() { return zeit; } };
}
const BERNSTEIN = [0.95, 0.52, 0.16], LEER = Object.freeze({}), ZAHL = { staerke: 1 }, DUNKEL = [0, 0, 0], HELL = [0, 0, 0], GRAU = [0.4, 0.38, 0.36];
function lies(opt) { if (typeof opt === 'number') { ZAHL.staerke = opt; return ZAHL; } return opt || LEER; } // Stärke als Zahl oder { staerke, … }
function mal(ziel, f, a, b, c) { ziel[0] = f[0] * a; ziel[1] = f[1] * b; ziel[2] = f[2] * c; return ziel; }
const FETZEN = { k: 4.5, fall: 0.75, prall: 0, dreh: 6 }, SPAN = { k: 1.2, fall: G / 1.2, prall: 0.3 };
const hilf = new THREE.Color();
// Farbe als Hex-Zahl, CSS-Text, THREE.Color oder [r,g,b] (linear); sonst Vorgabe
const TOPF = [[0, 0, 0], [0, 0, 0], [0, 0, 0], [0, 0, 0]]; let topf = 0; // reihum benutzt, damit keine neuen Objekte entstehen
function farbe3(f, vorgabe) { if (f == null || f === true) return vorgabe; if (Array.isArray(f)) return f; hilf.set(f); return hilf.toArray(TOPF[topf = (topf + 1) & 3]); }
