// Grenzwacht – Projektile: Flug, Vorhalt, Treffer, Steckenbleiben, Pfeilhagel.
//
//   const P = erzeugeProjektile(szene, { bodenHoehe: (x, z) => y, qualitaet: 'hoch' });   await P.bereit;
//   const punkt = P.vorhalt({ von, ziel, art: 'pfeil' });            // dorthin zielen (Bogenflug + Bewegung)
//   P.schiesse({ art: 'pfeil', stufe: 2, von, richtung, ziel, beiTreffer: info => … });
//   P.hagel({ mitte, radius: 1.6, anzahl: 40, dauer: 1.6, ziele: () => gegner, beiEinschlag: info => … });
//   P.update(dt);                                                      // einmal je Bild, nach Figuren und Gegnern
//
// Einheiten: Spielszene (1 Einheit = 2 m), Sekunden, Y oben. Modelle in Metern, Nocke im Ursprung, Spitze +Z.
//
// So funktioniert der Flug
// - Bezugspunkt ist die Pfeilspitze. Sie fliegt eine Parabel p(t) = p0 + v·t + ½·a·t² und kommt zur Ankunftszeit T an.
//   Zielt der Schütze genau auf `vorhalt`, ist a die reine Schwerkraft. Weicht das Ziel ab, wird nur a nachgeführt:
//   Ort und Geschwindigkeit bleiben stetig, es gibt keinen Knick. Kleine Fehler (tol) bleiben stehen, der Pfeil trifft
//   dann eben etwas daneben am Körper.
// - Gerechnet wird in Teilschritten von höchstens 1/60 s. Die Zielbewegung wird zwischen zwei Bildern linear
//   zwischengerechnet. Deshalb sind Tempo 4× und Ruckler gleichwertig, und kein Pfeil springt durch ein Ziel.
// - Ein neuer Pfeil steht im ersten gezeigten Bild genau in der übergebenen Lage und fliegt erst im nächsten los.
// - `ziel.oberflaeche` ist 'koerper' | 'holz' | 'metall' | 'stein' oder eine Funktion ({ ort, richtung, art }), die das oder
//   { oberflaeche, knochen, ort } liefert. ort (Welt) ist die genaue Einschlagstelle, z. B. auf einem Schild am Rücken.
import * as THREE from 'three';
import { ladeGlb, teilGeometrie } from '../glb.js';

const M = 0.5;                       // Meter → Szeneneinheiten
const H = 1 / 60;                    // größter Teilschritt
const TOL = 0.02;                    // Treffer-Spielraum am Körper (Einheiten)
const MAX_ABWEICHUNG = 4 * Math.PI / 180;   // so weit darf die Startrichtung von der idealen Bahn abweichen
const JE_FIGUR = 5;                  // steckende Pfeile je Figur

// laenge: Meter (bis das Modell geladen ist), tempo: Abschusstempo (Einheiten/s), fall: Fallbeschleunigung (Einheiten/s², etwas kräftiger als echt, damit der
// Bogen auf kurze Strecken sichtbar ist), drall: Umdrehungen/s, brennt: Nachbrennen (s), spur: Art der Luftspur.
export const ARTEN = {
  pfeil: { modell: s => 'pfeil_mensch' + s, laenge: 0.8, tempo: 17, fall: 12, drall: 3.2, spur: 'pfeil' },
  feuer: { modell: () => 'pfeil_feuer', laenge: 0.796, tempo: 15.5, fall: 12, drall: 1.2, spur: 'feuer', brennt: 2.8 },
  bolzen: { modell: s => s >= 3 ? 'bolzen_zwerg3' : 'bolzen_zwerg1', laenge: 0.36, tempo: 22, fall: 9, drall: 1.5, spur: 'pfeil', spur3: 'rune' },
  elb: { modell: () => 'pfeil_elb1', laenge: 0.89, tempo: 23, fall: 8, drall: 4, spur: 'elb' },
};
const GLEICH = { mensch: 'pfeil', zwerg: 'bolzen', elbenpfeil: 'elb', feuerpfeil: 'feuer' };
const artVon = a => ARTEN[a] ? a : (GLEICH[a] || 'pfeil');

const GRENZEN = {                    // fliegend + steckend + Trümmer
  hoch: { flug: 320, steck: 240, truemmer: 48, schatten: true },
  mittel: { flug: 260, steck: 130, truemmer: 24, schatten: true },
  niedrig: { flug: 200, steck: 60, truemmer: 10, schatten: false },
};

// Glieder, an denen ein Pfeil hängen bleiben kann: [Knochen, Ende, Halbmesser in Einheiten, sicherer Kern (Anteil des
// Halbmessers), genutzter Anteil der Strecke, Höhe des Anfangs über dem Knochen in Metern]
const GLIEDER = [
  ['brust', 'hals', 0.075, 0.7, 0.62, 0], ['rumpf', 'brust', 0.072, 0.7, 1, 0], ['becken', 'rumpf', 0.078, 0.7, 1, 0], ['kopf', null, 0.045, 0.6, 1, 0.09],
  ['oberarm_l', 'unterarm_l', 0.026, 0.4, 1, 0], ['oberarm_r', 'unterarm_r', 0.026, 0.4, 1, 0],
  ['oberschenkel_l', 'unterschenkel_l', 0.042, 0.5, 1, 0], ['oberschenkel_r', 'unterschenkel_r', 0.042, 0.5, 1, 0],
  ['unterschenkel_l', 'fuss_l', 0.028, 0.4, 1, 0], ['unterschenkel_r', 'fuss_r', 0.028, 0.4, 1, 0],
];

const FREI = 0, FLIEGT = 1, STECKT_FIGUR = 2, STECKT_BODEN = 3, TRUEMMER = 4;

const klemme = (x, a, b) => x < a ? a : x > b ? b : x;
const weich = x => { x = klemme(x, 0, 1); return x * x * (3 - 2 * x); };
// wiederholbarer Zufall 0…1 aus Schussnummer und Spalte
function zufall(n, k) {
  let t = (Math.imul(n + 1, 0x9E3779B1) ^ Math.imul(k + 1, 0x85EBCA6B)) >>> 0;
  t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
}
const streu = (n, k) => zufall(n, k) * 2 - 1;

/* ================= Modelle ================= */

const ORDNER = new URL('../modelle/', import.meta.url).href;
const geoCache = new Map();          // Modellname → Promise<BufferGeometry[]>

function ersatzGeometrie(laenge = 0.8) {   // nur falls gar kein Modell lädt
  const g = new THREE.CylinderGeometry(0.005, 0.005, laenge, 6).rotateX(Math.PI / 2).translate(0, 0, laenge / 2).toNonIndexed();
  const n = g.attributes.position.count; g.deleteAttribute('uv');
  g.setAttribute('color', new THREE.BufferAttribute(new Float32Array(n * 3).fill(0.5), 3));
  g.setAttribute('leuchten', new THREE.BufferAttribute(new Float32Array(n * 3), 3));
  g.setAttribute('metall', new THREE.BufferAttribute(new Float32Array(n), 1));
  g.setAttribute('rauheit', new THREE.BufferAttribute(new Float32Array(n).fill(0.7), 1));
  return g;
}
const zusammen = teile => teilGeometrie(teile.flat());

// Lädt ein Geschossmodell aus modelle/projektile/. Fehlt es, wird der Pfeil vom Bogen der Menschen genommen.
function ladeModell(name) {
  if (!geoCache.has(name)) geoCache.set(name, (async () => {
    try {
      const [datei, teil] = name.split('#'), { teile } = await ladeGlb(`${ORDNER}projektile/${datei}.glb`);
      return zusammen(teil ? [teile[teil]] : Object.values(teile));
    } catch (e) {
      if (name.endsWith('_nah')) return ladeModell(name.slice(0, -4));
      try {
        const glb = await ladeGlb(`${ORDNER}mensch/waffe${/mensch(\d)/.exec(name)?.[1] || '1'}.glb`);
        console.info('[Projektile] Modell fehlt, nehme den Pfeil vom Bogen:', name);
        return zusammen(Object.entries(glb.teile).filter(([n]) => n.startsWith('pfeil')).map(([, t]) => t));
      } catch { console.warn('[Projektile] kein Modell für', name, e); return ersatzGeometrie(); }
    }
  })());
  return geoCache.get(name);
}

/* ================= Zeichnen: Pfeile ================= */

const gemeinsam = { uPix: { value: 450 }, uMinR: { value: 0.8 }, uMetall: { value: 1 } };

// Standard-Material mit Punktwerten für Farbe, Metall, Rauheit, Leuchten; dazu je Pfeil:
//   iA = Deckkraft, freie Biegung (m), eingespannte Biegung (m), Anteil der Mindestbreite
//   iB = Leuchten, Aufhellen, Verkohlung, Länge (m)
function pfeilMaterial() {
  const mat = new THREE.MeshStandardMaterial({ vertexColors: true, metalness: 1, roughness: 1, transparent: true });
  mat.onBeforeCompile = sh => {
    Object.assign(sh.uniforms, gemeinsam);
    sh.vertexShader = sh.vertexShader.replace('#include <common>', `#include <common>
      attribute float metall; attribute float rauheit; attribute vec3 leuchten; attribute vec4 iA; attribute vec4 iB;
      uniform float uPix; uniform float uMinR;
      varying vec3 vLeuchten; varying vec4 vWerte;`)
      .replace('#include <begin_vertex>', `
      vec3 transformed = position;
      {
        float s = position.z / iB.w;
        // Mindestbreite: aus der Spielkamera wäre der Schaft viel dünner als ein Pixel
        vec4 mv = modelViewMatrix * (instanceMatrix * vec4(0.0, 0.0, iB.w * 0.5, 1.0));
        float w = projectionMatrix[2][3] * mv.z + projectionMatrix[3][3];
        float rPix = 0.0046 * length(instanceMatrix[0].xyz) * projectionMatrix[1][1] * uPix / max(w, 0.02);
        float breit = clamp(uMinR / rPix, 1.0, 7.0), d = length(position.xy);
        // gleicher Zuschlag für Schaft, Federn und Spitze (nicht gleiches Vielfaches), sonst sieht der Pfeil wie ein Knochen aus
        if (d > 1e-5) transformed.xy += position.xy / d * 0.0046 * (breit - 1.0) * iA.w;
        // Biegung: frei (Knoten bei 23 % und 77 %) und in der Spitze eingespannt
        transformed.x += iA.y * (4.0 * (s - 0.5) * (s - 0.5) - 0.3) + iA.z * (1.0 - s) * (1.0 - s);
        vLeuchten = leuchten * iB.x;
        float kohle = iB.z * smoothstep(0.72, 0.86, s);
        vWerte = vec4(metall * (1.0 - kohle), mix(rauheit, 1.0, kohle), iA.x,
          iB.y + 0.45 * smoothstep(1.5, 4.5, breit) * iA.w);      // in der Ferne etwas heller, sonst verschwinden dunkle Federn vor dunklem Weg
      }`)
      .replace('#include <color_vertex>', `#include <color_vertex>
      vColor.rgb *= 1.0 - 0.93 * iB.z * smoothstep(0.72, 0.86, position.z / iB.w);`);
    sh.fragmentShader = sh.fragmentShader.replace('#include <common>', `#include <common>
      uniform float uMetall; varying vec3 vLeuchten; varying vec4 vWerte;`)
      .replace('#include <color_fragment>', '#include <color_fragment>\n diffuseColor.a *= vWerte.z;')
      .replace('#include <roughnessmap_fragment>', '#include <roughnessmap_fragment>\n roughnessFactor *= vWerte.y;')
      .replace('#include <metalnessmap_fragment>', '#include <metalnessmap_fragment>\n metalnessFactor *= vWerte.x * uMetall;')
      .replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\n totalEmissiveRadiance += vLeuchten + diffuseColor.rgb * vWerte.w;');
  };
  mat.customProgramCacheKey = () => 'gw-pfeil-1';
  return mat;
}

