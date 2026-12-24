// Grenzwacht – Verteidiger: Menschen I–III (hier), Zwerge und Elben (eigene Module, per Weiterleitung),
// Türme (./tuerme.js) und Pfeile. Fehlt ein fremdes Modul, wird eine einfache Ersatzform verwendet.
import * as THREE from 'three';
import {
  MASSE, Bau, baueSchuetze, koerper, umhang, koecher, guertel, rock, bart, langeHaare, spitzeOhren,
  box, cyl, kugel, kegel, okta, keil, erzeugePfeil as pfeilBasis,
} from './schuetzen-basis.js';

export const SCHUETZEN = [
  { id: 'mensch1', volk: 'mensch', stufe: 1, name: 'Bauernschütze' },
  { id: 'mensch2', volk: 'mensch', stufe: 2, name: 'Grenzwächter' },
  { id: 'mensch3', volk: 'mensch', stufe: 3, name: 'Hauptmann der Wache' },
  { id: 'zwerg1', volk: 'zwerg', stufe: 1, name: 'Stollenschütze' },
  { id: 'zwerg2', volk: 'zwerg', stufe: 2, name: 'Bergwacht-Armbruster' },
  { id: 'zwerg3', volk: 'zwerg', stufe: 3, name: 'Runen-Veteran' },
  { id: 'elb1', volk: 'elb', stufe: 1, name: 'Waldläufer' },
  { id: 'elb2', volk: 'elb', stufe: 2, name: 'Hainwächter' },
  { id: 'elb3', volk: 'elb', stufe: 3, name: 'Sternenfürst' },
];

export const erzeugePfeil = pfeilBasis;

/* ---------- fremde Module (Zwerge, Elben, Türme) mit Ersatz ---------- */

// Hinweis: die fremden Module dürfen verteidiger.js NICHT importieren (Zyklus + top-level await) – stattdessen schuetzen-basis.js.
async function lade(pfad) { try { return await Promise.race([import(pfad), new Promise((_, nein) => setTimeout(() => nein(new Error('Zeitüberschreitung')), 6000))]); } catch (e) { console.warn('[verteidiger] ' + pfad + ' fehlt, Ersatzform aktiv:', e.message); return null; } }
const [modZwerg, modElb, modTuerme] = await Promise.all([lade('./verteidiger-zwerg.js'), lade('./verteidiger-elb.js'), lade('./tuerme.js')]);

export function erzeugeSchuetze(id) {
  const info = SCHUETZEN.find(s => s.id === id) || SCHUETZEN[0];
  try {
    if (info.volk === 'zwerg' && modZwerg?.erzeugeZwerg) return modZwerg.erzeugeZwerg(info.stufe);
    if (info.volk === 'elb' && modElb?.erzeugeElb) return modElb.erzeugeElb(info.stufe);
  } catch (e) { console.warn('[verteidiger] Fehler in ' + info.id + ', Ersatzform:', e); }
  if (info.volk === 'mensch') return erzeugeMensch(info.stufe);
  return ersatzSchuetze(info);
}

export function erzeugeTurm(volk = 'mensch', stufe = 1) {
  try { if (modTuerme?.erzeugeTurm) return modTuerme.erzeugeTurm(volk, stufe); } catch (e) { console.warn('[verteidiger] Fehler in tuerme.js:', e); }
  return ersatzTurm(volk, stufe);
}

/* ---------- Menschen ---------- */

const HAUT = 0xdba77e;
const BOGEN = {
  1: { h: 0.5, tiefe: 0.062, form: 'einfach', holz: 0x9a6b38, griff: 0x5a3a20, spitze: 0x8a5e30 },
  2: { h: 0.56, tiefe: 0.06, form: 'recurve', holz: 0x4e321c, griff: 0x2a1a10, spitze: 0xd8c8a0, wicklung: 0x2a1a10 },
  3: { h: 0.78, tiefe: 0.07, form: 'lang', holz: 0x8a4e24, bauch: 0xd9b27a, griff: 0x7a1e1e, spitze: 0xe8e0c8, wicklung: 0xd9b13b, dick: 0.015 },
};

