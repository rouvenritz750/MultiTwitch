// Grenzwacht – Clips der Zwergen-Armbrustschützen: stehen, bereit, schuss, jubel, ruhe.
// Alle Clips sind reine Funktionen: pose(phase, { rig, ziel:{hoehe, seite}, zeit }) → Pose (wie clips-mensch.js).
//
// `schuss` ist ein Kreislauf: geladene Armbrust → anlegen, zielen, lösen → absetzen, linker Fuß in den Steigbügel, mit beiden Händen
// die Sehne auf die Nuss ziehen → Bolzen aus der Tasche rechts, auflegen → wieder bereit.
//
// Zusätzlich zu Knochen und Füßen beschreibt eine Pose die Waffe und die Hände daran:
//   armbrust: { p, q, sehne, breite, nuss, abzug }   Lage im Figurraum (Ursprung = Nuss, +Z Schussrichtung, +Y oben), siehe skelett.js
//   arme:     { l:{ p, q, pol }, r:{…} }             Handgelenkziele; der Spieler löst die Arme nach Überblenden, Treffern und Drehen neu
//   amFuss:   0 … 1                                  Waffe steht am linken Fuß (Steigbügel) statt am Körper
//   pfeil:    'rille' | 'hand' (dann pfeilP, pfeilQ) | null
import * as THREE from 'three';
import { Haltung, v, GRAD, klemme, misch, weich, weicher, welle, frakt, kurve, drehung, drehX, drehY, drehZ, rahmen, anteil, hakenRuhe, handRahmen } from './ik.js';

const V = THREE.Vector3, Q = THREE.Quaternion, OBEN = v(0, 1, 0), VORN = v(0, 0, 1);
const vq = (a, q) => a.clone().applyQuaternion(q);

// ------------------------------------------------------------------ Armbrust (Meter, alle drei Stufen gleich)
const AB = { ruhe: 0.150, kolben: v(0, -0.030, -0.300), tritt: v(0, -0.025, 0.350), stange: 0.0085 };
const waffe = (p, q) => ({ p, q, punkt: a => vq(a, q).add(p) });

// Glatte Drehkurve, die zwischen gleichen Nachbarschlüsseln wirklich stillhält (Hand bleibt am Griff, Waffe am Boden)
function drehkurve(liste) {
  const w = liste.map(([, q]) => [q.x, q.y, q.z, q.w]), n = w.length, zeit = liste.map(k => k[0]), dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2] + a[3] * b[3];
  for (let i = 1; i < n; i++) if (dot(w[i - 1], w[i]) < 0) w[i] = w[i].map(x => -x);
  const tang = i => {
    if (i === 0 || i === n - 1 || dot(w[i - 1], w[i]) > 1 - 1e-9 || dot(w[i], w[i + 1]) > 1 - 1e-9) return [0, 0, 0, 0];
    const h0 = zeit[i] - zeit[i - 1], h1 = zeit[i + 1] - zeit[i]; return w[i].map((x, j) => ((x - w[i - 1][j]) / h0 * h1 + (w[i + 1][j] - x) / h1 * h0) / (h0 + h1));
  };
  return t => {
    let i = 0; while (i < n - 2 && t > zeit[i + 1]) i++;
    const h = zeit[i + 1] - zeit[i], u = klemme((t - zeit[i]) / h), u2 = u * u, u3 = u2 * u, a = tang(i), b = tang(i + 1), o = [0, 1, 2, 3].map(j => (2 * u3 - 3 * u2 + 1) * w[i][j] + (u3 - 2 * u2 + u) * h * a[j] + (3 * u2 - 2 * u3) * w[i + 1][j] + (u3 - u2) * h * b[j]);
    return new Q(...o).normalize();
  };
}

