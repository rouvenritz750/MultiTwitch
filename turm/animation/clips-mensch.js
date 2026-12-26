// Grenzwacht – Clips der menschlichen Bogenschützen: stehen, bereit, schuss, gehen, jubel.
// Alle Clips sind reine Funktionen: pose(phase, { rig, ziel:{hoehe, seite}, zeit }) → Pose.
//
// Der Schütze steht quer zum Ziel (+Z): linke Schulter voraus, Brust schaut nach −X, der Kopf zum Ziel. `stehen`, `bereit`
// und `schuss` teilen sich dieselben Fußstellungen, damit beim Überblenden kein Fuß rutscht.
// `schuss` ist ein Kreislauf: aufgelegter Pfeil → heben, spannen, zielen, lösen, nachhalten → Pfeil greifen, auflegen →
// wieder bereit. So löst der erste Schuss schnell aus und Dauerfeuer läuft nahtlos.
import * as THREE from 'three';
import { Haltung, v, GRAD, klemme, misch, weich, weicher, welle, frakt, kurve, drehung, drehX, drehY, drehZ, rahmen, anteil, hakenRuhe } from './ik.js';

const V = THREE.Vector3, Q = THREE.Quaternion, OBEN = v(0, 1, 0);
const vq = (a, q) => a.clone().applyQuaternion(q);

// ------------------------------------------------------------------ Grundstellung
// Fußballen am Boden (x, z) und Blickwinkel; links = vorderer Fuß
const FUSS = { l: { x: -0.115, z: 0.255, winkel: -58 }, r: { x: -0.125, z: -0.225, winkel: -96 } };
const KNIE = { l: v(-0.75, 0, 0.66), r: v(-0.98, 0, -0.18) };
function fuesse(h) { for (const s of ['l', 'r']) h.fuss(s, { ...FUSS[s], knie: KNIE[s].clone() }); }

// Rumpf aufbauen. hoehe/seite: Zielwinkel (Grad); Anteile verteilen die Drehung auf Hüfte, Lende und Brustkorb.
function koerper(h, { ort = [0, -0.018, 0], becken = -66, lende = -8, brust = -8, neigen = 0, kippen = 0, hoehe = 0, seite = 0, beckenKipp = 0, beckenNeig = 0 }) {
  h.versetze(ort[0], ort[1], ort[2] - 0.016);
  const zielachse = drehY(seite), auf = a => new Q().setFromAxisAngle(v(1, 0, 0).applyQuaternion(zielachse), -a * GRAD); // + = nach oben
  h.setze('becken', auf(hoehe * 0.22).multiply(drehY(becken + seite * 0.45)).multiply(drehX(beckenNeig)).multiply(drehZ(beckenKipp)));
  h.setzeWelt('rumpf', auf(hoehe * 0.55).multiply(drehY(becken + lende + seite * 0.72)).multiply(drehX(beckenNeig * 0.4 + neigen * 0.5)).multiply(drehZ(kippen * 0.5)));
  h.setzeWelt('brust', auf(hoehe * 0.92).multiply(drehY(becken + lende + brust + seite)).multiply(drehX(neigen)).multiply(drehZ(kippen)));
}
// Kopf mit Weltdrehung; der Hals übernimmt gut die Hälfte
function blick(h, q, halsKipp = 0) {                                          // halsKipp (Grad): Hals neigt sich zur rechten Seite der Zielrichtung
  const b = h.welt('brust').q, hals = b.clone().multiply(anteil(b.clone().invert().multiply(q), 0.5));
  h.setzeWelt('hals', new Q().setFromAxisAngle(v(0, 0, 1).applyQuaternion(q), halsKipp * GRAD).multiply(hals)); h.setzeWelt('kopf', q);
}