/* ================= Zeichnen: Schatten am Boden ================= */

function schattenMaterial() {
  return new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -4, polygonOffsetUnits: -4,
    uniforms: { uPix: gemeinsam.uPix, uMinR: gemeinsam.uMinR },
    vertexShader: `attribute vec4 iS; uniform float uPix; uniform float uMinR; varying vec2 vP; varying vec4 vS;
      void main() {
        // iS: halbe Länge, halbe Breite, Deckkraft, Randweichheit
        vec4 m = modelViewMatrix * (instanceMatrix * vec4(0.0, 0.0, 0.0, 1.0));
        float w = projectionMatrix[2][3] * m.z + projectionMatrix[3][3];
        float b = max(iS.y, uMinR * 1.3 * max(w, 0.02) / (projectionMatrix[1][1] * uPix));
        vS = vec4(iS.x, b, iS.z * mix(1.0, 0.75, step(iS.y * 1.01, b)), iS.w);
        vP = position.xz * 2.0 * vec2(iS.x + b, b);
        gl_Position = projectionMatrix * modelViewMatrix * (instanceMatrix * vec4(vP.x, 0.0, vP.y, 1.0));
      }`,
    fragmentShader: `varying vec2 vP; varying vec4 vS;
      void main() {
        vec2 q = vec2(max(abs(vP.x) - vS.x, 0.0), vP.y);
        float d = length(q) / vS.y;
        float a = vS.z * (1.0 - smoothstep(1.0 - vS.w, 1.0, d));
        if (a < 0.003) discard;
        gl_FragColor = vec4(0.03, 0.025, 0.02, a);
        #include <colorspace_fragment>
      }`,
  });
}

/* ================= Hauptteil ================= */

const LEERER_EFFEKT = {};
let warnungen = 0;
const melde = e => { if (warnungen++ < 5) console.warn('[Projektile]', e); };

