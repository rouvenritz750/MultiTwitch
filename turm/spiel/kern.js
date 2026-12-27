// Grenzwacht – Spielkern: Bildschleife, Kamera, Figuren, Pfeile, Treffer, Anzeigen in der Welt.
//
//   const kern = await erzeugeKern({ leinwand, L, ton, erzeugeWelt, params, fortschritt });   // alles laden und aufbauen
//   kern.los();                                                                              // Schleife starten
//
// Leben, Gold, Wellen und Werte kommen nur aus der LOGIK (L), Bewegung, Zielen und Treffer rechnet der Kern (demo_vertrag.md).
// Figuren, Nah- und Fernfassung, Vorrücken, Ausweichen, Zielen und Hagel sind aus vorschau/kampf.js übernommen (Kombi-Test bestanden).
// Einheiten: 1 Einheit = 2 m, Figuren in Metern mit 0,5 skaliert. Plätze sind überall 0–3 (P1–P4).
//
// Schnittstelle für die Oberfläche:
//   tempo(1|2|4)  pause(b)  qualitaet('auto'|'niedrig'|'mittel'|'hoch')  bewegung(b)     Lesen: kern.zustand
//   waehle(platz|null)  uebersicht()  grundansicht()  freiraum({ oben, unten, links, rechts })  bildschirmpunkt(platz)  hagelZielen(b)
//   auf(name, fn): platz(i) · boden({x,z}) · pause(b) · tempo(n) · hagelZielen(b) · qualitaet(q) · bild()
import * as THREE from 'three';
import { ladeBausatz, neueFigur } from '../animation/skelett.js';
import { Spieler } from '../animation/spieler.js';
import { erzeugeNachschwingen } from '../animation/nachschwingen.js';
import { CLIPS as MENSCH } from '../animation/clips-mensch.js';
import * as ORK from '../animation/clips-ork.js';
import { erzeugeProjektile } from '../projektile/projektile.js';
import { erzeugeEffekte } from '../projektile/effekte.js';
import { TOR, PLAETZE, FELD, WEG_LAENGE, wegPunkt, wegAbstand } from './karte.js';

const V = THREE.Vector3, M = 0.5, GRAD = Math.PI / 180, { clamp, lerp } = THREE.MathUtils;
const winkel = a => Math.atan2(Math.sin(a), Math.cos(a));
const LOS = MENSCH.schuss.phasen.loslassen, VOLL = Math.min(LOS - 0.01, MENSCH.schuss.phasen.voll + 0.02), SCHUSSDAUER = MENSCH.schuss.dauer;
const START = 0.6, BRUELLORT = [17, 20], HAGEL_VORLAUF = 1.4;
// Aussehen der Gegnerarten: Färbung (malgenommen), Randlicht (linear) und Anteil der Ersten, die brüllen
const ARTEN = {
  spaeher: { ton: [1, 1, 1], rand: [0.13, 0.13, 0.09] },
  laeufer: { ton: [1.45, 1.18, 0.78], rand: [0.20, 0.15, 0.06] },
  brocken: { ton: [0.72, 0.92, 0.78], rand: [0.08, 0.14, 0.09] },
  elite: { ton: [1.45, 0.78, 0.62], rand: [0.30, 0.09, 0.03] },
  anfuehrer: { ton: [1.05, 0.62, 0.50], rand: [0.42, 0.15, 0.03] },
};
const GRAFIK = {      // pixel: höchste Pixeldichte · nah/fern: Bildhöhe in Gerätepixeln, ab der die Nahfassung kommt und unter der die Fernfassung kommt
  niedrig: { pixel: 1.25, nah: 260, fern: 225 }, mittel: { pixel: 1.6, nah: 190, fern: 160 }, hoch: { pixel: 2, nah: 165, fern: 135 },
};
const SPEICHER_GRAFIK = 'grenzwacht-grafik', SPEICHER_BEWEGUNG = 'grenzwacht-bewegung';
const merke = (k, v) => { try { v == null ? localStorage.removeItem(k) : localStorage.setItem(k, v); } catch { /* ohne Speicher geht es auch */ } }, gemerkt = k => { try { return localStorage.getItem(k); } catch { return null; } };