// ------------------------------------------------------------------ Hände am Bogen
const HANDDREH = 28;                                                        // Bogen steht so weit verdreht in der Faust: Sehne läuft frei am Unterarm vorbei
function bogenmasse(rig) {
  return rig.bogen || { g: rig.p.hand_l.clone().add(v(0, -0.037, 0.092)), hoch: v(0, 0.985, 0.174), vorn: v(0, -0.174, 0.985), quer: v(1, 0, 0), auflage: { x: 0.019, h: 0.063 }, nocke: { h: 0.86, v: -0.136 }, bruecke: null };
}
// Bogen: Griffpunkt G, Schussrichtung T, Kippung (Grad, + = oberer Arm nach rechts vom Schützen) → Lage von Hand und Sehne
function bogenLage(rig, G, T, kipp = 0, dreh = HANDDREH) {
  const b = bogenmasse(rig), q = new Q().setFromAxisAngle(T.clone().normalize(), kipp * GRAD).multiply(rahmen(T, OBEN)).multiply(rahmen(b.vorn, b.hoch).invert());
  const hoch = vq(b.hoch, q), vorn = vq(b.vorn, q), quer = vq(b.quer, q), hand = q.clone().multiply(new Q().setFromAxisAngle(b.hoch, -dreh * GRAD));
  const gelenk = G.clone().add(vq(rig.p.hand_l.clone().sub(b.g), hand));
  return { q, hoch, vorn, quer, hand, gelenk, G, ruheV: (b.bruecke ? b.bruecke.v : b.nocke.v), punkt: (h, vv, x = 0) => G.clone().addScaledVector(hoch, h).addScaledVector(vorn, vv).addScaledVector(quer, x) };
}
// Rechte Hand: Fingerhaltungen (Grad je Glied) und Lage des Hakens (Sehne in den Fingern) relativ zur Hand
export const FINGER_R = {
  haken: { zeige: [12, 72, 44], mittel: [20, 74, 42], ring: [22, 74, 42], klein: [34, 66, 40], daumen: [12, 26, 48, -36] },
  los: { zeige: [4, 18, 12], mittel: [6, 22, 14], ring: [10, 26, 16], klein: [16, 30, 18], daumen: [4, 8, 14] },
  locker: { zeige: [16, 24, 16, -15], mittel: [20, 28, 18, -3], ring: [24, 32, 20, 3], klein: [28, 34, 22, 10], daumen: [8, 10, 16] },
  faust: { zeige: [62, 88, 48], mittel: [66, 90, 50], ring: [68, 90, 50], klein: [70, 88, 48], daumen: [28, 30, 42] },
};
const mischFinger = (a, b, t) => Object.fromEntries(Object.keys(a).map(k => [k, [0, 1, 2, 3].map(i => misch(a[k][i] || 0, b[k][i] || 0, t))]));
const hakenCache = new WeakMap();
function haken(rig) {                                                       // in Ruhelage der Hand (Drehung 0), Handgelenk im Ursprung
  let c = hakenCache.get(rig); if (c) return c;
  const h = new Haltung(rig); h.finger('r', FINGER_R.haken);
  const P = f => h.punkt(`finger_${f}3_r`, hakenRuhe(rig, 'r', f)).sub(h.welt('hand_r').p);
  const z = P('zeige'), m = P('mittel'), r = P('ring'), ort = z.clone().add(m).multiplyScalar(0.5), hoch = z.clone().sub(r).normalize();
  const lang = rig.arm.r.lang.clone(); lang.addScaledVector(hoch, -lang.dot(hoch)).normalize();
  c = { ort, basis: rahmen(lang, hoch).invert() }; hakenCache.set(rig, c); return c;
}
// Handdrehung aus Fingerrichtung d und Zeigefingerseite u; Handgelenk so, dass der Haken auf H liegt
const handQ = (rig, d, u) => rahmen(d, u).multiply(haken(rig).basis);
const gelenkR = (rig, H, q) => H.clone().sub(vq(haken(rig).ort, q));