// ------------------------------------------------------------------ Hände
const HANDDICKE = 0.0165;                                                   // Handgelenkebene bis Handfläche
// Fingerhaltungen (Grad je Glied, vierter Wert = Spreizen)
export const FINGER = {
  griff: { zeige: [-9, 8, 14, 0], mittel: [40, 71.5, 58.8, 0], ring: [40, 70.4, 45.5, 0], klein: [26, 44, 44.8, 0], daumen: [-15, 26.9, 6.2, -20] },
  gezogen: { zeige: [-9, 8, 14, 0], mittel: [56, 61.6, 40.6, 0], ring: [48, 61.6, 46.2, 0], klein: [40, 52.8, 34.3, 0], daumen: [-15, 26.9, 6.2, -20] },
  stuetze: { zeige: [-9, 3, 0, 0], mittel: [0, 52.8, 59.5, 0], ring: [32, 44, 42.7, 0], klein: [40, 44, 28, 0], daumen: [9, 21.4, 16.7, 10] },
  haken: { zeige: [12, 72, 44], mittel: [20, 74, 42], ring: [22, 74, 42], klein: [34, 66, 40], daumen: [12, 26, 40, -20] },
  zange: { zeige: [44, 44, 26], mittel: [48, 48, 30], ring: [54, 56, 34], klein: [58, 60, 36], daumen: [18, 20, 20, -30] },
  offen: { zeige: [6, 14, 10, -6], mittel: [8, 16, 12, -1], ring: [10, 20, 14, 3], klein: [14, 24, 16, 8], daumen: [2, 6, 10] },
  locker: { zeige: [16, 24, 16, -8], mittel: [20, 28, 18, -2], ring: [24, 32, 20, 2], klein: [28, 34, 22, 6], daumen: [8, 10, 16] },
  streich: { zeige: [10, 18, 12, -3], mittel: [12, 20, 14, 0], ring: [14, 24, 16, 2], klein: [18, 28, 18, 5], daumen: [6, 10, 16, 6] },
  faust: { zeige: [62, 88, 48], mittel: [66, 90, 50], ring: [68, 90, 50], klein: [70, 88, 48], daumen: [28, 30, 42] },
};
const mischFinger = (a, b, t) => Object.fromEntries(Object.keys(a).map(k => [k, [0, 1, 2, 3].map(i => misch(a[k][i] || 0, b[k][i] || 0, t))]));
const handCache = new WeakMap();
// Handmaße je Seite (Ruhelage, Handgelenk im Ursprung): Handfläche, Fingerhaken, Griffstelle zwischen Daumen und Fingern
function handMass(rig, s) {
  let c = handCache.get(rig); if (!c) handCache.set(rig, c = {}); if (c[s]) return c[s];
  const R = handRahmen(rig, s), p = rig.p, g = p['hand_' + s], ort = f => { const h = new Haltung(rig); h.finger(s, f); return (n, r) => h.punkt(n, r).sub(h.welt('hand_' + s).p); };
  const H = ort(FINGER.haken), haken = ['zeige', 'mittel', 'ring'].reduce((a, n) => a.add(H(`finger_${n}3_${s}`, hakenRuhe(rig, s, n))), v()).divideScalar(3);
  const Z = ort(FINGER.zange), kuppe = (n, o) => Z(`${n}3_${s}`, p[`${n}3_${s}`].clone().lerp(p[`${n}4_${s}`], o)), zange = kuppe('finger_zeige', 0.55).add(kuppe('finger_mittel', 0.55)).multiplyScalar(0.5).add(kuppe('daumen', 0.45)).multiplyScalar(0.5);
  return c[s] = { basis: rahmen(R.lang, R.hoch).invert(), flaeche: R.lang.clone().multiplyScalar(0.062).addScaledVector(R.hoch, -0.006).addScaledVector(R.ruecken, -HANDDICKE), haken, zange };
}
// Hand mit Fingerrichtung lang und Zeigefingerseite hoch; ihr Greifpunkt (flaeche, haken, zange) liegt auf ort → { p: Handgelenk, q }
export function handAn(rig, s, art, ort, lang, hoch) { const m = handMass(rig, s), q = rahmen(lang, hoch).multiply(m.basis); return { p: ort.clone().sub(vq(m[art], q)), q }; }
// Griffe im Rahmen der Waffe
const griffCache = new WeakMap();
export function griffe(rig) {
  let c = griffCache.get(rig); if (c) return c;
  const n = (x, y, z) => v(x, y, z).normalize(), a = (s, art, ort, lang, hoch) => handAn(rig, s, art, ort, lang, hoch);
  // Handgelenk, Fingerrichtung und Zeigefingerseite; so gesucht, dass die Haut die Säule berührt (Werkzeug griffsuche)
  const fest = (s, p, lang, hoch) => ({ p: v(...p), q: rahmen(v(...lang), v(...hoch)).multiply(handMass(rig, s).basis) });
  c = {
    abzug: fest('r', [-0.053, 0.0216, -0.1791], [0.2941, -0.7114, 0.6383], [-0.1058, 0.6396, 0.7614]),
    stuetze: fest('l', [0.046, -0.081, 0.0618], [-0.5093, 0.1438, 0.8485], [0.8575, 0.0021, 0.5144]),
    sehne: z => ({ l: a('l', 'haken', v(0.072, 0, z), n(-0.05, 0.12, 1), v(-1, 0, 0)), r: a('r', 'haken', v(-0.072, 0, z), n(0.05, 0.12, 1), v(1, 0, 0)) }),
  };
  griffCache.set(rig, c); return c;
}
const RUTSCH = v(0, 0.012, -0.105);                                          // so weit rutscht die Stützhand an der Säule nach hinten
const anWaffe = (W, g) => ({ p: W.punkt(g.p), q: W.q.clone().multiply(g.q) });

// ------------------------------------------------------------------ Grundstellung
// Fußballen am Boden (x, z) und Blickwinkel; der linke Fuß steht vorn und tritt beim Spannen in den Steigbügel
const FUSS = { l: { x: 0.045, z: 0.165, winkel: -6 }, r: { x: -0.185, z: -0.105, winkel: -56 } };
const KNIE = { l: v(0.30, 0, 0.95), r: v(-0.95, 0, 0.30) };
const fussRichtung = drehY(FUSS.l.winkel);
function fuesse(h, links = null) { h.fuss('l', { ...FUSS.l, knie: KNIE.l.clone(), ...links }); h.fuss('r', { ...FUSS.r, knie: KNIE.r.clone() }); }