export function erzeugeMensch(stufe = 1) {
  stufe = Math.max(1, Math.min(3, stufe | 0 || 1));
  const id = 'mensch' + stufe;
  const s = baueSchuetze({
    id, volk: 'mensch', stufe, masse: MASSE.mensch, bogen: BOGEN[stufe], wehen: stufe === 3 ? 0.5 : 0.35,
    feder: stufe === 3 ? [0xa3201e, 0xe8e4da, 0xa3201e] : stufe === 2 ? [0x3a3a3a, 0xe8e4da, 0x3a3a3a] : undefined,
    kleide: (b, S) => [null, mensch1, mensch2, mensch3][stufe](b, S),
  });
  s.info = SCHUETZEN[stufe - 1];
  return s;
}

// I: Bauernschütze – Wollwams, Olivkapuze mit Zipfel, Wickelgamaschen, einfacher Holzbogen, kleiner Köcher
function mensch1(b, S) {
  const sh = S.schulterY - S.taille, ky = S.kopfY, r = S.kopfR, kap = 0x5c6a38;
  koerper(b, S, { haut: HAUT, haar: 0x5a3a20, hose: 0x6a5c4a, hose2: 0x6a5c4a, wickel: 0xb8a888, stiefel: 0x4a3020, stiefelHoch: 0.18,
    rumpf: 0x9a7440, schulter: kap, aermel: 0xb8a37a, unterarm: 0xb8a37a, becken: 0x9a7440 });
  rock(b, S, 0x8e6a3a, { laenge: 0.13, weit: 0.74 });
  for (let i = 0; i < 3; i++) b.t(box(0.006, 0.006, 0.006), 0x5a4020, { k: 'rumpf', p: [0, sh * 0.35 + i * 0.04, S.tiefe * 0.56] }); // Knebel
  b.t(box(0.004, sh * 0.6, 0.004), 0x6a4a28, { k: 'rumpf', p: [0, sh * 0.45, S.tiefe * 0.56] });
  guertel(b, S, 0x7a5a36, null, { h: 0.014 }); // Strick
  b.t(cyl(0.004, 0.004, 0.08, 4), 0x7a5a36, { k: 'rumpf', p: [0.03, -0.04, S.tiefe * 0.52], r: [0, 0, 0.2] });
  b.t(keil(0.045, 0.03, 0.035, 0.022, 0.055), 0x6a4a2a, { k: 'huefte', p: [-0.075, 0.02, 0.035] }); // Beutel
  b.t(cyl(0.024, 0.02, 0.012, 6), 0x5a3a20, { k: 'huefte', p: [-0.075, 0.05, 0.035] });
  // Kapuze, Schulterkragen (Gugel) und Zipfel
  b.t(kugel(r * 1.32, 9, 6, Math.PI / 2 + 0.85, Math.PI * 2 - 1.7, 0, Math.PI * 0.78), kap, { k: 'kopf', p: [0, ky + 0.006, -0.008] });
  b.t(cyl(S.hals * 1.9, S.brustB * 0.76, 0.1, 9, true), kap, { k: 'rumpf', p: [0, sh - 0.01, 0], s: [1, 1, 0.8] });
  for (let i = 0; i < 9; i++) { const w = i / 9 * Math.PI * 2 + 0.35; b.t(kegel(0.02, 0.032, 3), kap, { k: 'rumpf', p: [Math.sin(w) * S.brustB * 0.74, sh - 0.07, Math.cos(w) * S.brustB * 0.59], r: [Math.PI, 0, 0] }); } // Zackensaum
  b.t(kegel(r * 0.45, r * 2.6, 5), kap, { k: 'kopf', p: [0, ky - r * 0.25, -r * 1.7], r: [-2.35, 0, 0] });
  b.t(keil(r * 1.4, r * 0.3, r * 1.1, r * 0.2, r * 0.22), 0x4a3020, { k: 'kopf', p: [0, ky + r * 0.55, r * 0.66] }); // Stirnhaar
  b.t(keil(r * 1.3, r * 0.4, r * 1.6, r * 0.6, r * 0.45), 0x7a5a44, { k: 'kopf', p: [0, ky - r * 0.75, r * 0.5], jit: 0.25 }); // Stoppeln
  return koecher(b, S, { farbe: 0x7a5530, rand: 0x5a3a20, gurt: 0x5a3a20, pfeile: 4, laenge: sh * 0.95 });
}