// ------------------------------------------------------------------ Schuss
const T_SCHUSS = 2.8;                                                       // Sekunden bei Tempo 1
const Z = { heben: 0.06, voll: 1.02, los: 1.22, halt: 1.56, griff: 1.96, zug: 2.10, vorn: 2.36, auf: 2.58 };
const ph = t => t / T_SCHUSS;
const K = (...a) => kurve(a, T_SCHUSS);
const S = {
  ziel: K([0, 0], [Z.heben, 0.02], [0.62, 1], [Z.halt, 1], [2.02, 0.10], [Z.auf, 0.04]),        // 0 = Bogen gesenkt, 1 = im Anschlag
  zug: K([0, 0], [0.26, 0], [0.52, 0.26], [0.86, 0.95], [Z.voll, 1], [Z.los, 1.004], [Z.los + 0.02, 0], [2.7, 0]),
  becken: K([0, -57], [0.7, -57], [Z.los, -57], [Z.halt, -57], [Z.griff, -54], [Z.auf, -57]),
  lende: K([0, -7], [0.7, -5], [Z.halt, -5], [Z.griff, -3], [2.3, -9]),
  brust: K([0, -7], [0.45, -1], [0.7, -2], [Z.los, -4], [Z.los + 0.08, -1], [Z.halt, -1], [Z.griff, 6], [2.2, -4], [Z.auf, -8]),
  neigen: K([0, 5], [0.6, -1], [Z.los, -2], [Z.halt, 0], [Z.griff, 1], [Z.auf, 6]),
  kippen: K([0, 0], [0.6, 1], [Z.los, 1.5], [Z.halt, 1], [Z.griff, 5], [2.3, 1]),                 // + = zur rechten Seite
  hub: K([0, -0.024], [0.7, -0.016], [Z.los, -0.016], [Z.griff, -0.020], [Z.auf, -0.026]),
  vor: K([0, 0.0], [0.8, -0.012], [Z.los, -0.012], [Z.los + 0.07, -0.004], [Z.griff, -0.010], [Z.auf, 0.0]),
  kopfNeig: K([0, 10], [0.45, 2], [Z.halt, 2], [1.9, 4], [2.38, 24], [Z.auf, 24]),                // Blick zum Auflegen senken
  kopfDreh: K([0, -10], [0.45, 0], [Z.halt, 0], [1.9, -4], [2.38, -28], [Z.auf, -26]),
  schulterL: K([0, 0], [0.6, 1], [Z.halt, 1], [Z.griff, 0.2]),
  schulterR: K([0, 0], [0.8, 0.6], [Z.los, 0.7], [1.3, 0.9], [Z.halt, 0.7]),                      // Schulterblatt zurück
  schulterRhoch: K([0, 0], [0.7, 6], [Z.halt, 8], [1.86, 26], [Z.griff, 28], [Z.zug, 28], [2.4, 6], [2.6, 0]),
  finger: K([0, 0], [Z.los, 0], [Z.los + 0.03, 1], [1.8, 0.8], [Z.griff - 0.02, 0], [2.7, 0]),    // 0 = Haken, 1 = offen
};
// Gesenkter Bogen (bezogen auf die Zielrichtung): Griffpunkt, Pfeilrichtung, Kippung
const TIEF = { G: v(-0.315, 1.085, 0.235), T: v(-0.36, -0.50, 0.79).normalize(), kipp: -20 };
// Weg der rechten Hand nach dem Lösen, im Rahmen des Brustkorbs der Ruhepose. n = Nocke im Köcher (Versatz dazu)
const WEG = {
  griff: v(0, 0, 0), zug: v(-0.03, 0.10, 0.12), ueber: v(-0.10, 0.06, 0.33),
};
function schussPose(phase, opt, leben = null) {                                // leben: Atmen und Wiegen für `bereit`
  const { rig, ziel = {} } = opt, t = frakt(phase) * T_SCHUSS, h = new Haltung(rig), a = S.ziel(t), hoehe = (ziel.hoehe || 0), seite = ziel.seite || 0;
  const W = leben || { atem: 0, blick: 0, neig: 0, wiegen: 0 }, atem = W.atem, eh = hoehe * misch(0.12, 1, a), sq = drehY(seite);
  const zurueck = -Math.sin(Math.abs(eh) * GRAD) * (eh < 0 ? 0.11 : 0.05);  // Hüfte weicht aus, damit das Gleichgewicht stimmt
  const ort = v(W.wiegen * 0.10, 0, W.wiegen).add(v(0.012 + 0.03 * a * weich(-8, -40, hoehe), S.hub(t) - Math.abs(eh) * 0.0009, S.vor(t) + zurueck).applyQuaternion(drehY(seite * 0.5)));
  koerper(h, { ort: [ort.x, ort.y, ort.z], becken: S.becken(t), lende: S.lende(t), brust: S.brust(t), neigen: S.neigen(t) + atem, kippen: S.kippen(t), hoehe: eh, seite, beckenNeig: 2 });
  fuesse(h);
  // Kopf zum Ziel (beim Auflegen auf den Bogen)
  const auf = new Q().setFromAxisAngle(v(1, 0, 0).applyQuaternion(sq), -hoehe * misch(0.5, 0.96, a) * GRAD);
  blick(h, auf.multiply(sq).multiply(drehung(S.kopfNeig(t) + W.neig, S.kopfDreh(t) + W.blick, a * 5)), a * 18);
  h.setze('schluessel_l', drehung(0, S.schulterL(t) * 11, -S.schulterL(t) * 4));
  h.setze('schluessel_r', drehung(0, -S.schulterR(t) * 12, -S.schulterRhoch(t)));

  // --- Bogen im Anschlag: Nocke am Mundwinkel, Griff so weit voraus, wie der fast gestreckte Arm reicht
  const T0 = v(0, 0, 1).applyQuaternion(drehX(-hoehe)).applyQuaternion(sq), b = bogenmasse(rig);
  const steil = weich(-3, -38, hoehe), kipp = 1 - 31 * steil,                      // steil nach unten: Bogen verkanten, sonst schlägt der untere Wurfarm ans Bein
    anker = h.punkt('kopf', rig.p.mundwinkel_r.clone().add(v(-0.004, 0.002, 0.002)));
  const oben0 = vq(OBEN, new Q().setFromAxisAngle(T0, kipp * GRAD)).addScaledVector(T0, -vq(OBEN, new Q().setFromAxisAngle(T0, kipp * GRAD)).dot(T0)).normalize();
  const P = h.welt('oberarm_l').p, reich = (rig.arm.l.l1 + rig.arm.l.l2) * 0.985; let lo = 0.35, hi = 1.0, D = 0.7, L1 = null;
  for (let i = 0; i < 18; i++) {
    D = (lo + hi) / 2; const T = T0.clone().applyAxisAngle(oben0, -Math.atan(b.auflage.x / D));  // Pfeil liegt links am Bogen: Rahmen ausgleichen
    const u = oben0.clone().addScaledVector(T, -oben0.dot(T)).normalize();
    L1 = bogenLage(rig, anker.clone().addScaledVector(T, D).addScaledVector(u, -b.auflage.h), T, kipp);
    if (L1.gelenk.distanceTo(P) > reich) hi = D; else lo = D;
  }
  // --- gesenkt, dazwischen in einem flachen Bogen geführt
  const TT = TIEF.T.clone().applyQuaternion(sq), GT = TIEF.G.clone().add(v(0, S.hub(t) + 0.02 + atem * 0.002, 0)).applyQuaternion(sq), L0 = bogenLage(rig, GT, TT, TIEF.kipp);
  const G = GT.clone().lerp(L1.G, a); G.add(v(-0.09, 0.02, 0.04).applyQuaternion(sq).multiplyScalar(Math.sin(a * Math.PI)));
  const ql = sq.clone().multiply(drehX(-hoehe * a));                        // Ellbogen kippt mit der Pfeillinie mit
  const nach = t > Z.los ? weich(Z.los, Z.los + 0.05, t) * (1 - weich(Z.los + 0.08, Z.halt, t)) : 0;  // Rückstoß: Bogen nickt nach vorn
  G.addScaledVector(T0, nach * 0.012).y -= nach * 0.008;
  const qB = L0.q.clone().slerp(L1.q, a).premultiply(new Q().setFromAxisAngle(v(1, 0, 0).applyQuaternion(sq), nach * 3 * GRAD));
  const vorn = vq(b.vorn, qB), hoch = vq(b.hoch, qB), quer = vq(b.quer, qB), handB = qB.clone().multiply(new Q().setFromAxisAngle(b.hoch, -HANDDREH * GRAD));
  const gelenkL = G.clone().add(vq(rig.p.hand_l.clone().sub(b.g), handB));
  const polL = v(0.35, -0.75, 0.25).lerp(v(0.72, -0.70, 0), a).applyQuaternion(sq);
  h.arm('l', gelenkL, polL, handB);

  // --- rechte Hand
  const ruheV = b.bruecke ? b.bruecke.v : b.nocke.v, zug = klemme(S.zug(t), 0, 1.01), Dist = misch(-ruheV, D, zug);
  const nock = G.clone().addScaledVector(hoch, b.auflage.h).addScaledVector(vorn, -Dist);
  const brust = h.welt('brust'), bp = q => h.punkt('brust', q), bd = d => vq(d, brust.q), ko = rig.koecher || { nocke: v(-0.2, 1.75, -0.17), achse: v(-0.25, 0.97, 0) };
  // Handrichtung an der Sehne: leicht nach außen, damit die Hand neben der Wange liegt
  const dS = vorn.clone().applyAxisAngle(hoch, misch(24, 30, a) * GRAD), qS = handQ(rig, dS, hoch);
  let H = nock, qH = qS, polR, sehne = null, pfeil = null, pfeilQ = null;
  const polS = v(-0.35, -0.85, -0.35).lerp(v(-0.62, 0.22, -0.75), weich(0.15, 0.8, a) * weich(0.1, 0.8, zug + (t > Z.los ? 1 : 0))).applyQuaternion(ql);
  polR = polS;
  if (t <= Z.los || t >= Z.auf) { sehne = 'hand'; pfeil = 'sehne'; }
  else {
    // Schlüssel: Lösen → hinter das Ohr → über die Schulter → Nocke greifen → herausziehen → nach vorn → auflegen
    const los = anker.clone(), T = vorn, n = bp(ko.nocke);
    const ruck = weicher(0, 1, (t - Z.los) / 0.11), Hlos = los.clone().addScaledVector(T, -0.115 * ruck).add(bd(v(-0.030, -0.030, 0.034)).multiplyScalar(ruck));
    const hin = weicher(Z.halt - 0.06, Z.griff, t), weg = weicher(Z.zug, Z.auf, t);
    const h1 = bp(v(-0.255, 1.70, 0.09)), h2 = bp(v(-0.285, 1.885, -0.03)), h3 = n, h4 = n.clone().add(bd(v(-0.045, 0.165, 0.10))), h5 = bp(v(-0.315, 1.80, 0.20)), h6 = bp(v(-0.235, 1.46, 0.36));
    const nB = G.clone().addScaledVector(hoch, b.auflage.h).addScaledVector(vorn, ruheV);
    const dN = bd(v(0.10, -0.55, -0.83)).normalize(), uN = bd(v(-0.95, -0.25, 0.05));
    if (t < Z.halt - 0.06) { H = Hlos; qH = qS; }
    else {
      const pfad = kurve([[Z.halt - 0.06, Hlos], [1.72, h1], [1.86, h2], [Z.griff, h3], [2.02, h3.clone().lerp(h4, 0.35)], [Z.zug + 0.03, h4], [2.24, h5], [2.42, h6], [Z.auf, nB]]);
      const dreh = kurve([[Z.halt - 0.06, qS], [1.72, handQ(rig, bd(v(0.25, 0.95, 0.15)), bd(v(-0.7, 0.1, 0.55)))], [1.86, handQ(rig, bd(v(0.10, 0.25, -0.95)), bd(v(-0.98, 0.05, 0)))], [Z.griff, handQ(rig, dN, uN)],
        [Z.zug + 0.03, handQ(rig, bd(v(0.05, -0.25, -0.95)), bd(v(-0.9, 0.05, 0.1)))], [2.24, handQ(rig, bd(v(0.25, 0.10, -0.20)), bd(v(-0.6, 0.6, 0.5)))], [2.42, qS.clone().slerp(handQ(rig, bd(v(0.4, 0.4, 0.1)), bd(v(-0.4, 0.8, 0.4))), 0.45)], [Z.auf, qS]]);
      H = pfad(t); qH = dreh(t);
    }
    const pq = bd(v(-0.45, 0.35, 0.85)), pf = kurve([[Z.los, polS], [Z.halt, v(-0.62, 0.22, -0.75).applyQuaternion(ql)], [1.74, bd(v(-0.95, 0.10, 0.35))], [Z.griff, pq], [2.12, pq], [2.40, bd(v(-0.95, -0.25, 0.1))], [Z.auf, polS]]);
    polR = pf(t);
    if (t >= Z.griff) {                                                     // Pfeil in der Hand: aus dem Köcher ziehen, Spitze unten herum nach vorn schwingen
      pfeil = 'hand';
      const R = (d, u = v(0, 0, 1)) => rahmen(bd(d), bd(u)), ende = rahmen(G.clone().addScaledVector(hoch, b.auflage.h).addScaledVector(quer, b.auflage.x).sub(nB), hoch);
      const c = kurve([[Z.griff, R(ko.achse.clone().negate())], [2.02, R(ko.achse.clone().negate())], [Z.zug + 0.03, R(v(-0.06, -0.92, -0.38))], [2.24, R(v(-0.20, -0.97, 0.06))], [2.42, R(v(0.45, -0.80, 0.40))], [Z.auf, ende]]);
      pfeilQ = c(t);
    }
  }
  h.arm('r', gelenkR(rig, H, qH), polR, qH);
  h.finger('r', mischFinger(FINGER_R.haken, FINGER_R.los, S.finger(t)));
  const dt = t - Z.los, schwingung = dt > 0 && dt < 0.5 ? 0.007 * Math.exp(-dt / 0.09) * Math.cos(dt * 2 * Math.PI * 17) : 0;
  return h.fertig({ bogenDreh: HANDDREH, sehne, pfeil, pfeilQ, schwingung, nock: nock.toArray(), auszug: D });
}
const PH_LOS = ph(Z.los);