// Rumpf aufbauen: becken und brust als [drehen, neigen, kippen] in Grad; hoehe/seite = Zielwinkel, verteilt auf Hüfte, Lende und Brustkorb
function koerper(h, { ort, becken, brust, hoehe = 0, seite = 0 }) {
  h.versetze(...ort);
  const achse = v(1, 0, 0).applyQuaternion(drehY(seite)), auf = a => new Q().setFromAxisAngle(achse, -a * GRAD), D = (b, d) => drehung(b[1], b[0] + d, b[2]), m = i => misch(becken[i], brust[i], 0.5);
  h.setze('becken', auf(hoehe * 0.22).multiply(D(becken, seite * 0.45)));
  h.setzeWelt('rumpf', auf(hoehe * 0.55).multiply(D([m(0), m(1), m(2)], seite * 0.72)));
  h.setzeWelt('brust', auf(hoehe * 0.92).multiply(D(brust, seite)));
}
// Rumpf als Hülle: Höhe in der Ruhepose → halbe Breite, vorn, hinten (Haut des gemeinsamen Zwergenkörpers); dazu kommt der Platz für die Kleidung
const LEIB = [[0.56, 0.10, 0.143, -0.110], [0.64, 0.173, 0.176, -0.113], [0.72, 0.191, 0.183, -0.077], [0.80, 0.191, 0.201, -0.054], [0.88, 0.199, 0.207, -0.072], [0.96, 0.192, 0.175, -0.090], [1.02, 0.190, 0.145, -0.097], [1.07, 0.185, 0.115, -0.090], [1.12, 0.10, 0.100, -0.084]], KLEIDUNG = 0.022;
const TEIL = [['brust', 0.82, 1.12], ['rumpf', 0.68, 0.90], ['becken', 0.56, 0.78]], KUGELN = [['kopf', v(0, 1.225, 0.035), 0.115], ['hals', v(0, 1.095, 0.030), 0.080]], lp = v(), lg = v(), lq = new Q();
// Verschiebung, die einen Punkt mit Halbmesser r aus dem Rumpf schiebt (nach aus); null = frei
function raus(h, punkt, r, aus) {
  let best = 0;
  for (const [n, u, o] of TEIL) {
    const w = h.welt(n), g = h.rig.p[n]; lp.copy(punkt).sub(w.p).applyQuaternion(lq.copy(w.q).invert()).add(g); if (lp.y < u || lp.y > o) continue;
    let i = 0; while (i < LEIB.length - 2 && lp.y > LEIB[i + 1][0]) i++; const A = LEIB[i], B = LEIB[i + 1], k = klemme((lp.y - A[0]) / (B[0] - A[0])), a = misch(A[1], B[1], k) + KLEIDUNG + r, vo = misch(A[2], B[2], k) + KLEIDUNG + r, hi = misch(A[3], B[3], k) - KLEIDUNG - r, z0 = (vo + hi) / 2, b = (vo - hi) / 2;
    const x = lp.x / a, z = (lp.z - z0) / b, d = (Math.abs(x) ** 2.4 + Math.abs(z) ** 2.4) ** (1 / 2.4); if (d >= 1 || d < 1e-6) continue;
    const rand = klemme((lp.y - u) / 0.04) * klemme((o - lp.y) / 0.04); lg.set(lp.x, 0, lp.z - z0).multiplyScalar((1 / d - 1) * rand); if (lg.length() > best) { best = lg.length(); aus.copy(lg).applyQuaternion(w.q); }
  }
  for (const [n, o, R] of KUGELN) { const w = h.welt(n), m = R + r; lp.copy(o).sub(h.rig.p[n]).applyQuaternion(w.q).add(w.p); lg.copy(punkt).sub(lp); const d = lg.length(); if (d < m && d > 1e-5 && m - d > best) { best = m - d; aus.copy(lg).multiplyScalar((m - d) / d); } }
  return best > 0 ? aus : null;
}
// Prüfstellen der Waffe: Säule, Wurfarme, Handgelenke [Ort, Halbmesser]
const PROBEN = [[v(0, -0.03, -0.27), 0.026], [v(0, -0.03, -0.20), 0.026], [v(0, -0.03, -0.12), 0.026], [v(0, -0.03, -0.04), 0.026], [v(0, -0.03, 0.05), 0.026], [v(0, -0.03, 0.15), 0.026], [v(0.28, -0.02, 0.13), 0.012], [v(-0.28, -0.02, 0.13), 0.012], [v(0.16, -0.02, 0.22), 0.012], [v(-0.16, -0.02, 0.22), 0.012]];
// Waffe in freien Lagen: so nah, dass beide Arme reichen, und so weit weg, dass nichts im Rumpf steckt
const raumV = v(), raumP = v();
function einpassen(h, rig, p, q, griffe, stark = 1, frei = 1) {
  for (let i = 0; i < 8; i++) {
    if (frei > 0) { let n = 0; raumV.set(0, 0, 0); for (const [o, r] of [...PROBEN, ...griffe.map(g => [g[1].p, 0.034])]) { const d = raus(h, raumP.copy(o).applyQuaternion(q).add(p), r, lgA); if (d && d.lengthSq() > n) { n = d.lengthSq(); raumV.copy(d); } } p.addScaledVector(raumV, frei * (i < 6 ? 0.6 : 1)); }
    for (const [s, g] of griffe) { const d = vq(g.p, q).add(p).sub(h.welt('oberarm_' + s).p), l = d.length(), m = (rig.arm[s].l1 + rig.arm[s].l2) * 0.985; if (l > m) p.addScaledVector(d, (m / l - 1) * stark); }
  }
  return p;
}
const lgA = v();
// Kopf mit Weltdrehung, der Hals übernimmt die Hälfte; Augen auf die Blickrichtung (höchstens 28° im Kopf)
function blick(h, q, halsKipp = 0, augen = null) {
  const b = h.welt('brust').q, hals = b.clone().multiply(anteil(b.clone().invert().multiply(q), 0.5));
  h.setzeWelt('hals', new Q().setFromAxisAngle(vq(VORN, q), halsKipp * GRAD).multiply(hals)); h.setzeWelt('kopf', q);
  if (augen) { const d = augen.clone().applyQuaternion(q.clone().invert()).normalize(), w = Math.acos(klemme(d.z, -1, 1)), a = v(-d.y, d.x, 0); if (a.lengthSq() > 1e-8) for (const s of ['l', 'r']) h.setze('auge_' + s, new Q().setFromAxisAngle(a.normalize(), Math.min(w, 28 * GRAD))); a.set(-d.y, d.x, 0); }
}
// Arme an ihre Handgelenkziele und für den Spieler merken
function arme(h, ziele) { h.extra.arme = {}; for (const s of ['l', 'r']) { const z = ziele[s]; const k = h.arm(s, z.p, z.pol, z.q); h.extra.arme[s] = { p: z.p.clone(), q: z.q.clone(), pol: z.pol.clone(), erreicht: k.erreicht }; } }