// II: Grenzwächter – Lederrüstung mit Nieten, Armschienen, dunkelgrüner Umhang, Recurvebogen, voller Köcher
function mensch2(b, S) {
  const sh = S.schulterY - S.taille, ky = S.kopfY, r = S.kopfR, leder = 0x5e3c22, dunkel = 0x3e2614, stahl = 0xa0a4a8;
  koerper(b, S, { haut: HAUT, haar: 0x3a2818, hose: 0x4a4038, stiefel: 0x2e2016, stiefelHoch: 0.5, stiefelKrempe: 0x3a2818,
    rumpf: leder, brust: 0x6e4628, schulter: 0x4e3018, aermel: 0x6e6050, unterarm: 0x6a4428, hand: 0x5a3a22, becken: 0x4e3420 });
  rock(b, S, 0x5a3a22, { laenge: 0.15, weit: 0.72 });
  rock(b, S, 0x4a2e1a, { laenge: 0.08, weit: 0.62 });
  for (let i = 0; i < 3; i++) b.t(box(S.brustB * 0.66, 0.03, 0.01), 0x4a2e1a, { k: 'rumpf', p: [0, sh * 0.25 + i * 0.042, S.tiefe * 0.56] });
  for (let i = 0; i < 9; i++) b.t(okta(0.005), stahl, { k: 'rumpf', p: [(i % 3 - 1) * 0.045, sh * 0.25 + Math.floor(i / 3) * 0.042, S.tiefe * 0.6], a: 'm', jit: 0 });
  b.paar(() => kugel(S.armD * 1.05, 7, 4, 0, Math.PI * 2, 0, Math.PI / 2), 0x4a2e1a, { k: 'rumpf', p: [S.schulterX + 0.006, sh - 0.002, 0], s: [1.15, 0.85, 1.15] });
  b.paar(() => kugel(S.armD * 0.95, 7, 4, 0, Math.PI * 2, 0, Math.PI / 2), 0x5e3c22, { k: 'rumpf', p: [S.schulterX + 0.01, sh - 0.018, 0], s: [1.15, 0.75, 1.15] });
  for (const u of ['unterarmL', 'unterarmR']) {
    b.t(keil(S.armD * 0.82, S.armD * 0.86, S.armD * 0.96, S.armD * 0.98, S.ua * 0.5), dunkel, { k: u, p: [0, -S.ua * 0.5, 0] });
    for (const y of [0.3, 0.6]) b.t(box(S.armD * 0.98, 0.006, S.armD * 1.0), stahl, { k: u, p: [0, -S.ua * y, 0], a: 'm' });
  }
  guertel(b, S, 0x2e1c10, 0xb0a070);
  b.t(box(0.014, 0.1, 0.022), 0x2a1a10, { k: 'huefte', p: [0.09, -0.02, 0.025], r: [0, 0, 0.2] }); // Dolch
  b.t(box(0.034, 0.007, 0.014), stahl, { k: 'huefte', p: [0.08, 0.035, 0.025], r: [0, 0, 0.2], a: 'm' });
  b.t(keil(0.04, 0.026, 0.036, 0.02, 0.045), dunkel, { k: 'huefte', p: [-0.08, 0.025, 0.04] });
  // kurzes Haar, Vollbart
  b.t(kugel(r * 1.06, 8, 5, 0, Math.PI * 2, 0, Math.PI * 0.5), 0x3a2818, { k: 'kopf', p: [0, ky + 0.006, -0.004] });
  b.t(keil(r * 1.4, r * 0.7, r * 1.7, r * 1.0, r * 0.55), 0x3a2818, { k: 'kopf', p: [0, ky - r * 0.75, r * 0.45] });
  // Umhang mit abgelegter Kapuze und Fibel
  umhang(b, S, 0x33463a, { kragen: 0x2a3a30, laenge: S.schulterY * 0.72, saum: 0x26342b });
  b.t(cyl(S.tiefe * 0.62, S.tiefe * 0.68, 0.05, 9, true), 0x33463a, { k: 'rumpf', p: [0, sh + 0.03, -0.018], s: [1.45, 1, 1.05] });
  b.t(cyl(0.012, 0.012, 0.008, 6), 0xb0a070, { k: 'rumpf', p: [S.brustB * 0.36, sh - 0.005, S.tiefe * 0.45], r: [Math.PI / 2, 0, 0], a: 'm' });
  return koecher(b, S, { farbe: dunkel, rand: stahl, randMetall: true, band: stahl, bandMetall: true, gurt: 0x2e1c10, pfeile: 7, feder: [0xe8e4da, 0x3a3a3a] });
}