// ------------------------------------------------------------------ Bereit: Pfeil liegt auf, Bogen gesenkt, Augen am Gegner
const B_BLICK = kurve([[0, 6], [0.16, 6], [0.24, 22], [0.44, 20], [0.54, -4], [0.76, -2], [0.86, 8]], 1);
function bereitPose(phase, opt) {
  return schussPose(0, opt, { atem: welle(phase, 2, 0.1) * 0.9, blick: B_BLICK(phase), neig: -6 + welle(phase, 1, 0.3) * 1.5, wiegen: welle(phase, 1, 0.55) * 0.010 });
}

// ------------------------------------------------------------------ Bogen in der hängenden linken Hand
const TRAGDREH = 52;                                                        // beim Tragen liegt der Bogen weiter in den Fingern, die Sehne neben dem Unterarm
// arm = Richtung Schulter → Handgelenk, T = Schussrichtung des Bogens (zeigt beim Tragen nach unten: Sehne oben)
function trageBogen(h, arm, T, { streck = 0.965, kipp = 0, pol = v(0.5, -0.1, -0.85) } = {}) {
  const rig = h.rig, P = h.welt('oberarm_l').p, l = (rig.arm.l.l1 + rig.arm.l.l2) * streck, gelenk = P.clone().addScaledVector(arm.clone().normalize(), l);
  const L = bogenLage(rig, v(), T.clone().normalize(), kipp, TRAGDREH);
  h.arm('l', gelenk, pol, L.hand); return L;
}
const RUHIG = { bogenDreh: TRAGDREH, sehne: null, pfeil: null };

