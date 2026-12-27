// Grenzwacht – Clips für den Ork-Späher: laufen, laufen_2, angriff, angriff_2, tod_1, tod_2, bruellen, stehen.
//
//   import { CLIPS, clipsFuer, messeHuelle } from './clips-ork.js';
//   messeHuelle(satz);                       // einmal je Bausatz: Auflagepunkte aus dem Netz (für die Todesclips)
//   const clips = clipsFuer(satz.rig);       // Schrittlänge passend zur Beinlänge dieser Figur
//   const sp = new Spieler(figur, clips);
//
// Clip: { name, titel, dauer, schleife, meterProZyklus?, reichweite?, ereignisse:[{name, phase}], pose(phase, opt) }
// Todesclips dazu: faellt (1 nach vorn, −1 nach hinten/zur Seite), laufphase (Phase von laufen, an die der Clip am besten
// anschließt) und wegJeTempo (Meter, die das Becken je m/s Laufgeschwindigkeit weiterrutscht; die Figur selbst bleibt stehen)
// Reine Funktionen ohne Zufall und Zustand. opt.rig ist Pflicht (rigAus in skelett.js), alles andere freiwillig:
//   opt.tempo   Laufgeschwindigkeit beim Tod in m/s (Modellmaß, Spieltempo ÷ Figurgröße); Vorgabe 3, unter 0,9 = Tod im Stehen
// Alle Längen sind Anteile der Beinlänge L oder Armlänge A des übergebenen Rigs, damit die Clips an jeder Figur passen.
// Achsen wie in ik.js: Y oben, Blick +Z, links = +X.
import * as THREE from 'three';
import { Haltung, v, kurve, klemme, misch, weich, frakt, drehX, drehY, drehZ, drehung, paarDrehung, GRAD } from './ik.js';

const V = THREE.Vector3, Q = THREE.Quaternion, PI2 = Math.PI * 2;
const SEITEN = ['l', 'r'], vz = s => s === 'l' ? 1 : -1;
const wog = (p, bei = 0) => Math.cos((p - bei) * PI2);                  // 1 bei „bei“, ein Hub je Zyklus
const wog2 = (p, bei = 0) => Math.cos((p - bei) * PI2 * 2);             // zwei Hübe je Zyklus

// ------------------------------------------------------------------ Maße aus dem Rig
const _masse = new WeakMap();
export function masse(rig) {
  let m = _masse.get(rig); if (m) return m;
  const p = rig.p, B = rig.bein.l, A = rig.arm.r;
  const steil = (a, b) => Math.atan2(p[b].z - p[a].z, p[b].y - p[a].y) / GRAD;
  // Ruhehaltung der Wirbelsäule gegenüber einem aufrechten Rücken: eine schon geduckt modellierte Figur wird nicht doppelt gebeugt
  const r = [steil('rumpf', 'brust') + 1.5, steil('brust', 'hals') + 1.7, steil('hals', 'kopf') - 6].map(x => Math.abs(x) < 3 ? 0 : x);
  m = { L: B.l1 + B.l2, A: A.l1 + A.l2, knoechel: p.fuss_l.y, hx: p.oberschenkel_l.x, vor: [r[0], r[1] - r[0], r[2] - r[1]] };
  m.fuss = rig.ballen.l.z - rig.ferse.l.z;
  // Schwerthand: Griffachse quer durch die Faust (Klinge an der Daumenseite, leicht nach vorn geneigt)
  const R = A.ruecken, lang = (A.lang || A.d2).clone().normalize();
  const hoch = R ? p.finger_zeige1_r.clone().sub(p.finger_klein1_r) : v(0, 0, 1);
  hoch.addScaledVector(lang, -hoch.dot(lang)).normalize();
  m.klinge = (rig.klinge ? rig.klinge.clone() : hoch.clone().multiplyScalar(Math.cos(22 * GRAD)).addScaledVector(lang, Math.sin(22 * GRAD))).normalize();
  m.lang = lang;
  m.griff = rig.griff ? rig.griff.clone() : R ? p.finger_mittel1_r.clone().addScaledVector(R, -0.024).addScaledVector(lang, 0.004) : p.hand_r.clone().addScaledVector(lang, 0.09);
  m.klingenlaenge = rig.klingenlaenge || 0.52;
  _masse.set(rig, m); return m;
}

// ------------------------------------------------------------------ Bausteine
// Hüftmitte an die Stelle x, z (Anteil L), Höhe y über dem Knöchelniveau (Anteil L; 1 = Beine ganz gestreckt)
function huefte(h, m, [x, y, z], q) {
  h.versetze(0, 0, 0).setze('becken', q);
  const c = h.welt('oberschenkel_l').p.clone().add(h.welt('oberschenkel_r').p).multiplyScalar(0.5);
  h.versetze(x * m.L - c.x, m.knoechel + y * m.L - c.y, z * m.L - c.z);
}
// Wirbelsäule: [neigen, drehen, kippen] je Abschnitt gegenüber dem Abschnitt darunter; blick in Figurachsen (Kopf bleibt ruhig)
function ruecken(h, m, { rumpf, brust, hals, blick }) {
  h.setze('rumpf', drehung(rumpf[0] - m.vor[0], rumpf[1], rumpf[2]));
  h.setze('brust', drehung(brust[0] - m.vor[1], brust[1], brust[2]));
  h.setze('hals', drehung(hals[0] - m.vor[2], hals[1], hals[2]));
  h.setzeWelt('kopf', drehung(...blick));
}
const gierung = q => { const f = v(0, 0, 1).applyQuaternion(q); return Math.atan2(f.x, f.z) / GRAD; };
// Arm aus Winkeln gegen die Senkrechte (folgt nur der Drehung des Brustkorbs, nicht seiner Neigung: der Arm hängt)
function armHaengt(h, s, { vor, ab, dreh = 0, ellbogen, drall = 0, folgt = 0.25 }) {
  const sg = vz(s), b = h.welt('brust').q, E = drehY(gierung(b)).slerp(b, folgt);
  const q = E.multiply(drehX(-vor)).multiply(drehZ(ab * sg)).multiply(drehY(-dreh * sg));
  const oben = v(0, -1, 0).applyQuaternion(q), achse = v(-1, 0, 0).applyQuaternion(q), unten = oben.clone().applyAxisAngle(achse, ellbogen * GRAD);
  h.armRichtungen(s, oben, unten, achse, null, drall * sg);
  return unten;
}
// Schwerthand: dreht den Unterarm und winkelt das Handgelenk zur Klinge hin ab, bis die Klinge möglichst nach „richtung“
// (Figurraum) zeigt. Grenzen wie bei einer echten Hand: Drehung ±drall, Klinge zwischen „streck“ und 95 Grad zum Unterarm.
function klinge(h, m, richtung, { drall = 72, streck = 26 } = {}) {
  const a = h.rig.arm.r.d2, b = richtung.clone().normalize().applyQuaternion(h.welt('unterarm_r').q.clone().invert()), k = m.klinge;
  const t0 = Math.acos(klemme(k.dot(a), -1, 1)), t = klemme(Math.acos(klemme(b.dot(a), -1, 1)), streck * GRAD, 95 * GRAD);
  const kq = k.clone().addScaledVector(a, -k.dot(a)).normalize(), bq = b.clone().addScaledVector(a, -b.dot(a)), quer = bq.length();
  const dr = Math.atan2(a.dot(new V().crossVectors(kq, bq)), kq.dot(bq)) / GRAD * weich(0.05, 0.35, quer);
  h.setze('hand_r', new Q().setFromAxisAngle(a, klemme(dr, -drall, drall) * GRAD).multiply(new Q().setFromAxisAngle(new V().crossVectors(k, a).normalize(), t0 - t)));
}
const FAUST = { zeige: [62, 82, 48], mittel: [66, 86, 50], ring: [68, 86, 50], klein: [66, 82, 48], daumen: [30, 34, 40] };
const KRALLE = { zeige: [18, 40, 28], mittel: [24, 44, 30], ring: [28, 46, 32], klein: [30, 46, 32], daumen: [6, 14, 20] };
function haende(h, k = 1) {
  h.finger('r', FAUST);
  const o = {}; for (const f in KRALLE) o[f] = KRALLE[f].map(x => x * k); h.finger('l', o);
}
const kiefer = (h, auf) => h.setze('kiefer', drehX(auf));
// Haltung.fuss rollt um den Ballenpunkt am Boden ab, die Zehen drehen aber um ihr Gelenk etwas darüber: Ausgleich, damit die
// Zehen beim Abstoßen genau stehen bleiben (weder vorrutschen noch einsinken)
function fussStellen(h, s, z) {
  const y = h.rig.p['zehen_' + s].y, a = Math.max(0, z.abroll) * GRAD, w = (z.winkel || 0) * GRAD, k = y * Math.sin(a);
  return h.fuss(s, { ...z, x: z.x - Math.sin(w) * k, z: z.z - Math.cos(w) * k, hoch: z.hoch + y * (1 - Math.cos(a)) });
}
// Glatte Kurve mit freien oder vorgegebenen Steigungen: [[t, wert, steigung?], …]
function bahn(ks) {
  const n = ks.length, T = ks.map((k, i) => k[2] ?? (i === 0 || i === n - 1 ? 0 : (ks[i + 1][1] - ks[i - 1][1]) / (ks[i + 1][0] - ks[i - 1][0])));
  return t => {
    let i = 0; while (i < n - 2 && t > ks[i + 1][0]) i++;
    const a = ks[i], b = ks[i + 1], d = b[0] - a[0], u = klemme((t - a[0]) / d), u2 = u * u, u3 = u2 * u;
    return (2 * u3 - 3 * u2 + 1) * a[1] + (u3 - 2 * u2 + u) * d * T[i] + (3 * u2 - 2 * u3) * b[1] + (u3 - u2) * d * T[i + 1];
  };
}