// ------------------------------------------------------------------ Schuss
const T_SCHUSS = 3.6;                                                       // Sekunden bei Tempo 1
const Z = { heben: 0.05, an: 0.50, voll: 0.70, los: 0.84, halt: 1.04, fussRein: 1.64, haken: 1.82, zug: 1.88, rast: 2.24, frei: 2.31, fussRaus: 2.41, steht: 2.66, griff: 2.68, heraus: 2.88, auf: 3.18, hand: 3.43 };
const ph = t => t / T_SCHUSS, K = (...a) => kurve(a, T_SCHUSS);
const S = {
  an: K([0, 0], [Z.heben, 0.01], [Z.an, 1], [Z.halt, 1], [1.44, 0]),        // Waffe an der Schulter
  ziel: K([0, 0.6], [0.40, 1], [Z.halt, 1], [1.40, 0], [2.95, 0], [3.5, 0.6]), // so viel der Zielrichtung macht der Körper mit
  //          drehen, neigen, kippen
  becken: K([0, [-35, 2, 0]], [Z.an, [-36, 3, 0]], [Z.halt, [-36, 3, 0]], [1.60, [2, 32, 0]], [Z.zug, [2, 34, 0]], [Z.rast, [2, 24, 0]], [2.42, [0, 22, 1]], [2.76, [-20, 5, 2]], [3.14, [-22, 4, 0]]),
  brust: K([0, [-44, 6, 1]], [Z.an, [-46, 5, 4]], [Z.halt, [-45, 7, 3]], [1.60, [3, 45, 0]], [Z.zug, [3, 47, 0]], [Z.rast, [3, 47, 0]], [2.42, [0, 46, 2]], [2.76, [-26, 12, 5]], [2.95, [-25, 10, 0]], [3.18, [-23, 10, 0]]),
  x: K([0, 0], [Z.an, 0.010], [Z.halt, 0.006], [1.60, -0.005], [Z.rast, 0.020], [2.42, 0.016], [2.76, -0.012], [3.2, -0.004]),
  y: K([0, -0.034], [Z.an, -0.030], [Z.halt, -0.034], [1.60, -0.215], [Z.zug, -0.222], [Z.rast, -0.138], [2.42, -0.158], [2.76, -0.040], [3.2, -0.036]),
  z: K([0, -0.018], [Z.an, 0.000], [Z.los, -0.002], [Z.los + 0.09, -0.010], [Z.halt, -0.004], [1.60, -0.270], [Z.zug, -0.275], [Z.rast, -0.235], [2.44, -0.215], [2.76, -0.040], [3.2, -0.020]),
  kopf: K([0, [0, 6, 0]], [Z.an, [2, 17, 17]], [Z.los, [2, 17, 17]], [Z.halt, [2, 13, 12]], [1.36, [4, 34, 4]], [1.62, [4, 66, 0]], [Z.zug, [4, 64, 0]], [Z.rast, [5, 50, 0]], [2.44, [2, 22, 0]], [2.64, [-34, 36, 4]], [2.80, [-22, 28, 2]], [3.06, [4, 34, 0]], [3.22, [2, 26, 0]], [3.42, [0, 8, 0]]),
  halsKipp: K([0, 0], [Z.an, 15], [Z.los, 15], [Z.halt, 9], [1.4, 0], [3.4, 0]),
  schulterL: K([0, 8], [Z.an, 9], [Z.halt, 8], [1.6, 13], [Z.zug, 13], [Z.rast, 5], [2.6, 5], [2.9, 7]),   // Schulterblatt nach vorn (Grad)
  schulterR: K([0, 2], [Z.an, 8], [Z.halt, 7], [1.6, 13], [Z.zug, 13], [Z.rast, 5], [2.6, 0], [2.95, 10], [3.12, 15], [3.3, 7]),
  hochL: K([0, 0], [Z.an, 3], [1.6, 0], [Z.zug, 0], [Z.rast, 7], [2.4, 0]),   // Schulterblatt hoch
  hochR: K([0, 0], [Z.an, 9], [Z.halt, 7], [1.6, 0], [Z.zug, 0], [Z.rast, 7], [2.4, 0], [2.84, 12], [3.1, 2]),
  rutsch: K([0, 0], [1.06, 0], [1.13, 0.10], [1.29, 0.55], [1.46, 1], [2.52, 1], [2.60, 0.9], [2.78, 0.4], [2.92, 0.18], [3.18, 0.15], [3.42, 0]),   // linke Hand an der Säule nach hinten (1 = 10,5 cm)
  sehne: t => t < Z.los ? 0 : t < Z.zug ? AB.ruhe : t < Z.frei ? sehnenZug(t) : 0,
  fussAb: K([0, 0], [1.20, 0], [1.43, -24], [Z.fussRein, -4.5], [Z.fussRaus, -4.5], [2.52, -22], [Z.steht, 0]),
  fussHoch: K([0, 0], [1.20, 0], [1.41, 0.035], [Z.fussRein, 0], [Z.fussRaus, 0], [2.52, 0.032], [Z.steht, 0]),
  fussVor: K([0, 0], [1.18, 0], [1.41, -0.070], [Z.fussRein, 0], [Z.fussRaus, 0], [2.52, -0.070], [Z.steht, 0]),
};
const sehnenZug = kurve([[Z.zug - 0.04, AB.ruhe], [Z.zug, AB.ruhe - 0.004], [Z.zug + 0.10, 0.118], [Z.rast - 0.07, 0.016], [Z.rast, -0.005], [Z.rast + 0.04, 0], [Z.frei, 0]]);
// ab: Versatz des Kolbens gegen die Schulter; neig, dreh, roll in Grad
const BEREIT = { ab: v(0.000, -0.030, 0.006), neig: 18, dreh: 4, roll: 8 };     // Kolben an der rechten Schulter, Bug gesenkt
const LADEN = { nuss: v(-0.202, 0.934, 0.302), neig: -2, dreh: 13, roll: 10 };           // Bolzen auflegen: Kolben seitlich am Brustkorb (Werkzeug lagesuche)
// Absetzen und Aufnehmen dicht vor dem Bauch: Zeit, Nuss x y z, neig, dreh, roll (Werkzeug wegsuche)
const WEG = [[1.13, -0.203, 0.940, 0.423, 5, 2, 5], [1.21, -0.150, 0.846, 0.460, 20, 5, 6], [1.29, -0.095, 0.711, 0.445, 40, 4, 6], [1.37, -0.050, 0.590, 0.400, 58, -2, 6], [1.46, -0.005, 0.470, 0.325, 74, -6, 5], [1.55, 0.030, 0.400, 0.235, 86, -7, 2],
  [2.52, 0.030, 0.500, 0.310, 80, -4, 0], [2.60, -0.020, 0.623, 0.380, 64, -1, 0], [2.68, -0.090, 0.753, 0.412, 45, 3, 0], [2.78, -0.165, 0.880, 0.385, 20, 6, 0]];