// ------------------------------------------------------------------ Stehen: Bogen gesenkt, Gewicht wandert, Blick schweift
const ST = {
  last: kurve([[0, 0.55], [0.30, 0.8], [0.44, -0.75], [0.84, -0.9], [0.95, 0.35]], 1),              // + = vorderes (linkes) Bein trägt
  blick: kurve([[0, 0], [0.10, 0], [0.17, -44], [0.32, -48], [0.41, 6], [0.58, 10], [0.67, 40], [0.82, 38], [0.92, 2]], 1),
  neig: kurve([[0, 2], [0.2, 4], [0.38, -2], [0.55, 6], [0.75, 0]], 1),
};
function stehenPose(phase, { rig }) {
  const h = new Haltung(rig), last = ST.last(phase), atem = welle(phase, 3, 0.1), auf = welle(phase, 3, 0.22), b = ST.blick(phase);
  koerper(h, { ort: [0.010, -0.013 - Math.abs(last) * 0.004, last * 0.030], becken: -52 + b * 0.05 - last * 2, lende: 1 + b * 0.05, brust: 2 + b * 0.10, neigen: 1.5 - atem * 1.2, kippen: last * 2.2, beckenKipp: -last * 3.0, beckenNeig: 1 });
  fuesse(h);
  blick(h, drehung(ST.neig(phase) + atem * 0.4, b * 0.94 - 6, -b * 0.05));
  h.setze('schluessel_l', drehung(0, 0, auf * 1.1 + 1)); h.setze('schluessel_r', drehung(0, 0, -auf * 1.1 - 1));
  const by = h.welt('brust').q, dir = (x, y, z) => v(x, y, z).applyQuaternion(drehY(-49)), pendel = welle(phase, 1, 0.52) * 0.02 + atem * 0.004;
  trageBogen(h, dir(0.23, -1, 0.15 + pendel), dir(0.02, -0.80, 0.56 + pendel), { pol: dir(0.6, 0, -0.8) });
  const P = h.welt('oberarm_r').p, l = (rig.arm.r.l1 + rig.arm.r.l2) * 0.955;
  h.arm('r', P.clone().addScaledVector(dir(-0.22, -1, 0.07 + pendel * 0.6).normalize(), l), dir(-0.55, 0, -0.84), null, 14, drehX(-6));
  h.finger('r', FINGER_R.locker);
  return h.fertig(RUHIG);
}