// ------------------------------------------------------------------ Laufen
// Phase 0 = linker Fuß setzt auf, 0,5 = rechter. stand = Anteil der Standphase je Fuß (< 0,5: dazwischen Flug).
const LAUF = {
  laufen: {
    titel: 'Laufen', dauer: 0.58, schritt: 2.80, stand: 0.34, vorn: 0.375, breite: 0.115, winkel: 11, knie: 9,
    hoehe: 0.782, hub: 0.042, seit: 0.022, becken: [19, 9, 6], rumpf: [12, 4, -1], brust: [22, 14, -6], hals: [20, 0, 0], blick: [5, 2, 2],
    heben: 0.30, anfersen: 78, armL: { vor: 1, weit: 34, ab: 24, ellbogen: 34, beugt: 10 }, armR: { vor: -2, weit: 19, ab: 34, ellbogen: 46, beugt: 10, dreh: -18 }, klinge: [-0.60, 0.05, 0.80],
  },
  laufen_2: {
    titel: 'Laufen (schaukelnd)', dauer: 0.64, schritt: 2.55, stand: 0.38, vorn: 0.40, breite: 0.175, winkel: 22, knie: 16,
    hoehe: 0.765, hub: 0.032, seit: 0.060, becken: [16, 7, 9], rumpf: [11, 3, -5], brust: [21, 12, -15], hals: [20, 0, 4], blick: [6, 4, -6],
    heben: 0.22, anfersen: 60, armL: { vor: 8, weit: 28, ab: 36, ellbogen: 32, beugt: 14 }, armR: { vor: 0, weit: 15, ab: 44, ellbogen: 40, beugt: 8, dreh: -24 }, klinge: [-0.80, 0.18, 0.58],
  },
};
const L_BEZUG = 0.86;                                                    // Beinlänge, für die CLIPS (ohne clipsFuer) eingestellt ist
function beinbahn(c, M) {                                                // Schwungphase in Anteilen L, Phase u ab Aufsetzen
  const D = c.stand, zE = c.vorn - M * D, S = 1 - D, u = x => D + S * x, H = c.heben, F = c.anfersen;
  return {
    z: bahn([[D, zE, -M], [u(0.22), zE - 0.045, 0.55], [u(0.5), misch(zE, c.vorn, 0.50)], [u(0.86), c.vorn + 0.085, 0], [1, c.vorn, -M]]),
    hoch: bahn([[D, 0, 0.5], [u(0.30), H, 0.30], [u(0.45), H * 1.0, -0.25], [u(0.80), H * 0.42], [1, 0, -0.35]]),
    abroll: bahn([[0, -7, 60], [D * 0.28, 0, 0], [D * 0.5, 3], [D, 44, 260], [u(0.24), F, 0], [u(0.52), F * 0.62], [u(0.82), -4], [1, -7, 60]]),
    zehen: bahn([[0, 6, 0], [D * 0.3, 0, 0], [D * 0.5, -3], [D, -44, -260], [u(0.27), 12, 0], [u(0.7), 14, 0], [1, 6, 0]]),
  };
}
function laufPose(c, bahnen, MproL, phase, rig, meter) {
  const p = frakt(phase), m = masse(rig), h = new Haltung(rig), S = c.stand / 2;       // S = Mitte des linken Stands
  const M = meter / m.L, bb = bahnen(M);
  // Becken: tief kurz nach dem Aufsetzen, hoch im Flug; Gewicht über dem Standbein
  const y = c.hoehe - c.hub * wog2(p, S + 0.005) - c.hub * 0.18 * Math.cos((p - S) * PI2 * 4);
  const bq = drehung(c.becken[0] + 3 * wog2(p, S), -c.becken[1] * wog(p, 0.0), c.becken[2] * wog(p, S));
  huefte(h, m, [c.seit * wog(p, S), y, 0], bq);
  const st = wog2(p, S + 0.05);                                                          // Stauchung läuft verzögert den Rücken hinauf
  ruecken(h, m, {
    rumpf: [c.rumpf[0] + 3 * st, c.rumpf[1] * wog(p, 0.02), c.rumpf[2] * wog(p, S)],
    brust: [c.brust[0] + 3 * wog2(p, S + 0.08), c.brust[1] * wog(p, 0.04), c.brust[2] * wog(p, S)],
    hals: [c.hals[0] - 4 * wog2(p, S + 0.10), 0, c.hals[2] * wog(p, S + 0.05)],
    blick: [c.blick[0] + 3 * wog2(p, S + 0.14), c.blick[1] * wog(p, 0.1), c.blick[2] * wog(p, S + 0.06)],
  });
  for (const s of SEITEN) {
    const u = s === 'l' ? p : frakt(p + 0.5), sg = vz(s), steht = u <= c.stand;
    const z = steht ? c.vorn - M * u : bb.z(u);
    fussStellen(h, s, {
      x: sg * c.breite * m.L, z: z * m.L, winkel: sg * c.winkel, abroll: bb.abroll(u), hoch: steht ? 0 : Math.max(0, bb.hoch(u)) * m.L, zehen: steht && bb.abroll(u) > 0 ? -bb.abroll(u) : bb.zehen(u),
      knie: v(Math.sin(sg * (c.winkel + c.knie) * GRAD), 0, Math.cos(sg * (c.winkel + c.knie) * GRAD)),
    });
  }
  // Arme pendeln gegengleich, die Unterarme hinken etwas nach
  const a = c.armL, b = c.armR, k = wog(p, 0.02), kv = wog(p, 0.07);
  h.setze('schluessel_l', drehung(0, 5 * k, -3)); h.setze('schluessel_r', drehung(0, 5 * k, 3));
  armHaengt(h, 'l', { vor: a.vor - a.weit * k, ab: a.ab + 3 * st, dreh: 14, ellbogen: a.ellbogen - a.beugt * kv, drall: 10 });
  armHaengt(h, 'r', { vor: b.vor + b.weit * k, ab: b.ab + 3 * st, dreh: b.dreh, ellbogen: b.ellbogen + b.beugt * kv });
  const g = gierung(h.welt('brust').q) * 0.5;
  klinge(h, m, v(...c.klinge).applyQuaternion(drehX(9 * wog(p, 0.12) + 5 * wog2(p, S + 0.12))).applyQuaternion(drehY(g)));
  haende(h, 1 + 0.12 * kv);
  kiefer(h, 7 + 3 * wog2(p, S + 0.1));
  return h.fertig();
}
function lauf(name, rig) {
  const c = LAUF[name], meter = +(c.schritt * (rig ? masse(rig).L : L_BEZUG)).toFixed(4), merk = new Map();
  const bahnen = M => { const k = M.toFixed(5); let b = merk.get(k); if (!b) merk.set(k, b = beinbahn(c, M)); return b; };
  return { name, titel: c.titel, dauer: c.dauer, schleife: true, meterProZyklus: meter, standphase: c.stand,
    ereignisse: [{ name: 'schritt_l', phase: 0 }, { name: 'schritt_r', phase: 0.5 }],
    pose: (phase, opt) => laufPose(c, bahnen, c.schritt, phase, opt.rig, meter) };
}