// Waffe steht senkrecht auf der Trittstange, der Ballen des linken Fußes darauf.
function amBoden() {
  const q = drehY(FUSS.l.winkel).multiply(drehX(90)), t = v(FUSS.l.x, AB.stange, FUSS.l.z).add(vq(v(0, 0, -0.018), fussRichtung));
  return waffe(t.sub(vq(AB.tritt, q)), q);
}
function schussPose(phase, opt, leben = null) {                                // leben: Atmen und Wiegen für `bereit`
  const { rig, ziel = {} } = opt, t = frakt(phase) * T_SCHUSS, h = new Haltung(rig), an = S.an(t), sa = S.ziel(t);
  const L = leben || { atem: 0, blick: 0, neig: 0, wiegen: 0 }, hoehe = (ziel.hoehe || 0), seite = (ziel.seite || 0) * sa, eh = hoehe * misch(0.10, 1, an) * (sa > 0 ? 1 : 0) * klemme(sa / 0.6);
  const sq = drehY(seite), ruck = t > Z.los ? weich(Z.los, Z.los + 0.045, t) * (1 - weich(Z.los + 0.06, Z.halt, t)) : 0;
  const zurueck = -Math.sin(Math.abs(eh) * GRAD) * (eh < 0 ? 0.075 : 0.035), plus = (a, b) => a.map((x, i) => x + b[i]);
  const ort = v(L.wiegen * 0.3, 0, L.wiegen).add(v(S.x(t), S.y(t) - Math.abs(eh) * 0.0006, S.z(t) + zurueck - ruck * 0.006).applyQuaternion(drehY(seite * 0.5)));
  koerper(h, { ort: [ort.x, ort.y, ort.z], becken: S.becken(t), brust: plus(S.brust(t), [0, L.atem - ruck * 2.5, 0]), hoehe: eh, seite });
  // Füße: der linke hebt die Spitze, tritt in den Steigbügel und kommt an dieselbe Stelle zurück
  const vor = S.fussVor(t), fv = vq(v(0, 0, vor), fussRichtung);
  fuesse(h, { x: FUSS.l.x + fv.x, z: FUSS.l.z + fv.z, abroll: S.fussAb(t), hoch: S.fussHoch(t), knie: v(0.30, 0, 0.95).lerp(v(0.80, 0, 0.60), weich(1.2, 1.6, t) * (1 - weich(2.2, 2.6, t))) });
  h.setze('schluessel_l', drehung(0, -S.schulterL(t), S.hochL(t))); h.setze('schluessel_r', drehung(0, S.schulterR(t), -S.hochR(t)));
  // Kopf und Augen
  const T0 = v(0, 0, 1).applyQuaternion(drehX(-eh)).applyQuaternion(sq), [kd, kn, kk] = S.kopf(t), naht = weich(1.12, 1.30, t) * (1 - weich(3.20, 3.42, t));
  const auf = new Q().setFromAxisAngle(vq(v(1, 0, 0), sq), -eh * 0.94 * GRAD), kopfQ = auf.multiply(sq).multiply(drehung(kn + L.neig - ruck * 2, kd + L.blick, kk));
  blick(h, kopfQ, S.halsKipp(t), naht < 1 ? T0.clone().lerp(vq(VORN, kopfQ), naht).applyQuaternion(drehY(L.blick)) : null);

  // --- Waffe: bereit → Anschlag → Boden → Laden → bereit
  const Wb = anSchulter(h, rig, BEREIT, seite, L.atem), ql = drehY(seite).multiply(drehung(LADEN.neig, LADEN.dreh, LADEN.roll)), Wl = waffe(vq(LADEN.nuss, drehY(seite)), ql);
  const qA = sq.clone().multiply(drehX(-eh)), kolben = h.punkt('schluessel_r', TASCHE(rig)), Wa = waffe(kolben.sub(vq(AB.kolben, qA)), qA);
  const W0 = amBoden(), vorn = WEG.map(([z, x, y, zz, neig, dreh, roll]) => {
    const tief = z < 1.25 ? Math.max(0, -eh - neig) : 0;                       // steil abwärts gezielt: Bug bleibt beim Absetzen unten
    return [z, waffe(vq(v(x, y - tief * 0.0048, zz - tief * 0.0015), drehY(seite)), drehY(seite).multiply(drehung(neig + tief * 0.9, dreh, roll)))];
  });
  const folge = [[0, Wb], [Z.heben, Wb], [Z.an, Wa], [Z.halt, Wa], ...vorn.filter(k => k[0] < 2), [Z.fussRein, W0], [Z.fussRaus, W0], ...vorn.filter(k => k[0] > 2), [2.92, Wl], [Z.auf, Wl], [3.50, Wb], [T_SCHUSS, Wb]];
  const amFuss = weich(1.46, Z.fussRein, t) * (1 - weich(Z.fussRaus, 2.53, t)), p = kurve(folge.map(([a, w]) => [a, w.p]))(t), q = drehkurve(folge.map(([a, w]) => [a, w.q]))(t);
  if (ruck > 0) { q.multiply(drehX(-ruck * 1.6)); p.addScaledVector(vq(VORN, q), -ruck * 0.010); }
  const rutsch = S.rutsch(t);   // linke Hand rutscht zum Absetzen an der Säule nach hinten
  const G = griffe(rig), gL = { p: G.stuetze.p.clone().add(RUTSCH.clone().multiplyScalar(rutsch)), q: G.stuetze.q };
  if (amFuss < 1) einpassen(h, rig, p, q, t > 1.34 && t < 3.3 ? [['l', gL]] : [['l', gL], ['r', G.abzug]], 1 - amFuss, weich(1.05, 1.19, t) * (1 - amFuss) * (1 - weich(2.80, 2.95, t)));
  const W = waffe(p, q);

  // --- Sehne, Nuss, Abzug
  const dt = t - Z.los, z = S.sehne(t), schwing = dt > 0 && dt < 0.4 ? 0.011 * Math.exp(-dt / 0.07) * Math.cos(dt * 2 * Math.PI * 21) : 0;
  const zieht = weich(Z.haken - 0.03, Z.haken, t) * (1 - weich(Z.rast + 0.03, Z.frei, t));
  const nuss = t < Z.los ? 0 : t < Z.rast - 0.08 ? 1 : 1 - weich(Z.rast - 0.08, Z.rast, t), abzug = weich(Z.los - 0.10, Z.los - 0.005, t) * (1 - weich(Z.halt, Z.halt + 0.15, t));
  const Hz = G.sehne(z), gAbzug = anWaffe(W, G.abzug), gStuetze = anWaffe(W, gL), hakL = anWaffe(W, Hz.l), hakR = anWaffe(W, Hz.r);

  // --- Hände: Schlüssel im Rahmen von Waffe oder Körper, je Bild neu gerechnet
  const versetzt = (g, x, y, zz) => ({ p: g.p.clone().add(vq(v(x, y, zz), W.q)), q: g.q });
  const hand = l => ({ p: kurve(l.map(([a, g]) => [a, g.p]))(t), q: drehkurve(l.map(([a, g]) => [a, g.q]))(t) });
  const links = hand([[0, gStuetze], [1.63, gStuetze], [1.72, versetzt({ p: gStuetze.p.clone().lerp(hakL.p, 0.5), q: gStuetze.q.clone().slerp(hakL.q, 0.5) }, 0.045, 0.03, 0.02)], [Z.haken, hakL], [Z.frei, hakL], [2.36, versetzt({ p: gStuetze.p.clone().lerp(hakL.p, 0.5), q: gStuetze.q.clone().slerp(hakL.q, 0.5) }, 0.03, 0.02, 0)], [2.48, gStuetze], [T_SCHUSS, gStuetze]]);
  // rechts: Griff → Sehne → Bolzentasche → Bolzen ziehen → auflegen → Griff
  const bh = d => vq(d, h.welt('brust').q), TA = tasche(rig), ta = d => vq(d, h.welt('becken').q), taP = h.punkt('becken', TA.ort), taA = ta(TA.achse.clone()).normalize(), zb = misch(TA.greif, 0.118, weich(Z.griff + 0.06, 3.02, t));
  const beiTasche = handAn(rig, 'r', 'zange', taP, ta(v(0.30, -0.80, -0.32)).normalize(), ta(v(0.35, 0.45, -0.75))), vorTasche = { p: beiTasche.p.clone().addScaledVector(taA, 0.07).add(ta(v(-0.02, 0, 0.05))), q: beiTasche.q };
  const seitlich = { p: h.punkt('becken', v(-0.385, 0.760, 0.060)), q: hakR.q.clone().slerp(beiTasche.q, 0.6) };
  const gezogen = { p: beiTasche.p.clone().addScaledVector(taA, 0.17).add(ta(v(-0.075, 0, 0.14))), q: handAn(rig, 'r', 'zange', taP, ta(v(0.42, -0.62, 0.25)).normalize(), ta(v(0.1, 0.65, 0.55))).q };
  const RL = (d, u, o) => handAn(rig, 'r', 'zange', W.punkt(v(0, 0, zb).add(o)), vq(d.normalize(), W.q), vq(u, W.q)), auflegen = RL(v(0.10, -0.72, 0.69), v(0.10, 0.85, 0.50), v()), ueber = RL(v(0.16, -0.62, 0.77), v(0.10, 0.88, 0.42), v(-0.030, 0.080, 0.030));
  const rechts = hand([[0, gAbzug], [1.34, gAbzug], [1.46, versetzt({ p: gAbzug.p.clone().lerp(hakR.p, 0.45), q: gAbzug.q.clone().slerp(hakR.q, 0.4) }, -0.075, 0.03, 0.01)], [1.66, versetzt(hakR, -0.050, 0.030, 0.015)], [Z.haken, hakR], [Z.frei, hakR], [2.39, versetzt(hakR, -0.10, 0.01, -0.07)], [2.50, seitlich], [Z.griff - 0.07, vorTasche], [Z.griff, beiTasche], [Z.griff + 0.04, beiTasche], [Z.heraus, gezogen], [Z.auf - 0.09, ueber], [Z.auf, auflegen], [Z.auf + 0.03, auflegen], [3.28, versetzt({ p: gAbzug.p.clone().lerp(auflegen.p, 0.5), q: gAbzug.q.clone().slerp(auflegen.q, 0.5) }, -0.05, 0.05, 0)], [Z.hand, gAbzug], [T_SCHUSS, gAbzug]]);
  // Ellbogen
  const polL = kurve([[0, vq(v(0.90, -0.30, 0.10), sq)], [Z.an, vq(v(0.55, -0.82, 0.10), sq)], [Z.halt, vq(v(0.55, -0.82, 0.10), sq)], [1.6, bh(v(0.95, 0.10, -0.25))], [Z.zug, bh(v(0.95, 0.05, -0.30))], [Z.rast, bh(v(0.90, -0.10, -0.45))], [2.7, bh(v(0.90, -0.30, 0.10))], [T_SCHUSS, vq(v(0.90, -0.30, 0.10), sq)]])(t);
  const polR = kurve([[0, vq(v(-0.62, -0.45, -0.62), sq)], [Z.an, vq(v(-0.80, -0.58, -0.10), sq)], [Z.halt, vq(v(-0.80, -0.58, -0.10), sq)], [1.20, vq(v(-0.95, 0.10, -0.30), sq)], [1.6, bh(v(-0.95, 0.10, -0.25))], [Z.zug, bh(v(-0.95, 0.05, -0.30))], [Z.rast, bh(v(-0.90, -0.10, -0.45))], [Z.griff, bh(v(-0.72, 0.10, -0.68))], [Z.heraus, bh(v(-0.85, 0.10, -0.50))], [Z.auf, bh(v(-0.86, 0.30, -0.35))], [T_SCHUSS, vq(v(-0.62, -0.45, -0.62), sq)]])(t);
  arme(h, { l: { ...links, pol: polL }, r: { ...rechts, pol: polR } });
  // Finger
  const fl = weich(1.62, 1.70, t) * (1 - weich(2.40, 2.48, t)), fh = weich(1.72, Z.haken, t) * (1 - weich(Z.frei - 0.02, 2.36, t));
  h.finger('l', mischFinger(mischFinger(FINGER.stuetze, FINGER.offen, fl), FINGER.haken, fh));
  const drueckt = mischFinger(FINGER.griff, FINGER.gezogen, abzug), auf1 = weich(1.32, 1.42, t) * (1 - weich(3.34, Z.hand, t)), zange = weich(Z.griff - 0.05, Z.griff + 0.03, t) * (1 - weich(Z.auf + 0.03, Z.auf + 0.11, t));
  h.finger('r', mischFinger(mischFinger(mischFinger(drueckt, FINGER.offen, auf1), FINGER.haken, fh), FINGER.zange, zange));

  // --- Bolzen: in der Rille, aus der Tasche in die Hand, zurück in die Rille
  let pfeil = null, pfeilP = null, pfeilQ = null;
  if (t <= Z.los || t >= Z.auf) pfeil = 'rille';
  else if (t >= Z.griff + 0.02) {
    pfeil = 'hand'; const zq = rahmen(taA, ta(v(0, 0, -1))), hq = h.welt('hand_r'), griff = vq(handMass(rig, 'r').zange, hq.q).add(hq.p);
    pfeilQ = drehkurve([[Z.griff, zq], [Z.griff + 0.10, zq], [Z.heraus, rahmen(ta(v(0.35, 0.80, 0.45)), ta(v(0, 0.4, -0.9)))], [Z.auf - 0.07, W.q.clone().multiply(drehX(-7))], [Z.auf, W.q]])(t); pfeilP = griff.addScaledVector(vq(VORN, pfeilQ), -zb);
  }
  return h.fertig({ armbrust: { p: W.p, q: W.q, sehne: z + schwing, breite: 0.085 * zieht, nuss, abzug }, amFuss, pfeil, pfeilP, pfeilQ, nock: W.p.toArray() });
}
function anSchulter(h, rig, o, seite = 0, atem = 0) { const q = drehY(seite).multiply(drehung(o.neig - atem * 0.6, o.dreh, o.roll)); return waffe(h.punkt('schluessel_r', TASCHE(rig)).add(vq(o.ab, h.welt('brust').q)).sub(vq(AB.kolben, q)), q); }
// Stelle vorn an der rechten Schulter, an der der Kolben anliegt (Ruhepose, auf der Kleidung)
const TASCHE = rig => rig.p.oberarm_r.clone().add(v(0.066, -0.012, 0.146));
// Bolzentasche rechts am Gürtel: Griffstelle am Schaft, Achse nach oben; greif = Abstand der Griffstelle vom Bolzenende
function tasche(rig) {
  const T = rig.tasche, l = rig.pfeilLaenge || 0.36, greif = l - 0.085;
  if (!T) return { ort: v(-0.225, 0.700, -0.030), achse: v(-0.12, 0.98, -0.15).normalize(), greif };
  return { ort: T.oben.clone().addScaledVector(T.achse, -0.055), achse: T.achse, greif };
}
const PH_LOS = ph(Z.los);