// III: Hauptmann der Wache – Kettenhemd, blauer Waffenrock mit Turm-und-Stern-Wappen, Spangenhelm mit rotem Busch,
//      Stahlschultern, roter Umhang mit Goldsaum, Langbogen
function mensch3(b, S) {
  const sh = S.schulterY - S.taille, ky = S.kopfY, r = S.kopfR;
  const kette = 0x8d939a, blau = 0x1f3f7a, gold = 0xd9b13b, stahl = 0xb0b6bc;
  koerper(b, S, { haut: HAUT, haar: 0x5a3a20, hose: 0x3a3a44, hose2: kette, stiefel: 0x2a1c14, stiefelHoch: 0.45, stiefelKrempe: 0x4a3020,
    rumpf: kette, aermel: kette, unterarm: kette, hand: 0x3a2a1e, becken: blau });
  b.t(keil(S.rumpfB * 1.02, S.tiefe * 1.02, S.brustB * 1.02, S.tiefe * 1.1, sh * 0.82), kette, { k: 'rumpf', p: [0, sh * 0.41, 0], a: 'm' });
  for (const k of ['oberarmL', 'oberarmR']) b.t(keil(S.armD * 0.86, S.armD * 0.9, S.armD * 1.04, S.armD * 1.04, S.oa * 0.9), kette, { k, p: [0, -S.oa * 0.45, 0], a: 'm' });
  for (const k of ['beinL', 'beinR']) b.t(keil(S.bein * 0.84, S.bein * 0.88, S.bein * 1.04, S.bein * 1.08, S.hueftY * 0.45), kette, { k, p: [0, -S.hueftY * 0.22, 0], a: 'm' });
  // Waffenrock
  b.t(keil(S.rumpfB * 1.08, S.tiefe * 1.1, S.brustB * 0.9, S.tiefe * 1.14, sh * 0.78), blau, { k: 'rumpf', p: [0, sh * 0.4, 0.002] });
  rock(b, S, blau, { laenge: 0.21, weit: 0.82, seg: 10 });
  b.t(cyl(S.rumpfB * 0.82, S.rumpfB * 0.83, 0.016, 10, true), gold, { k: 'huefte', p: [0, (S.taille - S.hueftY) - 0.2, 0], s: [1, 1, S.tiefe / S.rumpfB * 1.05], a: 'm' });
  for (const x of [1, -1]) b.t(box(0.008, sh * 0.72, 0.006), gold, { k: 'rumpf', p: [x * S.brustB * 0.37, sh * 0.42, S.tiefe * 0.6], a: 'm' });
  // Wappen: weißer Turm unter goldenem Stern
  const wy = sh * 0.44, wz = S.tiefe * 0.62;
  b.t(box(0.036, 0.05, 0.006), 0xe8e4d8, { k: 'rumpf', p: [0, wy, wz] });
  for (let i = -1; i <= 1; i++) b.t(box(0.009, 0.013, 0.006), 0xe8e4d8, { k: 'rumpf', p: [i * 0.0135, wy + 0.031, wz] });
  b.t(box(0.01, 0.017, 0.004), 0x14284a, { k: 'rumpf', p: [0, wy - 0.015, wz + 0.003] });
  b.t(okta(0.013), gold, { k: 'rumpf', p: [0, wy + 0.06, wz], s: [1, 1, 0.4], a: 'm' });
  guertel(b, S, 0x2a1a10, gold, { sb: 0.032 });
  // Schwert an der Hüfte
  b.t(box(0.016, 0.2, 0.026), 0x2a1a10, { k: 'huefte', p: [0.095, -0.06, -0.01], r: [0.35, 0, 0.1] });
  b.t(box(0.05, 0.01, 0.014), gold, { k: 'huefte', p: [0.1, 0.045, 0.03], r: [0.35, 0, 0.1], a: 'm' });
  b.t(cyl(0.007, 0.007, 0.04, 5), 0x3a2414, { k: 'huefte', p: [0.1, 0.065, 0.038], r: [0.35, 0, 0.1] });
  // Schulterplatten, Halsberge, Armschienen
  b.paar(() => kugel(S.armD * 1.18, 8, 4, 0, Math.PI * 2, 0, Math.PI / 2), stahl, { k: 'rumpf', p: [S.schulterX + 0.01, sh, 0], s: [1.12, 0.85, 1.15], a: 'm' });
  b.paar(() => kugel(S.armD * 1.05, 8, 4, 0, Math.PI * 2, 0, Math.PI / 2), stahl, { k: 'rumpf', p: [S.schulterX + 0.016, sh - 0.022, 0], s: [1.12, 0.7, 1.15], a: 'm' });
  b.paar(() => cyl(S.armD * 1.16, S.armD * 1.24, 0.01, 8), gold, { k: 'rumpf', p: [S.schulterX + 0.01, sh - 0.002, 0], a: 'm' });
  b.t(cyl(S.hals * 1.9, S.hals * 2.6, 0.035, 8), stahl, { k: 'rumpf', p: [0, sh + 0.012, 0], a: 'm' });
  for (const u of ['unterarmL', 'unterarmR']) b.t(keil(S.armD * 0.85, S.armD * 0.9, S.armD * 1.0, S.armD * 1.0, S.ua * 0.55), stahl, { k: u, p: [0, -S.ua * 0.48, 0], a: 'm' });
  // Spangenhelm mit Nasal, Wangenklappen und rotem Busch
  b.t(kugel(r * 1.14, 8, 5, 0, Math.PI * 2, 0, Math.PI * 0.52), 0xa8aeb4, { k: 'kopf', p: [0, ky + 0.008, -0.002], s: [1, 1.12, 1.02], a: 'm' });
  b.t(kegel(r * 0.62, r * 0.7, 8), 0xa8aeb4, { k: 'kopf', p: [0, ky + r * 1.3, -0.002], a: 'm' });
  for (let i = 0; i < 4; i++) b.t(box(0.006, r * 1.0, 0.006), gold, { k: 'kopf', p: [Math.sin(i * Math.PI / 2) * r * 0.75, ky + r * 0.8, Math.cos(i * Math.PI / 2) * r * 0.75], r: [Math.cos(i * Math.PI / 2) * 0.65, 0, -Math.sin(i * Math.PI / 2) * 0.65], a: 'm' });
  b.t(cyl(r * 1.16, r * 1.18, 0.014, 9), gold, { k: 'kopf', p: [0, ky + 0.008, -0.002], a: 'm' });
  b.t(box(r * 0.24, r * 0.8, 0.01), 0xa8aeb4, { k: 'kopf', p: [0, ky - r * 0.05, r * 1.1], a: 'm' });
  b.paar(() => keil(0.006, r * 0.45, 0.006, r * 0.75, r * 0.75), 0xa8aeb4, { k: 'kopf', p: [r * 0.95, ky - r * 0.3, r * 0.2], r: [0, 0, 0.08], a: 'm' });
  for (let i = 0; i < 6; i++) b.t(keil(0.014, 0.022, 0.008, 0.012, 0.06), i % 2 ? 0xb8282a : 0xa3201e, { k: 'kopf', p: [0, ky + r * 1.8 - i * 0.006, -0.008 - i * 0.017], r: [-0.5 - i * 0.28, 0, 0] });
  b.t(keil(r * 1.3, r * 0.6, r * 1.6, r * 0.9, r * 0.5), 0x5a3a20, { k: 'kopf', p: [0, ky - r * 0.75, r * 0.45] });
  b.paar(() => box(r * 0.6, r * 0.16, r * 0.2), 0x5a3a20, { k: 'kopf', p: [r * 0.32, ky - r * 0.4, r * 0.98], r: [0, 0, 0.25] });
  umhang(b, S, 0x7e1c1c, { kragen: 0x5a1414, laenge: S.schulterY * 0.86, saum: gold, saumMetall: true, weit: 1.4 });
  b.paar(() => cyl(0.013, 0.013, 0.008, 8), gold, { k: 'rumpf', p: [S.brustB * 0.37, sh - 0.006, S.tiefe * 0.46], r: [Math.PI / 2, 0, 0], a: 'm' });
  return koecher(b, S, { farbe: 0x2a1a10, rand: gold, randMetall: true, band: gold, bandMetall: true, gurt: 0x2a1a10, pfeile: 9, feder: [0xa3201e, 0xe8e4da], laenge: sh * 1.15 });
}