// ------------------------------------------------------------------ Schlüsselhaltungen
// Eine Haltung in Zahlen; was fehlt, kommt aus der vorigen. Zeiten in Sekunden.
//   hu  Hüftmitte [x, Höhe, z] in Anteilen L (Höhe über dem Knöchel) · be Becken, ru rumpf, br brust, ha hals [neigen, drehen, kippen]
//   bl  Kopf in Figurachsen · sl, sr Schlüsselbeine · l, r Fuß [x, z des Ballens (L), auswärts, abroll, hoch (L)] · kn Knie auswärts [l, r]
//   al, ar Arm: { hand: Handgelenk ab Schulter (Anteil A, Figurachsen), pol: Ellbogenrichtung, kl: Klingenrichtung, dr: Unterarmdrehung }
//   hart: true  Aufprall: Bewegung kommt ungebremst an
//   ki  Kiefer auf · fi Krallen der linken Hand (1 = halb offen)
const STAND = {
  hu: [0, 0.845, 0], be: [20, -14, 0], ru: [12, 2, 0], br: [21, 8, 0], ha: [19, 0, 0], bl: [6, 0, 0], sl: [0, 0, 0], sr: [0, 0, 0],
  l: [0.19, 0.36, 10, 0, 0], r: [-0.23, -0.05, 36, 0, 0], kn: [14, 10],
  al: { hand: [0.34, -0.80, 0.20], pol: [0.85, 0, -0.55], dr: 12 }, ar: { hand: [-0.44, -0.70, 0.24], pol: [-0.75, 0, -0.65], kl: [-0.42, 0.34, 0.84] }, ki: 5, fi: 1,
};
const ZAHLEN = ['hu', 'be', 'ru', 'br', 'ha', 'bl', 'sl', 'sr', 'l', 'r', 'kn'], ARMTEILE = { al: ['oberarm_l', 'unterarm_l', 'hand_l'], ar: ['oberarm_r', 'unterarm_r', 'hand_r'] };
function rumpfStellen(h, m, k) {
  huefte(h, m, k.hu, drehung(...k.be)); ruecken(h, m, { rumpf: k.ru, brust: k.br, hals: k.ha, blick: k.bl });
  h.setze('schluessel_l', drehung(...k.sl)); h.setze('schluessel_r', drehung(...k.sr));
}
function armStellen(h, m, s, a) {
  const P = h.welt('oberarm_' + s).p, q = v(...a.hand).multiplyScalar(m.A).add(P);
  h.arm(s, q, v(...a.pol).normalize(), null, s === 'r' ? 0 : (a.dr || 0) * vz(s));
  if (s === 'r') klinge(h, m, v(...a.kl), a.grenzen);
}
function fuesseStellen(h, m, k) {
  SEITEN.forEach((s, i) => {
    const f = k[s], sg = vz(s), w = sg * (f[2] + k.kn[i]) * GRAD;
    fussStellen(h, s, { x: f[0] * m.L, z: f[1] * m.L, winkel: sg * f[2], abroll: f[3], hoch: f[4] * m.L, knie: v(Math.sin(w), 0, Math.cos(w)) });
  });
}
// Rohwerte aller Schlüssel mit geerbten Angaben
function auffuellen(liste) { const o = []; let vor = STAND; for (const [t, k] of liste) { vor = { ...vor, hart: false, ...k }; o.push([t, vor]); } return o; }
// Wie kurve() aus ik.js, aber mit harten Schlüsseln [zeit, wert, true]: dort kommt die Bewegung mit vollem Schwung an und
// bricht ab (Klinge trifft das Tor, Brust trifft den Boden), statt vorher weich auszulaufen.
function verlauf(ks) {
  const zahl = typeof ks[0][1] === 'number', K = ks.map(k => [k[0], zahl ? [k[1]] : k[1], k[2]]), n = K.length, dim = K[0][1].length, L = [], R = [];
  for (let i = 0; i < n; i++) {
    const l = L[i] = new Array(dim).fill(0), rr = R[i] = new Array(dim).fill(0); if (i === 0 || i === n - 1) continue;
    const h0 = K[i][0] - K[i - 1][0], h1 = K[i + 1][0] - K[i][0];
    for (let j = 0; j < dim; j++) {
      const a = (K[i][1][j] - K[i - 1][1][j]) / h0, b = (K[i + 1][1][j] - K[i][1][j]) / h1;
      if (K[i][2]) { l[j] = a * 1.45; rr[j] = b * 1.8; } else l[j] = rr[j] = a * b <= 0 ? 0 : 3 * (h0 + h1) / ((2 * h1 + h0) / a + (h1 + 2 * h0) / b);
    }
  }
  return t => {
    let i = 0; while (i < n - 2 && t > K[i + 1][0]) i++;
    const d = K[i + 1][0] - K[i][0], u = klemme((t - K[i][0]) / d), u2 = u * u, u3 = u2 * u, a = 2 * u3 - 3 * u2 + 1, b = (u3 - 2 * u2 + u) * d, c = 3 * u2 - 2 * u3, e = (u3 - u2) * d, o = new Array(dim);
    for (let j = 0; j < dim; j++) o[j] = a * K[i][1][j] + b * R[i][j] + c * K[i + 1][1][j] + e * L[i + 1][j];
    return zahl ? o[0] : o;
  };
}
const quatKurve = l => { let a = null; const f = verlauf(l.map(([t, q, hart]) => { let w = [q.x, q.y, q.z, q.w]; if (a && w[0] * a[0] + w[1] * a[1] + w[2] * a[2] + w[3] * a[3] < 0) w = w.map(x => -x); a = w; return [t, w, hart]; })); return t => new Q(...f(t)).normalize(); };
// Übersetzt die Schlüssel für ein Rig: Rumpf und Füße als Zahlenverläufe, Arme als Gelenkdrehungen (dadurch schwingen sie in
// Bögen). hinken: Sekunden, um die Ober-, Unterarm und Hand dem Rumpf nachlaufen.
function uebersetze(rig, liste, hinken = [0, 0, 0]) {
  const m = masse(rig), ks = auffuellen(liste), z = {}, a = {};
  for (const n of ZAHLEN) z[n] = verlauf(ks.map(([t, k]) => [t, k[n], k.hart]));
  for (const n of ['ki', 'fi']) z[n] = verlauf(ks.map(([t, k]) => [t, k[n], k.hart]));
  const q = {}; for (const n of [...ARMTEILE.al, ...ARMTEILE.ar]) q[n] = [];
  for (const [t, k] of ks) {
    const h = new Haltung(rig); rumpfStellen(h, m, k); armStellen(h, m, 'l', k.al); armStellen(h, m, 'r', k.ar);
    for (const n in q) q[n].push([t, h.lokal[n], k.hart]);
  }
  for (const g of ['al', 'ar']) ARMTEILE[g].forEach((n, i) => { const f = quatKurve(q[n]); a[n] = t => f(t - hinken[i]); });
  return { m, werte(t) { const k = {}; for (const n in z) k[n] = z[n](t); return k; }, arme(h, t) { for (const n in a) h.setze(n, a[n](t)); } };
}
const merkeJeRig = f => { const w = new WeakMap(); return rig => { let x = w.get(rig); if (!x) w.set(rig, x = f(rig)); return x; }; };
// Clip aus Schlüsselhaltungen. leben(k, t): kleine Zusatzbewegung auf den fertigen Zahlen
function handlung({ name, titel, dauer, schluessel, hinken, ereignisse = [], leben = null, mehr = {} }) {
  const fuer = merkeJeRig(rig => uebersetze(rig, schluessel, hinken));
  return { name, titel, dauer, schleife: false, ereignisse: ereignisse.map(([n, t]) => ({ name: n, phase: +(t / dauer).toFixed(4) })), ...mehr,
    pose(phase, opt) {
      const t = klemme(phase) * dauer, U = fuer(opt.rig), k = U.werte(t), h = new Haltung(opt.rig);
      if (leben) leben(k, t);
      rumpfStellen(h, U.m, k); U.arme(h, t); fuesseStellen(h, U.m, k); haende(h, k.fi); kiefer(h, k.ki);
      return h.fertig();
    } };
}