// ------------------------------------------------------------------ Bereit
const B_BLICK = kurve([[0, 5], [0.16, 5], [0.24, 20], [0.44, 18], [0.54, -6], [0.76, -4], [0.86, 6]], 1);
function bereitPose(phase, opt) {
  return schussPose(0, opt, { atem: welle(phase, 2, 0.1) * 1.0, blick: B_BLICK(phase), neig: -1 + welle(phase, 1, 0.3) * 1.5, wiegen: welle(phase, 1, 0.55) * 0.009 });
}

// ------------------------------------------------------------------ Stehen: Waffe geladen vor dem Bauch, Gewicht wandert, Blick schweift, einmal durch den Bart streichen
const ST = {
  last: kurve([[0, 0.5], [0.20, 0.8], [0.34, -0.7], [0.50, -0.8], [0.62, -0.3], [0.84, 0.1], [0.95, 0.4]], 1),   // + = vorderes (linkes) Bein trägt
  blick: kurve([[0, 0], [0.06, 0], [0.13, -40], [0.24, -44], [0.33, 14], [0.40, 38], [0.51, 36], [0.60, 6], [0.80, 2], [0.93, 0]], 1),
  neig: kurve([[0, 4], [0.15, 6], [0.30, 0], [0.45, 7], [0.60, 10], [0.78, 9], [0.90, 3]], 1),
  frei: kurve([[0, 0], [0.555, 0], [0.62, 1], [0.835, 1], [0.905, 0]], 1),        // rechte Hand vom Griff gelöst
  tief: kurve([[0, 0], [0.61, 0], [0.635, 0.02], [0.715, 1], [0.745, 0.55], [0.76, 0.5], [0.825, 1.05], [0.90, 1]], 1), // Weg der Hand am Bart hinab
};
const TRAGE = { ab: v(0.000, -0.034, 0.006), neig: 23, dreh: 5, roll: 10 }, TRAGE_RUTSCH = 0.6;
function stehenPose(phase, { rig }) {
  const h = new Haltung(rig), last = ST.last(phase), atem = welle(phase, 3, 0.1), auf = welle(phase, 3, 0.22), b = ST.blick(phase), los = ST.frei(phase);
  koerper(h, { ort: [last * 0.012 - 0.004, -0.030 - Math.abs(last) * 0.003, -0.012 + last * 0.020], becken: [-34 - last * 3 + b * 0.03, 2, -last * 2.6], brust: [-43 + b * 0.06, 5 - atem * 1.2, last * 2.0] });
  fuesse(h); blick(h, drehung(ST.neig(phase) + atem * 0.4, b * 0.94, -b * 0.05), 0, null);
  h.setze('schluessel_l', drehung(0, -8, auf * 1.1 + 1)); h.setze('schluessel_r', drehung(0, 2 + 6 * los, -auf * 1.1 - 1 - 3 * los));
  const bq = h.welt('brust').q, G = griffe(rig), gL = { p: G.stuetze.p.clone().add(RUTSCH.clone().multiplyScalar(TRAGE_RUTSCH)), q: G.stuetze.q }, T = anSchulter(h, rig, { ...TRAGE, neig: TRAGE.neig + los * 3, dreh: TRAGE.dreh + b * 0.05 }, 0, atem), q = T.q;
  const p = einpassen(h, rig, T.p, q, [['l', gL]], 1, 0), W = waffe(p, q), gR = anWaffe(W, G.abzug);
  // Hand am Bart: Handfläche vor dem mittleren Strang, gleitet hinab; der Weg folgt der Form des Barts dieser Stufe
  const B = rig.bart?.mitte, tief = ST.tief(phase), am = u => { const o = B ? misch(B.oben.y, B.unten.y, 0.22 + 0.44 * u) : misch(1.05, 0.90, u), z = B ? B.vorn(o) : 0.255; return h.punkt('brust', v(-0.004, o, z + 0.006 - u * 0.004)); };
  const amBart = handAn(rig, 'r', 'flaeche', am(tief), vq(v(0.86, 0.42 - 0.50 * tief, 0.04).normalize(), bq), vq(v(-0.40, 0.90, -0.10).normalize(), bq));
  const weg = Math.sin(Math.PI * los), rechts = { p: gR.p.clone().lerp(amBart.p, los).add(vq(v(-0.050, -0.015, 0.075).multiplyScalar(weg), bq)), q: gR.q.clone().slerp(amBart.q, los) };
  const bd = d => vq(d, bq);
  arme(h, { l: { ...anWaffe(W, gL), pol: bd(v(0.90, -0.30, 0.10)) }, r: { ...rechts, pol: bd(v(-0.90, -0.10, -0.40).lerp(v(-0.70, -0.70, 0.05), los)) } });
  h.finger('l', FINGER.stuetze); h.finger('r', mischFinger(FINGER.griff, mischFinger(FINGER.offen, FINGER.streich, weich(0.7, 1, los)), weich(0, 0.35, los)));
  return h.fertig({ armbrust: { p: W.p, q: W.q, sehne: 0, breite: 0, nuss: 0, abzug: 0 }, amFuss: 0, pfeil: 'rille', nock: W.p.toArray() });
}