// ------------------------------------------------------------------ Gehen (Blick und Weg nach +Z)
const GEH = { meter: 1.30, dauer: 1.08, stand: 0.62 };
const GF = {                                                                // je Bein, 0 = Ferse setzt auf
  rollen: kurve([[0, -20], [0.075, -1], [0.11, 0], [0.34, 0], [0.50, 17], [0.615, 45], [0.69, 50], [0.80, 18], [0.90, -14], [0.965, -22]], 1),
  hoch: kurve([[0, 0], [0.565, 0], [0.60, 0.003], [0.66, 0.033], [0.72, 0.058], [0.80, 0.058], [0.89, 0.034], [0.97, 0.008]], 1),
  zehen: kurve([[0, -6], [0.10, 0], [0.34, 0], [0.50, -18], [0.615, -45], [0.70, -36], [0.82, -4], [0.95, -8]], 1),
};
const GEH_VORN = 0.472;
const gehZ = p => { p = frakt(p); if (p <= GEH.stand) return GEH_VORN - GEH.meter * p; // im Stand genau so schnell nach hinten, wie der Boden läuft
  const u = (p - GEH.stand) / (1 - GEH.stand), a = GEH_VORN - GEH.meter * GEH.stand, m = -GEH.meter * (1 - GEH.stand), u2 = u * u, u3 = u2 * u;
  return (2 * u3 - 3 * u2 + 1) * a + (u3 - 2 * u2 + u) * m + (3 * u2 - 2 * u3) * GEH_VORN + (u3 - u2) * m; };