// ------------------------------------------------------------------ Angriffe auf das Tor
// Hieb von oben: Gewicht auf das hintere Bein, Klinge hinter den Kopf, Stampfer, Hüfte zieht, Schlag, Klinge prallt ab
const ANGRIFF = { name: 'angriff', titel: 'Hieb von oben', dauer: 1.30, hinken: [0, 0.008, 0.020], ereignisse: [['schritt_l', 0.61], ['treffer', 0.685]], schluessel: [
  [0, {}],
  [0.13, { hu: [0.01, 0.80, 0.02], be: [25, -8, 0], br: [27, 12, 0], bl: [10, 0, 0], ar: { hand: [-0.40, -0.74, 0.34], pol: [-0.8, 0, -0.6], kl: [-0.30, 0.10, 0.95] }, al: { hand: [0.38, -0.78, 0.10], pol: [0.85, 0, -0.55], dr: 12 } }],
  [0.40, { hu: [-0.07, 0.90, -0.09], be: [5, -34, 3], ru: [-2, -10, 0], br: [-9, -20, 8], ha: [16, 8, 0], bl: [4, -4, 4], sr: [0, 0, -14], sl: [0, 0, 0], l: [0.18, 0.34, 6, 4, 0.10], kn: [16, 16],
    ar: { hand: [-0.36, 0.60, -0.16], pol: [-0.75, 0.05, 0.65], kl: [0.12, 0.15, -0.98] }, al: { hand: [0.26, -0.10, 0.78], pol: [0.75, -0.65, 0], dr: 10 }, ki: 10, fi: 0.5 }],
  [0.52, { hu: [-0.05, 0.915, -0.03], be: [4, -28, 3], br: [-13, -26, 9], bl: [2, -2, 4], l: [0.18, 0.46, 6, -4, 0.13], ar: { hand: [-0.34, 0.64, -0.20], pol: [-0.75, 0.10, 0.65], kl: [0.12, -0.25, -0.96] }, al: { hand: [0.24, 0.00, 0.80], pol: [0.75, -0.65, 0], dr: 10 }, ki: 16 }],
  [0.61, { hu: [0.02, 0.83, 0.13], be: [17, 2, 0], ru: [6, -4, 0], br: [4, -10, 2], ha: [20, 0, 0], bl: [6, 0, 0], sr: [0, 0, -10], l: [0.19, 0.60, 6, 0, 0], r: [-0.23, -0.05, 30, 18, 0],
    ar: { hand: [-0.22, 0.74, 0.32], pol: [-0.75, -0.1, 0.65], kl: [0.05, 0.62, -0.78] }, al: { hand: [0.52, -0.42, 0.30], pol: [0.8, 0, -0.6], dr: 10 }, ki: 26, fi: 1.2 }],
  [0.67, { hart: true, hu: [0.05, 0.775, 0.20], be: [23, 14, -2], ru: [13, 6, 0], br: [21, 16, -5], ha: [18, 0, 0], bl: [12, 0, -3], sr: [0, 0, 4], r: [-0.23, -0.05, 26, 34, 0],
    ar: { hand: [0.03, 0.08, 0.87], pol: [-0.45, -0.88, 0], kl: [0.05, 0.22, 0.97] }, al: { hand: [0.52, -0.52, -0.36], pol: [0.5, 0.2, -0.85], dr: 10 }, ki: 22 }],
  [0.73, { hu: [0.05, 0.750, 0.205], be: [26, 12, -2], br: [24, 12, -5], bl: [16, 0, -3], ar: { hand: [0.01, 0.17, 0.78], pol: [-0.50, -0.86, 0], kl: [0.05, 0.78, 0.62] }, al: { hand: [0.52, -0.56, -0.30], pol: [0.5, 0.2, -0.85], dr: 10 }, ki: 10 }],
  [0.82, { hu: [0.05, 0.765, 0.19], be: [25, 12, -2], br: [23, 14, -5], bl: [10, 0, -3], ar: { hand: [0.01, 0.00, 0.80], pol: [-0.55, -0.82, 0], kl: [0.05, 0.50, 0.86] } }],
  [1.00, { hu: [0.03, 0.800, 0.12], be: [23, 0, 0], ru: [12, 2, 0], br: [22, 8, -2], ha: [19, 0, 0], bl: [7, 0, 0], sr: [0, 0, 0], l: [0.19, 0.60, 8, 6, 0], r: [-0.23, -0.05, 32, 10, 0],
    ar: { hand: [-0.26, -0.50, 0.55], pol: [-0.85, -0.2, -0.4], kl: [-0.20, 0.30, 0.93] }, al: { hand: [0.42, -0.76, -0.02], pol: [0.7, 0, -0.7], dr: 12 }, ki: 7, fi: 1 }],
  [1.13, { hu: [0, 0.825, 0.03], be: [22, -10, 0], l: [0.19, 0.46, 10, 8, 0.06], r: [-0.23, -0.05, 35, 0, 0], ar: { hand: [-0.40, -0.68, 0.34], pol: [-0.8, 0, -0.6], kl: [-0.38, 0.30, 0.87] } }],
  [1.30, { ...STAND }],
] };
// Rundhieb von rechts: tief zusammengedreht, Ausfallschritt mit rechts, Klinge kommt waagerecht ins Tor
const ANGRIFF_2 = { name: 'angriff_2', titel: 'Rundhieb', dauer: 1.35, hinken: [0, 0.010, 0.024], ereignisse: [['schritt_r', 0.63], ['treffer', 0.708]], schluessel: [
  [0, {}],
  [0.12, { hu: [0.02, 0.81, 0.02], be: [22, -4, 0], br: [22, 16, 0], ar: { hand: [-0.30, -0.70, 0.42], pol: [-0.85, 0, -0.5], kl: [-0.10, 0.20, 0.97] } }],
  [0.42, { hu: [-0.10, 0.775, -0.07], be: [20, -46, -3], ru: [10, -16, 0], br: [16, -30, 6], ha: [14, 24, 0], bl: [6, 8, 4], sr: [0, -14, 0], sl: [0, -10, 0], l: [0.19, 0.36, 4, 12, 0], r: [-0.23, -0.05, 44, 0, 0], kn: [6, 16],
    ar: { hand: [-0.62, 0.06, -0.56], pol: [-0.2, -0.75, -0.6], kl: [-0.10, 0.80, -0.60] }, al: { hand: [-0.42, -0.34, 0.56], pol: [0.5, -0.8, 0.3], dr: 20 }, ki: 10, fi: 0.6 }],
  [0.54, { hu: [-0.05, 0.785, 0.02], be: [20, -36, -3], br: [15, -38, 7], bl: [6, 4, 4], r: [-0.22, 0.06, 40, 30, 0.02], ar: { hand: [-0.60, 0.06, -0.62], pol: [-0.2, -0.8, -0.55], kl: [0.10, 0.62, -0.78] }, ki: 18 }],
  [0.63, { hu: [0.0, 0.775, 0.20], be: [20, -4, 0], ru: [10, -8, 0], br: [18, -16, 2], ha: [16, 6, 0], bl: [6, 0, 0], sr: [0, -4, 0], l: [0.19, 0.36, 8, 24, 0], r: [-0.21, 0.70, 14, -6, 0], kn: [8, 10],
    ar: { hand: [-0.88, 0.02, 0.10], pol: [-0.1, -0.75, -0.65], kl: [-0.72, 0.35, -0.60] }, al: { hand: [0.30, -0.40, 0.50], pol: [0.8, -0.4, -0.3], dr: 14 }, ki: 26, fi: 1.2 }],
  [0.69, { hart: true, hu: [0.01, 0.745, 0.27], be: [22, 24, 2], ru: [11, 10, 0], br: [20, 22, -4], ha: [16, -8, 0], bl: [9, 4, -3], sr: [0, 12, 0], sl: [0, 6, 0], r: [-0.21, 0.70, 12, 0, 0], l: [0.19, 0.36, 10, 34, 0],
    ar: { hand: [-0.10, 0.00, 0.90], pol: [-0.45, -0.88, -0.1], kl: [-0.22, 0.10, 0.97] }, al: { hand: [0.62, -0.46, -0.36], pol: [0.3, 0.2, -0.9], dr: 10 }, ki: 20 }],
  [0.75, { hu: [0.01, 0.735, 0.275], be: [23, 21, 2], br: [21, 16, -4], bl: [12, 4, -3], ar: { hand: [-0.28, 0.03, 0.83], pol: [-0.45, -0.88, -0.1], kl: [-0.72, 0.28, 0.63] }, al: { hand: [0.62, -0.50, -0.34], pol: [0.3, 0.2, -0.9], dr: 10 }, ki: 9 }],
  [0.85, { hu: [0.01, 0.745, 0.26], be: [23, 20, 2], br: [21, 18, -4], bl: [8, 2, -2], ar: { hand: [-0.22, -0.06, 0.82], pol: [-0.5, -0.85, -0.15], kl: [-0.42, 0.22, 0.88] } }],
  [1.02, { hu: [0.0, 0.775, 0.19], be: [23, 2, 0], ru: [12, 2, 0], br: [21, 12, 0], ha: [18, 0, 0], bl: [6, 0, 0], sr: [0, 0, 0], sl: [0, 0, 0], r: [-0.21, 0.70, 20, 8, 0], l: [0.19, 0.36, 10, 12, 0], kn: [12, 10],
    ar: { hand: [-0.36, -0.52, 0.50], pol: [-0.8, 0, -0.55], kl: [-0.30, 0.30, 0.91] }, al: { hand: [0.40, -0.74, 0.04], pol: [0.85, 0, -0.55], dr: 12 }, ki: 6, fi: 1 }],
  [1.18, { hu: [0.01, 0.81, 0.06], be: [21, -10, 0], r: [-0.23, 0.26, 32, 14, 0.07], l: [0.19, 0.36, 10, 0, 0], ar: { hand: [-0.42, -0.68, 0.32], pol: [-0.75, 0, -0.65], kl: [-0.40, 0.32, 0.86] } }],
  [1.35, { ...STAND }],
] };
// Brüllen: zusammenziehen, aufbäumen, Kopf schiebt sich im Schrei nach vorn, Zittern durch den ganzen Oberkörper
const BRUELLEN = { name: 'bruellen', titel: 'Brüllen', dauer: 1.90, hinken: [0, 0.02, 0.04], ereignisse: [['schritt_l', 0.52], ['bruellen', 0.56]], schluessel: [
  [0, {}],
  [0.34, { hu: [-0.01, 0.775, -0.03], be: [27, -6, 0], ru: [17, 0, 0], br: [33, 4, 0], ha: [6, 0, 0], bl: [30, 0, 0], sl: [0, 0, 6], sr: [0, 0, -6], l: [0.19, 0.36, 10, 6, 0.0],
    al: { hand: [0.02, -0.62, 0.52], pol: [0.9, -0.2, 0.1], dr: 20 }, ar: { hand: [-0.12, -0.66, 0.50], pol: [-0.9, -0.2, 0.1], kl: [0.10, 0.10, 0.98] }, ki: 0, fi: 1.6 }],
  [0.44, { hu: [-0.02, 0.80, -0.04], be: [20, -4, 0], ru: [8, 0, 0], br: [14, 2, 0], bl: [12, 0, 0], l: [0.23, 0.42, 14, 0, 0.09], ki: 8 }],
  [0.60, { hu: [0.02, 0.795, 0.06], be: [11, -4, 0], ru: [-8, 0, 0], br: [-15, 2, 0], ha: [32, 0, 0], bl: [-15, 0, 0], sl: [0, -10, 10], sr: [0, 10, -10], l: [0.27, 0.46, 20, 0, 0], kn: [18, 16],
    al: { hand: [0.76, -0.30, -0.04], pol: [0.15, -0.75, -0.65], dr: -20 }, ar: { hand: [-0.76, -0.24, 0.0], pol: [-0.15, -0.75, -0.65], kl: [-0.42, 0.90, 0.10] }, ki: 38, fi: 0.5 }],
  [0.85, { hu: [0.02, 0.780, 0.09], be: [14, -4, 0], ru: [-5, 0, 0], br: [-9, 2, 0], ha: [40, 0, 0], bl: [-13, 0, 0], al: { hand: [0.78, -0.22, -0.02], pol: [0.15, -0.8, -0.6], dr: -24 }, ar: { hand: [-0.78, -0.14, 0.02], pol: [-0.15, -0.8, -0.6], kl: [-0.50, 0.86, 0.02] }, ki: 37, fi: 0.8 }],
  [1.25, { hu: [0.02, 0.775, 0.12], be: [19, -5, 0], ru: [3, 0, 0], br: [4, 2, 0], ha: [40, 0, 0], bl: [-4, 0, 0], al: { hand: [0.76, -0.40, 0.08], pol: [0.2, -0.6, -0.75], dr: -14 }, ar: { hand: [-0.78, -0.32, 0.10], pol: [-0.2, -0.6, -0.75], kl: [-0.58, 0.74, 0.34] }, ki: 32, fi: 1.0 }],
  [1.52, { hu: [0.01, 0.815, 0.06], be: [21, -10, 0], ru: [12, 0, 0], br: [21, 6, 0], ha: [22, 0, 0], bl: [9, 0, 0], sl: [0, 0, 0], sr: [0, 0, 0], l: [0.23, 0.41, 14, 5, 0.05], kn: [14, 12], al: { hand: [0.44, -0.76, 0.18], pol: [0.85, 0, -0.55], dr: 5 }, ar: { hand: [-0.52, -0.66, 0.24], pol: [-0.75, 0, -0.65], kl: [-0.48, 0.36, 0.80] }, ki: 9, fi: 1 }],
  [1.90, { ...STAND }],
], leben(k, t) {
  const a = weich(0.52, 0.66, t) * (1 - weich(1.15, 1.45, t)), z = f => Math.sin(t * f * PI2);
  k.br = [k.br[0] + 1.1 * a * z(8), k.br[1] + 2.2 * a * z(3.1), k.br[2] + 0.8 * a * z(6.7)];
  k.bl = [k.bl[0] + 1.6 * a * z(8.3), k.bl[1] + 7 * a * z(3.1), k.bl[2] + 4 * a * z(4.3)];
  k.ki += 2.5 * a * z(9);
} };