// ------------------------------------------------------------------ Jubel: Armbrust hoch in der Rechten, linke Faust, der linke Fuß stampft
const JU = {
  stoss: kurve([[0, 0], [0.09, -0.30], [0.20, 1], [0.32, 0.93], [0.43, 0.30], [0.54, 1.04], [0.72, 0.94], [0.90, 0.05]], 1),
  knie: kurve([[0, 0.3], [0.09, 0.9], [0.19, -0.35], [0.24, 0.75], [0.32, 0.1], [0.43, 0.8], [0.53, -0.35], [0.58, 0.7], [0.70, 0.1], [0.90, 0.4]], 1),
  fuss: kurve([[0, 0], [0.03, 0], [0.12, 1], [0.165, 0.75], [0.195, 0], [0.36, 0], [0.46, 1], [0.505, 0.75], [0.535, 0], [0.9, 0]], 1),
};
function jubelPose(phase, { rig }) {
  const h = new Haltung(rig), a = JU.stoss(phase), a1 = klemme(a, -0.3, 1.04), k = JU.knie(phase), f = Math.max(0, JU.fuss(phase)), sp = JU.stoss(frakt(phase - 0.03)), hoch = weich(0, 1, a);
  koerper(h, { ort: [-0.006 - 0.026 * f, -0.040 - 0.020 * k, -0.018 - 0.022 * f], becken: [-22, 3 + 2 * k, 2.5 * f], brust: [-10, 8 - 13 * a1, -3 * a1] });
  fuesse(h, { hoch: 0.085 * f, abroll: 8 * f, z: FUSS.l.z - 0.030 * f, knie: v(0.40, 0, 0.92) });
  blick(h, drehung(4 - 16 * sp, -4 * a1, 2 * a1), 0, null);
  h.setze('schluessel_l', drehung(0, -4, 17 * Math.max(0, a1))); h.setze('schluessel_r', drehung(0, 4, -17 * Math.max(0, a1)));
  const G = griffe(rig), P = s => h.welt('oberarm_' + s).p, reich = s => rig.arm[s].l1 + rig.arm[s].l2;
  // Waffe: vor der rechten Hüfte, dann steil in die Höhe, Bug nach oben und leicht zurück
  const q = drehY(misch(8, -10, hoch)).multiply(drehX(kurve([[-0.3, -4], [0, -16], [0.5, -62], [1.04, -101]])(a1))).multiply(drehZ(misch(-6, 6, hoch)));
  const dirR = kurve([[-0.3, v(-0.10, -0.80, 0.42)], [0, v(-0.16, -0.62, 0.58)], [0.5, v(-0.42, 0.22, 0.80)], [1.04, v(-0.24, 0.96, 0.12)]])(a1), hr = P('r').clone().addScaledVector(dirR.normalize(), reich('r') * kurve([[-0.3, 0.66], [0, 0.66], [0.5, 0.78], [1.04, 0.955]])(a1));
  const W = waffe(hr.clone().sub(vq(G.abzug.p, q)), q);
  const dirL = kurve([[-0.3, v(0.34, -0.42, 0.72)], [0, v(0.34, -0.24, 0.82)], [0.5, v(0.44, 0.40, 0.72)], [1.04, v(0.22, 0.97, 0.10)]])(a1), hl = P('l').clone().addScaledVector(dirL.normalize(), reich('l') * kurve([[-0.3, 0.62], [0, 0.64], [0.5, 0.74], [1.04, 0.945]])(a1));
  const lang = kurve([[-0.3, v(0.05, 0.70, 0.70)], [0, v(0.02, 0.82, 0.55)], [1.04, v(0.08, 1, 0.06)]])(a1).normalize();
  arme(h, { l: { p: hl, q: handAn(rig, 'l', 'flaeche', v(), lang, v(0.25, 0.30, -0.95).normalize()).q, pol: v(0.85, -0.45, 0.10) }, r: { ...anWaffe(W, G.abzug), pol: v(-0.85, -0.45, 0.05) } });
  h.finger('l', FINGER.faust); h.finger('r', FINGER.griff);
  return h.fertig({ armbrust: { p: W.p, q: W.q, sehne: 0, breite: 0, nuss: 0, abzug: 0 }, amFuss: 0, pfeil: 'rille', nock: W.p.toArray() });
}