function gehenPose(phase, { rig }) {
  const h = new Haltung(rig), c = (p, d = 0) => Math.cos(2 * Math.PI * (p - d)), sch = c(phase, 0.02);
  h.versetze(0.020 * c(phase, 0.30), -0.0265 - 0.0185 * c(2 * phase, 0.07), 0.006 * c(2 * phase, 0.85));
  h.setze('becken', drehung(2.5, -7 * sch, 3.2 * c(phase, 0.26)));
  h.setzeWelt('rumpf', drehung(3.5, -1 * sch, 1.2 * c(phase, 0.26)));
  h.setzeWelt('brust', drehung(4 + c(2 * phase, 0.2) * 0.8, 6 * sch, -0.8 * c(phase, 0.26)));
  for (const [s, d] of [['l', 0], ['r', 0.5]]) { const p = frakt(phase + d), sg = s === 'l' ? 1 : -1;
    h.fuss(s, { x: sg * 0.082, z: gehZ(p), winkel: sg * 7, abroll: GF.rollen(p), hoch: GF.hoch(p), zehen: GF.zehen(p), knie: v(sg * 0.14, 0, 1) }); }
  blick(h, drehung(1 + 0.6 * c(2 * phase, 0.3), 1.2 * sch, 0));
  h.setze('schluessel_l', drehung(0, 3 * sch, 0)); h.setze('schluessel_r', drehung(0, 3 * sch, 0));
  const sl = -c(phase, 0.04);                                               // linker Arm schwingt mit dem rechten Bein, wegen des Bogens weniger
  trageBogen(h, v(0.27, -1, 0.10 + sl * 0.16), v(-0.07, -0.84, 0.52 + sl * 0.10), { streck: 0.955 });
  h.armWinkel('r', { vor: 3 + 21 * c(phase, 0.04), ab: 11, dreh: 8, ellbogen: 20 + 11 * c(phase, 0.09), drall: 12 });
  h.finger('r', FINGER_R.locker);
  return h.fertig(RUHIG);
}