export function erzeugeProjektile(szene, opt = {}) {
  const bodenHoehe = opt.bodenHoehe || (() => 0);
  const boden = (x, z) => { const y = bodenHoehe(x, z); return Number.isFinite(y) ? y : 0; };
  // Für Schatten reicht ein gemerktes Höhenraster (0,25 Einheiten): die echte Funktion kann teuer sein.
  const RN = 256, RW = 0.25, rasterY = new Float32Array(RN * RN), rasterK = new Int32Array(RN * RN).fill(0x7fffffff);
  function eck(i, j) {
    const n = (i & 255) + (j & 255) * RN, k = Math.imul(i, 73856093) ^ Math.imul(j, 19349663);
    if (rasterK[n] !== k) { rasterK[n] = k; rasterY[n] = boden(i * RW, j * RW); }
    return rasterY[n];
  }
  function bodenGrob(x, z) {
    x /= RW; z /= RW; const i = Math.floor(x), j = Math.floor(z), u = x - i, v = z - j;
    return (eck(i, j) * (1 - u) + eck(i + 1, j) * u) * (1 - v) + (eck(i, j + 1) * (1 - u) + eck(i + 1, j + 1) * u) * v;
  }
  let qualitaet = GRENZEN[opt.qualitaet] ? opt.qualitaet : 'hoch', G = GRENZEN[qualitaet];
  const N = GRENZEN.hoch.flug + GRENZEN.hoch.steck + GRENZEN.hoch.truemmer;

  // Lichtrichtung (zum Licht hin) für die Bodenschatten: angegeben oder von der stärksten Sonne der Szene
  const licht = new THREE.Vector3(0.45, 0.8, 0.35);
  if (opt.licht) licht.copy(opt.licht);
  else {
    let beste = null;
    szene.traverse(o => { if (o.isDirectionalLight && (!beste || o.intensity > beste.intensity)) beste = o; });
    if (beste) licht.copy(beste.position).sub(beste.target.position);
  }
  licht.normalize(); if (licht.y < 0.25) { licht.y = 0.25; licht.normalize(); }

  /* ---------- Zeichengruppen (je Modell ein InstancedMesh, erst bei Bedarf angelegt) ---------- */

  const material = pfeilMaterial();
  const gruppen = [];                // { name, netz, iA, iB, laenge, n }
  const gruppeNach = new Map();
  const puffer = new THREE.Vector2();
  let bildNr = 0;                    // zählt gezeichnete Bilder (siehe `neu` weiter unten)
  function vorZeichnen(renderer) {
    bildNr++;
    renderer.getDrawingBufferSize(puffer);
    gemeinsam.uPix.value = puffer.y / 2;
    gemeinsam.uMinR.value = Math.max(0.75, 0.62 * renderer.getPixelRatio());
    gemeinsam.uMetall.value = szene.environment ? 1 : 0.55;     // ohne Umgebungslicht wäre blankes Metall schwarz
  }
  function gruppe(name, laenge = 0.8) {
    let g = gruppeNach.get(name);
    if (g) return g;
    const iA = new THREE.InstancedBufferAttribute(new Float32Array(N * 4), 4).setUsage(THREE.DynamicDrawUsage);
    const iB = new THREE.InstancedBufferAttribute(new Float32Array(N * 4), 4).setUsage(THREE.DynamicDrawUsage);
    const start = new THREE.BufferGeometry();
    start.setAttribute('position', new THREE.BufferAttribute(new Float32Array(9), 3));
    const netz = new THREE.InstancedMesh(start, material, N);
    netz.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    netz.name = 'projektil:' + name; netz.count = 0; netz.visible = false; netz.frustumCulled = false; netz.renderOrder = 1;
    netz.onBeforeRender = vorZeichnen; netz.raycast = () => {};
    g = { name, netz, iA, iB, laenge, n: 0, geladen: false, bereit: null };
    g.bereit = ladeModell(name).then(geo => {
      // Punktwerte teilen, Instanzwerte sind je Zeichengruppe eigen
      const eigen = new THREE.BufferGeometry();
      for (const [k, a] of Object.entries(geo.attributes)) if (k !== 'uv' && k !== 'tangent') eigen.setAttribute(k, a);
      eigen.setAttribute('iA', iA); eigen.setAttribute('iB', iB);
      geo.computeBoundingBox(); g.laenge = geo.boundingBox.max.z;
      netz.geometry.dispose(); netz.geometry = eigen; g.geladen = true;
    });
    gruppen.push(g); gruppeNach.set(name, g); szene.add(netz);
    return g;
  }
  const gruppeFuer = (art, stufe) => gruppe(ARTEN[art].modell(klemme(Math.round(stufe) || 1, 1, 3)), ARTEN[art].laenge);

  const schattenGeo = new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2);
  const schattenN = GRENZEN.hoch.flug + GRENZEN.hoch.steck + 256;
  const iS = new THREE.InstancedBufferAttribute(new Float32Array(schattenN * 4), 4).setUsage(THREE.DynamicDrawUsage);
  schattenGeo.setAttribute('iS', iS);
  const schatten = new THREE.InstancedMesh(schattenGeo, schattenMaterial(), schattenN);
  schatten.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
  schatten.name = 'projektil:schatten'; schatten.count = 0; schatten.visible = false; schatten.frustumCulled = false;
  schatten.onBeforeRender = vorZeichnen; schatten.raycast = () => {};
  szene.add(schatten);

  /* ---------- Effekte (eigenes Modul, darf fehlen) ---------- */

  let fx = LEERER_EFFEKT, fxEigen = false;
  const fxBereit = (async () => {
    if (opt.effekte === false) return;
    if (opt.effekte) { fx = opt.effekte; return; }
    try {
      const m = await import('./effekte.js');
      fx = m.erzeugeEffekte(szene, { qualitaet, bodenHoehe: boden, bodenFarbe: opt.bodenFarbe, feuerschein: opt.feuerschein, wind: opt.wind }) || LEERER_EFFEKT; fxEigen = true; P.effekte = fx;
    } catch (e) { console.info('[Projektile] ohne Effekte:', e.message); }
  })();
  const wieStark = { staerke: 1, farbe: undefined, stoff: undefined };      // wird weitergereicht und wiederverwendet
  const stark = (s, e) => { wieStark.staerke = s; wieStark.farbe = e?.farbe; wieStark.stoff = e?.stoff; return wieStark; };
  const effekt = (name, a, b, c) => { const f = fx[name]; if (f) try { return f.call(fx, a, b, c); } catch (e) { melde(e); } };

  // Einschläge werden gesammelt und erst nach fx.update(dt) ausgelöst: so beginnt der Effekt im gezeigten Bild bei
  // Alter null, auch bei großem dt. Fester Vorrat, keine neuen Objekte.
  const einschlaege = Array.from({ length: 96 }, () => ({ name: '', ort: new THREE.Vector3(), richtung: new THREE.Vector3(), staerke: 1, mehr: null }));
  let einschlagZahl = 0;
  function einschlag(name, ort, richtung, staerke, mehr = null) {
    if (!fx[name] || einschlagZahl >= einschlaege.length) return;
    const e = einschlaege[einschlagZahl++]; e.name = name; e.ort.copy(ort); e.richtung.copy(richtung); e.staerke = staerke; e.mehr = mehr;
  }
  function einschlaegeAusloesen() {
    for (let i = 0; i < einschlagZahl; i++) { const e = einschlaege[i]; effekt(e.name, e.ort, e.richtung, stark(e.staerke, e.mehr)); e.mehr = null; }
    einschlagZahl = 0;
  }

  /* ---------- Plätze und Zielfährten ---------- */

  const plaetze = [], frei = [], aktiv = [];
  for (let i = 0; i < N; i++) {
    const p = {
      i, zustand: FREI, art: 'pfeil', A: ARTEN.pfeil, g: null, L: 0.4, nr: 0, stufe: 1,
      x: 0, y: 0, z: 0, vx: 0, vy: 0, vz: 0, ax: 0, ay: 0, az: 0,        // Spitze, Geschwindigkeit, Beschleunigung
      fx: 0, fy: 0, fz: 1, roll: 0, roll0: 0, t: 0, T: 0,                 // Richtung des Schafts, Drehung, Zeit, Ankunft
      ox: 0, oy: 0, oz: 0,                                                // Trefferpunkt relativ zum Ziel
      faehrte: null, fest: false, qx: 0, qy: 0, qz: 0, oberflaeche: '',
      neu: false, bild: 0, ruht: false, alpha: 1, einblenden: 0,
      steckT: 0, dauer: 0, tiefe: 0, tiefT: 0.01, kx: 0, ky: 0, biegung: 0, rad: 0.07, leben: 0,
      knochen: null, imBaum: false, weg: 0, blitz: 0, kohle: 0, brennt: 0,
      beiTreffer: null, daten: null, kritisch: false, hagel: null, index: 0,
      lok: new THREE.Matrix4(), welt: new THREE.Matrix4(),
      wx: 0, wy: 0, wz: 0, wt: 0, ruhe: 0, feuer: null, griff: null, geber: null, spurRest: 0,
    };
    p.geber = (ort, richtung) => {
      if (p.zustand === FREI || p.brennt <= 0) return false;
      const e = p.welt.elements, z = p.g.laenge * 0.93;                   // brennende Umwicklung kurz hinter der Spitze
      ort.set(e[12] + e[8] * z, e[13] + e[9] * z, e[14] + e[10] * z);
      if (richtung) richtung.set(p.fx, p.fy, p.fz);
      return true;
    };
    plaetze.push(p); frei.push(N - 1 - i);
  }

  // Eine Fährte je Ziel: letzte und aktuelle Lage, damit alle Pfeile auf dasselbe Ziel nur eine Abfrage kosten.
  const faehrten = [], faehrteNach = new Map(), faehrtenFrei = [];
  function faehrte(ziel) {
    let f = faehrteNach.get(ziel);
    if (f) return f;
    f = faehrtenFrei.pop() || { ziel: null, x: 0, y: 0, z: 0, ax: 0, ay: 0, az: 0, sx: 0, sy: 0, sz: 0, vx: 0, vy: 0, vz: 0, lebt: true, verloren: false, leben: 0, fluege: 0, stecker: [] };
    f.ziel = ziel; f.lebt = true; f.verloren = false; f.fluege = 0; f.stecker.length = 0;
    zielPunkt(ziel, v1); f.x = f.ax = f.sx = v1.x; f.y = f.ay = f.sy = v1.y; f.z = f.az = f.sz = v1.z;
    f.vx = f.vy = f.vz = 0;
    if (ziel.geschwindigkeit) { zielTempo(ziel, v1); f.vx = v1.x; f.vy = v1.y; f.vz = v1.z; }
    faehrten.push(f); faehrteNach.set(ziel, f);
    return f;
  }
  // Figur ist gesprungen oder wurde wiederbelebt (Gegner aus einem Vorrat): neues Leben. Alte Pfeile gehören nicht mehr
  // dazu (fliegende gehen zu Boden, steckende verblassen), neue Schüsse treffen sofort wieder.
  function neuesLeben(f, x, y, z) {
    f.leben++; f.lebt = true; f.x = f.ax = f.sx = x; f.y = f.ay = f.sy = y; f.z = f.az = f.sz = z;
    for (const p of f.stecker) p.weg = p.weg || 0.05;
    // eben erst auf die neue Stelle abgeschossen: gehört schon zum neuen Leben
    for (const p of aktiv) if (p.faehrte === f && p.zustand === FLIEGT && p.t === 0 && Math.hypot(p.qx - x, p.qy - y, p.qz - z) < 1) p.leben = f.leben;
  }
  function faehrteLoesen(f) {
    faehrteNach.delete(f.ziel); f.ziel = null;
    const i = faehrten.indexOf(f); faehrten[i] = faehrten[faehrten.length - 1]; faehrten.pop();
    faehrtenFrei.push(f);
  }
  const lebt = ziel => { try { return ziel.lebt ? !!ziel.lebt() : true; } catch (e) { melde(e); return false; } };
  function zielPunkt(ziel, out) { const r = ziel.trefferpunkt(out); if (r && r !== out && r.isVector3) out.copy(r); return out; }
  function zielTempo(ziel, out) {
    out.set(0, 0, 0); const r = ziel.geschwindigkeit(out);
    if (r && r !== out && r.isVector3) out.copy(r);
    if (!Number.isFinite(out.x + out.y + out.z)) out.set(0, 0, 0);
    return out;
  }

  const v1 = new THREE.Vector3(), v2 = new THREE.Vector3(), v3 = new THREE.Vector3(), v4 = new THREE.Vector3();
  const mInv = new THREE.Matrix4(), mTmp = new THREE.Matrix4();
  const zahl = { fliegt: 0, figur: 0, boden: 0, truemmer: 0 };
  let nummer = 0, ausgabe = 0;       // ausgabe zählt leeren()-Aufrufe: Rückrufe dürfen P.leeren() benutzen
  let inUpdate = false;

  function platzHolen(art) {
    const voll = art === TRUEMMER ? zahl.truemmer >= G.truemmer : zahl.fliegt >= G.flug;
    if (voll) return null;
    if (!frei.length) {              // ältesten steckenden Pfeil wiederverwenden
      let alt = null;
      for (const p of aktiv) if ((p.zustand === STECKT_BODEN || p.zustand === STECKT_FIGUR) && (!alt || p.steckT > alt.steckT)) alt = p;
      if (!alt) return null;
      freigeben(alt);
    }
    const p = plaetze[frei.pop()];
    p.t = p.steckT = p.weg = p.blitz = p.kohle = p.brennt = p.roll = p.roll0 = p.ruhe = p.spurRest = p.einblenden = p.kx = p.ky = p.tiefe = p.biegung = 0;
    p.ax = p.ay = p.az = 0; p.alpha = 1; p.faehrte = p.knochen = p.beiTreffer = p.daten = p.hagel = p.feuer = null;
    p.fest = p.neu = p.ruht = p.kritisch = p.imBaum = false; p.oberflaeche = '';
    aktiv.push(p);
    return p;
  }
  function setze(p, zustand) {
    if (p.zustand === FLIEGT) zahl.fliegt--; else if (p.zustand === STECKT_FIGUR) zahl.figur--; else if (p.zustand === STECKT_BODEN) zahl.boden--; else if (p.zustand === TRUEMMER) zahl.truemmer--;
    if (p.zustand === FLIEGT && p.faehrte) p.faehrte.fluege--;
    p.zustand = zustand;
    if (zustand === FLIEGT) zahl.fliegt++; else if (zustand === STECKT_FIGUR) zahl.figur++; else if (zustand === STECKT_BODEN) zahl.boden++; else if (zustand === TRUEMMER) zahl.truemmer++;
  }
  // gibt den Platz frei; aus `aktiv` wird erst am Ende von update() entfernt (oder sofort außerhalb)
  function freigeben(p) {
    if (p.zustand === FREI) return;
    vonFigurLoesen(p);
    setze(p, FREI);
    if (p.feuer) { try { p.feuer.aus?.(); } catch (e) { melde(e); } p.feuer = null; }
    if (p.griff) { try { p.griff.aus?.(); } catch (e) { melde(e); } p.griff = null; }
    p.faehrte = null; p.beiTreffer = null; p.daten = null; p.knochen = null; p.hagel = null; p.brennt = 0;
    const i = aktiv.indexOf(p);
    if (i >= 0) { aktiv[i] = aktiv[aktiv.length - 1]; aktiv.pop(); }
    frei.push(p.i);
  }
  function vonFigurLoesen(p) {
    if (p.zustand !== STECKT_FIGUR || !p.faehrte) return;
    const s = p.faehrte.stecker, i = s.indexOf(p);
    if (i >= 0) s.splice(i, 1);
  }
  const verblassen = (p, dauer) => { if (!p.weg) p.weg = dauer; };

  /* ---------- Bahn ---------- */

  // Löst |Z + v·T − von + ½·g·T²·ŷ − rad·d| = L + tempo·T. Schreibt die Richtung nach `dir`, liefert T.
  const loesung = { T: 0, px: 0, py: 0, pz: 0 };
  function flugLoesen(von, zx, zy, zz, vx, vy, vz, A, L, rad, dir) {
    let T = 0.2;
    for (let n = 0; n < 12; n++) {
      const px = zx + vx * T - von.x, py = zy + vy * T - von.y + 0.5 * A.fall * T * T, pz = zz + vz * T - von.z;
      const l = Math.hypot(px, py, pz) || 1e-6;
      dir.set(px / l, py / l, pz / l);
      const neu = klemme((l - L - rad) / A.tempo, 0.03, 4);
      loesung.px = von.x + px; loesung.py = von.y + py; loesung.pz = von.z + pz;
      if (Math.abs(neu - T) < 1e-6) { T = neu; break; }
      T = neu;
    }
    loesung.T = T;
    return T;
  }

  const radius = ziel => ziel.trefferRadius || 0.07;

  function vorhalt({ von, ziel, art = 'pfeil', stufe = 1 }, out = new THREE.Vector3()) {
    const A = ARTEN[artVon(art)], L = (gruppeNach.get(A.modell(klemme(Math.round(stufe) || 1, 1, 3)))?.laenge || A.laenge) * M;
    if (ziel.isVector3) { v1.copy(ziel); v2.set(0, 0, 0); }
    else { zielPunkt(ziel, v1); if (ziel.geschwindigkeit) zielTempo(ziel, v2); else { const f = faehrteNach.get(ziel); v2.set(f?.vx || 0, f?.vy || 0, f?.vz || 0); } }
    flugLoesen(von, v1.x, v1.y, v1.z, v2.x, v2.y, v2.z, A, L, ziel.isVector3 ? 0 : radius(ziel), v3);
    return out.set(loesung.px, loesung.py, loesung.pz);
  }
  function flugzeit(o) { vorhalt(o, v4); return loesung.T; }

  /* ---------- Abschuss ---------- */

  function schiesse({ art = 'pfeil', stufe = 1, von, richtung, ziel, tempo, beiTreffer = null, kritisch = false, oberflaeche = '', drehung = null, daten = null }) {
    art = artVon(art);
    const A0 = ARTEN[art], fest = !!ziel.isVector3;
    const p = platzHolen(FLIEGT);
    if (!p) {                        // alles belegt: Treffer zählt trotzdem, sonst ginge Schaden verloren
      if (beiTreffer) { if (fest) v1.copy(ziel); else zielPunkt(ziel, v1); v2.copy(v1).sub(von).normalize(); rufe(beiTreffer, { ziel, ort: v1.clone(), richtung: v2.clone(), art, getroffen: fest || lebt(ziel), kritisch, daten }); }
      return null;
    }
    const A = tempo > 0 ? { ...A0, tempo } : A0;
    p.art = art; p.A = A; p.stufe = stufe; p.nr = ++nummer; p.g = gruppeFuer(art, stufe); p.L = p.g.laenge * M;
    p.beiTreffer = beiTreffer; p.kritisch = kritisch; p.daten = daten; p.oberflaeche = oberflaeche; p.fest = fest;
    let zx, zy, zz, vx = 0, vy = 0, vz = 0, rad = 0;
    if (fest) { zx = p.qx = ziel.x; zy = p.qy = ziel.y; zz = p.qz = ziel.z; }
    else {
      const f = faehrte(ziel); zielPunkt(ziel, v1);
      if ((!f.lebt && lebt(ziel)) || Math.hypot(v1.x - f.x, v1.y - f.y, v1.z - f.z) > 4) neuesLeben(f, v1.x, v1.y, v1.z);
      p.faehrte = f; p.leben = f.leben; f.fluege++; p.qx = v1.x; p.qy = v1.y; p.qz = v1.z; zx = v1.x; zy = v1.y; zz = v1.z; rad = p.rad = radius(ziel);
      if (ziel.geschwindigkeit) { zielTempo(ziel, v2); f.vx = v2.x; f.vy = v2.y; f.vz = v2.z; }
      vx = f.vx; vy = f.vy; vz = f.vz;
      // Streuung am Körper: nicht jeder Pfeil in dieselbe Rippe
      const b = zufall(p.nr, 1) * Math.PI * 2, r = Math.sqrt(zufall(p.nr, 2)), gr = rad / 0.07;
      const qx0 = zz - von.z, qz0 = von.x - zx, ql = Math.hypot(qx0, qz0) || 1, quer = Math.cos(b) * r * 0.05 * gr;
      zx += p.ox = quer * qx0 / ql; zy += p.oy = Math.sin(b) * r * 0.11 * gr - 0.035 * gr; zz += p.oz = quer * qz0 / ql;
      rad *= Math.sqrt(1 - (quer / (rad * 1.25)) ** 2);          // am Rand der Rundung liegt die Oberfläche weiter hinten
    }
    if (!Number.isFinite(zx + zy + zz + vx + vy + vz)) {       // kaputtes Ziel: geradeaus schießen statt die Anzeige zu zerstören
      melde(new Error('Ziel ohne gültigen Trefferpunkt'));
      if (p.faehrte) { p.faehrte.fluege--; p.faehrte = null; }
      v3.copy(richtung || v3.set(0, 0, 1)).normalize(); p.fest = true; vx = vy = vz = rad = 0;
      zx = p.qx = von.x + v3.x * 8; zy = p.qy = von.y; zz = p.qz = von.z + v3.z * 8;
    }
    const T = p.T = flugLoesen(von, zx, zy, zz, vx, vy, vz, A, p.L, rad, v3);
    // sichtbare Startlage: genau die übergebene Richtung
    if (richtung) v4.copy(richtung).normalize(); else v4.copy(v3);
    p.fx = v4.x; p.fy = v4.y; p.fz = v4.z;
    p.x = von.x + v4.x * p.L; p.y = von.y + v4.y * p.L; p.z = von.z + v4.z * p.L;
    if (drehung) p.roll0 = rollAus(drehung, v4);
    // Flugrichtung: die übergebene, höchstens MAX_ABWEICHUNG neben der idealen Bahn
    const w = v4.angleTo(v3);
    if (w > MAX_ABWEICHUNG) v4.lerp(v3, 1 - MAX_ABWEICHUNG / w).normalize();
    // Eintrittspunkt liegt um den Körperhalbmesser vor der Mitte
    if (!fest) { p.ox -= v3.x * rad; p.oy -= v3.y * rad; p.oz -= v3.z * rad; }
    const dx = zx - v3.x * rad + vx * T - p.x, dy = zy - v3.y * rad + vy * T - p.y, dz = zz - v3.z * rad + vz * T - p.z;
    if (dx * v3.x + dy * v3.y + dz * v3.z < A.tempo * 0.05) {     // Ziel direkt vor der Nase: gerade hinein
      p.T = 0.05; p.vx = dx / 0.05; p.vy = dy / 0.05; p.vz = dz / 0.05;
    } else {
      p.vx = v4.x * A.tempo; p.vy = v4.y * A.tempo; p.vz = v4.z * A.tempo;
      const k = 2 / (T * T);
      p.ax = (dx - p.vx * T) * k; p.ay = (dy - p.vy * T) * k; p.az = (dz - p.vz * T) * k;
    }
    setze(p, FLIEGT);
    p.neu = true; p.bild = bildNr;
    if (A.brennt) { p.brennt = 99; }
    lage(p); eintragen(p);           // sofort sichtbar, auch wenn update() in diesem Bild schon lief
    if (A.brennt) p.feuer = effekt('feuerAn', p.geber, { art: 'pfeil' }) || null;
    return p.nr;
  }

  // Drehung um die eigene Achse, damit der fliegende Pfeil die Federn genauso hält wie der am Bogen
  const qx = new THREE.Vector3();
  function rollAus(q, f) {
    qx.set(1, 0, 0).applyQuaternion(q);
    let hx = f.z, hz = -f.x; const l = Math.hypot(hx, hz) || 1; hx /= l; hz /= l;
    const yx = f.y * hz, yy = f.z * hx - f.x * hz, yz = -f.y * hx;
    return Math.atan2(qx.x * yx + qx.y * yy + qx.z * yz, qx.x * hx + qx.z * hz);
  }

  /* ---------- Lage ---------- */

  // Matrix aus Spitze, Richtung und Drehung; Ursprung = Nocke
  function setzeMatrix(m, x, y, z, ax, ay, az, roll, L) {
    let hx = az, hz = -ax, l = Math.hypot(hx, hz);
    if (l < 1e-4) { hx = 1; hz = 0; l = 1; }
    hx /= l; hz /= l;
    const yx = ay * hz, yy = az * hx - ax * hz, yz = -ay * hx, c = Math.cos(roll) * M, s = Math.sin(roll) * M, e = m.elements;
    e[0] = hx * c + yx * s; e[1] = yy * s; e[2] = hz * c + yz * s; e[3] = 0;
    e[4] = -hx * s + yx * c; e[5] = yy * c; e[6] = -hz * s + yz * c; e[7] = 0;
    e[8] = ax * M; e[9] = ay * M; e[10] = az * M; e[11] = 0;
    e[12] = x - ax * L; e[13] = y - ay * L; e[14] = z - az * L; e[15] = 1;
  }
  const kipp = new THREE.Matrix4();
  // steckender Pfeil: dringt in wenigen Millisekunden ein und kippt dabei um einen kleinen Winkel um die Spitze
  function einstecken(p, m) {
    const u = klemme(p.steckT / p.tiefT, 0, 1), rest = p.tiefe * (1 - u) * (1 - u), k = weich(p.steckT / 0.05);
    const a = p.kx * k, b = p.ky * k;
    if (!rest && !a && !b) return;
    const w = Math.hypot(a, b), e = kipp.elements, L = p.g.laenge;
    if (w > 1e-5) {
      const nx = a / w, ny = b / w, c = Math.cos(w), s = Math.sin(w), t = 1 - c;
      e[0] = t * nx * nx + c; e[1] = t * nx * ny; e[2] = -s * ny; e[3] = 0;
      e[4] = t * nx * ny; e[5] = t * ny * ny + c; e[6] = s * nx; e[7] = 0;
      e[8] = s * ny; e[9] = -s * nx; e[10] = c; e[11] = 0;
      e[12] = -e[8] * L; e[13] = -e[9] * L; e[14] = L - e[10] * L; e[15] = 1;
    } else kipp.identity();
    e[14] -= rest / M;
    m.multiply(kipp);
  }
  // Weltmatrix des Pfeils für das aktuelle Bild
  function lage(p) {
    if (p.zustand === STECKT_FIGUR) {
      if (p.knochen) p.welt.multiplyMatrices(p.knochen.matrixWorld, p.lok);
      else { p.welt.copy(p.lok); const f = p.faehrte; if (f) { const e = p.welt.elements; e[12] += f.x; e[13] += f.y; e[14] += f.z; } }
      einstecken(p, p.welt);
      const e = p.welt.elements, l = Math.hypot(e[8], e[9], e[10]) || 1;
      p.fx = e[8] / l; p.fy = e[9] / l; p.fz = e[10] / l;
    } else if (p.zustand === STECKT_BODEN) { p.welt.copy(p.lok); einstecken(p, p.welt); }
    else {
      const t = p.t, L = p.L;
      let ax = p.fx, ay = p.fy, az = p.fz;
      if (p.zustand === FLIEGT && t < 0.7) {       // kurzes Schwänzeln nach dem Abschuss (beginnt bei null)
        const w = 0.02 * Math.exp(-t / 0.14) * Math.sin(t * 58);
        const l = Math.hypot(az, ax) || 1, hx = az / l, hz = -ax / l; ax += hx * w; az += hz * w;
        const n = Math.hypot(ax, ay, az); ax /= n; ay /= n; az /= n;
      }
      // Bezugspunkt ist die Spitze, bei Trümmern der Schwerpunkt (ox Meter hinter dem Ursprung des Stücks)
      setzeMatrix(p.welt, p.x, p.y, p.z, ax, ay, az, p.roll0 + p.roll, p.zustand === TRUEMMER ? p.ox * M : L);
    }
  }

  // Nahfassung: nur wenn update(dt, kamera) eine Kamera bekommt und der Pfeil näher als NAH ist
  const NAH = opt.nahAbstand || 1.6;
  let kamPos = null; const kamV = new THREE.Vector3();
  function fassung(p) {
    const g = p.g; if (!kamPos || g.nah === false) return g;
    const e = p.welt.elements, m = g.laenge / 2;
    if (Math.hypot(e[12] + e[8] * m - kamV.x, e[13] + e[9] * m - kamV.y, e[14] + e[10] * m - kamV.z) > NAH) return g;
    if (!g.nah) { if (g.name.endsWith('_nah') || g.name.includes('#')) return g; g.nah = gruppe(g.name + '_nah', g.laenge); }
    return g.nah.geladen ? g.nah : g;
  }
  function eintragen(p) {
    const g = fassung(p); if (!g.geladen || p.alpha <= 0.003) return;
    const n = g.n++; if (n >= N) { g.n = N; return; }
    p.welt.toArray(g.netz.instanceMatrix.array, n * 16);
    const a = g.iA.array, b = g.iB.array, k = n * 4;
    let freiB = 0, fixB = 0;
    if (p.zustand === FLIEGT) { if (p.t < 0.9) freiB = 0.02 * Math.exp(-p.t / 0.17) * Math.sin(p.t * 88); }
    else if (p.steckT < 1.2) fixB = p.biegung * Math.exp(-p.steckT / 0.16) * Math.sin(p.steckT * 125);
    a[k] = p.alpha; a[k + 1] = freiB; a[k + 2] = fixB;
    // Mindestbreite wächst im Flug ein (kein Sprung beim Lösen); steckende Pfeile treten danach optisch zurück
    a[k + 3] = p.zustand === FLIEGT ? klemme(p.t / 0.06, 0, 1) : 1 - 0.25 * klemme(p.steckT / 0.5, 0, 1);
    b[k] = 1 - p.kohle; b[k + 1] = p.blitz; b[k + 2] = p.kohle; b[k + 3] = g.laenge;
    if (!inUpdate) hochladen(g);
  }
  function hochladen(g) {
    const netz = g.netz; netz.count = g.n; netz.visible = g.n > 0;
    if (!g.n) return;
    const im = netz.instanceMatrix;
    im.clearUpdateRanges(); im.addUpdateRange(0, g.n * 16); im.needsUpdate = true;
    g.iA.clearUpdateRanges(); g.iA.addUpdateRange(0, g.n * 4); g.iA.needsUpdate = true;
    g.iB.clearUpdateRanges(); g.iB.addUpdateRange(0, g.n * 4); g.iB.needsUpdate = true;
  }

  /* ---------- Schatten ---------- */

  let sn = 0;
  // Fleck von A nach B am Boden (halbe Breite b, Deckkraft a, Weichheit w)
  function schattenFleck(ax, az, bx, bz, b, a, w) {
    if (sn >= schattenN || a < 0.01) return;
    const mx = (ax + bx) / 2, mz = (az + bz) / 2, dx = bx - ax, dz = bz - az, l = Math.hypot(dx, dz);
    const ux = l > 1e-5 ? dx / l : 1, uz = l > 1e-5 ? dz / l : 0;
    const e = Math.max(0.12, l / 2), y = bodenGrob(mx, mz);
    const hu = (bodenGrob(mx + ux * e, mz + uz * e) - bodenGrob(mx - ux * e, mz - uz * e)) / (2 * e);     // Neigung längs …
    const hq = (bodenGrob(mx - uz * 0.12, mz + ux * 0.12) - bodenGrob(mx + uz * 0.12, mz - ux * 0.12)) / 0.24;   // … und quer
    const m = schatten.instanceMatrix.array, k = sn * 16, s = iS.array, q = sn * 4;
    m[k] = ux; m[k + 1] = hu; m[k + 2] = uz; m[k + 3] = 0;
    m[k + 4] = 0; m[k + 5] = 1; m[k + 6] = 0; m[k + 7] = 0;
    m[k + 8] = -uz; m[k + 9] = hq; m[k + 10] = ux; m[k + 11] = 0;
    m[k + 12] = mx; m[k + 13] = y + 0.012 + b * 0.12; m[k + 14] = mz; m[k + 15] = 1;
    s[q] = l / 2; s[q + 1] = b; s[q + 2] = a; s[q + 3] = w; sn++;
  }
  function schattenPfeil(p) {
    const e = p.welt.elements, L = p.g.laenge;
    const nx = e[12], ny = e[13], nz = e[14], tx = nx + e[8] * L, ty = ny + e[9] * L, tz = nz + e[10] * L;
    if (p.zustand === STECKT_BODEN) {
      if (p.oberflaeche && p.oberflaeche !== 'boden') return;
      // vom Einstich zur geworfenen Nocke
      const u = klemme((p.qy - ty) / Math.max(1e-3, ny - ty), 0, 1), ex = tx + (nx - tx) * u, ez = tz + (nz - tz) * u;
      const h = Math.max(0, ny - bodenGrob(nx, nz)) / licht.y;
      schattenFleck(ex, ez, nx - licht.x * h, nz - licht.z * h, 0.0065, 0.42 * p.alpha, 0.75);
      schattenFleck(ex, ez, ex, ez, 0.028, 0.4 * p.alpha, 1);              // aufgeworfene Erde am Einstich
      return;
    }
    const y0 = bodenGrob(tx, tz), hs = ty - y0, hn = ny - y0;
    if (hs > 7 || Math.max(hs, hn) < -0.05) return;
    const ks = Math.max(0, hs) / licht.y, kn = Math.max(0, hn) / licht.y, h = Math.max(0, (hs + hn) / 2);
    schattenFleck(tx - licht.x * ks, tz - licht.z * ks, nx - licht.x * kn, nz - licht.z * kn, 0.007 + 0.012 * h, 0.36 * p.alpha / (1 + 0.9 * h), 0.85);
  }

  /* ---------- Treffer ---------- */

  function rufe(f, info) { if (f) try { f(info); } catch (e) { melde(e); } }
  function meldeTreffer(p, ort, getroffen, ziel, oberflaeche) {
    const f = p.beiTreffer, h = p.hagel; p.beiTreffer = null;
    if (!f) return;
    const info = { ziel: ziel || null, ort: ort.clone(), richtung: new THREE.Vector3(p.fx, p.fy, p.fz), art: p.art, getroffen, kritisch: p.kritisch, oberflaeche, daten: p.daten };
    if (h) info.index = p.index;
    rufe(f, info);
  }
  function brandNach(p, dauer) { if (p.A.brennt) p.brennt = dauer; }

  function einstich(p, tiefe, neigung) {
    p.steckT = 0; p.spurRest = 0.1; p.tiefe = tiefe; p.tiefT = Math.max(0.006, 2 * tiefe / (Math.hypot(p.vx, p.vy, p.vz) || 17));
    const b = zufall(p.nr, 5) * Math.PI * 2, w = neigung * (0.35 + 0.65 * zufall(p.nr, 6));
    p.kx = Math.cos(b) * w; p.ky = Math.sin(b) * w;
    p.biegung = 0.03 + 0.02 * zufall(p.nr, 7);
    p.roll0 += p.roll; p.roll = 0;
  }

  // Pfeil erreicht ein Ziel: am nächsten Glied anheften
  function trefferFigur(p, f, sx, sy, sz) {
    // Verschiebung bis zur gezeichneten Lage des Ziels am Bildende
    p.x += f.x - sx; p.y += f.y - sy; p.z += f.z - sz;
    const ziel = f.ziel, ort = v1.set(p.x, p.y, p.z), dir = v2.set(p.fx, p.fy, p.fz);
    let flaeche = p.oberflaeche || ziel.oberflaeche || 'koerper', wunsch = null;
    if (typeof flaeche === 'function') try { flaeche = flaeche({ ort, richtung: dir, art: p.art }) || 'koerper'; } catch (e) { melde(e); flaeche = 'koerper'; }
    let stelle = null; if (typeof flaeche === 'object') { wunsch = flaeche.knochen || null; stelle = flaeche.ort || null; flaeche = flaeche.oberflaeche || 'koerper'; }
    let r = p.rad;
    if (flaeche !== 'metall' && flaeche !== 'stein') {
      gliedSuchen(ziel, ort, dir, wunsch || (flaeche === 'holz' ? 'brust' : null));
      p.knochen = fund.knochen; r = fund.r; if (stelle && fund.knochen) { fund.versatz.copy(stelle).sub(ort); r = 0.5 * fund.r; }       // genaue Einschlagstelle (z. B. Schild)
      p.x += fund.versatz.x; p.y += fund.versatz.y; p.z += fund.versatz.z; ort.set(p.x, p.y, p.z);
    }
    einschlag(flaeche === 'metall' || flaeche === 'stein' ? 'funken' : flaeche === 'holz' ? 'splitter' : 'spritzer', ort, dir, p.kritisch ? 1.3 : 1, ziel.effekt);
    if (p.kritisch) einschlag('krit', ort, dir, 1);
    if (flaeche === 'metall' || flaeche === 'stein') {
      meldeTreffer(p, ort, true, ziel, flaeche);
      if (p.zustand !== FREI) abprallen(p);
      return;
    }
    einstich(p, r * (0.55 + 0.75 * zufall(p.nr, 4)), 0.13);
    if (p.kritisch) p.blitz = 1.6;
    p.dauer = Infinity; brandNach(p, p.A.brennt || 0);
    setzeMatrix(p.welt, p.x + p.fx * p.tiefe, p.y + p.fy * p.tiefe, p.z + p.fz * p.tiefe, p.fx, p.fy, p.fz, p.roll0, p.L);
    if (p.knochen) {
      p.imBaum = imBaum(p.knochen);
      p.lok.multiplyMatrices(mInv.copy(p.knochen.matrixWorld).invert(), p.welt);
    } else { p.lok.copy(p.welt); const e = p.lok.elements; e[12] -= f.x; e[13] -= f.y; e[14] -= f.z; }
    setze(p, STECKT_FIGUR); f.stecker.push(p);
    let n = 0; for (let i = f.stecker.length - 1; i >= 0; i--) if (!f.stecker[i].weg && ++n > JE_FIGUR) verblassen(f.stecker[i], 0.25);
    meldeTreffer(p, ort, true, ziel, flaeche);
  }

  // Welches Glied trifft die Flugbahn (Gerade durch `ort` in Richtung `dir`)? Ergebnis in `fund`:
  // versatz = kleinste Verschiebung, damit der Schaft wirklich im Glied steckt, luecke = deren Länge.
  const kA = new THREE.Vector3(), kB = new THREE.Vector3(), kC = new THREE.Vector3();
  const fund = { knochen: null, versatz: new THREE.Vector3(), luecke: 0, r: 0.07 };
  function gliedSuchen(ziel, ort, dir, wunsch) {
    fund.knochen = null; fund.versatz.set(0, 0, 0); fund.luecke = 0; fund.r = radius(ziel);
    if (!ziel.knochenObjekt) return false;
    try {
      if (wunsch) { const k = ziel.knochenObjekt(wunsch); if (k) { k.updateWorldMatrix(true, false); fund.knochen = k; return true; } }
      let d0 = Infinity; const gr = radius(ziel) / 0.07;
      for (const [name, ende, r0, kern, teil, hoch] of GLIEDER) {
        const k = ziel.knochenObjekt(name); if (!k) continue;
        const r = r0 * gr, e = ende && ziel.knochenObjekt(ende);
        k.updateWorldMatrix(true, false); kA.set(0, hoch, 0).applyMatrix4(k.matrixWorld).sub(ort);
        if (e && e !== k) { e.updateWorldMatrix(true, false); kB.setFromMatrixPosition(e.matrixWorld).sub(ort); if (teil < 1) kB.lerp(kA, 1 - teil); } else kB.copy(kA);
        const ta = kA.dot(dir), tb = kB.dot(dir); kA.addScaledVector(dir, -ta); kB.addScaledVector(dir, -tb).sub(kA);   // quer zur Bahn
        const l2 = kB.lengthSq(), u = l2 > 1e-9 ? klemme(-kA.dot(kB) / l2, 0, 1) : 0; kC.copy(kA).addScaledVector(kB, u);
        const d = kC.length(), innen = Math.min(d, kern * r), rein = ta + (tb - ta) * u - Math.sqrt(r * r - innen * innen);
        if (rein < -0.13 * gr || rein > 0.24 * gr) continue;
        const l = Math.max(0, d - kern * r), note = 3 * l + 0.3 * rein;       // das vorderste Glied, das die Bahn trifft
        if (note < d0) { d0 = note; fund.knochen = k; fund.luecke = l; fund.r = r; fund.versatz.copy(kC).multiplyScalar(d > 1e-6 ? l / d : 0).addScaledVector(dir, rein); }
      }
      if (!fund.knochen && (fund.knochen = ziel.knochenObjekt('brust') || null)) { fund.knochen.updateWorldMatrix(true, false); fund.luecke = 9; }
      return !!fund.knochen;
    } catch (e) { melde(e); fund.knochen = null; return false; }
  }
  function imBaum(o) { for (; o; o = o.parent) { if (o === szene) return true; if (!o.visible) return false; } return false; }

  // Pfeil steckt im Boden oder in einer festen Fläche
  function trefferBoden(p, flaeche, getroffen, ziel) {
    const ort = v1.set(p.x, p.y, p.z), dir = v2.set(p.fx, p.fy, p.fz);
    p.oberflaeche = flaeche;
    einschlag(flaeche === 'metall' || flaeche === 'stein' ? 'funken' : flaeche === 'holz' ? 'splitter' : 'staub', ort, dir, p.hagel ? 1.1 : 1);
    if (flaeche === 'metall' || flaeche === 'stein') { meldeTreffer(p, ort, getroffen, ziel, flaeche); if (p.zustand !== FREI) abprallen(p); return; }
    einstich(p, (flaeche === 'holz' ? 0.03 : 0.045) + 0.035 * zufall(p.nr, 4), 0.1);
    p.qy = p.y;
    setzeMatrix(p.lok, p.x + p.fx * p.tiefe, p.y + p.fy * p.tiefe, p.z + p.fz * p.tiefe, p.fx, p.fy, p.fz, p.roll0, p.L);
    p.dauer = p.hagel ? p.hagel.steckDauer * (0.8 + 0.4 * zufall(p.nr, 8)) : (opt.steckDauer || 5) * (0.85 + 0.3 * zufall(p.nr, 8));
    brandNach(p, p.A.brennt || 0);
    setze(p, STECKT_BODEN);
    if (zahl.boden + zahl.figur > G.steck) aeltestenLoesen();
    meldeTreffer(p, ort, getroffen, ziel, flaeche);
  }
  function aeltestenLoesen() {
    let alt = null;
    for (const p of aktiv) if (p.zustand === STECKT_BODEN && !p.weg && (!alt || p.steckT > alt.steckT)) alt = p;
    if (alt) verblassen(alt, 0.3);
  }

  // Metall und Stein: Pfeil prallt ab, meist zerbricht er dabei
  function abprallen(p) {
    const bricht = zufall(p.nr, 9) < 0.6 && p.art !== 'bolzen';
    const nr = p.nr, ax = p.fx, ay = p.fy, az = p.fz, roll = p.roll0 + p.roll, Lm = p.g.laenge;
    const nx = p.x - ax * p.L, ny = p.y - ay * p.L, nz = p.z - az * p.L;      // Nocke im Augenblick des Aufpralls
    if (zahl.truemmer >= G.truemmer) { freigeben(p); return; }
    // ort: Schwerpunkt im heilen Pfeil, mitte: Schwerpunkt im Modell des Stücks, lang: Länge des Stücks (alles Meter)
    const teil = (q, name, ort, mitte, lang, k) => {
      if (name) q.g = gruppe(name);
      q.nr = nr; q.roll0 = roll; q.roll = 0; q.fx = ax; q.fy = ay; q.fz = az;
      q.t = q.steckT = q.ruhe = 0; q.dauer = 2.6 + zufall(nr, k) * 1.2; q.ox = mitte; q.qy = lang;
      q.x = nx + ax * ort * M; q.y = ny + ay * ort * M; q.z = nz + az * ort * M;
      q.vx = -ax * 1.5 + streu(nr, k + 1) * 1.1; q.vy = 1.6 + zufall(nr, k + 2) * 1.2; q.vz = -az * 1.5 + streu(nr, k + 3) * 1.1;
      const l = Math.hypot(ax, az) || 1, d = streu(nr, k + 4) * 0.5;
      q.wx = az / l + d * ax; q.wy = streu(nr, k + 5) * 0.4; q.wz = -ax / l + d * az;
      const n = Math.hypot(q.wx, q.wy, q.wz); q.wx /= n; q.wy /= n; q.wz /= n; q.wt = (zufall(nr, k + 6) < 0.5 ? -1 : 1) * (11 + 9 * zufall(nr, k + 7));
    };
    if (bricht) {
      const q = platzHolen(TRUEMMER);
      if (q) { q.art = p.art; q.A = p.A; q.stufe = p.stufe; teil(q, 'pfeil_bruch#vorn', 0.62, 0.62, 0.37, 20); setze(q, TRUEMMER); }
      teil(p, 'pfeil_bruch#hinten', 0.22, 0.22, 0.47, 40);
    } else teil(p, null, Lm / 2, Lm / 2, Lm, 60);
    p.faehrte = p.zustand === FLIEGT && p.faehrte ? (p.faehrte.fluege--, null) : null;
    if (p.feuer) { try { p.feuer.aus?.(); } catch (e) { melde(e); } p.feuer = null; } p.brennt = 0;
    setze(p, TRUEMMER);
  }

  function truemmerSchritt(p, h) {
    p.steckT += h;
    if (p.steckT > p.dauer) verblassen(p, 0.6);
    if (p.ruhe >= 1) return;
    const c = Math.cos(p.wt * h), s = Math.sin(p.wt * h);
    if (p.ruhe <= 0) {
      p.vy -= 12 * h; p.x += p.vx * h; p.y += p.vy * h; p.z += p.vz * h;
      // Schaft um die Achse w drehen (Rodrigues)
      const d = (p.wx * p.fx + p.wy * p.fy + p.wz * p.fz) * (1 - c);
      const cx = p.wy * p.fz - p.wz * p.fy, cy = p.wz * p.fx - p.wx * p.fz, cz = p.wx * p.fy - p.wy * p.fx;
      p.fx = p.fx * c + cx * s + p.wx * d; p.fy = p.fy * c + cy * s + p.wy * d; p.fz = p.fz * c + cz * s + p.wz * d;
      const y0 = boden(p.x, p.z) + 0.006;
      const tief = Math.abs(p.fy) * p.qy * M * 0.5;           // unteres Ende des Bruchstücks
      if (p.y - tief < y0 && p.vy < 0) {
        p.y = y0 + tief; p.vy = -p.vy * 0.28; p.vx *= 0.55; p.vz *= 0.55; p.wt *= 0.45;
        if (p.vy < 0.55) { p.ruhe = 1e-4; p.vy = 0; }
      }
    } else {                                                    // ausrollen und flach hinlegen
      p.ruhe = Math.min(1, p.ruhe + h / 0.22);
      p.vx *= Math.exp(-h * 9); p.vz *= Math.exp(-h * 9); p.x += p.vx * h; p.z += p.vz * h;
      p.fy *= Math.exp(-h * 16); const y0 = boden(p.x, p.z) + 0.006;
      p.y += (y0 - p.y) * Math.min(1, h * 18);
      if (p.ruhe >= 1) { p.y = y0; }
    }
    const n = Math.hypot(p.fx, p.fy, p.fz) || 1; p.fx /= n; p.fy /= n; p.fz /= n;
  }

  /* ---------- Flug (ein Teilschritt) ---------- */

  function flugSchritt(p, h, k, dt) {
    const f = p.faehrte;
    if (f && (!f.lebt || f.verloren || f.leben !== p.leben)) zielVerlieren(p);
    const A = p.A, gelenkt = p.faehrte || p.fest;
    let step = h, tau = p.T - p.t, ende = false;
    if (gelenkt) {
      if (tau <= h + 1e-9) { step = Math.max(tau, 0); ende = true; }
      if (tau > 1e-5) {
        let qx = p.qx, qy = p.qy, qz = p.qz;
        if (p.faehrte) {               // Lage des Ziels bei Ankunft: im Bild genau bekannt, danach mit seinem Tempo weiter
          const im = Math.min(tau, dt - k * h), danach = tau - im, a = im / (dt || 1);
          qx = f.sx + (f.x - f.ax) * a + f.vx * danach + p.ox; qy = f.sy + (f.y - f.ay) * a + f.vy * danach + p.oy; qz = f.sz + (f.z - f.az) * a + f.vz * danach + p.oz;
        }
        const ex = qx - p.x - p.vx * tau - 0.5 * p.ax * tau * tau, ey = qy - p.y - p.vy * tau - 0.5 * p.ay * tau * tau, ez = qz - p.z - p.vz * tau - 0.5 * p.az * tau * tau;
        const e = Math.hypot(ex, ey, ez), tol = p.fest ? 0.004 : TOL;
        if (e > tol) { const c = 2 * (1 - tol / e) / (tau * tau); p.ax += ex * c; p.ay += ey * c; p.az += ez * c; }
      }
    }
    const x0 = p.x, y0 = p.y, z0 = p.z, q = 0.5 * step * step;
    p.x += p.vx * step + p.ax * q; p.y += p.vy * step + p.ay * q; p.z += p.vz * step + p.az * q;
    p.vx += p.ax * step; p.vy += p.ay * step; p.vz += p.az * step;
    p.t += step;
    // Schaft folgt der Flugrichtung mit etwas Trägheit
    const v = Math.hypot(p.vx, p.vy, p.vz) || 1, m = 1 - Math.exp(-step / 0.03);
    p.fx += (p.vx / v - p.fx) * m; p.fy += (p.vy / v - p.fy) * m; p.fz += (p.vz / v - p.fz) * m;
    const l = Math.hypot(p.fx, p.fy, p.fz) || 1; p.fx /= l; p.fy /= l; p.fz /= l;
    p.roll = A.drall * 2 * Math.PI * (p.t - 0.08 * (1 - Math.exp(-p.t / 0.08)));      // Drall baut sich auf
    if (p.einblenden) p.alpha = Math.min(1, p.t / p.einblenden);

    if (p.faehrte) {
      if (!ende) return;
      if (!lebt(f.ziel)) { f.lebt = false; zielVerlieren(p); rest(p, h - step, k, dt); return; }
      const s = Math.min(1, (k * h + step) / (dt || 1));
      trefferFigur(p, f, f.ax + (f.x - f.ax) * s, f.ay + (f.y - f.ay) * s, f.az + (f.z - f.az) * s);
      return;
    }
    if (p.hagel && p.hagel.ziele && hagelZiel(p, x0, y0, z0)) return;
    if (p.fest && p.oberflaeche && p.oberflaeche !== 'boden') {
      if (ende) trefferBoden(p, p.oberflaeche, true, null);
      return;
    }
    // Boden
    if (p.y < boden(p.x, p.z)) {
      let a = 0, b = 1;
      const dx = p.x - x0, dy = p.y - y0, dz = p.z - z0;
      for (let n = 0; n < 9; n++) { const c = (a + b) / 2; if (y0 + dy * c < boden(x0 + dx * c, z0 + dz * c)) b = c; else a = c; }
      p.x = x0 + dx * b; p.z = z0 + dz * b; p.y = boden(p.x, p.z);
      const nah = p.fest && Math.hypot(p.x - p.qx, p.y - p.qy, p.z - p.qz) < 0.4;
      trefferBoden(p, 'boden', nah, null);
      return;
    }
    if (p.fest && ende) {
      if (p.y < boden(p.x, p.z) + 0.05) { trefferBoden(p, 'boden', true, null); return; }
      zielVerlieren(p); rest(p, h - step, k, dt); return;
    }
    if (p.t > 10 || p.y < -200) freigeben(p);
  }
  function rest(p, h, k, dt) { if (h > 1e-6 && p.zustand === FLIEGT) flugSchritt(p, h, k, dt); }
  // Ziel tot oder verschwunden: auf der Bahn weiterfliegen, ab jetzt nur noch Schwerkraft
  function zielVerlieren(p) {
    if (p.faehrte) { p.faehrte.fluege--; p.faehrte = null; }
    p.fest = false; p.ax = 0; p.ay = -p.A.fall; p.az = 0;
  }

  /* ---------- Pfeilhagel ---------- */

  const hagelListe = [];
  // ziele (freiwillig): Liste oder Funktion → Liste treffbarer Figuren; Pfeile, die durch eine Figur fallen, bleiben in ihr stecken.
  // gezielt: Anteil der Pfeile, die mit Vorhalt auf lebende Figuren fallen, die beim Einschlag im Kreis stehen (0 … 1). Es kommt
  // immer die Figur mit den wenigsten Pfeilen dran, höchstens jeZiel Stück; findet sich keine, streut der Pfeil im Kreis.
  // herkunft (freiwillig): Punkt oder Richtung, aus der die Pfeile kommen; sonst schräg von rechts vorn, so sieht die Spielkamera die Pfeile von der Seite.
  function hagel({ mitte, radius: r = 1.6, anzahl = 40, dauer = 1.6, art = 'pfeil', stufe = 1, beiEinschlag = null, ziele = null, herkunft = null, ankuendigung = 0.7, steckDauer = 2.4, daten = null, gezielt = 0.6, jeZiel = 4 }) {
    art = artVon(art); gezielt = klemme(gezielt, 0, 1);
    const g = gruppeFuer(art, stufe), A = ARTEN[art], nr0 = ++nummer;
    const dx = herkunft ? mitte.x - herkunft.x : -0.85, dz = herkunft ? mitte.z - herkunft.z : -0.5, dl = Math.hypot(dx, dz) || 1;
    anzahl = Math.max(1, Math.round(anzahl));
    const H0 = {
      mitte: mitte.clone(), radius: r, t: 0, art, stufe, A, g, beiEinschlag, ziele, steckDauer, daten, naechster: 0, ankuendigung,
      ende: ankuendigung + dauer + 1, pfeile: [], marke: null, listeZiele: null, zahl: new Map(), jeZiel,
    };
    // gleichmäßig verteilte Landepunkte (Sonnenblumen-Muster mit Streuung), Reihenfolge gemischt
    const folge = [...Array(anzahl).keys()];
    for (let i = anzahl - 1; i > 0; i--) { const j = Math.floor(zufall(nr0, i) * (i + 1)); [folge[i], folge[j]] = [folge[j], folge[i]]; }
    const FLUGZEIT = 0.55, V = 19;
    for (let k = 0; k < anzahl; k++) {
      const i = folge[k], w = i * 2.39996 + streu(nr0, 1000 + i) * 0.5, q = Math.sqrt((i + 0.5) / anzahl) * r * (0.97 + 0.05 * streu(nr0, 2000 + i));
      const ex = mitte.x + Math.cos(w) * q, ez = mitte.z + Math.sin(w) * q, ey = boden(ex, ez);
      // Einschlagrichtung: 31–39° aus der Senkrechten, leicht streuend
      const ziel = Math.floor((k + 1) * gezielt) > Math.floor(k * gezielt), breit = ziel ? 2.2 : 1;      // gezielte breiter, sonst fallen sie als Bündel
      const nei = 0.61 + 0.07 * breit * streu(nr0, 3000 + i), dreh = Math.atan2(dx / dl, dz / dl) + 0.1 * breit * streu(nr0, 4000 + i);
      const ax = Math.sin(nei) * Math.sin(dreh), ay = -Math.cos(nei), az = Math.sin(nei) * Math.cos(dreh);
      const wann = ankuendigung + dauer * klemme((k + 0.5 + 0.8 * streu(nr0, 5000 + i)) / anzahl, 0, 1);
      H0.pfeile.push({ i, k, gezielt: ziel, ax, ay, az, V, wann, start: wann - FLUGZEIT, ex, ey, ez, flug: FLUGZEIT,
        vx: ax * V, vy: ay * V + A.fall * FLUGZEIT, vz: az * V,
        x: ex - ax * V * FLUGZEIT, y: ey - ay * V * FLUGZEIT - 0.5 * A.fall * FLUGZEIT * FLUGZEIT, z: ez - az * V * FLUGZEIT, da: false });
    }
    H0.pfeile.sort((a, b) => a.start - b.start);
    H0.marke = effekt('hagelMarkierung', { mitte: H0.mitte, radius: r, dauer: ankuendigung + dauer, vorlauf: ankuendigung, bodenHoehe: boden }) || null;
    hagelListe.push(H0);
    return { get fertig() { return H0.t > H0.ende; }, dauer: H0.ende, abbrechen() { H0.naechster = H0.pfeile.length; H0.t = H0.ende + 1; try { H0.marke?.aus?.(); } catch (e) { melde(e); } } };
  }
  // Figur für einen gezielten Hagelpfeil: beim Einschlag im Kreis, bisher am seltensten bedacht (bei Gleichstand gewürfelt)
  function hagelOpfer(H0, a, nr) {
    const T = a.flug, hoechst = Math.min(H0.jeZiel, 1 + Math.floor(H0.jeZiel * a.k / H0.pfeile.length));      // der erste gleich, die weiteren über die Dauer verteilt
    let bester = null, note = Infinity; const l = H0.listeZiele; if (!l) return null;
    for (let i = 0; i < l.length; i++) {
      const f = l[i]; if (!f.lebt || f.verloren) continue;
      const n = H0.zahl.get(f.ziel) || 0; if (n >= hoechst) continue;
      if (Math.hypot(f.sx + f.vx * T - H0.mitte.x, f.sz + f.vz * T - H0.mitte.z) > H0.radius) continue;
      const w = n + zufall(nr, 40 + i) * 0.9; if (w < note) { note = w; bester = f; }
    }
    if (bester) mitzaehlen(H0, bester.ziel);
    return bester;
  }
  // Pfeil auf die Figur lenken: gleiche Fallrichtung wie die anderen, Ankunft im selben Augenblick, nur ein anderer Zielpunkt
  function hagelLenken(p, a, f) {
    const T = a.flug, rad = p.rad = radius(f.ziel), gr = rad / 0.07, b = zufall(p.nr, 1) * Math.PI * 2, r = Math.sqrt(zufall(p.nr, 2));
    p.ox = Math.cos(b) * r * 0.045 * gr - a.ax * rad; p.oy = (0.1 * (zufall(p.nr, 8) - 0.6)) * gr - a.ay * rad; p.oz = Math.sin(b) * r * 0.045 * gr - a.az * rad;
    const x = f.sx + f.vx * T + p.ox, y = f.sy + f.vy * T + p.oy, z = f.sz + f.vz * T + p.oz;
    p.x = x - a.ax * a.V * T; p.y = y - a.ay * a.V * T - 0.5 * p.A.fall * T * T; p.z = z - a.az * a.V * T;
    a.ex = x - p.ox; a.ez = z - p.oz;                          // Schatten dort, wo die Figur dann steht
    p.faehrte = f; p.leben = f.leben; f.fluege++;
  }
  function hagelSchritt(H0, h, k, dt) {
    H0.t += h;
    while (H0.naechster < H0.pfeile.length && H0.pfeile[H0.naechster].start <= H0.t) {
      const a = H0.pfeile[H0.naechster++]; a.da = true;
      const p = platzHolen(FLIEGT); if (!p) continue;
      p.art = H0.art; p.A = H0.A; p.stufe = H0.stufe; p.nr = ++nummer; p.g = H0.g; p.L = H0.g.laenge * M; p.hagel = H0; p.index = a.i;
      p.beiTreffer = H0.beiEinschlag; p.daten = H0.daten;
      p.x = a.x; p.y = a.y; p.z = a.z; p.vx = a.vx; p.vy = a.vy; p.vz = a.vz; p.ay = -H0.A.fall; p.T = a.flug;
      const v = Math.hypot(a.vx, a.vy, a.vz); p.fx = a.vx / v; p.fy = a.vy / v; p.fz = a.vz / v;
      p.roll0 = zufall(p.nr, 3) * 6.28; p.einblenden = 0.09; p.alpha = 0;
      setze(p, FLIEGT);
      const f = a.gezielt ? hagelOpfer(H0, a, p.nr) : null; if (f) hagelLenken(p, a, f);
      if (p.A.brennt) { p.brennt = 99; lage(p); p.feuer = effekt('feuerAn', p.geber, { art: 'pfeil', groesse: 0.8 }) || null; }
      rest(p, Math.min(h, H0.t - a.start), k, dt); p.ruht = 'schritt';       // Bruchteil dieses Teilschritts schon fliegen
    }
  }
  const mitzaehlen = (H0, z) => H0.zahl.set(z, (H0.zahl.get(z) || 0) + 1);
  // fällt die Spitze in diesem Schritt durch eine Figur?
  function hagelZiel(p, x0, y0, z0) {
    const liste = p.hagel.listeZiele; if (!liste) return false;
    const dx = p.x - x0, dy = p.y - y0, dz = p.z - z0, l2 = dx * dx + dy * dy + dz * dz || 1;
    for (const e of liste) {
      const f = e; if (!f.lebt || f.verloren) continue;
      const rad = radius(f.ziel), hh = rad * 5.2;             // Körper als aufrechte Säule um den Trefferpunkt
      const ty = f.sy + 0.25 * hh; if (y0 < ty - hh || p.y > ty + hh * 0.55) continue;
      const u = klemme(((f.sx - x0) * dx + (f.sz - z0) * dz) / (dx * dx + dz * dz || 1), 0, 1);
      const cx = x0 + dx * u, cy = y0 + dy * u, cz = z0 + dz * u;
      if (Math.hypot(cx - f.sx, cz - f.sz) > rad * 1.15 || cy > ty + hh * 0.5 || cy < ty - hh) continue;
      if (!lebt(f.ziel)) { f.lebt = false; continue; }
      if (f.ziel.knochenObjekt) {                              // zwischen Armen und Beinen hindurch? Dann weiterfliegen
        v1.set(cx + f.x - f.sx, cy + f.y - f.sy, cz + f.z - f.sz); v2.set(p.fx, p.fy, p.fz);
        if (gliedSuchen(f.ziel, v1, v2, null) && fund.luecke > 0.03) continue;
      }
      mitzaehlen(p.hagel, f.ziel); p.x = cx; p.y = cy; p.z = cz; p.rad = rad; p.faehrte = f; p.leben = f.leben; f.fluege++;
      trefferFigur(p, f, f.sx, f.sy, f.sz);
      return true;
    }
    return false;
  }
  function hagelSchatten(H0) {
    for (const a of H0.pfeile) {
      const u = (H0.t - (a.wann - 0.5)) / 0.5; if (u <= 0 || u >= 1) continue;
      const g = weich(u); schattenFleck(a.ex, a.ez, a.ex, a.ez, 0.13 - 0.08 * g, 0.1 + 0.34 * g, 1 - 0.25 * g);
    }
  }

  /* ---------- update ---------- */

  const weg = [];
  function update(dt, kamera) {
    if (!(dt > 0)) dt = 0;
    kamPos = kamera || null; if (kamPos) kamV.setFromMatrixPosition(kamera.matrixWorld);
    const meine = ausgabe; inUpdate = true;
    for (const p of aktiv) { p.ruht = p.neu && p.bild === bildNr; p.neu = false; }
    // Hagel braucht die Figuren auch dann, wenn kein Pfeil gezielt auf sie fliegt
    for (const H0 of hagelListe) if (H0.ziele) {
      const l = typeof H0.ziele === 'function' ? H0.ziele() : H0.ziele;
      H0.listeZiele ||= []; H0.listeZiele.length = 0;
      if (l) for (const z of l) if (z && z.trefferpunkt) { const f = faehrte(z); f.hagel = true; H0.listeZiele.push(f); }
    }
    for (let i = faehrten.length - 1; i >= 0; i--) {
      const f = faehrten[i], war = f.lebt;
      if (!f.fluege && !f.stecker.length && !f.hagel) { faehrteLoesen(f); continue; }
      f.hagel = f.verloren = false;
      f.ax = f.x; f.ay = f.y; f.az = f.z;
      try { zielPunkt(f.ziel, v1); } catch (e) { melde(e); v1.x = NaN; }
      f.lebt = lebt(f.ziel);
      if (!Number.isFinite(v1.x + v1.y + v1.z)) { f.verloren = true; continue; }
      f.x = v1.x; f.y = v1.y; f.z = v1.z;
      const d = Math.hypot(f.x - f.ax, f.y - f.ay, f.z - f.az);
      if ((f.lebt && !war) || d > 1.5 + dt * Math.max(6, 3 * Math.hypot(f.vx, f.vy, f.vz))) { const l = f.lebt; neuesLeben(f, f.x, f.y, f.z); f.lebt = l; }
      if (f.ziel.geschwindigkeit) { zielTempo(f.ziel, v1); f.vx = v1.x; f.vy = v1.y; f.vz = v1.z; }
      else if (dt > 0) { const m = Math.min(1, dt / 0.1); f.vx += ((f.x - f.ax) / dt - f.vx) * m; f.vy += ((f.y - f.ay) / dt - f.vy) * m * 0.5; f.vz += ((f.z - f.az) / dt - f.vz) * m; }
    }

    if (dt > 0) {
      const n = Math.min(240, Math.max(1, Math.ceil(dt / H - 1e-6))), h = dt / n;
      for (let k = 0; k < n && meine === ausgabe; k++) {
        const s = k / n;
        for (const f of faehrten) { f.sx = f.ax + (f.x - f.ax) * s; f.sy = f.ay + (f.y - f.ay) * s; f.sz = f.az + (f.z - f.az) * s; }
        for (const H0 of hagelListe) hagelSchritt(H0, h, k, dt);
        // rückwärts: ein freigegebener Platz wird durch einen schon bearbeiteten ersetzt
        for (let i = aktiv.length - 1; i >= 0 && meine === ausgabe; i--) {
          const p = aktiv[i]; if (!p) continue;
          if (p.ruht === 'schritt') { p.ruht = false; continue; }
          if (p.zustand === FLIEGT) { if (!p.ruht) flugSchritt(p, h, k, dt); }
          else if (p.zustand === TRUEMMER) truemmerSchritt(p, h);
          else p.steckT += h;
        }
      }
    }
    if (meine !== ausgabe) { inUpdate = false; zeichnen(0); return; }
    for (let i = hagelListe.length - 1; i >= 0; i--) if (hagelListe[i].t > hagelListe[i].ende) {
      const H0 = hagelListe[i]; try { H0.marke?.aus?.(); } catch (e) { melde(e); } hagelListe.splice(i, 1);
    }
    zeichnen(dt);
    inUpdate = false;
    if (fxEigen) try { fx.update?.(dt); } catch (e) { melde(e); }
    einschlaegeAusloesen();
  }

  function zeichnen(dt) {
    inUpdate = true;
    for (const g of gruppen) g.n = 0;
    sn = 0; weg.length = 0;
    const fxSofort = !!fx.spurZeichne, fxSpur = fxSofort || !!fx.spur; if (fxSofort) effekt('spurenBeginn');
    // Knochen der getroffenen Figuren einmal je Bild auf den neuesten Stand bringen
    for (const f of faehrten) for (let i = 0; i < f.stecker.length; i++) {
      const p = f.stecker[i], k = p.knochen; if (!k) continue;
      let schon = false; for (let j = 0; j < i; j++) if (f.stecker[j].knochen === k) schon = true;
      if (schon) continue;
      if (p.imBaum && !imBaum(k)) { for (const q of f.stecker) q.weg = q.weg || 0.2; continue; }
      k.updateWorldMatrix(true, false);
    }
    for (const p of aktiv) {
      if (p.zustand === STECKT_BODEN && p.steckT > p.dauer) verblassen(p, 0.9);
      if (p.weg) {                                             // ausblenden
        p.alpha -= dt / p.weg; if (p.alpha <= 0) { weg.push(p); continue; }
      }
      if (p.blitz > 0) p.blitz = Math.max(0, p.blitz - dt * 9);
      if (p.brennt > 0 && p.zustand !== FLIEGT) {
        p.brennt -= dt; p.kohle = Math.max(p.kohle, 1 - klemme(p.brennt / (p.A.brennt || 1), 0, 1));
        if (p.brennt <= 0 && p.feuer) { try { p.feuer.aus?.(); } catch (e) { melde(e); } p.feuer = null; }
      }
      if (p.zustand === STECKT_FIGUR && !p.knochen && p.faehrte && !p.faehrte.lebt) verblassen(p, 1.5);
      lage(p); eintragen(p);
      if (G.schatten && p.zustand !== STECKT_FIGUR) schattenPfeil(p);
      if (fxSpur) spur(p, dt);
    }
    for (const p of weg) freigeben(p);
    if (G.schatten || hagelListe.length) for (const H0 of hagelListe) hagelSchatten(H0);
    for (const g of gruppen) hochladen(g);
    schatten.count = sn; schatten.visible = sn > 0;
    if (sn) { const im = schatten.instanceMatrix; im.clearUpdateRanges(); im.addUpdateRange(0, sn * 16); im.needsUpdate = true; iS.clearUpdateRanges(); iS.addUpdateRange(0, sn * 4); iS.needsUpdate = true; }
    if (fxSofort) effekt('spurenEnde');
    inUpdate = false;
  }
  const SPURZEIT = 0.21, SPURZEIT_KRIT = 0.23, SPURZEIT_HAGEL = 0.15;
  function spur(p, dt) {
    if (!fx.spurZeichne) {             // Spur über Griffe: ein Punkt je Bild
      if (p.zustand !== FLIEGT) { if (p.griff) { try { p.griff.aus?.(); } catch (e) { melde(e); } p.griff = null; } return; }
      if (!p.griff) p.griff = effekt('spur', p.kritisch ? { krit: true } : { staerke: p.hagel ? 1.2 : 1.8 }) || null;
      const e = p.welt.elements; if (p.griff) try { p.griff.punkt(v1.set(e[12], e[13], e[14])); } catch (x) { melde(x); }
      return;
    }
    let dauer, st = 1; const lang = p.kritisch ? SPURZEIT_KRIT : p.hagel ? SPURZEIT_HAGEL : SPURZEIT;
    if (p.zustand === FLIEGT) dauer = Math.min(lang, p.t);
    else if (p.spurRest > 0 && (p.zustand === STECKT_BODEN || p.zustand === STECKT_FIGUR)) { p.spurRest -= dt; st = Math.max(0, p.spurRest / 0.1); dauer = lang * st; }
    else return;
    if (dauer < 0.004) return;
    // Schaftmitte statt Spitze, damit die Spur aus dem Pfeil herauskommt
    const m = p.L * 0.55, art = p.kritisch ? 'krit' : p.A.spur3 && p.stufe >= 3 ? p.A.spur3 : p.A.spur;
    try { fx.spurZeichne(art, p.x - p.fx * m, p.y - p.fy * m, p.z - p.fz * m, p.vx, p.vy, p.vz, p.ax, p.ay, p.az, dauer, st * p.alpha * (p.hagel ? 0.5 : 1.2)); } catch (e) { melde(e); }
  }

  /* ---------- Verwaltung ---------- */

  function leeren() {
    ausgabe++; einschlagZahl = 0;
    for (const H0 of hagelListe) try { H0.marke?.aus?.(); } catch (e) { melde(e); }
    hagelListe.length = 0;
    while (aktiv.length) freigeben(aktiv[aktiv.length - 1]);
    while (faehrten.length) faehrteLoesen(faehrten[faehrten.length - 1]);
    if (fxEigen) effekt('leeren');
    if (!inUpdate) zeichnen(0);
  }
  // Pfeile einer Figur entfernen (z. B. bevor sie in einen Vorrat zurückgeht)
  function loese(ziel, dauer = 0.2) { const f = faehrteNach.get(ziel); if (f) for (const p of f.stecker) p.weg = p.weg || dauer; }

  const stat = { aktiv: 0, steckend: 0, drawCalls: 0, truemmer: 0, hagel: 0, faehrten: 0, frei: 0, effekte: null };
  function statistik() {
    stat.aktiv = zahl.fliegt; stat.steckend = zahl.figur + zahl.boden; stat.truemmer = zahl.truemmer; stat.hagel = hagelListe.length;
    stat.faehrten = faehrten.length; stat.frei = frei.length; stat.effekte = fx.statistik ? fx.statistik() : null;
    stat.drawCalls = gruppen.reduce((n, g) => n + (g.netz.visible ? 1 : 0), 0) + (schatten.visible ? 1 : 0) + (stat.effekte?.drawCalls || 0);
    return stat;
  }
  function setzeQualitaet(q) { if (!GRENZEN[q]) return; qualitaet = q; G = GRENZEN[q]; effekt('setzeQualitaet', q); }
  function vorladen(liste) { return Promise.all(liste.map(([art, stufe]) => gruppeFuer(artVon(art), stufe || 1).bereit)); }
  function entsorgen() {
    leeren(); if (fxEigen) effekt('entsorgen');
    for (const g of gruppen) { szene.remove(g.netz); g.netz.geometry.dispose(); g.netz.dispose(); }
    szene.remove(schatten); schattenGeo.dispose(); schatten.material.dispose(); schatten.dispose(); material.dispose();
    gruppen.length = 0; gruppeNach.clear();
  }

  const P = {
    schiesse, vorhalt, flugzeit, hagel, update, leeren, loese, statistik, setzeQualitaet, vorladen, entsorgen, effekte: fx, ARTEN,
    bereit: null,
    // nur für Vorschau und Prüfung
    _innen: { plaetze, aktiv, gruppen, faehrten, schatten },
  };
  P.bereit = Promise.all([vorladen(opt.arten || [['pfeil', 1], ['pfeil', 2], ['pfeil', 3], ['feuer', 1]]), gruppe('pfeil_bruch#hinten', 0.478).bereit, gruppe('pfeil_bruch#vorn', 0.796).bereit, fxBereit]).then(() => P);
  if (opt.effekte) P.effekte = opt.effekte;
  return P;
}