export const CLIPS = {
  schuss: { name: 'schuss', titel: 'Schuss', dauer: T_SCHUSS, schleife: true, pose: schussPose, grenzen: { hoehe: [-45, 20], seite: [-50, 50] },
    ereignisse: [{ name: 'loslassen', phase: PH_LOS, genau: true }, { name: 'spannen', phase: ph(Z.zug) }, { name: 'greifen', phase: ph(Z.griff) }, { name: 'auflegen', phase: ph(Z.auf) }],
    phasen: { bereit: 0, voll: ph(Z.voll), loslassen: PH_LOS, greifen: ph(Z.halt), auflegen: ph(Z.auf) },
    fest: [ph(1.18), ph(Z.steht)],                                          // linker Fuß unterwegs oder im Steigbügel: die Figur dreht sich so lange nicht mit
    pfeilUrsprung(rig, ziel) { return new V(...schussPose(PH_LOS - 1e-5, { rig, ziel }).nock); } },
  bereit: { name: 'bereit', titel: 'Bereit', dauer: 6, schleife: true, ereignisse: [], pose: bereitPose },
  stehen: { name: 'stehen', titel: 'Stehen', dauer: 10, schleife: true, ereignisse: [], pose: stehenPose },
  jubel: { name: 'jubel', titel: 'Jubel', dauer: 2.6, schleife: true, ereignisse: [{ name: 'ruf', phase: 0.17 }, { name: 'stampfen', phase: 0.195 }, { name: 'stampfen', phase: 0.535 }], pose: jubelPose },
  ruhe: { name: 'ruhe', titel: 'Ruhepose', dauer: 2, schleife: true, pose: (p, { rig }) => new Haltung(rig).fertig() },
};
// nur für Prüfwerkzeuge
export const _pruef = { raus, PROBEN, koerper, fuesse, TASCHE, AB };