// ------------------------------------------------------------------ Stehen: unruhig, schnaufend
const ST = 3.2, stehKurven = {
  luft: kurve([[0, 0], [0.18, 1], [0.24, 1], [0.34, 0.15], [0.5, 0], [0.68, 0.85], [0.73, 0.85], [0.82, 0.1]], 1),       // 1 = eingeatmet
  hauch: kurve([[0, 0.2], [0.18, 0], [0.24, 0], [0.30, 1], [0.42, 0.3], [0.68, 0], [0.73, 0], [0.79, 1], [0.90, 0.4]], 1),
  last: kurve([[0, -1], [0.36, 1], [0.60, 0.8], [0.90, -1]], 1),                                                            // Gewicht rechts/links
  schau: kurve([[0, 0], [0.10, 0], [0.16, 22], [0.33, 24], [0.40, 2], [0.56, 0], [0.62, -26], [0.80, -22], [0.88, 0]], 1),
  zuck: kurve([[0, 0], [0.42, 0], [0.46, 1], [0.52, 0.2], [0.57, 0.8], [0.66, 0]], 1),
};
const merkStehen = merkeJeRig(rig => uebersetze(rig, [[0, {}], [1, { ar: { hand: [-0.46, -0.64, 0.30], pol: [-0.8, 0.1, -0.6], kl: [-0.62, 0.58, 0.53] }, al: { hand: [0.37, -0.74, 0.26], pol: [0.9, 0.1, -0.45], dr: 24 } }]]));
const STEHEN = { name: 'stehen', titel: 'Stehen', dauer: ST, schleife: true, ereignisse: [{ name: 'schnaufen', phase: 0.27 }, { name: 'schnaufen', phase: 0.76 }],
  pose(phase, opt) {
    const p = frakt(phase), S = stehKurven, U = merkStehen(opt.rig), k = { ...U.werte(0) }, h = new Haltung(opt.rig);
    const l = S.luft(p), l2 = S.luft(frakt(p - 0.03)), g = S.last(p), g2 = S.last(frakt(p - 0.05)), s = S.schau(p), s2 = S.schau(frakt(p - 0.035)), z = S.zuck(p);
    k.hu = [0.045 * g, k.hu[1] + 0.012 * l - 0.010 * (1 - Math.abs(g)), k.hu[2] + 0.01 * g2];
    k.be = [k.be[0] - 1 * l, k.be[1] + 3 * g, 3 * g];
    k.ru = [k.ru[0] - 2 * l, k.ru[1] + 0.12 * s2, -1.5 * g2]; k.br = [k.br[0] - 5 * l2, k.br[1] + 0.22 * s2, -2.5 * g2];
    k.ha = [k.ha[0] + 3 * l2, 0.2 * s, 0]; k.bl = [k.bl[0] - 3 * l2 + 2 * (1 - l), s, -0.10 * s2 + 1.5 * g2];
    k.sl = [0, -3 * l2, 5 * l2]; k.sr = [0, 3 * l2, -5 * l2];
    k.r = [k.r[0], k.r[1], k.r[2], 7 * weich(0.2, 1, g), 0];
    rumpfStellen(h, U.m, k); U.arme(h, klemme(0.22 * l2 + 0.75 * z)); fuesseStellen(h, U.m, k);
    haende(h, 1 + 0.35 * z - 0.2 * l); kiefer(h, 4 + 8 * S.hauch(p));
    return h.fertig();
  } };

// ------------------------------------------------------------------ Auflagepunkte (für alles, was am Boden liegt)
// Je Knochen einige äußerste Punkte des Körpers in der Ruhepose. messeHuelle(satz) holt sie aus dem Netz (einmal je Bausatz,
// samt Kleidung und Waffe); ohne Messung wird eine grobe Hülle aus Kugeln um die Gelenke benutzt.
const RICHTUNGEN = Array.from({ length: 40 }, (_, i) => { const y = 1 - (i + 0.5) / 20, r = Math.sqrt(1 - y * y), a = i * 2.399963; return new V(r * Math.cos(a), y, r * Math.sin(a)); });
const GRUPPE = n => /^becken/.test(n) ? 'becken' : /^huefte/.test(n) ? 'huefte' : /^rumpf/.test(n) ? 'rumpf' : /^(brust|schluessel)/.test(n) ? 'brust' : /^(schulter|oberarm0)/.test(n) ? 'schulter' : /^hals/.test(n) ? 'hals' : /^(kopf|kiefer|auge)/.test(n) ? 'kopf'
  : /^(oberschenkel|knie)/.test(n) ? 'oberschenkel' : /^unterschenkel/.test(n) ? 'unterschenkel' : /^(fuss|zehen)/.test(n) ? 'fuss'
    : /^(oberarm|ellbogen)/.test(n) ? 'oberarm' : /^(unterarm|handgelenk)/.test(n) ? 'unterarm' : /^(hand|finger|daumen)/.test(n) ? 'hand' : null;
const RUMPFGRUPPEN = ['becken', 'rumpf', 'brust', 'hals', 'huefte_l', 'huefte_r', 'schulter_l', 'schulter_r'];
const gruppeVon = n => { const g = GRUPPE(n); return g && (/^(becken|rumpf|brust|hals|kopf)$/.test(g) ? g : g + n.slice(-2)); };
export function messeHuelle(satz) {
  const je = {}, namen = satz.knochen.map(k => k.name), helfer = Object.fromEntries((satz.hilfe || []).map(h => [h[0], h]));
  const p = new V();
  for (const { geo } of satz.netze) {
    const P = geo.attributes.position, I = geo.attributes.skinIndex, W = geo.attributes.skinWeight;
    for (let i = 0; i < P.count; i++) {
      let b = I.getX(i), w = W.getX(i); for (const [j, x] of [[I.getY(i), W.getY(i)], [I.getZ(i), W.getZ(i)], [I.getW(i), W.getW(i)]]) if (x > w) { w = x; b = j; }
      const n = namen[b]; if (w < 0.5 || !gruppeVon(n)) continue;
      p.fromBufferAttribute(P, i); const e = je[n] ||= RICHTUNGEN.map(() => [-9, null]);
      for (let k = 0; k < RICHTUNGEN.length; k++) { const d = p.dot(RICHTUNGEN[k]); if (d > e[k][0]) e[k] = [d, p.clone()]; }
    }
  }
  const H = {};
  for (const n in je) {
    const l = []; for (const [, q] of je[n]) if (!l.some(x => x.distanceToSquared(q) < 1e-5)) l.push(q);
    (H[gruppeVon(n)] ||= []).push({ knochen: n, hilfe: helfer[n] || null, punkte: l });
  }
  satz.rig.huelle = H; return H;
}
function huelle(rig) {
  if (rig.huelle && !rig.huelle._schwert) { schwertDazu(rig, rig.huelle); return rig.huelle; }
  if (rig.huelle) return rig.huelle;
  const H = {}, m = masse(rig), p = rig.p, um = (n, a, r, g = gruppeVon(n)) => { let e = (H[g] ||= []).find(x => x.knochen === n); if (!e) H[g].push(e = { knochen: n, hilfe: null, punkte: [] }); for (const d of RICHTUNGEN) e.punkte.push(a.clone().addScaledVector(d, r * m.L)); };
  um('becken', p.becken, 0.135); um('rumpf', p.rumpf, 0.125); um('brust', p.brust.clone().lerp(p.hals, 0.35), 0.145); um('hals', p.hals, 0.065); um('kopf', p.kopf.clone().add(v(0, 0.07 * m.L, 0.03 * m.L)), 0.125);
  for (const s of SEITEN) {
    um('oberschenkel_' + s, p['unterschenkel_' + s], 0.062); um('unterschenkel_' + s, p['unterschenkel_' + s].clone().lerp(p['fuss_' + s], 0.2), 0.062); um('unterschenkel_' + s, p['fuss_' + s], 0.045);
    um('oberarm_' + s, p['oberarm_' + s], 0.065, 'schulter_' + s); um('oberschenkel_' + s, p['oberschenkel_' + s], 0.11, 'huefte_' + s);
    um('fuss_' + s, rig.ferse[s].clone().setY(0.03 * m.L), 0.03); um('zehen_' + s, rig.ballen[s].clone().setY(0.02 * m.L), 0.02);
    um('oberarm_' + s, p['unterarm_' + s], 0.045); um('unterarm_' + s, p['hand_' + s], 0.032); um('hand_' + s, p['hand_' + s].clone().addScaledVector(m.lang, 0.09 * m.L), 0.04);
  }
  rig.huelle = H; schwertDazu(rig, H); return H;
}
// Gehört noch keine Klinge zum Modell, wird eine gedachte berücksichtigt
function schwertDazu(rig, H) {
  const m = masse(rig), quer = new V().crossVectors(m.klinge, m.lang).normalize(), vor = new V().crossVectors(quer, m.klinge), l = [];
  Object.defineProperty(H, '_schwert', { value: true, enumerable: false });
  if ((H.hand_r || []).some(e => e.punkte.some(q => q.distanceTo(rig.p.hand_r) > 0.32 * m.A / 0.45))) return;
  for (const y of [-0.09, 0.07, m.klingenlaenge]) for (const x of [-0.026, 0.026]) l.push(m.griff.clone().addScaledVector(m.klinge, y).addScaledVector(vor, x));
  (H.hand_r ||= []).push({ knochen: 'hand_r', hilfe: null, punkte: l });
}
// tiefster Punkt der genannten Gruppen: { y, ort }. gelenk, ab: nur Punkte, die weiter als „ab“ vom Gelenk entfernt sind
const _w = new V();
function tiefster(h, H, gruppen, gelenk = null, ab = 0) {
  let y = 1e9, ort = null;
  for (const g of gruppen) for (const { knochen, hilfe, punkte } of H[g] || []) {
    let lage, ruhe;
    if (hilfe) { const E = h.welt(hilfe[1]), pr = h.rig.p[hilfe[1]]; lage = { p: hilfe[2].clone().sub(pr).applyQuaternion(E.q).add(E.p), q: E.q.clone().multiply(hilfe[3](n => h.lokal[n] || new Q())) }; ruhe = hilfe[2]; }
    else { lage = h.welt(knochen); ruhe = h.rig.p[knochen]; }
    for (const p of punkte) { _w.copy(p).sub(ruhe).applyQuaternion(lage.q); if (_w.y + lage.p.y < y) { _w.add(lage.p); if (gelenk && _w.distanceTo(gelenk) < ab) continue; y = _w.y; ort = _w.clone(); } }
  }
  return { y, ort };
}
// Dreht einen Knochen um sein Gelenk, bis die Gruppen den Boden nicht mehr durchstoßen. liegen = 1: was schon nah am Boden
// ist, legt sich genau darauf (weiter entfernte Glieder werden nicht herangezogen).
const HEBEL = { rumpf: 0.18, kopf: 0.05, oberschenkel: 0.28, unterschenkel: 0.20, oberarm: 0.16, unterarm: 0.16, hand: 0.04 };
function auflegen(h, H, knochen, gruppen, liegen = 0, grenze = 50) {
  let summe = 0, ziel = null; const ab = HEBEL[knochen.replace(/_[lr]$/, '')] * masse(h.rig).L;       // gelenknahe Punkte haben keinen Hebel
  for (let i = 0; i < 6; i++) {
    const { y, ort } = tiefster(h, H, gruppen, h.welt(knochen).p, ab); if (!ort) return;
    if (ziel === null) { if (y >= 0 && liegen <= 0) return; ziel = y <= 0 ? 0 : y * (1 - liegen * (1 - weich(0.04, 0.22, y))); }
    if (Math.abs(y - ziel) < 2e-4) return;
    const w = h.welt(knochen), r = ort.sub(w.p), l = r.length(), rh = Math.hypot(r.x, r.z); if (rh < 0.015) return;
    let d = Math.asin(klemme((ziel - w.p.y) / l, -1, 1)) - Math.atan2(r.y, rh);
    d = klemme(summe + d, -grenze * GRAD, grenze * GRAD) - summe; summe += d; if (Math.abs(d) < 1e-5) return;
    h.setzeWelt(knochen, new Q().setFromAxisAngle(new V(-r.z / rh, 0, r.x / rh), d).multiply(w.q));
  }
}
// Klinge sinkt um das Handgelenk auf den Boden (g = 0…1)
function klingeFlach(h, m, g) {
  if (g <= 0) return;
  const w = h.welt('hand_r'), griff = h.punkt('hand_r', m.griff), b = m.klinge.clone().applyQuaternion(w.q), rh = Math.hypot(b.x, b.z); if (rh < 0.05) return;
  const ist = Math.atan2(b.y, rh), soll = Math.asin(klemme((0.008 - griff.y) / m.klingenlaenge, -0.5, 0.5));
  h.setzeWelt('hand_r', new Q().setFromAxisAngle(new V(-b.z / rh, 0, b.x / rh), klemme(soll - ist, -75 * GRAD, 75 * GRAD) * g).multiply(w.q));
}