// ------------------------------------------------------------------ Jubel: Bogen und Faust zweimal in die Höhe
const JU = {
  stoss: kurve([[0, 0], [0.09, -0.35], [0.20, 1], [0.32, 0.95], [0.43, 0.25], [0.55, 1.05], [0.72, 0.95], [0.90, 0.05]], 1),
  knie: kurve([[0, 0.2], [0.09, 1], [0.20, -0.55], [0.32, 0.1], [0.43, 0.9], [0.55, -0.6], [0.72, 0.1], [0.90, 0.35]], 1),
};
function jubelPose(phase, { rig }) {
  const h = new Haltung(rig), a = JU.stoss(phase), a1 = Math.min(a, 1.05), k = JU.knie(phase), sp = JU.stoss(frakt(phase - 0.03));
  koerper(h, { ort: [0.008, -0.026 - 0.026 * k, 0.006 * a], becken: -44, lende: 3, brust: 5 + 5 * a, neigen: 5 - 11 * a, kippen: -2 * a, beckenNeig: 2 + 2 * k });
  fuesse(h);
  blick(h, drehung(2 - 15 * sp, -26, 2 * a));
  h.setze('schluessel_l', drehung(0, 0, 20 * a1)); h.setze('schluessel_r', drehung(0, 0, -16 * a1));
  const f = (x, y, z) => v(x, y, z).applyQuaternion(drehY(-36));
  const unten = f(0.36, -0.55, 0.76), oben = f(0.20, 1, 0.24), weg = kurve([[-0.5, f(0.38, -0.80, 0.50)], [0, unten], [0.45, f(0.38, 0.28, 0.88)], [1.1, oben]]);
  const Tw = kurve([[-0.5, f(-0.06, -0.80, 0.58)], [0, f(-0.04, -0.66, 0.74)], [0.45, f(0.10, 0.25, 0.95)], [1.1, f(0.05, 0.80, 0.60)]]);
  trageBogen(h, weg(a), Tw(a), { streck: 0.87 + 0.09 * weich(0.4, 1.05, a), pol: f(0.75, -0.55, 0.15) });
  h.armWinkel('r', { vor: 34 + 118 * a1, ab: 14 + 8 * a1, dreh: 20 - 14 * a1, ellbogen: 96 - 58 * weich(0.55, 1.05, a), drall: 20 });
  h.finger('r', FINGER_R.faust);
  return h.fertig(RUHIG);
}

export const CLIPS = {
  schuss: { name: 'schuss', titel: 'Schuss', dauer: T_SCHUSS, schleife: true, pose: schussPose, grenzen: { hoehe: [-45, 20], seite: [-50, 50] },
    ereignisse: [{ name: 'spannen', phase: ph(0.3) }, { name: 'loslassen', phase: PH_LOS, genau: true }, { name: 'greifen', phase: ph(Z.griff) }, { name: 'auflegen', phase: ph(Z.auf) }],
    phasen: { bereit: 0, voll: ph(Z.voll), loslassen: PH_LOS, greifen: ph(Z.halt), auflegen: ph(Z.auf) },
    pfeilUrsprung(rig, ziel) { return new V(...schussPose(PH_LOS - 1e-5, { rig, ziel }).nock); } },
  bereit: { name: 'bereit', titel: 'Bereit', dauer: 6, schleife: true, ereignisse: [], pose: bereitPose },
  stehen: { name: 'stehen', titel: 'Stehen', dauer: 10, schleife: true, ereignisse: [], pose: stehenPose },
  gehen: { name: 'gehen', titel: 'Gehen', dauer: GEH.dauer, schleife: true, meterProZyklus: GEH.meter, ereignisse: [{ name: 'schritt_l', phase: 0.03 }, { name: 'schritt_r', phase: 0.53 }], pose: gehenPose },
  jubel: { name: 'jubel', titel: 'Jubel', dauer: 2.6, schleife: true, ereignisse: [{ name: 'ruf', phase: 0.17 }], pose: jubelPose },
  ruhe: { name: 'ruhe', titel: 'Ruhepose', dauer: 2, schleife: true, pose: (p, { rig }) => new Haltung(rig).fertig() },
};