/* ---------- Ersatzformen (nur solange die fremden Module fehlen) ---------- */

function ersatzSchuetze(info) {
  const S = MASSE[info.volk];
  const zwerg = info.volk === 'zwerg';
  const farben = { zwerg: [0x8a4a2a, 0x2e4f6b, 0x8a8e96], elb: [0x56664a, 0x2a5a52, 0xf2ead6] }[info.volk];
  const c = farben[info.stufe - 1];
  const s = baueSchuetze({
    id: info.id, volk: info.volk, stufe: info.stufe, masse: S,
    bogen: zwerg ? { form: 'armbrust', holz: 0x6a4a2c, buegel: 0x6a6e76, metall: 0x7d8288 }
      : { h: 0.64, tiefe: 0.06, form: 'elb', holz: 0xcaa878, griff: 0x4a5a38, spitze: 0xcaa878 },
    kleide: (b, S2) => {
      koerper(b, S2, { haut: zwerg ? 0xd49a72 : 0xeccbad, haar: 0x6a4a2a, hose: 0x4a4038, stiefel: 0x3a2618, rumpf: c, aermel: c });
      if (zwerg) { bart(b, S2, 0x8a5226, { laenge: 0.16 }); return { top: [-0.12, 0.09, 0.04] }; }
      langeHaare(b, S2, 0x9a8460, {}); spitzeOhren(b, S2, 0xeccbad); umhang(b, S2, c, {});
      return koecher(b, S2, { farbe: 0x5a4632, pfeile: 5 });
    },
  });
  s.info = info; s.ersatz = true;
  return s;
}

function ersatzTurm(volk, stufe) {
  const H = [1.0, 1.25, 1.5][stufe - 1] || 1;
  const farbe = { mensch: 0x7a5232, zwerg: 0x8a8580, elb: 0xe4e0d4 }[volk] || 0x888888;
  const b = new Bau(null, 9);
  b.t(cyl(0.42, 0.55, H, 8), farbe, { p: [0, H / 2, 0] });
  b.t(cyl(0.55, 0.55, 0.06, 8), farbe, { p: [0, H - 0.03, 0], jit: 0.2 });
  const g = new THREE.Group(); g.add(b.mesh());
  g.userData.hoehe = H; g.userData.ersatz = true;
  return g;
}