export async function erzeugeKern({ leinwand, L, ton = null, erzeugeWelt, params = new URLSearchParams(), fortschritt = () => {} }) {
  const hand = params.get('hand') === '1';
  let saat = (params.has('saat') ? +params.get('saat') : Math.floor(Math.random() * 1e6)) * 7919 + 13;
  const zufall = () => { saat = (saat + 0x6D2B79F5) | 0; let t = Math.imul(saat ^ (saat >>> 15), 1 | saat); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }, zw = (a, b) => a + (b - a) * zufall();
  const hoerer = {}, auf = (n, f) => { (hoerer[n] ||= []).push(f); return kern; }, melde = (n, d) => { for (const f of hoerer[n] || []) f(d); };
  const klang = (name, ort = null, staerke = 1) => { if (ton && !stummGeschaltet) ton.spiele(name, ort ? { ort: { x: ort.x, z: ort.z }, staerke } : { staerke }); }; let stummGeschaltet = false;

  /* ================= Bild ================= */
  const Z = { tempo: 1, pause: false, qualitaet: 'mittel', auto: true, gewaehlt: null, hagelZielen: false, bewegung: true };
  { const q = params.get('qualitaet') || gemerkt(SPEICHER_GRAFIK); if (GRAFIK[q]) { Z.qualitaet = q; Z.auto = false; } const b = gemerkt(SPEICHER_BEWEGUNG); Z.bewegung = b ? b === '1' : !matchMedia('(prefers-reduced-motion: reduce)').matches; }
  const renderer = new THREE.WebGLRenderer({ canvas: leinwand, antialias: true, preserveDrawingBuffer: hand, powerPreference: 'high-performance' });
  renderer.outputColorSpace = THREE.SRGBColorSpace; renderer.toneMapping = THREE.ACESFilmicToneMapping; renderer.toneMappingExposure = 1.05;
  renderer.shadowMap.enabled = true; renderer.shadowMap.type = THREE.PCFShadowMap;
  const szene = new THREE.Scene(), kamera = new THREE.PerspectiveCamera(42, 1, 0.1, 140); let breite = 1, hoehe = 1;

  /* ================= Laden ================= */
  let fertigeTeile = 0, weltTeil = 0; const TEILE = 8, ladeStand = () => fortschritt(Math.min(0.9, 0.9 * (fertigeTeile + 3 * weltTeil) / TEILE)), teil = p => p.then(x => { fertigeTeile++; ladeStand(); return x; });
  const MODELLE = new URL('../modelle/', import.meta.url).href;
  // Eine Figur in zwei Fassungen { nah, fern }. Die Dateien enthalten Körper, Kleidung und Waffe in einem.
  const ladeFigur = async (basis, name) => { const eine = g => ladeBausatz({ basis: MODELLE + basis, koerper: g, gelenke: 'gelenke.json', waffe: g }), [nah, fern] = await Promise.all([eine(name + '_spiel.glb'), eine(name + '_fern.glb')]); return { nah, fern }; };
  async function ladeOrk() {
    const f = await ladeFigur('ork/', 'ork1'); ORK.messeHuelle(f.nah);
    Object.assign(f.nah.rig, { griff: new V(-0.6649, 0.8554, 0.4601), klinge: new V(0.336, 0.2843, 0.8979).normalize(), klingenlaenge: 0.548 });     // Schwert in der Faust (Meter, aus waffe_gen.py)
    for (const [n, staerke, farbe] of [['haut', 0.12, [0.5, 0.62, 0.38]], ['stoff', 0.12, [0.45, 0.42, 0.36]], ['stoff2', 0.12, [0.45, 0.42, 0.36]]]) { const m = f.nah.stoffe[n]; m.sheen = staerke; m.sheenColor.setRGB(...farbe); }
    return { ...f, clips: ORK.clipsFuer(f.nah.rig) };
  }
  const [m1, m2, m3, ork, welt] = await Promise.all([teil(ladeFigur('mensch/', 'mensch1')), teil(ladeFigur('mensch/', 'mensch2')), teil(ladeFigur('mensch/', 'mensch3')), teil(ladeOrk()), erzeugeWelt(renderer, { qualitaet: Z.qualitaet, fortschritt: a => { weltTeil = a; ladeStand(); } })]);
  const MENSCHEN = [null, m1, m2, m3], { bodenHoehe } = welt;
  szene.add(welt.gruppe); if (welt.umgebung) szene.environment = welt.umgebung; if (welt.umgebungStaerke != null) szene.environmentIntensity = welt.umgebungStaerke; if (welt.nebel) szene.fog = welt.nebel; if (welt.himmel) szene.background = welt.himmel;
  const FX = erzeugeEffekte(szene, { qualitaet: Z.qualitaet, bodenHoehe, bodenFarbe: welt.bodenFarbe, feuerschein: 0.6, feld: { minX: FELD.minX - 2, maxX: FELD.maxX + 2, minZ: FELD.minZ, maxZ: FELD.maxZ } });
  const P = erzeugeProjektile(szene, { bodenHoehe, qualitaet: Z.qualitaet, effekte: FX, licht: welt.sonne.position.clone().sub(welt.sonne.target.position), arten: [['pfeil', 1], ['pfeil', 2], ['pfeil', 3]] }); await teil(P.bereit);

  /* ================= Nah- und Fernfassung an einem Skelett ================= */
  // Umgeschaltet wird nur, welches Netz sichtbar ist: Haltung, steckende Pfeile und Trefferpunkt bleiben, was sie sind.
  function fernGeometrie(nah, fern, mitStoff) {
    if (mitStoff) erzeugeNachschwingen(neueFigur(fern));                     // schreibt die Umhanggewichte der Fernfassung auf dieselben Schwungknochen
    const nr = fern.knochen.map(k => { for (let n = k.name; n; n = fern.knochen[fern.index[n]].eltern) if (nah.index[n] != null) return nah.index[n]; return 0; });
    const F = { position: 3, normal: 3, color: 3, pbr: 2, skinIndex: 4, skinWeight: 4 }, feld = Object.fromEntries(Object.keys(F).map(n => [n, []])), ix = []; let los = 0;
    for (const { klasse, geo } of fern.netze) for (const seite of klasse === 'stoff2' ? [1, -1] : [1]) {    // dünner Stoff: Rückseite als eigene Dreiecke
      for (const n in F) { const a = geo.attributes[n].array; for (let i = 0; i < a.length; i++) feld[n].push(n === 'skinIndex' ? nr[a[i]] : n === 'normal' ? a[i] * seite : a[i]); }
      const q = geo.index.array; for (let i = 0; i < q.length; i += 3) ix.push(q[i] + los, q[i + (seite > 0 ? 1 : 2)] + los, q[i + (seite > 0 ? 2 : 1)] + los); los += geo.attributes.position.count;
    }
    const g = new THREE.BufferGeometry(); for (const n in F) g.setAttribute(n, new THREE.BufferAttribute(n === 'skinIndex' ? new Uint16Array(feld[n]) : new Float32Array(feld[n]), F[n]));
    g.setIndex(ix); return g;
  }
  class Fassungen {
    constructor(art, figur, objekt, { mitStoff = false } = {}) {
      this.figur = figur; this.objekt = objekt; this.nah = true;
      art.fernNetz ||= { geo: fernGeometrie(art.nah, art.fern, mitStoff), stoff: art.nah.stoffe.fest };
      const m = this.fern = new THREE.SkinnedMesh(art.fernNetz.geo, art.fernNetz.stoff); m.name = 'fern'; m.castShadow = m.receiveShadow = true; m.visible = false;
      m.boundingSphere = new THREE.Sphere(new V(0, 1, 0), 2.2); m.bind(figur.skelett, new THREE.Matrix4()); figur.innen.add(m);
    }
    get netze() { return [...this.figur.netze, this.fern]; }
    setze(nah) { if (nah === this.nah) return; this.nah = nah; for (const n of this.figur.netze) n.visible = nah; this.fern.visible = !nah; }
    waehle(auge, px, g) { const h = px * 1.8 * this.objekt.scale.y / Math.max(0.01, auge.distanceTo(this.objekt.position)); this.setze(h > (this.nah ? g.fern : g.nah)); }
  }
  // Haltung und Weltlage entkoppeln: Die Knochen werden nur nach einer neuen Haltung in die Textur geschrieben (festhalten), dazwischen darf die
  // Figur als Ganzes weiterwandern. So reicht in der Fernfassung bei hoher Bildrate jede zweite Haltung, ohne dass die Bewegung ruckt.
  let zeichnet = false, halb = false, letzterTeil = true; const _inv = new THREE.Matrix4(), welten = THREE.Object3D.prototype.updateMatrixWorld;
  function entkopple(figur, netze) {
    const sk = figur.skelett; sk.update = () => {}; for (const n of netze) n.updateMatrixWorld = welten;
    figur.k.becken.updateMatrixWorld = function (f) { if (!zeichnet) welten.call(this, f); };                // beim Zeichnen sind die Knochen schon gerechnet
    return () => { THREE.Skeleton.prototype.update.call(sk); _inv.copy(figur.innen.matrixWorld).invert(); for (const n of netze) n.bindMatrixInverse.copy(_inv); };
  }
  // Eigener Stoff je Gegner: Färbung, Aufblitzen und Randlicht, aber ein gemeinsames Shaderprogramm
  function gegnerStoff(s, rand) {
    const m = s.clone(), bau = s.onBeforeCompile;
    m.onBeforeCompile = (sh, r) => {
      bau(sh, r); sh.uniforms.uRand = rand; sh.fragmentShader = 'uniform vec3 uRand;\n' + sh.fragmentShader.replace('#include <opaque_fragment>',
        'float kante = 1.0 - saturate(dot(normalize(vViewPosition), normal)); outgoingLight += uRand * 1.7 * pow(kante, 3.0) * (0.25 + 0.75 * saturate(normal.y + 0.3));\n#include <opaque_fragment>');
    };
    m.customProgramCacheKey = () => 'grenzwacht-gegner'; return m;
  }

  /* ================= Gegner ================= */
  const _w = { x: 0, z: 0, dx: 0, dz: 1, dehnung: 1 }, _a = new V(), _b = new V(), _c = new V(), _m = new THREE.Matrix4();
  const gegner = [], lebende = [], warteschlange = [], jeId = new Map(), WEGENDE = wegPunkt(WEG_LAENGE, 0, {}).z;
  const SCHILD = { mitte: new V(0.009, 0.101, -0.142), normale: new V(0.026, 0.19, -0.981).normalize(), halbmesser: 0.21 };
  // Plätze vor dem Tor: vorn schlagen vier, dahinter warten Reihen. quer: Versatz zur Wegmitte, zurueck: Abstand von der vordersten Reihe
  const TORPLAETZE = [-0.72, -0.24, 0.24, 0.72].map(q => ({ quer: q, zurueck: 0, wer: null })).concat([0, 1, 2, 3, 4, 5, 6, 7, 8].flatMap(r => [-0.6, 0, 0.6].map(q => ({ quer: q + (r % 2 ? 0.28 : -0.1), zurueck: 0.85 + r * 0.72, wer: null }))));
  const laufClip = tempo => { const ab = n => Math.abs(Math.log(tempo * ork.clips[n].dauer / ork.clips[n].meterProZyklus)); return ['laufen', 'laufen_2'].sort((a, b) => ab(a) - ab(b))[0]; };
  const messe = { zeit: 0, schuesse: 0, treffer: 0, daneben: 0, zielWeg: 0, ohneZiel: 0, hagel: 0, hagelTreffer: 0, rechnen: { n: 0, gegner: 0, schuetzen: 0, pfeile: 0, effekte: 0 }, jePlatz: PLAETZE.map(() => ({ schuesse: 0, treffer: 0, daneben: 0 })) };
  let torOffen = false;

  class Gegner {
    constructor(i) {
      this.nr = i; this.g = new THREE.Group(); this.g.visible = false; this.gerade = i & 1; this.offen = 0; this.offenWeg = null;
      this.figur = neueFigur(ork.nah); this.g.add(this.figur.objekt); this.fassung = new Fassungen(ork, this.figur, this.g);
      this.rand = { value: new THREE.Color() }; const eigen = new Map(); this.ton = [1, 1, 1];
      for (const n of this.fassung.netze) { const art = n === this.fassung.fern ? 'fest' : n.name; let m = eigen.get(art); if (!m) eigen.set(art, m = gegnerStoff(n.material, this.rand)); n.material = m; }
      this.stoffe = [...eigen.values()]; this.festhalten = entkopple(this.figur, this.fassung.netze);
      this.sp = new Spieler(this.figur, ork.clips, { versatz: (i * 0.381966) % 1, streuung: 0.07 }); this.sp.auf('*', (n, d) => this.ereignis(n, d));
      this.v = new V(); this.pos = new V(); this.zustand = 'weg'; this.leben = 0; this.platz = null; this.unterwegs = 0; this.gier = 0; this.trefferRadius = 0.07; this.oberflaeche = o => this.schildTreffer(o);
    }
    faerbe(b) { const [r, g, l] = this.ton; for (const m of this.stoffe) m.color.setRGB(r * (1 + b), g * (1 + 0.8 * b), l * (1 + 0.5 * b)); }
    trefferpunkt(o) { return this.sp.trefferpunkt(o); }
    geschwindigkeit(o) { return o.copy(this.v); }
    knochenObjekt(n) { return this.sp.knochenObjekt(n); }
    lebt() { return this.leben > 0; }

    // d: Ereignis „gegner“ der LOGIK · rufe: Strecken, an denen dieser Ork stehen bleibt und brüllt
    start(d, quer, rufe = [], s = START) {
      const a = ARTEN[d.art] || ARTEN.spaeher, h = zw(0.92, 1.12), w = zw(-0.04, 0.04); this.ton = [a.ton[0] * h * (1 + w), a.ton[1] * h, a.ton[2] * h * (1 - w)]; this.rand.value.setRGB(...a.rand); this.faerbe(0);
      this.id = d.id; this.art = d.art; this.mass = d.groesse || 1; this.s = s; this.quer = this.querSoll = quer; this.groesse = M * this.mass; this.tempo = d.tempo; this.rufe = rufe; this.trefferRadius = 0.07 * this.mass; this.max = this.leben = d.leben;
      this.g.scale.setScalar(this.groesse); this.zustand = 'laufen'; this.v.set(0, 0, 0); this.ist = this.tempo; this.t = 0; this.blitz = 0; this.unterwegs = 0; this.platz = null; this.sinkt = 0; this.geloest = false; this.lauf = laufClip(this.tempo / this.groesse);
      wegPunkt(s, quer, _w); this.pos.set(_w.x, bodenHoehe(_w.x, _w.z), _w.z); this.gier = Math.atan2(_w.dx, _w.dz); this.sp.belebe(this.lauf); this.sp.phase = zufall(); this.stelle(); this.g.visible = true; szene.add(this.g); this.offen = 0; this.offenWeg = null; this.haltung(0, 0, true);
      lebende.push(this); jeId.set(d.id, this); return this;
    }
    // Figur auf das Gelände stellen: Neigung nach vorn ganz, zur Seite halb
    stelle() {
      const { x, z } = this.pos, d = 0.22, vx = Math.sin(this.gier), vz = Math.cos(this.gier);
      const steigt = (bodenHoehe(x + vx * d, z + vz * d) - bodenHoehe(x - vx * d, z - vz * d)) / (2 * d), seit = (bodenHoehe(x + vz * d, z - vx * d) - bodenHoehe(x - vz * d, z + vx * d)) / (2 * d);
      _c.set(vx, steigt, vz).normalize(); _a.set(vz, seit * (this.zustand === 'tot' ? 1 : 0.5), -vx).normalize(); _b.crossVectors(_c, _a).normalize(); _a.crossVectors(_b, _c);
      this.g.quaternion.setFromRotationMatrix(_m.makeBasis(_a, _b, _c)); this.g.position.set(x, this.pos.y - (this.sinkt || 0), z);
    }
    klingenPunkt(o) { const f = this.figur, r = f.rig; f.punkt('hand_r', _b.copy(r.griff).addScaledVector(r.klinge, r.klingenlaenge - 0.1), o); return f.innen.localToWorld(o); }
    // Schild auf dem Rücken: Liegt er auf der Flugbahn, bleibt der Pfeil dort im Holz stecken, sonst trifft er den Körper
    schildTreffer({ ort, richtung }) {
      const k = this.figur.k.brust; _m.copy(k.matrixWorld).invert(); _b.copy(richtung).transformDirection(_m); const e = _b.dot(SCHILD.normale); if (e > -0.15) return 'koerper';
      _a.copy(ort).applyMatrix4(_m).sub(SCHILD.mitte); _a.addScaledVector(_b, -_a.dot(SCHILD.normale) / e); if (_a.lengthSq() > SCHILD.halbmesser ** 2) return 'koerper';
      return { oberflaeche: 'holz', knochen: 'brust', ort: k.localToWorld(_a.add(SCHILD.mitte)) };
    }
    ereignis(n) {
      if (n === 'treffer' && this.zustand === 'angriff') {
        this.klingenPunkt(_a); _a.z = Math.max(_a.z, TOR.z - 0.12); _b.set(0.1, -0.25, 1).normalize(); FX.splitter(_a, _b, { staerke: 1.1 * this.mass }); klang('tor', _a, this.mass); welt.tor.schlag(); wackeln(0.02 * this.mass ** 2); L.torSchlag(this.id);
      }
      else if (/^schritt/.test(n) && this.ist > 0.8 && (this.zustand === 'laufen' || this.zustand === 'durch')) { const f = this.figur.k['fuss_' + n.slice(-1)]; f.getWorldPosition(_a); _a.y = bodenHoehe(_a.x, _a.z); FX.schritt(_a, 0.55 * this.mass); if (this.mass > 1.3) wackeln(0.004); }
      else if (n === 'aufprall') { this.figur.k.brust.getWorldPosition(_a); _b.set(this.faellt * Math.sin(this.gier), 0, this.faellt * Math.cos(this.gier)); _a.y = bodenHoehe(_a.x, _a.z); FX.sturz(_a, _b); if (this.mass > 1.15) wackeln(0.02 * this.mass); }
      else if (n === 'ende') { if (this.zustand === 'angriff') this.schlag(); else if (this.zustand === 'warten') this.sp.spiele('stehen', { blende: 0.25 }); else if (this.zustand === 'bruellen') { this.zustand = 'laufen'; this.sp.spiele(this.lauf, { blende: 0.28 }); } }
    }
    schlag() { this.sp.spiele(zufall() < 0.55 ? 'angriff' : 'angriff_2', { blende: 0.14, ab: 0, weiter: false }); }
    bruelle(blende = 0.3) { this.sp.spiele('bruellen', { blende, ab: 0 }); klang('ork_bruellen', this.pos, Math.min(1.6, this.mass ** 1.5)); }
    // menge: Schaden vor Abzügen; das Restleben kommt aus der LOGIK
    schaden(menge, info, { krit = false, quelle = null } = {}) {
      if (this.leben <= 0) return; const rest = L.schaden(this.id, menge, { krit, quelle }), neu = rest, weg = this.leben - neu;
      this.leben = Math.max(0, neu); this.blitz = 1; this.figur.k.kopf.getWorldPosition(_c); _c.y += 0.2; zahlen.zeige(_c, String(Math.max(1, Math.round(weg > 0 && neu > 0 ? weg : menge))), krit ? 'krit' : 'schaden');
      if (this.leben <= 0) this.stirb(info.richtung); else this.sp.treffer({ richtung: info.richtung, staerke: (krit ? 1.5 : 1) / this.mass });
    }
    stirb(richtung) {
      this.leben = 0; this.zustand = 'tot'; this.t = 0; this.freiPlatz(); jeId.delete(this.id); klang('ork_tod', this.pos, Math.min(1.6, this.mass));
      this.sp.sterbe({ richtung, tempo: Math.hypot(this.v.x, this.v.z) / this.groesse }); this.faellt = this.sp.clip.faellt || 1;
    }
    freiPlatz() { if (this.platz) this.platz.wer = null; this.platz = null; }
    schritt(dt) {
      if (this.zustand === 'weg') return; this.t += dt; if (this.blitz > 0) { this.blitz = Math.max(0, this.blitz - dt / 0.06); this.faerbe(this.blitz * 0.3); }
      const x0 = this.pos.x, y0 = this.pos.y, z0 = this.pos.z; let strecke = null;
      if (this.zustand === 'tot') { this.v.set(0, 0, 0); if (this.t > 4.2) { this.sinkt = (this.t - 4.2) ** 2 * 0.09 + (this.t - 4.2) * 0.02; if (!this.geloest && this.sinkt > 0.10) { this.geloest = true; P.loese(this, 0.6); } if (this.sinkt > 0.42 * this.mass) { this.entferne(); return; } } }
      else if (this.zustand === 'durch') strecke = this.durchsTor(dt, x0, y0, z0);
      else {
        if (this.s > WEG_LAENGE - 10 && !this.platz) this.platzSuchen();
        const ende = WEG_LAENGE + TOR.z - 0.1 - WEGENDE - ork.clips.angriff.reichweite * this.groesse - (this.platz ? this.platz.zurueck : 7.4), rest = ende - this.s, laeuft = rest > 0.03;
        if (this.platz) this.querSoll = this.platz.quer;
        const ruf = this.zustand === 'bruellen' ? 0 : (this.rufe[0] ?? Infinity) - this.s, bremst = w => w > 0.03 ? 0.35 + (w - 0.03) * 3.2 : 0;      // vor dem Brüllen im Lauf abbremsen, damit nichts rutscht
        let soll = Math.min(this.tempo, bremst(rest), bremst(ruf));
        // Abstand halten: wer dicht hinter einem anderen läuft, wird langsamer und weicht aus; um Stehende herum früher
        for (const o of lebende) {
          if (o === this || o.zustand === 'tot') continue; const ds = o.s - this.s, dick = (this.mass + o.mass) / 2; if (ds <= 0 || ds > (o.ist < 0.4 ? 1.9 : 0.75 * dick) || Math.abs(o.quer - this.quer) >= 0.36 * dick) continue;
          if (ds < 0.75 * dick) soll = Math.min(soll, o.ist * (0.55 + 0.6 * ds));
          if (!this.platz) { const seite = (this.quer >= o.quer ? 0.4 : -0.4) * dick, z = o.quer + seite; this.querSoll = clamp(Math.abs(z) > 0.64 ? o.quer - seite : z, -0.64, 0.64); }
        }
        this.ist += clamp(soll - this.ist, -5 * dt, 3.5 * dt); if (!laeuft || ruf <= 0.03) this.ist = 0;
        if (this.ist > 0) { this.s = Math.min(ende, this.s + this.ist * dt / wegPunkt(this.s, this.quer, _w).dehnung); this.quer += clamp(this.querSoll - this.quer, -0.4 * dt, 0.4 * dt); }
        wegPunkt(this.s, this.quer, _w); this.pos.set(_w.x, bodenHoehe(_w.x, _w.z), _w.z);
        const mx = this.pos.x - x0, mz = this.pos.z - z0, w = Math.hypot(mx, mz); strecke = Math.hypot(w, this.pos.y - y0) / this.groesse;
        if (dt > 0) { this.v.set(mx, this.pos.y - y0, mz).divideScalar(dt); const g = w > 0.15 * dt ? Math.atan2(mx, mz) : Math.atan2(_w.dx, _w.dz); this.gier += winkel(g - this.gier) * (1 - Math.exp(-dt * 14)); }
        if (ruf <= 0.03 && this.zustand === 'laufen') { this.zustand = 'bruellen'; this.rufe = this.rufe.slice(1); this.bruelle(this.t < 0.1 ? 0 : 0.3); }
        if (this.zustand === 'bruellen') { /* weiter geht es mit dem Ereignis „ende“ */ }
        else if (this.ist > 0.05) { if (this.zustand !== 'laufen') { this.zustand = 'laufen'; this.sp.spiele(this.lauf, { blende: 0.18 }); } }
        else if (this.zustand === 'laufen') {
          if (this.platz && !this.platz.zurueck && rest < 0.05) { this.zustand = 'angriff'; this.schlag(); }
          else { this.zustand = 'warten'; if (zufall() < 0.3) this.bruelle(0.2); else this.sp.spiele('stehen', { blende: 0.25 }); }
        }
      }
      this.stelle(); this.haltung(dt, strecke);
    }
    // strecke: Meter im Modellmaß, null = Clip läuft nach der Zeit
    haltung(dt, strecke, jetzt = false) {
      this.g.updateWorldMatrix(true, false); if (this.zustand === 'tot' && this.sp.fertig && !this.sp.alt && !jetzt) return;       // liegt still
      this.offen += dt; if (strecke != null) this.offenWeg = (this.offenWeg ?? 0) + strecke; if (!letzterTeil && !jetzt) return; if (halb && !this.fassung.nah && !jetzt && (this.gerade ^= 1)) return;
      const d = this.offen, w = strecke == null ? null : this.offenWeg; this.offen = 0; this.offenWeg = null; this.sp.aktualisiere(d, w); this.festhalten();
    }
    // Nach der Niederlage: durch das offene Tor nach vorn aus dem Bild
    durchsTor(dt, x0, y0, z0) {
      if (this.t < this.wartet) { this.ist = 0; this.v.set(0, 0, 0); return 0; }
      if (this.sp.name !== this.lauf) this.sp.spiele(this.lauf, { blende: 0.25 }); this.ist = Math.min(this.tempo, this.ist + 3 * dt);
      let dx = 0, dz = 1; this.quer += clamp(clamp(this.quer, -0.62, 0.62) - this.quer, -0.4 * dt, 0.4 * dt);
      if (this.s < WEG_LAENGE - 0.05) { this.s += this.ist * dt / wegPunkt(this.s, this.quer, _w).dehnung; wegPunkt(this.s, this.quer, _w); this.pos.x = _w.x; this.pos.z = _w.z; dx = _w.dx; dz = _w.dz; }      // erst den Weg zu Ende
      else { dx = clamp(TOR.x + this.quer * 0.9 - this.pos.x, -0.5, 0.5); const l = Math.hypot(dx, 1); this.pos.x += dx / l * this.ist * dt; this.pos.z += this.ist * dt / l; }
      this.pos.y = bodenHoehe(this.pos.x, this.pos.z);
      this.v.set(this.pos.x - x0, this.pos.y - y0, this.pos.z - z0).divideScalar(dt || 1); this.gier += winkel(Math.atan2(dx, dz) - this.gier) * (1 - Math.exp(-dt * 8)); if (this.pos.z > 13) { this.entferne(); return 0; }
      return this.ist * dt / this.groesse;
    }
    platzSuchen() { let b = null; for (const p of TORPLAETZE) if (!p.wer && (!b || p.zurueck * 3 + Math.abs(p.quer - this.quer) < b.zurueck * 3 + Math.abs(b.quer - this.quer))) b = p; if (b) { b.wer = this; this.platz = b; } }
    entferne() { P.loese(this, 0.05); this.freiPlatz(); jeId.delete(this.id); this.zustand = 'weg'; this.sinkt = 0; this.geloest = false; this.leben = 0; this.g.visible = false; szene.remove(this.g); }
  }
  function nachruecken() { // wartende Orks füllen freie Plätze vorn am Tor
    for (const p of TORPLAETZE) { if (p.wer) continue; let b = null; for (const o of TORPLAETZE) if (o.wer && o.zurueck > p.zurueck + 0.3 && o.wer.leben > 0 && Math.abs(o.quer - p.quer) < 0.75 && (!b || o.zurueck < b.zurueck)) b = o; if (b) { p.wer = b.wer; b.wer.platz = p; b.wer = null; } }
  }
  const holeGegner = () => { let e = gegner.find(g => g.zustand === 'weg'); if (!e) gegner.push(e = new Gegner(gegner.length)); return e; };
  let letzterRuf = 0;
  function erscheinen() {   // Die LOGIK sagt, wer kommt; auf den Weg tritt er, sobald dort Platz ist
    for (let i = 0; i < warteschlange.length; i++) {
      const d = warteschlange[i], quer = clamp(d.quer ?? zw(-0.5, 0.5), -0.6, 0.6), dick = d.groesse || 1; if (lebende.some(e => e.s < START + 0.7 * dick && Math.abs(e.quer - quer) < 0.36 * dick)) continue;
      const rufe = []; if (d.bruellt) { rufe.push(START + 0.8, 18.5); letzterRuf = messe.zeit; } else if (messe.zeit - letzterRuf > 9) { letzterRuf = messe.zeit; rufe.push(zufall() < 0.3 ? START + 0.8 : zw(...BRUELLORT)); }
      holeGegner().start(d, quer, rufe); warteschlange.splice(i--, 1);
    }
  }

  /* ================= Schützen ================= */
  const _wi = {}, schuetzen = [];                                          // schuetzen: alle gebauten Figuren, auch die im Vorrat
  class Schuetze {
    constructor(stufe) {
      const art = MENSCHEN[stufe]; this.stufe = stufe; this.g = new THREE.Group(); this.g.visible = false; this.gerade = schuetzen.length & 1; this.offen = 0; this.figur = neueFigur(art.nah); this.g.add(this.figur.objekt);
      this.stoff = erzeugeNachschwingen(this.figur); this.fassung = new Fassungen(art, this.figur, this.g, { mitStoff: true }); this.festhalten = entkopple(this.figur, this.fassung.netze);
      this.sp = new Spieler(this.figur, MENSCH, { versatz: (0.17 + schuetzen.length * 0.29) % 1, streuung: 0.05, nachschwingen: this.stoff });
      this.sp.auf('loslassen', () => this.los()); this.sp.auf('auflegen', () => { this.lies(); this.waehle(); if (!this.ziel) this.bereit(0.3); });
      this.zielpunkt = new V(); this.ursprung = new V(); this.platz = null; schuetzen.push(this);
    }
    stelleAuf(i, gier) {
      const p = welt.plaetze[i]; this.platz = i; this.g.position.set(p.x, p.deck, p.z); this.g.visible = true; szene.add(this.g); this.pop = 1; this.g.scale.setScalar(M);
      if (gier == null) { const s = wegAbstand(p.x, p.z).s, w = wegPunkt(s - 2.5, 0, {}); gier = Math.atan2(w.x - p.x, w.z - p.z); }
      this.grundGier = this.gier = this.gierSoll = gier; this.g.rotation.y = gier; this.zustand = 'stehen'; this.t = 0; this.ziel = null; this.halten = 0; this.dreht = false; this.dreh = 0; this.weitweg = false; this.lies();
      this.sp.belebe('stehen'); this.g.updateMatrixWorld(true); this.stoff.zuruecksetzen?.(); this.offen = 0; this.haltung(0); return this;
    }
    raeume() { this.platz = null; this.g.visible = false; szene.remove(this.g); this.ziel = null; }
    haltung(dt) { this.g.updateWorldMatrix(true, false); this.sp.aktualisiere(dt); this.figur.k.becken.updateMatrixWorld(true); this.festhalten(); }
    lies() { this.werte = L.schuetze(this.platz) || this.werte; }
    bereit(blende = 0.4) { this.zustand = 'bereit'; this.t = 0; this.sp.spiele('bereit', { blende }); }
    winkelZu(p, aus) { const o = this.g.position, dx = p.x - o.x, dz = p.z - o.z; aus.gier = Math.atan2(dx, dz); aus.weit = Math.hypot(dx, dz); aus.hoehe = Math.atan2(p.y - o.y - 0.76, aus.weit) / GRAD; return aus; }
    // Zielwahl nach Einstellung, ringsum; wer schon genug Pfeile unterwegs hat, zählt nicht. Leichter Vorzug für Ziele in Blickrichtung.
    waehle() {
      let b = null, n = -1e9; const { reichweite, zielwahl } = this.werte;
      for (const e of lebende) {
        if (e.leben <= 0 || e.unterwegs >= e.leben || e.s < 2 || e.zustand === 'durch') continue; e.trefferpunkt(_a); this.winkelZu(_a, _wi); if (_wi.weit > reichweite || _wi.hoehe < -43) continue;
        const dreh = Math.abs(winkel(_wi.gier - this.gier)) * 1.2, w = zielwahl === 'staerkster' ? e.leben + e.s * 0.05 - dreh * 0.2 : zielwahl === 'schwaechster' ? -e.leben + e.s * 0.05 - dreh * 0.2 : zielwahl === 'naechster' ? -_wi.weit * 2 - dreh * 0.5 : e.s - dreh;
        if (w > n) { n = w; b = e; }
      }
      this.ziel = b; return b;
    }
    schritt(dt) {
      if (this.platz == null) return; this.offen += dt; if (halb && dt < 0.02 && !this.fassung.nah && !(this.pop > 0) && (this.gerade ^= 1)) return;      // nur bei kurzen Schritten, sonst schießt er zu langsam
      dt = this.offen; this.offen = 0; this.t += dt; const sp = this.sp;
      if (this.pop > 0) { this.pop = Math.max(0, this.pop - dt * 3); this.g.scale.setScalar(M * (1 + 0.16 * Math.sin(this.pop * Math.PI))); }
      if (this.ziel && (this.ziel.leben <= 0 || this.ziel.zustand === 'weg')) { this.ziel = null; if (this.zustand === 'schuss' && sp.phase < LOS) this.waehle(); }
      if (this.zustand === 'jubel') { sp.tempo = 1; this.haltung(dt); return; }
      if (this.zustand !== 'schuss') {
        if (!this.ziel) this.waehle();
        if (this.zustand === 'stehen' && this.ziel) this.bereit(0.35);
        else if (this.zustand === 'bereit') { if (this.ziel && this.t > 0.35 && Math.abs(winkel(this.gierSoll - this.gier)) < 0.35) { this.lies(); this.zustand = 'schuss'; this.t = 0; this.halten = 0; sp.spiele('schuss', { blende: 0.12, ab: 0 }); } else if (!this.ziel && this.t > 4) { this.zustand = 'stehen'; sp.spiele('stehen', { blende: 0.5 }); } }
      } else if (sp.phase < LOS && !this.ziel && !this.waehle()) this.bereit();      // Ziel gestorben und kein anderes da: absetzen
      // Zielen: Punkt mit Vorhalt; das Einschwenken der Figur hinkt etwa 0,11 s nach, darum entsprechend weiter vorn zielen
      let genau = true;
      if (this.ziel) {
        const e = this.ziel; this.muendung(); P.vorhalt({ von: this.ursprung, ziel: e, art: 'pfeil', stufe: this.stufe }, this.zielpunkt); this.zielpunkt.addScaledVector(e.v, 0.11);
        this.winkelZu(this.zielpunkt, _wi); const d = winkel(_wi.gier - this.gier) / GRAD; this.gierSoll = _wi.gier;
        if (Math.abs(d) > 44) this.weitweg = true; else if (Math.abs(d) < 22) this.weitweg = false;     // Zielwechsel im Spannen: der Oberkörper reicht nicht so weit, die ganze Figur dreht mit
        const darf = this.zustand !== 'schuss' || sp.phase < 0.12 || sp.phase > LOS + 0.05 || this.weitweg; if (Math.abs(d) > 30 && darf) this.dreht = true; if (Math.abs(d) < 3 || !darf) this.dreht = false;
        this.imBereich = sp.zieleAuf(this.zielpunkt); genau = Math.max(Math.abs(sp.ziel.hoehe - sp.zielIst.hoehe), Math.abs(sp.ziel.seite - sp.zielIst.seite)) < 2.5 && this.imBereich;
      } else if (this.zustand === 'stehen' && this.t > 2 && Math.abs(winkel(this.grundGier - this.gier)) > 0.3) { this.gierSoll = this.grundGier; this.dreht = true; } else if (this.zustand !== 'stehen' || Math.abs(winkel(this.grundGier - this.gier)) < 0.05) this.dreht = false;
      const drehe = this.dreht ? clamp(winkel(this.gierSoll - this.gier) * 5, -3.6, 3.6) : 0; this.dreh += (drehe - this.dreh) * (1 - Math.exp(-dt * 12)); if (Math.abs(this.dreh) > 1e-4) { this.gier += this.dreh * dt; this.g.rotation.y = this.gier; }
      // Voller Auszug, aber noch nicht im Ziel: kurz halten; auch bei langen Zeitschritten löst kein Schuss, solange die Richtung nicht stimmt
      sp.tempo = this.zustand === 'schuss' ? clamp(SCHUSSDAUER / this.werte.takt, 0.5, 2.1) : 1; genau &&= Math.abs(this.dreh) < 0.8;
      if (this.zustand === 'schuss' && sp.phase < LOS && !genau) {
        if (sp.phase > VOLL) { this.halten += dt; sp.tempo = 0.02; }
        if (dt > 0) sp.tempo = clamp((LOS - 0.004 - sp.phase) * sp.clip.dauer / (dt * sp.eigentempo), 0, sp.tempo);
        if (this.halten > 2.5) this.bereit();
      } else this.halten = 0;
      this.haltung(dt);
    }
    muendung() { const z = this.sp.ziel; if (this._mh === undefined || Math.abs(this._mh - z.hoehe) + Math.abs(this._ms - z.seite) > 1.5) { this._mh = z.hoehe; this._ms = z.seite; this._mp = MENSCH.schuss.pfeilUrsprung(this.figur.satz.rig, z); } return this.figur.objekt.localToWorld(this.ursprung.copy(this._mp)); }
    los() {
      const l = this.sp.pfeilLage(), e = this.ziel && this.ziel.leben > 0 ? this.ziel : null, platz = this.platz, schuss = L.schuss(platz), m = messe.jePlatz[platz]; if (!schuss) return; const { schaden: n, krit } = schuss;
      if (e) e.unterwegs += n; else messe.ohneZiel++; messe.schuesse++; m.schuesse++; klang('sehne', l.ort, 0.8 + 0.1 * this.stufe);
      const nr = e?.id; P.schiesse({ art: 'pfeil', stufe: this.stufe, von: l.ort, richtung: l.richtung, drehung: l.drehung, ziel: e || this.zielpunkt.clone(), kritisch: krit, beiTreffer: info => {
        const da = e && e.id === nr; if (da) e.unterwegs = Math.max(0, e.unterwegs - n);
        if (info.getroffen && da) { messe.treffer++; m.treffer++; klang(krit ? 'krit' : 'ork_treffer', info.ort); e.schaden(n, info, schuss); }
        else { if (da) { if (e.leben <= 0) messe.zielWeg++; else { messe.daneben++; m.daneben++; } } klang('einschlag', info.ort, 0.7); }
      } });
    }
  }
  const stand = PLAETZE.map(() => null);                                     // Schütze je Platz
  const holeSchuetze = stufe => schuetzen.find(s => s.platz == null && s.stufe === stufe) || new Schuetze(stufe);
  // Figuren an die LOGIK angleichen: neuer Schütze, neue Stufe, nach Neubeginn weniger
  function besetze(effekt = false) {
    for (let i = 0; i < 4; i++) {
      const w = L.schuetze(i), s = stand[i]; if (!w) { if (s) { s.raeume(); stand[i] = null; } continue; }
      if (s && s.stufe === w.stufe) { s.lies(); continue; }
      const gier = s?.gier; if (s) s.raeume(); stand[i] = holeSchuetze(w.stufe).stelleAuf(i, gier); vorratFehlt = true;
      if (effekt) { const p = welt.plaetze[i]; for (let k = 0; k < 7; k++) { const a = k * 0.9; _a.set(p.x + Math.sin(a) * 0.3, p.deck + 0.02, p.z + Math.cos(a) * 0.3); _b.set(-Math.sin(a), -0.6, -Math.cos(a)).normalize(); FX.staub(_a, _b, { staerke: 0.7, farbe: 0xcdb98a }); } }
    }
  }
  // Je Stufe eine Figur auf Vorrat, damit Kaufen und Aufsteigen nicht stocken (gebaut in ruhigen Augenblicken)
  let vorratFehlt = true;
  function vorrat() { if (!vorratFehlt) return; for (const st of [1, 2, 3]) if (!schuetzen.some(s => s.platz == null && s.stufe === st) && schuetzen.filter(s => s.stufe === st).length < 5) { new Schuetze(st); return; } vorratFehlt = false; }

  /* ================= Lebensbalken und Zahlen: je ein Zeichenaufruf ================= */
  const leinwandTextur = (b, h, male) => { const c = document.createElement('canvas'); c.width = b; c.height = h; male(c.getContext('2d')); const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.NoColorSpace; return t; };
  const balken = (() => {
    const g = new THREE.PlaneGeometry(1, 1), n = 48, a = new THREE.InstancedBufferAttribute(new Float32Array(n * 4), 4).setUsage(THREE.DynamicDrawUsage), b = new THREE.InstancedBufferAttribute(new Float32Array(n * 2), 2).setUsage(THREE.DynamicDrawUsage); g.setAttribute('iOrt', a); g.setAttribute('iWert', b);
    const m = new THREE.ShaderMaterial({ transparent: true, depthTest: false, depthWrite: false, uniforms: { uSeite: { value: 1 }, uMin: { value: 0.1 } },
      vertexShader: `attribute vec4 iOrt; attribute vec2 iWert; uniform float uSeite, uMin; varying vec2 vUv; varying vec2 vW;
        void main() { vUv = uv; vW = iWert; vec4 p = projectionMatrix * viewMatrix * vec4(iOrt.xyz, 1.0); float b = max(0.5 * iOrt.w * projectionMatrix[1][1] / p.w, uMin * iOrt.w); p.xy += position.xy * vec2(b / uSeite, max(b * 0.14, uMin * 0.17)) * p.w; gl_Position = p; }`,
      fragmentShader: `varying vec2 vUv; varying vec2 vW; void main() { float r = step(0.03, vUv.x) * step(vUv.x, 0.97) * step(0.18, vUv.y) * step(vUv.y, 0.82), u = (vUv.x - 0.03) / 0.94;
        vec3 f = u < vW.x ? (vW.y > 1.5 ? vec3(0.95, 0.55, 0.12) : mix(vec3(0.85, 0.22, 0.12), vec3(0.45, 0.78, 0.25), smoothstep(0.25, 0.7, vW.x))) : vec3(0.16, 0.13, 0.11); gl_FragColor = vec4(mix(vec3(0.04), f * (0.8 + 0.3 * vUv.y), r), 0.92); }` });
    const im = new THREE.InstancedMesh(g, m, n); for (let i = 0; i < n; i++) im.setMatrixAt(i, new THREE.Matrix4()); im.frustumCulled = false; im.renderOrder = 50; im.count = 0; im.visible = false; im.name = 'lebensbalken'; szene.add(im);
    return { stelle() {   // nur bei Verletzten; Anführer und Elite immer
      let k = 0; for (const e of lebende) { const gross = e.art === 'anfuehrer' || e.art === 'elite'; if (e.leben <= 0 || e.zustand === 'durch' || k >= n || (!gross && e.leben >= e.max)) continue; const w = e.figur.k.kopf.matrixWorld.elements; a.setXYZW(k, w[12], w[13] + 0.22 * e.mass, w[14], e.art === 'anfuehrer' ? 1.7 : e.art === 'elite' ? 1.25 : 1); b.setXY(k++, clamp(e.leben / e.max, 0, 1), gross ? 2 : 1); }
      im.count = k; im.visible = k > 0; a.needsUpdate = b.needsUpdate = true; m.uniforms.uSeite.value = kamera.aspect; m.uniforms.uMin.value = 42 / hoehe;
    } };
  })();
  const zahlen = (() => {
    const ZEICHEN = '0123456789+', N = 200, arten = { schaden: [16, 1, 0.97, 0.88, 0.75], krit: [24, 1, 0.80, 0.25, 0.95], gold: [16, 1, 0.84, 0.35, 1.1] };
    const tex = leinwandTextur(64 * ZEICHEN.length, 80, c => { c.font = '800 66px system-ui, -apple-system, "Segoe UI", sans-serif'; c.textAlign = 'center'; c.textBaseline = 'middle'; c.lineJoin = 'round'; [...ZEICHEN].forEach((z, i) => { c.lineWidth = 13; c.strokeStyle = '#000'; c.strokeText(z, i * 64 + 32, 43); c.fillStyle = '#fff'; c.fillText(z, i * 64 + 32, 43); }); });
    const g = new THREE.PlaneGeometry(1, 1), mk = (n, s) => { const a = new THREE.InstancedBufferAttribute(new Float32Array(N * s), s).setUsage(THREE.DynamicDrawUsage); g.setAttribute(n, a); return a; }, iOrt = mk('iOrt', 3), iLage = mk('iLage', 4), iFarbe = mk('iFarbe', 4);
    const m = new THREE.ShaderMaterial({ transparent: true, depthTest: false, depthWrite: false, uniforms: { uTex: { value: tex }, uPx: { value: new THREE.Vector2() } },
      vertexShader: `attribute vec3 iOrt; attribute vec4 iLage, iFarbe; uniform vec2 uPx; varying vec2 vUv; varying vec4 vF;
        void main() { vUv = vec2((uv.x + iLage.w) / ${ZEICHEN.length}.0, uv.y); vF = iFarbe; vec4 p = projectionMatrix * viewMatrix * vec4(iOrt, 1.0); p.xy += (iLage.xy + position.xy * vec2(0.8, 1.0) * iLage.z) * uPx * p.w; gl_Position = p; }`,
      fragmentShader: `uniform sampler2D uTex; varying vec2 vUv; varying vec4 vF; void main() { vec4 t = texture2D(uTex, vUv); if (t.a < 0.02) discard; gl_FragColor = vec4(t.r * vF.rgb, t.a * vF.a); }` });
    const im = new THREE.InstancedMesh(g, m, N); for (let i = 0; i < N; i++) im.setMatrixAt(i, new THREE.Matrix4()); im.frustumCulled = false; im.renderOrder = 51; im.count = 0; im.visible = false; im.name = 'zahlen'; szene.add(im);
    const liste = [];
    return {
      // Gold steigt eine Zeile tiefer auf als der Schaden, sonst liest man beides als eine Zahl
      zeige(ort, text, art) { if (liste.length >= 48) liste.shift(); liste.push({ x: ort.x, y: ort.y, z: ort.z, text, art: arten[art], t: art === 'gold' ? -0.15 : 0, seit: art === 'gold' ? 0 : zw(-12, 12), tief: art === 'gold' ? 24 : 0 }); },
      leeren() { liste.length = 0; }, get anzahl() { return liste.length; },
      schritt(dt) { for (const l of liste) l.t += dt; while (liste.length && liste[0].t > 1.2) liste.shift(); },
      stelle() {
        let k = 0; for (const l of liste) { const [gr, r, gg, b, dauer] = l.art, u = l.t / dauer; if (u >= 1 || u < 0) continue; const px = gr * (1 + 0.5 * Math.max(0, 1 - l.t * 9)), a = u < 0.6 ? 1 : 1 - (u - 0.6) / 0.4, hoch = 34 * (1 - (1 - u) ** 2) - l.tief;
          for (let i = 0; i < l.text.length && k < N; i++, k++) { iOrt.setXYZ(k, l.x, l.y, l.z); iLage.setXYZW(k, l.seit + (i - (l.text.length - 1) / 2) * px * 0.56, hoch, px * 1.2, ZEICHEN.indexOf(l.text[i])); iFarbe.setXYZW(k, r, gg, b, a); } }
        im.count = k; im.visible = k > 0; if (k) iOrt.needsUpdate = iLage.needsUpdate = iFarbe.needsUpdate = true; m.uniforms.uPx.value.set(2 / breite, 2 / hoehe);
      },
    };
  })();

  /* ================= Kreise am Boden (Reichweite, Hagelziel) ================= */
  function bodenkreis(farbe, breit = 0.5) {
    const N = 112, ringe = [[-breit, 0], [-0.05, 0.34], [-0.045, 0.95], [0.02, 0.95], [0.03, 0]], g = new THREE.BufferGeometry(), p = new THREE.BufferAttribute(new Float32Array((N + 1) * ringe.length * 3), 3), c = new Float32Array((N + 1) * ringe.length * 4), ix = [], f = new THREE.Color(farbe);
    for (let r = 0; r < ringe.length; r++) for (let i = 0; i <= N; i++) { c.set([f.r, f.g, f.b, ringe[r][1]], (r * (N + 1) + i) * 4); if (r && i < N) { const a = (r - 1) * (N + 1) + i, b = r * (N + 1) + i; ix.push(a, b, a + 1, a + 1, b, b + 1); } }
    g.setAttribute('position', p); g.setAttribute('color', new THREE.BufferAttribute(c, 4)); g.setIndex(ix);
    const m = new THREE.Mesh(g, new THREE.MeshBasicMaterial({ vertexColors: true, transparent: true, depthWrite: false, side: THREE.DoubleSide, fog: false, polygonOffset: true, polygonOffsetFactor: -4, polygonOffsetUnits: -4 })); m.visible = false; m.renderOrder = 5; m.frustumCulled = false; szene.add(m);
    return { netz: m, setze(x, z, r) { ringe.forEach(([d], k) => { for (let i = 0; i <= N; i++) { const a = i / N * Math.PI * 2, px = x + Math.sin(a) * (r + d), pz = z + Math.cos(a) * (r + d); p.setXYZ(k * (N + 1) + i, px, bodenHoehe(px, pz) + 0.05, pz); } }); p.needsUpdate = true; m.visible = true; this.r = r; this.x = x; this.z = z; }, weg() { m.visible = false; } };
  }
  const reichweite = bodenkreis(0xfff1c4), hagelKreis = bodenkreis(0xff9a4a, 0.8);
  function reichweiteZeigen() { const i = Z.gewaehlt; if (i == null) return reichweite.weg(); const p = welt.plaetze[i], r = (L.schuetze(i) || L.naechster(i)).reichweite; reichweite.setze(p.x, p.z, r); }

  /* ================= Pfeilhagel ================= */
  const hagelPuffer = [];
  function hagelAuf(ort) {
    if (!L.hagel()) return false; messe.hagel++; const h = L.zustand.hagel, mitte = new V(ort.x, 0, ort.z);
    // Wer auf laufende Gegner tippt, meint die Gruppe: Der Hagel braucht rund 1,4 s, also dorthin legen, wo sie dann ist
    const nah = lebende.filter(e => e.leben > 0 && Math.hypot(e.pos.x - ort.x, e.pos.z - ort.z) < h.radius * 1.1);
    for (const e of nah) { const p = wegPunkt(e.s, 0, {}), z = wegPunkt(e.s + (e.zustand === 'laufen' ? e.ist * HAGEL_VORLAUF : 0), 0, {}); mitte.x += (z.x - p.x) / nah.length; mitte.z += (z.z - p.z) / nah.length; }
    mitte.y = bodenHoehe(mitte.x, mitte.z); klang('hagel', mitte);
    hagelPuffer.push(P.hagel({ mitte, radius: h.radius, anzahl: h.anzahl, dauer: h.regen, art: 'pfeil', ziele: () => lebende, herkunft: new V(-0.6, 0, 11), beiEinschlag: info => { if (info.ziel && info.getroffen && info.ziel.leben > 0) { messe.hagelTreffer++; if (zufall() < 0.4) klang('ork_treffer', info.ort, 0.7); info.ziel.schaden(h.schaden, info, { quelle: 'hagel' }); } else if (zufall() < 0.25) klang('einschlag', info.ort, 0.6); } }));
    if (hagelPuffer.length > 4) hagelPuffer.shift(); return true;
  }
  function hagelZielen(b) { b = !!b; if (b === Z.hagelZielen) return; if (b && (L.zustand.hagel.rest > 0 || L.zustand.phase !== 'welle')) return melde('hagelZielen', false); Z.hagelZielen = b; if (!b) hagelKreis.weg(); melde('hagelZielen', b); }

  /* ================= Kamera ================= */
  const K = { ziel: new V(0.2, 0.4, 0.6), soll: new V(0.2, 0.4, 0.6), d: 20, dSoll: 20, dMin: 5, dMax: 40, r: new V(0, 1, 1), schwung: new V(), rand: { oben: 64, unten: 96, links: 0, rechts: 0 }, versatz: new THREE.Vector2(), name: null, vorher: null, randNeu: false, sprung: false, wackel: 0, zeit: 0 };
  const hoch = () => breite / hoehe < 0.8, flach = () => !hoch() && hoehe < 520, randOben = () => K.rand.oben * (flach() ? 0.2 : 1), wackeln = s => { if (Z.bewegung) K.wackel = Math.min(0.07, Math.max(K.wackel, s)); };
  // Abstand, bei dem alle Punkte in den freien Teil des Bildes passen
  function passend(ziel, punkte, rand = 0.95) {
    const c = kamera.clone(), fx = 1 - (K.rand.links + K.rand.rechts) / breite, fy = 1 - (randOben() + K.rand.unten) / hoehe; c.clearViewOffset(); c.updateProjectionMatrix(); let d = 4;
    for (; d < 60; d += 0.25) { c.position.copy(ziel).addScaledVector(K.r, d); c.lookAt(ziel); c.updateMatrixWorld(true); if (punkte.every(p => { _a.set(...p).project(c); return Math.abs(_a.x) < rand * fx && Math.abs(_a.y) < rand * fy && _a.z < 1; })) break; }
    return d;
  }
  const ANSICHT = {
    // flach (Handy quer): näher heran, der Weg läuft oben aus dem Bild; Verschieben und Übersicht zeigen den Rest
    grund: () => flach() ? [new V(0.4, 0.3, 1.6), [[-4.7, 0.3, 0], [4.7, 0.5, 6.4], [TOR.x + 1.3, 0, TOR.z], [2.6, 0.9, -3.4]]] : hoch() ? [new V(0.2, 0.4, 0.6), [[-4.5, 0.3, -1.5], [4.6, 0.5, 5.6], [TOR.x + 1.3, 0, TOR.z], [2.6, 0.9, -7]]] : [new V(0.4, 0.3, 1.2), [[-4.9, 0.3, -1.5], [4.7, 0.5, 6.4], [TOR.x + 1.3, 0, TOR.z], [4.8, 0.9, -7.2]]],
    alles: () => [new V(2.4, 0.4, -2.2), [[-1.9, 1.5, 5], [-0.8, 2, -9.8], [2, 2.5, -10.6], [8, 2, -3.4], [TOR.x + 1.3, 0, TOR.z], [TOR.x - 1.3, 0, TOR.z]]],
  };
  Object.defineProperty(Z, 'ansicht', { enumerable: true, get: () => K.name ?? null });       // 'grund' | 'alles' | null (selbst verschoben oder Platz gewählt)
  const RAND = { oben: 64, unten: 96, links: 0, rechts: 0 }, weitester = () => Math.min(42, passend(...ANSICHT.alles())) * 1.04;      // weiter weg verschwindet das Feld im Dunst
  // Gewählten Platz in den freien Teil des Bildes holen, dabei nicht näher heran als vorher
  function zeigePlatz(sofort = false) {
    const p = welt.plaetze[Z.gewaehlt]; K.schwung.set(0, 0, 0); K.soll.set(p.x, 0.4, p.z); K.dSoll = clamp(Math.max(K.vorher?.d ?? 0, passend(K.soll, [-1, 1].map(a => [p.x + a * 5.4, 0.3, p.z]))), K.dMin, K.dMax); begrenze(K.soll, 0);
    if (sofort) { K.ziel.copy(K.soll); K.d = K.dSoll; }
  }
  // Ränder haben sich geändert: Ausschnitt neu rechnen, außer der Nutzer hat ihn selbst eingestellt. Läuft erst beim nächsten Bild, wenn Ränder, Wahl und Format zusammenpassen.
  function randAnwenden() { const s = !!K.sprung; K.randNeu = K.sprung = false; K.dMax = weitester(); if (Z.gewaehlt != null) { if (K.vorher) zeigePlatz(s); } else if (K.name) ansicht(K.name, s); if (s) K.neuerRand = true; }
  function ansicht(name, sofort = false) { const [ziel, punkte] = ANSICHT[name](); K.soll.copy(ziel); K.dSoll = Math.min(passend(ziel, punkte), K.dMax); K.name = name; K.schwung.set(0, 0, 0); if (sofort) { K.ziel.copy(K.soll); K.d = K.dSoll; } }
  function begrenze(p, d) { const f = clamp((d - 8) / 20, 0, 1); p.x = clamp(p.x, lerp(-6.5, -3, f), lerp(9, 6, f)); p.z = clamp(p.z, lerp(-17, -9, f), lerp(7.5, 3, f)); return p; }
  function groesse() {
    breite = Math.max(1, leinwand.clientWidth || innerWidth); hoehe = Math.max(1, leinwand.clientHeight || innerHeight); renderer.setPixelRatio(Math.min(GRAFIK[Z.qualitaet].pixel, devicePixelRatio || 1)); renderer.setSize(breite, hoehe, false);
    kamera.aspect = breite / hoehe; kamera.fov = hoch() ? 46 : 34; K.r.set(...(hoch() ? [0.08, 1.05, 1] : [0.22, 0.92, 1])).normalize(); kamera.updateProjectionMatrix();
    K.dMin = hoch() ? 6 : 7; K.dMax = weitester();
  }
  const formatJetzt = () => innerWidth / innerHeight < 0.8 ? 'h' : 'q'; let format = formatJetzt();
  function anpassen() {
    const f = formatJetzt(), neu = f !== format; if (neu) { format = f; Object.assign(K.rand, RAND); }      // die alten Ränder gehören zum alten Format, die Oberfläche meldet gleich neue
    groesse();
    if (neu) { K.sprung = true; if (Z.gewaehlt != null) { K.vorher = { soll: ANSICHT.grund()[0], d: 0, name: 'grund' }; zeigePlatz(true); } else ansicht(K.name === 'alles' ? 'alles' : 'grund', true); } else K.randNeu = true;
    kameraStellen(0); welt.update(0, kamera); zeichne(); }
  function kameraStellen(dt) {
    if (K.randNeu) randAnwenden();
    K.zeit += dt; const f = 1 - Math.exp(-dt * 7);
    if (K.schwung.lengthSq() > 1e-4 && !finger.size) { K.soll.addScaledVector(K.schwung, dt); K.schwung.multiplyScalar(Math.exp(-dt * 6)); begrenze(K.soll, K.dSoll); K.ziel.copy(K.soll); }
    K.ziel.lerp(K.soll, f); K.d += (K.dSoll - K.d) * f; const vx = (K.rand.rechts - K.rand.links) / 2, vy = (K.rand.unten - randOben()) / 2, n = K.neuerRand ? 1 : f; K.neuerRand = false; K.versatz.x += (vx - K.versatz.x) * n; K.versatz.y += (vy - K.versatz.y) * n;
    kamera.position.copy(K.ziel).addScaledVector(K.r, K.d); kamera.lookAt(K.ziel);
    if (K.wackel > 1e-4) { const w = K.wackel * K.d * 0.12, z = K.zeit * 41; kamera.position.x += Math.sin(z) * w; kamera.position.y += Math.sin(z * 1.37 + 1) * w; K.wackel *= Math.exp(-dt * 7); }
    kamera.setViewOffset(breite, hoehe, K.versatz.x, K.versatz.y, breite, hoehe); kamera.updateMatrixWorld(true);
  }

  /* ================= Bedienung im Bild: antippen, verschieben, zoomen ================= */
  const finger = new Map(), strahl = new THREE.Raycaster(), maus = new THREE.Vector2(), ebene = new THREE.Plane(new V(0, 1, 0), -0.4); let geste = null;
  const strahlBei = (x, y) => { const r = leinwand.getBoundingClientRect(); maus.set((x - r.left) / r.width * 2 - 1, 1 - (y - r.top) / r.height * 2); strahl.setFromCamera(maus, kamera); return strahl.ray; };
  const aufEbene = (x, y, o) => strahlBei(x, y).intersectPlane(ebene, o);
  function bodenBei(x, y) { const r = strahlBei(x, y), p = new V(); let vor = 0; for (let t = 1; t < 90; t += 0.25) { r.at(t, p); if (p.y < bodenHoehe(p.x, p.z)) { let a = vor, b = t; for (let i = 0; i < 12; i++) { const m = (a + b) / 2; r.at(m, p); if (p.y < bodenHoehe(p.x, p.z)) b = m; else a = m; } r.at(b, p); p.y = bodenHoehe(p.x, p.z); return p.x > FELD.minX && p.x < FELD.maxX && p.z > FELD.minZ && p.z < FELD.maxZ ? p : null; } vor = t; } return null; }
  const punktImBild = (x, y, z, aus = {}) => { _a.set(x, y, z).project(kamera); aus.x = (_a.x + 1) / 2 * breite; aus.y = (1 - _a.y) / 2 * hoehe; aus.sichtbar = _a.z < 1 && Math.abs(_a.x) < 1 && Math.abs(_a.y) < 1; return aus; };
  function bildschirmpunkt(i) { const p = welt.plaetze[i]; return punktImBild(p.x, p.deck + (stand[i] ? 1.05 : 0.35), p.z); }
  function platzBei(x, y) {   // Abstand zum Stand vom Boden bis über den Kopf des Schützen, mindestens fingerbreit
    let b = null, n = 1; welt.plaetze.forEach((p, i) => { const o = punktImBild(p.x, p.deck + 0.9, p.z), u = punktImBild(p.x, bodenHoehe(p.x, p.z) + 0.3, p.z), s = punktImBild(p.x + 0.85, p.deck, p.z), r = Math.max(30, Math.hypot(s.x - punktImBild(p.x, p.deck, p.z).x, 0) + 8), dx = u.x - o.x, dy = u.y - o.y, t = clamp(((x - o.x) * dx + (y - o.y) * dy) / (dx * dx + dy * dy || 1), 0, 1), d = Math.hypot(o.x + dx * t - x, o.y + dy * t - y) / r; if (d < n) { n = d; b = i; } }); return b;
  }
  const lokal = e => { const r = leinwand.getBoundingClientRect(); return [e.clientX - r.left, e.clientY - r.top]; };
  function hagelZeigen(x, y) { const p = bodenBei(x, y); if (p) hagelKreis.setze(p.x, p.z, L.zustand.hagel.radius ?? 1.5); return p; }
  leinwand.addEventListener('pointerdown', e => {
    if (e.pointerType === 'mouse' && e.button !== 0) return; ton?.entsperren?.(); try { leinwand.setPointerCapture(e.pointerId); } catch { /* künstliche Ereignisse */ }
    finger.set(e.pointerId, { x: e.clientX, y: e.clientY }); K.schwung.set(0, 0, 0); K.soll.copy(K.ziel); K.dSoll = K.d;
    if (finger.size === 1) { geste = { art: Z.hagelZielen ? 'hagel' : 'tippen', x: e.clientX, y: e.clientY, t: e.timeStamp, anker: aufEbene(e.clientX, e.clientY, new V()), zuletzt: e.timeStamp }; if (Z.hagelZielen) hagelZeigen(e.clientX, e.clientY); }
    else if (finger.size === 2) { const [a, b] = [...finger.values()], mx = (a.x + b.x) / 2, my = (a.y + b.y) / 2; geste = { art: 'zoom', weit: Math.max(20, Math.hypot(a.x - b.x, a.y - b.y)), d: K.d, anker: aufEbene(mx, my, new V()) }; hagelKreis.weg(); }
  });
  const nachziehen = (x, y) => { const p = aufEbene(x, y, _b); if (!p || !geste.anker) return; _c.copy(geste.anker).sub(p); _c.y = 0; K.soll.add(_c); begrenze(K.soll, K.d); K.ziel.copy(K.soll); };
  leinwand.addEventListener('pointermove', e => {
    const f = finger.get(e.pointerId); if (!f) { if (Z.hagelZielen && e.pointerType === 'mouse') hagelZeigen(e.clientX, e.clientY); return; } f.x = e.clientX; f.y = e.clientY; if (!geste) return;
    if (geste.art === 'hagel') hagelZeigen(f.x, f.y);
    else if (geste.art === 'tippen' && Math.hypot(f.x - geste.x, f.y - geste.y) > 10) { geste.art = 'ziehen'; geste.anker = aufEbene(f.x, f.y, geste.anker || new V()); }
    if (geste.art === 'ziehen') { K.name = K.vorher = null; const jetzt = e.timeStamp, vx = K.soll.x, vz = K.soll.z; nachziehen(f.x, f.y); kameraStellen(0); const dt = Math.max(0.008, (jetzt - geste.zuletzt) / 1000); geste.zuletzt = jetzt; K.schwung.lerp(_b.set((K.soll.x - vx) / dt, 0, (K.soll.z - vz) / dt), 0.4); }
    else if (geste.art === 'zoom' && finger.size === 2) { K.name = K.vorher = null; const [a, b] = [...finger.values()]; K.d = K.dSoll = clamp(geste.d * geste.weit / Math.max(20, Math.hypot(a.x - b.x, a.y - b.y)), K.dMin, K.dMax); kameraStellen(0); nachziehen((a.x + b.x) / 2, (a.y + b.y) / 2); kameraStellen(0); }
  });
  const loslassen = (e, abbruch) => {
    if (!finger.delete(e.pointerId)) return; const g = geste;
    if (finger.size) { if (g?.art === 'zoom') { const [f] = finger.values(); geste = { art: 'ziehen', anker: aufEbene(f.x, f.y, new V()), zuletzt: e.timeStamp }; } return; }
    geste = null; if (!g || abbruch) { hagelKreis.weg(); return; }
    if (g.art === 'hagel') { const p = bodenBei(e.clientX, e.clientY); if (p && hagelAuf(p)) hagelZielen(false); else hagelKreis.weg(); }
    else if (g.art === 'tippen' && e.timeStamp - g.t < 600) { K.schwung.set(0, 0, 0); const i = platzBei(...lokal(e)); if (i != null) melde('platz', i); else { const p = bodenBei(e.clientX, e.clientY); if (p) melde('boden', { x: p.x, z: p.z }); } }
    else if (e.timeStamp - (g.zuletzt || 0) > 90) K.schwung.set(0, 0, 0);
  };
  leinwand.addEventListener('pointerup', e => loslassen(e, false)); leinwand.addEventListener('pointercancel', e => loslassen(e, true)); leinwand.addEventListener('contextmenu', e => e.preventDefault());
  leinwand.addEventListener('wheel', e => { e.preventDefault(); K.name = K.vorher = null; const a = aufEbene(e.clientX, e.clientY, new V()), d = K.d; K.d = K.dSoll = clamp(d * Math.exp(clamp(e.deltaY, -120, 120) * 0.0014), K.dMin, K.dMax); K.soll.copy(K.ziel); kameraStellen(0); geste = { anker: a }; nachziehen(e.clientX, e.clientY); geste = null; kameraStellen(0); }, { passive: false });

  /* ================= Ereignisse der LOGIK ================= */
  let phase = L.zustand.phase;
  L.auf('gegner', d => warteschlange.push({ ...d }));
  L.auf('tot', d => { const e = jeId.get(d.id); if (e && d.verschollen) e.entferne(); else if (e && d.gold) { e.figur.k.kopf.getWorldPosition(_a); _a.y += 0.2; zahlen.zeige(_a, '+' + Math.round(d.gold), 'gold'); klang('gold', e.pos, 0.6); } });
  L.auf('welleStart', () => { klang('horn'); });
  L.auf('stufe', d => { besetze(true); if (!d.wechsel && stand[d.platz]) stand[d.platz].pop = 1; if (Z.gewaehlt != null) reichweiteZeigen(); klang(d.wechsel && !d.neu ? 'stufe' : 'kaufen', welt.plaetze[d.platz]); });
  L.auf('sieg', () => { klang('sieg'); hagelZielen(false); });
  L.auf('niederlage', () => { klang('niederlage'); hagelZielen(false); });
  L.auf('neu', () => aufraeumen());
  const feuerAn = () => { for (const f of welt.feuerstellen || []) FX.feuerAn(new V(f.x, f.y, f.z), { art: 'boden', staerke: 0.5 }); };
  function aufraeumen() {   // Neubeginn, Zurückfallen: Schlachtfeld leeren und an den Zustand der LOGIK angleichen
    P.leeren(); FX.leeren?.(); feuerAn(); zahlen.leeren(); for (const h of hagelPuffer) if (!h.fertig) h.abbrechen(); hagelPuffer.length = 0; for (const e of gegner) if (e.zustand !== 'weg') e.entferne(); lebende.length = warteschlange.length = 0; jeId.clear(); for (const p of TORPLAETZE) p.wer = null;
    torOffen = false; welt.tor.zuruecksetzen(); welt.tor.setzeZustand(L.zustand.torLeben / L.zustand.torMax); hagelZielen(false); phase = L.zustand.phase; besetze(); for (const s of stand) if (s && s.zustand !== 'stehen') { s.ziel = null; s.zustand = 'stehen'; s.t = 0; s.sp.spiele('stehen', { blende: 0.3 }); } if (Z.gewaehlt != null) reichweiteZeigen();
  }
  function phasenwechsel() {
    const p = L.zustand.phase; if (p === phase) return; const alt = phase; phase = p;
    if (p === 'niederlage') { torOffen = true; welt.tor.setzeZustand(0); welt.tor.stuerze(); wackeln(0.07); let r = 0; for (const e of [...lebende].sort((a, b) => b.s - a.s)) { e.freiPlatz(); e.zustand = 'durch'; e.t = 0; e.wartet = 1.1 + 0.28 * Math.min(4, r++); if (r < 4) e.bruelle(0.2); else if (e.ist < 0.05) e.sp.spiele('stehen', { blende: 0.2 }); } }
    else if (alt === 'niederlage') aufraeumen();
    if (p === 'sieg') for (const s of stand) if (s) { s.ziel = null; s.zustand = 'jubel'; s.sp.spiele('jubel', { blende: 0.4 }); }
    if (alt === 'sieg') for (const s of stand) if (s) { s.zustand = 'stehen'; s.t = 0; s.sp.spiele('stehen', { blende: 0.4 }); }
  }

  /* ================= Ein Spielschritt (Spielsekunden) ================= */
  let torAnteil = -1, seitAbgleich = 0;
  // Feine Teilschritte, damit 4× genauso schwer ist wie 1×: Mit langen Schritten verlören die Schützen bei jedem Schuss Zeit, das Tor bekäme mehr ab.
  // Die Haltung der Orks wird nur im letzten Teilschritt gerechnet, das hält die Kosten klein. Höchstens 6 Teile, sonst bremsen sich langsame Geräte aus.
  const FEIN = 1 / 30;
  const schritt = dt => { const n = clamp(Math.ceil(dt / FEIN - 0.15), 1, 6); for (let i = 0; i < n; i++) { letzterTeil = i === n - 1; teilschritt(dt / n); } if (hand) { kameraStellen(dt); welt.update(dt, kamera); } };
  function teilschritt(dt) {
    messe.zeit += dt; L.update(dt, dt / Z.tempo); phasenwechsel(); if (!torOffen) { erscheinen(); nachruecken(); }
    const a = L.zustand.torLeben / L.zustand.torMax; if (a !== torAnteil && !torOffen) { torAnteil = a; welt.tor.setzeZustand(a); }
    if ((seitAbgleich += dt) > 0.5) { seitAbgleich = 0; for (const e of lebende) if (e.leben > 0 && e.zustand !== 'durch') { const l = L.leben(e.id); if (!l) e.entferne(); else e.leben = l.leben; } for (const s of stand) s?.lies(); }
    const t0 = performance.now(); for (const e of gegner) e.schritt(dt); for (let i = lebende.length - 1; i >= 0; i--) if (lebende[i].leben <= 0) lebende.splice(i, 1);
    const t1 = performance.now(); for (const s of stand) s?.schritt(dt);
    const t2 = performance.now(); P.update(dt, kamera); const t3 = performance.now(); FX.update(dt); zahlen.schritt(dt); const t4 = performance.now(), R = messe.rechnen; R.n++; R.gegner += t1 - t0; R.schuetzen += t2 - t1; R.pfeile += t3 - t2; R.effekte += t4 - t3;
  }

  /* ================= Zeichnen und Schleife ================= */
  function zeichne() {
    const px = renderer.domElement.height * 0.5 / Math.tan(kamera.fov * GRAD / 2), g = GRAFIK[Z.qualitaet]; for (const e of gegner) if (e.g.visible) e.fassung.waehle(kamera.position, px, g); for (const s of stand) s?.fassung.waehle(kamera.position, px, g);
    balken.stelle(); zahlen.stelle(); zeichnet = true; renderer.render(szene, kamera); zeichnet = false; melde('bild');
  }
  let bildzeit = 0.03, laeuft = false, verdeckt = false, letzt = 0, ruhe = 0, verloren = false;
  function schleife(t) {
    if (!laeuft || verloren) return; requestAnimationFrame(schleife); const roh = (t - letzt) / 1000, dt = clamp(roh, 0, 0.1); letzt = t; if (verdeckt) return; bildzeit += (Math.min(roh, 0.1) - bildzeit) * 0.08; halb = bildzeit < (halb ? 0.026 : 0.022);
    if (!Z.pause) schritt(dt * Z.tempo); kameraStellen(dt); welt.update(dt, kamera); ton?.stimmung?.(L.zustand.phase); ton?.hoerer?.(K.ziel.x, K.ziel.z); zeichne(); messenGrafik(roh * 1000);
    if ((ruhe += dt) > 0.4) { ruhe = 0; vorrat(); }
  }
  // Grafikstufe beim ersten Start nach der Bildrate wählen: Mitte zuerst, dann höchstens zwei Wechsel
  const mess = { l: [], warten: 3, wechsel: 0, war: null };
  function messenGrafik(ms) {
    if (!Z.auto || mess.wechsel > 2 || Z.pause) return; if (mess.warten > 0) { mess.warten -= ms / 1000; return; } if (ms < 250) mess.l.push(ms); if (mess.l.length < 180 && mess.l.reduce((a, b) => a + b, 0) < 5000) return;
    const s = mess.l.sort((a, b) => a - b), mitte = s[s.length >> 1], lang = s[Math.floor(s.length * 0.9)]; mess.l = []; mess.warten = 2; let q = Z.qualitaet; const andrang = lebende.length >= 5;
    if (mitte > 29 || lang > 45) q = q === 'hoch' ? 'mittel' : 'niedrig'; else if (q === 'mittel' && mess.war !== 'hoch' && andrang && mitte < 17.5 && lang < 20) q = 'hoch'; else if (q === 'hoch' && lang > 24) q = 'mittel';
    if (q !== Z.qualitaet) { mess.war = Z.qualitaet; mess.wechsel++; grafik(q); }
  }
  function grafik(q) { Z.qualitaet = q; welt.setzeQualitaet(q); P.setzeQualitaet(q); groesse(); kameraStellen(0); melde('qualitaet', q); }

  const kern = {
    zustand: Z, auf, hagelZielen, bildschirmpunkt,
    tempo(n) { if (n === undefined) return Z.tempo; Z.tempo = [1, 2, 4].includes(+n) ? +n : 1; melde('tempo', Z.tempo); return Z.tempo; },
    pause(b = true) { b = !!b; if (b !== Z.pause) { Z.pause = b; melde('pause', b); } return b; },
    qualitaet(q) { if (q === undefined) return Z.auto ? 'auto' : Z.qualitaet; if (q === 'auto') { Z.auto = true; mess.wechsel = 0; mess.warten = 2; mess.war = null; mess.l = []; merke(SPEICHER_GRAFIK, null); if (Z.qualitaet === 'hoch') return; grafik('mittel'); } else if (GRAFIK[q]) { Z.auto = false; merke(SPEICHER_GRAFIK, q); grafik(q); } },
    bewegung(b) { if (b === undefined) return Z.bewegung; Z.bewegung = !!b; if (!b) K.wackel = 0; merke(SPEICHER_BEWEGUNG, b ? '1' : '0'); },
    waehle(i) { Z.gewaehlt = i ?? null; reichweiteZeigen(); K.schwung.set(0, 0, 0);
      if (i == null) { const v = K.vorher; K.vorher = null; if (!v) return; if (v.name) return ansicht(v.name); K.soll.copy(v.soll); K.dSoll = Math.min(v.d, K.dMax); return; }      // zurück zur Ansicht von vorher, falls niemand die Kamera bewegt hat
      K.vorher ||= { soll: K.soll.clone(), d: K.dSoll, name: K.name }; K.name = null; zeigePlatz(); K.randNeu = true;
    },
    uebersicht() { K.vorher = null; ansicht('alles'); }, grundansicht() { K.vorher = null; ansicht('grund'); },
    // Verdeckte Ränder in CSS-Pixeln; links und rechts höchstens 45 % der Breite, unten 60 %, oben 30 % der Höhe
    freiraum(r) { for (const [k, v] of Object.entries(r || {})) if (k in K.rand && Number.isFinite(v)) K.rand[k] = clamp(v, 0, k === 'oben' ? hoehe * 0.3 : k === 'unten' ? hoehe * 0.6 : breite * 0.45); K.randNeu = true; },
    reichweiteZeigen, schritt, zeichne, welt, L,
    los() { if (laeuft) return; laeuft = true; letzt = performance.now(); if (!hand) requestAnimationFrame(schleife); },
    // Für Prüfskripte
    pruef: { THREE, szene, kamera, renderer, K, P, FX, messe, gegner, lebende, warteschlange, schuetzen, stand, hagelAuf, bodenBei, platzBei, punktImBild, ansicht, grafik, aufraeumen, TORPLAETZE, zahlen, blick(pos, ziel, fov = 40) { K.fest = true; kamera.clearViewOffset(); kamera.fov = fov; kamera.updateProjectionMatrix(); kamera.position.set(...pos); kamera.lookAt(...ziel); kamera.updateMatrixWorld(true); }, setzeHalb(b) { halb = b; }, setzeSaat(n) { saat = n * 7919 + 13; }, messen: { get aufrufe() { return renderer.info.render.calls; }, get dreiecke() { return renderer.info.render.triangles; } } },
  };

  /* ================= Fertig machen: Figuren auf Vorrat, Shader übersetzen, Hintergrund ================= */
  feuerAn(); for (let i = 0; i < 24; i++) gegner.push(new Gegner(i)); besetze(); for (let i = 0; i < 3; i++) vorrat(); fortschritt(0.94);
  welt.tor.setzeZustand(L.zustand.torLeben / L.zustand.torMax); groesse(); K.neuerRand = true; ansicht('grund', true); kameraStellen(0); welt.update(0, kamera);
  { const alle = [...gegner.slice(0, 1), ...schuetzen]; for (const e of alle) { e.war = e.g.visible; e.g.visible = true; szene.add(e.g); for (const n of e.fassung.netze) n.visible = true; } reichweite.setze(0, 0, 3); hagelKreis.setze(0, 0, 1); await renderer.compileAsync(szene, kamera).catch(() => {}); fortschritt(0.98); renderer.render(szene, kamera); for (const e of alle) { e.g.visible = e.war; if (!e.war) szene.remove(e.g); e.fassung.nah = null; e.fassung.setze(true); } reichweite.weg(); hagelKreis.weg(); }
  addEventListener('resize', anpassen); addEventListener('orientationchange', () => setTimeout(anpassen, 200)); if (window.ResizeObserver) new ResizeObserver(() => { if (leinwand.clientWidth !== breite || leinwand.clientHeight !== hoehe) anpassen(); }).observe(leinwand);
  document.addEventListener('visibilitychange', () => { verdeckt = document.hidden; if (verdeckt) { L.speichern?.(); if (L.zustand.phase === 'welle') kern.pause(true); } else letzt = performance.now(); });
  addEventListener('pagehide', () => L.speichern?.());
  leinwand.addEventListener('webglcontextlost', e => { e.preventDefault(); verloren = true; L.speichern?.(); melde('bildVerloren'); });
  kern.renderer = renderer; welt.update(0, kamera); zeichne(); fortschritt(1); return kern;
}