// ------------------------------------------------------------------ Tod
// Zusätzliche Angaben je Schlüssel: ko Kopf gegenüber dem Hals · be auch mit 4. Wert (Rollen um die Längsachse)
//   Bein entweder l/r (Fuß am Boden, z ab Körperursprung; 'fest' = bleibt an der alten Stelle stehen)
//   oder bl_l/bl_r: [Hüfte beugen, spreizen, auswärts drehen, Knie, Fuß strecken] (Bein hängt am Becken)
//   au: Auflage 0…1 [Rumpf, Knie, Glieder] · ob: Oberarme legen sich mit auf den Boden
const TODSTART = { ...STAND, au: [0, 0, 0], ob: 0, ko: [-66, 0, 0], bl_l: null, bl_r: null };
function beinWinkel(h, s, [beuge, spreiz, aus, knie, fuss]) {
  const sg = vz(s), R = h.rig, B = R.bein[s];
  // Ruhepose → Bein gerade unter der Hüfte, dann Winkel
  const q = drehX(-beuge).multiply(drehZ(spreiz * sg)).multiply(drehY(aus * sg)), E = h.welt('becken').q;
  const oben = v(0, -1, 0).applyQuaternion(q), achse = v(1, 0, 0).applyQuaternion(q), unten = oben.clone().applyAxisAngle(achse, knie * GRAD);
  for (const r of [oben, unten, achse]) r.applyQuaternion(E);
  h.setzeWelt('oberschenkel_' + s, paarDrehung(B.d1, B.achse, oben, achse)); h.setzeWelt('unterschenkel_' + s, paarDrehung(B.d2, B.achse, unten, achse));
  const grund = paarDrehung(v(0, -1, 0), v(1, 0, 0), unten, achse);                    // Fuß rechtwinklig zum Unterschenkel
  h.setzeWelt('fuss_' + s, grund.multiply(drehX(fuss))); h.setze('zehen_' + s, drehX(fuss > 20 ? 8 : 0));
}
const STAND_BIS = 0.9;                                                   // m/s: langsamer gilt als stehend
const beckenQ = b => drehung(b[0], b[1], b[2]).multiply(drehY(b[3] || 0));
function tod({ name, titel, dauer, schluessel, imStand, hinken = [0, 0.02, 0.04], brems, faellt, laufphase, ereignisse }) {
  // Weg je m/s: erst ungebremst, dann bis zum Stillstand
  const [t1, t2] = brems, weg = t => { if (t < t1) return t; const x = klemme((t - t1) / (t2 - t1)); return t1 + (t2 - t1) * (x - x * x * x + x * x * x * x / 2); };
  // Zwei Fassungen: aus dem Lauf heraus und aus dem Stand (vor dem Tor), sie unterscheiden sich nur in den ersten Schlüsseln
  const baue = liste => merkeJeRig(rig => {
    const m = masse(rig), H = huelle(rig), ks = []; let vor = TODSTART;
    for (const [t, k0] of liste) { const k = { ...vor, hart: false, ...k0 }; for (const s of SEITEN) { if (k0[s]) k['bl_' + s] = null; if (k0['bl_' + s]) k[s] = null; } ks.push([t, k]); vor = k; }
    const Z = {}; for (const n of ['hu', 'ru', 'br', 'ha', 'ko', 'sl', 'sr', 'kn', 'au', 'ob', 'ki', 'fi']) Z[n] = verlauf(ks.map(([t, k]) => [t, k[n], k.hart]));
    const be = quatKurve(ks.map(([t, k]) => [t, beckenQ(k.be), k.hart]));
    // Fußziele: letzte bekannte Angabe weiterführen, damit der Übergang ins freie Bein sauber bleibt
    const fuss = {}, ik = {};
    for (const s of SEITEN) {
      let f = null, anker = 0; const a = [], w = [];
      for (const [t, k] of ks) { const x = k[s]; w.push([t, x ? 1 : 0]); if (x && x !== f) { if (x[5] !== 'fest') anker = weg(t); f = x; } a.push([t, [...f.slice(0, 5), anker]]); }
      fuss[s] = kurve(a); ik[s] = kurve(w);
    }
    const q = {}, stellen = (h, k, b) => { huefte(h, m, k.hu, b); koerper(h, k); };
    const koerper = (h, k) => { h.setze('rumpf', drehung(k.ru[0] - m.vor[0], k.ru[1], k.ru[2])); h.setze('brust', drehung(k.br[0] - m.vor[1], k.br[1], k.br[2])); h.setze('hals', drehung(k.ha[0] - m.vor[2], k.ha[1], k.ha[2])); h.setze('kopf', drehung(k.ko[0], k.ko[1], k.ko[2])); h.setze('schluessel_l', drehung(...k.sl)); h.setze('schluessel_r', drehung(...k.sr)); };
    for (const [t, k] of ks) {
      const h = new Haltung(rig); stellen(h, k, beckenQ(k.be)); armStellen(h, m, 'l', k.al); armStellen(h, m, 'r', k.ar);
      for (const s of SEITEN) if (k['bl_' + s]) beinWinkel(h, s, k['bl_' + s]);
      for (const n in h.lokal) if (/arm|hand|schenkel|fuss|zehen/.test(n)) (q[n] ||= []).push([t, h.lokal[n], k.hart]);
    }
    const Qk = {}; for (const n in q) { const f = q[n].length > 1 ? quatKurve(q[n]) : () => q[n][0][1].clone(), v0 = /oberarm/.test(n) ? 0 : /unterarm/.test(n) ? 1 : /hand/.test(n) ? 2 : -1; Qk[n] = v0 < 0 ? f : t => f(t - hinken[v0]); }
    return { m, H, Z, be, fuss, ik, Qk, stellen };
  });
  const ausLauf = baue(schluessel), ausStand = baue(schluessel.map((k, i) => imStand[i] ? [k[0], { ...k[1], ...imStand[i] }] : k));
  return { name, titel, dauer, schleife: false, faellt, laufphase, wegJeTempo: weg(dauer), ereignisse: ereignisse.map(([n, t]) => ({ name: n, phase: +(t / dauer).toFixed(4) })),
    pose(phase, opt) {
      const tempo = opt.tempo ?? 3, t = klemme(phase) * dauer, U = (tempo < STAND_BIS ? ausStand : ausLauf)(opt.rig), { m, H } = U, k = {}, h = new Haltung(opt.rig);
      for (const n in U.Z) k[n] = U.Z[n](t);
      U.stellen(h, k, U.be(t));
      const beine = ['l', 'r'], w = { l: U.ik.l(t), r: U.ik.r(t) }, d = weg(t);
      const freiesBein = s => { for (const n of ['oberschenkel_', 'unterschenkel_', 'fuss_', 'zehen_']) h.setze(n + s, U.Qk[n + s](t)); };
      for (const s of beine) if (w[s] < 1) freiesBein(s);
      for (const s of SEITEN) for (const n of ['oberarm_', 'unterarm_', 'hand_']) h.setze(n + s, U.Qk[n + s](t));
      // 1. Höhe: Rumpf (und beim Knien die Oberschenkel) nie im Boden, im Liegen genau darauf
      const yR = tiefster(h, H, RUMPFGRUPPEN).y, y0 = h.wurzel.y;
      let dy = Math.max(misch(-9, -yR, k.au[0] > 0 ? 1 : 0), -yR); dy = misch(Math.max(0, dy), dy, k.au[0]);
      if (k.au[1] > 0) { const yK = tiefster(h, H, beine.filter(s => w[s] < 0.5).map(s => 'oberschenkel_' + s)).y; if (yK < 9) dy = Math.max(dy, misch(dy, -yK, k.au[1])); }
      h.versetze(h.wurzel.x, y0 + dy, h.wurzel.z);
      // 2. Brustkorb und Kopf legen sich auf
      if (k.au[0] > 0) auflegen(h, H, 'rumpf', ['brust', 'schulter_l', 'schulter_r'], k.au[0], 22);
      auflegen(h, H, 'kopf', ['kopf'], k.au[2], 45);
      // 3. Beine: Fuß am Boden (IK), frei, oder Übergang
      const fuesse = {};
      for (const s of beine) {
        if (w[s] <= 0) continue;
        const f = U.fuss[s](t), sg = vz(s), g = sg * (f[2] + k.kn[s === 'l' ? 0 : 1]) * GRAD, frei = {};
        if (w[s] < 1) for (const n of ['oberschenkel_', 'unterschenkel_', 'fuss_', 'zehen_']) frei[n] = h.lokal[n + s];
        const ziel = { x: f[0] * m.L, z: f[1] * m.L + (f[5] - d) * tempo, winkel: sg * f[2], abroll: f[3], hoch: Math.max(0, f[4]) * m.L, knie: v(Math.sin(g), 0, Math.cos(g)) };
        fussStellen(h, s, ziel);
        // Reicht das Bein nicht mehr bis zum Standfuß, wird er mitgeschleift (weiche Grenze, das Knie schnappt nicht durch)
        const P = h.welt('oberschenkel_' + s).p, K = h.extra.fuesse[s].p, x = K.x - P.x, z = K.z - P.z, weit = Math.hypot(x, z);
        const max = Math.sqrt(Math.max(0.01, (0.975 * m.L) ** 2 - (P.y - K.y) ** 2)), rand = 0.12 * m.L;
        if (weit > max - rand) { const n = max - rand * Math.exp(-(weit - max + rand) / rand); ziel.x += x * (n / weit - 1); ziel.z += z * (n / weit - 1); fussStellen(h, s, ziel); }
        fuesse[s] = h.extra.fuesse[s];
        if (w[s] < 1) for (const n in frei) h.setze(n + s, frei[n].clone().slerp(h.lokal[n + s], weich(0, 1, w[s])));
      }
      delete h.extra.fuesse;
      for (const s of beine) if (w[s] < 1) {
        auflegen(h, H, 'oberschenkel_' + s, ['oberschenkel_' + s], k.au[2]);
        auflegen(h, H, 'unterschenkel_' + s, ['unterschenkel_' + s, 'fuss_' + s], k.au[2]);
      }
      // 4. Arme und Klinge
      haende(h, k.fi); kiefer(h, k.ki);
      for (const s of SEITEN) {
        auflegen(h, H, 'oberarm_' + s, ['oberarm_' + s], k.au[2] * (k.ob || 0), 80); auflegen(h, H, 'unterarm_' + s, ['unterarm_' + s], 0, 80);
        if (s === 'r') klingeFlach(h, m, k.au[2]);
        auflegen(h, H, 'unterarm_' + s, ['unterarm_' + s, 'hand_' + s], k.au[2], 80); auflegen(h, H, 'hand_' + s, ['hand_' + s], 0, 80);
        if (s === 'r' && k.au[2] > 0) { klingeFlach(h, m, k.au[2]); auflegen(h, H, 'hand_r', ['hand_r'], 0, 40); }
      }
      h.versetze(h.wurzel.x, h.wurzel.y, h.wurzel.z + d * tempo);
      if (w.l === 1 && w.r === 1) for (const s of beine) { fuesse[s].p.z += d * tempo; h.extra.fuesse = fuesse; }
      return h.fertig();
    } };
}
// Beckenschlüssel hu[2] in den ersten 0,5 s nur wenig ändern: Der Weg kommt aus tempo·weg(t), sonst stockt das Becken und schießt nach.
// Im Lauf getroffen: Standbein knickt ein, Fußspitze bleibt hängen, Sturz auf Knie und Brust, Rutschen, Beine schlagen nach
const TOD_1 = { name: 'tod_1', titel: 'Tod – Sturz nach vorn', dauer: 1.55, faellt: 1, laufphase: 0, brems: [0.04, 0.94], ereignisse: [['knie', 0.38], ['aufprall', 0.56]], schluessel: [
  [0, { hu: [0.02, 0.80, 0], be: [20, -9, 2], ru: [12, 4, 0], br: [22, 14, -4], ha: [20, 0, 0], ko: [-68, 0, 0], l: [0.115, 0.375, 11, -5, 0], r: [-0.115, -0.60, 11, 62, 0.22], kn: [9, 9],
    al: { hand: [0.36, -0.72, -0.40], pol: [0.4, 0, -0.9], dr: 10 }, ar: { hand: [-0.44, -0.66, 0.42], pol: [-0.75, 0, -0.65], kl: [-0.55, 0.05, 0.83] }, ki: 8, fi: 0.7 }],
  [0.10, { hu: [0.03, 0.745, 0.008], be: [22, -12, 3], ru: [2, 4, -5], br: [-4, 20, -12], ha: [0, 0, 0], ko: [-26, 10, 8], l: [0.115, 0.375, 11, 0, 0, 'fest'], r: [-0.12, -0.40, 10, 70, 0.20], kn: [4, 6],
    al: { hand: [0.66, -0.10, -0.30], pol: [0.1, -0.5, -0.85], dr: 0 }, ar: { hand: [-0.78, -0.02, 0.06], pol: [-0.1, -0.5, -0.9], kl: [-0.60, 0.70, 0.38] }, ki: 26, fi: 0.3 }],
  [0.24, { hu: [0.02, 0.60, 0.04], be: [34, -6, 2], ru: [12, 0, -2], br: [16, 6, -4], ha: [14, 0, 0], ko: [-52, 6, 2], l: [0.115, 0.375, 11, 26, 0, 'fest'], r: [-0.13, -0.46, 8, 60, 0.03], kn: [0, 2],
    al: { hand: [0.52, 0.00, 0.60], pol: [0.7, -0.7, -0.1], dr: -10 }, ar: { hand: [-0.70, 0.04, 0.46], pol: [-0.6, -0.5, -0.6], kl: [-0.62, 0.55, 0.56] }, ki: 26 }],
  [0.38, { hu: [0.01, 0.40, 0.08], be: [44, 6, 5], ru: [19, 0, -4], br: [22, -4, -4], ha: [14, 0, 0], ko: [-60, 4, 0], bl_l: [44, 8, 6, 92, 42], bl_r: [18, 10, 8, 66, 48], au: [0, 1, 0], ob: 0,
    al: { hand: [0.42, -0.50, 0.66], pol: [0.8, -0.1, -0.6], dr: -20 }, ar: { hand: [-0.60, -0.42, 0.62], pol: [-0.7, 0.1, -0.7], kl: [-0.60, 0.20, 0.78] }, ki: 18, fi: 0.2 }],
  [0.48, { hu: [0, 0.235, 0.10], be: [64, 10, 7, 4], ru: [12, 0, -5], br: [12, -6, -4], ha: [10, 0, 0], ko: [-60, 5, 2], bl_l: [22, 11, 10, 78, 46], bl_r: [6, 10, 10, 70, 50], au: [0, 1, 0],
    al: { hand: [0.60, -0.40, 0.56], pol: [0.8, 0.5, -0.4], dr: -30 }, ar: { hand: [-0.72, -0.34, 0.52], pol: [-0.4, 0.4, -0.9], kl: [-0.30, 0.10, 0.95] }, ki: 14, fi: 0.2 }],
  [0.57, { hart: true, hu: [0, 0.06, 0.12], be: [84, 12, 2, 8], ru: [2, 0, -2], br: [-9, -4, 0], ha: [2, 0, 0], ko: [-36, 8, 4], bl_l: [4, 13, 14, 60, 46], bl_r: [-8, 10, 12, 66, 50], au: [0.6, 0, 0.1], ob: 0,
    al: { hand: [0.70, -0.14, 0.44], pol: [0.7, 0.5, -0.5], dr: -30 }, ar: { hand: [-0.80, -0.14, 0.40], pol: [-0.3, 0.3, -0.95], kl: [-0.10, 0.04, 0.99] }, ki: 6, fi: 0.4 }],
  [0.67, { hu: [0, 0.03, 0.12], be: [88, 13, 0, 11], ru: [-1, 0, 2], br: [-6, 0, 3], ha: [4, 6, 0], ko: [-10, 26, 8], bl_l: [6, 18, 20, 74, 40], bl_r: [-7, 9, 12, 84, 48], au: [1, 0, 0.8], ob: 0.6, ki: 16 }],
  [0.84, { be: [88, 14, 0, 9], br: [-3, 0, 4], ko: [-6, 48, 10], bl_l: [12, 26, 26, 62, 44], bl_r: [-3, 9, 14, 48, 52], au: [1, 0, 1], ob: 1, al: { hand: [0.72, -0.16, 0.30], pol: [0.75, 0.1, -0.65], dr: -30 }, ar: { hand: [-0.80, -0.16, 0.48], pol: [-0.3, 0.1, -0.95], kl: [0.02, 0.0, 1] }, ki: 11 }],
  [0.98, { be: [88, 14, 0, 10], ko: [-4, 56, 10], bl_l: [15, 31, 30, 52, 50], bl_r: [0, 9, 16, 8, 58], ki: 8, fi: 0.6 }],
  [1.10, { bl_l: [16, 33, 32, 50, 52], bl_r: [0, 9, 17, 15, 58], ko: [-3, 60, 10] }],
  [1.24, { be: [88, 14, 0, 11], bl_l: [16, 34, 32, 48, 52], bl_r: [0, 9, 18, 4, 58], ki: 10, fi: 0.75 }],
  [1.55, { ko: [-2, 62, 11], ki: 12, fi: 0.8 }],
], imStand: [
  { hu: STAND.hu, be: STAND.be, ru: STAND.ru, br: STAND.br, ha: STAND.ha, ko: [-66, 6, 0], l: STAND.l, r: STAND.r, kn: STAND.kn, al: STAND.al, ar: STAND.ar },
  { hu: [0.02, 0.80, 0.06], l: [0.19, 0.36, 10, 0, 0, 'fest'], r: [-0.23, -0.05, 34, 14, 0], kn: [12, 10] },
  { hu: [0.02, 0.62, 0.14], l: [0.19, 0.36, 10, 22, 0, 'fest'], r: [-0.22, -0.08, 26, 52, 0], kn: [8, 6] },
] };
// Knie geben nach: Treffer reißt den Oberkörper zurück, ein letzter Schritt, auf die Knie, kippt auf die linke Seite
const TOD_2 = { name: 'tod_2', titel: 'Tod – bricht zusammen', dauer: 1.75, faellt: -1, laufphase: 0.5, brems: [0.06, 0.62], ereignisse: [['schritt_l', 0.30], ['knie', 0.70], ['aufprall', 1.17]], schluessel: [
  [0, { hu: [-0.02, 0.80, 0], be: [20, 9, -2], ru: [12, -4, 0], br: [22, -14, 4], ha: [20, 0, 0], ko: [-68, 0, 0], r: [-0.115, 0.375, 11, -5, 0], l: [0.115, -0.60, 11, 62, 0.22], kn: [9, 9],
    al: { hand: [0.38, -0.66, 0.42], pol: [0.6, 0, -0.8], dr: 10 }, ar: { hand: [-0.52, -0.72, -0.20], pol: [-0.6, 0, -0.8], kl: [-0.65, 0.0, 0.76] }, ki: 8, fi: 0.7 }],
  [0.12, { hu: [-0.02, 0.775, -0.01], be: [8, 4, -2], ru: [-4, -8, 2], br: [-8, -18, 6], ha: [6, 0, 0], ko: [2, -6, 4], r: [-0.115, 0.375, 11, 0, 0, 'fest'], l: [0.13, -0.10, 11, 40, 0.20],
    al: { hand: [0.56, -0.16, 0.56], pol: [0.7, -0.6, -0.2], dr: 0 }, ar: { hand: [-0.72, -0.24, 0.36], pol: [-0.4, -0.3, -0.9], kl: [-0.60, 0.52, 0.60] }, ki: 26, fi: 0.3 }],
  [0.30, { hu: [0.0, 0.745, -0.02], be: [8, -8, 2], ru: [6, -2, 0], br: [12, 0, -2], ha: [18, 0, 0], ko: [2, 0, 0], r: [-0.115, 0.375, 11, 20, 0, 'fest'], l: [0.16, 0.30, 12, 0, 0],
    al: { hand: [0.40, -0.70, 0.36], pol: [0.8, -0.2, -0.5], dr: 5 }, ar: { hand: [-0.60, -0.62, 0.20], pol: [-0.6, 0, -0.8], kl: [-0.70, 0.10, 0.70] }, ki: 16, fi: 0.4 }],
  [0.52, { hu: [0.01, 0.62, 0.0], be: [15, -5, 3], ru: [13, 0, -2], br: [25, 4, -4], ha: [24, 0, 0], ko: [12, 4, 0], l: [0.16, 0.30, 12, 18, 0, 'fest'], r: [-0.14, -0.05, 12, 48, 0], kn: [6, 4],
    al: { hand: [0.24, -0.92, 0.22], pol: [0.8, 0, -0.6], dr: 5 }, ar: { hand: [-0.40, -0.86, 0.12], pol: [-0.8, 0, -0.6], kl: [-0.40, -0.20, 0.88] }, ki: 10, fi: 0.5 }],
  [0.70, { hart: true, hu: [0.02, 0.44, 0.02], be: [12, -2, -2], ru: [17, 0, -3], br: [31, 2, -6], ha: [27, 0, 0], ko: [18, 6, -8], bl_l: [10, 12, 6, 96, 48], bl_r: [4, 12, 8, 92, 48], au: [0, 1, 0], ob: 0,
    al: { hand: [0.20, -0.94, 0.16], pol: [0.9, 0, -0.5], dr: 10 }, ar: { hand: [-0.34, -0.88, 0.14], pol: [-0.9, 0, -0.5], kl: [-0.50, -0.10, 0.86] }, ki: 5, fi: 0.6 }],
  [0.85, { hu: [0.03, 0.455, 0.03], be: [6, 0, -9], ru: [11, 0, -8], br: [21, 0, -12], ha: [22, 0, -4], ko: [10, 4, -14], bl_l: [8, 10, 6, 100, 48], bl_r: [4, 16, 8, 94, 48], au: [0, 1, 0],
    al: { hand: [0.40, -0.86, 0.10], pol: [0.7, 0.2, -0.7], dr: 10 }, ar: { hand: [-0.20, -0.90, 0.24], pol: [-0.9, 0, -0.5], kl: [-0.30, -0.05, 0.95] } }],
  [1.02, { hu: [0.16, 0.30, 0.04], be: [4, 4, -46], ru: [9, 0, -14], br: [17, 0, -14], ha: [16, 0, 0], ko: [4, 6, 2], bl_l: [16, 0, 0, 96, 46], bl_r: [18, 14, 4, 88, 44], au: [0, 0.4, 0],
    al: { hand: [0.80, -0.36, 0.24], pol: [0.2, 0.6, -0.8], dr: 0 }, ar: { hand: [0.02, -0.80, 0.42], pol: [-0.95, 0.2, -0.2], kl: [0.50, 0.10, 0.86] }, ki: 9 }],
  [1.17, { hart: true, hu: [0.30, 0.06, 0.04], be: [4, 6, -82, -4], ru: [6, 0, -4], br: [11, 0, 2], ha: [12, 0, 6], ko: [8, 4, 16], bl_l: [34, -4, 0, 82, 40], bl_r: [30, 4, 0, 74, 40], au: [0.8, 0, 0.3], ob: 0,
    al: { hand: [0.68, -0.02, 0.52], pol: [0.7, 0.1, -0.7], dr: 0 }, ar: { hand: [0.0, -0.52, 0.64], pol: [-0.8, 0.6, 0.0], kl: [0.88, 0.05, 0.46] }, ki: 4 }],
  [1.27, { hu: [0.31, 0.04, 0.04], be: [4, 7, -88, -8], ru: [7, 0, 2], br: [13, 0, 4], ko: [10, 2, -4], bl_l: [40, -6, 0, 78, 40], bl_r: [34, 0, 0, 70, 40], au: [1, 0, 0.9], ob: 0, ki: 14 }],
  [1.45, { be: [4, 8, -89, -13], br: [16, 0, 2], ko: [14, -4, -12], bl_l: [44, -6, 0, 78, 42], bl_r: [36, -8, -4, 60, 42], au: [1, 0, 1], al: { hand: [0.66, -0.04, 0.52], pol: [0.7, 0.1, -0.7], dr: 0 }, ar: { hand: [-0.10, -0.62, 0.64], pol: [-0.8, 0.6, 0.0], kl: [0.86, 0.0, 0.50] }, ki: 9, fi: 0.8 }],
  [1.75, { be: [4, 8, -89, -15], ko: [16, -6, -13], bl_r: [37, -9, -4, 58, 44], ki: 12, fi: 0.85 }],
], imStand: [
  { hu: STAND.hu, be: STAND.be, ru: STAND.ru, br: STAND.br, ha: STAND.ha, ko: [-66, 6, 0], l: STAND.l, r: STAND.r, kn: STAND.kn, al: STAND.al, ar: STAND.ar },
  { hu: [-0.04, 0.80, -0.08], be: [6, -16, -3], ru: [-5, -4, 2], br: [-10, -8, 6], l: [0.19, 0.36, 10, -3, 0, 'fest'], r: [-0.23, -0.05, 36, 0, 0, 'fest'], kn: [16, 12] },
  { hu: [-0.03, 0.74, -0.03], be: [9, -14, 0], l: [0.19, 0.36, 10, 0, 0, 'fest'], r: [-0.23, -0.05, 32, 14, 0, 'fest'], kn: [12, 8] },
  { hu: [0.0, 0.60, 0.05], l: [0.18, 0.34, 11, 24, 0], r: [-0.18, -0.03, 20, 46, 0], kn: [6, 4] },
] };

// ------------------------------------------------------------------ Sammlung
// Abstand Figurmitte → Trefferstelle der Klinge (10 cm vor der Spitze) und deren Höhe, in Modellmetern
function trefferstelle(clip, rig) {
  const m = masse(rig), h = new Haltung(rig), p = clip.pose(clip.ereignisse.find(e => e.name === 'treffer').phase, { rig }); h.lokal = p.knochen; h.versetze(...p.wurzel);
  return h.punkt('hand_r', m.griff.clone().addScaledVector(m.klinge, m.klingenlaenge - 0.10));
}
function sammle(rig) {
  const o = {};
  for (const n of ['laufen', 'laufen_2']) o[n] = lauf(n, rig);
  for (const c of [ANGRIFF, ANGRIFF_2]) {
    o[c.name] = handlung(c); const q = rig ? trefferstelle(o[c.name], rig) : { y: 1.3, z: 1.35 };
    o[c.name].reichweite = +q.z.toFixed(2); o[c.name].trefferhoehe = +q.y.toFixed(2);
  }
  o.tod_1 = tod(TOD_1); o.tod_2 = tod(TOD_2); o.bruellen = handlung(BRUELLEN); o.stehen = STEHEN;
  return o;
}
export const CLIPS = sammle(null);
export const clipsFuer = rig => sammle(rig);
